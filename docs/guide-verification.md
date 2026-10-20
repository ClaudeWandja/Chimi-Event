# Guide de vérification manuelle

À dérouler **avant l'annonce du site** puis après chaque mise à jour importante, sur l'adresse réelle (ou en local avec `npm run dev`). Prévoyez 30 minutes, un ordinateur et un téléphone. Les parcours essentiels sont aussi vérifiés automatiquement (`npm run test:e2e`) ; ce guide couvre en plus l'environnement réel : HTTPS, vrais courriels, vrais téléphones.

Cochez chaque ligne ; au moindre écart, notez la page, l'heure et une capture d'écran.

## 1. Site public (sur téléphone)

- [ ] L'adresse s'ouvre en **HTTPS** (cadenas), et `http://` redirige vers `https://`.
- [ ] L'accueil affiche le nom, le téléphone et les incontournables ; aucun texte ne déborde de l'écran.
- [ ] **Catalogue** : la recherche, les filtres (matériel / prestations) et la pagination fonctionnent ; les photos s'affichent.
- [ ] Une **fiche** affiche le prix, la description et jamais le stock exact.
- [ ] **Ma demande** : ajout de deux articles, changement de quantité, choix des dates ; l'estimation et la disponibilité indicative s'affichent.
- [ ] **Formulaire** : un champ obligatoire vide affiche un message clair ; l'envoi sans la case de consentement est refusé.
- [ ] Après l'envoi : la page « Demande bien reçue » affiche une référence (`CHM-XXXX-XXXX`) et précise que ce n'est pas encore une réservation.
- [ ] Le **courriel de confirmation** arrive (vérifiez aussi le dossier indésirables) ; son lien de suivi ouvre la bonne demande.
- [ ] **Suivre une demande** avec la référence et l'adresse e-mail fonctionne ; une mauvaise combinaison est refusée sans dire laquelle est fausse.
- [ ] Le bouton d'appel de l'entreprise ouvre le composeur du téléphone avec le bon numéro.
- [ ] La page **Confidentialité** est complète (responsable, durée de conservation).

## 2. Administration (sur ordinateur)

- [ ] `/admin` demande une connexion ; un mauvais mot de passe est refusé ; après 10 échecs, le compte est verrouillé 15 minutes.
- [ ] Le **tableau de bord** montre la demande envoyée à l'étape 1 dans « Nouvelles demandes à examiner ».
- [ ] L'**adresse de notification** a reçu le courriel « Nouvelle demande ».
- [ ] Fiche de la demande : disponibilités affichées, bouton « Appeler » correct, ajout d'une note d'appel.
- [ ] **Confirmer la réservation** exige la case « J'ai confirmé les détails par téléphone » ; le client reçoit le courriel de confirmation et la page de suivi passe à « Confirmée ».
- [ ] Sur une deuxième demande aux mêmes dates qui dépasse le stock : la confirmation est **refusée** avec un message clair.
- [ ] **Refuser** une demande exige un motif ; le client est prévenu.
- [ ] **Devis** : création depuis une demande, PDF lisible (TPS et TVQ séparées, numéros d'inscription présents).
- [ ] **Facture** : émission (numéro `FAC-…`), PDF, enregistrement d'un paiement partiel puis du solde ; une facture émise ne se modifie plus (un **avoir** la corrige).
- [ ] **Statistiques** : les graphiques s'affichent pour la période choisie.
- [ ] **Paramètres › Courriels envoyés** : tous les courriels de ce test sont « envoyés », aucun « en échec ».
- [ ] **Paramètres › Journal des opérations** : connexions, confirmations et factures y figurent.
- [ ] **Déconnexion** : le retour arrière du navigateur ne montre plus l'administration.

## 3. Exploitation

- [ ] `https://<domaine>/api/docs` répond « introuvable » (documentation technique désactivée en production).
- [ ] La sauvegarde nocturne a produit ses deux fichiers dans `backups/`, et leur copie hors du serveur est en place.
- [ ] La surveillance de `https://<domaine>/api/v1/health` est active et prévient la bonne personne.
- [ ] Les comptes de test créés pour cette vérification sont désactivés, et les demandes de test refusées ou annulées.
