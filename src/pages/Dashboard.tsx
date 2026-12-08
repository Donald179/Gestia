import * as React from "react";
import { Link } from "react-router-dom";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  TrendingUp, ShoppingCart, Wrench, Receipt, PiggyBank, AlertCircle, Users, PackageX, ArrowUpRight, ArrowDownRight, Plus, RefreshCw,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/contexts/AuthContext";
import { useAsync } from "@/hooks/useData";
import { DateRangeFilter, defaultRange, type Range } from "@/components/DateRange";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge, EmptyState, Skeleton } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime, formatMoney, formatNumber, PAYMENT_METHODS, SERVICE_STATUS } from "@/lib/format";
import { cn } from "@/utils/cn";

export interface DashboardStats {
  total_revenue: number; sales_total: number; sales_count: number; invoice_total: number; service_revenue: number;
  expenses: number; cogs: number; service_costs: number; other_income: number; collected: number; outstanding: number;
  customers: number; low_stock: number; profit: number;
  series: { date: string; revenue: number; expenses: number; collected: number }[];
  top_products: { name: string; qty: number; amount: number }[];
  expense_by_category: { name: string; amount: number }[];
}

export const CHART_COLORS = ["#0ea5e9", "#6366f1", "#14b8a6", "#f59e0b", "#ef4444", "#8b5cf6", "#22c55e", "#64748b"];

const compact = (v: number) => new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(v);

export function KpiCard({ label, value, icon: Icon, tone = "sky", sub, loading }: {
  label: string; value: string; icon: React.ComponentType<{ className?: string }>; tone?: string; sub?: React.ReactNode; loading?: boolean;
}) {
  const tones: Record<string, string> = {
    sky: "bg-sky-50 text-sky-600", indigo: "bg-indigo-50 text-indigo-600", teal: "bg-teal-50 text-teal-600",
    red: "bg-red-50 text-red-600", green: "bg-emerald-50 text-emerald-600", amber: "bg-amber-50 text-amber-600", slate: "bg-slate-100 text-slate-600",
  };
  return (
    <Card className="p-5 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500 font-medium">{label}</p>
          {loading ? <Skeleton className="h-7 w-32 mt-2" /> : <p className="text-xl xl:text-2xl font-bold text-slate-900 mt-1.5 tracking-tight truncate">{value}</p>}
          {sub && !loading && <div className="text-xs text-slate-500 mt-1.5">{sub}</div>}
        </div>
        <div className={cn("h-11 w-11 rounded-xl flex items-center justify-center shrink-0", tones[tone])}><Icon className="h-5 w-5" /></div>
      </div>
    </Card>
  );
}

export function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-[#0b1530] px-3 py-2 shadow-xl text-xs">
      {label && <p className="text-slate-400 mb-1">{label.length === 10 ? formatDate(label) : label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="text-white flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name} : <b>{formatMoney(p.value)}</b></p>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { orgId, org, user } = useOrg();
  const [range, setRange] = React.useState<Range>(defaultRange());

  const stats = useAsync(async () => {
    const { data, error } = await supabase.rpc("dashboard_stats", { p_org: orgId, p_from: range.from, p_to: range.to });
    if (error) throw error;
    return data as DashboardStats;
  }, [orgId, range.from, range.to]);

  const side = useAsync(async () => {
    const [pay, so, low, sales] = await Promise.all([
      supabase.from("payments").select("id, amount, direction, method, paid_at, description, customers(name), suppliers(name), sales(number), invoices(number)")
        .eq("organization_id", orgId).order("paid_at", { ascending: false }).limit(8),
      supabase.from("service_orders").select("id, number, title, status, scheduled_date, price, customers(name)")
        .eq("organization_id", orgId).in("status", ["pending", "in_progress"]).order("scheduled_date", { ascending: true, nullsFirst: false }).limit(6),
      supabase.from("products").select("id, name, quantity, min_stock, unit").eq("organization_id", orgId).eq("is_active", true).gt("min_stock", 0).order("quantity").limit(200),
      supabase.from("sales").select("id, number, total, payment_status, sale_date, customers(name)").eq("organization_id", orgId).eq("status", "confirmed").order("sale_date", { ascending: false }).limit(5),
    ]);
    if (pay.error) throw pay.error;
    return {
      payments: (pay.data ?? []) as unknown as { id: string; amount: number; direction: string; method: string; paid_at: string; description: string | null; customers: { name: string } | null; suppliers: { name: string } | null; sales: { number: string } | null; invoices: { number: string } | null }[],
      services: (so.data ?? []) as unknown as { id: string; number: string; title: string; status: string; scheduled_date: string | null; price: number; customers: { name: string } | null }[],
      lowStock: ((low.data ?? []) as { id: string; name: string; quantity: number; min_stock: number; unit: string }[]).filter((p) => Number(p.quantity) <= Number(p.min_stock)).slice(0, 6),
      sales: (sales.data ?? []) as unknown as { id: string; number: string; total: number; payment_status: string; sale_date: string; customers: { name: string } | null }[],
    };
  }, [orgId]);

  const s = stats.data;
  const L = stats.loading;
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hour12: false, timeZone: "Africa/Ouagadougou" }).format(new Date()));
  const firstName = (user.user_metadata?.full_name as string | undefined)?.split(" ")[0] ?? "";

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir"}{firstName && `, ${firstName}`} 👋</h1>
          <p className="text-sm text-slate-500 mt-1">Voici la performance de <b>{org.name}</b> sur la période sélectionnée.</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <DateRangeFilter value={range} onChange={setRange} />
          <Button variant="outline" size="icon" onClick={() => { stats.reload(); side.reload(); }} aria-label="Actualiser"><RefreshCw className={cn(L && "animate-spin")} /></Button>
        </div>
      </div>

      {stats.error && (
        <Card className="p-4 border-red-200 bg-red-50 text-sm text-red-700 flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {stats.error}</Card>
      )}

      <div className="flex flex-wrap gap-2">
        <Link to="/ventes/nouvelle"><Button size="sm"><Plus /> Nouvelle vente</Button></Link>
        <Link to="/factures?nouveau=invoice"><Button size="sm" variant="outline"><Plus /> Facture</Button></Link>
        <Link to="/services?tab=orders&nouveau=1"><Button size="sm" variant="outline"><Plus /> Intervention</Button></Link>
        <Link to="/finances?nouveau=expense"><Button size="sm" variant="outline"><Plus /> Dépense</Button></Link>
      </div>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard loading={L} label="Chiffre d'affaires" value={formatMoney(s?.total_revenue)} icon={TrendingUp} tone="sky" sub={<>Encaissé : <b className="text-slate-700">{formatMoney(s?.collected)}</b></>} />
        <KpiCard loading={L} label="Ventes" value={formatMoney(s?.sales_total)} icon={ShoppingCart} tone="indigo" sub={`${formatNumber(s?.sales_count)} vente(s) confirmée(s)`} />
        <KpiCard loading={L} label="Revenus services" value={formatMoney(s?.service_revenue)} icon={Wrench} tone="teal" sub={`Coûts : ${formatMoney(s?.service_costs)}`} />
        <KpiCard loading={L} label="Dépenses" value={formatMoney(s?.expenses)} icon={Receipt} tone="red" sub={`Coût marchandises : ${formatMoney(s?.cogs)}`} />
        <KpiCard loading={L} label="Bénéfice estimé" value={formatMoney(s?.profit)} icon={PiggyBank} tone={s && s.profit < 0 ? "red" : "green"}
          sub={s && s.total_revenue > 0 ? <span className={s.profit >= 0 ? "text-emerald-600" : "text-red-600"}>Marge {formatNumber((s.profit / s.total_revenue) * 100, 1)} %</span> : "—"} />
        <KpiCard loading={L} label="Impayés clients" value={formatMoney(s?.outstanding)} icon={AlertCircle} tone="amber" sub="Toutes périodes confondues" />
        <KpiCard loading={L} label="Clients" value={formatNumber(s?.customers)} icon={Users} tone="slate" sub={<Link to="/clients" className="text-sky-600 hover:underline">Voir les clients</Link>} />
        <KpiCard loading={L} label="Alertes stock bas" value={formatNumber(s?.low_stock)} icon={PackageX} tone={s && s.low_stock > 0 ? "red" : "green"} sub={<Link to="/produits?filtre=bas" className="text-sky-600 hover:underline">Voir les produits</Link>} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Évolution du chiffre d'affaires</CardTitle>
            <CardDescription>Revenus, encaissements et dépenses par jour</CardDescription>
          </CardHeader>
          <CardContent className="h-80">
            {L ? <Skeleton className="h-full w-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={s?.series ?? []} margin={{ left: -10, right: 10, top: 5 }}>
                  <defs>
                    <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.35} /><stop offset="100%" stopColor="#0ea5e9" stopOpacity={0} /></linearGradient>
                    <linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#14b8a6" stopOpacity={0.25} /><stop offset="100%" stopColor="#14b8a6" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(8, 10) + "/" + d.slice(5, 7)} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} minTickGap={20} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="revenue" name="Revenus" stroke="#0ea5e9" strokeWidth={2.5} fill="url(#gRev)" />
                  <Area type="monotone" dataKey="collected" name="Encaissé" stroke="#14b8a6" strokeWidth={2} fill="url(#gCol)" />
                  <Area type="monotone" dataKey="expenses" name="Dépenses" stroke="#f43f5e" strokeWidth={2} fill="transparent" strokeDasharray="4 3" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Dépenses par catégorie</CardTitle><CardDescription>Répartition sur la période</CardDescription></CardHeader>
          <CardContent>
            {L ? <Skeleton className="h-64 w-full" /> : !s?.expense_by_category.length ? (
              <EmptyState icon={Receipt} title="Aucune dépense" description="Les dépenses enregistrées apparaîtront ici." />
            ) : (
              <>
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={s.expense_by_category} dataKey="amount" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2}>
                        {s.expense_by_category.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-1.5 mt-2">
                  {s.expense_by_category.slice(0, 5).map((c, i) => (
                    <div key={c.name} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />{c.name}</span>
                      <span className="font-medium">{formatMoney(c.amount)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between">
            <div className="min-w-0"><CardTitle>Transactions récentes</CardTitle><CardDescription>Derniers paiements reçus et versés</CardDescription></div>
            <Link to="/finances"><Button variant="ghost" size="sm">Tout voir</Button></Link>
          </CardHeader>
          <CardContent className="px-0">
            {side.loading ? <div className="px-5 space-y-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div> :
              !side.data?.payments.length ? <EmptyState title="Aucune transaction" description="Enregistrez votre première vente pour commencer." action={<Link to="/ventes/nouvelle"><Button size="sm"><Plus /> Nouvelle vente</Button></Link>} /> : (
                <div className="divide-y divide-slate-100">
                  {side.data.payments.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 px-5 py-3">
                      <div className={cn("h-9 w-9 rounded-full flex items-center justify-center shrink-0", p.direction === "in" ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600")}>
                        {p.direction === "in" ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {p.sales?.number ?? p.invoices?.number ?? p.description ?? "Paiement"} {p.customers?.name && <span className="text-slate-500 font-normal">· {p.customers.name}</span>}
                          {p.suppliers?.name && <span className="text-slate-500 font-normal">· {p.suppliers.name}</span>}
                        </p>
                        <p className="text-xs text-slate-500">{formatDateTime(p.paid_at)} · {PAYMENT_METHODS[p.method]}</p>
                      </div>
                      <span className={cn("text-sm font-semibold whitespace-nowrap", p.direction === "in" ? "text-emerald-600" : "text-red-600")}>
                        {p.direction === "in" ? "+" : "−"}{formatMoney(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Meilleurs produits</CardTitle><CardDescription>Par chiffre d'affaires</CardDescription></CardHeader>
          <CardContent className="h-72">
            {L ? <Skeleton className="h-full" /> : !s?.top_products.length ? <EmptyState icon={ShoppingCart} title="Pas encore de ventes" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.top_products} layout="vertical" margin={{ left: 10, right: 10 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f8fafc" }} />
                  <Bar dataKey="amount" name="CA" fill="#0ea5e9" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Interventions en cours</CardTitle>
            <Link to="/services?tab=orders"><Button variant="ghost" size="sm">Voir</Button></Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {side.loading ? <Skeleton className="h-32" /> : !side.data?.services.length ? <p className="text-sm text-slate-500 py-6 text-center">Aucune intervention en cours</p> :
              side.data.services.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{o.title}</p>
                    <p className="text-xs text-slate-500">{o.number} · {o.customers?.name ?? "—"} · {formatDate(o.scheduled_date)}</p>
                  </div>
                  <Badge tone={SERVICE_STATUS[o.status].tone}>{SERVICE_STATUS[o.status].label}</Badge>
                </div>
              ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Stock bas</CardTitle>
            <Link to="/produits?filtre=bas"><Button variant="ghost" size="sm">Voir</Button></Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {side.loading ? <Skeleton className="h-32" /> : !side.data?.lowStock.length ? <p className="text-sm text-slate-500 py-6 text-center">✅ Aucun produit en alerte</p> :
              side.data.lowStock.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-red-50/50 border border-red-100 p-3">
                  <p className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</p>
                  <span className="shrink-0 text-right text-xs font-semibold text-red-600 whitespace-nowrap">{formatNumber(p.quantity, 2)} / {formatNumber(p.min_stock, 2)} {p.unit}</span>
                </div>
              ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Dernières ventes</CardTitle>
            <Link to="/ventes"><Button variant="ghost" size="sm">Voir</Button></Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {side.loading ? <Skeleton className="h-32" /> : !side.data?.sales.length ? <p className="text-sm text-slate-500 py-6 text-center">Aucune vente</p> :
              side.data.sales.map((v) => (
                <Link to={`/ventes/${v.id}`} key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 p-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{v.number}</p>
                    <p className="text-xs text-slate-500 truncate">{v.customers?.name ?? "Client comptoir"} · {formatDate(v.sale_date)}</p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold">{formatMoney(v.total)}</span>
                </Link>
              ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
