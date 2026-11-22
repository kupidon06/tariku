from __future__ import annotations

import re


def rewrite_museum_url(url: str, site_slug: str) -> str:
    """Supprime l'ancien préfixe /m/<slug> sur le sous-domaine du musée."""
    prefix = f"/m/{site_slug}"
    if url == prefix or url.startswith(f"{prefix}?"):
        return "/museum" + url[len(prefix) :]
    if url in {prefix, f"{prefix}/"}:
        return "/museum"
    if url.startswith(f"{prefix}/"):
        return url[len(prefix) :]
    return url


def rewrite_museum_links(html: str, site_slug: str) -> str:
    if not html or not site_slug:
        return html
    pattern = re.compile(
        r'(?P<attr>href|action)\s*=\s*(?P<quote>["\'])(?P<url>'
        + re.escape(f"/m/{site_slug}")
        + r'(?:[/?#][^"\']*)?)(?P=quote)',
        re.IGNORECASE,
    )

    def replace(match: re.Match[str]) -> str:
        return (
            f'{match.group("attr")}={match.group("quote")}'
            f'{rewrite_museum_url(match.group("url"), site_slug)}'
            f'{match.group("quote")}'
        )

    return pattern.sub(replace, html)
