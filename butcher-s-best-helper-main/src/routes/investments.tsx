import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { formatXAF } from "@/lib/format";
import { BadgeDollarSign, Check, Clock, Plus, Pencil, Trash2, TrendingUp, TrendingDown, Users } from "lucide-react";

export const Route = createFileRoute("/investments")({ component: InvestmentsPage });

type Investment = {
  id: string;
  investor_name: string;
  amount: number;
  currency: string;
  type: "equity" | "loan" | "grant" | "other";
  status: "expected" | "received" | "returned" | "cancelled";
  date_expected: string | null;
  date_received: string | null;
  date_return: string | null;
  return_amount: number | null;
  description: string | null;
  notes: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  created_at: string;
};

type Summary = {
  total_received: number;
  total_expected: number;
  total_returned: number;
  total_count: number;
  received_count: number;
  expected_count: number;
};

type FormState = {
  investor_name: string;
  amount: string;
  type: string;
  status: string;
  date_expected: string;
  date_received: string;
  date_return: string;
  return_amount: string;
  description: string;
  notes: string;
  contact_email: string;
  contact_phone: string;
};

const TYPE_LABELS: Record<string, string> = {
  equity: "Prise de participation",
  loan:   "Prêt / Emprunt",
  grant:  "Don / Subvention",
  other:  "Autre",
};

const STATUS_LABELS: Record<string, string> = {
  expected:  "En attente",
  received:  "Reçu",
  returned:  "Remboursé",
  cancelled: "Annulé",
};

const STATUS_COLORS: Record<string, string> = {
  expected:  "bg-warning/10 text-warning border-warning/20",
  received:  "bg-success/10 text-success border-success/20",
  returned:  "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800",
  cancelled: "bg-muted text-muted-foreground border-border",
};

const emptyForm = (): FormState => ({
  investor_name: "",
  amount: "",
  type: "equity",
  status: "expected",
  date_expected: "",
  date_received: "",
  date_return: "",
  return_amount: "",
  description: "",
  notes: "",
  contact_email: "",
  contact_phone: "",
});

function InvestmentsPage() {
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Investment | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [inv, sum] = await Promise.all([
        api.investments.list({ limit: 200 }) as Promise<{ data: Investment[] }>,
        api.investments.summary() as Promise<Summary>,
      ]);
      setInvestments(inv.data ?? []);
      setSummary(sum);
    } catch {
      toast.error("Erreur de chargement des investissements");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const filtered = filterStatus === "all"
    ? investments
    : investments.filter((i) => i.status === filterStatus);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setDialogOpen(true);
  }

  function openEdit(inv: Investment) {
    setEditing(inv);
    setForm({
      investor_name: inv.investor_name,
      amount:        String(inv.amount),
      type:          inv.type,
      status:        inv.status,
      date_expected: inv.date_expected?.slice(0, 10) ?? "",
      date_received: inv.date_received?.slice(0, 10) ?? "",
      date_return:   inv.date_return?.slice(0, 10)   ?? "",
      return_amount: inv.return_amount != null ? String(inv.return_amount) : "",
      description:   inv.description  ?? "",
      notes:         inv.notes        ?? "",
      contact_email: inv.contact_email ?? "",
      contact_phone: inv.contact_phone ?? "",
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.investor_name.trim() || !form.amount) {
      toast.error("Nom de l'investisseur et montant sont requis");
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        investor_name: form.investor_name.trim(),
        amount:        parseFloat(form.amount),
        type:          form.type,
        status:        form.status,
        date_expected: form.date_expected  || null,
        date_received: form.date_received  || null,
        date_return:   form.date_return    || null,
        return_amount: form.return_amount  ? parseFloat(form.return_amount) : null,
        description:   form.description.trim()   || null,
        notes:         form.notes.trim()          || null,
        contact_email: form.contact_email.trim()  || null,
        contact_phone: form.contact_phone.trim()  || null,
      };
      if (editing) {
        await api.investments.update(editing.id, payload);
        toast.success("Investissement mis à jour");
      } else {
        await api.investments.create(payload);
        toast.success("Investissement enregistré");
      }
      setDialogOpen(false);
      load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'enregistrement");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await api.investments.delete(id);
      toast.success("Investissement supprimé");
      setDeleteConfirm(null);
      load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la suppression");
    }
  }

  async function handleStatusChange(inv: Investment, status: string) {
    try {
      await api.investments.updateStatus(inv.id, { status });
      toast.success("Statut mis à jour");
      load();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    }
  }

  const set = (k: keyof FormState) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <AppShell
      title="Investissements"
      subtitle="Suivi des apports en capital, prêts et contributions des investisseurs"
      actions={
        <Button onClick={openCreate} className="gap-2">
          <Plus className="h-4 w-4" />
          Nouvel investissement
        </Button>
      }
    >
      {/* ── KPIs ── */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <Card className="p-4 border-l-4 border-l-success/60">
            <div className="flex items-center gap-2 text-xs uppercase text-muted-foreground mb-1">
              <Check className="h-3.5 w-3.5 text-success" />Fonds reçus
            </div>
            <div className="text-2xl font-bold tabular-nums text-success">{formatXAF(summary.total_received)}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{summary.received_count} investisseur(s)</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-warning/60">
            <div className="flex items-center gap-2 text-xs uppercase text-muted-foreground mb-1">
              <Clock className="h-3.5 w-3.5 text-warning" />En attente
            </div>
            <div className="text-2xl font-bold tabular-nums text-warning">{formatXAF(summary.total_expected)}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{summary.expected_count} engagement(s)</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-blue-400">
            <div className="flex items-center gap-2 text-xs uppercase text-muted-foreground mb-1">
              <TrendingDown className="h-3.5 w-3.5 text-blue-500" />Remboursés
            </div>
            <div className="text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">{formatXAF(summary.total_returned)}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-primary/40">
            <div className="flex items-center gap-2 text-xs uppercase text-muted-foreground mb-1">
              <TrendingUp className="h-3.5 w-3.5 text-primary" />Capital net reçu
            </div>
            <div className="text-2xl font-bold tabular-nums text-primary">
              {formatXAF(summary.total_received - summary.total_returned)}
            </div>
          </Card>
        </div>
      )}

      {/* ── Filtres ── */}
      <div className="flex flex-wrap gap-2 mb-4">
        {["all", "expected", "received", "returned", "cancelled"].map((s) => (
          <Button
            key={s}
            size="sm"
            variant={filterStatus === s ? "default" : "outline"}
            onClick={() => setFilterStatus(s)}
          >
            {s === "all" ? `Tous (${investments.length})` : `${STATUS_LABELS[s]} (${investments.filter((i) => i.status === s).length})`}
          </Button>
        ))}
      </div>

      {/* ── Liste ── */}
      {loading ? (
        <div className="py-20 text-center text-muted-foreground">Chargement…</div>
      ) : filtered.length === 0 ? (
        <div className="py-20 text-center text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-3 opacity-20" />
          <p className="font-medium">Aucun investissement{filterStatus !== "all" ? " dans cette catégorie" : ""}</p>
          <p className="text-sm mt-1">Cliquez sur « Nouvel investissement » pour commencer</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inv) => (
            <Card key={inv.id} className="p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-base">{inv.investor_name}</span>
                    <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full border ${STATUS_COLORS[inv.status]}`}>
                      {STATUS_LABELS[inv.status]}
                    </span>
                    <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded-full">
                      {TYPE_LABELS[inv.type]}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Montant : </span>
                      <span className="font-bold tabular-nums text-primary">{formatXAF(inv.amount)}</span>
                    </div>
                    {inv.date_expected && (
                      <div>
                        <span className="text-muted-foreground">Date prévue : </span>
                        <span>{new Date(inv.date_expected).toLocaleDateString("fr-FR")}</span>
                      </div>
                    )}
                    {inv.date_received && (
                      <div>
                        <span className="text-muted-foreground">Reçu le : </span>
                        <span className="text-success font-medium">{new Date(inv.date_received).toLocaleDateString("fr-FR")}</span>
                      </div>
                    )}
                    {inv.return_amount != null && inv.return_amount > 0 && (
                      <div>
                        <span className="text-muted-foreground">Remboursement : </span>
                        <span>{formatXAF(inv.return_amount)}</span>
                      </div>
                    )}
                  </div>
                  {inv.description && (
                    <p className="mt-1 text-sm text-muted-foreground line-clamp-1">{inv.description}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                    {inv.contact_email && <span>✉ {inv.contact_email}</span>}
                    {inv.contact_phone && <span>📞 {inv.contact_phone}</span>}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0">
                  {inv.status === "expected" && (
                    <Button size="sm" variant="outline" className="text-success border-success/30 hover:bg-success/10"
                      onClick={() => handleStatusChange(inv, "received")}>
                      <Check className="h-3.5 w-3.5 mr-1" />Marquer reçu
                    </Button>
                  )}
                  {inv.status === "received" && (
                    <Button size="sm" variant="outline"
                      onClick={() => handleStatusChange(inv, "returned")}>
                      Remboursé
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => openEdit(inv)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  {deleteConfirm === inv.id ? (
                    <div className="flex gap-1">
                      <Button size="sm" variant="destructive" onClick={() => handleDelete(inv.id)}>Confirmer</Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleteConfirm(null)}>Annuler</Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteConfirm(inv.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* ── Dialog création/édition ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgeDollarSign className="h-5 w-5 text-primary" />
              {editing ? "Modifier l'investissement" : "Nouvel investissement"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 space-y-1.5">
                <Label>Nom de l'investisseur *</Label>
                <Input value={form.investor_name} onChange={(e) => set("investor_name")(e.target.value)}
                  placeholder="Prénom Nom / Entreprise" required />
              </div>

              <div className="space-y-1.5">
                <Label>Montant (FCFA) *</Label>
                <Input type="number" min="0" step="1" value={form.amount}
                  onChange={(e) => set("amount")(e.target.value)}
                  placeholder="ex. 500000" required />
              </div>

              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={form.type} onValueChange={set("type")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="equity">Prise de participation</SelectItem>
                    <SelectItem value="loan">Prêt / Emprunt</SelectItem>
                    <SelectItem value="grant">Don / Subvention</SelectItem>
                    <SelectItem value="other">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Statut</Label>
                <Select value={form.status} onValueChange={set("status")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expected">En attente</SelectItem>
                    <SelectItem value="received">Reçu</SelectItem>
                    <SelectItem value="returned">Remboursé</SelectItem>
                    <SelectItem value="cancelled">Annulé</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Date prévue de réception</Label>
                <Input type="date" value={form.date_expected} onChange={(e) => set("date_expected")(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label>Date de réception effective</Label>
                <Input type="date" value={form.date_received} onChange={(e) => set("date_received")(e.target.value)} />
              </div>

              {(form.type === "loan" || form.status === "returned") && (
                <>
                  <div className="space-y-1.5">
                    <Label>Date de remboursement prévue</Label>
                    <Input type="date" value={form.date_return} onChange={(e) => set("date_return")(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Montant remboursé (FCFA)</Label>
                    <Input type="number" min="0" step="1" value={form.return_amount}
                      onChange={(e) => set("return_amount")(e.target.value)}
                      placeholder="ex. 550000" />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label>Email de contact</Label>
                <Input type="email" value={form.contact_email} onChange={(e) => set("contact_email")(e.target.value)}
                  placeholder="investisseur@email.com" />
              </div>

              <div className="space-y-1.5">
                <Label>Téléphone de contact</Label>
                <Input value={form.contact_phone} onChange={(e) => set("contact_phone")(e.target.value)}
                  placeholder="+237 6XX XXX XXX" />
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label>Description</Label>
                <Input value={form.description} onChange={(e) => set("description")(e.target.value)}
                  placeholder="Objet de l'investissement…" />
              </div>

              <div className="col-span-2 space-y-1.5">
                <Label>Notes internes</Label>
                <textarea
                  value={form.notes}
                  onChange={(e) => set("notes")(e.target.value)}
                  rows={3}
                  placeholder="Conditions, remarques, historique des échanges…"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Créer l'investissement"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
