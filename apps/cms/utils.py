from __future__ import annotations

import re
from urllib.parse import urlparse

RESERVED_FIRST_SEGMENTS = {
    "api",
    "admin",
    "backoffice",
    "login",
    "register",
    "onboarding",
    "m",
    "museum",
    "ar",
    "scan",
    "visit",
    "tickets",
    "activities",
    "bookings",
    "invite",
    "media",
    "static",
    "assets",
    "health",
    "site",
    "favicon.ico",
    "robots.txt",
    "sitemap.xml",
}


def normalize_route_path(value: str | None, *, is_home: bool = False) -> str:
    """Normalise une route CMS en chemin absolu simple."""
    raw = (value or "").strip()
    if not raw:
        return "/"
    parsed = urlparse(raw)
    path = parsed.path if parsed.scheme or parsed.netloc else raw
    path = path.replace("\\", "/")
    path = re.sub(r"/+", "/", path)
    if not path.startswith("/"):
        path = f"/{path}"
    if len(path) > 1 and path.endswith("/"):
        path = path.rstrip("/")
    if path == "/" and not is_home:
        return "/"
    if ".." in path.split("/"):
        raise ValueError("La route ne peut pas contenir '..'.")
    if any(ord(char) < 32 for char in path):
        raise ValueError("La route contient des caractères invalides.")
    return path or "/"


def first_segment(path: str) -> str:
    return normalize_route_path(path).strip("/").split("/")[0].lower()


def validate_public_route(path: str, *, is_home: bool = False) -> str:
    normalized = normalize_route_path(path, is_home=is_home)
    if normalized != "/":
        segment = first_segment(normalized)
        if segment in RESERVED_FIRST_SEGMENTS:
            raise ValueError(f"Le préfixe « {segment} » est réservé par TARIKU.")
    return normalized


def page_path(slug: str, parent_path: str | None = None) -> str:
    slug = (slug or "").strip("/")
    if not slug:
        return "/"
    parent = normalize_route_path(parent_path) if parent_path else "/"
    if parent == "/":
        return f"/{slug}"
    return f"{parent}/{slug}"
