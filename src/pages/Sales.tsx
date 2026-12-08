import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, ShoppingCart, Trash2, Minus, ArrowLeft, Receipt, Printer, Ban, CheckCircle2, CreditCard, Search, Package, UserPlus } from "lucide-react";
import { supabase, errorMessage, newIdempotencyKey } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useCustomersList, useDebounced, useProductsList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type Product } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { PaymentDialog } from "@/components/PaymentDialog";
import { CustomerForm } from "./Customers";
import { generatePDF } from "@/lib/pdf";
import { dayEndUTC, dayStartUTC, formatDate, formatDateTime, formatMoney, formatNumber, PAYMENT_METHODS, PAYMENT_STATUS } from "@/lib/format";
import { cn } from "@/utils/cn";

interface SaleRow { id: string; number: string; sale_date: string; total: number; amount_paid: number; status: string; payment_status: string; customers: { name: string } | null }

export function SaleStatusBadge({ status, payment }: { status: string; payment: string }) {
  if (status === "cancelled") return <Badge tone="slate">Annulée</Badge>;
  if (status === "draft") return <Badge tone="violet">Brouillon</Badge>;
  return <Badge tone={PAYMENT_STATUS[payment].tone}>{PAYMENT_STATUS[payment].label}</Badge>;
}

export default function SalesPage() {
  const { orgId, can } = useOrg();
  const navigate = useNavigate();
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [page, setPage] = React.useState(0);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, status, from, to]);

  const list = useAsync(async () => {
    let query = supabase.from("sales").select("id, number, sale_date, total, amount_paid, status, payment_status, customers(name)", { count: "exact" }).eq("organization_id", orgId).order("sale_date", { ascending: false });
    if (q) query = query.ilike("number", `%${q}%`);
    if (status === "draft" || status === "cancelled") query = query.eq("status", status);
    else if (status) query = query.eq("status", "confirmed").eq("payment_status", status);
    if (from) query = query.gte("sale_date", dayStartUTC(from));
    if (to) query = query.lte("sale_date", dayEndUTC(to));
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as unknown as SaleRow[], count: count ?? 0 };
  }, [orgId, q, status, from, to, page]);

  return (
    <div>
      <PageHeader title="Ventes" description="Historique des ventes, encaissements et reçus."
        actions={can(PERMS.sell) && <Link to="/ventes/nouvelle"><Button><Plus /> Nouvelle vente</Button></Link>} />
      <Card>
        <div className="flex flex-col lg:flex-row gap-3 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="N° de vente…" className="flex-1" />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="lg:w-44">
            <option value="">Tous les statuts</option><option value="paid">Payées</option><option value="partial">Partiellement payées</option><option value="unpaid">Impayées</option><option value="draft">Brouillons</option><option value="cancelled">Annulées</option>
          </Select>
          <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full min-w-0 flex-1 lg:w-40 lg:flex-none" /><span className="text-slate-400">→</span><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full min-w-0 flex-1 lg:w-40 lg:flex-none" /></div>
        </div>
        {list.error && <p className="px-4 pb-4 text-sm text-red-600">{list.error}</p>}
        {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? (
          <EmptyState icon={ShoppingCart} title="Aucune vente" description="Enregistrez votre première vente." action={can(PERMS.sell) ? <Link to="/ventes/nouvelle"><Button><Plus /> Nouvelle vente</Button></Link> : undefined} />
        ) : (
          <Table>
            <THead><tr><TH>N°</TH><TH>Date</TH><TH>Client</TH><TH className="text-right">Total</TH><TH className="text-right">Payé</TH><TH className="text-right">Reste</TH><TH>Statut</TH></tr></THead>
            <tbody>
              {list.data.rows.map((s) => (
                <TR key={s.id} className="cursor-pointer" onClick={() => navigate(`/ventes/${s.id}`)}>
                  <TD className="font-semibold text-sky-700">{s.number}</TD>
                  <TD className="whitespace-nowrap">{formatDateTime(s.sale_date)}</TD>
                  <TD>{s.customers?.name ?? <span className="text-slate-400">Client comptoir</span>}</TD>
                  <TD className="text-right font-medium">{formatMoney(s.total)}</TD>
                  <TD className="text-right">{formatMoney(s.amount_paid)}</TD>
                  <TD className="text-right">{s.status === "confirmed" && Number(s.total) - Number(s.amount_paid) > 0 ? <span className="text-amber-600 font-medium">{formatMoney(Number(s.total) - Number(s.amount_paid))}</span> : "—"}</TD>
                  <TD><SaleStatusBadge status={s.status} payment={s.payment_status} /></TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
      </Card>
    </div>
  );
}

interface CartLine { product: Product; quantity: number; unit_price: number }

export function NewSalePage() {
  const { orgId } = useOrg();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const products = useProductsList(true);
  const customers = useCustomersList();
  const [search, setSearch] = React.useState("");
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [customerId, setCustomerId] = React.useState(params.get("client") ?? "");
  const [discount, setDiscount] = React.useState("");
  const [paid, setPaid] = React.useState<string | null>(null);
  const [method, setMethod] = React.useState("cash");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [custOpen, setCustOpen] = React.useState(false);
  const keyRef = React.useRef(newIdempotencyKey());

  const filtered = (products.data ?? []).filter((p) => !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.sku?.toLowerCase().includes(search.toLowerCase())).slice(0, 60);
  const subtotal = cart.reduce((s, l) => s + l.quantity * l.unit_price, 0);
  const disc = Math.min(Number(discount || 0), subtotal);
  const total = subtotal - disc;
  const paidAmount = paid === null ? total : Math.min(Number(paid || 0), total);

  const add = (p: Product) => {
    setCart((c) => {
      const ex = c.find((l) => l.product.id === p.id);
      if (ex) return c.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      return [...c, { product: p, quantity: 1, unit_price: Number(p.selling_price) }];
    });
  };
  const update = (id: string, patch: Partial<CartLine>) => setCart((c) => c.map((l) => (l.product.id === id ? { ...l, ...patch } : l)));
  const remove = (id: string) => setCart((c) => c.filter((l) => l.product.id !== id));

  const submit = async (status: "confirmed" | "draft") => {
    if (!cart.length) return toast.error("Le panier est vide");
    for (const l of cart) {
      if (!(l.quantity > 0)) return toast.error(`Quantité invalide pour ${l.product.name}`);
      if (l.unit_price < 0) return toast.error(`Prix invalide pour ${l.product.name}`);
      if (status === "confirmed" && l.quantity > Number(l.product.quantity)) return toast.error("Stock insuffisant", `${l.product.name} : ${formatNumber(l.product.quantity, 3)} disponible(s)`);
    }
    if (Number(discount || 0) > subtotal) return toast.error("La remise dépasse le sous-total");
    if (status === "confirmed" && paidAmount < total && !customerId) return toast.error("Client requis", "Sélectionnez un client pour une vente à crédit.");
    setSaving(true);
    const { data, error } = await supabase.rpc("create_sale", {
      p_org: orgId, p_customer: customerId || null,
      p_items: cart.map((l) => ({ product_id: l.product.id, quantity: l.quantity, unit_price: l.unit_price })),
      p_discount: disc, p_payment_amount: status === "confirmed" ? paidAmount : 0, p_payment_method: method,
      p_notes: notes || null, p_idempotency_key: keyRef.current, p_status: status,
    });
    setSaving(false);
    if (error) return toast.error("Vente refusée", errorMessage(error));
    toast.success(status === "confirmed" ? "Vente confirmée" : "Brouillon enregistré", status === "confirmed" ? "Le stock a été mis à jour." : undefined);
    navigate(`/ventes/${data}`);
  };

  return (
    <div>
      <Link to="/ventes" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 mb-3"><ArrowLeft className="h-4 w-4" /> Ventes</Link>
      <PageHeader title="Nouvelle vente" description="Ajoutez des produits, appliquez une remise et encaissez." />
      <div className="grid xl:grid-cols-5 gap-6">
        <Card className="xl:col-span-3">
          <CardHeader>
            <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit par nom ou référence…" className="pl-9 h-11" autoFocus /></div>
          </CardHeader>
          <CardContent>
            {products.loading ? <TableSkeleton rows={4} cols={3} /> : !filtered.length ? <EmptyState icon={Package} title="Aucun produit" description="Créez des produits dans le catalogue." action={<Link to="/produits"><Button variant="outline">Catalogue</Button></Link>} /> : (
              <div className="grid grid-cols-1 min-[400px]:grid-cols-2 md:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto pr-1">
                {filtered.map((p) => {
                  const inCart = cart.find((l) => l.product.id === p.id);
                  const out = Number(p.quantity) <= 0;
                  return (
                    <button key={p.id} disabled={out} onClick={() => add(p)}
                      className={cn("text-left rounded-xl border p-3 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50", inCart ? "border-sky-400 bg-sky-50/60 ring-2 ring-sky-100" : "border-slate-200 hover:border-sky-300 hover:shadow-sm")}>
                      <p className="font-medium text-sm text-slate-900 line-clamp-2 min-h-10">{p.name}</p>
                      <p className="text-sky-700 font-bold mt-1">{formatMoney(p.selling_price)}</p>
                      <p className={cn("text-xs mt-0.5", out ? "text-red-600" : Number(p.quantity) <= Number(p.min_stock) ? "text-amber-600" : "text-slate-500")}>
                        {out ? "Rupture" : `Stock : ${formatNumber(p.quantity, 3)} ${p.unit}`}{inCart && <b className="text-sky-600"> · ×{inCart.quantity}</b>}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2 h-fit xl:sticky xl:top-20">
          <CardHeader><CardTitle className="flex items-center gap-2"><ShoppingCart className="h-5 w-5 text-sky-500" /> Panier ({cart.length})</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="flex-1">
                <option value="">Client comptoir (sans compte)</option>
                {customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}
              </Select>
              <Button variant="outline" size="icon" onClick={() => setCustOpen(true)} title="Nouveau client" className="h-10 w-10"><UserPlus /></Button>
            </div>
            {!cart.length ? <p className="text-sm text-slate-400 text-center py-8 border border-dashed border-slate-200 rounded-xl">Cliquez sur un produit pour l'ajouter</p> : (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl max-h-72 overflow-y-auto">
                {cart.map((l) => (
                  <div key={l.product.id} className="p-3 space-y-2">
                    <div className="flex justify-between gap-2"><p className="text-sm font-medium">{l.product.name}</p><button onClick={() => remove(l.product.id)} className="text-slate-400 hover:text-red-500 cursor-pointer" aria-label="Retirer"><Trash2 className="h-4 w-4" /></button></div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center border border-slate-200 rounded-lg">
                        <button onClick={() => update(l.product.id, { quantity: Math.max(1, l.quantity - 1) })} className="p-1.5 hover:bg-slate-50 cursor-pointer" aria-label="Moins"><Minus className="h-3.5 w-3.5" /></button>
                        <input type="number" min="0" step="any" value={l.quantity} onChange={(e) => update(l.product.id, { quantity: Number(e.target.value) })} className="w-14 text-center text-sm outline-none" />
                        <button onClick={() => update(l.product.id, { quantity: l.quantity + 1 })} className="p-1.5 hover:bg-slate-50 cursor-pointer" aria-label="Plus"><Plus className="h-3.5 w-3.5" /></button>
                      </div>
                      <span className="text-xs text-slate-400">×</span>
                      <input type="number" min="0" value={l.unit_price} onChange={(e) => update(l.product.id, { unit_price: Number(e.target.value) })} className="w-24 h-8 rounded-lg border border-slate-200 px-2 text-sm" />
                      <span className="ml-auto text-sm font-semibold whitespace-nowrap">{formatMoney(l.quantity * l.unit_price)}</span>
                    </div>
                    {l.quantity > Number(l.product.quantity) && <p className="text-xs text-red-600">Stock disponible : {formatNumber(l.product.quantity, 3)}</p>}
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Remise (FCFA)"><Input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></Field>
              <Field label="Mode de paiement"><Select value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            </div>
            <Field label="Montant encaissé (FCFA)" hint="Laissez le total pour un paiement complet, 0 pour une vente à crédit">
              <Input type="number" min="0" value={paid === null ? String(total) : paid} onChange={(e) => setPaid(e.target.value)} />
            </Field>
            <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-14" /></Field>
            <div className="rounded-xl bg-slate-50 p-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600"><span>Sous-total</span><span>{formatMoney(subtotal)}</span></div>
              {disc > 0 && <div className="flex justify-between text-slate-600"><span>Remise</span><span>− {formatMoney(disc)}</span></div>}
              <div className="flex justify-between text-lg font-bold text-slate-900 pt-1.5 border-t border-slate-200"><span>Total</span><span>{formatMoney(total)}</span></div>
              <div className="flex justify-between text-slate-600"><span>Encaissé</span><span>{formatMoney(paidAmount)}</span></div>
              {total - paidAmount > 0 && <div className="flex justify-between text-amber-600 font-medium"><span>Reste dû</span><span>{formatMoney(total - paidAmount)}</span></div>}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => submit("draft")} disabled={saving || !cart.length}>Brouillon</Button>
              <Button className="flex-[2] h-11" onClick={() => submit("confirmed")} loading={saving} disabled={!cart.length}><CheckCircle2 /> Confirmer la vente</Button>
            </div>
          </CardContent>
        </Card>
      </div>
      <CustomerForm open={custOpen} onClose={() => setCustOpen(false)} onSaved={(c) => { customers.reload(); setCustomerId(c.id); }} />
    </div>
  );
}

export function SaleDetailPage() {
  const { id } = useParams();
  const { orgId, org, can } = useOrg();
  const toast = useToast();
  const [payOpen, setPayOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const data = useAsync(async () => {
    const [s, items, pays] = await Promise.all([
      supabase.from("sales").select("*, customers(name, phone, email, address)").eq("id", id!).eq("organization_id", orgId).single(),
      supabase.from("sale_items").select("*").eq("sale_id", id!).eq("organization_id", orgId),
      supabase.from("payments").select("id, amount, method, paid_at, reference").eq("sale_id", id!).eq("organization_id", orgId).order("paid_at"),
    ]);
    if (s.error) throw s.error;
    return { sale: s.data, items: items.data ?? [], payments: pays.data ?? [] };
  }, [id, orgId]);

  if (data.loading && !data.data) return <TableSkeleton rows={8} />;
  if (data.error || !data.data) return <EmptyState title="Vente introuvable" description={data.error ?? ""} />;
  const { sale, items, payments } = data.data;
  const remaining = Number(sale.total) - Number(sale.amount_paid);

  const pdfDoc = () => ({
    number: sale.number, date: sale.sale_date, customer: sale.customers, items, subtotal: Number(sale.subtotal), discount: Number(sale.discount),
    total: Number(sale.total), amountPaid: Number(sale.amount_paid), payments, notes: sale.notes, status: PAYMENT_STATUS[sale.payment_status].label,
  });

  const confirm = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("confirm_sale", { p_sale: sale.id });
    setBusy(false);
    if (error) return toast.error("Confirmation impossible", errorMessage(error));
    toast.success("Vente confirmée", "Le stock a été décrémenté.");
    data.reload();
  };
  const cancel = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("cancel_sale", { p_sale: sale.id, p_reason: "Annulation manuelle" });
    setBusy(false);
    setCancelOpen(false);
    if (error) return toast.error("Annulation impossible", errorMessage(error));
    toast.success("Vente annulée", sale.status === "confirmed" ? "Le stock a été restauré." : undefined);
    data.reload();
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <Link to="/ventes" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" /> Ventes</Link>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3"><h1 className="text-2xl font-bold">Vente {sale.number}</h1><SaleStatusBadge status={sale.status} payment={sale.payment_status} /></div>
          <p className="text-sm text-slate-500 mt-1">{formatDateTime(sale.sale_date)} · {sale.customers?.name ?? "Client comptoir"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {sale.status === "draft" && can(PERMS.sell) && <Button onClick={confirm} loading={busy}><CheckCircle2 /> Confirmer</Button>}
          {sale.status === "confirmed" && remaining > 0 && can(PERMS.sell) && <Button onClick={() => setPayOpen(true)}><CreditCard /> Encaisser</Button>}
          <Button variant="outline" onClick={() => generatePDF(org, { kind: "REÇU", ...pdfDoc() }, true)}><Receipt /> Reçu</Button>
          <Button variant="outline" onClick={() => generatePDF(org, { kind: "FACTURE", ...pdfDoc() })}><Printer /> PDF A4</Button>
          {sale.status !== "cancelled" && can(PERMS.deleteRecords) && Number(sale.amount_paid) === 0 && <Button variant="outline" onClick={() => setCancelOpen(true)}><Ban className="text-red-500" /> Annuler</Button>}
        </div>
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        <Card className="md:col-span-2">
          <CardHeader><CardTitle>Articles</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>Produit</TH><TH className="text-right">Qté</TH><TH className="text-right">Prix unit.</TH><TH className="text-right">Total</TH></tr></THead>
            <tbody>{items.map((i) => <TR key={i.id}><TD className="font-medium">{i.description}</TD><TD className="text-right">{formatNumber(i.quantity, 3)}</TD><TD className="text-right">{formatMoney(i.unit_price)}</TD><TD className="text-right font-medium">{formatMoney(i.total)}</TD></TR>)}</tbody>
          </Table>
          <div className="p-5 space-y-1.5 text-sm border-t border-slate-100">
            <div className="flex justify-between text-slate-600"><span>Sous-total</span><span>{formatMoney(sale.subtotal)}</span></div>
            {Number(sale.discount) > 0 && <div className="flex justify-between text-slate-600"><span>Remise</span><span>− {formatMoney(sale.discount)}</span></div>}
            <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{formatMoney(sale.total)}</span></div>
          </div>
        </Card>
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <div className="flex justify-between text-sm"><span className="text-slate-500">Total</span><b>{formatMoney(sale.total)}</b></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500">Payé</span><b className="text-emerald-600">{formatMoney(sale.amount_paid)}</b></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500">Reste</span><b className={remaining > 0 ? "text-amber-600" : ""}>{formatMoney(remaining)}</b></div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (Number(sale.amount_paid) / Math.max(1, Number(sale.total))) * 100)}%` }} /></div>
          </Card>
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
          {sale.notes && <Card className="p-5"><p className="text-sm font-medium mb-1">Notes</p><p className="text-sm text-slate-600">{sale.notes}</p></Card>}
        </div>
      </div>
      <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} targetType="sale" targetId={sale.id} remaining={remaining} label={`Vente ${sale.number}`} onSaved={data.reload} />
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={cancel} loading={busy} title="Annuler la vente"
        message={sale.status === "confirmed" ? "Les quantités vendues seront réintégrées au stock. Cette action est tracée dans le journal d'audit." : "Le brouillon sera annulé."} confirmLabel="Annuler la vente" />
    </div>
  );
}
