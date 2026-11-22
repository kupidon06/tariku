from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    BookingViewSet,
    CheckInView,
    DashboardView,
    PublicBookingCancelView,
    PublicBookingCreateView,
    PublicBookingDetailView,
    TicketCategoryViewSet,
    TicketTypeViewSet,
)

router = SimpleRouter()
router.register("ticket-categories", TicketCategoryViewSet, basename="ticket-categories")
router.register("ticket-types", TicketTypeViewSet, basename="ticket-types")
router.register("bookings", BookingViewSet, basename="bookings")

urlpatterns = [
    path("check-in/validate/", CheckInView.as_view(), name="check-in-validate"),
    path("booking-dashboard/", DashboardView.as_view(), name="booking-dashboard"),
    path(
        "public/museums/<slug:slug>/bookings/",
        PublicBookingCreateView.as_view(),
        name="public-booking-create",
    ),
    path(
        "public/bookings/<str:reference>/",
        PublicBookingDetailView.as_view(),
        name="public-booking-detail",
    ),
    path(
        "public/bookings/<str:reference>/cancel/",
        PublicBookingCancelView.as_view(),
        name="public-booking-cancel",
    ),
    path("", include(router.urls)),
]
