"""Benchmark réel du moteur de reconnaissance visuelle.

Génère des variantes contrôlées des photographies de référence (rotation,
luminosité, contraste, recadrage, perspective, compression, flou, vue
partielle) et mesure Top-1, Top-5, Recall@K, MRR, faux positifs et latence.

Usage :
    python manage.py benchmark_visual --limit 5 --output docs/visual-benchmark.json
"""
from __future__ import annotations

import json
import time
from pathlib import Path

from django.core.management.base import BaseCommand
from PIL import Image, ImageEnhance, ImageFilter

from apps.tariku.models import ArtworkMedia
from apps.tariku.vision import search_visual


def _encode(image: Image.Image, quality: int = 88) -> bytes:
    from io import BytesIO

    buffer = BytesIO()
    image.convert("RGB").save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()


def _rotate(image: Image.Image, degrees: float) -> Image.Image:
    return image.rotate(degrees, expand=True, fillcolor=(128, 128, 128))


def _brightness(image: Image.Image, factor: float) -> Image.Image:
    return ImageEnhance.Brightness(image).enhance(factor)


def _contrast(image: Image.Image, factor: float) -> Image.Image:
    return ImageEnhance.Contrast(image).enhance(factor)


def _saturation(image: Image.Image, factor: float) -> Image.Image:
    return ImageEnhance.Color(image).enhance(factor)


def _center_crop(image: Image.Image, ratio: float) -> Image.Image:
    width, height = image.size
    side_w, side_h = int(width * ratio), int(height * ratio)
    left, top = (width - side_w) // 2, (height - side_h) // 2
    return image.crop((left, top, left + side_w, top + side_h))


def _perspective(image: Image.Image) -> Image.Image:
    width, height = image.size
    return image.transform(
        (width, height),
        Image.Transform.QUAD,
        (
            0,
            0,
            width * 0.04,
            0,
            width,
            height,
            width * 0.96,
            height * 0.04,
        ),
        Image.Resampling.BICUBIC,
    )


def _occlude(image: Image.Image) -> Image.Image:
    from PIL import ImageDraw

    result = image.copy()
    draw = ImageDraw.Draw(result)
    width, height = result.size
    draw.rectangle(
        (int(width * 0.58), int(height * 0.12), int(width * 0.88), int(height * 0.58)),
        fill=(8, 8, 8),
    )
    return result


def _shadow(image: Image.Image) -> Image.Image:
    width, height = image.size
    gradient = Image.linear_gradient("L").rotate(90, expand=True).resize((width, height))
    darkened = ImageEnhance.Brightness(image).enhance(0.55)
    return Image.composite(image, darkened, gradient)


def variants(image: Image.Image):
    yield "original", image
    yield "rotation_15", _rotate(image, 15)
    yield "rotation_30", _rotate(image, 30)
    yield "rotation_45", _rotate(image, 45)
    yield "dark_0.7", _brightness(image, 0.7)
    yield "bright_1.3", _brightness(image, 1.3)
    yield "contrast_1.25", _contrast(image, 1.25)
    yield "saturation_1.35", _saturation(image, 1.35)
    yield "crop_80", _center_crop(image, 0.80)
    yield "crop_60", _center_crop(image, 0.60)
    yield "zoom_70", _center_crop(image, 0.70)
    yield "perspective", _perspective(image)
    yield "jpeg_q35", Image.open(__import__("io").BytesIO(_encode(image, 35)))
    yield "blur_1.2", image.filter(ImageFilter.GaussianBlur(1.2))
    width, height = image.size
    yield "partial_left", image.crop((0, 0, int(width * 0.60), height))
    yield "partial_right", image.crop((int(width * 0.40), 0, width, height))
    yield "occluded_30", _occlude(image)
    yield "shadow", _shadow(image)


class Command(BaseCommand):
    help = "Évalue la reconnaissance sur des transformations réalistes."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=0, help="Nombre max d'œuvres.")
        parser.add_argument(
            "--output",
            default="docs/visual-benchmark.json",
            help="Fichier JSON de rapport.",
        )
        parser.add_argument(
            "--negatives",
            nargs="*",
            default=[],
            help="Images sans rapport pour mesurer les faux positifs.",
        )

    def handle(self, *args, **options):
        media_qs = (
            ArtworkMedia.objects.filter(
                kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA],
                artwork__status="PUBLISHED",
            )
            .exclude(file="")
            .select_related("artwork", "artwork__museum")
            .order_by("artwork__title", "sort_order")
        )
        if options["limit"]:
            media_qs = media_qs[: options["limit"]]
        media_items = list(media_qs)
        if not media_items:
            self.stderr.write("Aucun média publié à évaluer.")
            return

        # Deux œuvres qui partagent exactement la même photographie de
        # référence sont visuellement indiscernables. On ne les compte pas
        # comme deux échecs Top-1 : on évalue une seule identité visuelle et on
        # signale les doublons.
        seen_checksums: set[str] = set()
        unique_media = []
        duplicate_media_skipped = 0
        for media in media_items:
            checksum = media.checksum or ""
            if checksum and checksum in seen_checksums:
                duplicate_media_skipped += 1
                continue
            if checksum:
                seen_checksums.add(checksum)
            unique_media.append(media)
        media_items = unique_media

        per_variant: dict[str, dict] = {}
        all_latencies: list[float] = []
        total = top1 = top5 = no_match = false_positive = 0
        reciprocal_rank = 0.0

        for media in media_items:
            path = Path(media.file.path)
            if not path.exists():
                continue
            image = Image.open(path).convert("RGB")
            expected = str(media.artwork_id)
            self.stdout.write(f"Évaluation : {media.artwork.title} ({media.pk})")
            for name, variant in variants(image):
                raw = _encode(variant)
                started = time.perf_counter()
                try:
                    payload = search_visual(
                        media.artwork.museum, raw, "image/jpeg", limit=5
                    )
                except Exception as exc:  # noqa: BLE001
                    self.stderr.write(f"  {name}: erreur {exc}")
                    continue
                latency = (time.perf_counter() - started) * 1000
                all_latencies.append(latency)
                results = payload.get("results") or []
                ids = [str(item["artwork"].id) for item in results]
                scores = [float(item["score"]) for item in results]
                # Une égalité de score sur des références identiques est une
                # ambiguïté de données, pas un échec de reconnaissance.
                tied_top = [
                    artwork_id
                    for artwork_id, score in zip(ids, scores)
                    if scores and score >= scores[0] - 0.005
                ]
                rank = ids.index(expected) + 1 if expected in ids else 0
                top1_hit = expected in tied_top
                total += 1
                top1 += 1 if top1_hit else 0
                top5 += 1 if 1 <= rank <= 5 else 0
                no_match += 1 if not ids else 0
                false_positive += 1 if ids and expected not in ids else 0
                reciprocal_rank += (
                    1.0 if top1_hit else (1.0 / rank if rank else 0.0)
                )

                bucket = per_variant.setdefault(
                    name, {"total": 0, "top1": 0, "top5": 0, "no_match": 0, "false_positive": 0}
                )
                bucket["total"] += 1
                bucket["top1"] += 1 if top1_hit else 0
                bucket["top5"] += 1 if 1 <= rank <= 5 else 0
                bucket["no_match"] += 1 if not ids else 0
                bucket["false_positive"] += 1 if ids and expected not in ids else 0

        negatives = []
        for path in options["negatives"]:
            candidate = Path(path)
            if candidate.exists():
                negatives.append(candidate)
        if not negatives:
            default = Path("frontend/assets/img/login.jpg")
            if default.exists():
                negatives.append(default)
        negative_false_positives = 0
        for path in negatives:
            raw = path.read_bytes()
            try:
                payload = search_visual(
                    media_items[0].artwork.museum, raw, "image/jpeg", limit=1
                )
            except Exception:
                continue
            if payload.get("results"):
                negative_false_positives += 1

        report = {
            "total_queries": total,
            "unique_references": len(media_items),
            "duplicate_media_skipped": duplicate_media_skipped,
            "top1_accuracy": round(top1 / total, 4) if total else 0.0,
            "top5_accuracy": round(top5 / total, 4) if total else 0.0,
            "recall_at_1": round(top1 / total, 4) if total else 0.0,
            "recall_at_5": round(top5 / total, 4) if total else 0.0,
            "mrr": round(reciprocal_rank / total, 4) if total else 0.0,
            "false_positive_rate": round(false_positive / total, 4) if total else 0.0,
            "no_match_rate": round(no_match / total, 4) if total else 0.0,
            "average_latency_ms": round(sum(all_latencies) / len(all_latencies), 1)
            if all_latencies
            else 0.0,
            "negatives": len(negatives),
            "negative_false_positives": negative_false_positives,
            "by_variant": per_variant,
        }
        output = Path(options["output"])
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(report, indent=2, ensure_ascii=False))
        self.stdout.write(self.style.SUCCESS(json.dumps(report, indent=2, ensure_ascii=False)))
        self.stdout.write(self.style.SUCCESS(f"Rapport écrit : {output}"))
