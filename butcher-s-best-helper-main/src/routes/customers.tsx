import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useMemo, useCallback } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  Plus, Pencil, Trash2, MessageCircle, Star, Phone,
  TrendingUp, ShoppingBag, Clock, Users, ChevronRight,
  Gift, Calendar, Award, AlertCircle, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { formatXAF, formatDate, formatDateTime, waLink } from "@/lib/format";

export const Route = createFileRoute("/customers")({ component: CustomersPage });

type Customer = {
  id: string; full_name: string; phone: string | null; whatsapp: string | null;
  email: string | null; address: string | null; notes: string | null; birthday: string | null;
  loyalty_points: number; total_spent: number; visits_count: number; last_visit_at: string | null;
  tags: string[]; created_at: string;
};

type Sale = {
  id: string; total: number; discount: number; payment_method: string;
  points_earned: number; created_at: string;
  sale_items: { product_name: string; quantity: number }[];
};

type LoyaltyTx = {
  id: string; points: number; reason: string; note: string | null; created_at: string;
};

/* ── Segmentation client-side ───────────────────────────────── */
function getSegments(c: Customer): string[] {
  const segs: string[] = [];
  if (c.total_spent >= 50000) segs.push("vip");
  const daysSince = c.last_visit_at
    ? Math.floor((Date.now() - new Date(c.last_visit_at).getTime()) / 86_400_000)
    : null;
  if (daysSince === null ? c.visits_count > 0 : daysSince > 30) segs.push("inactive");
  if (c.birthday && new Date(c.birthday).getUTCMonth() === new Date().getMonth()) segs.push("birthday");
  if (c.loyalty_points >= 100) segs.push("high_points");
  return segs;
}

const SEGMENT_TABS = [
  { key: "all",         label: "Tous" },
  { key: "vip",        label: "VIP 50k+" },
  { key: "inactive",   label: "Inactifs 30j+" },
  { key: "birthday",   label: "Anniversaire" },
  { key: "high_points",label: "100+ points" },
] as const;

const SEGMENT_BADGE: Record<string, string> = {
  vip:         "bg-yellow-100 text-yellow-800 border-yellow-200",
  inactive:    "bg-gray-100 text-gray-500 border-gray-200",
  birthday:    "bg-green-100 text-green-700 border-green-200",
  high_points: "bg-blue-100 text-blue-700 border-blue-200",
};
const SEGMENT_LABEL: Record<string, string> = {
  vip: "VIP", inactive: "Inactif", birthday: "Anniversaire", high_points: "Fidèle",
};

/* ── Page principale ────────────────────────────────────────── */
function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch]       = useState("");
  const [segment, setSegment]     = useState<"all"|"vip"|"inactive"|"birthday"|"high_points">("all");
  const [sortBy, setSortBy]       = useState<"total_spent"|"last_visit"|"points"|"name">("total_spent");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen]   = useState(false);
  const [editing, setEditing]     = useState<Customer | null>(null);
  const [loading, setLoading]     = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.customers.list({ limit: 500 }) as { data: Customer[] };
      setCustomers(res.data ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur chargement");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    let list = [...customers];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(c =>
        c.full_name.toLowerCase().includes(q) ||
        (c.phone ?? "").includes(search) ||
        (c.whatsapp ?? "").includes(search),
      );
    }
    if (segment !== "all") list = list.filter(c => getSegments(c).includes(segment));
    switch (sortBy) {
      case "total_spent": list.sort((a, b) => Number(b.total_spent) - Number(a.total_spent)); break;
      case "last_visit":  list.sort((a, b) => {
        if (!a.last_visit_at) return 1;
        if (!b.last_visit_at) return -1;
        return new Date(b.last_visit_at).getTime() - new Date(a.last_visit_at).getTime();
      }); break;
      case "points": list.sort((a, b) => b.loyalty_points - a.loyalty_points); break;
      case "name":   list.sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")); break;
    }
    return list;
  }, [customers, search, segment, sortBy]);

  const stats = useMemo(() => ({
    total:      customers.length,
    totalCA:    customers.reduce((s, c) => s + Number(c.total_spent), 0),
    totalPts:   customers.reduce((s, c) => s + Number(c.loyalty_points), 0),
    actifs:     customers.filter(c => c.last_visit_at &&
                  (Date.now() - new Date(c.last_visit_at).getTime()) < 30 * 86_400_000).length,
  }), [customers]);

  const selectedCustomer = useMemo(
    () => customers.find(c => c.id === selectedId) ?? null,
    [customers, selectedId],
  );

  const onDelete = async (id: string) => {
    if (!confirm("Supprimer ce client ?")) return;
    try {
      await api.customers.delete(id);
      toast.success("Client supprimé");
      setSelectedId(null);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell
      title="Clients"
      subtitle="CRM, fidélité et relance"
      actions={
        <Dialog open={formOpen} onOpenChange={(v) => { setFormOpen(v); if (!v) setEditing(null); }}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditing(null)}>
              <Plus className="h-4 w-4 mr-1.5" />Nouveau client
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>{editing ? "Modifier le client" : "Nouveau client"}</DialogTitle>
            </DialogHeader>
            <CustomerForm initial={editing} onDone={() => { setFormOpen(false); setEditing(null); void load(); }} />
          </DialogContent>
        </Dialog>
      }
    >
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <Card className="p-4">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs uppercase mb-1.5">
            <Users className="h-3.5 w-3.5" />Clients
          </div>
          <div className="text-2xl font-bold">{stats.total}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs uppercase mb-1.5">
            <TrendingUp className="h-3.5 w-3.5" />CA total
          </div>
          <div className="text-lg font-bold tabular-nums text-primary">{formatXAF(stats.totalCA)}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs uppercase mb-1.5">
            <Star className="h-3.5 w-3.5" />Points en circulation
          </div>
          <div className="text-2xl font-bold">{stats.totalPts}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs uppercase mb-1.5">
            <Clock className="h-3.5 w-3.5" />Actifs 30j
          </div>
          <div className="text-2xl font-bold text-green-600">{stats.actifs}</div>
        </Card>
      </div>

      {/* Segment tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {SEGMENT_TABS.map(t => (
          <Button key={t.key} size="sm" variant={segment === t.key ? "default" : "outline"}
            onClick={() => setSegment(t.key)}>
            {t.label}
            {t.key !== "all" && (
              <span className="ml-1.5 text-xs opacity-60">
                ({customers.filter(c => getSegments(c).includes(t.key)).length})
              </span>
            )}
          </Button>
        ))}
      </div>

      {/* Search + sort */}
      <div className="flex flex-wrap gap-2 mb-4">
        <Input
          placeholder="Rechercher (nom, téléphone…)"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <select
          value={sortBy}
          onChange={e => setSortBy(e.target.value as typeof sortBy)}
          className="text-sm border border-border rounded-md px-3 py-2 bg-background"
        >
          <option value="total_spent">Trier par CA</option>
          <option value="last_visit">Trier par dernière visite</option>
          <option value="points">Trier par points</option>
          <option value="name">Trier par nom</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />Chargement…
        </div>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Client</th>
                  <th className="px-4 py-3 font-medium">Contact</th>
                  <th className="px-4 py-3 font-medium text-right">CA total</th>
                  <th className="px-4 py-3 font-medium text-right">Visites</th>
                  <th className="px-4 py-3 font-medium text-right">Points</th>
                  <th className="px-4 py-3 font-medium">Dernière visite</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((c) => {
                  const segs     = getSegments(c);
                  const daysSince = c.last_visit_at
                    ? Math.floor((Date.now() - new Date(c.last_visit_at).getTime()) / 86_400_000)
                    : null;
                  return (
                    <tr key={c.id} className="hover:bg-secondary/30 cursor-pointer"
                      onClick={() => setSelectedId(c.id)}>
                      <td className="px-4 py-3">
                        <div className="font-medium flex items-center gap-1">
                          {c.full_name}
                          <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <div className="flex gap-1 mt-0.5 flex-wrap">
                          {segs.map(s => (
                            <span key={s} className={`text-xs px-1.5 py-px rounded border font-medium ${SEGMENT_BADGE[s]}`}>
                              {SEGMENT_LABEL[s]}
                            </span>
                          ))}
                          {c.tags?.map(t => (
                            <span key={t} className="text-xs px-1.5 py-px rounded border bg-secondary text-muted-foreground">{t}</span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {c.phone    && <div className="flex items-center gap-1"><Phone className="h-3 w-3" />{c.phone}</div>}
                        {c.whatsapp && <div className="flex items-center gap-1 text-green-600"><MessageCircle className="h-3 w-3" />{c.whatsapp}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-primary">{formatXAF(c.total_spent)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{c.visits_count}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          <Star className="h-3 w-3 fill-current" />{c.loyalty_points}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {daysSince !== null ? (
                          <span className={daysSince === 0 ? "text-green-600" : daysSince <= 7 ? "text-green-500" : daysSince <= 30 ? "text-yellow-600" : "text-red-500"}>
                            {daysSince === 0 ? "Aujourd'hui" : `il y a ${daysSince}j`}
                          </span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        {c.whatsapp && (
                          <a href={waLink(c.whatsapp, `Bonjour ${c.full_name} !`)} target="_blank" rel="noreferrer"
                            className="text-green-600 hover:opacity-70 p-1.5 inline-block">
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        )}
                        <button onClick={() => { setEditing(c); setFormOpen(true); }}
                          className="text-muted-foreground hover:text-foreground p-1.5">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => onDelete(c.id)}
                          className="text-muted-foreground hover:text-destructive p-1.5">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                      Aucun client dans ce segment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Fiche client */}
      {selectedCustomer && (
        <CustomerDetailPanel
          customer={selectedCustomer}
          onClose={() => setSelectedId(null)}
          onEdit={() => { setEditing(selectedCustomer); setFormOpen(true); setSelectedId(null); }}
          onDelete={() => { void onDelete(selectedCustomer.id); }}
          onUpdate={load}
        />
      )}
    </AppShell>
  );
}

/* ── Fiche détail client ────────────────────────────────────── */
function CustomerDetailPanel({
  customer, onClose, onEdit, onDelete, onUpdate,
}: {
  customer: Customer;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onUpdate: () => Promise<void>;
}) {
  const { user } = useAuth();
  const [sales, setSales]     = useState<Sale[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltyTx[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [activeTab, setActiveTab] = useState<"resume"|"achats"|"fidelite"|"relance">("resume");

  const [adjPoints, setAdjPoints] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjNote,   setAdjNote]   = useState("");
  const [adjusting, setAdjusting] = useState(false);

  const segs      = getSegments(customer);
  const avgBasket = customer.visits_count > 0 ? Math.round(Number(customer.total_spent) / customer.visits_count) : 0;
  const daysSince = customer.last_visit_at
    ? Math.floor((Date.now() - new Date(customer.last_visit_at).getTime()) / 86_400_000)
    : null;

  const loadDetail = useCallback(async () => {
    setLoadingDetail(true);
    try {
      const [s, l] = await Promise.all([
        api.customers.sales(customer.id, { limit: 15 }) as Promise<{ data: Sale[] }>,
        api.customers.loyalty(customer.id, { limit: 20 }) as Promise<{ transactions: LoyaltyTx[] }>,
      ]);
      setSales(s.data ?? []);
      setLoyalty(l.transactions ?? []);
    } catch {
      // silently fail — detail is optional
    } finally {
      setLoadingDetail(false);
    }
  }, [customer.id]);

  useEffect(() => { void loadDetail(); }, [loadDetail]);

  const handleAdjust = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const pts = parseInt(adjPoints, 10);
    if (isNaN(pts) || pts === 0) { toast.error("Entrez un nombre de points valide"); return; }
    if (!adjReason.trim()) { toast.error("La raison est obligatoire"); return; }
    setAdjusting(true);
    try {
      await api.customers.adjustLoyalty(customer.id, { points: pts, reason: adjReason, note: adjNote || undefined });
      toast.success(`${pts > 0 ? "+" : ""}${pts} points appliqués`);
      setAdjPoints(""); setAdjReason(""); setAdjNote("");
      await onUpdate();
      await loadDetail();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setAdjusting(false);
  };

  const templates = [
    {
      label: "Message fidélité",
      icon:  Star,
      msg:   `Bonjour ${customer.full_name} ! Vous avez ${customer.loyalty_points} points de fidélité chez Sultan Charcuterie. Venez les utiliser lors de votre prochaine visite ! 🥩`,
    },
    {
      label: "Relance client",
      icon:  AlertCircle,
      msg:   `Bonjour ${customer.full_name} ! Cela fait un moment que nous ne vous avons pas vu chez Sultan Charcuterie. Nos viandes fraîches et de qualité vous attendent ! 🥩`,
    },
    segs.includes("vip") ? {
      label: "Offre VIP",
      icon:  Award,
      msg:   `Bonjour ${customer.full_name} ! En tant que client VIP de Sultan Charcuterie, vous méritez le meilleur. Passez nous rendre visite pour découvrir notre sélection du moment. 🥩`,
    } : null,
    segs.includes("birthday") ? {
      label: "Joyeux anniversaire 🎂",
      icon:  Gift,
      msg:   `Joyeux anniversaire ${customer.full_name} ! Toute l'équipe de Sultan Charcuterie vous souhaite une excellente journée. Venez fêter ça avec nous ! 🎉`,
    } : null,
  ].filter(Boolean) as { label: string; icon: React.ElementType; msg: string }[];

  const TABS = [
    { key: "resume",   label: "Résumé" },
    { key: "achats",   label: `Achats (${sales.length})` },
    { key: "fidelite", label: `Fidélité (${loyalty.length})` },
    { key: "relance",  label: "Relance" },
  ] as const;

  return (
    <Dialog open onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle asChild>
            <div className="flex items-start justify-between gap-2 pr-6">
              <div>
                <div className="text-lg font-bold">{customer.full_name}</div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {segs.map(s => (
                    <span key={s} className={`text-xs px-2 py-px rounded-full border font-medium ${SEGMENT_BADGE[s]}`}>
                      {SEGMENT_LABEL[s]}
                    </span>
                  ))}
                  {customer.tags?.map(t => (
                    <span key={t} className="text-xs px-2 py-px rounded-full border bg-secondary text-muted-foreground">{t}</span>
                  ))}
                </div>
              </div>
              <div className="flex gap-1 shrink-0">
                <button onClick={onEdit}   className="text-muted-foreground hover:text-foreground p-1.5"><Pencil className="h-4 w-4" /></button>
                <button onClick={onDelete} className="text-muted-foreground hover:text-destructive p-1.5"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </DialogTitle>
        </DialogHeader>

        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3">
          {[
            { label: "CA total",     value: formatXAF(customer.total_spent), colored: true },
            { label: "Visites",      value: String(customer.visits_count) },
            { label: "Panier moyen", value: formatXAF(avgBasket) },
            { label: "Points",       value: `★ ${customer.loyalty_points}`, colored: true },
          ].map(k => (
            <div key={k.label} className="bg-secondary/40 rounded-lg p-3 text-center">
              <div className="text-xs text-muted-foreground uppercase">{k.label}</div>
              <div className={`text-sm font-bold mt-1 tabular-nums ${k.colored ? "text-primary" : ""}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {/* Infos rapides */}
        <div className="flex flex-wrap gap-3 text-sm text-muted-foreground mb-4">
          {customer.phone    && <span className="flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{customer.phone}</span>}
          {customer.whatsapp && <span className="flex items-center gap-1 text-green-600"><MessageCircle className="h-3.5 w-3.5" />{customer.whatsapp}</span>}
          {customer.birthday && <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{formatDate(customer.birthday)}</span>}
          {daysSince !== null && (
            <span className={`flex items-center gap-1 ${daysSince <= 7 ? "text-green-600" : daysSince <= 30 ? "text-yellow-600" : "text-red-500"}`}>
              <Clock className="h-3.5 w-3.5" />
              Dernière visite : {daysSince === 0 ? "aujourd'hui" : `il y a ${daysSince} jour${daysSince > 1 ? "s" : ""}`}
            </span>
          )}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-border mb-4 gap-0">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key)}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === t.key
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {loadingDetail && activeTab !== "relance" && (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />Chargement…
          </div>
        )}

        {/* Tab : Résumé */}
        {!loadingDetail && activeTab === "resume" && (
          <div className="space-y-4">
            {customer.notes && (
              <div className="text-sm bg-secondary/30 rounded-lg p-3">
                <div className="text-xs uppercase text-muted-foreground font-medium mb-1">Notes</div>
                {customer.notes}
              </div>
            )}
            {customer.address && (
              <div className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Adresse : </span>{customer.address}
              </div>
            )}
            <div>
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5">
                <ShoppingBag className="h-4 w-4" />Derniers achats
              </h3>
              {sales.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun achat enregistré.</p>
              ) : (
                <div className="space-y-2">
                  {sales.slice(0, 5).map(s => (
                    <div key={s.id} className="flex items-start justify-between text-sm border border-border rounded-lg px-3 py-2 gap-3">
                      <div className="min-w-0">
                        <div className="font-medium">{formatDate(s.created_at)}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {s.sale_items?.map(i => `${i.product_name} ×${i.quantity}`).join(" · ")}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold tabular-nums text-primary">{formatXAF(s.total)}</div>
                        <div className="text-xs text-muted-foreground capitalize">{s.payment_method.replace(/_/g, " ")}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab : Achats */}
        {!loadingDetail && activeTab === "achats" && (
          <div>
            {sales.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Aucun achat enregistré.</p>
            ) : (
              <div className="space-y-2">
                {sales.map(s => (
                  <div key={s.id} className="border border-border rounded-lg px-3 py-2.5 text-sm">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium">{formatDateTime(s.created_at)}</span>
                      <span className="font-bold tabular-nums text-primary">{formatXAF(s.total)}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span className="capitalize">{s.payment_method.replace(/_/g, " ")}</span>
                      {s.discount > 0     && <span>• Remise {formatXAF(s.discount)}</span>}
                      {s.points_earned > 0 && <span>• +{s.points_earned} pts</span>}
                    </div>
                    {s.sale_items?.length > 0 && (
                      <div className="mt-1.5 text-xs text-muted-foreground">
                        {s.sale_items.map(i => `${i.product_name} ×${i.quantity}`).join(" · ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab : Fidélité */}
        {!loadingDetail && activeTab === "fidelite" && (
          <div>
            <div className="mb-4 p-4 bg-primary/5 rounded-lg text-center">
              <div className="text-sm text-muted-foreground">Solde actuel</div>
              <div className="text-3xl font-bold text-primary mt-1">
                ★ {customer.loyalty_points} pts
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                valeur = {formatXAF(customer.loyalty_points * 50)}
              </div>
            </div>

            {(user?.role === "admin" || user?.role === "manager") && (
              <form onSubmit={handleAdjust} className="border border-border rounded-lg p-3 mb-4 space-y-2">
                <div className="text-xs font-semibold text-muted-foreground uppercase mb-1">Ajustement manuel</div>
                <div className="flex gap-2">
                  <Input type="number" placeholder="+50 ou -20" value={adjPoints}
                    onChange={e => setAdjPoints(e.target.value)} className="w-32" />
                  <Input placeholder="Raison (ex : bonus, correction…)" value={adjReason}
                    onChange={e => setAdjReason(e.target.value)} className="flex-1" />
                </div>
                <Input placeholder="Note (optionnel)" value={adjNote} onChange={e => setAdjNote(e.target.value)} />
                <Button type="submit" size="sm" disabled={adjusting} className="w-full">
                  {adjusting ? "…" : "Appliquer"}
                </Button>
              </form>
            )}

            {loyalty.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">Aucune transaction.</p>
            ) : (
              <div className="space-y-1.5">
                {loyalty.map(tx => (
                  <div key={tx.id} className="flex items-center justify-between text-sm border border-border rounded-lg px-3 py-2">
                    <div>
                      <div className="font-medium">{tx.reason}</div>
                      {tx.note && <div className="text-xs text-muted-foreground">{tx.note}</div>}
                      <div className="text-xs text-muted-foreground">{formatDate(tx.created_at)}</div>
                    </div>
                    <span className={`font-bold text-base tabular-nums ${tx.points >= 0 ? "text-green-600" : "text-red-500"}`}>
                      {tx.points >= 0 ? "+" : ""}{tx.points} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab : Relance */}
        {activeTab === "relance" && (
          <div className="space-y-3">
            {!customer.whatsapp && (
              <div className="text-sm text-yellow-700 bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                Aucun numéro WhatsApp enregistré. Modifiez la fiche pour en ajouter un.
              </div>
            )}
            {templates.map(t => (
              <a
                key={t.label}
                href={customer.whatsapp ? waLink(customer.whatsapp, t.msg) : "#"}
                target="_blank" rel="noreferrer"
                className={`block border border-border rounded-lg p-3 transition-colors ${
                  customer.whatsapp
                    ? "hover:border-green-400 hover:bg-green-50 cursor-pointer"
                    : "opacity-40 pointer-events-none"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm mb-1">
                  <t.icon className="h-4 w-4 text-green-600" />
                  {t.label}
                  {customer.whatsapp && <MessageCircle className="h-3.5 w-3.5 text-green-500 ml-auto" />}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{t.msg}</p>
              </a>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ── Formulaire création / édition ──────────────────────────── */
function CustomerForm({ initial, onDone }: { initial: Customer | null; onDone: () => void }) {
  const [form, setForm] = useState({
    full_name: initial?.full_name ?? "",
    phone:     initial?.phone ?? "",
    whatsapp:  initial?.whatsapp ?? "",
    email:     initial?.email ?? "",
    address:   initial?.address ?? "",
    birthday:  initial?.birthday?.slice(0, 10) ?? "",
    notes:     initial?.notes ?? "",
    tags:      initial?.tags?.join(", ") ?? "",
  });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      full_name: form.full_name,
      phone:     form.phone || undefined,
      whatsapp:  form.whatsapp || form.phone || undefined,
      email:     form.email || undefined,
      address:   form.address || undefined,
      birthday:  form.birthday || undefined,
      notes:     form.notes || undefined,
      tags:      form.tags ? form.tags.split(",").map(t => t.trim()).filter(Boolean) : [],
    };
    try {
      if (initial) await api.customers.update(initial.id, payload);
      else          await api.customers.create(payload);
      toast.success(initial ? "Mis à jour" : "Client créé");
      onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1.5">
        <Label>Nom complet *</Label>
        <Input required value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Téléphone *</Label>
          <Input required placeholder="+237 6…" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>WhatsApp</Label>
          <Input placeholder="+237 6…" value={form.whatsapp} onChange={e => setForm({ ...form, whatsapp: e.target.value })} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>Anniversaire</Label>
          <Input type="date" value={form.birthday} onChange={e => setForm({ ...form, birthday: e.target.value })} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Adresse</Label>
        <Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Tags (séparés par des virgules)</Label>
        <Input placeholder="VIP, restaurateur, mosquée…" value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Notes</Label>
        <Textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} />
      </div>
      <Button type="submit" disabled={saving} className="w-full">
        {saving ? "…" : initial ? "Mettre à jour" : "Créer"}
      </Button>
    </form>
  );
}
