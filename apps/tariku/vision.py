"""Recherche visuelle des œuvres — pipeline aligné sur Djengoo Market.

Modèle : CLIP ViT-B/32 ONNX, vecteur 512D + pHash.
Recherche : similarité cosinus sur les embeddings de référence.
Décision : pHash proche = exact, sinon cosinus >= seuil.

Seule adaptation par rapport au pipeline Market : chaque image de référence
produit plusieurs recadrages (image entière, centre, quatre zones). Cela permet
de reconnaître une œuvre partiellement visible sans ajouter de modèle local
supplémentaire (ORB, FAISS, RANSAC).
"""
from __future__ import annotations

import hashlib
import logging
import math
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

import requests
from django.conf import settings
from django.utils import timezone
from PIL import Image, ImageOps

from .models import Artwork, ArtworkMedia, VisualIndexEntry

logger = logging.getLogger("tariku")

VECTOR_DIMS = 512

REFERENCE_CROPS = (
    (VisualIndexEntry.Crop.FULL, None),
    (VisualIndexEntry.Crop.CENTER, (0.125, 0.125, 0.875, 0.875)),
    (VisualIndexEntry.Crop.TOP_LEFT, (0.0, 0.0, 0.70, 0.70)),
    (VisualIndexEntry.Crop.TOP_RIGHT, (0.30, 0.0, 1.0, 0.70)),
    (VisualIndexEntry.Crop.BOTTOM_LEFT, (0.0, 0.30, 0.70, 1.0)),
    (VisualIndexEntry.Crop.BOTTOM_RIGHT, (0.30, 0.30, 1.0, 1.0)),
)


class VisionUnavailable(Exception):
    """Le service d'embedding est absent, en erreur ou renvoie une réponse invalide."""


@dataclass(frozen=True)
class ImageEmbedding:
    vector: list[float]
    phash: str
    model_version: str
    provider: str


def _open_image(raw: bytes) -> Image.Image:
    image = Image.open(BytesIO(raw))
    image = ImageOps.exif_transpose(image)
    image.verify()
    image = Image.open(BytesIO(raw))
    return ImageOps.exif_transpose(image).convert("RGB")


def _normalise(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(value * value for value in vector))
    if norm <= 0:
        raise VisionUnavailable("Embedding visuel nul.")
    return [value / norm for value in vector]


def cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or not right or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(a * a for a in left))
    right_norm = math.sqrt(sum(b * b for b in right))
    if not left_norm or not right_norm:
        return 0.0
    return dot / (left_norm * right_norm)


def _hamming(left: str, right: str) -> int:
    try:
        return (int(left, 16) ^ int(right, 16)).bit_count()
    except (TypeError, ValueError):
        return 64


def _vision_base_url() -> str:
    return (getattr(settings, "TARIKU_VISION_URL", "") or "").rstrip("/")


def _vision_headers() -> dict[str, str]:
    headers = {}
    if getattr(settings, "TARIKU_VISION_API_KEY", ""):
        headers["X-API-Key"] = settings.TARIKU_VISION_API_KEY
    return headers


def _parse_embedding(payload: dict) -> ImageEmbedding:
    vector = [float(value) for value in payload["vector"]]
    if len(vector) != VECTOR_DIMS:
        raise VisionUnavailable("Embedding visuel invalide (512 dimensions attendues).")
    return ImageEmbedding(
        vector=_normalise(vector),
        phash=str(payload.get("phash") or ""),
        model_version=str(
            payload.get("model_version")
            or getattr(settings, "TARIKU_VISION_MODEL_VERSION", "clip-vit-b32-v1")
        ),
        provider=str(payload.get("provider") or "clip"),
    )


def _remote_embedding(raw: bytes, content_type: str) -> ImageEmbedding:
    base_url = _vision_base_url()
    if not base_url:
        raise VisionUnavailable("Le service de recherche visuelle n'est pas configuré.")
    try:
        response = requests.post(
            f"{base_url}/embed",
            files={"file": ("query-image", raw, content_type or "application/octet-stream")},
            headers=_vision_headers(),
            timeout=getattr(settings, "TARIKU_VISION_TIMEOUT", 15),
        )
    except requests.RequestException as exc:
        raise VisionUnavailable("Le service de recherche visuelle est indisponible.") from exc
    if response.status_code != 200:
        logger.warning("Vision HTTP %s : %s", response.status_code, response.text[:300])
        raise VisionUnavailable("Le service de recherche visuelle a refusé l'image.")
    try:
        return _parse_embedding(response.json())
    except (KeyError, TypeError, ValueError) as exc:
        raise VisionUnavailable("Réponse invalide du service de recherche visuelle.") from exc


def _remote_embeddings_batch(
    images: list[tuple[str, bytes]], content_type: str = "image/jpeg"
) -> list[ImageEmbedding]:
    """Embedde les recadrages en un appel, avec repli séquentiel."""
    if not images:
        return []
    base_url = _vision_base_url()
    if not base_url:
        raise VisionUnavailable("Le service de recherche visuelle n'est pas configuré.")
    files = [
        ("files", (name or f"crop-{index}.jpg", raw, content_type))
        for index, (name, raw) in enumerate(images)
    ]
    try:
        response = requests.post(
            f"{base_url}/embed-batch",
            files=files,
            headers=_vision_headers(),
            timeout=getattr(settings, "TARIKU_VISION_TIMEOUT", 30),
        )
        if response.status_code == 200:
            results = response.json().get("results") or []
            if len(results) == len(images):
                return [_parse_embedding(item) for item in results]
        if response.status_code not in {404, 405}:
            logger.warning(
                "Vision batch HTTP %s : %s", response.status_code, response.text[:300]
            )
    except requests.RequestException:
        logger.warning("Vision batch indisponible, repli séquentiel.", exc_info=True)
    return [_remote_embedding(raw, content_type) for _name, raw in images]


def embed_image(raw: bytes, content_type: str = "image/jpeg") -> ImageEmbedding:
    if not raw:
        raise VisionUnavailable("Image vide.")
    max_bytes = getattr(settings, "TARIKU_VISUAL_MAX_BYTES", 20 * 1024 * 1024)
    if len(raw) > max_bytes:
        raise VisionUnavailable("Image trop volumineuse.")
    try:
        _open_image(raw)
    except Exception as exc:  # noqa: BLE001
        raise VisionUnavailable("Fichier image invalide.") from exc
    return _remote_embedding(raw, content_type)


def _encode_crop(image: Image.Image, box) -> bytes:
    if box is not None:
        width, height = image.size
        left, top, right, bottom = box
        image = image.crop(
            (
                max(0, int(width * left)),
                max(0, int(height * top)),
                min(width, int(width * right)),
                min(height, int(height * bottom)),
            )
        )
    buffer = BytesIO()
    image.convert("RGB").save(buffer, format="JPEG", quality=92)
    return buffer.getvalue()


def _reference_crops(image: Image.Image):
    for crop, box in REFERENCE_CROPS:
        yield crop, _encode_crop(image, box)


def index_media(media: ArtworkMedia, *, force: bool = False) -> bool:
    if media.kind not in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}:
        return False
    if not media.file:
        return False
    try:
        media.file.open("rb")
        raw = media.file.read()
        media.file.close()
    except Exception as exc:  # noqa: BLE001
        media.embedding_error = f"Lecture impossible : {exc}"
        media.save(update_fields=["embedding_error", "updated_at"])
        return False

    checksum = hashlib.sha256(raw).hexdigest()
    expected_model = getattr(
        settings, "TARIKU_VISION_MODEL_VERSION", media.model_version
    )
    if (
        not force
        and media.checksum == checksum
        and media.embedding
        and media.visual_entries.exists()
        and (not expected_model or media.model_version == expected_model)
    ):
        return True

    try:
        image = _open_image(raw)
        crops = list(_reference_crops(image))
        embeddings = _remote_embeddings_batch(
            crops, getattr(media, "mime", "") or "image/jpeg"
        )
        if len(embeddings) != len(crops):
            raise VisionUnavailable("Réponse batch incomplète.")
    except VisionUnavailable as exc:
        media.embedding_error = str(exc)
        media.save(update_fields=["embedding_error", "updated_at"])
        return False
    except Exception as exc:  # noqa: BLE001
        logger.warning("Indexation visuelle impossible pour %s", media.pk, exc_info=True)
        media.embedding_error = f"Indexation impossible : {exc}"
        media.save(update_fields=["embedding_error", "updated_at"])
        return False

    # Remplace les anciennes entrées seulement après un calcul réussi.
    media.visual_entries.all().delete()
    full = embeddings[0]
    media.checksum = checksum
    media.embedding = full.vector
    media.phash = full.phash
    media.model_version = full.model_version
    media.provider = full.provider
    media.embedding_error = ""
    media.indexed_at = timezone.now()
    media.save(
        update_fields=[
            "checksum",
            "embedding",
            "phash",
            "model_version",
            "provider",
            "embedding_error",
            "indexed_at",
            "updated_at",
        ]
    )
    for (crop, _box), embedding in zip(crops, embeddings):
        VisualIndexEntry.objects.create(
            artwork=media.artwork,
            media=media,
            crop=crop,
            vector=embedding.vector,
            model_version=embedding.model_version,
            provider=embedding.provider,
        )
    return True


def ensure_media_embedding(media: ArtworkMedia) -> bool:
    if (
        media.embedding
        and len(media.embedding) == VECTOR_DIMS
        and media.visual_entries.exists()
    ):
        return True
    return index_media(media, force=True)


def _debug_save_query(raw: bytes) -> None:
    debug_dir = getattr(settings, "TARIKU_VISUAL_DEBUG_DIR", "")
    if not debug_dir:
        return
    try:
        target = Path(debug_dir)
        target.mkdir(parents=True, exist_ok=True)
        (target / "last-query.jpg").write_bytes(raw)
    except OSError:
        logger.debug("Sauvegarde de la requête visuelle impossible.", exc_info=True)


def search_visual(
    museum,
    raw: bytes,
    content_type: str = "image/jpeg",
    *,
    collection_id: str | None = None,
    limit: int = 24,
) -> dict:
    query = embed_image(raw, content_type)
    _debug_save_query(raw)
    threshold = float(getattr(settings, "TARIKU_VISUAL_MIN_SCORE", 0.80))

    entries = (
        VisualIndexEntry.objects.filter(
            artwork__museum=museum,
            artwork__status=Artwork.Status.PUBLISHED,
            media__kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA],
            model_version=query.model_version,
        )
        .select_related("artwork", "media", "artwork__collection")
        .order_by("media_id", "crop")
    )
    if collection_id:
        entries = entries.filter(artwork__collection_id=collection_id)

    # Un seul meilleur recadrage par média.
    best_by_media: dict[str, dict] = {}
    for entry in entries:
        if not entry.vector or len(entry.vector) != VECTOR_DIMS:
            continue
        if entry.media.provider == "fallback" or not entry.media.embedding:
            continue
        similarity = cosine_similarity(query.vector, entry.vector)
        current = best_by_media.get(str(entry.media_id))
        if current is None or similarity > current["similarity"]:
            best_by_media[str(entry.media_id)] = {
                "media": entry.media,
                "artwork": entry.artwork,
                "similarity": similarity,
                "crop": entry.crop,
            }

    candidates: list[dict] = []
    for item in best_by_media.values():
        media = item["media"]
        similarity = item["similarity"]
        phash_match = bool(
            query.phash
            and media.phash
            and (
                query.phash == media.phash
                or _hamming(query.phash, media.phash) <= 8
            )
        )
        exact = phash_match
        score = 1.0 if exact else similarity
        if not exact and score < threshold:
            continue
        candidates.append(
            {
                "artwork": item["artwork"],
                "media": media,
                "score": round(float(score), 4),
                "match_type": "exact" if exact else "similar",
                "verification": {
                    "method": "phash" if exact else "clip_global",
                    "crop": item["crop"],
                    "global_score": round(float(similarity), 4),
                    "phash_hamming": (
                        _hamming(query.phash, media.phash)
                        if query.phash and media.phash
                        else None
                    ),
                },
            }
        )

    # Une seule meilleure correspondance par œuvre.
    best_by_artwork: dict[str, dict] = {}
    for candidate in candidates:
        key = str(candidate["artwork"].id)
        current = best_by_artwork.get(key)
        if current is None or (
            candidate["match_type"] == "exact" and current["match_type"] != "exact"
        ) or (
            candidate["match_type"] == current["match_type"]
            and candidate["score"] > current["score"]
        ):
            best_by_artwork[key] = candidate

    ordered_all = sorted(
        best_by_artwork.values(),
        key=lambda item: (0 if item["match_type"] == "exact" else 1, -item["score"]),
    )
    ordered = ordered_all[:limit]
    margin = float(getattr(settings, "TARIKU_VISUAL_AMBIGUITY_MARGIN", 0.02))
    ambiguous = bool(
        len(ordered_all) > 1
        and ordered_all[0]["score"] - ordered_all[1]["score"] < margin
    )
    logger.info(
        "visual_search museum=%s provider=%s candidates=%s top=%s ambiguous=%s",
        museum.slug,
        query.provider,
        len(best_by_media),
        [(item["score"], item["artwork"].title) for item in ordered[:5]],
        ambiguous,
    )
    return {
        "results": ordered,
        "exact": any(item["match_type"] == "exact" for item in ordered),
        "ambiguous": ambiguous,
        "provider": query.provider,
        "model_version": query.model_version,
        "threshold": threshold,
        "candidate_count": len(best_by_media),
    }
