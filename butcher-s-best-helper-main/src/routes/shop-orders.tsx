import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Trash2, Plus, Search, ShoppingCart, Send, ClipboardList, CheckCircle2, X, UserPlus, User } from "lucide-react";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/shop-orders")({ component: ShopOrdersPage });

type Product = { id: string; name: string; unit: string; sale_price: number; stock_quantity: number; category: string; active: boolean; barcode_scale_prefix: string | null };
type CartItem = { product: Product; quantity: number };
type Customer = { id: string; full_name: string; phone: string | null; loyalty_points: number };
type ShopOrder = {
  id: string; order_number: number; customer_name: string | null; note: string | null;
  total: number; payment_method: string; status: string; created_at: string;
  items: { product_name: string; unit: string; quantity: number; unit_price: number; subtotal: number }[];
};

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Espèces", mtn_momo: "MTN MoMo", orange_money: "Orange Money", card: "Carte", transfer: "Virement",
};

function ShopOrdersPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");

  // Sélection client
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const customerInputRef = useRef<HTMLInputElement>(null);

  const [note, setNote] = useState("");
  const [payment, setPayment] = useState("cash");
  const [submitting, setSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [recentOrders, setRecentOrders] = useState<ShopOrder[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const [p, o, c] = await Promise.allSettled([
      api.products.list({ limit: 500 }) as Promise<{ data: Product[] }>,
      api.shopOrders.list('pending') as Promise<ShopOrder[]>,
      api.customers.list({ limit: 500 }) as Promise<{ data: Customer[] }>,
    ]);
    if (p.status === 'fulfilled') {
      setProducts(
        (p.value.data ?? [])
          .filter((pr) => pr.active !== false)
          .map((pr) => ({ ...pr, sale_price: Number(pr.sale_price) }))
      );
    }
    if (o.status === 'fulfilled') setRecentOrders(o.value ?? []);
    if (c.status === 'fulfilled') setCustomers(c.value.data ?? []);
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => { if (window.innerWidth >= 1024) searchRef.current?.focus(); }, []);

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

  // Suggestions clients filtrées
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => c.full_name.toLowerCase().includes(q) || (c.phone ?? "").includes(q))
      .slice(0, 6);
  }, [customers, customerSearch]);

  const isNewCustomer = customerSearch.trim().length > 0 && !selectedCustomer && filteredCustomers.length === 0;

  const total = cart.reduce((s, c) => s + Number(c.product.sale_price) * c.quantity, 0);

  const addToCart = (p: Product) => {
    setCart((prev) => {
      const i = prev.findIndex((c) => c.product.id === p.id);
      if (i >= 0) { const next = [...prev]; next[i] = { ...next[i], quantity: next[i].quantity + 1 }; return next; }
      return [...prev, { product: p, quantity: 1 }];
    });
    setSearch(""); searchRef.current?.focus();
  };

  const updateQty = (id: string, q: number) => {
    if (q <= 0) { setCart((prev) => prev.filter((c) => c.product.id !== id)); return; }
    setCart((prev) => prev.map((c) => c.product.id === id ? { ...c, quantity: q } : c));
  };

  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") { setSearch(""); return; }
    if (e.key !== "Enter") return;
    const q = e.currentTarget.value.trim();
    if (!q) return;
    if (filtered[0]) { addToCart(filtered[0]); return; }
    toast.error(`Produit introuvable : ${q}`);
  };

  const selectCustomer = (c: Customer) => {
    setSelectedCustomer(c);
    setCustomerSearch(c.full_name);
    setShowCustomerDropdown(false);
    setNewCustomerPhone("");
  };

  const clearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerSearch("");
    setNewCustomerPhone("");
    setTimeout(() => customerInputRef.current?.focus(), 50);
  };

  const submitOrder = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const items = cart.map((c) => ({
        product_id: c.product.id,
        product_name: c.product.name,
        unit: c.product.unit,
        quantity: c.quantity,
        unit_price: Number(c.product.sale_price),
      }));

      const customerName = selectedCustomer?.full_name ?? (customerSearch.trim() || undefined);
      const customerPhone = selectedCustomer ? undefined : (newCustomerPhone.trim() || undefined);
      const customerId = selectedCustomer?.id ?? undefined;

      await api.shopOrders.create({
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_id: customerId,
        note: note.trim() || undefined,
        payment_method: payment,
        items,
      });

      toast.success("Commande envoyée à la caisse !");
      setCart([]);
      setCustomerSearch(""); setSelectedCustomer(null); setNewCustomerPhone("");
      setNote(""); setCartOpen(false);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSubmitting(false);
  };

  const cancelOrder = async (id: string) => {
    try {
      await api.shopOrders.delete(id);
      toast.success("Commande annulée");
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const cartContent = (
    <>
      {/* Sélection / création client */}
      <div className="space-y-2 mb-4">
        <p className="text-sm font-bold text-muted-foreground uppercase tracking-wide">Client</p>

        {selectedCustomer ? (
          <div className="flex items-center gap-2 rounded-lg bg-primary/10 border border-primary/30 px-3 py-2.5">
            <User className="h-4 w-4 text-primary shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm truncate">{selectedCustomer.full_name}</div>
              {selectedCustomer.phone && <div className="text-xs text-muted-foreground">{selectedCustomer.phone}</div>}
            </div>
            <button onClick={clearCustomer} className="text-muted-foreground hover:text-destructive shrink-0">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="relative">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                ref={customerInputRef}
                placeholder="Nom du client (rechercher ou nouveau)"
                value={customerSearch}
                onChange={(e) => { setCustomerSearch(e.target.value); setShowCustomerDropdown(true); }}
                onFocus={() => setShowCustomerDropdown(true)}
                onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 150)}
                className="h-11 pl-9 font-semibold"
              />
            </div>
            {/* Dropdown suggestions */}
            {showCustomerDropdown && filteredCustomers.length > 0 && (
              <div className="absolute z-50 top-full left-0 right-0 mt-1 rounded-lg border border-border bg-background shadow-lg overflow-hidden">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    onMouseDown={() => selectCustomer(c)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-secondary/60 text-left"
                  >
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-sm">{c.full_name}</div>
                      {c.phone && <div className="text-xs text-muted-foreground">{c.phone}</div>}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {/* Nouveau client */}
            {isNewCustomer && (
              <div className="mt-2 rounded-lg border border-dashed border-primary/50 bg-primary/5 px-3 py-2.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <UserPlus className="h-3.5 w-3.5" />
                  Nouveau client — sera ajouté à la base
                </div>
                <Input
                  placeholder="Téléphone (optionnel)"
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  className="h-9 text-sm font-semibold"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Articles du panier */}
      {cart.length === 0 ? (
        <p className="text-base font-semibold text-muted-foreground text-center py-8">
          Sélectionnez un produit pour commencer
        </p>
      ) : (
        <div className="space-y-2">
          {cart.map((c) => (
            <div key={c.product.id} className="flex items-center gap-2 pb-2 border-b border-border/60 last:border-0">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold truncate">{c.product.name}</div>
                <div className="text-xs text-muted-foreground">{formatXAF(c.product.sale_price)}/{c.product.unit}</div>
              </div>
              <Input
                type="number" step="0.01" min="0.01"
                value={c.quantity}
                onChange={(e) => updateQty(c.product.id, Number(e.target.value))}
                className="h-8 w-20 text-center font-bold"
              />
              <span className="text-sm font-bold tabular-nums w-24 text-right">
                {formatXAF(Number(c.product.sale_price) * c.quantity)}
              </span>
              <button onClick={() => setCart((prev) => prev.filter((x) => x.product.id !== c.product.id))} className="text-muted-foreground hover:text-destructive p-1">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-border mt-4 pt-4 space-y-3">
        <Input
          placeholder="Note / remarque (optionnel)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="h-10 font-semibold"
        />
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-muted-foreground">Total</span>
          <span className="text-2xl font-extrabold tabular-nums text-primary">{formatXAF(total)}</span>
        </div>
        <Select value={payment} onValueChange={setPayment}>
          <SelectTrigger className="h-11 font-semibold"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="cash">Espèces</SelectItem>
            <SelectItem value="mtn_momo">MTN Mobile Money</SelectItem>
            <SelectItem value="orange_money">Orange Money</SelectItem>
            <SelectItem value="card">Carte bancaire</SelectItem>
            <SelectItem value="transfer">Virement</SelectItem>
          </SelectContent>
        </Select>
        <Button
          onClick={() => { void submitOrder(); setCartOpen(false); }}
          disabled={cart.length === 0 || submitting}
          className="w-full h-12 text-base font-extrabold gap-2"
        >
          <Send className="h-4 w-4" />
          {submitting ? "Envoi…" : "Envoyer à la caisse"}
        </Button>
      </div>
    </>
  );

  return (
    <AppShell title="Commandes" subtitle="Gérant — Prise de commande client">
      <div className="lg:grid lg:grid-cols-3 lg:gap-6">
        {/* Catalogue produits */}
        <div className="lg:col-span-2 space-y-4 pb-28 lg:pb-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={searchRef}
              placeholder="Rechercher ou scanner un produit…"
              value={search}
              onChange={(e) => {
                const val = e.target.value;
                const digits = val.replace(/\D/g, "");
                // Saisie numérique (scan balance) → conserver le code EAN-13 complet (13 chiffres max)
                if (digits.length > 0 && digits === val.trim()) {
                  setSearch(digits.slice(0, 13));
                } else {
                  setSearch(val);
                }
              }}
              onKeyDown={onSearchKey}
              className="pl-9"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filtered.map((p) => (
              <button
                key={p.id}
                onClick={() => addToCart(p)}
                className="text-left rounded-lg border border-border bg-card p-4 hover:border-primary hover:shadow-sm transition-all group"
              >
                <div className="text-xs uppercase tracking-wider text-muted-foreground">{p.category}</div>
                <div className="mt-1 font-semibold leading-tight">{p.name}</div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="font-bold text-primary text-sm">
                    {formatXAF(p.sale_price)}<span className="text-xs text-muted-foreground font-normal">/{p.unit}</span>
                  </span>
                  <Plus className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                </div>
                {cart.find((c) => c.product.id === p.id) && (
                  <div className="mt-2">
                    <span className={cn("inline-block bg-primary text-primary-foreground text-xs font-bold rounded-full px-2 py-0.5")}>
                      ×{cart.find((c) => c.product.id === p.id)!.quantity}
                    </span>
                  </div>
                )}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="col-span-full text-center text-sm text-muted-foreground py-10">Aucun produit trouvé</div>
            )}
          </div>

          {/* Commandes en attente */}
          {recentOrders.length > 0 && (
            <Card className="p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-border flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-muted-foreground" />
                <h2 className="font-bold text-sm">Commandes en attente ({recentOrders.length})</h2>
              </div>
              <div className="divide-y divide-border">
                {recentOrders.map((o) => (
                  <div key={o.id} className="px-5 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-primary">#{o.order_number}</span>
                        {o.customer_name && <span className="text-sm font-bold">{o.customer_name}</span>}
                        <span className="text-xs text-muted-foreground">{PAYMENT_LABELS[o.payment_method]}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold tabular-nums text-sm">{formatXAF(Number(o.total))}</span>
                        <button onClick={() => cancelOrder(o.id)} className="text-muted-foreground hover:text-destructive p-1">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                      {(o.items ?? []).map((item, i) => (
                        <span key={i} className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} {item.product_name}
                        </span>
                      ))}
                    </div>
                    {o.note && <div className="text-xs italic text-muted-foreground">Note : {o.note}</div>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {recentOrders.length === 0 && (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
              <CheckCircle2 className="h-8 w-8 text-muted-foreground/40" />
              Aucune commande en attente
            </div>
          )}
        </div>

        {/* Panier desktop */}
        <div className="hidden lg:block">
          <Card className="p-5 sticky top-24">
            <h2 className="font-extrabold text-base mb-4">Commande</h2>
            {cartContent}
          </Card>
        </div>
      </div>

      {/* Bouton flottant mobile */}
      <div className="fixed bottom-0 left-0 right-0 z-40 p-3 bg-background/95 backdrop-blur border-t border-border lg:hidden">
        <Button
          className="w-full h-12 text-sm font-extrabold gap-2"
          onClick={() => setCartOpen(true)}
          variant={cart.length ? "default" : "outline"}
        >
          <ShoppingCart className="h-4 w-4" />
          {cart.length > 0 ? `Commande (${cart.length}) — ${formatXAF(total)}` : "Commande vide"}
        </Button>
      </div>

      {/* Drawer mobile */}
      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl px-4 pb-8">
          <SheetHeader className="mb-3">
            <SheetTitle className="font-extrabold">Commande</SheetTitle>
          </SheetHeader>
          {cartContent}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
