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
import { Plus, Minus, Trash2, ShoppingBag, LayoutGrid, UtensilsCrossed, ShoppingCart, LogOut, RefreshCw, ChevronDown } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shawarma-stand")({ component: ShawarmaPage });

type MenuItem  = { id: string; name: string; description: string | null; category: string; price: number; available: boolean; product_id: string | null; product_name: string | null };
type CartItem  = { menu_item_id: string; name: string; quantity: number; unit_price: number };
type OrderItem = { id: string; name: string; quantity: number; unit_price: number; subtotal: number };
type ShawarmaOrder = { id: string; order_number: number; customer_name: string | null; total: number; payment_method: string; status: string; note: string | null; created_at: string; items: OrderItem[] };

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

type Tab = "order" | "kanban" | "menu";

function ShawarmaPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canManageMenu = user?.role === "admin";

  const [tab, setTab]           = useState<Tab>("order");
  const [menu, setMenu]         = useState<MenuItem[]>([]);
  const [orders, setOrders]     = useState<ShawarmaOrder[]>([]);
  const [cart, setCart]         = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [payment, setPayment]   = useState("cash");
  const [submitting, setSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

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
      const res = await api.shawarma.createOrder({ customer_name: customerName || undefined, items: cart, payment_method: payment }) as ShawarmaOrder;
      toast.success(`Commande #${res.order_number} enregistrée !`);
      setCart([]); setCustomerName(""); setPayment("cash"); setCartOpen(false);
      void loadOrders();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  const advanceStatus = async (order: ShawarmaOrder) => {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    try { await api.shawarma.updateOrder(order.id, next); void loadOrders(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const cancelOrder = async (order: ShawarmaOrder) => {
    if (!confirm(`Annuler la commande #${order.order_number} ?`)) return;
    try { await api.shawarma.updateOrder(order.id, "cancelled"); void loadOrders(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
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
      <Button
        className="w-full h-14 text-lg font-extrabold"
        disabled={!cart.length || submitting}
        onClick={() => { void submitOrder(); }}
      >
        {submitting ? "Enregistrement…" : cart.length ? `Valider — ${formatXAF(cartTotal)}` : "Panier vide"}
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
          <TabBtn active={tab === "menu"} onClick={() => setTab("menu")}>
            <UtensilsCrossed className="h-4 w-4" />
            <span>Menu</span>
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
                      <div key={order.id} className="rounded-xl border-2 border-border bg-secondary/30 p-4 opacity-75">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-extrabold text-xl font-mono">#{order.order_number}</span>
                          <span className={cn("text-xs font-bold px-2 py-1 rounded-full border-2", STATUS_COLOR[order.status])}>
                            {STATUS_LABEL[order.status]}
                          </span>
                        </div>
                        {order.customer_name && (
                          <p className="font-semibold text-sm text-muted-foreground">{order.customer_name}</p>
                        )}
                        <p className="font-extrabold text-base tabular-nums mt-1">{formatXAF(order.total)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Onglet Menu admin ─────────────────────────────────────── */}
        {tab === "menu" && canManageMenu && (
          <div className="p-4">
            <MenuManager menu={menu} onRefresh={loadMenu} />
          </div>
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

// ── Gestion menu ──────────────────────────────────────────────────────────
function MenuManager({ menu, onRefresh }: { menu: MenuItem[]; onRefresh: () => void }) {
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
                <button onClick={() => onDelete(item.id)} className="p-2 text-muted-foreground hover:text-destructive touch-manipulation">
                  <Trash2 className="h-5 w-5" />
                </button>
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
                  <button onClick={() => onDelete(item.id)} className="text-muted-foreground hover:text-destructive p-1.5">
                    <Trash2 className="h-4 w-4" />
                  </button>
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
