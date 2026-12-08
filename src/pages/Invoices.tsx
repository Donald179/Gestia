import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, FileText, Trash2, ArrowLeft, Printer, CreditCard, Ban, ArrowRightLeft, Package, Wrench, PenLine, Send, Check, X } from "lucide-react";
import { supabase, errorMessage, newIdempotencyKey } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useCustomersList, useDebounced, useProductsList, useServicesList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type DocItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { PaymentDialog } from "@/components/PaymentDialog";
import { generatePDF } from "@/lib/pdf";
import { addDaysISO, formatDate, formatMoney, formatNumber, PAYMENT_METHODS, PAYMENT_STATUS, QUOTE_STATUS, todayISO } from "@/lib/format";

type Kind = "invoice" | "quote";

function InvoiceBadge({ status, payment, due }: { status: string; payment: string; due?: string | null }) {
  if (status === "cancelled") return <Badge tone="slate">Annulée</Badge>;
  if (payment !== "paid" && due && due < todayISO()) return <Badge tone="red">En retard</Badge>;
  return <Badge tone={PAYMENT_STATUS[payment].tone}>{PAYMENT_STATUS[payment].label}</Badge>;
}

export default function InvoicesPage() {
  const { orgId, can } = useOrg();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Kind) || "invoice";
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [page, setPage] = React.useState(0);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, status, tab]);
  React.useEffect(() => {
    const n = params.get("nouveau");
    if (n === "invoice" || n === "quote") navigate(`/factures/nouveau/${n}`, { replace: true });
  }, [params, navigate]);

  const list = useAsync(async () => {
    const table = tab === "invoice" ? "invoices" : "quotes";
    const cols = tab === "invoice" ? "id, number, issue_date, due_date, total, amount_paid, status, payment_status, customers(name)" : "id, number, issue_date, valid_until, total, status, customers(name)";
    let query = supabase.from(table).select(cols, { count: "exact" }).eq("organization_id", orgId).order("created_at", { ascending: false });
    if (q) query = query.ilike("number", `%${q}%`);
    if (tab === "invoice") {
      if (status === "cancelled") query = query.eq("status", "cancelled");
      else if (status === "overdue") query = query.eq("status", "issued").neq("payment_status", "paid").lt("due_date", todayISO());
      else if (status) query = query.eq("status", "issued").eq("payment_status", status);
    } else if (status) query = query.eq("status", status);
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: (data ?? []) as unknown as Record<string, never>[], count: count ?? 0 };
  }, [orgId, tab, q, status, page]);

  const summary = useAsync(async () => {
    const { data } = await supabase.from("invoices").select("total, amount_paid, payment_status, due_date").eq("organization_id", orgId).eq("status", "issued");
    const rows = data ?? [];
    return {
      billed: rows.reduce((s, r) => s + Number(r.total), 0),
      paid: rows.reduce((s, r) => s + Number(r.amount_paid), 0),
      overdue: rows.filter((r) => r.payment_status !== "paid" && r.due_date && r.due_date < todayISO()).reduce((s, r) => s + Number(r.total) - Number(r.amount_paid), 0),
    };
  }, [orgId, list.data]);

  return (
    <div>
      <PageHeader title="Devis & factures" description="Créez des devis, convertissez-les et suivez les règlements."
        actions={can(PERMS.sell) && <>
          <Link to="/factures/nouveau/quote"><Button variant="outline"><Plus /> Devis</Button></Link>
          <Link to="/factures/nouveau/invoice"><Button><Plus /> Facture</Button></Link>
        </>} />
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        {[{ l: "Total facturé", v: summary.data?.billed, c: "text-slate-900" }, { l: "Encaissé", v: summary.data?.paid, c: "text-emerald-600" }, { l: "En retard", v: summary.data?.overdue, c: "text-red-600" }].map((k) => (
          <Card key={k.l} className="p-5"><p className="text-sm text-slate-500">{k.l}</p><p className={`text-2xl font-bold mt-1 ${k.c}`}>{formatMoney(k.v)}</p></Card>
        ))}
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={(v) => { setStatus(""); setParams({ tab: v }); }} tabs={[{ value: "invoice", label: "Factures" }, { value: "quote", label: "Devis" }]} /></div>
      <Card>
        <div className="flex flex-col md:flex-row gap-3 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Numéro…" className="flex-1" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="md:w-52">
            <option value="">Tous les statuts</option>
            {tab === "invoice" ? <><option value="unpaid">Impayées</option><option value="partial">Partiellement payées</option><option value="paid">Payées</option><option value="overdue">En retard</option><option value="cancelled">Annulées</option></>
              : Object.entries(QUOTE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </div>
        {list.error && <p className="px-4 pb-4 text-sm text-red-600">{list.error}</p>}
        {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? (
          <EmptyState icon={FileText} title={tab === "invoice" ? "Aucune facture" : "Aucun devis"} action={can(PERMS.sell) ? <Link to={`/factures/nouveau/${tab}`}><Button><Plus /> Créer</Button></Link> : undefined} />
        ) : (
          <Table>
            <THead><tr><TH>N°</TH><TH>Client</TH><TH>Date</TH><TH>{tab === "invoice" ? "Échéance" : "Validité"}</TH><TH className="text-right">Total</TH>{tab === "invoice" && <TH className="text-right">Reste</TH>}<TH>Statut</TH></tr></THead>
            <tbody>
              {list.data.rows.map((r: Record<string, never>) => {
                const d = r as unknown as { id: string; number: string; issue_date: string; due_date?: string; valid_until?: string; total: number; amount_paid?: number; status: string; payment_status?: string; customers: { name: string } | null };
                return (
                  <TR key={d.id} className="cursor-pointer" onClick={() => navigate(`/factures/${tab === "invoice" ? "facture" : "devis"}/${d.id}`)}>
                    <TD className="font-semibold text-sky-700">{d.number}</TD>
                    <TD>{d.customers?.name ?? "—"}</TD>
                    <TD>{formatDate(d.issue_date)}</TD>
                    <TD>{formatDate(d.due_date ?? d.valid_until)}</TD>
                    <TD className="text-right font-medium">{formatMoney(d.total)}</TD>
                    {tab === "invoice" && <TD className="text-right">{d.status === "issued" && Number(d.total) - Number(d.amount_paid) > 0 ? <span className="text-amber-600 font-medium">{formatMoney(Number(d.total) - Number(d.amount_paid))}</span> : "—"}</TD>}
                    <TD>{tab === "invoice" ? <InvoiceBadge status={d.status} payment={d.payment_status!} due={d.due_date} /> : <Badge tone={QUOTE_STATUS[d.status].tone}>{QUOTE_STATUS[d.status].label}</Badge>}</TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      </Card>
    </div>
  );
}

export function DocumentEditorPage() {
  const { kind } = useParams() as { kind: Kind };
  const { orgId, org } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const customers = useCustomersList();
  const products = useProductsList(true);
  const services = useServicesList();
  const [customerId, setCustomerId] = React.useState("");
  const [items, setItems] = React.useState<DocItem[]>([]);
  const [discount, setDiscount] = React.useState("");
  const [taxRate, setTaxRate] = React.useState(String(org.default_tax_rate ?? 0));
  const [issueDate, setIssueDate] = React.useState(todayISO());
  const [dueDate, setDueDate] = React.useState(addDaysISO(todayISO(), 30));
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const keyRef = React.useRef(newIdempotencyKey());
  const isInvoice = kind === "invoice";

  const addLine = (type: DocItem["item_type"]) => setItems([...items, { item_type: type, description: "", quantity: 1, unit_price: 0, product_id: null, service_id: null }]);
  const setLine = (i: number, patch: Partial<DocItem>) => setItems(items.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const pickRef = (i: number, id: string) => {
    const l = items[i];
    if (l.item_type === "product") {
      const p = products.data?.find((x) => x.id === id);
      setLine(i, { product_id: id, description: p?.name ?? "", unit_price: Number(p?.selling_price ?? 0) });
    } else {
      const s = services.data?.find((x) => x.id === id);
      setLine(i, { service_id: id, description: s?.name ?? "", unit_price: Number(s?.price ?? 0) });
    }
  };
  const subtotal = items.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0);
  const disc = Math.min(Number(discount || 0), subtotal);
  const tax = Math.round(((subtotal - disc) * Number(taxRate || 0)) / 100);
  const total = subtotal - disc + tax;

  const save = async () => {
    if (!items.length) return toast.error("Ajoutez au moins une ligne");
    for (const l of items) {
      if (l.item_type === "product" && !l.product_id) return toast.error("Sélectionnez un produit pour chaque ligne produit");
      if (l.item_type === "service" && !l.service_id) return toast.error("Sélectionnez un service pour chaque ligne service");
      if (l.item_type === "custom" && !l.description.trim()) return toast.error("Description obligatoire pour les lignes libres");
      if (!(l.quantity > 0) || l.unit_price < 0) return toast.error("Quantité ou prix invalide");
      if (isInvoice && l.item_type === "product") {
        const p = products.data?.find((x) => x.id === l.product_id);
        if (p && l.quantity > Number(p.quantity)) return toast.error("Stock insuffisant", `${p.name} : ${formatNumber(p.quantity, 3)} disponible(s)`);
      }
    }
    if (Number(discount || 0) > subtotal) return toast.error("La remise dépasse le sous-total");
    setSaving(true);
    const { data, error } = await supabase.rpc("create_document", {
      p_org: orgId, p_kind: kind, p_customer: customerId || null, p_items: items, p_discount: disc, p_tax_rate: Number(taxRate || 0),
      p_issue_date: issueDate, p_due_date: dueDate || null, p_notes: notes || null, p_idempotency_key: keyRef.current,
    });
    setSaving(false);
    if (error) return toast.error("Enregistrement impossible", errorMessage(error));
    toast.success(isInvoice ? "Facture créée" : "Devis créé");
    navigate(`/factures/${isInvoice ? "facture" : "devis"}/${data}`);
  };

  return (
    <div className="max-w-5xl">
      <Link to={`/factures?tab=${kind}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 mb-3"><ArrowLeft className="h-4 w-4" /> Retour</Link>
      <PageHeader title={isInvoice ? "Nouvelle facture" : "Nouveau devis"} description="Combinez produits, services et lignes libres." />
      <div className="space-y-6">
        <Card className="p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Client" className="sm:col-span-2"><Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">— Sélectionner —</option>{customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Date d'émission"><Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
          <Field label={isInvoice ? "Échéance" : "Valable jusqu'au"}><Input type="date" value={dueDate} min={issueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between flex-wrap gap-2">
            <CardTitle>Lignes</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => addLine("product")}><Package /> Produit</Button>
              <Button size="sm" variant="outline" onClick={() => addLine("service")}><Wrench /> Service</Button>
              <Button size="sm" variant="outline" onClick={() => addLine("custom")}><PenLine /> Ligne libre</Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {!items.length && <p className="text-sm text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-xl">Ajoutez des produits, des services ou des lignes libres.</p>}
            {items.map((l, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-end rounded-xl border border-slate-100 p-3 bg-slate-50/40">
                <div className="col-span-12 md:col-span-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">{l.item_type === "product" ? "Produit" : l.item_type === "service" ? "Service" : "Description"}</p>
                  {l.item_type === "custom" ? <Input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="Ex : Frais de déplacement" /> : (
                    <Select value={(l.item_type === "product" ? l.product_id : l.service_id) ?? ""} onChange={(e) => pickRef(i, e.target.value)}>
                      <option value="">— Choisir —</option>
                      {l.item_type === "product" ? products.data?.map((p) => <option key={p.id} value={p.id}>{p.name} (stock {formatNumber(p.quantity, 2)})</option>) : services.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  )}
                </div>
                <div className="col-span-4 md:col-span-2"><p className="text-[11px] font-semibold uppercase text-slate-400 mb-1">Qté</p><Input type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLine(i, { quantity: Number(e.target.value) })} /></div>
                <div className="col-span-4 md:col-span-2"><p className="text-[11px] font-semibold uppercase text-slate-400 mb-1">Prix unit.</p><Input type="number" min="0" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: Number(e.target.value) })} /></div>
                <div className="col-span-8 text-right pb-2.5 font-semibold text-sm md:col-span-2">{formatMoney(l.quantity * l.unit_price)}</div>
                <div className="col-span-4 flex justify-end md:col-span-1"><Button variant="ghost" size="icon" onClick={() => setItems(items.filter((_, idx) => idx !== i))} aria-label="Supprimer"><Trash2 className="text-red-500" /></Button></div>
              </div>
            ))}
          </CardContent>
        </Card>
        <div className="grid md:grid-cols-2 gap-6">
          <Card className="p-5 space-y-4">
            <Field label="Notes / conditions"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Conditions de paiement, garantie…" /></Field>
            {isInvoice && <p className="text-xs text-slate-500 bg-sky-50 rounded-lg p-3">ℹ️ Les produits facturés sont déduits automatiquement du stock à la création de la facture.</p>}
          </Card>
          <Card className="p-5 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Remise (FCFA)"><Input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></Field>
              <Field label="TVA (%)"><Input type="number" min="0" max="100" step="0.01" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 space-y-1.5 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Sous-total</span><span>{formatMoney(subtotal)}</span></div>
              {disc > 0 && <div className="flex justify-between"><span className="text-slate-500">Remise</span><span>− {formatMoney(disc)}</span></div>}
              {tax > 0 && <div className="flex justify-between"><span className="text-slate-500">TVA ({taxRate}%)</span><span>{formatMoney(tax)}</span></div>}
              <div className="flex justify-between text-lg font-bold pt-1.5 border-t border-slate-200"><span>Total</span><span>{formatMoney(total)}</span></div>
            </div>
            <Button className="w-full h-11" onClick={save} loading={saving}>{isInvoice ? "Émettre la facture" : "Enregistrer le devis"}</Button>
          </Card>
        </div>
      </div>
    </div>
  );
}

export function DocumentDetailPage() {
  const { kind, id } = useParams() as { kind: "facture" | "devis"; id: string };
  const isInvoice = kind === "facture";
  const { orgId, org, can } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [payOpen, setPayOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const data = useAsync(async () => {
    const table = isInvoice ? "invoices" : "quotes";
    const itemsTable = isInvoice ? "invoice_items" : "quote_items";
    const fk = isInvoice ? "invoice_id" : "quote_id";
    const [d, items, pays] = await Promise.all([
      supabase.from(table).select("*, customers(name, phone, email, address)").eq("id", id).eq("organization_id", orgId).single(),
      supabase.from(itemsTable).select("*").eq(fk, id).eq("organization_id", orgId),
      isInvoice ? supabase.from("payments").select("id, amount, method, paid_at, reference").eq("invoice_id", id).eq("organization_id", orgId).order("paid_at") : Promise.resolve({ data: [] as { id: string; amount: number; method: string; paid_at: string; reference: string | null }[] }),
    ]);
    if (d.error) throw d.error;
    return { doc: d.data, items: items.data ?? [], payments: pays.data ?? [] };
  }, [id, orgId, isInvoice]);

  if (data.loading && !data.data) return <TableSkeleton rows={8} />;
  if (data.error || !data.data) return <EmptyState title="Document introuvable" description={data.error ?? ""} />;
  const { doc, items, payments } = data.data;
  const remaining = Number(doc.total) - Number(doc.amount_paid ?? 0);

  const pdf = () => generatePDF(org, {
    kind: isInvoice ? "FACTURE" : "DEVIS", number: doc.number, date: doc.issue_date, dueDate: isInvoice ? doc.due_date : doc.valid_until,
    customer: doc.customers, items, subtotal: Number(doc.subtotal), discount: Number(doc.discount), taxRate: Number(doc.tax_rate), tax: Number(doc.tax),
    total: Number(doc.total), amountPaid: isInvoice ? Number(doc.amount_paid) : undefined, payments, notes: doc.notes,
    status: isInvoice ? (doc.status === "cancelled" ? "Annulée" : PAYMENT_STATUS[doc.payment_status].label) : QUOTE_STATUS[doc.status].label,
  });
  const run = async (fn: () => PromiseLike<{ error: unknown; data?: unknown }>, ok: string, after?: (d: unknown) => void) => {
    setBusy(true);
    const { error, data: res } = await fn();
    setBusy(false);
    if (error) return toast.error("Opération impossible", errorMessage(error));
    toast.success(ok);
    if (after) after(res);
    else data.reload();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <Link to={`/factures?tab=${isInvoice ? "invoice" : "quote"}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Retour</Link>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold">{isInvoice ? "Facture" : "Devis"} {doc.number}</h1>
            {isInvoice ? <InvoiceBadge status={doc.status} payment={doc.payment_status} due={doc.due_date} /> : <Badge tone={QUOTE_STATUS[doc.status].tone}>{QUOTE_STATUS[doc.status].label}</Badge>}
          </div>
          <p className="text-sm text-slate-500 mt-1">{doc.customers?.name ?? "Sans client"} · Émis le {formatDate(doc.issue_date)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isInvoice && doc.status === "issued" && remaining > 0 && can(PERMS.sell) && <Button onClick={() => setPayOpen(true)}><CreditCard /> Encaisser</Button>}
          {!isInvoice && doc.status !== "converted" && doc.status !== "rejected" && can(PERMS.sell) && (
            <Button loading={busy} onClick={() => run(() => supabase.rpc("convert_quote_to_invoice", { p_quote: doc.id }), "Devis converti en facture", (inv) => navigate(`/factures/facture/${inv}`))}><ArrowRightLeft /> Convertir en facture</Button>
          )}
          {!isInvoice && doc.converted_invoice_id && <Link to={`/factures/facture/${doc.converted_invoice_id}`}><Button variant="outline"><FileText /> Voir la facture</Button></Link>}
          <Button variant="outline" onClick={pdf}><Printer /> Télécharger PDF</Button>
          {isInvoice && doc.status === "issued" && Number(doc.amount_paid) === 0 && can(PERMS.deleteRecords) && <Button variant="outline" onClick={() => setCancelOpen(true)}><Ban className="text-red-500" /> Annuler</Button>}
        </div>
      </div>
      {!isInvoice && doc.status !== "converted" && can(PERMS.sell) && (
        <Card className="p-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500 mr-2">Changer le statut :</span>
          <Button size="sm" variant="outline" disabled={busy || doc.status === "sent"} onClick={() => run(() => supabase.rpc("update_quote_status", { p_quote: doc.id, p_status: "sent" }), "Statut mis à jour")}><Send /> Envoyé</Button>
          <Button size="sm" variant="outline" disabled={busy || doc.status === "accepted"} onClick={() => run(() => supabase.rpc("update_quote_status", { p_quote: doc.id, p_status: "accepted" }), "Statut mis à jour")}><Check className="text-emerald-600" /> Accepté</Button>
          <Button size="sm" variant="outline" disabled={busy || doc.status === "rejected"} onClick={() => run(() => supabase.rpc("update_quote_status", { p_quote: doc.id, p_status: "rejected" }), "Statut mis à jour")}><X className="text-red-500" /> Refusé</Button>
        </Card>
      )}
      <div className="grid md:grid-cols-3 gap-6">
        <Card className="md:col-span-2">
          <CardHeader><CardTitle>Détail</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>Désignation</TH><TH>Type</TH><TH className="text-right">Qté</TH><TH className="text-right">P.U.</TH><TH className="text-right">Total</TH></tr></THead>
            <tbody>{items.map((i) => (
              <TR key={i.id}><TD className="font-medium">{i.description}</TD><TD><Badge tone={i.item_type === "product" ? "blue" : i.item_type === "service" ? "green" : "slate"}>{i.item_type === "product" ? "Produit" : i.item_type === "service" ? "Service" : "Libre"}</Badge></TD>
                <TD className="text-right">{formatNumber(i.quantity, 3)}</TD><TD className="text-right">{formatMoney(i.unit_price)}</TD><TD className="text-right font-medium">{formatMoney(i.total)}</TD></TR>
            ))}</tbody>
          </Table>
          <div className="p-5 space-y-1.5 text-sm border-t border-slate-100">
            <div className="flex justify-between text-slate-600"><span>Sous-total</span><span>{formatMoney(doc.subtotal)}</span></div>
            {Number(doc.discount) > 0 && <div className="flex justify-between text-slate-600"><span>Remise</span><span>− {formatMoney(doc.discount)}</span></div>}
            {Number(doc.tax) > 0 && <div className="flex justify-between text-slate-600"><span>TVA ({Number(doc.tax_rate)}%)</span><span>{formatMoney(doc.tax)}</span></div>}
            <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{formatMoney(doc.total)}</span></div>
          </div>
        </Card>
        <div className="space-y-6">
          <Card className="p-5 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">{isInvoice ? "Échéance" : "Validité"}</span><b>{formatDate(isInvoice ? doc.due_date : doc.valid_until)}</b></div>
            {isInvoice && <>
              <div className="flex justify-between"><span className="text-slate-500">Payé</span><b className="text-emerald-600">{formatMoney(doc.amount_paid)}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Reste</span><b className={remaining > 0 ? "text-amber-600" : ""}>{formatMoney(remaining)}</b></div>
              <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (Number(doc.amount_paid) / Math.max(1, Number(doc.total))) * 100)}%` }} /></div>
            </>}
          </Card>
          {isInvoice && (
            <Card>
              <CardHeader><CardTitle>Paiements</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {!payments.length ? <p className="text-sm text-slate-500">Aucun paiement</p> : payments.map((p) => (
                  <div key={p.id} className="flex justify-between text-sm border-b border-slate-50 pb-2">
                    <div><p className="font-medium">{PAYMENT_METHODS[p.method]}</p><p className="text-xs text-slate-500">{formatDate(p.paid_at)}{p.reference && ` · ${p.reference}`}</p></div>
                    <span className="font-semibold text-emerald-600">{formatMoney(p.amount)}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          {doc.notes && <Card className="p-5"><p className="text-sm font-medium mb-1">Notes</p><p className="text-sm text-slate-600 whitespace-pre-line">{doc.notes}</p></Card>}
        </div>
      </div>
      {isInvoice && <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} targetType="invoice" targetId={doc.id} remaining={remaining} label={`Facture ${doc.number}`} onSaved={data.reload} />}
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} loading={busy} title="Annuler la facture" confirmLabel="Annuler la facture"
        message="Les produits facturés seront réintégrés au stock. Cette action est irréversible."
        onConfirm={() => { setCancelOpen(false); run(() => supabase.rpc("cancel_invoice", { p_invoice: doc.id }), "Facture annulée"); }} />
    </div>
  );
}
