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
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/products")({ component: ProductsPage });

type Product = {
  id: string;
  name: string;
  category: string;
  sku: string | null;
  unit: string;
  purchase_price: number;
  sale_price: number;
  stock_quantity: number;
  low_stock_threshold: number;
  origin: string | null;
  active: boolean;
   barcode_scale_prefix: string | null;
};

const CATEGORIES = [
  "Bœuf",
  "Poulet",
  "Agneau",
  "Fruits & Légumes",
];
const ORIGINS = ["Cameroun", "Bafoussam", "Ngaoundéré", "Maroua", "Garoua", "Importé"];

function ProductsPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [search, setSearch] = useState("");

  const load = async () => {
    try {
      const res = await api.products.list({ limit: 200, active: true }) as { data: Product[] };
      setProducts(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };
  useEffect(() => { void load(); }, []);

  const filtered = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer ce produit ?")) return;
    try {
      await api.products.delete(id);
      toast.success("Produit désactivé"); load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell
      title="Produits"
      subtitle="Catalogue et fiches produits"
      actions={
        <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditing(null)}><Plus className="h-4 w-4 mr-1.5" />Nouveau produit</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>{editing ? "Modifier le produit" : "Nouveau produit"}</DialogTitle></DialogHeader>
            <ProductForm key={editing?.id ?? "new"} initial={editing} isAdmin={user?.role === "admin"} onDone={() => { setOpen(false); setEditing(null); load(); }} />
          </DialogContent>
        </Dialog>
      }
    >
      <div className="mb-4">
        <Input placeholder="Rechercher un produit…" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-sm" />
      </div>
      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-3 font-medium">Produit</th>
              <th className="px-4 py-3 font-medium">Catégorie</th>
              <th className="px-4 py-3 font-medium text-right">Prix vente</th>
              <th className="px-4 py-3 font-medium text-right">Stock</th>
              <th className="px-4 py-3 font-medium">Origine</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((p) => {
              const low = Number(p.stock_quantity) <= Number(p.low_stock_threshold);
              return (
                <tr key={p.id} className="hover:bg-secondary/30">
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.name}</div>
                    {p.sku && <div className="text-xs text-muted-foreground">{p.sku}</div>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{p.category}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatXAF(p.sale_price)}<span className="text-xs text-muted-foreground">/{p.unit}</span></td>
                  <td className={`px-4 py-3 text-right font-medium ${low ? "text-warning" : ""}`}>
                    {Number(p.stock_quantity).toFixed(2)} {p.unit}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{p.origin ?? "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => { setEditing(p); setOpen(true); }} className="text-muted-foreground hover:text-foreground p-1.5"><Pencil className="h-4 w-4" /></button>
                    {user?.role === "admin" && (
                      <button onClick={() => onDelete(p.id)} className="text-muted-foreground hover:text-destructive p-1.5"><Trash2 className="h-4 w-4" /></button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">Aucun produit. Créez votre premier produit.</td></tr>
            )}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}

function ProductForm({ initial, isAdmin, onDone }: { initial: Product | null; isAdmin: boolean; onDone: () => void }) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    category: initial?.category ?? CATEGORIES[0],
    sku: initial?.sku ?? "",
    unit: initial?.unit ?? "kg",
    purchase_price: Number(initial?.purchase_price ?? 0),
    sale_price: Number(initial?.sale_price ?? 0),
    stock_quantity: Number(initial?.stock_quantity ?? 0),
    low_stock_threshold: Number(initial?.low_stock_threshold ?? 5),
    origin: initial?.origin ?? "",
    barcode_scale_prefix: initial?.barcode_scale_prefix ?? "",
  });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { stock_quantity: _sq, ...updateFields } = form;
    const payload = initial
      ? { ...updateFields, sku: form.sku || null, origin: form.origin || null, barcode_scale_prefix: form.barcode_scale_prefix || null }
      : { ...form, sku: form.sku || null, origin: form.origin || null, barcode_scale_prefix: form.barcode_scale_prefix || null };
    try {
      if (initial) await api.products.update(initial.id, payload);
      else await api.products.create(payload);
      toast.success(initial ? "Produit mis à jour" : "Produit créé"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5"><Label>Nom</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Catégorie</Label>
          <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Unité</Label>
          <Select value={form.unit} onValueChange={(v) => setForm({ ...form, unit: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="kg">Kilogramme</SelectItem>
              <SelectItem value="piece">Pièce</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Prix d'achat (FCFA)</Label><Input type="number" step="1" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: Number(e.target.value) })} /></div>
        <div className="space-y-1.5">
          <Label>Prix de vente (FCFA)</Label>
          <Input type="number" step="1" value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: Number(e.target.value) })} disabled={!isAdmin} />
          {!isAdmin && <p className="text-xs text-muted-foreground">Modification réservée à l'administrateur.</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Stock initial</Label><Input type="number" step="0.001" value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: Number(e.target.value) })} disabled={!!initial} /></div>
        <div className="space-y-1.5"><Label>Seuil d'alerte</Label><Input type="number" step="0.001" value={form.low_stock_threshold} onChange={(e) => setForm({ ...form, low_stock_threshold: Number(e.target.value) })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>SKU</Label><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Origine</Label>
          <Select value={form.origin || ""} onValueChange={(v) => setForm({ ...form, origin: v })}>
            <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
            <SelectContent>{ORIGINS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Code balance</Label>
        <Input
          value={form.barcode_scale_prefix ?? ""}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            setForm({ ...form, barcode_scale_prefix: digits.slice(0, 13) });
          }}
          placeholder="2200101234567"
          maxLength={13}
          inputMode="numeric"
          autoComplete="off"
        />
        <p className="text-xs text-muted-foreground">
          Scanner une étiquette balance — les 7 premiers chiffres sont extraits automatiquement. Tous les labels de ce produit seront reconnus, quelle que soit la quantité pesée.
        </p>
      </div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : initial ? "Mettre à jour" : "Créer"}</Button>
    </form>
  );
}