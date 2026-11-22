from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.commerce.models import TicketCategory, TicketType
from apps.tariku.models import Museum
from apps.visits.models import Activity, ActivitySession
from apps.visits.services import ensure_defaults, ensure_slots


class Command(BaseCommand):
    help = "Prépare les données de démonstration visites, billetterie et activités."

    def add_arguments(self, parser):
        parser.add_argument("--slug", default="miit")

    def handle(self, *args, **options):
        museum = Museum.objects.filter(slug=options["slug"]).first()
        if museum is None:
            museum = Museum.objects.order_by("created_at").first()
        if museum is None:
            self.stdout.write("Aucun musée : créez d'abord un musée.")
            return

        policy = ensure_defaults(museum)
        policy.free_access_enabled = True
        policy.appointment_enabled = True
        policy.ticketing_enabled = True
        policy.activities_enabled = True
        policy.group_requests_enabled = True
        policy.events_enabled = True
        policy.public_message = (
            "Réservez votre billet, demandez une visite ou participez à une activité."
        )
        policy.save()

        categories = {}
        for code, name in [
            ("ADULT", "Adulte"),
            ("CHILD", "Enfant"),
            ("STUDENT", "Étudiant"),
            ("GROUP", "Groupe"),
            ("FREE", "Gratuit"),
        ]:
            categories[code], _ = TicketCategory.objects.get_or_create(
                museum=museum,
                code=code,
                defaults={"name": name, "is_default": code == "ADULT"},
            )

        ticket_specs = [
            ("ADULT", "Billet adulte", "ADULT", Decimal("12.00"), 0),
            ("CHILD", "Billet enfant", "CHILD", Decimal("6.00"), 1),
            ("STUDENT", "Billet étudiant", "STUDENT", Decimal("8.00"), 2),
            ("GROUP", "Billet groupe", "GROUP", Decimal("10.00"), 3),
            ("FREE", "Entrée gratuite", "FREE", Decimal("0.00"), 4),
        ]
        for code, name, category_code, price, order in ticket_specs:
            TicketType.objects.get_or_create(
                museum=museum,
                code=code,
                defaults={
                    "category": categories[category_code],
                    "name": name,
                    "base_price": price,
                    "currency": "EUR",
                    "sort_order": order,
                    "is_active": True,
                },
            )

        activity, _ = Activity.objects.get_or_create(
            museum=museum,
            slug="visite-guidee-collections",
            defaults={
                "kind": Activity.Kind.GUIDED_TOUR,
                "title": "Visite guidée des collections",
                "description": "Une découverte commentée des pièces majeures du musée.",
                "meeting_point": "Accueil du musée",
                "duration_minutes": 90,
                "languages": ["fr"],
                "max_participants": 18,
                "min_participants": 1,
                "is_published": True,
            },
        )
        activity.is_published = True
        activity.save(update_fields=["is_published", "published_at", "updated_at"])

        base = timezone.now() + timedelta(days=2)
        for day_offset, hour in [(0, 14), (1, 10), (3, 15)]:
            start = (base + timedelta(days=day_offset)).replace(
                hour=hour, minute=0, second=0, microsecond=0
            )
            ActivitySession.objects.get_or_create(
                activity=activity,
                start_at=start,
                defaults={
                    "end_at": start + timedelta(minutes=90),
                    "capacity": 18,
                    "price": Decimal("0.00"),
                    "status": ActivitySession.Status.SCHEDULED,
                    "languages": ["fr"],
                    "meeting_point": activity.meeting_point,
                },
            )

        created_slots = ensure_slots(museum, timezone.localdate(), 30)
        self.stdout.write(
            self.style.SUCCESS(
                f"Démo réservations prête pour {museum.display_name} : "
                f"{created_slots} créneau(x) généré(s)."
            )
        )
