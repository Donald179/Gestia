import * as React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Receipt, Pencil, Trash2, TrendingUp, TrendingDown, Wallet, AlertCircle, Download, HandCoins } from "lucide-react";
import { supabase, errorMessage, newIdempotencyKey } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useCategories, useDebounced, useSuppliersList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { CategoryManager } from "@/components/CategoryManager";
import { DateRangeFilter, defaultRange, type Range } from "@/components/DateRange";
import { dayEndUTC, dayStartUTC, downloadCSV, formatDate, formatDateTime, formatMoney, PAYMENT_METHODS, PAYMENT_STATUS, todayISO } from "@/lib/format";
import { KpiCard } from "./Dashboard";

interface Expense { id: string; description: string; amount: number; expense_date: string; payment_method: string; reference: string | null; category_id: string | null; supplier_id: string | null; categories: { name: string } | null; suppliers: { name: string } | null }

function ExpenseForm({ open, onClose, expense, onSaved }: { open: boolean; onClose: () => void; expense: Expense | null; onSaved: () => void }) {
  const { orgId, user } = useOrg();
  const toast = useToast();
  const cats = useCategories("expense");
  const suppliers = useSuppliersList();
  const empty = { description: "", amount: "", expense_date: todayISO(), payment_method: "cash", reference: "", category_id: "", supplier_id: "" };
  const [f, setF] = React.useState(empty);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (open) setF(expense ? { description: expense.description, amount: String(expense.amount), expense_date: expense.expense_date, payment_method: expense.payment_method, reference: expense.reference ?? "", category_id: expense.category_id ?? "", supplier_id: expense.supplier_id ?? "" } : empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense]);
  const save = async () => {
    if (f.description.trim().length < 2) return toast.error("Description obligatoire");
    if (!(Number(f.amount) > 0)) return toast.error("Montant invalide");
    setSaving(true);
    const payload = { description: f.description.trim(), amount: Number(f.amount), expense_date: f.expense_date, payment_method: f.payment_method, reference: f.reference || null, category_id: f.category_id || null, supplier_id: f.supplier_id || null };
    const { error } = expense
      ? await supabase.from("expenses").update(payload).eq("id", expense.id).eq("organization_id", orgId)
      : await supabase.from("expenses").insert({ ...payload, organization_id: orgId, created_by: user.id });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success(expense ? "Dépense modifiée" : "Dépense enregistrée");
    onSaved();
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={expense ? "Modifier la dépense" : "Nouvelle dépense"}
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Description" required className="sm:col-span-2"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} autoFocus placeholder="Ex : Facture SONABEL juin" /></Field>
        <Field label="Montant (FCFA)" required><Input type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Date"><Input type="date" value={f.expense_date} max={todayISO()} onChange={(e) => setF({ ...f, expense_date: e.target.value })} /></Field>
        <Field label="Catégorie"><Select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">— Aucune —</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Fournisseur"><Select value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}><option value="">— Aucun —</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Mode de paiement"><Select value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Référence / pièce"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function IncomeForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const cats = useCategories("income");
  const [f, setF] = React.useState({ description: "", amount: "", date: todayISO(), method: "cash", reference: "", category: "" });
  const [saving, setSaving] = React.useState(false);
  const keyRef = React.useRef(newIdempotencyKey());
  React.useEffect(() => { if (open) { setF({ description: "", amount: "", date: todayISO(), method: "cash", reference: "", category: "" }); keyRef.current = newIdempotencyKey(); } }, [open]);
  const save = async () => {
    if (f.description.trim().length < 2) return toast.error("Description obligatoire");
    if (!(Number(f.amount) > 0)) return toast.error("Montant invalide");
    setSaving(true);
    const { error } = await supabase.rpc("record_payment", {
      p_org: orgId, p_target_type: "income", p_target_id: null, p_amount: Number(f.amount), p_method: f.method, p_reference: f.reference || null,
      p_paid_at: f.date === todayISO() ? new Date().toISOString() : `${f.date}T12:00:00Z`, p_idempotency_key: keyRef.current, p_description: f.description.trim(), p_category: f.category || null,
    });
    setSaving(false);
    if (error) return toast.error("Erreur", errorMessage(error));
    toast.success("Revenu enregistré");
    onSaved();
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title="Enregistrer un revenu" description="Revenu hors ventes et factures (apport, subvention, location…)"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Description" required className="sm:col-span-2"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} autoFocus /></Field>
        <Field label="Montant (FCFA)" required><Input type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Date"><Input type="date" value={f.date} max={todayISO()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Catégorie"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">— Aucune —</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Mode"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Référence" className="sm:col-span-2"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function ExpensesTab({ range, autoOpen }: { range: Range; autoOpen: boolean }) {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const cats = useCategories("expense");
  const [search, setSearch] = React.useState("");
  const [cat, setCat] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [formOpen, setFormOpen] = React.useState(autoOpen);
  const [editing, setEditing] = React.useState<Expense | null>(null);
  const [deleting, setDeleting] = React.useState<Expense | null>(null);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, cat, range]);
  const list = useAsync(async () => {
    let query = supabase.from("expenses").select("*, categories(name), suppliers(name)", { count: "exact" }).eq("organization_id", orgId)
      .gte("expense_date", range.from).lte("expense_date", range.to).order("expense_date", { ascending: false }).order("created_at", { ascending: false });
    if (q) query = query.ilike("description", `%${q}%`);
    if (cat) query = query.eq("category_id", cat);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as Expense[], count: count ?? 0 };
  }, [orgId, q, cat, page, range.from, range.to]);
  const doDelete = async () => {
    if (!deleting) return;
    const { error } = await supabase.from("expenses").delete().eq("id", deleting.id).eq("organization_id", orgId);
    setDeleting(null);
    if (error) return toast.error("Suppression impossible", errorMessage(error));
    toast.success("Dépense supprimée");
    list.reload();
  };
  return (
    <Card>
      <div className="flex flex-col md:flex-row gap-3 p-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Rechercher une dépense…" className="flex-1" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="md:w-48"><option value="">Toutes catégories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        {can(PERMS.finance) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Dépense</Button>}
      </div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={Receipt} title="Aucune dépense sur la période" /> : (
        <Table>
          <THead><tr><TH>Date</TH><TH>Description</TH><TH>Catégorie</TH><TH>Mode</TH><TH className="text-right">Montant</TH><TH className="w-24"></TH></tr></THead>
          <tbody>{list.data.rows.map((e) => (
            <TR key={e.id}>
              <TD className="whitespace-nowrap">{formatDate(e.expense_date)}</TD>
              <TD><p className="font-medium">{e.description}</p>{(e.suppliers?.name || e.reference) && <p className="text-xs text-slate-500">{[e.suppliers?.name, e.reference].filter(Boolean).join(" · ")}</p>}</TD>
              <TD>{e.categories?.name ? <Badge>{e.categories.name}</Badge> : "—"}</TD>
              <TD>{PAYMENT_METHODS[e.payment_method] ?? e.payment_method}</TD>
              <TD className="text-right font-semibold text-red-600">{formatMoney(e.amount)}</TD>
              <TD><div className="flex justify-end gap-1">{can(PERMS.deleteRecords) && <>
                <Button variant="ghost" size="icon" onClick={() => { setEditing(e); setFormOpen(true); }} aria-label="Modifier"><Pencil /></Button>
                <Button variant="ghost" size="icon" onClick={() => setDeleting(e)} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button></>}</div></TD>
            </TR>
          ))}</tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      <ExpenseForm open={formOpen} onClose={() => setFormOpen(false)} expense={editing} onSaved={list.reload} />
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} title="Supprimer la dépense" message={<>Supprimer « {deleting?.description} » ?</>} />
    </Card>
  );
}

function PaymentsTab({ range }: { range: Range }) {
  const { orgId, can } = useOrg();
  const [direction, setDirection] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [incomeOpen, setIncomeOpen] = React.useState(false);
  React.useEffect(() => setPage(0), [direction, range]);
  const list = useAsync(async () => {
    let query = supabase.from("payments").select("id, amount, direction, method, paid_at, reference, description, customers(name), suppliers(name), sales(number), invoices(number), purchase_orders(number), categories(name)", { count: "exact" })
      .eq("organization_id", orgId).gte("paid_at", dayStartUTC(range.from)).lte("paid_at", dayEndUTC(range.to)).order("paid_at", { ascending: false });
    if (direction) query = query.eq("direction", direction);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as unknown as { id: string; amount: number; direction: string; method: string; paid_at: string; reference: string | null; description: string | null; customers: { name: string } | null; suppliers: { name: string } | null; sales: { number: string } | null; invoices: { number: string } | null; purchase_orders: { number: string } | null; categories: { name: string } | null }[], count: count ?? 0 };
  }, [orgId, direction, page, range.from, range.to]);
  return (
    <Card>
      <div className="flex flex-col md:flex-row gap-3 p-4">
        <Select value={direction} onChange={(e) => setDirection(e.target.value)} className="md:w-56"><option value="">Entrées et sorties</option><option value="in">Encaissements</option><option value="out">Décaissements fournisseurs</option></Select>
        <div className="flex-1" />
        {can(PERMS.finance) && <Button onClick={() => setIncomeOpen(true)}><HandCoins /> Autre revenu</Button>}
      </div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={Wallet} title="Aucun mouvement de trésorerie" /> : (
        <Table>
          <THead><tr><TH>Date</TH><TH>Libellé</TH><TH>Tiers</TH><TH>Mode</TH><TH className="text-right">Montant</TH></tr></THead>
          <tbody>{list.data.rows.map((p) => (
            <TR key={p.id}>
              <TD className="whitespace-nowrap">{formatDateTime(p.paid_at)}</TD>
              <TD><p className="font-medium">{p.sales?.number ?? p.invoices?.number ?? p.purchase_orders?.number ?? p.description ?? "Paiement"}</p><p className="text-xs text-slate-500">{p.categories?.name ?? (p.sales ? "Vente" : p.invoices ? "Facture" : p.purchase_orders ? "Achat fournisseur" : "Revenu divers")}{p.reference && ` · ${p.reference}`}</p></TD>
              <TD>{p.customers?.name ?? p.suppliers?.name ?? "—"}</TD>
              <TD>{PAYMENT_METHODS[p.method]}</TD>
              <TD className={`text-right font-semibold ${p.direction === "in" ? "text-emerald-600" : "text-red-600"}`}>{p.direction === "in" ? "+" : "−"}{formatMoney(p.amount)}</TD>
            </TR>
          ))}</tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      <IncomeForm open={incomeOpen} onClose={() => setIncomeOpen(false)} onSaved={list.reload} />
    </Card>
  );
}

function DebtsTab() {
  const { orgId } = useOrg();
  const list = useAsync(async () => {
    const [s, i] = await Promise.all([
      supabase.from("sales").select("id, number, sale_date, total, amount_paid, payment_status, customers(name, phone)").eq("organization_id", orgId).eq("status", "confirmed").neq("payment_status", "paid").order("sale_date"),
      supabase.from("invoices").select("id, number, issue_date, due_date, total, amount_paid, payment_status, customers(name, phone)").eq("organization_id", orgId).eq("status", "issued").neq("payment_status", "paid").order("issue_date"),
    ]);
    if (s.error) throw s.error;
    type Row = { id: string; number: string; date: string; due: string | null; total: number; paid: number; status: string; customer: { name: string; phone: string | null } | null; link: string; kind: string };
    const rows: Row[] = [
      ...((s.data ?? []) as unknown as { id: string; number: string; sale_date: string; total: number; amount_paid: number; payment_status: string; customers: { name: string; phone: string | null } | null }[]).map((x) => ({ id: x.id, number: x.number, date: x.sale_date, due: null, total: Number(x.total), paid: Number(x.amount_paid), status: x.payment_status, customer: x.customers, link: `/ventes/${x.id}`, kind: "Vente" })),
      ...((i.data ?? []) as unknown as { id: string; number: string; issue_date: string; due_date: string | null; total: number; amount_paid: number; payment_status: string; customers: { name: string; phone: string | null } | null }[]).map((x) => ({ id: x.id, number: x.number, date: x.issue_date, due: x.due_date, total: Number(x.total), paid: Number(x.amount_paid), status: x.payment_status, customer: x.customers, link: `/factures/facture/${x.id}`, kind: "Facture" })),
    ];
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [orgId]);
  const total = (list.data ?? []).reduce((s, r) => s + r.total - r.paid, 0);
  return (
    <Card>
      <div className="flex items-center justify-between p-4">
        <p className="text-sm text-slate-500">Total des créances : <b className="text-amber-600 text-base">{formatMoney(total)}</b></p>
        <Button variant="outline" size="sm" onClick={() => downloadCSV("creances.csv", (list.data ?? []).map((r) => ({ Document: r.number, Type: r.kind, Client: r.customer?.name, Date: r.date, Total: r.total, Payé: r.paid, Reste: r.total - r.paid })))}><Download /> CSV</Button>
      </div>
      {list.loading ? <TableSkeleton /> : !list.data?.length ? <EmptyState icon={AlertCircle} title="Aucune créance" description="Tous vos clients sont à jour 🎉" /> : (
        <Table>
          <THead><tr><TH>Document</TH><TH>Client</TH><TH>Date</TH><TH>Échéance</TH><TH className="text-right">Total</TH><TH className="text-right">Reste dû</TH><TH>Statut</TH></tr></THead>
          <tbody>{list.data.map((r) => (
            <TR key={r.id}>
              <TD><Link to={r.link} className="font-semibold text-sky-700 hover:underline">{r.number}</Link><p className="text-xs text-slate-500">{r.kind}</p></TD>
              <TD><p>{r.customer?.name ?? "Client comptoir"}</p><p className="text-xs text-slate-500">{r.customer?.phone}</p></TD>
              <TD>{formatDate(r.date)}</TD>
              <TD className={r.due && r.due < todayISO() ? "text-red-600 font-medium" : ""}>{formatDate(r.due)}</TD>
              <TD className="text-right">{formatMoney(r.total)}</TD>
              <TD className="text-right font-semibold text-amber-600">{formatMoney(r.total - r.paid)}</TD>
              <TD><Badge tone={PAYMENT_STATUS[r.status].tone}>{PAYMENT_STATUS[r.status].label}</Badge></TD>
            </TR>
          ))}</tbody>
        </Table>
      )}
    </Card>
  );
}

export default function FinancePage() {
  const { orgId } = useOrg();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "expenses" | "payments" | "debts" | "categories") || (params.get("nouveau") === "expense" ? "expenses" : "payments");
  const [range, setRange] = React.useState<Range>(defaultRange());
  const summary = useAsync(async () => {
    const { data, error } = await supabase.rpc("dashboard_stats", { p_org: orgId, p_from: range.from, p_to: range.to });
    if (error) throw error;
    const { data: out } = await supabase.from("payments").select("amount").eq("organization_id", orgId).eq("direction", "out").gte("paid_at", dayStartUTC(range.from)).lte("paid_at", dayEndUTC(range.to));
    return { ...(data as { collected: number; expenses: number; outstanding: number; profit: number }), supplierPaid: (out ?? []).reduce((s, r) => s + Number(r.amount), 0) };
  }, [orgId, range.from, range.to]);
  const s = summary.data;
  const net = s ? Number(s.collected) - Number(s.expenses) - s.supplierPaid : 0;
  return (
    <div>
      <PageHeader title="Finances" description="Trésorerie, dépenses, revenus et créances clients." actions={<DateRangeFilter value={range} onChange={setRange} />} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Encaissements" value={formatMoney(s?.collected)} icon={TrendingUp} tone="green" loading={summary.loading} />
        <KpiCard label="Dépenses + achats payés" value={formatMoney(s ? Number(s.expenses) + s.supplierPaid : 0)} icon={TrendingDown} tone="red" loading={summary.loading} sub={s ? `Dépenses ${formatMoney(s.expenses)} · Fournisseurs ${formatMoney(s.supplierPaid)}` : undefined} />
        <KpiCard label="Flux de trésorerie net" value={formatMoney(net)} icon={Wallet} tone={net >= 0 ? "sky" : "red"} loading={summary.loading} />
        <KpiCard label="Créances clients" value={formatMoney(s?.outstanding)} icon={AlertCircle} tone="amber" loading={summary.loading} />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={(v) => setParams({ tab: v })} tabs={[{ value: "payments", label: "Trésorerie" }, { value: "expenses", label: "Dépenses" }, { value: "debts", label: "Créances clients" }, { value: "categories", label: "Catégories" }]} /></div>
      {tab === "expenses" && <ExpensesTab range={range} autoOpen={params.get("nouveau") === "expense"} />}
      {tab === "payments" && <PaymentsTab range={range} />}
      {tab === "debts" && <DebtsTab />}
      {tab === "categories" && <div className="grid lg:grid-cols-2 gap-6"><CategoryManager type="expense" title="Catégories de dépenses" /><CategoryManager type="income" title="Catégories de revenus" /></div>}
    </div>
  );
}
