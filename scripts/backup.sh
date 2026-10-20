#!/bin/sh
# Sauvegarde de production : base PostgreSQL (format compressé pg_dump) + photos téléversées.
# À lancer sur le serveur depuis le dossier du projet, idéalement chaque nuit (cron) :
#   0 3 * * * cd /opt/chimi-events && ./scripts/backup.sh >> backups/backup.log 2>&1
# Les fichiers produits contiennent des renseignements personnels : copiez-les chiffrés hors du serveur
# (voir docs/deploiement.md, « Sauvegardes »). Les sauvegardes de plus de KEEP_DAYS jours sont supprimées.
set -eu

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.production"
DEST="${BACKUP_DIR:-backups}"
KEEP_DAYS="${KEEP_DAYS:-30}"
STAMP="$(date +%Y-%m-%d_%H%M)"

mkdir -p "$DEST"
chmod 700 "$DEST"
umask 077

echo "[$STAMP] Sauvegarde de la base…"
$COMPOSE exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$DEST/base_$STAMP.dump"

echo "[$STAMP] Sauvegarde des photos…"
$COMPOSE exec -T api tar -C /data -czf - uploads > "$DEST/photos_$STAMP.tar.gz"

# Une sauvegarde vide signale un problème : on échoue bruyamment.
for f in "$DEST/base_$STAMP.dump" "$DEST/photos_$STAMP.tar.gz"; do
  [ -s "$f" ] || { echo "ERREUR : $f est vide" >&2; exit 1; }
done

find "$DEST" -name 'base_*.dump' -mtime +"$KEEP_DAYS" -delete
find "$DEST" -name 'photos_*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "[$STAMP] Sauvegarde terminée : $DEST/base_$STAMP.dump, $DEST/photos_$STAMP.tar.gz"
