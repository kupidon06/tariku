from __future__ import annotations

from django.core.cache import cache

CACHE_NAMESPACE = "tariku:cms"


def site_cache_version(site_id) -> int:
    try:
        return int(cache.get(f"{CACHE_NAMESPACE}:site:{site_id}:version") or 0)
    except (TypeError, ValueError):
        return 0


def invalidate_site_cache(site_id) -> int:
    key = f"{CACHE_NAMESPACE}:site:{site_id}:version"
    version = site_cache_version(site_id) + 1
    cache.set(key, version, None)
    return version


def page_cache_key(site_id, path: str, version: int) -> str:
    return f"{CACHE_NAMESPACE}:page:{site_id}:{version}:{path}"


def get_cached_page(site_id, path: str):
    return cache.get(page_cache_key(site_id, path, site_cache_version(site_id)))


def set_cached_page(site_id, path: str, html: str, timeout: int) -> None:
    cache.set(
        page_cache_key(site_id, path, site_cache_version(site_id)),
        html,
        timeout,
    )
