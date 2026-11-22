from __future__ import annotations

import io

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APITestCase

from apps.tariku.models import Museum, MuseumMember

from ..models import (
    CMSAsset,
    CMSBlock,
    CMSMenu,
    CMSPage,
    CMSRedirect,
    CMSRoute,
    CMSSite,
)
from ..services import ensure_default_site

User = get_user_model()


class CMSTestBase(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user("cms-owner", password="Pass!2026")
        self.curator = User.objects.create_user("cms-curator", password="Pass!2026")
        self.editor = User.objects.create_user("cms-editor", password="Pass!2026")
        self.viewer = User.objects.create_user("cms-viewer", password="Pass!2026")
        self.other = User.objects.create_user("cms-other", password="Pass!2026")

        self.museum = Museum.objects.create(
            owner=self.owner, display_name="Musée CMS", slug="musee-cms"
        )
        MuseumMember.objects.create(museum=self.museum, user=self.owner, role="OWNER")
        MuseumMember.objects.create(museum=self.museum, user=self.curator, role="CURATOR")
        MuseumMember.objects.create(museum=self.museum, user=self.editor, role="EDITOR")
        MuseumMember.objects.create(museum=self.museum, user=self.viewer, role="VIEWER")

        self.other_museum = Museum.objects.create(
            owner=self.other, display_name="Autre musée", slug="autre-musee"
        )
        MuseumMember.objects.create(
            museum=self.other_museum, user=self.other, role="OWNER"
        )

        self.site = ensure_default_site(self.museum, self.owner)
        self.other_site = ensure_default_site(self.other_museum, self.other)
        self.client.force_authenticate(self.owner)

    def create_page(self, **overrides):
        payload = {
            "site_id": str(self.site.id),
            "name": "À propos",
            "title": "À propos",
            "slug": "about",
            "status": "DRAFT",
        }
        payload.update(overrides)
        return self.client.post("/api/v1/tariku/cms/pages/", payload, format="json")


class CMSPermissionAndIsolationTests(CMSTestBase):
    def test_viewer_is_read_only_and_cannot_publish(self):
        page = self.create_page().data
        self.client.force_authenticate(self.viewer)
        self.assertEqual(
            self.client.get("/api/v1/tariku/cms/pages/").status_code, 200
        )
        self.assertEqual(
            self.client.post(
                "/api/v1/tariku/cms/pages/",
                {
                    "site_id": str(self.site.id),
                    "name": "Interdite",
                    "title": "Interdite",
                },
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.post(
                f"/api/v1/tariku/cms/pages/{page['id']}/publish/", {}, format="json"
            ).status_code,
            403,
        )

    def test_editor_can_edit_and_publish(self):
        self.client.force_authenticate(self.editor)
        created = self.create_page()
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(
            self.client.post(
                f"/api/v1/tariku/cms/pages/{created.data['id']}/publish/",
                {},
                format="json",
            ).status_code,
            200,
        )

    def test_curator_is_read_only(self):
        self.client.force_authenticate(self.curator)
        self.assertEqual(
            self.client.get("/api/v1/tariku/cms/pages/").status_code, 200
        )
        denied = self.client.post(
            "/api/v1/tariku/cms/pages/",
            {
                "site_id": str(self.site.id),
                "name": "Interdite",
                "title": "Interdite",
            },
            format="json",
        )
        self.assertEqual(denied.status_code, 403, denied.data)

    def test_cross_site_parent_is_rejected(self):
        other_page = CMSPage.objects.create(
            site=self.other_site,
            name="Autre page",
            title="Autre page",
            slug="autre-page",
            status="DRAFT",
        )
        response = self.create_page(parent=str(other_page.id))
        self.assertEqual(response.status_code, 400, response.data)

    def test_other_museum_cannot_see_site_or_page(self):
        page = self.create_page().data
        self.client.force_authenticate(self.other)
        sites = self.client.get("/api/v1/tariku/cms/sites/").data
        self.assertEqual(sites["count"], 1)
        self.assertEqual(sites["results"][0]["id"], str(self.other_site.id))
        self.assertEqual(
            self.client.get(f"/api/v1/tariku/cms/pages/{page['id']}/").status_code,
            404,
        )


class CMSPageLifecycleTests(CMSTestBase):
    def test_page_create_publish_unpublish_duplicate_and_versions(self):
        created = self.create_page()
        self.assertEqual(created.status_code, 201, created.data)
        page = created.data
        self.assertEqual(page["path"], "/about")
        self.assertEqual(page["route_path"], "/about")
        route = CMSRoute.objects.get(page_id=page["id"])
        self.assertFalse(route.is_active)

        published = self.client.post(
            f"/api/v1/tariku/cms/pages/{page['id']}/publish/", {}, format="json"
        )
        self.assertEqual(published.status_code, 200, published.data)
        self.assertEqual(published.data["page"]["status"], "PUBLISHED")
        route.refresh_from_db()
        self.assertTrue(route.is_active)
        self.assertEqual(
            CMSRoute.objects.filter(site=self.site, path="/about", is_active=True).count(),
            1,
        )
        self.assertEqual(
            self.client.get(
                f"/api/v1/tariku/cms/pages/{page['id']}/versions/"
            ).data.__len__(),
            1,
        )

        duplicated = self.client.post(
            f"/api/v1/tariku/cms/pages/{page['id']}/duplicate/", {}, format="json"
        )
        self.assertEqual(duplicated.status_code, 201, duplicated.data)
        self.assertEqual(duplicated.data["status"], "DRAFT")
        self.assertNotEqual(duplicated.data["slug"], page["slug"])

        unpublished = self.client.post(
            f"/api/v1/tariku/cms/pages/{page['id']}/unpublish/", {}, format="json"
        )
        self.assertEqual(unpublished.status_code, 200, unpublished.data)
        self.assertEqual(unpublished.data["status"], "DRAFT")
        route.refresh_from_db()
        self.assertFalse(route.is_active)

    def test_reserved_route_and_duplicate_slug_are_rejected(self):
        reserved = self.create_page(slug="api")
        self.assertEqual(reserved.status_code, 400, reserved.data)

        first = self.create_page(slug="contact")
        self.assertEqual(first.status_code, 201, first.data)
        duplicate = self.create_page(slug="contact")
        self.assertEqual(duplicate.status_code, 400, duplicate.data)

    def test_redirect_conflict_is_rejected(self):
        CMSRedirect.objects.create(
            site=self.site,
            from_path="/about",
            to_path="/contact",
            status_code=301,
            created_by=self.owner,
        )
        response = self.create_page(slug="about")
        self.assertEqual(response.status_code, 400, response.data)

    def test_autosave_and_save_version_conflict(self):
        page = self.create_page().data
        stale = self.client.post(
            f"/api/v1/tariku/cms/pages/{page['id']}/autosave/",
            {"version": 999, "project_data": {"pages": []}},
            format="json",
        )
        self.assertEqual(stale.status_code, 409, stale.data)
        self.assertEqual(stale.data["code"], "stale_version")
        stale_save = self.client.post(
            f"/api/v1/tariku/cms/pages/{page['id']}/save/",
            {"version": 999, "html": "<p>x</p>"},
            format="json",
        )
        self.assertEqual(stale_save.status_code, 409, stale_save.data)


class CMSLibraryTests(CMSTestBase):
    def test_asset_upload(self):
        buffer = io.BytesIO()
        Image.new("RGB", (64, 48), (20, 90, 140)).save(buffer, format="PNG")
        upload = SimpleUploadedFile(
            "cover.png", buffer.getvalue(), content_type="image/png"
        )
        response = self.client.post(
            "/api/v1/tariku/cms/assets/",
            {"site_id": str(self.site.id), "file": upload, "title": "Cover"},
            format="multipart",
        )
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["kind"], "IMAGE")
        self.assertEqual(response.data["width"], 64)
        self.assertEqual(response.data["height"], 48)
        asset = CMSAsset.objects.get(pk=response.data["id"])
        self.assertTrue(asset.file.name)
        asset.file.delete(save=False)

    def test_block_template_menu_and_item(self):
        block = self.client.post(
            "/api/v1/tariku/cms/blocks/",
            {
                "site_id": str(self.site.id),
                "name": "Hero musée",
                "category": "Musée",
                "scope": "INDEPENDENT",
                "project_data": {"pages": []},
            },
            format="json",
        )
        self.assertEqual(block.status_code, 201, block.data)
        self.assertEqual(CMSBlock.objects.filter(site=self.site).count(), 1)

        template = self.client.post(
            "/api/v1/tariku/cms/templates/",
            {
                "site_id": str(self.site.id),
                "name": "Page exposition",
                "type": "EXHIBITION",
            },
            format="json",
        )
        self.assertEqual(template.status_code, 201, template.data)

        menu = self.client.post(
            "/api/v1/tariku/cms/menus/",
            {
                "site_id": str(self.site.id),
                "name": "Menu principal",
                "location": "HEADER",
            },
            format="json",
        )
        self.assertEqual(menu.status_code, 201, menu.data)
        menu_obj = CMSMenu.objects.get(pk=menu.data["id"])

        item = self.client.post(
            "/api/v1/tariku/cms/menu-items/",
            {
                "menu": str(menu_obj.id),
                "label": "Accueil",
                "type": "URL",
                "url": "/",
            },
            format="json",
        )
        self.assertEqual(item.status_code, 201, item.data)
        self.assertEqual(menu_obj.items.count(), 1)
