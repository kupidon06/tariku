import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Landmark,
  Layers,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Notice } from "@/components/ui";
import { useCreateMuseum, useMuseums } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { COUNTRIES } from "@/lib/countries";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

const STEPS = [
  { label: "Identité", icon: Building2 },
  { label: "Localisation", icon: MapPin },
  { label: "Présentation", icon: Sparkles },
  { label: "Confirmation", icon: CheckCircle2 },
];

const EMPTY = {
  name: "",
  legal_name: "",
  country: "FR",
  city: "",
  address: "",
  phone: "",
  email: "",
  website: "",
  short_description: "",
  description: "",
  default_language: "fr",
};

export function MuseumCreatePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { refreshUser, logout } = useAuth();
  const { data: museums } = useMuseums();
  const createMuseum = useCreateMuseum();
  const hasMuseum = Boolean(museums?.length);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ ...EMPTY });
  const [error, setError] = useState<string | null>(null);

  const update =
    (field: keyof typeof EMPTY) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((current) => ({ ...current, [field]: event.target.value }));

  const stepErrors = useMemo(
    () => [
      !form.name.trim() ? t("Le nom du musée est requis.") : "",
      !form.country || !form.city.trim() || !form.address.trim() || !form.phone.trim()
        ? t("Pays, ville, adresse et téléphone requis.")
        : "",
      "",
      "",
    ],
    [form],
  );
  const currentError = stepErrors[step];
  const canContinue = !currentError;
  const selectedCountry = COUNTRIES.find((country) => country.code === form.country);

  const submit = async () => {
    setError(null);
    try {
      const museum = await createMuseum.mutateAsync({
        name: form.name.trim(),
        legal_name: form.legal_name.trim(),
        country: form.country,
        city: form.city.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        website: form.website.trim(),
        short_description: form.short_description.trim(),
        description: form.description.trim(),
        default_language: form.default_language,
      });
      await refreshUser();
      navigate(`/backoffice/museums/${museum.id}`, {
        replace: true,
        state: { created: true },
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création du musée impossible."));
    }
  };

  return (
    <div className="min-h-[100dvh] bg-surface-soft">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 lg:py-6">
        <Brand />
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <button
            type="button"
            onClick={() => {
              if (hasMuseum) {
                navigate("/backoffice");
                return;
              }
              logout();
              navigate("/login", { replace: true });
            }}
            className="text-[11px] font-semibold text-ink-muted transition hover:text-ink"
          >
            {hasMuseum ? t("Retour au backoffice") : t("Quitter")}
          </button>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-8 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:pb-12">
        <aside className="hidden lg:block">
          <div className="sticky top-10 space-y-4">
            <div className="overflow-hidden rounded-3xl bg-[#1a1916] p-6 text-white">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-[#1C1B17]">
                <Landmark className="h-5 w-5" />
              </div>
              <p className="mt-5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/70">
                <span className="h-px w-6 bg-white/35" />
                {t("Étape 1 · Musée")}
              </p>
              <h2 className="mt-3 font-display text-[2rem] font-semibold leading-[1.05] tracking-tight">
                {t("Enregistrez")}
                <br />
                {t("votre musée.")}
              </h2>
              <p className="mt-3 text-[13px] leading-relaxed text-white/55">
                {t("L'établissement est la racine de tout : collections, œuvres, médias et reconnaissance visuelle.")}
              </p>
              <div className="mt-6 space-y-3 border-t border-white/10 pt-5 text-[11px] text-white/60">
                {[
                  t("Bâtiment principal créé automatiquement"),
                  t("Rez-de-chaussée prêt pour les salles"),
                  t("Accès propriétaire immédiat"),
                ].map((item) => (
                  <div key={item} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/65" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <ValueProp
              icon={<ShieldCheck className="h-4 w-4" />}
              title={t("Espace isolé")}
              body={t("Les données du musée restent séparées des autres établissements.")}
            />
            <ValueProp
              icon={<Layers className="h-4 w-4" />}
              title={t("Prêt à structurer")}
              body={t("La structure initiale vous permet d'enchaîner sur les collections.")}
            />
          </div>
        </aside>

        <main className="mx-auto w-full max-w-xl lg:max-w-none">
          <div className="rounded-3xl border border-line/70 bg-surface p-5 shadow-card md:p-8">
            <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
                  {t("Étape {{step}} sur {{total}}", { step: step + 1, total: STEPS.length })}
                </p>
                <h1 className="display-title mt-2">{t("Créer votre musée")}</h1>
                <p className="mt-2 max-w-lg text-xs leading-relaxed text-ink-muted">
                  {t("Renseignez les informations de l'établissement. Vous pourrez les modifier ensuite dans les paramètres.")}
                </p>
              </div>
            </header>

            <Stepper current={step} onGo={(index) => index < step && setStep(index)} />

            {error ? (
              <div className="mt-5">
                <Notice title={t("Création impossible")}>{error}</Notice>
              </div>
            ) : null}

            <div className="mt-6">
              {step === 0 ? (
                <StepBody
                  icon={<Building2 className="h-4 w-4" />}
                  title={t("Identité du musée")}
                  hint={t("Le nom affiché sera utilisé dans le backoffice et sur le futur site public.")}
                >
                  <label className="block">
                    <span className="field-label">{t("Nom du musée *")}</span>
                    <input
                      className="input"
                      value={form.name}
                      onChange={update("name")}
                      placeholder={t("Ex. Musée des Arts et des Civilisations")}
                      maxLength={200}
                      autoFocus
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("Raison sociale")}</span>
                    <input
                      className="input"
                      value={form.legal_name}
                      onChange={update("legal_name")}
                      placeholder={t("Nom administratif ou juridique")}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("E-mail de contact")}</span>
                    <input
                      className="input"
                      type="email"
                      value={form.email}
                      onChange={update("email")}
                      placeholder="contact@musee.fr"
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("Site web")}</span>
                    <input
                      className="input"
                      type="url"
                      value={form.website}
                      onChange={update("website")}
                      placeholder="https://…"
                    />
                  </label>
                </StepBody>
              ) : null}

              {step === 1 ? (
                <StepBody
                  icon={<MapPin className="h-4 w-4" />}
                  title={t("Localisation")}
                  hint={t("Ces informations serviront à présenter le musée et son adresse.")}
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className="field-label">{t("Pays *")}</span>
                      <select className="input" value={form.country} onChange={update("country")}>
                        <option value="">{t("Sélectionner un pays")}</option>
                        {COUNTRIES.map((country) => (
                          <option key={country.code} value={country.code}>
                            {country.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="field-label">{t("Ville *")}</span>
                      <input
                        className="input"
                        value={form.city}
                        onChange={update("city")}
                        placeholder={t("Ville")}
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="field-label">{t("Adresse *")}</span>
                    <input
                      className="input"
                      value={form.address}
                      onChange={update("address")}
                      placeholder={t("Numéro, rue, quartier…")}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("Téléphone *")}</span>
                    <input
                      className="input"
                      type="tel"
                      value={form.phone}
                      onChange={update("phone")}
                      placeholder="+33 1 23 45 67 89"
                    />
                  </label>
                  <p className="rounded-xl border border-line bg-surface-soft px-3.5 py-2.5 text-[11px] leading-relaxed text-ink-muted">
                    {t("La position GPS et la carte seront ajoutées à une prochaine étape.")}
                  </p>
                </StepBody>
              ) : null}

              {step === 2 ? (
                <StepBody
                  icon={<Sparkles className="h-4 w-4" />}
                  title={t("Présentation")}
                  hint={t("Une accroche courte et une présentation donnent du contexte dès la création.")}
                >
                  <label className="block">
                    <span className="field-label">{t("Accroche")}</span>
                    <input
                      className="input"
                      value={form.short_description}
                      onChange={update("short_description")}
                      maxLength={300}
                      placeholder={t("Une phrase qui présente le musée.")}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("Présentation")}</span>
                    <textarea
                      className="input min-h-[150px] resize-y"
                      value={form.description}
                      onChange={update("description")}
                      rows={6}
                      placeholder={t("Histoire, missions, spécificités des collections…")}
                    />
                  </label>
                  <label className="block">
                    <span className="field-label">{t("Langue par défaut")}</span>
                    <select className="input" value={form.default_language} onChange={update("default_language")}>
                      <option value="fr">{t("Français")}</option>
                      <option value="en">{t("Anglais")}</option>
                      <option value="es">{t("Espagnol")}</option>
                      <option value="de">{t("Allemand")}</option>
                    </select>
                  </label>
                </StepBody>
              ) : null}

              {step === 3 ? (
                <StepBody
                  icon={<CheckCircle2 className="h-4 w-4" />}
                  title={t("Confirmer la création")}
                  hint={t("Vérifiez les informations avant d'ouvrir le backoffice du musée.")}
                >
                  <div className="overflow-hidden rounded-2xl border border-line">
                    <SummaryRow label={t("Nom du musée")} value={form.name || "—"} />
                    <SummaryRow label={t("Raison sociale")} value={form.legal_name || "—"} />
                    <SummaryRow
                      label={t("Adresse")}
                      value={[form.address, form.city, selectedCountry?.name].filter(Boolean).join(", ") || "—"}
                    />
                    <SummaryRow label={t("Téléphone")} value={form.phone || "—"} />
                    <SummaryRow label={t("E-mail")} value={form.email || "—"} />
                    <SummaryRow label={t("Langue")} value={form.default_language.toUpperCase()} />
                    <SummaryRow label={t("Statut initial")} value={t("Actif")} last />
                  </div>
                  <p className="text-[11px] leading-relaxed text-ink-muted">
                    {t("La création ajoute automatiquement un bâtiment « Bâtiment principal », un étage « Rez-de-chaussée » et votre rôle propriétaire.")}
                  </p>
                </StepBody>
              ) : null}
            </div>

            <div className="mt-7 flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
              {step > 0 ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setStep((current) => Math.max(0, current - 1))}
                >
                  <ArrowLeft className="h-4 w-4" />
                  {t("Retour")}
                </button>
              ) : (
                <span />
              )}

              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setStep((current) => Math.min(STEPS.length - 1, current + 1))}
                  disabled={!canContinue}
                  title={currentError || undefined}
                >
                  {t("Suivant")}
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void submit()}
                  disabled={createMuseum.isPending || !canContinue}
                >
                  {createMuseum.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  {createMuseum.isPending ? t("Création…") : t("Créer le musée")}
                </button>
              )}
            </div>

            {currentError ? (
              <p className="mt-3 text-right text-[11px] font-medium text-ink-muted">
                {currentError}
              </p>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}

function Stepper({ current, onGo }: { current: number; onGo: (index: number) => void }) {
  const { t } = useI18n();
  return (
    <ol className="flex items-center gap-1.5">
      {STEPS.map((step, index) => {
        const done = index < current;
        const active = index === current;
        const Icon = step.icon;
        return (
          <li key={t(step.label)} className="flex flex-1 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onGo(index)}
              disabled={!done}
              className={cn(
                "flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1.5 transition sm:px-2",
                done && "cursor-pointer hover:bg-surface-soft",
                !done && "cursor-default",
              )}
            >
              <span
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xs font-bold transition",
                  done && "bg-brand text-brand-ink",
                  active && "bg-ink text-surface-soft",
                  !done && !active && "bg-surface-muted text-ink-muted",
                )}
              >
                {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
              </span>
              <span
                className={cn(
                  "hidden truncate text-[11px] font-semibold sm:block",
                  active ? "text-ink" : "text-ink-muted",
                )}
              >
                {t(step.label)}
              </span>
            </button>
            {index < STEPS.length - 1 ? (
              <span
                className={cn(
                  "h-1 flex-1 rounded-full transition",
                  index < current ? "bg-brand" : "bg-surface-muted",
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function StepBody({
  icon,
  title,
  hint,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-bold text-ink">
          <span className="text-brand-deeper dark:text-brand-light">{icon}</span>
          {title}
        </div>
        {hint ? <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

function SummaryRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-4 px-3.5 py-2.5 text-xs",
        !last && "border-b border-line",
      )}
    >
      <span className="shrink-0 text-ink-muted">{label}</span>
      <span className="min-w-0 truncate text-right font-semibold text-ink">{value}</span>
    </div>
  );
}

function ValueProp({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line/70 bg-surface p-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-ink">
        {icon}
      </span>
      <div>
        <p className="text-xs font-bold text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{body}</p>
      </div>
    </div>
  );
}
