import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileText, BarChart3 } from "lucide-react";
import { formatXAF } from "@/lib/format";

export const Route = createFileRoute("/reports")({ component: ReportsPage });

type Sale = {
  id: string;
  total: number;
  discount: number;
  payment_method: string;
  points_earned: number;
  points_used: number;
  created_at: string;
  customer_name: string | null;
};

type SalesReport = {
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

const EMPTY: SalesReport = {
  summary: { total_revenue: 0, total_discount: 0, transaction_count: 0, average_ticket: 0, total_points_awarded: 0 },
  by_payment_method: {},
  top_products: [],
  sales: [],
};

const PERIOD_LABEL: Record<string, string> = {
  today: "Aujourd'hui",
  week:  "7 derniers jours",
  month: "30 derniers jours",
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

  const salesRows = sales.length
    ? sales.map((s) => {
        const d = new Date(s.created_at);
        return `
        <tr>
          <td>${esc(s.id.slice(-8).toUpperCase())}</td>
          <td>${esc(d.toLocaleDateString("fr-FR"))}</td>
          <td>${esc(d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }))}</td>
          <td>${esc(s.customer_name ?? "Anonyme")}</td>
          <td class="r">${esc(formatXAF(s.total))}</td>
          <td class="r">${s.discount > 0 ? esc(formatXAF(s.discount)) : "—"}</td>
          <td>${esc(s.payment_method.replace(/_/g, " "))}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="7" class="empty">Aucune vente sur cette période</td></tr>`;

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>Rapport de ventes — ${esc(label)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10pt;
    color: #111;
    line-height: 1.4;
  }

  /* ── En-tête ── */
  .header { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 18px; }
  .header h1 { font-size: 20pt; font-weight: 900; letter-spacing: 0.5px; }
  .header .meta { font-size: 9pt; color: #555; margin-top: 3px; }

  /* ── Cartes KPI ── */
  .kpi { display: flex; gap: 12px; margin-bottom: 22px; }
  .kpi-card {
    flex: 1;
    border: 1px solid #ddd;
    border-radius: 6px;
    padding: 12px 14px;
    background: #fafafa;
  }
  .kpi-card .lbl { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 0.5px; color: #666; }
  .kpi-card .val { font-size: 16pt; font-weight: 700; margin-top: 4px; }

  /* ── Sections ── */
  .section { margin-bottom: 24px; page-break-inside: avoid; }
  .section h2 {
    font-size: 11pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    border-bottom: 1.5px solid #111;
    padding-bottom: 4px;
    margin-bottom: 10px;
  }

  /* ── Tableaux ── */
  table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  thead tr { background: #111; color: #fff; }
  thead th { padding: 6px 8px; text-align: left; font-weight: 600; }
  thead th.r { text-align: right; }
  tbody td { padding: 5px 8px; border-bottom: 1px solid #e8e8e8; }
  tbody tr:nth-child(even) td { background: #f5f5f5; }
  .r { text-align: right; }
  .empty { text-align: center; color: #999; padding: 16px 0; font-style: italic; }

  /* ── Pied de page ── */
  .footer {
    margin-top: 28px;
    border-top: 1px solid #ccc;
    padding-top: 8px;
    font-size: 8pt;
    color: #888;
    display: flex;
    justify-content: space-between;
  }

  /* ── Aperçu écran ── */
  @media screen {
    body { max-width: 860px; margin: 32px auto; padding: 32px; background: #fff; box-shadow: 0 4px 24px rgba(0,0,0,.1); }
  }
  @media print {
    body { background: #fff; }
  }
</style>
</head>
<body>

<div class="header">
  <h1>Rapport de ventes</h1>
  <div class="meta">Période : <strong>${esc(label)}</strong> &nbsp;|&nbsp; Généré le ${esc(now)}</div>
</div>

<div class="kpi">
  <div class="kpi-card">
    <div class="lbl">Chiffre d'affaires</div>
    <div class="val">${esc(formatXAF(summary.total_revenue))}</div>
  </div>
  <div class="kpi-card">
    <div class="lbl">Transactions</div>
    <div class="val">${summary.transaction_count}</div>
  </div>
  <div class="kpi-card">
    <div class="lbl">Panier moyen</div>
    <div class="val">${esc(formatXAF(summary.average_ticket ?? 0))}</div>
  </div>
  <div class="kpi-card">
    <div class="lbl">Remises totales</div>
    <div class="val">${esc(formatXAF(summary.total_discount ?? 0))}</div>
  </div>
</div>

<div class="section">
  <h2>Top produits</h2>
  <table>
    <thead><tr><th>Produit</th><th class="r">Quantité</th><th class="r">CA</th></tr></thead>
    <tbody>${topProductRows}</tbody>
  </table>
</div>

<div class="section">
  <h2>Par mode de paiement</h2>
  <table>
    <thead><tr><th>Mode</th><th class="r">Ventes</th><th class="r">Total</th></tr></thead>
    <tbody>${paymentRows}</tbody>
  </table>
</div>

<div class="section">
  <h2>Détail des ventes</h2>
  <table>
    <thead>
      <tr>
        <th>Réf.</th>
        <th>Date</th>
        <th>Heure</th>
        <th>Client</th>
        <th class="r">Total</th>
        <th class="r">Remise</th>
        <th>Paiement</th>
      </tr>
    </thead>
    <tbody>${salesRows}</tbody>
  </table>
</div>

<div class="footer">
  <span>Sultan Charcuterie</span>
  <span>Rapport généré automatiquement &mdash; confidentiel</span>
</div>

</body>
</html>`;
}

function ReportsPage() {
  const [period, setPeriod] = useState<"today" | "week" | "month">("week");
  const [data, setData] = useState<SalesReport>(EMPTY);

  useEffect(() => {
    (api.reports.sales({ period }) as Promise<SalesReport>)
      .then(setData)
      .catch(() => {});
  }, [period]);

  const exportPDF = () => {
    const html = buildReportHtml(data, period);
    const blob = new Blob([html], { type: "text/html; charset=utf-8" });
    const url  = URL.createObjectURL(blob);
    const win  = window.open(url, "_blank", "width=960,height=800");
    if (!win) {
      URL.revokeObjectURL(url);
      alert("Popups bloqués — autorisez les popups pour ce site.");
      return;
    }
    win.onafterprint = () => { win.close(); URL.revokeObjectURL(url); };
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setTimeout(() => { win.focus(); win.print(); }, 600);
  };

  const { summary, by_payment_method, top_products } = data;

  return (
    <AppShell
      title="Rapports"
      subtitle="Analyse des ventes et exports comptables"
      actions={
        <div className="flex gap-2">
          {(["today", "week", "month"] as const).map((p) => (
            <Button key={p} variant={period === p ? "default" : "outline"} size="sm" onClick={() => setPeriod(p)}>
              {PERIOD_LABEL[p]}
            </Button>
          ))}
          <Button onClick={exportPDF} variant="outline">
            <FileText className="h-4 w-4 mr-1.5" />Exporter PDF
          </Button>
        </div>
      }
    >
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
    </AppShell>
  );
}
