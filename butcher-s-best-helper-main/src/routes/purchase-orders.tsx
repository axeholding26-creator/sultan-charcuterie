import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatXAF, formatDate } from "@/lib/format";

export const Route = createFileRoute("/purchase-orders")({ component: POPage });
type PO = { id: string; reference: string | null; supplier_id: string; status: string; total: number; expected_at: string | null; received_at: string | null; suppliers: { name: string } | null };
type Supplier = { id: string; name: string };
type Product = { id: string; name: string; unit: string; purchase_price: number };
const STATUSES = [{ v: "draft", l: "Brouillon" }, { v: "ordered", l: "Commandée" }, { v: "received", l: "Reçue" }, { v: "cancelled", l: "Annulée" }];

function POPage() {
  const [items, setItems] = useState<PO[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    try {
      const [pos, sups, prods] = await Promise.all([
        api.purchaseOrders.list({ limit: 100 }) as Promise<{ data: PO[] }>,
        api.suppliers.list({ limit: 200 }) as Promise<{ data: Supplier[] }>,
        api.products.list({ limit: 200 }) as Promise<{ data: Product[] }>,
      ]);
      setItems(pos.data ?? []);
      setSuppliers(sups.data ?? []);
      setProducts(prods.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };
  useEffect(() => { void load(); }, []);

  const setStatus = async (id: string, status: string) => {
    try {
      if (status === "received") {
        await api.purchaseOrders.receive(id, { items: [] });
      } else {
        await api.purchaseOrders.update(id, { status });
      }
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer ?")) return;
    try {
      await api.purchaseOrders.update(id, { status: "cancelled" });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell title="Commandes d'achat" subtitle="Approvisionnement chez vos fournisseurs"
      actions={<Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1.5" />Nouvelle commande</Button></DialogTrigger>
        <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Nouvelle commande d'achat</DialogTitle></DialogHeader>
          <POForm suppliers={suppliers} products={products} onDone={() => { setOpen(false); void load(); }} /></DialogContent>
      </Dialog>}>
      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground"><tr className="text-left">
            <th className="px-4 py-3 font-medium">Référence</th><th className="px-4 py-3 font-medium">Fournisseur</th>
            <th className="px-4 py-3 font-medium">Prévue le</th><th className="px-4 py-3 font-medium text-right">Total</th>
            <th className="px-4 py-3 font-medium">Statut</th><th className="px-4 py-3"></th></tr></thead>
          <tbody className="divide-y divide-border">
            {items.map((o) => (
              <tr key={o.id} className="hover:bg-secondary/30">
                <td className="px-4 py-3 font-mono">{o.reference ?? o.id.slice(0, 8)}</td>
                <td className="px-4 py-3">{o.suppliers?.name ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{formatDate(o.expected_at)}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatXAF(o.total)}</td>
                <td className="px-4 py-3">
                  <Select value={o.status} onValueChange={(v) => setStatus(o.id, v)}>
                    <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>{STATUSES.map((s) => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}</SelectContent>
                  </Select>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => onDelete(o.id)} className="text-muted-foreground hover:text-destructive p-1.5" title="Annuler la commande"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">Aucune commande d'achat.</td></tr>}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}

type POItem = { product_id: string; product_name: string; quantity: number; unit_price: number; unit: string };

function POForm({ suppliers, products, onDone }: { suppliers: Supplier[]; products: Product[]; onDone: () => void }) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [reference, setReference] = useState("");
  const [expectedAt, setExpectedAt] = useState("");
  const [poItems, setPoItems] = useState<POItem[]>([]);
  const [selProduct, setSelProduct] = useState(products[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [saving, setSaving] = useState(false);

  const addItem = () => {
    const p = products.find((pr) => pr.id === selProduct);
    if (!p) return;
    setPoItems((prev) => {
      const existing = prev.findIndex((i) => i.product_id === p.id);
      if (existing >= 0) {
        const next = [...prev];
        next[existing] = { ...next[existing], quantity: next[existing].quantity + qty };
        return next;
      }
      return [...prev, { product_id: p.id, product_name: p.name, quantity: qty, unit_price: p.purchase_price, unit: p.unit }];
    });
    setQty(1);
  };

  const removeItem = (idx: number) => setPoItems((prev) => prev.filter((_, i) => i !== idx));

  const total = poItems.reduce((s, i) => s + i.quantity * i.unit_price, 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplierId) { toast.error("Sélectionnez un fournisseur"); return; }
    if (poItems.length === 0) { toast.error("Ajoutez au moins un produit"); return; }
    setSaving(true);
    try {
      await api.purchaseOrders.create({ supplier_id: supplierId, reference: reference || undefined, expected_at: expectedAt || undefined, items: poItems });
      toast.success("Créée"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label>Fournisseur *</Label>
        <Select value={supplierId} onValueChange={setSupplierId}>
          <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
          <SelectContent>{suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Référence</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Date prévue</Label><Input type="date" value={expectedAt} onChange={(e) => setExpectedAt(e.target.value)} /></div>
      </div>
      <div className="rounded-md border border-border p-3 space-y-2">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">Articles</Label>
        <div className="flex gap-2">
          <Select value={selProduct} onValueChange={setSelProduct}>
            <SelectTrigger className="flex-1"><SelectValue placeholder="Produit…" /></SelectTrigger>
            <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
          <Input type="number" step="0.001" min="0.001" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="w-20" placeholder="Qté" />
          <Button type="button" variant="outline" size="sm" onClick={addItem}><Plus className="h-4 w-4" /></Button>
        </div>
        {poItems.length > 0 && (
          <div className="divide-y divide-border">
            {poItems.map((item, i) => (
              <div key={i} className="flex items-center justify-between py-1.5 text-sm">
                <span className="truncate flex-1">{item.product_name}</span>
                <span className="text-muted-foreground mx-2">{item.quantity} {item.unit} × {formatXAF(item.unit_price)}</span>
                <button type="button" onClick={() => removeItem(i)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
            <div className="pt-2 text-sm font-semibold text-right">Total : {formatXAF(total)}</div>
          </div>
        )}
      </div>
      {suppliers.length === 0 && <div className="text-xs text-warning">Aucun fournisseur — créez-en un d'abord.</div>}
      <Button type="submit" disabled={saving || !supplierId || poItems.length === 0} className="w-full">{saving ? "…" : "Créer"}</Button>
    </form>
  );
}
