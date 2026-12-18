import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { clearAuth } from "@/lib/api";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Minus, Pencil, Trash2, ShoppingBag, LayoutGrid, UtensilsCrossed, ShoppingCart, LogOut, RefreshCw, ChevronDown, BarChart2, CalendarRange, Package, CalendarClock, Zap, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shawarma-stand")({ component: ShawarmaPage });

type MenuItem  = { id: string; name: string; description: string | null; category: string; price: number; available: boolean; product_id: string | null; product_name: string | null };
type CartItem  = { menu_item_id: string; name: string; quantity: number; unit_price: number };
type OrderItem = { id: string; name: string; quantity: number; unit_price: number; subtotal: number };
type ShawarmaOrder = { id: string; order_number: number; customer_name: string | null; total: number; payment_method: string; status: string; note: string | null; created_at: string; sale_date?: string | null; items: OrderItem[] };

const CAT_LABELS: Record<string, string> = { shawarma: "Shawarma", assiette: "Assiettes", boisson: "Boissons", autre: "Autres" };
const CAT_STYLES: Record<string, string> = {
  shawarma: "bg-orange-500/15 border-orange-400/50 active:scale-95 active:bg-orange-500/30",
  assiette: "bg-amber-500/15 border-amber-400/50 active:scale-95 active:bg-amber-500/30",
  boisson:  "bg-blue-500/15 border-blue-400/50 active:scale-95 active:bg-blue-500/30",
  autre:    "bg-secondary border-border active:scale-95",
};
const PAY_OPTIONS = [{ v: "cash", l: "Espèces" }, { v: "mtn_momo", l: "MTN MoMo" }, { v: "orange_money", l: "Orange Money" }];

const STATUSES = ["pending", "preparing", "ready"] as const;
const STATUS_LABEL: Record<string, string> = { pending: "En attente", preparing: "En préparation", ready: "Prêt", delivered: "Livré", cancelled: "Annulé" };
const STATUS_COLOR: Record<string, string> = {
  pending:   "bg-yellow-500/10 text-yellow-700 border-yellow-400/40",
  preparing: "bg-blue-500/10 text-blue-700 border-blue-400/40",
  ready:     "bg-green-500/10 text-green-700 border-green-400/40",
  delivered: "bg-secondary text-muted-foreground border-border",
  cancelled: "bg-destructive/10 text-destructive border-destructive/30",
};
const STATUS_COL_COLOR: Record<string, string> = {
  pending:   "border-yellow-400/40 bg-yellow-500/5",
  preparing: "border-blue-400/40 bg-blue-500/5",
  ready:     "border-green-400/40 bg-green-500/5",
};
const NEXT_STATUS: Record<string, string> = { pending: "preparing", preparing: "ready", ready: "delivered" };
const NEXT_LABEL:  Record<string, string> = { pending: "Préparer →", preparing: "Prêt ✓", ready: "Livré ✓" };

type Tab = "order" | "kanban" | "historique" | "menu" | "charges" | "entrees";

function ShawarmaPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManageMenu      = user?.role === "admin" || user?.role === "employee";
  const canModifyHistory   = user?.role === "admin" || user?.role === "employee";
  const canDeleteHistory   = user?.role === "admin";

  const [tab, setTab]           = useState<Tab>("order");
  const [menu, setMenu]         = useState<MenuItem[]>([]);
  const [orders, setOrders]     = useState<ShawarmaOrder[]>([]);
  const [cart, setCart]         = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [payment, setPayment]   = useState("cash");
  const [submitting, setSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [saleDate, setSaleDate] = useState("");
  const shawYesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const getShawSaleDateISO = () => saleDate ? `${saleDate}T11:00:00.000Z` : undefined;

  const loadMenu   = async () => { try { setMenu((await api.shawarma.menu() as MenuItem[]) ?? []); } catch { toast.error("Erreur menu"); } };
  const loadOrders = async () => { try { setOrders((await api.shawarma.orders() as ShawarmaOrder[]) ?? []); } catch { toast.error("Erreur commandes"); } };

  useEffect(() => { void loadMenu(); void loadOrders(); }, []);
  useEffect(() => {
    const t = setInterval(() => void loadOrders(), 15000);
    return () => clearInterval(t);
  }, []);

  function handleLogout() { clearAuth(); navigate({ to: "/login", replace: true }); }

  const addToCart = (item: MenuItem) => {
    if (!item.available) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menu_item_id === item.id);
      if (idx >= 0) { const n = [...prev]; n[idx] = { ...n[idx], quantity: n[idx].quantity + 1 }; return n; }
      return [...prev, { menu_item_id: item.id, name: item.name, quantity: 1, unit_price: Number(item.price) }];
    });
  };

  const updateQty = (id: string, delta: number) =>
    setCart((prev) => prev.map((c) => c.menu_item_id === id ? { ...c, quantity: Math.max(0, c.quantity + delta) } : c).filter((c) => c.quantity > 0));

  const updatePrice = (id: string, price: number) =>
    setCart((prev) => prev.map((c) => c.menu_item_id === id ? { ...c, unit_price: Math.max(0, price) } : c));

  const cartTotal = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const submitOrder = async () => {
    if (!cart.length) { toast.error("Panier vide"); return; }
    setSubmitting(true);
    try {
      const res = await api.shawarma.createOrder({
        customer_name: customerName || undefined, items: cart, payment_method: payment,
        ...(getShawSaleDateISO() ? { sale_date: getShawSaleDateISO() } : {}),
      }) as ShawarmaOrder;
      toast.success(`Commande #${res.order_number} enregistrée !${saleDate ? ` — ${saleDate}` : ""}`);
      setCart([]); setCustomerName(""); setPayment("cash"); setCartOpen(false);
      void loadOrders();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  const advanceStatus = async (order: ShawarmaOrder) => {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    try {
      if (next === "ready") {
        // Mettre à jour le statut shawarma
        await api.shawarma.updateOrder(order.id, next);
        // Envoyer vers Prise de commande pour que la caissière valide + imprime
        try {
          await api.shopOrders.create({
            customer_name: order.customer_name ?? undefined,
            note: `🥙 Shawarma #${order.order_number}`,
            payment_method: order.payment_method,
            ...(order.sale_date ? { sale_date: order.sale_date } : {}),
            items: order.items.map((it) => ({
              product_name: it.name,
              unit: "pcs",
              quantity: Number(it.quantity),
              unit_price: Number(it.unit_price),
            })),
          });
          toast.success(`Commande #${order.order_number} prête — envoyée à la caisse ✓`);
        } catch {
          toast.success(`Commande #${order.order_number} prête`);
          toast.error("Impossible d'envoyer à la caisse, vérifiez le réseau");
        }
      } else if (next === "delivered") {
        // Encaissement direct depuis le stand (sans passer par la caisse)
        await api.shawarma.checkout(order.id, order.payment_method, getShawSaleDateISO());
        toast.success(`Commande #${order.order_number} encaissée ✓${saleDate ? ` — ${saleDate}` : ""}`);
      } else {
        await api.shawarma.updateOrder(order.id, next);
      }
      void loadOrders();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const cancelOrder = async (order: ShawarmaOrder) => {
    if (!confirm(`Annuler la commande #${order.order_number} ?`)) return;
    try { await api.shawarma.updateOrder(order.id, "cancelled"); void loadOrders(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const [editingHistory, setEditingHistory] = useState<ShawarmaOrder | null>(null);
  const [editPayment, setEditPayment] = useState("cash");

  const openHistoryEdit = (order: ShawarmaOrder) => {
    setEditPayment(order.payment_method);
    setEditingHistory(order);
  };

  const saveHistoryEdit = async () => {
    if (!editingHistory) return;
    try {
      await api.shawarma.updateOrder(editingHistory.id, editingHistory.status, editPayment);
      toast.success("Commande mise à jour");
      setEditingHistory(null);
      void loadOrders();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const deleteHistoryOrder = async (order: ShawarmaOrder) => {
    if (!confirm(`Supprimer la commande #${order.order_number} de l'historique ?`)) return;
    try {
      await api.shawarma.deleteOrder(order.id);
      toast.success(`Commande #${order.order_number} supprimée`);
      void loadOrders();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const categories   = [...new Set(menu.map((m) => m.category))];
  const activeOrders = orders.filter((o) => STATUSES.includes(o.status as typeof STATUSES[number]));
  const history      = orders.filter((o) => o.status === "delivered" || o.status === "cancelled");
  const todayRevenue = orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + Number(o.total), 0);

  // ── Contenu panier (partagé drawer + desktop) ─────────────────────────────
  const cartContent = (
    <div className="space-y-4">
      {cart.length === 0 ? (
        <p className="text-base font-semibold text-muted-foreground text-center py-10">
          Appuyez sur un article pour l'ajouter
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-base font-extrabold">{cartCount} article{cartCount > 1 ? "s" : ""}</p>
            <button onClick={() => setCart([])} className="text-sm font-bold text-destructive hover:underline">Vider</button>
          </div>
          {cart.map((item) => (
            <CartRow key={item.menu_item_id} item={item}
              onQty={(d) => updateQty(item.menu_item_id, d)}
              onPrice={(p) => updatePrice(item.menu_item_id, p)}
              onRemove={() => updateQty(item.menu_item_id, -item.quantity)} />
          ))}
          <div className="border-t-2 pt-3 flex justify-between items-center">
            <span className="text-base font-extrabold">TOTAL</span>
            <span className="text-xl font-extrabold tabular-nums text-primary">{formatXAF(cartTotal)}</span>
          </div>
        </div>
      )}
      <Input
        placeholder="Nom du client (optionnel)"
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
        className="h-12 text-base font-semibold"
      />
      <Select value={payment} onValueChange={setPayment}>
        <SelectTrigger className="h-12 text-base font-semibold"><SelectValue /></SelectTrigger>
        <SelectContent>
          {PAY_OPTIONS.map((p) => (
            <SelectItem key={p.v} value={p.v} className="text-base font-semibold">{p.l}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {saleDate ? (
        <div className="flex items-center gap-2 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2">
          <Zap className="h-4 w-4 text-amber-500 flex-shrink-0 animate-pulse" />
          <input
            type="date"
            value={saleDate}
            max={shawYesterday}
            onChange={(e) => setSaleDate(e.target.value)}
            className="flex-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 px-2 py-1 text-sm font-medium text-amber-900 dark:text-amber-200 focus:outline-none"
          />
          <button onClick={() => setSaleDate("")} className="text-amber-500 hover:text-amber-700 text-xs shrink-0">✕</button>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="w-full text-amber-700 border-amber-300 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40" onClick={() => setSaleDate(shawYesterday)}>
          <CalendarClock className="h-4 w-4 mr-2" />
          Saisie différée (coupure électricité)
        </Button>
      )}
      <Button
        className="w-full h-14 text-lg font-extrabold"
        disabled={!cart.length || submitting}
        onClick={() => { void submitOrder(); }}
      >
        {submitting ? "Enregistrement…" : cart.length ? `Valider — ${formatXAF(cartTotal)}${saleDate ? ` — ${saleDate}` : ""}` : "Panier vide"}
      </Button>
    </div>
  );

  return (
    // Layout plein écran sans sidebar
    <div className="flex flex-col h-screen bg-background overflow-hidden">

      {/* ── Header compact ─────────────────────────────────────────────── */}
      <header className="shrink-0 border-b border-border bg-background/90 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold leading-tight truncate">Stand Shawarma</h1>
          <p className="text-xs text-muted-foreground font-medium">
            {todayRevenue > 0 ? `CA : ${formatXAF(todayRevenue)}` : "Prise de commande"}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant={saleDate ? "default" : "outline"}
            size="sm"
            onClick={() => setSaleDate(s => s ? "" : shawYesterday)}
            className={`shrink-0${saleDate ? " bg-amber-500 hover:bg-amber-600 border-amber-500 text-white" : ""}`}
            title="Mode saisie différée (coupure électricité)"
          >
            <CalendarClock className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Mode J-1</span>
          </Button>
          <button
            onClick={() => { void loadOrders(); void loadMenu(); }}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
            title="Actualiser"
          >
            <RefreshCw className="h-5 w-5" />
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-semibold text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        </div>
      </header>

      {/* ── Navigation tabs (sticky sous le header) ────────────────────── */}
      <div className="shrink-0 flex border-b border-border bg-background">
        <TabBtn active={tab === "order"} onClick={() => setTab("order")}>
          <ShoppingBag className="h-4 w-4" />
          <span>Commande</span>
        </TabBtn>
        <TabBtn active={tab === "kanban"} onClick={() => setTab("kanban")}>
          <LayoutGrid className="h-4 w-4" />
          <span>Suivi</span>
          {activeOrders.length > 0 && (
            <span className="bg-primary text-primary-foreground text-xs font-extrabold rounded-full px-1.5 py-0.5 leading-none min-w-[20px] text-center">
              {activeOrders.length}
            </span>
          )}
        </TabBtn>
        {canManageMenu && (
          <TabBtn active={tab === "historique"} onClick={() => setTab("historique")}>
            <BarChart2 className="h-4 w-4" />
            <span>Historique</span>
          </TabBtn>
        )}
        {canManageMenu && (
          <TabBtn active={tab === "menu"} onClick={() => setTab("menu")}>
            <UtensilsCrossed className="h-4 w-4" />
            <span>Menu</span>
          </TabBtn>
        )}
        {canManageMenu && (
          <TabBtn active={tab === "charges"} onClick={() => setTab("charges")}>
            <ShoppingCart className="h-4 w-4" />
            <span>Charges</span>
          </TabBtn>
        )}
        {canManageMenu && (
          <TabBtn active={tab === "entrees"} onClick={() => setTab("entrees")}>
            <Package className="h-4 w-4" />
            <span>Entrées</span>
          </TabBtn>
        )}
      </div>

      {/* ── Contenu principal scrollable ───────────────────────────────── */}
      <div className="flex-1 overflow-y-auto">

        {/* ── Onglet Commande ─────────────────────────────────────── */}
        {tab === "order" && (
          <div className="lg:grid lg:grid-cols-3 lg:gap-6 lg:p-6">
            {/* Catalogue */}
            <div className="lg:col-span-2 space-y-6 p-4 lg:p-0 pb-24 lg:pb-0">
              {categories.map((cat) => {
                const items = menu.filter((m) => m.category === cat && m.available);
                if (!items.length) return null;
                return (
                  <div key={cat}>
                    <p className="text-xs font-extrabold uppercase tracking-widest text-muted-foreground mb-3">
                      {CAT_LABELS[cat] ?? cat}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      {items.map((item) => {
                        const inCart = cart.find((c) => c.menu_item_id === item.id);
                        return (
                          <button
                            key={item.id}
                            onClick={() => addToCart(item)}
                            className={cn(
                              "rounded-2xl border-2 p-4 text-left transition-all select-none touch-manipulation",
                              CAT_STYLES[item.category] ?? CAT_STYLES.autre
                            )}
                          >
                            <p className="font-extrabold text-base leading-tight">{item.name}</p>
                            {item.description && (
                              <p className="text-sm font-medium text-muted-foreground mt-1 line-clamp-2">{item.description}</p>
                            )}
                            <p className="mt-3 font-extrabold text-xl tabular-nums text-primary">{formatXAF(Number(item.price))}</p>
                            {inCart && (
                              <div className="mt-2">
                                <span className="inline-block bg-primary text-primary-foreground text-sm font-extrabold rounded-full px-3 py-0.5">
                                  ×{inCart.quantity}
                                </span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {menu.filter((m) => m.available).length === 0 && (
                <div className="text-center py-16 text-base font-semibold text-muted-foreground">
                  Aucun article disponible
                </div>
              )}
            </div>

            {/* Panier desktop (≥1024px) */}
            <div className="hidden lg:block">
              <Card className="p-5 sticky top-4">{cartContent}</Card>
            </div>
          </div>
        )}

        {/* ── Onglet Suivi Kanban ──────────────────────────────────── */}
        {tab === "kanban" && (
          <div className="p-4 space-y-4">
            {/* Stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-secondary px-3 py-3 text-center">
                <p className="text-xs font-bold uppercase text-muted-foreground mb-1">CA du jour</p>
                <p className="text-base font-extrabold tabular-nums text-primary leading-tight">{formatXAF(todayRevenue)}</p>
              </div>
              <div className="rounded-xl bg-secondary px-3 py-3 text-center">
                <p className="text-xs font-bold uppercase text-muted-foreground mb-1">En cours</p>
                <p className="text-3xl font-extrabold">{activeOrders.length}</p>
              </div>
              <div className="rounded-xl bg-secondary px-3 py-3 text-center">
                <p className="text-xs font-bold uppercase text-muted-foreground mb-1">Livrées</p>
                <p className="text-3xl font-extrabold">{history.filter((o) => o.status === "delivered").length}</p>
              </div>
            </div>

            {/* Bannière mode saisie différée */}
            {saleDate && (
              <div className="flex items-center gap-3 rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3">
                <Zap className="h-5 w-5 text-amber-500 flex-shrink-0 animate-pulse" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Mode saisie différée</p>
                  <p className="text-xs text-amber-600 dark:text-amber-400">Les encaissements seront enregistrés à la date ci-dessous</p>
                </div>
                <input
                  type="date"
                  value={saleDate}
                  max={shawYesterday}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 px-3 py-1.5 text-sm font-medium text-amber-900 dark:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSaleDate("")}
                  className="text-amber-700 dark:text-amber-300 hover:text-amber-900 hover:bg-amber-100 dark:hover:bg-amber-900/60 gap-1 shrink-0"
                >
                  <X className="h-3.5 w-3.5" /><span className="text-xs">Désactiver</span>
                </Button>
              </div>
            )}

            {/* Colonnes Kanban — scroll horizontal sur mobile, 3 cols sur desktop */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {STATUSES.map((status) => {
                const col = orders
                  .filter((o) => o.status === status)
                  .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
                return (
                  <div key={status} className={cn("rounded-2xl border-2 p-3 space-y-3 min-h-[120px]", STATUS_COL_COLOR[status])}>
                    <div className="flex items-center justify-between px-1">
                      <p className="text-sm font-extrabold uppercase tracking-wider">{STATUS_LABEL[status]}</p>
                      {col.length > 0 && (
                        <span className="text-sm font-extrabold bg-background rounded-full px-2.5 py-0.5 border-2">{col.length}</span>
                      )}
                    </div>
                    {col.map((order) => (
                      <KanbanCard key={order.id} order={order}
                        onAdvance={() => advanceStatus(order)}
                        onCancel={() => cancelOrder(order)} />
                    ))}
                    {col.length === 0 && (
                      <p className="text-sm font-semibold text-muted-foreground text-center py-6">—</p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Historique */}
            {history.length > 0 && (
              <div>
                {/* Dialog édition commande historique */}
                <Dialog open={!!editingHistory} onOpenChange={(v) => { if (!v) setEditingHistory(null); }}>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle className="text-lg font-extrabold">
                        Modifier commande #{editingHistory?.order_number}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 pt-1">
                      <div className="rounded-lg bg-secondary/50 p-3 text-sm space-y-1">
                        {editingHistory?.customer_name && (
                          <p className="font-semibold">{editingHistory.customer_name}</p>
                        )}
                        <p className="font-extrabold tabular-nums text-primary">
                          {editingHistory ? formatXAF(editingHistory.total) : ""}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {editingHistory ? STATUS_LABEL[editingHistory.status] : ""}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-sm font-bold">Mode de paiement</Label>
                        <Select value={editPayment} onValueChange={setEditPayment}>
                          <SelectTrigger className="h-11 font-semibold"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {PAY_OPTIONS.map((p) => (
                              <SelectItem key={p.v} value={p.v} className="font-semibold">{p.l}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button className="w-full h-12 font-extrabold" onClick={() => void saveHistoryEdit()}>
                        Enregistrer
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>

                <button
                  onClick={() => setShowHistory((v) => !v)}
                  className="flex items-center gap-2 text-base font-bold text-muted-foreground hover:text-foreground mb-3 w-full py-2"
                >
                  <ChevronDown className={cn("h-5 w-5 transition-transform", showHistory && "rotate-180")} />
                  Historique du jour ({history.length})
                </button>
                {showHistory && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {history.map((order) => (
                      <div key={order.id} className="rounded-xl border-2 border-border bg-secondary/30 p-4">
                        <div className="flex items-center justify-between mb-2 gap-2">
                          <span className="font-extrabold text-xl font-mono">#{order.order_number}</span>
                          {order.sale_date && <SaleDateBadge date={order.sale_date} />}
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={cn("text-xs font-bold px-2 py-1 rounded-full border-2", STATUS_COLOR[order.status])}>
                              {STATUS_LABEL[order.status]}
                            </span>
                            {canModifyHistory && (
                              <button
                                onClick={() => openHistoryEdit(order)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-primary hover:bg-secondary transition-colors touch-manipulation"
                                title="Modifier"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            {canDeleteHistory && (
                              <button
                                onClick={() => void deleteHistoryOrder(order)}
                                className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors touch-manipulation"
                                title="Supprimer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                        {order.customer_name && (
                          <p className="font-semibold text-sm text-muted-foreground">{order.customer_name}</p>
                        )}
                        <p className="font-extrabold text-base tabular-nums mt-1">{formatXAF(order.total)}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {PAY_OPTIONS.find((p) => p.v === order.payment_method)?.l ?? order.payment_method}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Onglet Historique financier ──────────────────────────── */}
        {tab === "historique" && canManageMenu && (
          <HistoriqueTab />
        )}

        {/* ── Onglet Menu admin ─────────────────────────────────────── */}
        {tab === "menu" && canManageMenu && (
          <div className="p-4">
            <MenuManager menu={menu} onRefresh={loadMenu} canDelete={user?.role === "admin"} />
          </div>
        )}

        {/* ── Onglet Charges shawarma ──────────────────────────────── */}
        {tab === "charges" && canManageMenu && (
          <div className="p-4">
            <ShawarmaChargesTab canEdit={user?.role === "admin" || user?.role === "manager" || user?.role === "employee"} />
          </div>
        )}

        {/* ── Onglet Entrées ingrédients ───────────────────────────── */}
        {tab === "entrees" && canManageMenu && (
          <ShawarmaEntreesTab />
        )}
      </div>

      {/* ── Bouton panier flottant (mobile, onglet commande) ───────── */}
      {tab === "order" && (
        <div className="shrink-0 lg:hidden border-t-2 border-border bg-background/95 backdrop-blur p-3">
          <Button
            className="w-full h-14 text-base font-extrabold gap-2"
            onClick={() => setCartOpen(true)}
            variant={cart.length ? "default" : "outline"}
          >
            <ShoppingCart className="h-5 w-5" />
            {cartCount > 0
              ? `Panier (${cartCount}) — ${formatXAF(cartTotal)}`
              : "Panier vide"}
          </Button>
        </div>
      )}

      {/* ── Drawer panier mobile ──────────────────────────────────── */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl px-4 pb-8">
          <SheetHeader className="mb-4">
            <SheetTitle className="text-xl font-extrabold">Commande en cours</SheetTitle>
          </SheetHeader>
          {cartContent}
        </SheetContent>
      </Sheet>
    </div>
  );
}

// ── Bouton tab ────────────────────────────────────────────────────────────
function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-bold border-b-2 transition-colors",
        active
          ? "border-primary text-primary bg-primary/5"
          : "border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/50"
      )}
    >
      {children}
    </button>
  );
}

// ── Ligne panier ──────────────────────────────────────────────────────────
function CartRow({ item, onQty, onPrice, onRemove }: {
  item: CartItem; onQty: (d: number) => void; onPrice: (p: number) => void; onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  return (
    <div className="flex items-center gap-2 pb-3 border-b border-border last:border-0 last:pb-0">
      <span className="flex-1 font-bold text-sm leading-tight min-w-0">{item.name}</span>
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onQty(-1)}
          className="h-10 w-10 rounded-xl border-2 flex items-center justify-center bg-secondary hover:bg-secondary/80 active:scale-95 touch-manipulation"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-8 text-center text-lg font-extrabold">{item.quantity}</span>
        <button
          onClick={() => onQty(1)}
          className="h-10 w-10 rounded-xl border-2 flex items-center justify-center bg-secondary hover:bg-secondary/80 active:scale-95 touch-manipulation"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {editing ? (
        <input
          ref={inputRef}
          type="number"
          defaultValue={item.unit_price}
          onBlur={(e) => { onPrice(Number(e.target.value)); setEditing(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") { onPrice(Number((e.target as HTMLInputElement).value)); setEditing(false); } }}
          className="w-24 text-right text-base font-bold border-2 rounded-lg px-2 py-1 bg-background"
        />
      ) : (
        <button
          onClick={() => setEditing(true)}
          className="w-24 text-right text-sm font-bold tabular-nums text-primary hover:underline shrink-0"
          title="Modifier le prix"
        >
          {formatXAF(item.unit_price)}
        </button>
      )}
      <button onClick={onRemove} className="text-muted-foreground hover:text-destructive shrink-0 p-1 touch-manipulation">
        <Trash2 className="h-5 w-5" />
      </button>
    </div>
  );
}

// ── Carte Kanban ──────────────────────────────────────────────────────────
function KanbanCard({ order, onAdvance, onCancel }: {
  order: ShawarmaOrder; onAdvance: () => void; onCancel: () => void;
}) {
  const pay = { cash: "Espèces", mtn_momo: "MTN MoMo", orange_money: "Orange Money" } as Record<string, string>;
  const canAdvance = !!NEXT_STATUS[order.status];

  return (
    <div className="rounded-xl bg-background border-2 border-border shadow-sm p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold text-3xl tabular-nums text-primary leading-none">#{order.order_number}</span>
        {order.sale_date && <SaleDateBadge date={order.sale_date} />}
        {order.customer_name && (
          <span className="text-sm font-bold truncate bg-secondary rounded-lg px-2 py-1 max-w-[140px]">
            {order.customer_name}
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        {(order.items ?? []).map((item, i) => (
          <div key={i} className="flex justify-between items-center gap-2">
            <span className="font-bold text-base">{item.quantity}× {item.name}</span>
            <span className="font-bold text-base tabular-nums shrink-0">{formatXAF(item.subtotal)}</span>
          </div>
        ))}
      </div>
      {order.note && (
        <p className="text-sm font-semibold text-muted-foreground bg-secondary/50 rounded-lg px-3 py-2">{order.note}</p>
      )}
      <div className="flex items-center justify-between pt-2 border-t-2 border-border">
        <span className="text-sm font-semibold text-muted-foreground">{pay[order.payment_method] ?? order.payment_method}</span>
        <span className="font-extrabold text-xl tabular-nums">{formatXAF(order.total)}</span>
      </div>
      {canAdvance && (
        <div className="flex gap-2 pt-1">
          <Button size="lg" className="flex-1 h-12 text-base font-extrabold touch-manipulation" onClick={onAdvance}>
            {NEXT_LABEL[order.status]}
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-12 px-4 text-lg font-extrabold text-destructive hover:text-destructive border-2 touch-manipulation"
            onClick={onCancel}
          >
            ✕
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Onglet Historique financier ───────────────────────────────────────────

type HistPeriod = "today" | "week" | "month" | "custom";
const HIST_PRESETS: { v: Exclude<HistPeriod, "custom">; l: string }[] = [
  { v: "today", l: "Aujourd'hui" },
  { v: "week",  l: "7 jours" },
  { v: "month", l: "30 jours" },
];
const PAY_LABELS: Record<string, string> = { cash: "Espèces", mtn_momo: "MTN MoMo", orange_money: "Orange Money" };
const PAY_COLORS: Record<string, string> = {
  cash:         "bg-emerald-500/15 text-emerald-700 border-emerald-400/40",
  mtn_momo:     "bg-yellow-500/15 text-yellow-700 border-yellow-400/40",
  orange_money: "bg-orange-500/15 text-orange-700 border-orange-400/40",
};

function histFrom(p: Exclude<HistPeriod, "custom">): { from: string; to: string } {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (p === "today") return { from: `${today}T00:00:00+01:00`, to: `${today}T23:59:59+01:00` };
  if (p === "week")  return { from: new Date(now.getTime() - 7  * 86400000).toISOString().slice(0, 10) + "T00:00:00+01:00", to: `${today}T23:59:59+01:00` };
  return { from: new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10) + "T00:00:00+01:00", to: `${today}T23:59:59+01:00` };
}

function HistoriqueTab() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [period, setPeriod]       = useState<HistPeriod>("today");
  const [customFrom, setCustomFrom] = useState(todayStr);
  const [customTo,   setCustomTo]   = useState(todayStr);
  const [applied, setApplied]     = useState<{ from: string; to: string } | null>(null);
  const [orders, setOrders]       = useState<ShawarmaOrder[]>([]);
  const [loading, setLoading]     = useState(false);
  const fromRef = useRef<HTMLInputElement>(null);

  const fetchHistory = async (from: string, to: string) => {
    setLoading(true);
    try {
      const data = await api.shawarma.orders({ from, to }) as ShawarmaOrder[];
      setOrders(data ?? []);
    } catch { toast.error("Erreur chargement historique"); }
    setLoading(false);
  };

  useEffect(() => {
    if (period === "custom") {
      if (applied) void fetchHistory(applied.from, `${applied.to.slice(0, 10)}T23:59:59`);
      return;
    }
    const { from, to } = histFrom(period);
    void fetchHistory(from, to);
  }, [period, applied]);

  // KPIs
  const delivered  = orders.filter((o) => o.status !== "cancelled");
  const cancelled  = orders.filter((o) => o.status === "cancelled");
  const totalCA    = delivered.reduce((s, o) => s + Number(o.total), 0);
  const avgTicket  = delivered.length > 0 ? totalCA / delivered.length : 0;
  const byPayment  = delivered.reduce<Record<string, number>>((acc, o) => {
    acc[o.payment_method] = (acc[o.payment_method] ?? 0) + Number(o.total);
    return acc;
  }, {});

  const customLabel = applied
    ? `${new Date(applied.from).toLocaleDateString("fr-FR")} → ${new Date(applied.to).toLocaleDateString("fr-FR")}`
    : null;

  return (
    <div className="p-4 space-y-5">
      {/* ── Barre de filtres ── */}
      <div className="flex flex-wrap gap-2 items-center">
        {HIST_PRESETS.map((p) => (
          <button
            key={p.v}
            onClick={() => { setPeriod(p.v); setApplied(null); }}
            className={cn(
              "px-3 py-1.5 rounded-lg text-sm font-bold border-2 transition-colors touch-manipulation",
              period === p.v
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background border-border text-muted-foreground hover:border-primary/40"
            )}
          >{p.l}</button>
        ))}
        <button
          onClick={() => { setPeriod("custom"); setTimeout(() => fromRef.current?.focus(), 50); }}
          className={cn(
            "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-bold border-2 transition-colors touch-manipulation",
            period === "custom"
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-background border-border text-muted-foreground hover:border-primary/40"
          )}
        >
          <CalendarRange className="h-3.5 w-3.5" />
          {period === "custom" && customLabel ? customLabel : "Personnalisé"}
        </button>
      </div>

      {/* ── Sélecteur de dates personnalisées ── */}
      {period === "custom" && (
        <div className="rounded-xl border-2 border-primary/20 bg-primary/5 px-4 py-3 flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-primary">Début</label>
            <input
              ref={fromRef}
              type="date"
              value={customFrom}
              max={customTo}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-9 rounded-lg border-2 border-border bg-background px-3 text-sm font-semibold w-40"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-primary">Fin</label>
            <input
              type="date"
              value={customTo}
              min={customFrom}
              max={todayStr}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-9 rounded-lg border-2 border-border bg-background px-3 text-sm font-semibold w-40"
            />
          </div>
          <Button
            size="sm"
            onClick={() => { if (customFrom && customTo) setApplied({ from: `${customFrom}T00:00:00`, to: customTo }); }}
            disabled={!customFrom || !customTo}
            className="h-9 font-bold"
          >Afficher</Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground font-semibold text-sm">Chargement…</div>
      ) : (
        <>
          {/* ── KPI Cards ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "CA période", value: formatXAF(totalCA), accent: true },
              { label: "Commandes livrées", value: String(delivered.length) },
              { label: "Ticket moyen", value: formatXAF(Math.round(avgTicket)) },
              { label: "Annulées", value: String(cancelled.length) },
            ].map(({ label, value, accent }) => (
              <div key={label} className={cn(
                "rounded-2xl border-2 px-4 py-4 space-y-1",
                accent ? "border-primary/30 bg-primary/5" : "border-border bg-secondary/30"
              )}>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className={cn("text-xl font-extrabold tabular-nums leading-tight", accent && "text-primary")}>{value}</p>
              </div>
            ))}
          </div>

          {/* ── Répartition par mode de paiement ── */}
          {Object.keys(byPayment).length > 0 && (
            <div className="rounded-2xl border-2 border-border bg-secondary/20 p-4 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Répartition paiements</p>
              <div className="flex flex-wrap gap-2">
                {Object.entries(byPayment).map(([pm, amount]) => (
                  <div key={pm} className={cn("flex items-center gap-2 rounded-xl border-2 px-3 py-2", PAY_COLORS[pm] ?? "bg-secondary border-border")}>
                    <span className="text-sm font-bold">{PAY_LABELS[pm] ?? pm}</span>
                    <span className="text-sm font-extrabold tabular-nums">{formatXAF(amount)}</span>
                    <span className="text-xs font-semibold opacity-70">
                      {totalCA > 0 ? `${Math.round((amount / totalCA) * 100)} %` : "—"}
                    </span>
                  </div>
                ))}
              </div>
              {/* Barre de progression visuelle */}
              {totalCA > 0 && (
                <div className="flex h-3 rounded-full overflow-hidden gap-0.5">
                  {Object.entries(byPayment).map(([pm, amount]) => (
                    <div
                      key={pm}
                      title={`${PAY_LABELS[pm] ?? pm} : ${Math.round((amount / totalCA) * 100)} %`}
                      className={cn("h-full transition-all", {
                        "bg-emerald-500": pm === "cash",
                        "bg-yellow-500":  pm === "mtn_momo",
                        "bg-orange-500":  pm === "orange_money",
                      })}
                      style={{ width: `${(amount / totalCA) * 100}%` }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Tableau des commandes ── */}
          {orders.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-border py-16 text-center text-muted-foreground font-semibold">
              Aucune commande sur cette période
            </div>
          ) : (
            <div className="rounded-2xl border-2 border-border overflow-hidden">
              {/* En-tête */}
              <div className="bg-secondary/60 grid grid-cols-[40px_1fr_1fr_90px_90px_80px] gap-2 px-4 py-3 text-[11px] font-extrabold uppercase tracking-wide text-muted-foreground">
                <span>#</span><span>Client / Note</span><span>Articles</span>
                <span className="text-right">Total</span><span>Paiement</span><span>Statut</span>
              </div>
              <div className="divide-y divide-border">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className={cn(
                      "grid grid-cols-[40px_1fr_1fr_90px_90px_80px] gap-2 px-4 py-3 text-sm items-start",
                      o.status === "cancelled" && "opacity-50"
                    )}
                  >
                    <span className="font-extrabold text-primary tabular-nums">#{o.order_number}</span>
                    <div className="min-w-0">
                      <p className="font-bold truncate">{o.customer_name ?? <span className="text-muted-foreground">Anonyme</span>}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(o.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      {(o.items ?? []).map((it, i) => (
                        <p key={i} className="text-xs font-semibold truncate">
                          {it.quantity}× {it.name}
                        </p>
                      ))}
                    </div>
                    <span className="text-right font-extrabold tabular-nums">{formatXAF(Number(o.total))}</span>
                    <span className={cn("text-xs font-bold px-1.5 py-1 rounded-lg border text-center", PAY_COLORS[o.payment_method] ?? "bg-secondary border-border")}>
                      {PAY_LABELS[o.payment_method] ?? o.payment_method}
                    </span>
                    <span className={cn("text-xs font-bold px-1.5 py-1 rounded-lg border text-center", STATUS_COLOR[o.status] ?? "bg-secondary border-border")}>
                      {STATUS_LABEL[o.status] ?? o.status}
                    </span>
                  </div>
                ))}
              </div>
              {/* Pied de tableau */}
              <div className="bg-secondary/40 grid grid-cols-[40px_1fr_1fr_90px_90px_80px] gap-2 px-4 py-3 text-sm font-extrabold border-t-2 border-border">
                <span />
                <span>{delivered.length} livrée{delivered.length > 1 ? "s" : ""}</span>
                <span />
                <span className="text-right text-primary">{formatXAF(totalCA)}</span>
                <span /><span />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Gestion menu ──────────────────────────────────────────────────────────
function MenuManager({ menu, onRefresh, canDelete }: { menu: MenuItem[]; onRefresh: () => void; canDelete: boolean }) {
  const [open, setOpen]       = useState(false);
  const [editing, setEditing] = useState<MenuItem | null>(null);

  const toggle = async (item: MenuItem) => {
    try { await api.shawarma.updateMenuItem(item.id, { available: !item.available }); onRefresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer cet article ?")) return;
    try { await api.shawarma.deleteMenuItem(id); toast.success("Supprimé"); onRefresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditing(null)} className="h-11 font-bold text-sm">
              <Plus className="h-4 w-4 mr-1.5" />Nouvel article
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle className="text-lg font-extrabold">{editing ? "Modifier" : "Nouvel article"}</DialogTitle></DialogHeader>
            <MenuItemForm initial={editing} onDone={() => { setOpen(false); setEditing(null); onRefresh(); }} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Cartes sur mobile au lieu du tableau */}
      <div className="space-y-3 sm:hidden">
        {menu.map((item) => (
          <div key={item.id} className="rounded-xl border-2 border-border p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-base">{item.name}</p>
                {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
                <p className="text-xs font-semibold text-muted-foreground mt-1">{CAT_LABELS[item.category] ?? item.category}</p>
              </div>
              <p className="font-extrabold text-lg tabular-nums text-primary shrink-0">{formatXAF(Number(item.price))}</p>
            </div>
            <div className="flex items-center justify-between">
              <button
                onClick={() => toggle(item)}
                className={cn("text-sm font-bold px-3 py-1.5 rounded-full border-2 transition-colors touch-manipulation",
                  item.available
                    ? "bg-green-500/10 text-green-700 border-green-500/40"
                    : "bg-secondary text-muted-foreground border-border"
                )}
              >
                {item.available ? "✓ Disponible" : "✗ Indisponible"}
              </button>
              <div className="flex gap-1">
                <button onClick={() => { setEditing(item); setOpen(true); }} className="p-2 text-muted-foreground hover:text-foreground touch-manipulation">✏️</button>
                {canDelete && (
                  <button onClick={() => onDelete(item.id)} className="p-2 text-muted-foreground hover:text-destructive touch-manipulation">
                    <Trash2 className="h-5 w-5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tableau sur desktop */}
      <Card className="overflow-hidden p-0 hidden sm:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-3 font-bold text-sm">Article</th>
              <th className="px-4 py-3 font-bold text-sm">Catégorie</th>
              <th className="px-4 py-3 font-bold text-sm hidden md:table-cell">Produit lié</th>
              <th className="px-4 py-3 font-bold text-sm text-right">Prix</th>
              <th className="px-4 py-3 font-bold text-sm text-center">Dispo</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {menu.map((item) => (
              <tr key={item.id} className="hover:bg-secondary/30">
                <td className="px-4 py-3">
                  <div className="font-bold text-sm">{item.name}</div>
                  {item.description && <div className="text-xs font-medium text-muted-foreground">{item.description}</div>}
                </td>
                <td className="px-4 py-3 font-semibold text-muted-foreground capitalize">
                  {CAT_LABELS[item.category] ?? item.category}
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  {item.product_name
                    ? <span className="text-xs font-bold bg-green-500/10 text-green-700 border border-green-500/30 rounded-full px-2 py-0.5">{item.product_name}</span>
                    : <span className="text-xs text-muted-foreground">—</span>}
                </td>
                <td className="px-4 py-3 text-right font-extrabold tabular-nums">{formatXAF(Number(item.price))}</td>
                <td className="px-4 py-3 text-center">
                  <button
                    onClick={() => toggle(item)}
                    className={cn("text-xs font-bold px-3 py-1 rounded-full border-2 transition-colors",
                      item.available
                        ? "bg-green-500/10 text-green-700 border-green-500/40"
                        : "bg-secondary text-muted-foreground border-border"
                    )}
                  >
                    {item.available ? "Oui" : "Non"}
                  </button>
                </td>
                <td className="px-4 py-3 text-right space-x-1">
                  <button onClick={() => { setEditing(item); setOpen(true); }} className="text-muted-foreground hover:text-foreground p-1.5">✏️</button>
                  {canDelete && (
                    <button onClick={() => onDelete(item.id)} className="text-muted-foreground hover:text-destructive p-1.5">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {menu.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-12 text-center font-semibold text-muted-foreground">Menu vide.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      {menu.length === 0 && (
        <div className="sm:hidden text-center py-12 text-base font-semibold text-muted-foreground">Menu vide.</div>
      )}
    </div>
  );
}

function MenuItemForm({ initial, onDone }: { initial: MenuItem | null; onDone: () => void }) {
  const [f, setF] = useState({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    category: initial?.category ?? "shawarma",
    price: Number(initial?.price ?? 0),
    available: initial?.available ?? true,
    product_id: initial?.product_id ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<{ id: string; name: string; category: string; unit: string }[]>([]);

  useEffect(() => {
    api.products.list({ limit: 500, active: true })
      .then((res: any) => setProducts(res?.data ?? []))
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      const payload = { ...f, description: f.description || undefined, product_id: f.product_id || null };
      if (initial) await api.shawarma.updateMenuItem(initial.id, payload);
      else await api.shawarma.createMenuItem(payload);
      toast.success(initial ? "Modifié" : "Créé"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label className="font-bold">Nom *</Label><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-11 font-semibold" /></div>
      <div className="space-y-1.5"><Label className="font-bold">Description</Label><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="h-11 font-semibold" /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label className="font-bold">Catégorie</Label>
          <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
            <SelectTrigger className="h-11 font-semibold"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="shawarma">Shawarma</SelectItem>
              <SelectItem value="assiette">Assiette</SelectItem>
              <SelectItem value="boisson">Boisson</SelectItem>
              <SelectItem value="autre">Autre</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label className="font-bold">Prix (FCFA) *</Label>
          <Input required type="number" min="0" step="1" value={f.price} onChange={(e) => setF({ ...f, price: Number(e.target.value) })} className="h-11 font-semibold" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className="font-bold">Produit lié (stock & rapports)</Label>
        <Select value={f.product_id || "__none__"} onValueChange={(v) => setF({ ...f, product_id: v === "__none__" ? "" : v })}>
          <SelectTrigger className="h-11 font-semibold"><SelectValue placeholder="Aucun produit lié" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">— Aucun produit lié —</SelectItem>
            {products.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.name} ({p.unit})</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" disabled={saving} className="w-full h-12 font-extrabold text-base">
        {saving ? "…" : initial ? "Mettre à jour" : "Créer"}
      </Button>
    </form>
  );
}

// ── ShawarmaChargesTab ────────────────────────────────────────────────────

type ShExpense = {
  id: string; category: string; module: string; description: string;
  amount: number; status: string; date_recorded: string; frequency: string;
  provider: string | null; notes: string | null;
};

type ShChargeForm = {
  category: string; description: string; amount: string;
  date_recorded: string; status: string; frequency: string;
  provider: string; notes: string;
};

const SH_CATS = [
  { v: "resources", l: "Personnel / Ressources" },
  { v: "equipment", l: "Équipements" },
  { v: "internet",  l: "Internet / Téléphone" },
  { v: "paper",     l: "Fournitures" },
  { v: "other",     l: "Autres charges" },
];
const SH_FREQS = [
  { v: "once",    l: "Ponctuel" },
  { v: "monthly", l: "Mensuel" },
  { v: "weekly",  l: "Hebdomadaire" },
  { v: "daily",   l: "Quotidien" },
  { v: "yearly",  l: "Annuel" },
];

function emptyShForm(): ShChargeForm {
  return { category: "other", description: "", amount: "", date_recorded: new Date().toISOString().slice(0, 10), status: "pending", frequency: "once", provider: "", notes: "" };
}

// ── Onglet Entrées ingrédients shawarma ──────────────────────────────────

type ShawarmaEntryItem = {
  id?: string;
  product_name: string;
  quantity: number;
  unit: string;
  purchase_price_per_unit: number;
  line_total: number;
  expiry_date: string | null;
};

type ShawarmaEntry = {
  id: string;
  entry_code: string;
  entry_date: string;
  supplier_name: string | null;
  status: string;
  notes: string | null;
  total_cost: number;
  items: ShawarmaEntryItem[];
};

type EntreeItemForm = { product_name: string; quantity: string; unit: string; price: string };
type EntreeForm = { entry_code: string; entry_date: string; notes: string; status: string; items: EntreeItemForm[] };

const SHA_ENTRY_STATUS = [
  { v: "active",   l: "Actif" },
  { v: "depleted", l: "Épuisé" },
  { v: "expired",  l: "Expiré" },
];

function emptyEntreeItem(): EntreeItemForm {
  return { product_name: "", quantity: "", unit: "unité", price: "" };
}

function makeEntreeForm(date: string): EntreeForm {
  const d    = date.replace(/-/g, "");
  const code = `SHA-${d}-${Math.floor(Math.random() * 9000) + 1000}`;
  return { entry_code: code, entry_date: date, notes: "", status: "active", items: [emptyEntreeItem()] };
}

function ShawarmaEntreesTab() {
  const today        = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const [from, setFrom]       = useState(firstOfMonth);
  const [to, setTo]           = useState(today);
  const [entries, setEntries] = useState<ShawarmaEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm]   = useState(false);
  const [editing, setEditing]     = useState<ShawarmaEntry | null>(null);
  const [form, setForm]           = useState<EntreeForm>(makeEntreeForm(today));
  const [saving, setSaving]       = useState(false);
  const [expanded, setExpanded]   = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.shawarma.entries.list({ from, to, limit: 200 }) as { data: ShawarmaEntry[] };
      setEntries(res.data ?? []);
    } catch { toast.error("Erreur chargement entrées"); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [from, to]);

  const openNew = () => { setEditing(null); setForm(makeEntreeForm(today)); setShowForm(true); };

  const openEdit = (e: ShawarmaEntry) => {
    setEditing(e);
    setForm({
      entry_code: e.entry_code,
      entry_date: e.entry_date.slice(0, 10),
      notes:      e.notes ?? "",
      status:     e.status,
      items:      e.items.map((it) => ({
        product_name: it.product_name,
        quantity:     String(it.quantity),
        unit:         it.unit,
        price:        String(it.purchase_price_per_unit),
      })),
    });
    setShowForm(true);
  };

  const addItem    = () => setForm((f) => ({ ...f, items: [...f.items, emptyEntreeItem()] }));
  const removeItem = (i: number) => setForm((f) => ({ ...f, items: f.items.filter((_, j) => j !== i) }));
  const updateItem = (i: number, patch: Partial<EntreeItemForm>) =>
    setForm((f) => ({ ...f, items: f.items.map((it, j) => j === i ? { ...it, ...patch } : it) }));

  const save = async () => {
    if (!form.entry_code.trim()) { toast.error("Code entrée requis"); return; }
    const validItems = form.items.filter((it) => it.product_name.trim() && Number(it.quantity) > 0 && Number(it.price) >= 0);
    if (!validItems.length) { toast.error("Ajoutez au moins un ingrédient valide"); return; }
    setSaving(true);
    const payload = {
      entry_code: form.entry_code.trim(),
      entry_date: form.entry_date,
      notes:      form.notes.trim() || undefined,
      status:     form.status,
      items:      validItems.map((it) => ({
        product_name:           it.product_name.trim(),
        quantity:               Number(it.quantity),
        unit:                   it.unit || "unité",
        purchase_price_per_unit: Number(it.price),
      })),
    };
    try {
      if (editing) {
        await api.shawarma.entries.update(editing.id, payload);
        toast.success("Entrée mise à jour");
      } else {
        await api.shawarma.entries.create(payload);
        toast.success("Entrée enregistrée");
      }
      setShowForm(false);
      void load();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  const del = async (id: string) => {
    if (!confirm("Supprimer cette entrée et ses ingrédients ?")) return;
    try { await api.shawarma.entries.delete(id); toast.success("Supprimée"); void load(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
  };

  const totalCost = entries.reduce((s, e) => s + Number(e.total_cost), 0);

  return (
    <div className="space-y-4 max-w-2xl mx-auto p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Entrées ingrédients 🥙</h2>
        <Button size="sm" onClick={openNew}><Plus className="h-4 w-4 mr-1" />Nouvelle entrée</Button>
      </div>

      {/* Filtres période */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 p-3">
        <CalendarRange className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
        <div className="flex items-center gap-2 flex-wrap">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-36 h-8 text-xs" />
          <span className="text-muted-foreground text-xs">→</span>
          <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="w-36 h-8 text-xs" />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/20 p-3 text-center">
          <div className="text-xs text-orange-700 dark:text-orange-400 font-semibold uppercase">Coût total achats</div>
          <div className="text-xl font-bold tabular-nums text-orange-700 dark:text-orange-400">{formatXAF(totalCost)}</div>
        </div>
        <div className="rounded-xl border border-border bg-secondary/30 p-3 text-center">
          <div className="text-xs text-muted-foreground font-semibold uppercase">Entrées</div>
          <div className="text-xl font-bold tabular-nums">{entries.length}</div>
        </div>
      </div>

      {/* Liste */}
      <div className="rounded-xl border border-border overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Chargement…</div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            <p className="mb-2">Aucune entrée sur cette période.</p>
            <Button size="sm" variant="outline" onClick={openNew}><Plus className="h-3.5 w-3.5 mr-1" />Ajouter</Button>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {entries.map((e) => (
              <div key={e.id}>
                <div
                  className="px-4 py-3 flex items-start justify-between gap-3 cursor-pointer hover:bg-secondary/30 transition-colors"
                  onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm">{e.entry_code}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(e.entry_date).toLocaleDateString("fr-FR")}
                      {e.supplier_name && ` · ${e.supplier_name}`}
                      {" · "}
                      <span className={cn("font-semibold", e.status === "active" ? "text-green-600" : "text-muted-foreground")}>
                        {SHA_ENTRY_STATUS.find((s) => s.v === e.status)?.l ?? e.status}
                      </span>
                    </div>
                    {e.notes && <div className="text-xs text-muted-foreground mt-0.5 italic">{e.notes}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold tabular-nums text-sm">{formatXAF(Number(e.total_cost))}</div>
                    <div className="text-xs text-muted-foreground">{e.items.length} article{e.items.length > 1 ? "s" : ""}</div>
                  </div>
                  <div className="flex gap-1 shrink-0" onClick={(ev) => ev.stopPropagation()}>
                    <button onClick={() => openEdit(e)} className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-secondary">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => void del(e.id)} className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {expanded === e.id && (
                  <div className="px-4 pb-3 bg-secondary/10">
                    <div className="rounded-lg border border-border overflow-hidden text-xs">
                      <div className="bg-secondary/60 grid grid-cols-[1fr_60px_60px_80px] gap-2 px-3 py-2 font-bold text-muted-foreground uppercase tracking-wide">
                        <span>Ingrédient</span><span className="text-right">Qté</span><span>Unité</span><span className="text-right">Total</span>
                      </div>
                      {e.items.map((it, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_60px_60px_80px] gap-2 px-3 py-2 border-t border-border">
                          <span className="font-semibold">{it.product_name}</span>
                          <span className="text-right tabular-nums">{it.quantity}</span>
                          <span>{it.unit}</span>
                          <span className="text-right font-bold tabular-nums">{formatXAF(Number(it.line_total))}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dialog formulaire */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 overflow-y-auto py-8"
          onClick={() => setShowForm(false)}
        >
          <div
            className="bg-background rounded-2xl border border-border shadow-2xl w-full max-w-lg mx-4 p-5 space-y-4 my-auto"
            onClick={(ev) => ev.stopPropagation()}
          >
            <h3 className="font-bold text-base">{editing ? "Modifier l'entrée" : "Nouvelle entrée ingrédients"}</h3>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Code entrée *</label>
                <Input value={form.entry_code} onChange={(e) => setForm((f) => ({ ...f, entry_code: e.target.value }))} placeholder="SHA-20240101-1234" className="h-9 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Date</label>
                <Input type="date" value={form.entry_date} max={today} onChange={(e) => setForm((f) => ({ ...f, entry_date: e.target.value }))} className="h-9 text-sm" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Statut</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  {SHA_ENTRY_STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Notes</label>
                <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Optionnel" className="h-9 text-sm" />
              </div>
            </div>

            {/* Lignes d'ingrédients */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wide">Ingrédients</label>
                <button onClick={addItem} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                  <Plus className="h-3 w-3" />Ajouter
                </button>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {form.items.map((it, i) => (
                  <div key={i} className="rounded-lg border border-border p-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        placeholder="Nom ingrédient *"
                        value={it.product_name}
                        onChange={(e) => updateItem(i, { product_name: e.target.value })}
                        className="h-8 text-sm flex-1"
                      />
                      {form.items.length > 1 && (
                        <button onClick={() => removeItem(i)} className="text-muted-foreground hover:text-destructive shrink-0">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Input type="number" min="0" step="any" placeholder="Qté *" value={it.quantity} onChange={(e) => updateItem(i, { quantity: e.target.value })} className="h-8 text-sm" />
                      <Input placeholder="Unité" value={it.unit} onChange={(e) => updateItem(i, { unit: e.target.value })} className="h-8 text-sm" />
                      <Input type="number" min="0" step="1" placeholder="Prix/unité *" value={it.price} onChange={(e) => updateItem(i, { price: e.target.value })} className="h-8 text-sm" />
                    </div>
                    {Number(it.quantity) > 0 && Number(it.price) >= 0 && it.product_name.trim() && (
                      <div className="text-xs text-right text-muted-foreground font-semibold">
                        Total : {formatXAF(Math.round(Number(it.quantity) * Number(it.price)))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {form.items.some((it) => it.product_name.trim() && Number(it.quantity) > 0) && (
                <div className="text-sm font-bold text-right border-t border-border pt-2">
                  Coût total : {formatXAF(Math.round(form.items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.price) || 0), 0)))}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <Button variant="outline" onClick={() => setShowForm(false)} className="flex-1" disabled={saving}>Annuler</Button>
              <Button onClick={() => void save()} className="flex-1" disabled={saving}>
                {saving ? "…" : editing ? "Mettre à jour" : "Enregistrer"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShawarmaChargesTab({ canEdit }: { canEdit: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const firstOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const [from, setFrom] = useState(firstOfMonth);
  const [to, setTo]     = useState(today);
  const [expenses, setExpenses] = useState<ShExpense[]>([]);
  const [loading, setLoading]   = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing]   = useState<ShExpense | null>(null);
  const [form, setForm]         = useState<ShChargeForm>(emptyShForm());
  const [saving, setSaving]     = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.operatingExpenses.list({ module: "shawarma", from, to, limit: 200 }) as { data: ShExpense[] };
      setExpenses(res.data ?? []);
    } catch { toast.error("Erreur chargement charges"); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [from, to]);

  const openNew = () => { setEditing(null); setForm(emptyShForm()); setShowForm(true); };
  const openEdit = (exp: ShExpense) => {
    setEditing(exp);
    setForm({ category: exp.category, description: exp.description, amount: String(exp.amount), date_recorded: exp.date_recorded?.slice(0, 10) ?? today, status: exp.status, frequency: exp.frequency, provider: exp.provider ?? "", notes: exp.notes ?? "" });
    setShowForm(true);
  };

  const save = async () => {
    if (!form.description.trim() || !form.amount || Number(form.amount) <= 0) { toast.error("Remplissez description et montant"); return; }
    setSaving(true);
    const payload = { category: form.category, module: "shawarma", description: form.description.trim(), amount: Number(form.amount), frequency: form.frequency, date_recorded: form.date_recorded, status: form.status, provider: form.provider.trim() || undefined, notes: form.notes.trim() || undefined };
    try {
      if (editing) { await api.operatingExpenses.update(editing.id, payload); toast.success("Charge mise à jour"); }
      else { await api.operatingExpenses.create(payload); toast.success("Charge enregistrée"); }
      setShowForm(false);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  const del = async (id: string) => {
    if (!confirm("Supprimer cette charge ?")) return;
    try { await api.operatingExpenses.delete(id); toast.success("Supprimée"); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const updateStatus = async (id: string, status: string) => {
    try { await api.operatingExpenses.updateStatus(id, status); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const totalPaid    = expenses.filter((e) => e.status === "paid").reduce((s, e) => s + Number(e.amount), 0);
  const totalPending = expenses.filter((e) => e.status !== "paid").reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">Charges Shawarma 🥙</h2>
        {canEdit && (
          <Button size="sm" onClick={openNew}><Plus className="h-4 w-4 mr-1" />Nouvelle charge</Button>
        )}
      </div>

      {/* Filtres période */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 p-3">
        <CalendarRange className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
        <div className="flex items-center gap-2 flex-wrap">
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-36 h-8 text-xs" />
          <span className="text-muted-foreground text-xs">→</span>
          <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="w-36 h-8 text-xs" />
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/20 p-3 text-center">
          <div className="text-xs text-orange-700 dark:text-orange-400 font-semibold uppercase">Charges payées</div>
          <div className="text-xl font-bold tabular-nums text-orange-700 dark:text-orange-400">{formatXAF(totalPaid)}</div>
        </div>
        <div className="rounded-xl border border-border bg-secondary/30 p-3 text-center">
          <div className="text-xs text-muted-foreground font-semibold uppercase">En attente</div>
          <div className="text-xl font-bold tabular-nums">{formatXAF(totalPending)}</div>
        </div>
      </div>

      {/* Liste */}
      <div className="rounded-xl border border-border overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Chargement…</div>
        ) : expenses.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground">
            <p className="mb-2">Aucune charge shawarma sur cette période.</p>
            {canEdit && <Button size="sm" variant="outline" onClick={openNew}><Plus className="h-3.5 w-3.5 mr-1" />Ajouter</Button>}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {expenses.map((exp) => (
              <div key={exp.id} className="px-4 py-3 flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{exp.description}</div>
                  <div className="text-xs text-muted-foreground">
                    {SH_CATS.find((c) => c.v === exp.category)?.l ?? exp.category} · {new Date(exp.date_recorded).toLocaleDateString("fr-FR")}
                    {exp.provider && ` · ${exp.provider}`}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold tabular-nums text-sm">{formatXAF(Number(exp.amount))}</div>
                  {canEdit ? (
                    <select
                      value={exp.status}
                      onChange={(e) => void updateStatus(exp.id, e.target.value)}
                      className={`text-xs mt-0.5 rounded px-1.5 py-0.5 border font-semibold ${exp.status === "paid" ? "text-green-700 border-green-300 bg-green-50 dark:bg-green-950/30 dark:text-green-400" : exp.status === "overdue" ? "text-red-700 border-red-300 bg-red-50 dark:bg-red-950/30 dark:text-red-400" : "text-amber-700 border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400"}`}
                    >
                      <option value="pending">En attente</option>
                      <option value="paid">Payé</option>
                      <option value="overdue">En retard</option>
                    </select>
                  ) : (
                    <span className={`text-xs ${exp.status === "paid" ? "text-green-600" : "text-muted-foreground"}`}>
                      {exp.status === "paid" ? "Payé" : exp.status === "overdue" ? "En retard" : "En attente"}
                    </span>
                  )}
                </div>
                {canEdit && (
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => openEdit(exp)} className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-secondary">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => void del(exp.id)} className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Dialog formulaire */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowForm(false)}>
          <div className="bg-background rounded-2xl border border-border shadow-2xl w-full max-w-md mx-4 p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-base">{editing ? "Modifier la charge" : "Nouvelle charge shawarma"}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Catégorie</label>
                <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  {SH_CATS.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Statut</label>
                <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="pending">En attente</option>
                  <option value="paid">Payé</option>
                  <option value="overdue">En retard</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Description *</label>
              <Input autoFocus value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Ex: Achat pain, sauce, emballages…" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Montant (XAF) *</label>
                <Input type="number" min="1" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} placeholder="25000" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Fréquence</label>
                <select value={form.frequency} onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  {SH_FREQS.map((f) => <option key={f.v} value={f.v}>{f.l}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Date</label>
                <Input type="date" value={form.date_recorded} onChange={(e) => setForm((f) => ({ ...f, date_recorded: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground">Fournisseur</label>
                <Input value={form.provider} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))} placeholder="Optionnel" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Notes</label>
              <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Optionnel" />
            </div>
            <div className="flex gap-2 pt-1">
              <Button variant="outline" onClick={() => setShowForm(false)} className="flex-1" disabled={saving}>Annuler</Button>
              <Button onClick={() => void save()} className="flex-1" disabled={saving}>
                {saving ? "…" : editing ? "Mettre à jour" : "Enregistrer"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Commande saisie après coup (coupure de courant) : date de vente retenue
function SaleDateBadge({ date }: { date: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-bold rounded-full px-2 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700 shrink-0">
      <CalendarClock className="h-3 w-3" />{new Date(date).toLocaleDateString("fr-FR")}
    </span>
  );
}
