import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { usePublicMuseumPaths, usePublicMuseumSlug } from "./PublicMuseumContext";
import { ArrowLeft, CalendarDays, Send, Users } from "lucide-react";
import { Field, Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";
import { usePublicBookingInfo } from "@/lib/hooks";
import { formatDate } from "./publicUtils";

export function VisitRequestPage() {
  const museumSlug = usePublicMuseumSlug();
  const paths = usePublicMuseumPaths();
  const [searchParams] = useSearchParams();
  const defaultKind = searchParams.get("type") === "group" ? "GROUP" : "APPOINTMENT";
  const { data: info, isLoading, isError, error } = usePublicBookingInfo(museumSlug);
  const { t, locale } = useI18n();
  const [kind, setKind] = useState(defaultKind);
  const [form, setForm] = useState({
    organization: "",
    contact_name: "",
    email: "",
    phone: "",
    participants_count: "2",
    chaperones_count: "0",
    preferred_date: "",
    preferred_start_time: "10:00",
    preferred_end_time: "11:00",
    alternative_date: "",
    age_range: "",
    objective: "",
    special_needs: "",
    message: "",
  });
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ reference: string; message: string } | null>(null);

  useEffect(() => {
    if (info) document.title = `Demande de visite — ${info.museum.name}`;
  }, [info]);

  const modeEnabled = useMemo(() => {
    if (!info) return false;
    return kind === "APPOINTMENT"
      ? info.access_policy.appointment_enabled
      : info.access_policy.group_requests_enabled;
  }, [info, kind]);

  const set =
    (key: keyof typeof form) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async () => {
    if (!form.contact_name.trim() || !form.email.trim() || !form.preferred_date) {
      setErrorMessage("Renseignez votre nom, votre email et une date souhaitée.");
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const payload: Record<string, unknown> = {
        kind,
        organization: form.organization,
        contact_name: form.contact_name.trim(),
        email: form.email.trim(),
        phone: form.phone,
        participants_count: Number(form.participants_count) || 1,
        chaperones_count: Number(form.chaperones_count) || 0,
        preferred_date: form.preferred_date,
        preferred_start_time: form.preferred_start_time || null,
        preferred_end_time: form.preferred_end_time || null,
        age_range: form.age_range,
        objective: form.objective,
        special_needs: form.special_needs,
        message: form.message,
        language: locale,
      };
      if (form.alternative_date) {
        payload.date_options = [
          {
            date: form.alternative_date,
            start_time: form.preferred_start_time || null,
            end_time: form.preferred_end_time || null,
            priority: 0,
          },
        ];
      }
      const result = await api.public.createVisitRequest(museumSlug, payload);
      setSuccess({ reference: result.reference, message: result.message });
    } catch (reason) {
      setErrorMessage(reason instanceof Error ? reason.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner label={t("Chargement du musée…")} />;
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

  if (!info.access_policy.appointment_enabled && !info.access_policy.group_requests_enabled) {
    return (
      <div className="min-h-[100dvh] bg-surface-soft p-6">
        <div className="mx-auto max-w-2xl">
          <Notice title={t("Demande indisponible")}>
            {t("Ce musée ne reçoit pas de demandes de visite pour le moment.")}
          </Notice>
          <Link to={paths.home} className="btn-secondary mt-4">
            {t("Retour à la fiche du musée")}
          </Link>
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-surface-soft p-6">
        <div className="w-full max-w-xl">
          <Notice kind="success" title={t("Demande envoyée")} persistent>
            {t("Votre demande")} <strong>{success.reference}</strong>{" "}
            {t("a bien été enregistrée. Elle n'est pas encore une réservation confirmée : le musée doit la traiter.")}
          </Notice>
          <p className="mt-3 text-xs leading-relaxed text-ink-muted">{success.message}</p>
          <Link to={paths.home} className="btn-primary mt-5">
            {t("Retour à la fiche du musée")}
          </Link>
        </div>
      </div>
    );
  }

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
        <div className="mt-5">
          <p className="eyebrow">{t("Demande de visite")}</p>
          <h1 className="display-title mt-2">{info.museum.name}</h1>
          <p className="mt-2 text-xs text-ink-muted">
            {t("Envoyez une demande au musée. Une demande n'est pas une réservation confirmée.")}
          </p>
        </div>

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            className={kind === "APPOINTMENT" ? "btn-primary" : "btn-secondary"}
            onClick={() => setKind("APPOINTMENT")}
            disabled={!info.access_policy.appointment_enabled}
          >
            <CalendarDays className="h-4 w-4" />
            {t("Rendez-vous")}
          </button>
          <button
            type="button"
            className={kind === "GROUP" ? "btn-primary" : "btn-secondary"}
            onClick={() => setKind("GROUP")}
            disabled={!info.access_policy.group_requests_enabled}
          >
            <Users className="h-4 w-4" />
            {t("Groupe")}
          </button>
        </div>

        {!modeEnabled ? (
          <div className="mt-5">
            <Notice title={t("Mode indisponible")}>{t("Ce mode de visite n'est pas activé.")}</Notice>
          </div>
        ) : null}

        <div className="card mt-6 space-y-4 p-5 md:p-6">
          {kind !== "APPOINTMENT" ? (
            <Field label={t("Organisation")}>
              <input className="input" value={form.organization} onChange={set("organization")} />
            </Field>
          ) : null}
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t("Nom du contact")} required>
              <input className="input" value={form.contact_name} onChange={set("contact_name")} />
            </Field>
            <Field label={t("Email")} required>
              <input type="email" className="input" value={form.email} onChange={set("email")} />
            </Field>
            <Field label={t("Téléphone")}>
              <input className="input" value={form.phone} onChange={set("phone")} />
            </Field>
            <Field label={t("Date souhaitée")} required>
              <input type="date" className="input" value={form.preferred_date} onChange={set("preferred_date")} />
            </Field>
            <Field label={t("Heure de début")}>
              <input type="time" className="input" value={form.preferred_start_time} onChange={set("preferred_start_time")} />
            </Field>
            <Field label={t("Heure de fin")}>
              <input type="time" className="input" value={form.preferred_end_time} onChange={set("preferred_end_time")} />
            </Field>
            <Field label={t("Date alternative")}>
              <input type="date" className="input" value={form.alternative_date} onChange={set("alternative_date")} />
            </Field>
            <Field label={t("Participants")} required>
              <input
                type="number"
                min={1}
                className="input"
                value={form.participants_count}
                onChange={set("participants_count")}
              />
            </Field>
            <Field label={t("Accompagnateurs")}>
              <input
                type="number"
                min={0}
                className="input"
                value={form.chaperones_count}
                onChange={set("chaperones_count")}
              />
            </Field>
            <Field label={t("Tranche d'âge")}>
              <input className="input" value={form.age_range} onChange={set("age_range")} />
            </Field>
          </div>
          <Field label={t("Objectif de la visite")}>
            <input className="input" value={form.objective} onChange={set("objective")} />
          </Field>
          <Field label={t("Besoins particuliers")}>
            <textarea className="input min-h-20" value={form.special_needs} onChange={set("special_needs")} />
          </Field>
          <Field label={t("Message")}>
            <textarea className="input min-h-24" value={form.message} onChange={set("message")} />
          </Field>
          {errorMessage ? <Notice title={t("Envoi impossible")}>{errorMessage}</Notice> : null}
          <button type="button" className="btn-primary w-full" onClick={() => void submit()} disabled={busy || !modeEnabled}>
            <Send className="h-4 w-4" />
            {busy ? t("Envoi…") : t("Envoyer la demande")}
          </button>
          {form.preferred_date ? (
            <p className="text-center text-[10px] text-ink-muted">
              {t("Date souhaitée")} : {formatDate(form.preferred_date)}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
