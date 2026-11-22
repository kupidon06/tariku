from __future__ import annotations

import json
from collections import defaultdict
from xml.sax.saxutils import escape

from django.conf import settings
from django.core import signing
from django.db.models import F
from django.http import (
    Http404,
    HttpResponse,
    HttpResponseForbidden,
    HttpResponsePermanentRedirect,
    HttpResponseRedirect,
)
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views import View

from .cache import get_cached_page, set_cached_page
from .domains import public_url
from .models import CMSMenu, CMSPage, CMSRedirect, CMSRoute, CMSSite
from .public_links import rewrite_museum_links, rewrite_museum_url
from .sanitization import expand_global_blocks
from .utils import normalize_route_path


def _request_site(request) -> CMSSite:
    site = getattr(request, "cms_site", None)
    if site is None:
        raise Http404("Site CMS introuvable.")
    return site


def _site_by_slug(site_slug: str) -> CMSSite:
    site = (
        CMSSite.objects.select_related("museum", "logo_asset", "favicon_asset")
        .filter(
            slug=site_slug,
            status=CMSSite.Status.ACTIVE,
            museum__status="ACTIVE",
        )
        .first()
    )
    if site is None:
        raise Http404("Site CMS introuvable.")
    return site


def _menu_url(item, site_slug: str) -> str:
    if item.type == "PAGE" and item.page_id:
        try:
            return item.page.route.path
        except Exception:  # noqa: BLE001
            return "#"
    if item.type == "ROUTE" and item.route_id:
        return item.route.path
    return rewrite_museum_url(item.url or "#", site_slug)


def _menu_tree(menu, site_slug: str) -> list[dict]:
    if menu is None:
        return []
    items = list(
        menu.items.filter(is_visible=True)
        .select_related("page", "route")
        .order_by("sort_order", "created_at")
    )
    grouped = defaultdict(list)
    for item in items:
        grouped[item.parent_id].append(item)

    def build(parent_id):
        return [
            {
                "id": str(item.id),
                "label": item.label,
                "url": _menu_url(item, site_slug),
                "target": item.target,
                "children": build(item.id),
            }
            for item in grouped.get(parent_id, [])
        ]

    return build(None)


def _menu_for(site: CMSSite, location: str):
    return (
        site.menus.filter(location=location, is_active=True)
        .prefetch_related("items")
        .first()
    )


def _absolute_asset(request, asset):
    if not asset or not asset.file:
        return None
    return request.build_absolute_uri(asset.file.url)


def _seo_context(request, site: CMSSite, page: CMSPage, route: CMSRoute) -> dict:
    title = page.meta_title or page.title or site.name
    description = page.meta_description or str(
        site.seo_defaults.get("description") or site.museum.short_description or ""
    )
    canonical = page.canonical_url or request.build_absolute_uri(route.path)
    og_title = page.og_title or title
    og_description = page.og_description or description
    og_image = _absolute_asset(request, page.og_image) or _absolute_asset(
        request, page.cover_asset
    )
    robots = "index,follow" if page.robots_index and page.robots_follow else (
        "noindex,nofollow" if not page.robots_index and not page.robots_follow else
        "noindex,follow" if not page.robots_index else "index,nofollow"
    )
    structured = page.structured_data or {}
    structured_json = json.dumps(structured, ensure_ascii=False).replace("</", "<\\/")
    return {
        "meta_title": title,
        "meta_description": description,
        "canonical_url": canonical,
        "og_title": og_title,
        "og_description": og_description,
        "og_image": og_image,
        "robots": robots,
        "structured_json": structured_json,
    }


def render_cms_page(request, site: CMSSite, page: CMSPage, route: CMSRoute, *,
                    preview: bool = False) -> HttpResponse:
    page_html, page_css = expand_global_blocks(page)
    page_html = rewrite_museum_links(page_html, site.slug)
    header_menu = _menu_tree(_menu_for(site, CMSMenu.Location.HEADER), site.slug)
    footer_menu = _menu_tree(_menu_for(site, CMSMenu.Location.FOOTER), site.slug)
    context = {
        "site": site,
        "page": page,
        "route": route,
        "page_html": page_html,
        "page_css": page_css,
        "header_menu": header_menu,
        "footer_menu": footer_menu,
        "logo_url": _absolute_asset(request, site.logo_asset),
        "favicon_url": _absolute_asset(request, site.favicon_asset),
        "preview": preview,
        "current_year": timezone.now().year,
        **_seo_context(request, site, page, route),
    }
    response = render(request, "cms/page.html", context)
    response["X-Content-Type-Options"] = "nosniff"
    response["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: https:; media-src 'self' https:; "
        "style-src 'self' 'unsafe-inline'; frame-src 'self' https:; "
        "script-src 'self'; object-src 'none'; base-uri 'self'"
    )
    if preview:
        response["X-Robots-Tag"] = "noindex, nofollow"
    return response


class PublicCMSPageView(View):
    def get(self, request, path: str = ""):
        site = _request_site(request)
        route_path = normalize_route_path(path or "/")
        redirect = CMSRedirect.objects.filter(
            site=site, from_path=route_path, is_active=True
        ).first()
        if redirect:
            CMSRedirect.objects.filter(pk=redirect.pk).update(hits=F("hits") + 1)
            return HttpResponseRedirect(redirect.to_path, status=redirect.status_code)

        route = (
            CMSRoute.objects.select_related("page")
            .filter(site=site, path=route_path, is_active=True)
            .first()
        )
        if route is None:
            response = render(request, "cms/404.html", {"site": site}, status=404)
            response["X-Robots-Tag"] = "noindex"
            return response
        if route.kind == CMSRoute.Kind.REDIRECT:
            return HttpResponseRedirect(route.redirect_to, status=route.status_code)
        page = route.page
        if page is None or page.status != CMSPage.Status.PUBLISHED:
            response = render(request, "cms/404.html", {"site": site}, status=404)
            response["X-Robots-Tag"] = "noindex"
            return response

        timeout = int(getattr(settings, "TARIKU_CMS_CACHE_SECONDS", 300))
        cache_key_path = f"{request.get_host()}:{route_path}"
        cached = get_cached_page(site.id, cache_key_path)
        if cached:
            return HttpResponse(
                cached,
                content_type="text/html; charset=utf-8",
                headers={"X-CMS-Cache": "HIT"},
            )
        response = render_cms_page(request, site, page, route)
        if response.status_code == 200:
            set_cached_page(site.id, cache_key_path, response.content.decode("utf-8"), timeout)
            response["X-CMS-Cache"] = "MISS"
        return response


class PublicCMSPreviewView(View):
    def get(self, request, page_id):
        site = _request_site(request)
        page = get_object_or_404(site.pages, pk=page_id)
        token = request.GET.get("token", "")
        try:
            payload = signing.loads(token, salt="cms-preview", max_age=3600)
        except signing.BadSignature:
            return HttpResponseForbidden("Jeton de prévisualisation invalide ou expiré.")
        if payload.get("page") != str(page.pk) or payload.get("site") != str(site.pk):
            return HttpResponseForbidden("Jeton de prévisualisation invalide.")
        try:
            route = page.route
        except Exception:  # noqa: BLE001
            route = CMSRoute(site=site, path=f"/preview-{page.pk}", page=page)
        return render_cms_page(request, site, page, route, preview=True)


class PublicCMSSitemapView(View):
    def get(self, request):
        site = _request_site(request)
        routes = (
            CMSRoute.objects.filter(
                site=site,
                is_active=True,
                kind=CMSRoute.Kind.PAGE,
                page__status=CMSPage.Status.PUBLISHED,
                page__robots_index=True,
            )
            .select_related("page")
            .order_by("path")
        )
        entries = []
        for route in routes:
            suffix = "/" if route.path == "/" else route.path
            url = request.build_absolute_uri(suffix)
            lastmod = route.lastmod or route.page.updated_at
            entries.append(
                "<url><loc>{}</loc><lastmod>{}</lastmod></url>".format(
                    escape(url), lastmod.date().isoformat()
                )
            )
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
            + "".join(entries)
            + "</urlset>"
        )
        return HttpResponse(xml, content_type="application/xml")


class PublicCMSRobotsView(View):
    def get(self, request):
        site = _request_site(request)
        sitemap = request.build_absolute_uri("/sitemap.xml")
        body = f"User-agent: *\nAllow: /\nSitemap: {sitemap}\n"
        return HttpResponse(body, content_type="text/plain")


class PublicCMSLegacyRedirectView(View):
    """Redirige les anciennes URL /site/<slug>/… vers le sous-domaine."""

    def get(self, request, site_slug: str, path: str = ""):
        site = _site_by_slug(site_slug)
        target_path = normalize_route_path(f"/{path.lstrip('/')}") if path else "/"
        query = request.META.get("QUERY_STRING", "")
        target = public_url(request, site, target_path)
        if query:
            target = f"{target}?{query}"
        return HttpResponsePermanentRedirect(target)
