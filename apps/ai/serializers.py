from __future__ import annotations

from rest_framework import serializers

from .services import ARTWORK_FIELDS


class AIStatusQuerySerializer(serializers.Serializer):
    museum = serializers.UUIDField(required=False)


class ArtworkAISuggestionSerializer(serializers.Serializer):
    museum_id = serializers.UUIDField()
    artwork_id = serializers.UUIDField(required=False, allow_null=True)
    task = serializers.ChoiceField(
        choices=("improve", "translate", "check"), default="improve"
    )
    instruction = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=2000
    )
    target_language = serializers.ChoiceField(
        choices=("fr", "en", "ru"), required=False, default="fr"
    )
    fields = serializers.JSONField(required=False, default=dict)

    def validate_fields(self, value):
        if value in (None, ""):
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("Un objet de champs est attendu.")
        cleaned = {}
        for key, item in value.items():
            if key not in ARTWORK_FIELDS:
                continue
            if item is None:
                continue
            if not isinstance(item, str):
                raise serializers.ValidationError(
                    f"Le champ {key} doit être une chaîne de caractères."
                )
            cleaned[key] = item[:4000]
        return cleaned


class BuilderAIGenerationSerializer(serializers.Serializer):
    museum_id = serializers.UUIDField()
    site_id = serializers.UUIDField()
    page_id = serializers.UUIDField(required=False, allow_null=True)
    prompt = serializers.CharField(max_length=2500, trim_whitespace=True)

    def validate_prompt(self, value):
        value = (value or "").strip()
        if len(value) < 3:
            raise serializers.ValidationError("Décrivez la page à générer.")
        return value


class AITestSerializer(serializers.Serializer):
    museum_id = serializers.UUIDField()


class AssistantAISerializer(serializers.Serializer):
    museum_id = serializers.UUIDField()
    message = serializers.CharField(max_length=2000, trim_whitespace=True)
    conversation_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_message(self, value):
        value = (value or "").strip()
        if not value:
            raise serializers.ValidationError("Écrivez une question.")
        return value


class TextRewriteSerializer(serializers.Serializer):
    museum_id = serializers.UUIDField()
    artwork_id = serializers.UUIDField(required=False, allow_null=True)
    text = serializers.CharField(max_length=4000, trim_whitespace=False)
    action = serializers.ChoiceField(
        choices=("reformulate", "fix", "translate"), default="reformulate"
    )
    target_language = serializers.ChoiceField(
        choices=("fr", "en", "ru"), required=False, default="en"
    )

    def validate_text(self, value):
        value = (value or "").strip()
        if not value:
            raise serializers.ValidationError("Sélectionnez d'abord du texte.")
        if len(value) > 4000:
            raise serializers.ValidationError("Sélectionnez un texte plus court (4000 caractères max).")
        return value
