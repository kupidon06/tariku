from __future__ import annotations

from rest_framework.permissions import BasePermission, SAFE_METHODS

from apps.tariku.models import MuseumMember

from .models import CMSSite


def museum_ids_for(user):
    if not user or not user.is_authenticated:
        return []
    return MuseumMember.objects.filter(
        user=user, is_active=True, museum__status="ACTIVE"
    ).values_list("museum_id", flat=True)


def role_for_site(user, site: CMSSite | None) -> str | None:
    if not user or not user.is_authenticated or site is None:
        return None
    return user.museum_role(site.museum)


def can_view_site(user, site):
    return bool(
        user
        and user.is_authenticated
        and site
        and user.has_museum_permission(site.museum, "pages.view")
    )


def can_edit_site(user, site):
    return bool(
        user
        and user.is_authenticated
        and site
        and (
            user.has_museum_permission(site.museum, "pages.update")
            or user.has_museum_permission(site.museum, "pages.create")
            or user.has_museum_permission(site.museum, "content.manage")
        )
    )


def can_publish_site(user, site):
    return bool(
        user
        and user.is_authenticated
        and site
        and user.has_museum_permission(site.museum, "pages.publish")
    )


def can_manage_site(user, site):
    return bool(
        user
        and user.is_authenticated
        and site
        and (
            user.has_museum_permission(site.museum, "settings.manage")
            or user.has_museum_permission(site.museum, "museum.update")
        )
    )


def can_admin_site(user, site):
    """Compatibilité : administration/paramètres du site CMS."""
    return can_manage_site(user, site)


def site_from_object(obj) -> CMSSite | None:
    if isinstance(obj, CMSSite):
        return obj
    if hasattr(obj, "site"):
        return obj.site
    if hasattr(obj, "page") and getattr(obj.page, "site", None):
        return obj.page.site
    if hasattr(obj, "menu") and getattr(obj.menu, "site", None):
        return obj.menu.site
    return None


class IsCMSSiteMember(BasePermission):
    message = "Vous n'avez pas accès à ce site CMS."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        return can_view_site(request.user, site_from_object(obj))


class IsCMSEditor(BasePermission):
    message = "Droits éditeur requis sur ce site CMS."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return can_view_site(request.user, site_from_object(obj))
        return can_edit_site(request.user, site_from_object(obj))


class IsCMSAdmin(BasePermission):
    message = "Droits administrateur requis sur ce site CMS."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return can_view_site(request.user, site_from_object(obj))
        return can_manage_site(request.user, site_from_object(obj))
