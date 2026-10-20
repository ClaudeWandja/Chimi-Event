#!/bin/sh
# Démarrage de l'API en production : applique les migrations en attente, puis lance le serveur.
# Les migrations sont transactionnelles et sans effet si la base est déjà à jour.
set -e

echo "Application des migrations de la base de données…"
node /app/node_modules/prisma/build/index.js migrate deploy

exec node dist/src/main.js
