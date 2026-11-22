"""Invitations sécurisées à rejoindre un musée.

Le token brut n'est jamais stocké : seule son empreinte SHA-256 est en base.
Il est envoyé par email et utilisable une seule fois, jusqu'à expiration.
"""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model, password_validation
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import MuseumInvitation, MuseumMember
from .permissions import role_label

User = get_user_model()


class InvitationError(Exception):
    def __init__(self, code: str, detail: str, status: int = 400):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.status = status


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_token() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def invitation_url(token: str) -> str:
    base = (getattr(settings, "TARIKU_PUBLIC_URL", "") or "").rstrip("/")
    return f"{base}/invite/{token}"


def expires_at_default():
    days = int(getattr(settings, "TARIKU_INVITATION_TTL_DAYS", 7))
    return timezone.now() + timedelta(days=max(1, days))


def send_invitation_email(invitation: MuseumInvitation, token: str) -> bool:
    museum = invitation.museum
    url = invitation_url(token)
    role = role_label(invitation.role)
    subject = f"Invitation à rejoindre {museum.display_name}"
    text = (
        f"Bonjour,\n\n"
        f"{museum.display_name} vous invite à rejoindre son équipe sur TARIKU "
        f"avec le rôle « {role} ».\n\n"
        f"Ouvrez ce lien pour accepter l'invitation :\n{url}\n\n"
        f"Cette invitation expire le {invitation.expires_at:%d/%m/%Y à %H:%M}.\n"
        f"Si vous n'êtes pas concerné, ignorez cet email.\n"
    )
    html = f"""
    <div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#37352f">
      <h2 style="margin:0 0 12px">Rejoindre {museum.display_name}</h2>
      <p>{museum.display_name} vous invite à rejoindre son équipe sur TARIKU
         avec le rôle <strong>{role}</strong>.</p>
      <p style="margin:24px 0">
        <a href="{url}" style="background:#37352f;color:#fff;padding:12px 18px;
           border-radius:10px;text-decoration:none;font-weight:600">
          Accepter l'invitation
        </a>
      </p>
      <p style="font-size:12px;color:#787774">Ou copiez ce lien : {url}</p>
      <p style="font-size:12px;color:#787774">Expiration :
         {invitation.expires_at:%d/%m/%Y à %H:%M}.</p>
    </div>
    """
    try:
        send_mail(
            subject,
            text,
            getattr(settings, "DEFAULT_FROM_EMAIL", None),
            [invitation.email],
            html_message=html,
            fail_silently=False,
        )
        return True
    except Exception:
        return False


def _expire_pending(invitation: MuseumInvitation) -> None:
    if invitation.status == MuseumInvitation.Status.PENDING and invitation.expires_at <= timezone.now():
        invitation.status = MuseumInvitation.Status.EXPIRED
        invitation.save(update_fields=["status", "updated_at"])


def create_invitation(*, museum, email: str, role: str, invited_by) -> tuple[MuseumInvitation, str, bool]:
    email = (email or "").strip().lower()
    if not email:
        raise InvitationError("email_required", "L'adresse email est requise.")
    if role not in MuseumMember.Role.values:
        raise InvitationError("invalid_role", "Rôle invalide.")
    if role == MuseumMember.Role.OWNER:
        raise InvitationError("owner_not_invitable", "Le rôle propriétaire ne peut pas être invité.")

    existing_member = MuseumMember.objects.filter(
        museum=museum, user__email__iexact=email, is_active=True
    ).first()
    if existing_member:
        raise InvitationError(
            "already_member",
            "Cette personne est déjà membre de ce musée.",
            status=409,
        )

    pending = MuseumInvitation.objects.filter(
        museum=museum,
        email__iexact=email,
        status=MuseumInvitation.Status.PENDING,
    ).first()
    if pending:
        _expire_pending(pending)
        pending.refresh_from_db()
        if pending.status == MuseumInvitation.Status.PENDING:
            raise InvitationError(
                "invitation_exists",
                "Une invitation active existe déjà pour cette adresse.",
                status=409,
            )

    token, token_hash = new_token()
    try:
        invitation = MuseumInvitation.objects.create(
            museum=museum,
            email=email,
            role=role,
            token_hash=token_hash,
            expires_at=expires_at_default(),
            invited_by=invited_by,
        )
    except IntegrityError as exc:
        raise InvitationError(
            "invitation_exists",
            "Une invitation active existe déjà pour cette adresse.",
            status=409,
        ) from exc
    sent = send_invitation_email(invitation, token)
    return invitation, token, sent


def resend_invitation(invitation: MuseumInvitation) -> tuple[MuseumInvitation, str, bool]:
    if invitation.status == MuseumInvitation.Status.ACCEPTED:
        raise InvitationError("already_accepted", "Cette invitation a déjà été acceptée.", 409)
    if invitation.status == MuseumInvitation.Status.REVOKED:
        raise InvitationError("invitation_revoked", "Cette invitation a été révoquée.", 409)
    token, token_hash = new_token()
    invitation.token_hash = token_hash
    invitation.status = MuseumInvitation.Status.PENDING
    invitation.expires_at = expires_at_default()
    invitation.revoked_at = None
    invitation.save(
        update_fields=["token_hash", "status", "expires_at", "revoked_at", "updated_at"]
    )
    sent = send_invitation_email(invitation, token)
    return invitation, token, sent


def revoke_invitation(invitation: MuseumInvitation) -> MuseumInvitation:
    if invitation.status == MuseumInvitation.Status.ACCEPTED:
        raise InvitationError("already_accepted", "Une invitation acceptée ne peut pas être révoquée.", 409)
    invitation.status = MuseumInvitation.Status.REVOKED
    invitation.revoked_at = timezone.now()
    invitation.save(update_fields=["status", "revoked_at", "updated_at"])
    return invitation


def find_invitation(token: str) -> MuseumInvitation | None:
    if not token:
        return None
    invitation = (
        MuseumInvitation.objects.select_related("museum", "invited_by")
        .filter(token_hash=hash_token(token))
        .first()
    )
    if invitation:
        _expire_pending(invitation)
    return invitation


def preview_invitation(token: str) -> dict:
    invitation = find_invitation(token)
    if not invitation:
        raise InvitationError("invalid_invitation", "Invitation introuvable ou invalide.", 404)
    existing_user = User.objects.filter(email__iexact=invitation.email).exists()
    return {
        "museum_name": invitation.museum.display_name,
        "museum_slug": invitation.museum.slug,
        "email": invitation.email,
        "role": invitation.role,
        "role_label": role_label(invitation.role),
        "status": invitation.status,
        "expires_at": invitation.expires_at.isoformat(),
        "existing_user": existing_user,
        "valid": invitation.status == MuseumInvitation.Status.PENDING,
    }


@transaction.atomic
def accept_invitation(
    token: str,
    *,
    user=None,
    password: str | None = None,
    display_name: str = "",
) -> MuseumMember:
    invitation = find_invitation(token)
    if not invitation:
        raise InvitationError("invalid_invitation", "Invitation introuvable ou invalide.", 404)
    # Verrouille la ligne : deux acceptations concurrentes ne doivent pas créer
    # deux memberships ni consommer deux fois le token.
    invitation = (
        MuseumInvitation.objects.select_for_update()
        .select_related("museum", "invited_by")
        .get(pk=invitation.pk)
    )
    _expire_pending(invitation)
    if invitation.status == MuseumInvitation.Status.ACCEPTED:
        raise InvitationError("already_accepted", "Cette invitation a déjà été acceptée.", 409)
    if invitation.status == MuseumInvitation.Status.REVOKED:
        raise InvitationError("invitation_revoked", "Cette invitation a été révoquée.", 409)
    if invitation.status == MuseumInvitation.Status.EXPIRED:
        raise InvitationError("invitation_expired", "Cette invitation a expiré.", 410)

    if user is not None:
        if (user.email or "").lower() != invitation.email.lower():
            raise InvitationError(
                "email_mismatch",
                "Connectez-vous avec l'adresse email invitée.",
                403,
            )
    else:
        existing = User.objects.filter(email__iexact=invitation.email).first()
        if existing is not None:
            raise InvitationError(
                "login_required",
                "Un compte existe déjà pour cette adresse. Connectez-vous pour accepter.",
                401,
            )
        if not password:
            raise InvitationError(
                "registration_required",
                "Créez votre compte pour accepter cette invitation.",
                400,
            )
        password_validation.validate_password(password)
        username = invitation.email
        suffix = 1
        while User.objects.filter(username=username).exists():
            suffix += 1
            username = f"{invitation.email}-{suffix}"
        user = User.objects.create_user(
            username=username,
            email=invitation.email,
            password=password,
            display_name=(display_name or "").strip() or invitation.email.split("@")[0],
        )

    membership, created = MuseumMember.objects.get_or_create(
        museum=invitation.museum,
        user=user,
        defaults={
            "role": invitation.role,
            "invited_by": invitation.invited_by,
            "is_active": True,
        },
    )
    if not created:
        membership.role = invitation.role
        membership.is_active = True
        membership.invited_by = invitation.invited_by
        membership.save(update_fields=["role", "is_active", "invited_by", "updated_at"])

    invitation.status = MuseumInvitation.Status.ACCEPTED
    invitation.accepted_at = timezone.now()
    invitation.save(update_fields=["status", "accepted_at", "updated_at"])
    return membership
