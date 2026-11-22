from django.conf import settings
from django.db import models
from django.utils.text import slugify

from common.models import BaseModel


class Museum(BaseModel):
    """Établissement muséal — adapté du modèle Vendor de Djengoo Market."""

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        ACTIVE = "ACTIVE", "Actif"
        SUSPENDED = "SUSPENDED", "Suspendu"
        BLOCKED = "BLOCKED", "Bloqué"
        CLOSED = "CLOSED", "Fermé"

    class VerificationStatus(models.TextChoices):
        UNVERIFIED = "UNVERIFIED", "Non vérifié"
        PENDING = "PENDING", "En vérification"
        VERIFIED = "VERIFIED", "Vérifié"
        REJECTED = "REJECTED", "Refusé"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="museums",
    )
    legal_name = models.CharField(max_length=200, blank=True, default="")
    display_name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=220, unique=True, blank=True)
    short_description = models.CharField(max_length=300, blank=True, default="")
    description = models.TextField(blank=True, default="")
    logo = models.ImageField(upload_to="tariku/logos/", blank=True, null=True)
    banner = models.ImageField(upload_to="tariku/banners/", blank=True, null=True)
    country = models.CharField(max_length=120, blank=True, default="")
    city = models.CharField(max_length=120, blank=True, default="")
    address = models.CharField(max_length=255, blank=True, default="")
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    phone = models.CharField(max_length=32, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    website = models.URLField(blank=True, default="")
    default_language = models.CharField(max_length=8, default="fr")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    verification_status = models.CharField(
        max_length=20,
        choices=VerificationStatus.choices,
        default=VerificationStatus.UNVERIFIED,
    )
    rejection_reason = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["display_name"]
        indexes = [
            models.Index(fields=["status"], name="tariku_mu_status_ef1b42_idx"),
            models.Index(fields=["slug"], name="tariku_mu_slug_ec7476_idx"),
        ]

    def __str__(self):
        return self.display_name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.display_name) or "musee"
            slug = base
            number = 2
            while Museum.objects.filter(slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)

    @property
    def is_active(self):
        return self.status == self.Status.ACTIVE

    @property
    def is_verified(self):
        return self.verification_status == self.VerificationStatus.VERIFIED


class MuseumSettings(BaseModel):
    """Paramètres opérationnels et de réservation du musée."""

    museum = models.OneToOneField(
        Museum, on_delete=models.CASCADE, related_name="settings"
    )
    timezone = models.CharField(max_length=64, default="Europe/Paris")
    currency = models.CharField(max_length=3, default="EUR")
    locale = models.CharField(max_length=8, default="fr")
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    invoice_prefix = models.CharField(max_length=20, default="FAC")
    booking_reference_prefix = models.CharField(max_length=20, default="MUS")
    terms_url = models.URLField(blank=True, default="")
    privacy_url = models.URLField(blank=True, default="")
    notification_from_email = models.EmailField(blank=True, default="")
    public_booking_enabled = models.BooleanField(default=True)
    require_phone_for_booking = models.BooleanField(default=False)
    default_cancellation_hours = models.PositiveIntegerField(default=24)

    class Meta(BaseModel.Meta):
        verbose_name = "Paramètres du musée"
        verbose_name_plural = "Paramètres des musées"

    def __str__(self):
        return f"Paramètres — {self.museum.display_name}"


class MuseumMember(BaseModel):
    """Lien utilisateur ↔ musée avec rôle fixe (adapté de VendorMember)."""
    class Role(models.TextChoices):
        OWNER = "OWNER", "Propriétaire"
        ADMIN = "ADMIN", "Administrateur"
        EDITOR = "EDITOR", "Éditeur"
        CURATOR = "CURATOR", "Conservateur"
        TICKETING = "TICKETING", "Responsable billetterie"
        VIEWER = "VIEWER", "Lecteur"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="museum_memberships",
    )
    museum = models.ForeignKey(Museum, on_delete=models.CASCADE, related_name="members")
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.EDITOR)
    is_active = models.BooleanField(default=True)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="museum_invitations",
    )

    class Meta(BaseModel.Meta):
        ordering = ["museum", "-role"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "museum"], name="unique_museum_member"
            )
        ]

    def __str__(self):
        return f"{self.user} → {self.museum} ({self.role})"


class MuseumMemberPermission(BaseModel):
    """Droit métier explicite accordé en plus du rôle principal."""

    member = models.ForeignKey(
        MuseumMember, on_delete=models.CASCADE, related_name="permissions"
    )
    code = models.CharField(max_length=64)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="granted_museum_permissions",
    )

    class Meta(BaseModel.Meta):
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                fields=["member", "code"], name="unique_museum_member_permission"
            )
        ]

    def __str__(self):
        return f"{self.member} — {self.code}"


class MuseumRolePermission(BaseModel):
    """Personnalisation, par musée, des permissions d'un rôle.

    Les valeurs par défaut restent dans le code (``ROLE_PERMISSIONS``). Cette
    table ne stocke que les écarts (accordés ou refusés) pour un musée donné.
    """

    museum = models.ForeignKey(
        Museum, on_delete=models.CASCADE, related_name="role_permission_overrides"
    )
    role = models.CharField(max_length=20, choices=MuseumMember.Role.choices)
    code = models.CharField(max_length=64)
    allowed = models.BooleanField(default=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_museum_role_permissions",
    )

    class Meta(BaseModel.Meta):
        ordering = ["role", "code"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "role", "code"],
                name="unique_museum_role_permission_override",
            )
        ]

    def __str__(self):
        state = "accordé" if self.allowed else "refusé"
        return f"{self.museum} — {self.role} — {self.code} ({state})"


class MuseumInvitation(BaseModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        ACCEPTED = "ACCEPTED", "Acceptée"
        EXPIRED = "EXPIRED", "Expirée"
        REVOKED = "REVOKED", "Révoquée"

    museum = models.ForeignKey(
        Museum, on_delete=models.CASCADE, related_name="invitations"
    )
    email = models.EmailField()
    role = models.CharField(max_length=20, choices=MuseumMember.Role.choices)
    token_hash = models.CharField(max_length=64, unique=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_museum_invitations",
    )
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "email"],
                condition=models.Q(status="PENDING"),
                name="unique_pending_museum_invitation",
            )
        ]
        indexes = [
            models.Index(fields=["museum", "status", "created_at"], name="tariku_mu_museum__914b17_idx"),
            models.Index(fields=["email"], name="tariku_mu_email_c7ca50_idx"),
        ]

    @property
    def is_expired(self):
        from django.utils import timezone

        return self.status == self.Status.PENDING and self.expires_at <= timezone.now()

    def __str__(self):
        return f"{self.email} → {self.museum} ({self.status})"


class Building(BaseModel):
    museum = models.ForeignKey(Museum, on_delete=models.CASCADE, related_name="buildings")
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    address = models.CharField(max_length=255, blank=True, default="")
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "name"]

    def __str__(self):
        return self.name


class Floor(BaseModel):
    building = models.ForeignKey(Building, on_delete=models.CASCADE, related_name="floors")
    name = models.CharField(max_length=120)
    level = models.IntegerField(default=0)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["level", "sort_order", "name"]

    def __str__(self):
        return f"{self.building.name} — {self.name}"

    @property
    def museum_id(self):
        return self.building.museum_id


def artwork_media_upload(instance, filename):
    import os
    import uuid

    ext = os.path.splitext(filename or "")[1].lower() or ".bin"
    return f"tariku/{instance.artwork.museum_id}/artworks/{uuid.uuid4().hex}{ext}"


# Alias conservé pour les migrations déjà appliquées.
artwork_image_upload = artwork_media_upload


class Collection(BaseModel):
    """Catégorie / collection d'œuvres, propre à un musée."""

    museum = models.ForeignKey(Museum, on_delete=models.CASCADE, related_name="collections")
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, blank=True)
    description = models.TextField(blank=True, default="")
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "name"]
        constraints = [
            models.UniqueConstraint(fields=["museum", "slug"], name="unique_collection_slug")
        ]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "collection"
            slug = base
            number = 2
            while Collection.objects.filter(museum=self.museum, slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)


class Artwork(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        PUBLISHED = "PUBLISHED", "Publiée"
        ARCHIVED = "ARCHIVED", "Archivée"

    museum = models.ForeignKey(Museum, on_delete=models.CASCADE, related_name="artworks")
    collection = models.ForeignKey(
        Collection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="artworks",
    )
    title = models.CharField(max_length=240)
    slug = models.SlugField(max_length=260, blank=True)
    inventory_number = models.CharField(max_length=80, blank=True, default="")
    short_description = models.CharField(max_length=300, blank=True, default="")
    description = models.TextField(blank=True, default="")
    history = models.TextField(blank=True, default="")
    origin = models.CharField(max_length=200, blank=True, default="")
    period = models.CharField(max_length=160, blank=True, default="")
    creator = models.CharField(max_length=200, blank=True, default="")
    materials = models.CharField(max_length=200, blank=True, default="")
    dimensions = models.CharField(max_length=160, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    is_featured = models.BooleanField(default=False)
    content_blocks = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_artworks",
    )

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["museum", "status"], name="tariku_ar_museum__1fc524_idx"),
            models.Index(fields=["museum", "collection"], name="tariku_ar_museum__c04efc_idx"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["museum", "slug"], name="unique_artwork_slug")
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.title) or "oeuvre"
            slug = base
            number = 2
            while Artwork.objects.filter(museum=self.museum, slug=slug).exclude(pk=self.pk).exists():
                slug = f"{base}-{number}"
                number += 1
            self.slug = slug
        super().save(*args, **kwargs)


class ArtworkMedia(BaseModel):
    """Média attaché à une œuvre : image, audio, vidéo, document, modèle 3D…"""

    class Kind(models.TextChoices):
        IMAGE = "IMAGE", "Image"
        PANORAMA = "PANORAMA", "Panorama 360°"
        AUDIO = "AUDIO", "Audio"
        VIDEO = "VIDEO", "Vidéo"
        DOCUMENT = "DOCUMENT", "Document"
        MODEL3D = "MODEL3D", "Modèle 3D"

    artwork = models.ForeignKey(Artwork, on_delete=models.CASCADE, related_name="media")
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.IMAGE)
    file = models.FileField(upload_to=artwork_media_upload)
    title = models.CharField(max_length=200, blank=True, default="")
    alt_text = models.CharField(max_length=300, blank=True, default="")
    caption = models.CharField(max_length=300, blank=True, default="")
    mime = models.CharField(max_length=120, blank=True, default="")
    size = models.PositiveBigIntegerField(default=0)
    sort_order = models.PositiveIntegerField(default=0)
    is_cover = models.BooleanField(default=False)
    checksum = models.CharField(max_length=64, blank=True, default="")
    embedding = models.JSONField(default=list, blank=True)
    phash = models.CharField(max_length=64, blank=True, default="")
    model_version = models.CharField(max_length=80, blank=True, default="")
    provider = models.CharField(max_length=32, blank=True, default="")
    embedding_error = models.TextField(blank=True, default="")
    indexed_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "created_at"]

    def __str__(self):
        return self.title or self.caption or f"{self.kind} — {self.artwork.title}"


class VisualIndexEntry(models.Model):
    """Embedding CLIP d'un recadrage de référence d'une œuvre.

    Chaque image de référence produit plusieurs entrées (image entière, centre,
    quatre zones) afin de retrouver une œuvre partiellement visible.
    """

    class Crop(models.TextChoices):
        FULL = "FULL", "Image entière"
        CENTER = "CENTER", "Centre 75 %"
        TOP_LEFT = "TL", "Haut gauche"
        TOP_RIGHT = "TR", "Haut droit"
        BOTTOM_LEFT = "BL", "Bas gauche"
        BOTTOM_RIGHT = "BR", "Bas droit"

    id = models.BigAutoField(primary_key=True)
    artwork = models.ForeignKey(
        Artwork, on_delete=models.CASCADE, related_name="visual_entries"
    )
    media = models.ForeignKey(
        ArtworkMedia, on_delete=models.CASCADE, related_name="visual_entries"
    )
    crop = models.CharField(max_length=16, choices=Crop.choices, default=Crop.FULL)
    vector = models.JSONField(default=list)
    model_version = models.CharField(max_length=80, blank=True, default="", db_index=True)
    provider = models.CharField(max_length=32, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["media", "crop", "model_version"],
                name="unique_visual_entry_media_crop_version",
            )
        ]
        indexes = [
            models.Index(fields=["artwork"], name="tariku_vi_artwork_40d6ae_idx"),
            models.Index(fields=["media"], name="tariku_vi_media_i_c7b371_idx"),
            models.Index(fields=["model_version"], name="tariku_vi_model_v_4a02f1_idx"),
        ]

    def __str__(self):
        return f"{self.artwork.title} — {self.crop}"


class ArtworkVisit(BaseModel):
    class Event(models.TextChoices):
        VIEW = "VIEW", "Fiche ouverte"
        SCAN = "SCAN", "Scan AR reconnu"
        MEDIA = "MEDIA", "Média ouvert"

    artwork = models.ForeignKey(Artwork, on_delete=models.CASCADE, related_name="visits")
    event = models.CharField(
        max_length=20,
        choices=Event.choices,
        default=Event.VIEW,
        db_index=True,
    )
    session_key = models.CharField(max_length=64, blank=True, default="")
    ip_hash = models.CharField(max_length=64, blank=True, default="")
    source = models.CharField(max_length=40, blank=True, default="public")
    visual_score = models.FloatField(null=True, blank=True)
    match_type = models.CharField(max_length=20, blank=True, default="")
    provider = models.CharField(max_length=32, blank=True, default="")
    model_version = models.CharField(max_length=80, blank=True, default="")
    duration_ms = models.PositiveIntegerField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True, default="")
    referrer = models.CharField(max_length=500, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["artwork", "created_at"], name="tariku_ar_artwork_7e0563_idx"),
            models.Index(fields=["artwork", "event", "created_at"], name="tariku_ar_artwork_b18664_idx"),
        ]

    def __str__(self):
        return f"{self.event} — {self.artwork.title}"
