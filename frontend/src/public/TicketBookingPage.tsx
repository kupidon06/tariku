import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import { ArrowLeft, CalendarDays, CreditCard, Ticket } from "lucide-react";
import { Field, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useAvailability, usePublicBookingInfo } from "@/lib/hooks";
import { formatDate, formatMoney, formatTime } from "./publicUtils";

function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function TicketBookingPage() {
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const navigate = useNavigate();
  const { data: info, isLoading, isError, error } = usePublicBookingInfo(museumSlug);
  const { t, locale } = useI18n();
  const [date, setDate] = useState(tomorrow());
  const [slotId, setSlotId] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customer, setCustomer] = useState({
    name: "",
    email: "",
    phone: "",
  });
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { data: slots, isLoading: slotsLoading } = useAvailability(museumSlug, date);

  useEffect(() => {
    if (info) document.title = `Billetterie — ${info.museum.name}`;
  }, [info]);

  const ticketTypes = useMemo(
    () => (info?.ticket_types ?? []).filter((ticket) => ticket.is_active),
    [info],
  );
  const total = useMemo(
    () =>
      ticketTypes.reduce(
        (sum, ticket) => sum + Number(ticket.base_price) * (quantities[ticket.id] ?? 0),
        0,
      ),
    [ticketTypes, quantities],
  );
  const totalTickets = useMemo(
    () => Object.values(quantities).reduce((sum, value) => sum + value, 0),
    [quantities],
  );

  const setCustomerField =
    (key: keyof typeof customer) =>
    (event: React.ChangeEvent<HTMLInputElement>) =>
      setCustomer((current) => ({ ...current, [key]: event.target.value }));

  const changeQuantity = (id: string, delta: number) => {
    setQuantities((current) => {
      const next = Math.max(0, Math.min(20, (current[id] ?? 0) + delta));
      return { ...current, [id]: next };
    });
  };

  const submit = async () => {
    if (!slotId) {
      setErrorMessage("Choisissez un créneau.");
      return;
    }
    if (!totalTickets) {
      setErrorMessage("Ajoutez au moins un billet.");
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
          mode: "TICKET",
          slot_id: slotId,
          items: ticketTypes
            .filter((ticket) => (quantities[ticket.id] ?? 0) > 0)
            .map((ticket) => ({
              ticket_type_id: ticket.id,
              quantity: quantities[ticket.id],
            })),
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
      setErrorMessage(reason instanceof Error ? reason.message : t("Réservation impossible"));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement de la billetterie…")} />;
  if (isError || !info) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-2xl">
          <Notice title={t("Billetterie indisponible")}>
            {error instanceof Error ? error.message : t("Ce musée est introuvable.")}
          </Notice>
        </div>
      </div>
    );
  }
  if (!info.access_policy.ticketing_enabled) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-2xl">
          <Notice title={t("Billetterie indisponible")}>
            {t("La billetterie n'est pas activée pour ce musée.")}
          </Notice>
          <Link to={paths.home} className="btn-secondary mt-4">
            {t("Retour à la fiche du musée")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-surface-soft text-ink">
      <div className="mx-auto max-w-5xl px-5 py-8">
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
        <div className="mt-5">
          <p className="eyebrow">{t("Billetterie")}</p>
          <h1 className="display-title mt-2">{info.museum.name}</h1>
          <p className="mt-2 text-xs text-ink-muted">
            {t("Choisissez une date, un créneau et vos billets.")}
          </p>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-4">
            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <CalendarDays className="h-4 w-4 text-ink-muted" />
                {t("1. Date et créneau")}
              </h2>
              <Field label={t("Date de visite")}>
                <input
                  type="date"
                  className="input mt-2"
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    setSlotId(null);
                  }}
                />
              </Field>
              <div className="mt-4">
                {slotsLoading ? (
                  <p className="text-[11px] text-ink-muted">{t("Chargement des créneaux…")}</p>
                ) : slots?.length ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {slots.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setSlotId(slot.id)}
                        disabled={slot.remaining <= 0}
                        className={
                          slotId === slot.id
                            ? "rounded-xl border border-brand bg-brand-soft px-3 py-2 text-xs font-semibold text-ink"
                            : "rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-muted transition hover:border-brand hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                        }
                      >
                        {formatTime(slot.start_time)}–{formatTime(slot.end_time)}
                        <span className="mt-0.5 block text-[9px] font-normal">
                          {slot.remaining} place(s)
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-ink-muted">
                    {t("Aucun créneau pour cette date. Choisissez une autre date.")}
                  </p>
                )}
              </div>
            </section>

            <section className="card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Ticket className="h-4 w-4 text-ink-muted" />
                {t("2. Billets")}
              </h2>
              <div className="mt-3 divide-y divide-line">
                {ticketTypes.map((ticket) => (
                  <div key={ticket.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-medium">{ticket.name}</p>
                      <p className="text-[11px] text-ink-muted">
                        {formatMoney(ticket.base_price, ticket.currency)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="grid h-8 w-8 place-items-center rounded-lg border border-line"
                        onClick={() => changeQuantity(ticket.id, -1)}
                      >
                        −
                      </button>
                      <span className="w-6 text-center text-sm font-semibold">
                        {quantities[ticket.id] ?? 0}
                      </span>
                      <button
                        type="button"
                        className="grid h-8 w-8 place-items-center rounded-lg border border-line"
                        onClick={() => changeQuantity(ticket.id, 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card p-5">
              <h2 className="text-sm font-semibold">{t("3. Coordonnées")}</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Field label={t("Nom")} required>
                  <input className="input" value={customer.name} onChange={setCustomerField("name")} />
                </Field>
                <Field label={t("Email")} required>
                  <input type="email" className="input" value={customer.email} onChange={setCustomerField("email")} />
                </Field>
                <Field label={t("Téléphone")}>
                  <input className="input" value={customer.phone} onChange={setCustomerField("phone")} />
                </Field>
              </div>
            </section>
          </div>

          <aside className="space-y-4">
            <section className="card p-5">
              <h2 className="text-sm font-semibold">{t("Récapitulatif")}</h2>
              <p className="mt-2 text-[11px] text-ink-muted">
                {formatDate(date)}
                {slotId
                  ? ` · ${slots?.find((slot) => slot.id === slotId)?.start_time.slice(0, 5) ?? ""}`
                  : ""}
              </p>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-ink-muted">{totalTickets} {t("billet(s)")}</span>
                <span className="font-semibold">
                  {formatMoney(total, info.ticket_types[0]?.currency ?? "EUR")}
                </span>
              </div>
              {errorMessage ? (
                <div className="mt-3">
                  <Notice title={t("Réservation impossible")}>{errorMessage}</Notice>
                </div>
              ) : null}
              <button
                type="button"
                className="btn-primary mt-4 w-full"
                onClick={() => void submit()}
                disabled={busy || !slotId || totalTickets === 0}
              >
                <CreditCard className="h-4 w-4" />
                {busy ? t("Réservation…") : total > 0 ? t("Réserver et payer sur place") : t("Réserver gratuitement")}
              </button>
              <p className="mt-2 text-center text-[10px] leading-relaxed text-ink-muted">
                {t("Aucun paiement en ligne n'est simulé. Le règlement se fait sur place ou par virement selon les instructions du musée.")}
              </p>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
