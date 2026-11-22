from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import ArtworkMedia


@receiver(post_save, sender=ArtworkMedia)
def index_artwork_media(sender, instance, **kwargs):
    """Maintient l'empreinte visuelle à jour à chaque ajout/modification de média."""
    if getattr(instance, "_skip_visual_index", False):
        return
    if instance.kind not in {ArtworkMedia.Kind.IMAGE, ArtworkMedia.Kind.PANORAMA}:
        return
    update_fields = kwargs.get("update_fields")
    if update_fields and "embedding" in update_fields:
        return
    try:
        from .vision import index_media

        instance._skip_visual_index = True
        try:
            index_media(instance)
        finally:
            instance._skip_visual_index = False
    except Exception:
        # Une image illisible ne doit jamais empêcher l'enregistrement du média.
        pass
