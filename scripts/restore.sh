#!/bin/sh
# Restauration d'une sauvegarde produite par scripts/backup.sh — REMPLACE les données actuelles.
#   ./scripts/restore.sh backups/base_2026-10-20_0300.dump backups/photos_2026-10-20_0300.tar.gz
set -eu

DUMP="${1:?Indiquez le fichier base_*.dump}"
PHOTOS="${2:-}"
COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"

[ -s "$DUMP" ] || { echo "Fichier introuvable ou vide : $DUMP" >&2; exit 1; }
printf 'Les données actuelles seront remplacées par %s. Tapez RESTAURER pour confirmer : ' "$DUMP"
read -r answer
[ "$answer" = "RESTAURER" ] || { echo "Annulé."; exit 1; }

echo "Arrêt de l'API pendant la restauration…"
$COMPOSE stop api
$COMPOSE exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --single-transaction' < "$DUMP"

if [ -n "$PHOTOS" ]; then
  [ -s "$PHOTOS" ] || { echo "Fichier introuvable ou vide : $PHOTOS" >&2; exit 1; }
  $COMPOSE run --rm --no-deps -T --entrypoint sh api -c 'rm -rf /data/uploads/* && tar -C /data -xzf -' < "$PHOTOS"
fi

$COMPOSE start api
echo "Restauration terminée."
