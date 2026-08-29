import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDownCircle, ArrowUpCircle, BarChart3, Calendar, PackagePlus, Pencil, Plus, Scissors, Trash2, TrendingUp } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { formatXAF } from "@/lib/format";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/stocks")({ component: StocksPage });

// ── Types ──────────────────────────────────────────────────────────────────
type Product = {
  id: string; name: string; unit: string; category: string;
  stock_quantity: number; low_stock_threshold: number;
};
type Movement = {
  id: string; product_id: string; movement_type: string;
  quantity: number; note: string | null; created_at: string;
  products: { name: string; unit: string } | null;
};
type Supplier = { id: string; name: string };
type MeatLot = {
  id: string; lot_code: string; animal_type: string;
  carcass_weight: number; purchase_price_per_kg: number;
  slaughter_date: string; created_at: string; status: string;
  slaughterhouse: string; expiry_date: string | null;
  supplier_id: string | null;
  suppliers: { name: string } | null;
  piece_details: PieceDetails | null;
  cut_type: string | null;
  avg_piece_weight: number | null;
};
type CoherenceLot = {
  id: string; lot_code: string; animal_type: string;
  carcass_weight: number; created_at: string;
  total_cut: number; total_loss: number;
};
type CoherenceCutting = {
  product_id: string; product_name: string; unit: string;
  animal_type: string; total_produced: number; total_loss: number;
};
type CoherenceSale = {
  product_id: string; product_name: string; unit: string; total_sold: number;
};
type CuttingRaw = {
  id: string; lot_id: string; lot_code: string; animal_type: string;
  product_id: string; quantity_produced: number; loss: number;
  butcher_name: string; note: string | null; performed_at: string;
  products: { name: string; unit: string };
};
type CurrentStock = {
  id: string; name: string; category: string; unit: string; stock_quantity: number;
};
type CoherenceData = {
  date: string;
  lots_received: CoherenceLot[];
  cuttings_raw: CuttingRaw[];
  cuttings: CoherenceCutting[];
  sales: CoherenceSale[];
  current_stock: CurrentStock[];
};
type CutLine = { product_id: string; product_name: string; quantity: number; loss: number };
type Tab = "stock" | "entrees" | "decoupes" | "coherence" | "rentabilite";
type PieceBreakdown = { size: string; label: string; qty: number; avg_weight: number; price_per_piece: number };
type SimplePieceDetails = { mode: "piece"; qty: number; price_per_piece: number };
type PieceDetails = { mode: "pieces"; breakdown: PieceBreakdown[] } | SimplePieceDetails;

// ── Constants ──────────────────────────────────────────────────────────────
const ANIMAL_LABELS: Record<string, string> = {
  beef: "Bœuf", veal: "Veau", mutton: "Mouton",
  lamb: "Agneau", goat: "Chèvre", poultry: "Volaille",
};
const ANIMAL_DOT_COLORS: Record<string, string> = {
  beef: "#ef4444", veal: "#f97316", mutton: "#a855f7",
  lamb: "#8b5cf6", goat: "#6366f1", poultry: "#eab308",
};
// ── 4 catégories de viande ────────────────────────────────────────────────
const MEAT_CATEGORIES = [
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
type CatKey = typeof MEAT_CATEGORIES[number]["key"];

function getCategoryLabel(animalType: string, cutType: string | null | undefined): string {
  const cat = MEAT_CATEGORIES.find(
    (c) => c.animal_type === animalType && (c.cut_type ?? null) === (cutType ?? null)
  );
  if (cat) return cat.label;
  return ANIMAL_LABELS[animalType] ?? animalType;
}

// ── Helpers ────────────────────────────────────────────────────────────────
function labelForType(t: string) {
  return { in: "Entrée", out: "Sortie", loss: "Perte", adjustment: "Ajustement", sale: "Vente" }[t] ?? t;
}
function todayStr() { return new Date().toISOString().slice(0, 10); }
function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
function genLotCode(animal: string) {
  const code = { beef: "BOE", veal: "VEA", mutton: "MOU", lamb: "AGN", goat: "CHE", poultry: "VOL" }[animal] ?? "LOT";
  const now = new Date();
  const d = now.toISOString().slice(0, 10).replace(/-/g, "");
  const t = `${now.getHours().toString().padStart(2, "0")}h${now.getMinutes().toString().padStart(2, "0")}`;
  return `${code}-${d}-${t}`;
}

// ── Main Page ──────────────────────────────────────────────────────────────
function StocksPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("stock");
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [lots, setLots] = useState<MeatLot[]>([]);

  const isAdminOrManager = user?.role === "admin" || user?.role === "manager" || user?.role === "employee";
  const isAdmin = user?.role === "admin";

  const loadBase = async () => {
    try {
      const [overview, mvts, sups, lotList] = await Promise.all([
        api.stock.overview() as Promise<{ products: Product[] }>,
        api.stock.movements({ limit: 20 }) as Promise<{ data: Movement[] }>,
        api.suppliers.list({ limit: 100 }) as Promise<{ data: Supplier[] }>,
        api.lots.list({ limit: 100, status: "active" }) as Promise<{ data: MeatLot[] }>,
      ]);
      setProducts((overview as any).products ?? []);
      setMovements((mvts as any).data ?? []);
      setSuppliers((sups as any).data ?? []);
      setLots((lotList as any).data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };

  useEffect(() => { void loadBase(); }, []);

  const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
    { key: "stock", label: "Stock", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { key: "entrees", label: "Entrées animales", icon: <PackagePlus className="h-3.5 w-3.5" /> },
    { key: "decoupes", label: "Découpes", icon: <Scissors className="h-3.5 w-3.5" /> },
    { key: "coherence", label: "Cohérence", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { key: "rentabilite", label: "Rentabilité", icon: <TrendingUp className="h-3.5 w-3.5" /> },
  ];

  return (
    <AppShell title="Stocks" subtitle="Entrées, découpes et cohérence journalière">
      <div className="flex gap-0.5 mb-5 border-b border-border">
        {TABS.map(({ key, label, icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {icon}{label}
          </button>
        ))}
      </div>

      {tab === "stock" && (
        <StockOverviewTab products={products} movements={movements} isAdminOrManager={isAdminOrManager} onDone={() => void loadBase()} />
      )}
      {tab === "entrees" && (
        <EntreesTab suppliers={suppliers} isAdminOrManager={isAdmin} onDone={() => void loadBase()} />
      )}
      {tab === "decoupes" && (
        <DecoupesTab lots={lots} products={products} isAdminOrManager={isAdminOrManager} onDone={() => void loadBase()} />
      )}
      {tab === "coherence" && <CoherenceTab />}
      {tab === "rentabilite" && <RentabiliteTab />}
    </AppShell>
  );
}

// ── Tab 1: Stock ───────────────────────────────────────────────────────────
function StockOverviewTab({
  products, movements, isAdminOrManager, onDone,
}: { products: Product[]; movements: Movement[]; isAdminOrManager: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);

  const deleteMovement = async (m: Movement) => {
    if (!confirm(`Supprimer ce mouvement (${labelForType(m.movement_type)} ${Math.abs(Number(m.quantity)).toFixed(3)} ${m.products?.unit ?? ""}) ? Le stock sera restauré.`)) return;
    try {
      await api.stock.deleteMovement(m.id);
      toast.success("Mouvement supprimé — stock restauré");
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <div>
      <div className="flex justify-end mb-3">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm"><Plus className="h-4 w-4 mr-1.5" />Ajustement manuel</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Ajustement de stock</DialogTitle></DialogHeader>
            <MovementForm products={products} onDone={() => { setOpen(false); onDone(); }} />
          </DialogContent>
        </Dialog>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="font-semibold">État du stock</h2>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {products.map((p) => {
                const low = Number(p.stock_quantity) <= Number(p.low_stock_threshold);
                return (
                  <tr key={p.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground">Seuil : {Number(p.low_stock_threshold).toFixed(2)} {p.unit}</div>
                    </td>
                    <td className={`px-5 py-3 text-right font-semibold ${low ? "text-warning" : "text-foreground"}`}>
                      {Number(p.stock_quantity).toFixed(2)} {p.unit}
                    </td>
                  </tr>
                );
              })}
              {products.length === 0 && (
                <tr><td className="px-5 py-10 text-center text-muted-foreground">Aucun produit</td></tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="font-semibold">Derniers mouvements</h2>
          </div>
          <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
            {movements.map((m) => {
              const positive = Number(m.quantity) > 0;
              const Icon = positive ? ArrowUpCircle : ArrowDownCircle;
              const tone = positive ? "text-success" : m.movement_type === "loss" ? "text-destructive" : "text-muted-foreground";
              const canDelete = isAdminOrManager && m.movement_type !== "sale";
              return (
                <div key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <Icon className={`h-5 w-5 flex-shrink-0 ${tone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{m.products?.name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {labelForType(m.movement_type)} • {new Date(m.created_at).toLocaleString("fr-FR")}
                      {m.note && <span> • {m.note}</span>}
                    </div>
                  </div>
                  <div className={`text-sm font-semibold ${tone} tabular-nums`}>
                    {positive ? "+" : ""}{Number(m.quantity).toFixed(2)} {m.products?.unit}
                  </div>
                  {canDelete && (
                    <button
                      onClick={() => deleteMovement(m)}
                      className="text-muted-foreground hover:text-destructive p-1 flex-shrink-0"
                      title="Supprimer ce mouvement"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
            {movements.length === 0 && (
              <div className="px-5 py-10 text-center text-sm text-muted-foreground">Aucun mouvement</div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ── Tab 2: Entrées animales ────────────────────────────────────────────────
// ── Tab 2 helpers ──────────────────────────────────────────────────────────
type EntreesPreset = "today" | "week" | "month" | "3m" | "6m" | "1y" | "custom";
const ENTREES_PRESETS: { key: EntreesPreset; label: string }[] = [
  { key: "today", label: "Aujourd'hui" },
  { key: "week", label: "7 jours" },
  { key: "month", label: "Ce mois" },
  { key: "3m", label: "3 mois" },
  { key: "6m", label: "6 mois" },
  { key: "1y", label: "1 an" },
  { key: "custom", label: "Personnalisé" },
];
function entreesPresetRange(preset: EntreesPreset, cf: string, ct: string) {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === "custom") return { from: cf, to: ct || to };
  const from = new Date(now);
  if (preset === "today") return { from: to, to };
  if (preset === "week") from.setDate(from.getDate() - 6);
  else if (preset === "month") from.setDate(1);
  else if (preset === "3m") from.setMonth(from.getMonth() - 3);
  else if (preset === "6m") from.setMonth(from.getMonth() - 6);
  else from.setFullYear(from.getFullYear() - 1);
  return { from: from.toISOString().slice(0, 10), to };
}
function lotTotalCost(lot: MeatLot): number {
  const pd = lot.piece_details as PieceDetails | null;
  if (pd?.mode === "piece") return pd.qty * pd.price_per_piece;
  return Number(lot.carcass_weight) * Number(lot.purchase_price_per_kg);
}

function EntreesTab({
  suppliers, isAdminOrManager, onDone,
}: { suppliers: Supplier[]; isAdminOrManager: boolean; onDone: () => void }) {
  const [preset, setPreset] = useState<EntreesPreset>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [filteredLots, setFilteredLots] = useState<MeatLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<MeatLot | null>(null);

  const loadLots = async () => {
    if (preset === "custom" && (!customFrom || !customTo)) return;
    const { from, to } = entreesPresetRange(preset, customFrom, customTo);
    setLoading(true);
    try {
      const data = await api.lots.list({ from, to, limit: 500 }) as { data: MeatLot[] };
      setFilteredLots((data as any).data ?? []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  };

  useEffect(() => { void loadLots(); }, [preset, customFrom, customTo]);

  const deleteLot = async (lot: MeatLot) => {
    if (!confirm(`Supprimer le lot ${lot.lot_code} et toutes ses découpes ? Le stock associé sera restauré.`)) return;
    try {
      await api.lots.deleteLot(lot.id);
      toast.success(`Lot ${lot.lot_code} supprimé`);
      onDone();
      void loadLots();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  // ── KPI ──
  const totalKg = filteredLots.reduce((s, l) => s + Number(l.carcass_weight), 0);
  const totalCost = filteredLots.reduce((s, l) => s + lotTotalCost(l), 0);
  const avgCostPerKg = totalKg > 0 ? totalCost / totalKg : 0;

  // ── Par animal ──
  const byAnimal = filteredLots.reduce((acc, l) => {
    const k = l.animal_type;
    if (!acc[k]) acc[k] = { count: 0, kg: 0, cost: 0 };
    acc[k].count++;
    acc[k].kg += Number(l.carcass_weight);
    acc[k].cost += lotTotalCost(l);
    return acc;
  }, {} as Record<string, { count: number; kg: number; cost: number }>);
  const animalEntries = Object.entries(byAnimal).sort((a, b) => b[1].cost - a[1].cost);
  const maxAnimalCost = animalEntries.length > 0 ? Math.max(...animalEntries.map(([, v]) => v.cost)) : 1;

  // ── Groupé par date ──
  const byDate = filteredLots.reduce((acc, l) => {
    const d = l.created_at.slice(0, 10);
    if (!acc[d]) acc[d] = [];
    acc[d].push(l);
    return acc;
  }, {} as Record<string, MeatLot[]>);
  const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));

  const fmtFullDate = (d: string) =>
    new Date(d + "T00:00:00").toLocaleDateString("fr-FR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric",
    });

  return (
    <div className="space-y-5">
      {/* Dialog édition */}
      <Dialog open={editOpen} onOpenChange={(v) => { setEditOpen(v); if (!v) setEditingLot(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Modifier le lot</DialogTitle></DialogHeader>
          {editingLot && (
            <LotEditForm key={editingLot.id} lot={editingLot} suppliers={suppliers}
              onDone={() => { setEditOpen(false); setEditingLot(null); onDone(); void loadLots(); }} />
          )}
        </DialogContent>
      </Dialog>

      {/* Barre de filtres + bouton */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Calendar className="h-4 w-4 text-muted-foreground mr-0.5 shrink-0" />
          {ENTREES_PRESETS.map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setPreset(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-all ${
                preset === key
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-background border-border text-muted-foreground hover:text-foreground hover:border-foreground/30"
              }`}
            >
              {label}
            </button>
          ))}
          {preset === "custom" && (
            <div className="flex items-center gap-2 ml-1">
              <input type="date" value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="text-xs px-2 py-1.5 border border-border rounded-md bg-background" />
              <span className="text-xs text-muted-foreground">→</span>
              <input type="date" value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="text-xs px-2 py-1.5 border border-border rounded-md bg-background" />
            </div>
          )}
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><PackagePlus className="h-4 w-4 mr-1.5" />Nouvelle entrée</Button>
          </DialogTrigger>
          <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
            <DialogHeader><DialogTitle>Entrée de viande</DialogTitle></DialogHeader>
            <LotForm suppliers={suppliers} onDone={() => { setOpen(false); onDone(); void loadLots(); }} />
          </DialogContent>
        </Dialog>
      </div>

      {/* KPI Cards */}
      {!loading && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Lots reçus</div>
            <div className="text-4xl font-bold tabular-nums leading-none">{filteredLots.length}</div>
            <div className="text-xs text-muted-foreground mt-2">entrées animales</div>
          </Card>
          <Card className="p-5">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Poids total</div>
            <div className="text-4xl font-bold tabular-nums leading-none">
              {totalKg.toFixed(1)}<span className="text-lg font-normal text-muted-foreground ml-1">kg</span>
            </div>
            <div className="text-xs text-muted-foreground mt-2">poids reçu</div>
          </Card>
          <Card className="p-5">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Coût total</div>
            <div className="text-2xl font-bold tabular-nums leading-none text-primary">{formatXAF(totalCost)}</div>
            <div className="text-xs text-muted-foreground mt-2">achats animaux</div>
          </Card>
          <Card className="p-5">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Coût moyen</div>
            <div className="text-2xl font-bold tabular-nums leading-none">
              {formatXAF(avgCostPerKg)}<span className="text-sm font-normal text-muted-foreground">/kg</span>
            </div>
            <div className="text-xs text-muted-foreground mt-2">prix de revient</div>
          </Card>
        </div>
      )}

      {/* Répartition par animal */}
      {!loading && animalEntries.length > 0 && (
        <Card className="p-5">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-4">Répartition par animal</div>
          <div className="space-y-3">
            {animalEntries.map(([animalType, { count, kg, cost }]) => {
              const color = ANIMAL_DOT_COLORS[animalType] ?? "#888";
              return (
                <div key={animalType} className="flex items-center gap-3">
                  <div className="w-28 shrink-0">
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{ backgroundColor: color + "20", color }}>
                      {ANIMAL_LABELS[animalType] ?? animalType}
                    </span>
                  </div>
                  <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${(cost / maxAnimalCost) * 100}%`, backgroundColor: color }} />
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-bold">{formatXAF(cost)}</span>
                    <span className="text-xs text-muted-foreground ml-2">
                      {count} lot{count > 1 ? "s" : ""} · {kg.toFixed(1)} kg
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Chargement */}
      {loading && (
        <div className="py-20 text-center text-muted-foreground text-sm animate-pulse">Chargement...</div>
      )}

      {/* Vide */}
      {!loading && dates.length === 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-20 text-center text-muted-foreground text-sm">
            Aucune entrée pour cette période. Cliquez sur « Nouvelle entrée » pour enregistrer une livraison.
          </div>
        </Card>
      )}

      {/* Lots groupés par date */}
      {!loading && dates.map((dateStr) => {
        const dayLots = byDate[dateStr];
        const dayCost = dayLots.reduce((s, l) => s + lotTotalCost(l), 0);
        const isToday = dateStr === todayStr();
        return (
          <Card key={dateStr} className="p-0 overflow-hidden">
            {/* En-tête date */}
            <div className={`px-5 py-3.5 border-b border-border flex items-center justify-between ${isToday ? "bg-primary/5" : "bg-secondary/20"}`}>
              <div className="flex items-center gap-2.5">
                {isToday && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold">
                    Aujourd'hui
                  </span>
                )}
                <span className={`text-sm font-semibold capitalize ${isToday ? "text-primary" : ""}`}>
                  {fmtFullDate(dateStr)}
                </span>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold">{formatXAF(dayCost)}</div>
                <div className="text-xs text-muted-foreground">{dayLots.length} lot{dayLots.length > 1 ? "s" : ""}</div>
              </div>
            </div>
            {/* Table des lots du jour */}
            <table className="w-full text-sm">
              <thead className="bg-secondary/10 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-5 py-2.5 font-medium text-xs">Lot</th>
                  <th className="px-5 py-2.5 font-medium text-xs">Animal</th>
                  <th className="px-5 py-2.5 font-medium text-xs text-right">Quantité</th>
                  <th className="px-5 py-2.5 font-medium text-xs text-right">Prix d'achat</th>
                  <th className="px-5 py-2.5 font-medium text-xs">Heure</th>
                  <th className="px-5 py-2.5 font-medium text-xs">Fournisseur</th>
                  {isAdminOrManager && <th className="px-5 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dayLots.map((lot) => {
                  const pd = lot.piece_details as PieceDetails | null;
                  const piecesTotal = pd?.mode === "pieces"
                    ? pd.breakdown.reduce((s, b) => s + b.qty, 0)
                    : pd?.mode === "piece" ? pd.qty : 0;
                  const cost = lotTotalCost(lot);
                  const hasCost = pd?.mode === "piece" ? pd.price_per_piece > 0 : Number(lot.purchase_price_per_kg) > 0;
                  const color = ANIMAL_DOT_COLORS[lot.animal_type] ?? "#888";
                  return (
                    <tr key={lot.id} className="hover:bg-secondary/20 transition-colors">
                      <td className="px-5 py-3 font-mono text-xs font-medium">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                          {lot.lot_code}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold"
                          style={{ backgroundColor: color + "20", color }}>
                          {getCategoryLabel(lot.animal_type, lot.cut_type)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {pd ? (
                          <div>
                            <div className="font-semibold">{piecesTotal} pièces</div>
                            {pd.mode === "pieces" && (
                              <>
                                <div className="text-xs text-muted-foreground">
                                  {pd.breakdown.map(b => `${b.qty} ${b.label.split(" ")[0].toLowerCase()}`).join(" · ")}
                                </div>
                                <div className="text-xs text-muted-foreground">≈ {Number(lot.carcass_weight).toFixed(1)} kg</div>
                              </>
                            )}
                          </div>
                        ) : (
                          <span className="font-semibold">{Number(lot.carcass_weight).toFixed(2)} kg</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-xs">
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
                              <div className="font-semibold">{formatXAF(Number(lot.purchase_price_per_kg))}/kg</div>
                            )}
                            <div className="font-bold text-primary mt-0.5">= {formatXAF(cost)}</div>
                          </div>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-5 py-3 text-muted-foreground text-xs">{fmtTime(lot.created_at)}</td>
                      <td className="px-5 py-3 text-muted-foreground text-xs">{lot.suppliers?.name ?? lot.slaughterhouse ?? "—"}</td>
                      {isAdminOrManager && (
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button onClick={() => { setEditingLot(lot); setEditOpen(true); }}
                            className="text-muted-foreground hover:text-foreground p-1.5" title="Modifier">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => deleteLot(lot)}
                            className="text-muted-foreground hover:text-destructive p-1.5" title="Supprimer">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        );
      })}
    </div>
  );
}

// ── Tab 3: Découpes ────────────────────────────────────────────────────────
function DecoupesTab({
  lots, products, isAdminOrManager, onDone,
}: { lots: MeatLot[]; products: Product[]; isAdminOrManager: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [todayCuttings, setTodayCuttings] = useState<CuttingRaw[]>([]);

  const loadCuttings = async () => {
    try {
      const data = await api.stock.dailyCoherence(todayStr()) as CoherenceData;
      setTodayCuttings(data.cuttings_raw ?? []);
    } catch { /* silencieux */ }
  };

  useEffect(() => { void loadCuttings(); }, []);

  const deleteCutting = async (cutting: CuttingRaw) => {
    if (!confirm(`Supprimer la découpe de ${cutting.products?.name ?? "?"} (${Number(cutting.quantity_produced).toFixed(3)} kg) ? Le stock sera restauré.`)) return;
    try {
      await api.lots.deleteCutting(cutting.lot_id, cutting.id);
      toast.success("Découpe supprimée — stock restauré");
      void loadCuttings();
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <div className="space-y-5">
      <div className="flex justify-between items-start">
        <p className="text-sm text-muted-foreground max-w-lg">
          Enregistrez les opérations de découpe : sélectionnez le lot reçu, puis ajoutez les morceaux obtenus avec leur poids et les pertes.
        </p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Scissors className="h-4 w-4 mr-1.5" />Nouvelle découpe</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Opération de découpe</DialogTitle></DialogHeader>
            <CuttingForm
              lots={lots}
              products={products}
              onDone={() => { setOpen(false); onDone(); void loadCuttings(); }}
            />
          </DialogContent>
        </Dialog>
      </div>

      <Card className="p-0 overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="font-semibold">Découpes du jour</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground">
            <tr className="text-left">
              <th className="px-5 py-3 font-medium">Morceau obtenu</th>
              <th className="px-5 py-3 font-medium">Lot source</th>
              <th className="px-5 py-3 font-medium text-right">Produit</th>
              <th className="px-5 py-3 font-medium text-right">Perte</th>
              <th className="px-5 py-3 font-medium">Boucher</th>
              <th className="px-5 py-3 font-medium">Heure</th>
              {isAdminOrManager && <th className="px-5 py-3" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {todayCuttings.map((c) => (
              <tr key={c.id} className="hover:bg-secondary/30">
                <td className="px-5 py-3 font-medium">{c.products?.name ?? "—"}</td>
                <td className="px-5 py-3">
                  <span className="font-mono text-xs">{c.lot_code}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {ANIMAL_LABELS[c.animal_type] ?? c.animal_type}
                  </span>
                </td>
                <td className="px-5 py-3 text-right text-success font-semibold">
                  +{Number(c.quantity_produced).toFixed(3)} kg
                </td>
                <td className="px-5 py-3 text-right text-muted-foreground">
                  {Number(c.loss) > 0 ? `${Number(c.loss).toFixed(3)} kg` : "—"}
                </td>
                <td className="px-5 py-3 text-muted-foreground">{c.butcher_name}</td>
                <td className="px-5 py-3 text-muted-foreground">{fmtTime(c.performed_at)}</td>
                {isAdminOrManager && (
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => deleteCutting(c)}
                      className="text-muted-foreground hover:text-destructive p-1.5"
                      title="Supprimer cette découpe"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            {todayCuttings.length === 0 && (
              <tr>
                <td colSpan={isAdminOrManager ? 7 : 6} className="px-5 py-10 text-center text-muted-foreground">
                  Aucune découpe aujourd'hui. Cliquez sur « Nouvelle découpe » pour enregistrer une opération.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ── Tab 4: Cohérence ───────────────────────────────────────────────────────
function CoherenceTab() {
  const [date, setDate] = useState(todayStr());
  const [data, setData] = useState<CoherenceData | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async (d: string) => {
    setLoading(true);
    try {
      const res = await api.stock.dailyCoherence(d) as CoherenceData;
      setData(res);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setLoading(false);
  };

  useEffect(() => { void load(date); }, [date]);

  const displayStock = data
    ? (date === todayStr()
        ? data.current_stock
        : data.current_stock.filter((prod) => {
            const cutQty = Number(data.cuttings.find((c) => c.product_id === prod.id)?.total_produced ?? 0);
            const soldQty = Number(data.sales.find((s) => s.product_id === prod.id)?.total_sold ?? 0);
            return cutQty > 0 || soldQty > 0;
          }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Label>Date analysée</Label>
        <Input
          type="date" value={date} max={todayStr()}
          onChange={(e) => setDate(e.target.value)}
          className="w-40"
        />
        {loading && <span className="text-sm text-muted-foreground">Chargement…</span>}
      </div>

      {data && (
        <>
          <Card className="p-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h2 className="font-semibold">Cohérence par lot reçu</h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Le poids reçu doit être entièrement comptabilisé en découpes + pertes.
              </p>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-5 py-3 font-medium">Lot</th>
                  <th className="px-5 py-3 font-medium">Animal</th>
                  <th className="px-5 py-3 font-medium text-right">Reçu</th>
                  <th className="px-5 py-3 font-medium text-right">Découpé</th>
                  <th className="px-5 py-3 font-medium text-right">Perte</th>
                  <th className="px-5 py-3 font-medium text-right">Non comptabilisé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.lots_received.map((lot) => {
                  const cut = Number(lot.total_cut);
                  const loss = Number(lot.total_loss);
                  const unaccounted = Number(lot.carcass_weight) - cut - loss;
                  const rendement = cut > 0 ? ((cut / Number(lot.carcass_weight)) * 100).toFixed(0) : "0";
                  return (
                    <tr key={lot.id}>
                      <td className="px-5 py-3 font-mono text-xs font-medium">{lot.lot_code}</td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-secondary font-medium">
                          {ANIMAL_LABELS[lot.animal_type] ?? lot.animal_type}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">{Number(lot.carcass_weight).toFixed(2)} kg</td>
                      <td className="px-5 py-3 text-right">
                        {cut.toFixed(2)} kg
                        <span className="ml-1 text-xs text-muted-foreground">({rendement}%)</span>
                      </td>
                      <td className="px-5 py-3 text-right text-muted-foreground">
                        {loss > 0 ? `${loss.toFixed(2)} kg` : "—"}
                      </td>
                      <td className={`px-5 py-3 text-right font-semibold ${unaccounted > 0.05 ? "text-warning" : "text-success"}`}>
                        {unaccounted > 0.05 ? `⚠ ${unaccounted.toFixed(2)} kg` : "✓ 0"}
                      </td>
                    </tr>
                  );
                })}
                {data.lots_received.length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-muted-foreground">Aucune réception ce jour</td></tr>
                )}
              </tbody>
            </table>
          </Card>

          <Card className="p-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-border">
              <h2 className="font-semibold">Flux par produit — {date === todayStr() ? "aujourd'hui" : date}</h2>
              <p className="text-xs text-muted-foreground mt-0.5">Découpes ajoutées • Ventes retirées • Stock actuel</p>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-5 py-3 font-medium">Produit</th>
                  <th className="px-5 py-3 font-medium text-right">+ Découpé</th>
                  <th className="px-5 py-3 font-medium text-right">− Vendu</th>
                  <th className="px-5 py-3 font-medium text-right">Stock actuel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {displayStock.map((prod) => {
                  const cut = data.cuttings.find((c) => c.product_id === prod.id);
                  const sold = data.sales.find((s) => s.product_id === prod.id);
                  const cutQty = Number(cut?.total_produced ?? 0);
                  const soldQty = Number(sold?.total_sold ?? 0);
                  return (
                    <tr key={prod.id}>
                      <td className="px-5 py-3">
                        <div className="font-medium">{prod.name}</div>
                        <div className="text-xs text-muted-foreground">{prod.category}</div>
                      </td>
                      <td className="px-5 py-3 text-right">
                        {cutQty > 0 ? <span className="text-success font-medium">+{cutQty.toFixed(3)} {prod.unit}</span> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {soldQty > 0 ? <span className="text-muted-foreground">−{soldQty.toFixed(3)} {prod.unit}</span> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold">{Number(prod.stock_quantity).toFixed(3)} {prod.unit}</td>
                    </tr>
                  );
                })}
                {displayStock.length === 0 && (
                  <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">Aucune activité ce jour</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}

// ── Tab 5 helpers ──────────────────────────────────────────────────────────
type RentaPreset = "month" | "3m" | "6m" | "1y" | "custom";
const RENTA_PRESETS: { key: RentaPreset; label: string }[] = [
  { key: "month", label: "Ce mois" },
  { key: "3m",    label: "3 mois"  },
  { key: "6m",    label: "6 mois"  },
  { key: "1y",    label: "1 an"    },
  { key: "custom", label: "Personnalisé" },
];
function rentaPresetRange(preset: RentaPreset, cf: string, ct: string) {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === "custom") return { from: cf, to: ct || to };
  const from = new Date(now);
  if (preset === "month")      from.setDate(1);
  else if (preset === "3m")    from.setMonth(from.getMonth() - 3);
  else if (preset === "6m")    from.setMonth(from.getMonth() - 6);
  else                         from.setFullYear(from.getFullYear() - 1);
  return { from: from.toISOString().slice(0, 10), to };
}

type PeriodRow = {
  week_start: string;
  total_revenue: number;
  total_cost: number;
  total_kg: number;
  charges: number;
  profit: number;
  net_profit: number;
};
type ByCatRow = { animal_type: string; cost: number; kg: number };

type RentaProfitData = {
  ca: { boucherie: number; shawarma: number; alimentation: number; total: number };
  achats: { lots: number; lots_cnt: number; total: number };
  charges: { boucherie: number; shawarma: number; alimentation: number; general: number; total: number };
  charges_pending: { total: number };
  profit: { boucherie: number; shawarma: number; alimentation: number; total: number };
};

const CHART_COLORS = {
  ca:      "#22c55e",
  achats:  "#ef4444",
  charges: "#f97316",
  brut:    "#3b82f6",
  net:     "#a855f7",
} as const;

const RENTA_MOD_LABELS: Record<string, string> = {
  boucherie: "🏪 Boucherie", shawarma: "🥙 Shawarma", alimentation: "🛒 Alimentation",
};
const RENTA_MOD_BORDER: Record<string, string> = {
  boucherie: "border-l-border", shawarma: "border-l-orange-300 dark:border-l-orange-700",
  alimentation: "border-l-green-300 dark:border-l-green-700",
};

// ── Tab 5: Rentabilité ────────────────────────────────────────────────────
function RentabiliteTab() {
  const [preset, setPreset] = useState<RentaPreset>("6m");
  const [gran, setGran] = useState<"week" | "month">("week");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [byCategory, setByCategory] = useState<ByCatRow[]>([]);
  const [profitData, setProfitData] = useState<RentaProfitData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (preset === "custom" && (!customFrom || !customTo)) return;
    const { from, to } = rentaPresetRange(preset, customFrom, customTo);
    setLoading(true);
    try {
      const [profit, stock] = await Promise.all([
        api.reports.profitability({ from, to }) as Promise<RentaProfitData>,
        api.stock.weeklyProfitability({ from, to, interval: gran }) as any,
      ]);
      setProfitData(profit);
      const rawWeeks: PeriodRow[] = (stock.weeks ?? []).map((r: any) => ({
        week_start:    String(r.week_start).slice(0, 10),
        total_revenue: Number(r.total_revenue),
        total_cost:    Number(r.total_cost),
        total_kg:      Number(r.total_kg),
        charges:       Number(r.charges ?? 0),
        profit:        Number(r.profit),
        net_profit:    Number(r.net_profit ?? r.profit),
      }));
      setPeriods(rawWeeks);
      setByCategory((stock.by_category ?? []).map((r: any) => ({
        animal_type: String(r.animal_type),
        cost: Number(r.cost),
        kg:   Number(r.kg),
      })));
    } catch { /* silent */ }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [preset, gran, customFrom, customTo]);

  const revenue  = profitData?.ca.total ?? 0;
  const cost     = profitData?.achats.total ?? 0;
  const charges  = profitData?.charges.total ?? 0;
  const gross    = revenue - cost;
  const net      = profitData?.profit.total ?? 0;
  const margin   = revenue > 0 ? ((net / revenue) * 100).toFixed(1) : "0";

  const chartData = periods.map((p) => {
    const label = gran === "month"
      ? new Date(p.week_start + "T00:00:00").toLocaleDateString("fr-FR", { month: "short", year: "2-digit" })
      : `S${new Date(p.week_start + "T00:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}`;
    return {
      label,
      "CA":        Math.round(p.total_revenue),
      "Achats":    Math.round(p.total_cost),
      "Charges":   Math.round(p.charges),
      "Bén. brut": Math.round(p.profit),
      "Bén. net":  Math.round(p.net_profit),
    };
  });

  return (
    <div className="space-y-5">
      {/* Filtres période + granularité */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Calendar className="h-4 w-4 text-muted-foreground mr-0.5 shrink-0" />
          {RENTA_PRESETS.map(({ key, label }) => (
            <button key={key} onClick={() => setPreset(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-all ${
                preset === key
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-background border-border text-muted-foreground hover:text-foreground hover:border-foreground/30"
              }`}>
              {label}
            </button>
          ))}
          {preset === "custom" && (
            <div className="flex items-center gap-2 ml-1">
              <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)}
                className="text-xs px-2 py-1.5 border border-border rounded-md bg-background" />
              <span className="text-xs text-muted-foreground">→</span>
              <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)}
                className="text-xs px-2 py-1.5 border border-border rounded-md bg-background" />
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 bg-secondary/50 rounded-full p-0.5">
          {(["week", "month"] as const).map((g) => (
            <button key={g} onClick={() => setGran(g)}
              className={`px-3 py-1 text-xs font-medium rounded-full transition-all ${
                gran === g ? "bg-background shadow-sm font-semibold" : "text-muted-foreground hover:text-foreground"
              }`}>
              {g === "week" ? "Semaine" : "Mois"}
            </button>
          ))}
        </div>
      </div>

      {/* ── KPI Cards — mêmes données que Comptabilité avancée ── */}
      {!loading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <Card className="p-4 border-l-[3px]" style={{ borderLeftColor: CHART_COLORS.ca }}>
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Chiffre d'affaires</div>
            <div className="text-lg font-black tabular-nums" style={{ color: CHART_COLORS.ca }}>{formatXAF(revenue)}</div>
            <div className="text-[9px] text-muted-foreground mt-1">tickets signalés exclus</div>
          </Card>
          <Card className="p-4 border-l-[3px]" style={{ borderLeftColor: CHART_COLORS.achats }}>
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Coût d'achats</div>
            <div className="text-lg font-black tabular-nums" style={{ color: CHART_COLORS.achats }}>{formatXAF(cost)}</div>
            <div className="text-[9px] text-muted-foreground mt-1">lots de viande</div>
          </Card>
          <Card className="p-4 border-l-[3px]" style={{ borderLeftColor: CHART_COLORS.charges }}>
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Charges payées</div>
            <div className="text-lg font-black tabular-nums" style={{ color: CHART_COLORS.charges }}>{formatXAF(charges)}</div>
            {(profitData?.charges_pending?.total ?? 0) > 0 && (
              <div className="text-[9px] text-yellow-600 dark:text-yellow-400 mt-1">
                +{formatXAF(profitData!.charges_pending.total)} en attente
              </div>
            )}
          </Card>
          <Card className="p-4 border-l-[3px]" style={{ borderLeftColor: gross >= 0 ? CHART_COLORS.brut : "#ef4444" }}>
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Bénéfice brut</div>
            <div className="text-lg font-black tabular-nums" style={{ color: gross >= 0 ? CHART_COLORS.brut : "#ef4444" }}>{formatXAF(gross)}</div>
            <div className="text-[9px] text-muted-foreground mt-1">avant charges</div>
          </Card>
          <Card className={`p-4 border-l-[3px] ${net >= 0 ? "bg-purple-50/30 dark:bg-purple-950/20" : "bg-red-50/30 dark:bg-red-950/20"}`}
            style={{ borderLeftColor: net >= 0 ? CHART_COLORS.net : "#ef4444" }}>
            <div className="text-[10px] font-semibold text-muted-foreground uppercase tracking-widest mb-2">Bénéfice net</div>
            <div className="text-lg font-black tabular-nums" style={{ color: net >= 0 ? CHART_COLORS.net : "#ef4444" }}>{formatXAF(net)}</div>
            <div className="text-[9px] text-muted-foreground mt-1">marge {margin}%</div>
          </Card>
        </div>
      )}

      {/* ── Ventilation par module ── */}
      {!loading && profitData && (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border bg-secondary/20">
            <h2 className="font-semibold text-sm">Récapitulatif par module</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Boucherie : CA − achats − charges · Shawarma &amp; Alimentation : CA − charges</p>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-secondary/40 text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5 text-left font-medium text-xs">Module</th>
                <th className="px-5 py-2.5 text-right font-medium text-xs">CA</th>
                <th className="px-5 py-2.5 text-right font-medium text-xs text-orange-600 dark:text-orange-400">Achats</th>
                <th className="px-5 py-2.5 text-right font-medium text-xs">Charges</th>
                <th className="px-5 py-2.5 text-right font-medium text-xs">Bénéfice net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(["boucherie", "shawarma", "alimentation"] as const).map((mod) => {
                const ca   = profitData.ca[mod];
                const ch   = profitData.charges[mod];
                const ach  = mod === "boucherie" ? profitData.achats.lots : 0;
                const prof = profitData.profit[mod];
                return (
                  <tr key={mod} className={`border-l-4 ${RENTA_MOD_BORDER[mod]}`}>
                    <td className="px-5 py-3 font-medium">{RENTA_MOD_LABELS[mod]}</td>
                    <td className="px-5 py-3 text-right tabular-nums font-semibold" style={{ color: CHART_COLORS.ca }}>{formatXAF(ca)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-orange-600 dark:text-orange-400">{ach > 0 ? formatXAF(ach) : "—"}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-destructive">{ch > 0 ? formatXAF(ch) : "—"}</td>
                    <td className={`px-5 py-3 text-right tabular-nums font-bold ${prof >= 0 ? "text-success" : "text-destructive"}`}>
                      {prof >= 0 ? "+" : ""}{formatXAF(prof)}
                    </td>
                  </tr>
                );
              })}
              {profitData.charges.general > 0 && (
                <tr className="border-l-4 border-l-blue-300 dark:border-l-blue-700 bg-secondary/10">
                  <td className="px-5 py-3 font-medium text-muted-foreground">📦 Général</td>
                  <td className="px-5 py-3 text-right text-muted-foreground">—</td>
                  <td className="px-5 py-3 text-right text-muted-foreground">—</td>
                  <td className="px-5 py-3 text-right tabular-nums text-destructive">{formatXAF(profitData.charges.general)}</td>
                  <td className="px-5 py-3 text-right text-muted-foreground">—</td>
                </tr>
              )}
              <tr className="bg-primary/5 font-bold border-t-2 border-border">
                <td className="px-5 py-3">TOTAL</td>
                <td className="px-5 py-3 text-right tabular-nums" style={{ color: CHART_COLORS.ca }}>{formatXAF(revenue)}</td>
                <td className="px-5 py-3 text-right tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(cost)}</td>
                <td className="px-5 py-3 text-right tabular-nums text-destructive">{formatXAF(charges)}</td>
                <td className={`px-5 py-3 text-right tabular-nums ${net >= 0 ? "text-success" : "text-destructive"}`}>
                  {net >= 0 ? "+" : ""}{formatXAF(net)}
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      )}

      {/* ── Graphique temporel ── */}
      <Card className="p-5 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="font-semibold">Évolution par période</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {gran === "week" ? "Comparaison hebdomadaire" : "Comparaison mensuelle"} · {periods.length} période{periods.length > 1 ? "s" : ""}
            </p>
          </div>
          <div className="flex items-center gap-4 flex-wrap">
            {([
              { key: "CA",        color: CHART_COLORS.ca      },
              { key: "Achats",    color: CHART_COLORS.achats  },
              { key: "Charges",   color: CHART_COLORS.charges },
              { key: "Bén. brut", color: CHART_COLORS.brut    },
              { key: "Bén. net",  color: CHART_COLORS.net     },
            ] as const).map(({ key, color }) => (
              <div key={key} className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: color }} />
                <span className="text-xs text-muted-foreground">{key}</span>
              </div>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="h-72 flex items-center justify-center text-muted-foreground text-sm animate-pulse">Chargement…</div>
        ) : periods.length === 0 ? (
          <div className="h-72 flex items-center justify-center text-muted-foreground text-sm">
            Aucune donnée pour cette période.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={360}>
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 4 }} barCategoryGap="20%" barGap={2}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => v >= 1_000_000 ? `${(v/1_000_000).toFixed(1)}M` : `${(v/1000).toFixed(0)}k`}
                tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={56}
              />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--border)", boxShadow: "0 4px 20px rgba(0,0,0,0.1)" }}
                formatter={(value: number, name: string) => [formatXAF(value), name]}
                labelStyle={{ fontWeight: 600, marginBottom: 4 }}
                cursor={{ fill: "hsl(var(--secondary))", opacity: 0.4 }}
              />
              <ReferenceLine y={0} stroke="hsl(var(--border))" strokeWidth={1.5} />
              <Bar dataKey="CA"        fill={CHART_COLORS.ca}      radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Achats"    fill={CHART_COLORS.achats}  radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Charges"   fill={CHART_COLORS.charges} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Bén. brut" fill={CHART_COLORS.brut}    radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="Bén. net"  fill={CHART_COLORS.net}     radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>

      {/* ── Coût d'achat par animal ── */}
      {!loading && (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="font-semibold">Coût d'achat par animal — période sélectionnée</h2>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-secondary/30 text-muted-foreground">
              <tr className="text-left">
                <th className="px-5 py-3 font-medium text-xs">Catégorie</th>
                <th className="px-5 py-3 font-medium text-xs text-right">Poids acheté</th>
                <th className="px-5 py-3 font-medium text-xs text-right">Coût total</th>
                <th className="px-5 py-3 font-medium text-xs text-right">Part des achats</th>
                <th className="px-5 py-3 font-medium text-xs text-right">Prix moy./kg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {byCategory.map((row) => {
                const color = ANIMAL_DOT_COLORS[row.animal_type] ?? "#888";
                const share = cost > 0 ? ((row.cost / cost) * 100).toFixed(1) : "0";
                return (
                  <tr key={row.animal_type} className="hover:bg-secondary/20 transition-colors">
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                        style={{ backgroundColor: color + "20", color }}>
                        <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                        {ANIMAL_LABELS[row.animal_type] ?? row.animal_type}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-sm">{row.kg.toFixed(1)} kg</td>
                    <td className="px-5 py-3 text-right tabular-nums font-bold" style={{ color: CHART_COLORS.achats }}>{formatXAF(row.cost)}</td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-20 h-1.5 bg-secondary rounded-full overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: color }} />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground w-8 text-right">{share}%</span>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-muted-foreground">
                      {row.kg > 0 ? formatXAF(row.cost / row.kg) : "—"}
                    </td>
                  </tr>
                );
              })}
              {byCategory.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-muted-foreground text-sm">
                    Aucune donnée — renseignez le prix d'achat lors des entrées animales.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ── Form: Édition lot ──────────────────────────────────────────────────────
function LotEditForm({ lot, suppliers, onDone }: { lot: MeatLot; suppliers: Supplier[]; onDone: () => void }) {
  const today = todayStr();
  const existingPd = lot.piece_details as PieceDetails | null;
  const isPoultry    = existingPd?.mode === "pieces";
  const isSinglePiece = existingPd?.mode === "piece";

  // Initialise les pièces Volaille depuis piece_details existant
  const initPieces = () => {
    const pd = existingPd?.mode === "pieces" ? existingPd : null;
    const find = (size: string) => pd?.breakdown.find((b) => b.size === size);
    return {
      petit: { qty: String(find("petit")?.qty ?? ""),  avg_weight: String(find("petit")?.avg_weight ?? "0.8"), price_per_piece: String(find("petit")?.price_per_piece ?? "") },
      moyen: { qty: String(find("moyen")?.qty ?? ""),  avg_weight: String(find("moyen")?.avg_weight ?? "1.3"), price_per_piece: String(find("moyen")?.price_per_piece ?? "") },
      gros:  { qty: String(find("gros")?.qty  ?? ""),  avg_weight: String(find("gros")?.avg_weight  ?? "1.8"), price_per_piece: String(find("gros")?.price_per_piece  ?? "") },
    };
  };

  const [form, setForm] = useState({
    carcass_weight:        String(lot.carcass_weight),
    purchase_price_per_kg: String(lot.purchase_price_per_kg ?? ""),
    slaughterhouse:        lot.slaughterhouse ?? "",
    supplier_id:           lot.supplier_id ?? "",
    expiry_date:           lot.expiry_date ?? "",
    slaughter_date:        lot.slaughter_date ?? today,
  });
  const [pieces, setPieces] = useState(initPieces);
  const [singlePieceQty,   setSinglePieceQty]   = useState(existingPd?.mode === "piece" ? String(existingPd.qty) : "");
  const [singlePiecePrice, setSinglePiecePrice] = useState(existingPd?.mode === "piece" ? String(existingPd.price_per_piece) : "");
  const [saving, setSaving] = useState(false);

  // Calculs kg
  const totalCostKg = Number(form.carcass_weight || 0) * Number(form.purchase_price_per_kg || 0);

  // Calculs pièces Volaille
  const pPetit = { qty: Number(pieces.petit.qty || 0), w: Number(pieces.petit.avg_weight || 0), p: Number(pieces.petit.price_per_piece || 0) };
  const pMoyen = { qty: Number(pieces.moyen.qty || 0), w: Number(pieces.moyen.avg_weight || 0), p: Number(pieces.moyen.price_per_piece || 0) };
  const pGros  = { qty: Number(pieces.gros.qty  || 0), w: Number(pieces.gros.avg_weight  || 0), p: Number(pieces.gros.price_per_piece  || 0) };
  const totalPcs     = pPetit.qty + pMoyen.qty + pGros.qty;
  const totalWt      = pPetit.qty * pPetit.w + pMoyen.qty * pMoyen.w + pGros.qty * pGros.w;
  const totalCostPcs = pPetit.qty * pPetit.p + pMoyen.qty * pMoyen.p + pGros.qty * pGros.p;
  const ppkgCalc     = totalWt > 0 ? totalCostPcs / totalWt : 0;

  // Calculs pièces simples
  const singleTotal = Number(singlePieceQty || 0) * Number(singlePiecePrice || 0);

  const updatePiece = (size: "petit" | "moyen" | "gros", field: "qty" | "avg_weight" | "price_per_piece", val: string) =>
    setPieces((prev) => ({ ...prev, [size]: { ...prev[size], [field]: val } }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (isPoultry) {
        if (totalPcs === 0) { toast.error("Entrez au moins une pièce"); setSaving(false); return; }
        if (totalWt  <= 0)  { toast.error("Poids total invalide");       setSaving(false); return; }
        const piece_details: PieceDetails = {
          mode: "pieces",
          breakdown: [
            { size: "petit", label: "Petits", qty: pPetit.qty, avg_weight: pPetit.w, price_per_piece: pPetit.p },
            { size: "moyen", label: "Moyens", qty: pMoyen.qty, avg_weight: pMoyen.w, price_per_piece: pMoyen.p },
            { size: "gros",  label: "Gros",   qty: pGros.qty,  avg_weight: pGros.w,  price_per_piece: pGros.p  },
          ].filter((b) => b.qty > 0),
        };
        await api.lots.update(lot.id, {
          carcass_weight: totalWt,
          purchase_price_per_kg: ppkgCalc,
          piece_details,
          slaughterhouse: form.slaughterhouse || "Local",
          supplier_id: form.supplier_id || null,
          expiry_date: form.expiry_date || null,
          slaughter_date: form.slaughter_date,
        });
      } else if (isSinglePiece) {
        if (!singlePieceQty || Number(singlePieceQty) <= 0) { toast.error("Entrez le nombre de pièces"); setSaving(false); return; }
        const qty = Number(singlePieceQty);
        const price_per_piece = Number(singlePiecePrice || 0);
        const piece_details: PieceDetails = { mode: "piece", qty, price_per_piece };
        await api.lots.update(lot.id, {
          carcass_weight: qty,
          purchase_price_per_kg: 0,
          piece_details,
          slaughterhouse: form.slaughterhouse || "Local",
          supplier_id: form.supplier_id || null,
          expiry_date: form.expiry_date || null,
          slaughter_date: form.slaughter_date,
        });
      } else {
        if (!form.carcass_weight || Number(form.carcass_weight) <= 0) { toast.error("Poids invalide"); setSaving(false); return; }
        await api.lots.update(lot.id, {
          carcass_weight:        Number(form.carcass_weight),
          purchase_price_per_kg: Number(form.purchase_price_per_kg || 0),
          slaughterhouse: form.slaughterhouse || "Local",
          supplier_id: form.supplier_id || null,
          expiry_date: form.expiry_date || null,
          slaughter_date: form.slaughter_date,
        });
      }
      toast.success("Lot mis à jour");
      onDone();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3">
      {/* Catégorie (lecture seule) */}
      <div className="rounded-md bg-secondary/40 px-3 py-2 text-sm">
        <span className="font-mono font-semibold">{lot.lot_code}</span>
        <span className="ml-2 text-muted-foreground">— {getCategoryLabel(lot.animal_type, lot.cut_type)}</span>
      </div>

      {/* ── Mode KG (Bœuf / Filet / Mouton / Trippes / Foie) ── */}
      {!isPoultry && !isSinglePiece && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Poids reçu (kg)</Label>
              <Input type="number" step="0.1" min="0.1" required
                value={form.carcass_weight}
                onChange={(e) => setForm({ ...form, carcass_weight: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Prix d'achat / kg (XAF)</Label>
              <Input type="number" step="1" min="0"
                value={form.purchase_price_per_kg}
                onChange={(e) => setForm({ ...form, purchase_price_per_kg: e.target.value })}
                placeholder="ex : 2500" />
            </div>
          </div>
          {totalCostKg > 0 && (
            <div className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm flex justify-between">
              <span className="text-muted-foreground">Coût total</span>
              <span className="font-bold text-primary">{formatXAF(totalCostKg)}</span>
            </div>
          )}
        </>
      )}

      {/* ── Mode PIÈCES SIMPLES (Pattes, Rognon, Queue) ── */}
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
            <div className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm flex justify-between">
              <span className="text-muted-foreground">Coût total ({singlePieceQty} pcs × {formatXAF(Number(singlePiecePrice))})</span>
              <span className="font-bold text-primary">{formatXAF(singleTotal)}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Mode PIÈCES (Volaille) ── */}
      {isPoultry && (
        <div className="space-y-2">
          <Label>Poulets par taille</Label>
          <div className="rounded-xl border border-border overflow-hidden text-sm">
            <div className="bg-secondary/60 grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              <span>Taille</span><span className="text-right">Nbre</span>
              <span className="text-right">Poids moy.</span><span className="text-right">Prix/pièce</span>
              <span className="text-right">Sous-total</span>
            </div>
            {POULTRY_SIZES.map(({ key, label }) => {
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

      {/* ── Informations communes ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Date d'abattage</Label>
          <Input type="date" value={form.slaughter_date} max={today}
            onChange={(e) => setForm({ ...form, slaughter_date: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>Abattoir</Label>
          <Input value={form.slaughterhouse}
            onChange={(e) => setForm({ ...form, slaughterhouse: e.target.value })}
            placeholder="Local" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Fournisseur</Label>
          <Select value={form.supplier_id || "__none__"}
            onValueChange={(v) => setForm({ ...form, supplier_id: v === "__none__" ? "" : v })}>
            <SelectTrigger><SelectValue placeholder="— Aucun —" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">— Aucun —</SelectItem>
              {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Date d'expiration</Label>
          <Input type="date" value={form.expiry_date}
            onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} />
        </div>
      </div>

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? "Enregistrement…" : "Mettre à jour"}
      </Button>
    </form>
  );
}

// ── Form: Lot (entrée animale) ─────────────────────────────────────────────
const POULTRY_SIZES = [
  { key: "petit" as const, label: "Petit",  defaultW: "0.8" },
  { key: "moyen" as const, label: "Moyen",  defaultW: "1.3" },
  { key: "gros"  as const, label: "Gros",   defaultW: "1.8" },
];

function LotForm({ suppliers, onDone }: { suppliers: Supplier[]; onDone: () => void }) {
  const today = todayStr();
  const [catKey, setCatKey] = useState<CatKey>("beef");
  const [form, setForm] = useState({
    carcass_weight: "",
    purchase_price_per_kg: "",
    slaughter_date: today,
    slaughterhouse: "Local",
    supplier_id: "",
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

  const cat = MEAT_CATEGORIES.find((c) => c.key === catKey)!;
  const isPoultry     = cat.mode === "pieces";
  const isSinglePiece = cat.mode === "piece";

  // Calculs mode kg
  const totalCostKg = Number(form.carcass_weight || 0) * Number(form.purchase_price_per_kg || 0);

  // Calculs mode pièces Volaille
  const pPetit = { qty: Number(pieces.petit.qty || 0), w: Number(pieces.petit.avg_weight || 0), p: Number(pieces.petit.price_per_piece || 0) };
  const pMoyen = { qty: Number(pieces.moyen.qty || 0), w: Number(pieces.moyen.avg_weight || 0), p: Number(pieces.moyen.price_per_piece || 0) };
  const pGros  = { qty: Number(pieces.gros.qty  || 0), w: Number(pieces.gros.avg_weight  || 0), p: Number(pieces.gros.price_per_piece  || 0) };
  const totalPcs     = pPetit.qty + pMoyen.qty + pGros.qty;
  const totalWt      = pPetit.qty * pPetit.w + pMoyen.qty * pMoyen.w + pGros.qty * pGros.w;
  const totalCostPcs = pPetit.qty * pPetit.p + pMoyen.qty * pMoyen.p + pGros.qty * pGros.p;
  const ppkgCalc     = totalWt > 0 ? totalCostPcs / totalWt : 0;

  // Calculs mode pièces simples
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
      if (totalWt <= 0)   { toast.error("Poids total invalide — vérifiez les poids moyens"); return; }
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
      if (!form.carcass_weight || Number(form.carcass_weight) <= 0) { toast.error("Entrez le poids reçu"); return; }
      carcass_weight = Number(form.carcass_weight);
      purchase_price_per_kg = Number(form.purchase_price_per_kg || 0);
    }

    setSaving(true);
    try {
      await api.lots.create({
        lot_code: genLotCode(cat.animal_type),
        animal_type: cat.animal_type,
        cut_type: cat.cut_type ?? undefined,
        carcass_weight,
        purchase_price_per_kg,
        slaughter_date: form.slaughter_date,
        slaughterhouse: form.slaughterhouse || "Local",
        supplier_id: form.supplier_id || null,
        expiry_date: form.expiry_date || null,
        ...(piece_details ? { piece_details } : {}),
      });
      toast.success("Entrée enregistrée");
      onDone();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">

      {/* ── Sélection de catégorie (4 boutons) ── */}
      <div className="space-y-1.5">
        <Label>Catégorie <span className="text-destructive">*</span></Label>
        <div className="grid grid-cols-2 gap-2">
          {MEAT_CATEGORIES.map((c) => (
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

      {/* ── Mode KG (Bœuf / Filet / Mouton / Trippes / Foie) ── */}
      {!isPoultry && !isSinglePiece && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Poids reçu (kg) <span className="text-destructive">*</span></Label>
              <Input
                type="number" step="0.1" min="0.1" required
                value={form.carcass_weight}
                onChange={(e) => setForm({ ...form, carcass_weight: e.target.value })}
                placeholder="ex : 52.5"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Prix d'achat / kg (XAF)</Label>
              <Input
                type="number" step="1" min="0"
                value={form.purchase_price_per_kg}
                onChange={(e) => setForm({ ...form, purchase_price_per_kg: e.target.value })}
                placeholder="ex : 2500"
              />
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

      {/* ── Mode PIÈCES SIMPLES (Pattes, Rognon, Queue) ── */}
      {isSinglePiece && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Nombre de pièces <span className="text-destructive">*</span></Label>
              <Input
                type="number" step="1" min="1" placeholder="ex : 12"
                value={singlePieceQty}
                onChange={(e) => setSinglePieceQty(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Prix à la pièce (XAF)</Label>
              <Input
                type="number" step="1" min="0" placeholder="ex : 1500"
                value={singlePiecePrice}
                onChange={(e) => setSinglePiecePrice(e.target.value)}
              />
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

      {/* ── Mode PIÈCES (Volaille : Petit / Moyen / Gros) ── */}
      {isPoultry && (
        <div className="space-y-2">
          <Label>Poulets reçus par taille</Label>
          <div className="rounded-xl border border-border overflow-hidden text-sm">
            {/* En-tête */}
            <div className="bg-secondary/60 grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              <span>Taille</span>
              <span className="text-right">Nbre</span>
              <span className="text-right">Poids moy.</span>
              <span className="text-right">Prix/pièce</span>
              <span className="text-right">Sous-total</span>
            </div>
            {POULTRY_SIZES.map(({ key, label }) => {
              const p = pieces[key];
              const subCost = Number(p.qty || 0) * Number(p.price_per_piece || 0);
              return (
                <div key={key} className="grid grid-cols-[80px_1fr_90px_90px_80px] gap-2 px-3 py-2.5 border-t border-border items-center">
                  <span className="font-semibold text-xs">{label}</span>
                  <Input
                    type="number" min="0" step="1"
                    value={p.qty}
                    onChange={(e) => updatePiece(key, "qty", e.target.value)}
                    className="h-8 text-right text-xs px-2" placeholder="0"
                  />
                  <div className="flex items-center gap-1">
                    <Input
                      type="number" step="0.05" min="0"
                      value={p.avg_weight}
                      onChange={(e) => updatePiece(key, "avg_weight", e.target.value)}
                      className="h-8 text-right text-xs px-1.5"
                    />
                    <span className="text-[10px] text-muted-foreground shrink-0">kg</span>
                  </div>
                  <Input
                    type="number" step="1" min="0"
                    value={p.price_per_piece}
                    onChange={(e) => updatePiece(key, "price_per_piece", e.target.value)}
                    className="h-8 text-right text-xs px-2" placeholder="XAF"
                  />
                  <span className="text-right text-xs tabular-nums font-medium">
                    {subCost > 0 ? formatXAF(subCost) : "—"}
                  </span>
                </div>
              );
            })}
            {/* Ligne totaux */}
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

      {/* ── Informations communes ── */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Date d'abattage</Label>
          <Input type="date" value={form.slaughter_date} max={today}
            onChange={(e) => setForm({ ...form, slaughter_date: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>Abattoir</Label>
          <Input value={form.slaughterhouse}
            onChange={(e) => setForm({ ...form, slaughterhouse: e.target.value })}
            placeholder="Local" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Fournisseur</Label>
          <Select
            value={form.supplier_id || "__none__"}
            onValueChange={(v) => setForm({ ...form, supplier_id: v === "__none__" ? "" : v })}
          >
            <SelectTrigger><SelectValue placeholder="— Aucun —" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">— Aucun —</SelectItem>
              {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Date d'expiration</Label>
          <Input type="date" value={form.expiry_date}
            onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} />
        </div>
      </div>

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? "Enregistrement…" : "Enregistrer l'entrée"}
      </Button>
    </form>
  );
}

// ── Form: Découpe (cutting operations) ─────────────────────────────────────
function CuttingForm({
  lots, products, onDone,
}: { lots: MeatLot[]; products: Product[]; onDone: () => void }) {
  const [lotId, setLotId] = useState(lots[0]?.id ?? "");
  const [lines, setLines] = useState<CutLine[]>([
    { product_id: "", product_name: "", quantity: 0, loss: 0 },
  ]);
  const [butcherName, setButcherName] = useState("");
  const [saving, setSaving] = useState(false);

  const addLine = () =>
    setLines([...lines, { product_id: "", product_name: "", quantity: 0, loss: 0 }]);

  const removeLine = (i: number) => setLines(lines.filter((_, idx) => idx !== i));

  const updateLine = (i: number, field: keyof CutLine, value: string | number) => {
    setLines(lines.map((l, idx) => {
      if (idx !== i) return l;
      if (field === "product_id") {
        const p = products.find((p) => p.id === value);
        return { ...l, product_id: value as string, product_name: p?.name ?? "" };
      }
      return { ...l, [field]: value };
    }));
  };

  const validLines = lines.filter((l) => l.product_id && Number(l.quantity) > 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lotId) { toast.error("Sélectionnez un lot"); return; }
    if (!butcherName.trim()) { toast.error("Nom du boucher requis"); return; }
    if (validLines.length === 0) { toast.error("Ajoutez au moins un morceau avec une quantité"); return; }
    setSaving(true);
    try {
      await Promise.all(
        validLines.map((line) =>
          api.lots.addCutting(lotId, {
            lot_id: lotId,
            product_id: line.product_id,
            product_name: line.product_name,
            quantity_produced: Number(line.quantity),
            loss: Number(line.loss),
            butcher_name: butcherName,
          })
        )
      );
      toast.success(`${validLines.length} morceau(x) enregistré(s) — stock mis à jour`);
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label>Lot à découper</Label>
        <Select value={lotId} onValueChange={setLotId}>
          <SelectTrigger><SelectValue placeholder="Sélectionner un lot…" /></SelectTrigger>
          <SelectContent>
            {lots.map((lot) => (
              <SelectItem key={lot.id} value={lot.id}>
                {ANIMAL_LABELS[lot.animal_type] ?? lot.animal_type} — {lot.lot_code}{" "}
                ({Number(lot.carcass_weight).toFixed(1)} kg)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label>Boucher</Label>
        <Input
          value={butcherName}
          onChange={(e) => setButcherName(e.target.value)}
          placeholder="Nom du boucher"
          required
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Morceaux obtenus</Label>
          <Button type="button" variant="outline" size="sm" onClick={addLine}>
            <Plus className="h-3.5 w-3.5 mr-1" />Ajouter un morceau
          </Button>
        </div>
        <div className="grid grid-cols-[1fr_80px_70px_24px] gap-x-2 gap-y-1 text-xs text-muted-foreground px-0.5">
          <span>Produit</span><span className="text-right">Qté (kg)</span><span className="text-right">Perte</span><span />
        </div>
        {lines.map((line, i) => (
          <div key={i} className="grid grid-cols-[1fr_80px_70px_24px] gap-2 items-center">
            <Select
              value={line.product_id || "__none__"}
              onValueChange={(v) => updateLine(i, "product_id", v === "__none__" ? "" : v)}
            >
              <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Produit…" /></SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number" step="0.001" min="0.001" placeholder="0.000"
              value={line.quantity || ""}
              onChange={(e) => updateLine(i, "quantity", Number(e.target.value))}
              className="text-sm h-9"
            />
            <Input
              type="number" step="0.001" min="0" placeholder="0"
              value={line.loss || ""}
              onChange={(e) => updateLine(i, "loss", Number(e.target.value))}
              className="text-sm h-9"
            />
            {lines.length > 1 ? (
              <button type="button" onClick={() => removeLine(i)}
                className="text-muted-foreground hover:text-destructive flex items-center justify-center">
                <Trash2 className="h-4 w-4" />
              </button>
            ) : <span />}
          </div>
        ))}
      </div>

      <Button type="submit" disabled={saving || validLines.length === 0} className="w-full">
        {saving ? "Enregistrement…" : `Enregistrer ${validLines.length || ""} morceau(x)`}
      </Button>
    </form>
  );
}

// ── Form: Ajustement manuel ────────────────────────────────────────────────
function MovementForm({ products, onDone }: { products: Product[]; onDone: () => void }) {
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [type, setType] = useState("out");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productId) { toast.error("Sélectionnez un produit"); return; }
    setSaving(true);
    try {
      await api.stock.adjust({
        product_id: productId,
        movement_type: type,
        quantity: Math.abs(quantity),
        note: note || undefined,
      });
      toast.success("Mouvement enregistré"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label>Produit</Label>
        <Select value={productId} onValueChange={setProductId}>
          <SelectTrigger><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
          <SelectContent>
            {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Type</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="in">Entrée directe</SelectItem>
              <SelectItem value="out">Sortie</SelectItem>
              <SelectItem value="loss">Perte / déchet</SelectItem>
              <SelectItem value="adjustment">Ajustement inventaire</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Quantité</Label>
          <Input
            type="number" step="0.001" min="0.001"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Note</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" />
      </div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : "Enregistrer"}</Button>
    </form>
  );
}
