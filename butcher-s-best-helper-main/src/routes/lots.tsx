import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AlertTriangle, CalendarRange, ChevronDown, ChevronRight, Clock, FileText, Pencil, Plus, Receipt, ShieldCheck, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatDateTime, formatNumber, formatXAF } from "@/lib/format";

export const Route = createFileRoute("/lots")({ component: TraceabilityPage });

// ── Types ─────────────────────────────────────────────────────────────────

type SaleItem = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
};

type Sale = {
  id: string;
  total: number;
  discount: number;
  payment_method: string;
  points_earned: number;
  created_at: string;
  flagged: boolean;
  flag_reason: string | null;
  modified_count: number;
  source: string; // 'pos' | 'shawarma'
  customers: { id: string | null; full_name: string | null; phone: string | null } | null;
  sale_items: SaleItem[];
};

type SaleModification = {
  id: string;
  modified_at: string;
  modifier_name: string | null;
  reason: string;
  old_total: number;
  new_total: number;
  old_payment_method: string | null;
  new_payment_method: string | null;
  old_items: unknown;
  new_items: unknown;
};

type Product = { id: string; name: string; sale_price: number; unit: string };

type EditItem = { product_id: string | null; product_name: string; quantity: number; unit_price: number };

type PieceBreakdown = { size: string; label: string; qty: number; avg_weight: number; price_per_piece: number };
type SimplePieceDetails = { mode: "piece"; qty: number; price_per_piece: number };
type PieceDetails = { mode: "pieces"; breakdown: PieceBreakdown[] } | SimplePieceDetails;

type Lot = {
  id: string; lot_code: string; animal_type: string; slaughter_date: string;
  slaughterhouse: string | null; halal_cert_number: string | null;
  carcass_weight: number | null; origin: string | null; status: string; expiry_date: string | null;
  purchase_price_per_kg: number | null;
  piece_details: PieceDetails | null;
  cut_type: string | null;
  avg_piece_weight: number | null;
};

// ── Constantes ────────────────────────────────────────────────────────────

const ANIMALS = [
  { v: "beef", l: "Bœuf" }, { v: "veal", l: "Veau" }, { v: "mutton", l: "Mouton" },
  { v: "lamb", l: "Agneau" }, { v: "goat", l: "Chèvre" }, { v: "poultry", l: "Volaille" },
];
const ANIMAL_LABELS: Record<string, string> = Object.fromEntries(ANIMALS.map((a) => [a.v, a.l]));

const MEAT_CATEGORIES_LOT = [
  { key: "beef",            animal_type: "beef",    cut_type: null,            label: "Bœuf",           mode: "kg"     },
  { key: "beef_filet",      animal_type: "beef",    cut_type: "filet",         label: "Filet de bœuf",  mode: "kg"     },
  { key: "beef_faux_filet", animal_type: "beef",    cut_type: "faux_filet",    label: "Faux-filet",     mode: "kg"     },
  { key: "beef_pattes",     animal_type: "beef",    cut_type: "pattes",        label: "Pattes de bœuf", mode: "piece"  },
  { key: "beef_rognon",     animal_type: "beef",    cut_type: "rognon",        label: "Rognon",         mode: "piece"  },
  { key: "beef_queue",      animal_type: "beef",    cut_type: "queue",         label: "Queue de bœuf",  mode: "piece"  },
  { key: "beef_trippes",    animal_type: "beef",    cut_type: "trippes",       label: "Trippes",        mode: "kg"     },
  { key: "beef_foie",       animal_type: "beef",    cut_type: "foie",          label: "Foie de bœuf",  mode: "kg"     },
  { key: "mutton",          animal_type: "mutton",  cut_type: null,            label: "Mouton",         mode: "kg"     },
  { key: "poultry",         animal_type: "poultry", cut_type: "poulet_entier", label: "Volaille",       mode: "pieces" },
] as const;
type LotCatKey = typeof MEAT_CATEGORIES_LOT[number]["key"];

function getCatLabel(animalType: string, cutType: string | null | undefined): string {
  const cat = MEAT_CATEGORIES_LOT.find(
    (c) => c.animal_type === animalType && (c.cut_type ?? null) === (cutType ?? null)
  );
  if (cat) return cat.label;
  return ANIMAL_LABELS[animalType] ?? animalType;
}

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Espèces", card: "Carte", mtn_momo: "MTN MoMo",
  orange_money: "Orange Money", transfer: "Virement", mixte: "Mixte",
};

const PAYMENT_OPTIONS = [
  { v: "cash", l: "Espèces" }, { v: "card", l: "Carte" },
  { v: "mtn_momo", l: "MTN MoMo" }, { v: "orange_money", l: "Orange Money" },
  { v: "transfer", l: "Virement" },
];

type Period = "today" | "week" | "month" | "year" | "custom";
const PRESET_PERIODS: { v: Exclude<Period, "custom">; l: string }[] = [
  { v: "today", l: "Aujourd'hui" },
  { v: "week",  l: "7 derniers jours" },
  { v: "month", l: "30 derniers jours" },
  { v: "year",  l: "1 an" },
];

function periodFrom(p: Exclude<Period, "custom">): string {
  const now = new Date();
  if (p === "today") return `${now.toISOString().slice(0, 10)}T00:00:00`;
  if (p === "week")  return new Date(now.getTime() - 7  * 86400000).toISOString();
  if (p === "year")  { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); return d.toISOString(); }
  return new Date(now.getTime() - 30 * 86400000).toISOString();
}

// ── LotCostsChart ─────────────────────────────────────────────────────────

type LotCostPreset = "4w" | "3m" | "6m" | "1y" | "custom";

const LOT_CHART_PRESETS: { v: LotCostPreset; l: string }[] = [
  { v: "4w",  l: "4 semaines" },
  { v: "3m",  l: "3 mois" },
  { v: "6m",  l: "6 mois" },
  { v: "1y",  l: "1 an" },
  { v: "custom", l: "Personnalisé" },
];

function lotCostPresetRange(preset: LotCostPreset, cFrom: string, cTo: string): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === "custom") return { from: cFrom, to: cTo || to };
  const from = new Date(now);
  if      (preset === "4w") from.setDate(from.getDate() - 28);
  else if (preset === "3m") from.setMonth(from.getMonth() - 3);
  else if (preset === "6m") from.setMonth(from.getMonth() - 6);
  else                      from.setFullYear(from.getFullYear() - 1);
  return { from: from.toISOString().slice(0, 10), to };
}

type LotCostWeek = { week_start: string; total_cost: number; lot_count: number; total_weight: number };

function LotCostsChart() {
  const [preset, setPreset] = useState<LotCostPreset>("3m");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo,   setCustomTo]   = useState("");
  const [weeks, setWeeks]   = useState<LotCostWeek[]>([]);
  const [summary, setSummary] = useState<{ total_cost: number; lot_count: number } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (preset === "custom" && (!customFrom || !customTo)) return;
    const { from, to } = lotCostPresetRange(preset, customFrom, customTo);
    setLoading(true);
    (api.reports as any).lotCosts({ from, to })
      .then((data: any) => {
        setWeeks(data.weeks ?? []);
        setSummary({ total_cost: Number(data.total_cost ?? 0), lot_count: Number(data.lot_count ?? 0) });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [preset, customFrom, customTo]);

  const maxCost = Math.max(...weeks.map((w) => Number(w.total_cost)), 1);

  const fmtWeek = (iso: string) => {
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}`;
  };

  return (
    <div className="mb-6 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="font-bold text-base">Coût total des achats animaux</h3>
          {summary && !loading && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {summary.lot_count} lot(s) · Total : <span className="font-semibold text-foreground">{summary.total_cost.toLocaleString("fr-FR")} XAF</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {LOT_CHART_PRESETS.map((p) => (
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
      </div>

      {preset === "custom" && (
        <div className="flex flex-wrap items-center gap-3 mb-4 p-3 rounded-lg bg-secondary/30 border border-border">
          <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="h-8 w-36 text-xs" />
          <span className="text-xs text-muted-foreground">→</span>
          <Input type="date" value={customTo}   onChange={(e) => setCustomTo(e.target.value)}   className="h-8 w-36 text-xs" />
        </div>
      )}

      {loading && <div className="h-32 flex items-center justify-center text-sm text-muted-foreground">Chargement…</div>}
      {!loading && weeks.length === 0 && (
        <div className="h-32 flex items-center justify-center text-sm text-muted-foreground">Aucun achat sur cette période</div>
      )}
      {!loading && weeks.length > 0 && (
        <div className="overflow-x-auto">
          <div className="flex items-end gap-1.5" style={{ minHeight: 120 }}>
            {weeks.map((w) => {
              const pct = (Number(w.total_cost) / maxCost) * 100;
              return (
                <div key={w.week_start} className="flex flex-col items-center gap-1 flex-1 min-w-[36px]">
                  <div className="text-[9px] font-semibold text-primary tabular-nums whitespace-nowrap">
                    {w.total_cost > 0 ? `${Math.round(Number(w.total_cost) / 1000)}k` : ""}
                  </div>
                  <div
                    className="w-full rounded-t-sm bg-primary/80 hover:bg-primary transition-all cursor-default"
                    style={{ height: `${Math.max(pct, w.total_cost > 0 ? 4 : 0)}px`, maxHeight: 100 }}
                    title={`Semaine du ${fmtWeek(w.week_start)} — ${Number(w.total_cost).toLocaleString("fr-FR")} XAF · ${w.lot_count} lot(s)`}
                  />
                  <div className="text-[9px] text-muted-foreground">{fmtWeek(w.week_start)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Page principale ───────────────────────────────────────────────────────

function TraceabilityPage() {
  const { user } = useAuth();
  const [lots, setLots] = useState<Lot[]>([]);
  const [lotOpen, setLotOpen] = useState(false);
  const canManageLots = user?.role === "admin" || user?.role === "manager";

  const loadLots = async () => {
    try {
      const res = await api.lots.list({ limit: 200 }) as { data: Lot[] };
      setLots(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement lots"); }
  };

  useEffect(() => { void loadLots(); }, []);

  const onDeleteLot = async (id: string) => {
    if (!confirm("Marquer ce lot comme épuisé ?")) return;
    try {
      await api.lots.update(id, { status: "depleted" });
      toast.success("Lot épuisé"); void loadLots();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell title="Traçabilité & Ventes" subtitle="Historique des tickets et lots de viande">
      <Tabs defaultValue="sales">
        <TabsList className="mb-6">
          <TabsTrigger value="sales"><Receipt className="h-4 w-4 mr-1.5" />Ventes & Tickets</TabsTrigger>
          <TabsTrigger value="lots"><ShieldCheck className="h-4 w-4 mr-1.5" />Lots de viande</TabsTrigger>
        </TabsList>

        {/* ── Onglet Ventes ──────────────────────────────────────────── */}
        <TabsContent value="sales">
          <SalesTab user={user} />
        </TabsContent>

        {/* ── Onglet Lots ────────────────────────────────────────────── */}
        <TabsContent value="lots">
          {canManageLots && (
            <div className="flex justify-end mb-4">
              <Dialog open={lotOpen} onOpenChange={setLotOpen}>
                <DialogTrigger asChild>
                  <Button><Plus className="h-4 w-4 mr-1.5" />Nouveau lot</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>Nouveau lot de viande</DialogTitle></DialogHeader>
                  <LotForm onDone={() => { setLotOpen(false); void loadLots(); }} />
                </DialogContent>
              </Dialog>
            </div>
          )}
          <LotCostsChart />
          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Lot</th>
                  <th className="px-4 py-3 font-medium">Animal</th>
                  <th className="px-4 py-3 font-medium">Abattage</th>
                  <th className="px-4 py-3 font-medium">Abattoir / Cert.</th>
                  <th className="px-4 py-3 font-medium text-right">Quantité</th>
                  <th className="px-4 py-3 font-medium text-right">Prix d'achat</th>
                  <th className="px-4 py-3 font-medium">DLC</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  {canManageLots && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lots.map((l) => {
                  const pd = l.piece_details as PieceDetails | null;
                  const piecesTotal = pd?.mode === "pieces" ? pd.breakdown.reduce((s, b) => s + b.qty, 0) : pd?.mode === "piece" ? pd.qty : 0;
                  const totalCost = pd?.mode === "piece"
                    ? pd.qty * pd.price_per_piece
                    : Number(l.carcass_weight || 0) * Number(l.purchase_price_per_kg || 0);
                  const hasCost = pd?.mode === "piece" ? pd.price_per_piece > 0 : Number(l.purchase_price_per_kg) > 0;
                  return (
                    <tr key={l.id} className="hover:bg-secondary/30">
                      <td className="px-4 py-3 font-mono font-medium">{l.lot_code}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-secondary font-medium">
                          {getCatLabel(l.animal_type, l.cut_type)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(l.slaughter_date)}</td>
                      <td className="px-4 py-3 text-xs">
                        <div>{l.slaughterhouse ?? "—"}</div>
                        {l.halal_cert_number && (
                          <div className="text-success flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" />{l.halal_cert_number}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-xs">
                        {pd ? (
                          <div>
                            <div className="font-semibold text-sm">{piecesTotal} pièces</div>
                            {pd.mode === "pieces" && (
                              <>
                                <div className="text-muted-foreground">
                                  {pd.breakdown.map(b => `${b.qty} ${b.label.split(" ")[0]}`).join(" · ")}
                                </div>
                                <div className="text-muted-foreground">≈ {formatNumber(l.carcass_weight, 1)} kg</div>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="font-medium">{l.carcass_weight ? `${formatNumber(l.carcass_weight, 1)} kg` : "—"}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs">
                        {hasCost ? (
                          <div>
                            {pd?.mode === "pieces" ? (
                              pd.breakdown.map(b => b.price_per_piece > 0 && (
                                <div key={b.size} className="text-muted-foreground">
                                  {b.label.split(" ")[0]} : <span className="font-medium">{formatXAF(b.price_per_piece)}/pcs</span>
                                </div>
                              ))
                            ) : pd?.mode === "piece" ? (
                              <div className="font-semibold">{formatXAF(pd.price_per_piece)}/pcs</div>
                            ) : (
                              <div className="font-semibold">{formatXAF(Number(l.purchase_price_per_kg))}/kg</div>
                            )}
                            <div className="font-bold text-primary mt-0.5">= {formatXAF(totalCost)}</div>
                          </div>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(l.expiry_date)}</td>
                      <td className="px-4 py-3"><span className="text-xs uppercase text-muted-foreground">{l.status}</span></td>
                      {canManageLots && (
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => onDeleteLot(l.id)} className="text-muted-foreground hover:text-destructive p-1.5" title="Marquer épuisé">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {lots.length === 0 && (
                  <tr><td colSpan={canManageLots ? 9 : 8} className="px-4 py-12 text-center text-muted-foreground">Aucun lot enregistré.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

// ── Onglet Ventes & Tickets ───────────────────────────────────────────────

type SourceFilter = "all" | "pos" | "shawarma" | "alimentation";

function SalesTab({ user }: { user: { role: string; full_name: string | null } | null }) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [sales, setSales] = useState<Sale[]>([]);
  const [period, setPeriod] = useState<Period>("week");
  const [customFrom, setCustomFrom] = useState(todayStr);
  const [customTo,   setCustomTo]   = useState(todayStr);
  const [customApplied, setCustomApplied] = useState<{ from: string; to: string } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [flaggingSale, setFlaggingSale] = useState<Sale | null>(null);
  const [viewingMods, setViewingMods] = useState<Sale | null>(null);
  const [deletingSale, setDeletingSale] = useState<Sale | null>(null);
  const fromRef = useRef<HTMLInputElement>(null);

  const isAdmin = user?.role === "admin" || user?.role === "manager";

  const loadSales = async () => {
    if (period === "custom" && !customApplied) return;
    setLoading(true);
    try {
      const baseParams =
        period === "custom" && customApplied
          ? { from: customApplied.from, to: `${customApplied.to}T23:59:59` }
          : { from: periodFrom(period as Exclude<Period, "custom">) };
      // Fetch all pages so the period filter is complete (limit: 500 truncated identical results)
      const PAGE_SIZE = 1000;
      const first = await api.sales.list({ ...baseParams, limit: PAGE_SIZE, page: 1 }) as { data: Sale[]; meta: { total: number; pages: number } };
      let all: Sale[] = first.data ?? [];
      const totalPages = first.meta?.pages ?? 1;
      for (let p = 2; p <= totalPages; p++) {
        const more = await api.sales.list({ ...baseParams, limit: PAGE_SIZE, page: p }) as { data: Sale[] };
        all = all.concat(more.data ?? []);
      }
      setSales(all);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement ventes"); }
    setLoading(false);
  };

  useEffect(() => { void loadSales(); }, [period, customApplied]);

  // Ventes filtrées par source
  const filteredSales = sourceFilter === "all" ? sales : sales.filter((s) => s.source === sourceFilter);

  // KPIs globaux par source (pour le breakdown)
  const caPos          = sales.filter((s) => s.source === "pos").reduce((sum, v) => sum + Number(v.total), 0);
  const caShawarma     = sales.filter((s) => s.source === "shawarma").reduce((sum, v) => sum + Number(v.total), 0);
  const caAlimentation = sales.filter((s) => s.source === "alimentation").reduce((sum, v) => sum + Number(v.total), 0);

  const totalCA       = filteredSales.reduce((s, v) => s + Number(v.total),    0);
  const totalDiscount = filteredSales.reduce((s, v) => s + Number(v.discount), 0);
  const flaggedCount  = filteredSales.filter((s) => s.flagged).length;

  const customLabel = customApplied
    ? `${new Date(customApplied.from).toLocaleDateString("fr-FR")} → ${new Date(customApplied.to).toLocaleDateString("fr-FR")}`
    : null;

  const periodLabel =
    period === "custom" && customLabel
      ? customLabel
      : PRESET_PERIODS.find((p) => p.v === period)?.l ?? period;

  const activePeriodFrom = period === "custom" && customApplied
    ? customApplied.from
    : period !== "custom"
      ? periodFrom(period as Exclude<Period, "custom">)
      : null;
  const activePeriodFromLabel = activePeriodFrom
    ? new Date(activePeriodFrom).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : null;

  const exportTicketsPDF = () => {
    const fmtXAF = (n: number) =>
      n.toLocaleString("fr-FR", { style: "currency", currency: "XAF", minimumFractionDigits: 0, maximumFractionDigits: 0 });
    const fmtDT  = (iso: string) => {
      const d = new Date(iso);
      return `${d.toLocaleDateString("fr-FR")} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
    };

    // Titre selon le filtre actif
    const filterLabel =
      sourceFilter === "pos"          ? "Boucherie uniquement" :
      sourceFilter === "shawarma"     ? "Shawarma uniquement" :
      sourceFilter === "alimentation" ? "Alimentation uniquement" :
      "Toutes sources";

    // Bloc breakdown par source (affiché seulement en mode "Toutes")
    const breakdownBlock = sourceFilter === "all" ? `
  <div class="breakdown">
    <div class="breakdown-title">Répartition par source</div>
    <div class="breakdown-row">
      <div class="bk-card">
        <div class="bk-label">🏪 Boucherie</div>
        <div class="bk-count">${sales.filter((s) => s.source === "pos").length} tickets</div>
        <div class="bk-amount">${fmtXAF(caPos)}</div>
      </div>
      <div class="bk-card shawarma">
        <div class="bk-label">🥙 Shawarma</div>
        <div class="bk-count">${sales.filter((s) => s.source === "shawarma").length} tickets</div>
        <div class="bk-amount">${fmtXAF(caShawarma)}</div>
      </div>
      <div class="bk-card alim">
        <div class="bk-label">🛒 Alimentation</div>
        <div class="bk-count">${sales.filter((s) => s.source === "alimentation").length} tickets</div>
        <div class="bk-amount">${fmtXAF(caAlimentation)}</div>
      </div>
      <div class="bk-card total">
        <div class="bk-label">TOTAL</div>
        <div class="bk-count">${sales.length} tickets</div>
        <div class="bk-amount">${fmtXAF(caPos + caShawarma + caAlimentation)}</div>
      </div>
    </div>
  </div>` : "";

    const ticketRows = filteredSales.map((s) => {
      const ref = s.id.slice(-8).toUpperCase();
      const isShawarma     = s.source === "shawarma";
      const isAlimentation = s.source === "alimentation";
      const sourceTag = isShawarma
        ? `<span class="tag-shawarma">🥙 Shawarma</span>`
        : isAlimentation
          ? `<span class="tag-alim">🛒 Alimentation</span>`
          : (sourceFilter === "all" ? `<span class="tag-pos">Boucherie</span>` : "");
      const articles = (s.sale_items ?? [])
        .map((it) => `${it.product_name} ×${Number(it.quantity) % 1 === 0 ? Number(it.quantity) : Number(it.quantity).toFixed(2)}`)
        .join("<br>");
      const flags = [
        s.flagged          ? `<span style="color:#d97706;font-weight:600">⚠ Signalé</span>` : "",
        s.modified_count > 0 ? `<span style="color:#6b7280;font-size:10px">Modifié ×${s.modified_count}</span>` : "",
      ].filter(Boolean).join(" ");
      const payment = PAYMENT_LABELS[s.payment_method] ?? s.payment_method;
      const discount = Number(s.discount) > 0 ? fmtXAF(Number(s.discount)) : "—";
      const rowClass = s.flagged ? "flagged" : isShawarma ? "shawarma-row" : isAlimentation ? "alim-row" : "";
      return `
        <tr class="${rowClass}">
          <td class="mono">${ref}${sourceTag ? `<br>${sourceTag}` : ""}${flags ? `<br><span class="badge">${flags}</span>` : ""}</td>
          <td>${fmtDT(s.created_at)}</td>
          <td>${s.customers?.full_name ?? "<em>Anonyme</em>"}</td>
          <td class="articles">${articles || "—"}</td>
          <td class="amount">${fmtXAF(Number(s.total))}</td>
          <td class="amount">${discount}</td>
          <td>${payment}</td>
        </tr>`;
    }).join("\n");

    // Ligne(s) de pied de tableau
    const footerRows = sourceFilter === "all" ? `
      <tr>
        <td colspan="4">🏪 Sous-total Boucherie (${sales.filter((s) => s.source === "pos").length} tickets)</td>
        <td class="amount">${fmtXAF(caPos)}</td>
        <td class="amount">—</td>
        <td></td>
      </tr>
      <tr>
        <td colspan="4">🥙 Sous-total Shawarma (${sales.filter((s) => s.source === "shawarma").length} tickets)</td>
        <td class="amount shw">${fmtXAF(caShawarma)}</td>
        <td class="amount">—</td>
        <td></td>
      </tr>
      <tr>
        <td colspan="4">🛒 Sous-total Alimentation (${sales.filter((s) => s.source === "alimentation").length} tickets)</td>
        <td class="amount alm">${fmtXAF(caAlimentation)}</td>
        <td class="amount">—</td>
        <td></td>
      </tr>
      <tr class="grand-total">
        <td colspan="4">TOTAL GÉNÉRAL (${filteredSales.length} tickets)</td>
        <td class="amount">${fmtXAF(totalCA)}</td>
        <td class="amount">${totalDiscount > 0 ? fmtXAF(totalDiscount) : "—"}</td>
        <td></td>
      </tr>` : `
      <tr class="grand-total">
        <td colspan="4">TOTAL ${sourceFilter === "shawarma" ? "SHAWARMA" : sourceFilter === "alimentation" ? "ALIMENTATION" : "BOUCHERIE"} (${filteredSales.length} tickets)</td>
        <td class="amount">${fmtXAF(totalCA)}</td>
        <td class="amount">${totalDiscount > 0 ? fmtXAF(totalDiscount) : "—"}</td>
        <td></td>
      </tr>`;

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Tracabilité tickets — Sultan Charcuterie</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #111; padding: 24px 32px; }
  h1  { font-size: 20px; font-weight: 700; color: #111; margin-bottom: 2px; }
  .sub { font-size: 12px; color: #555; margin-bottom: 4px; }
  .filter-label { font-size: 11px; color: #777; margin-bottom: 16px; font-style: italic; }
  .kpis { display: flex; gap: 24px; margin-bottom: 16px; }
  .kpi  { background: #f4f4f4; border-radius: 8px; padding: 10px 18px; min-width: 140px; }
  .kpi .label { font-size: 10px; color: #888; text-transform: uppercase; letter-spacing: .04em; margin-bottom: 4px; }
  .kpi .value { font-size: 17px; font-weight: 700; }
  .kpi.warn .value { color: #d97706; }
  .kpi.flag .value { color: #dc2626; }
  /* Breakdown boucherie/shawarma */
  .breakdown { margin-bottom: 18px; }
  .breakdown-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #888; margin-bottom: 8px; }
  .breakdown-row { display: flex; gap: 12px; }
  .bk-card { flex: 1; border-radius: 8px; padding: 10px 14px; background: #f4f4f4; border: 1px solid #e0e0e0; }
  .bk-card.shawarma { background: #fff7ed; border-color: #fdba74; }
  .bk-card.total { background: #eff6ff; border-color: #93c5fd; }
  .bk-label { font-size: 10px; font-weight: 700; color: #555; margin-bottom: 3px; }
  .bk-count { font-size: 10px; color: #888; margin-bottom: 2px; }
  .bk-amount { font-size: 15px; font-weight: 800; color: #111; }
  .bk-card.shawarma .bk-amount { color: #c2410c; }
  .bk-card.total .bk-amount { color: #1d4ed8; }
  /* Table */
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th { background: #f0f0f0; font-size: 10px; text-transform: uppercase; letter-spacing: .05em;
       padding: 7px 8px; text-align: left; border-bottom: 2px solid #ddd; color: #555; }
  td { padding: 5px 8px; border-bottom: 1px solid #ebebeb; vertical-align: top; }
  tr.flagged td { background: #fffbeb; border-left: 3px solid #d97706; }
  tr.shawarma-row td { background: #fff7ed; border-left: 3px solid #f97316; }
  .amount { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
  .shw { color: #c2410c; }
  .mono { font-family: monospace; font-size: 11px; font-weight: 700; }
  .articles { font-size: 10px; color: #444; line-height: 1.6; }
  .badge { font-size: 10px; }
  .tag-shawarma { display: inline-block; font-size: 9px; font-weight: 700; background: #fff7ed;
                  color: #c2410c; border: 1px solid #fdba74; border-radius: 4px; padding: 1px 5px; margin-top: 2px; }
  .tag-pos { display: inline-block; font-size: 9px; font-weight: 700; background: #f4f4f4;
             color: #555; border: 1px solid #ccc; border-radius: 4px; padding: 1px 5px; margin-top: 2px; }
  tfoot td { font-weight: 600; background: #f4f4f4; border-top: 1px solid #ddd; padding: 6px 8px; font-size: 11px; }
  tr.grand-total td { font-weight: 800; background: #e8e8e8; border-top: 2px solid #bbb; }
  .footer { margin-top: 24px; font-size: 10px; color: #aaa; text-align: right; }
  @media print {
    body { padding: 12px 16px; }
    .kpis { gap: 12px; }
    .breakdown-row { gap: 8px; }
  }
</style>
</head>
<body>
  <h1>Sultan Charcuterie</h1>
  <div class="sub">Tracabilité des tickets — Période : ${periodLabel} — Édité le ${new Date().toLocaleDateString("fr-FR")} à ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</div>
  <div class="filter-label">Filtre : ${filterLabel}</div>

  <div class="kpis">
    <div class="kpi">
      <div class="label">Tickets</div>
      <div class="value">${filteredSales.length}</div>
    </div>
    <div class="kpi">
      <div class="label">CA ${sourceFilter === "shawarma" ? "Shawarma" : sourceFilter === "pos" ? "Boucherie" : sourceFilter === "alimentation" ? "Alimentation" : "Total"}</div>
      <div class="value">${fmtXAF(totalCA)}</div>
    </div>
    ${totalDiscount > 0 ? `<div class="kpi warn"><div class="label">Remises</div><div class="value">${fmtXAF(totalDiscount)}</div></div>` : ""}
    ${flaggedCount > 0  ? `<div class="kpi flag"><div class="label">Signalés</div><div class="value">${flaggedCount}</div></div>` : ""}
  </div>

  ${breakdownBlock}

  <table>
    <thead>
      <tr>
        <th>Ticket</th>
        <th>Date & heure</th>
        <th>Client</th>
        <th>Articles</th>
        <th style="text-align:right">Total</th>
        <th style="text-align:right">Remise</th>
        <th>Paiement</th>
      </tr>
    </thead>
    <tbody>${ticketRows}</tbody>
    <tfoot>${footerRows}</tfoot>
  </table>

  <div class="footer">Sultan Charcuterie — document généré automatiquement</div>
  <script>window.onload = () => window.print();<\/script>
</body>
</html>`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url  = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  return (
    <>
      {/* ── Barre de filtres ── */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Boutons périodes prédéfinies */}
          {PRESET_PERIODS.map((o) => (
            <Button
              key={o.v}
              size="sm"
              variant={period === o.v ? "default" : "outline"}
              onClick={() => { setPeriod(o.v); setCustomApplied(null); }}
            >
              {o.l}
            </Button>
          ))}
          {/* Bouton période personnalisée */}
          <Button
            size="sm"
            variant={period === "custom" ? "default" : "outline"}
            onClick={() => { setPeriod("custom"); setTimeout(() => fromRef.current?.focus(), 50); }}
          >
            <CalendarRange className="h-3.5 w-3.5 mr-1.5" />
            {period === "custom" && customLabel ? customLabel : "Personnalisé"}
          </Button>

          {/* Séparateur */}
          <span className="text-border text-lg font-light">|</span>

          {/* Filtres par source */}
          {(["all", "pos", "shawarma", "alimentation"] as SourceFilter[]).map((src) => (
            <Button
              key={src}
              size="sm"
              variant={sourceFilter === src ? "default" : "outline"}
              onClick={() => setSourceFilter(src)}
              className={
                sourceFilter === src && src === "shawarma"     ? "bg-orange-500 hover:bg-orange-600 border-orange-500" :
                sourceFilter === src && src === "alimentation" ? "bg-green-600 hover:bg-green-700 border-green-600" :
                ""
              }
            >
              {src === "all" ? "Toutes" : src === "pos" ? "🏪 Boucherie" : src === "shawarma" ? "🥙 Shawarma" : "🛒 Alimentation"}
            </Button>
          ))}

          <span className="text-sm text-muted-foreground pl-1">{filteredSales.length} ticket(s)</span>
          {activePeriodFromLabel && (
            <span className="text-xs text-muted-foreground/70 border border-border rounded px-1.5 py-0.5">
              depuis le {activePeriodFromLabel}
            </span>
          )}
          {flaggedCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full bg-warning/10 text-warning border border-warning/20">
              <AlertTriangle className="h-3 w-3" />{flaggedCount} à vérifier
            </span>
          )}
        </div>

        {/* Résumé CA + export PDF */}
        <div className="flex items-center gap-4">
          <div className="flex gap-5 text-sm">
            <div className="text-right">
              <div className="text-muted-foreground text-xs">CA {sourceFilter === "all" ? "total" : sourceFilter === "pos" ? "boucherie" : sourceFilter === "alimentation" ? "alimentation" : "shawarma"}</div>
              <div className="font-bold tabular-nums">{formatXAF(totalCA)}</div>
            </div>
            {totalDiscount > 0 && (
              <div className="text-right">
                <div className="text-muted-foreground text-xs">Remises</div>
                <div className="font-bold tabular-nums text-warning">{formatXAF(totalDiscount)}</div>
              </div>
            )}
          </div>
          {filteredSales.length > 0 && (
            <Button size="sm" variant="outline" onClick={exportTicketsPDF} title="Exporter les tickets en PDF">
              <FileText className="h-3.5 w-3.5 mr-1.5" />PDF
            </Button>
          )}
        </div>
      </div>

      {/* ── Breakdown CA par source (visible seulement en mode "Toutes") ── */}
      {sourceFilter === "all" && sales.length > 0 && (caPos > 0 || caShawarma > 0 || caAlimentation > 0) && (
        <div className="mb-4 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-border bg-secondary/30 px-3 py-3">
              <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">🏪 Boucherie</div>
              <div className="text-lg font-bold tabular-nums">{formatXAF(caPos)}</div>
              <div className="text-xs text-muted-foreground mt-0.5">{sales.filter((s) => s.source === "pos").length} ticket(s)</div>
            </div>
            <div className="rounded-xl border border-orange-200 bg-orange-50 dark:border-orange-800 dark:bg-orange-950/30 px-3 py-3">
              <div className="text-xs text-orange-600 dark:text-orange-400 font-medium uppercase tracking-wide mb-1">🥙 Shawarma</div>
              <div className="text-lg font-bold tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(caShawarma)}</div>
              <div className="text-xs text-orange-500/70 mt-0.5">{sales.filter((s) => s.source === "shawarma").length} ticket(s)</div>
            </div>
            <div className="rounded-xl border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/30 px-3 py-3">
              <div className="text-xs text-green-600 dark:text-green-400 font-medium uppercase tracking-wide mb-1">🛒 Alimentation</div>
              <div className="text-lg font-bold tabular-nums text-green-600 dark:text-green-400">{formatXAF(caAlimentation)}</div>
              <div className="text-xs text-green-500/70 mt-0.5">{sales.filter((s) => s.source === "alimentation").length} ticket(s)</div>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-primary/5 px-4 py-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Total général · {sales.length} tickets</span>
            <span className="text-xl font-bold tabular-nums text-primary">{formatXAF(caPos + caShawarma + caAlimentation)}</span>
          </div>
        </div>
      )}

      {/* ── Panneau calendrier personnalisé ── */}
      {period === "custom" && (
        <div className="mb-4 rounded-xl border-2 border-primary/20 bg-primary/5 px-4 py-3 flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-primary">Date de début</Label>
            <Input
              ref={fromRef}
              type="date"
              value={customFrom}
              max={customTo}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="w-40 bg-background h-8 text-sm"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-primary">Date de fin</Label>
            <Input
              type="date"
              value={customTo}
              min={customFrom}
              max={todayStr}
              onChange={(e) => setCustomTo(e.target.value)}
              className="w-40 bg-background h-8 text-sm"
            />
          </div>
          <Button
            size="sm"
            onClick={() => { if (customFrom && customTo) setCustomApplied({ from: customFrom, to: customTo }); }}
            disabled={!customFrom || !customTo}
          >
            Afficher
          </Button>
          {!customApplied && (
            <span className="text-xs text-muted-foreground self-end pb-1">
              Choisissez une plage puis cliquez sur « Afficher »
            </span>
          )}
        </div>
      )}

      {/* Tableau des tickets */}
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-muted-foreground">
              <tr className="text-left">
                <th className="px-3 py-3 w-6"></th>
                <th className="px-4 py-3 font-medium">Ticket</th>
                <th className="px-4 py-3 font-medium">Date & heure</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Articles</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium">Paiement</th>
                <th className="px-4 py-3 font-medium text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredSales.map((s) => {
                const isExpanded = expandedId === s.id;
                const ticketNum = s.id.slice(-8).toUpperCase();
                const isShawarma = s.source === "shawarma";
                const isAlimentation = s.source === "alimentation";
                return (
                  <>
                    <tr
                      key={s.id}
                      className={`cursor-pointer transition-colors hover:bg-secondary/30 ${s.flagged ? "bg-warning/5 border-l-[3px] border-l-warning" : isShawarma ? "bg-orange-50/40 dark:bg-orange-950/10" : isAlimentation ? "bg-green-50/40 dark:bg-green-950/10" : ""}`}
                      onClick={() => setExpandedId(isExpanded ? null : s.id)}
                    >
                      <td className="px-3 py-3 text-muted-foreground">
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-semibold text-xs tracking-wide">{ticketNum}</span>
                          {isShawarma && (
                            <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-100 text-orange-600 dark:bg-orange-900/40 dark:text-orange-400">
                              🥙 Shawarma
                            </span>
                          )}
                          {isAlimentation && (
                            <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400">
                              🛒 Alimentation
                            </span>
                          )}
                          {s.modified_count > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                              <Clock className="h-2.5 w-2.5" />×{s.modified_count}
                            </span>
                          )}
                          {s.flagged && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-warning/10 text-warning">
                              <AlertTriangle className="h-2.5 w-2.5" />Signalé
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{formatDateTime(s.created_at)}</td>
                      <td className="px-4 py-3">{s.customers?.full_name ?? <span className="text-muted-foreground">Anonyme</span>}</td>
                      <td className="px-4 py-3">
                        <div className="space-y-0.5">
                          {(s.sale_items ?? []).slice(0, 3).map((item, i) => (
                            <div key={i} className="text-xs">
                              <span className="font-medium">{item.product_name}</span>
                              <span className="text-muted-foreground"> ×{formatNumber(item.quantity, item.quantity % 1 === 0 ? 0 : 2)}</span>
                            </div>
                          ))}
                          {(s.sale_items ?? []).length > 3 && (
                            <div className="text-xs text-muted-foreground">+{s.sale_items.length - 3} autres</div>
                          )}
                          {(!s.sale_items || s.sale_items.length === 0) && (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatXAF(s.total)}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{PAYMENT_LABELS[s.payment_method] ?? s.payment_method}</td>

                      {/* Colonne actions — stoppe la propagation du clic ligne */}
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-0.5">
                          {/* Signaler (toute caissière) */}
                          <button
                            onClick={() => setFlaggingSale(s)}
                            title={s.flagged ? `Signalé : ${s.flag_reason}` : "Signaler une erreur"}
                            className={`p-1.5 rounded-md transition-colors ${
                              s.flagged
                                ? "text-warning bg-warning/10 hover:bg-warning/20"
                                : "text-muted-foreground hover:text-warning hover:bg-warning/10"
                            }`}
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>

                          {/* Modifier (admin / gérant) */}
                          {isAdmin && (
                            <button
                              onClick={() => setEditingSale(s)}
                              title="Modifier le ticket"
                              className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {/* Journal des modifications */}
                          {s.modified_count > 0 && (
                            <button
                              onClick={() => setViewingMods(s)}
                              title="Voir l'historique des modifications"
                              className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                            >
                              <Clock className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {/* Annuler / Supprimer (admin / gérant) */}
                          {isAdmin && (
                            <button
                              onClick={() => setDeletingSale(s)}
                              title="Annuler et supprimer ce ticket"
                              className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Ligne de détail dépliable */}
                    {isExpanded && (
                      <tr key={`${s.id}-detail`}>
                        <td colSpan={8} className="px-8 py-4 bg-secondary/20 border-b border-border">
                          <div className="space-y-1.5 max-w-lg">
                            {(s.sale_items ?? []).map((item, i) => (
                              <div key={i} className="flex justify-between text-xs">
                                <span className="font-medium">{item.product_name}</span>
                                <span className="text-muted-foreground tabular-nums">
                                  {formatNumber(item.quantity, 3)} × {formatXAF(item.unit_price)}
                                  {" = "}
                                  <span className="font-semibold text-foreground">{formatXAF(item.subtotal)}</span>
                                </span>
                              </div>
                            ))}
                            {Number(s.discount) > 0 && (
                              <div className="flex justify-between text-xs pt-1.5 border-t border-border text-warning">
                                <span>Remise</span>
                                <span className="tabular-nums">− {formatXAF(s.discount)}</span>
                              </div>
                            )}
                            {s.flagged && s.flag_reason && (
                              <div className="flex items-start gap-2 text-xs pt-1.5 border-t border-border text-warning">
                                <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                                <span><span className="font-medium">Signalé :</span> {s.flag_reason}</span>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
              {!loading && filteredSales.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    {sales.length > 0 ? "Aucun ticket pour ce filtre." : "Aucune vente sur cette période."}
                  </td>
                </tr>
              )}
              {loading && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">Chargement…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── Dialogue : Signalement ── */}
      <Dialog open={!!flaggingSale} onOpenChange={(o) => !o && setFlaggingSale(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {flaggingSale?.flagged ? "Ticket signalé" : "Signaler une erreur"}
            </DialogTitle>
          </DialogHeader>
          {flaggingSale && (
            <FlagDialog
              sale={flaggingSale}
              isAdmin={isAdmin}
              onClose={() => setFlaggingSale(null)}
              onSaved={() => { setFlaggingSale(null); void loadSales(); }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* ── Dialogue : Modification du ticket ── */}
      <Dialog open={!!editingSale} onOpenChange={(o) => !o && setEditingSale(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Modifier le ticket — <span className="font-mono">{editingSale?.id.slice(-8).toUpperCase()}</span>
            </DialogTitle>
          </DialogHeader>
          {editingSale && (
            <SaleEditDialog
              key={editingSale.id}
              sale={editingSale}
              onClose={() => setEditingSale(null)}
              onSaved={() => { setEditingSale(null); void loadSales(); }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* ── Dialogue : Historique des modifications ── */}
      <Dialog open={!!viewingMods} onOpenChange={(o) => !o && setViewingMods(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>
              Journal de modifications — <span className="font-mono">{viewingMods?.id.slice(-8).toUpperCase()}</span>
            </DialogTitle>
          </DialogHeader>
          {viewingMods && <ModificationsDialog saleId={viewingMods.id} />}
        </DialogContent>
      </Dialog>

      {/* ── Dialogue : Confirmation suppression ── */}
      <Dialog open={!!deletingSale} onOpenChange={(o) => !o && setDeletingSale(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Annuler ce ticket ?</DialogTitle>
          </DialogHeader>
          {deletingSale && (
            <DeleteConfirmDialog
              sale={deletingSale}
              onClose={() => setDeletingSale(null)}
              onDeleted={() => {
                setSales((prev) => prev.filter((s) => s.id !== deletingSale.id));
                setDeletingSale(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── FlagDialog ────────────────────────────────────────────────────────────

function FlagDialog({
  sale, isAdmin, onClose, onSaved,
}: { sale: Sale; isAdmin: boolean; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const handleFlag = async () => {
    if (!reason.trim()) { toast.error("Motif requis"); return; }
    setSaving(true);
    try {
      await api.sales.flagSale(sale.id, reason.trim());
      toast.success("Ticket signalé — l'administrateur en sera informé");
      onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  const handleUnflag = async () => {
    setSaving(true);
    try {
      await api.sales.flagSale(sale.id, null);
      toast.success("Signalement retiré");
      onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  if (sale.flagged) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg bg-warning/10 border border-warning/20 p-3 text-sm space-y-1">
          <div className="font-semibold text-warning flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />Ce ticket est signalé
          </div>
          <div className="text-muted-foreground">{sale.flag_reason || "Aucun motif précisé"}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose} className="flex-1">Fermer</Button>
          {isAdmin && (
            <Button variant="destructive" onClick={handleUnflag} disabled={saving} className="flex-1">
              {saving ? "…" : "Retirer le signalement"}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Signalez ce ticket si vous constatez une erreur. L'administrateur pourra le corriger ou l'annuler.
      </p>
      <div className="space-y-1.5">
        <Label>Motif du signalement <span className="text-destructive">*</span></Label>
        <Input
          autoFocus
          placeholder="Ex : article en double, mauvais prix saisi…"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void handleFlag()}
        />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onClose} className="flex-1">Annuler</Button>
        <Button
          onClick={() => void handleFlag()}
          disabled={saving || !reason.trim()}
          className="flex-1 bg-warning hover:bg-warning/90 text-warning-foreground"
        >
          {saving ? "…" : "Signaler ce ticket"}
        </Button>
      </div>
    </div>
  );
}

// ── SaleEditDialog ─────────────────────────────────────────────────────────

function SaleEditDialog({
  sale, onClose, onSaved,
}: { sale: Sale; onClose: () => void; onSaved: () => void }) {
  const isPosSale = !sale.source || sale.source === "pos";

  const [items, setItems] = useState<EditItem[]>(
    sale.sale_items.map((si) => ({
      product_id: si.product_id,
      product_name: si.product_name,
      quantity: Number(si.quantity),
      unit_price: Number(si.unit_price),
    }))
  );
  const [discount, setDiscount] = useState(Number(sale.discount));
  const [paymentMethod, setPaymentMethod] = useState(
    sale.payment_method === "mixte" ? "cash" : sale.payment_method
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    if (!isPosSale) return;
    api.products.list({ limit: 500, active: true })
      .then((res: any) => setProducts(res.data ?? []))
      .catch(() => {});
  }, [isPosSale]);

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const total = Math.max(0, subtotal - discount);

  const filteredProducts = search.length >= 1
    ? products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase())).slice(0, 8)
    : [];

  const addProduct = (p: Product) => {
    const idx = items.findIndex((i) => i.product_id === p.id);
    if (idx >= 0) {
      setItems(items.map((it, i) => i === idx ? { ...it, quantity: it.quantity + 1 } : it));
    } else {
      setItems([...items, {
        product_id: p.id, product_name: p.name,
        quantity: 1, unit_price: Number(p.sale_price),
      }]);
    }
    setSearch("");
    setShowDropdown(false);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) { toast.error("Un ticket doit avoir au moins un article"); return; }
    setItems(items.filter((_, i) => i !== idx));
  };

  const updateItem = (idx: number, field: "quantity" | "unit_price", val: number) => {
    setItems(items.map((it, i) => i === idx ? { ...it, [field]: val } : it));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) { toast.error("Le motif est obligatoire pour tracer la modification"); return; }
    if (items.some((i) => i.quantity <= 0 || i.unit_price < 0)) {
      toast.error("Quantités et prix doivent être positifs"); return;
    }
    setSaving(true);
    try {
      await api.sales.update(sale.id, {
        reason: reason.trim(),
        items: items.map((i) => ({ product_id: i.product_id, product_name: i.product_name, quantity: i.quantity, unit_price: i.unit_price })),
        discount,
        payment_method: paymentMethod,
      });
      toast.success("Ticket modifié — stock ajusté automatiquement");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur lors de la modification");
    }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-5 pt-1">
      {/* ── Articles ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Articles</Label>
          <span className="text-xs text-muted-foreground">Quantité · Prix unitaire (XAF)</span>
        </div>
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2 bg-secondary/30 rounded-lg px-3 py-2">
              <span className="flex-1 text-sm font-medium truncate">{item.product_name}</span>
              <Input
                type="number" step="0.001" min="0.001"
                value={item.quantity}
                onChange={(e) => updateItem(idx, "quantity", Number(e.target.value))}
                className="w-20 h-7 text-xs text-right bg-background"
              />
              <Input
                type="number" step="1" min="0"
                value={item.unit_price}
                onChange={(e) => updateItem(idx, "unit_price", Number(e.target.value))}
                className="w-28 h-7 text-xs text-right bg-background"
              />
              <span className="w-24 text-right text-xs tabular-nums text-muted-foreground shrink-0">
                {formatXAF(item.quantity * item.unit_price)}
              </span>
              <button
                type="button" onClick={() => removeItem(idx)}
                disabled={items.length <= 1}
                className="p-1 text-muted-foreground hover:text-destructive disabled:opacity-30 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {/* Ajouter un article — boucherie uniquement */}
        {isPosSale ? (
          <div className="relative">
            <Input
              placeholder="Ajouter un article — tapez pour rechercher…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setShowDropdown(true); }}
              onFocus={() => setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
              className="text-sm"
            />
            {showDropdown && filteredProducts.length > 0 && (
              <div className="absolute z-50 top-full mt-1 w-full bg-background border border-border rounded-lg shadow-xl overflow-hidden">
                {filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); addProduct(p); }}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-sm hover:bg-secondary text-left border-b border-border/40 last:border-0"
                  >
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{formatXAF(p.sale_price)} / {p.unit}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic px-1">
            Ticket {sale.source === "shawarma" ? "shawarma" : "alimentation"} — modifier les quantités et prix existants uniquement.
          </p>
        )}
      </div>

      {/* ── Remise + Total ── */}
      <div className="rounded-xl border border-border bg-secondary/20 px-4 py-3 space-y-2 text-sm">
        <div className="flex justify-between text-muted-foreground">
          <span>Sous-total</span>
          <span className="tabular-nums">{formatXAF(subtotal)}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground">Remise (XAF)</span>
          <div className="flex-1" />
          <Input
            type="number" min="0" step="100"
            value={discount}
            onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
            className="w-32 h-7 text-xs text-right"
          />
        </div>
        <div className="flex justify-between font-bold text-base pt-2 border-t border-border">
          <span>Total</span>
          <span className="tabular-nums">{formatXAF(total)}</span>
        </div>
      </div>

      {/* ── Mode de paiement ── */}
      <div className="space-y-1.5">
        <Label>Mode de paiement</Label>
        <Select value={paymentMethod} onValueChange={setPaymentMethod}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {PAYMENT_OPTIONS.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* ── Motif obligatoire (audit) ── */}
      <div className="space-y-1.5">
        <Label>
          Motif de la modification <span className="text-destructive">*</span>
        </Label>
        <Input
          required
          placeholder="Ex : erreur de quantité, article saisi en double, mauvais prix…"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Ce motif sera consigné dans le journal d'audit avec votre nom et l'heure exacte.
        </p>
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1">Annuler</Button>
        <Button type="submit" disabled={saving || !reason.trim()} className="flex-1">
          {saving ? "Enregistrement…" : "Valider la modification"}
        </Button>
      </div>
    </form>
  );
}

// ── ModificationsDialog ───────────────────────────────────────────────────

function parseJsonItems(v: unknown): Array<{ product_name: string; quantity: number; unit_price: number }> {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
}

function ModificationsDialog({ saleId }: { saleId: string }) {
  const [mods, setMods] = useState<SaleModification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.sales.modifications(saleId)
      .then((data: any) => { setMods(data ?? []); setLoading(false); })
      .catch((e) => { toast.error(e instanceof Error ? e.message : "Erreur"); setLoading(false); });
  }, [saleId]);

  if (loading) return <p className="text-center text-muted-foreground py-10">Chargement…</p>;
  if (mods.length === 0) return <p className="text-center text-muted-foreground py-10">Aucune modification enregistrée.</p>;

  return (
    <div className="space-y-3 overflow-y-auto max-h-[60vh] pr-1 pb-1">
      {mods.map((mod) => (
        <div key={mod.id} className="rounded-xl border border-border p-4 space-y-3 text-sm">
          {/* En-tête : qui / quand / montant */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold">{formatDateTime(mod.modified_at)}</div>
              <div className="text-xs text-muted-foreground mt-0.5">par {mod.modifier_name ?? "Inconnu"}</div>
            </div>
            <div className="text-right">
              <div className="text-xs text-muted-foreground line-through tabular-nums">{formatXAF(mod.old_total)}</div>
              <div className="font-bold tabular-nums">{formatXAF(mod.new_total)}</div>
            </div>
          </div>

          {/* Motif */}
          <div className="text-xs italic text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2">
            « {mod.reason} »
          </div>

          {/* Avant / Après */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">Avant</div>
              {parseJsonItems(mod.old_items).map((item, i) => (
                <div key={i} className="text-muted-foreground">
                  {item.product_name} × {formatNumber(item.quantity, 2)}
                  <span className="tabular-nums"> — {formatXAF(Number(item.unit_price) * Number(item.quantity))}</span>
                </div>
              ))}
              {mod.old_payment_method && (
                <div className="mt-1 text-muted-foreground">{PAYMENT_LABELS[mod.old_payment_method] ?? mod.old_payment_method}</div>
              )}
            </div>
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-success mb-1">Après</div>
              {parseJsonItems(mod.new_items).map((item: any, i: number) => (
                <div key={i} className="text-foreground">
                  {item.product_name} × {formatNumber(Number(item.quantity), 2)}
                  <span className="tabular-nums"> — {formatXAF(Number(item.unit_price) * Number(item.quantity))}</span>
                </div>
              ))}
              {mod.new_payment_method && (
                <div className="mt-1 text-foreground">{PAYMENT_LABELS[mod.new_payment_method] ?? mod.new_payment_method}</div>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── DeleteConfirmDialog ───────────────────────────────────────────────────

function DeleteConfirmDialog({
  sale, onClose, onDeleted,
}: { sale: Sale; onClose: () => void; onDeleted: () => void }) {
  const [deleting, setDeleting] = useState(false);

  const handle = async () => {
    setDeleting(true);
    try {
      await api.sales.delete(sale.id);
      toast.success("Ticket annulé — stock des articles restauré");
      onDeleted();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur lors de la suppression");
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Vous allez annuler et supprimer définitivement le ticket&nbsp;
        <span className="font-mono font-bold text-foreground">#{sale.id.slice(-8).toUpperCase()}</span>.
        Le stock de chaque article sera restauré automatiquement. Cette action est irréversible.
      </p>
      <div className="rounded-xl bg-secondary/50 border border-border px-4 py-3 text-sm space-y-1">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Total annulé</span>
          <span className="font-bold tabular-nums">{formatXAF(sale.total)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Articles</span>
          <span>{sale.sale_items.length} ligne(s)</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Client</span>
          <span>{sale.customers?.full_name ?? "Anonyme"}</span>
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onClose} className="flex-1" disabled={deleting}>Conserver</Button>
        <Button variant="destructive" onClick={() => void handle()} disabled={deleting} className="flex-1">
          {deleting ? "Annulation…" : "Annuler le ticket"}
        </Button>
      </div>
    </div>
  );
}

// ── LotForm ───────────────────────────────────────────────────────────────

const POULTRY_SIZES_LOT = [
  { key: "petit" as const, label: "Petit",  defaultW: "0.8" },
  { key: "moyen" as const, label: "Moyen",  defaultW: "1.3" },
  { key: "gros"  as const, label: "Gros",   defaultW: "1.8" },
];

function LotForm({ onDone }: { onDone: () => void }) {
  const auto = `LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 900 + 100)}`;
  const today = new Date().toISOString().slice(0, 10);

  const [catKey, setCatKey] = useState<LotCatKey>("beef");
  const [f, setF] = useState({
    lot_code: auto,
    purchase_price_per_kg: "",
    carcass_weight: "",
    slaughter_date: today,
    slaughterhouse: "",
    halal_cert_number: "",
    origin: "",
    expiry_date: "",
  });
  const [pieces, setPieces] = useState({
    petit: { qty: "", avg_weight: "0.8", price_per_piece: "" },
    moyen: { qty: "", avg_weight: "1.3", price_per_piece: "" },
    gros:  { qty: "", avg_weight: "1.8", price_per_piece: "" },
  });
  const [singlePieceQty,   setSinglePieceQty]   = useState("");
  const [singlePiecePrice, setSinglePiecePrice] = useState("");
  const [saving, setSaving] = useState(false);

  const cat = MEAT_CATEGORIES_LOT.find((c) => c.key === catKey)!;
  const isPoultry     = cat.mode === "pieces";
  const isSinglePiece = cat.mode === "piece";

  const totalCostKg = Number(f.carcass_weight || 0) * Number(f.purchase_price_per_kg || 0);

  const pPetit = { qty: Number(pieces.petit.qty || 0), w: Number(pieces.petit.avg_weight || 0), p: Number(pieces.petit.price_per_piece || 0) };
  const pMoyen = { qty: Number(pieces.moyen.qty || 0), w: Number(pieces.moyen.avg_weight || 0), p: Number(pieces.moyen.price_per_piece || 0) };
  const pGros  = { qty: Number(pieces.gros.qty  || 0), w: Number(pieces.gros.avg_weight  || 0), p: Number(pieces.gros.price_per_piece  || 0) };
  const totalPcs     = pPetit.qty + pMoyen.qty + pGros.qty;
  const totalWt      = pPetit.qty * pPetit.w + pMoyen.qty * pMoyen.w + pGros.qty * pGros.w;
  const totalCostPcs = pPetit.qty * pPetit.p + pMoyen.qty * pMoyen.p + pGros.qty * pGros.p;
  const ppkgCalc     = totalWt > 0 ? totalCostPcs / totalWt : 0;

  const singleTotal = Number(singlePieceQty || 0) * Number(singlePiecePrice || 0);

  const updatePiece = (size: "petit" | "moyen" | "gros", field: "qty" | "avg_weight" | "price_per_piece", val: string) =>
    setPieces((prev) => ({ ...prev, [size]: { ...prev[size], [field]: val } }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let carcass_weight: number;
    let purchase_price_per_kg: number;
    let piece_details: PieceDetails | null = null;

    if (isPoultry) {
      if (totalPcs === 0) { toast.error("Entrez au moins une pièce"); return; }
      if (totalWt <= 0)   { toast.error("Poids total invalide"); return; }
      carcass_weight = totalWt;
      purchase_price_per_kg = ppkgCalc;
      piece_details = {
        mode: "pieces",
        breakdown: [
          { size: "petit", label: "Petits",  qty: pPetit.qty, avg_weight: pPetit.w, price_per_piece: pPetit.p },
          { size: "moyen", label: "Moyens",  qty: pMoyen.qty, avg_weight: pMoyen.w, price_per_piece: pMoyen.p },
          { size: "gros",  label: "Gros",    qty: pGros.qty,  avg_weight: pGros.w,  price_per_piece: pGros.p  },
        ].filter((b) => b.qty > 0),
      };
    } else if (isSinglePiece) {
      if (!singlePieceQty || Number(singlePieceQty) <= 0) { toast.error("Entrez le nombre de pièces"); return; }
      const qty = Number(singlePieceQty);
      const price_per_piece = Number(singlePiecePrice || 0);
      carcass_weight = qty;
      purchase_price_per_kg = 0;
      piece_details = { mode: "piece", qty, price_per_piece };
    } else {
      if (!f.carcass_weight || Number(f.carcass_weight) <= 0) { toast.error("Entrez le poids reçu"); return; }
      carcass_weight = Number(f.carcass_weight);
      purchase_price_per_kg = Number(f.purchase_price_per_kg || 0);
    }

    setSaving(true);
    try {
      await api.lots.create({
        lot_code: f.lot_code,
        animal_type: cat.animal_type,
        cut_type: cat.cut_type ?? undefined,
        slaughter_date: f.slaughter_date,
        slaughterhouse: f.slaughterhouse || "Local",
        halal_cert_number: f.halal_cert_number || undefined,
        carcass_weight,
        purchase_price_per_kg,
        origin: f.origin || undefined,
        expiry_date: f.expiry_date || undefined,
        ...(piece_details ? { piece_details } : {}),
      });
      toast.success("Lot créé");
      onDone();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 max-h-[85vh] overflow-y-auto pr-1">

      {/* Code lot */}
      <div className="space-y-1.5">
        <Label>Code lot <span className="text-destructive">*</span></Label>
        <Input required value={f.lot_code} onChange={(e) => setF({ ...f, lot_code: e.target.value })} />
      </div>

      {/* 4 boutons catégorie */}
      <div className="space-y-1.5">
        <Label>Catégorie <span className="text-destructive">*</span></Label>
        <div className="grid grid-cols-2 gap-2">
          {MEAT_CATEGORIES_LOT.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCatKey(c.key)}
              className={`rounded-xl border-2 px-4 py-3 text-sm font-semibold text-left transition-colors ${
                catKey === c.key
                  ? "border-primary bg-primary/8 text-primary"
                  : "border-border hover:border-primary/40 text-foreground"
              }`}
            >
              <div>{c.label}</div>
              <div className="text-[11px] font-normal mt-0.5 text-muted-foreground">
                {c.mode === "pieces" ? "Saisie par pièce" : c.mode === "piece" ? "Pièces simples" : "Saisie en kg"}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Mode KG */}
      {!isPoultry && !isSinglePiece && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Poids reçu (kg) <span className="text-destructive">*</span></Label>
              <Input type="number" step="0.1" min="0.1" required value={f.carcass_weight}
                onChange={(e) => setF({ ...f, carcass_weight: e.target.value })}
                placeholder="ex : 52.5" />
            </div>
            <div className="space-y-1.5">
              <Label>Prix d'achat / kg (XAF)</Label>
              <Input type="number" step="1" min="0" value={f.purchase_price_per_kg}
                onChange={(e) => setF({ ...f, purchase_price_per_kg: e.target.value })}
                placeholder="ex : 2500" />
            </div>
          </div>
          {totalCostKg > 0 && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm flex justify-between">
              <span className="text-muted-foreground">Coût total du lot</span>
              <span className="font-bold text-primary">{formatXAF(totalCostKg)}</span>
            </div>
          )}
        </div>
      )}

      {/* Mode PIÈCES SIMPLES (Pattes, Rognon, Queue) */}
      {isSinglePiece && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Nombre de pièces <span className="text-destructive">*</span></Label>
              <Input type="number" step="1" min="1" placeholder="ex : 12"
                value={singlePieceQty}
                onChange={(e) => setSinglePieceQty(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Prix à la pièce (XAF)</Label>
              <Input type="number" step="1" min="0" placeholder="ex : 1500"
                value={singlePiecePrice}
                onChange={(e) => setSinglePiecePrice(e.target.value)} />
            </div>
          </div>
          {singleTotal > 0 && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm flex justify-between">
              <span className="text-muted-foreground">Coût total ({singlePieceQty} pcs × {formatXAF(Number(singlePiecePrice))})</span>
              <span className="font-bold text-primary">{formatXAF(singleTotal)}</span>
            </div>
          )}
        </div>
      )}

      {/* Mode PIÈCES (Volaille) */}
      {isPoultry && (
        <div className="space-y-2">
          <Label>Poulets reçus par taille</Label>
          <div className="rounded-xl border border-border overflow-hidden text-sm">
            <div className="bg-secondary/60 grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              <span>Taille</span><span className="text-right">Nbre</span>
              <span className="text-right">Poids moy.</span><span className="text-right">Prix/pièce</span>
              <span className="text-right">Sous-total</span>
            </div>
            {POULTRY_SIZES_LOT.map(({ key, label }) => {
              const p = pieces[key];
              const subCost = Number(p.qty || 0) * Number(p.price_per_piece || 0);
              return (
                <div key={key} className="grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2.5 border-t border-border items-center">
                  <span className="font-semibold text-xs">{label}</span>
                  <Input type="number" min="0" step="1" value={p.qty}
                    onChange={(e) => updatePiece(key, "qty", e.target.value)}
                    className="h-8 text-right text-xs px-2" placeholder="0" />
                  <div className="flex items-center gap-1">
                    <Input type="number" step="0.05" min="0" value={p.avg_weight}
                      onChange={(e) => updatePiece(key, "avg_weight", e.target.value)}
                      className="h-8 text-right text-xs px-1.5" />
                    <span className="text-[10px] text-muted-foreground shrink-0">kg</span>
                  </div>
                  <Input type="number" step="1" min="0" value={p.price_per_piece}
                    onChange={(e) => updatePiece(key, "price_per_piece", e.target.value)}
                    className="h-8 text-right text-xs px-2" placeholder="XAF" />
                  <span className="text-right text-xs tabular-nums font-medium">
                    {subCost > 0 ? formatXAF(subCost) : "—"}
                  </span>
                </div>
              );
            })}
            <div className="grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2.5 bg-secondary/30 border-t-2 border-border items-center font-bold text-sm">
              <span>Total</span>
              <span className="text-right">{totalPcs > 0 ? `${totalPcs} pcs` : "—"}</span>
              <span className="text-right text-xs">{totalWt > 0 ? `${totalWt.toFixed(1)} kg` : "—"}</span>
              <span className="text-right text-xs font-normal text-muted-foreground">
                {ppkgCalc > 0 ? `≈ ${formatXAF(Math.round(ppkgCalc))}/kg` : "—"}
              </span>
              <span className="text-right">{totalCostPcs > 0 ? formatXAF(totalCostPcs) : "—"}</span>
            </div>
          </div>
        </div>
      )}

      {/* Informations communes */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Date d'abattage <span className="text-destructive">*</span></Label>
          <Input required type="date" value={f.slaughter_date} max={today}
            onChange={(e) => setF({ ...f, slaughter_date: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>DLC</Label>
          <Input type="date" value={f.expiry_date}
            onChange={(e) => setF({ ...f, expiry_date: e.target.value })} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Abattoir <span className="text-destructive">*</span></Label>
          <Input required value={f.slaughterhouse}
            onChange={(e) => setF({ ...f, slaughterhouse: e.target.value })}
            placeholder="ex : Abattoir Municipal" />
        </div>
        <div className="space-y-1.5">
          <Label>N° certificat halal</Label>
          <Input value={f.halal_cert_number}
            onChange={(e) => setF({ ...f, halal_cert_number: e.target.value })}
            placeholder="optionnel" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Origine</Label>
        <Input value={f.origin}
          onChange={(e) => setF({ ...f, origin: e.target.value })}
          placeholder="ex : Cameroun, importé…" />
      </div>

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? "Enregistrement…" : "Créer le lot"}
      </Button>
    </form>
  );
}
