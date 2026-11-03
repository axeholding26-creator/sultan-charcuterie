import { createFileRoute } from "@tanstack/react-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Plus, Minus, Trash2, ShoppingCart, Settings2, BarChart3,
  Receipt, Zap, ChevronDown, ChevronRight, TrendingUp, TrendingDown,
  Wallet, Package, LayoutGrid, Truck, Archive, Search, X,
  ShoppingBag, Star, CalendarDays, CalendarClock, AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StockTab } from "@/components/alimentation/StockTab";
import { AppShell } from "@/components/AppShell";

export const Route = createFileRoute("/alimentation")({ component: AlimentationPage });

// ── Types ──────────────────────────────────────────────────────────────────────

type Category = { id: string; name: string; sort_order: number };
type Product  = { id: string; category_id: string | null; category_name: string | null; name: string; price: number; purchase_price: number; available: boolean; sold_by_weight: boolean; stock_quantity?: number; track_stock?: boolean; base_unit?: string };

type AlimEntryItem = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit: string;
  purchase_price_per_unit: number;
  line_total: number;
  expiry_date: string | null;
};

type AlimEntry = {
  id: string;
  entry_code: string;
  entry_date: string;
  supplier_id: string | null;
  supplier_name: string | null;
  status: 'active' | 'depleted' | 'expired';
  notes: string | null;
  total_cost: number;
  items: AlimEntryItem[];
  created_at: string;
};

type AlimEntryStats = {
  range: { from: string; to: string };
  entries: { count: number; total_cost: number; avg_cost: number; supplier_count: number };
  ca: number;
  gross_profit: number;
  gross_margin: number;
  top_products: { name: string; unit: string; total_qty: number; total_cost: number }[];
};

type StockProduct = { id: string; name: string; stock_quantity: number; available: boolean; category_name: string | null };

type Supplier = { id: string; name: string };
type CartItem = { _key: string; product_id: string; name: string; quantity: number; unit_price: number };

type AlimStats = {
  range: { from: string; to: string };
  sales: { tickets: number; ca: number; remises: number };
  charges: { total: number; by_category: Record<string, { total: number; nb: number }> };
  profit: number;
  margin: number;
  top_products: { name: string; qty: number; ca: number }[];
};

type AlimSale = {
  id: string;
  total: number;
  discount: number;
  payment_method: string;
  created_at: string;
  modified_count: number;
  flagged: boolean;
  flag_reason: string | null;
  items: { name: string; quantity: number; unit_price: number; subtotal: number }[];
};

type Expense = {
  id: string;
  category: string;
  description: string;
  amount: number;
  frequency: string;
  date_recorded: string;
  due_date: string | null;
  status: string;
  provider: string | null;
  notes: string | null;
};

// ── Constants ──────────────────────────────────────────────────────────────────

const PAY_OPTIONS = [
  { v: "cash",         l: "Espèces" },
  { v: "mtn_momo",     l: "MTN MoMo" },
  { v: "orange_money", l: "Orange Money" },
  { v: "card",         l: "Carte" },
  { v: "transfer",     l: "Virement" },
];

const PAY_LABELS: Record<string, string> = {
  cash: "Espèces", mtn_momo: "MTN MoMo", orange_money: "Orange Money", card: "Carte", transfer: "Virement",
};

const PERIODS = [
  { v: "today", l: "Aujourd'hui" },
  { v: "week",  l: "7 jours" },
  { v: "month", l: "30 jours" },
  { v: "year",  l: "1 an" },
];

const EXP_CATS = [
  { v: "internet",  l: "Internet",    icon: "🌐" },
  { v: "paper",     l: "Papeterie",   icon: "📄" },
  { v: "resources", l: "Ressources",  icon: "🔧" },
  { v: "equipment", l: "Équipement",  icon: "💡" },
  { v: "other",     l: "Autre",       icon: "📦" },
];

const EXP_FREQS = [
  { v: "once",    l: "Ponctuelle" },
  { v: "daily",   l: "Quotidienne" },
  { v: "weekly",  l: "Hebdomadaire" },
  { v: "monthly", l: "Mensuelle" },
  { v: "yearly",  l: "Annuelle" },
];

const EXP_STATUSES = [
  { v: "pending", l: "En attente" },
  { v: "paid",    l: "Payée" },
  { v: "overdue", l: "En retard" },
];

const STATUS_CLS: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-700",
  paid:    "bg-green-50 text-green-700 border-green-300 dark:bg-green-950/30 dark:text-green-400 dark:border-green-700",
  overdue: "bg-red-50 text-red-700 border-red-300 dark:bg-red-950/30 dark:text-red-400 dark:border-red-700",
};

function catIcon(v: string) { return EXP_CATS.find(c => c.v === v)?.icon ?? "📦"; }
function catLabel(v: string) { return EXP_CATS.find(c => c.v === v)?.l ?? v; }
function freqLabel(v: string) { return EXP_FREQS.find(f => f.v === v)?.l ?? v; }

function periodFrom(p: string): string {
  const now = new Date();
  if (p === "today") return `${now.toISOString().slice(0, 10)}T00:00:00`;
  if (p === "week")  return new Date(now.getTime() - 7 * 86400000).toISOString();
  if (p === "year")  { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); return d.toISOString(); }
  return new Date(now.getTime() - 30 * 86400000).toISOString();
}

// ── PeriodBar ──────────────────────────────────────────────────────────────────

function PeriodBar({ period, onChange }: { period: string; onChange: (p: string) => void }) {
  return (
    <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg w-fit">
      {PERIODS.map(p => (
        <button
          key={p.v}
          onClick={() => onChange(p.v)}
          className={cn(
            "px-3 py-1.5 text-sm font-medium rounded-md transition-all",
            period === p.v
              ? "bg-background shadow text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >{p.l}</button>
      ))}
    </div>
  );
}

// ── PeriodPicker (avec plage personnalisée) ────────────────────────────────────

type PeriodConfig = { period: string; from: string; to: string };

function periodParams(cfg: PeriodConfig): Record<string, string> {
  if (cfg.period === "custom") return { period: "custom", from: cfg.from, to: cfg.to };
  if (cfg.period === "all") return { period: "custom", from: "2020-01-01T00:00:00", to: new Date().toISOString() };
  return { period: cfg.period };
}

const ALL_PERIODS = [
  { v: "today",  l: "Auj." },
  { v: "week",   l: "7 j" },
  { v: "month",  l: "30 j" },
  { v: "year",   l: "1 an" },
  { v: "all",    l: "Tout" },
  { v: "custom", l: "Personnalisé" },
];

function PeriodPicker({ value, onChange }: { value: PeriodConfig; onChange: (v: PeriodConfig) => void }) {
  const todayStr    = new Date().toISOString().slice(0, 10);
  const monthAgoStr = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const handlePeriod = (p: string) =>
    onChange(p === "custom"
      ? { period: "custom", from: monthAgoStr, to: todayStr }
      : { period: p, from: "", to: "" });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg w-fit">
        {ALL_PERIODS.map(p => (
          <button
            key={p.v}
            onClick={() => handlePeriod(p.v)}
            className={cn(
              "px-2.5 py-1.5 text-sm font-medium rounded-md transition-all",
              value.period === p.v ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >{p.l}</button>
        ))}
      </div>
      {value.period === "custom" && (
        <div className="flex items-center gap-1.5">
          <input
            type="date" value={value.from} max={value.to || todayStr}
            onChange={e => onChange({ ...value, from: e.target.value })}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <span className="text-muted-foreground text-xs">→</span>
          <input
            type="date" value={value.to} min={value.from} max={todayStr}
            onChange={e => onChange({ ...value, to: e.target.value })}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      )}
    </div>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

function AlimentationPage() {
  const { user } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager" || user?.role === "employee";
  const isAdmin   = user?.role === "admin" || user?.role === "manager";

  type Tab = "pos" | "dashboard" | "ventes" | "charges" | "entrees" | "stock" | "catalogue" | "rentabilite";
  const [tab, setTab] = useState<Tab>("pos");

  // Catalogue + POS shared state
  const [categories,   setCategories]   = useState<Category[]>([]);
  const [products,     setProducts]     = useState<Product[]>([]);
  const [activeCat,    setActiveCat]    = useState<string | null>(null);
  const [cart,         setCart]         = useState<CartItem[]>([]);
  const [cartOpen,     setCartOpen]     = useState(false);
  const [payment,      setPayment]      = useState("cash");
  const [weightDialog, setWeightDialog] = useState<Product | null>(null);
  const [gramsInput,   setGramsInput]   = useState("");
  const [submitting,   setSubmitting]   = useState(false);
  const [saleDate,     setSaleDate]     = useState("");
  const alimYesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const getAlimSaleDateISO = () => saleDate ? `${saleDate}T11:00:00.000Z` : undefined;
  const [editingCat,   setEditingCat]   = useState<Category | null | "new">(null);
  const [catName,      setCatName]      = useState("");
  const [editingProd,  setEditingProd]  = useState<Product | null | "new">(null);
  const [prodForm,     setProdForm]     = useState({ name: "", price: "", purchase_price: "", category_id: "none", available: true, sold_by_weight: false });

  const loadData = async () => {
    try {
      const [cats, prods] = await Promise.all([
        api.alimentation.categories() as Promise<Category[]>,
        api.alimentation.products()   as Promise<Product[]>,
      ]);
      setCategories(cats ?? []);
      setProducts(prods ?? []);
    } catch { toast.error("Erreur de chargement"); }
  };

  useEffect(() => { void loadData(); }, []);

  // ── POS ────────────────────────────────────────────────────────────────────

  const visibleProds = activeCat ? products.filter(p => p.category_id === activeCat) : products;
  const cartTotal    = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const cartCount    = cart.reduce((s, c) => s + (c.quantity < 1 ? 1 : Math.round(c.quantity)), 0);

  // Quantité restante vendable pour un produit suivi (stock − panier)
  const remainingStock = (p: Product) =>
    Number(p.stock_quantity ?? 0) - cart.filter(c => c.product_id === p.id).reduce((s, c) => s + c.quantity, 0);

  const addToCart = (p: Product) => {
    if (!p.available) return;
    if (p.track_stock && !p.sold_by_weight && remainingStock(p) < 1) {
      toast.error(`Stock épuisé pour « ${p.name} »`);
      return;
    }
    if (p.sold_by_weight) {
      setGramsInput("");
      setWeightDialog(p);
      return;
    }
    setCart(prev => {
      const idx = prev.findIndex(c => c.product_id === p.id);
      if (idx >= 0) {
        const n = [...prev]; n[idx] = { ...n[idx], quantity: n[idx].quantity + 1 }; return n;
      }
      return [...prev, { _key: p.id, product_id: p.id, name: p.name, quantity: 1, unit_price: Number(p.price) }];
    });
  };

  const confirmWeight = () => {
    const grams = Number(gramsInput);
    if (!weightDialog || !grams || grams <= 0) return;
    const kgQty = grams / 1000;
    if (weightDialog.track_stock && remainingStock(weightDialog) < kgQty) {
      toast.error(`Stock insuffisant pour « ${weightDialog.name} » (${remainingStock(weightDialog).toFixed(3)} kg)`);
      return;
    }
    const key = `${weightDialog.id}_${Date.now()}`;
    setCart(prev => [...prev, {
      _key: key,
      product_id: weightDialog.id,
      name: `${weightDialog.name} ${grams}g`,
      quantity: kgQty,
      unit_price: Number(weightDialog.price),
    }]);
    setWeightDialog(null);
  };

  const updateQty = (key: string, delta: number) => {
    const line = cart.find(c => c._key === key);
    const prod = line && products.find(p => p.id === line.product_id);
    if (delta > 0 && prod?.track_stock && remainingStock(prod) < delta) {
      toast.error(`Stock épuisé pour « ${prod.name} »`);
      return;
    }
    setCart(prev =>
      prev.map(c => c._key === key ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c)
          .filter(c => c.quantity > 0),
    );
  };

  const checkout = async () => {
    if (!cart.length) { toast.error("Panier vide"); return; }
    setSubmitting(true);
    try {
      await api.alimentation.checkout({
        items: cart.map(c => {
          const catalogueName = products.find(p => p.id === c.product_id)?.name ?? c.name;
          return { product_id: c.product_id, name: catalogueName, quantity: c.quantity, unit_price: c.unit_price };
        }),
        payment_method: payment,
        ...(getAlimSaleDateISO() ? { sale_date: getAlimSaleDateISO() } : {}),
      });
      toast.success("Vente enregistrée !");
      setCart([]); setCartOpen(false); setPayment("cash");
      void loadData(); // stock à jour
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  // ── Catalogue ──────────────────────────────────────────────────────────────

  const saveCat = async () => {
    if (!catName.trim()) return;
    try {
      if (editingCat === "new") await api.alimentation.createCategory({ name: catName.trim() });
      else if (editingCat)      await api.alimentation.updateCategory(editingCat.id, { name: catName.trim() });
      toast.success("Catégorie enregistrée"); setEditingCat(null); void loadData();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const deleteCat = async (id: string) => {
    if (!confirm("Supprimer cette catégorie ?")) return;
    try { await api.alimentation.deleteCategory(id); toast.success("Supprimée"); void loadData(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const saveProd = async () => {
    if (!prodForm.name.trim() || prodForm.price === "") return;
    const body = {
      name: prodForm.name.trim(),
      price: parseFloat(prodForm.price),
      purchase_price: parseFloat(prodForm.purchase_price) || 0,
      category_id: prodForm.category_id === "none" ? null : prodForm.category_id || null,
      available: prodForm.available,
      sold_by_weight: prodForm.sold_by_weight,
    };
    try {
      if (editingProd === "new") await api.alimentation.createProduct(body);
      else if (editingProd)      await api.alimentation.updateProduct(editingProd.id, body);
      toast.success("Produit enregistré"); setEditingProd(null); void loadData();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const deleteProd = async (id: string) => {
    if (!confirm("Supprimer ce produit ?")) return;
    try { await api.alimentation.deleteProduct(id); toast.success("Supprimé"); void loadData(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const toggleAvail = async (p: Product) => {
    try { await api.alimentation.updateProduct(p.id, { available: !p.available }); void loadData(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  // ── Tab definitions ────────────────────────────────────────────────────────

  const TABS: { v: Tab; l: string; icon: React.ReactNode }[] = [
    { v: "pos",         l: "Caisse",          icon: <ShoppingCart className="h-3.5 w-3.5" /> },
    { v: "dashboard",   l: "Tableau de bord", icon: <BarChart3     className="h-3.5 w-3.5" /> },
    { v: "entrees",     l: "Entrées",         icon: <Truck         className="h-3.5 w-3.5" /> },
    { v: "stock",       l: "Stock",           icon: <Archive       className="h-3.5 w-3.5" /> },
    { v: "ventes",      l: "Ventes",          icon: <Receipt       className="h-3.5 w-3.5" /> },
    { v: "charges",     l: "Charges",         icon: <Zap           className="h-3.5 w-3.5" /> },
    { v: "rentabilite", l: "Rentabilité",     icon: <TrendingUp    className="h-3.5 w-3.5" /> },
    ...(canManage ? [{ v: "catalogue" as Tab, l: "Catalogue", icon: <Settings2 className="h-3.5 w-3.5" /> }] : []),
  ];

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <AppShell
      title="Alimentation"
      subtitle="Épicerie · Boissons · Snacks"
      actions={
        cartCount > 0 ? (
          <button
            onClick={() => { setCartOpen(true); void loadData(); }}
            className="flex items-center gap-2 rounded-lg bg-green-600 hover:bg-green-700 text-white px-4 py-2 text-sm font-semibold transition-colors shadow-sm"
          >
            <ShoppingCart className="h-4 w-4" />
            {cartCount} art. — {formatXAF(cartTotal)}
          </button>
        ) : undefined
      }
    >
      {/* ── Tab bar ── */}
      <div className="flex gap-1 p-1 bg-secondary/50 rounded-xl w-fit mb-6 flex-wrap">
        {TABS.map(t => (
          <button
            key={t.v}
            onClick={() => setTab(t.v)}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg transition-all",
              tab === t.v
                ? "bg-background shadow text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.icon}{t.l}
          </button>
        ))}
      </div>

      {/* ══ POS ══ */}
      {tab === "pos" && (
        <div>
          {/* Category pills */}
          <div className="flex gap-2 overflow-x-auto pb-2 mb-5 scrollbar-none">
            <button
              onClick={() => setActiveCat(null)}
              className={cn(
                "px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap border transition-colors shrink-0",
                activeCat === null
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >Tous</button>
            {categories.map(c => (
              <button
                key={c.id}
                onClick={() => setActiveCat(c.id)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap border transition-colors shrink-0",
                  activeCat === c.id
                    ? "bg-primary text-primary-foreground border-primary"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >{c.name}</button>
            ))}
          </div>

          {visibleProds.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
              <LayoutGrid className="h-12 w-12 mb-3 opacity-25" />
              <p className="text-sm">Aucun produit dans cette catégorie</p>
              {canManage && (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setTab("catalogue")}>
                  Gérer le catalogue
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleProds.map(p => {
                const inCart = !p.sold_by_weight ? cart.find(c => c.product_id === p.id) : null;
                const totalWeightKg = p.sold_by_weight
                  ? cart.filter(c => c.product_id === p.id).reduce((s, c) => s + c.quantity, 0)
                  : 0;
                const hasInCart = inCart || totalWeightKg > 0;
                const badgeLabel = p.sold_by_weight && totalWeightKg > 0
                  ? (totalWeightKg < 1 ? `${Math.round(totalWeightKg * 1000)}g` : `${(totalWeightKg).toFixed(1)}kg`)
                  : inCart ? String(inCart.quantity) : null;
                return (
                  <button
                    key={p.id}
                    onClick={() => addToCart(p)}
                    disabled={!p.available}
                    className={cn(
                      "relative flex flex-col items-center rounded-xl border p-3 text-center transition-all",
                      p.available
                        ? "border-border hover:border-primary hover:shadow-md cursor-pointer active:scale-95"
                        : "opacity-40 cursor-not-allowed border-border",
                      hasInCart ? "border-primary ring-1 ring-primary/30 bg-primary/5" : "bg-card",
                    )}
                  >
                    <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center mb-2 text-xl">
                      {p.sold_by_weight ? "⚖️" : "🛒"}
                    </div>
                    <div className="text-sm font-semibold leading-tight mb-0.5">{p.name}</div>
                    <div className="text-[11px] text-muted-foreground mb-2">{p.category_name ?? "—"}</div>
                    <div className="font-bold text-primary text-sm">
                      {formatXAF(p.price)}{p.sold_by_weight ? "/kg" : ""}
                    </div>
                    {p.track_stock && (
                      <div className={cn("text-[11px] mt-1 tabular-nums", Number(p.stock_quantity ?? 0) <= 0 ? "text-red-600 font-semibold" : "text-muted-foreground")}>
                        {Number(p.stock_quantity ?? 0) <= 0 ? "Rupture de stock" : `Stock : ${Number(p.stock_quantity).toLocaleString("fr-FR")} ${p.base_unit ?? ""}`}
                      </div>
                    )}
                    {badgeLabel && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">
                        {badgeLabel}
                      </span>
                    )}
                    {!p.available && (
                      <div className="absolute inset-0 rounded-xl bg-background/60 flex items-center justify-center text-xs text-muted-foreground">
                        Indisponible
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══ Dialogue pesée ══ */}
      {weightDialog && (
        <Dialog open onOpenChange={() => setWeightDialog(null)}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle>⚖️ Peser — {weightDialog.name}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-1">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Poids (grammes)</Label>
                <Input
                  type="number" min="1" step="1"
                  value={gramsInput}
                  onChange={e => setGramsInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && confirmWeight()}
                  placeholder="ex: 500"
                  autoFocus
                  className="text-lg font-semibold text-center"
                />
              </div>
              {gramsInput && Number(gramsInput) > 0 && (
                <div className="rounded-lg bg-primary/5 border border-primary/20 px-4 py-3 text-center">
                  <div className="text-xs text-muted-foreground mb-0.5">Prix pour {gramsInput} g</div>
                  <div className="text-2xl font-extrabold text-primary tabular-nums">
                    {formatXAF(Math.round(Number(gramsInput) / 1000 * weightDialog.price))}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">({formatXAF(weightDialog.price)}/kg)</div>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setWeightDialog(null)}>Annuler</Button>
              <Button onClick={confirmWeight} disabled={!gramsInput || Number(gramsInput) <= 0}>
                Ajouter au panier
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ══ Dashboard ══ */}
      {tab === "dashboard" && <DashboardTab />}

      {/* ══ Entrées ══ */}
      {tab === "entrees" && <EntreesTab products={products} isAdmin={isAdmin} />}
      {tab === "stock" && <StockTab canAdjust={isAdmin} />}

      {/* ══ Ventes ══ */}
      {tab === "ventes" && <VentesTab isAdmin={isAdmin} />}

      {/* ══ Charges ══ */}
      {tab === "charges" && <ChargesTab isAdmin={isAdmin} />}

      {/* ══ Rentabilité par produit ══ */}
      {tab === "rentabilite" && <RentabiliteTab />}

      {/* ══ Catalogue ══ */}
      {tab === "catalogue" && canManage && (
        <div className="space-y-8">
          {/* Categories */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Catégories</h3>
              <Button size="sm" onClick={() => { setCatName(""); setEditingCat("new"); }}>
                <Plus className="h-4 w-4 mr-1" />Ajouter
              </Button>
            </div>
            <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
              {categories.map(c => (
                <div key={c.id} className="flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors">
                  <span className="text-sm font-medium">{c.name}</span>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setCatName(c.name); setEditingCat(c); }}>Modifier</Button>
                    <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => deleteCat(c.id)}>Suppr.</Button>
                  </div>
                </div>
              ))}
              {categories.length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  Aucune catégorie — ajoutez-en une pour commencer
                </div>
              )}
            </div>
          </section>

          {/* Products */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold">Produits ({products.length})</h3>
              <Button size="sm" onClick={() => { setProdForm({ name: "", price: "", purchase_price: "", category_id: "none", available: true, sold_by_weight: false }); setEditingProd("new"); }}>
                <Plus className="h-4 w-4 mr-1" />Ajouter
              </Button>
            </div>
            <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
              {products.map(p => (
                <div key={p.id} className={cn("flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors", !p.available && "opacity-50")}>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">
                      {p.sold_by_weight && <span className="mr-1">⚖️</span>}{p.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {p.category_name ?? "Sans catégorie"} · Vente: {formatXAF(p.price)}{p.sold_by_weight ? "/kg" : ""}
                      {p.purchase_price > 0 && <> · Achat: {formatXAF(p.purchase_price)}{p.sold_by_weight ? "/kg" : ""}</>}
                    </div>
                  </div>
                  <button
                    onClick={() => toggleAvail(p)}
                    className={cn(
                      "text-xs px-2.5 py-0.5 rounded-full border font-medium transition-colors shrink-0",
                      p.available
                        ? "bg-green-500/10 text-green-700 border-green-400/40 hover:bg-green-500/20"
                        : "bg-secondary text-muted-foreground border-border hover:bg-muted",
                    )}
                  >{p.available ? "Dispo" : "Indispo"}</button>
                  <Button variant="ghost" size="sm" onClick={() => {
                    setProdForm({ name: p.name, price: String(p.price), purchase_price: String(p.purchase_price ?? 0), category_id: p.category_id ?? "none", available: p.available, sold_by_weight: p.sold_by_weight ?? false });
                    setEditingProd(p);
                  }}>Modifier</Button>
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => deleteProd(p.id)}>Suppr.</Button>
                </div>
              ))}
              {products.length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">Aucun produit enregistré</div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ── Cart Sheet ── */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="right" className="flex flex-col w-80 sm:w-96">
          <SheetHeader>
            <SheetTitle>Panier ({cartCount} article{cartCount > 1 ? "s" : ""})</SheetTitle>
          </SheetHeader>
          <div className="mt-4 flex-1 overflow-y-auto space-y-3">
            {cart.map(item => {
              const isWeight = !Number.isInteger(item.quantity) || item.quantity < 1;
              const weightGrams = Math.round(item.quantity * 1000);
              // Décompte du stock : disponible → restant après cette vente.
              // Produits non suivis : affiché à titre indicatif (gris), sans blocage.
              const prod = products.find(p => p.id === item.product_id);
              const tracked = !!prod?.track_stock;
              const available = Number(prod?.stock_quantity ?? 0);
              const remaining = prod ? remainingStock(prod) : 0;
              const fmtStock = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
              return (
                <div key={item._key} className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{item.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatXAF(item.unit_price)} / {isWeight ? "kg" : "u"}
                    </div>
                    {prod && (
                      <div className={cn("text-[11px] tabular-nums font-medium",
                        !tracked ? "text-muted-foreground"
                          : remaining < 0 ? "text-red-600" : remaining === 0 ? "text-amber-600" : "text-emerald-600")}>
                        Stock {fmtStock(available)} → reste {fmtStock(Math.max(0, remaining))} {prod.base_unit ?? ""}
                        {tracked ? (remaining < 0 ? " · insuffisant" : "") : " · non suivi"}
                      </div>
                    )}
                  </div>
                  {isWeight ? (
                    <span className="text-sm font-semibold text-muted-foreground tabular-nums">
                      {weightGrams >= 1000 ? `${(weightGrams/1000).toFixed(3).replace(/\.?0+$/, '')} kg` : `${weightGrams} g`}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button onClick={() => updateQty(item._key, -1)} className="w-7 h-7 rounded-full border border-border flex items-center justify-center hover:bg-muted transition-colors">
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold tabular-nums">{item.quantity}</span>
                      <button onClick={() => updateQty(item._key, 1)} disabled={tracked && remaining < 1} className="w-7 h-7 rounded-full border border-border flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                  <div className="text-sm font-semibold tabular-nums w-20 text-right">{formatXAF(item.quantity * item.unit_price)}</div>
                  <button onClick={() => updateQty(item._key, -item.quantity)} className="text-destructive hover:text-destructive/80 transition-colors">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
            {cart.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">Panier vide</p>}
          </div>
          {cart.length > 0 && (
            <div className="border-t border-border pt-4 space-y-3 mt-2">
              <div className="flex justify-between items-baseline font-bold text-lg">
                <span>Total</span>
                <span className="text-primary tabular-nums">{formatXAF(cartTotal)}</span>
              </div>
              <div>
                <Label className="text-xs mb-1.5 block">Mode de paiement</Label>
                <Select value={payment} onValueChange={setPayment}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAY_OPTIONS.map(o => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {/* Mode saisie différée */}
              <div>
                {saleDate ? (
                  <div className="flex items-center gap-2 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 mb-2">
                    <Zap className="h-4 w-4 text-amber-500 flex-shrink-0 animate-pulse" />
                    <input
                      type="date"
                      value={saleDate}
                      max={alimYesterday}
                      onChange={(e) => setSaleDate(e.target.value)}
                      className="flex-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 px-2 py-1 text-sm font-medium text-amber-900 dark:text-amber-200 focus:outline-none"
                    />
                    <button onClick={() => setSaleDate("")} className="text-amber-500 hover:text-amber-700 text-xs shrink-0">✕</button>
                  </div>
                ) : (
                  <Button variant="outline" size="sm" className="w-full text-amber-700 border-amber-300 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40 mb-2" onClick={() => setSaleDate(alimYesterday)}>
                    <CalendarClock className="h-4 w-4 mr-2" />
                    Saisie différée (coupure électricité)
                  </Button>
                )}
              </div>
              <Button className="w-full" size="lg" onClick={checkout} disabled={submitting}>
                {submitting ? "Enregistrement…" : saleDate ? `Encaisser — ${saleDate}` : "Encaisser"}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => { setCart([]); setCartOpen(false); }}>
                Vider le panier
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* ── Category Dialog ── */}
      <Dialog open={!!editingCat} onOpenChange={o => !o && setEditingCat(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCat === "new" ? "Nouvelle catégorie" : "Modifier la catégorie"}</DialogTitle>
          </DialogHeader>
          <div>
            <Label>Nom</Label>
            <Input value={catName} onChange={e => setCatName(e.target.value)} placeholder="Pain & Viennoiseries"
              className="mt-1" onKeyDown={e => e.key === "Enter" && saveCat()} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingCat(null)}>Annuler</Button>
            <Button onClick={saveCat} disabled={!catName.trim()}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Product Dialog ── */}
      <Dialog open={!!editingProd} onOpenChange={o => !o && setEditingProd(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingProd === "new" ? "Nouveau produit" : "Modifier le produit"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nom</Label>
              <Input value={prodForm.name} onChange={e => setProdForm(f => ({ ...f, name: e.target.value }))} placeholder="Baguette" className="mt-1" />
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-amber-300/50 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-800/40 px-3 py-2.5">
              <input type="checkbox" id="prod-weight" checked={prodForm.sold_by_weight}
                onChange={e => setProdForm(f => ({ ...f, sold_by_weight: e.target.checked }))} className="h-4 w-4 rounded" />
              <div>
                <Label htmlFor="prod-weight" className="cursor-pointer">⚖️ Vendu au poids (prix/kg)</Label>
                <p className="text-xs text-muted-foreground">Le caissier saisit le poids en grammes lors de la vente</p>
              </div>
            </div>
            <div>
              <Label>{prodForm.sold_by_weight ? "Prix de vente (FCFA / kg)" : "Prix de vente (FCFA)"}</Label>
              <Input type="number" min="0" value={prodForm.price} onChange={e => setProdForm(f => ({ ...f, price: e.target.value }))} placeholder={prodForm.sold_by_weight ? "1000" : "500"} className="mt-1" />
              {prodForm.sold_by_weight && <p className="text-xs text-muted-foreground mt-1">Ex: 1000 = 1000 XAF/kg → 500g = 500 XAF</p>}
            </div>
            <div>
              <Label>{prodForm.sold_by_weight ? "Prix d'achat (FCFA / kg)" : "Prix d'achat (FCFA)"}</Label>
              <Input type="number" min="0" value={prodForm.purchase_price} onChange={e => setProdForm(f => ({ ...f, purchase_price: e.target.value }))} placeholder={prodForm.sold_by_weight ? "700" : "300"} className="mt-1" />
              <p className="text-xs text-muted-foreground mt-1">Utilisé pour calculer la rentabilité par produit</p>
            </div>
            <div>
              <Label>Catégorie</Label>
              <Select value={prodForm.category_id} onValueChange={v => setProdForm(f => ({ ...f, category_id: v }))}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Sans catégorie" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sans catégorie</SelectItem>
                  {categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="prod-avail" checked={prodForm.available}
                onChange={e => setProdForm(f => ({ ...f, available: e.target.checked }))} className="h-4 w-4 rounded" />
              <Label htmlFor="prod-avail">Disponible à la vente</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingProd(null)}>Annuler</Button>
            <Button onClick={saveProd} disabled={!prodForm.name.trim() || prodForm.price === ""}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

// ══ DashboardTab ══════════════════════════════════════════════════════════════

function DashboardTab() {
  const [periodCfg, setPeriodCfg] = useState<PeriodConfig>({ period: "month", from: "", to: "" });
  const [stats,  setStats]    = useState<AlimStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (periodCfg.period === "custom" && (periodCfg.from.length < 10 || periodCfg.to.length < 10)) return;
    setLoading(true);
    setStats(null);
    (api.alimentation.stats(periodParams(periodCfg)) as Promise<AlimStats>)
      .then(setStats)
      .catch(() => toast.error("Erreur chargement statistiques"))
      .finally(() => setLoading(false));
  }, [periodCfg]);

  const Skeleton = () => (
    <div className="space-y-6">
      <PeriodPicker value={periodCfg} onChange={setPeriodCfg} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i} className="p-5 animate-pulse">
            <div className="h-3 w-20 bg-muted rounded mb-3" />
            <div className="h-7 w-28 bg-muted rounded" />
          </Card>
        ))}
      </div>
    </div>
  );

  if (loading || !stats) return <Skeleton />;

  const { sales, charges, profit, margin, top_products } = stats;
  const profitOk = profit >= 0;
  const chargesEntries = Object.entries(charges.by_category);

  return (
    <div className="space-y-6">
      <PeriodPicker value={periodCfg} onChange={setPeriodCfg} />

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            <Wallet className="h-3.5 w-3.5" />CA
          </div>
          <div className="text-2xl font-bold tabular-nums">{formatXAF(sales.ca)}</div>
          <div className="text-xs text-muted-foreground mt-1">{sales.tickets} ticket{sales.tickets !== 1 ? "s" : ""}</div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            <Zap className="h-3.5 w-3.5" />Charges
          </div>
          <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{formatXAF(charges.total)}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {chargesEntries.length > 0
              ? `${chargesEntries.length} catégorie${chargesEntries.length > 1 ? "s" : ""}`
              : "Aucune charge"}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            {profitOk ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
            Résultat net
          </div>
          <div className={cn("text-2xl font-bold tabular-nums", profitOk ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
            {profitOk ? "+" : ""}{formatXAF(profit)}
          </div>
          <div className="text-xs text-muted-foreground mt-1">{profitOk ? "Bénéfice" : "Déficit"}</div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            <BarChart3 className="h-3.5 w-3.5" />Marge nette
          </div>
          <div className={cn("text-2xl font-bold tabular-nums", margin >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
            {margin.toFixed(1)}%
          </div>
          <div className="mt-2.5 h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className={cn("h-full rounded-full transition-all duration-500", margin >= 0 ? "bg-green-500" : "bg-red-500")}
              style={{ width: `${Math.min(100, Math.abs(margin))}%` }}
            />
          </div>
        </Card>
      </div>

      {/* Répartition CA */}
      {sales.ca > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3">Répartition du chiffre d'affaires</h3>
          <div className="h-5 rounded-full overflow-hidden flex gap-px">
            {charges.total > 0 && (
              <div
                className="h-full bg-amber-400 dark:bg-amber-500 transition-all duration-500"
                style={{ width: `${Math.min(100, (charges.total / sales.ca) * 100)}%` }}
              />
            )}
            {profit > 0 && (
              <div
                className="h-full bg-green-500 transition-all duration-500"
                style={{ width: `${(profit / sales.ca) * 100}%` }}
              />
            )}
            {profit < 0 && charges.total > sales.ca && (
              <div className="h-full bg-red-400 flex-1" />
            )}
          </div>
          <div className="flex flex-wrap gap-4 mt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 dark:bg-amber-500 shrink-0" />
              Charges ({sales.ca > 0 ? ((charges.total / sales.ca) * 100).toFixed(0) : 0}%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500 shrink-0" />
              Résultat ({margin.toFixed(0)}%)
            </span>
            {sales.remises > 0 && (
              <span className="flex items-center gap-1.5 ml-auto">
                Remises accordées : <strong className="text-foreground ml-1">{formatXAF(sales.remises)}</strong>
              </span>
            )}
          </div>
        </Card>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Top produits */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <Package className="h-4 w-4 text-primary" />Top produits
          </h3>
          {top_products.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Aucune vente sur cette période</p>
          ) : (
            <div className="space-y-3">
              {top_products.map((p, i) => {
                const pct = top_products[0]?.ca > 0 ? (p.ca / top_products[0].ca) * 100 : 0;
                return (
                  <div key={p.name}>
                    <div className="flex justify-between items-baseline text-sm mb-1">
                      <span className="font-medium flex items-center gap-1.5">
                        <span className="text-xs text-muted-foreground w-4 tabular-nums">{i + 1}.</span>
                        {p.name}
                      </span>
                      <span className="text-muted-foreground tabular-nums text-xs">{formatXAF(p.ca)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-primary/60 transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">{Number(p.qty).toFixed(0)} unité{Number(p.qty) > 1 ? "s" : ""} vendues</div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Charges par catégorie */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <Zap className="h-4 w-4 text-amber-500" />Charges par catégorie
          </h3>
          {chargesEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Aucune charge sur cette période</p>
          ) : (
            <div className="divide-y divide-border">
              {chargesEntries.map(([cat, v]) => (
                <div key={cat} className="flex items-center justify-between py-2.5">
                  <span className="text-sm flex items-center gap-2">
                    <span className="text-base">{catIcon(cat)}</span>
                    {catLabel(cat)}
                    <span className="text-xs text-muted-foreground">({v.nb})</span>
                  </span>
                  <span className="font-semibold tabular-nums text-sm text-amber-600 dark:text-amber-400">{formatXAF(v.total)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2.5 font-bold text-sm">
                <span>Total charges</span>
                <span className="text-amber-700 dark:text-amber-400">{formatXAF(charges.total)}</span>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ══ VentesTab ════════════════════════════════════════════════════════════════

type EditItem = { name: string; quantity: string; unit_price: string };

function VentesTab({ isAdmin }: { isAdmin: boolean }) {
  const [periodCfg,   setPeriodCfg]   = useState<PeriodConfig>({ period: "week", from: "", to: "" });
  const [sales,       setSales]       = useState<AlimSale[]>([]);
  const [meta,        setMeta]        = useState({ total: 0, pages: 1 });
  const [page,        setPage]        = useState(1);
  const [loading,     setLoading]     = useState(false);
  const [expanded,    setExpanded]    = useState<string | null>(null);

  // Edit state
  const [editSale,    setEditSale]    = useState<AlimSale | null>(null);
  const [editReason,  setEditReason]  = useState("");
  const [editItems,   setEditItems]   = useState<EditItem[]>([]);
  const [editPayment, setEditPayment] = useState("cash");
  const [editDiscount,setEditDiscount]= useState("0");
  const [editSaving,  setEditSaving]  = useState(false);

  // Delete state
  const [deleteId,    setDeleteId]    = useState<string | null>(null);
  const [deleting,    setDeleting]    = useState(false);

  const load = async (p: number, cfg: PeriodConfig) => {
    if (cfg.period === "custom" && (cfg.from.length < 10 || cfg.to.length < 10)) return;
    setLoading(true);
    try {
      const from = cfg.period === "custom" ? cfg.from + "T00:00:00" : periodFrom(cfg.period);
      const to   = cfg.period === "custom" ? cfg.to   + "T23:59:59" : undefined;
      const res = await api.alimentation.ventes({ from, ...(to ? { to } : {}), page: p, limit: 30 }) as {
        data: AlimSale[];
        meta: { total: number; pages: number };
      };
      setSales(res.data ?? []);
      setMeta({ total: res.meta?.total ?? 0, pages: res.meta?.pages ?? 1 });
      setPage(p);
    } catch { toast.error("Erreur chargement ventes"); }
    setLoading(false);
  };

  useEffect(() => { void load(1, periodCfg); }, [periodCfg]);

  const ca      = sales.reduce((s, v) => s + Number(v.total), 0);
  const avgCart = sales.length > 0 && ca > 0 ? ca / sales.length : 0;

  const openEdit = (s: AlimSale, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditSale(s);
    setEditReason("");
    setEditPayment(s.payment_method);
    setEditDiscount(String(s.discount ?? 0));
    setEditItems(s.items.map(i => ({
      name: i.name,
      quantity: String(i.quantity),
      unit_price: String(i.unit_price),
    })));
  };

  const editTotal = editItems.reduce((s, i) => s + (parseFloat(i.quantity) || 0) * (parseFloat(i.unit_price) || 0), 0)
    - (parseFloat(editDiscount) || 0);

  const saveEdit = async () => {
    if (!editSale) return;
    if (!editReason.trim()) { toast.error("Motif de modification requis"); return; }
    const validItems = editItems.filter(i => i.name.trim() && parseFloat(i.quantity) > 0);
    if (!validItems.length) { toast.error("Au moins un article valide requis"); return; }

    setEditSaving(true);
    try {
      await api.sales.update(editSale.id, {
        reason: editReason.trim(),
        items: validItems.map(i => ({
          product_id: null,
          product_name: i.name.trim(),
          quantity: parseFloat(i.quantity),
          unit_price: parseFloat(i.unit_price) || 0,
        })),
        discount: parseFloat(editDiscount) || 0,
        payment_method: editPayment,
      });
      toast.success("Vente modifiée avec succès");
      setEditSale(null);
      void load(page, periodCfg);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur de modification"); }
    setEditSaving(false);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await api.sales.delete(deleteId);
      toast.success("Ticket supprimé");
      setDeleteId(null);
      void load(1, periodCfg);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur suppression"); }
    setDeleting(false);
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <PeriodPicker value={periodCfg} onChange={cfg => { setPeriodCfg(cfg); setExpanded(null); }} />
        {!loading && (
          <div className="ml-auto flex items-center gap-4 text-sm">
            <span className="text-muted-foreground">
              <strong className="text-foreground tabular-nums">{meta.total}</strong> ticket{meta.total !== 1 ? "s" : ""}
            </span>
            <span className="text-muted-foreground">
              CA affiché : <strong className="text-foreground tabular-nums">{formatXAF(ca)}</strong>
            </span>
            {avgCart > 0 && (
              <span className="text-muted-foreground hidden sm:inline">
                Panier moy. : <strong className="text-foreground tabular-nums">{formatXAF(avgCart)}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : sales.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Receipt className="h-10 w-10 mx-auto mb-3 opacity-25" />
          <p className="text-sm">Aucune vente sur cette période</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden divide-y divide-border">
          {sales.map(s => {
            const isOpen = expanded === s.id;
            return (
              <div key={s.id}>
                <div className={cn("flex items-center gap-2 px-3 py-3 transition-colors",
                  s.flagged ? "bg-red-50/50 dark:bg-red-950/10" : "hover:bg-muted/30")}>
                  <button
                    className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setExpanded(isOpen ? null : s.id)}
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>

                  <button className="flex-1 min-w-0 text-left" onClick={() => setExpanded(isOpen ? null : s.id)}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold bg-muted px-1.5 py-0.5 rounded">
                        #{s.id.slice(-6).toUpperCase()}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(s.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                      </span>
                      {s.modified_count > 0 && (
                        <span className="text-[10px] font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-700">
                          Modifié ×{s.modified_count}
                        </span>
                      )}
                      {s.flagged && (
                        <span className="text-[10px] font-semibold bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-1.5 py-0.5 rounded border border-red-200 dark:border-red-700">
                          Signalé
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {s.items.length} art. · {PAY_LABELS[s.payment_method] ?? s.payment_method}
                    </div>
                  </button>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold tabular-nums">{formatXAF(Number(s.total))}</div>
                    {s.discount > 0 && (
                      <div className="text-[10px] text-muted-foreground">-{formatXAF(s.discount)}</div>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="flex gap-1 shrink-0 ml-1">
                      <button
                        onClick={e => openEdit(s, e)}
                        className="text-xs px-2 py-1 rounded-md border border-border bg-background hover:bg-muted transition-colors font-medium"
                        title="Modifier ce ticket"
                      >Modifier</button>
                      <button
                        onClick={e => { e.stopPropagation(); setDeleteId(s.id); }}
                        className="text-xs px-2 py-1 rounded-md border border-destructive/30 text-destructive hover:bg-destructive/10 transition-colors"
                        title="Supprimer ce ticket"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isOpen && (
                  <div className="bg-muted/20 border-t border-border/60 px-10 py-3 space-y-1.5">
                    {s.flagged && s.flag_reason && (
                      <div className="text-xs text-red-600 dark:text-red-400 mb-2 flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Motif signalement : {s.flag_reason}
                      </div>
                    )}
                    {s.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-sm">
                        <span className="text-muted-foreground">{Number(item.quantity).toFixed(0)}× {item.name}</span>
                        <span className="tabular-nums font-medium">{formatXAF(item.subtotal)}</span>
                      </div>
                    ))}
                    {s.discount > 0 && (
                      <div className="flex justify-between text-xs text-muted-foreground border-t border-border/40 pt-1.5">
                        <span>Remise</span>
                        <span className="tabular-nums">-{formatXAF(s.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold border-t border-border/40 pt-1.5">
                      <span>Total net</span>
                      <span className="tabular-nums">{formatXAF(Number(s.total))}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {meta.pages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => load(page - 1, periodCfg)}>← Préc.</Button>
          <span className="text-sm text-muted-foreground tabular-nums">Page {page} / {meta.pages}</span>
          <Button variant="outline" size="sm" disabled={page >= meta.pages || loading} onClick={() => load(page + 1, periodCfg)}>Suiv. →</Button>
        </div>
      )}

      {/* ── Edit Dialog ── */}
      <Dialog open={!!editSale} onOpenChange={o => !o && setEditSale(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-green-600" />
              Modifier le ticket #{editSale?.id.slice(-6).toUpperCase()}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Reason — required */}
            <div>
              <Label>Motif de modification <span className="text-red-500">*</span></Label>
              <Input
                value={editReason}
                onChange={e => setEditReason(e.target.value)}
                placeholder="Ex : erreur de prix, article manquant…"
                className="mt-1"
              />
            </div>

            {/* Items */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Articles</Label>
              {editItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-5">
                    <Input
                      value={item.name}
                      onChange={e => setEditItems(prev => prev.map((it, i) => i === idx ? { ...it, name: e.target.value } : it))}
                      placeholder="Nom" className="h-8 text-sm"
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number" min="0" step="1" value={item.quantity}
                      onChange={e => setEditItems(prev => prev.map((it, i) => i === idx ? { ...it, quantity: e.target.value } : it))}
                      placeholder="Qté" className="h-8 text-sm"
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      type="number" min="0" value={item.unit_price}
                      onChange={e => setEditItems(prev => prev.map((it, i) => i === idx ? { ...it, unit_price: e.target.value } : it))}
                      placeholder="Prix" className="h-8 text-sm"
                    />
                  </div>
                  <div className="col-span-1 text-right">
                    {editItems.length > 1 && (
                      <button onClick={() => setEditItems(prev => prev.filter((_, i) => i !== idx))}
                        className="text-destructive hover:text-destructive/70 transition-colors">
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setEditItems(prev => [...prev, { name: "", quantity: "1", unit_price: "0" }])}
                className="text-xs text-primary hover:underline flex items-center gap-1 mt-1"
              >
                <Plus className="h-3 w-3" />Ajouter un article
              </button>
            </div>

            {/* Payment + discount */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Mode de paiement</Label>
                <Select value={editPayment} onValueChange={setEditPayment}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAY_OPTIONS.map(o => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Remise (FCFA)</Label>
                <Input type="number" min="0" value={editDiscount}
                  onChange={e => setEditDiscount(e.target.value)} className="mt-1" />
              </div>
            </div>

            {/* New total */}
            <div className="flex items-center justify-between pt-2 border-t border-border font-bold">
              <span>Nouveau total</span>
              <span className={cn("text-lg tabular-nums", editTotal >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600")}>
                {formatXAF(Math.max(0, editTotal))}
              </span>
            </div>
            {editSale && (
              <div className="text-xs text-muted-foreground text-right">
                Ancien total : {formatXAF(Number(editSale.total))} → différence :
                <span className={cn("ml-1 font-semibold", editTotal - editSale.total > 0 ? "text-amber-600" : "text-green-600")}>
                  {editTotal - editSale.total > 0 ? "+" : ""}{formatXAF(Math.round(editTotal - Number(editSale.total)))}
                </span>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditSale(null)}>Annuler</Button>
            <Button onClick={saveEdit} disabled={editSaving || !editReason.trim()}>
              {editSaving ? "Enregistrement…" : "Appliquer les modifications"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete Confirm ── */}
      <Dialog open={!!deleteId} onOpenChange={o => !o && setDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />Supprimer ce ticket ?
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cette action est irréversible. Le ticket et ses articles seront définitivement supprimés.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)} disabled={deleting}>Annuler</Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={deleting}>
              {deleting ? "Suppression…" : "Supprimer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ══ ChargesTab ════════════════════════════════════════════════════════════════

function ChargesTab({ isAdmin }: { isAdmin: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading,  setLoading]  = useState(false);
  const [open,     setOpen]     = useState(false);
  const [editing,  setEditing]  = useState<Expense | null>(null);
  const [saving,   setSaving]   = useState(false);
  const FORM_INIT = {
    category: "other", description: "", amount: "", frequency: "once",
    date_recorded: today, due_date: "", status: "pending", provider: "", notes: "",
  };
  const [form, setForm] = useState(FORM_INIT);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.operatingExpenses.list({ module: "alimentation", limit: 200 }) as { data: Expense[] };
      setExpenses(res.data ?? []);
    } catch { toast.error("Erreur chargement charges"); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const openNew = () => {
    setEditing(null); setForm(FORM_INIT); setOpen(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setForm({
      category: e.category, description: e.description, amount: String(e.amount),
      frequency: e.frequency, date_recorded: e.date_recorded, due_date: e.due_date ?? "",
      status: e.status, provider: e.provider ?? "", notes: e.notes ?? "",
    });
    setOpen(true);
  };

  const save = async () => {
    if (!form.description.trim() || !form.amount) return;
    setSaving(true);
    try {
      const body = {
        ...form, module: "alimentation",
        amount: parseFloat(form.amount),
        due_date: form.due_date || null,
        provider: form.provider || null,
        notes: form.notes || null,
      };
      if (editing) await api.operatingExpenses.update(editing.id, body);
      else         await api.operatingExpenses.create(body);
      toast.success(editing ? "Charge mise à jour" : "Charge enregistrée");
      setOpen(false); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  const remove = async (id: string) => {
    if (!confirm("Supprimer cette charge ?")) return;
    try { await api.operatingExpenses.delete(id); toast.success("Supprimée"); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const changeStatus = async (id: string, status: string) => {
    try { await api.operatingExpenses.updateStatus(id, status); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const totalPaid    = expenses.filter(e => e.status === "paid").reduce((s, e) => s + Number(e.amount), 0);
  const totalPending = expenses.filter(e => e.status === "pending").reduce((s, e) => s + Number(e.amount), 0);
  const totalOverdue = expenses.filter(e => e.status === "overdue").reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-4 border-green-200 bg-green-50/50 dark:bg-green-950/20 dark:border-green-800">
          <div className="text-[11px] font-semibold text-green-700 dark:text-green-400 uppercase tracking-wide mb-1">Payées</div>
          <div className="text-xl font-bold text-green-700 dark:text-green-400 tabular-nums">{formatXAF(totalPaid)}</div>
          <div className="text-xs text-green-600/70 dark:text-green-500/70 mt-0.5">{expenses.filter(e => e.status === "paid").length} charge{expenses.filter(e => e.status === "paid").length !== 1 ? "s" : ""}</div>
        </Card>
        <Card className="p-4 border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-800">
          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide mb-1">En attente</div>
          <div className="text-xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">{formatXAF(totalPending)}</div>
          <div className="text-xs text-amber-600/70 dark:text-amber-500/70 mt-0.5">{expenses.filter(e => e.status === "pending").length} charge{expenses.filter(e => e.status === "pending").length !== 1 ? "s" : ""}</div>
        </Card>
        <Card className="p-4 border-red-200 bg-red-50/50 dark:bg-red-950/20 dark:border-red-800">
          <div className="text-[11px] font-semibold text-red-700 dark:text-red-400 uppercase tracking-wide mb-1">En retard</div>
          <div className="text-xl font-bold text-red-700 dark:text-red-400 tabular-nums">{formatXAF(totalOverdue)}</div>
          <div className="text-xs text-red-600/70 dark:text-red-500/70 mt-0.5">{expenses.filter(e => e.status === "overdue").length} charge{expenses.filter(e => e.status === "overdue").length !== 1 ? "s" : ""}</div>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-muted-foreground">
          {expenses.length} charge{expenses.length !== 1 ? "s" : ""} — module Alimentation
        </h3>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4 mr-1" />Ajouter
        </Button>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(4)].map((_, i) => <div key={i} className="h-14 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : expenses.length === 0 ? (
        <div className="text-center py-14 text-muted-foreground">
          <Zap className="h-10 w-10 mx-auto mb-3 opacity-25" />
          <p className="text-sm">Aucune charge pour ce module</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={openNew}>Ajouter la première charge</Button>
        </div>
      ) : (
        <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
          {expenses.map(e => (
            <div key={e.id} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
              <div className="text-xl w-8 text-center shrink-0">{catIcon(e.category)}</div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{e.description}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                  <span>{catLabel(e.category)}</span>
                  <span>·</span>
                  <span>{new Date(e.date_recorded).toLocaleDateString("fr-FR")}</span>
                  {e.due_date && (
                    <span className="text-amber-600 dark:text-amber-400">↳ éch. {new Date(e.due_date).toLocaleDateString("fr-FR")}</span>
                  )}
                  {e.provider && <span className="italic">{e.provider}</span>}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-sm font-bold tabular-nums">{formatXAF(Number(e.amount))}</div>
                <div className="text-[10px] text-muted-foreground capitalize">{freqLabel(e.frequency)}</div>
              </div>
              <Select value={e.status} onValueChange={v => changeStatus(e.id, v)}>
                <SelectTrigger className={cn("w-28 h-7 text-xs rounded-full px-2.5 border font-medium", STATUS_CLS[e.status])}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXP_STATUSES.map(s => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}
                </SelectContent>
              </Select>
              <div className="flex gap-1 shrink-0">
                <Button variant="ghost" size="sm" onClick={() => openEdit(e)}>Modifier</Button>
                {isAdmin && (
                  <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => remove(e.id)}>
                    Suppr.
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Dialog */}
      <Dialog open={open} onOpenChange={o => !o && setOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier la charge" : "Nouvelle charge — Alimentation"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <Label>Description</Label>
              <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder="Facture internet, fournitures…" className="mt-1" />
            </div>
            <div>
              <Label>Catégorie</Label>
              <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXP_CATS.map(c => <SelectItem key={c.v} value={c.v}>{c.icon} {c.l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Montant (FCFA)</Label>
              <Input type="number" min="0" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                placeholder="5000" className="mt-1" />
            </div>
            <div>
              <Label>Fréquence</Label>
              <Select value={form.frequency} onValueChange={v => setForm(f => ({ ...f, frequency: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXP_FREQS.map(f => <SelectItem key={f.v} value={f.v}>{f.l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Statut</Label>
              <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {EXP_STATUSES.map(s => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.date_recorded} onChange={e => setForm(f => ({ ...f, date_recorded: e.target.value }))} className="mt-1" />
            </div>
            <div>
              <Label>Échéance <span className="text-muted-foreground font-normal">(optionnel)</span></Label>
              <Input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} className="mt-1" />
            </div>
            <div className="col-span-2">
              <Label>Fournisseur <span className="text-muted-foreground font-normal">(optionnel)</span></Label>
              <Input value={form.provider} onChange={e => setForm(f => ({ ...f, provider: e.target.value }))}
                placeholder="Nom du fournisseur" className="mt-1" />
            </div>
            <div className="col-span-2">
              <Label>Notes <span className="text-muted-foreground font-normal">(optionnel)</span></Label>
              <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Notes complémentaires" className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
            <Button onClick={save} disabled={saving || !form.description.trim() || !form.amount}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ══ EntreesTab ════════════════════════════════════════════════════════════════

const UNITS = ["unité", "kg", "g", "L", "cL", "caisse", "sac", "pack", "boîte", "bouteille", "carton", "palette", "lot"];

const ENTRY_STATUS: Record<string, { l: string; cls: string }> = {
  active:   { l: "En stock",  cls: "bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-700" },
  depleted: { l: "Épuisé",   cls: "bg-red-50 text-red-700 border-red-300 dark:bg-red-950/30 dark:text-red-400 dark:border-red-700" },
  expired:  { l: "Expiré",   cls: "bg-gray-100 text-gray-500 border-gray-300 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-600" },
};

const ENTRY_PERIODS = [
  { v: "today", l: "Aujourd'hui" },
  { v: "week",  l: "7 jours" },
  { v: "month", l: "30 jours" },
  { v: "year",  l: "1 an" },
];

function genEntryCode() {
  const now = new Date();
  const d = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return `ENT-${d}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
}

type ItemRow = {
  key: string;
  product_id: string | null;
  product_name: string;
  quantity: string;
  unit: string;
  purchase_price_per_unit: string;
  expiry_date: string;
};

const emptyItem = (): ItemRow => ({
  key: Math.random().toString(36).slice(2),
  product_id: null, product_name: "", quantity: "", unit: "unité",
  purchase_price_per_unit: "", expiry_date: "",
});

function EntreesTab({ products, isAdmin }: { products: Product[]; isAdmin: boolean }) {
  const today = new Date().toISOString().slice(0, 10);

  const [periodCfg,     setPeriodCfg]     = useState<PeriodConfig>({ period: "all", from: "", to: "" });
  const [stats,         setStats]         = useState<AlimEntryStats | null>(null);
  const [statsLoading,  setStatsLoading]  = useState(false);
  const [entries,       setEntries]       = useState<AlimEntry[]>([]);
  const [meta,          setMeta]          = useState({ total: 0, pages: 1 });
  const [page,          setPage]          = useState(1);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [expanded,      setExpanded]      = useState<string | null>(null);
  const [suppliers,     setSuppliers]     = useState<Supplier[]>([]);
  const [stockView,     setStockView]     = useState<StockProduct[]>([]);
  const [activeSection, setActiveSection] = useState<"entries" | "stock">("entries");

  // Dialog
  const [dialogOpen,    setDialogOpen]    = useState(false);
  const [editingEntry,  setEditingEntry]  = useState<AlimEntry | null>(null);
  const [form,          setForm]          = useState({ entry_code: "", entry_date: today, supplier_id: "", notes: "", status: "active" as AlimEntry["status"] });
  const [items,         setItems]         = useState<ItemRow[]>([emptyItem()]);
  const [saving,        setSaving]        = useState(false);
  const [prodSearch,    setProdSearch]    = useState<string>("");
  const [deleteId,      setDeleteId]      = useState<string | null>(null);

  const grandTotal = items.reduce((s, i) => s + (parseFloat(i.quantity) || 0) * (parseFloat(i.purchase_price_per_unit) || 0), 0);

  const periodDateRange = useCallback(() => {
    if (periodCfg.period === "custom") return { from: periodCfg.from, to: periodCfg.to };
    if (periodCfg.period === "all") return { from: "", to: "" };
    const now = new Date();
    const to = now.toISOString().slice(0, 10);
    const days: Record<string, number> = { today: 0, week: 7, month: 30, year: 365 };
    const d = days[periodCfg.period] ?? 30;
    const from = d === 0 ? to : new Date(now.getTime() - d * 86400000).toISOString().slice(0, 10);
    return { from, to };
  }, [periodCfg]);

  const loadStats = useCallback(async () => {
    if (periodCfg.period === "custom" && (periodCfg.from.length < 10 || periodCfg.to.length < 10)) return;
    setStatsLoading(true);
    try {
      const data = await api.alimentation.entries.stats(periodParams(periodCfg)) as AlimEntryStats;
      setStats(data);
    } catch { toast.error("Erreur chargement statistiques"); }
    setStatsLoading(false);
  }, [periodCfg]);

  const loadEntries = useCallback(async (p = 1) => {
    setEntriesLoading(true);
    const { from, to } = periodDateRange();
    try {
      const res = await api.alimentation.entries.list({ from, to, page: p, limit: 50 }) as {
        data: AlimEntry[]; meta: { total: number; pages: number };
      };
      setEntries(res.data ?? []);
      setMeta({ total: res.meta?.total ?? 0, pages: res.meta?.pages ?? 1 });
      setPage(p);
    } catch { toast.error("Erreur chargement entrées"); }
    setEntriesLoading(false);
  }, [periodDateRange]);

  const loadStock = useCallback(async () => {
    try {
      const data = await api.alimentation.stock() as StockProduct[];
      setStockView(data ?? []);
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    void loadStats();
    void loadEntries(1);
  }, [loadStats, loadEntries]);

  useEffect(() => {
    if (activeSection === "stock") void loadStock();
  }, [activeSection, loadStock]);

  useEffect(() => {
    api.suppliers.list({ limit: 200 })
      .then((r: any) => setSuppliers(r.data ?? []))
      .catch(() => {});
  }, []);

  const openCreate = () => {
    setEditingEntry(null);
    setForm({ entry_code: genEntryCode(), entry_date: today, supplier_id: "", notes: "", status: "active" });
    setItems([emptyItem()]);
    setProdSearch("");
    setDialogOpen(true);
  };

  const openEdit = (e: AlimEntry) => {
    setEditingEntry(e);
    setForm({ entry_code: e.entry_code, entry_date: e.entry_date.slice(0, 10), supplier_id: e.supplier_id ?? "", notes: e.notes ?? "", status: e.status });
    setItems(e.items.map(i => ({
      key: i.id,
      product_id: i.product_id,
      product_name: i.product_name,
      quantity: String(i.quantity),
      unit: i.unit,
      purchase_price_per_unit: String(i.purchase_price_per_unit),
      expiry_date: i.expiry_date ?? "",
    })));
    setProdSearch("");
    setDialogOpen(true);
  };

  const addItemRow = () => setItems(prev => [...prev, emptyItem()]);
  const removeItemRow = (key: string) => setItems(prev => prev.filter(i => i.key !== key));
  const updateItem = (key: string, field: keyof ItemRow, value: string) =>
    setItems(prev => prev.map(i => i.key === key ? { ...i, [field]: value } : i));

  const selectProduct = (rowKey: string, p: Product) => {
    setItems(prev => prev.map(i => i.key === rowKey ? {
      ...i,
      product_id: p.id,
      product_name: p.name,
      unit: "unité",
    } : i));
    setProdSearch("");
  };

  const selectProductFromSearch = (p: Product) => {
    const emptyRow = items.find(i => !i.product_name.trim());
    if (emptyRow) {
      selectProduct(emptyRow.key, p);
    } else {
      const newKey = Math.random().toString(36).slice(2);
      setItems(prev => [...prev, {
        key: newKey,
        product_id: p.id,
        product_name: p.name,
        quantity: "", unit: "unité",
        purchase_price_per_unit: "", expiry_date: "",
      }]);
    }
    setProdSearch("");
  };

  const saveEntry = async () => {
    if (!form.entry_code.trim()) { toast.error("Code d'entrée requis"); return; }
    const validItems = items.filter(i => i.product_name.trim() && parseFloat(i.quantity) > 0 && parseFloat(i.purchase_price_per_unit) >= 0);
    if (!validItems.length) { toast.error("Au moins un produit valide requis"); return; }

    setSaving(true);
    try {
      const body = {
        entry_code: form.entry_code.trim(),
        entry_date: form.entry_date,
        supplier_id: form.supplier_id || null,
        notes: form.notes || null,
        items: validItems.map(i => ({
          product_id: i.product_id || null,
          product_name: i.product_name.trim(),
          quantity: parseFloat(i.quantity),
          unit: i.unit,
          purchase_price_per_unit: parseFloat(i.purchase_price_per_unit) || 0,
          expiry_date: i.expiry_date || null,
        })),
      };

      if (editingEntry) {
        await api.alimentation.entries.update(editingEntry.id, {
          entry_code: body.entry_code,
          entry_date: body.entry_date,
          supplier_id: body.supplier_id,
          notes: body.notes,
          status: form.status,
          items: body.items,
        });
        toast.success("Entrée mise à jour");
      } else {
        await api.alimentation.entries.create(body);
        toast.success("Entrée enregistrée !");
      }
      setDialogOpen(false);
      await Promise.all([loadStats(), loadEntries(1), loadStock()]);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await api.alimentation.entries.delete(deleteId);
      toast.success("Entrée supprimée");
      setDeleteId(null);
      void loadStats();
      void loadEntries(1);
      void loadStock();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const filteredProducts = prodSearch.length > 0
    ? products.filter(p => p.name.toLowerCase().includes(prodSearch.toLowerCase()))
    : products;

  return (
    <div className="space-y-6">

      {/* ── Period selector ── */}
      <div className="flex items-center gap-3 flex-wrap">
        <PeriodPicker value={periodCfg} onChange={setPeriodCfg} />
        <span className="text-xs text-muted-foreground ml-auto hidden sm:inline">
          {statsLoading ? "Chargement…" : stats ? `${stats.entries.count} entrée${stats.entries.count !== 1 ? "s" : ""} sur la période` : ""}
        </span>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsLoading ? (
          [...Array(4)].map((_, i) => <Card key={i} className="p-5 animate-pulse"><div className="h-3 w-20 bg-muted rounded mb-3" /><div className="h-7 w-28 bg-muted rounded" /></Card>)
        ) : stats ? (
          <>
            <Card className="p-5 border-l-4 border-l-blue-500">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                <Truck className="h-3.5 w-3.5 text-blue-500" />Entrées
              </div>
              <div className="text-2xl font-bold tabular-nums">{stats.entries.count}</div>
              <div className="text-xs text-muted-foreground mt-1">
                {stats.entries.supplier_count > 0 ? `${stats.entries.supplier_count} fournisseur${stats.entries.supplier_count > 1 ? "s" : ""}` : "sur la période"}
              </div>
            </Card>

            <Card className="p-5 border-l-4 border-l-amber-500">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                <ShoppingBag className="h-3.5 w-3.5 text-amber-500" />Investi
              </div>
              <div className="text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{formatXAF(stats.entries.total_cost)}</div>
              <div className="text-xs text-muted-foreground mt-1">
                moy. {formatXAF(Math.round(stats.entries.avg_cost))} / entrée
              </div>
            </Card>

            <Card className={cn("p-5 border-l-4", stats.gross_profit >= 0 ? "border-l-emerald-500" : "border-l-red-500")}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                {stats.gross_profit >= 0 ? <TrendingUp className="h-3.5 w-3.5 text-emerald-500" /> : <TrendingDown className="h-3.5 w-3.5 text-red-500" />}
                Marge brute
              </div>
              <div className={cn("text-2xl font-bold tabular-nums", stats.gross_profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                {stats.gross_profit >= 0 ? "+" : ""}{formatXAF(stats.gross_profit)}
              </div>
              <div className="text-xs text-muted-foreground mt-1">CA : {formatXAF(stats.ca)}</div>
            </Card>

            <Card className="p-5 border-l-4 border-l-violet-500">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                <BarChart3 className="h-3.5 w-3.5 text-violet-500" />Rentabilité
              </div>
              <div className={cn("text-2xl font-bold tabular-nums", stats.gross_margin >= 0 ? "text-violet-600 dark:text-violet-400" : "text-red-600 dark:text-red-400")}>
                {stats.gross_margin.toFixed(1)}%
              </div>
              <div className="mt-2.5 h-1.5 rounded-full bg-muted overflow-hidden">
                <div className={cn("h-full rounded-full transition-all duration-700", stats.gross_margin >= 0 ? "bg-violet-500" : "bg-red-400")}
                  style={{ width: `${Math.min(100, Math.abs(stats.gross_margin))}%` }} />
              </div>
            </Card>
          </>
        ) : null}
      </div>

      {/* ── Profitability bar ── */}
      {stats && stats.ca > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-violet-500" />Répartition CA Alimentation
          </h3>
          <div className="h-5 rounded-full overflow-hidden flex gap-px">
            <div className="h-full bg-amber-400 dark:bg-amber-500 transition-all duration-700"
              style={{ width: `${Math.min(100, (stats.entries.total_cost / stats.ca) * 100)}%` }} />
            {stats.gross_profit > 0 && (
              <div className="h-full bg-emerald-500 transition-all duration-700"
                style={{ width: `${Math.min(100, (stats.gross_profit / stats.ca) * 100)}%` }} />
            )}
            {stats.gross_profit < 0 && <div className="h-full bg-red-400 flex-1" />}
          </div>
          <div className="flex flex-wrap gap-5 mt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
              Coûts d'achat ({stats.ca > 0 ? ((stats.entries.total_cost / stats.ca) * 100).toFixed(0) : 0}%)
              <strong className="text-foreground ml-1 tabular-nums">{formatXAF(stats.entries.total_cost)}</strong>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
              Marge brute ({stats.gross_margin.toFixed(0)}%)
              <strong className={cn("ml-1 tabular-nums", stats.gross_profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600")}>{formatXAF(stats.gross_profit)}</strong>
            </span>
            <span className="flex items-center gap-1.5 ml-auto">
              CA total : <strong className="text-foreground ml-1 tabular-nums">{formatXAF(stats.ca)}</strong>
            </span>
          </div>
        </Card>
      )}

      {/* ── Two-column: top products + section toggle ── */}
      <div className="grid lg:grid-cols-2 gap-5">
        {/* Top produits achetés */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" />Top produits achetés
          </h3>
          {!stats || stats.top_products.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Aucune entrée sur cette période</p>
          ) : (
            <div className="space-y-3">
              {stats.top_products.map((p, i) => {
                const pct = stats.top_products[0].total_cost > 0 ? (p.total_cost / stats.top_products[0].total_cost) * 100 : 0;
                return (
                  <div key={p.name}>
                    <div className="flex justify-between items-baseline text-sm mb-1">
                      <span className="font-medium flex items-center gap-1.5 truncate">
                        <span className="text-xs text-muted-foreground w-4 tabular-nums shrink-0">{i + 1}.</span>
                        <span className="truncate">{p.name}</span>
                      </span>
                      <span className="text-muted-foreground tabular-nums text-xs shrink-0 ml-2">{formatXAF(p.total_cost)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-amber-400/80 transition-all duration-700" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5 tabular-nums">{Number(p.total_qty).toFixed(2)} {p.unit}</div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Vue stock */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold flex items-center gap-2">
              <Archive className="h-4 w-4 text-blue-500" />Stock catalogue
            </h3>
            <button onClick={() => { setActiveSection("stock"); void loadStock(); }}
              className="text-xs text-primary hover:underline">Actualiser</button>
          </div>
          {stockView.length === 0 ? (
            <div className="py-6 text-center">
              <button onClick={loadStock} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
                <Archive className="h-8 w-8 mx-auto mb-2 opacity-20" />
                Cliquer pour charger les stocks
              </button>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {stockView.map(p => (
                <div key={p.id} className="flex items-center justify-between py-1.5 border-b border-border/40 last:border-0">
                  <div className="text-sm font-medium truncate flex-1">{p.name}</div>
                  <div className={cn("text-sm tabular-nums font-semibold shrink-0 ml-3",
                    Number(p.stock_quantity) === 0 ? "text-red-500" : "text-emerald-600 dark:text-emerald-400")}>
                    {Number(p.stock_quantity) === 0
                      ? <span className="text-xs font-medium text-red-500">Rupture</span>
                      : <>{Number(p.stock_quantity).toFixed(2)} unités</>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* ── Entries list ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-blue-500" />
            Historique des entrées
            {!entriesLoading && <span className="text-sm font-normal text-muted-foreground">({meta.total})</span>}
          </h3>
          <Button size="sm" onClick={openCreate} className="bg-blue-600 hover:bg-blue-700 text-white">
            <Plus className="h-4 w-4 mr-1" />Nouvelle entrée
          </Button>
        </div>

        {entriesLoading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-muted animate-pulse" />)}
          </div>
        ) : entries.length === 0 ? (
          <div className="text-center py-16 rounded-xl border border-dashed border-border">
            <Truck className="h-10 w-10 mx-auto mb-3 opacity-20" />
            <p className="text-sm text-muted-foreground mb-3">Aucune entrée sur cette période</p>
            <Button size="sm" variant="outline" onClick={openCreate}>Créer la première entrée</Button>
          </div>
        ) : (
          <div className="rounded-xl border border-border overflow-hidden divide-y divide-border">
            {entries.map(entry => {
              const isOpen = expanded === entry.id;
              const st = ENTRY_STATUS[entry.status] ?? ENTRY_STATUS.active;
              return (
                <div key={entry.id}>
                  <div className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
                    <button onClick={() => setExpanded(isOpen ? null : entry.id)} className="shrink-0 text-muted-foreground hover:text-foreground transition-colors">
                      {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-400 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                          {entry.entry_code}
                        </span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <CalendarDays className="h-3 w-3" />
                          {new Date(entry.entry_date).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })}
                        </span>
                        {entry.supplier_name && (
                          <span className="text-xs text-muted-foreground">· {entry.supplier_name}</span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {entry.items.length} produit{entry.items.length !== 1 ? "s" : ""}
                        {entry.notes && <span className="italic ml-2">— {entry.notes}</span>}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">{formatXAF(Number(entry.total_cost))}</div>
                      <span className={cn("text-[10px] font-semibold px-2 py-0.5 rounded-full border", st.cls)}>{st.l}</span>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => openEdit(entry)}>Modifier</Button>
                      {isAdmin && (
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-destructive hover:text-destructive" onClick={() => setDeleteId(entry.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="bg-muted/20 border-t border-border/60 px-10 py-3">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-xs text-muted-foreground border-b border-border/40">
                            <th className="text-left pb-2 font-semibold">Produit</th>
                            <th className="text-right pb-2 font-semibold">Qté</th>
                            <th className="text-right pb-2 font-semibold">Unité</th>
                            <th className="text-right pb-2 font-semibold">P.U. Achat</th>
                            <th className="text-right pb-2 font-semibold">Total</th>
                            <th className="text-right pb-2 font-semibold">Expiration</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/30">
                          {entry.items.map(item => {
                            const isNearExpiry = item.expiry_date && new Date(item.expiry_date) < new Date(Date.now() + 7 * 86400000);
                            const isExpired = item.expiry_date && new Date(item.expiry_date) < new Date();
                            return (
                              <tr key={item.id} className="hover:bg-muted/30">
                                <td className="py-2 font-medium">{item.product_name}</td>
                                <td className="py-2 text-right tabular-nums">{Number(item.quantity).toFixed(2)}</td>
                                <td className="py-2 text-right text-muted-foreground">{item.unit}</td>
                                <td className="py-2 text-right tabular-nums">{formatXAF(Number(item.purchase_price_per_unit))}</td>
                                <td className="py-2 text-right tabular-nums font-semibold text-amber-600 dark:text-amber-400">{formatXAF(Number(item.line_total))}</td>
                                <td className="py-2 text-right">
                                  {item.expiry_date ? (
                                    <span className={cn("text-xs",
                                      isExpired ? "text-red-600 font-semibold" : isNearExpiry ? "text-amber-600 font-semibold" : "text-muted-foreground")}>
                                      {isExpired && <AlertTriangle className="h-3 w-3 inline mr-1" />}
                                      {new Date(item.expiry_date).toLocaleDateString("fr-FR")}
                                    </span>
                                  ) : <span className="text-muted-foreground text-xs">—</span>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-border font-bold">
                            <td className="pt-2" colSpan={4}>Total entrée</td>
                            <td className="pt-2 text-right tabular-nums text-amber-600 dark:text-amber-400">{formatXAF(Number(entry.total_cost))}</td>
                            <td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {meta.pages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-3">
            <Button variant="outline" size="sm" disabled={page <= 1 || entriesLoading} onClick={() => loadEntries(page - 1)}>← Préc.</Button>
            <span className="text-sm text-muted-foreground tabular-nums">Page {page} / {meta.pages}</span>
            <Button variant="outline" size="sm" disabled={page >= meta.pages || entriesLoading} onClick={() => loadEntries(page + 1)}>Suiv. →</Button>
          </div>
        )}
      </div>

      {/* ── Create / Edit Dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={o => !o && setDialogOpen(false)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-blue-500" />
              {editingEntry ? "Modifier l'entrée" : "Nouvelle entrée d'approvisionnement"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            {/* Header fields */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Code entrée <span className="text-red-500">*</span></Label>
                <Input value={form.entry_code} onChange={e => setForm(f => ({ ...f, entry_code: e.target.value }))}
                  placeholder="ENT-20260821-1234" className="mt-1 font-mono" />
              </div>
              <div>
                <Label>Date d'entrée <span className="text-red-500">*</span></Label>
                <Input type="date" value={form.entry_date} onChange={e => setForm(f => ({ ...f, entry_date: e.target.value }))} className="mt-1" />
              </div>
              <div>
                <Label>Fournisseur <span className="text-muted-foreground font-normal">(optionnel)</span></Label>
                <Select value={form.supplier_id || "none"} onValueChange={v => setForm(f => ({ ...f, supplier_id: v === "none" ? "" : v }))}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Sélectionner…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sans fournisseur</SelectItem>
                    {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {editingEntry && (
                <div>
                  <Label>Statut</Label>
                  <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v as AlimEntry["status"] }))}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">En stock</SelectItem>
                      <SelectItem value="depleted">Épuisé</SelectItem>
                      <SelectItem value="expired">Expiré</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="col-span-2">
                <Label>Notes <span className="text-muted-foreground font-normal">(optionnel)</span></Label>
                <Input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="Livraison marché central, lot promotionnel…" className="mt-1" />
              </div>
            </div>

            {/* Product search + items */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={prodSearch}
                  onChange={e => setProdSearch(e.target.value)}
                  placeholder="Rechercher un produit du catalogue…"
                  className="pl-8"
                />
              </div>
              <Button type="button" variant="outline" size="sm" onClick={addItemRow}>
                <Plus className="h-4 w-4 mr-1" />Ligne
              </Button>
            </div>

            {prodSearch.length > 0 && (
              <div className="rounded-lg border border-border shadow-sm max-h-40 overflow-y-auto -mt-2">
                {filteredProducts.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-muted-foreground">Aucun produit trouvé</div>
                ) : filteredProducts.slice(0, 8).map(p => (
                  <button key={p.id} type="button"
                    className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/50 text-left text-sm border-b border-border/40 last:border-0 transition-colors"
                    onClick={() => selectProductFromSearch(p)}>
                    <span className="font-medium">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.category_name ?? "Sans catégorie"} · Vente : {formatXAF(p.price)}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Item rows */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Produits ({items.filter(i => i.product_name.trim()).length} / {items.length} lignes)
              </h4>
              {items.map((item, idx) => (
                <div key={item.key} className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-muted-foreground">Ligne {idx + 1}</span>
                    {items.length > 1 && (
                      <button type="button" onClick={() => removeItemRow(item.key)}
                        className="text-muted-foreground hover:text-destructive transition-colors">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <div className="col-span-2">
                      <Label className="text-xs flex items-center gap-1.5">
                        Produit <span className="text-red-500">*</span>
                        {item.product_id && (
                          <span className="ml-1 text-[10px] font-semibold bg-green-100 dark:bg-green-950/40 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded border border-green-300 dark:border-green-700">
                            Lié au catalogue
                          </span>
                        )}
                      </Label>
                      <div className="flex items-center gap-1 mt-0.5">
                        <Input value={item.product_name}
                          onChange={e => {
                            updateItem(item.key, "product_name", e.target.value);
                            if (item.product_id) updateItem(item.key, "product_id", "");
                          }}
                          readOnly={!!item.product_id}
                          placeholder="Nom du produit"
                          className={cn("h-8 text-sm flex-1", item.product_id && "bg-muted/50 cursor-default text-foreground")} />
                        {item.product_id && (
                          <button type="button" title="Délier du catalogue"
                            onClick={() => { updateItem(item.key, "product_id", ""); updateItem(item.key, "product_name", ""); }}
                            className="text-muted-foreground hover:text-destructive transition-colors shrink-0">
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Quantité <span className="text-red-500">*</span></Label>
                      <Input type="number" min="0" step="0.001" value={item.quantity}
                        onChange={e => updateItem(item.key, "quantity", e.target.value)}
                        placeholder="1" className="mt-0.5 h-8 text-sm" />
                    </div>
                    <div>
                      <Label className="text-xs">Unité</Label>
                      <Select value={item.unit} onValueChange={v => updateItem(item.key, "unit", v)}>
                        <SelectTrigger className="mt-0.5 h-8 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {UNITS.map(u => <SelectItem key={u} value={u}>{u}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">P.U. achat (FCFA)</Label>
                      <Input type="number" min="0" value={item.purchase_price_per_unit}
                        onChange={e => updateItem(item.key, "purchase_price_per_unit", e.target.value)}
                        placeholder="0" className="mt-0.5 h-8 text-sm" />
                    </div>
                    <div>
                      <Label className="text-xs">Expiration</Label>
                      <Input type="date" value={item.expiry_date}
                        onChange={e => updateItem(item.key, "expiry_date", e.target.value)}
                        className="mt-0.5 h-8 text-sm" />
                    </div>
                  </div>
                  {item.product_name.trim() && parseFloat(item.quantity) > 0 && (
                    <div className="text-xs text-right text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
                      Sous-total : {formatXAF((parseFloat(item.quantity) || 0) * (parseFloat(item.purchase_price_per_unit) || 0))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Grand total */}
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <span className="font-semibold text-sm">Coût total de l'entrée</span>
              <span className="text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400">{formatXAF(grandTotal)}</span>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
            <Button onClick={saveEntry} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
              {saving ? "Enregistrement…" : editingEntry ? "Mettre à jour" : "Enregistrer l'entrée"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirm ── */}
      <Dialog open={!!deleteId} onOpenChange={o => !o && setDeleteId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />Supprimer l'entrée
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Cette action est irréversible. Le stock des produits liés au catalogue sera restauré.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Annuler</Button>
            <Button variant="destructive" onClick={confirmDelete}>Supprimer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ══ RentabiliteTab ════════════════════════════════════════════════════════════

type ProfitRow = {
  id: string;
  name: string;
  sale_price: number;
  purchase_price: number;
  avg_unit_cost: number | null;
  available: boolean;
  sold_by_weight: boolean;
  category_name: string | null;
  source: string;
  qty_sold: number;
  ca: number;
  total_cost: number;
  gross_profit: number;
  margin_pct: number | null;
};

type ProfitData = {
  range: { from: string; to: string };
  products: ProfitRow[];
  totals: { ca: number; total_cost: number; gross_profit: number; qty_sold: number; overall_margin: number };
};

type SortKey = "name" | "qty_sold" | "ca" | "total_cost" | "gross_profit" | "margin_pct";

function marginColor(pct: number | null): string {
  if (pct === null) return "text-muted-foreground";
  if (pct >= 40) return "text-green-600 dark:text-green-400";
  if (pct >= 15) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function marginBgColor(pct: number | null): string {
  if (pct === null) return "bg-secondary";
  if (pct >= 40) return "bg-green-500";
  if (pct >= 15) return "bg-amber-500";
  return "bg-red-500";
}

function RentabiliteTab() {
  const [periodCfg,      setPeriodCfg]      = useState<PeriodConfig>({ period: "all", from: "", to: "" });
  const [data,           setData]           = useState<ProfitData | null>(null);
  const [loading,        setLoading]        = useState(false);
  const [sortBy,         setSortBy]         = useState<SortKey>("ca");
  const [sortDir,        setSortDir]        = useState<"asc" | "desc">("desc");
  const [search,         setSearch]         = useState("");
  const [showOnlyActive, setShowOnlyActive] = useState(true);

  const load = async () => {
    if (periodCfg.period === "custom" && (periodCfg.from.length < 10 || periodCfg.to.length < 10)) return;
    setLoading(true);
    try {
      const res = await api.alimentation.productProfitability(periodParams(periodCfg)) as ProfitData;
      setData(res);
    } catch { toast.error("Erreur chargement rentabilité"); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [periodCfg]);

  const sorted = useMemo(() => {
    if (!data) return [];
    let rows = [...data.products];
    if (showOnlyActive) rows = rows.filter(r => r.available);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(r => r.name.toLowerCase().includes(q) || (r.category_name ?? "").toLowerCase().includes(q));
    }
    rows.sort((a, b) => {
      const va: number | string = sortBy === "name" ? a.name.toLowerCase() : ((a[sortBy] as number | null) ?? -Infinity);
      const vb: number | string = sortBy === "name" ? b.name.toLowerCase() : ((b[sortBy] as number | null) ?? -Infinity);
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1  : -1;
      return 0;
    });
    return rows;
  }, [data, sortBy, sortDir, search, showOnlyActive]);

  const sort = (key: SortKey) => {
    if (sortBy === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortBy(key); setSortDir("desc"); }
  };

  const Caret = ({ k }: { k: SortKey }) =>
    sortBy === k
      ? <ChevronDown className={cn("h-3 w-3 inline transition-transform", sortDir === "asc" && "rotate-180")} />
      : null;

  const filteredTotals = useMemo(() => {
    const ca    = sorted.reduce((s, r) => s + r.ca, 0);
    const cost  = sorted.reduce((s, r) => s + r.total_cost, 0);
    const profit = sorted.reduce((s, r) => s + r.gross_profit, 0);
    const qty   = sorted.reduce((s, r) => s + r.qty_sold, 0);
    return { ca, cost, profit, qty, margin: ca > 0 ? (profit / ca) * 100 : 0 };
  }, [sorted]);

  return (
    <div className="space-y-5">
      {/* ── Barre de contrôles ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodPicker value={periodCfg} onChange={setPeriodCfg} />
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className="h-8 pl-8 pr-8 rounded-lg border border-border bg-background text-sm w-44 focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {search && (
              <button onClick={() => setSearch("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <label className="flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" checked={showOnlyActive} onChange={e => setShowOnlyActive(e.target.checked)} className="rounded" />
            Actifs seulement
          </label>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground text-sm">Chargement…</div>
      ) : !data ? null : (
        <>
          {/* ── KPI Cards ── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: "CA total",
                value: formatXAF(data.totals.ca),
                icon: <Wallet className="h-4 w-4" />,
                accent: true,
              },
              {
                label: "Coût d'achat total",
                value: formatXAF(data.totals.total_cost),
                icon: <ShoppingBag className="h-4 w-4" />,
              },
              {
                label: "Marge brute",
                value: formatXAF(data.totals.gross_profit),
                icon: data.totals.gross_profit >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />,
                colorClass: data.totals.gross_profit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400",
              },
              {
                label: "% Marge globale",
                value: `${data.totals.overall_margin.toFixed(1)} %`,
                icon: <Star className="h-4 w-4" />,
                colorClass: marginColor(data.totals.overall_margin),
              },
            ].map(({ label, value, icon, accent, colorClass }) => (
              <div key={label} className={cn(
                "rounded-xl border p-4 space-y-1.5",
                accent ? "border-primary/30 bg-primary/5" : "border-border bg-card",
              )}>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium uppercase tracking-wide">
                  {icon}<span>{label}</span>
                </div>
                <div className={cn("text-xl font-extrabold tabular-nums", colorClass)}>{value}</div>
              </div>
            ))}
          </div>

          {/* ── Table ── */}
          {sorted.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-border py-16 text-center text-muted-foreground text-sm">
              Aucun produit trouvé
            </div>
          ) : (
            <div className="rounded-xl border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-secondary/60 text-muted-foreground text-xs uppercase tracking-wide border-b border-border">
                      <th className="text-left px-4 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("name")}>
                        Produit <Caret k="name" />
                      </th>
                      <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("qty_sold")}>
                        Qté vendue <Caret k="qty_sold" />
                      </th>
                      <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("ca")}>
                        CA <Caret k="ca" />
                      </th>
                      <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("total_cost")}>
                        Coût achat <Caret k="total_cost" />
                      </th>
                      <th className="text-right px-3 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("gross_profit")}>
                        Marge brute <Caret k="gross_profit" />
                      </th>
                      <th className="text-right px-4 py-3 font-semibold cursor-pointer select-none whitespace-nowrap" onClick={() => sort("margin_pct")}>
                        % Marge <Caret k="margin_pct" />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sorted.map(row => (
                      <tr key={row.id} className="hover:bg-secondary/20 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold leading-tight flex items-center gap-1.5 flex-wrap">
                            {row.name}
                            {row.source === "boucherie" && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400 border border-orange-200 dark:border-orange-800/40 shrink-0">
                                Boucherie
                              </span>
                            )}
                          </div>
                          {row.category_name && (
                            <div className="text-xs text-muted-foreground mt-0.5">{row.category_name}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                          {row.qty_sold > 0 ? (
                            <span className="text-foreground font-medium">
                              {row.sold_by_weight
                                ? (row.qty_sold < 1
                                    ? `${Math.round(row.qty_sold * 1000)} g`
                                    : `${row.qty_sold.toFixed(3).replace(/\.?0+$/, '')} kg`)
                                : row.qty_sold}
                            </span>
                          ) : "—"}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums font-semibold">
                          {row.ca > 0 ? formatXAF(row.ca) : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {row.avg_unit_cost !== null ? (
                            <div>
                              <div className="font-medium">{row.qty_sold > 0 ? formatXAF(row.total_cost) : "—"}</div>
                              <div className="text-xs text-muted-foreground">{formatXAF(row.avg_unit_cost)}/{row.sold_by_weight ? "kg" : "u"}</div>
                            </div>
                          ) : (
                            <div>
                              <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">Sans entrée</div>
                              <div className="text-xs text-muted-foreground">Vente : {formatXAF(row.sale_price)}{row.sold_by_weight ? "/kg" : ""}</div>
                            </div>
                          )}
                        </td>
                        <td className={cn("px-3 py-3 text-right tabular-nums font-semibold",
                          row.ca > 0 || row.total_cost > 0
                            ? row.gross_profit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                            : "text-muted-foreground"
                        )}>
                          {row.ca > 0 || row.total_cost > 0 ? formatXAF(row.gross_profit) : "—"}
                        </td>
                        <td className="px-4 py-3">
                          {row.margin_pct !== null ? (
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-12 h-1.5 rounded-full bg-secondary overflow-hidden shrink-0">
                                <div
                                  className={cn("h-full rounded-full", marginBgColor(row.margin_pct))}
                                  style={{ width: `${Math.min(100, Math.max(0, row.margin_pct))}%` }}
                                />
                              </div>
                              <span className={cn("font-bold text-xs w-14 text-right tabular-nums", marginColor(row.margin_pct))}>
                                {row.margin_pct.toFixed(1)} %
                              </span>
                            </div>
                          ) : (
                            <div className="text-right text-muted-foreground">—</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-secondary/40 border-t-2 border-border font-bold text-sm">
                      <td className="px-4 py-3">Total ({sorted.length} produit{sorted.length > 1 ? "s" : ""})</td>
                      <td className="px-3 py-3 text-right tabular-nums">{filteredTotals.qty}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatXAF(filteredTotals.ca)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatXAF(filteredTotals.cost)}</td>
                      <td className={cn("px-3 py-3 text-right tabular-nums",
                        filteredTotals.profit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                      )}>
                        {formatXAF(filteredTotals.profit)}
                      </td>
                      <td className={cn("px-4 py-3 text-right tabular-nums", marginColor(filteredTotals.margin))}>
                        {filteredTotals.ca > 0 ? `${filteredTotals.margin.toFixed(1)} %` : "—"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* ── Légende marges ── */}
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-1">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" />Marge ≥ 40 % (excellente)</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />Marge 15–40 % (correcte)</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />Marge &lt; 15 % (faible)</span>
          </div>
        </>
      )}
    </div>
  );
}
