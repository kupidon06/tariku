from __future__ import annotations

from datetime import date

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.tariku.models import Museum, MuseumMember
from apps.tariku.permissions import require_museum_permission
from apps.tariku.views import museum_ids_for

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
from .serializers import (
    AccessPolicySerializer,
    ActivitySerializer,
    ActivitySessionSerializer,
    AdmissionSlotSerializer,
    CapacityRuleSerializer,
    GuideSerializer,
    OpeningHoursSerializer,
    SpecialOpeningHoursSerializer,
    VisitRequestSerializer,
    VisitRequestUpdateSerializer,
)
from .services import available_slots, ensure_defaults, ensure_slots


def staff_museum(request) -> Museum:
    museum_id = (
        request.query_params.get("museum")
        or request.data.get("museum")
        or request.data.get("museum_id")
    )
    if not museum_id:
        raise ValidationError({"museum": "Le musée est requis."})
    museum = get_object_or_404(Museum, pk=museum_id, status=Museum.Status.ACTIVE)
    if museum.id not in set(museum_ids_for(request.user)):
        raise PermissionDenied("Vous n'avez pas accès à ce musée.")
    return museum


def record_status(request, visit_request, to_status, note=""):
    from_status = visit_request.status
    visit_request.status = to_status
    visit_request.save(update_fields=["status", "updated_at"])
    VisitRequestStatusHistory.objects.create(
        request=visit_request,
        from_status=from_status,
        to_status=to_status,
        by=request.user,
        note=note,
    )
    return visit_request


class AccessPolicyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        museum = staff_museum(request)
        require_museum_permission(request.user, museum, "access.manage")
        policy = ensure_defaults(museum)
        return Response(AccessPolicySerializer(policy).data)

    def put(self, request):
        museum = staff_museum(request)
        require_museum_permission(request.user, museum, "access.manage")
        policy = ensure_defaults(museum)
        serializer = AccessPolicySerializer(policy, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class StaffMuseumViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    required_write_permission = "access.manage"

    def get_museum(self):
        return staff_museum(self.request)

    def get_queryset(self):
        queryset = super().get_queryset().filter(
            museum__in=museum_ids_for(self.request.user)
        )
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        return queryset

    def perform_create(self, serializer):
        museum = self.get_museum()
        require_museum_permission(self.request.user, museum, self.required_write_permission)
        serializer.save(museum=museum)

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, self.required_write_permission
        )
        serializer.save()

    def perform_destroy(self, instance):
        require_museum_permission(
            self.request.user, instance.museum, self.required_write_permission
        )
        instance.delete()


class OpeningHoursViewSet(StaffMuseumViewSet):
    serializer_class = OpeningHoursSerializer
    queryset = OpeningHours.objects.all()
    required_write_permission = "hours.manage"


class SpecialOpeningHoursViewSet(StaffMuseumViewSet):
    serializer_class = SpecialOpeningHoursSerializer
    queryset = SpecialOpeningHours.objects.all()
    required_write_permission = "hours.manage"


class CapacityRuleViewSet(StaffMuseumViewSet):
    serializer_class = CapacityRuleSerializer
    queryset = CapacityRule.objects.all()
    required_write_permission = "capacity.manage"


class AdmissionSlotViewSet(StaffMuseumViewSet):
    serializer_class = AdmissionSlotSerializer
    queryset = AdmissionSlot.objects.all()
    http_method_names = ["get", "head", "options", "post"]
    required_write_permission = "capacity.manage"

    def create(self, request, *args, **kwargs):
        museum = self.get_museum()
        require_museum_permission(request.user, museum, "capacity.manage")
        try:
            start = date.fromisoformat(request.data.get("date"))
        except (TypeError, ValueError):
            raise ValidationError({"date": "Date ISO requise."})
        days = max(1, min(int(request.data.get("days") or 14), 90))
        created = ensure_slots(museum, start, days)
        return Response({"created": created}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="available")
    def available(self, request):
        museum = self.get_museum()
        require_museum_permission(request.user, museum, "visits.view")
        try:
            day = date.fromisoformat(request.query_params.get("date"))
        except (TypeError, ValueError):
            raise ValidationError({"date": "Date ISO requise."})
        return Response(AdmissionSlotSerializer(available_slots(museum, day), many=True).data)


class VisitRequestViewSet(StaffMuseumViewSet):
    serializer_class = VisitRequestSerializer
    queryset = VisitRequest.objects.all()
    required_write_permission = "visits.manage"

    def get_serializer_class(self):
        if self.action in {"update", "partial_update"}:
            return VisitRequestUpdateSerializer
        return VisitRequestSerializer

    def destroy(self, request, *args, **kwargs):
        obj = self.get_object()
        require_museum_permission(request.user, obj.museum, "visits.manage")
        if obj.bookings.exists():
            return Response(
                {
                    "code": "visit_request_linked",
                    "detail": "Cette demande est liée à une réservation. "
                    "Supprimez ou annulez la réservation d'abord.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _get(self, request, pk):
        obj = get_object_or_404(
            VisitRequest,
            pk=pk,
            museum__in=museum_ids_for(request.user),
        )
        require_museum_permission(request.user, obj.museum, "visits.manage")
        return obj

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        obj = self._get(request, pk)
        record_status(request, obj, VisitRequest.Status.APPROVED, request.data.get("note", ""))
        return Response(VisitRequestSerializer(obj).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        obj = self._get(request, pk)
        obj.decision_note = request.data.get("note", "")
        obj.save(update_fields=["decision_note", "updated_at"])
        record_status(request, obj, VisitRequest.Status.REJECTED, obj.decision_note)
        return Response(VisitRequestSerializer(obj).data)

    @action(detail=True, methods=["post"], url_path="propose-alternative")
    def propose_alternative(self, request, pk=None):
        obj = self._get(request, pk)
        day = request.data.get("date")
        note = request.data.get("note", "")
        if not day:
            raise ValidationError({"date": "Date alternative requise."})
        try:
            parsed = date.fromisoformat(day)
        except ValueError:
            raise ValidationError({"date": "Date ISO invalide."})
        VisitRequestDateOption.objects.create(
            request=obj,
            date=parsed,
            start_time=request.data.get("start_time") or None,
            end_time=request.data.get("end_time") or None,
            priority=0,
        )
        record_status(request, obj, VisitRequest.Status.ALTERNATIVE_PROPOSED, note)
        return Response(VisitRequestSerializer(obj).data)

    @action(detail=True, methods=["post"], url_path="convert-to-booking")
    def convert_to_booking(self, request, pk=None):
        from apps.commerce.models import Booking
        from apps.commerce.serializers import BookingSerializer

        obj = self._get(request, pk)
        if obj.status not in {VisitRequest.Status.APPROVED, VisitRequest.Status.ALTERNATIVE_PROPOSED}:
            raise ValidationError({"status": "La demande doit être acceptée avant conversion."})
        if obj.bookings.exists():
            booking = obj.bookings.first()
            return Response(BookingSerializer(booking, context={"request": request}).data)
        amount = obj.quoted_amount or 0
        booking = Booking.objects.create(
            museum=obj.museum,
            reference="",
            mode=Booking.Mode.GROUP if obj.kind in {VisitRequest.Kind.GROUP, VisitRequest.Kind.SCHOOL} else Booking.Mode.APPOINTMENT,
            status=Booking.Status.PENDING_PAYMENT if amount else Booking.Status.CONFIRMED,
            customer_name=obj.contact_name,
            customer_email=obj.email,
            customer_phone=obj.phone,
            language=obj.language,
            source="STAFF",
            visit_request=obj,
            total=amount,
            amount_due=amount,
            confirmed_at=None if amount else timezone.now(),
        )
        record_status(request, obj, VisitRequest.Status.CONVERTED, "Convertie en réservation")
        return Response(BookingSerializer(booking, context={"request": request}).data)


class GuideViewSet(StaffMuseumViewSet):
    serializer_class = GuideSerializer
    queryset = Guide.objects.all()
    required_write_permission = "activities.manage"

    def perform_create(self, serializer):
        museum = self.get_museum()
        require_museum_permission(self.request.user, museum, "activities.manage")
        member = serializer.validated_data.get("member")
        if member and member.museum_id != museum.id:
            raise ValidationError({"member": "Ce membre n'appartient pas à ce musée."})
        serializer.save(museum=museum)


class ActivityViewSet(StaffMuseumViewSet):
    serializer_class = ActivitySerializer
    queryset = Activity.objects.prefetch_related("sessions")
    required_write_permission = "activities.manage"

    def perform_create(self, serializer):
        museum = self.get_museum()
        require_museum_permission(self.request.user, museum, "activities.manage")
        serializer.save(museum=museum, created_by=self.request.user)

    def destroy(self, request, *args, **kwargs):
        activity = self.get_object()
        require_museum_permission(request.user, activity.museum, "activities.manage")
        if activity.sessions.filter(bookings__isnull=False).exists() or activity.ticket_types.exists():
            return Response(
                {
                    "code": "activity_in_use",
                    "detail": "Cette activité possède des réservations ou des billets. "
                    "Dépubliez-la au lieu de la supprimer.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        activity.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        activity = self.get_object()
        require_museum_permission(request.user, activity.museum, "activities.manage")
        activity.is_published = True
        activity.save(update_fields=["is_published", "published_at", "updated_at"])
        return Response(ActivitySerializer(activity, context={"request": request}).data)

    @action(detail=True, methods=["get"])
    def sessions(self, request, pk=None):
        activity = self.get_object()
        require_museum_permission(request.user, activity.museum, "activities.view")
        return Response(
            ActivitySessionSerializer(activity.sessions.all(), many=True).data
        )


class ActivitySessionViewSet(StaffMuseumViewSet):
    serializer_class = ActivitySessionSerializer
    queryset = ActivitySession.objects.select_related("activity", "guide")
    required_write_permission = "activities.manage"

    def get_queryset(self):
        queryset = self.queryset.filter(
            activity__museum__in=museum_ids_for(self.request.user)
        )
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(activity__museum_id=museum_id)
        activity_id = self.request.query_params.get("activity")
        if activity_id:
            queryset = queryset.filter(activity_id=activity_id)
        return queryset

    def perform_create(self, serializer):
        museum = self.get_museum()
        require_museum_permission(self.request.user, museum, "activities.manage")
        activity = serializer.validated_data.get("activity")
        if activity.museum_id != museum.id:
            raise ValidationError({"activity": "Cette activité n'appartient pas au musée."})
        serializer.save()

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user,
            serializer.instance.activity.museum,
            "activities.manage",
        )
        activity = serializer.validated_data.get("activity")
        if activity and activity.museum_id != serializer.instance.activity.museum_id:
            raise ValidationError({"activity": "Cette activité n'appartient pas au musée."})
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        session = self.get_object()
        require_museum_permission(
            request.user, session.activity.museum, "activities.manage"
        )
        if (
            session.bookings.exists()
            or session.check_ins.exists()
            or session.participants.exists()
            or session.ticket_types.exists()
        ):
            return Response(
                {
                    "code": "activity_session_in_use",
                    "detail": "Cette session possède des réservations ou des participants. "
                    "Annulez-la au lieu de la supprimer.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        session.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def perform_destroy(self, instance):
        require_museum_permission(
            self.request.user, instance.activity.museum, "activities.manage"
        )
        instance.delete()


class PublicBookingInfoView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        policy = ensure_defaults(museum)
        hours = OpeningHours.objects.filter(museum=museum)
        specials = SpecialOpeningHours.objects.filter(
            museum=museum, date__gte=date.today()
        )[:10]
        ticket_types = (
            museum.ticket_types.filter(is_active=True, activity__isnull=True)
            .select_related("category")
            .order_by("sort_order", "name")
        )
        activities = (
            museum.activities.filter(is_published=True)
            .prefetch_related("sessions")
            .order_by("-created_at")[:20]
        )
        from apps.commerce.serializers import TicketTypeSerializer

        return Response(
            {
                "museum": {
                    "id": str(museum.id),
                    "name": museum.display_name,
                    "slug": museum.slug,
                    "short_description": museum.short_description,
                    "description": museum.description,
                    "city": museum.city,
                    "country": museum.country,
                    "address": museum.address,
                    "phone": museum.phone,
                    "email": museum.email,
                    "website": museum.website,
                    "logo_url": request.build_absolute_uri(museum.logo.url) if museum.logo else None,
                    "banner_url": request.build_absolute_uri(museum.banner.url) if museum.banner else None,
                },
                "access_policy": AccessPolicySerializer(policy).data,
                "opening_hours": OpeningHoursSerializer(hours, many=True).data,
                "special_opening_hours": SpecialOpeningHoursSerializer(specials, many=True).data,
                "ticket_types": TicketTypeSerializer(
                    ticket_types, many=True, context={"request": request}
                ).data,
                "activities": ActivitySerializer(
                    activities, many=True, context={"request": request}
                ).data,
            }
        )


class PublicAvailabilityView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        try:
            day = date.fromisoformat(request.query_params.get("date"))
        except (TypeError, ValueError):
            raise ValidationError({"date": "Date ISO requise."})
        slots = available_slots(museum, day)
        return Response(AdmissionSlotSerializer(slots, many=True).data)


class PublicVisitRequestView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        policy = ensure_defaults(museum)
        kind = request.data.get("kind") or VisitRequest.Kind.APPOINTMENT
        if kind in {VisitRequest.Kind.GROUP, VisitRequest.Kind.SCHOOL}:
            if not policy.group_requests_enabled:
                raise ValidationError({"kind": "Les demandes de groupe ne sont pas activées."})
        elif not policy.appointment_enabled:
            raise ValidationError({"kind": "Les visites sur rendez-vous ne sont pas activées."})
        serializer = VisitRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        visit_request = serializer.save(museum=museum)
        return Response(
            {
                "status": "received",
                "reference": visit_request.reference,
                "message": "Votre demande a bien été enregistrée. Elle n'est pas encore confirmée.",
            },
            status=status.HTTP_201_CREATED,
        )
