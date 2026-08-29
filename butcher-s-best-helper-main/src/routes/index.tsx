import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import {
  TrendingUp, Package, ShoppingCart, AlertTriangle,
  ArrowRight, Users, CalendarHeart, Star, Slice,
} from "lucide-react";
import { formatXAF, formatNumber, formatDate } from "@/lib/format";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";

export const Route = createFileRoute("/")({ component: DashboardPage });

type DashboardData = {
  revenue_today: number; revenue_week: number; revenue_month: number;
  transactions_today: number; low_stock_count: number;
  expiring_lots_count: number; pending_orders_count: number;
  revenue_by_payment: Record<string, number>;
  recent_sales: { id: string; total: number; payment_method: string; created_at: string; customer_name: string | null }[];
};
type SaleRecord = { id: string; total: number; payment_method: string; created_at: string };
type TopProduct = { product_id: string | null; product_name: string; quantity: string; subtotal: string };
type WeekReport = {
  sales: SaleRecord[];
  top_products: TopProduct[];
  by_payment_method: Record<string, { count: number; total: number }>;
  summary: { total_revenue: number; transaction_count: number; average_ticket: number };
};
type LowStock = { id: string; name: string; stock_quantity: number; low_stock_threshold: number; unit: string };
type UpcomingOrder = { id: string; customer_name: string; pickup_date: string; total: number; event_type: string | null };
type TopCustomer = { id: string; full_name: string; loyalty_points: number; total_spent: number };
type ExpiringLot = { id: string; lot_code: string; animal_type: string; expiry_date: string | null };

const CHART_COLORS = ["#dc2626", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7"];
const PAY_LABELS: Record<string, string> = {
  cash: "Espèces", mtn_momo: "MTN MoMo", orange_money: "Orange Money",
  card: "Carte", transfer: "Virement",
};

function RevenueTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-background/95 backdrop-blur p-3 shadow-xl text-sm">
      <p className="font-bold text-muted-foreground mb-1">{label}</p>
      <p className="font-extrabold text-base">{formatXAF(payload[0].value)}</p>
    </div>
  );
}

function PayTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-background/95 backdrop-blur p-3 shadow-xl text-sm">
      <p className="font-bold">{payload[0].name}</p>
      <p className="font-extrabold">{formatXAF(payload[0].value)}</p>
    </div>
  );
}

function ProductTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-background/95 backdrop-blur p-3 shadow-xl text-sm">
      <p className="font-bold mb-1">{payload[0]?.payload?.fullName}</p>
      <p className="font-extrabold">{formatXAF(payload[0].value)}</p>
    </div>
  );
}

function DashboardPage() {
  const [dash, setDash] = useState<DashboardData>({
    revenue_today: 0, revenue_week: 0, revenue_month: 0,
    transactions_today: 0, low_stock_count: 0, expiring_lots_count: 0,
    pending_orders_count: 0, revenue_by_payment: {}, recent_sales: [],
  });
  const [weekSales, setWeekSales]       = useState<SaleRecord[]>([]);
  const [topProducts, setTopProducts]   = useState<TopProduct[]>([]);
  const [payByMethod, setPayByMethod]   = useState<Record<string, number>>({});
  const [avgTicket, setAvgTicket]       = useState(0);
  const [lowStock, setLowStock]         = useState<LowStock[]>([]);
  const [upcoming, setUpcoming]         = useState<UpcomingOrder[]>([]);
  const [topCustomers, setTopCustomers] = useState<TopCustomer[]>([]);
  const [expiringLots, setExpiringLots] = useState<ExpiringLot[]>([]);
  const [loading, setLoading]           = useState(true);

  useEffect(() => {
    (async () => {
      const results = await Promise.allSettled([
        api.reports.dashboard() as Promise<DashboardData>,
        api.reports.sales({ period: "week" }) as Promise<WeekReport>,
        api.customerOrders.upcoming() as Promise<UpcomingOrder[]>,
        api.stock.overview() as Promise<{ summary: { low_stock_products: LowStock[] } }>,
        api.lots.expiring(7) as Promise<ExpiringLot[]>,
        api.customers.list({ limit: 5 }) as Promise<{ data: TopCustomer[] }>,
      ]);

      if (results[0].status === "fulfilled") setDash(results[0].value);
      if (results[1].status === "fulfilled") {
        const wr = results[1].value;
        setWeekSales(wr.sales ?? []);
        setTopProducts(wr.top_products ?? []);
        setPayByMethod(
          Object.fromEntries(
            Object.entries(wr.by_payment_method ?? {}).map(([k, v]) => [k, Number(v.total)])
          )
        );
        setAvgTicket(Number(wr.summary?.average_ticket ?? 0));
      }
      if (results[2].status === "fulfilled") setUpcoming(results[2].value ?? []);
      if (results[3].status === "fulfilled") setLowStock(results[3].value?.summary?.low_stock_products ?? []);
      if (results[4].status === "fulfilled") setExpiringLots(results[4].value ?? []);
      if (results[5].status === "fulfilled") setTopCustomers(results[5].value?.data ?? []);

      setLoading(false);
    })();
  }, []);

  // ── Données graphique 7 jours ──────────────────────────────────────────
  const trendData = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const dateStr = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
    const revenue = weekSales
      .filter((s) => s.created_at.slice(0, 10) === dateStr)
      .reduce((sum, s) => sum + Number(s.total), 0);
    return { label, revenue };
  });

  // ── Données donut paiements ────────────────────────────────────────────
  const payChartData = Object.entries(payByMethod)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ name: PAY_LABELS[k] ?? k, value: v }))
    .sort((a, b) => b.value - a.value);

  // ── Données top produits ───────────────────────────────────────────────
  const productChartData = topProducts.slice(0, 6).map((p) => ({
    name: p.product_name.length > 16 ? p.product_name.slice(0, 16) + "…" : p.product_name,
    fullName: p.product_name,
    revenue: Number(p.subtotal),
  }));

  const kpis = [
    { label: "CA aujourd'hui", value: formatXAF(dash.revenue_today), icon: TrendingUp, tone: "text-red-600", bg: "bg-red-500/8" },
    { label: "Ventes du jour", value: formatNumber(dash.transactions_today, 0), icon: ShoppingCart, tone: "text-primary", bg: "bg-primary/8" },
    { label: "Ticket moyen (7j)", value: formatXAF(avgTicket), icon: TrendingUp, tone: "text-orange-600", bg: "bg-orange-500/8" },
    { label: "CA 7 jours", value: formatXAF(dash.revenue_week), icon: TrendingUp, tone: "text-foreground", bg: "bg-secondary" },
    { label: "CA 30 jours", value: formatXAF(dash.revenue_month), icon: Users, tone: "text-foreground", bg: "bg-secondary" },
    { label: "Alertes stock", value: formatNumber(dash.low_stock_count, 0), icon: AlertTriangle, tone: dash.low_stock_count ? "text-orange-600" : "text-muted-foreground", bg: dash.low_stock_count ? "bg-orange-500/8" : "bg-secondary" },
  ];

  return (
    <AppShell title="Tableau de bord" subtitle="Vue d'ensemble — Sultan Charcuterie">

      {/* ── KPI Cards ──────────────────────────────────────────────────── */}
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k, i) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className={`p-5 ${k.bg}`} style={{ animation: `sultan-scale-in 0.5s ease-out ${i * 80}ms both` }}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground leading-tight">{k.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${k.tone}`} />
              </div>
              <div className="text-xl font-extrabold tracking-tight tabular-nums leading-none">
                {loading ? <span className="text-muted-foreground">…</span> : k.value}
              </div>
            </Card>
          );
        })}
      </div>

      {/* ── Graphique évolution 7 jours ─────────────────────────────────── */}
      <Card className="mt-6 p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-red-600" />
              Évolution du chiffre d'affaires
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">7 derniers jours</p>
          </div>
          <Link to="/reports" className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold">
            Rapports complets <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {loading ? (
          <div className="h-56 flex items-center justify-center text-muted-foreground text-sm">Chargement…</div>
        ) : trendData.every((d) => d.revenue === 0) ? (
          <div className="h-56 flex items-center justify-center text-muted-foreground text-sm">Aucune vente sur 7 jours</div>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={trendData} margin={{ top: 4, right: 8, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="grad-revenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#dc2626" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#dc2626" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fontWeight: 700 }} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={(v) => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={45} />
              <Tooltip content={<RevenueTooltip />} />
              <Area
                type="monotone" dataKey="revenue" stroke="#dc2626" strokeWidth={2.5}
                fill="url(#grad-revenue)" dot={{ r: 4, fill: "#dc2626", strokeWidth: 0 }}
                activeDot={{ r: 6, fill: "#dc2626", strokeWidth: 2, stroke: "#fff" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </Card>

      {/* ── Paiements + Top produits ────────────────────────────────────── */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">

        {/* Donut paiements */}
        <Card className="p-6">
          <div className="mb-5">
            <h2 className="font-bold text-base flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-primary" />
              Répartition des paiements
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">7 derniers jours</p>
          </div>
          {loading ? (
            <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">Chargement…</div>
          ) : payChartData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">Aucune donnée</div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <ResponsiveContainer width={180} height={180}>
                <PieChart>
                  <Pie
                    data={payChartData} cx="50%" cy="50%"
                    innerRadius={52} outerRadius={80}
                    paddingAngle={3} dataKey="value"
                  >
                    {payChartData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={0} />
                    ))}
                  </Pie>
                  <Tooltip content={<PayTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 space-y-2 min-w-0">
                {payChartData.map((entry, i) => (
                  <div key={entry.name} className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                      <span className="text-sm font-semibold truncate">{entry.name}</span>
                    </div>
                    <span className="text-sm font-extrabold tabular-nums shrink-0">{formatXAF(entry.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Top produits */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-bold text-base flex items-center gap-2">
                <Package className="h-4 w-4 text-orange-600" />
                Top produits
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">Par chiffre d'affaires — 7 jours</p>
            </div>
            <Link to="/products" className="text-xs text-primary hover:underline flex items-center gap-1 font-semibold">
              Produits <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {loading ? (
            <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">Chargement…</div>
          ) : productChartData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">Aucune vente sur 7 jours</div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={productChartData} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                <XAxis type="number" tickFormatter={(v) => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fontWeight: 700 }} tickLine={false} axisLine={false} width={90} />
                <Tooltip content={<ProductTooltip />} />
                <Bar dataKey="revenue" radius={[0, 6, 6, 0]} maxBarSize={22}>
                  {productChartData.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      {/* ── Sections existantes ─────────────────────────────────────────── */}
      <div className="grid gap-6 mt-6 lg:grid-cols-3">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold flex items-center gap-2"><CalendarHeart className="h-4 w-4 text-primary" /> Commandes à venir</h2>
              <p className="text-xs text-muted-foreground">Tabaski, mariages, baptêmes…</p>
            </div>
            <Link to="/customer-orders" className="text-xs text-primary hover:underline flex items-center gap-1">
              Voir <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Aucune commande à préparer.</div>
          ) : (
            <div className="divide-y divide-border">
              {upcoming.map((o) => (
                <div key={o.id} className="py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium truncate">{o.customer_name}</span>
                    <span className="text-sm font-semibold tabular-nums">{formatXAF(o.total)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {o.event_type && <span className="capitalize mr-2">{o.event_type}</span>}
                    {formatDate(o.pickup_date)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold flex items-center gap-2"><Star className="h-4 w-4 text-primary fill-current" /> Top clients</h2>
            <Link to="/customers" className="text-xs text-primary hover:underline flex items-center gap-1">CRM <ArrowRight className="h-3 w-3" /></Link>
          </div>
          {topCustomers.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Aucun client encore.</div>
          ) : (
            <div className="divide-y divide-border">
              {topCustomers.map((c, i) => (
                <div key={c.id} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-bold text-muted-foreground w-4">{i + 1}</span>
                    <span className="text-sm font-medium truncate">{c.full_name}</span>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-semibold tabular-nums">{formatXAF(c.total_spent)}</div>
                    <div className="text-[11px] text-primary">{c.loyalty_points} pts</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-orange-500" /> Alertes stock</h2>
              <p className="text-xs text-muted-foreground">Produits sous le seuil</p>
            </div>
            <Link to="/stocks" className="text-xs text-primary hover:underline flex items-center gap-1">Stocks <ArrowRight className="h-3 w-3" /></Link>
          </div>
          {lowStock.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Tous les stocks sont OK.</div>
          ) : (
            <div className="divide-y divide-border">
              {lowStock.slice(0, 6).map((p) => (
                <div key={p.id} className="flex items-center justify-between py-3">
                  <span className="text-sm font-medium truncate">{p.name}</span>
                  <span className="text-orange-600 font-semibold tabular-nums text-sm">
                    {formatNumber(p.stock_quantity, 2)} {p.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {expiringLots.length > 0 && (
        <Card className="mt-6 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold flex items-center gap-2"><Slice className="h-4 w-4 text-orange-500" /> Lots à surveiller (DLC ≤ 7 jours)</h2>
            <Link to="/lots" className="text-xs text-primary hover:underline flex items-center gap-1">Lots <ArrowRight className="h-3 w-3" /></Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {expiringLots.map((l) => (
              <div key={l.id} className="rounded-md border border-orange-400/40 bg-orange-500/5 p-3">
                <div className="text-xs uppercase text-muted-foreground">{l.animal_type}</div>
                <div className="font-mono text-sm font-medium">{l.lot_code}</div>
                <div className="text-xs text-orange-600 mt-1">DLC : {formatDate(l.expiry_date)}</div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </AppShell>
  );
}
