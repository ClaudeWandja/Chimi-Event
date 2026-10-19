# Phase 0 — Audit de l'existant et plan d'implémentation

_Date de l'audit : 19 octobre 2026_

## 1. État du dépôt

| Élément                   | Constat                                                              |
| ------------------------- | -------------------------------------------------------------------- |
| Dépôt Git                 | Initialisé, branche `main`, **aucun commit**, aucun remote configuré |
| Fichiers existants        | Aucun (dossier vide hormis `.git`)                                   |
| Code existant à préserver | Aucun — rien n'a été supprimé ni remplacé                            |

## 2. Environnement de développement

| Outil             | Version constatée                         | Remarque                                                                                               |
| ----------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Système           | Windows 11 Home                           | Shells PowerShell 7 et Git Bash disponibles                                                            |
| Node.js           | 24.21.0                                   | Compatible avec toute la stack retenue                                                                 |
| npm               | 11.19.0                                   | Utilisé comme gestionnaire de paquets (workspaces). pnpm/yarn absents : on n'ajoute pas d'outil global |
| Git               | 2.55.0                                    | —                                                                                                      |
| Docker / Compose  | 29.7.2 / v5.5.1 (Docker Desktop installé) | **Le moteur Docker n'est pas démarré** (voir risques)                                                  |
| PostgreSQL local  | Absent                                    | Fourni par Docker Compose                                                                              |
| GitHub CLI (`gh`) | Absent                                    | Non indispensable : la CI est un fichier versionné                                                     |

## 3. Versions des dépendances (vérifiées sur le registre npm le 19/10/2026)

Les versions ont été lues avec `npm view`, pas supposées. Les choix s'écartent du tag `latest` quand celui-ci n'est pas une version stable ou casse la compatibilité.

| Domaine                | Paquet                                                   | Version retenue        | Justification                                                                                                    |
| ---------------------- | -------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Langage                | `typescript`                                             | **6.0.x**              | `latest` = 7.0.2, mais `typescript-eslint` exige `<6.1` et `ts-jest` `<7`. TS 6.0 est stable et supporté partout |
| Backend                | `@nestjs/*`                                              | 12.2.x                 | Stable. **NestJS 12 est publié en ESM uniquement** (voir §5)                                                     |
| ORM                    | `prisma`, `@prisma/client`, `@prisma/adapter-pg`         | **7.10.x**             | Le tag `latest` de `prisma` pointe sur `8.0.0-rc.23` (release candidate) : on reste sur la 7.10 stable           |
| Validation API         | `class-validator` / `class-transformer`                  | 0.15.x / dernière      | Approche DTO native de NestJS                                                                                    |
| Documentation API      | `@nestjs/swagger`                                        | 12.0.x                 | OpenAPI 3                                                                                                        |
| Sécurité               | `argon2`, `helmet`, `@nestjs/throttler`, `cookie-parser` | 0.45 / 8.3 / 6.7 / 1.4 | Hachage argon2id, en-têtes HTTP, limitation de débit                                                             |
| Tests API              | `jest` + `@swc/jest`, `supertest`                        | 30.5 / 0.2             | Validé par un spike (§5)                                                                                         |
| Frontend               | `react`, `react-dom`                                     | 19.3.x                 | —                                                                                                                |
| Build                  | `vite`, `@vitejs/plugin-react`                           | 8.3.x / 6.1.x          | —                                                                                                                |
| Routage                | `react-router`                                           | 8.4.x                  | Exige Node ≥ 22.22 (OK)                                                                                          |
| Données serveur        | `@tanstack/react-query`                                  | 5.x                    | Cache, états de chargement/erreur uniformes                                                                      |
| Formulaires            | `react-hook-form` + `zod`                                | 7.90 / 4.6             | —                                                                                                                |
| Styles                 | `tailwindcss` + `@tailwindcss/vite`                      | 4.3.x                  | Jetons de design centralisés dans un seul fichier CSS                                                            |
| Composants accessibles | `@radix-ui/react-*`                                      | 1.x                    | Dialogues, menus, onglets accessibles au clavier                                                                 |
| Icônes                 | `lucide-react`                                           | 1.x                    | Toujours accompagnées d'un libellé                                                                               |
| Graphiques             | `recharts`                                               | 3.10.x                 | —                                                                                                                |
| Tests web              | `vitest` + Testing Library                               | 5.0.x                  | —                                                                                                                |
| E2E                    | `@playwright/test`                                       | 1.64.x                 | —                                                                                                                |
| Qualité                | `eslint` + `typescript-eslint`, `prettier`               | 10.x / 8.71 / 3.9      | —                                                                                                                |
| PDF                    | `pdfkit`                                                 | 0.20.x                 | Génération côté serveur, sans service externe                                                                    |
| Courriel               | `nodemailer`                                             | 10.x                   | SMTP configurable ; **Mailpit** en développement                                                                 |

## 4. Décisions d'architecture (résumé)

Le détail est dans [architecture.md](architecture.md) et [modele-de-donnees.md](modele-de-donnees.md).

1. **Monorepo npm workspaces** : `apps/api` (NestJS), `apps/web` (React), `packages/shared` (énumérations, libellés de statuts, règles de transition, calculs monétaires partagés). Le schéma Prisma vit dans `apps/api/prisma` (et non à la racine) car seul l'API y accède.
2. **Un seul catalogue** (`Offering`) avec un type `RENTAL` (matériel, mobilier, décor loué — avec stock) ou `SERVICE` (prestation sur place — avec capacité par jour et temps de préparation/démontage). Les menus « Services » et « Matériel » sont deux vues filtrées de la même table : le stock est donc centralisé.
3. **Une demande = une réservation potentielle** (`BookingRequest`). Une « réservation » est une demande au statut `Confirmée` ou `Terminée`. Pas de copie de données entre deux tables, donc pas d'incohérence.
4. **La confirmation est toujours humaine** et exige que l'administrateur coche « J'ai confirmé les détails par téléphone avec le client ». Le contrôle de disponibilité est fait **côté serveur, dans une transaction avec verrouillage des lignes** du catalogue concernées.
5. **Suivi client sécurisé** : la référence lisible (`CHM-7KQ2-9XHD`) ne suffit pas. Le suivi se fait par un **lien contenant un jeton aléatoire de 256 bits** (seul son hachage SHA-256 est stocké), ou par référence + adresse e-mail. La page de suivi n'affiche que des données non sensibles.
6. **Authentification admin par session serveur** : cookie `httpOnly`, `Secure`, `SameSite=Strict`, jeton opaque haché en base (révocable), mot de passe argon2id, verrouillage temporaire après échecs répétés, limitation de débit.
7. **Notifications via une file d'envoi en base** (« outbox ») : l'enregistrement d'une demande ne dépend jamais de la disponibilité du serveur de courriel ; un traitement périodique envoie et réessaie.
8. **Factures immuables une fois émises** : numérotation séquentielle sans trou par année, corrections uniquement par **avoir** (facture d'annulation) puis nouvelle facture.
9. **Paiements** : suivi manuel des paiements reçus (comptant, virement Interac, chèque…) + interface `PaymentProvider` prête pour **Stripe** (prestataire retenu). Aucun prestataire n'est activé par défaut ; aucun paiement n'est présenté comme réussi sans confirmation.
10. **Montants en unités mineures entières** (cents de dollar canadien), devise configurable dans les paramètres. **Plusieurs taxes par document** (TPS + TVQ au Québec), taux exprimés en millionièmes pour représenter exactement 9,975 %.
11. **Identité provisoire** : nom affiché par défaut « Chimi Events » (repris du nom du dossier du projet), entièrement modifiable dans Paramètres. Aucune coordonnée réelle n'est inventée : adresse, téléphone et identifiants légaux sont des valeurs d'exemple explicitement marquées comme telles.

## 5. Spike technique réalisé : NestJS 12 (ESM) + Jest

NestJS 12 n'est distribué qu'en modules ES. Un test d'injection de dépendances a été exécuté dans un dossier temporaire (hors dépôt) :

- `jest` 30.5.2 + `@swc/jest` (décorateurs + métadonnées) sans option → **échec** (`Must use import to load ES Module`).
- Même configuration avec `NODE_OPTIONS=--experimental-vm-modules` → **succès** (1 test passé).

Décision : on conserve NestJS 12 et Jest ; les scripts de test de l'API positionnent `--experimental-vm-modules`. Solution de repli documentée si un problème bloquant apparaît : NestJS 11 (tag `legacy`, CommonJS).

## 6. Risques techniques et mesures

| #   | Risque                                       | Impact                                                     | Mesure                                                                                                                                                                                           |
| --- | -------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | **Docker n'est pas démarré** sur la machine  | Pas de PostgreSQL → tests d'intégration et E2E impossibles | Démarrer Docker Desktop. Le reste (unitaires, front) avance sans. Si Docker reste indisponible, documenter précisément les tests non exécutés                                                    |
| R2  | NestJS 12 ESM + Jest (mode VM expérimental)  | Tests fragiles                                             | Spike concluant ; repli NestJS 11 documenté                                                                                                                                                      |
| R3  | Confirmations simultanées dépassant le stock | Surréservation                                             | Transaction + `SELECT … FOR UPDATE` sur les articles concernés, triés par id (pas d'interblocage) + numéro de version optimiste sur la demande. Test d'intégration avec confirmations parallèles |
| R4  | Énumération des références de suivi          | Fuite de données personnelles                              | Jeton 256 bits haché, limitation de débit, réponses identiques en cas d'échec, données masquées                                                                                                  |
| R5  | Numérotation de factures en concurrence      | Doublons/trous                                             | Compteur par année verrouillé dans la transaction d'émission                                                                                                                                     |
| R6  | Fuseaux horaires et périodes                 | Conflits mal détectés                                      | Dates d'événement stockées en `date` (jour calendaire), fuseau de l'entreprise dans les paramètres, intervalles fermés `[début, fin]` + marges de préparation                                    |
| R7  | Photos téléversées                           | Fichiers dangereux / volumineux                            | Types MIME vérifiés par signature, taille max, renommage aléatoire, stockage local derrière une interface (remplaçable par un stockage objet)                                                    |
| R8  | Courriel indisponible                        | Perte de notifications                                     | Outbox avec réessais ; l'admin voit les envois en échec                                                                                                                                          |
| R9  | Écart entre libellés front et back           | Statuts incohérents                                        | Libellés, couleurs et transitions définis une seule fois dans `packages/shared`                                                                                                                  |
| R10 | Durée du projet                              | Livraison partielle                                        | Phases verrouillées par des critères de vérification (§8) ; état réel documenté à chaque fin de phase                                                                                            |

## 7. Décisions à confirmer par le client (non bloquantes)

Valeurs par défaut retenues en attendant, toutes modifiables dans Paramètres sans toucher au code :

1. **Nom commercial** : ✅ **Chimi Events** (confirmé le 19/10/2026).
2. **Devise et taxes** : ✅ **Canada (Québec)** — dollar canadien (CAD), TPS 5 % et TVQ 9,975 % calculées séparément sur le même montant. Voir [decisions.md](decisions.md) (D10).
3. **Langue** : interface en français uniquement pour la V1 (textes regroupés pour permettre une traduction ultérieure).
4. **Prestataire de paiement** : ✅ **Stripe** (à intégrer quand un compte Stripe sera disponible ; développement en mode test). Voir D11.
5. **Hébergement** : ✅ **non décidé** — la V1 fournit des images Docker et une configuration générique. Voir D12.

## 8. Plan d'implémentation par phases et critères de vérification

Chaque phase se termine par l'exécution réelle des vérifications listées. Une phase n'est déclarée terminée que si elles passent (ou si l'impossibilité est expliquée).

### Phase 1 — Fondations

- Workspaces npm, TypeScript strict partagé, ESLint + Prettier.
- `apps/api` : NestJS 12, configuration validée au démarrage, Helmet, CORS restrictif, filtre d'erreurs global, Swagger sur `/api/docs`, route `/api/v1/health`.
- Prisma 7 + adaptateur `pg`, première migration.
- `apps/web` : Vite + React + Router + Tailwind + Query, jetons de design.
- `docker-compose.yml` : PostgreSQL (dev + base de test séparée), Mailpit.
- `.env.example`, scripts racine (`dev`, `build`, `lint`, `test`, `test:e2e`).
- **Vérification** : `npm run lint`, `npm run build`, tests de fumée API et web, `/health` répond avec la base connectée.

### Phase 2 — Backend métier

- Modules : `auth`, `admins`, `customers`, `catalog` (offres, catégories, photos), `availability`, `booking-requests` (incluant les réservations), `quotes`, `invoices`, `payments`, `notifications`, `dashboard`, `settings`, `audit`.
- Machine à états des demandes, contrôle de stock transactionnel, dédoublonnage clients, devis/factures/avoirs, outbox courriel, PDF.
- Script sécurisé de création du premier administrateur ; jeu de données de démonstration séparé.
- **Vérification** : tests unitaires (transitions, calculs, disponibilité), tests d'intégration sur PostgreSQL (dont confirmations concurrentes), tests E2E API (supertest), contrôle d'accès sur toutes les routes admin, Swagger complet.

### Phase 3 — Interface publique

- Accueil, catalogue (recherche, filtres par catégorie/type), fiche détaillée, sélection (« Ma demande »), formulaire en étapes (événement → coordonnées → récapitulatif), page de confirmation, suivi sécurisé.
- **Vérification** : tests Vitest/RTL (erreurs de formulaire, récapitulatif, états vides/chargement/erreur), contrôle responsive et clavier dans le navigateur intégré.

### Phase 4 — Administration

- Connexion, tableau de bord (« À faire aujourd'hui », événements à venir, conflits, activité), Demandes (liste + fiche détaillée avec actions et historique), Réservations (liste + calendrier), Services, Matériel, Clients, Devis et factures, Statistiques, Paramètres.
- **Vérification** : tests RTL des actions admin et statuts, parcours manuels dans le navigateur.

### Phase 5 — Intégration et fiabilisation

- Suppression de toute donnée fictive des parcours, revue des permissions, Playwright sur les 6 parcours exigés, revue sécurité.
- **Vérification** : `npm test` + `npm run test:e2e` verts, CI GitHub Actions équivalente.

### Phase 6 — Livraison

- README complet, guide de vérification manuelle, limitations et dépendances externes, configuration de déploiement (Dockerfiles de production), check-list sécurité avant mise en ligne.
