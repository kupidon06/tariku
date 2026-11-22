from __future__ import annotations

from django.conf import settings
from django.db import models

from common.models import BaseModel


class AIConversation(BaseModel):
    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="ai_conversations"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="ai_conversations",
    )
    title = models.CharField(max_length=200, blank=True, default="")
    last_message_at = models.DateTimeField(null=True, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["-last_message_at", "-created_at"]
        indexes = [models.Index(fields=["museum", "user", "last_message_at"])]

    def __str__(self):
        return self.title or f"Conversation {self.pk}"


class AIMessage(BaseModel):
    class Role(models.TextChoices):
        USER = "USER", "Utilisateur"
        ASSISTANT = "ASSISTANT", "Assistant"
        SYSTEM = "SYSTEM", "Système"

    conversation = models.ForeignKey(
        AIConversation, on_delete=models.CASCADE, related_name="messages"
    )
    role = models.CharField(max_length=12, choices=Role.choices)
    content = models.TextField()
    metadata = models.JSONField(default=dict, blank=True)

    class Meta(BaseModel.Meta):
        ordering = ["created_at"]
        indexes = [models.Index(fields=["conversation", "created_at"])]


class AIGeneration(BaseModel):
    class Kind(models.TextChoices):
        ASSISTANT = "ASSISTANT", "Assistant"
        ARTWORK_IMAGE = "ARTWORK_IMAGE", "Suggestion œuvre (image)"
        ARTWORK_TEXT = "ARTWORK_TEXT", "Suggestion œuvre (texte)"
        BUILDER_PAGE = "BUILDER_PAGE", "Génération de page"
        EXHIBITION = "EXHIBITION", "Exposition"
        ANALYTICS = "ANALYTICS", "Analyse"

    class Status(models.TextChoices):
        SUCCESS = "SUCCESS", "Succès"
        FAILED = "FAILED", "Échec"

    museum = models.ForeignKey(
        "tariku.Museum", on_delete=models.CASCADE, related_name="ai_generations"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ai_generations",
    )
    kind = models.CharField(max_length=24, choices=Kind.choices, db_index=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.SUCCESS)
    provider = models.CharField(max_length=32, blank=True, default="")
    model = models.CharField(max_length=80, blank=True, default="")
    instruction = models.TextField(blank=True, default="")
    response = models.JSONField(default=dict, blank=True)
    error = models.TextField(blank=True, default="")
    prompt_tokens = models.PositiveIntegerField(default=0)
    completion_tokens = models.PositiveIntegerField(default=0)
    duration_ms = models.PositiveIntegerField(default=0)
    conversation = models.ForeignKey(
        AIConversation,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="generations",
    )

    class Meta(BaseModel.Meta):
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["museum", "user", "created_at"]),
            models.Index(fields=["kind", "status"]),
        ]

    def __str__(self):
        return f"{self.kind} — {self.status} — {self.museum}"
