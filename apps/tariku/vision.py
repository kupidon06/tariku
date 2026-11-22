"""Recherche visuelle des œuvres — pipeline aligné sur Djengoo Market.

Modèle : CLIP ViT-B/32 ONNX, vecteur 512D + pHash.
Recherche : embeddings couleur et niveaux de gris, similarité cosinus.
Décision : pHash proche = exact, sinon score combiné >= seuil, puis
vérification structurelle ORB/homographie sur les scores intermédiaires.

Chaque image de référence produit plusieurs recadrages (image entière, centre,
quatre zones), en couleur et en gris, pour reconnaître une œuvre partiellement
visible tout en réduisant les faux positifs liés à la couleur/texture globale.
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
GRAY_SUFFIX = "-gray"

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


def _remote_verify(
    query_raw: bytes, reference_raw: bytes, content_type: str = "image/jpeg"
) -> dict | None:
    """Vérification structurelle ORB/homographie, si le service la fournit."""
    base_url = _vision_base_url()
    if not base_url:
        return None
    try:
        response = requests.post(
            f"{base_url}/verify",
            files={
                "query": ("query-image", query_raw, content_type or "image/jpeg"),
                "reference": ("reference-image", reference_raw, "image/jpeg"),
            },
            headers=_vision_headers(),
            timeout=getattr(settings, "TARIKU_VISION_TIMEOUT", 15),
        )
    except requests.RequestException:
        logger.warning("Vérification ORB indisponible.", exc_info=True)
        return None
    if response.status_code == 404:
        return None
    if response.status_code != 200:
        logger.warning(
            "Vérification ORB HTTP %s : %s", response.status_code, response.text[:300]
        )
        return None
    try:
        data = response.json()
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _media_bytes(media: ArtworkMedia) -> bytes | None:
    try:
        media.file.open("rb")
        raw = media.file.read()
        media.file.close()
        return raw
    except Exception:  # noqa: BLE001
        logger.warning("Lecture de référence visuelle impossible : %s", media.pk)
        return None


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


def embed_image_variants(
    raw: bytes, content_type: str = "image/jpeg"
) -> tuple[ImageEmbedding, ImageEmbedding]:
    """Retourne l'embedding couleur et l'embedding niveaux de gris de la requête."""
    if not raw:
        raise VisionUnavailable("Image vide.")
    max_bytes = getattr(settings, "TARIKU_VISUAL_MAX_BYTES", 20 * 1024 * 1024)
    if len(raw) > max_bytes:
        raise VisionUnavailable("Image trop volumineuse.")
    try:
        image = _open_image(raw)
    except Exception as exc:  # noqa: BLE001
        raise VisionUnavailable("Fichier image invalide.") from exc
    color_bytes = _encode_crop(image, None)
    gray_bytes = _encode_crop(_gray_image(image), None)
    embeddings = _remote_embeddings_batch(
        [("query-color.jpg", color_bytes), ("query-gray.jpg", gray_bytes)],
        "image/jpeg",
    )
    if len(embeddings) != 2:
        raise VisionUnavailable("Réponse de requête visuelle incomplète.")
    return embeddings[0], embeddings[1]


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


def _gray_image(image: Image.Image) -> Image.Image:
    return ImageOps.grayscale(image).convert("RGB")


def _reference_crops(image: Image.Image, *, gray: bool = False):
    source = _gray_image(image) if gray else image
    for crop, box in REFERENCE_CROPS:
        yield crop, _encode_crop(source, box)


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
        and media.visual_entries.filter(model_version__endswith=GRAY_SUFFIX).exists()
        and (not expected_model or media.model_version == expected_model)
    ):
        return True

    try:
        image = _open_image(raw)
        crops = list(_reference_crops(image))
        gray_crops = list(_reference_crops(image, gray=True))
        all_crops = crops + gray_crops
        embeddings = _remote_embeddings_batch(
            all_crops, getattr(media, "mime", "") or "image/jpeg"
        )
        if len(embeddings) != len(all_crops):
            raise VisionUnavailable("Réponse batch incomplète.")
        color_embeddings = embeddings[: len(crops)]
        gray_embeddings = embeddings[len(crops) :]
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
    full = color_embeddings[0]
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
    for (crop, _box), embedding in zip(crops, color_embeddings):
        VisualIndexEntry.objects.create(
            artwork=media.artwork,
            media=media,
            crop=crop,
            vector=embedding.vector,
            model_version=embedding.model_version,
            provider=embedding.provider,
        )
    for (crop, _box), embedding in zip(gray_crops, gray_embeddings):
        VisualIndexEntry.objects.create(
            artwork=media.artwork,
            media=media,
            crop=crop,
            vector=embedding.vector,
            model_version=f"{embedding.model_version}{GRAY_SUFFIX}",
            provider="clip-gray",
        )
    return True


def ensure_media_embedding(media: ArtworkMedia) -> bool:
    if (
        media.embedding
        and len(media.embedding) == VECTOR_DIMS
        and media.visual_entries.exists()
        and media.visual_entries.filter(model_version__endswith=GRAY_SUFFIX).exists()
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
    query, gray_query = embed_image_variants(raw, content_type)
    _debug_save_query(raw)
    threshold = float(getattr(settings, "TARIKU_VISUAL_MIN_SCORE", 0.80))
    gray_threshold = float(getattr(settings, "TARIKU_VISUAL_GRAY_MIN_SCORE", 0.82))
    color_weight = float(getattr(settings, "TARIKU_VISUAL_COLOR_WEIGHT", 0.25))

    entries = (
        VisualIndexEntry.objects.filter(
            artwork__museum=museum,
            artwork__status=Artwork.Status.PUBLISHED,
            media__kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA],
            model_version__in=[query.model_version, f"{query.model_version}{GRAY_SUFFIX}"],
        )
        .select_related("artwork", "media", "artwork__collection")
        .order_by("media_id", "crop")
    )
    if collection_id:
        entries = entries.filter(artwork__collection_id=collection_id)

    # Un seul meilleur recadrage couleur et un meilleur recadrage gris par média.
    best_by_media: dict[str, dict] = {}
    for entry in entries:
        if not entry.vector or len(entry.vector) != VECTOR_DIMS:
            continue
        if entry.media.provider == "fallback" or not entry.media.embedding:
            continue
        is_gray = entry.model_version.endswith(GRAY_SUFFIX)
        reference = gray_query.vector if is_gray else query.vector
        similarity = cosine_similarity(reference, entry.vector)
        bucket = best_by_media.setdefault(
            str(entry.media_id),
            {
                "media": entry.media,
                "artwork": entry.artwork,
                "color": None,
                "gray": None,
            },
        )
        key = "gray" if is_gray else "color"
        current = bucket[key]
        if current is None or similarity > current["similarity"]:
            bucket[key] = {
                "similarity": similarity,
                "crop": entry.crop,
            }

    candidates: list[dict] = []
    for item in best_by_media.values():
        media = item["media"]
        color_match = item.get("color")
        gray_match = item.get("gray")
        if color_match is None and gray_match is None:
            continue
        color_score = float(color_match["similarity"]) if color_match else 0.0
        gray_score = float(gray_match["similarity"]) if gray_match else None
        if gray_score is None:
            # Ancien index non gris : score dégradé, le temps de réindexer.
            combined = color_score * 0.90
            method = "clip_rgb_legacy"
        else:
            combined = color_weight * color_score + (1.0 - color_weight) * gray_score
            method = "clip_rgb_gray"
        phash_match = bool(
            query.phash
            and media.phash
            and (
                query.phash == media.phash
                or _hamming(query.phash, media.phash) <= 8
            )
        )
        exact = phash_match
        score = 1.0 if exact else combined
        if not exact and score < threshold:
            continue
        if not exact and gray_score is not None and gray_score < gray_threshold:
            continue
        candidates.append(
            {
                "artwork": item["artwork"],
                "media": media,
                "score": round(float(score), 4),
                "match_type": "exact" if exact else "similar",
                "verification": {
                    "method": "phash" if exact else method,
                    "crop": (gray_match or color_match)["crop"],
                    "global_score": round(float(combined), 4),
                    "color_score": round(color_score, 4),
                    "gray_score": (
                        round(float(gray_score), 4) if gray_score is not None else None
                    ),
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

    # CLIP + grayscale reste sensible aux textures sombres. Tous les matchs
    # sont donc vérifiés par ORB/homographie, y compris les pHash et les scores
    # élevés : une vraie œuvre doit partager des points structurels.
    if getattr(settings, "TARIKU_VISUAL_ORB_ENABLED", True):
        min_matches = int(getattr(settings, "TARIKU_VISUAL_ORB_MIN_MATCHES", 14))
        min_inliers = int(getattr(settings, "TARIKU_VISUAL_ORB_MIN_INLIERS", 8))
        min_ratio = float(getattr(settings, "TARIKU_VISUAL_ORB_MIN_INLIER_RATIO", 0.01))
        required = bool(getattr(settings, "TARIKU_VISUAL_ORB_REQUIRED", True))
        verified = []
        for candidate in ordered_all:
            reference_raw = _media_bytes(candidate["media"])
            if reference_raw is None:
                if not required:
                    verified.append(candidate)
                continue
            orb = _remote_verify(raw, reference_raw, content_type)
            if orb is None:
                candidate["verification"]["orb"] = {"available": False}
                if not required:
                    verified.append(candidate)
                continue
            candidate["verification"]["orb"] = orb
            if (
                int(orb.get("matches", 0)) >= min_matches
                and int(orb.get("inliers", 0)) >= min_inliers
                and float(orb.get("inlier_ratio", 0)) >= min_ratio
            ):
                verified.append(candidate)
            else:
                logger.info(
                    "ORB reject artwork=%s score=%s matches=%s inliers=%s ratio=%s",
                    candidate["artwork"].pk,
                    candidate["score"],
                    orb.get("matches"),
                    orb.get("inliers"),
                    orb.get("inlier_ratio"),
                )
        ordered_all = sorted(
            verified,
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
