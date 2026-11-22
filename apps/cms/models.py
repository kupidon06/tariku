from __future__ import annotations

import os
import uuid

from django.conf import settings as django_settings
from django.core.exceptions import ObjectDoesNotExist
from django.db import models
from django.db.models import Q
from django.utils.text import slugify

from common.models import BaseModel

from .utils import normalize_route_path


def cms_asset_upload(instance, filename):
    ext = os.path.splitext(filename or "")[1].lower() or ".bin"
    return f"tariku/cms/{instance.site_id}/assets/{uuid.uuid4().hex}{ext}"


class CMSSite(BaseModel):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Actif"
        PAUSED = "PAUSED", "En pause"
        ARCHIVED = "ARCHIVED", "Archivé"

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="cms_sites"
    )
    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True, blank=True)
    domain = models.CharField(max_length=255, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    is_default = models.BooleanField(default=False)
    logo_asset = models.ForeignKey(
        "cms.CMSAsset",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    favicon_asset = models.ForeignKey(
        "cms.CMSAsset",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    default_locale = models.CharField(max_length=8, default="fr")
    seo_defaults = models.JSONField(default=dict, blank=True)
    settings = models.JSONField(default=dict, blank=True)
    custom_head = models.TextField(blank=True, default="")
    custom_body = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_cms_sites",
    )

    class Meta(BaseModel.Meta):
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum"],
                condition=Q(is_default=True),
                name="unique_default_cms_site_per_museum",
            )
        ]
        indexes = [
            models.Index(fields=["museum", "status"]),
            models.Index(fields=["slug"]),
        ]

    def __str__(self):
        return f"{self.name} ({self.slug})"

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "site"
            slug = base
            number = 2
            while CMSSite.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)


class CMSFolder(BaseModel):
    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="folders")
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
    )
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "name"]
        constraints = [
            models.UniqueConstraint(fields=["site", "slug"], name="unique_cms_folder_slug")
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "dossier"
            slug = base
            number = 2
            while CMSFolder.objects.filter(site=self.site, slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)


class CMSAsset(BaseModel):
    class Kind(models.TextChoices):
        IMAGE = "IMAGE", "Image"
        VIDEO = "VIDEO", "Vidéo"
        DOCUMENT = "DOCUMENT", "Document"
        SVG = "SVG", "SVG"

    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="assets")
    folder = models.ForeignKey(
        CMSFolder,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assets",
    )
    file = models.FileField(upload_to=cms_asset_upload)
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.IMAGE)
    title = models.CharField(max_length=200, blank=True, default="")
    alt = models.CharField(max_length=300, blank=True, default="")
    description = models.TextField(blank=True, default="")
    mime = models.CharField(max_length=120, blank=True, default="")
    size = models.PositiveBigIntegerField(default=0)
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    checksum = models.CharField(max_length=64, blank=True, default="")
    variants = models.JSONField(default=dict, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    uploaded_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_cms_assets",
    )

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["site", "kind"]),
            models.Index(fields=["site", "created_at"]),
        ]

    def __str__(self):
        return self.title or self.alt or self.file.name


class CMSBlock(BaseModel):
    class Kind(models.TextChoices):
        SYSTEM = "SYSTEM", "Système"
        CUSTOM = "CUSTOM", "Personnalisé"

    class Scope(models.TextChoices):
        INDEPENDENT = "INDEPENDENT", "Indépendant"
        GLOBAL = "GLOBAL", "Global"

    site = models.ForeignKey(
        CMSSite,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="blocks",
    )
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=80, default="Général")
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.CUSTOM)
    scope = models.CharField(max_length=20, choices=Scope.choices, default=Scope.INDEPENDENT)
    project_data = models.JSONField(default=dict, blank=True)
    html = models.TextField(blank=True, default="")
    css = models.TextField(blank=True, default="")
    thumbnail_asset = models.ForeignKey(
        CMSAsset,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    is_system = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_cms_blocks",
    )

    class Meta(BaseModel.Meta):
        ordering = ["category", "name"]
        indexes = [models.Index(fields=["site", "category"])]

    def __str__(self):
        return self.name


class CMSTemplate(BaseModel):
    class Type(models.TextChoices):
        PAGE = "PAGE", "Page complète"
        HEADER = "HEADER", "Header"
        FOOTER = "FOOTER", "Footer"
        SECTION = "SECTION", "Section"
        LANDING = "LANDING", "Landing page"
        EXHIBITION = "EXHIBITION", "Exposition"
        EVENT = "EVENT", "Événement"
        COLLECTION = "COLLECTION", "Collection"
        ABOUT = "ABOUT", "Présentation du musée"

    site = models.ForeignKey(
        CMSSite,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="templates",
    )
    name = models.CharField(max_length=200)
    type = models.CharField(max_length=20, choices=Type.choices, default=Type.PAGE)
    project_data = models.JSONField(default=dict, blank=True)
    html = models.TextField(blank=True, default="")
    css = models.TextField(blank=True, default="")
    thumbnail_asset = models.ForeignKey(
        CMSAsset,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    is_system = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_cms_templates",
    )

    class Meta(BaseModel.Meta):
        ordering = ["type", "name"]
        indexes = [models.Index(fields=["site", "type"])]

    def __str__(self):
        return self.name


class CMSPage(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        REVIEW = "REVIEW", "En revue"
        PUBLISHED = "PUBLISHED", "Publiée"
        SCHEDULED = "SCHEDULED", "Programmée"
        ARCHIVED = "ARCHIVED", "Archivée"

    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="pages")
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
    )
    name = models.CharField(max_length=200)
    title = models.CharField(max_length=240)
    slug = models.SlugField(max_length=260, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    project_data = models.JSONField(default=dict, blank=True)
    html = models.TextField(blank=True, default="")
    css = models.TextField(blank=True, default="")
    meta_title = models.CharField(max_length=240, blank=True, default="")
    meta_description = models.CharField(max_length=500, blank=True, default="")
    canonical_url = models.URLField(max_length=500, blank=True, default="")
    og_title = models.CharField(max_length=240, blank=True, default="")
    og_description = models.CharField(max_length=500, blank=True, default="")
    og_image = models.ForeignKey(
        CMSAsset,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    robots_index = models.BooleanField(default=True)
    robots_follow = models.BooleanField(default=True)
    structured_data = models.JSONField(default=dict, blank=True)
    cover_asset = models.ForeignKey(
        CMSAsset,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    author = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="authored_cms_pages",
    )
    updated_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_cms_pages",
    )
    published_at = models.DateTimeField(null=True, blank=True)
    scheduled_for = models.DateTimeField(null=True, blank=True)
    version = models.PositiveIntegerField(default=1)
    is_home = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "-updated_at"]
        constraints = [
            models.UniqueConstraint(fields=["site", "slug"], name="unique_cms_page_slug"),
            models.UniqueConstraint(
                fields=["site"],
                condition=Q(is_home=True),
                name="unique_cms_home_page_per_site",
            ),
        ]
        indexes = [
            models.Index(fields=["site", "status"]),
            models.Index(fields=["site", "updated_at"]),
        ]

    def __str__(self):
        return self.title or self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.title or self.name) or "page"
            slug = base
            number = 2
            while CMSPage.objects.filter(site=self.site, slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)

    @property
    def path(self):
        try:
            return self.route.path
        except ObjectDoesNotExist:
            return f"/{self.slug}" if self.slug else "/"


class CMSRoute(BaseModel):
    class Kind(models.TextChoices):
        PAGE = "PAGE", "Page"
        REDIRECT = "REDIRECT", "Redirection"

    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="routes")
    path = models.CharField(max_length=500)
    page = models.OneToOneField(
        CMSPage,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="route",
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.PAGE)
    redirect_to = models.CharField(max_length=500, blank=True, default="")
    status_code = models.PositiveSmallIntegerField(
        choices=[(301, "301"), (302, "302")], default=301
    )
    is_active = models.BooleanField(default=True)
    canonical = models.BooleanField(default=True)
    lastmod = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["path"]
        constraints = [
            models.UniqueConstraint(fields=["site", "path"], name="unique_cms_route_path")
        ]
        indexes = [models.Index(fields=["site", "is_active"])]

    def __str__(self):
        return f"{self.site.slug}{self.path}"

    def save(self, *args, **kwargs):
        self.path = normalize_route_path(self.path)
        super().save(*args, **kwargs)


class CMSPageVersion(BaseModel):
    class Source(models.TextChoices):
        MANUAL = "MANUAL", "Sauvegarde manuelle"
        PUBLISH = "PUBLISH", "Publication"
        RESTORE = "RESTORE", "Restauration"
        IMPORT = "IMPORT", "Import"

    page = models.ForeignKey(CMSPage, on_delete=models.CASCADE, related_name="versions")
    number = models.PositiveIntegerField()
    snapshot = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cms_page_versions",
    )
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.MANUAL)
    note = models.CharField(max_length=300, blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-number"]
        constraints = [
            models.UniqueConstraint(fields=["page", "number"], name="unique_cms_page_version")
        ]

    def __str__(self):
        return f"{self.page.title} v{self.number}"


class CMSBlockInstance(BaseModel):
    page = models.ForeignKey(CMSPage, on_delete=models.CASCADE, related_name="block_instances")
    block = models.ForeignKey(CMSBlock, on_delete=models.CASCADE, related_name="instances")
    node_id = models.CharField(max_length=120)
    detached = models.BooleanField(default=False)
    overrides = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["page", "node_id"], name="unique_cms_block_instance_node"
            )
        ]
        indexes = [models.Index(fields=["block", "page"])]

    def __str__(self):
        return f"{self.block.name} — {self.page.title}"


class CMSMenu(BaseModel):
    class Location(models.TextChoices):
        HEADER = "HEADER", "Header"
        FOOTER = "FOOTER", "Footer"
        SIDEBAR = "SIDEBAR", "Sidebar"

    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="menus")
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, blank=True)
    location = models.CharField(
        max_length=20, choices=Location.choices, default=Location.HEADER
    )
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["location", "name"]
        constraints = [
            models.UniqueConstraint(fields=["site", "slug"], name="unique_cms_menu_slug")
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "menu"
            slug = base
            number = 2
            while CMSMenu.objects.filter(site=self.site, slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)


class CMSMenuItem(BaseModel):
    class Type(models.TextChoices):
        PAGE = "PAGE", "Page CMS"
        ROUTE = "ROUTE", "Route CMS"
        URL = "URL", "Lien externe"

    menu = models.ForeignKey(CMSMenu, on_delete=models.CASCADE, related_name="items")
    parent = models.ForeignKey(
        "self",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="children",
    )
    label = models.CharField(max_length=160)
    type = models.CharField(max_length=20, choices=Type.choices, default=Type.PAGE)
    page = models.ForeignKey(
        CMSPage,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    route = models.ForeignKey(
        CMSRoute,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    url = models.CharField(max_length=500, blank=True, default="")
    target = models.CharField(
        max_length=20,
        choices=[("_self", "Même fenêtre"), ("_blank", "Nouvelle fenêtre")],
        default="_self",
    )
    sort_order = models.PositiveIntegerField(default=0)
    is_visible = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "created_at"]
        indexes = [models.Index(fields=["menu", "parent", "sort_order"])]

    def __str__(self):
        return f"{self.menu.name} — {self.label}"


class CMSRedirect(BaseModel):
    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="redirects")
    from_path = models.CharField(max_length=500)
    to_path = models.CharField(max_length=500)
    status_code = models.PositiveSmallIntegerField(
        choices=[(301, "301"), (302, "302")], default=301
    )
    is_active = models.BooleanField(default=True)
    hits = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_cms_redirects",
    )

    class Meta(BaseModel.Meta):
        ordering = ["from_path"]
        constraints = [
            models.UniqueConstraint(
                fields=["site", "from_path"], name="unique_cms_redirect_from_path"
            )
        ]

    def __str__(self):
        return f"{self.from_path} → {self.to_path}"

    def save(self, *args, **kwargs):
        self.from_path = normalize_route_path(self.from_path)
        self.to_path = normalize_route_path(self.to_path)
        super().save(*args, **kwargs)


class CMSPublication(BaseModel):
    class Action(models.TextChoices):
        PUBLISH = "PUBLISH", "Publication"
        UNPUBLISH = "UNPUBLISH", "Dépublication"
        SCHEDULE = "SCHEDULE", "Programmation"
        ARCHIVE = "ARCHIVE", "Archivage"

    page = models.ForeignKey(CMSPage, on_delete=models.CASCADE, related_name="publications")
    version = models.ForeignKey(
        CMSPageVersion,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="publications",
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    scheduled_for = models.DateTimeField(null=True, blank=True)
    published_by = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cms_publications",
    )
    published_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, blank=True, default="")
    notes = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["page", "created_at"])]

    def __str__(self):
        return f"{self.action} — {self.page.title}"


class CMSAuditLog(BaseModel):
    site = models.ForeignKey(CMSSite, on_delete=models.CASCADE, related_name="audit_logs")
    actor = models.ForeignKey(
        django_settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cms_audit_logs",
    )
    action = models.CharField(max_length=80)
    target_type = models.CharField(max_length=80, blank=True, default="")
    target_id = models.CharField(max_length=80, blank=True, default="")
    payload = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["site", "created_at"])]

    def __str__(self):
        return f"{self.action} — {self.site.slug}"
