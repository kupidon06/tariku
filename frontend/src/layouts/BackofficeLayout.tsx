import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  CalendarDays,
  ChevronRight,
  ClipboardList,
  FileText,
  Globe2,
  Image,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  Link2,
  Map,
  Menu,
  Receipt,
  Route,
  ScanLine,
  ScanSearch,
  Settings,
  Shapes,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import { useAuth } from "@/lib/auth";
import { MuseumSelector } from "@/components/MuseumSelector";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useI18n } from "@/lib/i18n";
import { UserMenu } from "@/components/UserMenu";
import { AssistantAIWidget } from "@/components/AssistantAIWidget";
import { cn } from "@/lib/cn";
import { useMuseum } from "@/lib/hooks";

const navSections = (museumId: string | undefined, canViewCms: boolean) =>
  museumId
    ? [
        {
          title: "VUE D'ENSEMBLE",
          items: [
            {
              to: `/backoffice/museums/${museumId}`,
              icon: LayoutDashboard,
              label: "Tableau de bord",
              end: true,
              permission: "museum.view",
            },
          ],
        },
        {
          title: "ŒUVRES",
          items: [
            {
              to: `/backoffice/museums/${museumId}/artworks`,
              icon: Shapes,
              label: "Toutes les œuvres",
              permission: "objects.view",
            },
            {
              to: `/backoffice/museums/${museumId}/visual-search`,
              icon: ScanSearch,
              label: "Recherche visuelle",
              permission: "objects.view",
            },
          ],
        },
        ...(canViewCms
          ? [
          {
            title: "SITE WEB",
            items: [
              {
                to: `/backoffice/museums/${museumId}/cms`,
                icon: Globe2,
                label: "Tableau de bord",
                end: true,
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/pages`,
                icon: FileText,
                label: "Pages",
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/templates`,
                icon: LayoutTemplate,
                label: "Templates",
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/blocks`,
                icon: Layers,
                label: "Blocs",
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/media`,
                icon: Image,
                label: "Médias",
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/navigation`,
                icon: Link2,
                label: "Navigation",
                permission: "pages.view",
              },
              {
                to: `/backoffice/museums/${museumId}/cms/routes`,
                icon: Route,
                label: "Routes",
                permission: "pages.view",
              },
              { label: "Paramètres", icon: Settings, soon: true },
            ],
          },
          ]
          : []),
        {
          title: "VISITES & RÉSERVATIONS",
          items: [
            {
              to: `/backoffice/museums/${museumId}/visit-requests`,
              icon: ClipboardList,
              label: "Demandes",
              permission: "visits.view",
            },
            {
              to: `/backoffice/museums/${museumId}/bookings`,
              icon: Receipt,
              label: "Réservations",
              permission: "bookings.view",
            },
            {
              to: `/backoffice/museums/${museumId}/activities`,
              icon: Map,
              label: "Activités",
              permission: "activities.view",
            },
            {
              to: `/backoffice/museums/${museumId}/ticket-types`,
              icon: Ticket,
              label: "Billetterie",
              permission: "ticketing.view",
            },
            {
              to: `/backoffice/museums/${museumId}/check-in`,
              icon: ScanLine,
              label: "Contrôle d'entrée",
              permission: "tickets.validate",
            },
          ],
        },
        {
          title: "ADMINISTRATION",
          items: [
            {
              to: `/backoffice/museums/${museumId}/team`,
              icon: Users,
              label: "Équipe",
              permission: "members.view",
            },
            {
              to: `/backoffice/museums/${museumId}/access`,
              icon: CalendarDays,
              label: "Accès & horaires",
              permission: "settings.manage",
            },
            {
              to: `/backoffice/museums/${museumId}/settings`,
              icon: Settings,
              label: "Paramètres",
              permission: "museum.update",
            },
          ],
        },
      ]
    : [];

export function BackofficeLayout() {
  const [open, setOpen] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const location = useLocation();
  const { t } = useI18n();
  const { user } = useAuth();
  const match = location.pathname.match(/^\/backoffice\/museums\/([^/]+)/);
  const museumId = match?.[1] === "new" ? undefined : match?.[1];
  const museumRole = user?.memberships.find((m) => m.museum_id === museumId)?.role;
  const canViewCms = museumRole !== "TICKETING";
  const sections = navSections(museumId, canViewCms);
  const { data: museum } = useMuseum(museumId);
  const permissions = museum?.permissions ?? [];

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  const onDrawerTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const onDrawerTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current;
    if (!start) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) > Math.abs(deltaY) && deltaX < -60) {
      setOpen(false);
    }
    touchStart.current = null;
  };

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <div className="flex items-center justify-between px-5 py-5">
        <Brand />
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="grid h-8 w-8 place-items-center rounded-full bg-surface text-ink lg:hidden"
          aria-label={t("Fermer le menu")}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <MuseumSelector />
      <nav className="min-h-0 flex-1 overflow-y-auto py-2 pl-3 pr-0">
        {sections.map((section) => (
          <div key={t(section.title)} className="mb-2">
            <div className="mb-1 pl-3 pb-1 pt-3 text-[10px] font-semibold tracking-wide text-ink-muted">
              {t(section.title)}
            </div>
            <div className="space-y-1">
              {section.items.map((item) => {
                if ("permission" in item && item.permission && !permissions.includes(item.permission)) {
                  return null;
                }
                if ("soon" in item && item.soon) {
                  return (
                    <div
                      key={item.label}
                      aria-disabled="true"
                      className="ml-3 flex cursor-not-allowed items-center gap-3 rounded-lg py-2.5 pl-3 text-xs font-medium text-ink-muted/55"
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{t(item.label)}</span>
                      <span className="ml-auto mr-3 rounded-full bg-surface px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide">
                        {t("Bientôt")}
                      </span>
                    </div>
                  );
                }
                return (
                  <NavLink
                    key={item.to}
                    to={item.to!}
                    end={"end" in item ? item.end : false}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        "flex min-w-0 items-center gap-3 rounded-lg py-2.5 pl-3 text-xs font-medium transition",
                        isActive
                          ? "mr-0 bg-surface text-ink shadow-sm"
                          : "ml-3 text-ink-soft hover:bg-surface/70 hover:text-ink",
                      )
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t(item.label)}</span>
                    <ChevronRight className="ml-auto mr-3 h-3.5 w-3.5 opacity-0" />
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-surface">
      <div className="relative flex h-[100dvh] w-full overflow-hidden bg-surface">
        <aside className="hidden w-[250px] shrink-0 border-r border-line lg:block">
          {sidebar}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col bg-surface">
          <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-line/60 bg-surface px-3 md:px-5 lg:border-transparent">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-soft text-ink lg:hidden"
                aria-label={t("Ouvrir le menu")}
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="text-sm font-semibold text-ink lg:hidden">TARIKU</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <LanguageToggle />
              <ThemeToggle />
              <UserMenu />
            </div>
          </header>

          <main className="flex-1 overflow-y-auto bg-surface p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:p-7">
            <Outlet />
          </main>
        </div>
      </div>

      {museumId ? <AssistantAIWidget museumId={museumId} /> : null}

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside
            onTouchStart={onDrawerTouchStart}
            onTouchEnd={onDrawerTouchEnd}
            className="absolute inset-0 h-[100dvh] w-full overflow-hidden bg-sidebar"
          >
            {sidebar}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
