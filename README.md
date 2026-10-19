# Chimi Events — plateforme de réservation événementielle

> **État du projet : Phase 2 terminée (backend métier).** L'API couvre tout le métier et est vérifiée par des tests automatisés : catalogue, disponibilités, demandes sans compte, suivi sécurisé, confirmation avec contrôle du stock, devis, factures, avoirs, paiements, courriels, tableau de bord. **Les écrans (site public et administration) ne sont pas encore développés** : ils arrivent en phases 3 et 4. Voir [l'avancement](#avancement).

Application web destinée à une entreprise de services événementiels : location de matériel et de mobilier, décoration sur place et autres prestations configurables. Les clients composent une demande sans créer de compte ; l'entreprise la valide après un échange téléphonique, puis gère réservations, stock, devis, factures et statistiques depuis une administration pensée pour des utilisateurs non techniciens.

## Documentation

- [Phase 0 — audit, décisions, risques et plan](docs/00-audit-et-plan.md)
- [Architecture](docs/architecture.md)
- [Modèle de données et cycle de vie des demandes](docs/modele-de-donnees.md)
- [Journal des décisions techniques](docs/decisions.md)
- [Problèmes connus et points de vigilance](docs/problemes-connus.md)
- [API : conventions et principales routes](docs/api.md) — référence complète dans Swagger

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

Le script demande le nom, l'adresse e-mail et le mot de passe (12 caractères minimum, saisie masquée : le mot de passe n'apparaît ni à l'écran, ni dans l'historique, ni dans un fichier). En production, après `npm run build` : `node apps/api/dist/scripts/create-admin.js`.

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

| Adresse                        | Contenu                                              |
| ------------------------------ | ---------------------------------------------------- |
| http://localhost:5173          | Site web (les appels `/api` sont relayés vers l'API) |
| http://localhost:3000/api/v1   | API REST                                             |
| http://localhost:3000/api/docs | Documentation Swagger (désactivée en production)     |
| http://localhost:8025          | Mailpit : courriels interceptés en développement     |

Les courriels (accusés de réception, changements de statut, devis) sont mis en file d'attente en base puis envoyés toutes les 15 secondes ; en développement, ils arrivent dans Mailpit et jamais chez de vrais destinataires.

## Commandes de vérification

| Commande                   | Rôle                                                                |
| -------------------------- | ------------------------------------------------------------------- |
| `npm run build`            | Construit le paquet partagé, l'API puis le site                     |
| `npm run lint`             | ESLint sur tout le dépôt                                            |
| `npm run format:check`     | Vérifie le formatage Prettier (`npm run format` pour corriger)      |
| `npm run typecheck`        | Vérification des types dans chaque espace de travail                |
| `npm test`                 | Tests unitaires (paquet partagé, API, site) — sans base de données  |
| `npm run test:integration` | Tests d'intégration et de bout en bout de l'API sur la base de test |

Les tests d'intégration utilisent **exclusivement** la base désignée par `DATABASE_URL_TEST` (`chimi_test`, créée automatiquement par Docker Compose) ; ils refusent de s'exécuter si elle est absente ou identique à la base de développement.

## Structure

```
apps/api          API NestJS (prisma/ : schéma et migrations)
apps/web          Site public et, à venir, administration
packages/shared   Règles et libellés partagés
docs/             Documentation de conception
docker/           Scripts d'initialisation de PostgreSQL
```

## Avancement

| Phase                      | État        | Contenu vérifié                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 — Audit et planification | ✅ Terminée | Documentation de conception                                                                                                                                                                                                                                                                                                         |
| 1 — Fondations             | ✅ Terminée | Build, lint, formatage, 51 tests automatisés, API ↔ PostgreSQL, site ↔ API via proxy, Swagger, affichage mobile                                                                                                                                                                                                                     |
| 2 — Backend métier         | ✅ Terminée | API complète (74 routes documentées dans Swagger) ; 98 tests de l'API (35 unitaires, 63 d'intégration sur PostgreSQL) et 27 du paquet partagé, dont : confirmations simultanées, factures immuables en base, accès refusé sur toutes les routes d'administration ; PDF et tableau de bord vérifiés sur les données de démonstration |
| 3 — Interface publique     | ⏳ À faire  |                                                                                                                                                                                                                                                                                                                                     |
| 4 — Administration         | ⏳ À faire  |                                                                                                                                                                                                                                                                                                                                     |
| 5 — Intégration et E2E     | ⏳ À faire  |                                                                                                                                                                                                                                                                                                                                     |
| 6 — Livraison              | ⏳ À faire  |                                                                                                                                                                                                                                                                                                                                     |
