from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

User = get_user_model()


class Command(BaseCommand):
    help = "Crée le compte de démonstration TARIKU."

    def handle(self, *args, **options):
        user, created = User.objects.get_or_create(
            username="demo",
            defaults={"email": "demo@tariku.local", "display_name": "Compte démo"},
        )
        user.email = "demo@tariku.local"
        user.display_name = "Compte démo"
        if not user.check_password("TARIKU-Demo-2026!"):
            user.set_password("TARIKU-Demo-2026!")
        user.save()
        if created:
            self.stdout.write(self.style.SUCCESS("Compte demo créé."))
        else:
            self.stdout.write(self.style.SUCCESS("Compte demo mis à jour."))
        self.stdout.write("Connexion : demo / TARIKU-Demo-2026!")
