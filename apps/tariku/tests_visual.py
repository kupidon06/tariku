"""Tests du pipeline CLIP multi-crop aligné sur Djengoo Market."""
from __future__ import annotations

import io
import random
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image, ImageDraw, ImageEnhance

from apps.tariku.models import Artwork, ArtworkMedia, Museum, MuseumMember


def _pattern(seed: int = 1) -> Image.Image:
    rng = random.Random(seed)
    image = Image.new("RGB", (640, 480), (30, 40, 50))
    draw = ImageDraw.Draw(image)
    for _ in range(60):
        x, y = rng.randint(0, 600), rng.randint(0, 440)
        w, h = rng.randint(10, 90), rng.randint(10, 90)
        color = (rng.randint(40, 245), rng.randint(40, 245), rng.randint(40, 245))
        if rng.random() < 0.5:
            draw.rectangle((x, y, x + w, y + h), fill=color)
        else:
            draw.ellipse((x, y, x + w, y + h), fill=color)
    for _ in range(8):
        draw.line(
            (
                rng.randint(0, 640),
                rng.randint(0, 480),
                rng.randint(0, 640),
                rng.randint(0, 480),
            ),
            fill=(230, 230, 230),
            width=3,
        )
    draw.text((20, 20), f"TARIKU CLIP TEST {seed}", fill=(255, 255, 255))
    return image


def _jpeg(image: Image.Image, quality: int = 88) -> bytes:
    buffer = io.BytesIO()
    image.convert("RGB").save(buffer, format="JPEG", quality=quality)
    return buffer.getvalue()


@override_settings(MEDIA_ROOT=tempfile.mkdtemp(prefix="tariku-visual-"))
class VisualSearchIntegrationTests(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model

        user = get_user_model().objects.create_user("vision@test.com", password="x")
        self.museum = Museum.objects.create(owner=user, display_name="Musée Vision")
        MuseumMember.objects.create(
            museum=self.museum, user=user, role=MuseumMember.Role.OWNER
        )
        self.artwork = self.museum.artworks.create(
            title="Motif CLIP", status=Artwork.Status.PUBLISHED
        )

    def _upload(self, image: Image.Image) -> ArtworkMedia:
        raw = _jpeg(image)
        upload = SimpleUploadedFile("pattern.jpg", raw, content_type="image/jpeg")
        media = ArtworkMedia(
            artwork=self.artwork,
            kind=ArtworkMedia.Kind.IMAGE,
            title="Référence",
            mime="image/jpeg",
            size=len(raw),
        )
        media.file.save("pattern.jpg", upload, save=False)
        media.save()
        media.refresh_from_db()
        return media

    def test_multi_crop_index_and_rotated_query(self):
        media = self._upload(_pattern(3))
        self.assertIsNotNone(media.embedding)
        self.assertEqual(media.visual_entries.count(), 12)

        from apps.tariku.vision import search_visual

        rotated = _pattern(3).rotate(20, expand=True, fillcolor=(128, 128, 128))
        payload = search_visual(self.museum, _jpeg(rotated), "image/jpeg", limit=5)
        self.assertTrue(payload["results"], payload)
        top = payload["results"][0]
        self.assertEqual(top["artwork"].id, self.artwork.id)
        self.assertIn(top["match_type"], {"exact", "similar"})
        self.assertIn(top["verification"]["method"], {"phash", "clip_global", "clip_rgb_gray", "clip_rgb_legacy"})

    def test_partial_crop_is_recognized(self):
        media = self._upload(_pattern(4))
        self.assertEqual(media.visual_entries.count(), 12)

        from apps.tariku.vision import search_visual

        image = _pattern(4)
        partial = image.crop((90, 60, 560, 420))
        partial = ImageEnhance.Brightness(partial).enhance(0.85)
        payload = search_visual(self.museum, _jpeg(partial), "image/jpeg", limit=5)
        self.assertTrue(payload["results"], payload)
        self.assertEqual(payload["results"][0]["artwork"].id, self.artwork.id)
