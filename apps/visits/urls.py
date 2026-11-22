from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import (
    AccessPolicyView,
    ActivitySessionViewSet,
    ActivityViewSet,
    AdmissionSlotViewSet,
    CapacityRuleViewSet,
    GuideViewSet,
    OpeningHoursViewSet,
    PublicAvailabilityView,
    PublicBookingInfoView,
    PublicVisitRequestView,
    SpecialOpeningHoursViewSet,
    VisitRequestViewSet,
)

router = SimpleRouter()
router.register("opening-hours", OpeningHoursViewSet, basename="opening-hours")
router.register(
    "special-opening-hours", SpecialOpeningHoursViewSet, basename="special-opening-hours"
)
router.register("capacity-rules", CapacityRuleViewSet, basename="capacity-rules")
router.register("admission-slots", AdmissionSlotViewSet, basename="admission-slots")
router.register("visit-requests", VisitRequestViewSet, basename="visit-requests")
router.register("guides", GuideViewSet, basename="guides")
router.register("activities", ActivityViewSet, basename="activities")
router.register("activity-sessions", ActivitySessionViewSet, basename="activity-sessions")

urlpatterns = [
    path("access-policy/", AccessPolicyView.as_view(), name="access-policy"),
    path(
        "public/museums/<slug:slug>/booking-info/",
        PublicBookingInfoView.as_view(),
        name="public-booking-info",
    ),
    path(
        "public/museums/<slug:slug>/availability/",
        PublicAvailabilityView.as_view(),
        name="public-availability",
    ),
    path(
        "public/museums/<slug:slug>/visit-requests/",
        PublicVisitRequestView.as_view(),
        name="public-visit-request",
    ),
    path("", include(router.urls)),
]
