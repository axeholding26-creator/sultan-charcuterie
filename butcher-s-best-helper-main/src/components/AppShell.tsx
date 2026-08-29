import { useState, type ReactNode } from "react";
import { AppSidebar } from "./AppSidebar";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Menu } from "lucide-react";

export function AppShell({ children, title, subtitle, actions }: { children: ReactNode; title: string; subtitle?: string; actions?: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar fixe — desktop */}
      <div className="hidden lg:block shrink-0">
        <AppSidebar />
      </div>

      {/* Sidebar coulissante — mobile */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0 w-72 border-r border-sidebar-border">
          <AppSidebar onClose={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <main className="flex-1 overflow-y-auto min-w-0">
        <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur-md px-4 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setOpen(true)}
                className="lg:hidden p-1.5 rounded-md hover:bg-secondary transition-colors shrink-0"
                aria-label="Ouvrir le menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-xl lg:text-2xl font-semibold tracking-tight text-foreground truncate">{title}</h1>
                {subtitle && <p className="text-xs lg:text-sm text-muted-foreground mt-0.5 truncate">{subtitle}</p>}
              </div>
            </div>
            {actions && <div className="shrink-0">{actions}</div>}
          </div>
        </header>
        <div className="p-4 lg:p-8" style={{ animation: "sultan-slide-up 0.35s ease-out both" }}>{children}</div>
      </main>
    </div>
  );
}