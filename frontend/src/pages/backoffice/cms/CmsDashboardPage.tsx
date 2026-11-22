import { Link, useParams } from "react-router-dom";
import {
  Blocks,
  Eye,
  FileText,
  Globe2,
  Image as ImageIcon,
  LayoutTemplate,
  Pencil,
  Plus,
} from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { useCmsDashboard, useCmsSiteForMuseum } from "@/lib/cms-hooks";
import { useI18n } from "@/lib/i18n";
import type { CMSPageStatus } from "@/lib/cms-types";

const STATUS_CLASS: Record<CMSPageStatus, string> = {
  DRAFT: "bg-surface-muted text-ink-muted",
  REVIEW: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  PUBLISHED: "bg-green-500/10 text-green-700 dark:text-green-400",
  SCHEDULED: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  ARCHIVED: "bg-surface-muted text-ink-muted",
};

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function CmsDashboardPage() {
  const { museumId = "" } = useParams();
  const { t, statusLabel, intlLocale } = useI18n();
  const { data: site, isLoading: siteLoading } = useCmsSiteForMuseum(museumId);
  const { data, isLoading, isError, error } = useCmsDashboard(site?.id);

  if (siteLoading || isLoading) return <Spinner label={t("Ouverture du site CMS…")} />;
  if (!site) {
    return (
      <Notice title={t("Site CMS indisponible")}>
        {t("Aucun site CMS n'est encore configuré pour ce musée. Recréez le musée ou contactez un administrateur.")}
      </Notice>
    );
  }
  if (isError || !data) {
    return (
      <Notice title={t("CMS indisponible")}>
        {error instanceof Error ? error.message : t("Impossible de charger le site CMS.")}
      </Notice>
    );
  }

  const counts = data.counts;
  const cards = [
    { label: t("Pages"), value: counts.pages, icon: FileText },
    { label: t("Publiées"), value: counts.published, icon: Eye },
    { label: t("Brouillons"), value: counts.drafts, icon: Pencil },
    { label: t("Médias"), value: counts.assets, icon: ImageIcon },
    { label: t("Blocs"), value: counts.blocks, icon: Blocks },
    { label: t("Templates"), value: counts.templates, icon: LayoutTemplate },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2">
            <Globe2 className="h-3.5 w-3.5" />
            {t("Site web")}
          </p>
          <h1 className="display-title mt-2">{site.name}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {site.slug} · {site.status === "ACTIVE" ? t("En ligne") : site.status}
          </p>
        </div>
        <Link
          to={`/backoffice/museums/${museumId}/cms/pages?create=1`}
          className="btn-primary"
        >
          <Plus className="h-4 w-4" />
          {t("Créer une page")}
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => (
          <div key={card.label} className="card p-4">
            <card.icon className="mb-3 h-5 w-5 text-ink-muted" />
            <div className="text-xl font-semibold text-ink">{card.value}</div>
            <div className="mt-0.5 text-[11px] text-ink-muted">{card.label}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card p-5 md:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">{t("Dernières pages")}</h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("Les pages les plus récemment modifiées.")}
              </p>
            </div>
            <Link
              to={`/backoffice/museums/${museumId}/cms/pages`}
              className="text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              {t("Tout voir")}
            </Link>
          </div>
          {data.recent_pages.length ? (
            <div className="mt-4 divide-y divide-line">
              {data.recent_pages.map((page) => (
                <div
                  key={page.id}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">
                      {page.title}
                    </p>
                    <p className="truncate text-[10px] text-ink-muted">
                      {page.route_path || page.path} · {formatDate(page.updated_at, intlLocale)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-1 text-[9px] font-semibold ${STATUS_CLASS[page.status]}`}
                  >
                    {statusLabel(page.status)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-xl border border-dashed border-line bg-surface-soft p-5 text-center">
              <p className="text-xs font-semibold text-ink">{t("Aucune page CMS")}</p>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("Créez votre première page pour construire le site du musée.")}
              </p>
              <Link
                to={`/backoffice/museums/${museumId}/cms/pages?create=1`}
                className="btn-primary mt-4"
              >
                <Plus className="h-4 w-4" />
                {t("Créer une page")}
              </Link>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink">{t("État du site")}</h2>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t("URL publique")}</span>
                <a
                  href={site.public_url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="max-w-[190px] truncate font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
                  title={site.public_url ?? undefined}
                >
                  {site.public_url ?? `${site.slug}.localhost`}
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t("En revue")}</span>
                <span className="font-semibold text-ink">{counts.review}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">{t("Programmées")}</span>
                <span className="font-semibold text-ink">{counts.scheduled}</span>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="text-sm font-semibold text-ink">{t("Dernières publications")}</h2>
            {data.recent_publications.length ? (
              <div className="mt-3 space-y-2">
                {data.recent_publications.map((publication) => (
                  <div key={publication.id} className="text-[11px]">
                    <p className="font-semibold text-ink">
                      {publication.page_title}
                    </p>
                    <p className="text-ink-muted">
                      {publication.action} · {formatDate(publication.created_at, intlLocale)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-ink-muted">
                {t("Aucune publication pour le moment.")}
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
