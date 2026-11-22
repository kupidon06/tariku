"""Permissions granulaires TARIKU.

Source de vérité unique :
- catalogue de permissions ;
- permissions par défaut des rôles ;
- surcharges éventuelles par musée et par rôle ;
- droits explicites éventuels d'un membre.

Le frontend ne fait que masquer les actions ; toutes les décisions sont prises
ici, côté serveur.
"""
from __future__ import annotations

from .models import MuseumMember, MuseumRolePermission

# ── Catalogue ──────────────────────────────────────────────────────────
PERMISSION_GROUPS: dict[str, dict[str, str]] = {
    "Musée": {
        "museum.view": "Voir le musée",
        "museum.update": "Modifier le musée",
        "museum.delete": "Supprimer le musée",
        "members.view": "Voir l'équipe",
        "members.invite": "Inviter des collaborateurs",
        "members.remove": "Retirer des collaborateurs",
        "members.manage_roles": "Modifier les rôles",
        "settings.manage": "Gérer les paramètres",
        "billing.manage": "Gérer la facturation",
    },
    "Site & contenus": {
        "pages.view": "Voir les pages",
        "pages.create": "Créer des pages",
        "pages.update": "Modifier les pages",
        "pages.delete": "Supprimer des pages",
        "pages.publish": "Publier des pages",
        "content.manage": "Gérer les contenus (compatibilité)",
    },
    "Collections & objets": {
        "collections.view": "Voir les collections",
        "collections.create": "Créer des collections",
        "collections.update": "Modifier les collections",
        "collections.delete": "Supprimer des collections",
        "objects.view": "Voir les objets",
        "objects.create": "Créer des objets",
        "objects.update": "Modifier les objets",
        "objects.delete": "Supprimer les objets",
    },
    "Expositions & activités": {
        "exhibitions.view": "Voir les expositions",
        "exhibitions.create": "Créer des expositions",
        "exhibitions.update": "Modifier les expositions",
        "exhibitions.delete": "Supprimer des expositions",
        "exhibitions.publish": "Publier des expositions",
        "activities.view": "Voir les activités",
        "activities.manage": "Gérer les activités et excursions",
    },
    "Visites & réservations": {
        "bookings.view": "Voir les réservations",
        "bookings.manage": "Gérer les réservations",
        "visits.view": "Voir les demandes de visite",
        "visits.manage": "Traiter les demandes de visite",
    },
    "Billetterie & accueil": {
        "tickets.view": "Voir les billets",
        "tickets.create": "Créer et vendre des billets",
        "tickets.validate": "Valider les billets",
        "ticketing.view": "Voir la billetterie",
        "ticketing.manage": "Gérer la billetterie",
        "checkin.operate": "Contrôler les entrées",
        "checkin.devices.manage": "Gérer les appareils de contrôle",
    },
    "Pilotage": {
        "analytics.view": "Voir les statistiques",
        "access.manage": "Gérer les modalités d'accès",
        "hours.manage": "Gérer les horaires",
        "capacity.manage": "Gérer les capacités",
        "payments.view": "Voir les paiements",
        "payments.manage": "Gérer les paiements et remboursements",
        "notifications.manage": "Gérer les notifications",
    },
}

PERMISSION_LABELS: dict[str, str] = {
    code: label
    for group in PERMISSION_GROUPS.values()
    for code, label in group.items()
}
ALL_PERMISSIONS = frozenset(PERMISSION_LABELS)

ROLE_LABELS = {
    MuseumMember.Role.OWNER: "Propriétaire",
    MuseumMember.Role.ADMIN: "Administrateur",
    MuseumMember.Role.EDITOR: "Éditeur de contenu",
    MuseumMember.Role.CURATOR: "Conservateur",
    MuseumMember.Role.TICKETING: "Responsable billetterie",
    MuseumMember.Role.VIEWER: "Lecteur",
}

_TEAM_VIEW = {"members.view"}
_READ_CONTENT = {
    "museum.view",
    "pages.view",
    "collections.view",
    "objects.view",
    "exhibitions.view",
    "tickets.view",
    "bookings.view",
    "analytics.view",
}

ROLE_PERMISSIONS: dict[str, set[str]] = {
    MuseumMember.Role.OWNER: set(ALL_PERMISSIONS),
    MuseumMember.Role.ADMIN: (
        set(ALL_PERMISSIONS)
        - {
            "museum.delete",
            "billing.manage",
            "payments.manage",
        }
    ),
    MuseumMember.Role.EDITOR: {
        "museum.view",
        "members.view",
        "pages.view",
        "pages.create",
        "pages.update",
        "pages.delete",
        "pages.publish",
        "collections.view",
        "collections.create",
        "collections.update",
        "collections.delete",
        "objects.view",
        "objects.create",
        "objects.update",
        "objects.delete",
        "exhibitions.view",
        "exhibitions.create",
        "exhibitions.update",
        "exhibitions.delete",
        "exhibitions.publish",
        "content.manage",
        "analytics.view",
    },
    MuseumMember.Role.CURATOR: {
        "museum.view",
        "members.view",
        "pages.view",
        "collections.view",
        "collections.create",
        "collections.update",
        "objects.view",
        "objects.create",
        "objects.update",
        "exhibitions.view",
        "exhibitions.create",
        "exhibitions.update",
        "analytics.view",
    },
    MuseumMember.Role.TICKETING: {
        "museum.view",
        "members.view",
        "tickets.view",
        "tickets.create",
        "tickets.validate",
        "ticketing.view",
        "ticketing.manage",
        "bookings.view",
        "bookings.manage",
        "visits.view",
        "visits.manage",
        "activities.view",
        "payments.view",
        "checkin.operate",
        "analytics.view",
    },
    MuseumMember.Role.VIEWER: {
        *_READ_CONTENT,
        *_TEAM_VIEW,
    },
}


def role_label(role: str | None) -> str:
    return ROLE_LABELS.get(role, role or "")


# ── Résolution des permissions ─────────────────────────────────────────
def membership_for(user, museum):
    if not user or not user.is_authenticated:
        return None
    return (
        MuseumMember.objects.filter(
            user=user,
            museum=museum,
            is_active=True,
            museum__status="ACTIVE",
        )
        .prefetch_related("permissions")
        .first()
    )


def _overrides_for(museum, role: str) -> dict[str, bool]:
    return {
        item.code: item.allowed
        for item in MuseumRolePermission.objects.filter(
            museum=museum, role=role
        ).only("code", "allowed")
    }


def effective_role_permissions(museum, role: str) -> set[str]:
    if role == MuseumMember.Role.OWNER:
        return set(ALL_PERMISSIONS)
    granted = set(ROLE_PERMISSIONS.get(role, set()))
    for code, allowed in _overrides_for(museum, role).items():
        if allowed:
            granted.add(code)
        else:
            granted.discard(code)
    return granted


def permissions_for(user, museum) -> set[str]:
    membership = membership_for(user, museum)
    if not membership:
        return set()
    granted = effective_role_permissions(museum, membership.role)
    granted.update(membership.permissions.values_list("code", flat=True))
    return granted


def has_permission(user, museum, code: str) -> bool:
    return code in permissions_for(user, museum)


def require_museum_permission(user, museum, code: str):
    from rest_framework.exceptions import PermissionDenied

    if not has_permission(user, museum, code):
        raise PermissionDenied("Vous n'avez pas le droit requis pour cette action.")


# ── Hiérarchie de gestion de l'équipe ──────────────────────────────────
def can_assign_role(caller_role: str, target_role: str) -> bool:
    if target_role == MuseumMember.Role.OWNER:
        return False
    if caller_role == MuseumMember.Role.OWNER:
        return True
    if caller_role == MuseumMember.Role.ADMIN:
        return target_role in {
            MuseumMember.Role.EDITOR,
            MuseumMember.Role.CURATOR,
            MuseumMember.Role.TICKETING,
            MuseumMember.Role.VIEWER,
        }
    return False


def can_manage_member(caller_role: str, target_role: str, *, is_owner: bool) -> bool:
    if is_owner:
        return False
    if caller_role == MuseumMember.Role.OWNER:
        return True
    if caller_role == MuseumMember.Role.ADMIN:
        return target_role in {
            MuseumMember.Role.EDITOR,
            MuseumMember.Role.CURATOR,
            MuseumMember.Role.TICKETING,
            MuseumMember.Role.VIEWER,
        }
    return False


def can_manage_role_permissions(user, museum) -> bool:
    """Seul le propriétaire peut personnaliser les permissions d'un rôle."""
    membership = membership_for(user, museum)
    return bool(membership and membership.role == MuseumMember.Role.OWNER)


def role_summary(museum, role: str) -> dict:
    defaults = set(ROLE_PERMISSIONS.get(role, set()))
    effective = effective_role_permissions(museum, role)
    return {
        "code": role,
        "label": role_label(role),
        "is_owner_role": role == MuseumMember.Role.OWNER,
        "editable": role != MuseumMember.Role.OWNER,
        "default_permissions": sorted(defaults),
        "permissions": sorted(effective),
        "overrides": {
            code: allowed
            for code, allowed in _overrides_for(museum, role).items()
        },
    }
