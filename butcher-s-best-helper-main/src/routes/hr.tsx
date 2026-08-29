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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  UsersRound, Banknote, CalendarOff, Plus, Pencil, Trash2,
  CheckCircle2, Clock, AlertCircle, TrendingUp, User,
  Phone, Mail, MapPin, Shield, Calendar,
} from "lucide-react";
import { toast } from "sonner";
import { formatXAF, formatDate } from "@/lib/format";

export const Route = createFileRoute("/hr")({ component: HRPage });

// ── Types ─────────────────────────────────────────────────────────────────

type Employee = {
  id: string; employee_code: string; full_name: string;
  role: string; department: string; contract_type: string;
  base_salary: number; hire_date: string | null; birth_date: string | null;
  phone: string | null; email: string | null; address: string | null;
  emergency_contact: string | null; emergency_phone: string | null;
  status: string; notes: string | null;
};

type SalaryPayment = {
  id: string; employee_id: string; full_name: string; employee_code: string;
  department: string; period_month: number; period_year: number;
  base_amount: number; bonuses: number; deductions: number; net_amount: number;
  payment_date: string | null; payment_method: string; status: string; notes: string | null;
};

type LeaveRequest = {
  id: string; employee_id: string; full_name: string; employee_code: string;
  department: string; leave_type: string; start_date: string; end_date: string;
  days_requested: number; reason: string | null; status: string; notes: string | null;
};

type Summary = {
  active_employees: number; on_leave: number; terminated: number;
  salary_mass: number; pending_leaves: number;
  paid_this_month: number; pending_this_month: number;
};

// ── Constants ─────────────────────────────────────────────────────────────

const DEPT_LABELS: Record<string, string> = {
  boucherie: "🏪 Boucherie", shawarma: "🥙 Shawarma",
  alimentation: "🛒 Alimentation", admin: "🗂 Admin", general: "📦 Général",
};
const CONTRACT_LABELS: Record<string, string> = {
  cdi: "CDI", cdd: "CDD", part_time: "Temps partiel",
  intern: "Stagiaire", day_worker: "Journalier",
};
const LEAVE_LABELS: Record<string, string> = {
  annual: "Congé annuel", sick: "Maladie", maternity: "Maternité",
  paternity: "Paternité", unpaid: "Sans solde", other: "Autre",
};
const PAY_METHOD_LABELS: Record<string, string> = {
  cash: "Espèces", transfer: "Virement", mtn_momo: "MTN MoMo", orange_money: "Orange Money",
};
const STATUS_EMP: Record<string, { label: string; cls: string }> = {
  active:     { label: "Actif",     cls: "text-success bg-success/10 border-success/20" },
  on_leave:   { label: "En congé", cls: "text-warning bg-warning/10 border-warning/20" },
  terminated: { label: "Terminé",  cls: "text-muted-foreground bg-secondary border-border" },
  suspended:  { label: "Suspendu", cls: "text-destructive bg-destructive/10 border-destructive/20" },
};
const STATUS_SAL: Record<string, { label: string; cls: string }> = {
  paid:    { label: "Payé",        cls: "text-success bg-success/10 border-success/20" },
  pending: { label: "En attente",  cls: "text-warning bg-warning/10 border-warning/20" },
  partial: { label: "Partiel",     cls: "text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800" },
};
const STATUS_LEAVE: Record<string, { label: string; cls: string }> = {
  pending:   { label: "En attente", cls: "text-warning bg-warning/10 border-warning/20" },
  approved:  { label: "Approuvé",   cls: "text-success bg-success/10 border-success/20" },
  rejected:  { label: "Refusé",     cls: "text-destructive bg-destructive/10 border-destructive/20" },
  cancelled: { label: "Annulé",     cls: "text-muted-foreground bg-secondary border-border" },
};
const MONTHS = [
  "Janvier","Février","Mars","Avril","Mai","Juin",
  "Juillet","Août","Septembre","Octobre","Novembre","Décembre",
];
const now = new Date();

// ── Page ─────────────────────────────────────────────────────────────────

function HRPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "manager";

  const [summary,   setSummary]   = useState<Summary | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [salaries,  setSalaries]  = useState<SalaryPayment[]>([]);
  const [leaves,    setLeaves]    = useState<LeaveRequest[]>([]);

  // Filters
  const [empStatus,   setEmpStatus]   = useState("active");
  const [salMonth,    setSalMonth]    = useState(now.getMonth() + 1);
  const [salYear,     setSalYear]     = useState(now.getFullYear());
  const [leaveStatus, setLeaveStatus] = useState("all");

  // Dialogs
  const [empDialog,   setEmpDialog]   = useState<{ open: boolean; editing: Employee | null }>({ open: false, editing: null });
  const [salDialog,   setSalDialog]   = useState(false);
  const [leaveDialog, setLeaveDialog] = useState(false);

  const loadSummary   = () => api.hr.summary().then((d: any) => setSummary(d)).catch(() => {});
  const loadEmployees = () => api.hr.employees({ status: empStatus !== "all" ? empStatus : undefined })
    .then((d: any) => setEmployees(d.data ?? [])).catch(() => {});
  const loadSalaries  = () => api.hr.salaries({ month: salMonth, year: salYear })
    .then((d: any) => setSalaries(d.data ?? [])).catch(() => {});
  const loadLeaves    = () => api.hr.leaves({ status: leaveStatus !== "all" ? leaveStatus : undefined })
    .then((d: any) => setLeaves(d.data ?? [])).catch(() => {});

  useEffect(() => { void loadSummary(); }, []);
  useEffect(() => { void loadEmployees(); }, [empStatus]);
  useEffect(() => { void loadSalaries(); },  [salMonth, salYear]);
  useEffect(() => { void loadLeaves(); },    [leaveStatus]);

  const deleteEmployee = async (id: string) => {
    if (!confirm("Supprimer cet employé ? Ses salaires et congés seront aussi supprimés.")) return;
    try { await api.hr.deleteEmployee(id); toast.success("Employé supprimé"); void loadEmployees(); void loadSummary(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const deleteSalary = async (id: string) => {
    if (!confirm("Supprimer ce paiement ?")) return;
    try { await api.hr.deleteSalary(id); toast.success("Paiement supprimé"); void loadSalaries(); void loadSummary(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const deleteLeave = async (id: string) => {
    if (!confirm("Supprimer cette demande ?")) return;
    try { await api.hr.deleteLeave(id); toast.success("Demande supprimée"); void loadLeaves(); void loadSummary(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const updateLeaveStatus = async (id: string, status: string) => {
    try { await api.hr.updateLeaveStatus(id, { status }); toast.success(`Congé ${STATUS_LEAVE[status]?.label ?? status}`); void loadLeaves(); void loadSummary(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const updateSalaryStatus = async (id: string, status: string) => {
    try {
      await api.hr.updateSalaryStatus(id, { status, payment_date: status === "paid" ? new Date().toISOString().slice(0, 10) : undefined });
      toast.success(`Paiement marqué : ${STATUS_SAL[status]?.label ?? status}`);
      void loadSalaries(); void loadSummary();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <AppShell title="Ressources Humaines" subtitle="Gestion des employés, salaires et congés">
      {/* ── KPI résumé ── */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <SummaryCard label="Employés actifs"   value={summary.active_employees}   icon={<UsersRound className="h-5 w-5" />} cls="text-success" />
          <SummaryCard label="En congé"           value={summary.on_leave}           icon={<CalendarOff className="h-5 w-5" />} cls="text-warning" />
          <SummaryCard label="Masse salariale"    value={formatXAF(summary.salary_mass)} icon={<Banknote className="h-5 w-5" />} cls="text-primary" text />
          <SummaryCard label="Congés en attente"  value={summary.pending_leaves}     icon={<Clock className="h-5 w-5" />} cls="text-destructive" />
        </div>
      )}
      {summary && (summary.paid_this_month > 0 || summary.pending_this_month > 0) && (
        <div className="mb-6 rounded-xl border border-border bg-secondary/30 px-4 py-3 flex flex-wrap gap-6 text-sm">
          <div>
            <div className="text-xs text-muted-foreground uppercase font-semibold tracking-wide">Salaires payés ce mois</div>
            <div className="font-bold tabular-nums text-success text-lg">{formatXAF(summary.paid_this_month)}</div>
          </div>
          {summary.pending_this_month > 0 && (
            <div>
              <div className="text-xs text-muted-foreground uppercase font-semibold tracking-wide">Salaires en attente</div>
              <div className="font-bold tabular-nums text-warning text-lg">{formatXAF(summary.pending_this_month)}</div>
            </div>
          )}
        </div>
      )}

      {/* ── Tabs ── */}
      <Tabs defaultValue="employees">
        <TabsList className="mb-6">
          <TabsTrigger value="employees"><UsersRound className="h-4 w-4 mr-1.5" />Employés</TabsTrigger>
          <TabsTrigger value="salaries"><Banknote className="h-4 w-4 mr-1.5" />Salaires</TabsTrigger>
          <TabsTrigger value="leaves"><CalendarOff className="h-4 w-4 mr-1.5" />Congés</TabsTrigger>
        </TabsList>

        {/* ═══ Employés ═══ */}
        <TabsContent value="employees">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            {(["active","on_leave","terminated","all"] as const).map((s) => (
              <Button key={s} size="sm" variant={empStatus === s ? "default" : "outline"}
                onClick={() => setEmpStatus(s)}>
                {s === "active" ? "Actifs" : s === "on_leave" ? "En congé" : s === "terminated" ? "Terminés" : "Tous"}
              </Button>
            ))}
            <div className="flex-1" />
            {isAdmin && (
              <Button onClick={() => setEmpDialog({ open: true, editing: null })}>
                <Plus className="h-4 w-4 mr-1.5" />Nouvel employé
              </Button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {employees.map((emp) => {
              const st = STATUS_EMP[emp.status] ?? STATUS_EMP.active;
              return (
                <Card key={emp.id} className="p-5 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                        {emp.full_name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-sm">{emp.full_name}</div>
                        <div className="text-xs text-muted-foreground font-mono">{emp.employee_code}</div>
                      </div>
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
                  </div>

                  <div className="space-y-1.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5"><Shield className="h-3 w-3" />{DEPT_LABELS[emp.department] ?? emp.department} · {CONTRACT_LABELS[emp.contract_type] ?? emp.contract_type}</div>
                    {emp.phone && <div className="flex items-center gap-1.5"><Phone className="h-3 w-3" />{emp.phone}</div>}
                    {emp.email && <div className="flex items-center gap-1.5"><Mail className="h-3 w-3" />{emp.email}</div>}
                    {emp.hire_date && <div className="flex items-center gap-1.5"><Calendar className="h-3 w-3" />Embauché le {formatDate(emp.hire_date)}</div>}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border">
                    <div>
                      <div className="text-[10px] text-muted-foreground uppercase tracking-wide">Salaire de base</div>
                      <div className="font-bold tabular-nums text-sm">{formatXAF(Number(emp.base_salary))}</div>
                    </div>
                    {isAdmin && (
                      <div className="flex gap-1">
                        <button onClick={() => setEmpDialog({ open: true, editing: emp })}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-primary hover:bg-secondary transition-colors">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => void deleteEmployee(emp.id)}
                          className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
            {employees.length === 0 && (
              <div className="col-span-3 py-16 text-center text-muted-foreground">
                <UsersRound className="h-10 w-10 mx-auto mb-3 opacity-20" />
                <p>Aucun employé pour ce filtre.</p>
                {isAdmin && <Button variant="outline" size="sm" className="mt-3" onClick={() => setEmpDialog({ open: true, editing: null })}><Plus className="h-3.5 w-3.5 mr-1" />Ajouter</Button>}
              </div>
            )}
          </div>
        </TabsContent>

        {/* ═══ Salaires ═══ */}
        <TabsContent value="salaries">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <Select value={String(salMonth)} onValueChange={(v) => setSalMonth(Number(v))}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{MONTHS.map((m, i) => <SelectItem key={i+1} value={String(i+1)}>{m}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={String(salYear)} onValueChange={(v) => setSalYear(Number(v))}>
              <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Array.from({ length: 5 }, (_, i) => now.getFullYear() - i).map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex-1" />
            {isAdmin && (
              <Button onClick={() => setSalDialog(true)}><Plus className="h-4 w-4 mr-1.5" />Enregistrer un salaire</Button>
            )}
          </div>

          {/* Récap du mois */}
          {salaries.length > 0 && (() => {
            const totalNet  = salaries.reduce((s, x) => s + Number(x.net_amount), 0);
            const totalPaid = salaries.filter((x) => x.status === "paid").reduce((s, x) => s + Number(x.net_amount), 0);
            return (
              <div className="mb-4 rounded-xl border border-border bg-secondary/30 px-4 py-3 flex flex-wrap gap-6 text-sm">
                <div><div className="text-xs text-muted-foreground">Total du mois</div><div className="font-bold tabular-nums">{formatXAF(totalNet)}</div></div>
                <div><div className="text-xs text-muted-foreground">Payé</div><div className="font-bold tabular-nums text-success">{formatXAF(totalPaid)}</div></div>
                {totalNet - totalPaid > 0 && <div><div className="text-xs text-muted-foreground">Reste à payer</div><div className="font-bold tabular-nums text-warning">{formatXAF(totalNet - totalPaid)}</div></div>}
              </div>
            );
          })()}

          <Card className="overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-3 font-medium">Employé</th>
                  <th className="px-4 py-3 font-medium">Base</th>
                  <th className="px-4 py-3 font-medium text-success">Primes</th>
                  <th className="px-4 py-3 font-medium text-destructive">Retenues</th>
                  <th className="px-4 py-3 font-medium text-right">Net</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Méthode</th>
                  {isAdmin && <th className="px-4 py-3"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {salaries.map((sal) => {
                  const st = STATUS_SAL[sal.status] ?? STATUS_SAL.pending;
                  return (
                    <tr key={sal.id} className="hover:bg-secondary/30">
                      <td className="px-4 py-3">
                        <div className="font-medium">{sal.full_name}</div>
                        <div className="text-xs text-muted-foreground">{DEPT_LABELS[sal.department] ?? sal.department}</div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">{formatXAF(Number(sal.base_amount))}</td>
                      <td className="px-4 py-3 tabular-nums text-success">{Number(sal.bonuses) > 0 ? `+${formatXAF(Number(sal.bonuses))}` : "—"}</td>
                      <td className="px-4 py-3 tabular-nums text-destructive">{Number(sal.deductions) > 0 ? `−${formatXAF(Number(sal.deductions))}` : "—"}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">{formatXAF(Number(sal.net_amount))}</td>
                      <td className="px-4 py-3">
                        {isAdmin ? (
                          <Select value={sal.status} onValueChange={(v) => void updateSalaryStatus(sal.id, v)}>
                            <SelectTrigger className={`h-7 w-32 text-xs font-semibold border ${st.cls}`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="pending">En attente</SelectItem>
                              <SelectItem value="paid">Payé</SelectItem>
                              <SelectItem value="partial">Partiel</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${st.cls}`}>{st.label}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{PAY_METHOD_LABELS[sal.payment_method] ?? sal.payment_method}</td>
                      {isAdmin && (
                        <td className="px-4 py-3">
                          <button onClick={() => void deleteSalary(sal.id)}
                            className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {salaries.length === 0 && (
                  <tr><td colSpan={isAdmin ? 8 : 7} className="px-4 py-12 text-center text-muted-foreground">
                    Aucun salaire enregistré pour {MONTHS[salMonth - 1]} {salYear}.
                  </td></tr>
                )}
              </tbody>
            </table>
          </Card>
        </TabsContent>

        {/* ═══ Congés ═══ */}
        <TabsContent value="leaves">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            {(["all","pending","approved","rejected"] as const).map((s) => (
              <Button key={s} size="sm" variant={leaveStatus === s ? "default" : "outline"}
                onClick={() => setLeaveStatus(s)}>
                {s === "all" ? "Tous" : STATUS_LEAVE[s]?.label ?? s}
              </Button>
            ))}
            <div className="flex-1" />
            {isAdmin && (
              <Button onClick={() => setLeaveDialog(true)}><Plus className="h-4 w-4 mr-1.5" />Nouvelle demande</Button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {leaves.map((lv) => {
              const st = STATUS_LEAVE[lv.status] ?? STATUS_LEAVE.pending;
              return (
                <Card key={lv.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-semibold text-sm">{lv.full_name}</div>
                      <div className="text-xs text-muted-foreground">{DEPT_LABELS[lv.department] ?? lv.department} · {LEAVE_LABELS[lv.leave_type] ?? lv.leave_type}</div>
                    </div>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="flex gap-4 text-xs text-muted-foreground">
                    <div><span className="font-medium text-foreground">{formatDate(lv.start_date)}</span> → <span className="font-medium text-foreground">{formatDate(lv.end_date)}</span></div>
                    <div className="font-semibold text-foreground">{lv.days_requested} jour(s)</div>
                  </div>
                  {lv.reason && <div className="text-xs italic text-muted-foreground bg-secondary/40 rounded px-2 py-1">« {lv.reason} »</div>}
                  {isAdmin && lv.status === "pending" && (
                    <div className="flex gap-2 pt-1">
                      <Button size="sm" className="flex-1 bg-success hover:bg-success/90 text-success-foreground" onClick={() => void updateLeaveStatus(lv.id, "approved")}>
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />Approuver
                      </Button>
                      <Button size="sm" variant="destructive" className="flex-1" onClick={() => void updateLeaveStatus(lv.id, "rejected")}>
                        <AlertCircle className="h-3.5 w-3.5 mr-1" />Refuser
                      </Button>
                    </div>
                  )}
                  {isAdmin && (
                    <div className="flex justify-end">
                      <button onClick={() => void deleteLeave(lv.id)}
                        className="p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </Card>
              );
            })}
            {leaves.length === 0 && (
              <div className="col-span-2 py-12 text-center text-muted-foreground">
                <CalendarOff className="h-10 w-10 mx-auto mb-3 opacity-20" />
                <p>Aucune demande de congé{leaveStatus !== "all" ? " pour ce filtre" : ""}.</p>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ── Dialogue Employé ── */}
      <Dialog open={empDialog.open} onOpenChange={(o) => !o && setEmpDialog({ open: false, editing: null })}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{empDialog.editing ? "Modifier l'employé" : "Nouvel employé"}</DialogTitle>
          </DialogHeader>
          <EmployeeForm
            key={empDialog.editing?.id ?? "new"}
            employee={empDialog.editing}
            onClose={() => setEmpDialog({ open: false, editing: null })}
            onSaved={() => { setEmpDialog({ open: false, editing: null }); void loadEmployees(); void loadSummary(); }}
          />
        </DialogContent>
      </Dialog>

      {/* ── Dialogue Salaire ── */}
      <Dialog open={salDialog} onOpenChange={(o) => !o && setSalDialog(false)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Enregistrer un salaire</DialogTitle></DialogHeader>
          <SalaryForm
            employees={employees}
            defaultMonth={salMonth}
            defaultYear={salYear}
            onClose={() => setSalDialog(false)}
            onSaved={() => { setSalDialog(false); void loadSalaries(); void loadSummary(); }}
          />
        </DialogContent>
      </Dialog>

      {/* ── Dialogue Congé ── */}
      <Dialog open={leaveDialog} onOpenChange={(o) => !o && setLeaveDialog(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nouvelle demande de congé</DialogTitle></DialogHeader>
          <LeaveForm
            employees={employees}
            onClose={() => setLeaveDialog(false)}
            onSaved={() => { setLeaveDialog(false); void loadLeaves(); void loadSummary(); }}
          />
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

// ── Summary Card ──────────────────────────────────────────────────────────

function SummaryCard({ label, value, icon, cls, text }: {
  label: string; value: number | string; icon: React.ReactNode; cls: string; text?: boolean;
}) {
  return (
    <Card className="p-4 flex items-center gap-3">
      <div className={`p-2.5 rounded-xl bg-secondary/80 ${cls}`}>{icon}</div>
      <div>
        <div className="text-xs text-muted-foreground mb-0.5">{label}</div>
        <div className="text-xl font-bold tabular-nums">{text ? value : value}</div>
      </div>
    </Card>
  );
}

// ── Employee Form ─────────────────────────────────────────────────────────

type EmpForm = {
  full_name: string; employee_code: string; role: string; department: string;
  contract_type: string; base_salary: string; hire_date: string; birth_date: string;
  phone: string; email: string; address: string;
  emergency_contact: string; emergency_phone: string; status: string; notes: string;
};

function emptyEmpForm(): EmpForm {
  return {
    full_name: "", employee_code: "", role: "employee", department: "general",
    contract_type: "cdi", base_salary: "", hire_date: "", birth_date: "",
    phone: "", email: "", address: "",
    emergency_contact: "", emergency_phone: "", status: "active", notes: "",
  };
}

function EmployeeForm({ employee, onClose, onSaved }: { employee: Employee | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<EmpForm>(
    employee ? {
      full_name: employee.full_name, employee_code: employee.employee_code,
      role: employee.role, department: employee.department, contract_type: employee.contract_type,
      base_salary: String(employee.base_salary), hire_date: employee.hire_date?.slice(0, 10) ?? "",
      birth_date: employee.birth_date?.slice(0, 10) ?? "", phone: employee.phone ?? "",
      email: employee.email ?? "", address: employee.address ?? "",
      emergency_contact: employee.emergency_contact ?? "", emergency_phone: employee.emergency_phone ?? "",
      status: employee.status, notes: employee.notes ?? "",
    } : emptyEmpForm()
  );
  const [saving, setSaving] = useState(false);
  const set = (k: keyof EmpForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.full_name.trim()) { toast.error("Nom requis"); return; }
    setSaving(true);
    const payload = {
      full_name:          form.full_name.trim(),
      employee_code:      form.employee_code.trim() || undefined,
      role:               form.role,
      department:         form.department,
      contract_type:      form.contract_type,
      base_salary:        Number(form.base_salary) || 0,
      hire_date:          form.hire_date || null,
      birth_date:         form.birth_date || null,
      phone:              form.phone.trim() || null,
      email:              form.email.trim() || null,
      address:            form.address.trim() || null,
      emergency_contact:  form.emergency_contact.trim() || null,
      emergency_phone:    form.emergency_phone.trim() || null,
      status:             form.status,
      notes:              form.notes.trim() || null,
    };
    try {
      if (employee) { await api.hr.updateEmployee(employee.id, payload); toast.success("Employé mis à jour"); }
      else { await api.hr.createEmployee(payload); toast.success("Employé créé"); }
      onSaved();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5 col-span-2">
          <Label>Nom complet <span className="text-destructive">*</span></Label>
          <Input autoFocus required value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Ex : Jean Dupont" />
        </div>
        <div className="space-y-1.5">
          <Label>Code employé</Label>
          <Input value={form.employee_code} onChange={(e) => set("employee_code", e.target.value)} placeholder="Auto-généré si vide" />
        </div>
        <div className="space-y-1.5">
          <Label>Statut</Label>
          <Select value={form.status} onValueChange={(v) => set("status", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Actif</SelectItem>
              <SelectItem value="on_leave">En congé</SelectItem>
              <SelectItem value="suspended">Suspendu</SelectItem>
              <SelectItem value="terminated">Terminé</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Département</Label>
          <Select value={form.department} onValueChange={(v) => set("department", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(DEPT_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Type de contrat</Label>
          <Select value={form.contract_type} onValueChange={(v) => set("contract_type", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(CONTRACT_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Salaire de base (XAF)</Label>
          <Input type="number" min="0" step="1000" value={form.base_salary} onChange={(e) => set("base_salary", e.target.value)} placeholder="0" />
        </div>
        <div className="space-y-1.5">
          <Label>Date d'embauche</Label>
          <Input type="date" value={form.hire_date} onChange={(e) => set("hire_date", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Date de naissance</Label>
          <Input type="date" value={form.birth_date} onChange={(e) => set("birth_date", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Téléphone</Label>
          <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+237 6XX XXX XXX" />
        </div>
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </div>
        <div className="space-y-1.5 col-span-2">
          <Label>Adresse</Label>
          <Input value={form.address} onChange={(e) => set("address", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Contact d'urgence</Label>
          <Input value={form.emergency_contact} onChange={(e) => set("emergency_contact", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Tél. urgence</Label>
          <Input value={form.emergency_phone} onChange={(e) => set("emergency_phone", e.target.value)} />
        </div>
        <div className="space-y-1.5 col-span-2">
          <Label>Notes</Label>
          <Input value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1" disabled={saving}>Annuler</Button>
        <Button type="submit" disabled={saving} className="flex-1">{saving ? "Enregistrement…" : employee ? "Mettre à jour" : "Créer l'employé"}</Button>
      </div>
    </form>
  );
}

// ── Salary Form ───────────────────────────────────────────────────────────

function SalaryForm({ employees, defaultMonth, defaultYear, onClose, onSaved }: {
  employees: Employee[]; defaultMonth: number; defaultYear: number;
  onClose: () => void; onSaved: () => void;
}) {
  const [empId,     setEmpId]     = useState(employees[0]?.id ?? "");
  const [month,     setMonth]     = useState(defaultMonth);
  const [year,      setYear]      = useState(defaultYear);
  const [base,      setBase]      = useState("");
  const [bonuses,   setBonuses]   = useState("0");
  const [deductions,setDeductions]= useState("0");
  const [method,    setMethod]    = useState("cash");
  const [status,    setStatus]    = useState("pending");
  const [notes,     setNotes]     = useState("");
  const [saving,    setSaving]    = useState(false);

  const selectedEmp = employees.find((e) => e.id === empId);
  useEffect(() => { if (selectedEmp) setBase(String(selectedEmp.base_salary)); }, [empId]);

  const net = (Number(base) || 0) + (Number(bonuses) || 0) - (Number(deductions) || 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId) { toast.error("Sélectionnez un employé"); return; }
    setSaving(true);
    try {
      await api.hr.createSalary({
        employee_id: empId, period_month: month, period_year: year,
        base_amount: Number(base) || 0, bonuses: Number(bonuses) || 0, deductions: Number(deductions) || 0,
        payment_method: method, status, notes: notes.trim() || null,
        payment_date: status === "paid" ? new Date().toISOString().slice(0, 10) : null,
      });
      toast.success("Salaire enregistré");
      onSaved();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 pt-1">
      <div className="space-y-1.5">
        <Label>Employé <span className="text-destructive">*</span></Label>
        <Select value={empId} onValueChange={setEmpId}>
          <SelectTrigger><SelectValue placeholder="Choisir un employé" /></SelectTrigger>
          <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Mois</Label>
          <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{MONTHS.map((m, i) => <SelectItem key={i+1} value={String(i+1)}>{m}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Année</Label>
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Array.from({ length: 5 }, (_, i) => now.getFullYear() - i).map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Salaire de base (XAF)</Label>
          <Input type="number" min="0" step="1000" value={base} onChange={(e) => setBase(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Primes (XAF)</Label>
          <Input type="number" min="0" step="1000" value={bonuses} onChange={(e) => setBonuses(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Retenues (XAF)</Label>
          <Input type="number" min="0" step="1000" value={deductions} onChange={(e) => setDeductions(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Mode de paiement</Label>
          <Select value={method} onValueChange={setMethod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(PAY_METHOD_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="rounded-xl bg-primary/5 border border-primary/20 px-4 py-3 flex items-center justify-between">
        <span className="text-sm font-semibold">Net à payer</span>
        <span className="text-lg font-bold tabular-nums text-primary">{formatXAF(Math.max(0, net))}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Statut</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">En attente</SelectItem>
              <SelectItem value="paid">Payé maintenant</SelectItem>
              <SelectItem value="partial">Partiel</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Notes</Label>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1" disabled={saving}>Annuler</Button>
        <Button type="submit" disabled={saving} className="flex-1">{saving ? "Enregistrement…" : "Enregistrer"}</Button>
      </div>
    </form>
  );
}

// ── Leave Form ────────────────────────────────────────────────────────────

function LeaveForm({ employees, onClose, onSaved }: {
  employees: Employee[]; onClose: () => void; onSaved: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [empId,    setEmpId]    = useState(employees[0]?.id ?? "");
  const [type,     setType]     = useState("annual");
  const [from,     setFrom]     = useState(today);
  const [to,       setTo]       = useState(today);
  const [reason,   setReason]   = useState("");
  const [saving,   setSaving]   = useState(false);

  const days = from && to
    ? Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1)
    : 1;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId) { toast.error("Sélectionnez un employé"); return; }
    setSaving(true);
    try {
      await api.hr.createLeave({ employee_id: empId, leave_type: type, start_date: from, end_date: to, days_requested: days, reason: reason.trim() || null });
      toast.success("Demande de congé créée");
      onSaved();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 pt-1">
      <div className="space-y-1.5">
        <Label>Employé <span className="text-destructive">*</span></Label>
        <Select value={empId} onValueChange={setEmpId}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{employees.map((e) => <SelectItem key={e.id} value={e.id}>{e.full_name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>Type de congé</Label>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(LEAVE_LABELS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Du</Label>
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Au</Label>
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <div className="rounded-lg bg-secondary/50 px-3 py-2 text-sm text-center">
        <span className="font-bold text-primary">{days}</span> jour(s) de congé
      </div>
      <div className="space-y-1.5">
        <Label>Motif</Label>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Raison du congé…" />
      </div>
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} className="flex-1" disabled={saving}>Annuler</Button>
        <Button type="submit" disabled={saving} className="flex-1">{saving ? "Enregistrement…" : "Soumettre"}</Button>
      </div>
    </form>
  );
}
