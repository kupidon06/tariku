import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, CheckCircle2, Landmark, Loader2, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/Brand";
import { LanguageToggle } from "@/components/LanguageToggle";
import { Field, Notice, Spinner } from "@/components/ui";
import { useAcceptInvitation, usePublicInvitation } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { storeUser, tokens } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function InvitationAcceptPage() {
  const { t, intlLocale } = useI18n();
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { user, authenticated, logout } = useAuth();
  const invitationQuery = usePublicInvitation(token);
  const acceptMutation = useAcceptInvitation(token);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<{ museumId: string } | null>(null);

  const invitation = invitationQuery.data;
  const emailMatches = useMemo(
    () => Boolean(user?.email && invitation?.email && user.email.toLowerCase() === invitation.email.toLowerCase()),
    [user?.email, invitation?.email],
  );
  const loginHref = `/login?next=${encodeURIComponent(`/invite/${token}`)}`;

  const accept = async (payload: { password?: string; display_name?: string } = {}) => {
    setError(null);
    try {
      const result = await acceptMutation.mutateAsync(payload);
      if (result.access && result.refresh) {
        tokens.set(result.access, result.refresh);
        storeUser(result.user);
        window.location.href = `/backoffice/museums/${result.museum_id}`;
        return;
      }
      setAccepted({ museumId: result.museum_id });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Impossible d'accepter l'invitation."));
    }
  };

  const submitRegistration = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError(t("Le mot de passe doit contenir au moins 8 caractères."));
      return;
    }
    if (password !== passwordConfirm) {
      setError(t("Les mots de passe ne correspondent pas."));
      return;
    }
    await accept({ password, display_name: displayName.trim() });
  };

  if (invitationQuery.isLoading) return <Spinner label={t("Vérification de l'invitation…")} />;

  if (invitationQuery.isError || !invitation) {
    return (
      <InvitationShell>
        <div className="space-y-4">
          <Notice title={t("Invitation introuvable")}>
            {t("Ce lien est invalide, expiré ou a déjà été utilisé.")}
          </Notice>
          <Link to="/login" className="btn-primary w-full text-center">
            {t("Retour à la connexion")}
          </Link>
        </div>
      </InvitationShell>
    );
  }

  if (!invitation.valid || invitation.status !== "PENDING") {
    return (
      <InvitationShell>
        <div className="space-y-4">
          <Notice
            kind={invitation.status === "ACCEPTED" ? "success" : "error"}
            title={
              invitation.status === "ACCEPTED"
                ? t("Invitation déjà acceptée")
                : invitation.status === "EXPIRED"
                  ? t("Invitation expirée")
                  : invitation.status === "REVOKED"
                    ? t("Invitation révoquée")
                    : t("Invitation invalide")
            }
          >
            {invitation.status === "ACCEPTED"
              ? t("Votre accès a déjà été activé. Connectez-vous pour retrouver le musée.")
              : t("Demandez une nouvelle invitation à l'administrateur du musée.")}
          </Notice>
          <Link to={loginHref} className="btn-primary w-full text-center">
            {t("Se connecter")}
          </Link>
        </div>
      </InvitationShell>
    );
  }

  if (accepted) {
    return (
      <InvitationShell>
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
          <h2 className="text-lg font-semibold text-ink">{t("Invitation acceptée")}</h2>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t("Vous êtes maintenant membre de")} <strong>{invitation.museum_name}</strong> {t("avec le rôle")}{" "}
            <strong>{invitation.role_label}</strong>.
          </p>
          <Link
            to={`/backoffice/museums/${accepted.museumId}`}
            className="btn-primary w-full text-center"
          >
            {t("Ouvrir le musée")}
          </Link>
        </div>
      </InvitationShell>
    );
  }

  if (authenticated && emailMatches) {
    return (
      <InvitationShell>
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface-soft p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{t("Invitation")}</p>
            <p className="mt-1 text-sm font-semibold text-ink">{invitation.museum_name}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {t("Rôle : {{role}} · {{email}}", { role: invitation.role_label || "", email: invitation.email })}
            </p>
            <p className="mt-1 text-[10px] text-ink-muted">
              {t("Expire le {{date}}", { date: formatDate(invitation.expires_at, intlLocale) })}
            </p>
          </div>
          {error ? (
            <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>
              {error}
            </Notice>
          ) : null}
          <button
            type="button"
            className="btn-primary h-12 w-full"
            disabled={acceptMutation.isPending}
            onClick={() => void accept()}
          >
            {acceptMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {t("Accepter l'invitation")}
          </button>
        </div>
      </InvitationShell>
    );
  }

  if (authenticated && !emailMatches) {
    return (
      <InvitationShell>
        <div className="space-y-4">
          <Notice title={t("Mauvais compte")}>
            {t("Cette invitation est destinée à")} <strong>{invitation.email}</strong>. {t("Vous êtes connecté avec")}{" "}
            <strong>{user?.email}</strong>.
          </Notice>
          <button
            type="button"
            className="btn-secondary w-full"
            onClick={() => {
              logout();
              window.location.reload();
            }}
          >
            {t("Changer de compte")}
          </button>
        </div>
      </InvitationShell>
    );
  }

  if (invitation.existing_user) {
    return (
      <InvitationShell>
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface-soft p-4">
            <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{t("Invitation")}</p>
            <p className="mt-1 text-sm font-semibold text-ink">{invitation.museum_name}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {t("Rôle : {{role}} · {{email}}", { role: invitation.role_label || "", email: invitation.email })}
            </p>
          </div>
          <Notice kind="info" title={t("Compte existant")}>
            {t("Un compte existe déjà avec cette adresse. Connectez-vous pour accepter l'invitation.")}
          </Notice>
          <Link to={loginHref} className="btn-primary h-12 w-full text-center">
            {t("Se connecter")}
          </Link>
        </div>
      </InvitationShell>
    );
  }

  return (
    <InvitationShell>
      <div className="space-y-5">
        <div className="rounded-2xl border border-line bg-surface-soft p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{t("Invitation")}</p>
          <p className="mt-1 text-sm font-semibold text-ink">{invitation.museum_name}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {t("Rôle : {{role}} · {{email}}", { role: invitation.role_label || "", email: invitation.email })}
          </p>
          <p className="mt-1 text-[10px] text-ink-muted">
            {t("Expire le {{date}}", { date: formatDate(invitation.expires_at, intlLocale) })}
          </p>
        </div>

        {error ? (
          <Notice title={t("Inscription impossible")} onDismiss={() => setError(null)}>
            {error}
          </Notice>
        ) : null}

        <form onSubmit={submitRegistration} className="space-y-4">
          <Field label={t("Nom affiché")}>
            <input
              className="input h-11"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder={t("Votre nom")}
              autoComplete="name"
            />
          </Field>
          <Field label={t("Email")}>
            <input className="input h-11 bg-surface-muted" value={invitation.email} readOnly />
          </Field>
          <Field label={t("Mot de passe")} required>
            <div className="relative">
              <LockKeyhole className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                className="input h-11 pl-10"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
          </Field>
          <Field label={t("Confirmer le mot de passe")} required>
            <input
              className="input h-11"
              type="password"
              value={passwordConfirm}
              onChange={(event) => setPasswordConfirm(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <button
            type="submit"
            className="btn-primary h-12 w-full"
            disabled={acceptMutation.isPending}
          >
            {acceptMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
            {t("Créer mon compte et accepter")}
          </button>
        </form>
        <p className="text-center text-[10px] text-ink-muted">
          {t("Vous avez déjà un compte ?")}{" "}
          <Link to={loginHref} className="font-semibold text-ink underline">
            {t("Se connecter")}
          </Link>
        </p>
      </div>
    </InvitationShell>
  );
}

function InvitationShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-surface-soft px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Brand />
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t("Invitation sécurisée")}
            </span>
            <LanguageToggle />
          </div>
        </div>
        <div className={cn("card p-6 md:p-8")}>
          <div className="mb-5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
            <Landmark className="h-4 w-4" />
            {t("Rejoindre un musée")}
          </div>
          {children}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-[10px] text-ink-muted">
          <Mail className="h-3 w-3" />
          TARIKU · {t("Invitation nominative")}
        </p>
      </div>
    </div>
  );
}
