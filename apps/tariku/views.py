import time

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .invitations import (
    InvitationError,
    accept_invitation,
    create_invitation,
    preview_invitation,
    resend_invitation,
    revoke_invitation,
)
from .models import (
    Artwork,
    ArtworkMedia,
    ArtworkVisit,
    Building,
    Collection,
    Floor,
    Museum,
    MuseumInvitation,
    MuseumMember,
    MuseumRolePermission,
    MuseumSettings,
)
from .permissions import (
    ALL_PERMISSIONS,
    PERMISSION_GROUPS,
    ROLE_PERMISSIONS,
    can_assign_role,
    can_manage_member,
    can_manage_role_permissions,
    has_permission,
    require_museum_permission,
    role_summary,
)
from .serializers import (
    ArtworkMediaSerializer,
    ArtworkSerializer,
    BuildingSerializer,
    CollectionSerializer,
    FloorSerializer,
    InvitationAcceptSerializer,
    MuseumInvitationCreateSerializer,
    MuseumInvitationSerializer,
    MuseumMemberRoleUpdateSerializer,
    MuseumMemberSerializer,
    MuseumRolePermissionsUpdateSerializer,
    MuseumSerializer,
)


def museum_ids_for(user):
    if not user or not user.is_authenticated:
        return []
    return MuseumMember.objects.filter(
        user=user, is_active=True, museum__status=Museum.Status.ACTIVE
    ).values_list("museum_id", flat=True)


def _request_ip_hash(request):
    import hashlib

    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    ip = forwarded.split(",")[0].strip() if forwarded else request.META.get("REMOTE_ADDR", "")
    return hashlib.sha256(ip.encode("utf-8")).hexdigest() if ip else ""


def _clip(value, length):
    return str(value or "")[:length]


def _record_artwork_event(
    artwork,
    request,
    *,
    event,
    source="public",
    session_key="",
    visual_score=None,
    match_type="",
    provider="",
    model_version="",
    duration_ms=None,
    metadata=None,
):
    valid_events = {choice for choice, _label in ArtworkVisit.Event.choices}
    event = event if event in valid_events else ArtworkVisit.Event.VIEW
    session_key = session_key or request.data.get("session_key") or request.headers.get(
        "X-Session-Key", ""
    )
    try:
        score = float(visual_score) if visual_score is not None else None
        if score is not None:
            score = max(0.0, min(1.0, score))
    except (TypeError, ValueError):
        score = None
    try:
        duration = int(duration_ms) if duration_ms is not None else None
        if duration is not None:
            duration = max(0, duration)
    except (TypeError, ValueError):
        duration = None
    match_type = match_type if match_type in {"exact", "similar"} else ""
    payload = metadata if isinstance(metadata, dict) else {}
    return ArtworkVisit.objects.create(
        artwork=artwork,
        event=event,
        session_key=_clip(session_key, 64),
        ip_hash=_request_ip_hash(request),
        source=_clip(source, 40),
        visual_score=score,
        match_type=match_type,
        provider=_clip(provider, 32),
        model_version=_clip(model_version, 80),
        duration_ms=duration,
        user_agent=_clip(request.META.get("HTTP_USER_AGENT", ""), 300),
        referrer=_clip(
            request.data.get("referrer") or request.META.get("HTTP_REFERER", ""),
            500,
        ),
        metadata=payload,
    )


class MuseumViewSet(viewsets.ModelViewSet):
    serializer_class = MuseumSerializer
    permission_classes = [IsAuthenticated]
    search_fields = ("display_name", "legal_name", "city", "country", "description")
    ordering_fields = ("display_name", "created_at")

    def get_queryset(self):
        return (
            Museum.objects.filter(id__in=museum_ids_for(self.request.user))
            .prefetch_related("members")
            .distinct()
        )

    @transaction.atomic
    def perform_create(self, serializer):
        museum = serializer.save(owner=self.request.user)
        MuseumMember.objects.create(
            museum=museum,
            user=self.request.user,
            role=MuseumMember.Role.OWNER,
        )
        MuseumSettings.objects.get_or_create(museum=museum)
        building = Building.objects.create(museum=museum, name="Bâtiment principal")
        Floor.objects.create(building=building, name="Rez-de-chaussée", level=0)

    def perform_update(self, serializer):
        if not has_permission(self.request.user, serializer.instance, "museum.update"):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("Vous n'avez pas le droit de modifier ce musée.")
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        museum = self.get_object()
        if not has_permission(request.user, museum, "museum.delete"):
            from rest_framework.exceptions import PermissionDenied

            raise PermissionDenied("Seul le propriétaire peut supprimer ce musée.")
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["get"])
    def overview(self, request, pk=None):
        museum = self.get_object()
        return Response(
            {
                "museum": MuseumSerializer(museum, context={"request": request}).data,
                "counts": {
                    "buildings": museum.buildings.count(),
                    "floors": Floor.objects.filter(building__museum=museum).count(),
                },
                "next_steps": [
                    {
                        "key": "collections",
                        "label": "Créer une collection",
                        "description": "Organisez les futures œuvres du musée.",
                        "done": False,
                    },
                    {
                        "key": "artworks",
                        "label": "Ajouter une œuvre",
                        "description": "Renseignez sa fiche et ses contenus.",
                        "done": False,
                    },
                    {
                        "key": "team",
                        "label": "Inviter l'équipe",
                        "description": "Ajoutez les personnes qui publieront le catalogue.",
                        "done": museum.members.count() > 1,
                    },
                ],
            }
        )

    @action(detail=True, methods=["get"], url_path="members")
    def members(self, request, pk=None):
        museum = self.get_object()
        require_museum_permission(request.user, museum, "members.view")
        members = museum.members.select_related("user").order_by(
            "created_at"
        )
        return Response(MuseumMemberSerializer(members, many=True).data)

    @action(detail=True, methods=["get", "post"], url_path="invitations")
    def invitations(self, request, pk=None):
        museum = self.get_object()
        require_museum_permission(request.user, museum, "members.invite")

        if request.method == "GET":
            invitations = museum.invitations.select_related("invited_by").order_by(
                "-created_at"
            )
            return Response(MuseumInvitationSerializer(invitations, many=True).data)

        serializer = MuseumInvitationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        role = serializer.validated_data["role"]
        caller_role = request.user.museum_role(museum)
        if not can_assign_role(caller_role, role):
            return Response(
                {"detail": "Vous ne pouvez pas attribuer ce rôle."},
                status=status.HTTP_403_FORBIDDEN,
            )
        try:
            invitation, token, sent = create_invitation(
                museum=museum,
                email=serializer.validated_data["email"],
                role=role,
                invited_by=request.user,
            )
        except InvitationError as exc:
            return Response(
                {"code": exc.code, "detail": exc.detail},
                status=exc.status,
            )
        data = MuseumInvitationSerializer(invitation).data
        data["email_sent"] = sent
        if getattr(settings, "TARIKU_INVITATION_DEBUG_RETURN_TOKEN", False):
            from .invitations import invitation_url

            data["accept_url"] = invitation_url(token)
        return Response(data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["post"],
        url_path=r"invitations/(?P<invitation_id>[^/.]+)/resend",
    )
    def resend_invitation(self, request, pk=None, invitation_id=None):
        museum = self.get_object()
        require_museum_permission(request.user, museum, "members.invite")
        invitation = get_object_or_404(
            MuseumInvitation, museum=museum, pk=invitation_id
        )
        try:
            invitation, token, sent = resend_invitation(invitation)
        except InvitationError as exc:
            return Response(
                {"code": exc.code, "detail": exc.detail}, status=exc.status
            )
        data = MuseumInvitationSerializer(invitation).data
        data["email_sent"] = sent
        if getattr(settings, "TARIKU_INVITATION_DEBUG_RETURN_TOKEN", False):
            from .invitations import invitation_url

            data["accept_url"] = invitation_url(token)
        return Response(data)

    @action(
        detail=True,
        methods=["post"],
        url_path=r"invitations/(?P<invitation_id>[^/.]+)/revoke",
    )
    def revoke_invitation(self, request, pk=None, invitation_id=None):
        museum = self.get_object()
        require_museum_permission(request.user, museum, "members.remove")
        invitation = get_object_or_404(
            MuseumInvitation, museum=museum, pk=invitation_id
        )
        try:
            invitation = revoke_invitation(invitation)
        except InvitationError as exc:
            return Response(
                {"code": exc.code, "detail": exc.detail}, status=exc.status
            )
        return Response(MuseumInvitationSerializer(invitation).data)

    @action(
        detail=True,
        methods=["patch", "delete"],
        url_path=r"members/(?P<member_id>[^/.]+)",
    )
    def member_detail(self, request, pk=None, member_id=None):
        museum = self.get_object()
        member = get_object_or_404(MuseumMember, museum=museum, pk=member_id)
        caller_role = request.user.museum_role(museum)
        is_owner = member.user_id == museum.owner_id

        if is_owner:
            return Response(
                {"detail": "Le propriétaire du musée est protégé."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if member.user_id == request.user.id:
            return Response(
                {"detail": "Vous ne pouvez pas modifier votre propre accès."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if request.method == "PATCH":
            require_museum_permission(request.user, museum, "members.manage_roles")
            serializer = MuseumMemberRoleUpdateSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            target_role = serializer.validated_data["role"]
            if not can_manage_member(
                caller_role, member.role, is_owner=is_owner
            ) or not can_assign_role(caller_role, target_role):
                return Response(
                    {"detail": "Vous ne pouvez pas attribuer ce rôle."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            member.role = target_role
            member.save(update_fields=["role", "updated_at"])
            return Response(MuseumMemberSerializer(member).data)

        require_museum_permission(request.user, museum, "members.remove")
        if not can_manage_member(caller_role, member.role, is_owner=is_owner):
            return Response(
                {"detail": "Vous ne pouvez pas retirer ce membre."},
                status=status.HTTP_403_FORBIDDEN,
            )
        member.is_active = False
        member.save(update_fields=["is_active", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"], url_path="roles")
    def roles(self, request, pk=None):
        museum = self.get_object()
        require_museum_permission(request.user, museum, "members.view")
        return Response(
            {
                "roles": [
                    role_summary(museum, role)
                    for role in MuseumMember.Role.values
                ],
                "permission_groups": PERMISSION_GROUPS,
                "can_manage": can_manage_role_permissions(request.user, museum),
            }
        )

    @action(
        detail=True,
        methods=["put"],
        url_path=r"roles/(?P<role>[^/.]+)/permissions",
    )
    def update_role_permissions(self, request, pk=None, role=None):
        museum = self.get_object()
        if not can_manage_role_permissions(request.user, museum):
            return Response(
                {"detail": "Seul le propriétaire peut personnaliser les rôles."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if role == MuseumMember.Role.OWNER or role not in MuseumMember.Role.values:
            return Response(
                {"detail": "Ce rôle ne peut pas être personnalisé."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = MuseumRolePermissionsUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        desired = set(serializer.validated_data["permissions"])
        defaults = set(ROLE_PERMISSIONS.get(role, set()))
        with transaction.atomic():
            for code in ALL_PERMISSIONS:
                if code in desired and code not in defaults:
                    MuseumRolePermission.objects.update_or_create(
                        museum=museum,
                        role=role,
                        code=code,
                        defaults={"allowed": True, "updated_by": request.user},
                    )
                elif code not in desired and code in defaults:
                    MuseumRolePermission.objects.update_or_create(
                        museum=museum,
                        role=role,
                        code=code,
                        defaults={"allowed": False, "updated_by": request.user},
                    )
                else:
                    MuseumRolePermission.objects.filter(
                        museum=museum, role=role, code=code
                    ).delete()
        return Response(role_summary(museum, role))


class BuildingViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = BuildingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Building.objects.filter(
            museum_id__in=museum_ids_for(self.request.user)
        ).prefetch_related("floors")


class FloorViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = FloorSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Floor.objects.filter(
            building__museum_id__in=museum_ids_for(self.request.user)
        )


class HealthView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "ok", "service": "tariku-api"})


def _museum_from_request(request, *, required=True, permission="museum.view"):
    museum_id = request.data.get("museum_id") or request.query_params.get("museum")
    museum = Museum.objects.filter(pk=museum_id).first() if museum_id else None
    if museum is None and required:
        from rest_framework.exceptions import ValidationError

        raise ValidationError({"museum_id": "Musée requis."})
    if museum is not None and not has_permission(request.user, museum, permission):
        from rest_framework.exceptions import PermissionDenied

        raise PermissionDenied("Vous n'avez pas le droit requis sur ce musée.")
    return museum


class CollectionViewSet(viewsets.ModelViewSet):
    serializer_class = CollectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = Collection.objects.filter(museum_id__in=museum_ids_for(self.request.user))
        museum_id = self.request.query_params.get("museum")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        return queryset.select_related("museum")

    def perform_create(self, serializer):
        museum = _museum_from_request(self.request, permission="collections.create")
        serializer.save(museum=museum)

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, "collections.update"
        )
        serializer.save()

    def perform_destroy(self, instance):
        require_museum_permission(self.request.user, instance.museum, "collections.delete")
        instance.delete()


class ArtworkViewSet(viewsets.ModelViewSet):
    serializer_class = ArtworkSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [FormParser, MultiPartParser, JSONParser]

    def get_queryset(self):
        queryset = Artwork.objects.filter(museum_id__in=museum_ids_for(self.request.user))
        museum_id = self.request.query_params.get("museum")
        collection_id = self.request.query_params.get("collection")
        status_value = self.request.query_params.get("status")
        search = self.request.query_params.get("search")
        if museum_id:
            queryset = queryset.filter(museum_id=museum_id)
        if collection_id:
            queryset = queryset.filter(collection_id=collection_id)
        if status_value:
            queryset = queryset.filter(status=status_value)
        if search:
            from django.db.models import Q

            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(inventory_number__icontains=search)
                | Q(creator__icontains=search)
                | Q(description__icontains=search)
            )
        return queryset.select_related("collection").prefetch_related("media")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action in {"create", "update", "partial_update"}:
            if self.action == "create":
                context["museum"] = _museum_from_request(
                    self.request, permission="objects.create"
                )
            else:
                context["museum"] = self.get_object().museum
        return context

    def perform_create(self, serializer):
        museum = serializer.context["museum"]
        require_museum_permission(self.request.user, museum, "objects.create")
        serializer.save(museum=museum, created_by=self.request.user)

    def perform_update(self, serializer):
        require_museum_permission(
            self.request.user, serializer.instance.museum, "objects.update"
        )
        previous_status = serializer.instance.status
        artwork = serializer.save()
        if previous_status != artwork.status and artwork.status == Artwork.Status.PUBLISHED:
            from .vision import index_media

            for item in artwork.media.filter(
                kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA]
            ):
                index_media(item)

    def perform_destroy(self, instance):
        require_museum_permission(self.request.user, instance.museum, "objects.delete")
        instance.delete()

    @action(
        detail=True,
        methods=["get", "post"],
        url_path="media",
        parser_classes=[MultiPartParser, FormParser, JSONParser],
    )
    def media_files(self, request, pk=None):
        artwork = self.get_object()
        if request.method == "GET":
            items = artwork.media.all()
            return Response(
                ArtworkMediaSerializer(items, many=True, context={"request": request}).data
            )
        require_museum_permission(request.user, artwork.museum, "objects.update")
        upload = request.FILES.get("file") or request.FILES.get("image")
        if upload is None:
            from rest_framework.exceptions import ValidationError

            raise ValidationError({"file": "Ajoutez un fichier."})
        kind = _detect_media_kind(upload, request.data.get("kind"))
        if kind is None:
            from rest_framework.exceptions import ValidationError

            raise ValidationError(
                {"file": "Format non pris en charge. Utilisez une image, audio, vidéo, document ou modèle 3D."}
            )
        serializer = ArtworkMediaSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        make_cover = bool(
            request.data.get("is_cover") in (True, "true", "True", "1", 1)
        ) and kind in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}
        if make_cover or (
            kind in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}
            and not artwork.media.filter(
                kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA]
            ).exists()
        ):
            artwork.media.update(is_cover=False)
            make_cover = True
        item = serializer.save(
            artwork=artwork,
            kind=kind,
            file=upload,
            mime=getattr(upload, "content_type", "") or "",
            size=getattr(upload, "size", 0) or 0,
            is_cover=make_cover,
        )
        return Response(
            ArtworkMediaSerializer(item, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["patch", "delete"],
        url_path=r"media/(?P<media_id>[0-9a-f-]{36})",
        parser_classes=[MultiPartParser, FormParser, JSONParser],
    )
    def media_detail(self, request, pk=None, media_id=None):
        from django.shortcuts import get_object_or_404

        artwork = self.get_object()
        item = get_object_or_404(artwork.media, pk=media_id)
        require_museum_permission(request.user, artwork.museum, "objects.update")
        if request.method == "DELETE":
            was_cover = item.is_cover
            item.delete()
            if was_cover:
                next_media = artwork.media.filter(
                    kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA]
                ).first()
                if next_media:
                    next_media.is_cover = True
                    next_media.save(update_fields=["is_cover", "updated_at"])
            return Response(status=status.HTTP_204_NO_CONTENT)
        serializer = ArtworkMediaSerializer(
            item, data=request.data, partial=True, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        make_cover = request.data.get("is_cover") in (True, "true", "True", "1", 1)
        if make_cover:
            if item.kind not in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}:
                from rest_framework.exceptions import ValidationError

                raise ValidationError(
                    {"is_cover": "Seule une image peut être utilisée comme couverture."}
                )
            artwork.media.exclude(pk=item.pk).update(is_cover=False)
        item = serializer.save(is_cover=make_cover if "is_cover" in request.data else item.is_cover)
        return Response(
            ArtworkMediaSerializer(item, context={"request": request}).data
        )

    @action(detail=True, methods=["post"], url_path="index-visual")
    def index_visual(self, request, pk=None):
        artwork = self.get_object()
        require_museum_permission(request.user, artwork.museum, "objects.update")
        from .vision import index_media

        media_items = artwork.media.filter(
            kind__in=[ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA]
        )
        indexed = 0
        failed = 0
        for item in media_items:
            if index_media(item, force=True):
                indexed += 1
            else:
                failed += 1
        return Response(
            {
                "indexed": indexed,
                "failed": failed,
                "media": ArtworkMediaSerializer(
                    artwork.media.all(), many=True, context={"request": request}
                ).data,
            }
        )

    @action(detail=True, methods=["post"], url_path="media/reorder")
    def reorder_media(self, request, pk=None):
        from rest_framework.exceptions import ValidationError

        artwork = self.get_object()
        require_museum_permission(request.user, artwork.museum, "objects.update")
        ids = request.data.get("media_ids") or []
        if not isinstance(ids, list) or not ids:
            raise ValidationError({"media_ids": "Une liste ordonnée est requise."})
        items = {str(item.id): item for item in artwork.media.filter(pk__in=ids)}
        if len(items) != len(set(map(str, ids))):
            raise ValidationError({"media_ids": "Un média est introuvable."})
        with transaction.atomic():
            for index, media_id in enumerate(ids):
                item = items[str(media_id)]
                item.sort_order = index
                item.save(update_fields=["sort_order", "updated_at"])
        ordered_media = ArtworkMedia.objects.filter(artwork=artwork).order_by(
            "sort_order", "created_at"
        )
        return Response(
            ArtworkMediaSerializer(
                ordered_media, many=True, context={"request": request}
            ).data
        )

    @action(detail=True, methods=["get"])
    def analytics(self, request, pk=None):
        from datetime import timedelta

        from django.db.models import Avg, Count, Max
        from django.db.models.functions import TruncDate
        from django.utils import timezone

        artwork = self.get_object()
        require_museum_permission(request.user, artwork.museum, "analytics.view")

        events = artwork.visits.all()
        now = timezone.now()
        since_30 = now - timedelta(days=30)
        since_14 = now - timedelta(days=13)

        total_views = events.filter(event=ArtworkVisit.Event.VIEW).count()
        total_scans = events.filter(event=ArtworkVisit.Event.SCAN).count()
        total_media_opens = events.filter(event=ArtworkVisit.Event.MEDIA).count()
        unique_sessions = (
            events.exclude(session_key="").values("session_key").distinct().count()
        )
        unique_ips = events.exclude(ip_hash="").values("ip_hash").distinct().count()
        unique_visitors = unique_sessions or unique_ips
        view_events = events.filter(event=ArtworkVisit.Event.VIEW)
        unique_view_sessions = (
            view_events.exclude(session_key="").values("session_key").distinct().count()
        )
        unique_view_ips = (
            view_events.exclude(ip_hash="").values("ip_hash").distinct().count()
        )
        unique_views = unique_view_sessions or unique_view_ips

        views_30d = events.filter(
            event=ArtworkVisit.Event.VIEW, created_at__gte=since_30
        ).count()
        scans_30d = events.filter(
            event=ArtworkVisit.Event.SCAN, created_at__gte=since_30
        ).count()
        media_30d = events.filter(
            event=ArtworkVisit.Event.MEDIA, created_at__gte=since_30
        ).count()

        avg_score = events.filter(
            event=ArtworkVisit.Event.SCAN, visual_score__isnull=False
        ).aggregate(value=Avg("visual_score"))["value"]
        average_confidence = round(float(avg_score or 0) * 100, 1)
        scan_timing = events.filter(
            event=ArtworkVisit.Event.SCAN, duration_ms__isnull=False
        ).aggregate(average=Avg("duration_ms"), maximum=Max("duration_ms"))
        average_scan_ms = round(float(scan_timing["average"] or 0))
        max_scan_ms = int(scan_timing["maximum"] or 0)
        exact_scans = events.filter(
            event=ArtworkVisit.Event.SCAN, match_type="exact"
        ).count()
        exact_rate = round(exact_scans / total_scans * 100, 1) if total_scans else 0.0
        scan_to_view_rate = (
            round(min(100.0, total_views / total_scans * 100), 1) if total_scans else 0.0
        )

        def daily_map(event_name):
            rows = (
                events.filter(
                    event=event_name,
                    created_at__gte=since_14,
                )
                .annotate(day=TruncDate("created_at"))
                .values("day")
                .annotate(count=Count("id"))
                .order_by("day")
            )
            return {row["day"].isoformat(): row["count"] for row in rows}

        views_by_day = daily_map(ArtworkVisit.Event.VIEW)
        scans_by_day = daily_map(ArtworkVisit.Event.SCAN)
        media_by_day = daily_map(ArtworkVisit.Event.MEDIA)
        local_now = timezone.localtime(now)
        by_day = []
        for offset in range(13, -1, -1):
            day = (local_now - timedelta(days=offset)).date().isoformat()
            views = views_by_day.get(day, 0)
            scans = scans_by_day.get(day, 0)
            by_day.append(
                {
                    "date": day,
                    "count": views + scans,
                    "views": views,
                    "scans": scans,
                    "media": media_by_day.get(day, 0),
                }
            )

        sources = list(
            events.values("source").annotate(count=Count("id")).order_by("-count")
        )
        recent_rows = events.order_by("-created_at").values(
            "event",
            "source",
            "visual_score",
            "match_type",
            "created_at",
            "metadata",
        )[:12]
        recent_events = [
            {
                "event": row["event"],
                "source": row["source"],
                "visual_score": row["visual_score"],
                "match_type": row["match_type"],
                "created_at": row["created_at"].isoformat(),
                "metadata": row["metadata"] or {},
            }
            for row in recent_rows
        ]
        last_event_at = (
            events.order_by("-created_at").values_list("created_at", flat=True).first()
        )

        return Response(
            {
                "total_views": total_views,
                "total_scans": total_scans,
                "total_media_opens": total_media_opens,
                "unique_views": unique_views,
                "unique_visitors": unique_visitors,
                "views_30d": views_30d,
                "scans_30d": scans_30d,
                "media_30d": media_30d,
                "average_per_day": round((views_30d + scans_30d) / 30, 1),
                "average_confidence": average_confidence,
                "average_scan_ms": average_scan_ms,
                "max_scan_ms": max_scan_ms,
                "exact_rate": exact_rate,
                "scan_to_view_rate": scan_to_view_rate,
                "by_day": by_day,
                "sources": sources,
                "recent_events": recent_events,
                "last_event_at": last_event_at.isoformat() if last_event_at else None,
            }
        )


def _detect_media_kind(upload, requested_kind=None):
    import os

    allowed = {choice for choice, _label in ArtworkMedia.Kind.choices}
    if requested_kind in allowed:
        if requested_kind in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}:
            if (getattr(upload, "content_type", "") or "").startswith("image/"):
                return requested_kind
        elif requested_kind == ArtworkMedia.Kind.MODEL3D:
            if os.path.splitext(upload.name)[1].lower() in {".glb", ".gltf", ".usdz", ".obj"}:
                return requested_kind
        elif requested_kind == ArtworkMedia.Kind.DOCUMENT:
            return requested_kind
    content_type = getattr(upload, "content_type", "") or ""
    ext = os.path.splitext(upload.name or "")[1].lower()
    if content_type.startswith("image/"):
        return ArtworkMedia.Kind.IMAGE
    if content_type.startswith("audio/"):
        return ArtworkMedia.Kind.AUDIO
    if content_type.startswith("video/"):
        return ArtworkMedia.Kind.VIDEO
    if ext in {".glb", ".gltf", ".usdz", ".obj"}:
        return ArtworkMedia.Kind.MODEL3D
    if ext in {".pdf", ".doc", ".docx", ".txt", ".csv", ".xlsx", ".zip"}:
        return ArtworkMedia.Kind.DOCUMENT
    return None


class PublicArtworkView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, museum_slug, artwork_slug):
        from django.shortcuts import get_object_or_404

        museum = get_object_or_404(Museum, slug=museum_slug, status=Museum.Status.ACTIVE)
        artwork = get_object_or_404(
            Artwork,
            museum=museum,
            slug=artwork_slug,
            status=Artwork.Status.PUBLISHED,
        )
        serializer = ArtworkSerializer(artwork, context={"request": request, "museum": museum})
        return Response(serializer.data)


class PublicArtworkViewEventView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, museum_slug, artwork_slug):
        from django.shortcuts import get_object_or_404
        from rest_framework.exceptions import ValidationError

        museum = get_object_or_404(Museum, slug=museum_slug, status=Museum.Status.ACTIVE)
        artwork = get_object_or_404(
            Artwork,
            museum=museum,
            slug=artwork_slug,
            status=Artwork.Status.PUBLISHED,
        )
        event_name = request.data.get("event") or ArtworkVisit.Event.VIEW
        if event_name not in {
            ArtworkVisit.Event.VIEW,
            ArtworkVisit.Event.MEDIA,
        }:
            raise ValidationError({"event": "Événement public non autorisé."})
        event = _record_artwork_event(
            artwork,
            request,
            event=event_name,
            source=request.data.get("source") or "public",
            session_key=request.data.get("session_key") or "",
            visual_score=request.data.get("visual_score"),
            match_type=request.data.get("match_type") or "",
            provider=request.data.get("provider") or "",
            model_version=request.data.get("model_version") or "",
            duration_ms=request.data.get("duration_ms"),
            metadata=request.data.get("metadata"),
        )
        return Response(
            {"status": "recorded", "event": event.event},
            status=status.HTTP_202_ACCEPTED,
        )



class PublicArtworkVisualSearchView(APIView):
    permission_classes = [AllowAny]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        from django.conf import settings
        from rest_framework.exceptions import ValidationError
        from django.shortcuts import get_object_or_404

        from .vision import VisionUnavailable, search_visual

        slug = request.data.get("museum_slug") or request.data.get("museum")
        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        upload = request.FILES.get("image") or request.FILES.get("file")
        if upload is None:
            raise ValidationError({"image": "Ajoutez une image."})
        if not (getattr(upload, "content_type", "") or "").startswith("image/"):
            raise ValidationError({"image": "Choisissez un fichier image."})
        if upload.size > getattr(settings, "TARIKU_VISUAL_MAX_BYTES", 20 * 1024 * 1024):
            raise ValidationError({"image": "Image trop volumineuse."})
        try:
            limit = int(request.data.get("limit") or 24)
        except (TypeError, ValueError):
            limit = 24
        limit = max(1, min(limit, 48))
        collection_id = request.data.get("collection") or request.data.get("collection_id")
        started = time.monotonic()
        raw = upload.read()
        if not getattr(settings, "TARIKU_VISION_URL", ""):
            # Aucun service visuel local n'est configuré : on ne devine pas au
            # hasard avec un descripteur couleur. L'utilisateur voit simplement
            # « œuvre non reconnue ».
            return Response(
                {
                    "count": 0,
                    "exact": False,
                    "results": [],
                    "took_ms": int((time.monotonic() - started) * 1000),
                    "provider": "unconfigured",
                    "model_version": "",
                    "threshold": getattr(settings, "TARIKU_VISUAL_MIN_SCORE", 0.82),
                }
            )
        try:
            payload = search_visual(
                museum,
                raw,
                getattr(upload, "content_type", "") or "image/jpeg",
                collection_id=collection_id,
                limit=limit,
            )
        except VisionUnavailable as exc:
            return Response(
                {"error": {"code": "vision_unavailable", "message": str(exc)}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        results = []
        for item in payload["results"]:
            media = item["media"]
            results.append(
                {
                    "artwork": ArtworkSerializer(
                        item["artwork"], context={"request": request, "museum": museum}
                    ).data,
                    "visual_score": item["score"],
                    "match_type": item["match_type"],
                    "reference_image_url": (
                        request.build_absolute_uri(media.file.url) if media.file else None
                    ),
                }
            )
        if request.data.get("source") == "ar" and payload["results"]:
            top = payload["results"][0]
            try:
                _record_artwork_event(
                    top["artwork"],
                    request,
                    event=ArtworkVisit.Event.SCAN,
                    source="ar",
                    session_key=request.data.get("session_key") or "",
                    visual_score=top["score"],
                    match_type=top["match_type"],
                    provider=payload["provider"],
                    model_version=payload["model_version"],
                    duration_ms=int((time.monotonic() - started) * 1000),
                    metadata={
                        "result_count": len(results),
                        "threshold": payload["threshold"],
                    },
                )
            except Exception:  # noqa: BLE001 - le scan ne doit pas échouer pour l'analytics
                pass
        return Response(
            {
                "count": len(results),
                "exact": payload["exact"],
                "ambiguous": payload.get("ambiguous", False),
                "candidate_count": payload.get("candidate_count", 0),
                "results": results,
                "took_ms": int((time.monotonic() - started) * 1000),
                "provider": payload["provider"],
                "model_version": payload["model_version"],
                "threshold": payload["threshold"],
            }
        )



class PublicMuseumInfoView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        from django.shortcuts import get_object_or_404

        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        return Response(
            {
                "id": str(museum.id),
                "name": museum.display_name,
                "slug": museum.slug,
                "short_description": museum.short_description,
                "description": museum.description,
                "city": museum.city,
                "country": museum.country,
                "logo_url": request.build_absolute_uri(museum.logo.url) if museum.logo else None,
                "banner_url": request.build_absolute_uri(museum.banner.url) if museum.banner else None,
                "default_language": museum.default_language,
            }
        )


class PublicMuseumArtworksView(APIView):
    """Œuvres publiées d'un musée, pour la galerie immersive Three.js."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        from django.shortcuts import get_object_or_404

        museum = get_object_or_404(Museum, slug=slug, status=Museum.Status.ACTIVE)
        try:
            limit = int(request.query_params.get("limit") or 24)
        except (TypeError, ValueError):
            limit = 24
        limit = max(1, min(limit, 48))
        artworks = (
            Artwork.objects.filter(
                museum=museum, status=Artwork.Status.PUBLISHED
            )
            .select_related("collection")
            .prefetch_related("media")
            .order_by("-is_featured", "-created_at")[:limit]
        )
        return Response(
            ArtworkSerializer(
                artworks,
                many=True,
                context={"request": request, "museum": museum},
            ).data
        )


class PublicInvitationPreviewView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        try:
            data = preview_invitation(token)
        except InvitationError as exc:
            return Response(
                {"code": exc.code, "detail": exc.detail}, status=exc.status
            )
        return Response(data)


class PublicInvitationAcceptView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, token):
        serializer = InvitationAcceptSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        user = request.user if request.user.is_authenticated else None
        try:
            membership = accept_invitation(
                token,
                user=user,
                password=serializer.validated_data.get("password"),
                display_name=serializer.validated_data.get("display_name", ""),
            )
        except InvitationError as exc:
            return Response(
                {"code": exc.code, "detail": exc.detail}, status=exc.status
            )
        except Exception as exc:  # noqa: BLE001 - password validation, etc.
            from django.core.exceptions import ValidationError

            if isinstance(exc, ValidationError):
                return Response(
                    {
                        "code": "invalid_password",
                        "detail": " ".join(exc.messages),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            raise

        membership.refresh_from_db()
        membership = MuseumMember.objects.select_related("user", "museum").get(
            pk=membership.pk
        )
        from apps.accounts.serializers import UserSerializer

        payload = {
            "status": "accepted",
            "membership": MuseumMemberSerializer(membership).data,
            "user": UserSerializer(membership.user).data,
            "museum_id": str(membership.museum_id),
            "museum_slug": membership.museum.slug,
            "role": membership.role,
        }
        if not request.user.is_authenticated:
            from rest_framework_simplejwt.tokens import RefreshToken

            refresh = RefreshToken.for_user(membership.user)
            payload["access"] = str(refresh.access_token)
            payload["refresh"] = str(refresh)
        return Response(payload, status=status.HTTP_200_OK)
