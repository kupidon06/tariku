from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.tariku.models import Museum

from .services import ensure_default_site


@receiver(post_save, sender=Museum)
def ensure_cms_site_for_museum(sender, instance, created, **kwargs):
    if not created:
        return
    try:
        ensure_default_site(instance)
    except Exception:
        # La création du musée ne doit jamais échouer à cause du CMS.
        pass
