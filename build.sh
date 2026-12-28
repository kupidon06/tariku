#!/usr/bin/env bash
# ============================================================
# build.sh — Déploiement production TARIKU (tariku.djengoo.com)
#
# - synchronise le dépôt sur origin/main ;
# - construit et démarre la stack avec l'override docker-compose.prod.yml,
#   qui attache tariku-web au réseau interne djengoo-network ;
# - redémarre le gateway central s'il est présent dans ../central_nginx ;
# - vérifie la route publique https://tariku.djengoo.com.
#
# Prérequis :
#   - fichier .env.prod à la racine (copier .env.prod.example) ;
#   - réseau Docker externe djengoo-network.
#
# Utilisation :
#   ./build.sh
# ============================================================
set -euo pipefail

cd "$(dirname "$0")"

COMPOSE_FILES=(-f docker-compose.yml -f docker-compose.prod.yml)
ENV_FILE="${TARIKU_ENV_FILE:-.env.prod}"

echo "=== 1. Vérification de l'environnement ==="
if [ ! -f "$ENV_FILE" ]; then
  echo "ERREUR : $ENV_FILE introuvable." >&2
  echo "Copie .env.prod.example vers $ENV_FILE puis renseigne les secrets." >&2
  exit 1
fi

if ! docker network inspect djengoo-network >/dev/null 2>&1; then
  echo "Réseau Docker djengoo-network absent : création..."
  docker network create djengoo-network >/dev/null
fi

echo "=== 2. Synchronisation du code (git) ==="
git fetch origin
git reset --hard origin/main

echo "=== 3. Build et démarrage de la stack TARIKU ==="
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" config -q
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" build
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" up -d --force-recreate --remove-orphans

echo "=== 4. Vérification du réseau djengoo-network ==="
docker inspect tariku-web \
  --format 'tariku-web : {{range $n, $c := .NetworkSettings.Networks}}{{ $n }} ip={{$c.IPAddress}} aliases={{$c.Aliases}} {{end}}' \
  || true
if ! docker inspect tariku-web \
  --format '{{range $n, $c := .NetworkSettings.Networks}}{{println $n}}{{end}}' \
  | grep -qx 'djengoo-network'; then
  echo "ERREUR : tariku-web n'est pas attaché à djengoo-network." >&2
  exit 1
fi

echo "=== 5. Redémarrage du gateway central ==="
if [ -d ../central_nginx ] && [ -f ../central_nginx/docker-compose.yml ]; then
  (cd ../central_nginx && docker compose up -d --force-recreate nginx)
  if docker ps --format '{{.Names}}' | grep -qx 'djengoo-gateway'; then
    docker exec djengoo-gateway nginx -t
  fi
else
  echo "central_nginx introuvable dans ../central_nginx : gateway non redémarré."
fi

echo "=== 6. Indexation visuelle ==="
vision_ready=0
for _ in $(seq 1 45); do
  if docker exec tariku-vision python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8010/health').read()" >/dev/null 2>&1; then
    vision_ready=1
    break
  fi
  sleep 2
done
if [ "$vision_ready" = "1" ]; then
  echo "Service vision prêt : indexation des médias manquants..."
  docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" exec -T tariku-api \
    python manage.py index_visual || true
else
  echo "ATTENTION : tariku-vision ne répond pas sur /health (voir : docker compose logs tariku-vision)." >&2
fi

echo "=== 7. Vérifications HTTP ==="
docker compose "${COMPOSE_FILES[@]}" --env-file "$ENV_FILE" ps
curl -sS -o /dev/null -w "tariku.djengoo.com : %{http_code}\n" https://tariku.djengoo.com/ || true
curl -sS -o /dev/null -w "health : %{http_code}\n" https://tariku.djengoo.com/health || true

echo ""
echo "=== Déploiement TARIKU terminé ==="
echo "Vérifie ensuite : https://tariku.djengoo.com"
