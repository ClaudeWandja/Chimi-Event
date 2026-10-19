# Chimi Events — plateforme de réservation événementielle

> **État du projet : Phase 0 terminée (audit et planification).** L'application n'est pas encore développée : le dépôt contient la structure du monorepo et la documentation de conception. Aucune fonctionnalité n'est encore livrée.

Application web destinée à une entreprise de services événementiels : location de matériel et de mobilier, décoration sur place et autres prestations configurables. Les clients composent une demande sans créer de compte ; l'entreprise la valide après un échange téléphonique, puis gère réservations, stock, devis, factures et statistiques depuis une administration pensée pour des utilisateurs non techniciens.

## Documentation

- [Phase 0 — audit, décisions, risques et plan](docs/00-audit-et-plan.md)
- [Architecture](docs/architecture.md)
- [Modèle de données et cycle de vie des demandes](docs/modele-de-donnees.md)

## Stack prévue

React 19 · TypeScript 6 (strict) · Vite 8 · React Router 8 · TanStack Query · React Hook Form + Zod · Tailwind CSS 4 · Recharts — NestJS 12 · Prisma 7 · PostgreSQL · Swagger — Jest · Vitest · Playwright — Docker Compose · GitHub Actions.

## Prérequis

- Node.js 24 (voir `.nvmrc`) et npm 11
- Docker Desktop (PostgreSQL et Mailpit pour le développement)

Les instructions d'installation et de lancement seront ajoutées en Phase 1.
