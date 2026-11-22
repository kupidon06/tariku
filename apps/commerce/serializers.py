from __future__ import annotations

import base64
import io

import qrcode
from qrcode.image.svg import SvgPathImage
from rest_framework import serializers

from .models import (
    Booking,
    BookingItem,
    BookingParticipant,
    BookingStatusHistory,
    CheckIn,
    GroupBooking,
    Payment,
    Refund,
    Ticket,
    TicketCategory,
    TicketPriceRule,
    TicketType,
    TicketValidation,
)


class TicketCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketCategory
        fields = (
            "id",
            "museum",
            "code",
            "name",
            "description",
            "age_min",
            "age_max",
            "is_default",
            "is_active",
        )
        read_only_fields = ("id", "museum")


class TicketTypeSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = TicketType
        fields = (
            "id",
            "museum",
            "category",
            "category_name",
            "code",
            "name",
            "description",
            "base_price",
            "currency",
            "tax_rate",
            "is_active",
            "valid_from",
            "valid_to",
            "activity",
            "activity_session",
            "requires_named_holder",
            "max_per_booking",
            "sort_order",
        )
        read_only_fields = ("id", "museum", "category_name")


class TicketPriceRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketPriceRule
        fields = ("id", "ticket_type", "date_from", "date_to", "amount", "priority", "is_active")
        read_only_fields = ("id",)


class TicketSerializer(serializers.ModelSerializer):
    qr_svg = serializers.SerializerMethodField()
    ticket_type_name = serializers.CharField(source="ticket_type.name", read_only=True)

    class Meta:
        model = Ticket
        fields = (
            "id",
            "code",
            "qr_payload",
            "qr_svg",
            "status",
            "valid_from",
            "valid_until",
            "used_at",
            "slot_label",
            "ticket_type_name",
        )
        read_only_fields = fields

    def get_qr_svg(self, obj):
        image = qrcode.make(obj.qr_payload or obj.code, image_factory=SvgPathImage)
        buffer = io.BytesIO()
        image.save(buffer)
        encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
        return f"data:image/svg+xml;base64,{encoded}"


class BookingItemSerializer(serializers.ModelSerializer):
    tickets = TicketSerializer(many=True, read_only=True)
    ticket_type_name = serializers.CharField(source="ticket_type.name", read_only=True)

    class Meta:
        model = BookingItem
        fields = (
            "id",
            "item_type",
            "ticket_type",
            "ticket_type_name",
            "activity_session",
            "label",
            "quantity",
            "unit_price",
            "total",
            "tickets",
        )
        read_only_fields = fields


class BookingParticipantSerializer(serializers.ModelSerializer):
    class Meta:
        model = BookingParticipant
        fields = (
            "id",
            "first_name",
            "last_name",
            "email",
            "age_group",
            "is_lead",
            "special_needs",
        )
        read_only_fields = ("id",)


class BookingStatusHistorySerializer(serializers.ModelSerializer):
    by_name = serializers.CharField(source="by.name", read_only=True)

    class Meta:
        model = BookingStatusHistory
        fields = ("id", "from_status", "to_status", "by_name", "note", "created_at")
        read_only_fields = fields


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = (
            "id",
            "booking",
            "provider",
            "amount",
            "currency",
            "status",
            "method",
            "paid_at",
            "failure_code",
            "created_at",
        )
        read_only_fields = fields


class GroupBookingSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupBooking
        fields = (
            "id",
            "organization",
            "group_type",
            "contact_name",
            "contact_role",
            "email",
            "phone",
            "participants_count",
            "chaperones_count",
            "age_range",
            "objective",
            "special_needs",
            "invoice_required",
            "purchase_order",
            "quote_number",
            "quote_amount",
            "deposit_required",
            "deposit_amount",
        )
        read_only_fields = ("id",)


class BookingUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Booking
        fields = (
            "customer_name",
            "customer_email",
            "customer_phone",
            "language",
            "notes",
        )


class BookingSerializer(serializers.ModelSerializer):
    items = BookingItemSerializer(many=True, read_only=True)
    payments = PaymentSerializer(many=True, read_only=True)
    participants = BookingParticipantSerializer(many=True, read_only=True)
    status_history = BookingStatusHistorySerializer(many=True, read_only=True)
    group_booking = GroupBookingSerializer(read_only=True)
    museum_name = serializers.CharField(source="museum.display_name", read_only=True)
    activity_title = serializers.CharField(
        source="activity_session.activity.title", read_only=True
    )
    slot_label = serializers.SerializerMethodField()
    tickets_count = serializers.SerializerMethodField()
    can_edit = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = (
            "id",
            "reference",
            "museum",
            "museum_name",
            "mode",
            "status",
            "customer_name",
            "customer_email",
            "customer_phone",
            "language",
            "source",
            "visit_request",
            "admission_slot",
            "activity_session",
            "activity_title",
            "slot_label",
            "currency",
            "subtotal",
            "total",
            "amount_paid",
            "amount_due",
            "items",
            "payments",
            "participants",
            "group_booking",
            "status_history",
            "tickets_count",
            "can_edit",
            "can_delete",
            "expires_at",
            "confirmed_at",
            "cancelled_at",
            "cancellation_reason",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_slot_label(self, obj):
        slot = obj.admission_slot
        if slot:
            return f"{slot.date:%d/%m/%Y} · {slot.start_time:%H:%M}–{slot.end_time:%H:%M}"
        session = obj.activity_session
        if session:
            return f"{session.start_at:%d/%m/%Y %H:%M}"
        return ""

    def get_tickets_count(self, obj):
        return sum(item.tickets.count() for item in obj.items.all())

    def get_can_edit(self, obj):
        return obj.status not in {Booking.Status.REFUNDED}

    def get_can_delete(self, obj):
        if obj.amount_paid and obj.amount_paid > 0:
            return False
        if obj.payments.filter(status=Payment.Status.SUCCEEDED).exists():
            return False
        return obj.status in {
            Booking.Status.DRAFT,
            Booking.Status.PENDING,
            Booking.Status.PENDING_PAYMENT,
            Booking.Status.CANCELLED,
            Booking.Status.EXPIRED,
        }


class PublicBookingSerializer(serializers.ModelSerializer):
    items = BookingItemSerializer(many=True, read_only=True)
    activity_title = serializers.CharField(
        source="activity_session.activity.title", read_only=True
    )
    slot_label = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = (
            "reference",
            "mode",
            "status",
            "customer_name",
            "customer_email",
            "language",
            "activity_title",
            "slot_label",
            "currency",
            "subtotal",
            "total",
            "amount_paid",
            "amount_due",
            "items",
            "confirmed_at",
            "created_at",
        )
        read_only_fields = fields

    def get_slot_label(self, obj):
        slot = obj.admission_slot
        if slot:
            return f"{slot.date:%d/%m/%Y} · {slot.start_time:%H:%M}–{slot.end_time:%H:%M}"
        session = obj.activity_session
        if session:
            return f"{session.start_at:%d/%m/%Y %H:%M}"
        return ""


class CheckInSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(
        source="booking.reference", read_only=True
    )
    ticket_code = serializers.CharField(source="ticket.code", read_only=True)

    class Meta:
        model = CheckIn
        fields = (
            "id",
            "ticket_code",
            "booking_reference",
            "checked_at",
            "method",
        )
        read_only_fields = fields


class TicketValidationSerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketValidation
        fields = ("id", "ticket", "result", "message", "created_at")
        read_only_fields = fields


class RefundSerializer(serializers.ModelSerializer):
    class Meta:
        model = Refund
        fields = ("id", "payment", "amount", "reason", "status", "processed_at")
        read_only_fields = fields
