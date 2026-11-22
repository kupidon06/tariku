from __future__ import annotations

import secrets

from django.conf import settings
from django.db import models
from django.utils import timezone
from django.utils.text import slugify

from common.models import BaseModel


class AccessPolicy(BaseModel):
    """Modes d'accès activables indépendamment par chaque musée."""

    museum = models.OneToOneField(
        "tariku.Museum", on_delete=models.CASCADE, related_name="access_policy"
    )
    free_access_enabled = models.BooleanField(default=True)
    appointment_enabled = models.BooleanField(default=False)
    ticketing_enabled = models.BooleanField(default=False)
    activities_enabled = models.BooleanField(default=False)
    group_requests_enabled = models.BooleanField(default=False)
    events_enabled = models.BooleanField(default=False)
    appointment_requires_approval = models.BooleanField(default=True)
    group_requests_require_approval = models.BooleanField(default=True)
    hold_capacity_on_pending_request = models.BooleanField(default=False)
    max_advance_booking_days = models.PositiveIntegerField(default=60)
    default_visit_duration_minutes = models.PositiveIntegerField(default=60)
    public_message = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        verbose_name = "Politique d'accès"
        verbose_name_plural = "Politiques d'accès"

    def __str__(self):
        return f"Accès — {self.museum.display_name}"


class OpeningHours(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="opening_hours"
    )
    weekday = models.PositiveSmallIntegerField(
        choices=[
            (0, "Lundi"),
            (1, "Mardi"),
            (2, "Mercredi"),
            (3, "Jeudi"),
            (4, "Vendredi"),
            (5, "Samedi"),
            (6, "Dimanche"),
        ]
    )
    opens_at = models.TimeField(null=True, blank=True)
    closes_at = models.TimeField(null=True, blank=True)
    is_closed = models.BooleanField(default=False)

    class Meta(BaseModel.Meta):
        ordering = ["weekday", "opens_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "weekday", "opens_at"],
                name="unique_opening_hours_slot",
            )
        ]

    def __str__(self):
        day = self.get_weekday_display()
        if self.is_closed:
            return f"{day} — fermé"
        return f"{day} — {self.opens_at:%H:%M}–{self.closes_at:%H:%M}"


class SpecialOpeningHours(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="special_opening_hours"
    )
    date = models.DateField()
    opens_at = models.TimeField(null=True, blank=True)
    closes_at = models.TimeField(null=True, blank=True)
    is_closed = models.BooleanField(default=False)
    note = models.CharField(max_length=240, blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["date"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "date"], name="unique_special_opening_hours"
            )
        ]

    def __str__(self):
        return f"{self.museum.display_name} — {self.date}"


class CapacityRule(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="capacity_rules"
    )
    name = models.CharField(max_length=160, default="Capacité standard")
    max_per_slot = models.PositiveIntegerField(default=40)
    max_per_day = models.PositiveIntegerField(null=True, blank=True)
    slot_duration_minutes = models.PositiveIntegerField(default=60)
    valid_from = models.DateField(null=True, blank=True)
    valid_to = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["-is_active", "-created_at"]

    def __str__(self):
        return f"{self.museum.display_name} — {self.name}"


class AdmissionSlot(BaseModel):
    """Créneau de billetterie générale, généré depuis les horaires."""

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="admission_slots"
    )
    capacity_rule = models.ForeignKey(
        CapacityRule, on_delete=models.SET_NULL, null=True, blank=True
    )
    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    capacity = models.PositiveIntegerField(default=0)
    booked_count = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["date", "start_time"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "date", "start_time", "end_time"],
                name="unique_admission_slot",
            ),
            models.CheckConstraint(
                condition=models.Q(booked_count__gte=0),
                name="admission_slot_booked_non_negative",
            ),
        ]
        indexes = [
            models.Index(fields=["museum", "date", "start_time"]),
        ]

    @property
    def remaining(self):
        return max(0, self.capacity - self.booked_count)

    def __str__(self):
        return f"{self.museum.display_name} — {self.date} {self.start_time:%H:%M}"


class VisitRequest(BaseModel):
    class Kind(models.TextChoices):
        APPOINTMENT = "APPOINTMENT", "Rendez-vous"
        GROUP = "GROUP", "Groupe"
        SCHOOL = "SCHOOL", "Scolaire"
        OTHER = "OTHER", "Autre"

    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        UNDER_REVIEW = "UNDER_REVIEW", "En cours d'examen"
        ALTERNATIVE_PROPOSED = "ALTERNATIVE_PROPOSED", "Alternative proposée"
        APPROVED = "APPROVED", "Acceptée"
        REJECTED = "REJECTED", "Refusée"
        CANCELLED = "CANCELLED", "Annulée"
        CONVERTED = "CONVERTED", "Convertie en réservation"
        EXPIRED = "EXPIRED", "Expirée"

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="visit_requests"
    )
    reference = models.CharField(max_length=32, unique=True, blank=True)
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.APPOINTMENT)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    organization = models.CharField(max_length=200, blank=True, default="")
    contact_name = models.CharField(max_length=160)
    email = models.EmailField()
    phone = models.CharField(max_length=40, blank=True, default="")
    participants_count = models.PositiveIntegerField(default=1)
    chaperones_count = models.PositiveIntegerField(default=0)
    preferred_date = models.DateField()
    preferred_start_time = models.TimeField(null=True, blank=True)
    preferred_end_time = models.TimeField(null=True, blank=True)
    language = models.CharField(max_length=8, default="fr")
    age_range = models.CharField(max_length=80, blank=True, default="")
    objective = models.CharField(max_length=240, blank=True, default="")
    special_needs = models.TextField(blank=True, default="")
    message = models.TextField(blank=True, default="")
    assigned_to = models.ForeignKey(
        "tariku.MuseumMember",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_visit_requests",
    )
    decision_note = models.TextField(blank=True, default="")
    quoted_amount = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    deposit_required = models.BooleanField(default=False)
    deposit_amount = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    access_token_hash = models.CharField(max_length=128, blank=True, default="")
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["museum", "status", "created_at"]),
            models.Index(fields=["reference"]),
        ]

    def save(self, *args, **kwargs):
        if not self.reference:
            year = timezone.now().year
            self.reference = f"VIS-{year}-{secrets.token_hex(3).upper()}"
        if not self.access_token_hash:
            self.access_token_hash = secrets.token_urlsafe(32)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.reference} — {self.contact_name}"


class VisitRequestDateOption(BaseModel):
    request = models.ForeignKey(
        VisitRequest, on_delete=models.CASCADE, related_name="date_options"
    )
    date = models.DateField()
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    priority = models.PositiveSmallIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["priority", "date"]
        constraints = [
            models.UniqueConstraint(
                fields=["request", "date", "start_time", "end_time"],
                name="unique_visit_request_date_option",
            )
        ]


class VisitRequestStatusHistory(BaseModel):
    request = models.ForeignKey(
        VisitRequest, on_delete=models.CASCADE, related_name="status_history"
    )
    from_status = models.CharField(max_length=24, blank=True, default="")
    to_status = models.CharField(max_length=24)
    by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    note = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]


class Guide(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="guides"
    )
    member = models.ForeignKey(
        "tariku.MuseumMember", on_delete=models.CASCADE, related_name="guide_profiles"
    )
    display_name = models.CharField(max_length=160, blank=True, default="")
    bio = models.TextField(blank=True, default="")
    languages = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["display_name"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "member"], name="unique_guide_member"
            )
        ]

    @property
    def name(self):
        return self.display_name or self.member.user.name

    def __str__(self):
        return f"{self.name} — {self.museum.display_name}"


class Activity(BaseModel):
    class Kind(models.TextChoices):
        EXCURSION = "EXCURSION", "Excursion"
        GUIDED_TOUR = "GUIDED_TOUR", "Visite guidée"
        EVENT = "EVENT", "Événement"
        EXHIBITION = "EXHIBITION", "Exposition"
        WORKSHOP = "WORKSHOP", "Atelier"
        CONFERENCE = "CONFERENCE", "Conférence"
        OTHER = "OTHER", "Autre"

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="activities"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.GUIDED_TOUR)
    title = models.CharField(max_length=220)
    slug = models.SlugField(max_length=240, blank=True)
    description = models.TextField(blank=True, default="")
    program = models.TextField(blank=True, default="")
    meeting_point = models.CharField(max_length=240, blank=True, default="")
    duration_minutes = models.PositiveIntegerField(default=60)
    languages = models.JSONField(default=list, blank=True)
    conditions = models.TextField(blank=True, default="")
    cancellation_policy = models.TextField(blank=True, default="")
    booking_deadline_days = models.PositiveIntegerField(default=1)
    min_participants = models.PositiveIntegerField(default=1)
    max_participants = models.PositiveIntegerField(default=20)
    cover = models.ImageField(upload_to="tariku/activities/", blank=True, null=True)
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_activities",
    )

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "slug"], name="unique_activity_slug"
            )
        ]
        indexes = [
            models.Index(fields=["museum", "is_published", "kind"]),
        ]

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.title)[:220] or f"activite-{secrets.token_hex(3)}"
            slug = base
            counter = 2
            while Activity.objects.filter(museum=self.museum, slug=slug).exclude(
                pk=self.pk
            ).exists():
                slug = f"{base[:210]}-{counter}"
                counter += 1
            self.slug = slug
        if self.is_published and not self.published_at:
            self.published_at = timezone.now()
        super().save(*args, **kwargs)

    def __str__(self):
        return self.title


class ActivitySession(BaseModel):
    class Status(models.TextChoices):
        SCHEDULED = "SCHEDULED", "Programmée"
        FULL = "FULL", "Complète"
        CANCELLED = "CANCELLED", "Annulée"
        COMPLETED = "COMPLETED", "Terminée"

    activity = models.ForeignKey(
        Activity, on_delete=models.CASCADE, related_name="sessions"
    )
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    capacity = models.PositiveIntegerField(default=20)
    booked_count = models.PositiveIntegerField(default=0)
    guide = models.ForeignKey(Guide, on_delete=models.SET_NULL, null=True, blank=True)
    languages = models.JSONField(default=list, blank=True)
    meeting_point = models.CharField(max_length=240, blank=True, default="")
    price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    registration_deadline = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.SCHEDULED
    )

    class Meta(BaseModel.Meta):
        ordering = ["start_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["activity", "start_at"], name="unique_activity_session_start"
            ),
            models.CheckConstraint(
                condition=models.Q(booked_count__gte=0),
                name="activity_session_booked_non_negative",
            ),
        ]
        indexes = [
            models.Index(fields=["activity", "start_at"]),
        ]

    @property
    def remaining(self):
        return max(0, self.capacity - self.booked_count)

    def __str__(self):
        return f"{self.activity.title} — {self.start_at:%d/%m/%Y %H:%M}"
