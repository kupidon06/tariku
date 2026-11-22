from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, time
from decimal import Decimal

from django.core import signing
from django.db import transaction
from django.utils import timezone

from apps.visits.models import AdmissionSlot, ActivitySession, VisitRequest
from apps.visits.services import ensure_defaults

from .models import (
    Booking,
    BookingItem,
    BookingStatusHistory,
    BookingParticipant,
    CheckIn,
    Payment,
    Ticket,
    TicketType,
    TicketValidation,
)


class BookingError(Exception):
    def __init__(self, code: str, message: str, status: int = 422):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


def _token_hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def public_token(booking: Booking) -> str:
    return signing.dumps({"booking": str(booking.pk)}, salt="tariku.booking")


def verify_public_token(booking: Booking, token: str) -> bool:
    try:
        payload = signing.loads(token, salt="tariku.booking", max_age=60 * 60 * 24 * 90)
        return str(payload.get("booking")) == str(booking.pk)
    except (signing.BadSignature, signing.SignatureExpired, TypeError, ValueError):
        return False


def _booking_reference(museum) -> str:
    prefix = "MUS"
    try:
        prefix = museum.settings.booking_reference_prefix or prefix
    except Exception:
        pass
    year = timezone.now().year
    for _ in range(10):
        reference = f"{prefix}-{year}-{secrets.token_hex(4).upper()}"
        if not Booking.objects.filter(reference=reference).exists():
            return reference
    return f"{prefix}-{year}-{secrets.token_hex(6).upper()}"


def _slot_bounds(slot: AdmissionSlot):
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(slot.date, slot.start_time), tz)
    end = timezone.make_aware(datetime.combine(slot.date, slot.end_time), tz)
    return start, end


def _ensure_policy(museum, mode: str):
    policy = ensure_defaults(museum)
    if mode == "TICKET" and not policy.ticketing_enabled:
        raise BookingError(
            "museum_access_disabled",
            "La billetterie n'est pas activée pour ce musée.",
        )
    if mode == "ACTIVITY" and not policy.activities_enabled:
        raise BookingError(
            "museum_access_disabled",
            "Les activités ne sont pas activées pour ce musée.",
        )
    if not policy.free_access_enabled and not (
        policy.ticketing_enabled or policy.activities_enabled
    ):
        raise BookingError(
            "museum_access_disabled",
            "Aucun mode de réservation n'est activé pour ce musée.",
        )
    return policy


@transaction.atomic
def create_ticket_booking(
    *,
    museum,
    slot_id,
    items,
    customer_name,
    customer_email,
    customer_phone="",
    language="fr",
    idempotency_key="",
) -> tuple[Booking, str]:
    policy = _ensure_policy(museum, "TICKET")
    if idempotency_key:
        existing = Booking.objects.filter(
            museum=museum, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing, public_token(existing)

    slot = (
        AdmissionSlot.objects.select_for_update()
        .filter(pk=slot_id, museum=museum, is_active=True)
        .first()
    )
    if slot is None:
        raise BookingError("slot_not_found", "Créneau introuvable.", 404)
    if slot.date < timezone.localdate():
        raise BookingError("slot_expired", "Ce créneau est passé.", 409)

    cleaned = []
    total_quantity = 0
    for row in items or []:
        try:
            quantity = max(0, int(row.get("quantity") or 0))
        except (TypeError, ValueError):
            quantity = 0
        if quantity <= 0:
            continue
        ticket_type = TicketType.objects.filter(
            pk=row.get("ticket_type_id"),
            museum=museum,
            is_active=True,
            activity__isnull=True,
        ).select_related("category").first()
        if ticket_type is None:
            raise BookingError("ticket_type_not_found", "Type de billet introuvable.")
        if quantity > ticket_type.max_per_booking:
            raise BookingError(
                "ticket_quantity_exceeded",
                f"Maximum {ticket_type.max_per_booking} billets pour {ticket_type.name}.",
            )
        cleaned.append((ticket_type, quantity))
        total_quantity += quantity

    if not cleaned:
        raise BookingError("empty_booking", "Ajoutez au moins un billet.")
    if slot.remaining < total_quantity:
        raise BookingError(
            "slot_full",
            f"Il ne reste que {slot.remaining} place(s) sur ce créneau.",
            409,
        )

    subtotal = sum(
        (ticket_type.base_price * quantity for ticket_type, quantity in cleaned),
        Decimal("0.00"),
    )
    currency = cleaned[0][0].currency or "EUR"
    total = subtotal
    status = Booking.Status.CONFIRMED if total <= 0 else Booking.Status.PENDING_PAYMENT
    booking = Booking.objects.create(
        museum=museum,
        reference=_booking_reference(museum),
        mode=Booking.Mode.TICKET,
        status=status,
        customer_name=customer_name,
        customer_email=customer_email,
        customer_phone=customer_phone,
        language=language,
        source="WEB",
        admission_slot=slot,
        currency=currency,
        subtotal=subtotal,
        total=total,
        amount_paid=Decimal("0.00") if total > 0 else total,
        amount_due=total,
        idempotency_key=idempotency_key,
        confirmed_at=timezone.now() if status == Booking.Status.CONFIRMED else None,
    )
    start, end = _slot_bounds(slot)
    for ticket_type, quantity in cleaned:
        item = BookingItem.objects.create(
            booking=booking,
            item_type=BookingItem.ItemType.TICKET,
            ticket_type=ticket_type,
            label=ticket_type.name,
            quantity=quantity,
            unit_price=ticket_type.base_price,
        )
        for _ in range(quantity):
            Ticket.objects.create(
                booking_item=item,
                ticket_type=ticket_type,
                valid_from=start,
                valid_until=end,
                slot_label=f"{slot.start_time:%H:%M}–{slot.end_time:%H:%M}",
            )
    if total > 0:
        Payment.objects.create(
            booking=booking,
            provider=Payment.Provider.MANUAL,
            amount=total,
            currency=currency,
            status=Payment.Status.PENDING,
            method="Sur place / virement",
        )
    slot.booked_count += total_quantity
    slot.save(update_fields=["booked_count", "updated_at"])
    BookingStatusHistory.objects.create(
        booking=booking, from_status="", to_status=status, note="Réservation créée"
    )
    return booking, public_token(booking)


@transaction.atomic
def create_activity_booking(
    *,
    museum,
    session_id,
    quantity,
    customer_name,
    customer_email,
    customer_phone="",
    language="fr",
    idempotency_key="",
) -> tuple[Booking, str]:
    _ensure_policy(museum, "ACTIVITY")
    if idempotency_key:
        existing = Booking.objects.filter(
            museum=museum, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing, public_token(existing)
    try:
        quantity = max(1, int(quantity))
    except (TypeError, ValueError):
        raise BookingError("invalid_quantity", "Nombre de participants invalide.")
    session = (
        ActivitySession.objects.select_for_update()
        .select_related("activity")
        .filter(pk=session_id, activity__museum=museum, activity__is_published=True)
        .first()
    )
    if session is None:
        raise BookingError("session_not_found", "Session introuvable.", 404)
    if session.status != ActivitySession.Status.SCHEDULED:
        raise BookingError("session_unavailable", "Cette session n'est pas disponible.")
    if session.registration_deadline and session.registration_deadline < timezone.now():
        raise BookingError("registration_closed", "Les inscriptions sont closes.")
    if session.remaining < quantity:
        raise BookingError(
            "session_full",
            f"Il ne reste que {session.remaining} place(s) pour cette session.",
            409,
        )
    unit_price = session.price or Decimal("0.00")
    total = unit_price * quantity
    status = Booking.Status.CONFIRMED if total <= 0 else Booking.Status.PENDING_PAYMENT
    booking = Booking.objects.create(
        museum=museum,
        reference=_booking_reference(museum),
        mode=Booking.Mode.ACTIVITY,
        status=status,
        customer_name=customer_name,
        customer_email=customer_email,
        customer_phone=customer_phone,
        language=language,
        source="WEB",
        activity_session=session,
        currency="EUR",
        subtotal=total,
        total=total,
        amount_paid=Decimal("0.00") if total > 0 else total,
        amount_due=total,
        idempotency_key=idempotency_key,
        confirmed_at=timezone.now() if status == Booking.Status.CONFIRMED else None,
    )
    item = BookingItem.objects.create(
        booking=booking,
        item_type=BookingItem.ItemType.ACTIVITY,
        activity_session=session,
        label=session.activity.title,
        quantity=quantity,
        unit_price=unit_price,
    )
    for _ in range(quantity):
        Ticket.objects.create(
            booking_item=item,
            valid_from=session.start_at,
            valid_until=session.end_at,
            slot_label=f"{session.start_at:%d/%m/%Y %H:%M}",
        )
    if total > 0:
        Payment.objects.create(
            booking=booking,
            provider=Payment.Provider.MANUAL,
            amount=total,
            currency="EUR",
            status=Payment.Status.PENDING,
            method="Sur place / virement",
        )
    session.booked_count += quantity
    session.save(update_fields=["booked_count", "updated_at"])
    BookingStatusHistory.objects.create(
        booking=booking, from_status="", to_status=status, note="Inscription créée"
    )
    return booking, public_token(booking)


@transaction.atomic
def mark_paid(booking: Booking, user=None) -> Booking:
    if booking.status not in {Booking.Status.PENDING_PAYMENT, Booking.Status.PENDING}:
        return booking
    payment = booking.payments.filter(status=Payment.Status.PENDING).first()
    if payment is None:
        payment = Payment.objects.create(
            booking=booking,
            provider=Payment.Provider.MANUAL,
            amount=booking.total,
            currency=booking.currency,
            status=Payment.Status.PENDING,
            method="Sur place / virement",
        )
    payment.status = Payment.Status.SUCCEEDED
    payment.paid_at = timezone.now()
    payment.created_by = user
    payment.save(update_fields=["status", "paid_at", "created_by", "updated_at"])
    booking.status = Booking.Status.CONFIRMED
    booking.amount_paid = booking.total
    booking.amount_due = Decimal("0.00")
    booking.confirmed_at = timezone.now()
    booking.save(
        update_fields=[
            "status",
            "amount_paid",
            "amount_due",
            "confirmed_at",
            "updated_at",
        ]
    )
    BookingStatusHistory.objects.create(
        booking=booking,
        from_status=Booking.Status.PENDING_PAYMENT,
        to_status=Booking.Status.CONFIRMED,
        by=user,
        note="Paiement manuel confirmé",
    )
    return booking


@transaction.atomic
def cancel_booking(booking: Booking, user=None, reason="") -> Booking:
    if booking.status in {Booking.Status.CANCELLED, Booking.Status.REFUNDED}:
        return booking
    previous = booking.status
    if booking.admission_slot_id:
        slot = AdmissionSlot.objects.select_for_update().get(pk=booking.admission_slot_id)
        booked = sum(item.quantity for item in booking.items.all())
        slot.booked_count = max(0, slot.booked_count - booked)
        slot.save(update_fields=["booked_count", "updated_at"])
    if booking.activity_session_id:
        session = ActivitySession.objects.select_for_update().get(
            pk=booking.activity_session_id
        )
        booked = sum(item.quantity for item in booking.items.all())
        session.booked_count = max(0, session.booked_count - booked)
        session.save(update_fields=["booked_count", "updated_at"])
    booking.status = Booking.Status.CANCELLED
    booking.cancelled_at = timezone.now()
    booking.cancellation_reason = reason
    booking.save(
        update_fields=["status", "cancelled_at", "cancellation_reason", "updated_at"]
    )
    booking.tickets.update(status=Ticket.Status.CANCELLED)
    if booking.amount_paid > 0:
        payment = booking.payments.filter(status=Payment.Status.SUCCEEDED).first()
        if payment:
            payment.status = Payment.Status.REFUNDED
            payment.save(update_fields=["status", "updated_at"])
    BookingStatusHistory.objects.create(
        booking=booking,
        from_status=previous,
        to_status=Booking.Status.CANCELLED,
        by=user,
        note=reason,
    )
    return booking


@transaction.atomic
def validate_ticket(*, museum, code: str, staff=None) -> Ticket:
    ticket = (
        Ticket.objects.select_for_update()
        .select_related("booking_item__booking")
        .filter(code=code.strip())
        .first()
    )
    if ticket is None:
        raise BookingError("ticket_invalid", "Billet introuvable.", 404)
    booking = ticket.booking_item.booking
    result = None
    message = ""
    if booking.museum_id != museum.id:
        result = TicketValidation.Result.WRONG_MUSEUM
        message = "Ce billet appartient à un autre musée."
    elif ticket.status == Ticket.Status.USED:
        result = TicketValidation.Result.ALREADY_USED
        message = "Ce billet a déjà été utilisé."
    elif ticket.status != Ticket.Status.VALID:
        result = TicketValidation.Result.EXPIRED
        message = "Ce billet n'est plus valide."
    elif ticket.valid_until and ticket.valid_until < timezone.now():
        result = TicketValidation.Result.EXPIRED
        message = "Ce billet est expiré."
    elif booking.status not in {Booking.Status.CONFIRMED, Booking.Status.COMPLETED}:
        result = TicketValidation.Result.INVALID
        message = "La réservation n'est pas confirmée."
    if result:
        TicketValidation.objects.create(
            ticket=ticket, staff=staff, result=result, message=message
        )
        raise BookingError(result.lower(), message, 409 if result == TicketValidation.Result.ALREADY_USED else 422)

    now = timezone.now()
    ticket.status = Ticket.Status.USED
    ticket.used_at = now
    ticket.save(update_fields=["status", "used_at", "updated_at"])
    CheckIn.objects.create(
        ticket=ticket,
        booking=booking,
        activity_session=ticket.booking_item.activity_session,
        method=CheckIn.Method.MANUAL,
        staff=staff,
    )
    TicketValidation.objects.create(
        ticket=ticket, staff=staff, result=TicketValidation.Result.VALID, message="Entrée validée."
    )
    return ticket


def dashboard_metrics(museum):
    from django.db.models import Count, Sum

    from .models import Booking, Payment, Ticket

    today = timezone.localdate()
    bookings_today = Booking.objects.filter(
        museum=museum,
        created_at__date=today,
        status__in=[Booking.Status.CONFIRMED, Booking.Status.PENDING_PAYMENT],
    )
    visitors_today = (
        bookings_today.aggregate(total=Sum("items__quantity"))["total"] or 0
    )
    pending_requests = VisitRequest.objects.filter(
        museum=museum,
        status__in=[VisitRequest.Status.PENDING, VisitRequest.Status.UNDER_REVIEW],
    ).count()
    tickets_sold = Ticket.objects.filter(booking_item__booking__museum=museum).count()
    revenue = (
        Payment.objects.filter(
            booking__museum=museum, status=Payment.Status.SUCCEEDED
        ).aggregate(total=Sum("amount"))["total"]
        or Decimal("0.00")
    )
    upcoming_activities = (
        ActivitySession.objects.filter(
            activity__museum=museum,
            start_at__gte=timezone.now(),
            status=ActivitySession.Status.SCHEDULED,
        )
        .select_related("activity")
        .order_by("start_at")[:5]
    )
    return {
        "bookings_today": bookings_today.count(),
        "visitors_expected_today": visitors_today,
        "pending_requests": pending_requests,
        "tickets_sold": tickets_sold,
        "revenue": revenue,
        "upcoming_activities": upcoming_activities,
    }
