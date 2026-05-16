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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Building2, Gift, Users, KeyRound, Plus, Pencil, Trash2, RotateCcw, ShieldCheck, UserCog, User, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

type Role = "admin" | "manager" | "employee" | "shawarma";
type AppUser = { id: string; email: string; full_name: string | null; role: Role; created_at: string };

const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrateur",
  manager: "Gérant / Boucher",
  employee: "Caissière",
  shawarma: "Stand Shawarma",
};
const ROLE_COLORS: Record<Role, string> = {
  admin:    "bg-red-500/10 text-red-700 border-red-400/40",
  manager:  "bg-blue-500/10 text-blue-700 border-blue-400/40",
  employee: "bg-green-500/10 text-green-700 border-green-400/40",
  shawarma: "bg-orange-500/10 text-orange-700 border-orange-400/40",
};
const ROLE_ICONS: Record<Role, typeof ShieldCheck> = {
  admin: ShieldCheck, manager: UserCog, employee: User, shawarma: UtensilsCrossed,
};

function SettingsPage() {
  return (
    <AppShell title="Paramètres" subtitle="Configuration de la boutique et gestion des accès">
      <Tabs defaultValue="boutique" className="space-y-6">
        <TabsList>
          <TabsTrigger value="boutique"><Building2 className="h-4 w-4 mr-1.5" />Boutique</TabsTrigger>
          <TabsTrigger value="fidelite"><Gift className="h-4 w-4 mr-1.5" />Fidélité</TabsTrigger>
          <TabsTrigger value="comptes"><Users className="h-4 w-4 mr-1.5" />Comptes</TabsTrigger>
          <TabsTrigger value="securite"><KeyRound className="h-4 w-4 mr-1.5" />Mon compte</TabsTrigger>
        </TabsList>
        <TabsContent value="boutique"><BoutiqueTab /></TabsContent>
        <TabsContent value="fidelite"><FideliteTab /></TabsContent>
        <TabsContent value="comptes"><ComptesTab /></TabsContent>
        <TabsContent value="securite"><SecuriteTab /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

// ── Onglet Boutique ───────────────────────────────────────────────────────
function BoutiqueTab() {
  const [s, setS] = useState({ shop_name: "", phone: "", whatsapp: "", address: "", currency: "XAF", currency_symbol: "FCFA", vat_rate: 0, halal_only: true });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.settings.get().then((data: unknown) => {
      const d = data as typeof s;
      setS({
        shop_name: d.shop_name ?? "",
        phone: d.phone ?? "",
        whatsapp: d.whatsapp ?? "",
        address: d.address ?? "",
        currency: d.currency ?? "XAF",
        currency_symbol: d.currency_symbol ?? "FCFA",
        vat_rate: Number(d.vat_rate ?? 0),
        halal_only: d.halal_only ?? true,
      });
    }).catch(() => toast.error("Erreur chargement"));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.settings.update({ shop_name: s.shop_name, phone: s.phone || undefined, whatsapp: s.whatsapp || undefined, address: s.address || undefined, vat_rate: s.vat_rate, halal_only: s.halal_only });
      toast.success("Paramètres boutique enregistrés");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Identité</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 space-y-1.5">
            <Label>Nom de la boutique</Label>
            <Input value={s.shop_name} onChange={(e) => setS({ ...s, shop_name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Téléphone</Label>
            <Input placeholder="+237 6XX XXX XXX" value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>WhatsApp</Label>
            <Input placeholder="+237 6XX XXX XXX" value={s.whatsapp} onChange={(e) => setS({ ...s, whatsapp: e.target.value })} />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label>Adresse</Label>
            <Input value={s.address} onChange={(e) => setS({ ...s, address: e.target.value })} />
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Configuration fiscale</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Devise</Label>
            <div className="h-9 rounded-md border bg-secondary/50 px-3 flex items-center text-sm text-muted-foreground">FCFA (XAF)</div>
          </div>
          <div className="space-y-1.5">
            <Label>TVA (%)</Label>
            <Input type="number" min="0" max="100" step="0.5" value={s.vat_rate} onChange={(e) => setS({ ...s, vat_rate: Number(e.target.value) })} />
          </div>
          <div className="col-span-2 flex items-center justify-between rounded-lg border p-3 bg-secondary/20">
            <div>
              <p className="text-sm font-medium">Certification Halal obligatoire</p>
              <p className="text-xs text-muted-foreground mt-0.5">Exiger un certificat halal pour tous les fournisseurs</p>
            </div>
            <button
              onClick={() => setS({ ...s, halal_only: !s.halal_only })}
              className={cn("relative h-6 w-11 rounded-full transition-colors", s.halal_only ? "bg-primary" : "bg-input")}
            >
              <span className={cn("block h-4 w-4 rounded-full bg-white shadow transition-transform absolute top-1", s.halal_only ? "translate-x-6" : "translate-x-1")} />
            </button>
          </div>
        </div>
      </Card>

      <Button onClick={save} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer les modifications"}</Button>
    </div>
  );
}

// ── Onglet Fidélité ───────────────────────────────────────────────────────
function FideliteTab() {
  const [s, setS] = useState({ loyalty_unit_amount: 100, loyalty_points_per_unit: 1, loyalty_point_value: 50 });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.settings.get().then((data: unknown) => {
      const d = data as typeof s;
      setS({ loyalty_unit_amount: Number(d.loyalty_unit_amount ?? 100), loyalty_points_per_unit: Number(d.loyalty_points_per_unit ?? 1), loyalty_point_value: Number(d.loyalty_point_value ?? 50) });
    }).catch(() => toast.error("Erreur chargement"));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.settings.update(s);
      toast.success("Programme fidélité enregistré");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  const exampleSpend = 10000;
  const pointsEarned = Math.floor(exampleSpend / s.loyalty_unit_amount) * s.loyalty_points_per_unit;
  const pointsValue = pointsEarned * s.loyalty_point_value;

  return (
    <div className="max-w-2xl space-y-6">
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Règles d'accumulation</h2>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 space-y-1.5">
            <Label>Tranche d'achat (FCFA)</Label>
            <Input type="number" min="1" value={s.loyalty_unit_amount} onChange={(e) => setS({ ...s, loyalty_unit_amount: Number(e.target.value) })} />
            <p className="text-xs text-muted-foreground">Le client gagne des points par tranche de ce montant dépensé</p>
          </div>
          <div className="space-y-1.5">
            <Label>Points par tranche</Label>
            <Input type="number" min="1" value={s.loyalty_points_per_unit} onChange={(e) => setS({ ...s, loyalty_points_per_unit: Number(e.target.value) })} />
          </div>
          <div className="space-y-1.5">
            <Label>Valeur d'1 point (FCFA)</Label>
            <Input type="number" min="1" value={s.loyalty_point_value} onChange={(e) => setS({ ...s, loyalty_point_value: Number(e.target.value) })} />
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-3 bg-primary/5 border-primary/20">
        <h2 className="font-semibold text-sm">Simulation — Achat de {exampleSpend.toLocaleString("fr")} FCFA</h2>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-background rounded-lg p-3 border">
            <p className="text-2xl font-black text-primary">{pointsEarned}</p>
            <p className="text-xs text-muted-foreground mt-0.5">points gagnés</p>
          </div>
          <div className="bg-background rounded-lg p-3 border">
            <p className="text-2xl font-black">{s.loyalty_point_value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">FCFA / point</p>
          </div>
          <div className="bg-background rounded-lg p-3 border">
            <p className="text-2xl font-black text-green-600">{pointsValue.toLocaleString("fr")}</p>
            <p className="text-xs text-muted-foreground mt-0.5">FCFA de remise</p>
          </div>
        </div>
      </Card>

      <Button onClick={save} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer les modifications"}</Button>
    </div>
  );
}

// ── Onglet Comptes ────────────────────────────────────────────────────────
function ComptesTab() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<AppUser | null>(null);
  const [resetUser, setResetUser] = useState<AppUser | null>(null);

  const load = async () => {
    setLoading(true);
    try { setUsers((await api.settings.users() as AppUser[]) ?? []); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const onDelete = async (u: AppUser) => {
    if (!confirm(`Supprimer le compte ${u.email} ?`)) return;
    try { await api.settings.deleteUser(u.id); toast.success("Compte supprimé"); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{users.length} compte{users.length > 1 ? "s" : ""}</p>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-1.5" />Nouveau compte</Button>
      </div>

      <Card className="overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-3 font-medium">Utilisateur</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Rôle</th>
              <th className="px-4 py-3 font-medium">Créé le</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground text-sm">Chargement…</td></tr>
            ) : users.map((u) => {
              const Icon = ROLE_ICONS[u.role] ?? User;
              return (
                <tr key={u.id} className={cn("hover:bg-secondary/30", me?.id === u.id && "bg-primary/5")}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                        <Icon className="h-4 w-4 text-muted-foreground" />
                      </div>
                      <div>
                        <p className="font-medium">{u.full_name ?? "—"}</p>
                        {me?.id === u.id && <p className="text-[10px] text-primary font-medium">Vous</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", ROLE_COLORS[u.role])}>
                      {ROLE_LABELS[u.role] ?? u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {new Date(u.created_at).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <button onClick={() => setEditUser(u)} title="Modifier" className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button onClick={() => setResetUser(u)} title="Réinitialiser le mot de passe" className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-amber-600 transition-colors">
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                      {me?.id !== u.id && (
                        <button onClick={() => onDelete(u)} title="Supprimer" className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-destructive transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && users.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">Aucun compte.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      {/* Dialog créer */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau compte</DialogTitle></DialogHeader>
          <CreateUserForm onDone={() => { setCreateOpen(false); void load(); }} />
        </DialogContent>
      </Dialog>

      {/* Dialog modifier */}
      <Dialog open={!!editUser} onOpenChange={(v) => { if (!v) setEditUser(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier le compte</DialogTitle></DialogHeader>
          {editUser && <EditUserForm user={editUser} onDone={() => { setEditUser(null); void load(); }} />}
        </DialogContent>
      </Dialog>

      {/* Dialog reset password */}
      <Dialog open={!!resetUser} onOpenChange={(v) => { if (!v) setResetUser(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Réinitialiser le mot de passe</DialogTitle></DialogHeader>
          {resetUser && <ResetPasswordForm user={resetUser} onDone={() => setResetUser(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CreateUserForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ email: "", password: "", full_name: "", role: "employee" as Role });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.settings.createUser({ ...f, full_name: f.full_name || undefined });
      toast.success("Compte créé"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Nom complet</Label>
          <Input placeholder="Jean Dupont" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label>Rôle *</Label>
          <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as Role })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.entries(ROLE_LABELS) as [Role, string][]).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Email *</Label>
        <Input required type="email" placeholder="utilisateur@sultan.local" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Mot de passe *</Label>
        <Input required type="password" minLength={6} placeholder="Minimum 6 caractères" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      </div>
      <div className={cn("rounded-lg border p-3 text-xs", ROLE_COLORS[f.role])}>
        <p className="font-semibold mb-1">{ROLE_LABELS[f.role]}</p>
        {f.role === "admin" && <p>Accès total : tous les modules, paramètres, comptes.</p>}
        {f.role === "manager" && <p>Accès gestion : produits, stocks, lots, fournisseurs, rapports. Pas de paramètres.</p>}
        {f.role === "employee" && <p>Accès vente uniquement : caisse, clients, commandes événementielles.</p>}
        {f.role === "shawarma" && <p>Accès restreint au module Stand Shawarma uniquement.</p>}
      </div>
      <Button type="submit" disabled={saving} className="w-full">{saving ? "Création…" : "Créer le compte"}</Button>
    </form>
  );
}

function EditUserForm({ user, onDone }: { user: AppUser; onDone: () => void }) {
  const [f, setF] = useState({ email: user.email, full_name: user.full_name ?? "", role: user.role });
  const [saving, setSaving] = useState(false);

  const emailChanged = f.email.trim() !== user.email;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.settings.updateUser(user.id, {
        email: emailChanged ? f.email.trim() : undefined,
        full_name: f.full_name || undefined,
        role: f.role,
      });
      toast.success("Compte mis à jour"); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3 pt-1">
      <div className="space-y-1.5">
        <Label>Email *</Label>
        <Input
          required
          type="email"
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          placeholder="utilisateur@sultan.local"
        />
        {emailChanged && (
          <p className="text-xs text-amber-600">L'adresse email sera modifiée — le compte devra se reconnecter.</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label>Nom complet</Label>
        <Input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label>Rôle</Label>
        <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as Role })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {(Object.entries(ROLE_LABELS) as [Role, string][]).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className={cn("rounded-lg border p-3 text-xs", ROLE_COLORS[f.role])}>
        <p className="font-semibold mb-1">{ROLE_LABELS[f.role]}</p>
        {f.role === "admin" && <p>Accès total : tous les modules, paramètres, comptes.</p>}
        {f.role === "manager" && <p>Accès gestion : produits, stocks, lots, fournisseurs, rapports. Pas de paramètres.</p>}
        {f.role === "employee" && <p>Accès vente uniquement : caisse, clients, commandes événementielles.</p>}
        {f.role === "shawarma" && <p>Accès restreint au module Stand Shawarma uniquement.</p>}
      </div>
      <Button type="submit" disabled={saving || !f.email.trim()} className="w-full">
        {saving ? "Mise à jour…" : "Enregistrer"}
      </Button>
    </form>
  );
}

function ResetPasswordForm({ user, onDone }: { user: AppUser; onDone: () => void }) {
  const [pwd, setPwd] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    try {
      await api.settings.resetPassword(user.id, pwd);
      toast.success(`Mot de passe réinitialisé pour ${user.email}`); onDone();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <form onSubmit={submit} className="space-y-3 pt-1">
      <div className="rounded-lg bg-amber-500/10 border border-amber-400/30 p-3 text-sm text-amber-700">
        Vous allez réinitialiser le mot de passe de <strong>{user.email}</strong>. Le nouveau mot de passe prendra effet immédiatement.
      </div>
      <div className="space-y-1.5">
        <Label>Nouveau mot de passe *</Label>
        <Input required type="password" minLength={6} placeholder="Minimum 6 caractères" value={pwd} onChange={(e) => setPwd(e.target.value)} />
      </div>
      <Button type="submit" disabled={saving || pwd.length < 6} className="w-full">
        {saving ? "Réinitialisation…" : "Confirmer la réinitialisation"}
      </Button>
    </form>
  );
}

// ── Onglet Mon compte ─────────────────────────────────────────────────────
function SecuriteTab() {
  const { user } = useAuth();
  const [f, setF] = useState({ current_password: "", new_password: "", confirm: "" });
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.new_password !== f.confirm) { toast.error("Les mots de passe ne correspondent pas"); return; }
    setSaving(true);
    try {
      await api.auth.changePassword(f.current_password, f.new_password);
      toast.success("Mot de passe mis à jour");
      setF({ current_password: "", new_password: "", confirm: "" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    setSaving(false);
  };

  return (
    <div className="max-w-md space-y-6">
      <Card className="p-5 space-y-3">
        <h2 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Profil</h2>
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
            <ShieldCheck className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="font-semibold">{user?.full_name ?? "—"}</p>
            <p className="text-sm text-muted-foreground">{user?.email}</p>
            {user?.role && (
              <span className={cn("text-[11px] px-2 py-0.5 rounded-full border font-medium inline-block mt-0.5", ROLE_COLORS[user.role])}>
                {ROLE_LABELS[user.role]}
              </span>
            )}
          </div>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Changer le mot de passe</h2>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Mot de passe actuel</Label>
            <Input required type="password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Nouveau mot de passe</Label>
            <Input required type="password" minLength={6} placeholder="Minimum 6 caractères" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Confirmer le nouveau mot de passe</Label>
            <Input required type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
            {f.confirm && f.new_password !== f.confirm && (
              <p className="text-xs text-destructive">Les mots de passe ne correspondent pas</p>
            )}
          </div>
          <Button type="submit" disabled={saving || (!!f.confirm && f.new_password !== f.confirm)} className="w-full">
            {saving ? "Mise à jour…" : "Mettre à jour le mot de passe"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
