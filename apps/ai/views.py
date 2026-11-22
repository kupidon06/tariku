from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.cms.models import CMSPage
from apps.tariku.models import Artwork
from apps.tariku.permissions import has_permission, require_museum_permission

from .providers import AIProviderError, provider_status
from .serializers import (
    AITestSerializer,
    ArtworkAISuggestionSerializer,
    AssistantAISerializer,
    BuilderAIGenerationSerializer,
    TextRewriteSerializer,
)
from .services import (
    answer_assistant,
    generate_builder_page,
    museum_for_user,
    remaining_today,
    rewrite_text,
    site_for_user,
    suggest_artwork,
    test_connection,
    used_today,
)


def _error(exc: AIProviderError) -> Response:
    return Response(
        {"code": exc.code, "detail": exc.detail},
        status=exc.status,
    )


class AIStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = provider_status()
        museum_id = request.query_params.get("museum")
        if museum_id:
            museum = museum_for_user(request.user, museum_id)
            data["used_today"] = used_today(request.user.pk, museum.pk)
            data["remaining"] = remaining_today(request.user.pk, museum.pk)
            data["museum"] = str(museum.pk)
        return Response(data)


class ArtworkAISuggestionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ArtworkAISuggestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        museum = museum_for_user(request.user, data["museum_id"])
        artwork = None
        artwork_id = data.get("artwork_id")
        if artwork_id:
            artwork = get_object_or_404(Artwork, pk=artwork_id, museum=museum)
            require_museum_permission(request.user, museum, "objects.update")
        else:
            require_museum_permission(request.user, museum, "objects.create")
        try:
            result = suggest_artwork(
                museum=museum,
                user=request.user,
                artwork=artwork,
                task=data["task"],
                instruction=data.get("instruction", ""),
                target_language=data.get("target_language", "fr"),
                fields=data.get("fields") or {},
            )
        except AIProviderError as exc:
            return _error(exc)
        return Response(result)


class BuilderAIGenerationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = BuilderAIGenerationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        museum = museum_for_user(request.user, data["museum_id"])
        site = site_for_user(request.user, data["site_id"], museum_id=museum.pk)
        page = None
        page_id = data.get("page_id")
        if page_id:
            page = CMSPage.objects.filter(pk=page_id, site=site).first()
            if page is None:
                raise NotFound("Page CMS introuvable.")
        try:
            result = generate_builder_page(
                museum=museum,
                user=request.user,
                site=site,
                page=page,
                prompt=data["prompt"],
                request=request,
            )
        except AIProviderError as exc:
            return _error(exc)
        return Response(
            {
                **result,
                "page_status": page.status if page else None,
                "requires_explicit_save": True,
            },
            status=status.HTTP_200_OK,
        )


class AITestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AITestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        museum = museum_for_user(request.user, serializer.validated_data["museum_id"])
        if not (
            has_permission(request.user, museum, "settings.manage")
            or has_permission(request.user, museum, "museum.update")
        ):
            raise PermissionDenied("Droits administrateur requis pour tester la connexion.")
        try:
            result = test_connection(museum=museum, user=request.user)
        except AIProviderError as exc:
            return _error(exc)
        return Response(result)


class AssistantAIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = AssistantAISerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        museum = museum_for_user(request.user, data["museum_id"])
        try:
            result = answer_assistant(
                museum=museum,
                user=request.user,
                message=data["message"],
                conversation_id=data.get("conversation_id"),
            )
        except AIProviderError as exc:
            return _error(exc)
        return Response(result)


class ArtworkTextRewriteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = TextRewriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        museum = museum_for_user(request.user, data["museum_id"])
        artwork = None
        artwork_id = data.get("artwork_id")
        if artwork_id:
            artwork = get_object_or_404(Artwork, pk=artwork_id, museum=museum)
            require_museum_permission(request.user, museum, "objects.update")
        else:
            require_museum_permission(request.user, museum, "objects.create")
        try:
            result = rewrite_text(
                museum=museum,
                user=request.user,
                text=data["text"],
                action=data["action"],
                target_language=data.get("target_language", "en"),
                artwork=artwork,
            )
        except AIProviderError as exc:
            return _error(exc)
        return Response(result)
