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
import { ArrowDownCircle, ArrowUpCircle, Plus } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/stocks")({ component: StocksPage });

type Product = { id: string; name: string; unit: string; stock_quantity: number; low_stock_threshold: number };
type Movement = {
  id: string;
  product_id: string;
  movement_type: string;
  quantity: number;
  note: string | null;
  created_at: string;
  products: { name: string; unit: string } | null;
};

function StocksPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    try {
      const [overview, mvts] = await Promise.all([
        api.stock.overview() as Promise<{ products: Product[] }>,
        api.stock.movements({ limit: 20 }) as Promise<{ data: Movement[] }>,
      ]);
      setProducts((overview as any).products ?? []);
      setMovements((mvts as any).data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };
  useEffect(() => { void load(); }, []);

  return (
    <AppShell
      title="Stocks"
      subtitle="Suivi en temps réel et mouvements"
      actions={
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1.5" />Mouvement</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Nouveau mouvement de stock</DialogTitle></DialogHeader>
            <MovementForm products={products} onDone={() => { setOpen(false); void load(); }} />
          </DialogContent>
        </Dialog>
      }
    >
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
              {products.length === 0 && <tr><td className="px-5 py-10 text-center text-muted-foreground">Aucun produit</td></tr>}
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
              return (
                <div key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <Icon className={`h-5 w-5 ${tone}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{m.products?.name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">{labelForType(m.movement_type)} • {new Date(m.created_at).toLocaleString("fr-FR")}</div>
                  </div>
                  <div className={`text-sm font-semibold ${tone}`}>
                    {positive ? "+" : ""}{Number(m.quantity).toFixed(2)} {m.products?.unit}
                  </div>
                </div>
              );
            })}
            {movements.length === 0 && <div className="px-5 py-10 text-center text-sm text-muted-foreground">Aucun mouvement</div>}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}

function labelForType(t: string) {
  return { in: "Entrée", out: "Sortie", loss: "Perte", adjustment: "Ajustement", sale: "Vente" }[t] ?? t;
}

function MovementForm({ products, onDone }: { products: Product[]; onDone: () => void }) {
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [type, setType] = useState("in");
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
          <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Type</Label>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="in">Entrée (livraison)</SelectItem>
              <SelectItem value="out">Sortie</SelectItem>
              <SelectItem value="loss">Perte / déchet</SelectItem>
              <SelectItem value="adjustment">Ajustement</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Quantité</Label><Input type="number" step="0.001" min="0.001" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} /></div>
      </div>
      <div className="space-y-1.5"><Label>Note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optionnel" /></div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : "Enregistrer"}</Button>
    </form>
  );
}
