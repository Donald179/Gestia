import * as React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, Users, Pencil, Trash2, Phone, Mail, MapPin, ArrowLeft, Building, User, Download } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useDebounced, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type Customer } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { downloadCSV, formatDate, formatMoney, PAYMENT_METHODS, PAYMENT_STATUS, SERVICE_STATUS } from "@/lib/format";
import { KpiCard } from "./Dashboard";

const empty = { name: "", customer_type: "individual", email: "", phone: "", address: "", city: "", tax_id: "", notes: "" };

export function CustomerForm({ open, onClose, customer, onSaved }: { open: boolean; onClose: () => void; customer?: Customer | null; onSaved: (c: Customer) => void }) {
  const { orgId, user } = useOrg();
  const toast = useToast();
  const [form, setForm] = React.useState(empty);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setForm(customer ? { ...empty, ...Object.fromEntries(Object.entries(customer).map(([k, v]) => [k, v ?? ""])) } as typeof empty : empty);
      setErrors({});
    }
  }, [open, customer]);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = "Nom obligatoire (2 caractères min.)";
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) errs.email = "Email invalide";
    if (form.phone && !/^[+\d\s().-]{6,20}$/.test(form.phone)) errs.phone = "Téléphone invalide";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const payload = {
      name: form.name.trim(), customer_type: form.customer_type, email: form.email.trim() || null, phone: form.phone.trim() || null,
      address: form.address.trim() || null, city: form.city.trim() || null, tax_id: form.tax_id.trim() || null, notes: form.notes.trim() || null,
    };
    const res = customer
      ? await supabase.from("customers").update(payload).eq("id", customer.id).eq("organization_id", orgId).select().single()
      : await supabase.from("customers").insert({ ...payload, organization_id: orgId, created_by: user.id }).select().single();
    setSaving(false);
    if (res.error) return toast.error("Enregistrement impossible", errorMessage(res.error));
    toast.success(customer ? "Client mis à jour" : "Client créé");
    onSaved(res.data as Customer);
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} title={customer ? "Modifier le client" : "Nouveau client"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Nom / Raison sociale" required error={errors.name} className="sm:col-span-2"><Input value={form.name} onChange={set("name")} autoFocus /></Field>
        <Field label="Type"><Select value={form.customer_type} onChange={set("customer_type")}><option value="individual">Particulier</option><option value="company">Entreprise</option></Select></Field>
        <Field label="Téléphone" error={errors.phone}><Input value={form.phone} onChange={set("phone")} placeholder="+226 …" /></Field>
        <Field label="Email" error={errors.email}><Input type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="IFU / N° fiscal"><Input value={form.tax_id} onChange={set("tax_id")} /></Field>
        <Field label="Ville"><Input value={form.city} onChange={set("city")} /></Field>
        <Field label="Adresse"><Input value={form.address} onChange={set("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={set("notes")} /></Field>
      </div>
    </Dialog>
  );
}

export default function CustomersPage() {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [search, setSearch] = React.useState("");
  const [type, setType] = React.useState("");
  const [debtOnly, setDebtOnly] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const [editing, setEditing] = React.useState<Customer | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Customer | null>(null);
  const [delLoading, setDelLoading] = React.useState(false);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, type, debtOnly]);

  const balances = useAsync(async () => {
    const { data, error } = await supabase.rpc("customer_balances", { p_org: orgId });
    if (error) throw error;
    const map = new Map<string, { total_billed: number; balance: number }>();
    (data ?? []).forEach((r: { customer_id: string; total_billed: number; balance: number }) => map.set(r.customer_id, r));
    return map;
  }, [orgId]);

  const list = useAsync(async () => {
    let query = supabase.from("customers").select("*", { count: "exact" }).eq("organization_id", orgId).order("name");
    if (q) query = query.or(`name.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%,city.ilike.%${q}%`);
    if (type) query = query.eq("customer_type", type);
    if (debtOnly && balances.data) {
      const ids = [...balances.data.entries()].filter(([, b]) => Number(b.balance) > 0).map(([id]) => id);
      query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    }
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as Customer[], count: count ?? 0 };
  }, [orgId, q, type, page, debtOnly, balances.data]);

  const totalDebt = balances.data ? [...balances.data.values()].reduce((s, b) => s + Math.max(0, Number(b.balance)), 0) : 0;

  const doDelete = async () => {
    if (!deleting) return;
    setDelLoading(true);
    const { error } = await supabase.from("customers").delete().eq("id", deleting.id).eq("organization_id", orgId);
    setDelLoading(false);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    toast.success("Client supprimé");
    setDeleting(null);
    list.reload();
  };

  const exportCsv = async () => {
    const { data } = await supabase.from("customers").select("*").eq("organization_id", orgId).order("name");
    downloadCSV("clients.csv", (data ?? []).map((c) => ({ Nom: c.name, Type: c.customer_type === "company" ? "Entreprise" : "Particulier", Téléphone: c.phone, Email: c.email, Ville: c.city, Solde: balances.data?.get(c.id)?.balance ?? 0 })));
  };

  return (
    <div>
      <PageHeader title="Clients" description="Gérez votre portefeuille clients et suivez leurs soldes."
        actions={<>
          <Button variant="outline" onClick={exportCsv}><Download /> Exporter</Button>
          {can(PERMS.manageCustomers) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Nouveau client</Button>}
        </>} />
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        <KpiCard label="Total clients" value={String(list.data?.count ?? "—")} icon={Users} tone="sky" loading={list.loading && !list.data} />
        <KpiCard label="Créances clients" value={formatMoney(totalDebt)} icon={Users} tone="amber" loading={balances.loading} />
        <KpiCard label="Clients débiteurs" value={String(balances.data ? [...balances.data.values()].filter((b) => Number(b.balance) > 0).length : "—")} icon={Users} tone="red" loading={balances.loading} />
      </div>
      <Card>
        <div className="flex flex-col md:flex-row gap-3 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Nom, téléphone, email, ville…" className="flex-1" />
          <Select value={type} onChange={(e) => setType(e.target.value)} className="md:w-44"><option value="">Tous les types</option><option value="individual">Particuliers</option><option value="company">Entreprises</option></Select>
          <label className="flex items-center gap-2 text-sm text-slate-600 px-2 cursor-pointer"><input type="checkbox" checked={debtOnly} onChange={(e) => setDebtOnly(e.target.checked)} className="accent-sky-500 h-4 w-4" /> Avec solde dû</label>
        </div>
        {list.error && <p className="px-4 pb-4 text-sm text-red-600">{list.error}</p>}
        {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? (
          <EmptyState icon={Users} title="Aucun client" description={q ? "Aucun résultat pour cette recherche." : "Ajoutez votre premier client."}
            action={can(PERMS.manageCustomers) && !q ? <Button onClick={() => setFormOpen(true)}><Plus /> Nouveau client</Button> : undefined} />
        ) : (
          <Table>
            <THead><tr><TH>Client</TH><TH>Contact</TH><TH>Ville</TH><TH className="text-right">Total facturé</TH><TH className="text-right">Solde dû</TH><TH className="w-24"></TH></tr></THead>
            <tbody>
              {list.data.rows.map((c) => {
                const b = balances.data?.get(c.id);
                return (
                  <TR key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center font-semibold text-sm shrink-0">{c.name.charAt(0).toUpperCase()}</div>
                        <div><p className="font-medium text-slate-900">{c.name}</p><p className="text-xs text-slate-500">{c.customer_type === "company" ? "Entreprise" : "Particulier"}</p></div>
                      </div>
                    </TD>
                    <TD><p>{c.phone ?? "—"}</p><p className="text-xs text-slate-500">{c.email}</p></TD>
                    <TD>{c.city ?? "—"}</TD>
                    <TD className="text-right">{formatMoney(b?.total_billed)}</TD>
                    <TD className="text-right">{Number(b?.balance ?? 0) > 0 ? <span className="font-semibold text-amber-600">{formatMoney(b?.balance)}</span> : <span className="text-slate-400">0</span>}</TD>
                    <TD onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">
                        {can(PERMS.manageCustomers) && <Button variant="ghost" size="icon" onClick={() => { setEditing(c); setFormOpen(true); }} aria-label="Modifier"><Pencil /></Button>}
                        {can(PERMS.deleteRecords) && <Button variant="ghost" size="icon" onClick={() => setDeleting(c)} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button>}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      </Card>
      <CustomerForm open={formOpen} onClose={() => setFormOpen(false)} customer={editing} onSaved={() => { list.reload(); balances.reload(); }} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} loading={delLoading} title="Supprimer le client"
        message={<>Supprimer <b>{deleting?.name}</b> ? Son historique de ventes sera conservé sans client associé.</>} confirmLabel="Supprimer" />
    </div>
  );
}

export function CustomerDetailPage() {
  const { id } = useParams();
  const { orgId, can } = useOrg();
  const [tab, setTab] = React.useState<"sales" | "invoices" | "services" | "payments">("sales");
  const [editOpen, setEditOpen] = React.useState(false);

  const data = useAsync(async () => {
    const [c, sales, invoices, services, payments] = await Promise.all([
      supabase.from("customers").select("*").eq("id", id!).eq("organization_id", orgId).single(),
      supabase.from("sales").select("id, number, sale_date, total, amount_paid, payment_status, status").eq("organization_id", orgId).eq("customer_id", id!).order("sale_date", { ascending: false }),
      supabase.from("invoices").select("id, number, issue_date, total, amount_paid, payment_status, status").eq("organization_id", orgId).eq("customer_id", id!).order("issue_date", { ascending: false }),
      supabase.from("service_orders").select("id, number, title, status, scheduled_date, price").eq("organization_id", orgId).eq("customer_id", id!).order("created_at", { ascending: false }),
      supabase.from("payments").select("id, amount, method, paid_at, reference, sales(number), invoices(number)").eq("organization_id", orgId).eq("customer_id", id!).order("paid_at", { ascending: false }),
    ]);
    if (c.error) throw c.error;
    return {
      customer: c.data as Customer,
      sales: sales.data ?? [], invoices: invoices.data ?? [], services: services.data ?? [],
      payments: (payments.data ?? []) as unknown as { id: string; amount: number; method: string; paid_at: string; reference: string | null; sales: { number: string } | null; invoices: { number: string } | null }[],
    };
  }, [id, orgId]);

  if (data.loading && !data.data) return <TableSkeleton rows={8} />;
  if (data.error || !data.data) return <EmptyState title="Client introuvable" description={data.error ?? ""} action={<Link to="/clients"><Button variant="outline"><ArrowLeft /> Retour</Button></Link>} />;
  const { customer: c, sales, invoices, services, payments } = data.data;
  const confirmedSales = sales.filter((s) => s.status === "confirmed");
  const activeInv = invoices.filter((i) => i.status === "issued");
  const billed = confirmedSales.reduce((s, x) => s + Number(x.total), 0) + activeInv.reduce((s, x) => s + Number(x.total), 0);
  const paid = confirmedSales.reduce((s, x) => s + Number(x.amount_paid), 0) + activeInv.reduce((s, x) => s + Number(x.amount_paid), 0);

  return (
    <div className="space-y-6">
      <Link to="/clients" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Clients</Link>
      <Card className="p-6">
        <div className="flex flex-col md:flex-row md:items-center gap-5">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 text-white flex items-center justify-center text-2xl font-bold">{c.name.charAt(0).toUpperCase()}</div>
          <div className="flex-1">
            <div className="flex items-center gap-2"><h1 className="text-2xl font-bold">{c.name}</h1><Badge tone="blue">{c.customer_type === "company" ? <><Building className="h-3 w-3 mr-1" />Entreprise</> : <><User className="h-3 w-3 mr-1" />Particulier</>}</Badge></div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-sm text-slate-500">
              {c.phone && <span className="flex items-center gap-1.5"><Phone className="h-4 w-4" />{c.phone}</span>}
              {c.email && <span className="flex items-center gap-1.5"><Mail className="h-4 w-4" />{c.email}</span>}
              {(c.city || c.address) && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{[c.address, c.city].filter(Boolean).join(", ")}</span>}
            </div>
            {c.notes && <p className="text-sm text-slate-600 mt-2">{c.notes}</p>}
          </div>
          <div className="flex gap-2">
            {can(PERMS.sell) && <Link to={`/ventes/nouvelle?client=${c.id}`}><Button><Plus /> Vente</Button></Link>}
            {can(PERMS.manageCustomers) && <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil /> Modifier</Button>}
          </div>
        </div>
      </Card>
      <div className="grid sm:grid-cols-4 gap-4">
        <KpiCard label="Total facturé" value={formatMoney(billed)} icon={Users} tone="sky" />
        <KpiCard label="Total payé" value={formatMoney(paid)} icon={Users} tone="green" />
        <KpiCard label="Solde dû" value={formatMoney(billed - paid)} icon={Users} tone={billed - paid > 0 ? "amber" : "slate"} />
        <KpiCard label="Interventions" value={String(services.length)} icon={Users} tone="teal" />
      </div>
      <Card>
        <CardHeader><CardTitle>Historique</CardTitle></CardHeader>
        <CardContent className="px-0">
          <div className="px-5 mb-4"><Tabs value={tab} onChange={setTab} tabs={[
            { value: "sales", label: "Ventes", count: sales.length }, { value: "invoices", label: "Factures", count: invoices.length },
            { value: "services", label: "Services", count: services.length }, { value: "payments", label: "Paiements", count: payments.length },
          ]} /></div>
          {tab === "sales" && (sales.length ? <Table><THead><tr><TH>N°</TH><TH>Date</TH><TH className="text-right">Total</TH><TH className="text-right">Payé</TH><TH>Statut</TH></tr></THead><tbody>
            {sales.map((s) => <TR key={s.id}><TD><Link to={`/ventes/${s.id}`} className="text-sky-600 font-medium hover:underline">{s.number}</Link></TD><TD>{formatDate(s.sale_date)}</TD><TD className="text-right">{formatMoney(s.total)}</TD><TD className="text-right">{formatMoney(s.amount_paid)}</TD>
              <TD>{s.status === "cancelled" ? <Badge tone="slate">Annulée</Badge> : s.status === "draft" ? <Badge>Brouillon</Badge> : <Badge tone={PAYMENT_STATUS[s.payment_status].tone}>{PAYMENT_STATUS[s.payment_status].label}</Badge>}</TD></TR>)}
          </tbody></Table> : <EmptyState title="Aucune vente" />)}
          {tab === "invoices" && (invoices.length ? <Table><THead><tr><TH>N°</TH><TH>Date</TH><TH className="text-right">Total</TH><TH className="text-right">Payé</TH><TH>Statut</TH></tr></THead><tbody>
            {invoices.map((s) => <TR key={s.id}><TD><Link to={`/factures/facture/${s.id}`} className="text-sky-600 font-medium hover:underline">{s.number}</Link></TD><TD>{formatDate(s.issue_date)}</TD><TD className="text-right">{formatMoney(s.total)}</TD><TD className="text-right">{formatMoney(s.amount_paid)}</TD>
              <TD>{s.status === "cancelled" ? <Badge tone="slate">Annulée</Badge> : <Badge tone={PAYMENT_STATUS[s.payment_status].tone}>{PAYMENT_STATUS[s.payment_status].label}</Badge>}</TD></TR>)}
          </tbody></Table> : <EmptyState title="Aucune facture" />)}
          {tab === "services" && (services.length ? <Table><THead><tr><TH>N°</TH><TH>Intervention</TH><TH>Date prévue</TH><TH className="text-right">Prix</TH><TH>Statut</TH></tr></THead><tbody>
            {services.map((s) => <TR key={s.id}><TD className="font-medium">{s.number}</TD><TD>{s.title}</TD><TD>{formatDate(s.scheduled_date)}</TD><TD className="text-right">{formatMoney(s.price)}</TD><TD><Badge tone={SERVICE_STATUS[s.status].tone}>{SERVICE_STATUS[s.status].label}</Badge></TD></TR>)}
          </tbody></Table> : <EmptyState title="Aucune intervention" />)}
          {tab === "payments" && (payments.length ? <Table><THead><tr><TH>Date</TH><TH>Document</TH><TH>Mode</TH><TH>Référence</TH><TH className="text-right">Montant</TH></tr></THead><tbody>
            {payments.map((p) => <TR key={p.id}><TD>{formatDate(p.paid_at)}</TD><TD>{p.sales?.number ?? p.invoices?.number ?? "—"}</TD><TD>{PAYMENT_METHODS[p.method]}</TD><TD>{p.reference ?? "—"}</TD><TD className="text-right font-medium text-emerald-600">{formatMoney(p.amount)}</TD></TR>)}
          </tbody></Table> : <EmptyState title="Aucun paiement" />)}
        </CardContent>
      </Card>
      <CustomerForm open={editOpen} onClose={() => setEditOpen(false)} customer={c} onSaved={() => data.reload()} />
    </div>
  );
}
