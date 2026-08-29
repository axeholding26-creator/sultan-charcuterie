import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, CheckCircle2, Clock, AlertCircle, TrendingDown, Calendar } from "lucide-react";
import { toast } from "sonner";
import { formatXAF, formatDate } from "@/lib/format";

export const Route = createFileRoute("/operating-expenses")({ component: OperatingExpensesPage });

// ── Types ─────────────────────────────────────────────────────────────────

type Expense = {
  id: string;
  category: string;
  module: string;
  description: string;
  amount: number;
  currency: string;
  frequency: string;
  date_recorded: string;
  due_date: string | null;
  status: string;
  provider: string | null;
  reference: string | null;
  notes: string | null;
};

type Summary = {
  month_paid: number;
  month_pending: number;
  overdue_total: number;
  by_category: Record<string, number>;
};

type FormState = {
  category: string; module: string; description: string; amount: string; frequency: string;
  date_recorded: string; due_date: string; status: string;
  provider: string; reference: string; notes: string;
};

// ── Constantes ────────────────────────────────────────────────────────────

const CATEGORIES = [
  { v: "internet",  l: "Internet / Téléphone" },
  { v: "paper",     l: "Fournitures de bureau" },
  { v: "resources", l: "Personnel / Ressources" },
  { v: "equipment", l: "Équipements" },
  { v: "other",     l: "Autres charges" },
];
const CAT_LABELS: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.v, c.l]));

const FREQUENCIES = [
  { v: "once",    l: "Ponctuel" },
  { v: "monthly", l: "Mensuel" },
  { v: "weekly",  l: "Hebdomadaire" },
  { v: "yearly",  l: "Annuel" },
  { v: "daily",   l: "Quotidien" },
];
const FREQ_LABELS: Record<string, string> = Object.fromEntries(FREQUENCIES.map((f) => [f.v, f.l]));

const STATUS_CFG: Record<string, { label: string; Icon: typeof Clock; cls: string }> = {
  paid:    { label: "Payé",       Icon: CheckCircle2, cls: "text-success bg-success/10 border-success/20" },
  pending: { label: "En attente", Icon: Clock,         cls: "text-warning bg-warning/10 border-warning/20" },
  overdue: { label: "En retard",  Icon: AlertCircle,   cls: "text-destructive bg-destructive/10 border-destructive/20" },
};

const MODULES = [
  { v: "general",      l: "Général" },
  { v: "boucherie",    l: "🏪 Boucherie" },
  { v: "shawarma",     l: "🥙 Shawarma" },
  { v: "alimentation", l: "🛒 Alimentation" },
];
const MOD_LABELS: Record<string, string> = Object.fromEntries(MODULES.map((m) => [m.v, m.l]));

function emptyForm(): FormState {
  return {
    category: "other", module: "general", description: "", amount: "", frequency: "once",
    date_recorded: new Date().toISOString().slice(0, 10),
    due_date: "", status: "pending", provider: "", reference: "", notes: "",
  };
}

// ── Page ─────────────────────────────────────────────────────────────────

type DatePreset = "month" | "3m" | "6m" | "1y" | "custom";

const DATE_PRESETS: { v: DatePreset; l: string }[] = [
  { v: "month", l: "Ce mois" },
  { v: "3m",    l: "3 mois" },
  { v: "6m",    l: "6 mois" },
  { v: "1y",    l: "1 an" },
  { v: "custom", l: "Personnalisé" },
];

function getPresetRange(preset: DatePreset, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === "custom") return { from: customFrom, to: customTo || to };
  const from = new Date(now);
  if (preset === "month") {
    from.setDate(1);
  } else if (preset === "3m") {
    from.setMonth(from.getMonth() - 3);
  } else if (preset === "6m") {
    from.setMonth(from.getMonth() - 6);
  } else {
    from.setFullYear(from.getFullYear() - 1);
  }
  return { from: from.toISOString().slice(0, 10), to };
}

function OperatingExpensesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "manager" || user?.role === "employee";
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [filterCat, setFilterCat] = useState("all");
  const [filterModule, setFilterModule] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [datePreset, setDatePreset] = useState<DatePreset>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [editing, setEditing] = useState<Expense | null>(null);
  const [showForm, setShowForm] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { from, to } = getPresetRange(datePreset, customFrom, customTo);
      const params: Record<string, unknown> = { limit: 500 };
      if (filterCat !== "all") params.category = filterCat;
      if (filterModule !== "all") params.module = filterModule;
      if (filterStatus !== "all") params.status = filterStatus;
      if (from) params.from = from;
      if (to) params.to = to;
      const [res, sum] = await Promise.all([
        api.operatingExpenses.list(params),
        api.operatingExpenses.summary(),
      ]);
      setExpenses((res as any).data ?? []);
      setSummary(sum as Summary);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur chargement");
    }
    setLoading(false);
  };

  useEffect(() => { void load(); }, [filterCat, filterModule, filterStatus, datePreset, customFrom, customTo]);

  const handleDelete = async (id: string) => {
    if (!confirm("Supprimer cette charge définitivement ?")) return;
    try {
      await api.operatingExpenses.delete(id);
      toast.success("Charge supprimée");
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const handleStatus = async (id: string, status: string) => {
    try {
      await api.operatingExpenses.updateStatus(id, status);
      toast.success(`Statut → ${STATUS_CFG[status]?.label ?? status}`);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const cols = isAdmin ? 8 : 7;

  return (
    <AppShell title="Charges d'exploitation" subtitle="Suivi des dépenses récurrentes et ponctuelles">

      {/* Résumé */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <MetricCard label="Payé ce mois"   value={summary.month_paid}    Icon={CheckCircle2} cls="text-success" />
          <MetricCard label="En attente"      value={summary.month_pending} Icon={Clock}         cls="text-warning" />
          <MetricCard label="En retard total" value={summary.overdue_total} Icon={AlertCircle}   cls="text-destructive" />
        </div>
      )}

      {/* Période */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {DATE_PRESETS.map((p) => (
          <button
            key={p.v}
            onClick={() => setDatePreset(p.v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              datePreset === p.v
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-secondary/40 text-muted-foreground border-border hover:bg-secondary"
            }`}
          >
            {p.v === "custom" && <Calendar className="h-3 w-3" />}
            {p.l}
          </button>
        ))}
        {datePreset === "custom" && (
          <div className="flex items-center gap-2 ml-2">
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-8 w-36 text-xs"
            />
            <span className="text-xs text-muted-foreground">→</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-8 w-36 text-xs"
            />
          </div>
        )}
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Select value={filterCat} onValueChange={setFilterCat}>
          <SelectTrigger className="w-52"><SelectValue placeholder="Toutes catégories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes catégories</SelectItem>
            {CATEGORIES.map((c) => <SelectItem key={c.v} value={c.v}>{c.l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterModule} onValueChange={setFilterModule}>
          <SelectTrigger className="w-44"><SelectValue placeholder="Tous modules" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous modules</SelectItem>
            {MODULES.map((m) => <SelectItem key={m.v} value={m.v}>{m.l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-40"><SelectValue placeholder="Tous statuts" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous statuts</SelectItem>
            <SelectItem value="pending">En attente</SelectItem>
            <SelectItem value="paid">Payé</SelectItem>
            <SelectItem value="overdue">En retard</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1" />
        {isAdmin && (
          <Button onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus className="h-4 w-4 mr-1.5" />Nouvelle charge
          </Button>
        )}
      </div>

      {/* ── Total des charges de la liste affichée ── */}
      {!loading && expenses.length > 0 && (() => {
        const totalAll     = expenses.reduce((s, e) => s + Number(e.amount), 0);
        const totalPaid    = expenses.filter((e) => e.status === "paid").reduce((s, e) => s + Number(e.amount), 0);
        const totalPending = expenses.filter((e) => e.status === "pending").reduce((s, e) => s + Number(e.amount), 0);
        const totalOverdue = expenses.filter((e) => e.status === "overdue").reduce((s, e) => s + Number(e.amount), 0);
        return (
          <div className="mb-4 rounded-xl border border-border bg-secondary/30 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <div>
                <span className="text-muted-foreground text-xs uppercase font-semibold tracking-wide">Total affiché</span>
                <div className="font-bold tabular-nums text-lg">{formatXAF(totalAll)}</div>
                <div className="text-xs text-muted-foreground">{expenses.length} charge(s)</div>
              </div>
              <div className="h-10 w-px bg-border hidden sm:block" />
              <div>
                <span className="text-xs text-muted-foreground">Payé</span>
                <div className="font-semibold tabular-nums text-success">{formatXAF(totalPaid)}</div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">En attente</span>
                <div className="font-semibold tabular-nums text-warning">{formatXAF(totalPending)}</div>
              </div>
              {totalOverdue > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground">En retard</span>
                  <div className="font-semibold tabular-nums text-destructive">{formatXAF(totalOverdue)}</div>
                </div>
              )}
              {/* Barre de répartition */}
              {totalAll > 0 && (
                <div className="flex-1 min-w-32">
                  <div className="h-2 rounded-full bg-secondary overflow-hidden flex">
                    <div className="h-full bg-success transition-all" style={{ width: `${(totalPaid / totalAll) * 100}%` }} />
                    <div className="h-full bg-warning transition-all" style={{ width: `${(totalPending / totalAll) * 100}%` }} />
                    <div className="h-full bg-destructive transition-all" style={{ width: `${(totalOverdue / totalAll) * 100}%` }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Tableau */}
      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-muted-foreground">
              <tr className="text-left">
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium">Module</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 font-medium text-right">Montant</th>
                <th className="px-4 py-3 font-medium">Fréquence</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                {isAdmin && <th className="px-4 py-3 text-center font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr><td colSpan={cols} className="px-4 py-12 text-center text-muted-foreground">Chargement…</td></tr>
              )}
              {!loading && expenses.length === 0 && (
                <tr>
                  <td colSpan={cols} className="px-4 py-16 text-center">
                    <div className="flex flex-col items-center gap-3 text-muted-foreground">
                      <TrendingDown className="h-10 w-10 opacity-20" />
                      <p className="text-sm">Aucune charge pour ces filtres</p>
                      {isAdmin && (
                        <Button variant="outline" size="sm" onClick={() => { setEditing(null); setShowForm(true); }}>
                          <Plus className="h-3.5 w-3.5 mr-1" />Ajouter la première charge
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {expenses.map((exp) => {
                const st = STATUS_CFG[exp.status] ?? STATUS_CFG.pending;
                return (
                  <tr key={exp.id} className="hover:bg-secondary/30">
                    <td className="px-4 py-3">
                      <div className="font-medium">{exp.description}</div>
                      {exp.provider && <div className="text-xs text-muted-foreground">{exp.provider}</div>}
                      {exp.reference && <div className="text-xs font-mono text-muted-foreground">{exp.reference}</div>}
                      {exp.notes && <div className="text-xs italic text-muted-foreground mt-0.5">{exp.notes}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{MOD_LABELS[exp.module] ?? exp.module}</td>
                    <td className="px-4 py-3 text-sm">{CAT_LABELS[exp.category] ?? exp.category}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{formatXAF(Number(exp.amount))}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{FREQ_LABELS[exp.frequency] ?? exp.frequency}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <div>{formatDate(exp.date_recorded)}</div>
                      {exp.due_date && <div className="text-[10px]">Échéance {formatDate(exp.due_date)}</div>}
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin ? (
                        <Select value={exp.status} onValueChange={(v) => void handleStatus(exp.id, v)}>
                          <SelectTrigger className={`h-7 w-36 text-xs font-semibold border ${st.cls}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pending">En attente</SelectItem>
                            <SelectItem value="paid">Payé</SelectItem>
                            <SelectItem value="overdue">En retard</SelectItem>
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold border ${st.cls}`}>
                          <st.Icon className="h-3 w-3" />{st.label}
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-0.5">
                          <button
                            onClick={() => { setEditing(exp); setShowForm(true); }}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-secondary transition-colors"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => void handleDelete(exp.id)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Dialogue */}
      <Dialog open={showForm} onOpenChange={(o) => !o && setShowForm(false)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier la charge" : "Nouvelle charge d'exploitation"}</DialogTitle>
          </DialogHeader>
          <ExpenseForm
            key={editing?.id ?? "new"}
            expense={editing}
            onClose={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); void load(); }}
          />
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

// ── Carte métrique ────────────────────────────────────────────────────────

function MetricCard({ label, value, Icon, cls }: { label: string; value: number; Icon: typeof Clock; cls: string }) {
  return (
    <Card className="p-5 flex items-center gap-4">
      <div className={`p-2.5 rounded-xl bg-secondary/80 ${cls}`}>
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
        <div className="text-xl font-bold tabular-nums">{formatXAF(value)}</div>
      </div>
    </Card>
  );
}

// ── Formulaire ────────────────────────────────────────────────────────────

function ExpenseForm({ expense, onClose, onSaved }: { expense: Expense | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<FormState>(
    expense ? {
      category:      expense.category,
      module:        expense.module ?? "general",
      description:   expense.description,
      amount:        String(expense.amount),
      frequency:     expense.frequency,
      date_recorded: expense.date_recorded?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
      due_date:      expense.due_date?.slice(0, 10) ?? "",
      status:        expense.status,
      provider:      expense.provider ?? "",
      reference:     expense.reference ?? "",
      notes:         expense.notes ?? "",
    } : emptyForm()
  );
  const [saving, setSaving] = useState(false);

  const set = (k: keyof FormState, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.description.trim()) { toast.error("Description requise"); return; }
    if (!form.amount || Number(form.amount) <= 0) { toast.error("Montant invalide"); return; }
    setSaving(true);
    const payload = {
      category:      form.category,
      module:        form.module,
      description:   form.description.trim(),
      amount:        Number(form.amount),
      frequency:     form.frequency,
      date_recorded: form.date_recorded || new Date().toISOString().slice(0, 10),
      due_date:      form.due_date || undefined,
      status:        form.status,
      provider:      form.provider.trim() || undefined,
      reference:     form.reference.trim() || undefined,
      notes:         form.notes.trim() || undefined,
    };
    try {
      if (expense) {
        await api.operatingExpenses.update(expense.id, payload);
        toast.success("Charge mise à jour");
      } else {
        await api.operatingExpenses.create(payload);
        toast.success("Charge enregistrée");
      }
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Catégorie <span className="text-destructive">*</span></Label>
          <Select value={form.category} onValueChange={(v) => set("category", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.v} value={c.v}>{c.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Module</Label>
          <Select value={form.module} onValueChange={(v) => set("module", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{MODULES.map((m) => <SelectItem key={m.v} value={m.v}>{m.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Statut</Label>
          <Select value={form.status} onValueChange={(v) => set("status", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">En attente</SelectItem>
              <SelectItem value="paid">Payé</SelectItem>
              <SelectItem value="overdue">En retard</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Description <span className="text-destructive">*</span></Label>
        <Input
          autoFocus required
          placeholder="Ex : Abonnement MTN Fiber, papier A4, loyer…"
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Montant (XAF) <span className="text-destructive">*</span></Label>
          <Input type="number" min="1" step="1" required value={form.amount} onChange={(e) => set("amount", e.target.value)} placeholder="ex : 25001" />
        </div>
        <div className="space-y-1.5">
          <Label>Fréquence</Label>
          <Select value={form.frequency} onValueChange={(v) => set("frequency", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{FREQUENCIES.map((f) => <SelectItem key={f.v} value={f.v}>{f.l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Date de la charge</Label>
          <Input type="date" value={form.date_recorded} onChange={(e) => set("date_recorded", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Date d'échéance</Label>
          <Input type="date" value={form.due_date} onChange={(e) => set("due_date", e.target.value)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Fournisseur / Prestataire</Label>
          <Input placeholder="MTN, Orange…" value={form.provider} onChange={(e) => set("provider", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>N° facture / référence</Label>
          <Input placeholder="FAC-2025-001" value={form.reference} onChange={(e) => set("reference", e.target.value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Notes</Label>
        <Input placeholder="Informations complémentaires…" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1" disabled={saving}>Annuler</Button>
        <Button type="submit" disabled={saving} className="flex-1">
          {saving ? "Enregistrement…" : expense ? "Mettre à jour" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}
