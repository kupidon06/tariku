"""Fournisseurs IA — appels backend uniquement.

DeepSeek est l'unique fournisseur configuré. L'API est compatible OpenAI et
ne nécessite jamais d'exposer la clé au navigateur.
"""
from __future__ import annotations

import base64
from dataclasses import dataclass, field

import requests
from django.conf import settings


class AIProviderError(Exception):
    def __init__(self, code: str, detail: str, status: int = 502):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.status = status


@dataclass(frozen=True)
class ProviderConfig:
    name: str
    label: str
    api_key: str
    base_url: str
    model: str
    vision_model: str


@dataclass(frozen=True)
class AIChatResult:
    content: str
    model: str
    provider: str
    usage: dict = field(default_factory=dict)


def get_provider_config() -> ProviderConfig:
    return ProviderConfig(
        name="deepseek",
        label="DeepSeek",
        api_key=getattr(settings, "DEEPSEEK_API_KEY", "") or "",
        base_url=getattr(settings, "DEEPSEEK_BASE_URL", "") or "",
        model=getattr(settings, "DEEPSEEK_MODEL", "deepseek-chat") or "deepseek-chat",
        vision_model=getattr(settings, "DEEPSEEK_VISION_MODEL", "") or "",
    )


def provider_status() -> dict:
    config = get_provider_config()
    configured = bool(config.api_key and config.base_url)
    vision_available = bool(configured and config.vision_model)
    return {
        "configured": configured,
        "vision_available": vision_available,
        "daily_limit": int(getattr(settings, "AI_DAILY_LIMIT", 200)),
        "backend_only": True,
        "note": (
            "Analyse d'image disponible."
            if vision_available
            else "L'analyse d'image n'est pas disponible."
        ),
    }


class OpenAICompatibleProvider:
    """Client minimal pour les API /chat/completions compatibles OpenAI."""

    def __init__(self, config: ProviderConfig):
        self.config = config

    @property
    def provider(self) -> str:
        return self.config.name

    def _base_url(self) -> str:
        base = (self.config.base_url or "").rstrip("/")
        if not base:
            raise AIProviderError(
                "ai_not_configured",
                f"L'adresse de {self.config.label} n'est pas configurée.",
                503,
            )
        return base

    def _headers(self) -> dict[str, str]:
        if not self.config.api_key:
            raise AIProviderError(
                "ai_not_configured",
                "La clé du service IA n'est pas configurée. Contactez l'administrateur.",
                503,
            )
        return {
            "Authorization": f"Bearer {self.config.api_key}",
            "Content-Type": "application/json",
        }

    def chat(
        self,
        messages: list[dict],
        *,
        model: str | None = None,
        temperature: float = 0.3,
        max_tokens: int | None = None,
        extra_body: dict | None = None,
        json_mode: bool | None = None,
    ) -> AIChatResult:
        model = model or self.config.model
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens or int(getattr(settings, "AI_MAX_TOKENS", 2400)),
            "stream": False,
        }
        if json_mode is None:
            json_mode = True
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        if extra_body:
            payload.update(extra_body)
        try:
            response = requests.post(
                f"{self._base_url()}/chat/completions",
                headers=self._headers(),
                json=payload,
                timeout=int(getattr(settings, "AI_TIMEOUT", 60)),
            )
        except requests.RequestException as exc:
            raise AIProviderError(
                "ai_unavailable",
                "Le service IA est momentanément indisponible.",
                503,
            ) from exc
        if response.status_code == 401:
            raise AIProviderError(
                "ai_auth",
                "La clé du service IA est refusée. Contactez l'administrateur.",
                503,
            )
        if response.status_code == 402:
            raise AIProviderError(
                "ai_credit",
                "Crédit du service IA insuffisant.",
                402,
            )
        if response.status_code == 429:
            raise AIProviderError(
                "ai_quota",
                "Quota du service IA atteint. Réessayez plus tard.",
                429,
            )
        if response.status_code >= 400:
            detail = "Le service IA a refusé la requête."
            try:
                body = response.json()
                detail = str(
                    body.get("error", {}).get("message")
                    or body.get("detail")
                    or detail
                )
            except Exception:  # noqa: BLE001
                pass
            raise AIProviderError("ai_provider_error", detail[:500], 502)
        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIProviderError(
                "ai_invalid_response", "Réponse IA invalide.", 502
            ) from exc
        if isinstance(content, list):
            content = "".join(
                str(part.get("text", ""))
                for part in content
                if isinstance(part, dict)
            )
        return AIChatResult(
            content=str(content or ""),
            model=str(data.get("model") or model),
            provider=self.provider,
            usage=data.get("usage") or {},
        )

    def vision(
        self,
        *,
        image_bytes: bytes,
        content_type: str,
        instruction: str,
        context: str = "",
        model: str | None = None,
    ) -> AIChatResult:
        vision_model = model or self.config.vision_model
        if not vision_model:
            raise AIProviderError(
                "vision_unavailable",
                (
                    "Le service IA est configuré en mode texte uniquement. "
                    "Aucun modèle de vision n'est disponible."
                ),
                503,
            )
        if len(image_bytes) > 12 * 1024 * 1024:
            raise AIProviderError(
                "image_too_large", "Image trop volumineuse pour l'IA.", 413
            )
        encoded = base64.b64encode(image_bytes).decode("ascii")
        data_url = f"data:{content_type or 'image/jpeg'};base64,{encoded}"
        messages = [
            {
                "role": "system",
                "content": (
                    "Tu es un assistant muséal. Analyse uniquement l'image fournie. "
                    "Tu ne dois jamais inventer une identification certaine : si un élément "
                    "n'est pas visible, mets-le dans missing_fields. Réponds uniquement en JSON."
                ),
            },
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": f"{context}\n\nInstruction : {instruction}",
                    },
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            },
        ]
        return self.chat(messages, model=vision_model, json_mode=False)


def get_provider() -> OpenAICompatibleProvider:
    return OpenAICompatibleProvider(get_provider_config())
