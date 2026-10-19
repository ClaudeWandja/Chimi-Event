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
