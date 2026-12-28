import { useEffect } from "react";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Link } from "react-router-dom";
import { PublicHomeLink, usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import DOMPurify from "dompurify";
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Clock,
  Globe2,
  Mail,
  MapPin,
  Phone,
  Ticket,
  Users,
} from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { usePublicBookingInfo } from "@/lib/hooks";
import type { Activity } from "@/lib/types";
import { formatDate, formatMoney, formatTime, weekdaysFor } from "./publicUtils";

function modeChips(info: ReturnType<typeof usePublicBookingInfo>["data"]) {
  if (!info) return [];
  const p = info.access_policy;
  return [
    p.free_access_enabled && "Accès libre",
    p.appointment_enabled && "Sur rendez-vous",
    p.ticketing_enabled && "Billetterie",
    p.activities_enabled && "Activités",
    p.group_requests_enabled && "Groupes",
    p.events_enabled && "Événements",
  ].filter(Boolean) as string[];
}

function nextSession(activity: Activity) {
  return activity.sessions.find((session) => new Date(session.start_at) >= new Date());
}

export function PublicMuseumPage() {
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const { data: info, isLoading, isError, error } = usePublicBookingInfo(museumSlug);
  const { t, locale } = useI18n();
  const weekdays = weekdaysFor(locale);

  useEffect(() => {
    if (info) document.title = `${info.museum.name} — TARIKU`;
  }, [info]);

  if (isLoading) return <Spinner label={t("Ouverture du musée…")} />;
  if (isError || !info) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-2xl">
          <Notice title={t("Musée indisponible")}>
            {error instanceof Error ? error.message : t("Ce musée est introuvable.")}
          </Notice>
        </div>
      </div>
    );
  }

  const museum = info.museum;
  const policy = info.access_policy;
  const hoursByDay = new Map(info.opening_hours.map((row) => [row.weekday, row]));
  const chips = modeChips(info);

  return (
    <div className="min-h-[100dvh] bg-surface-soft text-ink">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <PublicHomeLink className="text-sm font-semibold tracking-tight">
            TARIKU
          </PublicHomeLink>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Link to={paths.ar} className="btn-secondary">
              <Camera className="h-4 w-4" />
              {t("Reconnaissance AR")}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8">
        <section className="overflow-hidden rounded-3xl border border-line bg-surface">
          {museum.banner_url ? (
            <img src={museum.banner_url} alt="" className="h-56 w-full object-cover" />
          ) : (
            <div className="h-32 bg-gradient-to-r from-surface-soft to-surface-muted" />
          )}
          <div className="p-6 md:p-8">
            <p className="eyebrow">{museum.city || t("Musée")}</p>
            <h1 className="display-title mt-2 text-3xl md:text-4xl">{museum.name}</h1>
            {museum.short_description ? (
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-muted">
                {museum.short_description}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-line bg-surface-soft px-3 py-1 text-[11px] font-semibold text-ink-muted"
                >
                  {t(chip)}
                </span>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              {policy.ticketing_enabled ? (
                <Link to={paths.tickets} className="btn-primary">
                  <Ticket className="h-4 w-4" />
                  {t("Réserver un billet")}
                </Link>
              ) : null}
              {policy.appointment_enabled ? (
                <Link to={paths.visit} className="btn-secondary">
                  <CalendarDays className="h-4 w-4" />
                  {t("Demander une visite")}
                </Link>
              ) : null}
              {policy.group_requests_enabled ? (
                <Link to={`${paths.visit}?type=group`} className="btn-secondary">
                  <Users className="h-4 w-4" />
                  {t("Visite de groupe")}
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {policy.public_message ? (
          <div className="rounded-2xl border border-line bg-surface p-4 text-sm leading-relaxed text-ink-muted">
            {policy.public_message}
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            {museum.description ? (
              <section className="card p-6">
                <h2 className="text-sm font-semibold">{t("À propos")}</h2>
                <div
                  className="prose-museum mt-3 text-sm leading-relaxed text-ink-muted"
                  dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(museum.description) }}
                />
              </section>
            ) : null}

            {info.ticket_types.length > 0 && policy.ticketing_enabled ? (
              <section className="card p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold">{t("Tarifs")}</h2>
                    <p className="mt-1 text-[11px] text-ink-muted">
                      {t("Billets disponibles à la réservation.")}
                    </p>
                  </div>
                  <Ticket className="h-5 w-5 text-ink-muted" />
                </div>
                <div className="mt-4 divide-y divide-line">
                  {info.ticket_types.map((ticket) => (
                    <div key={ticket.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <p className="font-medium">{ticket.name}</p>
                        {ticket.description ? (
                          <p className="text-[11px] text-ink-muted">{ticket.description}</p>
                        ) : null}
                      </div>
                      <span className="font-semibold">
                        {formatMoney(ticket.base_price, ticket.currency)}
                      </span>
                    </div>
                  ))}
                </div>
                <Link to={paths.tickets} className="btn-primary mt-4">
                  {t("Choisir un créneau")}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </section>
            ) : null}

            {info.activities.length > 0 && (policy.activities_enabled || policy.events_enabled) ? (
              <section className="space-y-3">
                <div>
                  <h2 className="text-sm font-semibold">{t("Activités & événements")}</h2>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {t("Excursions, visites guidées et rendez-vous culturels.")}
                  </p>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  {info.activities.map((activity) => {
                    const session = nextSession(activity);
                    return (
                      <article key={activity.id} className="card overflow-hidden">
                        {activity.cover_url ? (
                          <img src={activity.cover_url} alt="" className="h-36 w-full object-cover" />
                        ) : (
                          <div className="h-24 bg-surface-muted" />
                        )}
                        <div className="p-4">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                            {t(activity.kind)}
                          </p>
                          <h3 className="mt-1 text-sm font-semibold">{activity.title}</h3>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-muted">
                            {activity.description}
                          </p>
                          {session ? (
                            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-muted">
                              <Clock className="h-3.5 w-3.5" />
                              {formatDate(session.start_at)} · {formatTime(session.start_at)}
                            </p>
                          ) : (
                            <p className="mt-3 text-[11px] text-ink-muted">{t("Aucune session à venir.")}</p>
                          )}
                          <Link
                            to={paths.activities(activity.slug)}
                            className="btn-secondary mt-3 w-full"
                          >
                            {t("Voir les sessions")}
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </div>

          <aside className="space-y-4">
            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-ink-muted" />
                {t("Horaires")}
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {weekdays.map((label, weekday) => {
                  const row = hoursByDay.get(weekday);
                  return (
                    <div key={label} className="flex items-center justify-between gap-3">
                      <span className="text-ink-muted">{label}</span>
                      <span className="font-medium">
                        {!row || row.is_closed
                          ? t("Fermé")
                          : `${formatTime(row.opens_at)}–${formatTime(row.closes_at)}`}
                      </span>
                    </div>
                  );
                })}
              </div>
              {info.special_opening_hours.length ? (
                <div className="mt-4 border-t border-line pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                    {t("Horaires exceptionnels")}
                  </p>
                  {info.special_opening_hours.map((row) => (
                    <p key={row.id} className="mt-1 text-[11px] text-ink-muted">
                      {formatDate(row.date)} :{" "}
                      {row.is_closed
                        ? t("Fermé")
                        : `${formatTime(row.opens_at)}–${formatTime(row.closes_at)}`}
                    </p>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <MapPin className="h-4 w-4 text-ink-muted" />
                {t("Informations pratiques")}
              </h2>
              <div className="mt-3 space-y-2 text-[11px] text-ink-muted">
                {museum.address ? <p>{museum.address}</p> : null}
                {museum.phone ? (
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5" /> {museum.phone}
                  </p>
                ) : null}
                {museum.email ? (
                  <p className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5" /> {museum.email}
                  </p>
                ) : null}
                {museum.website ? (
                  <a
                    href={museum.website}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 underline"
                  >
                    <Globe2 className="h-3.5 w-3.5" /> {t("Site officiel")}
                  </a>
                ) : null}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
