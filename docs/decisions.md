# Journal des décisions techniques

Chaque entrée indique la décision, sa raison et ce qui permettrait de la revoir.

## Phase 1 — Fondations (19/10/2026)

### D1. NestJS 12 en modules ES, testé avec Jest

NestJS 12 n'est publié qu'en ESM ; son générateur officiel produit un projet ESM (`module: nodenext`, imports relatifs suffixés `.js`) testé avec Vitest. Le cahier des charges impose Jest : l'API garde donc le format ESM officiel et Jest 30 est lancé avec `node --experimental-vm-modules`, `@swc/jest` compilant le TypeScript (décorateurs et métadonnées inclus). Node affiche un avertissement « VM Modules is an experimental feature » : il est attendu.
_Repli si Jest ESM pose problème : NestJS 11 (CommonJS)._

### D2. TypeScript 6.0 et non 7.0

TypeScript 7.0.2 est la version `latest`, mais `typescript-eslint` exige `<6.1`. Toute la base utilise TypeScript 6.0.3 (version exacte figée).

### D3. Prisma 7.10 (stable) et non 8.0

Le tag `latest` de `prisma` désigne `8.0.0-rc.23`, une version candidate. On reste en 7.10.1. Prisma 7 impose : configuration dans `apps/api/prisma.config.ts` (l'URL n'est plus dans le schéma), client généré dans `apps/api/src/generated/prisma` (non versionné, recréé par `prisma generate`, appelé par `build` et `typecheck`), connexion via l'adaptateur `@prisma/adapter-pg`.

### D4. `@hookform/resolvers` 5.x

La version 6.0.0 déclare des dépendances optionnelles incompatibles entre elles (`effect` 3 et 4) qui empêchent l'installation. La 5.9 prend en charge Zod 4.

### D5. Scripts d'installation npm autorisés explicitement

npm 11 bloque les scripts d'installation des paquets non approuvés. Sont autorisés (champ `allowScripts` du `package.json` racine) : `prisma`, `@prisma/engines` (moteur de migration), `@swc/core` et `unrs-resolver` (binaires natifs). Sont refusés : `@parcel/watcher` (compilation native inutile ici) et `@scarf/scarf` (télémétrie). Lors d'une mise à jour de ces paquets, réapprouver la nouvelle version avec `npm install-scripts approve <paquet>`.

### D6. PostgreSQL du projet sur le port 5433

Un PostgreSQL natif occupe déjà le port 5432 sur le poste de développement. Le conteneur est exposé sur 5433 (variable `POSTGRES_PORT`), uniquement sur `127.0.0.1`.

### D7. Site et API sur la même origine

En développement, Vite relaie `/api` vers l'API ; en production, un proxy fera de même. Le navigateur ne voit qu'une origine : le cookie de session pourra rester `SameSite=Strict`, sans configuration CORS complexe. CORS reste néanmoins restreint à `WEB_ORIGIN` pour les autres cas.

### D8. Base de test séparée et protégée

`docker/postgres/init` crée `chimi_test` au premier démarrage du conteneur. Les tests d'intégration remplacent `DATABASE_URL` par `DATABASE_URL_TEST` et appliquent les migrations avant de démarrer ; ils refusent de tourner si cette variable manque ou désigne la base de développement.

### D9. Typographies

Les familles prévues (Inter, Cormorant Garamond) ne sont pas encore chargées : le site utilise pour l'instant les polices système de repli (Segoe UI / Georgia). Elles seront auto-hébergées en phase 3 (aucun appel à un service tiers).

## Réponses du client (19/10/2026)

### D10. Québec : dollar canadien, TPS et TVQ

L'entreprise facture au Québec. Conséquences :

- Devise par défaut `CAD`, fuseau `America/Toronto` (celui de Montréal), formats `fr-CA` (`1 234,56 $`).
- **Deux taxes** s'appliquent aux locations de biens meubles et aux services de décoration : la **TPS (5 %)** et la **TVQ (9,975 %)**. Chacune est calculée sur le montant après réduction, sans taxe sur taxe, et arrondie au cent séparément, comme elle apparaît sur la facture.
- Les taux sont stockés en millionièmes (`ratePerMillion`), seule représentation entière exacte de 9,975 %. Ils vivent dans la table `TaxRate` (créée avec TPS et TVQ par la migration `quebec_taxes`), modifiable depuis Paramètres : aucun taux n'est codé en dur dans les calculs.
- Les factures afficheront les **numéros d'inscription TPS et TVQ** (champ `registrationNumber`), exigés par les règles de facturation des taxes de vente.
- Une entreprise non inscrite (régime du petit fournisseur) désactive simplement les deux taxes.
- ⚠️ Les taux et l'assujettissement des prestations sont à **confirmer avec le comptable** de l'entreprise : l'application les rend configurables mais ne constitue pas un avis fiscal.

### D11. Paiement en ligne : Stripe (plus tard)

Stripe prend en charge le dollar canadien. L'intégration prévue (phase 2+, quand l'entreprise aura un compte) : Stripe Checkout, confirmation **uniquement** par webhook signé, aucune donnée de carte ne transite par l'application. Le développement utilise les clés de **mode test** de Stripe ; sans clés configurées, le paiement en ligne est désactivé et seul le suivi manuel des paiements est proposé.

### D12. Hébergement non décidé

On livre une configuration générique : images Docker de l'API et du site, PostgreSQL externe, proxy HTTPS servant le site et `/api` sur le même domaine (cf. D7). Le choix de l'hébergeur pourra se faire en phase 6.

### D13. Cadre québécois à respecter (points d'attention)

- **Loi 25 (protection des renseignements personnels)** : l'application collecte des coordonnées de clients. Prévu : page « Politique de confidentialité » en langage clair (contenu à fournir par l'entreprise), consentement explicite dans le formulaire de demande, collecte limitée au nécessaire, durée de conservation configurable avec anonymisation des anciennes demandes, journal des accès administratifs. La désignation d'un responsable de la protection des renseignements personnels relève de l'entreprise.
- **Charte de la langue française** : l'interface, les courriels, les devis et les factures sont en français.

Ces points orientent la conception ; ils ne remplacent pas un avis juridique.

## Stabilisation (19/10/2026)

### D14. Le site attend l'API au démarrage en développement

`npm run dev` lançait le site avant que l'API n'écoute : les premières requêtes échouaient (502), puis réussissaient au réessai. Le site démarre maintenant après une réponse positive de `/api/v1/health` (`scripts/wait-for-url.js`, sans dépendance supplémentaire, délai max 90 s avec un message explicatif).

### D15. Pas de règle `consistent-type-imports` côté API

Dans l'API, transformer en `import type` une classe utilisée seulement comme type de paramètre de constructeur supprime les métadonnées dont NestJS a besoin pour l'injection de dépendances, et casse l'application au démarrage. La règle n'est donc active que dans le site (où `verbatimModuleSyntax` l'exige). La configuration initiale, qui interdisait les `import type` partout, était erronée.

## Phase 2 — Backend métier (19/10/2026)

### D16. argon2id natif de Node.js

Node 24 intègre argon2id (`crypto.argon2`). On l'utilise plutôt que le paquet `argon2` : aucune compilation native ni script d'installation à autoriser. Paramètres OWASP (19 Mio, 2 passes), stockage au format PHC standard.

### D17. Rattachement des clients sur l'adresse e-mail uniquement

Un test a révélé qu'un rattachement par téléphone permettait, en saisissant le numéro d'une autre personne, d'associer sa demande (et ses courriels) à la fiche de cette personne. Le rattachement automatique se fait donc **uniquement sur l'e-mail**. Un téléphone identique avec un autre e-mail crée une fiche distincte, signalée à l'équipe (`possibleDuplicates`) pour vérification humaine.

### D18. Factures immuables protégées par la base de données

En plus des contrôles de l'API, des déclencheurs PostgreSQL refusent toute modification des montants, lignes, numéro ou coordonnées d'une facture émise, ainsi que sa suppression. Seuls le statut, le montant payé et l'annulation peuvent évoluer. Correction = avoir (numérotation `AVO-`) puis nouvelle facture. Numérotation continue par année, sans trou, via un compteur verrouillé dans la transaction.

### D19. Confirmation : verrous pessimistes + version optimiste

La confirmation verrouille la demande (`FOR UPDATE`), vérifie sa `version`, verrouille les articles concernés triés par identifiant, recalcule la disponibilité sur les seules réservations confirmées, puis enregistre. Vérifié par un test : trois confirmations simultanées sur le même stock → une seule réussit. Le délai minimal de commande (`leadTimeDays`) n'est qu'un avertissement : l'équipe peut l'accepter après l'appel.

### D20. Courriels : file d'envoi (outbox) en base

Les courriels sont écrits dans `NotificationOutbox` dans la même transaction que l'action métier, puis envoyés par un traitement périodique (15 s, `FOR UPDATE SKIP LOCKED`, réessais 1, 2, 4… min, abandon après 8 échecs, relance manuelle). Une panne SMTP ne fait jamais échouer une demande. Le PDF d'un devis est généré au moment de l'envoi.

### D21. Validation : un message en français par champ

Quand plusieurs règles échouent pour un même champ, seule la plus pertinente est renvoyée ; les messages par défaut de class-validator (en anglais) sont traduits automatiquement. Les DTO destinés à Swagger seulement (ex. champ fichier) sont séparés des DTO validés.

### D22. Préchargement de `@nestjs/common` sous Jest

`@nestjs/throttler` 6.7 (seule version publiée, compatible NestJS 12 selon ses dépendances déclarées) est en CommonJS et fait `require('@nestjs/common')`. Sous Jest (et seulement sous Jest), ce `require` échoue si le module ES est en cours d'évaluation. `test/setup/preload-nest.js` charge entièrement `@nestjs/common` et `@nestjs/core` avant les tests. Aucun impact à l'exécution normale (vérifié).

### D23. Données de démonstration via les vrais services

`prisma/seed/demo.ts` démarre un contexte NestJS et passe par les services métier (mêmes règles qu'en usage réel). Il s'exécute depuis la version compilée (`dist`), car `tsx` ne produit pas les métadonnées de décorateurs nécessaires à l'injection de dépendances. Seul l'historique passé (événements terminés, pour les statistiques) est inséré directement, le formulaire public refusant les dates passées.

### D24. Paiement en ligne : interface prête, aucun prestataire actif

`PaymentProvider` (création de session de paiement, webhook signé) avec l'implémentation `DisabledPaymentProvider` par défaut. Aucun paiement n'est simulé. L'enregistrement manuel refuse le moyen « paiement en ligne », réservé aux confirmations du prestataire.

## Phase 3 — Interface publique (19/10/2026)

### D25. « Ma demande » conservée dans le navigateur

La sélection (prestations, quantités, dates) est gardée dans le `localStorage`, synchronisée entre onglets et relue avec contrôle de forme (un contenu altéré est ignoré). C'est une commodité : les prix, quantités autorisées et disponibilités sont toujours revérifiés par l'API à l'envoi. Aucun compte n'est demandé.

### D26. Formulaire en trois étapes, validé deux fois

Événement → coordonnées → vérification et envoi (React Hook Form + Zod). Chaque étape est validée avant de passer à la suivante, le curseur se place sur le premier champ à corriger et le titre de l'étape reçoit le focus. Les règles reprennent celles de l'API, qui reste seule juge : une erreur renvoyée par le serveur est rattachée au bon champ et ramène à la bonne étape. Un champ piège invisible écarte les robots. Le consentement (Loi 25) est obligatoire.

### D27. Jeton de suivi : affiché une fois, jamais stocké durablement

Après l'envoi, la réponse (référence + jeton) est gardée en `sessionStorage` le temps de l'onglet, pour que la page de confirmation survive à un rechargement. Le jeton n'apparaît que dans l'adresse de la page de suivi et dans le courriel du client.

### D28. Pas de photos inventées

Tant que l'entreprise n'a pas ajouté ses photos, un visuel neutre (dégradé de la charte et icône selon le type) les remplace. Aucune image d'illustration externe n'est utilisée.

### D29. Polices auto-hébergées

Inter et Cormorant Garamond (polices variables, paquets `@fontsource-variable`) sont servies par le site lui-même : aucun appel à un service tiers (protection de la vie privée des visiteurs), découpage par alphabet pour ne charger que le nécessaire.

## Phase 4 — Administration (19/10/2026)

### D30. Administration chargée à part

L'administration est un module chargé à la demande (`React.lazy`) sous `/admin/*`. Les visiteurs du site public ne téléchargent jamais son code (dont la bibliothèque de graphiques).

### D31. Organisation par activité, actions explicites

Menu dans l'ordre du quotidien : Accueil, Demandes, Réservations, Services, Matériel, Clients, Devis et factures, Statistiques, Paramètres. Chaque page a un titre, une phrase d'explication, une action principale visible et des états vides qui disent quoi faire. Les boutons portent l'action en clair (« Confirmer la réservation », « Refuser la demande », « Appeler le client »). Toute action importante ou définitive passe par une boîte de confirmation accessible (Radix Dialog : focus piégé, Échap), et chaque réussite est annoncée par un message éphémère.

### D32. Fiche demande « tout-en-un »

La fiche d'une demande réunit sur une seule page : prochaine étape expliquée, boutons de changement de statut, disponibilité de chaque prestation, client (appel en un clic, doublons possibles), suivi des appels, modification de la demande, devis et factures, notes internes, historique et courriels. Toute modification renvoie la `version` lue : si un collègue a modifié la demande entre-temps, le serveur refuse et le message invite à recharger.

### D33. Session expirée en cours d'utilisation

Toute réponse 401 de l'API efface l'administrateur en mémoire, ce qui renvoie à la page de connexion avec l'adresse demandée conservée (`?suite=`), limitée aux pages `/admin` (pas de redirection ouverte).

### D34. Statistiques lisibles

Une série par graphique (pas de légende, le titre la nomme), période écrite en toutes lettres, barres fines à extrémité arrondie, grille discrète, infobulle au survol et tableau des chiffres sous chaque graphique (accessibilité). Couleur validée par le script du guide de visualisation (contraste ≥ 3:1).

### D35. Tests navigateur sur l'application réelle

Les parcours Playwright s'exécutent contre l'API **compilée** et le site **construit pour la production** (`vite preview`), jamais contre des serveurs de développement ni une API simulée, sur une base dédiée (`chimi_e2e`) vidée puis remplie d'un jeu de données connu avant chaque exécution. L'administrateur se connecte une fois (session réutilisée) et le parcours de connexion est testé à part. Les données propres à chaque test (demandes) sont créées par l'API publique avec des noms uniques : les tests restent indépendants et respectent les limites de débit (5 connexions/min, 10 demandes/h). Un seul navigateur (Chromium) en CI : les parcours testent le métier, pas les moteurs de rendu.

### D36. Liens d'appel au format international

Tous les liens « tel: » utilisent le format international (`tel:+15145550100`) via `phoneHref` du paquet partagé, y compris le numéro de l'entreprise saisi librement dans Paramètres : certains téléphones et logiciels de téléphonie interprètent mal un numéro à 10 chiffres sans indicatif.

### D37. Déploiement : Docker Compose sur un serveur, HTTPS par Caddy

L'hébergeur n'étant pas choisi, la livraison vise la solution la plus portable : un serveur Linux avec Docker (`docker-compose.prod.yml`). Deux images issues d'un même `Dockerfile` : l'API (utilisateur non privilégié, migrations appliquées au démarrage, vérification de santé) et le site construit servi par **Caddy**, qui obtient et renouvelle seul le certificat HTTPS, relaie `/api` vers l'API (même domaine, D7) et ajoute les en-têtes de sécurité (CSP stricte, HSTS, `Referrer-Policy`). Seul Caddy est exposé ; la base reste interne. Pas de journal d'accès HTTP (les adresses de suivi contiennent un jeton). Sauvegarde et restauration par scripts (`scripts/backup.sh`, `scripts/restore.sh`), vérifiées par un aller-retour complet. En production, l'envoi SMTP exige TLS. Les mêmes images conviennent à un hébergement géré.
