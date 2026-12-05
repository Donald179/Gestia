import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Wrench, Pencil, Trash2, FileText, ClipboardList, Clock } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useCategories, useCustomersList, useDebounced, useMembers, useServicesList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type Service } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { CategoryManager } from "@/components/CategoryManager";
import { formatDate, formatMoney, SERVICE_STATUS, todayISO } from "@/lib/format";

function ServiceForm({ open, onClose, service, onSaved }: { open: boolean; onClose: () => void; service: Service | null; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const cats = useCategories("service");
  const [f, setF] = React.useState({ name: "", description: "", price: "", estimated_duration: "", category_id: "", is_active: true });
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (!open) return;
    setErr({});
    setF(service ? { name: service.name, description: service.description ?? "", price: String(service.price), estimated_duration: service.estimated_duration ?? "", category_id: service.category_id ?? "", is_active: service.is_active }
      : { name: "", description: "", price: "", estimated_duration: "", category_id: "", is_active: true });
  }, [open, service]);
  const save = async () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = "Nom obligatoire";
    if (f.price === "" || Number(f.price) < 0) e.price = "Prix invalide";
    setErr(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const payload = { name: f.name.trim(), description: f.description.trim() || null, price: Number(f.price), estimated_duration: f.estimated_duration.trim() || null, category_id: f.category_id || null, is_active: f.is_active };
    const { error } = service
      ? await supabase.from("services").update(payload).eq("id", service.id).eq("organization_id", orgId)
      : await supabase.from("services").insert({ ...payload, organization_id: orgId });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success(service ? "Service mis à jour" : "Service créé");
    onSaved();
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={service ? "Modifier le service" : "Nouveau service"}
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Nom du service" required error={err.name} className="sm:col-span-2"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Prix (FCFA)" required error={err.price}><Input type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Durée estimée"><Input value={f.estimated_duration} onChange={(e) => setF({ ...f, estimated_duration: e.target.value })} placeholder="Ex : 2 heures" /></Field>
        <Field label="Catégorie"><Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">— Aucune —</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Statut"><Select value={f.is_active ? "1" : "0"} onChange={(e) => setF({ ...f, is_active: e.target.value === "1" })}><option value="1">Actif</option><option value="0">Inactif</option></Select></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

interface Order {
  id: string; number: string; title: string; description: string | null; status: string; scheduled_date: string | null; completed_at: string | null;
  price: number; cost: number; invoice_id: string | null; customer_id: string | null; service_id: string | null; assigned_to: string | null;
  customers: { name: string } | null; services: { name: string } | null; invoices: { number: string } | null;
}

function OrderForm({ open, onClose, order, onSaved }: { open: boolean; onClose: () => void; order: Order | null; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const customers = useCustomersList();
  const services = useServicesList();
  const members = useMembers();
  const empty = { title: "", description: "", customer_id: "", service_id: "", assigned_to: "", status: "pending", scheduled_date: todayISO(), price: "", cost: "0" };
  const [f, setF] = React.useState(empty);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setF(order ? {
      title: order.title, description: order.description ?? "", customer_id: order.customer_id ?? "", service_id: order.service_id ?? "", assigned_to: order.assigned_to ?? "",
      status: order.status, scheduled_date: order.scheduled_date ?? "", price: String(order.price), cost: String(order.cost),
    } : empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order]);
  const pickService = (id: string) => {
    const s = services.data?.find((x) => x.id === id);
    setF({ ...f, service_id: id, title: f.title || s?.name || "", price: s ? String(s.price) : f.price });
  };
  const save = async () => {
    if (f.title.trim().length < 2) return toast.error("Le titre est obligatoire");
    if (Number(f.price || 0) < 0 || Number(f.cost || 0) < 0) return toast.error("Montants invalides");
    setSaving(true);
    const data = { title: f.title.trim(), description: f.description.trim() || null, customer_id: f.customer_id || null, service_id: f.service_id || null, assigned_to: f.assigned_to || null, status: f.status, scheduled_date: f.scheduled_date || null, price: Number(f.price || 0), cost: Number(f.cost || 0) };
    const { error } = order
      ? await supabase.from("service_orders").update(data).eq("id", order.id).eq("organization_id", orgId)
      : await supabase.rpc("create_service_order", { p_org: orgId, p_data: data });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success(order ? "Intervention mise à jour" : "Intervention créée");
    onSaved();
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={order ? `Intervention ${order.number}` : "Nouvelle intervention"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Service du catalogue"><Select value={f.service_id} onChange={(e) => pickService(e.target.value)}><option value="">— Libre —</option>{services.data?.map((s) => <option key={s.id} value={s.id}>{s.name} ({formatMoney(s.price)})</option>)}</Select></Field>
        <Field label="Client"><Select value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}><option value="">— Aucun —</option>{customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Titre" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ex : Réparation climatiseur" /></Field>
        <Field label="Employé assigné"><Select value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}><option value="">— Non assigné —</option>{members.data?.map((m) => <option key={m.user_id} value={m.user_id}>{m.profile?.full_name ?? m.profile?.email ?? "Membre"}</option>)}</Select></Field>
        <Field label="Date prévue"><Input type="date" value={f.scheduled_date} onChange={(e) => setF({ ...f, scheduled_date: e.target.value })} /></Field>
        <Field label="Prix facturé (FCFA)"><Input type="number" min="0" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Coût de revient (FCFA)" hint="Pièces, main d'œuvre, transport…"><Input type="number" min="0" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>
        <Field label="Statut"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(SERVICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function OrdersTab() {
  const { orgId, can, user } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [formOpen, setFormOpen] = React.useState(params.get("nouveau") === "1");
  const [editing, setEditing] = React.useState<Order | null>(null);
  const [deleting, setDeleting] = React.useState<Order | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const members = useMembers();
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, status, mine]);

  const list = useAsync(async () => {
    let query = supabase.from("service_orders").select("*, customers(name), services(name), invoices!service_orders_invoice_fk(number)", { count: "exact" }).eq("organization_id", orgId).order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    if (mine) query = query.eq("assigned_to", user.id);
    if (q) query = query.or(`title.ilike.%${q}%,number.ilike.%${q}%`);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as Order[], count: count ?? 0 };
  }, [orgId, status, q, page, mine]);

  const counts = useAsync(async () => {
    const { data } = await supabase.from("service_orders").select("status").eq("organization_id", orgId);
    const c: Record<string, number> = {};
    (data ?? []).forEach((r) => (c[r.status] = (c[r.status] ?? 0) + 1));
    return c;
  }, [orgId, list.data]);

  const memberName = (id: string | null) => {
    const m = members.data?.find((x) => x.user_id === id);
    return m ? m.profile?.full_name ?? m.profile?.email ?? "Membre" : "—";
  };
  const updateStatus = async (o: Order, s: string) => {
    setBusy(o.id);
    const { error } = await supabase.from("service_orders").update({ status: s }).eq("id", o.id).eq("organization_id", orgId);
    setBusy(null);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success("Statut mis à jour");
    list.reload();
  };
  const invoice = async (o: Order) => {
    setBusy(o.id);
    const { data, error } = await supabase.rpc("invoice_service_order", { p_order: o.id, p_tax_rate: 0 });
    setBusy(null);
    if (error) return toast.error("Facturation impossible", errorMessage(error));
    toast.success("Facture générée");
    navigate(`/factures/facture/${data}`);
  };
  const doDelete = async () => {
    if (!deleting) return;
    const { error } = await supabase.from("service_orders").delete().eq("id", deleting.id).eq("organization_id", orgId);
    setDeleting(null);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    toast.success("Intervention supprimée");
    list.reload();
  };
  const canEdit = (o: Order) => can(PERMS.sell) || o.assigned_to === user.id;

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {Object.entries(SERVICE_STATUS).map(([k, v]) => (
          <button key={k} onClick={() => setStatus(status === k ? "" : k)} className={`rounded-xl border p-4 text-left transition cursor-pointer ${status === k ? "border-sky-400 bg-sky-50 ring-2 ring-sky-100" : "border-slate-200 bg-white hover:border-slate-300"}`}>
            <p className="text-sm text-slate-500">{v.label}</p><p className="text-2xl font-bold mt-1">{counts.data?.[k] ?? 0}</p>
          </button>
        ))}
      </div>
      <Card>
        <div className="flex flex-col md:flex-row gap-3 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Titre ou numéro…" className="flex-1" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="md:w-44"><option value="">Tous les statuts</option>{Object.entries(SERVICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          <label className="flex items-center gap-2 text-sm text-slate-600 px-2 cursor-pointer"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-sky-500 h-4 w-4" /> Mes interventions</label>
          {can(PERMS.sell) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Intervention</Button>}
        </div>
        {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={ClipboardList} title="Aucune intervention" description="Créez un ordre de service pour suivre vos prestations." /> : (
          <Table>
            <THead><tr><TH>Intervention</TH><TH>Client</TH><TH>Assigné à</TH><TH>Date</TH><TH className="text-right">Prix / Coût</TH><TH>Statut</TH><TH className="w-36"></TH></tr></THead>
            <tbody>
              {list.data.rows.map((o) => (
                <TR key={o.id}>
                  <TD><p className="font-medium text-slate-900">{o.title}</p><p className="text-xs text-slate-500">{o.number}{o.services?.name && ` · ${o.services.name}`}</p></TD>
                  <TD>{o.customers?.name ?? "—"}</TD>
                  <TD>{memberName(o.assigned_to)}</TD>
                  <TD className="whitespace-nowrap">{formatDate(o.scheduled_date)}</TD>
                  <TD className="text-right whitespace-nowrap"><p className="font-medium">{formatMoney(o.price)}</p><p className="text-xs text-slate-500">coût {formatMoney(o.cost)}</p></TD>
                  <TD>
                    {canEdit(o) && !o.invoice_id ? (
                      <select value={o.status} disabled={busy === o.id} onChange={(e) => updateStatus(o, e.target.value)} className="text-xs rounded-md border border-slate-200 bg-white px-2 py-1 cursor-pointer">
                        {Object.entries(SERVICE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                      </select>
                    ) : <Badge tone={SERVICE_STATUS[o.status].tone}>{SERVICE_STATUS[o.status].label}</Badge>}
                    {o.invoices && <p className="text-[11px] text-emerald-600 mt-1">Facturé · {o.invoices.number}</p>}
                  </TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      {o.invoice_id ? <Button variant="ghost" size="icon" title="Voir la facture" onClick={() => navigate(`/factures/facture/${o.invoice_id}`)}><FileText className="text-emerald-600" /></Button>
                        : can(PERMS.sell) && o.status !== "cancelled" && <Button variant="ghost" size="icon" title="Générer la facture" loading={busy === o.id} onClick={() => invoice(o)}><FileText /></Button>}
                      {canEdit(o) && <Button variant="ghost" size="icon" title="Modifier" onClick={() => { setEditing(o); setFormOpen(true); }}><Pencil /></Button>}
                      {can(PERMS.deleteRecords) && !o.invoice_id && <Button variant="ghost" size="icon" title="Supprimer" onClick={() => setDeleting(o)}><Trash2 className="text-red-500" /></Button>}
                    </div>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      </Card>
      <OrderForm open={formOpen} onClose={() => { setFormOpen(false); if (params.get("nouveau")) { params.delete("nouveau"); setParams(params); } }} order={editing} onSaved={list.reload} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} title="Supprimer l'intervention" message={<>Supprimer <b>{deleting?.number}</b> ?</>} />
    </>
  );
}

function CatalogTab() {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const [search, setSearch] = React.useState("");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Service | null>(null);
  const [deleting, setDeleting] = React.useState<Service | null>(null);
  const q = useDebounced(search);
  const list = useAsync(async () => {
    let query = supabase.from("services").select("*, categories(name)").eq("organization_id", orgId).order("name");
    if (q) query = query.ilike("name", `%${q}%`);
    const { data, error } = await query;
    if (error) throw error;
    return data as Service[];
  }, [orgId, q]);
  const doDelete = async () => {
    if (!deleting) return;
    const { error } = await supabase.from("services").delete().eq("id", deleting.id).eq("organization_id", orgId);
    setDeleting(null);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    toast.success("Service supprimé");
    list.reload();
  };
  return (
    <>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher un service…" className="flex-1" />
        {can(PERMS.manageCatalog) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Nouveau service</Button>}
      </div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.length ? (
        <Card><EmptyState icon={Wrench} title="Aucun service" description="Créez votre catalogue de prestations." /></Card>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.data.map((s) => (
            <Card key={s.id} className="p-5 flex flex-col">
              <div className="flex items-start justify-between gap-3">
                <div className="h-10 w-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center"><Wrench className="h-5 w-5" /></div>
                {!s.is_active ? <Badge>Inactif</Badge> : s.categories?.name ? <Badge tone="blue">{s.categories.name}</Badge> : null}
              </div>
              <h3 className="font-semibold mt-3">{s.name}</h3>
              <p className="text-sm text-slate-500 mt-1 line-clamp-2 flex-1">{s.description || "—"}</p>
              <div className="flex items-end justify-between mt-4">
                <div>
                  <p className="text-xl font-bold text-slate-900">{formatMoney(s.price)}</p>
                  {s.estimated_duration && <p className="text-xs text-slate-500 flex items-center gap-1"><Clock className="h-3 w-3" />{s.estimated_duration}</p>}
                </div>
                {can(PERMS.manageCatalog) && <div className="flex gap-1">
                  <Button variant="ghost" size="icon" onClick={() => { setEditing(s); setFormOpen(true); }} aria-label="Modifier"><Pencil /></Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleting(s)} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button>
                </div>}
              </div>
            </Card>
          ))}
        </div>
      )}
      <ServiceForm open={formOpen} onClose={() => setFormOpen(false)} service={editing} onSaved={list.reload} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} title="Supprimer le service" message={<>Supprimer <b>{deleting?.name}</b> ?</>} />
    </>
  );
}

export default function ServicesPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "catalog" | "orders" | "categories") || "orders";
  return (
    <div>
      <PageHeader title="Services" description="Catalogue de prestations et suivi des interventions." />
      <div className="mb-4"><Tabs value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: "orders", label: "Interventions" }, { value: "catalog", label: "Catalogue" }, { value: "categories", label: "Catégories" }]} /></div>
      {tab === "orders" && <OrdersTab />}
      {tab === "catalog" && <CatalogTab />}
      {tab === "categories" && <CategoryManager type="service" title="Catégories de services" />}
    </div>
  );
}
