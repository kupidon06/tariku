from django.db import migrations
from django.utils.text import slugify


def create_default_sites(apps, schema_editor):
    Museum = apps.get_model("tariku", "Museum")
    CMSSite = apps.get_model("cms", "CMSSite")

    for museum in Museum.objects.all().iterator():
        if CMSSite.objects.filter(museum_id=museum.id, is_default=True).exists():
            continue
        base = museum.slug or slugify(museum.display_name) or "site"
        slug = base
        number = 2
        while CMSSite.objects.filter(slug=slug).exists():
            slug = f"{base}-{number}"
            number += 1
        CMSSite.objects.create(
            museum_id=museum.id,
            name=museum.display_name,
            slug=slug,
            is_default=True,
            status="ACTIVE",
        )


class Migration(migrations.Migration):
    dependencies = [
        ("cms", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(create_default_sites, migrations.RunPython.noop),
    ]
