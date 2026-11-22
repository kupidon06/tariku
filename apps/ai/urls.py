from django.urls import path

from .views import (
    AIStatusView,
    AITestView,
    ArtworkAISuggestionView,
    ArtworkTextRewriteView,
    AssistantAIView,
    BuilderAIGenerationView,
)

urlpatterns = [
    path("status/", AIStatusView.as_view(), name="ai-status"),
    path("test/", AITestView.as_view(), name="ai-test"),
    path(
        "artworks/suggest/",
        ArtworkAISuggestionView.as_view(),
        name="ai-artwork-suggest",
    ),
    path(
        "builder/generate/",
        BuilderAIGenerationView.as_view(),
        name="ai-builder-generate",
    ),
    path("assistant/", AssistantAIView.as_view(), name="ai-assistant"),
    path(
        "artworks/rewrite/",
        ArtworkTextRewriteView.as_view(),
        name="ai-artwork-rewrite",
    ),
]
