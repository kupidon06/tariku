from django.apps import AppConfig


class TarikuConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.tariku"
    verbose_name = "TARIKU"

    def ready(self):
        from . import signals  # noqa: F401
