from __future__ import annotations

from urllib.parse import quote

from django.core import signing
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .cache import invalidate_site_cache
from .domains import public_url
from .models import (
    CMSAsset,
    CMSBlock,
    CMSFolder,
    CMSMenu,
    CMSMenuItem,
    CMSPage,
    CMSPageVersion,
    CMSPublication,
    CMSRedirect,
    CMSRoute,
    CMSSite,
    CMSTemplate,
)
from .permissions import (
    can_admin_site,
    can_edit_site,
    can_publish_site,
    can_view_site,
    museum_ids_for,
)
from .serializers import (
    CMSAssetSerializer,
    CMSBlockSerializer,
    CMSFolderSerializer,
    CMSMenuSerializer,
    CMSMenuItemSerializer,
    CMSPageListSerializer,
    CMSPageSerializer,
    CMSPageVersionSerializer,
    CMSPublicationSerializer,
    CMSRedirectSerializer,
    CMSRouteSerializer,
    CMSSiteSerializer,
    CMSTemplateSerializer,
)
from .services import (
    archive_page,
    create_page_version,
    dashboard_for_site,
    duplicate_page,
    publish_page,
    restore_page_version,
    sync_block_instances,
    sync_page_route,
    unpublish_page,
)
from .utils import validate_public_route


class CMSPublicContextView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        site = getattr(request, "cms_site", None)
        if site is None:
            raise NotFound("Site CMS introuvable.")
        return Response(
            {
                "slug": site.slug,
                "name": site.name,
                "public_url": public_url(request, site, "/"),
            }
        )


def _site_queryset(user):
    return CMSSite.objects.filter(museum_id__in=museum_ids_for(user))


def _resolve_site(request, *, edit=False, admin=False) -> CMSSite:
    site_id = (
        request.data.get("site_id")
        or request.data.get("site")
        or request.query_params.get("site_id")
        or request.query_params.get("site")
    )
    if not site_id:
        raise ValidationError({"site_id": "Site CMS requis."})
    site = _site_queryset(request.user).filter(pk=site_id).first()
    if site is None:
        raise NotFound("Site CMS introuvable.")
    if admin and not can_admin_site(request.user, site):
        raise PermissionDenied("Droits administrateur requis.")
    if edit and not can_edit_site(request.user, site):
        raise PermissionDenied("Droits éditeur requis.")
    return site


def _require_edit(user, site):
    if not can_edit_site(user, site):
        raise PermissionDenied("Droits éditeur requis sur ce site.")


def _require_admin(user, site):
    if not can_admin_site(user, site):
        raise PermissionDenied("Droits administrateur requis sur ce site.")


def _require_publish(user, site):
    if not can_publish_site(user, site):
        raise PermissionDenied("Droit de publication requis sur ce site.")


class CMSSiteViewSet(viewsets.ModelViewSet):
    serializer_class = CMSSiteSerializer
    permission_classes = [IsAuthenticated]
    search_fields = ("name", "slug", "domain")
    ordering_fields = ("name", "created_at")

    def get_queryset(self):
        return _site_queryset(self.request.user).select_related(
            "museum", "logo_asset", "favicon_asset"
        )

    def perform_create(self, serializer):
        site = serializer.save(created_by=self.request.user)
        if not CMSSite.objects.filter(museum=site.museum, is_default=True).exclude(
            pk=site.pk
        ).exists():
            site.is_default = True
            site.save(update_fields=["is_default", "updated_at"])

    def perform_update(self, serializer):
        _require_admin(self.request.user, serializer.instance)
        serializer.save()
        invalidate_site_cache(serializer.instance.id)

    def perform_destroy(self, instance):
        _require_admin(self.request.user, instance)
        instance.delete()

    @action(detail=True, methods=["get"])
    def dashboard(self, request, pk=None):
        site = self.get_object()
        if not can_view_site(request.user, site):
            raise PermissionDenied("Accès au site refusé.")
        data = dashboard_for_site(site)
        return Response(
            {
                "site": CMSSiteSerializer(site, context={"request": request}).data,
                "counts": data["counts"],
                "recent_pages": CMSPageListSerializer(
                    data["recent_pages"], many=True, context={"request": request}
                ).data,
                "recent_publications": CMSPublicationSerializer(
                    CMSPublication.objects.filter(page__site=site)
                    .select_related("page", "published_by")
                    .order_by("-created_at")[:8],
                    many=True,
                    context={"request": request},
                ).data,
            }
        )


class CMSFolderViewSet(viewsets.ModelViewSet):
    serializer_class = CMSFolderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CMSFolder.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site", "parent")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        return queryset

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, edit=True)
        parent = request.data.get("parent")
        if parent:
            parent_obj = self.get_queryset().filter(pk=parent, site=site).first()
            if parent_obj is None:
                raise ValidationError({"parent": "Dossier parent invalide."})
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        folder = serializer.save(site=site)
        return Response(self.get_serializer(folder).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        _require_edit(self.request.user, serializer.instance.site)
        serializer.save()

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.site)
        instance.delete()


class CMSAssetViewSet(viewsets.ModelViewSet):
    serializer_class = CMSAssetSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    search_fields = ("title", "alt", "description", "file")
    ordering_fields = ("created_at", "title")

    def get_queryset(self):
        queryset = CMSAsset.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site", "folder", "uploaded_by")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        kind = self.request.query_params.get("kind")
        if kind:
            queryset = queryset.filter(kind=kind)
        folder_id = self.request.query_params.get("folder")
        if folder_id:
            queryset = queryset.filter(folder_id=folder_id)
        return queryset

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, edit=True)
        folder_id = request.data.get("folder")
        folder = None
        if folder_id:
            folder = CMSFolder.objects.filter(pk=folder_id, site=site).first()
            if folder is None:
                raise ValidationError({"folder": "Dossier invalide."})
        serializer = self.get_serializer(
            data=request.data, context={**self.get_serializer_context(), "site": site}
        )
        serializer.is_valid(raise_exception=True)
        asset = serializer.save(folder=folder)
        return Response(
            self.get_serializer(asset).data, status=status.HTTP_201_CREATED
        )

    def perform_update(self, serializer):
        _require_edit(self.request.user, serializer.instance.site)
        folder = serializer.validated_data.get("folder")
        if folder and folder.site_id != serializer.instance.site_id:
            raise ValidationError({"folder": "Dossier invalide."})
        serializer.save()

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.site)
        file = instance.file
        instance.delete()
        if file:
            file.delete(save=False)


class _SiteContentMixin:
    model = None

    def get_queryset(self):
        queryset = self.model.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site", "created_by")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        return queryset

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, edit=True)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        obj = serializer.save(site=site, created_by=request.user)
        return Response(
            self.get_serializer(obj).data, status=status.HTTP_201_CREATED
        )

    def perform_update(self, serializer):
        _require_edit(self.request.user, serializer.instance.site)
        serializer.save()
        if serializer.instance.site_id:
            invalidate_site_cache(serializer.instance.site_id)

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.site)
        site_id = instance.site_id
        instance.delete()
        if site_id:
            invalidate_site_cache(site_id)


class CMSBlockViewSet(_SiteContentMixin, viewsets.ModelViewSet):
    serializer_class = CMSBlockSerializer
    permission_classes = [IsAuthenticated]
    model = CMSBlock
    search_fields = ("name", "category")
    ordering_fields = ("category", "name", "created_at")

    def get_queryset(self):
        site_ids = _site_queryset(self.request.user).values_list("id", flat=True)
        return CMSBlock.objects.filter(
            Q(site_id__in=site_ids) | Q(is_system=True)
        ).select_related("site", "created_by", "thumbnail_asset")

    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        block = self.get_object()
        _require_edit(request.user, block.site)
        block.version += 1
        block.save(update_fields=["version", "updated_at"])
        if block.site_id:
            invalidate_site_cache(block.site_id)
        return Response({"status": "synced", "version": block.version})


class CMSTemplateViewSet(_SiteContentMixin, viewsets.ModelViewSet):
    serializer_class = CMSTemplateSerializer
    permission_classes = [IsAuthenticated]
    model = CMSTemplate
    search_fields = ("name",)
    ordering_fields = ("type", "name", "created_at")

    def get_queryset(self):
        site_ids = _site_queryset(self.request.user).values_list("id", flat=True)
        queryset = CMSTemplate.objects.filter(
            Q(site_id__in=site_ids) | Q(is_system=True)
        ).select_related("site", "created_by")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        return queryset


class CMSPageViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    search_fields = ("name", "title", "slug")
    ordering_fields = ("updated_at", "title", "status", "sort_order")

    def get_queryset(self):
        queryset = (
            CMSPage.objects.filter(site__museum_id__in=museum_ids_for(self.request.user))
            .select_related("site", "parent", "author", "updated_by", "cover_asset", "route")
            .prefetch_related("versions")
        )
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        status_value = self.request.query_params.get("status")
        if status_value:
            queryset = queryset.filter(status=status_value)
        return queryset

    def get_serializer_class(self):
        if self.action in {"list", "dashboard"}:
            return CMSPageListSerializer
        return CMSPageSerializer

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, edit=True)
        serializer = self.get_serializer(
            data=request.data, context={**self.get_serializer_context(), "site": site}
        )
        serializer.is_valid(raise_exception=True)
        template_id = request.data.get("template_id")
        template = None
        if template_id:
            template = CMSTemplate.objects.filter(
                Q(site=site) | Q(is_system=True), pk=template_id
            ).first()
            if template is None:
                raise ValidationError({"template_id": "Template introuvable."})
        with transaction.atomic():
            page = serializer.save(author=request.user, updated_by=request.user)
            if template is not None:
                page.project_data = template.project_data
                page.html = template.html
                page.css = template.css
                page.save(update_fields=["project_data", "html", "css", "updated_at"])
            sync_page_route(page)
            sync_block_instances(page)
        return Response(
            CMSPageSerializer(page, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        _require_edit(request.user, instance.site)
        new_status = request.data.get("status")
        if new_status == CMSPage.Status.PUBLISHED and not can_publish_site(
            request.user, instance.site
        ):
            raise PermissionDenied("Droit de publication requis pour ce statut.")
        if new_status in {
            CMSPage.Status.ARCHIVED,
            CMSPage.Status.SCHEDULED,
        } and not can_admin_site(request.user, instance.site):
            raise PermissionDenied("Droits administrateur requis pour changer ce statut.")
        serializer = self.get_serializer(
            instance, data=request.data, partial=partial, context=self.get_serializer_context()
        )
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            page = serializer.save(updated_by=request.user)
            page.version += 1
            page.save(update_fields=["version", "updated_at"])
            sync_page_route(page)
            sync_block_instances(page)
            invalidate_site_cache(page.site_id)
        return Response(
            CMSPageSerializer(page, context=self.get_serializer_context()).data
        )

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.site)
        site_id = instance.site_id
        instance.delete()
        invalidate_site_cache(site_id)

    @action(detail=True, methods=["get"], url_path="preview-token")
    def preview_token(self, request, pk=None):
        page = self.get_object()
        if not can_view_site(request.user, page.site):
            raise PermissionDenied("Accès refusé.")
        token = signing.dumps(
            {"page": str(page.pk), "site": str(page.site_id)},
            salt="cms-preview",
            compress=True,
        )
        url = public_url(
            request,
            page.site,
            f"/preview/{page.pk}/?token={quote(token)}",
        )
        return Response({"token": token, "url": url, "expires_in": 3600})

    @action(detail=True, methods=["post"], url_path="save-as-template")
    def save_as_template(self, request, pk=None):
        page = self.get_object()
        _require_edit(request.user, page.site)
        name = (request.data.get("name") or f"{page.title} — template")[:200]
        template_type = request.data.get("type") or CMSTemplate.Type.PAGE
        valid_types = {choice for choice, _label in CMSTemplate.Type.choices}
        if template_type not in valid_types:
            template_type = CMSTemplate.Type.PAGE
        template = CMSTemplate.objects.create(
            site=page.site,
            name=name,
            type=template_type,
            project_data=page.project_data,
            html=page.html,
            css=page.css,
            created_by=request.user,
        )
        return Response(
            CMSTemplateSerializer(template, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        page = self.get_object()
        _require_edit(request.user, page.site)
        copy = duplicate_page(page, request.user)
        return Response(
            CMSPageSerializer(copy, context=self.get_serializer_context()).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def autosave(self, request, pk=None):
        page = self.get_object()
        _require_edit(request.user, page.site)
        expected = request.data.get("version")
        if expected is not None:
            try:
                expected = int(expected)
            except (TypeError, ValueError):
                raise ValidationError({"version": "Version invalide."})
            if expected != page.version:
                return Response(
                    {
                        "code": "stale_version",
                        "detail": "La page a été modifiée ailleurs.",
                        "version": page.version,
                        "updated_at": page.updated_at,
                    },
                    status=status.HTTP_409_CONFLICT,
                )
        allowed = {"project_data", "html", "css", "name", "title", "slug"}
        for field in allowed:
            if field in request.data:
                setattr(page, field, request.data.get(field))
        page.updated_by = request.user
        page.version += 1
        page.save()
        sync_page_route(page)
        sync_block_instances(page)
        invalidate_site_cache(page.site_id)
        return Response(
            {
                "status": "saved",
                "version": page.version,
                "updated_at": page.updated_at,
            }
        )

    @action(detail=True, methods=["post"])
    def save(self, request, pk=None):
        page = self.get_object()
        _require_edit(request.user, page.site)
        expected = request.data.get("version")
        if expected is not None:
            try:
                expected = int(expected)
            except (TypeError, ValueError):
                raise ValidationError({"version": "Version invalide."})
            if expected != page.version:
                return Response(
                    {
                        "code": "stale_version",
                        "detail": "La page a été modifiée ailleurs.",
                        "version": page.version,
                        "updated_at": page.updated_at,
                    },
                    status=status.HTTP_409_CONFLICT,
                )
        allowed = {
            "project_data",
            "html",
            "css",
            "name",
            "title",
            "slug",
            "meta_title",
            "meta_description",
            "canonical_url",
            "og_title",
            "og_description",
            "og_image",
            "robots_index",
            "robots_follow",
            "structured_data",
            "cover_asset",
            "is_home",
            "sort_order",
        }
        for field in allowed:
            if field in request.data:
                setattr(page, field, request.data.get(field))
        page.updated_by = request.user
        page.version += 1
        with transaction.atomic():
            page.save()
            sync_page_route(page)
            sync_block_instances(page)
            version = create_page_version(
                page, request.user, note=request.data.get("note", "")
            )
            invalidate_site_cache(page.site_id)
        return Response(
            {
                "page": CMSPageSerializer(page, context=self.get_serializer_context()).data,
                "version": CMSPageVersionSerializer(version).data,
            }
        )

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        page = self.get_object()
        _require_publish(request.user, page.site)
        page, version = publish_page(page, request.user)
        return Response(
            {
                "page": CMSPageSerializer(page, context=self.get_serializer_context()).data,
                "version": CMSPageVersionSerializer(version).data,
            }
        )

    @action(detail=True, methods=["post"])
    def unpublish(self, request, pk=None):
        page = self.get_object()
        _require_publish(request.user, page.site)
        page = unpublish_page(page, request.user)
        return Response(
            CMSPageSerializer(page, context=self.get_serializer_context()).data
        )

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        page = self.get_object()
        _require_publish(request.user, page.site)
        page = archive_page(page, request.user)
        return Response(
            CMSPageSerializer(page, context=self.get_serializer_context()).data
        )

    @action(detail=True, methods=["get"])
    def versions(self, request, pk=None):
        page = self.get_object()
        if not can_view_site(request.user, page.site):
            raise PermissionDenied("Accès refusé.")
        data = CMSPageVersionSerializer(
            page.versions.select_related("created_by"), many=True
        ).data
        return Response(data)

    @action(detail=True, methods=["post"], url_path="restore")
    def restore_version(self, request, pk=None):
        page = self.get_object()
        _require_admin(request.user, page.site)
        version_id = request.data.get("version_id")
        if not version_id:
            raise ValidationError({"version_id": "Version requise."})
        version = get_object_or_404(page.versions, pk=version_id)
        page = restore_page_version(page, version, request.user)
        return Response(
            CMSPageSerializer(page, context=self.get_serializer_context()).data
        )


class CMSPageVersionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CMSPageVersionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return CMSPageVersion.objects.filter(
            page__site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("page", "created_by")


class CMSRouteViewSet(viewsets.ModelViewSet):
    serializer_class = CMSRouteSerializer
    permission_classes = [IsAuthenticated]
    search_fields = ("path",)
    ordering_fields = ("path",)

    def get_queryset(self):
        queryset = CMSRoute.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site", "page")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        return queryset

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, admin=True)
        path = request.data.get("path")
        if not path:
            raise ValidationError({"path": "Route requise."})
        try:
            normalized_path = validate_public_route(path)
        except ValueError as exc:
            raise ValidationError({"path": str(exc)}) from exc
        if CMSRoute.objects.filter(site=site, path=normalized_path).exists():
            raise ValidationError({"path": "Cette route est déjà utilisée."})
        serializer = self.get_serializer(data=request.data)
        page_id = request.data.get("page")
        if page_id and not CMSPage.objects.filter(pk=page_id, site=site).exists():
            raise ValidationError({"page": "La page doit appartenir au même site."})
        serializer.is_valid(raise_exception=True)
        route = serializer.save(site=site)
        invalidate_site_cache(site.id)
        return Response(self.get_serializer(route).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        _require_admin(self.request.user, serializer.instance.site)
        path = self.request.data.get("path")
        if path:
            try:
                normalized_path = validate_public_route(path)
            except ValueError as exc:
                raise ValidationError({"path": str(exc)}) from exc
            duplicate = CMSRoute.objects.filter(
                site=serializer.instance.site, path=normalized_path
            ).exclude(pk=serializer.instance.pk)
            if duplicate.exists():
                raise ValidationError({"path": "Cette route est déjà utilisée."})
        serializer.save()
        invalidate_site_cache(serializer.instance.site_id)

    def perform_destroy(self, instance):
        _require_admin(self.request.user, instance.site)
        site_id = instance.site_id
        instance.delete()
        invalidate_site_cache(site_id)


class CMSRedirectViewSet(viewsets.ModelViewSet):
    serializer_class = CMSRedirectSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return CMSRedirect.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site")

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, admin=True)
        try:
            from_path = validate_public_route(request.data.get("from_path", ""))
        except ValueError as exc:
            raise ValidationError({"from_path": str(exc)}) from exc
        if CMSRedirect.objects.filter(site=site, from_path=from_path).exists():
            raise ValidationError({"from_path": "Cette redirection existe déjà."})
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        redirect = serializer.save(site=site, created_by=request.user)
        invalidate_site_cache(site.id)
        return Response(
            self.get_serializer(redirect).data, status=status.HTTP_201_CREATED
        )

    def perform_update(self, serializer):
        _require_admin(self.request.user, serializer.instance.site)
        serializer.save()
        invalidate_site_cache(serializer.instance.site_id)

    def perform_destroy(self, instance):
        _require_admin(self.request.user, instance.site)
        site_id = instance.site_id
        instance.delete()
        invalidate_site_cache(site_id)


class CMSMenuViewSet(viewsets.ModelViewSet):
    serializer_class = CMSMenuSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CMSMenu.objects.filter(
            site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("site").prefetch_related("items")
        site_id = self.request.query_params.get("site")
        if site_id:
            queryset = queryset.filter(site_id=site_id)
        return queryset

    def create(self, request, *args, **kwargs):
        site = _resolve_site(request, edit=True)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        menu = serializer.save(site=site)
        invalidate_site_cache(site.id)
        return Response(self.get_serializer(menu).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        _require_edit(self.request.user, serializer.instance.site)
        serializer.save()
        invalidate_site_cache(serializer.instance.site_id)

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.site)
        site_id = instance.site_id
        instance.delete()
        invalidate_site_cache(site_id)


class CMSMenuItemViewSet(viewsets.ModelViewSet):
    serializer_class = CMSMenuItemSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CMSMenuItem.objects.filter(
            menu__site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("menu", "page", "route", "parent")
        menu_id = self.request.query_params.get("menu")
        if menu_id:
            queryset = queryset.filter(menu_id=menu_id)
        return queryset

    def create(self, request, *args, **kwargs):
        menu_id = request.data.get("menu")
        menu = CMSMenu.objects.filter(
            pk=menu_id, site__museum_id__in=museum_ids_for(request.user)
        ).first()
        if menu is None:
            raise ValidationError({"menu": "Menu introuvable."})
        _require_edit(request.user, menu.site)
        parent_id = request.data.get("parent")
        if parent_id and not CMSMenuItem.objects.filter(
            pk=parent_id, menu=menu
        ).exists():
            raise ValidationError({"parent": "Élément parent invalide."})
        page_id = request.data.get("page")
        route_id = request.data.get("route")
        if page_id and not CMSPage.objects.filter(pk=page_id, site=menu.site).exists():
            raise ValidationError({"page": "La page doit appartenir au même site."})
        if route_id and not CMSRoute.objects.filter(pk=route_id, site=menu.site).exists():
            raise ValidationError({"route": "La route doit appartenir au même site."})
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        item = serializer.save()
        invalidate_site_cache(menu.site_id)
        return Response(self.get_serializer(item).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        _require_edit(self.request.user, serializer.instance.menu.site)
        serializer.save()
        invalidate_site_cache(serializer.instance.menu.site_id)

    def perform_destroy(self, instance):
        _require_edit(self.request.user, instance.menu.site)
        site_id = instance.menu.site_id
        instance.delete()
        invalidate_site_cache(site_id)

    @action(detail=False, methods=["post"])
    def reorder(self, request):
        menu_id = request.data.get("menu")
        menu = CMSMenu.objects.filter(
            pk=menu_id, site__museum_id__in=museum_ids_for(request.user)
        ).first()
        if menu is None:
            raise ValidationError({"menu": "Menu introuvable."})
        _require_edit(request.user, menu.site)
        ids = request.data.get("ids") or []
        for index, item_id in enumerate(ids):
            CMSMenuItem.objects.filter(pk=item_id, menu=menu).update(sort_order=index)
        invalidate_site_cache(menu.site_id)
        return Response({"status": "reordered"})


class CMSPublicationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CMSPublicationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return CMSPublication.objects.filter(
            page__site__museum_id__in=museum_ids_for(self.request.user)
        ).select_related("page", "published_by", "version")
