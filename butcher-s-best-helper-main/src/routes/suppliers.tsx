import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, ShieldCheck, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDate, waLink } from "@/lib/format";

export const Route = createFileRoute("/suppliers")({ component: SuppliersPage });
type Supplier = { id: string; name: string; contact_name: string | null; phone: string | null; whatsapp: string | null; email: string | null; address: string | null; is_halal_certified: boolean; halal_cert_number: string | null; halal_cert_expiry: string | null; notes: string | null; active: boolean };

function SuppliersPage() {
  const [items, setItems] = useState<Supplier[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);

  const load = async () => {
    try {
      const res = await api.suppliers.list({ limit: 200 }) as { data: Supplier[] };
      setItems(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement"); }
  };
  useEffect(() => { void load(); }, []);

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer ?")) return;
    try {
      await api.suppliers.delete(id);
      toast.success("Supprimé"); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell title="Fournisseurs" subtitle="Éleveurs, abattoirs et grossistes"
      actions={<Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}>
        <DialogTrigger asChild><Button onClick={() => setEditing(null)}><Plus className="h-4 w-4 mr-1.5" />Nouveau fournisseur</Button></DialogTrigger>
        <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{editing ? "Modifier" : "Nouveau fournisseur"}</DialogTitle></DialogHeader>
          <SupplierForm key={editing?.id ?? "new"} initial={editing} onDone={() => { setOpen(false); setEditing(null); void load(); }} /></DialogContent>
      </Dialog>}>
      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground"><tr className="text-left">
            <th className="px-4 py-3 font-medium">Fournisseur</th><th className="px-4 py-3 font-medium">Contact</th>
            <th className="px-4 py-3 font-medium">Certification</th><th className="px-4 py-3"></th></tr></thead>
          <tbody className="divide-y divide-border">
            {items.map((s) => (
              <tr key={s.id} className="hover:bg-secondary/30">
                <td className="px-4 py-3"><div className="font-medium">{s.name}</div>{s.contact_name && <div className="text-xs text-muted-foreground">{s.contact_name}</div>}</td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{s.phone}{s.whatsapp && s.whatsapp !== s.phone && <div>WA: {s.whatsapp}</div>}</td>
                <td className="px-4 py-3">{s.is_halal_certified ? <span className="inline-flex items-center gap-1 text-success text-xs"><ShieldCheck className="h-3.5 w-3.5" />Certifié{s.halal_cert_expiry && ` jusqu'au ${formatDate(s.halal_cert_expiry)}`}</span> : <span className="text-xs text-muted-foreground">—</span>}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {s.whatsapp && <a href={waLink(s.whatsapp, `Bonjour ${s.contact_name ?? s.name}`)} target="_blank" rel="noreferrer" className="text-success p-1.5 inline-block"><MessageCircle className="h-4 w-4" /></a>}
                  <button onClick={() => { setEditing(s); setOpen(true); }} className="text-muted-foreground hover:text-foreground p-1.5"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => onDelete(s.id)} className="text-muted-foreground hover:text-destructive p-1.5"><Trash2 className="h-4 w-4" /></button>
                </td>
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={4} className="px-4 py-12 text-center text-muted-foreground">Aucun fournisseur.</td></tr>}
          </tbody>
        </table>
      </Card>
    </AppShell>
  );
}

function SupplierForm({ initial, onDone }: { initial: Supplier | null; onDone: () => void }) {
  const [f, setF] = useState({ name: initial?.name ?? "", contact_name: initial?.contact_name ?? "", phone: initial?.phone ?? "", whatsapp: initial?.whatsapp ?? "", email: initial?.email ?? "", address: initial?.address ?? "", is_halal_certified: initial?.is_halal_certified ?? true, halal_cert_number: initial?.halal_cert_number ?? "", halal_cert_expiry: initial?.halal_cert_expiry ?? "" });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const payload = { ...f, contact_name: f.contact_name || undefined, phone: f.phone || undefined, whatsapp: f.whatsapp || f.phone || undefined, email: f.email || undefined, address: f.address || undefined, halal_cert_number: f.halal_cert_number || undefined, halal_cert_expiry: f.halal_cert_expiry || undefined };
    try {
      if (initial) await api.suppliers.update(initial.id, payload);
      else await api.suppliers.create(payload);
      toast.success("OK"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5"><Label>Nom *</Label><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Contact</Label><Input value={f.contact_name} onChange={(e) => setF({ ...f, contact_name: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Téléphone</Label><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>WhatsApp</Label><Input value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
      </div>
      <div className="space-y-1.5"><Label>Adresse</Label><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
      <div className="rounded-md border border-border p-3 space-y-2 bg-secondary/30">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_halal_certified} onChange={(e) => setF({ ...f, is_halal_certified: e.target.checked })} />Fournisseur certifié halal</label>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label className="text-xs">N° certificat</Label><Input value={f.halal_cert_number} onChange={(e) => setF({ ...f, halal_cert_number: e.target.value })} /></div>
          <div className="space-y-1.5"><Label className="text-xs">Expire le</Label><Input type="date" value={f.halal_cert_expiry} onChange={(e) => setF({ ...f, halal_cert_expiry: e.target.value })} /></div>
        </div>
      </div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : initial ? "Mettre à jour" : "Créer"}</Button>
    </form>
  );
}
