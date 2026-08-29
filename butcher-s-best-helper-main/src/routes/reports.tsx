import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileText, BarChart3, CalendarRange, TrendingUp, TrendingDown, Wallet, ShoppingBag, Package } from "lucide-react";
import { formatXAF } from "@/lib/format";

export const Route = createFileRoute("/reports")({ component: ReportsPage });

type Sale = {
  id: string;
  total: number;
  discount: number;
  payment_method: string;
  points_earned: number;
  points_used: number;
  source: string;
  created_at: string;
  customer_name: string | null;
};

type SalesReport = {
  range?: { from: string; to: string };
  summary: {
    total_revenue: number;
    total_discount: number;
    transaction_count: number;
    average_ticket: number;
    total_points_awarded: number;
  };
  by_payment_method: Record<string, { count: number; total: number }>;
  top_products: { product_name: string; quantity: number; subtotal: number }[];
  sales: Sale[];
};

type Profitability = {
  range: { from: string; to: string };
  ca: { boucherie: number; shawarma: number; alimentation: number; total: number };
  achats: { lots: number; lots_cnt: number; commandes: number; commandes_cnt: number; total: number };
  charges: { boucherie: number; shawarma: number; alimentation: number; general: number; total: number };
  charges_pending: { boucherie: number; shawarma: number; alimentation: number; general: number; total: number };
  profit: { boucherie: number; shawarma: number; alimentation: number; total: number };
  flagged: { cnt: number; total: number };
  encaissements: Record<string, { total: number; cnt: number }>;
  total_encaisse: number;
  expenses: Array<{ id: string; category: string; module: string; description: string; amount: number; date_recorded: string; status: string }>;
};

type StockValue = {
  total_cost_value: number;
  total_sale_value: number;
  potential_margin: number;
  by_category: Record<string, { count: number; sale_value: number; cost_value: number }>;
};

const EMPTY: SalesReport = {
  summary: { total_revenue: 0, total_discount: 0, transaction_count: 0, average_ticket: 0, total_points_awarded: 0 },
  by_payment_method: {},
  top_products: [],
  sales: [],
};

const PERIOD_LABEL: Record<string, string> = {
  today:  "Aujourd'hui",
  week:   "7 derniers jours",
  month:  "30 derniers jours",
  year:   "12 derniers mois",
  custom: "Période personnalisée",
};

const MOD_LABELS: Record<string, string> = {
  boucherie:    "🏪 Boucherie",
  shawarma:     "🥙 Shawarma",
  alimentation: "🛒 Alimentation",
  general:      "📦 Général",
};

const MOD_COLORS: Record<string, string> = {
  boucherie:    "border-border",
  shawarma:     "border-orange-200 dark:border-orange-800",
  alimentation: "border-green-200 dark:border-green-800",
  general:      "border-blue-200 dark:border-blue-800",
};

const CAT_LABELS: Record<string, string> = {
  internet:  "Internet / Téléphone",
  paper:     "Fournitures de bureau",
  resources: "Personnel / Ressources",
  equipment: "Équipements",
  other:     "Autres charges",
};

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" :
    c === '"' ? "&quot;" : "&#39;",
  );
}

function buildReportHtml(data: SalesReport, period: string): string {
  const { summary, by_payment_method, top_products, sales } = data;
  const label = PERIOD_LABEL[period] ?? period;
  const now   = new Date().toLocaleString("fr-FR");

  const topProductRows = top_products.length
    ? top_products.map((p) => `
        <tr>
          <td>${esc(p.product_name)}</td>
          <td class="r">${Number(p.quantity).toFixed(2)}</td>
          <td class="r">${esc(formatXAF(p.subtotal))}</td>
        </tr>`).join("")
    : `<tr><td colspan="3" class="empty">Aucune donnée</td></tr>`;

  const paymentRows = Object.keys(by_payment_method).length
    ? Object.entries(by_payment_method).map(([m, v]) => `
        <tr>
          <td>${esc(m.replace(/_/g, " "))}</td>
          <td class="r">${v.count}</td>
          <td class="r">${esc(formatXAF(v.total))}</td>
        </tr>`).join("")
    : `<tr><td colspan="3" class="empty">Aucune donnée</td></tr>`;

  const SOURCE_TAG: Record<string, string> = {
    pos:           "🏪 Boucherie",
    shawarma:      "🥙 Shawarma",
    alimentation:  "🛒 Alimentation",
  };
  const salesRows = sales.length
    ? sales.map((s) => {
        const d = new Date(s.created_at);
        const srcTag = SOURCE_TAG[s.source] ?? s.source;
        return `
        <tr>
          <td>${esc(s.id.slice(-8).toUpperCase())}</td>
          <td>${esc(d.toLocaleDateString("fr-FR"))}</td>
          <td>${esc(d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }))}</td>
          <td>${esc(s.customer_name ?? "Anonyme")}</td>
          <td><small style="color:#666">${esc(srcTag)}</small></td>
          <td class="r">${esc(formatXAF(s.total))}</td>
          <td class="r">${s.discount > 0 ? esc(formatXAF(s.discount)) : "—"}</td>
          <td>${esc(s.payment_method.replace(/_/g, " "))}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="8" class="empty">Aucune vente sur cette période</td></tr>`;

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>Rapport de ventes — ${esc(label)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; color: #111; line-height: 1.4; }
  .header { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 18px; }
  .header h1 { font-size: 20pt; font-weight: 900; }
  .header .meta { font-size: 9pt; color: #555; margin-top: 3px; }
  .kpi { display: flex; gap: 12px; margin-bottom: 22px; }
  .kpi-card { flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 12px 14px; background: #fafafa; }
  .kpi-card .lbl { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 0.5px; color: #666; }
  .kpi-card .val { font-size: 16pt; font-weight: 700; margin-top: 4px; }
  .section { margin-bottom: 24px; page-break-inside: avoid; }
  .section h2 { font-size: 11pt; font-weight: 700; text-transform: uppercase; border-bottom: 1.5px solid #111; padding-bottom: 4px; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  thead tr { background: #111; color: #fff; }
  thead th { padding: 6px 8px; text-align: left; font-weight: 600; }
  thead th.r { text-align: right; }
  tbody td { padding: 5px 8px; border-bottom: 1px solid #e8e8e8; }
  tbody tr:nth-child(even) td { background: #f5f5f5; }
  .r { text-align: right; }
  .empty { text-align: center; color: #999; padding: 16px 0; font-style: italic; }
  .footer { margin-top: 28px; border-top: 1px solid #ccc; padding-top: 8px; font-size: 8pt; color: #888; display: flex; justify-content: space-between; }
  @media screen { body { max-width: 860px; margin: 32px auto; padding: 32px; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.1); } }
</style>
</head>
<body>
<div class="header">
  <h1>Rapport de ventes</h1>
  <div class="meta">Période : <strong>${esc(label)}</strong> &nbsp;|&nbsp; Généré le ${esc(now)}</div>
</div>
<div class="kpi">
  <div class="kpi-card"><div class="lbl">Chiffre d'affaires</div><div class="val">${esc(formatXAF(summary.total_revenue))}</div></div>
  <div class="kpi-card"><div class="lbl">Transactions</div><div class="val">${summary.transaction_count}</div></div>
  <div class="kpi-card"><div class="lbl">Panier moyen</div><div class="val">${esc(formatXAF(summary.average_ticket ?? 0))}</div></div>
  <div class="kpi-card"><div class="lbl">Remises totales</div><div class="val">${esc(formatXAF(summary.total_discount ?? 0))}</div></div>
</div>
<div class="section"><h2>Top produits</h2>
  <table><thead><tr><th>Produit</th><th class="r">Quantité</th><th class="r">CA</th></tr></thead><tbody>${topProductRows}</tbody></table>
</div>
<div class="section"><h2>Par mode de paiement</h2>
  <table><thead><tr><th>Mode</th><th class="r">Ventes</th><th class="r">Total</th></tr></thead><tbody>${paymentRows}</tbody></table>
</div>
<div class="section"><h2>Détail des ventes</h2>
  <table><thead><tr><th>Réf.</th><th>Date</th><th>Heure</th><th>Client</th><th>Module</th><th class="r">Total</th><th class="r">Remise</th><th>Paiement</th></tr></thead><tbody>${salesRows}</tbody></table>
</div>
<div class="footer"><span>Sultan Charcuterie</span><span>Rapport généré automatiquement — confidentiel</span></div>
</body></html>`;
}

// ── ProfitabilityTimelineChart ────────────────────────────────────────────

type TimelinePreset = "8w" | "3m" | "6m" | "1y" | "custom";
type TimelinePeriodItem = { period: string; ca: number; charges: number; achats: number; profit: number };

const TIMELINE_PRESETS: { v: TimelinePreset; l: string }[] = [
  { v: "8w",  l: "8 semaines" },
  { v: "3m",  l: "3 mois" },
  { v: "6m",  l: "6 mois" },
  { v: "1y",  l: "1 an" },
  { v: "custom", l: "Personnalisé" },
];

function timelinePresetRange(preset: TimelinePreset, cFrom: string, cTo: string): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === "custom") return { from: cFrom, to: cTo || to };
  const from = new Date(now);
  if      (preset === "8w") from.setDate(from.getDate() - 56);
  else if (preset === "3m") from.setMonth(from.getMonth() - 3);
  else if (preset === "6m") from.setMonth(from.getMonth() - 6);
  else                      from.setFullYear(from.getFullYear() - 1);
  return { from: from.toISOString().slice(0, 10), to };
}

function ProfitabilityTimelineChart() {
  const [preset, setPreset] = useState<TimelinePreset>("3m");
  const [granularity, setGranularity] = useState<"week" | "month">("week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo,   setCustomTo]   = useState("");
  const [periods, setPeriods] = useState<TimelinePeriodItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (preset === "custom" && (!customFrom || !customTo)) return;
    const { from, to } = timelinePresetRange(preset, customFrom, customTo);
    setLoading(true);
    (api.reports as any).profitabilityTimeline({ from, to, interval: granularity })
      .then((data: any) => { setPeriods(data.periods ?? []); setLoading(false); })
      .catch(() => setLoading(false));
  }, [preset, granularity, customFrom, customTo]);

  const maxVal = Math.max(...periods.map((p) => Number(p.ca)), 1);

  const fmtPeriod = (iso: string) => {
    if (!iso) return iso;
    const d = new Date(iso);
    return granularity === "month"
      ? `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`
      : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  };

  const fmtK = (v: number) => Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}k` : `${v}`;

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-base flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />Évolution temporelle de la rentabilité
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">CA, achats, charges et bénéfice net par période</p>
        </div>
        {/* Granularité */}
        <div className="flex gap-1 bg-secondary/50 rounded-lg p-1">
          {(["week", "month"] as const).map((g) => (
            <button
              key={g}
              onClick={() => setGranularity(g)}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                granularity === g ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {g === "week" ? "Par semaine" : "Par mois"}
            </button>
          ))}
        </div>
      </div>

      {/* Preset buttons */}
      <div className="flex flex-wrap gap-1.5">
        {TIMELINE_PRESETS.map((p) => (
          <button
            key={p.v}
            onClick={() => setPreset(p.v)}
            className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
              preset === p.v
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-secondary/40 text-muted-foreground border-border hover:bg-secondary"
            }`}
          >
            {p.v === "custom" && <CalendarRange className="h-3 w-3" />}
            {p.l}
          </button>
        ))}
      </div>

      {/* Custom calendar */}
      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-secondary/30 border border-border">
          <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-8 w-36 text-xs" />
          <span className="text-xs text-muted-foreground">→</span>
          <Input type="date" value={customTo}   onChange={(e) => setCustomTo(e.target.value)}   className="h-8 w-36 text-xs" />
        </div>
      )}

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs">
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-primary inline-block" />CA</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-orange-500 inline-block" />Achats</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-destructive/70 inline-block" />Charges</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-success inline-block" />Bénéfice net</span>
      </div>

      {/* Chart */}
      {loading && <div className="h-40 flex items-center justify-center text-sm text-muted-foreground">Chargement…</div>}
      {!loading && periods.length === 0 && (
        <div className="h-40 flex items-center justify-center text-sm text-muted-foreground">Aucune donnée sur cette période</div>
      )}
      {!loading && periods.length > 0 && (
        <div className="overflow-x-auto">
          <div className="flex items-end gap-2" style={{ minWidth: periods.length * 64 }}>
            {periods.map((p) => {
              const caH    = Math.max((Number(p.ca)      / maxVal) * 100, Number(p.ca)      > 0 ? 3 : 0);
              const achH   = Math.max((Number(p.achats)  / maxVal) * 100, Number(p.achats)  > 0 ? 3 : 0);
              const chH    = Math.max((Number(p.charges) / maxVal) * 100, Number(p.charges) > 0 ? 3 : 0);
              const profH  = Math.max((Math.abs(Number(p.profit)) / maxVal) * 100, Math.abs(Number(p.profit)) > 0 ? 3 : 0);
              const isPos  = Number(p.profit) >= 0;
              return (
                <div key={p.period} className="flex flex-col items-center gap-1 flex-1 min-w-[56px]">
                  <div className="flex items-end gap-0.5 w-full" style={{ height: 120 }}>
                    <div
                      className="flex-1 rounded-t-sm bg-primary/80 hover:bg-primary transition-all cursor-default"
                      style={{ height: `${caH}px` }}
                      title={`CA : ${formatXAF(Number(p.ca))}`}
                    />
                    <div
                      className="flex-1 rounded-t-sm bg-orange-500/80 hover:bg-orange-500 transition-all cursor-default"
                      style={{ height: `${achH}px` }}
                      title={`Achats : ${formatXAF(Number(p.achats))}`}
                    />
                    <div
                      className="flex-1 rounded-t-sm bg-destructive/60 hover:bg-destructive/80 transition-all cursor-default"
                      style={{ height: `${chH}px` }}
                      title={`Charges : ${formatXAF(Number(p.charges))}`}
                    />
                    <div
                      className={`flex-1 rounded-t-sm transition-all cursor-default ${isPos ? "bg-success/80 hover:bg-success" : "bg-destructive/80 hover:bg-destructive"}`}
                      style={{ height: `${profH}px` }}
                      title={`Bénéfice : ${isPos ? "+" : ""}${formatXAF(Number(p.profit))}`}
                    />
                  </div>
                  <div className="text-[9px] font-semibold text-center tabular-nums"
                    style={{ color: isPos ? "hsl(var(--success))" : "hsl(var(--destructive))" }}>
                    {fmtK(Number(p.profit))}
                  </div>
                  <div className="text-[9px] text-muted-foreground text-center">{fmtPeriod(p.period)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ReportsPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [activeTab, setActiveTab] = useState<"ventes" | "compta">("ventes");
  const [sourceFilter, setSourceFilter] = useState<"all" | "pos" | "shawarma" | "alimentation">("all");
  const [period, setPeriod] = useState<"today" | "week" | "month" | "year" | "custom">("week");
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo,   setCustomTo]   = useState(today);
  const [customApplied, setCustomApplied] = useState<{ from: string; to: string } | null>(null);
  const [data, setData] = useState<SalesReport>(EMPTY);
  const [loadingSales, setLoadingSales] = useState(false);
  const [profitData, setProfitData] = useState<Profitability | null>(null);
  const [stockData, setStockData] = useState<StockValue | null>(null);
  const [loadingProfit, setLoadingProfit] = useState(false);
  const fromRef = useRef<HTMLInputElement>(null);

  const fetchParams = {
    ...(period === "custom" && customApplied
      ? { period: "custom", from: customApplied.from, to: `${customApplied.to}T23:59:59` }
      : { period }),
    ...(sourceFilter !== "all" ? { source: sourceFilter } : {}),
  };

  useEffect(() => {
    if (period === "custom" && !customApplied) return;
    setLoadingSales(true);
    setData(EMPTY);
    (api.reports.sales(fetchParams) as Promise<SalesReport>)
      .then((d) => { setData(d); setLoadingSales(false); })
      .catch(() => { setLoadingSales(false); });
  }, [period, customApplied, sourceFilter]);

  // Compute profitability date range from period
  const getProfitRange = () => {
    if (period === "custom" && customApplied) {
      return { from: customApplied.from, to: customApplied.to };
    }
    const now = new Date();
    const to = today;
    if (period === "today") return { from: today, to };
    if (period === "week") {
      const d = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
      return { from: d.toISOString().slice(0, 10), to };
    }
    if (period === "month") {
      const d = new Date(now.getTime() - 30 * 24 * 3600 * 1000);
      return { from: d.toISOString().slice(0, 10), to };
    }
    if (period === "year") {
      const d = new Date(now);
      d.setFullYear(d.getFullYear() - 1);
      return { from: d.toISOString().slice(0, 10), to };
    }
    return { from: today, to };
  };

  useEffect(() => {
    if (activeTab !== "compta") return;
    if (period === "custom" && !customApplied) return;
    const range = getProfitRange();
    setLoadingProfit(true);
    Promise.all([
      api.reports.profitability(range) as Promise<Profitability>,
      api.reports.stockValue() as Promise<StockValue>,
    ])
      .then(([p, s]) => { setProfitData(p); setStockData(s); })
      .catch(() => {})
      .finally(() => setLoadingProfit(false));
  }, [activeTab, period, customApplied]);

  const customLabel = customApplied
    ? `${new Date(customApplied.from).toLocaleDateString("fr-FR")} → ${new Date(customApplied.to).toLocaleDateString("fr-FR")}`
    : "Période personnalisée";

  const periodDisplayLabel = period === "custom" ? customLabel : (PERIOD_LABEL[period] ?? period);

  const SOURCE_DISPLAY: Record<string, string> = {
    all: "Toutes sources", pos: "Boucherie", shawarma: "Shawarma", alimentation: "Alimentation",
  };

  const exportPDF = () => {
    const periodLabel = period === "custom" ? customLabel : period;
    const srcLabel = sourceFilter !== "all" ? ` — ${SOURCE_DISPLAY[sourceFilter]}` : "";
    const html = buildReportHtml(data, `${periodLabel}${srcLabel}`);
    const blob = new Blob([html], { type: "text/html; charset=utf-8" });
    const url  = URL.createObjectURL(blob);
    const win  = window.open(url, "_blank", "width=960,height=800");
    if (!win) { URL.revokeObjectURL(url); alert("Popups bloqués"); return; }
    win.onafterprint = () => { win.close(); URL.revokeObjectURL(url); };
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setTimeout(() => { win.focus(); win.print(); }, 600);
  };

  const { summary, by_payment_method, top_products } = data;

  return (
    <AppShell
      title="Rapports"
      subtitle="Analyse des ventes, rentabilité et exports comptables"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {(["today", "week", "month", "year"] as const).map((p) => (
            <Button key={p} variant={period === p ? "default" : "outline"} size="sm"
              onClick={() => { setPeriod(p); setCustomApplied(null); }}>
              {PERIOD_LABEL[p]}
            </Button>
          ))}
          <Button
            variant={period === "custom" ? "default" : "outline"}
            size="sm"
            onClick={() => { setPeriod("custom"); setTimeout(() => fromRef.current?.focus(), 50); }}
          >
            <CalendarRange className="h-4 w-4 mr-1.5" />Personnalisé
          </Button>
          {activeTab === "ventes" && (
            <Button onClick={exportPDF} variant="outline" size="sm" disabled={loadingSales}>
              <FileText className="h-4 w-4 mr-1.5" />{loadingSales ? "Chargement…" : "Exporter PDF"}
            </Button>
          )}
        </div>
      }
    >
      {/* ── Calendrier personnalisé ── */}
      {period === "custom" && (
        <div className="mb-6 rounded-xl border-2 border-primary/20 bg-primary/5 p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-primary">Date de début</Label>
              <Input ref={fromRef} type="date" value={customFrom} max={customTo}
                onChange={(e) => setCustomFrom(e.target.value)} className="w-40 bg-background" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-primary">Date de fin</Label>
              <Input type="date" value={customTo} min={customFrom} max={today}
                onChange={(e) => setCustomTo(e.target.value)} className="w-40 bg-background" />
            </div>
            <Button onClick={() => { if (customFrom && customTo) setCustomApplied({ from: customFrom, to: customTo }); }}
              disabled={!customFrom || !customTo} className="shrink-0">
              Afficher le rapport
            </Button>
            {customApplied && (
              <span className="text-sm text-muted-foreground">{customLabel}</span>
            )}
          </div>
          {!customApplied && (
            <p className="mt-2 text-xs text-muted-foreground">Choisissez vos dates puis cliquez sur « Afficher le rapport ».</p>
          )}
        </div>
      )}

      {/* ── Période active ── */}
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <BarChart3 className="h-4 w-4 shrink-0" />
        <span>Période : <strong className="text-foreground">{periodDisplayLabel}</strong></span>
        {sourceFilter !== "all" && (
          <span className="text-xs bg-primary/10 text-primary border border-primary/20 rounded px-1.5 py-0.5 font-semibold">
            {SOURCE_DISPLAY[sourceFilter]}
          </span>
        )}
        {loadingSales && (
          <span className="text-xs animate-pulse text-primary">Chargement…</span>
        )}
        {!loadingSales && data.range && (
          <span className="text-xs border border-border rounded px-1.5 py-0.5 opacity-70">
            {new Date(data.range.from).toLocaleDateString("fr-FR")} → {new Date(data.range.to).toLocaleDateString("fr-FR")}
          </span>
        )}
      </div>

      {/* ── Tabs ── */}
      <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg w-fit mb-6">
        <button
          onClick={() => setActiveTab("ventes")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-md transition-all ${activeTab === "ventes" ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          <BarChart3 className="h-3.5 w-3.5" />Ventes
        </button>
        <button
          onClick={() => setActiveTab("compta")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-md transition-all ${activeTab === "compta" ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          <Wallet className="h-3.5 w-3.5" />Comptabilité avancée
        </button>
      </div>

      {/* ══ Onglet Ventes ══ */}
      {activeTab === "ventes" && (
        <>
          {/* ── Filtre par module ── */}
          <div className="flex flex-wrap gap-2 mb-5">
            {([
              { v: "all",          l: "Toutes sources" },
              { v: "pos",          l: "🏪 Boucherie" },
              { v: "shawarma",     l: "🥙 Shawarma" },
              { v: "alimentation", l: "🛒 Alimentation" },
            ] as const).map(({ v, l }) => (
              <button
                key={v}
                onClick={() => setSourceFilter(v)}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold border-2 transition-colors ${
                  sourceFilter === v
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-background border-border text-muted-foreground hover:border-primary/40"
                }`}
              >{l}</button>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-4 mb-6">
            <Card className="p-5">
              <div className="text-xs uppercase text-muted-foreground">Chiffre d'affaires</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums text-primary">{formatXAF(summary.total_revenue)}</div>
            </Card>
            <Card className="p-5">
              <div className="text-xs uppercase text-muted-foreground">Ventes</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{summary.transaction_count}</div>
            </Card>
            <Card className="p-5">
              <div className="text-xs uppercase text-muted-foreground">Panier moyen</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{formatXAF(summary.average_ticket ?? 0)}</div>
            </Card>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="p-5">
              <h2 className="font-semibold mb-4 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-primary" /> Top produits
              </h2>
              <div className="divide-y divide-border">
                {top_products.map((p) => (
                  <div key={p.product_name} className="py-2 flex items-center justify-between text-sm">
                    <span className="truncate">{p.product_name}</span>
                    <div className="text-right tabular-nums">
                      <div className="font-medium">{formatXAF(p.subtotal)}</div>
                      <div className="text-xs text-muted-foreground">{Number(p.quantity).toFixed(2)} u</div>
                    </div>
                  </div>
                ))}
                {top_products.length === 0 && (
                  <div className="py-8 text-center text-sm text-muted-foreground">Aucune donnée</div>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="font-semibold mb-4">Par mode de paiement</h2>
              <div className="divide-y divide-border">
                {Object.entries(by_payment_method).map(([m, v]) => (
                  <div key={m} className="py-2 flex items-center justify-between text-sm">
                    <span className="capitalize">{m.replace(/_/g, " ")}</span>
                    <div className="text-right">
                      <span className="font-medium tabular-nums">{formatXAF(v.total)}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{v.count} vente{v.count > 1 ? "s" : ""}</span>
                    </div>
                  </div>
                ))}
                {Object.keys(by_payment_method).length === 0 && (
                  <div className="py-8 text-center text-sm text-muted-foreground">Aucune donnée</div>
                )}
              </div>
            </Card>
          </div>
        </>
      )}

      {/* ══ Onglet Comptabilité avancée ══ */}
      {activeTab === "compta" && (
        <>
          {period === "custom" && !customApplied ? (
            <div className="py-16 text-center text-muted-foreground">
              <Wallet className="h-12 w-12 mx-auto mb-3 opacity-20" />
              <p>Sélectionnez une période personnalisée et cliquez sur « Afficher le rapport ».</p>
            </div>
          ) : loadingProfit ? (
            <div className="py-16 text-center text-muted-foreground">Chargement de la comptabilité…</div>
          ) : profitData ? (
            <div className="space-y-6">
              {/* ── KPI résumé ── */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Card className="p-4 text-center">
                  <div className="text-xs uppercase text-muted-foreground mb-1">CA total</div>
                  <div className="text-xl font-bold tabular-nums text-primary">{formatXAF(profitData.ca.total)}</div>
                </Card>
                <Card className="p-4 text-center">
                  <div className="flex items-center justify-center gap-1 text-xs uppercase text-muted-foreground mb-1">
                    <ShoppingBag className="h-3.5 w-3.5" />Coût achats
                  </div>
                  <div className="text-xl font-bold tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(profitData.achats.total)}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {profitData.achats.lots_cnt > 0 && `${profitData.achats.lots_cnt} lot(s)`}
                    {profitData.achats.lots_cnt > 0 && profitData.achats.commandes_cnt > 0 && " · "}
                    {profitData.achats.commandes_cnt > 0 && `${profitData.achats.commandes_cnt} commande(s)`}
                  </div>
                </Card>
                <Card className="p-4 text-center">
                  <div className="text-xs uppercase text-muted-foreground mb-1">Charges payées</div>
                  <div className="text-xl font-bold tabular-nums text-destructive">{formatXAF(profitData.charges.total)}</div>
                  {(profitData.charges_pending?.total ?? 0) > 0 && (
                    <div className="text-[10px] text-yellow-600 dark:text-yellow-400 mt-0.5">
                      +{formatXAF(profitData.charges_pending.total)} en attente
                    </div>
                  )}
                </Card>
                <Card className={`p-4 text-center ${profitData.profit.total >= 0 ? "border-success/30 bg-success/5" : "border-destructive/30 bg-destructive/5"}`}>
                  <div className="text-xs uppercase text-muted-foreground mb-1">Bénéfice net</div>
                  <div className={`text-xl font-bold tabular-nums flex items-center justify-center gap-1 ${profitData.profit.total >= 0 ? "text-success" : "text-destructive"}`}>
                    {profitData.profit.total >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                    {formatXAF(Math.abs(profitData.profit.total))}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {profitData.ca.total > 0 ? `Marge nette ${((profitData.profit.total / profitData.ca.total) * 100).toFixed(1)} %` : ""}
                  </div>
                </Card>
              </div>

              {/* ── Graphe visuel CA vs Achats vs Charges vs Bénéfice ── */}
              {profitData.ca.total > 0 && (() => {
                const max = profitData.ca.total;
                const bars: { label: string; val: number; color: string; pct: number; signed?: boolean }[] = [
                  { label: "Chiffre d'affaires",     val: profitData.ca.total,      color: "bg-primary",        pct: 100 },
                  { label: "Coût des achats (COGS)",  val: profitData.achats.total,  color: "bg-orange-500",     pct: (profitData.achats.total  / max) * 100 },
                  { label: "Charges d'exploitation",  val: profitData.charges.total, color: "bg-destructive/70", pct: (profitData.charges.total / max) * 100 },
                  { label: "Bénéfice net",            val: profitData.profit.total,  color: profitData.profit.total >= 0 ? "bg-success" : "bg-destructive", pct: (Math.abs(profitData.profit.total) / max) * 100, signed: true },
                ];
                return (
                  <Card className="p-5">
                    <h2 className="font-semibold mb-4 flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" />Analyse de rentabilité — {periodDisplayLabel}</h2>
                    <div className="space-y-4">
                      {bars.map((b) => (
                        <div key={b.label}>
                          <div className="flex items-center justify-between text-sm mb-1.5">
                            <span className="font-medium">{b.label}</span>
                            <span className={`tabular-nums font-bold ${b.signed && b.val < 0 ? "text-destructive" : b.signed && b.val >= 0 ? "text-success" : ""}`}>
                              {b.signed && b.val >= 0 ? "+" : ""}{formatXAF(b.val)}
                            </span>
                          </div>
                          <div className="relative h-7 bg-secondary/50 rounded-md overflow-hidden">
                            <div
                              className={`h-full rounded-md transition-all duration-500 ${b.color}`}
                              style={{ width: `${Math.min(b.pct, 100).toFixed(1)}%` }}
                            />
                            <span className="absolute inset-0 flex items-center px-2 text-xs font-semibold text-foreground/70">
                              {b.pct.toFixed(1)} % du CA
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                );
              })()}

              {/* ── Évolution temporelle de la rentabilité ── */}
              <ProfitabilityTimelineChart />

              {/* ── Tableau récapitulatif par module ── */}
              <Card className="overflow-hidden p-0">
                <div className="px-5 py-4 border-b border-border bg-secondary/30">
                  <h2 className="font-semibold">Récapitulatif par module</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">Boucherie : CA − achats (lots) − charges · Autres : CA − charges</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-secondary/50">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold text-muted-foreground">Module</th>
                        <th className="px-4 py-3 text-right font-semibold text-muted-foreground">CA</th>
                        <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-orange-600 dark:text-orange-400">Coût achats</th>
                        <th className="px-4 py-3 text-right font-semibold text-muted-foreground">Charges</th>
                        <th className="px-4 py-3 text-right font-semibold text-muted-foreground">Bénéfice net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(["boucherie", "shawarma", "alimentation"] as const).map((mod) => {
                        const ca   = profitData.ca[mod];
                        const ch   = profitData.charges[mod];
                        const ach  = mod === "boucherie" ? profitData.achats.lots : 0;
                        const profit = profitData.profit[mod];
                        return (
                          <tr key={mod} className={`border-l-4 ${MOD_COLORS[mod]}`}>
                            <td className="px-4 py-3.5 font-medium">{MOD_LABELS[mod]}</td>
                            <td className="px-4 py-3.5 text-right tabular-nums text-primary font-semibold">{formatXAF(ca)}</td>
                            <td className="px-4 py-3.5 text-right tabular-nums text-orange-600 dark:text-orange-400">{ach > 0 ? formatXAF(ach) : "—"}</td>
                            <td className="px-4 py-3.5 text-right tabular-nums text-destructive">{ch > 0 ? formatXAF(ch) : "—"}</td>
                            <td className={`px-4 py-3.5 text-right tabular-nums font-bold ${profit >= 0 ? "text-success" : "text-destructive"}`}>
                              {profit >= 0 ? "+" : ""}{formatXAF(profit)}
                            </td>
                          </tr>
                        );
                      })}
                      {/* Charges générales */}
                      {profitData.charges.general > 0 && (
                        <tr className="border-l-4 border-l-blue-200 dark:border-l-blue-800 bg-secondary/10">
                          <td className="px-4 py-3.5 font-medium text-muted-foreground">{MOD_LABELS.general}</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-destructive">{formatXAF(profitData.charges.general)}</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                        </tr>
                      )}
                      {/* Commandes fournisseurs (achats non-animaux) */}
                      {profitData.achats.commandes > 0 && (
                        <tr className="border-l-4 border-l-orange-200 dark:border-l-orange-800 bg-secondary/10">
                          <td className="px-4 py-3.5 font-medium text-muted-foreground">Commandes fournisseurs</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(profitData.achats.commandes)}</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                        </tr>
                      )}
                      {/* Charges non-payées (info) */}
                      {(profitData.charges_pending?.total ?? 0) > 0 && (
                        <tr className="border-l-4 border-l-yellow-400 bg-yellow-50/50 dark:bg-yellow-950/20">
                          <td className="px-4 py-3.5 font-medium text-yellow-700 dark:text-yellow-400">⏳ Charges non-payées (à venir)</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-yellow-600 dark:text-yellow-400">({formatXAF(profitData.charges_pending.total)})</td>
                          <td className="px-4 py-3.5 text-right text-xs text-muted-foreground italic">Non déduit</td>
                        </tr>
                      )}
                      {/* Tickets signalés exclus du CA */}
                      {(profitData.flagged?.cnt ?? 0) > 0 && (
                        <tr className="border-l-4 border-l-orange-400 bg-orange-50/50 dark:bg-orange-950/20">
                          <td className="px-4 py-3.5 font-medium text-orange-700 dark:text-orange-400">⚠ Tickets signalés (exclus du CA)</td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-orange-500 line-through text-xs">{formatXAF(profitData.flagged.total)}</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right text-muted-foreground">—</td>
                          <td className="px-4 py-3.5 text-right text-xs text-muted-foreground italic">{profitData.flagged.cnt} ticket(s)</td>
                        </tr>
                      )}
                      {/* Total */}
                      <tr className="bg-primary/5 font-bold border-t-2 border-border">
                        <td className="px-4 py-4">TOTAL</td>
                        <td className="px-4 py-4 text-right tabular-nums text-primary">{formatXAF(profitData.ca.total)}</td>
                        <td className="px-4 py-4 text-right tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(profitData.achats.total)}</td>
                        <td className="px-4 py-4 text-right tabular-nums text-destructive">{formatXAF(profitData.charges.total)}</td>
                        <td className={`px-4 py-4 text-right tabular-nums text-lg ${profitData.profit.total >= 0 ? "text-success" : "text-destructive"}`}>
                          {profitData.profit.total >= 0 ? "+" : ""}{formatXAF(profitData.profit.total)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* ── Encaissements réels par mode de paiement ── */}
              {profitData.encaissements && Object.keys(profitData.encaissements).length > 0 && (
                <Card className="overflow-hidden p-0">
                  <div className="px-5 py-4 border-b border-border bg-secondary/30">
                    <h2 className="font-semibold">Encaissements réels par mode de paiement</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">Décomposition depuis le détail des paiements — tickets signalés exclus</p>
                  </div>
                  <div className="divide-y divide-border">
                    {Object.entries(profitData.encaissements)
                      .sort(([, a], [, b]) => b.total - a.total)
                      .map(([method, v]) => {
                        const labels: Record<string, string> = { cash: "💵 Espèces", mtn_momo: "📱 MTN MoMo", orange_money: "🟠 Orange Money", card: "💳 Carte", transfer: "🏦 Virement" };
                        const pct = profitData.total_encaisse > 0 ? (v.total / profitData.total_encaisse) * 100 : 0;
                        return (
                          <div key={method} className="px-5 py-3 flex items-center justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm font-semibold">{labels[method] ?? method}</span>
                                <span className="text-sm tabular-nums font-bold">{formatXAF(v.total)}</span>
                              </div>
                              <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                                <div className="h-full bg-primary/60 rounded-full" style={{ width: `${pct.toFixed(1)}%` }} />
                              </div>
                              <div className="text-xs text-muted-foreground mt-0.5">{v.cnt} transaction(s) · {pct.toFixed(1)} %</div>
                            </div>
                          </div>
                        );
                      })}
                    <div className="px-5 py-3 flex items-center justify-between bg-secondary/20 font-bold text-sm">
                      <span>TOTAL ENCAISSÉ</span>
                      <span className="tabular-nums text-primary">{formatXAF(profitData.total_encaisse)}</span>
                    </div>
                  </div>
                </Card>
              )}

              {/* ── Rentabilité du stock (valeur actuelle) ── */}
              {stockData && (
                <Card className="overflow-hidden p-0">
                  <div className="px-5 py-4 border-b border-border bg-secondary/30">
                    <h2 className="font-semibold flex items-center gap-2">
                      <Package className="h-4 w-4 text-primary" />Rentabilité du stock actuel
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Marge potentielle sur le stock présent, déduction faite des charges de la période
                    </p>
                  </div>
                  <div className="p-5 space-y-5">
                    {/* KPIs stock */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="text-center p-3 rounded-lg bg-secondary/30">
                        <div className="text-xs text-muted-foreground mb-1">Valeur d'achat stock</div>
                        <div className="font-bold tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(stockData.total_cost_value)}</div>
                      </div>
                      <div className="text-center p-3 rounded-lg bg-secondary/30">
                        <div className="text-xs text-muted-foreground mb-1">Valeur de vente stock</div>
                        <div className="font-bold tabular-nums text-primary">{formatXAF(stockData.total_sale_value)}</div>
                      </div>
                      <div className="text-center p-3 rounded-lg bg-secondary/30">
                        <div className="text-xs text-muted-foreground mb-1">Marge brute potentielle</div>
                        <div className="font-bold tabular-nums text-success">{formatXAF(stockData.potential_margin)}</div>
                      </div>
                      <div className={`text-center p-3 rounded-lg ${(stockData.potential_margin - profitData.charges.total) >= 0 ? "bg-success/10 border border-success/20" : "bg-destructive/10 border border-destructive/20"}`}>
                        <div className="text-xs text-muted-foreground mb-1">Bénéfice net potentiel</div>
                        <div className={`font-bold tabular-nums ${(stockData.potential_margin - profitData.charges.total) >= 0 ? "text-success" : "text-destructive"}`}>
                          {formatXAF(stockData.potential_margin - profitData.charges.total)}
                        </div>
                        <div className="text-[10px] text-muted-foreground">après charges ({formatXAF(profitData.charges.total)})</div>
                      </div>
                    </div>

                    {/* Graphe stock par catégorie */}
                    {Object.keys(stockData.by_category).length > 0 && (
                      <div>
                        <p className="text-sm font-semibold mb-3">Valeur du stock par catégorie</p>
                        <div className="space-y-3">
                          {Object.entries(stockData.by_category)
                            .sort(([, a], [, b]) => b.sale_value - a.sale_value)
                            .slice(0, 8)
                            .map(([cat, vals]) => {
                              const margin = vals.sale_value - vals.cost_value;
                              const marginPct = vals.sale_value > 0 ? (margin / vals.sale_value) * 100 : 0;
                              const maxVal = Math.max(...Object.values(stockData.by_category).map((v) => v.sale_value));
                              const barPct = maxVal > 0 ? (vals.sale_value / maxVal) * 100 : 0;
                              return (
                                <div key={cat}>
                                  <div className="flex items-center justify-between text-xs mb-1">
                                    <span className="font-medium truncate">{cat}</span>
                                    <div className="flex gap-3 shrink-0 ml-2">
                                      <span className="text-muted-foreground">{formatXAF(vals.cost_value)} coût</span>
                                      <span className="text-primary font-semibold">{formatXAF(vals.sale_value)} vente</span>
                                      <span className={`font-bold ${marginPct >= 0 ? "text-success" : "text-destructive"}`}>{marginPct.toFixed(0)}% marge</span>
                                    </div>
                                  </div>
                                  <div className="relative h-5 bg-secondary/40 rounded overflow-hidden">
                                    {/* cost bar */}
                                    <div className="absolute top-0 left-0 h-full bg-orange-400/50 rounded"
                                      style={{ width: `${(vals.cost_value / Math.max(vals.sale_value, 1)) * barPct}%` }} />
                                    {/* sale bar */}
                                    <div className="absolute top-0 left-0 h-full bg-primary/30 rounded"
                                      style={{ width: `${barPct.toFixed(1)}%` }} />
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {/* ── Détail CA par module ── */}
              <div className="grid grid-cols-3 gap-4">
                {(["boucherie", "shawarma", "alimentation"] as const).map((mod) => {
                  const ca    = profitData.ca[mod];
                  const share = profitData.ca.total > 0 ? (ca / profitData.ca.total) * 100 : 0;
                  return (
                    <Card key={mod} className={`p-4 border-l-4 ${MOD_COLORS[mod]}`}>
                      <div className="text-xs font-semibold text-muted-foreground mb-1">{MOD_LABELS[mod]}</div>
                      <div className="text-lg font-bold tabular-nums">{formatXAF(ca)}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{share.toFixed(1)} % du CA</div>
                    </Card>
                  );
                })}
              </div>

              {/* ── Détail des charges ── */}
              {profitData.expenses.length > 0 && (
                <Card className="overflow-hidden p-0">
                  <div className="px-5 py-4 border-b border-border bg-secondary/30">
                    <h2 className="font-semibold">Charges de la période</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">{profitData.expenses.length} charge(s) — total {formatXAF(profitData.expenses.reduce((s, e) => s + Number(e.amount), 0))}</p>
                  </div>
                  <div className="divide-y divide-border max-h-72 overflow-y-auto">
                    {profitData.expenses.map((exp) => (
                      <div key={exp.id} className="px-5 py-3 flex items-center justify-between text-sm">
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{exp.description}</div>
                          <div className="text-xs text-muted-foreground">{MOD_LABELS[exp.module] ?? exp.module} · {CAT_LABELS[exp.category] ?? exp.category} · {new Date(exp.date_recorded).toLocaleDateString("fr-FR")}</div>
                        </div>
                        <div className="text-right ml-4">
                          <div className="font-semibold tabular-nums">{formatXAF(Number(exp.amount))}</div>
                          <div className={`text-xs ${exp.status === "paid" ? "text-success" : exp.status === "overdue" ? "text-destructive" : "text-muted-foreground"}`}>
                            {exp.status === "paid" ? "Payé" : exp.status === "overdue" ? "En retard" : "En attente"}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
              {profitData.expenses.length === 0 && (
                <Card className="p-8 text-center text-muted-foreground">
                  <TrendingDown className="h-8 w-8 mx-auto mb-2 opacity-20" />
                  <p className="text-sm">Aucune charge enregistrée sur cette période.</p>
                </Card>
              )}
            </div>
          ) : null}
        </>
      )}
    </AppShell>
  );
}
