from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.tariku.models import Museum
from apps.tariku.permissions import require_museum_permission
from apps.tariku.views import museum_ids_for
from apps.visits.serializers import ActivitySessionSerializer
from apps.visits.views import staff_museum

from .models import Booking, TicketCategory, TicketType
from .serializers import (
    BookingSerializer,
    BookingUpdateSerializer,
    PublicBookingSerializer,
    TicketCategorySerializer,
    TicketTypeSerializer,
)
from .services import (
    BookingError,
    cancel_booking,
    create_activity_booking,
    create_ticket_booking,
    dashboard_metrics,
    mark_paid,
    validate_ticket,
    verify_public_token,
)


def _booking_error(exc: BookingError) -> Response:
    return Response(
        {"code": exc.code, "detail": exc.message},
        status=exc.status,
    )


class TicketCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = TicketCategorySerializer
    permission_classes = [IsAuthenticated]
    queryset = TicketCategory.objects.all()

    def get_queryset(self):
        queryset = self.queryset.filter(
            museum__in=museum_ids_for(self.request.user)
        )
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        return queryset

    def perform_create(self, serializer):
        museum = staff_museum(self.request)
        require_museum_permission(self.request.user, museum, "ticketing.manage")
        serializer.save(museum=museum)

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, "ticketing.manage"
        )
        serializer.save()

    def perform_destroy(self, instance):
        require_museum_permission(
            self.request.user, instance.museum, "ticketing.manage"
        )
        if instance.ticket_types.exists():
            raise ValidationError(
                {
                    "detail": "Cette catégorie est utilisée par des types de billets. "
                    "Désactivez-la ou supprimez d'abord ses billets."
                }
            )
        instance.delete()


class TicketTypeViewSet(viewsets.ModelViewSet):
    serializer_class = TicketTypeSerializer
    permission_classes = [IsAuthenticated]
    queryset = TicketType.objects.select_related("category", "activity")

    def get_queryset(self):
        queryset = self.queryset.filter(
            museum__in=museum_ids_for(self.request.user)
        )
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        return queryset

    def perform_create(self, serializer):
        museum = staff_museum(self.request)
        require_museum_permission(self.request.user, museum, "ticketing.manage")
        category = serializer.validated_data.get("category")
        if category.museum_id != museum.id:
            raise ValidationError({"category": "Cette catégorie n'appartient pas au musée."})
        activity = serializer.validated_data.get("activity")
        if activity and activity.museum_id != museum.id:
            raise ValidationError({"activity": "Cette activité n'appartient pas au musée."})
        session = serializer.validated_data.get("activity_session")
        if session and session.activity.museum_id != museum.id:
            raise ValidationError({"activity_session": "Cette session n'appartient pas au musée."})
        serializer.save(museum=museum)

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, "ticketing.manage"
        )
        category = serializer.validated_data.get("category")
        if category and category.museum_id != serializer.instance.museum_id:
            raise ValidationError({"category": "Cette catégorie n'appartient pas au musée."})
        activity = serializer.validated_data.get("activity")
        if activity and activity.museum_id != serializer.instance.museum_id:
            raise ValidationError({"activity": "Cette activité n'appartient pas au musée."})
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        require_museum_permission(request.user, instance.museum, "ticketing.manage")
        if instance.booking_items.exists() or instance.tickets.exists():
            return Response(
                {
                    "code": "ticket_type_in_use",
                    "detail": "Ce billet est utilisé par des réservations. "
                    "Désactivez-le au lieu de le supprimer.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        instance.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class BookingViewSet(viewsets.ModelViewSet):
    serializer_class = BookingSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "head", "options", "post", "patch", "delete"]
    queryset = Booking.objects.select_related(
        "museum", "admission_slot", "activity_session__activity", "visit_request"
    ).prefetch_related(
        "items__tickets", "items__ticket_type", "payments", "participants", "status_history"
    )

    def get_queryset(self):
        queryset = self.queryset.filter(
            museum__in=museum_ids_for(self.request.user)
        )
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset

    def get_serializer_class(self):
        if self.action in {"update", "partial_update"}:
            return BookingUpdateSerializer
        return BookingSerializer

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, "bookings.manage"
        )
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        booking = self.get_object()
        require_museum_permission(request.user, booking.museum, "bookings.manage")
        if booking.amount_paid and booking.amount_paid > 0:
            return Response(
                {
                    "code": "booking_paid",
                    "detail": "Impossible de supprimer une réservation payée. "
                    "Annulez-la ou remboursez-la d'abord.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        if booking.payments.filter(status="SUCCEEDED").exists():
            return Response(
                {
                    "code": "booking_paid",
                    "detail": "Impossible de supprimer une réservation avec paiement réussi.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        if booking.status not in {
            Booking.Status.DRAFT,
            Booking.Status.PENDING,
            Booking.Status.PENDING_PAYMENT,
            Booking.Status.CANCELLED,
            Booking.Status.EXPIRED,
        }:
            return Response(
                {
                    "code": "booking_delete_forbidden",
                    "detail": "Annulez d'abord cette réservation avant de la supprimer.",
                },
                status=status.HTTP_409_CONFLICT,
            )
        if booking.status in {Booking.Status.PENDING, Booking.Status.PENDING_PAYMENT}:
            cancel_booking(booking, request.user, "Suppression par le staff")
        booking.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="mark-paid")
    def mark_paid_action(self, request, pk=None):
        booking = self.get_object()
        require_museum_permission(request.user, booking.museum, "payments.manage")
        mark_paid(booking, request.user)
        booking.refresh_from_db()
        return Response(BookingSerializer(booking, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        require_museum_permission(request.user, booking.museum, "bookings.manage")
        cancel_booking(booking, request.user, request.data.get("reason", ""))
        booking.refresh_from_db()
        return Response(BookingSerializer(booking, context={"request": request}).data)


class CheckInView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        museum = staff_museum(request)
        require_museum_permission(request.user, museum, "checkin.operate")
        code = (request.data.get("code") or "").strip()
        if not code:
            raise ValidationError({"code": "Saisissez le code du billet."})
        try:
            ticket = validate_ticket(museum=museum, code=code, staff=request.user)
        except BookingError as exc:
            return _booking_error(exc)
        return Response(
            {
                "status": "valid",
                "ticket_code": ticket.code,
                "booking_reference": ticket.booking_item.booking.reference,
            }
        )


class DashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        museum = staff_museum(request)
        require_museum_permission(request.user, museum, "analytics.view")
        metrics = dashboard_metrics(museum)
        return Response(
            {
                "bookings_today": metrics["bookings_today"],
                "visitors_expected_today": metrics["visitors_expected_today"],
                "pending_requests": metrics["pending_requests"],
                "tickets_sold": metrics["tickets_sold"],
                "revenue": str(metrics["revenue"]),
                "upcoming_activities": ActivitySessionSerializer(
                    metrics["upcoming_activities"], many=True
                ).data,
            }
        )


class PublicBookingCreateView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        mode = (request.data.get("mode") or "TICKET").upper()
        idempotency_key = (
            request.headers.get("Idempotency-Key")
            or request.data.get("idempotency_key")
            or ""
        )
        customer_name = (request.data.get("customer_name") or "").strip()
        customer_email = (request.data.get("customer_email") or "").strip()
        if not customer_name or not customer_email:
            raise ValidationError(
                {"customer": "Le nom et l'email sont obligatoires."}
            )
        try:
            if mode == "ACTIVITY":
                booking, token = create_activity_booking(
                    museum=museum,
                    session_id=request.data.get("session_id"),
                    quantity=request.data.get("quantity") or 1,
                    customer_name=customer_name,
                    customer_email=customer_email,
                    customer_phone=request.data.get("customer_phone") or "",
                    language=request.data.get("language") or "fr",
                    idempotency_key=idempotency_key,
                )
            else:
                booking, token = create_ticket_booking(
                    museum=museum,
                    slot_id=request.data.get("slot_id"),
                    items=request.data.get("items") or [],
                    customer_name=customer_name,
                    customer_email=customer_email,
                    customer_phone=request.data.get("customer_phone") or "",
                    language=request.data.get("language") or "fr",
                    idempotency_key=idempotency_key,
                )
        except BookingError as exc:
            return _booking_error(exc)
        return Response(
            {
                "booking": PublicBookingSerializer(
                    booking, context={"request": request}
                ).data,
                "access_token": token,
                "payment_required": booking.amount_due > 0,
            },
            status=status.HTTP_201_CREATED,
        )


class PublicBookingDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, reference):
        booking = get_object_or_404(Booking, reference=reference)
        token = request.query_params.get("token") or ""
        if not verify_public_token(booking, token):
            raise PermissionDenied("Lien de réservation invalide ou expiré.")
        return Response(PublicBookingSerializer(booking, context={"request": request}).data)


class PublicBookingCancelView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, reference):
        booking = get_object_or_404(Booking, reference=reference)
        token = request.data.get("token") or request.query_params.get("token") or ""
        if not verify_public_token(booking, token):
            raise PermissionDenied("Lien de réservation invalide ou expiré.")
        cancel_booking(booking, None, request.data.get("reason", "Annulation visiteur"))
        return Response({"status": "cancelled"})
