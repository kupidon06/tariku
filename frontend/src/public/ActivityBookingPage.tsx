import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import { ArrowLeft, CalendarDays, Clock, MapPin, Users } from "lucide-react";
import { Field, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { usePublicBookingInfo } from "@/lib/hooks";
import { formatDateTime, formatMoney } from "./publicUtils";

export function ActivityBookingPage() {
  const { activitySlug = "" } = useParams();
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const navigate = useNavigate();
  const { data: info, isLoading, isError, error } = usePublicBookingInfo(museumSlug);
  const { t, locale } = useI18n();
  const activity = useMemo(
    () => info?.activities.find((item) => item.slug === activitySlug),
    [info, activitySlug],
  );
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [customer, setCustomer] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const session = activity?.sessions.find((row) => row.id === sessionId) ?? null;
  const total = session ? Number(session.price) * quantity : 0;

  useEffect(() => {
    document.title = activity ? `${activity.title} — ${info?.museum.name ?? "TARIKU"}` : "Activité — TARIKU";
  }, [activity, info]);

  const submit = async () => {
    if (!sessionId) {
      setErrorMessage("Choisissez une session.");
      return;
    }
    if (!customer.name.trim() || !customer.email.trim()) {
      setErrorMessage("Renseignez votre nom et votre email.");
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const key =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const result = await api.public.createBooking(
        museumSlug,
        {
          mode: "ACTIVITY",
          session_id: sessionId,
          quantity,
          customer_name: customer.name.trim(),
          customer_email: customer.email.trim(),
          customer_phone: customer.phone,
          language: locale,
        },
        key,
      );
      navigate(
        `${paths.booking(result.booking.reference)}?token=${encodeURIComponent(
          result.access_token,
        )}`,
      );
    } catch (reason) {
      setErrorMessage(reason instanceof Error ? reason.message : t("Inscription impossible"));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement de l'activité…")} />;
  if (isError || !info || !activity) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-2xl">
          <Notice title={t("Activité indisponible")}>
            {error instanceof Error ? error.message : t("Cette activité est introuvable.")}
          </Notice>
          <Link to={paths.home} className="btn-secondary mt-4">
            {t("Retour au musée")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-surface-soft text-ink">
      <div className="mx-auto max-w-4xl px-5 py-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            to={paths.home}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("Retour au musée")}
          </Link>
          <LanguageToggle />
        </div>
        <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            {activity.cover_url ? (
              <img src={activity.cover_url} alt="" className="mb-4 h-56 w-full rounded-2xl object-cover" />
            ) : null}
            <p className="eyebrow">{t(activity.kind)}</p>
            <h1 className="display-title mt-2">{activity.title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">{activity.description}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-[11px] text-ink-muted">
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" /> {activity.duration_minutes} min
              </span>
              {activity.meeting_point ? (
                <span className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> {activity.meeting_point}
                </span>
              ) : null}
              <span className="flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> {activity.max_participants} places
              </span>
            </div>
            {activity.program ? (
              <div className="mt-5 text-sm leading-relaxed text-ink-muted whitespace-pre-line">
                {activity.program}
              </div>
            ) : null}
            {activity.conditions ? (
              <p className="mt-4 text-[11px] text-ink-muted">{activity.conditions}</p>
            ) : null}
          </div>

          <aside className="space-y-4">
            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="h-4 w-4 text-ink-muted" />
                {t("Sessions")}
              </h2>
              <div className="mt-3 space-y-2">
                {activity.sessions.filter((row) => row.status === "SCHEDULED" && row.remaining > 0 && new Date(row.start_at) >= new Date()).length ? (
                  activity.sessions
                    .filter((row) => row.status === "SCHEDULED" && row.remaining > 0 && new Date(row.start_at) >= new Date())
                    .map((row) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => setSessionId(row.id)}
                        className={
                          sessionId === row.id
                            ? "w-full rounded-xl border border-brand bg-brand-soft px-3 py-2 text-left text-xs font-semibold text-ink"
                            : "w-full rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs text-ink-muted transition hover:border-brand hover:text-ink"
                        }
                      >
                        {formatDateTime(row.start_at)}
                        <span className="mt-0.5 block text-[10px] font-normal">
                          {row.remaining} place(s) · {formatMoney(row.price)}
                        </span>
                      </button>
                    ))
                ) : (
                  <p className="text-[11px] text-ink-muted">{t("Aucune session disponible.")}</p>
                )}
              </div>
              <div className="mt-4 grid gap-3">
                <Field label={t("Participants")}>
                  <input
                    type="number"
                    min={1}
                    max={session?.remaining ?? 20}
                    className="input"
                    value={quantity}
                    onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
                  />
                </Field>
                <Field label={t("Nom")} required>
                  <input
                    className="input"
                    value={customer.name}
                    onChange={(event) => setCustomer((c) => ({ ...c, name: event.target.value }))}
                  />
                </Field>
                <Field label={t("Email")} required>
                  <input
                    type="email"
                    className="input"
                    value={customer.email}
                    onChange={(event) => setCustomer((c) => ({ ...c, email: event.target.value }))}
                  />
                </Field>
                <Field label={t("Téléphone")}>
                  <input
                    className="input"
                    value={customer.phone}
                    onChange={(event) => setCustomer((c) => ({ ...c, phone: event.target.value }))}
                  />
                </Field>
              </div>
              {errorMessage ? <Notice title={t("Inscription impossible")}>{errorMessage}</Notice> : null}
              <button
                type="button"
                className="btn-primary mt-4 w-full"
                onClick={() => void submit()}
                disabled={busy || !sessionId}
              >
                {busy ? t("Inscription…") : total > 0 ? t("S'inscrire et payer sur place") : t("S'inscrire gratuitement")}
              </button>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
