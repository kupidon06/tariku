from django.db import migrations


def migrate_manager_to_admin(apps, schema_editor):
    MuseumMember = apps.get_model("tariku", "MuseumMember")
    MuseumMember.objects.filter(role="MANAGER").update(role="ADMIN")


def reverse(apps, schema_editor):
    # Les anciens MANAGER ne peuvent pas être distingués des ADMIN après
    # migration ; on ne rétablit pas un rôle ambigu.
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("tariku", "0006_alter_museummember_role_museumsettings_and_more"),
    ]

    operations = [
        migrations.RunPython(migrate_manager_to_admin, reverse),
    ]
