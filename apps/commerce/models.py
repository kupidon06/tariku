from __future__ import annotations

import secrets

from django.conf import settings
from django.db import models
from django.utils import timezone

from common.models import BaseModel


class TicketCategory(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="ticket_categories"
    )
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    age_min = models.PositiveSmallIntegerField(null=True, blank=True)
    age_max = models.PositiveSmallIntegerField(null=True, blank=True)
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "code"], name="unique_ticket_category_code"
            )
        ]

    def __str__(self):
        return f"{self.name} — {self.museum.display_name}"


class TicketType(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="ticket_types"
    )
    category = models.ForeignKey(
        TicketCategory,
        on_delete=models.PROTECT,
        related_name="ticket_types",
    )
    code = models.CharField(max_length=40)
    name = models.CharField(max_length=140)
    description = models.TextField(blank=True, default="")
    base_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="EUR")
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    is_active = models.BooleanField(default=True)
    valid_from = models.DateField(null=True, blank=True)
    valid_to = models.DateField(null=True, blank=True)
    activity = models.ForeignKey(
        "visits.Activity", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="ticket_types",
    )
    activity_session = models.ForeignKey(
        "visits.ActivitySession", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="ticket_types",
    )
    requires_named_holder = models.BooleanField(default=False)
    max_per_booking = models.PositiveIntegerField(default=20)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta(BaseModel.Meta):
        ordering = ["sort_order", "name"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "code"], name="unique_ticket_type_code"
            )
        ]

    def __str__(self):
        return f"{self.name} — {self.base_price} {self.currency}"


class TicketPriceRule(BaseModel):
    ticket_type = models.ForeignKey(
        TicketType, on_delete=models.CASCADE, related_name="price_rules"
    )
    date_from = models.DateField()
    date_to = models.DateField()
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    priority = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta(BaseModel.Meta):
        ordering = ["-priority", "date_from"]

    def __str__(self):
        return f"{self.ticket_type.name} — {self.amount}"


class Booking(BaseModel):
    class Mode(models.TextChoices):
        FREE = "FREE", "Accès libre"
        APPOINTMENT = "APPOINTMENT", "Rendez-vous"
        TICKET = "TICKET", "Billetterie"
        ACTIVITY = "ACTIVITY", "Activité"
        GROUP = "GROUP", "Groupe"
        EVENT = "EVENT", "Événement"

    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        PENDING = "PENDING", "En attente"
        PENDING_PAYMENT = "PENDING_PAYMENT", "En attente de paiement"
        CONFIRMED = "CONFIRMED", "Confirmée"
        CANCELLED = "CANCELLED", "Annulée"
        COMPLETED = "COMPLETED", "Terminée"
        NO_SHOW = "NO_SHOW", "Non présentée"
        REFUNDED = "REFUNDED", "Remboursée"
        EXPIRED = "EXPIRED", "Expirée"

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="bookings"
    )
    reference = models.CharField(max_length=40, unique=True, blank=True)
    mode = models.CharField(max_length=20, choices=Mode.choices, default=Mode.TICKET)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    customer_name = models.CharField(max_length=180)
    customer_email = models.EmailField()
    customer_phone = models.CharField(max_length=40, blank=True, default="")
    language = models.CharField(max_length=8, default="fr")
    source = models.CharField(max_length=20, default="WEB")
    access_token_hash = models.CharField(max_length=128, blank=True, default="")
    visit_request = models.ForeignKey(
        "visits.VisitRequest", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="bookings",
    )
    admission_slot = models.ForeignKey(
        "visits.AdmissionSlot", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="bookings",
    )
    activity_session = models.ForeignKey(
        "visits.ActivitySession", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="bookings",
    )
    currency = models.CharField(max_length=3, default="EUR")
    subtotal = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    amount_paid = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    amount_due = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    idempotency_key = models.CharField(max_length=120, blank=True, default="")
    expires_at = models.DateTimeField(null=True, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancellation_reason = models.TextField(blank=True, default="")
    notes = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["museum", "idempotency_key"],
                condition=models.Q(idempotency_key__gt=""),
                name="unique_booking_idempotency_key",
            )
        ]
        indexes = [
            models.Index(fields=["museum", "status", "created_at"]),
            models.Index(fields=["reference"]),
            models.Index(fields=["admission_slot"]),
        ]

    def save(self, *args, **kwargs):
        if not self.reference:
            year = timezone.now().year
            self.reference = f"MUS-{year}-{secrets.token_hex(4).upper()}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.reference} — {self.customer_name}"


class BookingItem(BaseModel):
    class ItemType(models.TextChoices):
        TICKET = "TICKET", "Billet"
        ACTIVITY = "ACTIVITY", "Activité"
        FEE = "FEE", "Frais"
        DISCOUNT = "DISCOUNT", "Remise"
        DEPOSIT = "DEPOSIT", "Acompte"

    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="items"
    )
    item_type = models.CharField(
        max_length=20, choices=ItemType.choices, default=ItemType.TICKET
    )
    ticket_type = models.ForeignKey(
        TicketType, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="booking_items",
    )
    activity_session = models.ForeignKey(
        "visits.ActivitySession", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="booking_items",
    )
    label = models.CharField(max_length=200)
    quantity = models.PositiveIntegerField(default=1)
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    class Meta(BaseModel.Meta):
        ordering = ["created_at"]

    def save(self, *args, **kwargs):
        self.total = self.unit_price * self.quantity
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.label} × {self.quantity}"


class GroupBooking(BaseModel):
    class GroupType(models.TextChoices):
        SCHOOL = "SCHOOL", "Scolaire"
        UNIVERSITY = "UNIVERSITY", "Universitaire"
        ASSOCIATION = "ASSOCIATION", "Association"
        COMPANY = "COMPANY", "Entreprise"
        AGENCY = "AGENCY", "Agence"
        PRIVATE = "PRIVATE", "Groupe privé"
        OTHER = "OTHER", "Autre"

    booking = models.OneToOneField(
        Booking, on_delete=models.CASCADE, related_name="group_booking"
    )
    organization = models.CharField(max_length=200)
    group_type = models.CharField(
        max_length=20, choices=GroupType.choices, default=GroupType.OTHER
    )
    contact_name = models.CharField(max_length=160)
    contact_role = models.CharField(max_length=120, blank=True, default="")
    email = models.EmailField()
    phone = models.CharField(max_length=40, blank=True, default="")
    participants_count = models.PositiveIntegerField(default=1)
    chaperones_count = models.PositiveIntegerField(default=0)
    age_range = models.CharField(max_length=80, blank=True, default="")
    objective = models.CharField(max_length=240, blank=True, default="")
    special_needs = models.TextField(blank=True, default="")
    invoice_required = models.BooleanField(default=False)
    purchase_order = models.CharField(max_length=120, blank=True, default="")
    quote_number = models.CharField(max_length=80, blank=True, default="")
    quote_amount = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    deposit_required = models.BooleanField(default=False)
    deposit_amount = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    deposit_paid_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.organization} — {self.booking.reference}"


class BookingParticipant(BaseModel):
    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="participants"
    )
    activity_session = models.ForeignKey(
        "visits.ActivitySession", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="participants",
    )
    ticket = models.ForeignKey(
        "Ticket", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="participant_links",
    )
    first_name = models.CharField(max_length=120)
    last_name = models.CharField(max_length=120, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    age_group = models.CharField(max_length=60, blank=True, default="")
    is_lead = models.BooleanField(default=False)
    special_needs = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-is_lead", "last_name", "first_name"]

    def __str__(self):
        return f"{self.first_name} {self.last_name}".strip()


class BookingStatusHistory(BaseModel):
    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="status_history"
    )
    from_status = models.CharField(max_length=24, blank=True, default="")
    to_status = models.CharField(max_length=24)
    by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    note = models.TextField(blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]


class Ticket(BaseModel):
    class Status(models.TextChoices):
        VALID = "VALID", "Valide"
        USED = "USED", "Utilisé"
        EXPIRED = "EXPIRED", "Expiré"
        CANCELLED = "CANCELLED", "Annulé"
        REFUNDED = "REFUNDED", "Remboursé"

    booking_item = models.ForeignKey(
        BookingItem, on_delete=models.CASCADE, related_name="tickets"
    )
    ticket_type = models.ForeignKey(
        TicketType, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="tickets",
    )
    participant = models.ForeignKey(
        BookingParticipant, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="tickets",
    )
    code = models.CharField(max_length=80, unique=True)
    qr_payload = models.CharField(max_length=160, blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.VALID, db_index=True
    )
    valid_from = models.DateTimeField(null=True, blank=True)
    valid_until = models.DateTimeField(null=True, blank=True)
    used_at = models.DateTimeField(null=True, blank=True)
    slot_label = models.CharField(max_length=160, blank=True, default="")

    class Meta(BaseModel.Meta):
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["code"]),
            models.Index(fields=["status"]),
        ]

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = secrets.token_urlsafe(24)
        if not self.qr_payload:
            self.qr_payload = self.code
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Billet {self.code[:8]}… — {self.booking_item.booking.reference}"


class TicketValidation(BaseModel):
    class Result(models.TextChoices):
        VALID = "VALID", "Valide"
        INVALID = "INVALID", "Invalide"
        ALREADY_USED = "ALREADY_USED", "Déjà utilisé"
        EXPIRED = "EXPIRED", "Expiré"
        WRONG_MUSEUM = "WRONG_MUSEUM", "Mauvais musée"
        WRONG_SESSION = "WRONG_SESSION", "Mauvaise session"

    ticket = models.ForeignKey(
        Ticket, on_delete=models.CASCADE, related_name="validations"
    )
    staff = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    device = models.ForeignKey(
        "CheckInDevice", on_delete=models.SET_NULL, null=True, blank=True
    )
    result = models.CharField(max_length=20, choices=Result.choices)
    message = models.CharField(max_length=240, blank=True, default="")
    ip_hash = models.CharField(max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["ticket", "created_at"]),
        ]


class CheckInDevice(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="checkin_devices"
    )
    name = models.CharField(max_length=160)
    identifier = models.CharField(max_length=80, unique=True)
    api_key_hash = models.CharField(max_length=128, blank=True, default="")
    last_seen_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )

    def __str__(self):
        return f"{self.name} — {self.museum.display_name}"


class CheckIn(BaseModel):
    class Method(models.TextChoices):
        QR = "QR", "QR code"
        MANUAL = "MANUAL", "Saisie manuelle"

    ticket = models.OneToOneField(
        Ticket, on_delete=models.CASCADE, related_name="check_in"
    )
    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="check_ins"
    )
    activity_session = models.ForeignKey(
        "visits.ActivitySession", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="check_ins",
    )
    device = models.ForeignKey(
        CheckInDevice, on_delete=models.SET_NULL, null=True, blank=True
    )
    checked_at = models.DateTimeField(default=timezone.now)
    method = models.CharField(max_length=20, choices=Method.choices, default=Method.QR)
    staff = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )

    class Meta(BaseModel.Meta):
        ordering = ["-checked_at"]

    def __str__(self):
        return f"Entrée {self.ticket.code[:8]}…"


class CheckInLog(BaseModel):
    device = models.ForeignKey(
        CheckInDevice, on_delete=models.CASCADE, related_name="logs"
    )
    action = models.CharField(max_length=60)
    payload = models.JSONField(default=dict, blank=True)
    result = models.CharField(max_length=60)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]


class Payment(BaseModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        PROCESSING = "PROCESSING", "En cours"
        SUCCEEDED = "SUCCEEDED", "Réussi"
        FAILED = "FAILED", "Échoué"
        REFUNDED = "REFUNDED", "Remboursé"
        PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED", "Partiellement remboursé"

    class Provider(models.TextChoices):
        MANUAL = "MANUAL", "Paiement manuel / sur place"
        FREE = "FREE", "Gratuit"

    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="payments"
    )
    provider = models.CharField(
        max_length=20, choices=Provider.choices, default=Provider.MANUAL
    )
    provider_payment_id = models.CharField(max_length=120, blank=True, default="")
    amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="EUR")
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    method = models.CharField(max_length=60, blank=True, default="")
    paid_at = models.DateTimeField(null=True, blank=True)
    failure_code = models.CharField(max_length=80, blank=True, default="")
    metadata = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["booking", "status"]),
        ]

    def __str__(self):
        return f"{self.booking.reference} — {self.amount} {self.currency}"


class Refund(BaseModel):
    class Status(models.TextChoices):
        PENDING = "PENDING", "En attente"
        PROCESSING = "PROCESSING", "En cours"
        SUCCEEDED = "SUCCEEDED", "Réussi"
        FAILED = "FAILED", "Échoué"

    payment = models.ForeignKey(
        Payment, on_delete=models.CASCADE, related_name="refunds"
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    reason = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING
    )
    processed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True
    )
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]


class Invoice(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Brouillon"
        ISSUED = "ISSUED", "Émise"
        PAID = "PAID", "Payée"
        VOID = "VOID", "Annulée"

    booking = models.ForeignKey(
        Booking, on_delete=models.CASCADE, related_name="invoices"
    )
    number = models.CharField(max_length=80, unique=True)
    issued_at = models.DateTimeField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT
    )
    total = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    tax_total = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    pdf_file = models.FileField(upload_to="tariku/invoices/", blank=True, null=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
