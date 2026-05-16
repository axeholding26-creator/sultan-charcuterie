import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageCircle, Star } from "lucide-react";
import { waLink, formatXAF, formatDate } from "@/lib/format";

export const Route = createFileRoute("/whatsapp")({ component: WAPage });
type Customer = { id: string; full_name: string; whatsapp: string | null; phone: string | null; loyalty_points: number; total_spent: number; visits_count: number; last_visit_at: string | null; birthday: string | null };

const SEGMENTS = [
  { v: "all", l: "Tous les clients (avec WhatsApp)" },
  { v: "vip", l: "VIP (≥ 50 000 FCFA dépensés)" },
  { v: "inactive_30d", l: "Inactifs depuis 30 jours" },
  { v: "birthday", l: "Anniversaire ce mois-ci" },
  { v: "high_points", l: "≥ 100 points fidélité" },
];

const TEMPLATES: Record<string, string> = {
  promo: "Salam alaykum {nom} 🥩\nProfitez de notre promo cette semaine sur le mouton à la Sultan Charcuterie. Vous avez {points} points fidélité ! Au plaisir de vous servir.",
  birthday: "Joyeux anniversaire {nom} 🎉\nLa famille Sultan Charcuterie vous offre 10% sur votre prochain achat. Barakallahu fik !",
  reactivation: "Salam {nom}, ça fait un moment qu'on ne vous a pas vu(e) ! Une remise vous attend chez Sultan Charcuterie. Vos {points} points sont toujours là.",
  tabaski: "Salam alaykum {nom} 🐏\nN'oubliez pas de réserver votre mouton de Tabaski à la Sultan Charcuterie. Acompte possible. Aïd Moubarak en avance !",
};

function WAPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [segment, setSegment] = useState("all");
  const [tpl, setTpl] = useState("promo");
  const [message, setMessage] = useState(TEMPLATES.promo);

  useEffect(() => {
    (api.customers.list({ limit: 500 }) as Promise<{ data: Customer[] }>)
      .then((res) => setCustomers(res.data ?? []))
      .catch(() => {});
  }, []);

  const targets = useMemo(() => {
    const now = new Date();
    return customers.filter((c) => {
      if (!c.whatsapp && !c.phone) return false;
      if (segment === "vip") return c.total_spent >= 50000;
      if (segment === "inactive_30d") {
        if (!c.last_visit_at) return true;
        return (now.getTime() - new Date(c.last_visit_at).getTime()) > 30 * 86400000;
      }
      if (segment === "birthday") return c.birthday && new Date(c.birthday).getMonth() === now.getMonth();
      if (segment === "high_points") return c.loyalty_points >= 100;
      return true;
    });
  }, [customers, segment]);

  const onTpl = (k: string) => { setTpl(k); setMessage(TEMPLATES[k]); };

  const personalized = (c: Customer) =>
    message.replace(/\{nom\}/g, c.full_name.split(" ")[0]).replace(/\{points\}/g, String(c.loyalty_points));

  return (
    <AppShell title="Relances WhatsApp" subtitle="Liens wa.me prêts à envoyer — gratuit, depuis votre WhatsApp">
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1 p-5 space-y-4">
          <div className="space-y-1.5"><Label>Segment</Label>
            <Select value={segment} onValueChange={setSegment}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{SEGMENTS.map((s) => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label>Modèle de message</Label>
            <Select value={tpl} onValueChange={onTpl}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="promo">Promotion</SelectItem>
                <SelectItem value="birthday">Anniversaire</SelectItem>
                <SelectItem value="reactivation">Réactivation</SelectItem>
                <SelectItem value="tabaski">Tabaski / Aïd</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label>Message ({"{nom}"}, {"{points}"})</Label>
            <Textarea rows={8} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <div className="text-xs text-muted-foreground bg-secondary/50 rounded-md p-3">
            <strong>{targets.length}</strong> client(s) ciblé(s). Cliquez sur l'icône WhatsApp à droite pour ouvrir la conversation pré-remplie.
          </div>
        </Card>

        <Card className="lg:col-span-2 p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-border flex items-center justify-between">
            <h2 className="font-semibold text-sm">Cible — {targets.length} contact(s)</h2>
          </div>
          <div className="divide-y divide-border max-h-[600px] overflow-y-auto">
            {targets.map((c) => (
              <div key={c.id} className="px-5 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{c.full_name}</div>
                  <div className="text-xs text-muted-foreground flex gap-3 mt-0.5">
                    <span>{c.whatsapp ?? c.phone}</span>
                    <span className="flex items-center gap-1 text-primary"><Star className="h-3 w-3 fill-current" />{c.loyalty_points}</span>
                    <span>{formatXAF(c.total_spent)}</span>
                    <span>{formatDate(c.last_visit_at)}</span>
                  </div>
                </div>
                <Button asChild size="sm" variant="outline">
                  <a href={waLink(c.whatsapp ?? c.phone, personalized(c))} target="_blank" rel="noreferrer">
                    <MessageCircle className="h-3.5 w-3.5 mr-1.5 text-success" /> Envoyer
                  </a>
                </Button>
              </div>
            ))}
            {targets.length === 0 && <div className="px-5 py-12 text-center text-sm text-muted-foreground">Aucun client dans ce segment.</div>}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
