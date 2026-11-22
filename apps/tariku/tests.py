from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from .models import ArtworkMedia, Building, Floor, Museum, MuseumInvitation, MuseumMember, MuseumRolePermission

User = get_user_model()


class MuseumRegistrationFlowTests(APITestCase):
    def test_register_login_create_museum_and_access_backoffice_data(self):
        register = self.client.post(
            "/api/v1/auth/register/",
            {
                "username": "curateur",
                "email": "curateur@example.com",
                "display_name": "Camille Curatrice",
                "password": "MotDePasse!2026",
                "password_confirm": "MotDePasse!2026",
            },
            format="json",
        )
        self.assertEqual(register.status_code, 201, register.data)

        login = self.client.post(
            "/api/v1/auth/token/",
            {"username": "curateur", "password": "MotDePasse!2026"},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.data)
        self.assertIn("access", login.data)
        self.assertEqual(login.data["user"]["display_name"], "Camille Curatrice")
        token = login.data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        created = self.client.post(
            "/api/v1/tariku/museums/",
            {
                "name": "Musée des Arts",
                "legal_name": "Association Musée des Arts",
                "city": "Lyon",
                "country": "France",
                "email": "contact@musee-arts.fr",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        museum_payload = created.data
        self.assertEqual(museum_payload["name"], "Musée des Arts")
        self.assertEqual(museum_payload["role"], "OWNER")
        self.assertEqual(museum_payload["status"], "ACTIVE")

        museum = Museum.objects.get(pk=museum_payload["id"])
        self.assertEqual(museum.owner.username, "curateur")
        self.assertTrue(MuseumMember.objects.filter(museum=museum, user__username="curateur", role="OWNER").exists())
        self.assertEqual(Building.objects.filter(museum=museum).count(), 1)
        self.assertEqual(Floor.objects.filter(building__museum=museum).count(), 1)

        listing = self.client.get("/api/v1/tariku/museums/?page_size=100")
        self.assertEqual(listing.status_code, 200, listing.data)
        self.assertEqual(listing.data["count"], 1)

        me = self.client.get("/api/v1/auth/me/")
        self.assertEqual(me.status_code, 200, me.data)
        self.assertEqual(me.data["memberships"][0]["museum"], "Musée des Arts")
        self.assertEqual(me.data["memberships"][0]["role"], "OWNER")

        overview = self.client.get(f"/api/v1/tariku/museums/{museum.id}/overview/")
        self.assertEqual(overview.status_code, 200, overview.data)
        self.assertEqual(overview.data["counts"]["buildings"], 1)
        self.assertEqual(overview.data["counts"]["floors"], 1)

    def test_user_cannot_access_another_museum(self):
        owner = User.objects.create_user("owner", password="MotDePasse!2026")
        other = User.objects.create_user("other", password="MotDePasse!2026")
        museum = Museum.objects.create(owner=owner, display_name="Musée privé")
        MuseumMember.objects.create(museum=museum, user=owner, role="OWNER")

        self.client.force_authenticate(other)
        response = self.client.get(f"/api/v1/tariku/museums/{museum.id}/")
        self.assertEqual(response.status_code, 404)


class ArtworkCatalogTests(APITestCase):
    def setUp(self):
        import io

        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.user = User.objects.create_user("editeur", password="MotDePasse!2026")
        self.museum = Museum.objects.create(owner=self.user, display_name="Musée Test")
        MuseumMember.objects.create(museum=self.museum, user=self.user, role="OWNER")
        self.client.force_authenticate(self.user)

        buffer = io.BytesIO()
        Image.new("RGB", (32, 24), (90, 70, 50)).save(buffer, format="PNG")
        self.image = SimpleUploadedFile("oeuvre.png", buffer.getvalue(), content_type="image/png")

    def test_artwork_category_image_analytics_and_public_tracking(self):
        category = self.client.post(
            "/api/v1/tariku/collections/",
            {"museum_id": str(self.museum.id), "name": "Antiquités"},
            format="json",
        )
        self.assertEqual(category.status_code, 201, category.data)

        created = self.client.post(
            "/api/v1/tariku/artworks/",
            {
                "museum_id": str(self.museum.id),
                "title": "Masque rituel",
                "inventory_number": "INV-001",
                "collection_id": category.data["id"],
                "status": "PUBLISHED",
                "description": "Une œuvre de test.",
                "content_blocks": [
                    {"id": "block-1", "type": "text", "text": "Un texte de présentation."}
                ],
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        artwork = created.data
        self.assertEqual(artwork["collection_name"], "Antiquités")
        self.assertEqual(artwork["status"], "PUBLISHED")

        upload = self.client.post(
            f"/api/v1/tariku/artworks/{artwork['id']}/media/",
            {"file": self.image, "caption": "Vue frontale"},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 201, upload.data)
        self.assertTrue(upload.data["is_cover"])
        self.assertEqual(upload.data["kind"], "IMAGE")

        from django.core.files.uploadedfile import SimpleUploadedFile

        audio = self.client.post(
            f"/api/v1/tariku/artworks/{artwork['id']}/media/",
            {
                "file": SimpleUploadedFile("narration.mp3", b"ID3-audio-test", content_type="audio/mpeg"),
                "title": "Narration",
            },
            format="multipart",
        )
        self.assertEqual(audio.status_code, 201, audio.data)
        self.assertEqual(audio.data["kind"], "AUDIO")
        self.assertFalse(audio.data["is_cover"])

        document = self.client.post(
            f"/api/v1/tariku/artworks/{artwork['id']}/media/",
            {
                "file": SimpleUploadedFile("dossier.pdf", b"%PDF-test", content_type="application/pdf"),
                "title": "Dossier de l'œuvre",
            },
            format="multipart",
        )
        self.assertEqual(document.status_code, 201, document.data)
        self.assertEqual(document.data["kind"], "DOCUMENT")

        detail = self.client.get(f"/api/v1/tariku/artworks/{artwork['id']}/")
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertEqual(len(detail.data["media"]), 3)
        self.assertEqual(detail.data["content_blocks"][0]["type"], "text")
        self.assertIsNotNone(detail.data["cover_url"])

        stored_image = ArtworkMedia.objects.get(pk=upload.data["id"])
        self.assertEqual(len(stored_image.embedding), 512)
        self.assertTrue(stored_image.phash)

        self.client.force_authenticate(None)
        import io
        from PIL import Image

        buf = io.BytesIO()
        Image.new("RGB", (32, 24), (90, 70, 50)).save(buf, format="PNG")
        visual = self.client.post(
            "/api/v1/tariku/public/artworks/visual-search/",
            {
                "museum_slug": self.museum.slug,
                "image": SimpleUploadedFile("query.png", buf.getvalue(), content_type="image/png"),
                "source": "ar",
                "session_key": "scan-session",
            },
            format="multipart",
        )
        self.assertEqual(visual.status_code, 200, visual.data)
        self.assertEqual(visual.data["count"], 1)
        self.assertEqual(visual.data["results"][0]["artwork"]["id"], artwork["id"])
        self.assertGreaterEqual(visual.data["results"][0]["visual_score"], 0.72)

        public_museum = self.client.get(
            f"/api/v1/tariku/public/museums/{self.museum.slug}/"
        )
        self.assertEqual(public_museum.status_code, 200, public_museum.data)
        self.assertEqual(public_museum.data["name"], "Musée Test")

        public_artworks = self.client.get(
            f"/api/v1/tariku/public/museums/{self.museum.slug}/artworks/"
        )
        self.assertEqual(public_artworks.status_code, 200, public_artworks.data)
        self.assertEqual(len(public_artworks.data), 1)
        self.assertEqual(public_artworks.data[0]["title"], "Masque rituel")
        self.client.force_authenticate(self.user)

        media_ids = [item["id"] for item in detail.data["media"]]
        reordered = self.client.post(
            f"/api/v1/tariku/artworks/{artwork['id']}/media/reorder/",
            {"media_ids": list(reversed(media_ids))},
            format="json",
        )
        self.assertEqual(reordered.status_code, 200, reordered.data)
        self.assertEqual([item["id"] for item in reordered.data], list(reversed(media_ids)))

        public = self.client.get(
            f"/api/v1/tariku/public/artworks/{self.museum.slug}/{artwork['slug']}/"
        )
        self.assertEqual(public.status_code, 200, public.data)

        for session in ("session-a", "session-b"):
            event = self.client.post(
                f"/api/v1/tariku/public/artworks/{self.museum.slug}/{artwork['slug']}/view/",
                {"session_key": session, "source": "test"},
                format="json",
            )
            self.assertEqual(event.status_code, 202, event.data)

        media_event = self.client.post(
            f"/api/v1/tariku/public/artworks/{self.museum.slug}/{artwork['slug']}/view/",
            {
                "session_key": "session-a",
                "source": "test-media",
                "event": "MEDIA",
                "metadata": {"media_id": upload.data["id"], "kind": "IMAGE"},
            },
            format="json",
        )
        self.assertEqual(media_event.status_code, 202, media_event.data)
        self.assertEqual(media_event.data["event"], "MEDIA")

        forged_scan = self.client.post(
            f"/api/v1/tariku/public/artworks/{self.museum.slug}/{artwork['slug']}/view/",
            {"session_key": "forged", "event": "SCAN"},
            format="json",
        )
        self.assertEqual(forged_scan.status_code, 400)

        analytics = self.client.get(f"/api/v1/tariku/artworks/{artwork['id']}/analytics/")
        self.assertEqual(analytics.status_code, 200, analytics.data)
        self.assertEqual(analytics.data["total_views"], 2)
        self.assertEqual(analytics.data["total_scans"], 1)
        self.assertEqual(analytics.data["total_media_opens"], 1)
        self.assertEqual(analytics.data["unique_views"], 2)
        self.assertEqual(analytics.data["unique_visitors"], 3)
        self.assertGreaterEqual(analytics.data["average_confidence"], 72)
        self.assertGreaterEqual(analytics.data["average_scan_ms"], 0)
        self.assertEqual(len(analytics.data["by_day"]), 14)
        self.assertTrue(analytics.data["recent_events"])
        self.assertTrue(analytics.data["sources"])
        self.assertIsNotNone(analytics.data["last_event_at"])

        listing = self.client.get(
            f"/api/v1/tariku/artworks/?museum={self.museum.id}&search=Masque"
        )
        self.assertEqual(listing.status_code, 200, listing.data)
        self.assertEqual(listing.data["count"], 1)


class ArtworkPermissionTests(APITestCase):
    def setUp(self):
        self.owner = User.objects.create_user("owner2", password="MotDePasse!2026")
        self.viewer = User.objects.create_user("viewer", password="MotDePasse!2026")
        self.museum = Museum.objects.create(owner=self.owner, display_name="Musée Permissions")
        MuseumMember.objects.create(museum=self.museum, user=self.owner, role="OWNER")
        MuseumMember.objects.create(museum=self.museum, user=self.viewer, role="VIEWER")
        self.artwork = self.museum.artworks.create(title="Œuvre protégée")
        self.client.force_authenticate(self.viewer)

    def test_viewer_cannot_create_update_delete_or_index(self):
        create = self.client.post(
            "/api/v1/tariku/artworks/",
            {"museum_id": str(self.museum.id), "title": "Interdite"},
            format="json",
        )
        self.assertEqual(create.status_code, 403)
        update = self.client.patch(
            f"/api/v1/tariku/artworks/{self.artwork.id}/",
            {"title": "Modifiée"},
            format="json",
        )
        self.assertEqual(update.status_code, 403)
        delete = self.client.delete(f"/api/v1/tariku/artworks/{self.artwork.id}/")
        self.assertEqual(delete.status_code, 403)
        index = self.client.post(
            f"/api/v1/tariku/artworks/{self.artwork.id}/index-visual/", {}, format="json"
        )
        self.assertEqual(index.status_code, 403)

    def test_owner_can_reindex_visual_media(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post(
            f"/api/v1/tariku/artworks/{self.artwork.id}/index-visual/", {}, format="json"
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["indexed"], 0)
        self.assertEqual(response.data["failed"], 0)


class VisualIndexAutomationTests(APITestCase):
    def setUp(self):
        import io

        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        self.user = User.objects.create_user("indexer", password="MotDePasse!2026")
        self.museum = Museum.objects.create(owner=self.user, display_name="Musée Index")
        MuseumMember.objects.create(museum=self.museum, user=self.user, role="OWNER")
        self.artwork = self.museum.artworks.create(title="Œuvre indexée", status="PUBLISHED")
        self.client.force_authenticate(self.user)
        buffer = io.BytesIO()
        Image.new("RGB", (24, 24), (100, 30, 20)).save(buffer, format="PNG")
        self.first_image = SimpleUploadedFile("index-a.png", buffer.getvalue(), content_type="image/png")

    def _image(self, color):
        import io
        from PIL import Image
        from django.core.files.uploadedfile import SimpleUploadedFile

        buffer = io.BytesIO()
        Image.new("RGB", (24, 24), color).save(buffer, format="PNG")
        return SimpleUploadedFile("index-b.png", buffer.getvalue(), content_type="image/png")

    def test_media_add_update_and_delete_keep_visual_index_coherent(self):
        upload = self.client.post(
            f"/api/v1/tariku/artworks/{self.artwork.id}/media/",
            {"file": self.first_image},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 201, upload.data)
        self.assertTrue(upload.data["embedding_ready"])
        old_embedding = ArtworkMedia.objects.get(pk=upload.data["id"]).embedding

        updated = self.client.patch(
            f"/api/v1/tariku/artworks/{self.artwork.id}/media/{upload.data['id']}/",
            {"file": self._image((20, 180, 90))},
            format="multipart",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertTrue(updated.data["embedding_ready"])
        new_embedding = ArtworkMedia.objects.get(pk=upload.data["id"]).embedding
        self.assertNotEqual(old_embedding, new_embedding)

        deleted = self.client.delete(
            f"/api/v1/tariku/artworks/{self.artwork.id}/media/{upload.data['id']}/"
        )
        self.assertEqual(deleted.status_code, 204)
        self.assertFalse(ArtworkMedia.objects.filter(pk=upload.data["id"]).exists())


class RbacInvitationTests(APITestCase):
    def setUp(self):
        from datetime import timedelta

        from django.test import override_settings
        from django.utils import timezone

        self._override = override_settings(
            TARIKU_INVITATION_DEBUG_RETURN_TOKEN=True,
            EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        )
        self._override.enable()

        self.owner = User.objects.create_user("owner-rbac", password="MotDePasse!2026")
        self.admin = User.objects.create_user("admin-rbac", password="MotDePasse!2026")
        self.editor = User.objects.create_user("editor-rbac", password="MotDePasse!2026")
        self.viewer = User.objects.create_user("viewer-rbac", password="MotDePasse!2026")
        self.outsider = User.objects.create_user("outsider-rbac", password="MotDePasse!2026")
        self.museum = Museum.objects.create(owner=self.owner, display_name="Musée RBAC")
        self.other_museum = Museum.objects.create(owner=self.outsider, display_name="Autre musée")
        self.owner_member = MuseumMember.objects.create(
            museum=self.museum, user=self.owner, role="OWNER"
        )
        self.admin_member = MuseumMember.objects.create(
            museum=self.museum, user=self.admin, role="ADMIN"
        )
        self.editor_member = MuseumMember.objects.create(
            museum=self.museum, user=self.editor, role="EDITOR"
        )
        self.viewer_member = MuseumMember.objects.create(
            museum=self.museum, user=self.viewer, role="VIEWER"
        )
        MuseumMember.objects.create(
            museum=self.other_museum, user=self.outsider, role="OWNER"
        )
        self.client.force_authenticate(self.owner)

    def tearDown(self):
        self._override.disable()

    def _invite(self, email="invite@example.com", role="EDITOR"):
        return self.client.post(
            f"/api/v1/tariku/museums/{self.museum.id}/invitations/",
            {"email": email, "role": role},
            format="json",
        )

    @staticmethod
    def _token_from_response(response):
        url = response.data["accept_url"]
        return url.rsplit("/", 1)[-1]

    def test_owner_can_list_team_and_roles(self):
        members = self.client.get(
            f"/api/v1/tariku/museums/{self.museum.id}/members/"
        )
        self.assertEqual(members.status_code, 200)
        self.assertEqual(len(members.data), 4)
        self.assertTrue(any(item["is_owner"] for item in members.data))
        roles = self.client.get(f"/api/v1/tariku/museums/{self.museum.id}/roles/")
        self.assertEqual(roles.status_code, 200)
        self.assertEqual(len(roles.data["roles"]), 6)
        self.assertTrue(roles.data["can_manage"])
        self.assertIn("members.invite", roles.data["permission_groups"]["Musée"])

    def test_viewer_can_view_team_but_cannot_invite(self):
        self.client.force_authenticate(self.viewer)
        members = self.client.get(
            f"/api/v1/tariku/museums/{self.museum.id}/members/"
        )
        self.assertEqual(members.status_code, 200)
        invitation = self._invite()
        self.assertEqual(invitation.status_code, 403)
        listing = self.client.get(
            f"/api/v1/tariku/museums/{self.museum.id}/invitations/"
        )
        self.assertEqual(listing.status_code, 403)

    def test_admin_can_invite_editor_but_not_admin(self):
        self.client.force_authenticate(self.admin)
        allowed = self._invite("new-editor@example.com", "EDITOR")
        self.assertEqual(allowed.status_code, 201, allowed.data)
        forbidden = self._invite("new-admin@example.com", "ADMIN")
        self.assertEqual(forbidden.status_code, 403)

    def test_owner_can_invite_and_accept_new_account(self):
        response = self._invite("new-user@example.com", "CURATOR")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data["accept_url"])
        token = self._token_from_response(response)

        preview = self.client.get(f"/api/v1/tariku/public/invitations/{token}/")
        self.assertEqual(preview.status_code, 200)
        self.assertTrue(preview.data["valid"])
        self.assertFalse(preview.data["existing_user"])

        self.client.force_authenticate(None)
        accepted = self.client.post(
            f"/api/v1/tariku/public/invitations/{token}/accept/",
            {"password": "MotDePasse!2026", "display_name": "Nouveau Curateur"},
            format="json",
        )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertIn("access", accepted.data)
        self.assertEqual(accepted.data["role"], "CURATOR")
        membership = MuseumMember.objects.get(
            museum=self.museum, user__email="new-user@example.com"
        )
        self.assertEqual(membership.role, "CURATOR")
        self.assertTrue(membership.is_active)

    def test_existing_user_must_login_before_accepting(self):
        User.objects.create_user(username="existing-invitee", email="existing@example.com", password="MotDePasse!2026")
        response = self._invite("existing@example.com", "EDITOR")
        token = self._token_from_response(response)
        self.client.force_authenticate(None)
        preview = self.client.get(f"/api/v1/tariku/public/invitations/{token}/")
        self.assertTrue(preview.data["existing_user"])
        refused = self.client.post(
            f"/api/v1/tariku/public/invitations/{token}/accept/",
            {"password": "MotDePasse!2026"},
            format="json",
        )
        self.assertEqual(refused.status_code, 401)
        self.assertEqual(refused.data["code"], "login_required")
        existing = User.objects.get(email="existing@example.com")
        self.client.force_authenticate(existing)
        accepted = self.client.post(
            f"/api/v1/tariku/public/invitations/{token}/accept/",
            {},
            format="json",
        )
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertTrue(
            MuseumMember.objects.filter(museum=self.museum, user=existing).exists()
        )

    def test_wrong_account_cannot_accept_invitation(self):
        response = self._invite("target@example.com", "EDITOR")
        token = self._token_from_response(response)
        self.client.force_authenticate(self.outsider)
        refused = self.client.post(
            f"/api/v1/tariku/public/invitations/{token}/accept/",
            {},
            format="json",
        )
        self.assertEqual(refused.status_code, 403)
        self.assertEqual(refused.data["code"], "email_mismatch")

    def test_duplicate_pending_invitation_is_rejected(self):
        first = self._invite("duplicate@example.com", "VIEWER")
        self.assertEqual(first.status_code, 201)
        second = self._invite("duplicate@example.com", "EDITOR")
        self.assertEqual(second.status_code, 409)
        self.assertEqual(second.data["code"], "invitation_exists")

    def test_revoke_and_expire_invitation(self):
        response = self._invite("revoked@example.com", "VIEWER")
        invitation_id = response.data["id"]
        revoked = self.client.post(
            f"/api/v1/tariku/museums/{self.museum.id}/invitations/{invitation_id}/revoke/",
            {},
            format="json",
        )
        self.assertEqual(revoked.status_code, 200)
        self.assertEqual(revoked.data["status"], "REVOKED")
        token = self._token_from_response(response)
        preview = self.client.get(f"/api/v1/tariku/public/invitations/{token}/")
        self.assertFalse(preview.data["valid"])

        expired_response = self._invite("expired@example.com", "VIEWER")
        from django.utils import timezone
        from datetime import timedelta

        invitation = MuseumInvitation.objects.get(pk=expired_response.data["id"])
        invitation.expires_at = timezone.now() - timedelta(days=1)
        invitation.save(update_fields=["expires_at", "updated_at"])
        expired_token = self._token_from_response(expired_response)
        preview = self.client.get(
            f"/api/v1/tariku/public/invitations/{expired_token}/"
        )
        self.assertEqual(preview.data["status"], "EXPIRED")
        self.client.force_authenticate(None)
        refused = self.client.post(
            f"/api/v1/tariku/public/invitations/{expired_token}/accept/",
            {"password": "MotDePasse!2026"},
            format="json",
        )
        self.assertEqual(refused.status_code, 410)

    def test_owner_is_protected_and_admin_cannot_manage_admins(self):
        self.client.force_authenticate(self.admin)
        change_owner = self.client.patch(
            f"/api/v1/tariku/museums/{self.museum.id}/members/{self.owner_member.id}/",
            {"role": "VIEWER"},
            format="json",
        )
        self.assertEqual(change_owner.status_code, 400)
        remove_owner = self.client.delete(
            f"/api/v1/tariku/museums/{self.museum.id}/members/{self.owner_member.id}/"
        )
        self.assertEqual(remove_owner.status_code, 400)

        other_admin = User.objects.create_user("other-admin@example.com", password="MotDePasse!2026")
        MuseumMember.objects.create(
            museum=self.museum, user=other_admin, role="ADMIN"
        )
        change_admin = self.client.patch(
            f"/api/v1/tariku/museums/{self.museum.id}/members/"
            f"{MuseumMember.objects.get(museum=self.museum, user=other_admin).id}/",
            {"role": "VIEWER"},
            format="json",
        )
        self.assertEqual(change_admin.status_code, 403)

    def test_owner_can_change_roles_but_cannot_assign_owner(self):
        response = self.client.patch(
            f"/api/v1/tariku/museums/{self.museum.id}/members/{self.editor_member.id}/",
            {"role": "CURATOR"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.editor_member.refresh_from_db()
        self.assertEqual(self.editor_member.role, "CURATOR")

        forbidden = self.client.patch(
            f"/api/v1/tariku/museums/{self.museum.id}/members/{self.admin_member.id}/",
            {"role": "OWNER"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_museum_isolation_for_team_endpoints(self):
        self.client.force_authenticate(self.outsider)
        members = self.client.get(
            f"/api/v1/tariku/museums/{self.museum.id}/members/"
        )
        self.assertEqual(members.status_code, 404)
        invitations = self.client.get(
            f"/api/v1/tariku/museums/{self.museum.id}/invitations/"
        )
        self.assertEqual(invitations.status_code, 404)

    def test_role_permissions_are_customizable_by_owner_only(self):
        roles = self.client.get(f"/api/v1/tariku/museums/{self.museum.id}/roles/")
        editor_role = next(
            item for item in roles.data["roles"] if item["code"] == "EDITOR"
        )
        permissions = [
            code for code in editor_role["permissions"] if code != "objects.delete"
        ]
        updated = self.client.put(
            f"/api/v1/tariku/museums/{self.museum.id}/roles/EDITOR/permissions/",
            {"permissions": permissions},
            format="json",
        )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertNotIn("objects.delete", updated.data["permissions"])
        self.editor.refresh_from_db()
        self.assertFalse(self.editor.has_museum_permission(self.museum, "objects.delete"))

        self.client.force_authenticate(self.admin)
        forbidden = self.client.put(
            f"/api/v1/tariku/museums/{self.museum.id}/roles/EDITOR/permissions/",
            {"permissions": permissions},
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

        self.client.force_authenticate(self.owner)
        owner_role = self.client.put(
            f"/api/v1/tariku/museums/{self.museum.id}/roles/OWNER/permissions/",
            {"permissions": []},
            format="json",
        )
        self.assertEqual(owner_role.status_code, 400)
