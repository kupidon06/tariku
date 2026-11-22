from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from apps.cms.public_views import PublicCMSLegacyRedirectView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/ai/", include("apps.ai.urls")),
    path("api/v1/cms/", include("apps.cms.urls")),
    path("api/v1/", include("apps.tariku.urls")),
    path(
        "site/<slug:site_slug>/",
        PublicCMSLegacyRedirectView.as_view(),
        name="cms-legacy-home",
    ),
    path(
        "site/<slug:site_slug>/<path:path>",
        PublicCMSLegacyRedirectView.as_view(),
        name="cms-legacy-page",
    ),
    path("api/v1/", include("apps.visits.urls")),
    path("api/v1/", include("apps.commerce.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

# Le rendu public CMS est monté à la racine : le middleware résout le musée
# depuis le sous-domaine. Les routes API/admin/site ci-dessus restent prioritaires.
urlpatterns += [
    path("", include("apps.cms.public_urls")),
]
