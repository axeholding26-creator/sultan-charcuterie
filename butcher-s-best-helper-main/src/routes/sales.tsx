import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, Plus, Receipt, Search, Percent, Lock, UserPlus, X, Star, Printer, UtensilsCrossed, ShoppingCart, ClipboardList } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { printReceipt, printReceiptDual, printZReport } from "@/lib/print-receipt";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/sales")({ component: SalesPage });

type Product = { id: string; name: string; unit: string; sale_price: number; stock_quantity: number; category: string; active: boolean };
type CartItem = { product: Product; quantity: number; discountPct: number };
type RecentSale = { id: string; total: number; payment_method: string; created_at: string };
type Customer = { id: string; full_name: string; phone: string | null; whatsapp: string | null; loyalty_points: number };
type ShopSettings = { loyalty_unit_amount: number; loyalty_points_per_unit: number; loyalty_point_value: number; shop_name: string; phone: string | null; whatsapp: string | null; address: string | null };
type ShawarmaOrderItem = { id: string; name: string; quantity: number; unit_price: number; subtotal: number };
type ShawarmaOrder = { id: string; order_number: number; customer_name: string | null; total: number; payment_method: string; status: string; created_at: string; items: ShawarmaOrderItem[] };
type ShopOrderItem = { product_name: string; unit: string; quantity: number; unit_price: number; subtotal: number };
type ShopOrder = { id: string; order_number: number; customer_name: string | null; note: string | null; total: number; payment_method: string; status: string; created_at: string; items: ShopOrderItem[] };

function SalesPage() {
  const { user, signOut } = useAuth();
  const [printingZ, setPrintingZ] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [payment, setPayment] = useState("cash");
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [closing, setClosing] = useState(false);
  const [zReport, setZReport] = useState<null | { count: number; total: number; byMethod: Record<string, { count: number; total: number }>; from: Date }>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [pointsToUse, setPointsToUse] = useState(0);
  const [settings, setSettings] = useState<ShopSettings>({ loyalty_unit_amount: 100, loyalty_points_per_unit: 1, loyalty_point_value: 50, shop_name: "Sultan Charcuterie", phone: null, whatsapp: null, address: null });
  const [autoPrint, setAutoPrint] = useState(true);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [newCustomerMode, setNewCustomerMode] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerWhatsapp, setNewCustomerWhatsapp] = useState("");
  const [creatingCustomer, setCreatingCustomer] = useState(false);
  const [shawarmaOrders, setShawarmaOrders] = useState<ShawarmaOrder[]>([]);
  const [shawarmaPayments, setShawarmaPayments] = useState<Record<string, string>>({});
  const [shopOrdersList, setShopOrdersList] = useState<ShopOrder[]>([]);
  const [shopPayments, setShopPayments] = useState<Record<string, string>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (window.innerWidth >= 1024) searchRef.current?.focus(); }, []);

  const load = async () => {
    const [p, s, c, st, sw, so] = await Promise.allSettled([
      api.products.list({ limit: 500 }) as Promise<{ data: Product[] }>,
      api.sales.list({ limit: 8 }) as Promise<{ data: RecentSale[] }>,
      api.customers.list({ limit: 500 }) as Promise<{ data: Customer[] }>,
      api.settings.get() as Promise<ShopSettings>,
      api.shawarma.orders() as Promise<ShawarmaOrder[]>,
      api.shopOrders.list('pending') as Promise<ShopOrder[]>,
    ]);
    if (p.status === 'fulfilled') setProducts((p.value.data ?? []).filter((pr) => pr.active !== false));
    if (s.status === 'fulfilled') setRecent(s.value.data ?? []);
    if (c.status === 'fulfilled') setCustomers(c.value.data ?? []);
    if (st.status === 'fulfilled' && st.value) setSettings(st.value);
    if (sw.status === 'fulfilled') {
      const active = (sw.value ?? []).filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
      setShawarmaOrders(active);
    }
    if (so.status === 'fulfilled') setShopOrdersList(so.value ?? []);
  };
  useEffect(() => { void load(); }, []);

  // Polling toutes les 5s pour les nouvelles commandes en attente
  useEffect(() => {
    const interval = setInterval(async () => {
      const [sw, so] = await Promise.allSettled([
        api.shawarma.orders() as Promise<ShawarmaOrder[]>,
        api.shopOrders.list('pending') as Promise<ShopOrder[]>,
      ]);
      if (sw.status === 'fulfilled') {
        const active = (sw.value ?? []).filter((o) => o.status !== 'delivered' && o.status !== 'cancelled');
        setShawarmaOrders(active);
      }
      if (so.status === 'fulfilled') setShopOrdersList(so.value ?? []);
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q) || (p.category ?? "").toLowerCase().includes(q));
  }, [products, search]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 50);
    return customers.filter((c) => c.full_name.toLowerCase().includes(q) || (c.phone ?? "").includes(q) || (c.whatsapp ?? "").includes(q)).slice(0, 50);
  }, [customers, customerSearch]);

  const lineTotal = (c: CartItem) => c.product.sale_price * c.quantity * (1 - c.discountPct / 100);
  const subtotal = cart.reduce((s, c) => s + lineTotal(c), 0);
  const afterGlobal = subtotal * (1 - globalDiscount / 100);
  const pointsDiscount = pointsToUse * settings.loyalty_point_value;
  const total = Math.max(0, afterGlobal - pointsDiscount);
  const maxUsablePoints = customer ? Math.min(customer.loyalty_points, Math.floor(afterGlobal / settings.loyalty_point_value)) : 0;

  const addToCart = (p: Product) => {
    setCart((prev) => {
      const i = prev.findIndex((c) => c.product.id === p.id);
      if (i >= 0) { const next = [...prev]; next[i] = { ...next[i], quantity: next[i].quantity + 1 }; return next; }
      return [...prev, { product: p, quantity: 1, discountPct: 0 }];
    });
    setSearch(""); if (window.innerWidth >= 1024) searchRef.current?.focus();
  };
  const updateQty = (id: string, q: number) => setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, quantity: q } : c)));
  const updateDiscount = (id: string, d: number) => setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, discountPct: Math.max(0, Math.min(100, d)) } : c)));
  const remove = (id: string) => setCart((prev) => prev.filter((c) => c.product.id !== id));

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && filtered[0]) addToCart(filtered[0]);
    else if (e.key === "Escape") setSearch("");
  };

  const checkout = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    const globalDiscountAmount = Number((subtotal - afterGlobal).toFixed(0));
    const items = cart.map((c) => ({
      product_id: c.product.id,
      quantity: c.quantity,
      unit_price: Number((c.product.sale_price * (1 - c.discountPct / 100)).toFixed(0)),
    }));
    try {
      const res = await api.sales.create({
        customer_id: customer?.id ?? undefined,
        items,
        discount: globalDiscountAmount,
        payment_method: payment,
        points_used: pointsToUse,
      }) as { sale: { id: string; points_earned: number; created_at: string }; receipt: Record<string, unknown> };

      toast.success(`Vente enregistrée — ${formatXAF(total)}`);

      if (autoPrint && res.receipt) {
        const r = res.receipt as any;
        printReceiptDual({
          shop: r.shop,
          saleId: r.sale_id,
          createdAt: new Date(r.created_at),
          items: r.items,
          subtotal: r.subtotal,
          discount: (r.discount ?? 0) + (r.loyalty_discount ?? 0),
          pointsUsed: r.points_used ?? 0,
          pointsEarned: r.points_earned ?? 0,
          total: r.total,
          paymentLabel: paymentLabel(r.payment_method),
          customerName: r.customer_name ?? null,
          cashier: user?.full_name ?? null,
          cashierEmail: user?.email ?? null,
        });
      }

      setCart([]); setGlobalDiscount(0); setPointsToUse(0); setCustomer(null);
      void load(); if (window.innerWidth >= 1024) searchRef.current?.focus();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  const encaisserShawarma = async (order: ShawarmaOrder) => {
    const pm = shawarmaPayments[order.id] ?? order.payment_method;
    try {
      await api.shawarma.checkout(order.id, pm);
      toast.success(`Commande #${order.order_number} encaissée — ${formatXAF(Number(order.total))}`);
      if (autoPrint) {
        const items = (order.items ?? []).map((i) => ({
          name: i.name,
          unit: 'pcs',
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          subtotal: Number(i.subtotal),
        }));
        const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
        printReceiptDual({
          shop: { shop_name: settings.shop_name, phone: settings.phone, whatsapp: settings.whatsapp, address: settings.address },
          saleId: order.id,
          createdAt: new Date(),
          items,
          subtotal,
          discount: 0,
          pointsUsed: 0,
          pointsEarned: 0,
          total: Number(order.total),
          paymentLabel: paymentLabel(pm),
          customerName: order.customer_name ?? null,
          cashier: user?.full_name ?? null,
          cashierEmail: user?.email ?? null,
        });
      }
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const encaisserShopOrder = async (order: ShopOrder) => {
    const pm = shopPayments[order.id] ?? order.payment_method;
    try {
      await api.shopOrders.checkout(order.id, pm);
      toast.success(`Commande #${order.order_number} encaissée — ${formatXAF(Number(order.total))}`);
      if (autoPrint) {
        const items = (order.items ?? []).map((i) => ({
          name: i.product_name,
          unit: i.unit,
          quantity: Number(i.quantity),
          unit_price: Number(i.unit_price),
          subtotal: Number(i.subtotal),
        }));
        const subtotal = items.reduce((s, i) => s + i.subtotal, 0);
        printReceiptDual({
          shop: { shop_name: settings.shop_name, phone: settings.phone, whatsapp: settings.whatsapp, address: settings.address },
          saleId: order.id,
          createdAt: new Date(),
          items,
          subtotal,
          discount: 0,
          pointsUsed: 0,
          pointsEarned: 0,
          total: Number(order.total),
          paymentLabel: paymentLabel(pm),
          customerName: order.customer_name ?? null,
          cashier: user?.full_name ?? null,
          cashierEmail: user?.email ?? null,
        });
      }
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const closeRegister = async () => {
    setClosing(true);
    const from = new Date(); from.setHours(0, 0, 0, 0);
    try {
      const [res, swSummary] = await Promise.all([
        api.sales.list({ from: from.toISOString(), limit: 200 }) as Promise<{ data: { total: number; payment_method: string }[] }>,
        api.shawarma.summary() as Promise<{ total_orders: number; total_revenue: number; by_payment_method: Record<string, number> }>,
      ]);
      const rows = res.data ?? [];
      const byMethod: Record<string, { count: number; total: number }> = {};
      let totalAmt = 0;
      for (const r of rows) {
        const m = r.payment_method ?? "cash";
        byMethod[m] = byMethod[m] ?? { count: 0, total: 0 };
        byMethod[m].count += 1;
        byMethod[m].total += Number(r.total);
        totalAmt += Number(r.total);
      }
      // Inclure les commandes shawarma livrées
      for (const [m, amt] of Object.entries(swSummary?.by_payment_method ?? {})) {
        byMethod[`sw_${m}`] = byMethod[`sw_${m}`] ?? { count: 0, total: 0 };
        byMethod[`sw_${m}`].count += 0;
        byMethod[`sw_${m}`].total += Number(amt);
        totalAmt += Number(amt);
      }
      setZReport({ count: rows.length + (swSummary?.total_orders ?? 0), total: totalAmt, byMethod, from });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setClosing(false);
  };

  const paymentLabel = (m: string) => {
    const key = m.replace(/^sw_/, '');
    const prefix = m.startsWith('sw_') ? 'Shawarma — ' : '';
    const label = key === "cash" ? "Espèces" : key === "card" ? "Carte" : key === "mtn_momo" ? "MTN Mobile Money" : key === "orange_money" ? "Orange Money" : key === "transfer" ? "Virement" : key;
    return prefix + label;
  };

  const reprintSale = async (saleId: string) => {
    try {
      const sale = await api.sales.get(saleId) as any;
      if (!sale) { toast.error("Vente introuvable"); return; }
      const receiptItems = (sale.sale_items ?? []).map((i: any) => ({
        name: i.product_name,
        unit: i.unit ?? "u",
        quantity: Number(i.quantity),
        unit_price: Number(i.unit_price),
        subtotal: Number(i.subtotal),
      }));
      const sub = receiptItems.reduce((s: number, x: any) => s + x.subtotal, 0);
      printReceipt({
        shop: { shop_name: settings.shop_name, phone: settings.phone, whatsapp: settings.whatsapp, address: settings.address },
        saleId: sale.id,
        createdAt: new Date(sale.created_at),
        items: receiptItems,
        subtotal: sub,
        discount: Number(sale.discount ?? 0),
        pointsUsed: Number(sale.points_used ?? 0),
        pointsEarned: Number(sale.points_earned ?? 0),
        total: Number(sale.total),
        paymentLabel: paymentLabel(sale.payment_method),
        customerName: sale.customers?.full_name ?? null,
        cashier: user?.full_name ?? null,
        cashierEmail: user?.email ?? null,
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const closeCustomerPicker = () => {
    setCustomerPickerOpen(false);
    setNewCustomerMode(false);
    setNewCustomerName("");
    setNewCustomerPhone("");
    setNewCustomerWhatsapp("");
  };

  const createAndSelectCustomer = async () => {
    if (!newCustomerName.trim()) return;
    setCreatingCustomer(true);
    try {
      const data = await api.customers.create({
        full_name: newCustomerName.trim(),
        phone: newCustomerPhone.trim() || null,
        whatsapp: newCustomerWhatsapp.trim() || null,
      }) as Customer;
      setCustomer({ id: data.id, full_name: data.full_name, phone: data.phone, whatsapp: data.whatsapp, loyalty_points: 0 });
      closeCustomerPicker();
      void load();
      toast.success(`Client "${data.full_name}" créé et sélectionné`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setCreatingCustomer(false);
  };

  const cartContent = (
    <>
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold">Panier</h2>
        {!customer ? (
          <Button size="sm" onClick={() => setCustomerPickerOpen(true)} className="bg-amber-500 hover:bg-amber-600 text-white border-0">
            <UserPlus className="h-3.5 w-3.5 mr-1.5" /> Lier un client
          </Button>
        ) : (
          <button onClick={() => { setCustomer(null); setPointsToUse(0); }} className="text-xs text-muted-foreground hover:text-destructive flex items-center gap-1">
            <X className="h-3 w-3" /> Retirer
          </button>
        )}
      </div>
      {customer && (
        <div className="rounded-md bg-secondary/50 px-3 py-2 mb-3 text-sm">
          <div className="font-medium truncate">{customer.full_name}</div>
          <div className="text-xs text-muted-foreground flex items-center gap-1"><Star className="h-3 w-3 fill-current text-primary" />{customer.loyalty_points} points disponibles</div>
        </div>
      )}
      {cart.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">Sélectionnez un produit pour commencer.</p>
      ) : (
        <div className="space-y-3">
          {cart.map((c) => (
            <div key={c.product.id} className="space-y-1.5 pb-2 border-b border-border/60 last:border-0 last:pb-0">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{c.product.name}</div>
                  <div className="text-xs text-muted-foreground">{formatXAF(c.product.sale_price)}/{c.product.unit}</div>
                </div>
                <button onClick={() => remove(c.product.id)} className="text-muted-foreground hover:text-destructive p-1"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground w-8">Qté</span>
                <Input type="number" step="0.01" value={c.quantity} onChange={(e) => updateQty(c.product.id, Number(e.target.value))} className="h-7 flex-1" />
                <span className="text-muted-foreground w-8 text-right">Rem.</span>
                <div className="relative w-14">
                  <Input type="number" step="1" min="0" max="100" value={c.discountPct} onChange={(e) => updateDiscount(c.product.id, Number(e.target.value))} className="h-7 pr-5" />
                  <Percent className="absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                </div>
                <span className="font-medium tabular-nums w-20 text-right">{formatXAF(lineTotal(c))}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="border-t border-border mt-5 pt-4 space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Sous-total</span>
          <span className="tabular-nums">{formatXAF(subtotal)}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">Remise globale</span>
          <div className="relative w-20">
            <Input type="number" min="0" max="100" step="1" value={globalDiscount} onChange={(e) => setGlobalDiscount(Math.max(0, Math.min(100, Number(e.target.value))))} className="h-8 pr-6" />
            <Percent className="absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
          </div>
        </div>
        {customer && customer.loyalty_points > 0 && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-muted-foreground flex items-center gap-1"><Star className="h-3 w-3" /> Points utilisés</span>
            <Input type="number" min="0" max={maxUsablePoints} step="1" value={pointsToUse} onChange={(e) => setPointsToUse(Math.max(0, Math.min(maxUsablePoints, Number(e.target.value))))} className="h-8 w-20" />
          </div>
        )}
        {pointsToUse > 0 && (
          <div className="flex items-center justify-between text-sm text-primary">
            <span>Remise fidélité</span>
            <span className="tabular-nums">- {formatXAF(pointsDiscount)}</span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Total à payer</span>
          <span className="text-2xl font-semibold tracking-tight tabular-nums text-primary">{formatXAF(total)}</span>
        </div>
        <Select value={payment} onValueChange={setPayment}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">Espèces</SelectItem>
            <SelectItem value="mtn_momo">MTN Mobile Money</SelectItem>
            <SelectItem value="orange_money">Orange Money</SelectItem>
            <SelectItem value="card">Carte bancaire</SelectItem>
            <SelectItem value="transfer">Virement</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={() => { checkout(); setCartOpen(false); }} disabled={cart.length === 0 || submitting} className="w-full h-12 text-base font-semibold">
          {submitting ? "…" : "Encaisser"}
        </Button>
      </div>
    </>
  );

  return (
    <AppShell title="Caisse — Point de vente" subtitle="Encaissement, fidélité et clôture">
      <div className="lg:grid lg:grid-cols-3 lg:gap-6">
        <div className="lg:col-span-2 space-y-4 pb-28 lg:pb-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input ref={searchRef} placeholder="Rechercher un produit (Entrée pour ajouter)…" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onSearchKey} className="pl-9" />
            </div>
            <Button variant="outline" onClick={closeRegister} disabled={closing} className="shrink-0">
              <Lock className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Clôture de caisse</span>
            </Button>
          </div>
          {/* Commandes Shawarma en attente */}
          {shawarmaOrders.length > 0 && (
            <div className="rounded-xl border border-orange-400/40 bg-orange-500/5 p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-orange-700 dark:text-orange-400">
                <UtensilsCrossed className="h-4 w-4" />
                Commandes Shawarma à encaisser ({shawarmaOrders.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {shawarmaOrders.map((order) => (
                  <div key={order.id} className="rounded-lg bg-background border border-orange-300/40 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-lg text-orange-600">#{order.order_number}</span>
                      {order.customer_name && <span className="text-xs font-medium truncate max-w-[120px]">{order.customer_name}</span>}
                    </div>
                    <div className="space-y-0.5">
                      {(order.items ?? []).map((item, i) => (
                        <div key={i} className="flex justify-between text-xs text-muted-foreground">
                          <span>{item.quantity}× {item.name}</span>
                          <span className="tabular-nums">{formatXAF(Number(item.subtotal))}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 pt-1 border-t border-border">
                      <Select
                        value={shawarmaPayments[order.id] ?? order.payment_method}
                        onValueChange={(v) => setShawarmaPayments((prev) => ({ ...prev, [order.id]: v }))}
                      >
                        <SelectTrigger className="h-7 text-xs flex-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">Espèces</SelectItem>
                          <SelectItem value="mtn_momo">MTN MoMo</SelectItem>
                          <SelectItem value="orange_money">Orange Money</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button size="sm" className="h-7 text-xs px-3 bg-orange-500 hover:bg-orange-600 text-white shrink-0" onClick={() => encaisserShawarma(order)}>
                        {formatXAF(Number(order.total))}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Commandes gérant en attente */}
          {shopOrdersList.length > 0 && (
            <div className="rounded-xl border border-blue-400/40 bg-blue-500/5 p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-700 dark:text-blue-400">
                <ClipboardList className="h-4 w-4" />
                Commandes gérant à encaisser ({shopOrdersList.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {shopOrdersList.map((order) => (
                  <div key={order.id} className="rounded-lg bg-background border border-blue-300/40 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-lg text-blue-600">#{order.order_number}</span>
                      {order.customer_name && <span className="text-xs font-medium truncate max-w-[120px]">{order.customer_name}</span>}
                    </div>
                    <div className="space-y-0.5">
                      {(order.items ?? []).map((item, i) => (
                        <div key={i} className="flex justify-between text-xs text-muted-foreground">
                          <span>{Number(item.quantity)} {item.unit} {item.product_name}</span>
                          <span className="tabular-nums">{formatXAF(Number(item.subtotal))}</span>
                        </div>
                      ))}
                    </div>
                    {order.note && <div className="text-xs italic text-muted-foreground truncate">Note : {order.note}</div>}
                    <div className="flex items-center gap-2 pt-1 border-t border-border">
                      <Select
                        value={shopPayments[order.id] ?? order.payment_method}
                        onValueChange={(v) => setShopPayments((prev) => ({ ...prev, [order.id]: v }))}
                      >
                        <SelectTrigger className="h-7 text-xs flex-1"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">Espèces</SelectItem>
                          <SelectItem value="mtn_momo">MTN MoMo</SelectItem>
                          <SelectItem value="orange_money">Orange Money</SelectItem>
                          <SelectItem value="card">Carte</SelectItem>
                          <SelectItem value="transfer">Virement</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button size="sm" className="h-7 text-xs px-3 bg-blue-600 hover:bg-blue-700 text-white shrink-0" onClick={() => encaisserShopOrder(order)}>
                        {formatXAF(Number(order.total))}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filtered.map((p) => (
              <button key={p.id} onClick={() => addToCart(p)} className="text-left rounded-lg border border-border bg-card p-4 hover:border-primary hover:shadow-sm transition-all group">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">{p.category}</div>
                <div className="mt-1 font-medium leading-tight">{p.name}</div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-semibold text-primary text-sm">{formatXAF(p.sale_price)}<span className="text-xs text-muted-foreground">/{p.unit}</span></span>
                  <Plus className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                </div>
              </button>
            ))}
            {filtered.length === 0 && <div className="col-span-full text-center text-sm text-muted-foreground py-10">Aucun produit</div>}
          </div>

          <Card className="p-0 overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center gap-2">
              <Receipt className="h-4 w-4 text-muted-foreground" />
              <h2 className="font-semibold text-sm">Ventes récentes</h2>
              <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} className="accent-primary" />
                Impression auto
              </label>
            </div>
            <div className="divide-y divide-border">
              {recent.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="text-muted-foreground flex-1 truncate">{new Date(s.created_at).toLocaleString("fr-FR")}</span>
                  <span className="text-xs uppercase text-muted-foreground hidden sm:inline">{paymentLabel(s.payment_method)}</span>
                  <span className="font-semibold tabular-nums">{formatXAF(s.total)}</span>
                  <Button size="sm" variant="ghost" onClick={() => reprintSale(s.id)} className="h-7 px-2" title="Réimprimer le ticket">
                    <Printer className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              {recent.length === 0 && <div className="px-5 py-8 text-center text-sm text-muted-foreground">Aucune vente</div>}
            </div>
          </Card>
        </div>

        {/* Panier desktop */}
        <div className="hidden lg:block">
          <Card className="p-5 sticky top-24">{cartContent}</Card>
        </div>
      </div>

      {/* Bouton flottant panier — mobile uniquement */}
      <div className="fixed bottom-0 left-0 right-0 z-40 p-3 bg-background/95 backdrop-blur border-t border-border lg:hidden">
        <Button
          className="w-full h-12 text-sm font-semibold"
          onClick={() => setCartOpen(true)}
          variant={cart.length ? "default" : "outline"}
        >
          <ShoppingCart className="h-4 w-4 mr-2" />
          {cart.length > 0
            ? `Panier (${cart.length}) — ${formatXAF(total)}`
            : "Panier vide"}
        </Button>
      </div>

      {/* Drawer panier mobile */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl px-4 pb-8">
          <SheetHeader className="mb-3">
            <SheetTitle>Panier</SheetTitle>
          </SheetHeader>
          {cartContent}
        </SheetContent>
      </Sheet>

      <Dialog open={customerPickerOpen} onOpenChange={(o) => { if (!o) closeCustomerPicker(); else setCustomerPickerOpen(true); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{newCustomerMode ? "Nouveau client" : "Sélectionner un client"}</DialogTitle>
          </DialogHeader>

          {!newCustomerMode ? (
            <>
              <Input
                placeholder="Nom, téléphone…"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                autoFocus
              />
              <div className="max-h-72 overflow-y-auto divide-y divide-border border border-border rounded-md">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => { setCustomer(c); closeCustomerPicker(); setCustomerSearch(""); }}
                    className="w-full text-left px-3 py-2.5 hover:bg-secondary/50 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-medium">{c.full_name}</div>
                      <div className="text-xs text-muted-foreground">{c.phone ?? c.whatsapp ?? "—"}</div>
                    </div>
                    <span className="text-xs text-primary flex items-center gap-1"><Star className="h-3 w-3 fill-current" />{c.loyalty_points}</span>
                  </button>
                ))}
                {filteredCustomers.length === 0 && (
                  <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                    {customerSearch.trim() ? "Aucun client trouvé." : "Tapez un nom pour rechercher."}
                  </div>
                )}
              </div>
              <Button
                variant="outline"
                className="w-full"
                onClick={() => { setNewCustomerMode(true); setNewCustomerName(customerSearch.trim()); }}
              >
                <UserPlus className="h-4 w-4 mr-2" /> Créer un nouveau client
              </Button>
            </>
          ) : (
            <>
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label>Nom complet *</Label>
                  <Input
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="Prénom Nom"
                    autoFocus
                  />
                </div>
                <div className="space-y-1">
                  <Label>Téléphone</Label>
                  <Input
                    value={newCustomerPhone}
                    onChange={(e) => setNewCustomerPhone(e.target.value)}
                    placeholder="+237 6xx xxx xxx"
                  />
                </div>
                <div className="space-y-1">
                  <Label>WhatsApp</Label>
                  <Input
                    value={newCustomerWhatsapp}
                    onChange={(e) => setNewCustomerWhatsapp(e.target.value)}
                    placeholder="+237 6xx xxx xxx"
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setNewCustomerMode(false)}>Retour</Button>
                <Button
                  onClick={createAndSelectCustomer}
                  disabled={!newCustomerName.trim() || creatingCustomer}
                >
                  {creatingCustomer ? "Création…" : "Créer et sélectionner"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!zReport} onOpenChange={(o) => !o && setZReport(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clôture de caisse — {zReport?.from.toLocaleDateString("fr-FR")}</DialogTitle>
          </DialogHeader>
          {zReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Ventes</div>
                  <div className="text-2xl font-semibold tabular-nums">{zReport.count}</div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Total</div>
                  <div className="text-2xl font-semibold tabular-nums text-primary">{formatXAF(zReport.total)}</div>
                </div>
              </div>
              <div className="rounded-lg border border-border divide-y divide-border">
                {Object.entries(zReport.byMethod).map(([m, v]) => (
                  <div key={m} className="flex items-center justify-between px-3 py-2 text-sm">
                    <span>{paymentLabel(m)}</span>
                    <span className="text-muted-foreground">{v.count} vente{v.count > 1 ? "s" : ""}</span>
                    <span className="font-medium tabular-nums">{formatXAF(v.total)}</span>
                  </div>
                ))}
                {Object.keys(zReport.byMethod).length === 0 && <div className="px-3 py-6 text-center text-sm text-muted-foreground">Aucune vente aujourd'hui</div>}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setZReport(null)} disabled={printingZ}>Annuler</Button>
            <Button
              disabled={printingZ}
              onClick={async () => {
                if (!zReport) return;
                setPrintingZ(true);
                await printZReport({
                  shop: { shop_name: settings.shop_name, phone: settings.phone, whatsapp: settings.whatsapp, address: settings.address },
                  date: new Date(),
                  cashier: user?.full_name ?? null,
                  count: zReport.count,
                  total: zReport.total,
                  rows: Object.entries(zReport.byMethod).map(([m, v]) => ({
                    label: paymentLabel(m),
                    count: v.count,
                    total: v.total,
                  })),
                });
                setTimeout(() => signOut(), 2500);
              }}
            >
              {printingZ ? "Impression…" : "Imprimer et clôturer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
