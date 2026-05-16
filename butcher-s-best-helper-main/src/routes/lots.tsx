import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, ShieldCheck, Trash2, ChevronDown, ChevronRight, Receipt } from "lucide-react";
import { toast } from "sonner";
import { formatDate, formatDateTime, formatNumber, formatXAF } from "@/lib/format";

export const Route = createFileRoute("/lots")({ component: TraceabilityPage });

type Lot = { id: string; lot_code: string; animal_type: string; slaughter_date: string; slaughterhouse: string | null; halal_cert_number: string | null; carcass_weight: number | null; origin: string | null; status: string; expiry_date: string | null };
type SaleItem = { id: string; product_name: string; quantity: number; unit_price: number; subtotal: number };
type Sale = { id: string; total: number; discount: number; payment_method: string; points_earned: number; created_at: string; customers: { id: string | null; full_name: string | null; phone: string | null } | null; sale_items: SaleItem[] };

const ANIMALS = [
  { v: "beef", l: "Bœuf" }, { v: "veal", l: "Veau" }, { v: "mutton", l: "Mouton" },
  { v: "lamb", l: "Agneau" }, { v: "goat", l: "Chèvre" }, { v: "poultry", l: "Volaille" },
];
const ANIMAL_LABELS: Record<string, string> = Object.fromEntries(ANIMALS.map((a) => [a.v, a.l]));

const PAYMENT_LABELS: Record<string, string> = {
  cash: "Espèces", card: "Carte", mtn_momo: "MTN MoMo", orange_money: "Orange Money", transfer: "Virement",
};

type Period = "today" | "week" | "month";
const PERIOD_OPTIONS: { v: Period; l: string }[] = [
  { v: "today", l: "Aujourd'hui" },
  { v: "week", l: "7 derniers jours" },
  { v: "month", l: "30 derniers jours" },
];

function periodFrom(p: Period): string {
  const now = new Date();
  if (p === "today") return `${now.toISOString().slice(0, 10)}T00:00:00`;
  if (p === "week") return new Date(now.getTime() - 7 * 86400000).toISOString();
  return new Date(now.getTime() - 30 * 86400000).toISOString();
}

function TraceabilityPage() {
  const { user } = useAuth();
  const [lots, setLots] = useState<Lot[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [period, setPeriod] = useState<Period>("week");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [lotOpen, setLotOpen] = useState(false);

  const loadLots = async () => {
    try {
      const res = await api.lots.list({ limit: 200 }) as { data: Lot[] };
      setLots(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement lots"); }
  };

  const loadSales = async () => {
    try {
      const res = await api.sales.list({ from: periodFrom(period), limit: 500 }) as { data: Sale[] };
      setSales(res.data ?? []);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur chargement ventes"); }
  };

  useEffect(() => { void loadLots(); }, []);
  useEffect(() => { void loadSales(); }, [period]);

  const onDeleteLot = async (id: string) => {
    if (!confirm("Marquer ce lot comme épuisé ?")) return;
    try {
      await api.lots.update(id, { status: "depleted" });
      toast.success("Lot épuisé"); void loadLots();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const totalCA = sales.reduce((s, v) => s + Number(v.total), 0);
  const totalDiscount = sales.reduce((s, v) => s + Number(v.discount), 0);

  const canManageLots = user?.role === "admin" || user?.role === "manager";

  return (
    <AppShell title="Traçabilité & Ventes" subtitle="Historique des tickets et lots de viande">
      <Tabs defaultValue="sales">
        <TabsList className="mb-6">
          <TabsTrigger value="sales"><Receipt className="h-4 w-4 mr-1.5" />Ventes & Tickets</TabsTrigger>
          <TabsTrigger value="lots"><ShieldCheck className="h-4 w-4 mr-1.5" />Lots de viande</TabsTrigger>
        </TabsList>

        {/* ── Onglet Ventes ─────────────────────────────────────────── */}
        <TabsContent value="sales">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <Select value={period} onValueChange={(v) => setPeriod(v as Period)}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>{PERIOD_OPTIONS.map((o) => <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>)}</SelectContent>
              </Select>
              <span className="text-sm text-muted-foreground">{sales.length} ticket(s)</span>
            </div>
            <div className="flex gap-4 text-sm">
              <div className="text-right">
                <div className="text-muted-foreground text-xs">CA période</div>
                <div className="font-semibold tabular-nums">{formatXAF(totalCA)}</div>
              </div>
              {totalDiscount > 0 && (
                <div className="text-right">
                  <div className="text-muted-foreground text-xs">Remises</div>
                  <div className="font-semibold tabular-nums text-warning">{formatXAF(totalDiscount)}</div>
                </div>
              )}
            </div>
          </div>

          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 w-6"></th>
                  <th className="px-4 py-3 font-medium">N° Ticket</th>
                  <th className="px-4 py-3 font-medium">Date & heure</th>
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">Articles vendus</th>
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                  <th className="px-4 py-3 font-medium">Paiement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sales.map((s) => {
                  const isExpanded = expandedId === s.id;
                  const customer = s.customers?.full_name ?? "Anonyme";
                  const ticketNum = s.id.slice(-8).toUpperCase();
                  return (
                    <>
                      <tr
                        key={s.id}
                        className="hover:bg-secondary/30 cursor-pointer"
                        onClick={() => setExpandedId(isExpanded ? null : s.id)}
                      >
                        <td className="px-3 py-3 text-muted-foreground">
                          {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </td>
                        <td className="px-4 py-3 font-mono font-medium text-xs">{ticketNum}</td>
                        <td className="px-4 py-3 text-muted-foreground">{formatDateTime(s.created_at)}</td>
                        <td className="px-4 py-3">{customer}</td>
                        <td className="px-4 py-3">
                          <div className="space-y-0.5">
                            {(s.sale_items ?? []).map((item, i) => (
                              <div key={i} className="text-xs">
                                <span className="font-medium">{item.product_name}</span>
                                <span className="text-muted-foreground"> ×{formatNumber(item.quantity, item.quantity % 1 === 0 ? 0 : 2)}</span>
                              </div>
                            ))}
                            {(!s.sale_items || s.sale_items.length === 0) && (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatXAF(s.total)}</td>
                        <td className="px-4 py-3 text-muted-foreground">{PAYMENT_LABELS[s.payment_method] ?? s.payment_method}</td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${s.id}-detail`}>
                          <td colSpan={7} className="px-6 py-3 bg-secondary/20">
                            <div className="space-y-1">
                              {(s.sale_items ?? []).map((item, i) => (
                                <div key={i} className="flex justify-between text-xs text-muted-foreground">
                                  <span className="font-medium text-foreground">{item.product_name}</span>
                                  <span>{formatNumber(item.quantity, 3)} × {formatXAF(item.unit_price)} = <span className="font-semibold text-foreground">{formatXAF(item.subtotal)}</span></span>
                                </div>
                              ))}
                              {Number(s.discount) > 0 && (
                                <div className="flex justify-between text-xs pt-1 border-t border-border mt-1">
                                  <span className="text-warning">Remise</span>
                                  <span className="text-warning">− {formatXAF(s.discount)}</span>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
                {sales.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">Aucune vente sur cette période.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        {/* ── Onglet Lots ────────────────────────────────────────────── */}
        <TabsContent value="lots">
          {canManageLots && (
            <div className="flex justify-end mb-4">
              <Dialog open={lotOpen} onOpenChange={setLotOpen}>
                <DialogTrigger asChild>
                  <Button><Plus className="h-4 w-4 mr-1.5" />Nouveau lot</Button>
                </DialogTrigger>
                <DialogContent><DialogHeader><DialogTitle>Nouveau lot de viande</DialogTitle></DialogHeader>
                  <LotForm onDone={() => { setLotOpen(false); void loadLots(); }} />
                </DialogContent>
              </Dialog>
            </div>
          )}
          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Lot</th>
                  <th className="px-4 py-3 font-medium">Animal</th>
                  <th className="px-4 py-3 font-medium">Abattage</th>
                  <th className="px-4 py-3 font-medium">Abattoir / Cert.</th>
                  <th className="px-4 py-3 font-medium text-right">Poids</th>
                  <th className="px-4 py-3 font-medium">DLC</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  {canManageLots && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lots.map((l) => (
                  <tr key={l.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3 font-mono font-medium">{l.lot_code}</td>
                    <td className="px-4 py-3">{ANIMAL_LABELS[l.animal_type] ?? l.animal_type}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(l.slaughter_date)}</td>
                    <td className="px-4 py-3 text-xs">
                      <div>{l.slaughterhouse ?? "—"}</div>
                      {l.halal_cert_number && <div className="text-success flex items-center gap-1"><ShieldCheck className="h-3 w-3" />{l.halal_cert_number}</div>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{l.carcass_weight ? `${formatNumber(l.carcass_weight, 1)} kg` : "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(l.expiry_date)}</td>
                    <td className="px-4 py-3"><span className="text-xs uppercase text-muted-foreground">{l.status}</span></td>
                    {canManageLots && (
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => onDeleteLot(l.id)} className="text-muted-foreground hover:text-destructive p-1.5" title="Marquer épuisé">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {lots.length === 0 && (
                  <tr><td colSpan={canManageLots ? 8 : 7} className="px-4 py-12 text-center text-muted-foreground">Aucun lot enregistré.</td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

function LotForm({ onDone }: { onDone: () => void }) {
  const auto = `LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 900 + 100)}`;
  const [f, setF] = useState({ lot_code: auto, animal_type: "beef", slaughter_date: new Date().toISOString().slice(0, 10), slaughterhouse: "", halal_cert_number: "", carcass_weight: 0, origin: "", expiry_date: "" });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.lots.create({ lot_code: f.lot_code, animal_type: f.animal_type, slaughter_date: f.slaughter_date, slaughterhouse: f.slaughterhouse, halal_cert_number: f.halal_cert_number || undefined, carcass_weight: f.carcass_weight, origin: f.origin || undefined, expiry_date: f.expiry_date || undefined });
      toast.success("Lot créé"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Code lot *</Label><Input required value={f.lot_code} onChange={(e) => setF({ ...f, lot_code: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Animal *</Label>
          <Select value={f.animal_type} onValueChange={(v) => setF({ ...f, animal_type: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{ANIMALS.map((a) => <SelectItem key={a.v} value={a.v}>{a.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Date abattage *</Label><Input required type="date" value={f.slaughter_date} onChange={(e) => setF({ ...f, slaughter_date: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>DLC</Label><Input type="date" value={f.expiry_date} onChange={(e) => setF({ ...f, expiry_date: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Abattoir *</Label><Input required value={f.slaughterhouse} onChange={(e) => setF({ ...f, slaughterhouse: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>N° certificat</Label><Input value={f.halal_cert_number} onChange={(e) => setF({ ...f, halal_cert_number: e.target.value })} /></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label>Poids carcasse (kg) *</Label><Input required type="number" step="0.1" min="0.1" value={f.carcass_weight} onChange={(e) => setF({ ...f, carcass_weight: Number(e.target.value) })} /></div>
        <div className="space-y-1.5"><Label>Origine</Label><Input value={f.origin} onChange={(e) => setF({ ...f, origin: e.target.value })} /></div>
      </div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "…" : "Créer le lot"}</Button>
    </form>
  );
}
