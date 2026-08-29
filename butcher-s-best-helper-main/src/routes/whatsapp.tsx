import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageCircle, Star, Plus, Trash2 } from "lucide-react";
import { waLink, formatXAF, formatDate } from "@/lib/format";

export const Route = createFileRoute("/whatsapp")({ component: WAPage });

type Customer = {
  id: string;
  full_name: string;
  whatsapp: string | null;
  phone: string | null;
  loyalty_points: number;
  total_spent: number;
  visits_count: number;
  last_visit_at: string | null;
  birthday: string | null;
};

type Campaign = {
  id: string;
  name: string;
  message_template: string;
  segment: string;
  created_at: string;
  created_by: string;
};

const SEGMENTS = [
  { v: "all", l: "Tous les clients (avec WhatsApp)" },
  { v: "vip", l: "VIP (≥ 50 000 FCFA dépensés)" },
  { v: "inactive_30d", l: "Inactifs depuis 30 jours" },
  { v: "birthday", l: "Anniversaire ce mois-ci" },
  { v: "high_points", l: "≥ 100 points fidélité" },
];

function WAPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [segment, setSegment] = useState("all");
  const [message, setMessage] = useState("");
  const [showNewCampaign, setShowNewCampaign] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState("");
  const [newCampaignMessage, setNewCampaignMessage] = useState("");
  const [newCampaignSegment, setNewCampaignSegment] = useState("all");

  useEffect(() => {
    loadCustomers();
    loadCampaigns();
  }, []);

  useEffect(() => {
    if (selectedCampaignId) {
      const campaign = campaigns.find((c) => c.id === selectedCampaignId);
      if (campaign) {
        setMessage(campaign.message_template);
        setSegment(campaign.segment);
      }
    }
  }, [selectedCampaignId, campaigns]);

  const loadCustomers = async () => {
    try {
      const res = await api.customers.list({ limit: 500 });
      setCustomers(res.data ?? []);
    } catch (error) {
      console.error("Erreur lors du chargement des clients:", error);
    }
  };

  const loadCampaigns = async () => {
    try {
      const res = await api.whatsapp.campaigns();
      setCampaigns(res);
      if (res.length > 0 && !selectedCampaignId) {
        setSelectedCampaignId(res[0].id);
      }
    } catch (error) {
      console.error("Erreur lors du chargement des campagnes:", error);
    }
  };

  const handleCreateCampaign = async () => {
    if (!newCampaignName.trim() || !newCampaignMessage.trim()) {
      alert("Le nom et le message sont obligatoires");
      return;
    }
    try {
      const payload = {
        name: newCampaignName,
        message_template: newCampaignMessage,
        segment: newCampaignSegment,
      };
      console.log("[DEBUG] Création campagne avec:", payload);
      const res = await api.whatsapp.createCampaign(payload);
      console.log("[DEBUG] Réponse campagne:", res);
      setNewCampaignName("");
      setNewCampaignMessage("");
      setNewCampaignSegment("all");
      setShowNewCampaign(false);
      await loadCampaigns();
      alert("Campagne créée avec succès !");
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error("Erreur lors de la création de la campagne:", errorMsg);
      alert(`Erreur: ${errorMsg}`);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    if (!confirm("Êtes-vous sûr de vouloir supprimer cette campagne ?")) return;
    try {
      await api.whatsapp.deleteCampaign(id);
      if (selectedCampaignId === id) {
        setSelectedCampaignId("");
        setMessage("");
      }
      await loadCampaigns();
      alert("Campagne supprimée avec succès !");
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error("Erreur lors de la suppression:", errorMsg);
      alert(`Erreur: ${errorMsg}`);
    }
  };

  const handleSaveCampaign = async () => {
    if (!selectedCampaignId) return;
    try {
      const payload = {
        message_template: message,
        segment: segment,
      };
      await api.whatsapp.updateCampaign(selectedCampaignId, payload);
      await loadCampaigns();
      alert("Campagne mise à jour avec succès !");
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error("Erreur lors de la sauvegarde:", errorMsg);
      alert(`Erreur: ${errorMsg}`);
    }
  };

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

  const personalized = (c: Customer) =>
    message.replace(/\{nom\}/g, c.full_name.split(" ")[0]).replace(/\{points\}/g, String(c.loyalty_points));

  return (
    <AppShell title="Relances WhatsApp" subtitle="Créez et gérez vos propres messages personnalisés">
      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Mes Campagnes</h3>
            <Button size="sm" onClick={() => setShowNewCampaign(!showNewCampaign)}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Nouvelle
            </Button>
          </div>

          {showNewCampaign && (
            <div className="border-t pt-4 space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Nom de la campagne *</Label>
                <Input
                  value={newCampaignName}
                  onChange={(e) => setNewCampaignName(e.target.value)}
                  placeholder="Ex: Promo mouton"
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Segment *</Label>
                <Select value={newCampaignSegment} onValueChange={setNewCampaignSegment}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="text-sm">
                    {SEGMENTS.map((s) => (
                      <SelectItem key={s.v} value={s.v}>
                        {s.l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Message ({"{nom}"}, {"{points}"}) *</Label>
                <Textarea
                  value={newCampaignMessage}
                  onChange={(e) => setNewCampaignMessage(e.target.value)}
                  placeholder="Entrez votre message..."
                  rows={6}
                  className="text-sm"
                />
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleCreateCampaign} className="flex-1">
                  Créer
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowNewCampaign(false)}>
                  Annuler
                </Button>
              </div>
            </div>
          )}

          <div className="space-y-2 max-h-96 overflow-y-auto">
            {campaigns.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedCampaignId(c.id)}
                className={`p-3 rounded-md border cursor-pointer transition ${
                  selectedCampaignId === c.id
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/50"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {SEGMENTS.find((s) => s.v === c.segment)?.l}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteCampaign(c.id);
                    }}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2 p-5 space-y-4">
          {selectedCampaignId && (
            <>
              <div className="space-y-4 border-b pb-4">
                <div className="space-y-1.5">
                  <Label>Segment cible</Label>
                  <Select value={segment} onValueChange={setSegment}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SEGMENTS.map((s) => (
                        <SelectItem key={s.v} value={s.v}>
                          {s.l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Message ({"{nom}"}, {"{points}"})</Label>
                  <Textarea
                    rows={6}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>
                <Button onClick={handleSaveCampaign} className="w-full">
                  Enregistrer les modifications
                </Button>
              </div>

              <div>
                <h3 className="font-semibold text-sm mb-3">
                  Aperçu & Envoi — {targets.length} contact(s) ciblé(s)
                </h3>
                <div className="text-xs text-muted-foreground bg-secondary/50 rounded-md p-3 mb-3">
                  <strong>Variables disponibles:</strong>
                  <br />
                  {"{nom}"} — Prénom du client<br />
                  {"{points}"} — Points de fidélité
                </div>
              </div>
            </>
          )}

          {!selectedCampaignId ? (
            <div className="text-center py-12 text-muted-foreground">
              Créez une nouvelle campagne ou sélectionnez-en une pour l'éditer
            </div>
          ) : (
            <div className="divide-y max-h-[400px] overflow-y-auto">
              {targets.map((c) => (
                <div key={c.id} className="py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{c.full_name}</div>
                    <div className="text-xs text-muted-foreground flex gap-3 mt-0.5">
                      <span>{c.whatsapp ?? c.phone}</span>
                      <span className="flex items-center gap-1 text-primary">
                        <Star className="h-3 w-3 fill-current" />
                        {c.loyalty_points}
                      </span>
                    </div>
                    <div className="text-xs mt-2 p-2 bg-secondary rounded text-foreground">
                      <strong>Aperçu:</strong> {personalized(c)}
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <a href={waLink(c.whatsapp ?? c.phone, personalized(c))} target="_blank" rel="noreferrer">
                      <MessageCircle className="h-3.5 w-3.5 mr-1.5 text-success" />
                      Envoyer
                    </a>
                  </Button>
                </div>
              ))}
              {targets.length === 0 && (
                <div className="text-center py-8 text-sm text-muted-foreground">
                  Aucun client dans ce segment
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
