from __future__ import annotations

from rest_framework import serializers

from .models import (
    AccessPolicy,
    Activity,
    ActivitySession,
    AdmissionSlot,
    CapacityRule,
    Guide,
    OpeningHours,
    SpecialOpeningHours,
    VisitRequest,
    VisitRequestDateOption,
    VisitRequestStatusHistory,
)


class AccessPolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = AccessPolicy
        fields = (
            "free_access_enabled",
            "appointment_enabled",
            "ticketing_enabled",
            "activities_enabled",
            "group_requests_enabled",
            "events_enabled",
            "appointment_requires_approval",
            "group_requests_require_approval",
            "hold_capacity_on_pending_request",
            "max_advance_booking_days",
            "default_visit_duration_minutes",
            "public_message",
            "updated_at",
        )
        read_only_fields = ("updated_at",)


class OpeningHoursSerializer(serializers.ModelSerializer):
    weekday_label = serializers.CharField(source="get_weekday_display", read_only=True)

    class Meta:
        model = OpeningHours
        fields = (
            "id",
            "museum",
            "weekday",
            "weekday_label",
            "opens_at",
            "closes_at",
            "is_closed",
        )
        read_only_fields = ("id", "museum")


class SpecialOpeningHoursSerializer(serializers.ModelSerializer):
    class Meta:
        model = SpecialOpeningHours
        fields = ("id", "museum", "date", "opens_at", "closes_at", "is_closed", "note")
        read_only_fields = ("id", "museum")


class CapacityRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = CapacityRule
        fields = (
            "id",
            "museum",
            "name",
            "max_per_slot",
            "max_per_day",
            "slot_duration_minutes",
            "valid_from",
            "valid_to",
            "is_active",
        )
        read_only_fields = ("id", "museum")


class AdmissionSlotSerializer(serializers.ModelSerializer):
    remaining = serializers.IntegerField(read_only=True)

    class Meta:
        model = AdmissionSlot
        fields = (
            "id",
            "museum",
            "date",
            "start_time",
            "end_time",
            "capacity",
            "booked_count",
            "remaining",
            "is_active",
        )
        read_only_fields = ("id", "booked_count", "remaining")


class VisitRequestDateOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = VisitRequestDateOption
        fields = ("id", "date", "start_time", "end_time", "priority")
        read_only_fields = ("id",)


class VisitRequestStatusHistorySerializer(serializers.ModelSerializer):
    by_name = serializers.CharField(source="by.name", read_only=True)

    class Meta:
        model = VisitRequestStatusHistory
        fields = ("id", "from_status", "to_status", "by_name", "note", "created_at")
        read_only_fields = fields


class VisitRequestSerializer(serializers.ModelSerializer):
    date_options = VisitRequestDateOptionSerializer(many=True, required=False)
    status_history = VisitRequestStatusHistorySerializer(many=True, read_only=True)
    museum_name = serializers.CharField(source="museum.display_name", read_only=True)

    class Meta:
        model = VisitRequest
        fields = (
            "id",
            "reference",
            "museum",
            "museum_name",
            "kind",
            "status",
            "organization",
            "contact_name",
            "email",
            "phone",
            "participants_count",
            "chaperones_count",
            "preferred_date",
            "preferred_start_time",
            "preferred_end_time",
            "language",
            "age_range",
            "objective",
            "special_needs",
            "message",
            "assigned_to",
            "decision_note",
            "quoted_amount",
            "deposit_required",
            "deposit_amount",
            "date_options",
            "status_history",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "reference",
            "status",
            "assigned_to",
            "decision_note",
            "quoted_amount",
            "deposit_required",
            "deposit_amount",
            "status_history",
            "museum",
            "created_at",
            "updated_at",
        )

    def create(self, validated_data):
        date_options = validated_data.pop("date_options", [])
        request = super().create(validated_data)
        for index, option in enumerate(date_options):
            VisitRequestDateOption.objects.create(
                request=request,
                priority=option.get("priority", index),
                **{k: v for k, v in option.items() if k != "priority"},
            )
        VisitRequestStatusHistory.objects.create(
            request=request, from_status="", to_status=request.status, note="Demande créée"
        )
        return request


class VisitRequestUpdateSerializer(serializers.ModelSerializer):
    date_options = VisitRequestDateOptionSerializer(many=True, required=False)

    class Meta:
        model = VisitRequest
        fields = (
            "kind",
            "organization",
            "contact_name",
            "email",
            "phone",
            "participants_count",
            "chaperones_count",
            "preferred_date",
            "preferred_start_time",
            "preferred_end_time",
            "language",
            "age_range",
            "objective",
            "special_needs",
            "message",
            "assigned_to",
            "decision_note",
            "quoted_amount",
            "deposit_required",
            "deposit_amount",
            "date_options",
        )

    def validate_assigned_to(self, value):
        if value and value.museum_id != self.instance.museum_id:
            raise serializers.ValidationError("Ce membre n'appartient pas au musée.")
        return value

    def update(self, instance, validated_data):
        date_options = validated_data.pop("date_options", None)
        instance = super().update(instance, validated_data)
        if date_options is not None:
            instance.date_options.all().delete()
            for index, option in enumerate(date_options):
                VisitRequestDateOption.objects.create(
                    request=instance,
                    priority=option.get("priority", index),
                    **{key: value for key, value in option.items() if key != "priority"},
                )
        return instance


class GuideSerializer(serializers.ModelSerializer):
    name = serializers.CharField(read_only=True)
    member_name = serializers.CharField(source="member.user.name", read_only=True)

    class Meta:
        model = Guide
        fields = (
            "id",
            "museum",
            "member",
            "member_name",
            "display_name",
            "name",
            "bio",
            "languages",
            "is_active",
        )
        read_only_fields = ("id", "museum", "name", "member_name")


class ActivitySessionSerializer(serializers.ModelSerializer):
    remaining = serializers.IntegerField(read_only=True)
    activity_title = serializers.CharField(source="activity.title", read_only=True)
    guide_name = serializers.CharField(source="guide.name", read_only=True)

    class Meta:
        model = ActivitySession
        fields = (
            "id",
            "activity",
            "activity_title",
            "start_at",
            "end_at",
            "capacity",
            "booked_count",
            "remaining",
            "guide",
            "guide_name",
            "languages",
            "meeting_point",
            "price",
            "registration_deadline",
            "status",
        )
        read_only_fields = (
            "id",
            "activity_title",
            "booked_count",
            "remaining",
            "guide_name",
        )


class ActivitySerializer(serializers.ModelSerializer):
    cover_url = serializers.SerializerMethodField()
    sessions = ActivitySessionSerializer(many=True, read_only=True)

    class Meta:
        model = Activity
        fields = (
            "id",
            "museum",
            "kind",
            "title",
            "slug",
            "description",
            "program",
            "meeting_point",
            "duration_minutes",
            "languages",
            "conditions",
            "cancellation_policy",
            "booking_deadline_days",
            "min_participants",
            "max_participants",
            "cover",
            "cover_url",
            "is_published",
            "published_at",
            "sessions",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "museum", "slug", "cover_url", "published_at", "sessions", "created_at", "updated_at")
        extra_kwargs = {"cover": {"write_only": True, "required": False}}

    def get_cover_url(self, obj):
        if not obj.cover:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.cover.url) if request else obj.cover.url
