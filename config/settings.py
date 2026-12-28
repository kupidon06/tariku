import os
from datetime import timedelta
from pathlib import Path

try:
    import dj_database_url
except ImportError:  # développement local sans dépendance Docker
    dj_database_url = None

BASE_DIR = Path(__file__).resolve().parent.parent

# Charge les variables locales depuis .env (sans écraser l'environnement Docker).
try:
    from dotenv import load_dotenv

    load_dotenv(BASE_DIR / ".env", override=False)
except ImportError:
    pass

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY", "tariku-development-only-change-me-2026"
)
DEBUG = os.environ.get("DJANGO_DEBUG", "1").lower() in ("1", "true", "yes", "on")
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get(
        "DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost,0.0.0.0,.localhost"
    ).split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "apps.accounts",
    "apps.tariku",
    "apps.ai",
    "apps.visits",
    "apps.commerce",
    "apps.cms",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "apps.cms.middleware.CMSSubdomainMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

try:
    import whitenoise  # noqa: F401

    MIDDLEWARE.insert(2, "whitenoise.middleware.WhiteNoiseMiddleware")
except ImportError:
    pass

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if DATABASE_URL and dj_database_url is not None:
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL, conn_max_age=600, conn_health_checks=True
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

AUTH_USER_MODEL = "accounts.User"

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "Europe/Paris"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardPagination",
    "PAGE_SIZE": 24,
    "DEFAULT_FILTER_BACKENDS": (
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ),
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=60),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
}

CORS_ALLOWED_ORIGINS = [
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "http://127.0.0.1:5174",
    "http://localhost:5174",
]
_extra_cors = os.environ.get("CORS_ALLOWED_ORIGINS", "")
if _extra_cors:
    CORS_ALLOWED_ORIGINS = sorted(
        set(
            CORS_ALLOWED_ORIGINS
            + [item.strip() for item in _extra_cors.split(",") if item.strip()]
        )
    )
CORS_ALLOW_CREDENTIALS = True

CSRF_TRUSTED_ORIGINS = [
    item.strip()
    for item in os.environ.get("CSRF_TRUSTED_ORIGINS", "").split(",")
    if item.strip()
]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True

# --- Intelligence artificielle -----------------------------------------
# DeepSeek uniquement. Les appels sont faits exclusivement par le backend.
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "").strip()
DEEPSEEK_BASE_URL = os.environ.get(
    "DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1"
).strip()
DEEPSEEK_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-chat").strip()
# DeepSeek est text-only. Ce champ reste vide tant qu'aucun modèle vision
# compatible n'est explicitement configuré.
DEEPSEEK_VISION_MODEL = os.environ.get("DEEPSEEK_VISION_MODEL", "").strip()

AI_TIMEOUT = int(os.environ.get("AI_TIMEOUT", "60"))
AI_MAX_TOKENS = int(os.environ.get("AI_MAX_TOKENS", "2400"))
AI_DAILY_LIMIT = int(os.environ.get("AI_DAILY_LIMIT", "200"))
AI_MAX_INPUT_CHARS = int(os.environ.get("AI_MAX_INPUT_CHARS", "14000"))
AI_MAX_ARTWORKS_CONTEXT = int(os.environ.get("AI_MAX_ARTWORKS_CONTEXT", "30"))

# --- Liens publics et invitations --------------------------------------
TARIKU_PUBLIC_URL = os.environ.get(
    "TARIKU_PUBLIC_URL", "http://127.0.0.1:5173"
)
# Chaque musée est servi sur <slug>.<base>. En local : miit.localhost:8000.
# En production, définir par exemple TARIKU_PUBLIC_BASE_DOMAIN=tariku.djengoo.com.
TARIKU_PUBLIC_BASE_DOMAIN = (
    os.environ.get("TARIKU_PUBLIC_BASE_DOMAIN", "localhost").strip().strip(".").lower()
)
TARIKU_PUBLIC_SCHEME = os.environ.get("TARIKU_PUBLIC_SCHEME", "http").lower()
TARIKU_PUBLIC_PORT = os.environ.get("TARIKU_PUBLIC_PORT", "").strip()
TARIKU_INVITATION_TTL_DAYS = int(
    os.environ.get("TARIKU_INVITATION_TTL_DAYS", "7")
)
TARIKU_INVITATION_DEBUG_RETURN_TOKEN = os.environ.get(
    "TARIKU_INVITATION_DEBUG_RETURN_TOKEN", "1" if DEBUG else "0"
) == "1"
EMAIL_BACKEND = os.environ.get(
    "EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend"
)
DEFAULT_FROM_EMAIL = os.environ.get(
    "DEFAULT_FROM_EMAIL", "TARIKU <no-reply@tariku.local>"
)

# --- Recherche visuelle -------------------------------------------------
TARIKU_VISION_URL = os.environ.get(
    "TARIKU_VISION_URL", "http://127.0.0.1:8010"
)
TARIKU_VISION_API_KEY = os.environ.get("TARIKU_VISION_API_KEY", "")
TARIKU_VISION_MODEL_VERSION = os.environ.get(
    "TARIKU_VISION_MODEL_VERSION", "clip-vit-b32-v1"
)
TARIKU_VISION_TIMEOUT = int(os.environ.get("TARIKU_VISION_TIMEOUT", "15"))
TARIKU_VISUAL_MIN_SCORE = float(os.environ.get("TARIKU_VISUAL_MIN_SCORE", "0.84"))
TARIKU_VISUAL_GRAY_MIN_SCORE = float(
    os.environ.get("TARIKU_VISUAL_GRAY_MIN_SCORE", "0.82")
)
TARIKU_VISUAL_COLOR_WEIGHT = float(
    os.environ.get("TARIKU_VISUAL_COLOR_WEIGHT", "0.25")
)
TARIKU_VISUAL_ORB_ENABLED = os.environ.get(
    "TARIKU_VISUAL_ORB_ENABLED", "1"
).lower() in ("1", "true", "yes", "on")
TARIKU_VISUAL_ORB_REQUIRED = os.environ.get(
    "TARIKU_VISUAL_ORB_REQUIRED", "1"
).lower() in ("1", "true", "yes", "on")
TARIKU_VISUAL_ORB_MIN_MATCHES = int(
    os.environ.get("TARIKU_VISUAL_ORB_MIN_MATCHES", "14")
)
TARIKU_VISUAL_ORB_MIN_INLIERS = int(
    os.environ.get("TARIKU_VISUAL_ORB_MIN_INLIERS", "8")
)
TARIKU_VISUAL_ORB_MIN_INLIER_RATIO = float(
    os.environ.get("TARIKU_VISUAL_ORB_MIN_INLIER_RATIO", "0.01")
)
TARIKU_VISUAL_DEBUG_DIR = os.environ.get("TARIKU_VISUAL_DEBUG_DIR", "")
TARIKU_VISUAL_MAX_BYTES = int(
    os.environ.get("TARIKU_VISUAL_MAX_BYTES", str(20 * 1024 * 1024))
)

# --- CMS / cache ---------------------------------------------------------
REDIS_URL = os.environ.get("REDIS_URL", "").strip()
if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.redis.RedisCache",
            "LOCATION": REDIS_URL,
        }
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "tariku",
        }
    }
TARIKU_CMS_CACHE_SECONDS = int(os.environ.get("TARIKU_CMS_CACHE_SECONDS", "300"))
TARIKU_VISUAL_AMBIGUITY_MARGIN = float(
    os.environ.get("TARIKU_VISUAL_AMBIGUITY_MARGIN", "0.02")
)
