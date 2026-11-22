import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ExternalLink, Save } from "lucide-react";
import { Notice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAccessPolicy, useMuseum, useOpeningHours } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { AccessPolicy, OpeningHours } from "@/lib/types";
import { weekdaysFor } from "@/public/publicUtils";

const MODES: { key: keyof AccessPolicy; label: string; hint: string }[] = [
  { key: "free_access_enabled", label: "Accès libre", hint: "Le visiteur peut venir sans réservation." },
  { key: "appointment_enabled", label: "Visite sur rendez-vous", hint: "Le visiteur envoie une demande à valider." },
  { key: "ticketing_enabled", label: "Billetterie", hint: "Vente de billets avec créneaux et quotas." },
  { key: "activities_enabled", label: "Activités & excursions", hint: "Sessions guidées et sorties." },
  { key: "group_requests_enabled", label: "Groupes", hint: "Demandes scolaires, associations, entreprises." },
  { key: "events_enabled", label: "Événements", hint: "Expositions, conférences, ateliers." },
];

export function AccessSettingsPage() {
  const { museumId = "" } = useParams();
  const { data: museum } = useMuseum(museumId);
  const { data: policy, isLoading, refetch } = useAccessPolicy(museumId);
  const { data: hours, isLoading: hoursLoading, refetch: refetchHours } = useOpeningHours(museumId);
  const { t, locale } = useI18n();
  const [form, setForm] = useState<AccessPolicy | null>(null);
  const [rows, setRows] = useState<OpeningHours[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (policy) setForm(policy);
  }, [policy]);
  useEffect(() => {
    if (hours) setRows(hours);
  }, [hours]);

  if (isLoading || hoursLoading) return <Spinner label={t("Chargement des accès…")} />;
  if (!form) return <Notice title={t("Accès indisponibles")}>{t("Configuration introuvable.")}</Notice>;

  const savePolicy = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.booking.updateAccessPolicy(museumId, form);
      await refetch();
      setNotice(t("Les modalités d'accès ont été enregistrées."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  };

  const saveHours = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      for (const row of rows) {
        await api.booking.updateOpeningHours(row.id, {
          opens_at: row.opens_at ? row.opens_at.slice(0, 5) : null,
          closes_at: row.closes_at ? row.closes_at.slice(0, 5) : null,
          is_closed: row.is_closed,
        });
      }
      await refetchHours();
      setNotice(t("Les horaires ont été enregistrés."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Enregistrement des horaires impossible.");
    } finally {
      setBusy(false);
    }
  };

  const weekdays = weekdaysFor(locale);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow">{t("Administration")}</p>
          <h1 className="display-title mt-2">{t("Accès & horaires")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Chaque musée active librement ses modes de visite.")}
          </p>
        </div>
        {museum ? (
          <a href={`/m/${museum.slug}`} target="_blank" rel="noreferrer" className="btn-secondary">
            <ExternalLink className="h-4 w-4" />
            {t("Voir la fiche publique")}
          </a>
        ) : null}
      </div>

      {notice ? <Notice kind="success" title={t("Enregistré")}>{notice}</Notice> : null}
      {error ? <Notice title={t("Action impossible")}>{error}</Notice> : null}

      <section className="card p-5 md:p-6">
        <h2 className="text-sm font-semibold">{t("Modes de visite")}</h2>
        <p className="mt-1 text-[11px] text-ink-muted">
          {t("Un musée peut activer plusieurs modes en même temps.")}
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {MODES.map((mode) => (
            <label
              key={mode.key}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3"
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-black"
                checked={Boolean(form[mode.key])}
                onChange={(event) =>
                  setForm({ ...form, [mode.key]: event.target.checked })
                }
              />
              <span>
                <span className="block text-xs font-semibold">{t(mode.label)}</span>
                <span className="mt-0.5 block text-[10px] leading-relaxed text-ink-muted">
                  {t(mode.hint)}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-xs">
            <span className="field-label">{t("Message public")}</span>
            <textarea
              className="input min-h-20"
              value={form.public_message}
              onChange={(event) => setForm({ ...form, public_message: event.target.value })}
            />
          </label>
          <label className="text-xs">
            <span className="field-label">{t("Réservation à l'avance (jours)")}</span>
            <input
              type="number"
              className="input"
              value={form.max_advance_booking_days}
              onChange={(event) =>
                setForm({ ...form, max_advance_booking_days: Number(event.target.value) || 1 })
              }
            />
          </label>
        </div>
        <button type="button" className="btn-primary mt-4" onClick={() => void savePolicy()} disabled={busy}>
          <Save className="h-4 w-4" />
          {t("Enregistrer les modes")}
        </button>
      </section>

      <section className="card p-5 md:p-6">
        <h2 className="text-sm font-semibold">{t("Horaires habituels")}</h2>
        <p className="mt-1 text-[11px] text-ink-muted">
          {t("Les créneaux de billetterie sont générés à partir de ces horaires.")}
        </p>
        <div className="mt-4 space-y-2">
          {weekdays.map((label, weekday) => {
            const row = rows.find((item) => item.weekday === weekday);
            if (!row) {
              return (
                <div key={label} className="flex items-center justify-between rounded-xl border border-dashed border-line px-3 py-2 text-xs text-ink-muted">
                  <span>{label}</span>
                  <span>{t("Non configuré")}</span>
                </div>
              );
            }
            return (
              <div key={row.id} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                <span className="font-medium">{label}</span>
                <label className="flex items-center gap-1 text-[10px] text-ink-muted">
                  <input
                    type="checkbox"
                    checked={row.is_closed}
                    onChange={(event) =>
                      setRows((current) =>
                        current.map((item) =>
                          item.id === row.id ? { ...item, is_closed: event.target.checked } : item,
                        ),
                      )
                    }
                  />
                  {t("Fermé")}
                </label>
                <input
                  type="time"
                  className="input h-8 w-24 px-2 py-1"
                  value={row.opens_at ? row.opens_at.slice(0, 5) : ""}
                  disabled={row.is_closed}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id ? { ...item, opens_at: event.target.value } : item,
                      ),
                    )
                  }
                />
                <input
                  type="time"
                  className="input h-8 w-24 px-2 py-1"
                  value={row.closes_at ? row.closes_at.slice(0, 5) : ""}
                  disabled={row.is_closed}
                  onChange={(event) =>
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id ? { ...item, closes_at: event.target.value } : item,
                      ),
                    )
                  }
                />
              </div>
            );
          })}
        </div>
        <button type="button" className="btn-secondary mt-4" onClick={() => void saveHours()} disabled={busy}>
          <Save className="h-4 w-4" />
          {t("Enregistrer les horaires")}
        </button>
      </section>
    </div>
  );
}
