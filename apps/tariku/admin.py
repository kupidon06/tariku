from django.contrib import admin

from .models import (
    Artwork,
    ArtworkMedia,
    ArtworkVisit,
    Building,
    Collection,
    Floor,
    Museum,
    MuseumMember,
    VisualIndexEntry,
)


@admin.register(Museum)
class MuseumAdmin(admin.ModelAdmin):
    list_display = ("display_name", "city", "country", "status", "verification_status")
    list_filter = ("status", "verification_status")
    search_fields = ("display_name", "legal_name", "city", "country")
    prepopulated_fields = {"slug": ("display_name",)}


@admin.register(MuseumMember)
class MuseumMemberAdmin(admin.ModelAdmin):
    list_display = ("museum", "user", "role", "is_active")
    list_filter = ("role", "is_active")


admin.site.register(Building)
admin.site.register(Floor)


@admin.register(Collection)
class CollectionAdmin(admin.ModelAdmin):
    list_display = ("name", "museum", "sort_order")
    search_fields = ("name", "museum__display_name")


@admin.register(Artwork)
class ArtworkAdmin(admin.ModelAdmin):
    list_display = ("title", "museum", "collection", "status", "created_at")
    list_filter = ("status",)
    search_fields = ("title", "inventory_number", "creator")

admin.site.register(ArtworkMedia)
admin.site.register(ArtworkVisit)


@admin.register(VisualIndexEntry)
class VisualIndexEntryAdmin(admin.ModelAdmin):
    list_display = ("artwork", "media", "crop", "model_version", "provider", "created_at")
    list_filter = ("crop", "provider", "model_version")
    search_fields = ("artwork__title", "media__title")
    readonly_fields = ("created_at",)
