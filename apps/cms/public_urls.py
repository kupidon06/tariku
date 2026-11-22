from django.urls import path, re_path

from .public_views import (
    PublicCMSPageView,
    PublicCMSPreviewView,
    PublicCMSRobotsView,
    PublicCMSSitemapView,
)

urlpatterns = [
    path("sitemap.xml", PublicCMSSitemapView.as_view(), name="cms-sitemap"),
    path("robots.txt", PublicCMSRobotsView.as_view(), name="cms-robots"),
    path(
        "preview/<uuid:page_id>/",
        PublicCMSPreviewView.as_view(),
        name="cms-preview",
    ),
    re_path(r"^$", PublicCMSPageView.as_view(), name="cms-public-home"),
    re_path(
        r"^(?P<path>.*)$",
        PublicCMSPageView.as_view(),
        name="cms-public-page",
    ),
]
