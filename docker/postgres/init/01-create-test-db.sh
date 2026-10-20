#!/bin/sh
# Crée les bases dédiées aux tests automatisés (isolées des données de développement) :
# - chimi_test : tests d'intégration de l'API (Jest)
# - chimi_e2e  : tests de bout en bout dans le navigateur (Playwright)
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE DATABASE chimi_test OWNER "$POSTGRES_USER";
  CREATE DATABASE chimi_e2e OWNER "$POSTGRES_USER";
EOSQL
