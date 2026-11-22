from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.tariku.models import Museum


@receiver(post_save, sender=Museum)
def ensure_museum_booking_defaults(sender, instance, created, **kwargs):
    if not created:
        return
    try:
        from .services import ensure_defaults

        ensure_defaults(instance)
    except Exception:
        # La création du musée ne doit pas échouer si la configuration initiale
        # de réservation rencontre un problème.
        pass
