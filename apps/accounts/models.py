import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    display_name = models.CharField(max_length=160, blank=True, default="")

    @property
    def name(self):
        return self.display_name or self.get_full_name().strip() or self.username

    def museum_role(self, museum):
        membership = self.museum_memberships.filter(museum=museum, is_active=True).first()
        return membership.role if membership else None

    def has_museum_permission(self, museum, code):
        from apps.tariku.permissions import has_permission

        return has_permission(self, museum, code)

    def can_edit_museum(self, museum):
        return self.museum_role(museum) in {"OWNER", "ADMIN", "EDITOR", "CURATOR"}

    def can_admin_museum(self, museum):
        return self.museum_role(museum) in {"OWNER", "ADMIN"}

    def can_manage_visits(self, museum):
        return self.has_museum_permission(museum, "visits.manage")

    def can_manage_bookings(self, museum):
        return self.has_museum_permission(museum, "bookings.manage")

    def can_manage_finance(self, museum):
        return self.has_museum_permission(museum, "payments.manage")

    def can_checkin(self, museum):
        return self.has_museum_permission(museum, "checkin.operate")

    def can_own_museum(self, museum):
        return self.museum_role(museum) == "OWNER"
