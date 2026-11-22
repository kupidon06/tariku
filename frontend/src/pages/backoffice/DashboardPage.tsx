import { Link, useParams } from "react-router-dom";
import {
  CalendarDays,
  ClipboardList,
  Euro,
  Ticket,
  Users,
} from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { useBookingDashboard, useMuseum } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { formatDateTime, formatMoney } from "@/public/publicUtils";

export function DashboardPage() {
  const { museumId = "" } = useParams();
  const { data: museum, isLoading, isError, error } = useMuseum(museumId);
  const { data: metrics, isLoading: metricsLoading } = useBookingDashboard(museumId);
  const { t } = useI18n();

  if (isLoading) return <Spinner label={t("Ouverture du tableau de bord…")} />;
  if (isError || !museum) {
    return (
      <Notice title={t("Tableau de bord indisponible")}>
        {error instanceof Error ? error.message : t("Impossible de charger ce musée.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{t("Tableau de bord")}</p>
          <h1 className="display-title mt-2">{museum.name}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Activité des visites, réservations et entrées.")}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/backoffice/museums/${museumId}/visit-requests`} className="btn-secondary">
            <ClipboardList className="h-4 w-4" />
            {t("Demandes")}
          </Link>
          <Link to={`/backoffice/museums/${museumId}/bookings`} className="btn-primary">
            <Ticket className="h-4 w-4" />
            {t("Réservations")}
          </Link>
        </div>
      </header>

      {metricsLoading ? (
        <Spinner label={t("Calcul des indicateurs…")} />
      ) : metrics ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: t("Réservations aujourd'hui"), value: metrics.bookings_today, icon: CalendarDays },
              { label: t("Visiteurs attendus"), value: metrics.visitors_expected_today, icon: Users },
              { label: t("Demandes en attente"), value: metrics.pending_requests, icon: ClipboardList },
              { label: t("Billets vendus"), value: metrics.tickets_sold, icon: Ticket },
              { label: t("Revenus"), value: formatMoney(metrics.revenue), icon: Euro },
            ].map((stat) => (
              <div key={stat.label} className="card p-4">
                <stat.icon className="mb-3 h-5 w-5 text-ink-muted" />
                <div className="text-xl font-semibold text-ink">{stat.value}</div>
                <div className="mt-0.5 text-[11px] text-ink-muted">{stat.label}</div>
              </div>
            ))}
          </div>

          <section className="card p-5 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">{t("Prochaines activités")}</h2>
                <p className="mt-1 text-[11px] text-ink-muted">
                  {t("Sessions à venir et remplissage.")}
                </p>
              </div>
              <Link to={`/backoffice/museums/${museumId}/activities`} className="text-[11px] font-semibold underline">
                {t("Gérer")}
              </Link>
            </div>
            {metrics.upcoming_activities.length ? (
              <div className="mt-4 divide-y divide-line">
                {metrics.upcoming_activities.map((session) => (
                  <div key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-medium">{session.activity_title}</p>
                      <p className="text-[10px] text-ink-muted">{formatDateTime(session.start_at)}</p>
                    </div>
                    <span className="rounded-full bg-surface-muted px-2.5 py-1 text-[10px] text-ink-muted">
                      {session.remaining}/{session.capacity} {t("places")}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-[11px] text-ink-muted">{t("Aucune session à venir.")}</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
