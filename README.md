# Chimi Events — plateforme de réservation événementielle

> **État du projet : Phase 6 terminée (livraison).** Le site public et l'administration sont fonctionnels de bout en bout, vérifiés automatiquement (198 tests, dont 8 parcours dans un vrai navigateur) et prêts à être mis en ligne avec Docker : voir le [guide de mise en ligne](docs/deploiement.md), la [liste de contrôle de sécurité](docs/securite.md) et le [guide de l'administration](docs/guide-administration.md) pour l'équipe. Restent à décider : l'hébergeur, le fournisseur de courriel et l'activation du paiement en ligne (Stripe).

Application web destinée à une entreprise de services événementiels : location de matériel et de mobilier, décoration sur place et autres prestations configurables. Les clients composent une demande sans créer de compte ; l'entreprise la valide après un échange téléphonique, puis gère réservations, stock, devis, factures et statistiques depuis une administration pensée pour des utilisateurs non techniciens.

## Documentation

- [Phase 0 — audit, décisions, risques et plan](docs/00-audit-et-plan.md)
- [Architecture](docs/architecture.md)
- [Modèle de données et cycle de vie des demandes](docs/modele-de-donnees.md)
- [Journal des décisions techniques](docs/decisions.md)
- [Problèmes connus et points de vigilance](docs/problemes-connus.md)
- [API : conventions et principales routes](docs/api.md) — référence complète dans Swagger
- [Sécurité, Loi 25 et liste de contrôle avant la mise en production](docs/securite.md)
- [Mise en ligne, mises à jour et sauvegardes](docs/deploiement.md)
- [Guide de vérification manuelle](docs/guide-verification.md)
- [Guide de l'administration (pour l'équipe)](docs/guide-administration.md)

## Stack

| Partie       | Technologies                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Site web     | React 19, TypeScript 6 (strict), Vite 8, React Router 8, TanStack Query, React Hook Form + Zod, Tailwind CSS 4          |
| API          | NestJS 12 (ESM), Prisma 7 (adaptateur `pg`), PostgreSQL 17, Swagger/OpenAPI, class-validator, Helmet, @nestjs/throttler |
| Code partagé | `packages/shared` : statuts, libellés, transitions autorisées, calculs de montants                                      |
| Tests        | Jest + Supertest (API), Vitest + Testing Library (site et code partagé), Playwright (à venir)                           |
| Outils       | npm workspaces, ESLint, Prettier, Docker Compose, GitHub Actions                                                        |

## Prérequis

- **Node.js 24** (voir `.nvmrc`) et **npm 11**
- **Docker Desktop** démarré (fournit PostgreSQL et Mailpit)

## Installation

```bash
npm ci
```

```bash
cp .env.example .env
```

Ouvrez ensuite `.env` et remplacez au minimum `POSTGRES_PASSWORD` (et le mot de passe dans `DATABASE_URL` / `DATABASE_URL_TEST`) ainsi que `COOKIE_SECRET`. Pour générer une valeur aléatoire :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Démarrez la base de données et le serveur de courriel de développement :

```bash
npm run db:up
```

Appliquez les migrations :

```bash
npm run db:migrate -w @chimi/api
```

## Premier compte administrateur

Aucun compte n'est créé automatiquement. Dans un terminal :

```bash
npm run admin:create -w @chimi/api
```

Le script demande le nom, l'adresse e-mail et le mot de passe (12 caractères minimum, saisie masquée : le mot de passe n'apparaît ni à l'écran, ni dans l'historique, ni dans un fichier). En production (Docker) : voir [la mise en ligne](docs/deploiement.md#créer-le-premier-compte-administrateur).

## Données de démonstration (développement uniquement)

```bash
npm run db:seed:demo -w @chimi/api
```

Charge un catalogue, des clients et des demandes **fictifs** (domaine `example.test`, numéros 555-01xx réservés à la fiction) et active le **mode démonstration** (bandeau dans l'administration). Le script refuse de s'exécuter en production ou sur une base contenant déjà des demandes réelles. Compte : `demo@chimi-events.test`, mot de passe : variable `DEMO_ADMIN_PASSWORD` de `.env` (ou mot de passe aléatoire affiché une fois).

> PostgreSQL est exposé sur le port **5433** de la machine (et non 5432) pour ne pas entrer en conflit avec une installation locale de PostgreSQL. Modifiable via `POSTGRES_PORT` dans `.env`.

## Lancement en développement

```bash
npm run dev
```

| Adresse                        | Contenu                                                 |
| ------------------------------ | ------------------------------------------------------- |
| http://localhost:5173          | Site public (les appels `/api` sont relayés vers l'API) |
| http://localhost:5173/admin    | Administration (connexion requise)                      |
| http://localhost:3000/api/v1   | API REST                                                |
| http://localhost:3000/api/docs | Documentation Swagger (désactivée en production)        |
| http://localhost:8025          | Mailpit : courriels interceptés en développement        |

Les courriels (accusés de réception, changements de statut, devis) sont mis en file d'attente en base puis envoyés toutes les 15 secondes ; en développement, ils arrivent dans Mailpit et jamais chez de vrais destinataires.

## Commandes de vérification

| Commande                   | Rôle                                                                             |
| -------------------------- | -------------------------------------------------------------------------------- |
| `npm run build`            | Construit le paquet partagé, l'API puis le site                                  |
| `npm run lint`             | ESLint sur tout le dépôt                                                         |
| `npm run format:check`     | Vérifie le formatage Prettier (`npm run format` pour corriger)                   |
| `npm run typecheck`        | Vérification des types dans chaque espace de travail                             |
| `npm test`                 | Tests unitaires (paquet partagé, API, site) — sans base de données               |
| `npm run test:integration` | Tests d'intégration et de bout en bout de l'API sur la base de test              |
| `npm run test:e2e`         | Construit le projet puis rejoue les 6 parcours exigés dans Chromium (Playwright) |

Les tests d'intégration utilisent **exclusivement** la base désignée par `DATABASE_URL_TEST` (`chimi_test`, créée automatiquement par Docker Compose) ; ils refusent de s'exécuter si elle est absente ou identique à la base de développement.

Les tests navigateur (`npm run test:e2e`) démarrent eux-mêmes l'API compilée (port 3100) et le site construit (port 4173) sur la base `DATABASE_URL_E2E` (`chimi_e2e`), entièrement réinitialisée à chaque exécution avec un jeu de données connu. Première fois : `npx playwright install chromium`. Si votre volume Docker existait avant la phase 5, créez la base une fois : `docker compose exec postgres createdb -U chimi chimi_e2e`.

## Structure

```
apps/api          API NestJS (prisma/ : schéma et migrations)
apps/web          Site public (public-site/) et administration (admin/, chargée à part)
packages/shared   Règles et libellés partagés
docs/             Documentation de conception
docker/           PostgreSQL (développement), démarrage de l'API et Caddy (production)
scripts/          Démarrage en développement, sauvegarde et restauration
tests/e2e/        Parcours Playwright
```

## Avancement

| Phase                      | État        | Contenu vérifié                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — Audit et planification | ✅ Terminée | Documentation de conception                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 1 — Fondations             | ✅ Terminée | Build, lint, formatage, 51 tests automatisés, API ↔ PostgreSQL, site ↔ API via proxy, Swagger, affichage mobile                                                                                                                                                                                                                                                                                                                                                                       |
| 2 — Backend métier         | ✅ Terminée | API complète (74 routes documentées dans Swagger) ; 98 tests de l'API (35 unitaires, 63 d'intégration sur PostgreSQL) et 27 du paquet partagé, dont : confirmations simultanées, factures immuables en base, accès refusé sur toutes les routes d'administration ; PDF et tableau de bord vérifiés sur les données de démonstration                                                                                                                                                   |
| 3 — Interface publique     | ✅ Terminée | Accueil, catalogue (recherche, filtres, pagination), fiches, « Ma demande » (estimation, disponibilité indicative), formulaire en 3 étapes, confirmation, suivi par lien ou référence + e-mail, confidentialité (Loi 25) ; 47 tests Vitest/Testing Library ; parcours complet vérifié dans le navigateur (ordinateur et mobile 375 px, sans débordement), courriels reçus dans Mailpit                                                                                                |
| 4 — Administration         | ✅ Terminée | Connexion, tableau de bord « À faire aujourd’hui », demandes et réservations (fiche tout-en-un, confirmation avec appel téléphonique et contrôle du stock), services et matériel (photos, calendrier), clients, devis, factures, avoirs, paiements, statistiques, paramètres (taxes, fermetures, comptes, courriels, journal) ; 12 tests Vitest dédiés ; parcours vérifié dans le navigateur (dont refus faute de stock puis confirmation), aucun débordement en mobile               |
| 5 — Intégration et E2E     | ✅ Terminée | 8 tests Playwright (les 6 parcours exigés : catalogue, demande sans compte et suivi, réception dans l'administration, connexion, confirmation et refus, refus d'une réservation faute de stock) sur API et PostgreSQL réels ; revue des permissions et de la sécurité ([docs/securite.md](docs/securite.md)) ; anonymisation Loi 25 (automatique et à la demande) ; au total 198 tests automatisés (28 partagés, 37 unitaires et 66 d'intégration de l'API, 59 du site, 8 navigateur) |
| 6 — Livraison              | ✅ Terminée | Images Docker de production (API non privilégiée, site servi par Caddy avec HTTPS automatique et en-têtes de sécurité), pile `docker-compose.prod.yml` démarrée et vérifiée en local (migrations, santé, CSP sans erreur, création du premier compte, administration), sauvegarde et restauration testées par un aller-retour ; guides de mise en ligne, de vérification manuelle et d'utilisation                                                                                    |
