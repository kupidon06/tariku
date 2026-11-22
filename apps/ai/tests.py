from __future__ import annotations

import json
from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.cms.models import CMSPage, CMSSite
from apps.tariku.models import Artwork, Museum, MuseumMember

from .models import AIConversation, AIGeneration, AIMessage
from .providers import AIChatResult

User = get_user_model()


class FakeProvider:
    provider = "deepseek"

    def __init__(self, payload):
        self.payload = payload
        self.config = SimpleNamespace(model="deepseek-chat")

    def chat(self, messages, **kwargs):
        return AIChatResult(
            content=json.dumps(self.payload),
            model="deepseek-chat",
            provider="deepseek",
            usage={"prompt_tokens": 120, "completion_tokens": 80},
        )


@override_settings(
    DEEPSEEK_API_KEY="test-key",
    DEEPSEEK_BASE_URL="https://api.deepseek.test/v1",
    DEEPSEEK_MODEL="deepseek-chat",
    AI_DAILY_LIMIT=10,
)
class AITestBase(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            username="owner",
            email="owner@example.test",
            password="test-password",
            display_name="Owner",
        )
        self.museum = Museum.objects.create(
            owner=self.user,
            display_name="Musée test",
            city="Paris",
            short_description="Un musée de test.",
        )
        MuseumMember.objects.create(
            museum=self.museum,
            user=self.user,
            role=MuseumMember.Role.OWNER,
        )
        self.artwork = Artwork.objects.create(
            museum=self.museum,
            title="Masque",
            short_description="Masque rituel.",
            description="<p>Description existante.</p>",
        )
        self.site = CMSSite.objects.get(museum=self.museum, is_default=True)
        self.page = CMSPage.objects.create(
            site=self.site,
            name="Accueil",
            title="Accueil",
            slug="accueil",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def status_url(self):
        return f"/api/v1/ai/status/?museum={self.museum.pk}"

    def artwork_url(self):
        return "/api/v1/ai/artworks/suggest/"

    def builder_url(self):
        return "/api/v1/ai/builder/generate/"


class AIStatusTests(AITestBase):
    def test_status_exposes_provider_without_key(self):
        response = self.client.get(self.status_url())
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["configured"])
        self.assertNotIn("deepseek", json.dumps(response.data).lower())
        self.assertEqual(response.data["remaining"], 10)
        self.assertNotIn("test-key", json.dumps(response.data))

    @override_settings(DEEPSEEK_API_KEY="")
    def test_status_not_configured(self):
        response = self.client.get(self.status_url())
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["configured"])

    def test_status_requires_membership(self):
        other = User.objects.create_user(
            username="other",
            email="other@example.test",
            password="test-password",
            display_name="Other",
        )
        client = APIClient()
        client.force_authenticate(other)
        response = client.get(self.status_url())
        self.assertEqual(response.status_code, 403)


class ArtworkAITests(AITestBase):
    def test_artwork_suggestion_is_validated_logged_and_limited(self):
        payload = {
            "title": "Masque rituel",
            "short_description": "Masque sculpté.",
            "description_html": "<p>Un masque.</p><script>alert(1)</script>",
            "category": "",
            "object_type": "Masque",
            "period": "",
            "date_range": "",
            "creator": "",
            "materials": "",
            "dimensions": "",
            "provenance": "",
            "historical_context": "",
            "keywords": ["masque"],
            "missing_fields": ["period", "creator"],
            "warnings": [],
            "confidence": 0.6,
        }
        with self.settings(DEEPSEEK_API_KEY="test-key"):
            with self.subTest("mock provider"):
                from unittest.mock import patch

                with patch("apps.ai.services.get_provider", return_value=FakeProvider(payload)):
                    response = self.client.post(
                        self.artwork_url(),
                        {
                            "museum_id": str(self.museum.pk),
                            "artwork_id": str(self.artwork.pk),
                            "task": "improve",
                            "instruction": "Rends la fiche plus claire.",
                            "fields": {"title": "Masque"},
                        },
                        format="json",
                    )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["suggestion"]["title"], "Masque rituel")
        self.assertNotIn("<script>", response.data["suggestion"]["description_html"])
        self.assertEqual(response.data["suggestion"]["missing_fields"], ["period", "creator"])
        self.assertEqual(AIGeneration.objects.count(), 1)
        self.assertEqual(AIGeneration.objects.first().status, AIGeneration.Status.SUCCESS)
        self.assertEqual(response.data["remaining"], 9)

    def test_artwork_suggestion_requires_object_permission(self):
        viewer = User.objects.create_user(
            username="viewer",
            email="viewer@example.test",
            password="test-password",
            display_name="Viewer",
        )
        MuseumMember.objects.create(
            museum=self.museum,
            user=viewer,
            role=MuseumMember.Role.VIEWER,
        )
        client = APIClient()
        client.force_authenticate(viewer)
        response = client.post(
            self.artwork_url(),
            {
                "museum_id": str(self.museum.pk),
                "artwork_id": str(self.artwork.pk),
                "task": "check",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)


class BuilderAITests(AITestBase):
    def _payload(self):
        return {
            "title": "Accueil",
            "slug": "accueil",
            "meta_title": "Accueil",
            "meta_description": "Bienvenue.",
            "sections": [
                {"type": "hero", "title": "Bienvenue", "text": "Découvrez le musée."},
                {
                    "type": "gallery",
                    "title": "Collection",
                    "artwork_ids": [str(self.artwork.pk), "00000000-0000-0000-0000-000000000000"],
                },
                {
                    "type": "stats",
                    "items": [
                        {"value": "1", "label": "œuvre"},
                        {"value": "999", "label": "inventé"},
                    ],
                },
                {
                    "type": "image",
                    "url": "https://example.test/invented.jpg",
                    "alt": "Inventée",
                },
                {"type": "quote", "text": "Une citation.", "author": "Auteur"},
            ],
        }

    def test_builder_generation_validates_real_data_and_does_not_save(self):
        from unittest.mock import patch

        with patch("apps.ai.services.get_provider", return_value=FakeProvider(self._payload())):
            response = self.client.post(
                self.builder_url(),
                {
                    "museum_id": str(self.museum.pk),
                    "site_id": str(self.site.pk),
                    "page_id": str(self.page.pk),
                    "prompt": "Crée une page d'accueil pour la collection.",
                },
                format="json",
            )
        self.assertEqual(response.status_code, 200)
        sections = response.data["suggestion"]["sections"]
        gallery = next(item for item in sections if item["type"] == "gallery")
        self.assertEqual(gallery["artwork_ids"], [str(self.artwork.pk)])
        stats = next(item for item in sections if item["type"] == "stats")
        self.assertEqual([item["value"] for item in stats["items"]], ["1"])
        self.assertFalse(any(item["type"] == "image" for item in sections))
        self.assertNotIn("<script>", response.data["html"])
        self.assertTrue(response.data["requires_explicit_save"])
        self.page.refresh_from_db()
        self.assertEqual(self.page.version, 1)
        self.assertEqual(self.page.html, "")

    def test_builder_generation_requires_editor_rights(self):
        viewer = User.objects.create_user(
            username="viewer",
            email="viewer@example.test",
            password="test-password",
            display_name="Viewer",
        )
        MuseumMember.objects.create(
            museum=self.museum,
            user=viewer,
            role=MuseumMember.Role.VIEWER,
        )
        client = APIClient()
        client.force_authenticate(viewer)
        response = client.post(
            self.builder_url(),
            {
                "museum_id": str(self.museum.pk),
                "site_id": str(self.site.pk),
                "page_id": str(self.page.pk),
                "prompt": "Crée une page.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    @override_settings(DEEPSEEK_API_KEY="")
    def test_builder_not_configured_returns_actionable_error(self):
        response = self.client.post(
            self.builder_url(),
            {
                "museum_id": str(self.museum.pk),
                "site_id": str(self.site.pk),
                "page_id": str(self.page.pk),
                "prompt": "Crée une page.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data["code"], "ai_not_configured")
        self.assertIn("Contactez l'administrateur", response.data["detail"])


class AIQuotaTests(AITestBase):
    @override_settings(AI_DAILY_LIMIT=1)
    def test_daily_limit_is_enforced(self):
        payload = {
            "title": "Titre",
            "short_description": "",
            "description_html": "<p>Texte</p>",
            "missing_fields": [],
            "warnings": [],
            "confidence": 0.5,
        }
        from unittest.mock import patch

        with patch("apps.ai.services.get_provider", return_value=FakeProvider(payload)):
            first = self.client.post(
                self.artwork_url(),
                {"museum_id": str(self.museum.pk), "artwork_id": str(self.artwork.pk)},
                format="json",
            )
            second = self.client.post(
                self.artwork_url(),
                {"museum_id": str(self.museum.pk), "artwork_id": str(self.artwork.pk)},
                format="json",
            )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)
        self.assertEqual(second.data["code"], "ai_daily_limit")


class AssistantAITests(AITestBase):
    def test_assistant_returns_answer_and_persists_conversation(self):
        from unittest.mock import patch

        class FakeTextProvider(FakeProvider):
            def chat(self, messages, **kwargs):
                return AIChatResult(
                    content="Le musée contient 1 œuvre et 1 page CMS.",
                    model="deepseek-chat",
                    provider="deepseek",
                    usage={"prompt_tokens": 80, "completion_tokens": 40},
                )

        with patch(
            "apps.ai.services.get_provider",
            return_value=FakeTextProvider({}),
        ):
            response = self.client.post(
                "/api/v1/ai/assistant/",
                {
                    "museum_id": str(self.museum.pk),
                    "message": "Résume l'état du musée.",
                },
                format="json",
            )
        self.assertEqual(response.status_code, 200)
        self.assertIn("1 œuvre", response.data["answer"])
        self.assertTrue(response.data["conversation_id"])
        self.assertEqual(AIConversation.objects.count(), 1)
        self.assertEqual(AIMessage.objects.count(), 2)
        self.assertEqual(AIGeneration.objects.first().kind, AIGeneration.Kind.ASSISTANT)

    def test_assistant_reuses_conversation(self):
        from unittest.mock import patch

        class FakeTextProvider(FakeProvider):
            def chat(self, messages, **kwargs):
                return AIChatResult(
                    content="Réponse courte.",
                    model="deepseek-chat",
                    provider="deepseek",
                )

        with patch(
            "apps.ai.services.get_provider",
            return_value=FakeTextProvider({}),
        ):
            first = self.client.post(
                "/api/v1/ai/assistant/",
                {"museum_id": str(self.museum.pk), "message": "Question 1"},
                format="json",
            )
            second = self.client.post(
                "/api/v1/ai/assistant/",
                {
                    "museum_id": str(self.museum.pk),
                    "message": "Question 2",
                    "conversation_id": first.data["conversation_id"],
                },
                format="json",
            )
        self.assertEqual(second.status_code, 200)
        self.assertEqual(AIConversation.objects.count(), 1)
        self.assertEqual(AIMessage.objects.count(), 4)


class ArtworkTextRewriteTests(AITestBase):
    def test_rewrite_selected_text(self):
        from unittest.mock import patch

        class FakeTextProvider(FakeProvider):
            def chat(self, messages, **kwargs):
                return AIChatResult(
                    content="Un masque rituel finement sculpté.",
                    model="deepseek-chat",
                    provider="deepseek",
                )

        with patch(
            "apps.ai.services.get_provider",
            return_value=FakeTextProvider({}),
        ):
            response = self.client.post(
                "/api/v1/ai/artworks/rewrite/",
                {
                    "museum_id": str(self.museum.pk),
                    "artwork_id": str(self.artwork.pk),
                    "text": "un masque rituel sculpté",
                    "action": "reformulate",
                },
                format="json",
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["text"], "Un masque rituel finement sculpté."
        )
        self.assertEqual(response.data["remaining"], 9)
