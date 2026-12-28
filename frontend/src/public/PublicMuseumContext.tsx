import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

interface PublicMuseumValue {
  slug: string;
  basePath: string;
}

const PublicMuseumContext = createContext<PublicMuseumValue>({
  slug: "",
  basePath: "",
});

function isMuseumSubdomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host || host === "localhost" || host === "127.0.0.1") return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  return host.includes(".");
}

export function PublicMuseumProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { t } = useI18n();
  const routeMatch = location.pathname.match(/^\/m\/([^/]+)/);
  const routeSlug = routeMatch ? decodeURIComponent(routeMatch[1]) : "";
  const isSubdomain = !routeSlug && isMuseumSubdomainHost(window.location.hostname);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["cms-public-context", window.location.host],
    queryFn: () => api.cms.publicContext(),
    enabled: isSubdomain,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const slug = routeSlug || data?.slug || "";
  const basePath = routeSlug ? `/m/${routeSlug}` : "";

  if (isSubdomain && isLoading) {
    return <Spinner label={t("Identification du musée…")} />;
  }
  if (isSubdomain && isError) {
    return (
      <div className="grid min-h-screen place-items-center bg-surface-soft p-6">
        <div className="w-full max-w-md">
          <Notice title={t("Musée introuvable")}>
            {error instanceof Error
              ? error.message
              : t("Le sous-domaine ne correspond à aucun musée actif.")}
          </Notice>
        </div>
      </div>
    );
  }

  return (
    <PublicMuseumContext.Provider value={{ slug, basePath }}>
      {children}
    </PublicMuseumContext.Provider>
  );
}

export function PublicMuseumLayout() {
  return (
    <PublicMuseumProvider>
      <Outlet />
    </PublicMuseumProvider>
  );
}

export function usePublicMuseum(): PublicMuseumValue {
  return useContext(PublicMuseumContext);
}

export function usePublicMuseumSlug(): string {
  return useContext(PublicMuseumContext).slug;
}

export function usePublicMuseumPaths() {
  const { basePath } = usePublicMuseum();
  return useMemo(
    () => ({
      home: basePath || "/",
      museum: basePath || "/museum",
      ar: `${basePath}/ar`,
      scan: `${basePath}/scan`,
      visit: `${basePath}/visit`,
      tickets: `${basePath}/tickets`,
      activities: (activitySlug: string) =>
        `${basePath}/activities/${activitySlug}`,
      booking: (reference: string) =>
        `${basePath}/bookings/${reference}`,
    }),
    [basePath],
  );
}

/**
 * Lien « Retour au musée » : sur le domaine principal, revient à la landing
 * page narrative (rechargement complet de `/`) au lieu de tomber dans le
 * routeur React qui redirigerait vers le backoffice. En mode legacy
 * `/m/<slug>`, reste une navigation interne React.
 */
export function PublicHomeLink({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const { home } = usePublicMuseumPaths();
  if (home === "/") {
    return (
      <a href="/" className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={home} className={className}>
      {children}
    </Link>
  );
}
