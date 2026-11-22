from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    CMSAssetViewSet,
    CMSBlockViewSet,
    CMSFolderViewSet,
    CMSMenuItemViewSet,
    CMSMenuViewSet,
    CMSPageVersionViewSet,
    CMSPageViewSet,
    CMSPublicContextView,
    CMSPublicationViewSet,
    CMSRedirectViewSet,
    CMSRouteViewSet,
    CMSSiteViewSet,
    CMSTemplateViewSet,
)

router = DefaultRouter()
router.include_format_suffixes = False
router.register("sites", CMSSiteViewSet, basename="cms-site")
router.register("folders", CMSFolderViewSet, basename="cms-folder")
router.register("assets", CMSAssetViewSet, basename="cms-asset")
router.register("blocks", CMSBlockViewSet, basename="cms-block")
router.register("templates", CMSTemplateViewSet, basename="cms-template")
router.register("pages", CMSPageViewSet, basename="cms-page")
router.register("versions", CMSPageVersionViewSet, basename="cms-version")
router.register("routes", CMSRouteViewSet, basename="cms-route")
router.register("redirects", CMSRedirectViewSet, basename="cms-redirect")
router.register("menus", CMSMenuViewSet, basename="cms-menu")
router.register("menu-items", CMSMenuItemViewSet, basename="cms-menu-item")
router.register("publications", CMSPublicationViewSet, basename="cms-publication")

urlpatterns = [
    path("public-context/", CMSPublicContextView.as_view(), name="cms-public-context"),
    path("", include(router.urls)),
]
