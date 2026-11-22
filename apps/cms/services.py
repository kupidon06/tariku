from __future__ import annotations

import re
from uuid import uuid4

from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify
from rest_framework.exceptions import ValidationError

from .models import (
    CMSAuditLog,
    CMSBlock,
    CMSBlockInstance,
    CMSPage,
    CMSPageVersion,
    CMSPublication,
    CMSRedirect,
    CMSRoute,
    CMSSite,
)
from .cache import invalidate_site_cache
from .utils import normalize_route_path, page_path, validate_public_route


def ensure_default_site(museum, user=None) -> CMSSite:
    site = CMSSite.objects.filter(museum=museum, is_default=True).first()
    if site:
        return site
    site = CMSSite(
        museum=museum,
        name=museum.display_name,
        slug=museum.slug,
        is_default=True,
        created_by=user if getattr(user, "is_authenticated", False) else None,
    )
    site.save()
    return site


def site_path_for_page(page: CMSPage) -> str:
    if page.is_home:
        return "/"
    parent_path = None
    if page.parent_id:
        parent_path = site_path_for_page(page.parent)
    return page_path(page.slug, parent_path)


def _route_conflict(page: CMSPage, path: str) -> None:
    existing = (
        CMSRoute.objects.filter(site=page.site, path=path)
        .exclude(page=page)
        .first()
    )
    if existing:
        raise ValidationError(
            {"slug": "Cette route est déjà utilisée par une autre page du site."}
        )
    redirect = CMSRedirect.objects.filter(
        site=page.site, from_path=path, is_active=True
    ).first()
    if redirect:
        raise ValidationError(
            {"slug": "Une redirection existe déjà sur cette route."}
        )


def sync_page_route(page: CMSPage) -> CMSRoute:
    try:
        path = validate_public_route(site_path_for_page(page), is_home=page.is_home)
    except ValueError as exc:
        raise ValidationError({"slug": str(exc)}) from exc
    _route_conflict(page, path)
    route, _created = CMSRoute.objects.update_or_create(
        page=page,
        defaults={
            "site": page.site,
            "path": path,
            "kind": CMSRoute.Kind.PAGE,
            "redirect_to": "",
            "is_active": page.status == CMSPage.Status.PUBLISHED,
            "canonical": True,
            "lastmod": timezone.now(),
        },
    )
    return route


def page_snapshot(page: CMSPage) -> dict:
    return {
        "name": page.name,
        "title": page.title,
        "slug": page.slug,
        "status": page.status,
        "project_data": page.project_data,
        "html": page.html,
        "css": page.css,
        "meta_title": page.meta_title,
        "meta_description": page.meta_description,
        "canonical_url": page.canonical_url,
        "og_title": page.og_title,
        "og_description": page.og_description,
        "og_image": str(page.og_image_id) if page.og_image_id else None,
        "robots_index": page.robots_index,
        "robots_follow": page.robots_follow,
        "structured_data": page.structured_data,
        "cover_asset": str(page.cover_asset_id) if page.cover_asset_id else None,
        "is_home": page.is_home,
        "sort_order": page.sort_order,
        "version": page.version,
    }


def create_page_version(
    page: CMSPage,
    user=None,
    *,
    source: str = CMSPageVersion.Source.MANUAL,
    note: str = "",
) -> CMSPageVersion:
    last = page.versions.order_by("-number").values_list("number", flat=True).first() or 0
    return CMSPageVersion.objects.create(
        page=page,
        number=last + 1,
        snapshot=page_snapshot(page),
        created_by=user if getattr(user, "is_authenticated", False) else None,
        source=source,
        note=note[:300],
    )


def _audit(site, user, action, target, payload=None):
    CMSAuditLog.objects.create(
        site=site,
        actor=user if getattr(user, "is_authenticated", False) else None,
        action=action,
        target_type=target.__class__.__name__,
        target_id=str(target.pk),
        payload=payload or {},
    )


@transaction.atomic
def publish_page(page: CMSPage, user=None) -> tuple[CMSPage, CMSPageVersion]:
    page = CMSPage.objects.select_for_update().get(pk=page.pk)
    if page.status == CMSPage.Status.ARCHIVED:
        raise ValidationError({"status": "Une page archivée doit être restaurée avant publication."})
    route = sync_page_route(page)
    route.is_active = True
    route.lastmod = timezone.now()
    route.save(update_fields=["is_active", "lastmod", "updated_at"])

    page.status = CMSPage.Status.PUBLISHED
    page.published_at = timezone.now()
    page.scheduled_for = None
    page.version += 1
    page.save(
        update_fields=[
            "status",
            "published_at",
            "scheduled_for",
            "version",
            "updated_at",
        ]
    )
    version = create_page_version(
        page, user, source=CMSPageVersion.Source.PUBLISH, note="Publication"
    )
    CMSPublication.objects.create(
        page=page,
        version=version,
        action=CMSPublication.Action.PUBLISH,
        published_by=user if getattr(user, "is_authenticated", False) else None,
        published_at=page.published_at,
        status=page.status,
    )
    _audit(page.site, user, "page.publish", page)
    invalidate_site_cache(page.site_id)
    return page, version


@transaction.atomic
def unpublish_page(page: CMSPage, user=None) -> CMSPage:
    page = CMSPage.objects.select_for_update().get(pk=page.pk)
    page.status = CMSPage.Status.DRAFT
    page.version += 1
    page.save(update_fields=["status", "version", "updated_at"])
    route = getattr(page, "route", None)
    if route:
        route.is_active = False
        route.lastmod = timezone.now()
        route.save(update_fields=["is_active", "lastmod", "updated_at"])
    CMSPublication.objects.create(
        page=page,
        action=CMSPublication.Action.UNPUBLISH,
        published_by=user if getattr(user, "is_authenticated", False) else None,
        published_at=timezone.now(),
        status=page.status,
    )
    _audit(page.site, user, "page.unpublish", page)
    invalidate_site_cache(page.site_id)
    return page


@transaction.atomic
def archive_page(page: CMSPage, user=None) -> CMSPage:
    page = CMSPage.objects.select_for_update().get(pk=page.pk)
    page.status = CMSPage.Status.ARCHIVED
    page.version += 1
    page.save(update_fields=["status", "version", "updated_at"])
    route = getattr(page, "route", None)
    if route:
        route.is_active = False
        route.lastmod = timezone.now()
        route.save(update_fields=["is_active", "lastmod", "updated_at"])
    CMSPublication.objects.create(
        page=page,
        action=CMSPublication.Action.ARCHIVE,
        published_by=user if getattr(user, "is_authenticated", False) else None,
        published_at=timezone.now(),
        status=page.status,
    )
    _audit(page.site, user, "page.archive", page)
    invalidate_site_cache(page.site_id)
    return page


@transaction.atomic
def duplicate_page(page: CMSPage, user=None) -> CMSPage:
    base = slugify(f"{page.slug}-copie") or "page-copie"
    slug = base
    number = 2
    while CMSPage.objects.filter(site=page.site, slug=slug).exists():
        slug = f"{base}-{number}"
        number += 1
    copy = CMSPage.objects.create(
        site=page.site,
        parent=page.parent,
        name=f"{page.name} (copie)",
        title=f"{page.title} (copie)",
        slug=slug,
        status=CMSPage.Status.DRAFT,
        project_data=page.project_data,
        html=page.html,
        css=page.css,
        meta_title=page.meta_title,
        meta_description=page.meta_description,
        canonical_url="",
        og_title=page.og_title,
        og_description=page.og_description,
        og_image=page.og_image,
        robots_index=page.robots_index,
        robots_follow=page.robots_follow,
        structured_data=page.structured_data,
        cover_asset=page.cover_asset,
        author=user if getattr(user, "is_authenticated", False) else None,
        updated_by=user if getattr(user, "is_authenticated", False) else None,
        is_home=False,
        sort_order=page.sort_order,
    )
    for instance in page.block_instances.all():
        CMSBlockInstance.objects.create(
            page=copy,
            block=instance.block,
            node_id=instance.node_id,
            detached=instance.detached,
            overrides=instance.overrides,
        )
    sync_page_route(copy)
    _audit(page.site, user, "page.duplicate", copy, {"source_page": str(page.pk)})
    return copy


@transaction.atomic
def restore_page_version(page: CMSPage, version: CMSPageVersion, user=None) -> CMSPage:
    snapshot = version.snapshot or {}
    page.name = snapshot.get("name", page.name)
    page.title = snapshot.get("title", page.title)
    page.slug = snapshot.get("slug", page.slug)
    page.status = CMSPage.Status.DRAFT
    page.project_data = snapshot.get("project_data", {})
    page.html = snapshot.get("html", "")
    page.css = snapshot.get("css", "")
    page.meta_title = snapshot.get("meta_title", "")
    page.meta_description = snapshot.get("meta_description", "")
    page.canonical_url = snapshot.get("canonical_url", "")
    page.og_title = snapshot.get("og_title", "")
    page.og_description = snapshot.get("og_description", "")
    page.robots_index = snapshot.get("robots_index", True)
    page.robots_follow = snapshot.get("robots_follow", True)
    page.structured_data = snapshot.get("structured_data", {})
    page.cover_asset_id = snapshot.get("cover_asset")
    page.og_image_id = snapshot.get("og_image")
    page.is_home = False
    page.version += 1
    page.updated_by = user if getattr(user, "is_authenticated", False) else None
    page.save()
    sync_page_route(page)
    create_page_version(
        page, user, source=CMSPageVersion.Source.RESTORE, note=f"Restauration v{version.number}"
    )
    _audit(page.site, user, "page.restore", page, {"version": version.number})
    invalidate_site_cache(page.site_id)
    return page


def dashboard_for_site(site: CMSSite) -> dict:
    pages = site.pages.all()
    return {
        "site": site,
        "counts": {
            "pages": pages.count(),
            "published": pages.filter(status=CMSPage.Status.PUBLISHED).count(),
            "drafts": pages.filter(status=CMSPage.Status.DRAFT).count(),
            "review": pages.filter(status=CMSPage.Status.REVIEW).count(),
            "scheduled": pages.filter(status=CMSPage.Status.SCHEDULED).count(),
            "archived": pages.filter(status=CMSPage.Status.ARCHIVED).count(),
            "blocks": site.blocks.count(),
            "templates": site.templates.count(),
            "assets": site.assets.count(),
        },
        "recent_pages": pages.order_by("-updated_at")[:8],
        "recent_publications": site.pages.filter(publications__isnull=False)
        .distinct()
        .order_by("-updated_at")[:8],
    }

_BLOCK_PLACEHOLDER = re.compile(
    r"data-cms-global-block=[\"']([0-9a-fA-F-]{36})[\"']"
)


def sync_block_instances(page: CMSPage) -> None:
    """Maintient le registre des instances de blocs globaux d'une page."""
    block_ids = set(_BLOCK_PLACEHOLDER.findall(page.html or ""))
    valid_ids = set(
        str(value)
        for value in CMSBlock.objects.filter(pk__in=block_ids).values_list("id", flat=True)
    )
    page.block_instances.exclude(block_id__in=valid_ids).delete()
    for block_id in valid_ids:
        block = CMSBlock.objects.filter(pk=block_id).first()
        if block is None:
            continue
        if block.site_id and block.site_id != page.site_id:
            continue
        CMSBlockInstance.objects.get_or_create(
            page=page,
            block=block,
            defaults={"node_id": f"block-{uuid4().hex[:12]}"},
        )

