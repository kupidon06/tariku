from __future__ import annotations

from urllib.parse import urlsplit

from django.conf import settings
from django.http import HttpRequest

from .models import CMSSite

RESERVED_SUBDOMAINS = {
    "www",
    "api",
    "admin",
    "backoffice",
    "static",
    "media",
    "assets",
    "health",
    "mail",
    "ftp",
    "ns1",
    "ns2",
}


def _base_domain() -> str:
    value = getattr(settings, "TARIKU_PUBLIC_BASE_DOMAIN", "localhost") or "localhost"
    return value.strip().strip(".").lower()


def _split_domain(value: str) -> tuple[str, int | None]:
    raw = (value or "").strip()
    if not raw:
        return "", None
    parsed = urlsplit(raw if "://" in raw else f"//{raw}")
    host = (parsed.hostname or "").strip(".").lower()
    return host, parsed.port


def _request_host(request: HttpRequest) -> tuple[str, int | None]:
    host = request.get_host().lower()
    # get_host() renvoie « hôte:port ». On isole le port pour comparer les
    # domaines et on le conserve pour construire les URL locales.
    if host.startswith("["):
        end = host.find("]")
        name = host[1:end] if end >= 0 else host
        port = None
        if end >= 0 and host[end + 1 :].startswith(":"):
            try:
                port = int(host[end + 2 :])
            except ValueError:
                port = None
        return name.lower(), port
    if ":" in host:
        name, raw_port = host.rsplit(":", 1)
        try:
            port = int(raw_port)
        except ValueError:
            port = None
        return name.lower(), port
    return host, None


def site_for_host(host: str) -> CMSSite | None:
    """Retrouve le site CMS associé à un nom d'hôte.

    Deux modes sont supportés :
    - un domaine personnalisé renseigné dans ``CMSSite.domain`` ;
    - un sous-domaine de ``TARIKU_PUBLIC_BASE_DOMAIN`` dont le premier
      label correspond au slug du site.
    """
    name = (host or "").split(":")[0].strip(".").lower()
    if not name:
        return None

    base = _base_domain()

    # Domaine personnalisé exact (ex. tariku.djengoo.com, miit.mon-musee.fr).
    # On le résout avant le contrôle du domaine racine : le domaine principal
    # peut ainsi servir la landing page CMS du musée tout en gardant le
    # backoffice React sur ses routes dédiées (/backoffice, /login…).
    custom = (
        CMSSite.objects.select_related("museum", "logo_asset", "favicon_asset")
        .filter(
            domain__iexact=name,
            status=CMSSite.Status.ACTIVE,
            museum__status="ACTIVE",
        )
        .first()
    )
    if custom is not None:
        return custom

    if name == base or name in RESERVED_SUBDOMAINS:
        return None

    suffix = f".{base}"
    if not name.endswith(suffix):
        return None
    label = name[: -len(suffix)]
    if not label or "." in label or label in RESERVED_SUBDOMAINS:
        return None

    return (
        CMSSite.objects.select_related("museum", "logo_asset", "favicon_asset")
        .filter(
            slug__iexact=label,
            status=CMSSite.Status.ACTIVE,
            museum__status="ACTIVE",
        )
        .first()
    )


def public_host(site: CMSSite) -> str:
    domain, _port = _split_domain(site.domain)
    if domain:
        return domain
    return f"{site.slug}.{_base_domain()}"


def public_url(request: HttpRequest, site: CMSSite, path: str = "/") -> str:
    """Construit l'URL absolue d'un site CMS sur son sous-domaine."""
    host = public_host(site)
    custom_domain, domain_port = _split_domain(site.domain)
    _request_name, request_port = _request_host(request)

    configured_port = str(getattr(settings, "TARIKU_PUBLIC_PORT", "") or "").strip()
    port: int | None = None
    if configured_port.isdigit():
        port = int(configured_port)
    elif domain_port:
        port = domain_port
    elif not custom_domain and request_port and request_port not in (80, 443):
        port = request_port

    scheme = getattr(settings, "TARIKU_PUBLIC_SCHEME", "") or request.scheme or "http"
    if port and not ((scheme == "http" and port == 80) or (scheme == "https" and port == 443)):
        host = f"{host}:{port}"
    if not path.startswith("/"):
        path = f"/{path}"
    return f"{scheme}://{host}{path}"
