#!/bin/sh
# Crée la base dédiée aux tests automatisés (isolée des données de développement).
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE DATABASE chimi_test OWNER "$POSTGRES_USER";
EOSQL
