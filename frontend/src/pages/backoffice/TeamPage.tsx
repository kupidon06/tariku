import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Check,
  Copy,
  Crown,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  XCircle,
} from "lucide-react";
import { Field, Modal, Notice, Spinner } from "@/components/ui";
import {
  useInviteMuseumMember,
  useMuseum,
  useMuseumInvitations,
  useMuseumMembers,
  useMuseumRoles,
  useRemoveMuseumMember,
  useResendMuseumInvitation,
  useRevokeMuseumInvitation,
  useUpdateMuseumMember,
  useUpdateMuseumRolePermissions,
} from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import type { MuseumInvitation, MuseumMember, MuseumRole, MuseumRoleSummary } from "@/lib/types";
import { assignableRoles, canManageMember as canManageMemberHelper, roleLabel } from "@/lib/rbac";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  ACCEPTED: "Acceptée",
  EXPIRED: "Expirée",
  REVOKED: "Révoquée",
};

const STATUS_CLASSES: Record<string, string> = {
  PENDING: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  ACCEPTED: "bg-green-500/10 text-green-700 dark:text-green-400",
  EXPIRED: "bg-surface-muted text-ink-muted",
  REVOKED: "bg-red-500/10 text-red-600 dark:text-red-400",
};

function formatDate(value: string | null | undefined, locale: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function TeamPage() {
  const { t, intlLocale } = useI18n();
  const { museumId = "" } = useParams();
  const { user } = useAuth();
  const { data: museum, isLoading: museumLoading } = useMuseum(museumId);
  const membersQuery = useMuseumMembers(museumId);
  const rolesQuery = useMuseumRoles(museumId);
  const canView = museum?.permissions?.includes("members.view") ?? false;
  const canInvite = museum?.permissions?.includes("members.invite") ?? false;
  const canRemove = museum?.permissions?.includes("members.remove") ?? false;
  const canManageRoles = museum?.permissions?.includes("members.manage_roles") ?? false;
  const invitationsQuery = useMuseumInvitations(museumId, canInvite);
  const inviteMutation = useInviteMuseumMember(museumId);
  const updateMember = useUpdateMuseumMember(museumId);
  const removeMember = useRemoveMuseumMember(museumId);
  const resendInvitation = useResendMuseumInvitation(museumId);
  const revokeInvitation = useRevokeMuseumInvitation(museumId);
  const updateRolePermissions = useUpdateMuseumRolePermissions(museumId);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<MuseumRole | "">("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MuseumMember | null>(null);
  const [roleTarget, setRoleTarget] = useState<MuseumRoleSummary | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState(false);

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];
  const roles = rolesQuery.data;
  const myRole = museum?.role;
  const options = useMemo(() => assignableRoles(myRole), [myRole]);

  const openInvite = () => {
    setEmail("");
    setInviteRole(options[0] ?? "");
    setInviteOpen(true);
    setError(null);
  };

  const submitInvite = async () => {
    if (!email.trim() || !inviteRole) return;
    setError(null);
    try {
      const invitation = await inviteMutation.mutateAsync({
        email: email.trim(),
        role: inviteRole,
      });
      setInviteOpen(false);
      setNotice(
        invitation.email_sent === false
          ? t("Invitation créée, mais l'email n'a pas pu être envoyé. Utilisez « Renvoyer ».")
          : t("Invitation envoyée à {{email}}.", { email: invitation.email }),
      );
      if (invitation.accept_url) {
        setNotice((current) =>
          `${current ?? ""} ${t("Lien de test : {{url}}", { url: invitation.accept_url ?? "" })}`,
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Invitation impossible."));
    }
  };

  const changeRole = async (member: MuseumMember, role: string) => {
    setError(null);
    try {
      await updateMember.mutateAsync({ memberId: member.id, role });
      setNotice(t("Rôle mis à jour : {{role}}.", { role: t(roleLabel(role)) }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Modification impossible."));
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setError(null);
    try {
      await removeMember.mutateAsync(removeTarget.id);
      setRemoveTarget(null);
      setNotice(t("Le collaborateur a été retiré."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Retrait impossible."));
    }
  };

  const resend = async (invitation: MuseumInvitation) => {
    setError(null);
    try {
      const updated = await resendInvitation.mutateAsync(invitation.id);
      setNotice(
        updated.email_sent === false
          ? t("Invitation renouvelée, email non envoyé.")
          : t("Invitation renvoyée à {{email}}.", { email: updated.email }),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Renvoi impossible."));
    }
  };

  const revoke = async (invitation: MuseumInvitation) => {
    setError(null);
    try {
      await revokeInvitation.mutateAsync(invitation.id);
      setNotice(t("Invitation révoquée."));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Révocation impossible."));
    }
  };

  const openRole = (role: MuseumRoleSummary) => {
    setRoleTarget(role);
    setPermissionDraft(new Set(role.permissions));
    setError(null);
  };

  const togglePermission = (code: string) => {
    setPermissionDraft((current) => {
      const next = new Set(current);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const saveRole = async () => {
    if (!roleTarget) return;
    setError(null);
    try {
      await updateRolePermissions.mutateAsync({
        role: roleTarget.code,
        permissions: [...permissionDraft],
      });
      setRoleTarget(null);
      setNotice(t("Permissions du rôle « {{role}} » enregistrées.", { role: roleTarget.label }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Enregistrement impossible."));
    }
  };

  const canManageMember = (member: MuseumMember) =>
    canManageMemberHelper({
      member,
      currentUserId: user?.id,
      currentRole: myRole,
      canManageRoles,
    });

  const copyAcceptUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError(t("Copie impossible. Sélectionnez le lien manuellement."));
    }
  };

  if (museumLoading || membersQuery.isLoading) {
    return <Spinner label={t("Chargement de l'équipe…")} />;
  }

  if (!museum || !canView) {
    return (
      <Notice title={t("Accès à l'équipe")}>
        {t("Votre rôle dans ce musée ne permet pas de consulter l'équipe.")}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="eyebrow">{t("Administration")}</p>
          <h1 className="display-title mt-2">{t("Équipe")}</h1>
          <p className="mt-1 text-xs text-ink-muted">
            {members.length} {t("collaborateur(s)")} · {museum.name} · {t("Votre rôle :")}{" "}
            {roleLabel(myRole)}
          </p>
        </div>
        {canInvite ? (
          <button type="button" className="btn-primary" onClick={openInvite}>
            <Plus className="h-4 w-4" />
            {t("Inviter un collaborateur")}
          </button>
        ) : null}
      </div>

      {notice ? (
        <Notice kind="success" title={t("Équipe")} onDismiss={() => setNotice(null)}>
          <span className="break-all">{notice}</span>
        </Notice>
      ) : null}
      {error ? (
        <Notice title={t("Action impossible")} onDismiss={() => setError(null)}>
          {error}
        </Notice>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="hidden grid-cols-[minmax(0,1fr)_210px_130px_120px_110px] gap-4 border-b border-line px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted lg:grid">
          <span>{t("Collaborateur")}</span>
          <span>{t("Rôle")}</span>
          <span>{t("Statut")}</span>
          <span>{t("Ajouté le")}</span>
          <span className="text-right">{t("Actions")}</span>
        </div>
        <div className="divide-y divide-line">
          {members.map((member) => {
            const manageable = canManageMember(member);
            return (
              <div
                key={member.id}
                className="grid gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_210px_130px_120px_110px] lg:items-center"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-muted text-ink-muted">
                    {member.is_owner ? (
                      <Crown className="h-4 w-4 text-amber-600" />
                    ) : (
                      <UserRound className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-ink">
                        {member.user_name}
                      </p>
                      {member.is_owner ? (
                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                          {t("Propriétaire")}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-[11px] text-ink-muted">{member.email}</p>
                  </div>
                </div>

                <div>
                  {manageable ? (
                    <select
                      className="input h-9 text-xs"
                      value={member.role}
                      onChange={(event) => void changeRole(member, event.target.value)}
                      disabled={updateMember.isPending}
                    >
                      {(options.includes(member.role) ? options : [member.role, ...options]).map(
                        (role) => (
                          <option key={role} value={role}>
                            {roleLabel(role)}
                          </option>
                        ),
                      )}
                    </select>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-soft px-2.5 py-1.5 text-xs font-semibold text-ink">
                      <ShieldCheck className="h-3.5 w-3.5 text-ink-muted" />
                      {member.role_label || roleLabel(member.role)}
                    </span>
                  )}
                </div>

                <span
                  className={cn(
                    "inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide",
                    member.is_active
                      ? "bg-green-500/10 text-green-700 dark:text-green-400"
                      : "bg-surface-muted text-ink-muted",
                  )}
                >
                  {member.is_active ? t("Actif") : t("Inactif")}
                </span>
                <span className="text-[11px] text-ink-muted">{formatDate(member.created_at, intlLocale)}</span>

                <div className="flex justify-end">
                  {canRemove && canManageMember(member) ? (
                    <button
                      type="button"
                      className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition hover:bg-red-500/10 hover:text-red-600"
                      onClick={() => setRemoveTarget(member)}
                      title={t("Retirer ce collaborateur")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : (
                    <span className="text-[10px] text-ink-muted/60">{t("Protégé")}</span>
                  )}
                </div>
              </div>
            );
          })}
          {!members.length ? (
            <div className="grid place-items-center py-14 text-center">
              <Users className="h-9 w-9 text-ink-muted/30" />
              <p className="mt-3 text-sm font-semibold text-ink">{t("Aucun collaborateur")}</p>
              <p className="mt-1 text-xs text-ink-muted">
                {t("Invitez votre équipe pour collaborer sur le catalogue et les visites.")}
              </p>
            </div>
          ) : null}
        </div>
      </section>

      {canInvite ? (
        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Mail className="h-4 w-4 text-ink-muted" />
                {t("Invitations")}
              </h2>
              <p className="mt-1 text-[11px] text-ink-muted">
                {t("Invitations en attente, expirées ou révoquées.")}
              </p>
            </div>
          </div>
          {invitations.length ? (
            <div className="mt-4 divide-y divide-line rounded-xl border border-line">
              {invitations.map((invitation) => (
                <div
                  key={invitation.id}
                  className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">{invitation.email}</p>
                    <p className="text-[10px] text-ink-muted">
                      {invitation.role_label || roleLabel(invitation.role)} · {t("expire le")}{" "}
                      {formatDate(invitation.expires_at, intlLocale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                        STATUS_CLASSES[invitation.status] ?? "",
                      )}
                    >
                      {t(STATUS_LABELS[invitation.status] ?? invitation.status)}
                    </span>
                    {invitation.accept_url ? (
                      <button
                        type="button"
                        className="grid h-7 w-7 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                        title={t("Copier le lien de test")}
                        onClick={() => void copyAcceptUrl(invitation.accept_url!)}
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    ) : null}
                    {invitation.status !== "ACCEPTED" && invitation.status !== "REVOKED" ? (
                      <>
                        <button
                          type="button"
                          className="grid h-7 w-7 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                          title={t("Renvoyer")}
                          onClick={() => void resend(invitation)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className="grid h-7 w-7 place-items-center rounded-lg text-red-500 hover:bg-red-500/10"
                          title={t("Révoquer")}
                          onClick={() => void revoke(invitation)}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-[11px] text-ink-muted">{t("Aucune invitation enregistrée.")}</p>
          )}
        </section>
      ) : null}

      <section className="card p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <KeyRound className="h-4 w-4 text-ink-muted" />
              {t("Rôles & permissions")}
            </h2>
            <p className="mt-1 text-[11px] text-ink-muted">
              {t("Consultez les droits de chaque rôle. Seul le propriétaire peut les personnaliser.")}
            </p>
          </div>
          {roles?.can_manage ? (
            <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-semibold text-ink">
              {t("Personnalisation active")}
            </span>
          ) : null}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(roles?.roles ?? []).map((role) => (
            <button
              key={role.code}
              type="button"
              onClick={() => openRole(role)}
              className="rounded-xl border border-line bg-surface p-4 text-left transition hover:border-brand/40 hover:bg-surface-soft"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-ink">{role.label}</span>
                {role.is_owner_role ? <Crown className="h-3.5 w-3.5 text-amber-600" /> : null}
              </div>
              <p className="mt-1 text-[10px] text-ink-muted">
                {role.permissions.length} {t("permission(s)")}
              </p>
              <p className="mt-2 line-clamp-2 text-[10px] leading-relaxed text-ink-muted">
                {role.permissions.slice(0, 5).map((code) => code).join(" · ")}
                {role.permissions.length > 5 ? " …" : ""}
              </p>
            </button>
          ))}
        </div>
      </section>

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        email={email}
        setEmail={setEmail}
        role={inviteRole}
        setRole={setInviteRole}
        options={options}
        busy={inviteMutation.isPending}
        onSubmit={() => void submitInvite()}
      />

      {removeTarget ? (
        <Modal
          title={t("Retirer {{name}}", { name: removeTarget.user_name })}
          onClose={() => setRemoveTarget(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setRemoveTarget(null)}>
                {t("Annuler")}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={removeMember.isPending}
                onClick={() => void confirmRemove()}
              >
                <Trash2 className="h-4 w-4" />
                {t("Retirer")}
              </button>
            </div>
          }
        >
          <p className="text-sm text-ink-soft">
            {t("Ce collaborateur perdra immédiatement l'accès au backoffice de {{museum}}. Il pourra être réinvité plus tard.", { museum: museum.name })}
          </p>
        </Modal>
      ) : null}

      <RolePermissionsModal
        role={roleTarget}
        groups={roles?.permission_groups ?? {}}
        draft={permissionDraft}
        canManage={roles?.can_manage ?? false}
        busy={updateRolePermissions.isPending}
        onToggle={togglePermission}
        onClose={() => setRoleTarget(null)}
        onSave={() => void saveRole()}
      />
    </div>
  );
}

function InviteModal({
  open,
  onClose,
  email,
  setEmail,
  role,
  setRole,
  options,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  email: string;
  setEmail: (value: string) => void;
  role: MuseumRole | "";
  setRole: (value: MuseumRole) => void;
  options: MuseumRole[];
  busy: boolean;
  onSubmit: () => void;
}) {
  const { t } = useI18n();
  if (!open) return null;
  return (
    <Modal
      title={t("Inviter un collaborateur")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("Annuler")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !email.trim() || !role}
            onClick={onSubmit}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
            {t("Envoyer l'invitation")}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label={t("Adresse email")} required>
          <input
            className="input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t("collaborateur@exemple.com")}
            autoFocus
          />
        </Field>
        <Field
          label={t("Rôle")}
          hint={t("Le destinataire pourra accepter l'invitation avec cette adresse email.")}
          required
        >
          <select
            className="input"
            value={role}
            onChange={(event) => setRole(event.target.value as MuseumRole)}
          >
            {options.length ? (
              options.map((option) => (
                <option key={option} value={option}>
                  {roleLabel(option)}
                </option>
              ))
            ) : (
              <option value="">{t("Aucun rôle attribuable")}</option>
            )}
          </select>
        </Field>
        {!options.length ? (
          <p className="text-xs text-red-600">
            {t("Votre rôle ne permet pas d'inviter de collaborateur.")}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function RolePermissionsModal({
  role,
  groups,
  draft,
  canManage,
  busy,
  onToggle,
  onClose,
  onSave,
}: {
  role: MuseumRoleSummary | null;
  groups: Record<string, Record<string, string>>;
  draft: Set<string>;
  canManage: boolean;
  busy: boolean;
  onToggle: (code: string) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const { t } = useI18n();
  if (!role) return null;
  const editable = canManage && role.editable;
  return (
    <Modal
      title={t("Permissions — {{role}}", { role: role.label })}
      onClose={onClose}
      wide
      footer={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[10px] text-ink-muted">
            {editable
              ? t("Ces permissions s'appliquent à tous les membres ayant ce rôle.")
              : t("Ce rôle est en lecture seule pour vous.")}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              {t("Fermer")}
            </button>
            {editable ? (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={onSave}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {t("Enregistrer")}
              </button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {Object.entries(groups).map(([group, permissions]) => (
          <div key={group}>
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-ink-muted">
              {group}
            </p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {Object.entries(permissions).map(([code, label]) => {
                const checked = draft.has(code);
                return (
                  <label
                    key={code}
                    className={cn(
                      "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11px]",
                      checked
                        ? "border-brand/30 bg-brand-soft/40"
                        : "border-line bg-surface",
                      editable ? "cursor-pointer" : "opacity-70",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-3.5 w-3.5 accent-[rgb(var(--brand))]"
                      checked={checked}
                      disabled={!editable}
                      onChange={() => onToggle(code)}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{label}</span>
                      <span className="block font-mono text-[9px] text-ink-muted">{code}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
