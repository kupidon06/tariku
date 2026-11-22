#!/bin/sh
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

if [ "${TARIKU_SEED_DEMO:-1}" = "1" ]; then
  python manage.py seed_demo
  python manage.py seed_booking_demo || true
fi

if [ "${TARIKU_INDEX_ON_START:-0}" = "1" ]; then
  python manage.py index_visual --force || true
fi

exec "$@"
