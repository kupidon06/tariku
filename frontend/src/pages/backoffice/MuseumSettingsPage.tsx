import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, Save, ShieldCheck } from "lucide-react";
import { Field, Notice, Spinner } from "@/components/ui";
import { useMuseum, useUpdateMuseum } from "@/lib/hooks";
import { COUNTRIES } from "@/lib/countries";
import { useI18n } from "@/lib/i18n";

export function MuseumSettingsPage() {
  const { museumId = "" } = useParams();
  const { data: museum, isLoading, isError, error } = useMuseum(museumId);
  const updateMuseum = useUpdateMuseum(museumId);
  const { t } = useI18n();
  const [form, setForm] = useState({
    name: "",
    legal_name: "",
    short_description: "",
    description: "",
    city: "",
    country: "",
    address: "",
    phone: "",
    email: "",
    website: "",
    default_language: "fr",
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!museum) return;
    setForm({
      name: museum.name,
      legal_name: museum.legal_name,
      short_description: museum.short_description,
      description: museum.description,
      city: museum.city,
      country: museum.country,
      address: museum.address,
      phone: museum.phone,
      email: museum.email,
      website: museum.website,
      default_language: museum.default_language,
    });
  }, [museum]);

  if (isLoading) return <Spinner label={t("Chargement des paramètres…")} />;
  if (isError || !museum) {
    return (
      <Notice title={t("Paramètres indisponibles")}>
        {error instanceof Error ? error.message : t("Impossible de charger ce musée.")}
      </Notice>
    );
  }

  const canAdmin = museum.role === "OWNER" || museum.role === "ADMIN";
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    try {
      await updateMuseum.mutateAsync(form);
      setNotice(t("Les paramètres du musée ont été enregistrés."));
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    }
  };

  return (
    <div className="space-y-6">
      <Link
        to={`/backoffice/museums/${museum.id}`}
        className="inline-flex items-center gap-2 text-xs font-bold text-ink-muted transition hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {t("Vue d'ensemble")}
      </Link>

      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          {t("Administration")} · {museum.role}
        </p>
        <h1 className="display-title mt-2">{t("Paramètres du musée")}</h1>
        <p className="mt-1 text-xs text-ink-muted">
          {t("Modifiez l'identité et les informations pratiques de l'établissement.")}
        </p>
      </div>

      {!canAdmin ? (
        <Notice kind="info" title={t("Lecture seule")}>
          {t("Seuls les administrateurs et le propriétaire peuvent modifier ces informations.")}
        </Notice>
      ) : null}
      {notice ? (
        <Notice kind="success" title={t("Enregistré")}>
          {notice}
        </Notice>
      ) : null}
      {formError ? <Notice title={t("Enregistrement impossible")}>{formError}</Notice> : null}

      <form onSubmit={submit} className="card space-y-6 p-5 md:p-6">
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-ink-muted" />
            <h2 className="text-sm font-black text-ink">{t("Identité")}</h2>
          </div>
          <Field label={t("Nom du musée")} required>
            <input className="input" value={form.name} onChange={set("name")} required disabled={!canAdmin} />
          </Field>
          <Field label={t("Raison sociale")}>
            <input className="input" value={form.legal_name} onChange={set("legal_name")} disabled={!canAdmin} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Ville")}>
              <input className="input" value={form.city} onChange={set("city")} disabled={!canAdmin} />
            </Field>
            <Field label={t("Pays")}>
              <select className="input" value={form.country} onChange={set("country")} disabled={!canAdmin}>
                <option value="">{t("Sélectionner un pays")}</option>
                {COUNTRIES.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("Accroche")}>
            <input
              className="input"
              value={form.short_description}
              onChange={set("short_description")}
              maxLength={300}
              disabled={!canAdmin}
            />
          </Field>
          <Field label={t("Présentation")}>
            <textarea
              className="input min-h-[120px] resize-y"
              value={form.description}
              onChange={set("description")}
              rows={5}
              disabled={!canAdmin}
            />
          </Field>
        </section>

        <section className="space-y-4 border-t border-line pt-6">
          <h2 className="text-sm font-black text-ink">{t("Informations pratiques")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("Adresse")}>
              <input className="input" value={form.address} onChange={set("address")} disabled={!canAdmin} />
            </Field>
            <Field label={t("Téléphone")}>
              <input className="input" value={form.phone} onChange={set("phone")} disabled={!canAdmin} />
            </Field>
            <Field label={t("E-mail de contact")}>
              <input className="input" type="email" value={form.email} onChange={set("email")} disabled={!canAdmin} />
            </Field>
            <Field label={t("Site web")}>
              <input className="input" type="url" value={form.website} onChange={set("website")} disabled={!canAdmin} />
            </Field>
            <Field label={t("Langue par défaut")}>
              <select className="input" value={form.default_language} onChange={set("default_language")} disabled={!canAdmin}>
                <option value="fr">{t("Français")}</option>
                <option value="en">{t("Anglais")}</option>
                <option value="es">{t("Espagnol")}</option>
                <option value="de">{t("Allemand")}</option>
              </select>
            </Field>
          </div>
        </section>

        {canAdmin ? (
          <div className="flex justify-end border-t border-line pt-5">
            <button type="submit" className="btn-primary" disabled={updateMuseum.isPending}>
              {updateMuseum.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {updateMuseum.isPending ? t("Enregistrement…") : t("Enregistrer")}
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
