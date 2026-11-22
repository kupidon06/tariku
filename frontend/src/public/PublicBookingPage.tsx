import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import { ArrowLeft, CheckCircle2, Clock, CreditCard, XCircle } from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { usePublicBooking } from "@/lib/hooks";
import { formatDateTime, formatMoney, statusLabel } from "./publicUtils";

export function PublicBookingPage() {
  const { reference = "" } = useParams();
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const { data: booking, isLoading, isError, error, refetch } = usePublicBooking(reference, token);
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (booking) document.title = `Réservation ${booking.reference} — TARIKU`;
  }, [booking]);

  const cancel = async () => {
    if (!token) return;
    setBusy(true);
    setCancelError(null);
    try {
      await api.public.cancelBooking(reference, token, "Annulation depuis la page de réservation");
      await refetch();
    } catch (reason) {
      setCancelError(reason instanceof Error ? reason.message : "Annulation impossible.");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement de la réservation…")} />;
  if (isError || !booking) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-xl">
          <Notice title={t("Réservation indisponible")}>
            {error instanceof Error ? error.message : t("Lien invalide ou expiré.")}
          </Notice>
          <Link to={paths.home} className="btn-secondary mt-4">
            {t("Retour au musée")}
          </Link>
        </div>
      </div>
    );
  }

  const tickets = booking.items.flatMap((item) => item.tickets);
  const isCancelled = booking.status === "CANCELLED" || booking.status === "REFUNDED";

  return (
    <div className="min-h-[100dvh] bg-surface-soft text-ink">
      <div className="mx-auto max-w-3xl px-5 py-8">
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

        <div className="card mt-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow">{t("Réservation")}</p>
              <h1 className="display-title mt-2">{booking.reference}</h1>
              <p className="mt-1 text-xs text-ink-muted">
                {booking.customer_name} · {booking.customer_email}
              </p>
            </div>
            <span className="rounded-full border border-line bg-surface-soft px-3 py-1 text-[11px] font-semibold text-ink-muted">
              {statusLabel(booking.status)}
            </span>
          </div>

          <div className="mt-5 grid gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-surface-soft p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{t("Date")}</p>
              <p className="mt-1 font-medium">{booking.slot_label || booking.activity_title || "—"}</p>
            </div>
            <div className="rounded-xl bg-surface-soft p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{t("Montant")}</p>
              <p className="mt-1 font-medium">
                {formatMoney(booking.total, booking.currency)}
                {Number(booking.amount_due) > 0 ? (
                  <span className="ml-2 text-[10px] font-normal text-amber-600">
                    {formatMoney(booking.amount_due, booking.currency)} à régler
                  </span>
                ) : null}
              </p>
            </div>
          </div>

          {booking.amount_due && Number(booking.amount_due) > 0 && !isCancelled ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-700 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
              <p className="flex items-center gap-2 font-semibold">
                <CreditCard className="h-4 w-4" />
                {t("Paiement en attente")}
              </p>
              <p className="mt-1 leading-relaxed">
                {t("Le règlement se fait sur place ou par virement. Aucun paiement en ligne n'a été simulé. La réservation sera confirmée par le musée après réception.")}
              </p>
            </div>
          ) : null}

          {booking.status === "CONFIRMED" ? (
            <div className="mt-4 rounded-xl border border-green-200 bg-green-50 p-3 text-[11px] text-green-700 dark:border-green-500/20 dark:bg-green-500/10 dark:text-green-300">
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                {t("Réservation confirmée")}
              </p>
            </div>
          ) : null}

          <div className="mt-6">
            <h2 className="text-sm font-semibold">{t("Billets")}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {tickets.map((ticket) => (
                <div key={ticket.id} className="rounded-xl border border-line p-3 text-center">
                  <img src={ticket.qr_svg} alt={`QR ${ticket.code}`} className="mx-auto h-32 w-32" />
                  <p className="mt-2 break-all text-[10px] font-medium">{ticket.code}</p>
                  <p className="text-[10px] text-ink-muted">
                    {ticket.ticket_type_name ?? "Billet"} · {statusLabel(ticket.status)}
                  </p>
                  {ticket.slot_label ? (
                    <p className="mt-1 flex items-center justify-center gap-1 text-[10px] text-ink-muted">
                      <Clock className="h-3 w-3" /> {ticket.slot_label}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {cancelError ? <Notice title={t("Annulation impossible")}>{cancelError}</Notice> : null}

          {!isCancelled ? (
            <button
              type="button"
              onClick={() => void cancel()}
              disabled={busy || !token}
              className="mt-6 inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-500/20 dark:hover:bg-red-500/10"
            >
              <XCircle className="h-4 w-4" />
              {busy ? t("Annulation…") : t("Annuler la réservation")}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
