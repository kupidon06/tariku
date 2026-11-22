from rest_framework import serializers

from .models import (
    Artwork,
    ArtworkMedia,
    Building,
    Collection,
    Floor,
    Museum,
    MuseumInvitation,
    MuseumMember,
)


class MuseumSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="display_name")
    role = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    stats = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    banner_url = serializers.SerializerMethodField()

    class Meta:
        model = Museum
        fields = (
            "id",
            "name",
            "legal_name",
            "slug",
            "short_description",
            "description",
            "logo_url",
            "banner_url",
            "country",
            "city",
            "address",
            "latitude",
            "longitude",
            "phone",
            "email",
            "website",
            "default_language",
            "status",
            "verification_status",
            "role",
            "permissions",
            "stats",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "slug",
            "status",
            "verification_status",
            "role",
            "permissions",
            "stats",
            "logo_url",
            "banner_url",
            "created_at",
            "updated_at",
        )

    def get_role(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        return request.user.museum_role(obj)

    def get_permissions(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return []
        from .permissions import permissions_for

        return sorted(permissions_for(request.user, obj))

    def get_stats(self, obj):
        return {
            "buildings": obj.buildings.count(),
            "floors": Floor.objects.filter(building__museum=obj).count(),
        }

    def get_logo_url(self, obj):
        if not obj.logo:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.logo.url) if request else obj.logo.url

    def get_banner_url(self, obj):
        if not obj.banner:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.banner.url) if request else obj.banner.url

    def validate(self, attrs):
        request = self.context["request"]
        if self.instance is not None:
            from .permissions import has_permission

            if not has_permission(request.user, self.instance, "museum.update"):
                raise serializers.ValidationError(
                    "Droits de modification requis pour ce musée."
                )
        return attrs


class BuildingSerializer(serializers.ModelSerializer):
    floors_count = serializers.SerializerMethodField()

    class Meta:
        model = Building
        fields = ("id", "museum", "name", "description", "address", "floors_count", "created_at")
        read_only_fields = ("id", "created_at", "floors_count")

    def get_floors_count(self, obj):
        return obj.floors.count()


class FloorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Floor
        fields = ("id", "building", "name", "level", "sort_order", "created_at")
        read_only_fields = ("id", "created_at")


class MuseumMemberSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    role_label = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    is_owner = serializers.SerializerMethodField()

    class Meta:
        model = MuseumMember
        fields = (
            "id",
            "user",
            "user_name",
            "email",
            "role",
            "role_label",
            "permissions",
            "is_owner",
            "is_active",
            "created_at",
        )
        read_only_fields = ("id", "user", "created_at")

    def get_role_label(self, obj):
        from .permissions import role_label

        return role_label(obj.role)

    def get_permissions(self, obj):
        from .permissions import effective_role_permissions

        return sorted(effective_role_permissions(obj.museum, obj.role))

    def get_is_owner(self, obj):
        return obj.museum.owner_id == obj.user_id


class MuseumInvitationSerializer(serializers.ModelSerializer):
    role_label = serializers.SerializerMethodField()
    invited_by_name = serializers.SerializerMethodField()
    expired = serializers.SerializerMethodField()

    class Meta:
        model = MuseumInvitation
        fields = (
            "id",
            "email",
            "role",
            "role_label",
            "status",
            "expired",
            "expires_at",
            "accepted_at",
            "revoked_at",
            "invited_by",
            "invited_by_name",
            "created_at",
        )
        read_only_fields = fields

    def get_role_label(self, obj):
        from .permissions import role_label

        return role_label(obj.role)

    def get_invited_by_name(self, obj):
        if not obj.invited_by:
            return None
        return obj.invited_by.name

    def get_expired(self, obj):
        return obj.is_expired


class MuseumInvitationCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=MuseumMember.Role.choices)


class MuseumMemberRoleUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MuseumMember.Role.choices)


class MuseumRolePermissionsUpdateSerializer(serializers.Serializer):
    permissions = serializers.ListField(
        child=serializers.CharField(max_length=80), allow_empty=True
    )

    def validate_permissions(self, value):
        from .permissions import PERMISSION_LABELS

        unknown = sorted(set(value) - set(PERMISSION_LABELS))
        if unknown:
            raise serializers.ValidationError(
                f"Permissions inconnues : {', '.join(unknown)}"
            )
        return sorted(set(value))


class InvitationAcceptSerializer(serializers.Serializer):
    password = serializers.CharField(required=False, allow_blank=False, min_length=8)
    display_name = serializers.CharField(required=False, allow_blank=True, max_length=160)


class CollectionSerializer(serializers.ModelSerializer):
    artworks_count = serializers.SerializerMethodField()

    class Meta:
        model = Collection
        fields = ("id", "museum", "name", "slug", "description", "sort_order", "artworks_count", "created_at")
        read_only_fields = ("id", "museum", "slug", "artworks_count", "created_at")

    def get_artworks_count(self, obj):
        return obj.artworks.count()


class ArtworkMediaSerializer(serializers.ModelSerializer):
    file = serializers.FileField(write_only=True, required=False)
    file_url = serializers.SerializerMethodField()
    embedding_ready = serializers.SerializerMethodField()

    class Meta:
        model = ArtworkMedia
        fields = (
            "id",
            "file",
            "file_url",
            "kind",
            "title",
            "alt_text",
            "caption",
            "mime",
            "size",
            "sort_order",
            "is_cover",
            "embedding_ready",
            "provider",
            "model_version",
            "embedding_error",
            "indexed_at",
            "created_at",
        )
        read_only_fields = (
            "id",
            "file_url",
            "kind",
            "mime",
            "size",
            "embedding_ready",
            "provider",
            "model_version",
            "embedding_error",
            "indexed_at",
            "created_at",
        )

    def get_file_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(obj.file.url) if request else obj.file.url

    def get_embedding_ready(self, obj):
        return bool(
            obj.embedding
            and len(obj.embedding) == 512
            and obj.visual_entries.exists()
        )


class ArtworkSerializer(serializers.ModelSerializer):
    collection_id = serializers.UUIDField(required=False, allow_null=True)
    collection_name = serializers.CharField(source="collection.name", read_only=True)
    media = ArtworkMediaSerializer(many=True, read_only=True)
    cover_url = serializers.SerializerMethodField()
    visit_count = serializers.SerializerMethodField()

    class Meta:
        model = Artwork
        fields = (
            "id",
            "museum",
            "collection_id",
            "collection_name",
            "title",
            "slug",
            "inventory_number",
            "short_description",
            "description",
            "history",
            "origin",
            "period",
            "creator",
            "materials",
            "dimensions",
            "status",
            "is_featured",
            "content_blocks",
            "media",
            "cover_url",
            "visit_count",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "id",
            "museum",
            "slug",
            "collection_name",
            "media",
            "cover_url",
            "visit_count",
            "created_at",
            "updated_at",
        )

    def get_cover_url(self, obj):
        media = (
            obj.media.filter(kind=ArtworkMedia.Kind.IMAGE, is_cover=True).first()
            or obj.media.filter(kind=ArtworkMedia.Kind.IMAGE).first()
        )
        if not media or not media.file:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(media.file.url) if request else media.file.url

    def get_visit_count(self, obj):
        return obj.visits.count()

    def validate(self, attrs):
        museum = self.context.get("museum")
        if museum is None:
            raise serializers.ValidationError("Musée requis.")
        collection = None
        if "collection_id" in attrs:
            collection_id = attrs.pop("collection_id")
            if collection_id:
                collection = Collection.objects.filter(pk=collection_id, museum=museum).first()
                if collection is None:
                    raise serializers.ValidationError(
                        {"collection_id": "Cette catégorie n'appartient pas au musée."}
                    )
        elif self.instance is not None:
            collection = self.instance.collection
        attrs["collection"] = collection
        if "content_blocks" in attrs:
            blocks = attrs["content_blocks"]
            if not isinstance(blocks, list):
                raise serializers.ValidationError(
                    {"content_blocks": "Une liste de blocs est attendue."}
                )
        return attrs
