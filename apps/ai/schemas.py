"""Validation stricte des sorties IA et rendu serveur du HTML du builder."""
from __future__ import annotations

import json
import re
from html import escape

from apps.cms.sanitization import sanitize_html

SECTION_TYPES = {
    "hero",
    "text",
    "grid",
    "gallery",
    "quote",
    "cta",
    "stats",
    "image",
    "divider",
}
MAX_SECTIONS = 14


class AIResponseValidationError(Exception):
    def __init__(self, detail: str):
        super().__init__(detail)
        self.detail = detail


def parse_json_object(content: str) -> dict:
    text = (content or "").strip()
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text)
    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        raise AIResponseValidationError("La réponse IA ne contient pas d'objet JSON.")
    try:
        data = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise AIResponseValidationError("La réponse IA n'est pas un JSON valide.") from exc
    if not isinstance(data, dict):
        raise AIResponseValidationError("La réponse IA doit être un objet JSON.")
    return data


def _text(value, max_len=2000) -> str:
    if value is None:
        return ""
    return str(value).strip()[:max_len]


def _string_list(value, max_items=20, max_len=80) -> list[str]:
    if not isinstance(value, list):
        return []
    return [_text(item, max_len) for item in value if _text(item, max_len)][:max_items]


def validate_artwork_suggestion(data: dict) -> dict:
    description = sanitize_html(_text(data.get("description_html"), 12000))
    confidence = data.get("confidence", 0)
    try:
        confidence = max(0.0, min(1.0, float(confidence)))
    except (TypeError, ValueError):
        confidence = 0.0
    return {
        "title": _text(data.get("title"), 240),
        "short_description": _text(data.get("short_description"), 300),
        "description_html": description,
        "category": _text(data.get("category"), 120),
        "object_type": _text(data.get("object_type"), 120),
        "period": _text(data.get("period"), 160),
        "date_range": _text(data.get("date_range"), 120),
        "creator": _text(data.get("creator"), 200),
        "materials": _text(data.get("materials"), 200),
        "dimensions": _text(data.get("dimensions"), 160),
        "provenance": _text(data.get("provenance"), 1000),
        "historical_context": _text(data.get("historical_context"), 4000),
        "keywords": _string_list(data.get("keywords")),
        "missing_fields": _string_list(data.get("missing_fields")),
        "warnings": _string_list(data.get("warnings")),
        "confidence": round(confidence, 2),
    }


def _slug(value: str) -> str:
    value = _text(value, 120).lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value[:100]


def _valid_url(value: str) -> str:
    value = _text(value, 500)
    if value.startswith(("http://", "https://", "/")):
        return value
    return ""


def _section(
    raw: dict,
    allowed_artwork_ids: set[str],
    allowed_stats: set[str] | None = None,
    allowed_image_urls: set[str] | None = None,
) -> dict | None:
    if not isinstance(raw, dict):
        return None
    kind = _text(raw.get("type"), 24).lower()
    if kind not in SECTION_TYPES:
        return None
    if kind == "hero":
        return {
            "type": "hero",
            "kicker": _text(raw.get("kicker"), 80),
            "title": _text(raw.get("title"), 240),
            "text": _text(raw.get("text"), 1200),
        }
    if kind == "text":
        return {
            "type": "text",
            "title": _text(raw.get("title"), 240),
            "text": _text(raw.get("text"), 4000),
        }
    if kind == "grid":
        items = raw.get("items") if isinstance(raw.get("items"), list) else []
        return {
            "type": "grid",
            "title": _text(raw.get("title"), 240),
            "items": [
                {
                    "number": _text(item.get("number"), 12),
                    "title": _text(item.get("title"), 160),
                    "text": _text(item.get("text"), 800),
                }
                for item in items[:6]
                if isinstance(item, dict)
            ],
        }
    if kind == "gallery":
        ids = raw.get("artwork_ids") if isinstance(raw.get("artwork_ids"), list) else []
        safe_ids = [str(item) for item in ids if str(item) in allowed_artwork_ids][:12]
        return {"type": "gallery", "title": _text(raw.get("title"), 240), "artwork_ids": safe_ids}
    if kind == "quote":
        return {
            "type": "quote",
            "text": _text(raw.get("text"), 2000),
            "author": _text(raw.get("author"), 160),
        }
    if kind == "cta":
        return {
            "type": "cta",
            "title": _text(raw.get("title"), 240),
            "text": _text(raw.get("text"), 1200),
            "label": _text(raw.get("label"), 80) or "En savoir plus",
            "url": _valid_url(raw.get("url")) or "#",
        }
    if kind == "stats":
        items = raw.get("items") if isinstance(raw.get("items"), list) else []
        cleaned = [
            {
                "value": _text(item.get("value"), 40),
                "label": _text(item.get("label"), 120),
            }
            for item in items[:6]
            if isinstance(item, dict)
        ]
        if allowed_stats is not None:
            cleaned = [item for item in cleaned if item["value"] in allowed_stats]
        if not cleaned:
            return None
        return {"type": "stats", "items": cleaned}
    if kind == "image":
        url = _valid_url(raw.get("url"))
        if not url or (
            allowed_image_urls is not None and url not in allowed_image_urls
        ):
            return None
        return {
            "type": "image",
            "url": url,
            "alt": _text(raw.get("alt"), 300),
            "caption": _text(raw.get("caption"), 300),
        }
    return {"type": "divider"}


def validate_builder_page(
    data: dict,
    *,
    allowed_artwork_ids: set[str],
    allowed_stats: set[str] | None = None,
    allowed_image_urls: set[str] | None = None,
) -> dict:
    sections_raw = data.get("sections") if isinstance(data.get("sections"), list) else []
    sections = [
        section
        for section in (
            _section(
                item,
                allowed_artwork_ids,
                allowed_stats=allowed_stats,
                allowed_image_urls=allowed_image_urls,
            )
            for item in sections_raw[:MAX_SECTIONS]
        )
        if section
    ]
    if not sections:
        raise AIResponseValidationError("La page générée ne contient aucune section valide.")
    title = _text(data.get("title"), 240) or "Nouvelle page"
    return {
        "title": title,
        "slug": _slug(data.get("slug") or title),
        "meta_title": _text(data.get("meta_title"), 240),
        "meta_description": _text(data.get("meta_description"), 500),
        "sections": sections,
    }


def render_builder_html(data: dict, artworks: dict[str, object]) -> str:
    parts: list[str] = []
    for section in data.get("sections", []):
        kind = section["type"]
        if kind == "hero":
            parts.append(
                '<section class="cms-hero"><div class="cms-hero-inner">'
                + (f'<p class="cms-kicker">{escape(section.get("kicker", ""))}</p>' if section.get("kicker") else "")
                + f'<h1>{escape(section.get("title", ""))}</h1>'
                + (f'<p class="cms-lead">{escape(section.get("text", ""))}</p>' if section.get("text") else "")
                + "</div></section>"
            )
        elif kind == "text":
            parts.append(
                '<section class="cms-section"><div class="cms-container">'
                + (f'<h2>{escape(section.get("title", ""))}</h2>' if section.get("title") else "")
                + f'<p>{escape(section.get("text", ""))}</p>'
                + "</div></section>"
            )
        elif kind == "grid":
            cards = "".join(
                '<article class="cms-card">'
                + (f'<span class="number">{escape(item.get("number", ""))}</span>' if item.get("number") else "")
                + f'<h2>{escape(item.get("title", ""))}</h2><p>{escape(item.get("text", ""))}</p>'
                + "</article>"
                for item in section.get("items", [])
            )
            parts.append(
                '<section class="cms-section"><div class="cms-container">'
                + (f'<h2>{escape(section.get("title", ""))}</h2>' if section.get("title") else "")
                + f'<div class="cms-grid">{cards}</div></div></section>'
            )
        elif kind == "gallery":
            images = []
            for artwork_id in section.get("artwork_ids", []):
                artwork = artworks.get(artwork_id)
                if not artwork:
                    continue
                if isinstance(artwork, dict):
                    url = artwork.get("cover_url") or ""
                    title = artwork.get("title") or ""
                else:
                    url = getattr(artwork, "cover_url", "") or ""
                    title = getattr(artwork, "title", "") or ""
                    if not url:
                        media = getattr(artwork, "_cover_media", None)
                        url = media.file_url if media else ""
                if not url:
                    continue
                images.append(
                    f'<img src="{escape(url, quote=True)}" alt="{escape(title, quote=True)}" style="width:100%;border-radius:12px;" />'
                )
            if images:
                parts.append(
                    '<section class="cms-section"><div class="cms-container">'
                    + (f'<h2>{escape(section.get("title", ""))}</h2>' if section.get("title") else "")
                    + f'<div class="cms-grid">{"".join(images)}</div></div></section>'
                )
        elif kind == "quote":
            parts.append(
                '<section class="cms-section"><div class="cms-container"><blockquote class="cms-quote">'
                + escape(section.get("text", ""))
                + (f'<footer>— {escape(section.get("author", ""))}</footer>' if section.get("author") else "")
                + "</blockquote></div></section>"
            )
        elif kind == "cta":
            parts.append(
                '<section class="cms-section"><div class="cms-container"><div class="cms-card" style="text-align:center;">'
                + f'<h2>{escape(section.get("title", ""))}</h2>'
                + (f'<p>{escape(section.get("text", ""))}</p>' if section.get("text") else "")
                + f'<div class="cms-actions" style="justify-content:center;"><a class="cms-button" href="{escape(section.get("url", "#"), quote=True)}">{escape(section.get("label", "En savoir plus"))}</a></div>'
                + "</div></div></section>"
            )
        elif kind == "stats":
            cards = "".join(
                f'<article class="cms-card"><h2>{escape(item.get("value", ""))}</h2><p>{escape(item.get("label", ""))}</p></article>'
                for item in section.get("items", [])
            )
            if cards:
                parts.append(f'<section class="cms-section"><div class="cms-container"><div class="cms-grid">{cards}</div></div></section>')
        elif kind == "image":
            if section.get("url"):
                parts.append(
                    '<section class="cms-section"><div class="cms-container">'
                    + f'<img src="{escape(section["url"], quote=True)}" alt="{escape(section.get("alt", ""), quote=True)}" style="max-width:100%;border-radius:16px;" />'
                    + (f'<p class="cms-kicker">{escape(section.get("caption", ""))}</p>' if section.get("caption") else "")
                    + "</div></section>"
                )
        else:
            parts.append('<div class="cms-container"><div class="cms-divider"></div></div>')
    return sanitize_html("".join(parts))
