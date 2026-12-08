import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Truck, Pencil, Trash2, PackageCheck, CreditCard, Ban, Printer, Eye, ClipboardList } from "lucide-react";
import { supabase, errorMessage, newIdempotencyKey } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useDebounced, useProductsList, useSuppliersList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type Supplier } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { PaymentDialog } from "@/components/PaymentDialog";
import { generatePDF } from "@/lib/pdf";
import { formatDate, formatMoney, formatNumber, PAYMENT_STATUS } from "@/lib/format";

function SupplierForm({ open, onClose, supplier, onSaved }: { open: boolean; onClose: () => void; supplier: Supplier | null; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const empty = { name: "", contact_name: "", email: "", phone: "", address: "", notes: "" };
  const [f, setF] = React.useState(empty);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (open) setF(supplier ? { name: supplier.name, contact_name: supplier.contact_name ?? "", email: supplier.email ?? "", phone: supplier.phone ?? "", address: supplier.address ?? "", notes: supplier.notes ?? "" } : empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplier]);
  const save = async () => {
    if (f.name.trim().length < 2) return toast.error("Nom obligatoire");
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) return toast.error("Email invalide");
    setSaving(true);
    const payload = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim() || null]));
    const { error } = supplier
      ? await supabase.from("suppliers").update(payload).eq("id", supplier.id).eq("organization_id", orgId)
      : await supabase.from("suppliers").insert({ ...payload, organization_id: orgId });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success(supplier ? "Fournisseur modifié" : "Fournisseur ajouté");
    onSaved();
    onClose();
  };
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open={open} onClose={onClose} title={supplier ? "Modifier le fournisseur" : "Nouveau fournisseur"}
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Raison sociale" required className="sm:col-span-2"><Input value={f.name} onChange={set("name")} autoFocus /></Field>
        <Field label="Contact"><Input value={f.contact_name} onChange={set("contact_name")} /></Field>
        <Field label="Téléphone"><Input value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
        <Field label="Adresse"><Input value={f.address} onChange={set("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={f.notes} onChange={set("notes")} /></Field>
      </div>
    </Dialog>
  );
}

function SuppliersTab() {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Supplier | null>(null);
  const [deleting, setDeleting] = React.useState<Supplier | null>(null);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q]);
  const list = useAsync(async () => {
    let query = supabase.from("suppliers").select("*", { count: "exact" }).eq("organization_id", orgId).order("name");
    if (q) query = query.or(`name.ilike.%${q}%,contact_name.ilike.%${q}%,phone.ilike.%${q}%`);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as Supplier[], count: count ?? 0 };
  }, [orgId, q, page]);
  const debts = useAsync(async () => {
    const { data } = await supabase.from("purchase_orders").select("supplier_id, total, amount_paid").eq("organization_id", orgId).neq("status", "cancelled");
    const m = new Map<string, number>();
    (data ?? []).forEach((r) => m.set(r.supplier_id, (m.get(r.supplier_id) ?? 0) + Number(r.total) - Number(r.amount_paid)));
    return m;
  }, [orgId]);
  const doDelete = async () => {
    if (!deleting) return;
    const { error } = await supabase.from("suppliers").delete().eq("id", deleting.id).eq("organization_id", orgId);
    setDeleting(null);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    toast.success("Fournisseur supprimé");
    list.reload();
  };
  return (
    <Card>
      <div className="flex flex-col md:flex-row gap-3 p-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Nom, contact, téléphone…" className="flex-1" />
        {can(PERMS.purchases) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Fournisseur</Button>}
      </div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={Truck} title="Aucun fournisseur" /> : (
        <Table>
          <THead><tr><TH>Fournisseur</TH><TH>Contact</TH><TH>Téléphone / Email</TH><TH className="text-right">Dû au fournisseur</TH><TH className="w-24"></TH></tr></THead>
          <tbody>{list.data.rows.map((s) => (
            <TR key={s.id}>
              <TD><p className="font-medium">{s.name}</p><p className="text-xs text-slate-500">{s.address}</p></TD>
              <TD>{s.contact_name ?? "—"}</TD>
              <TD><p>{s.phone ?? "—"}</p><p className="text-xs text-slate-500">{s.email}</p></TD>
              <TD className="text-right">{(debts.data?.get(s.id) ?? 0) > 0 ? <span className="font-semibold text-red-600">{formatMoney(debts.data?.get(s.id))}</span> : "—"}</TD>
              <TD><div className="flex justify-end gap-1">{can(PERMS.purchases) && <>
                <Button variant="ghost" size="icon" onClick={() => { setEditing(s); setFormOpen(true); }} aria-label="Modifier"><Pencil /></Button>
                <Button variant="ghost" size="icon" onClick={() => setDeleting(s)} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button></>}</div></TD>
            </TR>
          ))}</tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      <SupplierForm open={formOpen} onClose={() => setFormOpen(false)} supplier={editing} onSaved={list.reload} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} title="Supprimer le fournisseur" message={<>Supprimer <b>{deleting?.name}</b> ?</>} />
    </Card>
  );
}

function POForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const suppliers = useSuppliersList();
  const products = useProductsList(false);
  const [supplier, setSupplier] = React.useState("");
  const [lines, setLines] = React.useState<{ product_id: string; quantity: number; unit_cost: number }[]>([]);
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const keyRef = React.useRef(newIdempotencyKey());
  React.useEffect(() => { if (open) { setSupplier(""); setLines([{ product_id: "", quantity: 1, unit_cost: 0 }]); setNotes(""); keyRef.current = newIdempotencyKey(); } }, [open]);
  const setLine = (i: number, patch: Partial<(typeof lines)[0]>) => setLines(lines.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
  const save = async () => {
    if (!supplier) return toast.error("Sélectionnez un fournisseur");
    const valid = lines.filter((l) => l.product_id);
    if (!valid.length) return toast.error("Ajoutez au moins un produit");
    if (valid.some((l) => !(l.quantity > 0) || l.unit_cost < 0)) return toast.error("Quantité ou coût invalide");
    setSaving(true);
    const { error } = await supabase.rpc("create_purchase_order", { p_org: orgId, p_supplier: supplier, p_items: valid, p_notes: notes || null, p_idempotency_key: keyRef.current });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success("Bon de commande créé");
    onSaved();
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Nouveau bon de commande" size="xl"
      footer={<><span className="mr-auto text-sm self-center">Total : <b>{formatMoney(total)}</b></span><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Créer la commande</Button></>}>
      <div className="space-y-4">
        <Field label="Fournisseur" required><Select value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="">— Sélectionner —</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <div className="space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-12 sm:col-span-6"><Select value={l.product_id} onChange={(e) => { const p = products.data?.find((x) => x.id === e.target.value); setLine(i, { product_id: e.target.value, unit_cost: Number(p?.purchase_price ?? 0) }); }}><option value="">— Produit —</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
              <div className="col-span-4 sm:col-span-2"><Input type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} placeholder="Qté" /></div>
              <div className="col-span-5 sm:col-span-3"><Input type="number" min="0" value={l.unit_cost} onChange={(e) => setLine(i, { unit_cost: Number(e.target.value) })} placeholder="Coût unitaire" /></div>
              <div className="col-span-3 sm:col-span-1 flex justify-end"><Button variant="ghost" size="icon" onClick={() => setLines(lines.filter((_, idx) => idx !== i))} aria-label="Retirer"><Trash2 className="text-red-500" /></Button></div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines([...lines, { product_id: "", quantity: 1, unit_cost: 0 }])}><Plus /> Ajouter une ligne</Button>
        </div>
        <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

interface PO { id: string; number: string; order_date: string; received_at: string | null; status: string; total: number; amount_paid: number; payment_status: string; notes: string | null; suppliers: { name: string; phone: string | null; email: string | null; address: string | null } | null }

function OrdersTab() {
  const { orgId, org, can } = useOrg();
  const toast = useToast();
  const [status, setStatus] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [formOpen, setFormOpen] = React.useState(false);
  const [paying, setPaying] = React.useState<PO | null>(null);
  const [receiving, setReceiving] = React.useState<PO | null>(null);
  const [viewing, setViewing] = React.useState<PO | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => setPage(0), [status]);
  const list = useAsync(async () => {
    let query = supabase.from("purchase_orders").select("*, suppliers(name, phone, email, address)", { count: "exact" }).eq("organization_id", orgId).order("created_at", { ascending: false });
    if (status) query = query.eq("status", status);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as PO[], count: count ?? 0 };
  }, [orgId, status, page]);
  const items = useAsync(async () => {
    if (!viewing) return [];
    const { data } = await supabase.from("purchase_order_items").select("*, products(name, unit)").eq("purchase_order_id", viewing.id).eq("organization_id", orgId);
    return (data ?? []) as { id: string; quantity: number; unit_cost: number; total: number; products: { name: string; unit: string } | null }[];
  }, [viewing?.id]);

  const receive = async () => {
    if (!receiving) return;
    setBusy(true);
    const { error } = await supabase.rpc("receive_purchase_order", { p_po: receiving.id, p_update_cost: true });
    setBusy(false);
    setReceiving(null);
    if (error) return toast.error("Réception impossible", errorMessage(error));
    toast.success("Marchandises réceptionnées", "Le stock a été augmenté.");
    list.reload();
  };
  const cancel = async (po: PO) => {
    const { error } = await supabase.rpc("cancel_purchase_order", { p_po: po.id });
    if (error) return toast.error("Annulation impossible", errorMessage(error));
    toast.success("Commande annulée");
    setViewing(null);
    list.reload();
  };
  const pdf = (po: PO) => generatePDF(org, {
    kind: "BON DE COMMANDE", number: po.number, date: po.order_date, customer: po.suppliers,
    items: (items.data ?? []).map((i) => ({ description: i.products?.name ?? "", quantity: i.quantity, unit_price: i.unit_cost, total: i.total })),
    subtotal: Number(po.total), total: Number(po.total), amountPaid: Number(po.amount_paid), notes: po.notes,
  });
  const statusBadge = (s: string) => s === "received" ? <Badge tone="green">Réceptionnée</Badge> : s === "cancelled" ? <Badge>Annulée</Badge> : s === "draft" ? <Badge tone="violet">Brouillon</Badge> : <Badge tone="blue">Commandée</Badge>;

  return (
    <Card>
      <div className="flex flex-col md:flex-row gap-3 p-4">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="md:w-52"><option value="">Tous les statuts</option><option value="ordered">Commandées</option><option value="received">Réceptionnées</option><option value="cancelled">Annulées</option></Select>
        <div className="flex-1" />
        {can(PERMS.purchases) && <Button onClick={() => setFormOpen(true)}><Plus /> Bon de commande</Button>}
      </div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={ClipboardList} title="Aucune commande fournisseur" /> : (
        <Table>
          <THead><tr><TH>N°</TH><TH>Fournisseur</TH><TH>Date</TH><TH className="text-right">Total</TH><TH className="text-right">Payé</TH><TH>Réception</TH><TH>Paiement</TH><TH className="w-32"></TH></tr></THead>
          <tbody>{list.data.rows.map((po) => (
            <TR key={po.id}>
              <TD className="font-semibold text-sky-700">{po.number}</TD>
              <TD>{po.suppliers?.name ?? "—"}</TD>
              <TD>{formatDate(po.order_date)}</TD>
              <TD className="text-right font-medium">{formatMoney(po.total)}</TD>
              <TD className="text-right">{formatMoney(po.amount_paid)}</TD>
              <TD>{statusBadge(po.status)}</TD>
              <TD>{po.status !== "cancelled" && <Badge tone={PAYMENT_STATUS[po.payment_status].tone}>{PAYMENT_STATUS[po.payment_status].label}</Badge>}</TD>
              <TD><div className="flex justify-end gap-1">
                <Button variant="ghost" size="icon" title="Détails" onClick={() => setViewing(po)}><Eye /></Button>
                {can(PERMS.purchases) && po.status === "ordered" && <Button variant="ghost" size="icon" title="Réceptionner" onClick={() => setReceiving(po)}><PackageCheck className="text-emerald-600" /></Button>}
                {can(PERMS.purchases) && po.status !== "cancelled" && po.payment_status !== "paid" && <Button variant="ghost" size="icon" title="Payer" onClick={() => setPaying(po)}><CreditCard /></Button>}
              </div></TD>
            </TR>
          ))}</tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      <POForm open={formOpen} onClose={() => setFormOpen(false)} onSaved={list.reload} />
      {paying && <PaymentDialog open onClose={() => setPaying(null)} targetType="purchase_order" targetId={paying.id} remaining={Number(paying.total) - Number(paying.amount_paid)} label={`Commande ${paying.number} · ${paying.suppliers?.name ?? ""}`} onSaved={list.reload} />}
      <ConfirmDialog open={!!receiving} onClose={() => setReceiving(null)} onConfirm={receive} loading={busy} destructive={false} confirmLabel="Réceptionner"
        title="Réception de marchandises" message={<>Confirmer la réception de <b>{receiving?.number}</b> ? Les quantités seront ajoutées au stock et les prix d'achat mis à jour.</>} />
      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={`Commande ${viewing?.number ?? ""}`} description={viewing?.suppliers?.name} size="lg"
        footer={viewing && <>
          {can(PERMS.purchases) && viewing.status === "ordered" && Number(viewing.amount_paid) === 0 && <Button variant="outline" onClick={() => cancel(viewing)}><Ban className="text-red-500" /> Annuler</Button>}
          <Button variant="outline" onClick={() => pdf(viewing)} disabled={items.loading}><Printer /> PDF</Button>
        </>}>
        {items.loading ? <TableSkeleton rows={3} cols={3} /> : (
          <div className="-mx-4 sm:-mx-6">
            <Table>
              <THead><tr><TH>Produit</TH><TH className="text-right">Qté</TH><TH className="text-right">Coût unit.</TH><TH className="text-right">Total</TH></tr></THead>
              <tbody>{(items.data ?? []).map((i) => <TR key={i.id}><TD>{i.products?.name}</TD><TD className="text-right">{formatNumber(i.quantity, 3)} {i.products?.unit}</TD><TD className="text-right">{formatMoney(i.unit_cost)}</TD><TD className="text-right font-medium">{formatMoney(i.total)}</TD></TR>)}</tbody>
            </Table>
            <div className="px-6 pt-4 text-sm space-y-1">
              <div className="flex justify-between"><span className="text-slate-500">Total</span><b>{formatMoney(viewing?.total)}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Payé</span><b className="text-emerald-600">{formatMoney(viewing?.amount_paid)}</b></div>
              {viewing?.received_at && <p className="text-xs text-slate-500">Réceptionnée le {formatDate(viewing.received_at)}</p>}
              {viewing?.notes && <p className="text-slate-600 pt-2">{viewing.notes}</p>}
            </div>
          </div>
        )}
      </Dialog>
    </Card>
  );
}

export default function SuppliersPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "suppliers" | "orders") || "suppliers";
  return (
    <div>
      <PageHeader title="Fournisseurs" description="Annuaire, bons de commande, réceptions et règlements fournisseurs." />
      <div className="mb-4"><Tabs value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: "suppliers", label: "Annuaire" }, { value: "orders", label: "Bons de commande" }]} /></div>
      {tab === "suppliers" ? <SuppliersTab /> : <OrdersTab />}
    </div>
  );
}
