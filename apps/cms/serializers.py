from __future__ import annotations

import hashlib
import os

from django.conf import settings
from django.utils.text import slugify
from PIL import Image
from rest_framework import serializers

from apps.tariku.models import Museum

from .models import (
    CMSAsset,
    CMSBlock,
    CMSFolder,
    CMSMenu,
    CMSMenuItem,
    CMSPage,
    CMSPageVersion,
    CMSPublication,
    CMSRedirect,
    CMSRoute,
    CMSSite,
    CMSTemplate,
)
from .domains import public_url
from .permissions import (
    can_admin_site,
    can_edit_site,
    can_publish_site,
    can_view_site,
    role_for_site,
)
from .services import site_path_for_page


class CMSAssetSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=False)
    file_url = serializers.SerializerMethodField()
    folder_name = serializers.CharField(source="folder.name", read_only=True)
    uploaded_by_name = serializers.CharField(source="uploaded_by.name", read_only=True)

    class Meta:
        model = CMSAsset
        fields = (
            "id",
            "site",
            "folder",
            "folder_name",
            "file",
            "file_url",
            "kind",
            "title",
            "alt",
            "description",
            "mime",
            "size",
            "width",
            "height",
            "checksum",
            "variants",
            "metadata",
            "uploaded_by",
            "uploaded_by_name",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "site",
            "kind",
            "mime",
            "size",
            "width",
            "height",
            "checksum",
            "variants",
            "metadata",
            "uploaded_by",
            "uploaded_by_name",
            "created_at",
            "updated_at",
        )

    def get_file_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.file.url) if request else obj.file.url

    def validate_file(self, value):
        max_size = getattr(settings, "TARIKU_MAX_UPLOAD_SIZE", 20 * 1024 * 1024)
        if value.size > max_size:
            raise serializers.ValidationError("Fichier trop volumineux.")
        content_type = (getattr(value, "content_type", "") or "").lower()
        ext = os.path.splitext(value.name or "")[1].lower()
        if content_type == "image/svg+xml" or ext == ".svg":
            raise serializers.ValidationError(
                "Les SVG seront activés après la phase de sanitisation sécurisée."
            )
        if not (
            content_type.startswith("image/")
            or content_type.startswith("video/")
            or content_type == "application/pdf"
            or ext in {".pdf", ".doc", ".docx", ".txt", ".csv", ".xlsx", ".zip"}
        ):
            raise serializers.ValidationError("Format de média non pris en charge.")
        return value

    def create(self, validated_data):
        request = self.context["request"]
        site = self.context["site"]
        upload = validated_data.get("file")
        if upload is None:
            raise serializers.ValidationError({"file": "Ajoutez un fichier."})
        content_type = (getattr(upload, "content_type", "") or "").lower()
        if content_type.startswith("image/"):
            kind = CMSAsset.Kind.IMAGE
        elif content_type.startswith("video/"):
            kind = CMSAsset.Kind.VIDEO
        else:
            kind = CMSAsset.Kind.DOCUMENT

        width = height = None
        if kind == CMSAsset.Kind.IMAGE:
            try:
                upload.seek(0)
                image = Image.open(upload)
                image.verify()
                upload.seek(0)
                image = Image.open(upload)
                width, height = image.size
            except Exception as exc:  # noqa: BLE001
                raise serializers.ValidationError({"file": "Image invalide."}) from exc
            finally:
                upload.seek(0)

        upload.seek(0)
        checksum = hashlib.sha256(upload.read()).hexdigest()
        upload.seek(0)
        asset = CMSAsset.objects.create(
            site=site,
            folder=validated_data.get("folder"),
            file=upload,
            kind=kind,
            title=validated_data.get("title", ""),
            alt=validated_data.get("alt", ""),
            description=validated_data.get("description", ""),
            mime=content_type,
            size=upload.size,
            width=width,
            height=height,
            checksum=checksum,
            uploaded_by=request.user,
        )
        return asset


class CMSSiteSerializer(serializers.ModelSerializer):
    museum_id = serializers.UUIDField(write_only=True, required=False)
    public_url = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    capabilities = serializers.SerializerMethodField()
    counts = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    favicon_url = serializers.SerializerMethodField()

    class Meta:
        model = CMSSite
        fields = (
            "id",
            "museum_id",
            "museum",
            "name",
            "slug",
            "domain",
            "public_url",
            "status",
            "is_default",
            "default_locale",
            "seo_defaults",
            "settings",
            "role",
            "capabilities",
            "counts",
            "logo_asset",
            "favicon_asset",
            "logo_url",
            "favicon_url",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "museum",
            "slug",
            "public_url",
            "role",
            "capabilities",
            "counts",
            "logo_url",
            "favicon_url",
            "created_at",
            "updated_at",
        )

    def get_public_url(self, obj):
        request = self.context.get("request")
        return public_url(request, obj, "/") if request else None

    def get_role(self, obj):
        request = self.context.get("request")
        return role_for_site(request.user, obj) if request else None

    def get_capabilities(self, obj):
        request = self.context.get("request")
        user = request.user if request else None
        return {
            "view": can_view_site(user, obj),
            "edit": can_edit_site(user, obj),
            "publish": can_publish_site(user, obj),
            "manage": can_admin_site(user, obj),
        }

    def get_counts(self, obj):
        return {
            "pages": obj.pages.count(),
            "published": obj.pages.filter(status=CMSPage.Status.PUBLISHED).count(),
            "drafts": obj.pages.filter(status=CMSPage.Status.DRAFT).count(),
            "assets": obj.assets.count(),
            "blocks": obj.blocks.count(),
            "templates": obj.templates.count(),
        }

    def get_logo_url(self, obj):
        if not obj.logo_asset or not obj.logo_asset.file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.logo_asset.file.url) if request else obj.logo_asset.file.url

    def get_favicon_url(self, obj):
        if not obj.favicon_asset or not obj.favicon_asset.file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.favicon_asset.file.url) if request else obj.favicon_asset.file.url

    def validate(self, attrs):
        request = self.context["request"]
        museum_id = attrs.pop("museum_id", None)
        if self.instance is None:
            if not museum_id:
                raise serializers.ValidationError({"museum_id": "Musée requis."})
            museum = Museum.objects.filter(pk=museum_id).first()
            if museum is None:
                raise serializers.ValidationError({"museum_id": "Musée introuvable."})
            if not can_admin_site(request.user, CMSSite(museum=museum)):
                raise serializers.ValidationError(
                    {"museum_id": "Droits administrateur requis pour créer un site."}
                )
            attrs["museum"] = museum
        elif "museum_id" in attrs:
            raise serializers.ValidationError({"museum_id": "Le musée ne peut pas être modifié."})
        return attrs


class CMSFolderSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)

    class Meta:
        model = CMSFolder
        fields = (
            "id",
            "site_id",
            "site",
            "parent",
            "name",
            "slug",
            "sort_order",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "slug", "created_at", "updated_at")


class CMSBlockSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)
    thumbnail_url = serializers.SerializerMethodField()
    usage_count = serializers.SerializerMethodField()

    class Meta:
        model = CMSBlock
        fields = (
            "id",
            "site_id",
            "site",
            "name",
            "category",
            "kind",
            "scope",
            "project_data",
            "html",
            "css",
            "thumbnail_asset",
            "thumbnail_url",
            "usage_count",
            "is_system",
            "version",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "created_by", "created_at", "updated_at")

    def get_thumbnail_url(self, obj):
        if not obj.thumbnail_asset or not obj.thumbnail_asset.file:
            return None
        request = self.context.get("request")
        return (
            request.build_absolute_uri(obj.thumbnail_asset.file.url)
            if request
            else obj.thumbnail_asset.file.url
        )

    def get_usage_count(self, obj):
        return obj.instances.count()


class CMSTemplateSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)
    thumbnail_url = serializers.SerializerMethodField()

    class Meta:
        model = CMSTemplate
        fields = (
            "id",
            "site_id",
            "site",
            "name",
            "type",
            "project_data",
            "html",
            "css",
            "thumbnail_asset",
            "thumbnail_url",
            "is_system",
            "version",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "created_by", "created_at", "updated_at")

    def get_thumbnail_url(self, obj):
        if not obj.thumbnail_asset or not obj.thumbnail_asset.file:
            return None
        request = self.context.get("request")
        return (
            request.build_absolute_uri(obj.thumbnail_asset.file.url)
            if request
            else obj.thumbnail_asset.file.url
        )


class CMSRouteSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)
    page_title = serializers.CharField(source="page.title", read_only=True)

    class Meta:
        model = CMSRoute
        fields = (
            "id",
            "site_id",
            "site",
            "path",
            "page",
            "page_title",
            "kind",
            "redirect_to",
            "status_code",
            "is_active",
            "canonical",
            "lastmod",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "lastmod", "created_at", "updated_at")


class CMSPageListSerializer(serializers.ModelSerializer):
    path = serializers.CharField(read_only=True)
    route_path = serializers.SerializerMethodField()
    author_name = serializers.CharField(source="author.name", read_only=True)
    updated_by_name = serializers.CharField(source="updated_by.name", read_only=True)
    cover_url = serializers.SerializerMethodField()

    class Meta:
        model = CMSPage
        fields = (
            "id",
            "site",
            "parent",
            "name",
            "title",
            "slug",
            "path",
            "route_path",
            "status",
            "is_home",
            "sort_order",
            "version",
            "meta_title",
            "meta_description",
            "robots_index",
            "robots_follow",
            "author_name",
            "updated_by_name",
            "cover_url",
            "published_at",
            "scheduled_for",
            "created_at",
            "updated_at",
        )

    def get_route_path(self, obj):
        route = getattr(obj, "route", None)
        return route.path if route else None

    def get_cover_url(self, obj):
        if not obj.cover_asset or not obj.cover_asset.file:
            return None
        request = self.context.get("request")
        return (
            request.build_absolute_uri(obj.cover_asset.file.url)
            if request
            else obj.cover_asset.file.url
        )


class CMSPageSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)
    path = serializers.CharField(read_only=True)
    route_path = serializers.SerializerMethodField()
    author_name = serializers.CharField(source="author.name", read_only=True)
    updated_by_name = serializers.CharField(source="updated_by.name", read_only=True)
    cover_url = serializers.SerializerMethodField()
    og_image_url = serializers.SerializerMethodField()

    class Meta:
        model = CMSPage
        fields = (
            "id",
            "site_id",
            "site",
            "parent",
            "name",
            "title",
            "slug",
            "path",
            "route_path",
            "status",
            "project_data",
            "html",
            "css",
            "meta_title",
            "meta_description",
            "canonical_url",
            "og_title",
            "og_description",
            "og_image",
            "og_image_url",
            "robots_index",
            "robots_follow",
            "structured_data",
            "cover_asset",
            "cover_url",
            "author",
            "author_name",
            "updated_by",
            "updated_by_name",
            "published_at",
            "scheduled_for",
            "version",
            "is_home",
            "sort_order",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "site",
            "path",
            "route_path",
            "author",
            "author_name",
            "updated_by",
            "updated_by_name",
            "published_at",
            "scheduled_for",
            "version",
            "created_at",
            "updated_at",
        )

    def get_route_path(self, obj):
        route = getattr(obj, "route", None)
        return route.path if route else None

    def get_cover_url(self, obj):
        if not obj.cover_asset or not obj.cover_asset.file:
            return None
        request = self.context.get("request")
        return (
            request.build_absolute_uri(obj.cover_asset.file.url)
            if request
            else obj.cover_asset.file.url
        )

    def get_og_image_url(self, obj):
        if not obj.og_image or not obj.og_image.file:
            return None
        request = self.context.get("request")
        return (
            request.build_absolute_uri(obj.og_image.file.url)
            if request
            else obj.og_image.file.url
        )

    def validate(self, attrs):
        request = self.context["request"]
        site = self.context.get("site") or getattr(self.instance, "site", None)
        slug = attrs.get("slug")
        if slug and site:
            duplicate = CMSPage.objects.filter(site=site, slug=slug)
            if self.instance is not None:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError(
                    {"slug": "Ce slug est déjà utilisé sur ce site."}
                )
        if self.instance is None:
            if not site:
                raise serializers.ValidationError("Site CMS requis.")
            if not can_edit_site(request.user, site):
                raise serializers.ValidationError("Droits éditeur requis.")
            attrs["site"] = site
            attrs["author"] = request.user
            attrs["updated_by"] = request.user
        else:
            if not can_edit_site(request.user, self.instance.site):
                raise serializers.ValidationError("Droits éditeur requis.")
            attrs["updated_by"] = request.user
        parent = attrs.get("parent") or getattr(self.instance, "parent", None)
        if parent is not None and site is not None and parent.site_id != site.id:
            raise serializers.ValidationError(
                {"parent": "La page parente doit appartenir au même site."}
            )
        for field in ("cover_asset", "og_image"):
            asset = attrs.get(field)
            if asset is not None and site is not None and asset.site_id != site.id:
                raise serializers.ValidationError(
                    {field: "Ce média doit appartenir au même site."}
                )
        return attrs


class CMSPageVersionSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source="created_by.name", read_only=True)

    class Meta:
        model = CMSPageVersion
        fields = (
            "id",
            "page",
            "number",
            "snapshot",
            "created_by",
            "created_by_name",
            "source",
            "note",
            "created_at",
        )
        read_only_fields = fields


class CMSMenuSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)
    items_count = serializers.IntegerField(source="items.count", read_only=True)

    class Meta:
        model = CMSMenu
        fields = (
            "id",
            "site_id",
            "site",
            "name",
            "slug",
            "location",
            "is_active",
            "items_count",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "slug", "items_count", "created_at", "updated_at")


class CMSMenuItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CMSMenuItem
        fields = (
            "id",
            "menu",
            "parent",
            "label",
            "type",
            "page",
            "route",
            "url",
            "target",
            "sort_order",
            "is_visible",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at")


class CMSRedirectSerializer(serializers.ModelSerializer):
    site_id = serializers.UUIDField(write_only=True, required=False)

    class Meta:
        model = CMSRedirect
        fields = (
            "id",
            "site_id",
            "site",
            "from_path",
            "to_path",
            "status_code",
            "is_active",
            "hits",
            "created_by",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "site", "hits", "created_by", "created_at", "updated_at")


class CMSPublicationSerializer(serializers.ModelSerializer):
    page_title = serializers.CharField(source="page.title", read_only=True)
    published_by_name = serializers.CharField(source="published_by.name", read_only=True)

    class Meta:
        model = CMSPublication
        fields = (
            "id",
            "page",
            "page_title",
            "version",
            "action",
            "scheduled_for",
            "published_by",
            "published_by_name",
            "published_at",
            "status",
            "notes",
            "created_at",
        )
        read_only_fields = fields
