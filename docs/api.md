# API REST — conventions et principales routes

La référence complète, toujours à jour, est la documentation **Swagger** générée depuis le code : <http://localhost:3000/api/docs> (fichier OpenAPI : `/api/docs/openapi.json`). Elle n'est pas exposée en production. Ce document résume les conventions et les parcours.

## Conventions

| Sujet                      | Règle                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Préfixe et version         | `/api/v1/…`                                                                                                                                                            |
| Format                     | JSON ; montants en **cents** (entiers) ; dates d'événement `AAAA-MM-JJ` ; horodatages ISO 8601 UTC                                                                     |
| Authentification           | Cookie de session `chimi_session` (httpOnly, SameSite=Strict) obtenu par `POST /auth/login`. Toutes les routes exigent une session **sauf** celles marquées « public » |
| Listes                     | `?page=1&pageSize=20` (max 100) → `{ data: [...], meta: { page, pageSize, total, pageCount } }`                                                                        |
| Erreurs                    | `{ error: { code, message, details? } }`. `message` est rédigé en français pour être affiché tel quel ; `code` est stable pour le code client                          |
| Validation                 | `400 VALIDATION_FAILED` avec `details: [{ field, messages: [un message] }]` — propriétés inconnues refusées                                                            |
| Modifications concurrentes | Les demandes portent un champ `version` à renvoyer ; `409 STALE_VERSION` si quelqu'un d'autre a modifié entre-temps                                                    |
| Limitation de débit        | `429` : connexion (5/min/IP), envoi de demande (10/h/IP), suivi (10 à 30/min/IP), général (300/min/IP)                                                                 |
| CSRF                       | Requêtes modifiantes refusées (`403 FORBIDDEN_ORIGIN`) si l'en-tête `Origin` n'est pas une origine autorisée                                                           |

## Routes publiques (site client)

| Méthode | Route                                             | Rôle                                                                                                          |
| ------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| GET     | `/health`                                         | État de l'API et de la base                                                                                   |
| GET     | `/settings/public`                                | Nom, coordonnées publiques, devise, taxes affichées                                                           |
| GET     | `/catalog/categories`                             | Catégories visibles                                                                                           |
| GET     | `/catalog/offerings?q=&category=&type=&featured=` | Catalogue (sans stock ni données internes)                                                                    |
| GET     | `/catalog/offerings/:slug`                        | Fiche d'une prestation                                                                                        |
| GET     | `/media/:key`                                     | Photo                                                                                                         |
| POST    | `/availability/check`                             | Disponibilité **indicative** (`AVAILABLE`, `LIMITED`, `TO_CONFIRM`, `UNAVAILABLE`), jamais de quantité exacte |
| POST    | `/booking-requests`                               | Envoi d'une demande sans compte → référence + jeton de suivi (affiché une fois, envoyé par courriel)          |
| GET     | `/tracking/:token`                                | Suivi par lien secret                                                                                         |
| POST    | `/tracking/lookup`                                | Suivi par référence **et** adresse e-mail (réponse identique si l'un des deux est faux)                       |

## Routes d'administration (session requise)

| Domaine         | Routes principales                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Connexion       | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`                                                                                                                                    |
| Tableau de bord | `GET /admin/dashboard` (à faire aujourd'hui, à venir, conflits, activité), `GET /admin/statistics?months=12`                                                                                                             |
| Demandes        | `GET /admin/booking-requests?status=&q=&from=&to=&sort=`, `GET /admin/booking-requests/:id`, `PATCH /admin/booking-requests/:id`, `POST /admin/booking-requests/:id/status`, `POST /admin/booking-requests/:id/contacts` |
| Réservations    | `GET /admin/reservations` (demandes confirmées ou terminées, triées par date d'événement)                                                                                                                                |
| Disponibilités  | `GET /admin/availability/calendar`, `GET /admin/availability/conflicts`, `GET/POST/DELETE /admin/availability-blocks`                                                                                                    |
| Catalogue       | `/admin/categories`, `/admin/offerings` (CRUD), `/admin/offerings/:id/photos`                                                                                                                                            |
| Clients         | `GET /admin/customers?q=`, `GET/PATCH /admin/customers/:id`                                                                                                                                                              |
| Devis           | `POST /admin/booking-requests/:id/quotes`, `/admin/quotes/:id` (+ `send`, `accept`, `decline`, `duplicate`, `pdf`)                                                                                                       |
| Factures        | `POST /admin/invoices`, `/admin/invoices/:id` (+ `issue`, `credit-note`, `pdf`, `payments`), `POST /admin/payments/:id/cancel`, `GET /admin/payments/provider`                                                           |
| Paramètres      | `GET/PATCH /admin/settings`, `/admin/tax-rates`, `/admin/admins`, `GET /admin/audit-log`, `/admin/notifications` (+ `retry`)                                                                                             |

## Parcours type : traiter une demande

1. `GET /admin/dashboard` → rubrique « Nouvelles demandes à examiner ».
2. `GET /admin/booking-requests/:id` → client (téléphone cliquable `tel:`), prestations avec disponibilité par ligne, `canBeConfirmed`, `allowedTransitions`, historique, doublons possibles.
3. Appel du client → `POST …/contacts` `{ channel: "PHONE", outcome: "REACHED", note }`.
4. Ajustements éventuels → `PATCH …` `{ version, items, event }`.
5. Décision → `POST …/status` :
   - confirmer : `{ toStatus: "CONFIRMED", version, phoneConfirmed: true }` — refusé (`409 AVAILABILITY_CONFLICT`, messages détaillés) si le stock ne suffit plus ;
   - refuser : `{ toStatus: "REFUSED", version, note: "motif" }`.
6. Devis puis facture : `POST …/quotes` → `PATCH /admin/quotes/:id` → `send` → `accept` → `POST /admin/invoices { bookingRequestId, quoteId }` → `issue` → `payments`.

## Codes d'erreur métier fréquents

| Code                                     | Signification                                                     |
| ---------------------------------------- | ----------------------------------------------------------------- |
| `PHONE_CONFIRMATION_REQUIRED`            | Confirmation sans avoir coché « détails confirmés par téléphone » |
| `REASON_REQUIRED`                        | Refus ou annulation sans motif                                    |
| `TRANSITION_NOT_ALLOWED`, `FINAL_STATUS` | Changement de statut non prévu par le cycle de vie                |
| `AVAILABILITY_CONFLICT`                  | Stock ou capacité insuffisants, fermeture, article indisponible   |
| `NOT_EDITABLE`                           | Modification d'une réservation confirmée sans la rouvrir          |
| `QUOTE_LOCKED`, `QUOTE_EXPIRED`          | Devis déjà envoyé / expiré (créer une copie)                      |
| `INVOICE_IMMUTABLE`                      | Modification d'une facture émise (créer un avoir)                 |
| `TAX_NUMBER_MISSING`                     | Émission impossible sans numéros de TPS/TVQ                       |
| `OVERPAYMENT`                            | Paiement supérieur au reste à payer                               |
| `TRACKING_NOT_FOUND`                     | Lien ou couple référence/e-mail invalide                          |
