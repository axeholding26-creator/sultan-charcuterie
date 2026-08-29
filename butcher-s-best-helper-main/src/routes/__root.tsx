import { Outlet, Link, createRootRoute, HeadContent, Scripts, useNavigate, useRouterState } from "@tanstack/react-router";
import { Toaster } from "@/components/ui/sonner";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import type { AuthUser } from "@/lib/api";

import appCss from "../styles.css?url";

const PUBLIC_ROUTES = ["/login"];

type Role = AuthUser["role"];

// Pages réservées à certains rôles (non listées = accessible à tous les connectés)
const ROUTE_ACCESS: Record<string, Role[]> = {
  "/reports": ["admin", "manager", "employee"],
  "/products": ["admin", "manager", "employee"],
  "/stocks": ["admin", "manager", "employee"],
  "/lots": ["admin", "manager", "employee"],
  "/suppliers": ["admin", "manager", "employee"],
  "/purchase-orders": ["admin", "manager", "employee"],
  "/whatsapp": ["admin", "manager", "employee"],
  "/settings": ["admin"],
  "/investments": ["admin", "manager"],
  "/hr": ["admin", "manager"],
  "/shawarma-stand": ["admin", "manager", "employee", "shawarma"],
  "/alimentation":   ["admin", "manager", "employee"],
  "/shop-orders": ["admin", "manager", "employee"],
};

// Pages accessibles au rôle shawarma (toutes les autres sont bloquées)
const SHAWARMA_ALLOWED = ["/shawarma-stand"];

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page introuvable</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cette page n'existe pas ou a été déplacée.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Retour au tableau de bord
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Sultan Charcuterie — Plateforme de gestion" },
      { name: "description", content: "Plateforme de gestion intégrée pour la Sultan Charcuterie : stocks, ventes, produits et tableau de bord." },
      { name: "author", content: "Sultan Charcuterie" },
      { property: "og:title", content: "Sultan Charcuterie — Plateforme de gestion" },
      { property: "og:description", content: "Stocks, ventes et produits centralisés." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/logosultan.png" },
      { rel: "apple-touch-icon", href: "/logosultan.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const isPublic = PUBLIC_ROUTES.includes(currentPath);

  useEffect(() => {
    if (loading) return;
    if (!session && !isPublic) {
      navigate({ to: "/login", replace: true });
      return;
    }
    if (session && isPublic) {
      navigate({ to: "/", replace: true });
      return;
    }
    if (session) {
      const allowed = ROUTE_ACCESS[currentPath];
      if (allowed && !allowed.includes(session.user.role)) {
        navigate({ to: "/", replace: true });
        return;
      }
      if (session.user.role === "shawarma" && !SHAWARMA_ALLOWED.includes(currentPath)) {
        navigate({ to: "/shawarma-stand", replace: true });
      }
    }
  }, [session, loading, isPublic, currentPath, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
          <span className="text-sm">Chargement…</span>
        </div>
      </div>
    );
  }

  if (!session && !isPublic) return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="h-7 w-7 animate-spin text-primary" />
    </div>
  );

  return (
    <>
      <Outlet />
      <Toaster position="top-right" richColors />
    </>
  );
}
