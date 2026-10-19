# Modèle de données (proposition Phase 0)

Ce document décrit le modèle qui sera implémenté dans `apps/api/prisma/schema.prisma`. Conventions :

- Identifiants : `cuid` (non séquentiels, non devinables).
- Montants : entiers en **unités mineures** de la devise configurée (`Int`, cents de CAD), jamais de flottants.
- Taux de taxe : entiers en **millionièmes** (`ratePerMillion` : TPS 5 % = 50 000, TVQ 9,975 % = 99 750).
- Dates d'événement : type `date` (jour calendaire) interprété dans le fuseau de l'entreprise.
- Horodatages techniques : `timestamptz` (UTC).
- Les données « figées » (prix au moment de la demande, coordonnées sur une facture) sont copiées (« instantané ») pour ne pas changer rétroactivement.

## Vue d'ensemble

```mermaid
erDiagram
  Category ||--o{ Offering : regroupe
  Offering ||--o{ OfferingPhoto : illustre
  Offering ||--o{ AvailabilityBlock : "indisponible pendant"
  Customer ||--o{ BookingRequest : envoie
  BookingRequest ||--|{ BookingItem : contient
  Offering ||--o{ BookingItem : "est demandé dans"
  BookingRequest ||--o{ StatusChange : historise
  BookingRequest ||--o{ ContactLog : "échanges"
  BookingRequest ||--o{ Quote : "fait l'objet de"
  Quote ||--|{ QuoteLine : détaille
  Quote ||--o| Invoice : "donne lieu à"
  BookingRequest ||--o{ Invoice : facture
  Invoice ||--|{ InvoiceLine : détaille
  Invoice ||--o{ Payment : "réglée par"
  Invoice ||--o| Invoice : "annulée par avoir"
  Admin ||--o{ AdminSession : ouvre
  Admin ||--o{ AuditLog : "agit"
```

## Entités

### Administration

| Entité         | Champs principaux                                                                                                                    | Notes                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `Admin`        | email (unique, normalisé), name, passwordHash (argon2id), role (`OWNER` en V1), isActive, failedLoginCount, lockedUntil, lastLoginAt | `role` est une énumération extensible ; un garde `@Roles()` est déjà en place pour l'avenir |
| `AdminSession` | adminId, tokenHash (SHA-256), expiresAt, lastSeenAt, revokedAt, ipAddress, userAgent                                                 | Cookie opaque, révocable (déconnexion, changement de mot de passe)                          |
| `AuditLog`     | adminId, action (`booking.confirm`, `invoice.issue`…), entityType, entityId, details (JSON, sans secret), ipAddress, createdAt       | Journal des opérations importantes, consultable dans Paramètres                             |

### Catalogue et stock

| Entité              | Champs principaux                                                                                                                                                                                                                                                | Notes                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `Category`          | name, slug (unique), description, sortOrder, isActive                                                                                                                                                                                                            | Ex. Mobilier, Vaisselle, Éclairage, Décoration                         |
| `Offering`          | type (`RENTAL` \| `SERVICE`), name, slug, shortDescription, description, categoryId, priceAmount, pricingUnit (`PER_ITEM_PER_DAY`, `PER_ITEM`, `PER_EVENT`, `PER_HOUR`, `ON_QUOTE`), minQuantity, maxQuantityPerRequest, bookingConditions, isActive, isFeatured | Table unique pour tout le catalogue                                    |
| ↳ pour `RENTAL`     | stockQuantity, itemStatus (`AVAILABLE`, `MAINTENANCE`, `RETIRED`), turnaroundDays                                                                                                                                                                                | `turnaroundDays` : jours bloqués avant/après pour livraison, nettoyage |
| ↳ pour `SERVICE`    | dailyCapacity (nb d'événements simultanés possibles par jour), setupDays, teardownDays, leadTimeDays                                                                                                                                                             | Préparation/installation/démontage, délai minimal de commande          |
| `OfferingPhoto`     | offeringId, storageKey, altText, width, height, sortOrder                                                                                                                                                                                                        | Fichiers stockés derrière une interface `FileStorage`                  |
| `AvailabilityBlock` | offeringId (nul = toute l'entreprise), startDate, endDate, reason                                                                                                                                                                                                | Congés, maintenance, indisponibilités ponctuelles                      |

**Quantité engagée** : jamais stockée, toujours **calculée** à partir des `BookingItem` des demandes au statut `CONFIRMED` (cf. architecture). Cela garantit une source unique de vérité.

### Clients et demandes

| Entité           | Champs principaux                                                                                                                                                                                                                                                       | Notes                                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Customer`       | fullName, email (normalisé, minuscule), phone (normalisé E.164), organization, internalNotes, createdAt                                                                                                                                                                 | Dédoublonnage : une nouvelle demande est rattachée au client ayant le **même e-mail** normalisé (jamais sur le seul téléphone, cf. décision D17) ; un téléphone partagé est signalé comme doublon possible |
| `BookingRequest` | reference (unique, ex. `CHM-7KQ2-9XHD`), trackingTokenHash, customerId, status, eventType, eventStartDate, eventEndDate, venueName, venueAddress, venueCity, guestCount, customerMessage, internalNotes, estimatedTotal (instantané), version, submittedAt, confirmedAt | `version` : verrou optimiste contre les modifications concurrentes                                                                                                                                         |
| `BookingItem`    | bookingRequestId, offeringId, quantity, unitPriceSnapshot, pricingUnitSnapshot, nameSnapshot, startDate, endDate (par défaut ceux de l'événement), notes                                                                                                                | Une ligne par prestation demandée                                                                                                                                                                          |
| `StatusChange`   | bookingRequestId, fromStatus, toStatus, note, adminId (nul = client/système), phoneConfirmed, createdAt                                                                                                                                                                 | Historique affiché sur la fiche                                                                                                                                                                            |
| `ContactLog`     | bookingRequestId, customerId, channel (`PHONE`, `EMAIL`, `IN_PERSON`, `OTHER`), outcome (`REACHED`, `NO_ANSWER`, `LEFT_MESSAGE`), note, adminId, createdAt                                                                                                              | « Appeler le client » → consigner le résultat de l'appel                                                                                                                                                   |

### Devis, factures, paiements

| Entité            | Champs principaux                                                                                                                                                                                                                                                                                                                                                    | Notes                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `Quote`           | number (`DEV-2026-0001`), bookingRequestId, status (`DRAFT`, `SENT`, `ACCEPTED`, `DECLINED`, `EXPIRED`), issueDate, validUntil, currency, discountType (`NONE`, `PERCENT`, `AMOUNT`), discountValue, taxLines (JSON, instantané : code, libellé, taux, numéro d'inscription, montant), subtotal, discountTotal, taxTotal, total, terms                               | Modifiable tant qu'il est `DRAFT`                               |
| `QuoteLine`       | quoteId, offeringId?, description, quantity, unitPrice, lineTotal, sortOrder                                                                                                                                                                                                                                                                                         | Lignes libres autorisées (ex. frais de livraison)               |
| `Invoice`         | number (`FAC-2026-0001`, attribué à l'émission), kind (`INVOICE`, `CREDIT_NOTE`), status (`DRAFT`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `CANCELLED`), bookingRequestId, quoteId?, correctsInvoiceId?, issueDate, dueDate, sellerSnapshot (JSON), customerSnapshot (JSON), currency, taxLines (JSON, instantané), subtotal, discountTotal, taxTotal, total, amountPaid | Une facture `ISSUED` n'est plus modifiable ; correction = avoir |
| `InvoiceLine`     | invoiceId, description, quantity, unitPrice, lineTotal                                                                                                                                                                                                                                                                                                               | —                                                               |
| `DocumentCounter` | scope (`QUOTE`, `INVOICE`), year, lastValue                                                                                                                                                                                                                                                                                                                          | Verrouillé dans la transaction → numérotation sans trou         |
| `Payment`         | invoiceId, amount, method (`CASH`, `BANK_TRANSFER`, `MOBILE_MONEY`, `CHECK`, `PROVIDER`), status (`PENDING`, `CONFIRMED`, `FAILED`, `REFUNDED`), provider?, providerReference?, receivedAt, recordedById, note                                                                                                                                                       | **Aucune donnée de carte** n'est stockée                        |

### Paramètres et notifications

| Entité                            | Champs principaux                                                                                                                                                                                                                                   | Notes                                                                                                                                                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BusinessSettings` (ligne unique) | businessName, legalName, addressLines, phone, email, website, legalIdentifiers (texte libre, ex. NEQ), currency (`CAD`), timezone (`America/Toronto`), quoteValidityDays, invoicePaymentTermsDays, quoteTerms, invoiceFooter, notifyEmail, demoMode | `demoMode` affiche un bandeau « Données de démonstration »                                                                                                                                                                          |
| `TaxRate`                         | code (unique : `TPS`, `TVQ`), label, ratePerMillion, registrationNumber, isActive, sortOrder                                                                                                                                                        | Taxes appliquées aux nouveaux documents ; chaque taxe est calculée sur le montant après réduction et arrondie séparément (pas de taxe sur taxe). Désactiver toutes les taxes si l'entreprise n'est pas inscrite (petit fournisseur) |
| `NotificationOutbox`              | type, recipient, subject, templateData (JSON), status (`PENDING`, `SENT`, `FAILED`), attempts, nextAttemptAt, lastError, sentAt, bookingRequestId?                                                                                                  | Envoi asynchrone avec réessais exponentiels                                                                                                                                                                                         |

## Cycle de vie d'une demande

| Code                | Libellé affiché                 | Couleur    | Signification                                                              |
| ------------------- | ------------------------------- | ---------- | -------------------------------------------------------------------------- |
| `PENDING_REVIEW`    | En attente de validation        | ambre      | Nouvelle demande, personne ne l'a encore traitée                           |
| `TO_CONTACT`        | À contacter                     | bleu       | Examinée, il faut appeler le client                                        |
| `AWAITING_CUSTOMER` | En attente de réponse du client | violet     | Client contacté, on attend son retour (modification, accord sur le devis…) |
| `CONFIRMED`         | Confirmée                       | vert       | Réservation ferme, le stock est engagé                                     |
| `REFUSED`           | Refusée                         | rouge      | L'entreprise ne peut pas honorer la demande                                |
| `CANCELLED`         | Annulée                         | gris       | Annulée par le client ou l'entreprise                                      |
| `COMPLETED`         | Terminée                        | vert foncé | L'événement a eu lieu                                                      |

```mermaid
stateDiagram-v2
  [*] --> PENDING_REVIEW : demande envoyée
  PENDING_REVIEW --> TO_CONTACT
  PENDING_REVIEW --> AWAITING_CUSTOMER
  PENDING_REVIEW --> CONFIRMED
  PENDING_REVIEW --> REFUSED
  PENDING_REVIEW --> CANCELLED
  TO_CONTACT --> AWAITING_CUSTOMER
  TO_CONTACT --> CONFIRMED
  TO_CONTACT --> REFUSED
  TO_CONTACT --> CANCELLED
  AWAITING_CUSTOMER --> TO_CONTACT
  AWAITING_CUSTOMER --> CONFIRMED
  AWAITING_CUSTOMER --> REFUSED
  AWAITING_CUSTOMER --> CANCELLED
  CONFIRMED --> AWAITING_CUSTOMER : modification demandée (libère le stock)
  CONFIRMED --> CANCELLED
  CONFIRMED --> COMPLETED : après la date de fin
  REFUSED --> [*]
  CANCELLED --> [*]
  COMPLETED --> [*]
```

Règles associées (contrôlées côté serveur) :

- **→ `CONFIRMED`** : case « confirmé par téléphone » obligatoire, contrôle de disponibilité transactionnel, date d'événement non passée.
- **→ `REFUSED` / `CANCELLED`** : motif obligatoire (communiqué au client si l'option est cochée).
- **→ `COMPLETED`** : uniquement si la date de fin est passée.
- Toute autre transition est rejetée avec un message clair (ex. « Une demande terminée ne peut plus être modifiée »).
- Chaque transition crée un `StatusChange`, une entrée d'`AuditLog` et, si pertinent, une notification au client.
