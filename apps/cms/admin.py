from django.contrib import admin

from .models import (
    CMSAsset,
    CMSBlock,
    CMSBlockInstance,
    CMSFolder,
    CMSMenu,
    CMSMenuItem,
    CMSPage,
    CMSPageVersion,
    CMSPublication,
    CMSRedirect,
    CMSRoute,
    CMSSite,
    CMSTemplate,
)


@admin.register(CMSSite)
class CMSSiteAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "museum", "is_default", "status", "updated_at")
    list_filter = ("status", "is_default")
    search_fields = ("name", "slug", "domain", "museum__display_name")


@admin.register(CMSPage)
class CMSPageAdmin(admin.ModelAdmin):
    list_display = ("title", "site", "status", "is_home", "version", "updated_at")
    list_filter = ("status", "is_home", "site")
    search_fields = ("title", "name", "slug")


@admin.register(CMSRoute)
class CMSRouteAdmin(admin.ModelAdmin):
    list_display = ("path", "site", "page", "is_active", "canonical", "lastmod")
    list_filter = ("is_active", "canonical", "site")
    search_fields = ("path",)


@admin.register(CMSBlock)
class CMSBlockAdmin(admin.ModelAdmin):
    list_display = ("name", "category", "kind", "scope", "site", "is_system", "version")
    list_filter = ("kind", "scope", "is_system")
    search_fields = ("name", "category")


@admin.register(CMSTemplate)
class CMSTemplateAdmin(admin.ModelAdmin):
    list_display = ("name", "type", "site", "is_system", "version")
    list_filter = ("type", "is_system")
    search_fields = ("name",)


@admin.register(CMSAsset)
class CMSAssetAdmin(admin.ModelAdmin):
    list_display = ("title", "site", "kind", "size", "created_at")
    list_filter = ("kind", "site")
    search_fields = ("title", "alt", "description")


admin.site.register(CMSFolder)
admin.site.register(CMSMenu)
admin.site.register(CMSMenuItem)
admin.site.register(CMSBlockInstance)
admin.site.register(CMSRedirect)
admin.site.register(CMSPageVersion)
admin.site.register(CMSPublication)
