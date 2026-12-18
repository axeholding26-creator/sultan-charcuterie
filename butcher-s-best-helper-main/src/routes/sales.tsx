import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Trash2, Plus, Receipt, Search, Percent, Lock, UserPlus, X, Star, Printer, UtensilsCrossed, ShoppingCart, ClipboardList, AlertTriangle, History, Pencil, Clock, CalendarClock, Zap } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { printReceipt, printReceiptDual, printZReport } from "@/lib/print-receipt";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/sales")({ component: SalesPage });

type Product = { id: string; name: string; unit: string; sale_price: number; stock_quantity: number; category: string; active: boolean; barcode_scale_prefix: string | null };
type CartItem = { product: Product; quantity: number; discountPct: number };
type RecentSale = { id: string; total: number; payment_method: string; created_at: string };
type Customer = { id: string; full_name: string; phone: string | null; whatsapp: string | null; loyalty_points: number };
type ShopSettings = { loyalty_unit_amount: number; loyalty_points_per_unit: number; loyalty_point_value: number; shop_name: string; phone: string | null; whatsapp: string | null; address: string | null };
type ShawarmaOrderItem = { id: string; name: string; quantity: number; unit_price: number; subtotal: number };
type ShawarmaOrder = { id: string; order_number: number; customer_name: string | null; total: number; payment_method: string; status: string; created_at: string; sale_date?: string | null; items: ShawarmaOrderItem[] };
type ShopOrderItem = { product_name: string; unit: string; quantity: number; unit_price: number; subtotal: number };
type ShopOrder = { id: string; order_number: number; customer_name: string | null; note: string | null; total: number; payment_method: string; status: string; created_at: string; sale_date?: string | null; items: ShopOrderItem[] };
type HistoriqueSale = { id: string; total: number; discount: number; payment_method: string; source?: string; created_at: string; flag_reason: string | null; cashier_name: string | null; modified_count: number; customers: { id: string; full_name: string; phone: string | null } | null; sale_items: Array<{ id: string; product_id: string | null; product_name: string; quantity: number; unit_price: number; subtotal: number }> };
type SaleModification = { id: string; modified_at: string; modifier_name: string | null; reason: string; old_total: number; new_total: number; old_payment_method: string | null; new_payment_method: string | null; old_items: unknown; new_items: unknown };

function SalesPage() {
  const { user, signOut } = useAuth();
  const [printingZ, setPrintingZ] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  type PaymentEntry = { id: string; method: string; amount: number | ""; touched: boolean };
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([{ id: "e0", method: "cash", amount: "", touched: false }]);
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [globalDiscount, setGlobalDiscount] = useState(0);
  const [closing, setClosing] = useState(false);
  const [saleDate, setSaleDate] = useState("");
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const getSaleDateISO = () => saleDate ? `${saleDate}T11:00:00.000Z` : undefined;
  type ZReportSection = { count: number; total: number; byMethod: Record<string, { count: number; total: number }> };
  const [zReport, setZReport] = useState<null | { count: number; total: number; pos: ZReportSection; shawarma: ZReportSection; alimentation: ZReportSection; from: Date; day: string }>(null);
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
  const [activeView, setActiveView] = useState<'caisse' | 'historique'>('caisse');
  const PM_OPTIONS = [
    { value: "cash", label: "Espèces", icon: "💵" },
    { value: "mtn_momo", label: "MTN MoMo", icon: "📱" },
    { value: "orange_money", label: "Orange", icon: "🟠" },
    { value: "card", label: "Carte", icon: "💳" },
    { value: "transfer", label: "Virement", icon: "🏦" },
  ];
  const [scannedProduct, setScannedProduct] = useState<Product | null>(null);
  const [scannedWeight, setScannedWeight] = useState("");
  const weightInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { searchRef.current?.focus(); }, []);

  // Redirect any keypress to the search bar when no interactive element has focus.
  // Ensures a barcode scanner always hits the right input regardless of what was last clicked.
  useEffect(() => {
    const redirect = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length !== 1) return; // non-printable (Enter, Tab, F-keys…)
      const tag = (document.activeElement as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", redirect);
    return () => window.removeEventListener("keydown", redirect);
  }, []);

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

  // Matching sur 7 premiers chiffres, fallback sur 6
  const findByBarcode = (scanned: string) =>
    products.find((p) => p.barcode_scale_prefix && p.barcode_scale_prefix.slice(0, 7) === scanned.slice(0, 7)) ??
    products.find((p) => p.barcode_scale_prefix && p.barcode_scale_prefix.slice(0, 6) === scanned.slice(0, 6));

  const filtered = useMemo(() => {
    const q = search.trim();
    if (!q) return products;
    if (/^\d+$/.test(q) && q.length >= 6) {
      const match =
        products.find((p) => p.barcode_scale_prefix && p.barcode_scale_prefix.slice(0, 7) === q.slice(0, 7)) ??
        products.find((p) => p.barcode_scale_prefix && p.barcode_scale_prefix.slice(0, 6) === q.slice(0, 6));
      if (match) return [match];
    }
    return products.filter((p) =>
      p.name.toLowerCase().includes(q.toLowerCase()) ||
      (p.category ?? "").toLowerCase().includes(q.toLowerCase())
    );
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
  const allocated = paymentEntries.reduce((s, p) => s + Number(p.amount || 0), 0);
  const changeAmount = Math.max(0, allocated - total);
  const remaining = Math.max(0, total - allocated);
  const isPaymentValid = allocated >= total && paymentEntries.every(p => Number(p.amount || 0) > 0);

  // Auto-remplit le premier montant non touché dès que le total change (ex : article ajouté au panier)
  // Placé ici car total doit être déclaré avant d'être référencé dans le tableau de dépendances
  useEffect(() => {
    setPaymentEntries(prev => {
      if (prev.length !== 1 || prev[0].touched) return prev;
      return [{ ...prev[0], amount: total > 0 ? total : "" }];
    });
  }, [total]);

  const focusSearchInput = () => {
    // Increase timeout to 50ms for reliable focus after state updates
    setTimeout(() => {
      if (searchRef.current) {
        searchRef.current.focus();
        // Select all text to make it easier to continue scanning
        searchRef.current.select();
      }
    }, 50);
  };

  const addToCart = (p: Product) => {
    setCart((prev) => {
      const i = prev.findIndex((c) => c.product.id === p.id);
      if (i >= 0) { const next = [...prev]; next[i] = { ...next[i], quantity: next[i].quantity + 1 }; return next; }
      return [...prev, { product: p, quantity: 1, discountPct: 0 }];
    });
    setSearch("");
    focusSearchInput();
  };
  const updateQty = (id: string, q: number) => setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, quantity: q } : c)));
  const updateDiscount = (id: string, d: number) => setCart((prev) => prev.map((c) => (c.product.id === id ? { ...c, discountPct: Math.max(0, Math.min(100, d)) } : c)));
  const remove = (id: string) => setCart((prev) => prev.filter((c) => c.product.id !== id));

  const confirmScannedWeight = () => {
    if (!scannedProduct) return;
    const w = parseFloat(scannedWeight.replace(",", "."));
    if (isNaN(w) || w <= 0) { toast.error("Poids invalide"); return; }
    setCart((prev) => {
      const i = prev.findIndex((c) => c.product.id === scannedProduct.id);
      if (i >= 0) {
        const next = [...prev];
        next[i] = { ...next[i], quantity: Math.round((next[i].quantity + w) * 1000) / 1000 };
        return next;
      }
      return [...prev, { product: scannedProduct, quantity: Math.round(w * 1000) / 1000, discountPct: 0 }];
    });
    toast.success(`${scannedProduct.name} — ${w.toFixed(3)} kg ajouté`);
    setScannedProduct(null);
    setScannedWeight("");
    focusSearchInput();
  };

const selectByBarcode = (code: string) => {
  const scanned = code.trim();
  setSearch("");

  const product = findByBarcode(scanned);
  if (!product) { toast.error(`Code introuvable : ${scanned}`); return; }

  if (product.unit === "kg") {
    setScannedProduct(product);
    setScannedWeight("");
    setTimeout(() => { weightInputRef.current?.focus(); }, 50);
    return;
  }

  addToCart(product);
};

const handleSearchChange = (newVal: string) => {
  const digits = newVal.replace(/\D/g, "");
  // Saisie numérique (scan balance) → conserver le code EAN-13 complet (13 chiffres max)
  if (digits.length > 0 && digits === newVal.trim()) {
    setSearch(digits.slice(0, 13));
    return;
  }
  setSearch(newVal);
};

const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Escape") { setSearch(""); return; }
  if (e.key !== "Enter") return;
  const q = e.currentTarget.value.trim();
  if (!q) return;
  // Code numérique de 6+ chiffres → traité comme scan barcode
  if (/^\d{6,}$/.test(q)) { selectByBarcode(q); return; }
  if (filtered[0]) addToCart(filtered[0]);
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
    const payments = paymentEntries
      .filter(p => Number(p.amount || 0) > 0)
      .map(p => ({ method: p.method, amount: Number(p.amount) }));
    try {
      const res = await api.sales.create({
        customer_id: customer?.id ?? undefined,
        items,
        discount: globalDiscountAmount,
        payments,
        points_used: pointsToUse,
        ...(getSaleDateISO() ? { sale_date: getSaleDateISO() } : {}),
      }) as { sale: { id: string; points_earned: number; created_at: string }; receipt: Record<string, unknown> };

      toast.success(`Vente enregistrée — ${formatXAF(total)}`);

      if (autoPrint && res.receipt) {
        const r = res.receipt as any;
        const receiptPayments = (r.payments ?? []).map((p: { method: string; amount: number }) => ({
          label: paymentLabel(p.method),
          amount: Number(p.amount),
        }));
        const totalReceived = receiptPayments.reduce((s: number, p: { amount: number }) => s + p.amount, 0);
        const printChange = Math.max(0, totalReceived - Number(r.total));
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
          payments: receiptPayments,
          customerName: r.customer_name ?? null,
          cashier: user?.full_name ?? null,
          cashierEmail: user?.email ?? null,
          change: printChange,
        });
      }

      setCart([]); setGlobalDiscount(0); setPointsToUse(0); setCustomer(null);
      setPaymentEntries([{ id: "e0", method: "cash", amount: "", touched: false }]);
      void load();
      focusSearchInput();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  const encaisserShawarma = async (order: ShawarmaOrder) => {
    const pm = shawarmaPayments[order.id] ?? order.payment_method;
    try {
      await api.shawarma.checkout(order.id, pm, getSaleDateISO());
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
      await api.shopOrders.checkout(order.id, pm, getSaleDateISO());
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

  // Jour courant en heure Cameroun (WAT = UTC+1), indépendamment du fuseau du PC
  const todayWAT = () => new Date(Date.now() + 3600000).toISOString().slice(0, 10);

  // Clôture d'une journée (aujourd'hui par défaut, ou le jour saisi en mode différé)
  const closeRegister = async (day?: string) => {
    const date = day ?? (saleDate || todayWAT());
    setClosing(true);
    try {
      type ZSection = { count: number; total: number; byMethod: Record<string, { count: number; total: number }> };
      type ZRes = { count: number; total: number; pos: ZSection; shawarma: ZSection; alimentation: ZSection };
      const z = await api.reports.zReport({ from: `${date}T00:00:00+01:00`, to: `${date}T23:59:59.999+01:00` }) as ZRes;
      setZReport({ count: z.count, total: z.total, pos: z.pos, shawarma: z.shawarma, alimentation: z.alimentation, from: new Date(`${date}T12:00:00+01:00`), day: date });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setClosing(false);
  };

  const paymentLabel = (m: string) => {
    return m === "cash" ? "Espèces" : m === "card" ? "Carte" : m === "mtn_momo" ? "MTN Mobile Money" : m === "orange_money" ? "Orange Money" : m === "transfer" ? "Virement" : m === "mixte" ? "Paiement mixte" : m;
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
      const receiptPayments = (sale.payments ?? []).length > 0
        ? (sale.payments as { method: string; amount: number }[]).map(p => ({ label: paymentLabel(p.method), amount: Number(p.amount) }))
        : undefined;
      const totalReceived = receiptPayments ? receiptPayments.reduce((s, p) => s + p.amount, 0) : 0;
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
        payments: receiptPayments,
        change: receiptPayments ? Math.max(0, totalReceived - Number(sale.total)) : 0,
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
        <div className="space-y-3">
          {/* Entrées de paiement */}
          {paymentEntries.map((entry, idx) => (
            <div key={entry.id} className="rounded-xl border-2 border-border bg-card p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  {paymentEntries.length > 1 ? `Paiement ${idx + 1}` : "Mode de paiement"}
                </span>
                {paymentEntries.length > 1 && (
                  <button
                    onClick={() => setPaymentEntries(prev => prev.filter(p => p.id !== entry.id))}
                    className="text-muted-foreground hover:text-destructive transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {/* Sélection du mode */}
              <div className="grid grid-cols-5 gap-1">
                {PM_OPTIONS.map(pm => (
                  <button
                    key={pm.value}
                    onClick={() => setPaymentEntries(prev => prev.map(p => p.id === entry.id ? { ...p, method: pm.value } : p))}
                    className={`rounded-lg py-2 px-1 text-center transition-all ${
                      entry.method === pm.value
                        ? "ring-2 ring-primary bg-primary/10 scale-105 shadow"
                        : "bg-secondary/40 border border-border hover:border-primary/50"
                    }`}
                  >
                    <div className="text-base leading-none">{pm.icon}</div>
                    <div className="text-[9px] font-bold mt-0.5 leading-tight">{pm.label}</div>
                  </button>
                ))}
              </div>
              {/* Montant */}
              <Input
                type="number"
                min={0}
                step="100"
                placeholder={idx === 0 && paymentEntries.length === 1
                  ? String(Math.ceil(total / 100) * 100)
                  : remaining > 0 ? String(Math.ceil(remaining / 100) * 100) : "0"
                }
                value={entry.amount}
                onChange={(e) => setPaymentEntries(prev => prev.map(p =>
                  p.id === entry.id ? { ...p, amount: e.target.value === "" ? "" : Number(e.target.value), touched: true } : p
                ))}
                className={`h-12 text-xl font-black tabular-nums text-center border-2 ${
                  entry.method === "cash" ? "border-amber-400/50 focus-visible:ring-amber-400" : "border-primary/30"
                }`}
              />
              {entry.method === "cash" && Number(entry.amount) > 0 && (
                <p className="text-xs text-center text-amber-700 dark:text-amber-400 font-bold">
                  Espèces reçues : {formatXAF(Number(entry.amount))}
                </p>
              )}
            </div>
          ))}

          {/* Bouton ajouter un mode */}
          <button
            onClick={() => setPaymentEntries(prev => [...prev, {
              id: Date.now().toString(),
              method: "mtn_momo",
              amount: remaining > 0 ? remaining : "",
              touched: remaining > 0,
            }])}
            className="w-full rounded-xl border-2 border-dashed border-primary/40 py-2.5 text-xs font-black uppercase tracking-wider text-primary/60 hover:border-primary hover:text-primary transition-all"
          >
            + Ajouter un autre mode de paiement
          </button>

          {/* Récapitulatif */}
          <div className={`rounded-2xl border-2 p-4 space-y-2 transition-all ${
            isPaymentValid ? "border-green-400/50 bg-green-500/5" : remaining > 0 ? "border-orange-400/50 bg-orange-500/5" : "border-primary/30 bg-primary/5"
          }`}>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground font-medium">Total dû</span>
              <span className="font-black tabular-nums">{formatXAF(total)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground font-medium">Total reçu</span>
              <span className={`font-black tabular-nums ${allocated >= total ? "text-green-600 dark:text-green-400" : "text-orange-500"}`}>
                {formatXAF(allocated)}
              </span>
            </div>
            {remaining > 0 && (
              <div className="flex justify-between text-sm border-t border-orange-300/50 pt-2">
                <span className="font-black text-orange-600 dark:text-orange-400">Reste à recevoir</span>
                <span className="font-black tabular-nums text-orange-600 dark:text-orange-400">{formatXAF(remaining)}</span>
              </div>
            )}
            {changeAmount > 0 && (
              <div className="border-t border-green-300/50 pt-3 text-center space-y-1">
                <div className="text-xs uppercase tracking-widest font-bold text-muted-foreground">Monnaie à rendre</div>
                <div className="text-3xl font-black tabular-nums text-green-600 dark:text-green-400"
                  style={{ animation: "sultan-bounce-in 0.35s cubic-bezier(0.34,1.56,0.64,1) both" }}>
                  {formatXAF(changeAmount)}
                </div>
              </div>
            )}
          </div>
        </div>
        <Button
          onClick={() => { checkout(); setCartOpen(false); }}
          disabled={cart.length === 0 || submitting || !isPaymentValid}
          className="w-full h-12 text-base font-semibold"
          style={{ animation: cart.length > 0 ? "sultan-ring 2s ease-in-out infinite" : undefined }}
        >
          {submitting ? "…" : "Encaisser"}
        </Button>
      </div>
    </>
  );

  return (
    <AppShell title="Caisse & Traçabilité" subtitle="Encaissement, fidélité et historique">
      <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg w-fit mb-4">
        <button onClick={() => setActiveView('caisse')} className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-md transition-all ${activeView === 'caisse' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}><Receipt className="h-3.5 w-3.5" />Caisse</button>
        <button onClick={() => setActiveView('historique')} className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium rounded-md transition-all ${activeView === 'historique' ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}><History className="h-3.5 w-3.5" />Historique</button>
      </div>
      {activeView === 'caisse' && (
        <>
      <div className="lg:grid lg:grid-cols-3 lg:gap-6">
        <div className="lg:col-span-2 space-y-4 pb-28 lg:pb-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
<Input
  ref={searchRef}
  placeholder="Rechercher ou scanner un produit…"
  value={search}
  onChange={(e) => handleSearchChange(e.target.value)}
  onKeyDown={onSearchKey}
  autoComplete="off"
  autoCorrect="off"
  autoCapitalize="off"
  spellCheck={false}
  className="pl-9"
/>
            </div>
            <Button
              variant={saleDate ? "default" : "outline"}
              onClick={() => setSaleDate(s => s ? "" : yesterday)}
              className={`shrink-0${saleDate ? " bg-amber-500 hover:bg-amber-600 border-amber-500 text-white" : ""}`}
            >
              <CalendarClock className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Mode J-1</span>
            </Button>
            <Button variant="outline" onClick={() => closeRegister()} disabled={closing} className="shrink-0">
              <Lock className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Clôture de caisse</span>
            </Button>
          </div>

          {/* ── Bannière Mode Saisie Différée ── */}
          {saleDate && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3">
              <Zap className="h-5 w-5 text-amber-500 flex-shrink-0 animate-pulse" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Mode saisie différée</p>
                <p className="text-xs text-amber-600 dark:text-amber-400">Les ventes seront enregistrées à la date ci-dessous</p>
              </div>
              <input
                type="date"
                value={saleDate}
                max={yesterday}
                onChange={(e) => setSaleDate(e.target.value)}
                className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-amber-900/40 px-3 py-1.5 text-sm font-medium text-amber-900 dark:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <Button variant="ghost" size="sm" onClick={() => setSaleDate("")} className="text-amber-600 hover:text-amber-900 hover:bg-amber-100 dark:hover:bg-amber-900/60 shrink-0 h-8 px-3 gap-1.5">
                <X className="h-3.5 w-3.5" />
                <span className="text-xs">Désactiver</span>
              </Button>
            </div>
          )}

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
                      {order.sale_date && <DeferredBadge date={order.sale_date} />}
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
                      {order.sale_date && <DeferredBadge date={order.sale_date} />}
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
        </>
      )}
      {activeView === 'historique' && <HistoriqueTab user={user} paymentLabel={paymentLabel} />}

      {/* Dialog saisie poids après scan balance */}
      <Dialog open={!!scannedProduct} onOpenChange={(o) => { if (!o) { setScannedProduct(null); setScannedWeight(""); focusSearchInput(); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Poids de l'article</DialogTitle>
          </DialogHeader>
          {scannedProduct && (
            <div className="space-y-4">
              <div className="rounded-lg bg-secondary/50 px-4 py-3 text-center">
                <div className="text-lg font-bold">{scannedProduct.name}</div>
                <div className="text-sm text-muted-foreground">{formatXAF(scannedProduct.sale_price)} / kg</div>
              </div>
              <div className="space-y-1.5">
                <Label>Poids lu sur l'étiquette (kg)</Label>
                <Input
                  ref={weightInputRef}
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="ex : 1.000"
                  value={scannedWeight}
                  onChange={(e) => setScannedWeight(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") confirmScannedWeight(); if (e.key === "Escape") { setScannedProduct(null); setScannedWeight(""); } }}
                  className="text-xl text-center font-bold h-14"
                />
                {scannedWeight && !isNaN(parseFloat(scannedWeight.replace(",", "."))) && parseFloat(scannedWeight.replace(",", ".")) > 0 && (
                  <div className="text-center text-sm text-muted-foreground">
                    Total : <span className="font-semibold text-foreground">{formatXAF(Math.round(scannedProduct.sale_price * parseFloat(scannedWeight.replace(",", "."))))}</span>
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setScannedProduct(null); setScannedWeight(""); }}>Annuler</Button>
            <Button onClick={confirmScannedWeight} disabled={!scannedWeight || parseFloat(scannedWeight.replace(",", ".")) <= 0}>
              Ajouter au panier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
            <div className="flex items-center gap-2 text-sm">
              <Label className="text-xs text-muted-foreground shrink-0">Journée</Label>
              <input
                type="date"
                value={zReport.day}
                max={todayWAT()}
                onChange={(e) => e.target.value && void closeRegister(e.target.value)}
                className="rounded-md border border-border bg-background px-2 py-1 text-sm"
              />
              {zReport.day !== todayWAT() && (
                <span className="text-xs text-amber-600 dark:text-amber-400">Clôture d'un jour passé — pas de déconnexion</span>
              )}
            </div>
          )}
          {zReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Transactions</div>
                  <div className="text-2xl font-semibold tabular-nums">{zReport.count}</div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Total général</div>
                  <div className="text-2xl font-semibold tabular-nums text-primary">{formatXAF(zReport.total)}</div>
                </div>
              </div>

              {/* Section Boucherie */}
              <div className="rounded-lg border border-border overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-muted/40 border-b border-border">
                  <span className="text-sm font-semibold uppercase tracking-wide">Boucherie</span>
                  <span className="text-sm font-semibold tabular-nums">{formatXAF(zReport.pos.total)}</span>
                </div>
                {Object.entries(zReport.pos.byMethod).length > 0
                  ? <div className="divide-y divide-border">
                      {Object.entries(zReport.pos.byMethod).map(([m, v]) => (
                        <div key={m} className="flex items-center justify-between px-4 py-2 text-sm">
                          <span className="text-muted-foreground">{paymentLabel(m)}</span>
                          <span className="text-muted-foreground text-xs">{v.count} vente{v.count > 1 ? "s" : ""}</span>
                          <span className="font-medium tabular-nums">{formatXAF(v.total)}</span>
                        </div>
                      ))}
                    </div>
                  : <div className="px-3 py-3 text-center text-sm text-muted-foreground">Aucune vente boucherie</div>
                }
              </div>

              {/* Section Shawarma */}
              <div className="rounded-lg border border-orange-200 dark:border-orange-800 overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-orange-50 dark:bg-orange-950/30 border-b border-orange-200 dark:border-orange-800">
                  <span className="text-sm font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-400">🥙 Shawarma</span>
                  <span className="text-sm font-semibold tabular-nums text-orange-700 dark:text-orange-400">{formatXAF(zReport.shawarma.total)}</span>
                </div>
                {Object.entries(zReport.shawarma.byMethod).length > 0
                  ? <div className="divide-y divide-orange-100 dark:divide-orange-900">
                      {Object.entries(zReport.shawarma.byMethod).map(([m, v]) => (
                        <div key={m} className="flex items-center justify-between px-4 py-2 text-sm bg-orange-50/40 dark:bg-orange-950/20">
                          <span className="text-orange-700/80 dark:text-orange-400/80">{paymentLabel(m)}</span>
                          <span className="text-orange-400 dark:text-orange-500 text-xs">{v.count} vente{v.count > 1 ? "s" : ""}</span>
                          <span className="font-medium tabular-nums text-orange-700 dark:text-orange-400">{formatXAF(v.total)}</span>
                        </div>
                      ))}
                    </div>
                  : <div className="px-3 py-3 text-center text-sm text-muted-foreground">Aucune vente shawarma</div>
                }
              </div>

              {/* Section Alimentation */}
              <div className="rounded-lg border border-green-200 dark:border-green-800 overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-green-50 dark:bg-green-950/30 border-b border-green-200 dark:border-green-800">
                  <span className="text-sm font-semibold uppercase tracking-wide text-green-700 dark:text-green-400">🛒 Alimentation</span>
                  <span className="text-sm font-semibold tabular-nums text-green-700 dark:text-green-400">{formatXAF(zReport.alimentation.total)}</span>
                </div>
                {Object.entries(zReport.alimentation.byMethod).length > 0
                  ? <div className="divide-y divide-green-100 dark:divide-green-900">
                      {Object.entries(zReport.alimentation.byMethod).map(([m, v]) => (
                        <div key={m} className="flex items-center justify-between px-4 py-2 text-sm bg-green-50/40 dark:bg-green-950/20">
                          <span className="text-green-700/80 dark:text-green-400/80">{paymentLabel(m)}</span>
                          <span className="text-green-400 dark:text-green-500 text-xs">{v.count} vente{v.count > 1 ? "s" : ""}</span>
                          <span className="font-medium tabular-nums text-green-700 dark:text-green-400">{formatXAF(v.total)}</span>
                        </div>
                      ))}
                    </div>
                  : <div className="px-3 py-3 text-center text-sm text-muted-foreground">Aucune vente alimentation</div>
                }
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
                const printRows: { label: string; count: number; total: number; isHeader?: boolean }[] = [];
                if (zReport.pos.count > 0) {
                  printRows.push({ label: "Boucherie", count: 0, total: 0, isHeader: true });
                  for (const [m, v] of Object.entries(zReport.pos.byMethod)) {
                    printRows.push({ label: paymentLabel(m), count: v.count, total: v.total });
                  }
                }
                if (zReport.shawarma.count > 0) {
                  printRows.push({ label: "Shawarma", count: 0, total: 0, isHeader: true });
                  for (const [m, v] of Object.entries(zReport.shawarma.byMethod)) {
                    printRows.push({ label: paymentLabel(m), count: v.count, total: v.total });
                  }
                }
                if (zReport.alimentation.count > 0) {
                  printRows.push({ label: "Alimentation", count: 0, total: 0, isHeader: true });
                  for (const [m, v] of Object.entries(zReport.alimentation.byMethod)) {
                    printRows.push({ label: paymentLabel(m), count: v.count, total: v.total });
                  }
                }
                try {
                  // Résolu une fois l'impression terminée : on ne déconnecte jamais avant
                  await printZReport({
                    shop: { shop_name: settings.shop_name, phone: settings.phone, whatsapp: settings.whatsapp, address: settings.address },
                    date: zReport.day === todayWAT() ? new Date() : zReport.from,
                    cashier: user?.full_name ?? null,
                    count: zReport.count,
                    total: zReport.total,
                    rows: printRows,
                  });
                } catch (e) {
                  toast.error("Impression du ticket Z impossible — la caisse n'a pas été clôturée");
                  setPrintingZ(false);
                  return;
                }
                if (zReport.day === todayWAT()) setTimeout(() => signOut(), 500);
                else { setPrintingZ(false); setZReport(null); }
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

function HistoriqueTab({ user, paymentLabel }: { user: { role: string; full_name: string | null } | null; paymentLabel: (m: string) => string }) {
  const today = new Date().toISOString().slice(0, 10);
  const [sales, setSales] = useState<HistoriqueSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [flagging, setFlagging] = useState<HistoriqueSale | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [savingFlag, setSavingFlag] = useState(false);
  const [editingSale, setEditingSale] = useState<HistoriqueSale | null>(null);
  const [viewingMods, setViewingMods] = useState<HistoriqueSale | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo]     = useState("");
  const [showDateFilter, setShowDateFilter] = useState(false);

  const isAdminOrManager = user?.role === 'admin' || user?.role === 'manager';

  const load = async () => {
    setLoading(true);
    try {
      const params: Record<string, unknown> = { limit: 200 };
      if (dateFrom) params.from = `${dateFrom}T00:00:00`;
      if (dateTo)   params.to   = `${dateTo}T23:59:59`;
      const res = await api.sales.list(params) as { data: HistoriqueSale[] };
      setSales(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
    setLoading(false);
  };
  useEffect(() => { void load(); }, [dateFrom, dateTo]);

  // Totaux par source
  const totalCA = sales.reduce((s, v) => s + Number(v.total), 0);
  const totalPos = sales.filter((v) => !v.source || v.source === 'pos').reduce((s, v) => s + Number(v.total), 0);
  const totalSw  = sales.filter((v) => v.source === 'shawarma').reduce((s, v) => s + Number(v.total), 0);
  const totalAl  = sales.filter((v) => v.source === 'alimentation').reduce((s, v) => s + Number(v.total), 0);

  const openFlag = (s: HistoriqueSale) => { setFlagging(s); setFlagReason(s.flag_reason ?? ""); };

  const submitFlag = async () => {
    if (!flagging) return;
    setSavingFlag(true);
    try {
      await api.sales.flagSale(flagging.id, flagReason.trim() || null);
      toast.success(flagReason.trim() ? "Ticket signalé" : "Signalement retiré");
      setFlagging(null);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSavingFlag(false);
  };

  const clearFlag = async () => {
    if (!flagging) return;
    setSavingFlag(true);
    try {
      await api.sales.flagSale(flagging.id, null);
      toast.success("Signalement retiré");
      setFlagging(null);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSavingFlag(false);
  };

  const deleteSale = async (s: HistoriqueSale) => {
    if (!confirm(`Supprimer cette vente de ${formatXAF(Number(s.total))} ? Le stock sera restauré.`)) return;
    try {
      await api.sales.delete(s.id);
      toast.success("Vente annulée — stock restauré");
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <>
      {/* ── Filtre calendrier ── */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={showDateFilter ? "default" : "outline"}
          onClick={() => { setShowDateFilter((v) => !v); if (showDateFilter) { setDateFrom(""); setDateTo(""); } }}>
          <Clock className="h-3.5 w-3.5 mr-1.5" />{showDateFilter ? "Retirer le filtre" : "Filtrer par période"}
        </Button>
        {showDateFilter && (
          <>
            <input type="date" value={dateFrom} max={dateTo || today}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm w-36" />
            <span className="text-muted-foreground text-xs">→</span>
            <input type="date" value={dateTo} min={dateFrom} max={today}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm w-36" />
          </>
        )}
        <Button size="sm" variant="outline" onClick={load} disabled={loading} className="ml-auto">Actualiser</Button>
      </div>

      {/* ── Totaux par source ── */}
      {sales.length > 0 && (
        <div className="mb-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-secondary/30 p-3 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">🏪 Boucherie</div>
            <div className="text-base font-bold tabular-nums mt-1">{formatXAF(totalPos)}</div>
            <div className="text-[10px] text-muted-foreground">{sales.filter((v) => !v.source || v.source === 'pos').length} ticket(s)</div>
          </div>
          <div className="rounded-xl border border-orange-200 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/20 p-3 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wide text-orange-700 dark:text-orange-400">🥙 Shawarma</div>
            <div className="text-base font-bold tabular-nums mt-1 text-orange-700 dark:text-orange-400">{formatXAF(totalSw)}</div>
            <div className="text-[10px] text-muted-foreground">{sales.filter((v) => v.source === 'shawarma').length} ticket(s)</div>
          </div>
          <div className="rounded-xl border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-950/20 p-3 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wide text-green-700 dark:text-green-400">🛒 Alimentation</div>
            <div className="text-base font-bold tabular-nums mt-1 text-green-700 dark:text-green-400">{formatXAF(totalAl)}</div>
            <div className="text-[10px] text-muted-foreground">{sales.filter((v) => v.source === 'alimentation').length} ticket(s)</div>
          </div>
          <div className="rounded-xl border-2 border-primary/30 bg-primary/5 p-3 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wide text-primary">Total CA</div>
            <div className="text-base font-bold tabular-nums mt-1 text-primary">{formatXAF(totalCA)}</div>
            <div className="text-[10px] text-muted-foreground">{sales.length} ticket(s)</div>
          </div>
        </div>
      )}

      <Card className="overflow-hidden p-0">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold text-sm">
            {dateFrom || dateTo ? `Ventes${dateFrom ? ` du ${new Date(dateFrom).toLocaleDateString("fr-FR")}` : ""}${dateTo ? ` au ${new Date(dateTo).toLocaleDateString("fr-FR")}` : ""}` : "200 dernières ventes"}
            <span className="ml-2 text-muted-foreground font-normal">({sales.length})</span>
          </h2>
        </div>
        {loading ? (
          <div className="px-4 py-12 text-center text-sm text-muted-foreground">Chargement…</div>
        ) : (
          <div className="divide-y divide-border">
            {sales.map((s) => (
              <div key={s.id} className={`px-4 py-3 flex items-start justify-between gap-3 ${s.flag_reason ? "bg-orange-500/5 border-l-4 border-l-orange-400" : ""}`}>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                    <span>{new Date(s.created_at).toLocaleString("fr-FR")}</span>
                    {s.cashier_name && <span>· {s.cashier_name}</span>}
                    {s.customers?.full_name && <span>· {s.customers.full_name}</span>}
                    <span className="bg-secondary rounded px-1.5 py-0.5">{paymentLabel(s.payment_method)}</span>
                    {s.flag_reason && (
                      <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400 font-semibold">
                        <AlertTriangle className="h-3 w-3" />{s.flag_reason}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground truncate">
                    {(s.sale_items ?? []).map((i) => `${Number(i.quantity)} × ${i.product_name}`).join(", ")}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="font-semibold tabular-nums text-sm">{formatXAF(Number(s.total))}</span>
                  <button onClick={() => openFlag(s)} title={s.flag_reason ? "Modifier le signalement" : "Signaler une erreur"} className={`p-1.5 rounded hover:bg-secondary transition-colors ${s.flag_reason ? "text-orange-500" : "text-muted-foreground hover:text-orange-500"}`}>
                    <AlertTriangle className="h-4 w-4" />
                  </button>
                  {isAdminOrManager && (
                    <button onClick={() => setEditingSale(s)} title="Modifier le ticket" className="p-1.5 rounded text-muted-foreground hover:text-primary hover:bg-secondary transition-colors">
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {(s.modified_count ?? 0) > 0 && (
                    <button onClick={() => setViewingMods(s)} title={`${s.modified_count} modification(s)`} className="p-1.5 rounded text-blue-500 hover:bg-secondary transition-colors">
                      <Clock className="h-4 w-4" />
                    </button>
                  )}
                  {isAdminOrManager && (
                    <button onClick={() => deleteSale(s)} title="Supprimer la vente" className="p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            {sales.length === 0 && <div className="px-4 py-12 text-center text-sm text-muted-foreground">Aucune vente enregistrée.</div>}
          </div>
        )}
      </Card>

      <Dialog open={!!editingSale} onOpenChange={(o) => { if (!o) setEditingSale(null); }}>
        {editingSale && (
          <SaleEditDialog
            key={editingSale.id}
            sale={editingSale}
            paymentLabel={paymentLabel}
            onDone={() => { setEditingSale(null); void load(); }}
          />
        )}
      </Dialog>

      <Dialog open={!!viewingMods} onOpenChange={(o) => { if (!o) setViewingMods(null); }}>
        {viewingMods && (
          <ModificationsDialog
            key={viewingMods.id}
            saleId={viewingMods.id}
            paymentLabel={paymentLabel}
            onClose={() => setViewingMods(null)}
          />
        )}
      </Dialog>

      <Dialog open={!!flagging} onOpenChange={(o) => { if (!o) setFlagging(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{flagging?.flag_reason ? "Modifier le signalement" : "Signaler une erreur"}</DialogTitle></DialogHeader>
          {flagging && (
            <div className="space-y-3">
              <div className="rounded-lg bg-secondary/50 px-3 py-2 text-sm">
                <div className="font-semibold">{formatXAF(Number(flagging.total))}</div>
                <div className="text-xs text-muted-foreground">{new Date(flagging.created_at).toLocaleString("fr-FR")}</div>
                <div className="text-xs text-muted-foreground truncate mt-0.5">{(flagging.sale_items ?? []).map((i) => `${Number(i.quantity)} × ${i.product_name}`).join(", ")}</div>
              </div>
              <div className="space-y-1.5">
                <Label>Motif du signalement</Label>
                <Input value={flagReason} onChange={(e) => setFlagReason(e.target.value)} placeholder="Ex : erreur de prix, annulation client…" autoFocus onKeyDown={(e) => { if (e.key === 'Enter' && flagReason.trim()) void submitFlag(); }} />
              </div>
              {flagging.flag_reason && (
                <button onClick={clearFlag} disabled={savingFlag} className="text-xs text-muted-foreground hover:text-destructive underline-offset-2 hover:underline">
                  Retirer le signalement
                </button>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFlagging(null)}>Annuler</Button>
            <Button onClick={submitFlag} disabled={savingFlag || !flagReason.trim()}>{savingFlag ? "…" : "Signaler"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── SaleEditDialog ─────────────────────────────────────────────────────────
function SaleEditDialog({ sale, onDone, paymentLabel }: { sale: HistoriqueSale; onDone: () => void; paymentLabel: (m: string) => string }) {
  type EditItem = { product_id: string | null; product_name: string; quantity: number; unit_price: number };
  const isPosSale = !sale.source || sale.source === 'pos';

  const [items, setItems] = useState<EditItem[]>(
    (sale.sale_items ?? []).map((i) => ({ product_id: i.product_id, product_name: i.product_name, quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
  );
  const [discount, setDiscount] = useState(Number(sale.discount ?? 0));
  const [paymentMethod, setPaymentMethod] = useState(sale.payment_method);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!isPosSale) return;
    api.products.list({ limit: 500 })
      .then((res: any) => setProducts((res.data ?? []).filter((p: any) => p.active !== false)))
      .catch(() => {});
  }, [isPosSale]);

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const total = Math.max(0, subtotal - discount);

  const filteredProducts = products
    .filter((p) => p.name.toLowerCase().includes(productSearch.toLowerCase()) || (p.category ?? '').toLowerCase().includes(productSearch.toLowerCase()))
    .slice(0, 8);

  const addProduct = (p: Product) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.product_id === p.id);
      if (idx >= 0) { const next = [...prev]; next[idx] = { ...next[idx], quantity: Math.round((next[idx].quantity + 1) * 1000) / 1000 }; return next; }
      return [...prev, { product_id: p.id, product_name: p.name, quantity: 1, unit_price: p.sale_price }];
    });
    setProductSearch(''); setPickerOpen(false);
  };

  const PM_OPTIONS = [
    { value: "cash", label: "Espèces", icon: "💵" },
    { value: "mtn_momo", label: "MTN MoMo", icon: "📱" },
    { value: "orange_money", label: "Orange", icon: "🟠" },
    { value: "card", label: "Carte", icon: "💳" },
    { value: "transfer", label: "Virement", icon: "🏦" },
  ];

  // Un ticket mixte peut garder sa répartition (ramenée au nouveau total) ou passer en mode unique
  const pmOptions = sale.payment_method === 'mixte'
    ? [...PM_OPTIONS, { value: "mixte", label: "Mixte", icon: "🔀" }]
    : PM_OPTIONS;

  const submit = async () => {
    if (!reason.trim()) { toast.error('Motif requis'); return; }
    if (items.length === 0) { toast.error('Au moins un article requis'); return; }
    setSaving(true);
    try {
      await api.sales.update(sale.id, {
        reason: reason.trim(),
        items: items.map((i) => ({ product_id: i.product_id, product_name: i.product_name, quantity: i.quantity, unit_price: i.unit_price })),
        discount,
        payment_method: paymentMethod,
      });
      toast.success(isPosSale ? 'Ticket modifié — stock ajusté' : 'Ticket modifié');
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Erreur'); }
    setSaving(false);
  };

  return (
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Modifier le ticket</DialogTitle>
        <p className="text-xs text-muted-foreground">{new Date(sale.created_at).toLocaleString('fr-FR')}{sale.cashier_name && ` · ${sale.cashier_name}`} · {paymentLabel(sale.payment_method)}</p>
      </DialogHeader>

      <div className="space-y-4">
        {/* Articles */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Articles</Label>
          <div className="rounded-lg border border-border divide-y divide-border overflow-hidden">
            {items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2 px-3 py-2 bg-background">
                <span className="flex-1 text-sm font-medium truncate">{item.product_name}</span>
                <label className="text-xs text-muted-foreground shrink-0">Qté</label>
                <Input type="number" step="0.01" min="0.001" value={item.quantity}
                  onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, quantity: Number(e.target.value) } : x))}
                  className="h-7 w-20 text-xs text-right" />
                <label className="text-xs text-muted-foreground shrink-0">Prix</label>
                <Input type="number" step="100" min="0" value={item.unit_price}
                  onChange={(e) => setItems((p) => p.map((x, i) => i === idx ? { ...x, unit_price: Number(e.target.value) } : x))}
                  className="h-7 w-24 text-xs text-right" />
                <span className="text-xs font-semibold tabular-nums w-20 text-right shrink-0">{formatXAF(item.quantity * item.unit_price)}</span>
                <button onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="text-muted-foreground hover:text-destructive p-1 shrink-0">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {items.length === 0 && <div className="px-3 py-4 text-center text-xs text-muted-foreground">Aucun article</div>}
          </div>

          {/* Ajout produit — boucherie uniquement */}
          {isPosSale ? (
            <div className="relative">
              <Input placeholder="+ Rechercher un produit à ajouter…" value={productSearch}
                onChange={(e) => { setProductSearch(e.target.value); setPickerOpen(true); }}
                onFocus={() => setPickerOpen(true)}
                onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
                className="h-8 text-sm" />
              {pickerOpen && productSearch && filteredProducts.length > 0 && (
                <div className="absolute z-20 w-full mt-1 rounded-md border border-border bg-background shadow-lg">
                  {filteredProducts.map((p) => (
                    <button key={p.id} onMouseDown={() => addProduct(p)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-secondary/50 flex justify-between items-center">
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted-foreground">{formatXAF(p.sale_price)}/{p.unit}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic px-1">
              Ticket {sale.source === 'shawarma' ? 'shawarma' : 'alimentation'} — modifier les quantités et prix existants uniquement.
            </p>
          )}
        </div>

        {/* Remise + Total */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Remise (XAF)</Label>
            <Input type="number" min="0" step="100" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="h-8" />
          </div>
          <div className="rounded-lg border border-border p-3 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Total corrigé</span>
            <span className="text-xl font-bold text-primary tabular-nums">{formatXAF(total)}</span>
          </div>
        </div>

        {/* Mode de paiement */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mode de paiement</Label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1">
            {pmOptions.map((pm) => (
              <button key={pm.value} onClick={() => setPaymentMethod(pm.value)}
                className={`rounded-lg py-2 px-1 text-center transition-all ${paymentMethod === pm.value ? "ring-2 ring-primary bg-primary/10 scale-105 shadow" : "bg-secondary/40 border border-border hover:border-primary/50"}`}>
                <div className="text-base leading-none">{pm.icon}</div>
                <div className="text-[9px] font-bold mt-0.5 leading-tight">{pm.label}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Motif */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Motif de modification *</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="Ex : erreur de quantité, mauvais produit scanné, remise oubliée…"
            onKeyDown={(e) => { if (e.key === 'Enter' && reason.trim()) void submit(); }}
            className="h-9" />
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>Annuler</Button>
        <Button onClick={submit} disabled={saving || !reason.trim() || items.length === 0}>
          {saving ? "Enregistrement…" : "Enregistrer la modification"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// ── ModificationsDialog ────────────────────────────────────────────────────
function parseJsonItems(v: unknown): Array<{ product_name: string; quantity: number; unit_price: number }> {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
}

function ModificationsDialog({ saleId, onClose, paymentLabel }: { saleId: string; onClose: () => void; paymentLabel: (m: string) => string }) {
  const [mods, setMods] = useState<SaleModification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.sales.modifications(saleId)
      .then((data: any) => setMods(data ?? []))
      .catch((e: Error) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [saleId]);

  return (
    <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
      <DialogHeader><DialogTitle>Journal des modifications</DialogTitle></DialogHeader>
      {loading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Chargement…</div>
      ) : mods.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Aucune modification enregistrée.</div>
      ) : (
        <div className="space-y-3">
          {mods.map((mod, idx) => (
            <div key={mod.id} className="rounded-lg border border-border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">{mod.modifier_name ?? 'Inconnu'}</span>
                <span className="text-xs text-muted-foreground">{new Date(mod.modified_at).toLocaleString('fr-FR')}</span>
              </div>
              <div className="text-sm italic text-muted-foreground">"{mod.reason}"</div>
              <div className="flex items-center gap-2 text-sm">
                <span className="line-through text-muted-foreground tabular-nums">{formatXAF(Number(mod.old_total))}</span>
                <span className="text-muted-foreground">→</span>
                <span className="font-semibold tabular-nums">{formatXAF(Number(mod.new_total))}</span>
                {mod.old_payment_method !== mod.new_payment_method && (
                  <span className="text-xs text-muted-foreground ml-1">· {paymentLabel(mod.old_payment_method ?? '')} → {paymentLabel(mod.new_payment_method ?? '')}</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs border-t border-border pt-2">
                <div>
                  <div className="font-medium text-muted-foreground mb-1">Avant</div>
                  {parseJsonItems(mod.old_items).map((item, i) => (
                    <div key={i} className="text-muted-foreground">{Number(item.quantity)} × {item.product_name}</div>
                  ))}
                </div>
                <div>
                  <div className="font-medium mb-1">Après</div>
                  {parseJsonItems(mod.new_items).map((item, i) => (
                    <div key={i}>{Number(item.quantity)} × {item.product_name}</div>
                  ))}
                </div>
              </div>
              {idx < mods.length - 1 && <div className="text-xs text-center text-muted-foreground pt-1">↑ plus récent</div>}
            </div>
          ))}
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Fermer</Button>
      </DialogFooter>
    </DialogContent>
  );
}

// Commande saisie après coup (coupure de courant) : encaissée à cette date
function DeferredBadge({ date }: { date: string }) {
  return (
    <span title="Saisie différée : encaissée à cette date" className="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700">
      <CalendarClock className="h-3 w-3" />{new Date(date).toLocaleDateString("fr-FR")}
    </span>
  );
}
