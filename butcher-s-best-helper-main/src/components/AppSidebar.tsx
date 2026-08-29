import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, Package, Boxes, ShoppingCart, Users, Truck, ClipboardList, CalendarHeart, ScrollText, MessageCircle, BarChart3, Settings, LogOut, ShieldCheck, UserCog, User, UtensilsCrossed, Send, Zap, ShoppingBag, BadgeDollarSign, UsersRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { clearAuth } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import type { AuthUser } from "@/lib/api";

type Role = AuthUser["role"];

const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrateur",
  manager: "Gérant / Boucher",
  employee: "Caissière",
  shawarma: "Stand Shawarma",
};

const ROLE_ICONS: Record<Role, typeof ShieldCheck> = {
  admin: ShieldCheck,
  manager: UserCog,
  employee: User,
  shawarma: UtensilsCrossed,
};

const nav: { section: string; items: { to: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] }[] = [
  { section: "Pilotage", items: [
    { to: "/", label: "Tableau de bord", icon: LayoutDashboard, roles: ["admin", "manager", "employee"] },
    { to: "/reports", label: "Rapports", icon: BarChart3, roles: ["admin", "manager", "employee"] },
  ]},
  { section: "Vente", items: [
    { to: "/shop-orders", label: "Prise de commande", icon: Send, roles: ["admin", "manager", "employee"] },
    { to: "/sales", label: "Caisse (POS)", icon: ShoppingCart, roles: ["admin", "manager", "employee"] },
    { to: "/customer-orders", label: "Commandes & événements", icon: CalendarHeart, roles: ["admin", "manager", "employee"] },
  ]},
  { section: "CRM & Fidélité", items: [
    { to: "/customers", label: "Clients", icon: Users, roles: ["admin", "manager", "employee"] },
    { to: "/whatsapp", label: "Relances WhatsApp", icon: MessageCircle, roles: ["admin", "manager", "employee"] },
  ]},
  { section: "Catalogue & Stock", items: [
    { to: "/products", label: "Produits", icon: Package, roles: ["admin", "manager", "employee"] },
    { to: "/stocks", label: "Stocks", icon: Boxes, roles: ["admin", "manager", "employee"] },
    { to: "/lots", label: "Traçabilité & Ventes", icon: ScrollText, roles: ["admin", "manager", "employee"] },
  ]},
  { section: "Approvisionnement", items: [
    { to: "/suppliers", label: "Fournisseurs", icon: Truck, roles: ["admin", "manager", "employee"] },
    { to: "/purchase-orders", label: "Commandes d'achat", icon: ClipboardList, roles: ["admin", "manager", "employee"] },
  ]},
  { section: "Stands & Modules", items: [
    { to: "/shawarma-stand", label: "Stand Shawarma",    icon: UtensilsCrossed, roles: ["admin", "manager", "employee", "shawarma"] },
    { to: "/alimentation",   label: "Alimentation",      icon: ShoppingBag,     roles: ["admin", "manager", "employee"] },
  ]},
  { section: "Finance & RH", items: [
    { to: "/investments", label: "Investissements", icon: BadgeDollarSign, roles: ["admin", "manager"] },
    { to: "/operating-expenses", label: "Charges d'exploitation", icon: Zap, roles: ["admin", "manager", "employee"] },
    { to: "/hr", label: "Ressources Humaines", icon: UsersRound, roles: ["admin", "manager"] },
  ]},
  { section: "Configuration", items: [
    { to: "/settings", label: "Paramètres", icon: Settings, roles: ["admin"] },
  ]},
];

export function AppSidebar({ onClose }: { onClose?: () => void } = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const role = user?.role ?? "employee";
  const RoleIcon = ROLE_ICONS[role];

  function handleLogout() {
    onClose?.();
    clearAuth();
    navigate({ to: "/login", replace: true });
  }

  return (
    <aside className="flex h-screen w-72 flex-col bg-sidebar text-sidebar-foreground border-r border-sidebar-border overflow-y-auto">
      {/* Logo */}
      <div className="px-4 py-5 border-b border-sidebar-border text-center">
        <img
          src="/logosultan.png"
          alt="Sultan Charcuterie"
          className="h-32 object-contain mx-auto"
          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
        />
        <div className="mt-2">
          <div className="text-base font-extrabold tracking-tight">Sultan Charcuterie</div>
          <div className="text-xs font-semibold text-sidebar-foreground/60">Cameroun</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-5">
        {nav.map((group) => {
          const visibleItems = group.items.filter((item) => item.roles.includes(role));
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.section}>
              <div className="px-3 mb-2 text-[11px] font-extrabold uppercase tracking-wider text-sidebar-foreground/50">
                {group.section}
              </div>
              <div className="space-y-0.5">
                {visibleItems.map((n) => {
                  const active = location.pathname === n.to;
                  const Icon = n.icon;
                  return (
                    <Link
                      key={n.to}
                      to={n.to}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                      )}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      {n.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-4 space-y-2">
        {user && (
          <div className="px-2 space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-sidebar-foreground">
              <RoleIcon className="h-4 w-4" />
              {ROLE_LABELS[role]}
            </div>
            <div className="text-xs font-medium text-sidebar-foreground/60 truncate">{user.email}</div>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
        >
          <LogOut className="h-5 w-5" />
          Déconnexion
        </button>
      </div>
    </aside>
  );
}
