"""Services IA : contexte réel, validation, quotas et journalisation."""
from __future__ import annotations

import json
import time
from datetime import date

from django.conf import settings
from django.core.cache import cache
from django.utils import timezone

from apps.cms.models import CMSPage, CMSSite
from apps.cms.permissions import can_edit_site
from apps.tariku.models import Artwork, Museum, MuseumMember
from apps.tariku.permissions import has_permission
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from .models import AIConversation, AIGeneration, AIMessage
from .prompts import ARTWORK_SYSTEM, ASSISTANT_SYSTEM, BUILDER_SYSTEM, TEXT_REWRITE_SYSTEM
from .providers import AIProviderError, get_provider, provider_status
from .schemas import (
    AIResponseValidationError,
    parse_json_object,
    render_builder_html,
    validate_artwork_suggestion,
    validate_builder_page,
)

ARTWORK_FIELDS = {
    "title",
    "short_description",
    "description",
    "history",
    "origin",
    "period",
    "creator",
    "materials",
    "dimensions",
}
LANGUAGES = {"fr": "français", "en": "anglais", "ru": "russe"}


def quota_key(user_id, museum_id) -> str:
    return f"ai:quota:{date.today().isoformat()}:{museum_id}:{user_id}"


def used_today(user_id, museum_id) -> int:
    try:
        return int(cache.get(quota_key(user_id, museum_id), 0) or 0)
    except (TypeError, ValueError):
        return 0


def remaining_today(user_id, museum_id) -> int:
    limit = int(getattr(settings, "AI_DAILY_LIMIT", 200))
    return max(0, limit - used_today(user_id, museum_id))


def _consume_quota(user_id, museum_id) -> int:
    limit = int(getattr(settings, "AI_DAILY_LIMIT", 200))
    key = quota_key(user_id, museum_id)
    try:
        cache.add(key, 0, timeout=86400)
        used = cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=86400)
        used = 1
    if used > limit:
        raise AIProviderError(
            "ai_daily_limit",
            f"Limite quotidienne IA atteinte ({limit} générations). Réessayez demain.",
            429,
        )
    return max(0, limit - used)


def museum_for_user(user, museum_id, *, permission: str | None = None) -> Museum:
    museum = Museum.objects.filter(pk=museum_id, status=Museum.Status.ACTIVE).first()
    if museum is None:
        raise NotFound("Musée introuvable.")
    membership = MuseumMember.objects.filter(
        user=user, museum=museum, is_active=True
    ).exists()
    if not membership:
        raise PermissionDenied("Vous n'avez pas accès à ce musée.")
    if permission and not has_permission(user, museum, permission):
        raise PermissionDenied("Vous n'avez pas le droit requis pour utiliser l'IA.")
    return museum


def site_for_user(user, site_id, *, museum_id=None) -> CMSSite:
    site = (
        CMSSite.objects.select_related("museum")
        .filter(pk=site_id)
        .first()
    )
    if site is None:
        raise NotFound("Site CMS introuvable.")
    if museum_id and str(site.museum_id) != str(museum_id):
        raise ValidationError({"site_id": "Ce site n'appartient pas à ce musée."})
    if not can_edit_site(user, site):
        raise PermissionDenied("Droits éditeur requis pour utiliser l'IA sur ce site.")
    return site


def _truncate(value, max_len: int) -> str:
    return str(value or "").strip()[:max_len]


def _usage_value(usage: dict, key: str) -> int:
    try:
        return max(0, int((usage or {}).get(key, 0) or 0))
    except (TypeError, ValueError):
        return 0


def _log_generation(
    *,
    museum: Museum,
    user,
    kind: str,
    instruction: str,
    provider: str,
    model: str,
    duration_ms: int,
    status: str,
    response: dict | None = None,
    error: str = "",
    usage: dict | None = None,
) -> AIGeneration:
    return AIGeneration.objects.create(
        museum=museum,
        user=user if getattr(user, "is_authenticated", False) else None,
        kind=kind,
        status=status,
        provider=_truncate(provider, 32),
        model=_truncate(model, 80),
        instruction=_truncate(instruction, 8000),
        response=response or {},
        error=_truncate(error, 4000),
        prompt_tokens=_usage_value(usage or {}, "prompt_tokens"),
        completion_tokens=_usage_value(usage or {}, "completion_tokens"),
        duration_ms=max(0, int(duration_ms)),
    )


def _cover_url(artwork: Artwork, request) -> str:
    media_list = list(artwork.media.all())
    media = next(
        (item for item in media_list if item.is_cover),
        None,
    ) or next(
        (item for item in media_list if item.kind in {"IMAGE", "PANORAMA"}),
        None,
    )
    if media is None or not getattr(media, "file", None):
        return ""
    try:
        url = media.file.url
    except ValueError:
        return ""
    return request.build_absolute_uri(url) if request else url


def _artwork_payload(artwork: Artwork) -> dict:
    return {
        "id": str(artwork.pk),
        "title": artwork.title,
        "short_description": artwork.short_description,
        "description": artwork.description,
        "history": artwork.history,
        "origin": artwork.origin,
        "period": artwork.period,
        "creator": artwork.creator,
        "materials": artwork.materials,
        "dimensions": artwork.dimensions,
        "inventory_number": artwork.inventory_number,
        "collection": artwork.collection.name if artwork.collection_id else "",
    }


def _museum_payload(museum: Museum) -> dict:
    return {
        "id": str(museum.pk),
        "display_name": museum.display_name,
        "legal_name": museum.legal_name,
        "short_description": museum.short_description,
        "description": museum.description,
        "city": museum.city,
        "country": museum.country,
        "website": museum.website,
        "default_language": museum.default_language,
    }


def _builder_context(site: CMSSite, request) -> tuple[dict, dict, set[str], set[str], set[str]]:
    museum = site.museum
    limit = int(getattr(settings, "AI_MAX_ARTWORKS_CONTEXT", 30))
    artworks = (
        Artwork.objects.filter(museum=museum)
        .select_related("collection")
        .prefetch_related("media")
        .order_by("-is_featured", "title")[:limit]
    )
    artwork_map: dict[str, dict] = {}
    allowed_ids: set[str] = set()
    allowed_images: set[str] = set()
    for artwork in artworks:
        cover = _cover_url(artwork, request)
        artwork_map[str(artwork.pk)] = {
            "id": str(artwork.pk),
            "title": artwork.title,
            "creator": artwork.creator,
            "period": artwork.period,
            "collection": artwork.collection.name if artwork.collection_id else "",
            "cover_url": cover,
        }
        allowed_ids.add(str(artwork.pk))
        if cover:
            allowed_images.add(cover)
    stats = {
        "artworks": str(museum.artworks.count()),
        "collections": str(museum.collections.count()),
        "cms_pages": str(site.pages.count()),
        "published_cms_pages": str(
            site.pages.filter(status=CMSPage.Status.PUBLISHED).count()
        ),
    }
    allowed_stats = set(stats.values())
    context = {
        "museum": _museum_payload(museum),
        "site": {"name": site.name, "slug": site.slug, "default_locale": site.default_locale},
        "artworks": list(artwork_map.values()),
        "stats": stats,
    }
    return context, artwork_map, allowed_ids, allowed_stats, allowed_images


def _ensure_configured() -> dict:
    status = provider_status()
    if not status.get("configured"):
        raise AIProviderError(
            "ai_not_configured",
            "L'IA n'est pas configurée. Contactez l'administrateur.",
            503,
        )
    return status


def _run_json_generation(
    *,
    museum: Museum,
    user,
    kind: str,
    instruction: str,
    system_prompt: str,
    user_prompt: str,
    validator,
    temperature: float = 0.2,
    max_tokens: int = 2200,
):
    _ensure_configured()
    remaining = remaining_today(user.pk, museum.pk)
    if remaining <= 0:
        raise AIProviderError(
            "ai_daily_limit",
            "Limite quotidienne IA atteinte. Réessayez demain.",
            429,
        )
    provider = get_provider()
    started = time.monotonic()
    try:
        result = provider.chat(
            [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt[: int(getattr(settings, "AI_MAX_INPUT_CHARS", 14000))]},
            ],
            temperature=temperature,
            max_tokens=max_tokens,
            json_mode=True,
        )
        parsed = parse_json_object(result.content)
        cleaned = validator(parsed)
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=kind,
            instruction=instruction,
            provider=result.provider,
            model=result.model,
            duration_ms=duration_ms,
            status=AIGeneration.Status.SUCCESS,
            response=cleaned,
            usage=result.usage,
        )
        remaining = _consume_quota(user.pk, museum.pk)
        return cleaned, result, remaining
    except AIResponseValidationError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=kind,
            instruction=instruction,
            provider=getattr(provider, "provider", ""),
            model=getattr(getattr(provider, "config", None), "model", ""),
            duration_ms=duration_ms,
            status=AIGeneration.Status.FAILED,
            error=f"validation: {exc.detail}",
        )
        raise AIProviderError("ai_invalid_response", exc.detail, 502) from exc
    except AIProviderError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=kind,
            instruction=instruction,
            provider=getattr(provider, "provider", ""),
            model=getattr(getattr(provider, "config", None), "model", ""),
            duration_ms=duration_ms,
            status=AIGeneration.Status.FAILED,
            error=f"{exc.code}: {exc.detail}",
        )
        raise


def suggest_artwork(
    *,
    museum: Museum,
    user,
    artwork: Artwork | None,
    task: str,
    instruction: str = "",
    target_language: str = "fr",
    fields: dict | None = None,
):
    _ensure_configured()
    current = _artwork_payload(artwork) if artwork else {}
    for key, value in (fields or {}).items():
        if key in ARTWORK_FIELDS and isinstance(value, str):
            current[key] = value[:4000]
    language = LANGUAGES.get(target_language, "français")
    if task == "translate":
        task_instruction = (
            f"Traduis tous les champs textuels existants vers le {language}. "
            "Conserve les noms propres, les dates et les références. "
            "N'ajoute aucune information absente et ne complète pas les champs vides."
        )
    elif task == "check":
        task_instruction = (
            "Vérifie la fiche existante : signale les incohérences, les informations "
            "manquantes et les formulations risquées dans warnings et missing_fields. "
            "Ne présente aucune identification ou datation comme certaine sans source."
        )
    else:
        task_instruction = (
            "Améliore le titre, la description courte, la description HTML et les champs "
            "documentaires existants. Tu peux proposer une reformulation, mais tu ne dois "
            "jamais inventer une date, un auteur, une provenance, une matière ou une identification. "
            "Laisse vides les champs non fournis et liste-les dans missing_fields."
        )
    payload = {
        "museum": _museum_payload(museum),
        "artwork": current,
        "task": task,
        "target_language": language,
        "task_instruction": task_instruction,
        "user_instruction": _truncate(instruction, 2000),
    }
    user_prompt = (
        "Voici les données réelles. Traite uniquement ces données.\n"
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + "\nRéponds uniquement avec l'objet JSON demandé."
    )

    def validator(parsed: dict) -> dict:
        return validate_artwork_suggestion(parsed)

    cleaned, result, remaining = _run_json_generation(
        museum=museum,
        user=user,
        kind=AIGeneration.Kind.ARTWORK_TEXT,
        instruction=f"{task}: {instruction}"[:8000],
        system_prompt=ARTWORK_SYSTEM,
        user_prompt=user_prompt,
        validator=validator,
        temperature=0.2,
        max_tokens=min(int(getattr(settings, "AI_MAX_TOKENS", 2400)), 2400),
    )
    return {
        "suggestion": cleaned,
        "remaining": remaining,
        "vision_available": provider_status().get("vision_available", False),
    }


def generate_builder_page(
    *,
    museum: Museum,
    user,
    site: CMSSite,
    page: CMSPage | None,
    prompt: str,
    request=None,
):
    _ensure_configured()
    context, artwork_map, allowed_ids, allowed_stats, allowed_images = _builder_context(
        site, request
    )
    payload = {
        **context,
        "page": (
            {
                "id": str(page.pk),
                "title": page.title,
                "status": page.status,
                "slug": page.slug,
            }
            if page
            else None
        ),
        "user_prompt": _truncate(prompt, 2500),
        "constraints": {
            "no_html": True,
            "no_css": True,
            "no_javascript": True,
            "allowed_section_types": [
                "hero",
                "text",
                "grid",
                "gallery",
                "quote",
                "cta",
                "stats",
                "image",
                "divider",
            ],
            "max_sections": 14,
            "gallery_ids": sorted(allowed_ids),
            "stats_values": sorted(allowed_stats),
            "image_urls": sorted(allowed_images),
        },
    }
    user_prompt = (
        "Voici le contexte réel du musée et la demande de page. "
        "N'invente aucune œuvre, aucun chiffre et aucune information. "
        "Utilise uniquement les identifiants et URL fournis.\n"
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + "\nRéponds uniquement avec l'objet JSON demandé."
    )

    def validator(parsed: dict) -> dict:
        data = validate_builder_page(
            parsed,
            allowed_artwork_ids=allowed_ids,
            allowed_stats=allowed_stats,
            allowed_image_urls=allowed_images,
        )
        data["html"] = render_builder_html(data, artwork_map)
        return data

    cleaned, result, remaining = _run_json_generation(
        museum=museum,
        user=user,
        kind=AIGeneration.Kind.BUILDER_PAGE,
        instruction=prompt,
        system_prompt=BUILDER_SYSTEM,
        user_prompt=user_prompt,
        validator=validator,
        temperature=0.35,
        max_tokens=min(int(getattr(settings, "AI_MAX_TOKENS", 2400)), 3000),
    )
    return {
        "suggestion": {
            key: value for key, value in cleaned.items() if key != "html"
        },
        "html": cleaned["html"],
        "page_status": page.status if page else None,
        "requires_explicit_save": True,
        "remaining": remaining,
    }


def test_connection(*, museum: Museum, user) -> dict:
    _ensure_configured()
    provider = get_provider()
    started = time.monotonic()
    result = provider.chat(
        [
            {
                "role": "system",
                "content": "Tu es un test de connexion. Réponds uniquement par OK.",
            },
            {"role": "user", "content": "Réponds uniquement : OK"},
        ],
        temperature=0,
        max_tokens=16,
        json_mode=False,
    )
    return {
        "ok": True,
        "reply": (result.content or "").strip()[:200],
        "latency_ms": int((time.monotonic() - started) * 1000),
    }


def _assistant_context(museum: Museum) -> dict:
    artworks = (
        museum.artworks.select_related("collection")
        .order_by("-updated_at")[:8]
    )
    collections = museum.collections.order_by("name")[:12]
    site = CMSSite.objects.filter(museum=museum, is_default=True).first()
    pages = site.pages.all() if site else CMSPage.objects.none()
    return {
        "museum": _museum_payload(museum),
        "stats": {
            "artworks": museum.artworks.count(),
            "published_artworks": museum.artworks.filter(
                status=Artwork.Status.PUBLISHED
            ).count(),
            "collections": museum.collections.count(),
            "bookings": museum.bookings.count(),
            "cms_pages": pages.count(),
            "cms_drafts": pages.filter(status=CMSPage.Status.DRAFT).count(),
            "cms_published": pages.filter(status=CMSPage.Status.PUBLISHED).count(),
        },
        "recent_artworks": [
            {
                "title": artwork.title,
                "creator": artwork.creator,
                "status": artwork.status,
                "collection": artwork.collection.name if artwork.collection_id else "",
            }
            for artwork in artworks
        ],
        "collections": [
            {"name": collection.name, "description": _truncate(collection.description, 300)}
            for collection in collections
        ],
        "recent_pages": [
            {"title": page.title, "status": page.status, "slug": page.slug}
            for page in pages.order_by("-updated_at")[:8]
        ],
    }


def answer_assistant(
    *,
    museum: Museum,
    user,
    message: str,
    conversation_id: str | None = None,
):
    _ensure_configured()
    remaining = remaining_today(user.pk, museum.pk)
    if remaining <= 0:
        raise AIProviderError(
            "ai_daily_limit",
            "Limite quotidienne IA atteinte. Réessayez demain.",
            429,
        )
    conversation = None
    if conversation_id:
        conversation = AIConversation.objects.filter(
            pk=conversation_id, museum=museum, user=user
        ).first()
        if conversation is None:
            raise NotFound("Conversation IA introuvable.")
    message = _truncate(message, 2000)
    if not message:
        raise ValidationError({"message": "Écrivez une question."})
    context = _assistant_context(museum)
    user_prompt = (
        "Contexte réel du musée (ne pas inventer au-delà) :\n"
        + json.dumps(context, ensure_ascii=False, indent=2)
        + "\n\nQuestion de l'utilisateur :\n"
        + message
    )
    provider = get_provider()
    started = time.monotonic()
    try:
        result = provider.chat(
            [
                {"role": "system", "content": ASSISTANT_SYSTEM},
                {
                    "role": "user",
                    "content": user_prompt[
                        : int(getattr(settings, "AI_MAX_INPUT_CHARS", 14000))
                    ],
                },
            ],
            temperature=0.25,
            max_tokens=min(int(getattr(settings, "AI_MAX_TOKENS", 2400)), 1200),
            json_mode=False,
        )
        answer = (result.content or "").strip()
        if not answer:
            raise AIProviderError("ai_empty_response", "Réponse IA vide.", 502)
        duration_ms = int((time.monotonic() - started) * 1000)
        if conversation is None:
            conversation = AIConversation.objects.create(
                museum=museum,
                user=user,
                title=message[:200],
            )
        AIMessage.objects.create(
            conversation=conversation,
            role=AIMessage.Role.USER,
            content=message,
        )
        AIMessage.objects.create(
            conversation=conversation,
            role=AIMessage.Role.ASSISTANT,
            content=answer,
        )
        conversation.last_message_at = timezone.now()
        conversation.save(update_fields=["last_message_at", "updated_at"])
        _log_generation(
            museum=museum,
            user=user,
            kind=AIGeneration.Kind.ASSISTANT,
            instruction=message,
            provider=result.provider,
            model=result.model,
            duration_ms=duration_ms,
            status=AIGeneration.Status.SUCCESS,
            response={"answer": answer[:8000]},
            usage=result.usage,
        )
        remaining = _consume_quota(user.pk, museum.pk)
        return {
            "answer": answer,
            "conversation_id": str(conversation.pk),
            "remaining": remaining,
        }
    except AIProviderError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=AIGeneration.Kind.ASSISTANT,
            instruction=message,
            provider=getattr(provider, "provider", ""),
            model=getattr(getattr(provider, "config", None), "model", ""),
            duration_ms=duration_ms,
            status=AIGeneration.Status.FAILED,
            error=f"{exc.code}: {exc.detail}",
        )
        raise


def rewrite_text(
    *,
    museum: Museum,
    user,
    text: str,
    action: str = "reformulate",
    target_language: str = "en",
    artwork: Artwork | None = None,
):
    _ensure_configured()
    remaining = remaining_today(user.pk, museum.pk)
    if remaining <= 0:
        raise AIProviderError(
            "ai_daily_limit",
            "Limite quotidienne IA atteinte. Réessayez demain.",
            429,
        )
    language = LANGUAGES.get(target_language, "anglais")
    if action == "fix":
        instruction = (
            "Corrige uniquement l'orthographe, la grammaire et la ponctuation. "
            "Garde le sens, le ton et les faits."
        )
    elif action == "translate":
        instruction = (
            f"Traduis le texte vers le {language}. "
            "Conserve les noms propres, les dates et les références."
        )
    else:
        instruction = (
            "Reformule le texte pour le rendre plus clair, naturel et professionnel. "
            "Garde exactement le même sens et les mêmes faits."
        )
    context = {
        "museum": _museum_payload(museum),
        "artwork": (
            {
                "title": artwork.title,
                "creator": artwork.creator,
                "period": artwork.period,
                "materials": artwork.materials,
            }
            if artwork
            else None
        ),
        "instruction": instruction,
        "selected_text": text,
    }
    user_prompt = (
        "Réécris le texte sélectionné selon l'instruction. "
        "Ne réponds qu'avec le texte final.\n"
        + json.dumps(context, ensure_ascii=False, indent=2)
    )
    provider = get_provider()
    started = time.monotonic()
    try:
        result = provider.chat(
            [
                {"role": "system", "content": TEXT_REWRITE_SYSTEM},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.25,
            max_tokens=1200,
            json_mode=False,
        )
        rewritten = (result.content or "").strip()
        if rewritten.startswith("```"):
            rewritten = rewritten.strip("`").strip()
        rewritten = rewritten.strip().strip('"').strip("'").strip()
        if not rewritten:
            raise AIProviderError("ai_empty_response", "La reformulation est vide.", 502)
        if len(rewritten) > 8000:
            rewritten = rewritten[:8000].rstrip()
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=AIGeneration.Kind.ARTWORK_TEXT,
            instruction=f"{action}: {text}"[:8000],
            provider=result.provider,
            model=result.model,
            duration_ms=duration_ms,
            status=AIGeneration.Status.SUCCESS,
            response={"text": rewritten},
            usage=result.usage,
        )
        remaining = _consume_quota(user.pk, museum.pk)
        return {
            "text": rewritten,
            "remaining": remaining,
        }
    except AIProviderError as exc:
        duration_ms = int((time.monotonic() - started) * 1000)
        _log_generation(
            museum=museum,
            user=user,
            kind=AIGeneration.Kind.ARTWORK_TEXT,
            instruction=f"{action}: {text}"[:8000],
            provider=getattr(provider, "provider", ""),
            model=getattr(getattr(provider, "config", None), "model", ""),
            duration_ms=duration_ms,
            status=AIGeneration.Status.FAILED,
            error=f"{exc.code}: {exc.detail}",
        )
        raise
