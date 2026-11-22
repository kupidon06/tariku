from __future__ import annotations

from urllib.parse import urlsplit

from django.core.cache import cache
from django.test import override_settings

from apps.cms.models import CMSRedirect, CMSPage

from .test_cms import CMSTestBase


@override_settings(ALLOWED_HOSTS=["testserver", "localhost", "127.0.0.1", ".localhost"])
class CMSPublicRenderingTests(CMSTestBase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.client.defaults["HTTP_HOST"] = "musee-cms.localhost"

    def _publish_page(self, slug="about", *, html="", css="", title="À propos", status="PUBLISHED"):
        page = self.create_page(slug=slug, title=title).data
        updated = self.client.patch(
            f"/api/v1/tariku/cms/pages/{page['id']}/",
            {
                "html": html,
                "css": css,
                "meta_title": title,
                "meta_description": "Description de la page.",
            },
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        if status == "PUBLISHED":
            published = self.client.post(
                f"/api/v1/tariku/cms/pages/{page['id']}/publish/",
                {},
                format="json",
            )
            self.assertEqual(published.status_code, 200, published.data)
        return CMSPage.objects.get(pk=page["id"])

    def test_published_page_is_rendered_without_grapesjs(self):
        self._publish_page(
            html="<h1>À propos du musée</h1><p>Un vrai contenu.</p>",
            css=".hero { color: #222; }",
        )
        response = self.client.get("/about/")
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        self.assertIn("À propos du musée", body)
        self.assertIn("Un vrai contenu.", body)
        self.assertIn("Description de la page.", body)
        self.assertNotIn("grapesjs", body.lower())
        self.assertEqual(response["X-CMS-Cache"], "MISS")

    def test_home_page_and_sitemap_robots(self):
        self._publish_page(slug="accueil", title="Accueil")
        home = CMSPage.objects.get(slug="accueil")
        home.is_home = True
        home.save()
        from apps.cms.services import sync_page_route

        sync_page_route(home)
        from apps.cms.services import publish_page

        publish_page(home, self.owner)
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        sitemap = self.client.get("/sitemap.xml")
        self.assertEqual(sitemap.status_code, 200)
        self.assertIn("http://musee-cms.localhost/", sitemap.content.decode())
        robots = self.client.get("/robots.txt")
        self.assertEqual(robots.status_code, 200)
        self.assertIn("Sitemap: http://musee-cms.localhost/sitemap.xml", robots.content.decode())

    def test_draft_is_not_public(self):
        page = self.create_page(slug="brouillon").data
        response = self.client.get("/brouillon/")
        self.assertEqual(response.status_code, 404)
        self.assertNotIn(b"brouillon", response.content.lower())

    def test_redirect_301(self):
        CMSRedirect.objects.create(
            site=self.site,
            from_path="/ancien",
            to_path="/about",
            status_code=301,
            created_by=self.owner,
        )
        response = self.client.get("/ancien")
        self.assertEqual(response.status_code, 301)
        self.assertEqual(response["Location"], "/about")

    def test_preview_token_for_draft(self):
        page = self.create_page(slug="preview", title="Aperçu privé").data
        token_response = self.client.get(
            f"/api/v1/tariku/cms/pages/{page['id']}/preview-token/"
        )
        self.assertEqual(token_response.status_code, 200, token_response.data)
        parsed = urlsplit(token_response.data["url"])
        preview = self.client.get(f"{parsed.path}?{parsed.query}")
        self.assertEqual(preview.status_code, 200)
        self.assertIn("Aperçu privé", preview.content.decode())
        self.assertEqual(preview["X-Robots-Tag"], "noindex, nofollow")

        bad = self.client.get(f"{parsed.path}?token=invalid")
        self.assertEqual(bad.status_code, 403)

    def test_legacy_site_path_redirects_to_subdomain(self):
        response = self.client.get("/site/musee-cms/about/?from=legacy")
        self.assertEqual(response.status_code, 301)
        self.assertEqual(
            response["Location"],
            "http://musee-cms.localhost/about?from=legacy",
        )

    def test_public_links_are_rewritten_without_museum_path_prefix(self):
        self._publish_page(
            html=(
                '<a href="/m/musee-cms">Musée</a>'
                '<a href="/m/musee-cms/ar">AR</a>'
                '<a href="/m/musee-cms/tickets?x=1">Billets</a>'
                '<a href="/backoffice">Backoffice</a>'
                '<a href="/about">Page</a>'
            )
        )
        body = self.client.get("/about/").content.decode()
        self.assertIn('href="/museum"', body)
        self.assertIn('href="/ar"', body)
        self.assertIn('href="/tickets?x=1"', body)
        self.assertIn('href="/backoffice"', body)
        self.assertIn('href="/about"', body)

    def test_html_and_css_are_sanitized(self):
        self._publish_page(
            html='<script>alert(1)</script><p onclick="evil()">Bonjour</p><a href="javascript:alert(1)">lien</a>',
            css='@import url("https://evil.example/x.css"); body { color: red; } .x { background: url(javascript:alert(1)); }',
        )
        response = self.client.get("/about/")
        body = response.content.decode()
        self.assertNotIn("<script>alert(1)</script>", body)
        self.assertNotIn("onclick=", body)
        self.assertNotIn("javascript:", body)
        self.assertNotIn("@import", body)
        self.assertIn("Bonjour", body)

    def test_cache_is_invalidated_on_publish(self):
        page = self._publish_page(html="<p>Version 1</p>")
        self.assertIn("Version 1", self.client.get("/about/").content.decode())
        self.client.patch(
            f"/api/v1/tariku/cms/pages/{page.pk}/",
            {"html": "<p>Version 2</p>"},
            format="json",
        )
        self.client.post(
            f"/api/v1/tariku/cms/pages/{page.pk}/publish/", {}, format="json"
        )
        body = self.client.get("/about/").content.decode()
        self.assertIn("Version 2", body)
        self.assertNotIn("Version 1", body)

    def test_cross_site_route_is_not_accessible(self):
        other_page = CMSPage.objects.create(
            site=self.other_site,
            name="Autre",
            title="Autre",
            slug="autre",
            status="PUBLISHED",
            html="<p>Autre site</p>",
        )
        from apps.cms.services import sync_page_route

        sync_page_route(other_page)
        response = self.client.get("/autre/")
        self.assertEqual(response.status_code, 404)
