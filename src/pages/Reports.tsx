import * as React from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, ShoppingCart, Wrench, Package, Receipt, PiggyBank, Printer } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync } from "@/hooks/useData";
import { DateRangeFilter, defaultRange, type Range } from "@/components/DateRange";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Skeleton, Table, TD, TH, THead, TR, Tabs } from "@/components/ui/misc";
import { dayEndUTC, dayStartUTC, downloadCSV, formatMoney, formatNumber, PAYMENT_METHODS, SERVICE_STATUS } from "@/lib/format";
import { CHART_COLORS, ChartTooltip, KpiCard, type DashboardStats } from "./Dashboard";

type Tab = "profit" | "sales" | "services" | "inventory" | "expenses";
const compact = (v: number) => new Intl.NumberFormat("fr-FR", { notation: "compact" }).format(v);

function group<T>(rows: T[], key: (r: T) => string, val: (r: T) => Record<string, number>) {
  const m = new Map<string, Record<string, number>>();
  rows.forEach((r) => {
    const k = key(r);
    const cur = m.get(k) ?? {};
    Object.entries(val(r)).forEach(([f, v]) => (cur[f] = (cur[f] ?? 0) + v));
    m.set(k, cur);
  });
  return [...m.entries()].map(([name, v]) => ({ name, ...v }) as { name: string } & Record<string, number>);
}

export default function ReportsPage() {
  const { orgId } = useOrg();
  const [range, setRange] = React.useState<Range>(defaultRange());
  const [tab, setTab] = React.useState<Tab>("profit");

  const stats = useAsync(async () => {
    const { data, error } = await supabase.rpc("dashboard_stats", { p_org: orgId, p_from: range.from, p_to: range.to });
    if (error) throw error;
    return data as DashboardStats;
  }, [orgId, range.from, range.to]);

  const sales = useAsync(async () => {
    const [items, pays] = await Promise.all([
      supabase.from("sale_items").select("description, quantity, total, unit_cost, sales!inner(sale_date, status, organization_id)")
        .eq("organization_id", orgId).eq("sales.status", "confirmed").gte("sales.sale_date", dayStartUTC(range.from)).lte("sales.sale_date", dayEndUTC(range.to)).limit(10000),
      supabase.from("payments").select("amount, method").eq("organization_id", orgId).eq("direction", "in").gte("paid_at", dayStartUTC(range.from)).lte("paid_at", dayEndUTC(range.to)).limit(10000),
    ]);
    if (items.error) throw items.error;
    const rows = (items.data ?? []) as unknown as { description: string; quantity: number; total: number; unit_cost: number }[];
    return {
      byProduct: group(rows, (r) => r.description, (r) => ({ qty: Number(r.quantity), amount: Number(r.total), cost: Number(r.quantity) * Number(r.unit_cost) })).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
      byMethod: group(pays.data ?? [], (r) => PAYMENT_METHODS[r.method] ?? r.method, (r) => ({ amount: Number(r.amount) })),
    };
  }, [orgId, range.from, range.to, tab === "sales"]);

  const services = useAsync(async () => {
    const { data, error } = await supabase.from("service_orders").select("title, status, price, cost, created_at, services(name)").eq("organization_id", orgId)
      .gte("created_at", dayStartUTC(range.from)).lte("created_at", dayEndUTC(range.to)).limit(10000);
    if (error) throw error;
    const rows = (data ?? []) as unknown as { title: string; status: string; price: number; cost: number; services: { name: string } | null }[];
    return {
      byStatus: group(rows, (r) => SERVICE_STATUS[r.status].label, () => ({ count: 1 })),
      byService: group(rows.filter((r) => r.status !== "cancelled"), (r) => r.services?.name ?? r.title, (r) => ({ count: 1, revenue: Number(r.price), cost: Number(r.cost) })).sort((a, b) => (b.revenue ?? 0) - (a.revenue ?? 0)),
    };
  }, [orgId, range.from, range.to, tab === "services"]);

  const inventory = useAsync(async () => {
    const { data, error } = await supabase.from("products").select("name, quantity, min_stock, purchase_price, selling_price, unit, categories(name)").eq("organization_id", orgId).eq("is_active", true).order("name");
    if (error) throw error;
    return (data ?? []) as unknown as { name: string; quantity: number; min_stock: number; purchase_price: number; selling_price: number; unit: string; categories: { name: string } | null }[];
  }, [orgId, tab === "inventory"]);

  const s = stats.data;
  const L = stats.loading;
  const totalCosts = s ? Number(s.cogs) + Number(s.expenses) + Number(s.service_costs) : 0;
  const pl = s ? [
    { label: "Ventes de produits", value: s.sales_total, kind: "rev" },
    { label: "Factures (hors ventes)", value: s.invoice_total, kind: "rev" },
    { label: "Interventions terminées non facturées", value: Number(s.total_revenue) - Number(s.sales_total) - Number(s.invoice_total) - Number(s.other_income), kind: "rev" },
    { label: "Autres revenus", value: s.other_income, kind: "rev" },
    { label: "Chiffre d'affaires total", value: s.total_revenue, kind: "total" },
    { label: "Coût des marchandises vendues", value: -s.cogs, kind: "cost" },
    { label: "Coûts des interventions", value: -s.service_costs, kind: "cost" },
    { label: "Dépenses d'exploitation", value: -s.expenses, kind: "cost" },
    { label: "Bénéfice estimé", value: s.profit, kind: "result" },
  ] : [];

  return (
    <div className="space-y-6">
      <PageHeader title="Rapports" description="Analyses détaillées basées sur vos données réelles."
        actions={<><DateRangeFilter value={range} onChange={setRange} /><Button variant="outline" onClick={() => window.print()}><Printer /> Imprimer</Button></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: "profit", label: "Rentabilité" }, { value: "sales", label: "Ventes" }, { value: "services", label: "Services" }, { value: "inventory", label: "Inventaire" }, { value: "expenses", label: "Dépenses" }]} />

      {tab === "profit" && (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard loading={L} label="Chiffre d'affaires" value={formatMoney(s?.total_revenue)} icon={ShoppingCart} tone="sky" />
            <KpiCard loading={L} label="Coûts totaux" value={formatMoney(totalCosts)} icon={Receipt} tone="red" />
            <KpiCard loading={L} label="Bénéfice estimé" value={formatMoney(s?.profit)} icon={PiggyBank} tone={s && s.profit < 0 ? "red" : "green"} />
            <KpiCard loading={L} label="Marge nette" value={s && s.total_revenue > 0 ? `${formatNumber((s.profit / s.total_revenue) * 100, 1)} %` : "—"} icon={PiggyBank} tone="indigo" />
          </div>
          <div className="grid xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="flex-row justify-between items-start"><div><CardTitle>Compte de résultat simplifié</CardTitle><CardDescription>Estimation basée sur les ventes, factures, coûts et dépenses</CardDescription></div>
                <Button size="sm" variant="outline" onClick={() => downloadCSV(`resultat_${range.from}_${range.to}.csv`, pl.map((r) => ({ Poste: r.label, Montant: r.value })))}><Download /> CSV</Button></CardHeader>
              <CardContent>
                {L ? <Skeleton className="h-64" /> : (
                  <div className="divide-y divide-slate-100">
                    {pl.map((r) => (
                      <div key={r.label} className={`flex justify-between py-2.5 text-sm ${r.kind === "total" ? "font-semibold bg-slate-50 px-3 -mx-3 rounded" : r.kind === "result" ? "font-bold text-base pt-4" : ""}`}>
                        <span className={r.kind === "cost" ? "text-slate-500 pl-3" : r.kind === "rev" ? "pl-3 text-slate-600" : ""}>{r.label}</span>
                        <span className={r.kind === "result" ? (Number(r.value) >= 0 ? "text-emerald-600" : "text-red-600") : r.kind === "cost" ? "text-red-500" : ""}>{formatMoney(r.value)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Revenus vs dépenses</CardTitle><CardDescription>Par jour</CardDescription></CardHeader>
              <CardContent className="h-80">
                {L ? <Skeleton className="h-full" /> : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={s?.series ?? []} margin={{ left: -10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(d) => d.slice(8, 10) + "/" + d.slice(5, 7)} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} minTickGap={15} />
                      <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f8fafc" }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="revenue" name="Revenus" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="expenses" name="Dépenses" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      {tab === "sales" && (
        <div className="grid xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2">
            <CardHeader className="flex-row justify-between items-start"><div><CardTitle>Ventes par produit</CardTitle><CardDescription>{formatNumber(s?.sales_count)} vente(s) · {formatMoney(s?.sales_total)}</CardDescription></div>
              <Button size="sm" variant="outline" onClick={() => downloadCSV("ventes_par_produit.csv", (sales.data?.byProduct ?? []).map((r) => ({ Produit: r.name, Quantité: r.qty, CA: r.amount, Coût: r.cost, Marge: (r.amount ?? 0) - (r.cost ?? 0) })))}><Download /> CSV</Button></CardHeader>
            {sales.loading ? <div className="p-5"><Skeleton className="h-48" /></div> : !sales.data?.byProduct.length ? <EmptyState icon={ShoppingCart} title="Aucune vente sur la période" /> : (
              <Table>
                <THead><tr><TH>Produit</TH><TH className="text-right">Qté</TH><TH className="text-right">CA</TH><TH className="text-right">Coût</TH><TH className="text-right">Marge</TH></tr></THead>
                <tbody>{sales.data.byProduct.map((r) => (
                  <TR key={r.name}><TD className="font-medium">{r.name}</TD><TD className="text-right">{formatNumber(r.qty, 2)}</TD><TD className="text-right">{formatMoney(r.amount)}</TD><TD className="text-right text-slate-500">{formatMoney(r.cost)}</TD>
                    <TD className="text-right font-semibold text-emerald-600">{formatMoney((r.amount ?? 0) - (r.cost ?? 0))}</TD></TR>
                ))}</tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader><CardTitle>Encaissements par mode</CardTitle></CardHeader>
            <CardContent className="h-72">
              {sales.loading ? <Skeleton className="h-full" /> : !sales.data?.byMethod.length ? <EmptyState title="Aucun encaissement" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sales.data.byMethod} dataKey="amount" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                      {sales.data.byMethod.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "services" && (
        <div className="grid xl:grid-cols-3 gap-6">
          <Card className="xl:col-span-2">
            <CardHeader className="flex-row justify-between items-start"><div><CardTitle>Rentabilité par service</CardTitle><CardDescription>Interventions créées sur la période (hors annulées)</CardDescription></div>
              <Button size="sm" variant="outline" onClick={() => downloadCSV("services.csv", (services.data?.byService ?? []).map((r) => ({ Service: r.name, Interventions: r.count, Revenu: r.revenue, Coût: r.cost })))}><Download /> CSV</Button></CardHeader>
            {services.loading ? <div className="p-5"><Skeleton className="h-48" /></div> : !services.data?.byService.length ? <EmptyState icon={Wrench} title="Aucune intervention" /> : (
              <Table>
                <THead><tr><TH>Service</TH><TH className="text-right">Nb</TH><TH className="text-right">Revenu</TH><TH className="text-right">Coût</TH><TH className="text-right">Marge</TH></tr></THead>
                <tbody>{services.data.byService.map((r) => (
                  <TR key={r.name}><TD className="font-medium">{r.name}</TD><TD className="text-right">{r.count}</TD><TD className="text-right">{formatMoney(r.revenue)}</TD><TD className="text-right text-slate-500">{formatMoney(r.cost)}</TD>
                    <TD className="text-right font-semibold text-emerald-600">{formatMoney((r.revenue ?? 0) - (r.cost ?? 0))}</TD></TR>
                ))}</tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader><CardTitle>Interventions par statut</CardTitle></CardHeader>
            <CardContent className="h-72">
              {services.loading ? <Skeleton className="h-full" /> : !services.data?.byStatus.length ? <EmptyState title="—" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={services.data.byStatus}>
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "#f8fafc" }} />
                    <Bar dataKey="count" name="Interventions" radius={[6, 6, 0, 0]}>{services.data.byStatus.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "inventory" && (
        <Card>
          <CardHeader className="flex-row justify-between items-start"><div><CardTitle>État de l'inventaire</CardTitle>
            <CardDescription>Valeur d'achat : <b>{formatMoney((inventory.data ?? []).reduce((s, p) => s + Number(p.quantity) * Number(p.purchase_price), 0))}</b> · Valeur de vente : <b>{formatMoney((inventory.data ?? []).reduce((s, p) => s + Number(p.quantity) * Number(p.selling_price), 0))}</b></CardDescription></div>
            <Button size="sm" variant="outline" onClick={() => downloadCSV("inventaire.csv", (inventory.data ?? []).map((p) => ({ Produit: p.name, Catégorie: p.categories?.name, Quantité: p.quantity, Unité: p.unit, "Stock min": p.min_stock, "Valeur achat": Number(p.quantity) * Number(p.purchase_price), "Valeur vente": Number(p.quantity) * Number(p.selling_price) })))}><Download /> CSV</Button></CardHeader>
          {inventory.loading ? <div className="p-5"><Skeleton className="h-48" /></div> : !inventory.data?.length ? <EmptyState icon={Package} title="Aucun produit" /> : (
            <Table>
              <THead><tr><TH>Produit</TH><TH>Catégorie</TH><TH className="text-right">Stock</TH><TH className="text-right">Min.</TH><TH className="text-right">Valeur achat</TH><TH className="text-right">Valeur vente</TH></tr></THead>
              <tbody>{inventory.data.map((p) => {
                const low = Number(p.min_stock) > 0 && Number(p.quantity) <= Number(p.min_stock);
                return (
                  <TR key={p.name}><TD className="font-medium">{p.name}</TD><TD>{p.categories?.name ?? "—"}</TD>
                    <TD className={`text-right font-semibold ${low ? "text-red-600" : ""}`}>{formatNumber(p.quantity, 3)} {p.unit}</TD><TD className="text-right text-slate-500">{formatNumber(p.min_stock, 3)}</TD>
                    <TD className="text-right">{formatMoney(Number(p.quantity) * Number(p.purchase_price))}</TD><TD className="text-right">{formatMoney(Number(p.quantity) * Number(p.selling_price))}</TD></TR>
                );
              })}</tbody>
            </Table>
          )}
        </Card>
      )}

      {tab === "expenses" && (
        <div className="grid xl:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="flex-row justify-between items-start"><div><CardTitle>Dépenses par catégorie</CardTitle><CardDescription>Total : {formatMoney(s?.expenses)}</CardDescription></div>
              <Button size="sm" variant="outline" onClick={() => downloadCSV("depenses.csv", (s?.expense_by_category ?? []).map((r) => ({ Catégorie: r.name, Montant: r.amount })))}><Download /> CSV</Button></CardHeader>
            {L ? <div className="p-5"><Skeleton className="h-48" /></div> : !s?.expense_by_category.length ? <EmptyState icon={Receipt} title="Aucune dépense" /> : (
              <Table>
                <THead><tr><TH>Catégorie</TH><TH className="text-right">Montant</TH><TH className="text-right">Part</TH></tr></THead>
                <tbody>{s.expense_by_category.map((r, i) => (
                  <TR key={r.name}><TD><span className="inline-block h-2.5 w-2.5 rounded-full mr-2" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />{r.name}</TD><TD className="text-right font-medium">{formatMoney(r.amount)}</TD>
                    <TD className="text-right text-slate-500">{formatNumber((Number(r.amount) / Math.max(1, Number(s.expenses))) * 100, 1)} %</TD></TR>
                ))}</tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CardHeader><CardTitle>Répartition</CardTitle></CardHeader>
            <CardContent className="h-80">
              {L ? <Skeleton className="h-full" /> : !s?.expense_by_category.length ? <EmptyState title="—" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={s.expense_by_category} dataKey="amount" nameKey="name" outerRadius={110} paddingAngle={1}>
                      {s.expense_by_category.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
