"""Fournisseur IA indépendant — OpenCode Inference (API compatible OpenAI)."""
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
class AIChatResult:
    content: str
    model: str
    provider: str
    usage: dict = field(default_factory=dict)


def provider_status() -> dict:
    key = getattr(settings, "OPENCODE_API_KEY", "")
    model = getattr(settings, "OPENCODE_MODEL", "kimi-k2.6")
    vision_model = getattr(settings, "OPENCODE_VISION_MODEL", "")
    base_url = getattr(settings, "OPENCODE_BASE_URL", "")
    return {
        "provider": "opencode",
        "configured": bool(key and base_url),
        "model": model,
        "vision_model": vision_model,
        "vision_available": bool(key and base_url and vision_model),
        "base_url": base_url,
        "daily_limit": int(getattr(settings, "AI_DAILY_LIMIT", 200)),
    }


class OpenCodeProvider:
    """Client minimal, sans fuite de clé côté navigateur."""

    provider = "opencode"

    def _base_url(self) -> str:
        base = (getattr(settings, "OPENCODE_BASE_URL", "") or "").rstrip("/")
        if not base:
            raise AIProviderError("ai_not_configured", "Le fournisseur IA n'est pas configuré.", 503)
        return base

    def _headers(self) -> dict[str, str]:
        key = getattr(settings, "OPENCODE_API_KEY", "")
        if not key:
            raise AIProviderError("ai_not_configured", "La clé OpenCode n'est pas configurée.", 503)
        return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    def chat(
        self,
        messages: list[dict],
        *,
        model: str | None = None,
        temperature: float = 0.3,
        max_tokens: int | None = None,
        extra_body: dict | None = None,
    ) -> AIChatResult:
        model = model or getattr(settings, "OPENCODE_MODEL", "kimi-k2.6")
        payload = {
            "model": model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens or int(getattr(settings, "AI_MAX_TOKENS", 2200)),
        }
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
                "ai_unavailable", "Le fournisseur IA est momentanément indisponible.", 503
            ) from exc
        if response.status_code == 429:
            raise AIProviderError("ai_quota", "Quota du fournisseur IA atteint.", 429)
        if response.status_code >= 400:
            detail = "Le fournisseur IA a refusé la requête."
            try:
                body = response.json()
                detail = str(body.get("error", {}).get("message") or body.get("detail") or detail)
            except Exception:  # noqa: BLE001
                pass
            raise AIProviderError("ai_provider_error", detail[:500], 502)
        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise AIProviderError("ai_invalid_response", "Réponse IA invalide.", 502) from exc
        if isinstance(content, list):
            content = "".join(
                str(part.get("text", "")) for part in content if isinstance(part, dict)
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
        vision_model = model or getattr(settings, "OPENCODE_VISION_MODEL", "")
        if not vision_model:
            raise AIProviderError(
                "vision_unavailable",
                "Aucun modèle de vision n'est configuré. Configurez OPENCODE_VISION_MODEL.",
                503,
            )
        if len(image_bytes) > 12 * 1024 * 1024:
            raise AIProviderError("image_too_large", "Image trop volumineuse pour l'IA.", 413)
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
                    {"type": "text", "text": f"{context}\n\nInstruction : {instruction}"},
                    {"type": "image_url", "image_url": {"url": data_url}},
                ],
            },
        ]
        return self.chat(messages, model=vision_model)


def get_provider() -> OpenCodeProvider:
    return OpenCodeProvider()
