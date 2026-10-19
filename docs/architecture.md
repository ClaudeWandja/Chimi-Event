# Architecture

## 1. Structure du dépôt

```
chimi-events/
├── apps/
│   ├── api/                  NestJS 12 — API REST /api/v1, Swagger /api/docs
│   │   ├── prisma/           schema.prisma, migrations/, seed (test, démo)
│   │   ├── src/
│   │   │   ├── common/       filtres d'erreurs, pagination, garde d'auth, décorateurs
│   │   │   ├── config/       validation des variables d'environnement
│   │   │   ├── prisma/       PrismaService
│   │   │   └── modules/      un dossier par domaine (voir §2)
│   │   ├── scripts/          create-admin (création sécurisée du 1er compte)
│   │   └── test/             tests d'intégration et E2E de l'API
│   └── web/                  React 19 + Vite 8
│       └── src/
│           ├── app/          routeur, fournisseurs (Query, thème)
│           ├── ui/           composants réutilisables (Button, StatusBadge, Dialog…)
│           ├── lib/          client API typé, formatage (montants, dates)
│           ├── public-site/  pages du site client
│           └── admin/        pages de l'administration
├── packages/
│   └── shared/               énumérations, libellés FR, couleurs de statut,
│                             transitions autorisées, calculs de totaux
├── tests/e2e/                Playwright (parcours complets)
├── docs/                     cette documentation
├── docker-compose.yml        PostgreSQL (dev + test), Mailpit
└── .github/workflows/ci.yml  lint, build, tests, E2E
```

`packages/shared` ne contient **que du TypeScript pur sans dépendance** (ni Nest, ni React), pour être utilisé des deux côtés. Les règles qui décident (transitions, totaux) sont **appliquées par le serveur** ; le front ne s'en sert que pour l'affichage.

## 2. Modules NestJS

| Module             | Responsabilité                                                                            | Routes (préfixe `/api/v1`)                                                                                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`             | Connexion, déconnexion, session courante, verrouillage, limitation de débit               | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`                                                                                                                                              |
| `admins`           | Comptes administrateurs, changement de mot de passe                                       | `/admin/admins`                                                                                                                                                                                      |
| `catalog`          | Catégories, offres (services + matériel), photos                                          | Public : `GET /catalog/offerings`, `GET /catalog/offerings/:slug`, `GET /catalog/categories` — Admin : `/admin/offerings`, `/admin/categories`                                                       |
| `availability`     | Calcul des quantités engagées, blocages calendrier, détection de conflits                 | Public : `POST /availability/check` (indicatif) — Admin : `/admin/availability`, `/admin/availability-blocks`                                                                                        |
| `booking-requests` | Création publique, suivi, machine à états, contacts, réservations (= demandes confirmées) | Public : `POST /booking-requests`, `GET /tracking/:token`, `POST /tracking/lookup` — Admin : `/admin/booking-requests`, `/admin/booking-requests/:id/status`, `/admin/booking-requests/:id/contacts` |
| `customers`        | Recherche, fiche client, dédoublonnage                                                    | `/admin/customers`                                                                                                                                                                                   |
| `quotes`           | Devis, calculs, PDF                                                                       | `/admin/quotes`, `/admin/quotes/:id/pdf`                                                                                                                                                             |
| `invoices`         | Factures, avoirs, numérotation, PDF                                                       | `/admin/invoices`, `/admin/invoices/:id/issue`, `/admin/invoices/:id/credit-note`                                                                                                                    |
| `payments`         | Enregistrement des paiements, interface prestataire                                       | `/admin/invoices/:id/payments`                                                                                                                                                                       |
| `notifications`    | Outbox, gabarits de courriels, envoi SMTP                                                 | `/admin/notifications` (suivi des envois)                                                                                                                                                            |
| `dashboard`        | Indicateurs « À faire aujourd'hui », à venir, conflits, statistiques                      | `/admin/dashboard`, `/admin/statistics`                                                                                                                                                              |
| `settings`         | Paramètres de l'entreprise, taxes, mode démo                                              | Public : `GET /settings/public` — Admin : `/admin/settings`                                                                                                                                          |
| `audit`            | Journal des opérations administratives                                                    | `/admin/audit-log`                                                                                                                                                                                   |

Principes : contrôleurs = HTTP uniquement ; services = règles métier ; DTO + `class-validator` (avec `whitelist` et `forbidNonWhitelisted`) ; accès aux données par `PrismaService` directement dans les services (pas de couche « repository » supplémentaire sans besoin réel).

### Conventions de l'API

- Versionnement par URI : `/api/v1`.
- Listes : `?page=1&pageSize=20&sort=-createdAt&status=…&q=…` → `{ data: [...], meta: { page, pageSize, total } }`.
- Erreurs : `{ error: { code: "STOCK_INSUFFICIENT", message: "Il ne reste que 40 chaises disponibles le 12 juin.", details?: … } }`. Les messages sont rédigés en français compréhensible ; les erreurs inattendues renvoient un message générique sans détail technique (la trace complète va dans les journaux serveur).
- Toutes les routes `/admin/*` sont protégées par un garde global (« refus par défaut ») ; les routes publiques sont explicitement marquées `@Public()`.

## 3. Disponibilité et prévention des conflits

### Calcul

Pour une offre `RENTAL` et une période demandée `[début, fin]` :

```
fenêtre        = [début − turnaroundDays, fin + turnaroundDays]
quantité engagée(jour J) = Σ quantity des BookingItem de cette offre
                           dont la demande est CONFIRMED
                           et dont la période (élargie de la même marge) contient J
disponible     = stockQuantity − max(quantité engagée sur chaque jour de la fenêtre)
```

On prend le **maximum journalier** (et non la somme sur la période) : deux locations qui ne se chevauchent pas ne se gênent pas.

Pour une offre `SERVICE` : même principe avec `dailyCapacity` à la place du stock, la période élargie par `setupDays` / `teardownDays`, et le refus si la date est à moins de `leadTimeDays`.

Un `AvailabilityBlock` qui recouvre la période rend l'offre indisponible ; un article en `MAINTENANCE` ou `RETIRED` n'est pas réservable.

### Ce que voit le client

`POST /availability/check` renvoie un indicateur **« disponible / quantité limitée / à confirmer »**, jamais un nombre exact de stock, et toujours accompagné du texte « Disponibilité indicative, confirmée après échange téléphonique ».

### Confirmation concurrente (côté serveur)

```
BEGIN (isolation READ COMMITTED)
  SELECT … FROM "BookingRequest" WHERE id = $1 AND version = $v FOR UPDATE
  SELECT id FROM "Offering" WHERE id IN (…) ORDER BY id FOR UPDATE   ← sérialise les confirmations sur les mêmes articles
  calcul de la disponibilité (hors demande courante)
  si insuffisant → ROLLBACK + erreur STOCK_INSUFFICIENT détaillée par article
  UPDATE statut = CONFIRMED, version = version + 1
  INSERT StatusChange, AuditLog, NotificationOutbox
COMMIT
```

Le tri par `id` évite les interblocages ; le verrou sur les lignes `Offering` garantit que deux administrateurs qui confirment en même temps deux demandes concurrentes sont traités l'un après l'autre. Un test d'intégration lance deux confirmations en parallèle et vérifie qu'une seule réussit.

## 4. Sécurité

| Sujet                | Mesure                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mots de passe        | argon2id (paramètres OWASP), longueur min. 12, jamais journalisés                                                                                                                                                                  |
| Session              | jeton aléatoire 256 bits dans un cookie `httpOnly`, `Secure` (prod), `SameSite=Strict`, chemin `/api` ; seul le hachage est stocké ; expiration glissante (8 h) et absolue (7 j) ; révocation à la déconnexion                     |
| CSRF                 | `SameSite=Strict` + vérification de l'en-tête `Origin` sur les requêtes modifiantes                                                                                                                                                |
| Force brute          | `@nestjs/throttler` (ex. 5 tentatives/min/IP sur `/auth/login`) + verrouillage du compte 15 min après 10 échecs ; message d'échec identique que l'e-mail existe ou non                                                             |
| Suivi client         | jeton 256 bits (haché SHA-256 en base) dans le lien ; alternative référence + e-mail ; limitation de débit ; données affichées réduites (statut, prestations, dates, ville) — ni téléphone, ni adresse complète, ni notes internes |
| Validation           | DTO stricts, normalisation (trim, e-mail en minuscules, téléphone E.164), limites de taille                                                                                                                                        |
| En-têtes             | Helmet (CSP stricte côté API), CORS limité à `WEB_ORIGIN`                                                                                                                                                                          |
| Erreurs              | filtre global : pas de trace ni de message Prisma renvoyé au client                                                                                                                                                                |
| Journalisation       | `AuditLog` pour connexion, changement de statut, prix, émission de facture, paiement, paramètres                                                                                                                                   |
| Secrets              | uniquement en variables d'environnement ; `.env` ignoré par Git ; `.env.example` sans valeur réelle ; validation au démarrage (l'API refuse de démarrer si un secret manque en production)                                         |
| Premier compte admin | `npm run admin:create` : saisie interactive du mot de passe (ni argument, ni variable d'environnement en production)                                                                                                               |
| Fichiers             | type vérifié par signature, 5 Mo max, nom aléatoire, servis sans exécution                                                                                                                                                         |

## 5. Notifications

Les événements métier écrivent une ligne dans `NotificationOutbox` **dans la même transaction** que la modification. Un traitement périodique (toutes les 30 s, dans le processus API en V1) envoie les messages via `nodemailer` et réessaie avec un délai croissant. En développement et en test, le SMTP pointe vers **Mailpit** (interface web `http://localhost:8025`) : aucun message ne part vers de vrais destinataires.

Messages prévus : accusé de réception (client), nouvelle demande (admin), changement de statut (client), envoi de devis (client, PDF joint).

## 6. Paiements

- Enregistrement manuel des paiements reçus hors ligne, rattachés à une facture ; le statut de la facture (`PARTIALLY_PAID`, `PAID`) est recalculé côté serveur.
- Interface `PaymentProvider` (`createPaymentIntent`, `handleWebhook`) avec une implémentation `DisabledPaymentProvider` par défaut. Prestataire visé : **Stripe** (Checkout + webhooks signés, devise CAD). Un paiement `PROVIDER` ne passe à `CONFIRMED` que sur réception d'un webhook signé du prestataire.
- Aucune donnée de carte bancaire ne transite ni n'est stockée par l'application.

## 7. Frontend

- **Site public** (`/`, `/catalogue`, `/catalogue/:slug`, `/ma-demande`, `/ma-demande/envoyer`, `/demande-envoyee`, `/suivi`, `/suivi/:token`). La sélection en cours est conservée dans le navigateur (`localStorage`) — c'est une commodité, la vérité reste le serveur.
- **Administration** (`/admin/...`) : menu latéral (tiroir sur mobile) dans l'ordre métier — Accueil, Demandes, Réservations, Services, Matériel, Clients, Devis et factures, Statistiques, Paramètres. Chaque page suit la même structure : titre + phrase d'explication, action principale à droite, filtres simples, liste en cartes ou tableau léger, état vide expliquant quoi faire.
- Composants partagés : `Button` (variantes primaire/secondaire/danger), `StatusBadge` (libellé + couleur + icône, depuis `packages/shared`), `ConfirmDialog` (obligatoire pour les actions importantes), `EmptyState`, `ErrorState`, `Toast`, `FormField`.
- Données serveur via TanStack Query ; client API typé unique (`lib/api.ts`) qui traduit les erreurs en messages lisibles.

## 8. Stratégie de tests

| Niveau          | Outil                    | Base de données                                  | Contenu                                                                                               |
| --------------- | ------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Unitaires API   | Jest + @swc/jest         | non                                              | transitions, calculs de devis/factures, disponibilité (fonctions pures), normalisation                |
| Intégration API | Jest                     | PostgreSQL de test (`chimi_test`, réinitialisée) | création de demande, dédoublonnage, confirmation concurrente, numérotation, immutabilité des factures |
| E2E API         | Jest + supertest         | PostgreSQL de test                               | parcours complets HTTP, contrôle d'accès (401/403 sur chaque route admin), protection du suivi        |
| Front           | Vitest + Testing Library | non (API simulée)                                | formulaires, récapitulatif, états vides/chargement/erreur, actions admin, statuts                     |
| Bout en bout    | Playwright               | PostgreSQL de test + seed de test                | les 6 parcours exigés                                                                                 |

Les données de test sont créées par un seed dédié (`prisma/seed/test.ts`), distinct du jeu de démonstration (`prisma/seed/demo.ts`, refusé si `NODE_ENV=production`).
