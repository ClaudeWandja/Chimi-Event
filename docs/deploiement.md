# Mise en ligne et exploitation

Ce guide décrit la mise en production sur **un serveur Linux avec Docker** (VPS chez OVHcloud, DigitalOcean, Hetzner, Scaleway, AWS Lightsail…). Il ne dépend d'aucun hébergeur en particulier : l'hébergement n'étant pas encore choisi, c'est l'option la plus simple et la plus portable (décision D37).

```
Internet ──HTTPS──▶ Caddy (conteneur « web ») ──┬── fichiers du site (/srv)
                    certificat automatique       └── /api/* ──▶ API NestJS ──▶ PostgreSQL
                                                                   │
                                                          volume « uploads » (photos)
```

Seul Caddy est exposé (ports 80 et 443). La base de données et l'API ne sont joignables que depuis le réseau interne Docker.

## 1. Prérequis

| Élément                 | Recommandation                                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serveur                 | Linux (Ubuntu 24.04 LTS ou Debian 12), 2 Go de mémoire, 20 Go de disque, **au Canada** de préférence (Loi 25 : données des clients hébergées au Québec ou au Canada) |
| Logiciels               | Docker Engine 27 ou plus récent avec le module « compose » ; `git`                                                                                                   |
| Nom de domaine          | Un enregistrement DNS `A` (et `AAAA` si IPv6) pointant vers l'adresse du serveur, **avant** le premier démarrage (le certificat HTTPS en dépend)                     |
| Pare-feu                | Ports 22 (SSH), 80 et 443 ouverts ; tout le reste fermé                                                                                                              |
| Fournisseur de courriel | Un service SMTP transactionnel (Brevo, Postmark, Amazon SES, Microsoft 365…), avec le domaine authentifié (SPF, DKIM, DMARC) pour éviter les courriels indésirables  |

## 2. Première installation

```bash
# Sur le serveur
sudo mkdir -p /opt/chimi-events && sudo chown "$USER" /opt/chimi-events
git clone https://github.com/ClaudeWandja/Chimi-Event.git /opt/chimi-events
cd /opt/chimi-events
git checkout main

cp .env.production.example .env.production
chmod 600 .env.production
nano .env.production
```

Dans `.env.production`, remplissez **toutes** les valeurs :

- `SITE_ADDRESS` : le nom de domaine seul (`chimi-events.ca`) ; `PUBLIC_URL` : l'adresse complète (`https://chimi-events.ca`).
- `POSTGRES_PASSWORD` et `COOKIE_SECRET` : deux secrets différents, générés avec `openssl rand -base64 48`. Le mot de passe de la base ne doit contenir que des lettres, chiffres, `-` et `_` (il est placé dans une adresse de connexion) : `openssl rand -hex 32` convient.
- `SMTP_*`, `MAIL_FROM` : fournis par le service de courriel. En production, le chiffrement TLS est **obligatoire** (port 587 avec STARTTLS ou 465).

Puis démarrez :

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.production ps     # tous « healthy » / « running »
curl https://chimi-events.ca/api/v1/health                                  # {"status":"ok","database":"ok"}
```

Au démarrage, l'API applique automatiquement les migrations de la base de données. Caddy obtient le certificat HTTPS en quelques secondes ; en cas d'échec, vérifiez le DNS et le pare-feu (`docker compose … logs web`).

### Créer le premier compte administrateur

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production exec api node dist/scripts/create-admin.js
```

Le mot de passe est saisi de façon masquée (12 caractères minimum ; une phrase de passe est idéale). Les collègues sont ensuite ajoutés depuis l'administration (**Paramètres › Comptes et mot de passe**). Ne chargez **jamais** les données de démonstration en production (le script le refuse).

### Configuration initiale dans l'administration

Connectez-vous sur `https://chimi-events.ca/admin`, puis dans **Paramètres** :

1. **Entreprise** : nom, téléphone, courriel, adresse (affichés sur le site, les courriels, devis et factures).
2. **Taxes** : numéros d'inscription TPS et TVQ (sans eux, l'émission de factures est bloquée). Faites valider les taux par votre comptable.
3. **Confidentialité (Loi 25)** : durée de conservation des demandes ; complétez la page « Confidentialité » du site (responsable de la protection des renseignements personnels).
4. **Catégories**, puis le catalogue (**Services** et **Matériel**) avec photos.
5. **Fermetures** : congés et jours fériés.

Enfin, suivez le [guide de vérification](guide-verification.md) avant d'annoncer le site.

## 3. Mettre à jour l'application

```bash
cd /opt/chimi-events
./scripts/backup.sh                    # toujours une sauvegarde avant une mise à jour
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker image prune -f                  # supprime les anciennes images
```

Les migrations éventuelles s'appliquent au démarrage de la nouvelle API. Pendant la reconstruction, l'ancienne version reste en ligne ; la coupure se limite à quelques secondes au redémarrage des conteneurs.

**Revenir en arrière** : `git checkout <version précédente>` puis la même commande `up -d --build`. Si la mise à jour contenait une migration de la base, restaurez aussi la sauvegarde faite juste avant (section 4).

## 4. Sauvegardes

`scripts/backup.sh` enregistre dans `backups/` (dossier ignoré par Git, accès réservé à son propriétaire) :

- `base_<date>.dump` : toute la base (format compressé de `pg_dump`) ;
- `photos_<date>.tar.gz` : les photos téléversées.

Les sauvegardes de plus de 30 jours sont supprimées automatiquement (`KEEP_DAYS` pour changer). Programmez-la chaque nuit :

```bash
crontab -e
# ajouter la ligne :
0 3 * * * cd /opt/chimi-events && ./scripts/backup.sh >> backups/backup.log 2>&1
```

**Copie hors du serveur — indispensable.** Une sauvegarde restée sur le serveur disparaît avec lui. Ces fichiers contiennent des renseignements personnels : copiez-les **chiffrés**, vers un stockage situé au Canada, par exemple avec [restic](https://restic.net) ou `rclone` vers un stockage objet (OVHcloud Beauharnois, AWS `ca-central-1`…).

**Restaurer** (remplace toutes les données actuelles, demande une confirmation) :

```bash
./scripts/restore.sh backups/base_2026-10-20_0300.dump backups/photos_2026-10-20_0300.tar.gz
```

Testez une restauration au moins une fois par trimestre, par exemple sur un second serveur : une sauvegarde jamais restaurée n'est pas une sauvegarde. Le cycle sauvegarde → modification → restauration a été vérifié sur la pile de production (phase 6).

## 5. Surveillance au quotidien

| Quoi                     | Comment                                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Le site répond           | Un service de surveillance gratuit (UptimeRobot, Better Stack…) qui interroge `https://<domaine>/api/v1/health` toutes les 5 minutes         |
| Les courriels partent    | **Paramètres › Courriels envoyés** : un courriel « en échec » signale un problème SMTP (il est réessayé automatiquement jusqu'à 8 fois)      |
| Journaux techniques      | `docker compose -f docker-compose.prod.yml --env-file .env.production logs --tail 200 api` (aucune donnée personnelle n'y est écrite)        |
| Espace disque            | `df -h` ; les sauvegardes et les images Docker sont les principaux consommateurs                                                             |
| Mises à jour de sécurité | Système : `sudo apt update && sudo apt upgrade` chaque mois ; application : `npm audit` sur le dépôt et mise à jour des dépendances (P1, P6) |

## 6. Choix et limites de cette configuration

- **Un seul serveur** : simple et économique pour une PME. La limitation des tentatives de connexion est gardée en mémoire (P8) : pour plusieurs instances de l'API, il faudrait un stockage partagé (Redis).
- **Image de l'API ≈ 950 Mo** : elle embarque l'outil de migration de Prisma pour mettre la base à jour au démarrage (P14). Sans conséquence sur les performances.
- **Hébergement géré** (Render, Railway, Fly.io…) : possible avec les mêmes images (`--target api` et `--target web`) et une base PostgreSQL gérée ; il faut alors adapter `TRUST_PROXY` au nombre de proxys de la plateforme.
- **Paiement en ligne (Stripe)** : prévu plus tard (D11) ; aucune donnée de carte n'est jamais stockée par l'application.
