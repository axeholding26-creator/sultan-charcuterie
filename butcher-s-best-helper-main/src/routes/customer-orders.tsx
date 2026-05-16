import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { formatXAF, formatDateTime, waLink } from "@/lib/format";

export const Route = createFileRoute("/customer-orders")({ component: COPage });
type CO = { id: string; reference: string | null; customer_name: string; customer_phone: string | null; event_type: string | null; pickup_date: string; status: string; deposit: number; total: number; note: string | null };

const STATUSES = [{ v: "pending", l: "En attente" }, { v: "confirmed", l: "Confirmée" }, { v: "ready", l: "Prête" }, { v: "delivered", l: "Livrée" }, { v: "cancelled", l: "Annulée" }];
const EVENTS = ["tabaski", "aid", "mariage", "bapteme", "funerailles", "autre"];

function COPage() {
  const [items, setItems] = useState<CO[]>([]);
  const [open, setOpen] = useState(false);

  const load = async () => {
    try {
      const res = await api.customerOrders.list({ limit: 200 }) as { data: CO[] };
      setItems(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };
  useEffect(() => { void load(); }, []);

  const setStatus = async (id: string, status: string) => {
    try {
      await api.customerOrders.update(id, { status });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer ?")) return;
    try {
      await api.customerOrders.delete(id);
      toast.success("Supprimé"); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell title="Commandes & événements" subtitle="Tabaski, Aïd, mariages, baptêmes…"
      actions={<Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild><Button><Plus className="h-4 w-4 mr-1.5" />Nouvelle commande</Button></DialogTrigger>
        <DialogContent><DialogHeader><DialogTitle>Nouvelle commande</DialogTitle></DialogHeader>
          <COForm onDone={() => { setOpen(false); void load(); }} /></DialogContent>
      </Dialog>}>
      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground"><tr className="text-left">
            <th className="px-4 py-3 font-medium">Client</th><th className="px-4 py-3 font-medium">Événement</th>
            <th className="px-4 py-3 font-medium">Retrait</th><th className="px-4 py-3 font-medium text-right">Acompte / Total</th>
            <th className="px-4 py-3 font-medium">Statut</th><th className="px-4 py-3"></th></tr></thead>
          <tbody className="divide-y divide-border">
            {items.map((o) => (
              <tr key={o.id} className="hover:bg-secondary/30">
                <td className="px-4 py-3"><div className="font-medium">{o.customer_name}</div><div className="text-xs text-muted-foreground">{o.customer_phone ?? "—"}</div></td>
                <td className="px-4 py-3 capitalize text-muted-foreground">{o.event_type ?? "—"}</td>
                <td className="px-4 py-3 text-muted-foreground">{formatDateTime(o.pickup_date)}</td>
                <td className="px-4 py-3 text-right tabular-nums"><span className="text-muted-foreground">{formatXAF(o.deposit)}</span> / <span className="font-semibold">{formatXAF(o.total)}</span></td>
                <td className="px-4 py-3">
                  <Select value={o.status} onValueChange={(v) => setStatus(o.id, v)}>
                    <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                    <SelectContent>{STATUSES.map((s) => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}</SelectContent>
                  </Select>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {o.customer_phone && (
                    <a href={waLink(o.customer_phone, `Bonjour ${o.customer_name}, votre commande à Sultan Charcuterie est ${o.status === "ready" ? "prête à être retirée" : "bien enregistrée"} pour le ${formatDateTime(o.pickup_date)}.`)} target="_blank" rel="noreferrer" className="text-success p-1.5 inline-block"><MessageCircle className="h-4 w-4" /></a>
                  )}
                  <button onClick={() => onDelete(o.id)} className="text-muted-foreground hover:text-destructive p-1.5"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">Aucune commande.</td></tr>}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}

function COForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ customer_name: "", customer_phone: "", event_type: "tabaski", pickup_date: "", deposit: 0, total: 0, note: "" });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.customerOrders.create({ ...f, note: f.note || undefined });
      toast.success("Créée"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Client *</Label><Input required value={f.customer_name} onChange={(e) => setF({ ...f, customer_name: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Téléphone *</Label><Input required placeholder="+237 6…" value={f.customer_phone} onChange={(e) => setF({ ...f, customer_phone: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Événement</Label>
          <Select value={f.event_type} onValueChange={(v) => setF({ ...f, event_type: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{EVENTS.map((e) => <SelectItem key={e} value={e} className="capitalize">{e}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Date de retrait *</Label><Input required type="datetime-local" value={f.pickup_date} onChange={(e) => setF({ ...f, pickup_date: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Acompte (FCFA)</Label><Input type="number" value={f.deposit} onChange={(e) => setF({ ...f, deposit: Number(e.target.value) })} /></div>
        <div className="space-y-1.5"><Label>Total (FCFA)</Label><Input type="number" value={f.total} onChange={(e) => setF({ ...f, total: Number(e.target.value) })} /></div>
      </div>
      <div className="space-y-1.5"><Label>Note</Label><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : "Créer"}</Button>
    </form>
  );
}
