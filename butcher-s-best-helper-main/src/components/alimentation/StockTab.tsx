import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AlertTriangle, History, PackageCheck, RefreshCw, Search, Settings2, SlidersHorizontal } from "lucide-react";

export type StockRow = {
  id: string;
  name: string;
  category_name: string | null;
  stock_quantity: number;
  track_stock: boolean;
  base_unit: string;
  units_per_carton: number | null;
  cartons_per_pallet: number | null;
  low_stock_threshold: number;
  breakdown: { pallets: number; cartons: number; units: number };
  low: boolean;
  last_movement_at: string | null;
};

type Movement = {
  id: string;
  movement_type: string;
  quantity: number;
  stock_after: number;
  note: string | null;
  user_name: string | null;
  entry_code: string | null;
  base_unit: string;
  created_at: string;
};

const MVT_LABEL: Record<string, string> = {
  entry: "Entrée",
  entry_reversal: "Entrée annulée/corrigée",
  sale: "Vente",
  sale_reversal: "Vente annulée/modifiée",
  inventory: "Inventaire",
  adjustment: "Ajustement",
  loss: "Perte / casse",
};

const fmtQty = (n: number) => Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

// « 9 palettes · 23 cartons · 11 bouteilles »
export function formatStock(r: Pick<StockRow, "stock_quantity" | "base_unit" | "units_per_carton" | "cartons_per_pallet" | "breakdown">): string {
  const parts: string[] = [];
  const { pallets, cartons, units } = r.breakdown;
  if (r.units_per_carton && r.cartons_per_pallet && pallets) parts.push(`${pallets} palette${pallets > 1 ? "s" : ""}`);
  if (r.units_per_carton && cartons) parts.push(`${cartons} carton${cartons > 1 ? "s" : ""}`);
  if (units || parts.length === 0) parts.push(`${fmtQty(units)} ${r.base_unit}`);
  return parts.join(" · ");
}

export function StockTab({ canAdjust }: { canAdjust: boolean }) {
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [onlyTracked, setOnlyTracked] = useState(false);
  const [configuring, setConfiguring] = useState<StockRow | null>(null);
  const [adjusting, setAdjusting] = useState<StockRow | null>(null);
  const [history, setHistory] = useState<StockRow | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(((await api.alimentation.stock()) as StockRow[]) ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur de chargement du stock");
    }
    setLoading(false);
  }, []);

  // Stock en temps réel : rafraîchi toutes les 15 s tant que l'onglet est ouvert
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (!onlyTracked || r.track_stock) &&
      (!q || r.name.toLowerCase().includes(q) || (r.category_name ?? "").toLowerCase().includes(q)));
  }, [rows, search, onlyTracked]);

  const trackedCount = rows.filter((r) => r.track_stock).length;
  const lowRows = rows.filter((r) => r.low);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border p-4">
          <div className="text-xs uppercase text-muted-foreground">Produits suivis</div>
          <div className="text-2xl font-semibold tabular-nums">{trackedCount} <span className="text-sm font-normal text-muted-foreground">/ {rows.length}</span></div>
        </div>
        <div className={cn("rounded-xl border p-4", lowRows.length ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30" : "border-border")}>
          <div className="text-xs uppercase text-muted-foreground">Stock bas ou rupture</div>
          <div className="text-2xl font-semibold tabular-nums">{lowRows.length}</div>
        </div>
        <div className="rounded-xl border border-border p-4 text-sm text-muted-foreground">
          Activez le suivi produit par produit (ex. les jus). Saisissez alors l'inventaire initial : chaque vente déduira ensuite le stock automatiquement.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit…" className="pl-9" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={onlyTracked} onCheckedChange={setOnlyTracked} /> Suivis uniquement
        </label>
        <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="h-4 w-4 mr-1.5" />Actualiser</Button>
      </div>

      <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
        {loading && <div className="p-6 text-center text-sm text-muted-foreground">Chargement…</div>}
        {!loading && visible.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">Aucun produit</div>}
        {visible.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="flex-1 min-w-[180px]">
              <div className="font-medium flex items-center gap-2">
                {r.name}
                {r.track_stock
                  ? <span className="text-[10px] uppercase rounded px-1.5 py-0.5 bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">Suivi</span>
                  : <span className="text-[10px] uppercase rounded px-1.5 py-0.5 bg-secondary text-muted-foreground">Non suivi</span>}
              </div>
              <div className="text-xs text-muted-foreground">
                {r.category_name ?? "—"}
                {r.units_per_carton ? ` · carton = ${r.units_per_carton} ${r.base_unit}` : ""}
                {r.units_per_carton && r.cartons_per_pallet ? ` · palette = ${r.cartons_per_pallet} cartons (${r.units_per_carton * r.cartons_per_pallet} ${r.base_unit})` : ""}
              </div>
            </div>
            <div className="text-right min-w-[160px]">
              <div className={cn("font-semibold tabular-nums",
                !r.track_stock ? "text-muted-foreground" : r.stock_quantity <= 0 ? "text-red-600" : r.low ? "text-amber-600" : "text-emerald-600")}>
                {r.track_stock && r.stock_quantity <= 0 ? "Rupture" : formatStock(r)}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {r.units_per_carton ? `${fmtQty(r.stock_quantity)} ${r.base_unit} au total` : r.track_stock ? "" : "non déduit à la vente"}
                {r.low && r.stock_quantity > 0 && <span className="ml-1 text-amber-600 inline-flex items-center gap-0.5"><AlertTriangle className="h-3 w-3" />stock bas</span>}
              </div>
            </div>
            <div className="flex gap-1">
              {canAdjust && (
                <Button variant="ghost" size="sm" title="Configurer le suivi" onClick={() => setConfiguring(r)}><Settings2 className="h-4 w-4" /></Button>
              )}
              {canAdjust && r.track_stock && (
                <Button variant="ghost" size="sm" title="Inventaire / ajustement" onClick={() => setAdjusting(r)}><SlidersHorizontal className="h-4 w-4" /></Button>
              )}
              <Button variant="ghost" size="sm" title="Historique" onClick={() => setHistory(r)}><History className="h-4 w-4" /></Button>
            </div>
          </div>
        ))}
      </div>

      {configuring && <ConfigDialog row={configuring} onClose={() => setConfiguring(null)} onSaved={(r) => { setConfiguring(null); void load(); if (r) setAdjusting(r); }} />}
      {adjusting && <AdjustDialog row={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); void load(); }} />}
      {history && <HistoryDialog row={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

// ── Configuration : activation du suivi + conditionnements ────────────────────
function ConfigDialog({ row, onClose, onSaved }: { row: StockRow; onClose: () => void; onSaved: (openInventory: StockRow | null) => void }) {
  const [track, setTrack] = useState(row.track_stock);
  const [baseUnit, setBaseUnit] = useState(row.base_unit || "pièce");
  const [perCarton, setPerCarton] = useState(row.units_per_carton ? String(row.units_per_carton) : "");
  const [perPallet, setPerPallet] = useState(row.cartons_per_pallet ? String(row.cartons_per_pallet) : "");
  const [threshold, setThreshold] = useState(String(row.low_stock_threshold ?? 0));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const units_per_carton = perCarton ? Math.round(Number(perCarton)) : null;
    const cartons_per_pallet = perPallet ? Math.round(Number(perPallet)) : null;
    if ((units_per_carton !== null && units_per_carton <= 0) || (cartons_per_pallet !== null && cartons_per_pallet <= 0)) {
      toast.error("Les conditionnements doivent être des nombres entiers positifs"); return;
    }
    if (cartons_per_pallet && !units_per_carton) { toast.error("Indiquez d'abord le nombre d'unités par carton"); return; }
    setSaving(true);
    try {
      await api.alimentation.updateProduct(row.id, {
        track_stock: track,
        base_unit: baseUnit.trim() || "pièce",
        units_per_carton,
        cartons_per_pallet,
        low_stock_threshold: Number(threshold) || 0,
      });
      toast.success("Configuration enregistrée");
      // Première activation : enchaîner sur l'inventaire initial
      const firstActivation = track && !row.track_stock;
      onSaved(firstActivation ? { ...row, track_stock: true, base_unit: baseUnit, units_per_carton, cartons_per_pallet } : null);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Suivi du stock — {row.name}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
            <div>
              <div className="text-sm font-medium">Suivre le stock de ce produit</div>
              <div className="text-xs text-muted-foreground">Déduction automatique à chaque vente, vente refusée en cas de rupture.</div>
            </div>
            <Switch checked={track} onCheckedChange={setTrack} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1 col-span-2">
              <Label className="text-xs">Unité de vente</Label>
              <Input value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} placeholder="bouteille, canette, pièce…" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{baseUnit || "Unités"} par carton</Label>
              <Input type="number" min="1" step="1" value={perCarton} onChange={(e) => setPerCarton(e.target.value)} placeholder="ex. 12" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cartons par palette</Label>
              <Input type="number" min="1" step="1" value={perPallet} onChange={(e) => setPerPallet(e.target.value)} placeholder="ex. 24" />
            </div>
            <div className="space-y-1 col-span-2">
              <Label className="text-xs">Alerte stock bas (en {baseUnit || "unités"})</Label>
              <Input type="number" min="0" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </div>
          </div>
          {perCarton && perPallet && (
            <p className="text-xs text-muted-foreground">1 palette = {perPallet} cartons = {Number(perPallet) * Number(perCarton)} {baseUnit}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Inventaire / ajustement ───────────────────────────────────────────────────
function AdjustDialog({ row, onClose, onSaved }: { row: StockRow; onClose: () => void; onSaved: () => void }) {
  const [mode, setMode] = useState<"set" | "add" | "remove">("set");
  const [pallets, setPallets] = useState("");
  const [cartons, setCartons] = useState("");
  const [units, setUnits] = useState("");
  const [reason, setReason] = useState(row.last_movement_at ? "" : "Inventaire initial");
  const [isLoss, setIsLoss] = useState(false);
  const [saving, setSaving] = useState(false);

  const hasCarton = !!row.units_per_carton;
  const hasPallet = !!(row.units_per_carton && row.cartons_per_pallet);
  const qty = (Number(pallets) || 0) * (hasPallet ? row.units_per_carton! * row.cartons_per_pallet! : 0)
    + (Number(cartons) || 0) * (row.units_per_carton ?? 0)
    + (Number(units) || 0);
  const result = mode === "set" ? qty : mode === "add" ? row.stock_quantity + qty : row.stock_quantity - qty;

  const save = async () => {
    if (!reason.trim()) { toast.error("Motif requis"); return; }
    if (mode !== "set" && qty <= 0) { toast.error("Quantité requise"); return; }
    if (result < 0) { toast.error("Le stock ne peut pas devenir négatif"); return; }
    setSaving(true);
    try {
      await api.alimentation.stockAdjust({
        product_id: row.id, mode, reason: reason.trim(), is_loss: mode === "remove" && isLoss,
        pallets: Number(pallets) || 0, cartons: Number(cartons) || 0, units: Number(units) || 0,
      });
      toast.success("Stock mis à jour");
      onSaved();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Stock — {row.name}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary/50 p-1">
            {([["set", "Inventaire"], ["add", "Ajouter"], ["remove", "Retirer"]] as const).map(([v, l]) => (
              <button key={v} onClick={() => setMode(v)}
                className={cn("rounded-md py-1.5 text-sm font-medium", mode === v ? "bg-background shadow" : "text-muted-foreground")}>{l}</button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {mode === "set" ? "Saisissez la quantité réellement comptée : le stock est remplacé par ce chiffre." :
              mode === "add" ? "Ajout hors entrée fournisseur (retour, correction…)." : "Retrait hors vente (casse, péremption, consommation…)."}
          </p>
          <div className={cn("grid gap-3", hasPallet ? "grid-cols-3" : hasCarton ? "grid-cols-2" : "grid-cols-1")}>
            {hasPallet && (
              <div className="space-y-1"><Label className="text-xs">Palettes</Label>
                <Input type="number" min="0" step="1" value={pallets} onChange={(e) => setPallets(e.target.value)} /></div>
            )}
            {hasCarton && (
              <div className="space-y-1"><Label className="text-xs">Cartons</Label>
                <Input type="number" min="0" step="1" value={cartons} onChange={(e) => setCartons(e.target.value)} /></div>
            )}
            <div className="space-y-1"><Label className="text-xs">{row.base_unit}</Label>
              <Input type="number" min="0" step="any" value={units} onChange={(e) => setUnits(e.target.value)} /></div>
          </div>
          {mode === "remove" && (
            <label className="flex items-center gap-2 text-sm"><Switch checked={isLoss} onCheckedChange={setIsLoss} />Compter comme perte / casse</label>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Motif</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Inventaire du jour, casse…" />
          </div>
          <div className="rounded-lg border border-border p-3 text-sm flex justify-between">
            <span className="text-muted-foreground">Stock actuel {fmtQty(row.stock_quantity)} → après</span>
            <span className={cn("font-semibold tabular-nums", result < 0 && "text-red-600")}>{fmtQty(result)} {row.base_unit}</span>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button onClick={save} disabled={saving}><PackageCheck className="h-4 w-4 mr-1.5" />{saving ? "Enregistrement…" : "Valider"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Historique des mouvements ─────────────────────────────────────────────────
function HistoryDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const [mvts, setMvts] = useState<Movement[] | null>(null);
  useEffect(() => {
    api.alimentation.stockMovements({ product_id: row.id, limit: 200 })
      .then((d) => setMvts((d as Movement[]) ?? []))
      .catch((e) => { toast.error(e instanceof Error ? e.message : "Erreur"); setMvts([]); });
  }, [row.id]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Historique — {row.name}</DialogTitle></DialogHeader>
        {mvts === null ? <p className="text-sm text-muted-foreground">Chargement…</p> : mvts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun mouvement enregistré.</p>
        ) : (
          <div className="rounded-lg border border-border divide-y divide-border text-sm">
            {mvts.map((m) => (
              <div key={m.id} className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2 items-center">
                <div className="min-w-0">
                  <div className="font-medium">{MVT_LABEL[m.movement_type] ?? m.movement_type}{m.entry_code ? ` · ${m.entry_code}` : ""}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {new Date(m.created_at).toLocaleString("fr-FR")}{m.user_name ? ` · ${m.user_name}` : ""}{m.note ? ` · ${m.note}` : ""}
                  </div>
                </div>
                <span className={cn("tabular-nums font-semibold", m.quantity < 0 ? "text-red-600" : "text-emerald-600")}>
                  {m.quantity > 0 ? "+" : ""}{fmtQty(m.quantity)}
                </span>
                <span className="tabular-nums text-muted-foreground text-xs w-24 text-right">= {fmtQty(m.stock_after)} {m.base_unit}</span>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
