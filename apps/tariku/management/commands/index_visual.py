from django.core.management.base import BaseCommand

from apps.tariku.models import ArtworkMedia
from apps.tariku.vision import index_media


class Command(BaseCommand):
    help = "Calcule les embeddings visuels des images d'œuvres."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Réindexer même si déjà indexé.")

    def handle(self, *args, **options):
        media = ArtworkMedia.objects.filter(kind__in=["IMAGE", "PANORAMA"]).exclude(file="")
        indexed = 0
        failed = 0
        for item in media:
            if index_media(item, force=options["force"]):
                indexed += 1
            else:
                failed += 1
        self.stdout.write(
            self.style.SUCCESS(f"{indexed} média(s) indexé(s), {failed} échec(s).")
        )
