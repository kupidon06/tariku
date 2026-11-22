from __future__ import annotations

from datetime import date, datetime, time, timedelta

from django.db import transaction
from django.utils import timezone

from apps.tariku.models import MuseumSettings

from .models import (
    AccessPolicy,
    AdmissionSlot,
    CapacityRule,
    OpeningHours,
    SpecialOpeningHours,
)


def ensure_defaults(museum) -> AccessPolicy:
    """Crée une configuration de réservation utilisable si elle n'existe pas."""
    MuseumSettings.objects.get_or_create(museum=museum)
    policy, _ = AccessPolicy.objects.get_or_create(museum=museum)
    if not OpeningHours.objects.filter(museum=museum).exists():
        for weekday in range(7):
            if weekday == 0:
                OpeningHours.objects.get_or_create(
                    museum=museum,
                    weekday=weekday,
                    opens_at=None,
                    defaults={"closes_at": None, "is_closed": True},
                )
            else:
                OpeningHours.objects.get_or_create(
                    museum=museum,
                    weekday=weekday,
                    opens_at=time(10, 0),
                    defaults={"closes_at": time(18, 0), "is_closed": False},
                )
    CapacityRule.objects.get_or_create(
        museum=museum,
        name="Capacité standard",
        defaults={
            "max_per_slot": 40,
            "slot_duration_minutes": 60,
            "is_active": True,
        },
    )
    return policy


def _rule_valid(rule: CapacityRule, day: date) -> bool:
    if not rule.is_active:
        return False
    if rule.valid_from and rule.valid_from > day:
        return False
    if rule.valid_to and rule.valid_to < day:
        return False
    return True


def _day_windows(museum, day: date) -> list[tuple[time, time]]:
    special = SpecialOpeningHours.objects.filter(museum=museum, date=day).first()
    if special:
        if special.is_closed or not special.opens_at or not special.closes_at:
            return []
        return [(special.opens_at, special.closes_at)]
    windows = []
    for row in OpeningHours.objects.filter(museum=museum, weekday=day.weekday()):
        if not row.is_closed and row.opens_at and row.closes_at:
            windows.append((row.opens_at, row.closes_at))
    return windows


@transaction.atomic
def ensure_slots(museum, start: date, days: int = 14) -> int:
    """Génère les créneaux manquants pour une période."""
    ensure_defaults(museum)
    created = 0
    for offset in range(days):
        day = start + timedelta(days=offset)
        windows = _day_windows(museum, day)
        if not windows:
            continue
        rules = [
            rule
            for rule in CapacityRule.objects.filter(museum=museum, is_active=True)
            if _rule_valid(rule, day)
        ]
        rule = rules[0] if rules else None
        capacity = rule.max_per_slot if rule else 40
        duration = rule.slot_duration_minutes if rule else 60
        for opens_at, closes_at in windows:
            cursor = datetime.combine(day, opens_at)
            end = datetime.combine(day, closes_at)
            if end <= cursor:
                continue
            while cursor + timedelta(minutes=duration) <= end:
                slot_end = cursor + timedelta(minutes=duration)
                _, was_created = AdmissionSlot.objects.get_or_create(
                    museum=museum,
                    date=day,
                    start_time=cursor.time(),
                    end_time=slot_end.time(),
                    defaults={"capacity": capacity, "capacity_rule": rule},
                )
                if was_created:
                    created += 1
                cursor = slot_end
    return created


def ensure_slots_around(museum, day: date) -> None:
    ensure_slots(museum, day, 1)


def available_slots(museum, day: date):
    ensure_slots_around(museum, day)
    now = timezone.now()
    slots = AdmissionSlot.objects.filter(
        museum=museum,
        date=day,
        is_active=True,
    ).order_by("start_time")
    if day == timezone.localdate(now):
        current = timezone.localtime(now).time()
        slots = slots.filter(start_time__gt=current)
    return slots


def upcoming_activity_sessions(museum, limit: int = 20):
    from .models import ActivitySession

    return (
        ActivitySession.objects.filter(
            activity__museum=museum,
            activity__is_published=True,
            start_at__gte=timezone.now(),
            status=ActivitySession.Status.SCHEDULED,
        )
        .select_related("activity", "guide")
        .order_by("start_at")[:limit]
    )
