import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  LockKeyhole,
  UserRound,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import loginImage from "../../assets/img/login.jpg";
import { Notice } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { LanguageToggle } from "@/components/LanguageToggle";

function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="min-h-[100dvh] bg-surface lg:grid lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-[#14120e] lg:block">
        <img
          src={loginImage}
          alt="Bas-relief antique d'un temple égyptien"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b08] via-[#0c0b08]/35 to-[#0c0b08]/10" />
        <div className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/55 to-transparent" />
        <div className="relative flex h-full min-h-[100dvh] flex-col justify-between p-10 xl:p-14">
          <Brand inverse />
          <div className="max-w-lg">
            <p className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.24em] text-white/70">
              <span className="h-px w-8 bg-white/35" />
              TARIKU
            </p>
            <h2 className="mt-5 font-display text-[2.6rem] font-semibold leading-[1.02] tracking-tight text-white xl:text-[3rem]">
              {t("Chaque objet")}
              <br />
              {t("porte une histoire.")}
            </h2>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-white/65">
              {t("Le backoffice qui rassemble les musées, leurs collections et les récits qui les accompagnent.")}
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-white/15 pt-5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
            <span>{t("Backoffice musée")}</span>
            <span className="inline-flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5 text-white/60" />
              {t("Accès privé")}
            </span>
          </div>
        </div>
      </aside>

      <main className="flex min-h-[100dvh] flex-col bg-surface">
        <div className="relative h-40 shrink-0 overflow-hidden lg:hidden">
          <img
            src={loginImage}
            alt="Bas-relief antique d'un temple égyptien"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b08] via-[#0c0b08]/25 to-transparent" />
          <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/70">TARIKU</p>
              <p className="mt-1 font-display text-xl font-semibold leading-tight text-white">
                Chaque objet porte une histoire.
              </p>
            </div>
            <Brand inverse compact />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
          <div className="w-full max-w-[390px]">
            <div className="mb-4 flex justify-end">
              <LanguageToggle />
            </div>
            <div className="mb-8">
              <p className="eyebrow">{t("Accès privé")}</p>
              <h1 className="mt-3 text-[2.05rem] font-semibold leading-tight tracking-tight text-ink">
                {title}
              </h1>
              <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">{subtitle}</p>
            </div>

            {children}

            <div className="mt-8 border-t border-line pt-5">{footer}</div>
          </div>
        </div>

        <p className="pb-6 text-center text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">
          TARIKU · {t("Accès réservé aux équipes du musée")}
        </p>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { authenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();

  const nextParam = new URLSearchParams(location.search).get("next");
  const destination = nextParam && nextParam.startsWith("/") ? nextParam : null;

  useEffect(() => {
    document.title = `${t("Connexion")} — TARIKU`;
  }, [t]);

  if (authenticated) return <Navigate to={destination || "/backoffice"} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(destination || from || "/backoffice", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Connexion impossible."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={t("Connexion")}
      subtitle={t("Entrez vos identifiants pour retrouver vos musées et poursuivre leur configuration.")}
      footer={
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-ink-muted">{t("Pas encore de compte ?")}</span>
          <Link to="/register" className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4">
            {t("Créer un compte")}
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-5">
          <Notice title={t("Identifiants refusés")}>{error}</Notice>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-5">
        <label className="block">
          <span className="field-label">{t("Identifiant")}</span>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              className="input h-12 pl-11 text-[15px]"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              placeholder={t("Votre identifiant")}
              required
              autoFocus
            />
          </div>
        </label>

        <label className="block">
          <span className="field-label">{t("Mot de passe")}</span>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              className="input h-12 pl-11 pr-12 text-[15px]"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              placeholder={t("Votre mot de passe")}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? t("Masquer le mot de passe") : t("Afficher le mot de passe")}
              className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <button type="submit" className="btn-primary h-12 w-full text-[13px]" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          {busy ? t("Connexion…") : t("Se connecter")}
        </button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { authenticated, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const nextParam = params.get("next");
  const destination = nextParam && nextParam.startsWith("/") ? nextParam : null;
  const [form, setForm] = useState({
    username: "",
    email: params.get("email") ?? "",
    display_name: "",
    password: "",
    password_confirm: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();

  if (authenticated) return <Navigate to={destination || "/backoffice"} replace />;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register(form);
      navigate(destination || "/backoffice", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Création du compte impossible."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={t("Créer un compte")}
      subtitle={t("Un compte suffit pour enregistrer votre premier musée et ouvrir son backoffice.")}
      footer={
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-ink-muted">{t("Vous avez déjà un compte ?")}</span>
          <Link to="/login" className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4">
            {t("Se connecter")}
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-5">
          <Notice title={t("Création impossible")}>{error}</Notice>
        </div>
      ) : null}

      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="field-label">{t("Identifiant")} *</span>
            <input
              className="input h-11"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              autoComplete="username"
              required
              autoFocus
            />
          </label>
          <label className="block">
            <span className="field-label">{t("Nom affiché")}</span>
            <input
              className="input h-11"
              value={form.display_name}
              onChange={(event) => setForm({ ...form, display_name: event.target.value })}
              autoComplete="name"
            />
          </label>
        </div>

        <label className="block">
          <span className="field-label">{t("Adresse e-mail")} *</span>
          <input
            className="input h-11"
            type="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            autoComplete="email"
            required
          />
        </label>

        <label className="block">
          <span className="field-label">{t("Mot de passe")} *</span>
          <div className="relative">
            <input
              className="input h-11 pr-12"
              type={showPassword ? "text" : "password"}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? t("Masquer le mot de passe") : t("Afficher le mot de passe")}
              className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-muted transition hover:bg-surface-muted hover:text-ink"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <label className="block">
          <span className="field-label">{t("Confirmer le mot de passe")} *</span>
          <input
            className="input h-11"
            type="password"
            value={form.password_confirm}
            onChange={(event) => setForm({ ...form, password_confirm: event.target.value })}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>

        <button type="submit" className="btn-primary h-12 w-full text-[13px]" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
          {busy ? t("Création…") : t("Créer mon compte")}
        </button>
      </form>
    </AuthShell>
  );
}
