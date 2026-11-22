import { Link, useParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Eye,
  FolderOpen,
  MousePointerClick,
  Pencil,
  ScanLine,
  Target,
  Users,
} from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { useArtwork, useArtworkAnalytics } from "@/lib/hooks";
import { getIntlLocale, useI18n } from "@/lib/i18n";

function formatDay(value: string) {
  return new Intl.DateTimeFormat(getIntlLocale(), { day: "2-digit", month: "short" }).format(
    new Date(`${value}T12:00:00`),
  );
}

function formatEventTime(value: string) {
  return new Intl.DateTimeFormat(getIntlLocale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

const EVENT_LABELS: Record<string, string> = {
  SCAN: "Scan AR",
  VIEW: "Fiche ouverte",
  MEDIA: "Média ouvert",
};

const SOURCE_LABELS: Record<string, string> = {
  ar: "Scan AR",
  "ar-detail": "Fiche AR",
  "ar-media": "Média AR",
  public: "Fiche publique",
  admin: "Backoffice",
};

export function ArtworkAnalyticsPage() {
  const { museumId = "", artworkId } = useParams();
  const { data: artwork, isLoading: artworkLoading } = useArtwork(artworkId);
  const { data, isLoading, isError, error } = useArtworkAnalytics(artworkId);
  const { t } = useI18n();

  if (artworkLoading || isLoading) return <Spinner label={t("Calcul des statistiques…")} />;
  if (isError || !data || !artwork) {
    return (
      <Notice title={t("Analytics indisponibles")}>
        {error instanceof Error ? error.message : t("Impossible de charger les statistiques.")}
      </Notice>
    );
  }

  const maxDay = Math.max(
    1,
    ...data.by_day.flatMap((day) => [day.views, day.scans]),
  );
  const hasEvents = data.total_scans + data.total_views + data.total_media_opens > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to={`/backoffice/museums/${museumId}/artworks`}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Toutes les œuvres")}
          </Link>
          <p className="eyebrow mt-4">{t("Analytics")}</p>
          <h1 className="display-title mt-2">{artwork.title}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Scans AR, fiches ouvertes et engagement réels.")}
          </p>
        </div>
        <Link
          to={`/backoffice/museums/${museumId}/artworks/${artwork.id}`}
          className="btn-secondary"
        >
          <Pencil className="h-4 w-4" />
          {t("Modifier l'œuvre")}
        </Link>
      </div>

      {!hasEvents ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-soft px-5 py-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Activity className="h-4 w-4" />
            {t("Aucun événement réel pour le moment")}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
            {t("Les scans sont enregistrés dès qu'une œuvre est reconnue dans l'expérience AR. Ouvrez la fiche depuis le drawer AR pour enregistrer une fiche ouverte.")}
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t("Scans AR"), value: data.total_scans, icon: ScanLine },
          { label: t("Visiteurs uniques"), value: data.unique_visitors, icon: Users },
          { label: t("Fiches ouvertes"), value: data.total_views, icon: Eye },
          { label: t("Score moyen"), value: `${data.average_confidence}%`, icon: Target },
        ].map((stat) => (
          <div key={stat.label} className="card p-4">
            <stat.icon className="mb-3 h-5 w-5 text-ink-muted" />
            <div className="text-xl font-semibold text-ink">{stat.value}</div>
            <div className="mt-0.5 text-[11px] text-ink-muted">{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">{t("Activité des 14 derniers jours")}</h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("Scans AR")} {t("et fiches ouvertes, enregistrés côté serveur.")}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] font-medium text-ink-muted">
              <span className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-sm bg-ink/80" /> {t("Fiches")}
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2.5 w-2.5 rounded-sm bg-emerald-500/80" /> {t("Scans")}
              </span>
            </div>
          </div>

          <div className="mt-8 flex h-52 items-end gap-1.5">
            {data.by_day.map((day) => (
              <div
                key={day.date}
                className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
              >
                <span className="text-[9px] font-semibold text-ink-muted opacity-0 transition group-hover:opacity-100">
                  {t("{{scans}} scan(s) · {{views}} fiche(s)", {
                    scans: day.scans,
                    views: day.views,
                  })}
                </span>
                <div className="flex h-full w-full items-end justify-center gap-0.5">
                  <div
                    className="w-1/2 max-w-3 rounded-t-sm bg-ink/80 transition group-hover:bg-ink"
                    style={{ height: `${Math.max(2, (day.views / maxDay) * 100)}%` }}
                    title={t("{{views}} fiche(s) ouverte(s) le {{date}}", {
                      views: day.views,
                      date: formatDay(day.date),
                    })}
                  />
                  <div
                    className="w-1/2 max-w-3 rounded-t-sm bg-emerald-500/80 transition group-hover:bg-emerald-500"
                    style={{ height: `${Math.max(2, (day.scans / maxDay) * 100)}%` }}
                    title={t("{{scans}} scan(s) le {{date}}", {
                      scans: day.scans,
                      date: formatDay(day.date),
                    })}
                  />
                </div>
                <span className="whitespace-nowrap text-[8.5px] text-ink-muted">
                  {formatDay(day.date)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                {t("Scans sur 30 jours")}
              </p>
              <p className="mt-1 text-lg font-semibold text-ink">{data.scans_30d}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                {t("Moyenne / jour")}
              </p>
              <p className="mt-1 text-lg font-semibold text-ink">{data.average_per_day}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                {t("Taux de reconnaissance exacte")}
              </p>
              <p className="mt-1 text-lg font-semibold text-ink">{data.exact_rate}%</p>
            </div>
          </div>
        </section>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <BarChart3 className="h-4 w-4 text-ink-muted" />
              {t("Qualité & engagement")}
            </h2>
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">{t("Scan → fiche ouverte")}</span>
                <span className="font-semibold text-ink">{data.scan_to_view_rate}%</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">{t("Médias ouverts")}</span>
                <span className="font-semibold text-ink">
                  {data.total_media_opens}
                  <span className="ml-1 text-[10px] font-normal text-ink-muted">
                    ({data.media_30d} {t("sur 30j")})
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">{t("Temps moyen de scan")}</span>
                <span className="font-semibold text-ink">
                  {data.average_scan_ms} ms
                  <span className="ml-1 text-[10px] font-normal text-ink-muted">
                    {t("max")} {data.max_scan_ms} ms
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">{t("Fiches ouvertes")}</span>
                <span className="font-semibold text-ink">{data.total_views}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-muted">{t("Dernier événement")}</span>
                <span className="font-semibold text-ink">
                  {data.last_event_at ? formatEventTime(data.last_event_at) : "—"}
                </span>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <MousePointerClick className="h-4 w-4 text-ink-muted" />
              {t("Sources")}
            </h2>
            {data.sources.length ? (
              <div className="mt-3 space-y-2">
                {data.sources.map((source) => (
                  <div key={source.source} className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted">
                      {t(SOURCE_LABELS[source.source] ?? source.source)}
                    </span>
                    <span className="font-semibold text-ink">{source.count}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-ink-muted">{t("Aucun événement enregistré.")}</p>
            )}
          </section>

          <section className="card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <FolderOpen className="h-4 w-4 text-ink-muted" />
              {t("Derniers événements")}
            </h2>
            {data.recent_events.length ? (
              <div className="mt-3 space-y-2.5">
                {data.recent_events.map((event, index) => (
                  <div
                    key={`${event.created_at}-${index}`}
                    className="flex items-start justify-between gap-3 text-[11px]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {t(EVENT_LABELS[event.event] ?? event.event)}
                      </p>
                      <p className="truncate text-[10px] text-ink-muted">
                        {t(SOURCE_LABELS[event.source] ?? event.source)}
                        {event.visual_score != null
                          ? ` · ${Math.round(event.visual_score * 100)}%`
                          : ""}
                        {event.match_type ? ` · ${event.match_type}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[9px] text-ink-muted">
                      {formatEventTime(event.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-ink-muted">{t("Aucun événement pour l'instant.")}</p>
            )}
          </section>
        </aside>
      </div>

      <div className="rounded-2xl border border-line bg-surface-soft p-4">
        <p className="text-xs font-semibold text-ink">{t("Comment ces chiffres sont calculés")}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
          {t("Chaque reconnaissance AR réussie crée un événement SCAN côté serveur. Quand le drawer est agrandi, un événement VIEW est ajouté ; les médias ouverts créent un événement MEDIA. Les visiteurs uniques sont estimés par session anonyme, sans identité personnelle.")}
        </p>
      </div>
    </div>
  );
}
