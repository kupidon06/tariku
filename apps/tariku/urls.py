from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    ArtworkViewSet,
    BuildingViewSet,
    CollectionViewSet,
    FloorViewSet,
    HealthView,
    MuseumViewSet,
    PublicArtworkView,
    PublicArtworkViewEventView,
    PublicArtworkVisualSearchView,
    PublicInvitationAcceptView,
    PublicInvitationPreviewView,
    PublicMuseumArtworksView,
    PublicMuseumInfoView,
)

router = DefaultRouter()
router.register("museums", MuseumViewSet, basename="museum")
router.register("buildings", BuildingViewSet, basename="building")
router.register("floors", FloorViewSet, basename="floor")
router.register("collections", CollectionViewSet, basename="collection")
router.register("artworks", ArtworkViewSet, basename="artwork")

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path(
        "public/artworks/<slug:museum_slug>/<slug:artwork_slug>/",
        PublicArtworkView.as_view(),
        name="public-artwork",
    ),
    path(
        "public/museums/<slug:slug>/",
        PublicMuseumInfoView.as_view(),
        name="public-museum-info",
    ),
    path(
        "public/museums/<slug:slug>/artworks/",
        PublicMuseumArtworksView.as_view(),
        name="public-museum-artworks",
    ),
    path(
        "public/artworks/visual-search/",
        PublicArtworkVisualSearchView.as_view(),
        name="public-artwork-visual-search",
    ),
    path(
        "public/artworks/<slug:museum_slug>/<slug:artwork_slug>/view/",
        PublicArtworkViewEventView.as_view(),
        name="public-artwork-view",
    ),
    path(
        "public/invitations/<str:token>/",
        PublicInvitationPreviewView.as_view(),
        name="public-invitation-preview",
    ),
    path(
        "public/invitations/<str:token>/accept/",
        PublicInvitationAcceptView.as_view(),
        name="public-invitation-accept",
    ),
    path("", include(router.urls)),
]
