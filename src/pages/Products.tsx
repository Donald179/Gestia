import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Package, Pencil, Trash2, ArrowUpDown, History, AlertTriangle, Download, Boxes, Coins } from "lucide-react";
import { supabase, errorMessage } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync, useCategories, useDebounced, useProductsList, PAGE_SIZE } from "@/hooks/useData";
import { PERMS, type Product } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, ConfirmDialog, Dialog, EmptyState, PageHeader, Pagination, SearchInput, Table, TableSkeleton, Tabs, TD, TH, THead, TR } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { CategoryManager } from "@/components/CategoryManager";
import { downloadCSV, formatDateTime, formatMoney, formatNumber, MOVEMENT_TYPES } from "@/lib/format";
import { KpiCard } from "./Dashboard";

const emptyForm = { name: "", sku: "", description: "", unit: "unité", category_id: "", purchase_price: "", selling_price: "", quantity: "", min_stock: "", is_active: true };

function ProductForm({ open, onClose, product, onSaved }: { open: boolean; onClose: () => void; product: Product | null; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const cats = useCategories("product");
  const [form, setForm] = React.useState(emptyForm);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(product ? {
      name: product.name, sku: product.sku ?? "", description: product.description ?? "", unit: product.unit, category_id: product.category_id ?? "",
      purchase_price: String(product.purchase_price), selling_price: String(product.selling_price), quantity: String(product.quantity),
      min_stock: String(product.min_stock), is_active: product.is_active,
    } : emptyForm);
  }, [open, product]);
  const set = (k: keyof typeof emptyForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const save = async () => {
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 2) errs.name = "Nom obligatoire";
    if (form.selling_price === "" || Number(form.selling_price) < 0) errs.selling_price = "Prix de vente invalide";
    if (Number(form.purchase_price || 0) < 0) errs.purchase_price = "Prix d'achat invalide";
    if (!product && Number(form.quantity || 0) < 0) errs.quantity = "Quantité invalide";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    const base = {
      name: form.name.trim(), sku: form.sku.trim() || null, description: form.description.trim() || null, unit: form.unit.trim() || "unité",
      category_id: form.category_id || null, purchase_price: Number(form.purchase_price || 0), selling_price: Number(form.selling_price),
      min_stock: Number(form.min_stock || 0), is_active: form.is_active,
    };
    const { error } = product
      ? await supabase.from("products").update(base).eq("id", product.id).eq("organization_id", orgId)
      : await supabase.rpc("create_product", { p_org: orgId, p_data: { ...base, quantity: Number(form.quantity || 0) } });
    setSaving(false);
    if (error) return toast.error("Enregistrement impossible", errorMessage(error));
    toast.success(product ? "Produit mis à jour" : "Produit créé");
    onSaved();
    onClose();
  };
  const margin = Number(form.selling_price || 0) - Number(form.purchase_price || 0);

  return (
    <Dialog open={open} onClose={onClose} title={product ? "Modifier le produit" : "Nouveau produit"} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Enregistrer</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Nom du produit" required error={errors.name} className="sm:col-span-2"><Input value={form.name} onChange={set("name")} autoFocus /></Field>
        <Field label="Référence / SKU"><Input value={form.sku} onChange={set("sku")} placeholder="Ex : RIZ-25KG" /></Field>
        <Field label="Catégorie"><Select value={form.category_id} onChange={set("category_id")}><option value="">— Aucune —</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Prix d'achat (FCFA)" error={errors.purchase_price}><Input type="number" min="0" value={form.purchase_price} onChange={set("purchase_price")} /></Field>
        <Field label="Prix de vente (FCFA)" required error={errors.selling_price} hint={form.selling_price ? `Marge unitaire : ${formatMoney(margin)}` : undefined}><Input type="number" min="0" value={form.selling_price} onChange={set("selling_price")} /></Field>
        {!product && <Field label="Quantité initiale" error={errors.quantity} hint="Un mouvement « Stock initial » sera créé"><Input type="number" min="0" step="any" value={form.quantity} onChange={set("quantity")} /></Field>}
        <Field label="Stock minimum (alerte)"><Input type="number" min="0" step="any" value={form.min_stock} onChange={set("min_stock")} /></Field>
        <Field label="Unité"><Input value={form.unit} onChange={set("unit")} placeholder="unité, kg, litre, carton…" /></Field>
        {product && <Field label="Statut"><Select value={form.is_active ? "1" : "0"} onChange={(e) => setForm({ ...form, is_active: e.target.value === "1" })}><option value="1">Actif</option><option value="0">Inactif</option></Select></Field>}
        <Field label="Description" className="sm:col-span-2"><Textarea value={form.description} onChange={set("description")} /></Field>
        {product && <p className="sm:col-span-2 text-xs text-slate-500 bg-slate-50 rounded-lg p-3">ℹ️ La quantité en stock se modifie uniquement via « Ajuster le stock » afin de garantir la traçabilité.</p>}
      </div>
    </Dialog>
  );
}

function StockDialog({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const { orgId } = useOrg();
  const toast = useToast();
  const [type, setType] = React.useState<"in" | "out" | "adjustment">("in");
  const [qty, setQty] = React.useState("");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { setType("in"); setQty(""); setNote(""); }, [product]);
  if (!product) return null;
  const n = Number(qty);
  const after = type === "in" ? Number(product.quantity) + n : type === "out" ? Number(product.quantity) - n : n;
  const save = async () => {
    if (qty === "" || n < 0 || (type !== "adjustment" && n === 0)) return toast.error("Quantité invalide");
    if (after < 0) return toast.error("Stock insuffisant");
    setSaving(true);
    const { error } = await supabase.rpc("adjust_stock", { p_org: orgId, p_product: product.id, p_type: type, p_quantity: n, p_note: note || null });
    setSaving(false);
    if (error) return toast.error("Mouvement refusé", errorMessage(error));
    toast.success("Stock mis à jour");
    onSaved();
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Ajuster le stock" description={product.name}
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button><Button onClick={save} loading={saving}>Valider</Button></>}>
      <div className="space-y-4">
        <Tabs value={type} onChange={setType} tabs={[{ value: "in", label: "Entrée" }, { value: "out", label: "Sortie" }, { value: "adjustment", label: "Inventaire" }]} />
        <Field label={type === "adjustment" ? "Quantité réelle comptée" : "Quantité"} required><Input type="number" min="0" step="any" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
        <Field label="Motif / note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex : casse, inventaire mensuel, don…" /></Field>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg bg-slate-50 p-3"><p className="text-slate-500">Stock actuel</p><p className="text-lg font-bold">{formatNumber(product.quantity, 3)} {product.unit}</p></div>
          <div className={`rounded-lg p-3 ${after < 0 ? "bg-red-50" : "bg-sky-50"}`}><p className="text-slate-500">Après mouvement</p><p className="text-lg font-bold">{qty === "" ? "—" : formatNumber(after, 3)} {product.unit}</p></div>
        </div>
      </div>
    </Dialog>
  );
}

function MovementsTable({ productId }: { productId?: string }) {
  const { orgId } = useOrg();
  const [page, setPage] = React.useState(0);
  const [type, setType] = React.useState("");
  React.useEffect(() => setPage(0), [type]);
  const list = useAsync(async () => {
    let q = supabase.from("stock_movements").select("*, products(name, unit)", { count: "exact" }).eq("organization_id", orgId).order("created_at", { ascending: false });
    if (productId) q = q.eq("product_id", productId);
    if (type) q = q.eq("movement_type", type);
    const { data, count, error } = await q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as (Record<string, unknown> & { id: string; movement_type: string; quantity: number; quantity_before: number; quantity_after: number; note: string | null; created_at: string; reference_type: string | null; products: { name: string; unit: string } | null })[], count: count ?? 0 };
  }, [orgId, productId, page, type]);
  return (
    <div>
      <div className="p-4"><Select value={type} onChange={(e) => setType(e.target.value)} className="sm:w-56"><option value="">Tous les mouvements</option>{Object.entries(MOVEMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? <EmptyState icon={History} title="Aucun mouvement" /> : (
        <Table>
          <THead><tr><TH>Date</TH>{!productId && <TH>Produit</TH>}<TH>Type</TH><TH className="text-right">Quantité</TH><TH className="text-right">Avant → Après</TH><TH>Note</TH></tr></THead>
          <tbody>
            {list.data.rows.map((m) => (
              <TR key={m.id}>
                <TD className="whitespace-nowrap">{formatDateTime(m.created_at)}</TD>
                {!productId && <TD className="font-medium">{m.products?.name}</TD>}
                <TD><Badge tone={Number(m.quantity) >= 0 ? "green" : "red"}>{MOVEMENT_TYPES[m.movement_type] ?? m.movement_type}</Badge></TD>
                <TD className={`text-right font-semibold ${Number(m.quantity) >= 0 ? "text-emerald-600" : "text-red-600"}`}>{Number(m.quantity) > 0 ? "+" : ""}{formatNumber(m.quantity, 3)}</TD>
                <TD className="text-right text-slate-500 whitespace-nowrap">{formatNumber(m.quantity_before, 3)} → <b className="text-slate-800">{formatNumber(m.quantity_after, 3)}</b></TD>
                <TD className="text-slate-500 max-w-xs truncate">{m.note ?? "—"}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={list.data?.count ?? 0} onChange={setPage} />
    </div>
  );
}

export default function ProductsPage() {
  const { orgId, can } = useOrg();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as "catalog" | "movements" | "categories") || "catalog";
  const [search, setSearch] = React.useState("");
  const [cat, setCat] = React.useState("");
  const stockFilter = params.get("filtre") ?? "";
  const [page, setPage] = React.useState(0);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Product | null>(null);
  const [stockProduct, setStockProduct] = React.useState<Product | null>(null);
  const [historyProduct, setHistoryProduct] = React.useState<Product | null>(null);
  const [deleting, setDeleting] = React.useState<Product | null>(null);
  const cats = useCategories("product");
  const all = useProductsList(false);
  const q = useDebounced(search);
  React.useEffect(() => setPage(0), [q, cat, stockFilter]);

  const list = useAsync(async () => {
    let query = supabase.from("products").select("*, categories(name)", { count: "exact" }).eq("organization_id", orgId).order("name");
    if (q) query = query.or(`name.ilike.%${q}%,sku.ilike.%${q}%`);
    if (cat) query = query.eq("category_id", cat);
    if (stockFilter === "rupture") query = query.lte("quantity", 0);
    if (stockFilter === "inactif") query = query.eq("is_active", false);
    if (stockFilter === "bas") {
      const { data, error } = await query.gt("min_stock", 0);
      if (error) throw error;
      const rows = (data as Product[]).filter((p) => Number(p.quantity) <= Number(p.min_stock));
      return { rows: rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), count: rows.length };
    }
    const { data, count, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw error;
    return { rows: data as Product[], count: count ?? 0 };
  }, [orgId, q, cat, stockFilter, page]);

  const reloadAll = () => { list.reload(); all.reload(); };
  const stockValue = (all.data ?? []).reduce((s, p) => s + Number(p.quantity) * Number(p.purchase_price), 0);
  const retailValue = (all.data ?? []).reduce((s, p) => s + Number(p.quantity) * Number(p.selling_price), 0);
  const lowCount = (all.data ?? []).filter((p) => p.is_active && Number(p.min_stock) > 0 && Number(p.quantity) <= Number(p.min_stock)).length;

  const setFilter = (v: string) => { const p = new URLSearchParams(params); if (v) p.set("filtre", v); else p.delete("filtre"); setParams(p); };
  const setTab = (v: string) => { const p = new URLSearchParams(params); p.set("tab", v); setParams(p); };

  const doDelete = async () => {
    if (!deleting) return;
    const { error } = await supabase.from("products").delete().eq("id", deleting.id).eq("organization_id", orgId);
    if (error) {
      toast.error("Suppression impossible", errorMessage(error) + " Vous pouvez le désactiver à la place.");
    } else toast.success("Produit supprimé");
    setDeleting(null);
    reloadAll();
  };

  return (
    <div>
      <PageHeader title="Produits & stock" description="Catalogue, niveaux de stock et traçabilité des mouvements."
        actions={<>
          <Button variant="outline" onClick={() => downloadCSV("inventaire.csv", (all.data ?? []).map((p) => ({ Produit: p.name, SKU: p.sku, Quantité: p.quantity, Unité: p.unit, "Stock min": p.min_stock, "Prix achat": p.purchase_price, "Prix vente": p.selling_price, Valeur: Number(p.quantity) * Number(p.purchase_price) })))}><Download /> Exporter</Button>
          {can(PERMS.manageCatalog) && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Nouveau produit</Button>}
        </>} />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <KpiCard label="Produits" value={formatNumber(all.data?.length)} icon={Package} tone="sky" loading={all.loading} />
        <KpiCard label="Valeur du stock (achat)" value={formatMoney(stockValue)} icon={Boxes} tone="indigo" loading={all.loading} />
        <KpiCard label="Valeur de vente potentielle" value={formatMoney(retailValue)} icon={Coins} tone="green" loading={all.loading} />
        <KpiCard label="Alertes stock bas" value={formatNumber(lowCount)} icon={AlertTriangle} tone={lowCount ? "red" : "slate"} loading={all.loading} />
      </div>
      <div className="mb-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: "catalog", label: "Catalogue" }, { value: "movements", label: "Mouvements de stock" }, { value: "categories", label: "Catégories" }]} /></div>

      {tab === "categories" && <CategoryManager type="product" title="Catégories de produits" />}
      {tab === "movements" && <Card><MovementsTable /></Card>}
      {tab === "catalog" && (
        <Card>
          <div className="flex flex-col md:flex-row gap-3 p-4">
            <SearchInput value={search} onChange={setSearch} placeholder="Nom ou référence…" className="flex-1" />
            <Select value={cat} onChange={(e) => setCat(e.target.value)} className="md:w-48"><option value="">Toutes catégories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            <Select value={stockFilter} onChange={(e) => setFilter(e.target.value)} className="md:w-44"><option value="">Tous les stocks</option><option value="bas">Stock bas</option><option value="rupture">En rupture</option><option value="inactif">Inactifs</option></Select>
          </div>
          {list.error && <p className="px-4 pb-4 text-sm text-red-600">{list.error}</p>}
          {list.loading && !list.data ? <TableSkeleton /> : !list.data?.rows.length ? (
            <EmptyState icon={Package} title="Aucun produit" description="Ajoutez des produits pour commencer à vendre."
              action={can(PERMS.manageCatalog) ? <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Nouveau produit</Button> : undefined} />
          ) : (
            <Table>
              <THead><tr><TH>Produit</TH><TH>Catégorie</TH><TH className="text-right">Prix achat</TH><TH className="text-right">Prix vente</TH><TH className="text-right">Stock</TH><TH>État</TH><TH className="w-36"></TH></tr></THead>
              <tbody>
                {list.data.rows.map((p) => {
                  const low = Number(p.min_stock) > 0 && Number(p.quantity) <= Number(p.min_stock);
                  const out = Number(p.quantity) <= 0;
                  return (
                    <TR key={p.id}>
                      <TD><p className="font-medium text-slate-900">{p.name}</p><p className="text-xs text-slate-500">{p.sku ?? "—"}</p></TD>
                      <TD>{p.categories?.name ?? "—"}</TD>
                      <TD className="text-right">{formatMoney(p.purchase_price)}</TD>
                      <TD className="text-right font-medium">{formatMoney(p.selling_price)}</TD>
                      <TD className="text-right whitespace-nowrap"><b className={out ? "text-red-600" : low ? "text-amber-600" : ""}>{formatNumber(p.quantity, 3)}</b> <span className="text-xs text-slate-500">{p.unit}</span>{Number(p.min_stock) > 0 && <p className="text-[11px] text-slate-400">min {formatNumber(p.min_stock, 3)}</p>}</TD>
                      <TD>{!p.is_active ? <Badge>Inactif</Badge> : out ? <Badge tone="red">Rupture</Badge> : low ? <Badge tone="amber">Stock bas</Badge> : <Badge tone="green">OK</Badge>}</TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          {can(PERMS.manageCatalog) && <Button variant="ghost" size="icon" onClick={() => setStockProduct(p)} title="Ajuster le stock"><ArrowUpDown /></Button>}
                          <Button variant="ghost" size="icon" onClick={() => setHistoryProduct(p)} title="Historique"><History /></Button>
                          {can(PERMS.manageCatalog) && <Button variant="ghost" size="icon" onClick={() => { setEditing(p); setFormOpen(true); }} title="Modifier"><Pencil /></Button>}
                          {can(PERMS.deleteRecords) && <Button variant="ghost" size="icon" onClick={() => setDeleting(p)} title="Supprimer"><Trash2 className="text-red-500" /></Button>}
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
      )}

      <ProductForm open={formOpen} onClose={() => setFormOpen(false)} product={editing} onSaved={reloadAll} />
      <StockDialog product={stockProduct} onClose={() => setStockProduct(null)} onSaved={reloadAll} />
      <Dialog open={!!historyProduct} onClose={() => setHistoryProduct(null)} title="Historique du stock" description={historyProduct?.name} size="xl">
        <div className="-mx-4 -my-5 sm:-mx-6">{historyProduct && <MovementsTable productId={historyProduct.id} />}</div>
      </Dialog>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={doDelete} title="Supprimer le produit"
        message={<>Supprimer <b>{deleting?.name}</b> ? Son historique de mouvements sera également supprimé. Préférez la désactivation si le produit a déjà été vendu.</>} />
    </div>
  );
}
