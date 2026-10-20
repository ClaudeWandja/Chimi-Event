# Guide de l'administration — Chimi Events

Ce guide s'adresse à l'équipe. Aucune connaissance technique n'est nécessaire : chaque page de l'administration indique aussi, en haut, ce qu'il faut faire ensuite.

**Adresse :** `https://<votre-domaine>/admin` — connectez-vous avec votre adresse e-mail et votre mot de passe. Après 10 essais erronés, le compte est bloqué 15 minutes : c'est une protection, patientez puis réessayez.

## Le principe

1. Un client compose sa demande sur le site, **sans créer de compte**. Il reçoit une référence (par exemple `CHM-7K2P-9QXA`) et un lien de suivi par courriel.
2. La demande arrive dans l'administration avec le statut **En attente de validation**, et vous êtes prévenu par courriel.
3. Vous **appelez le client** pour tout confirmer (dates, quantités, lieu, livraison).
4. Vous **confirmez** la réservation, ou vous la **refusez** en indiquant le motif. Le client est prévenu automatiquement.
5. Vous préparez le **devis**, puis la **facture**, et vous notez les **paiements** reçus.

Une demande n'est jamais une réservation tant que vous ne l'avez pas confirmée.

## Le menu

| Rubrique              | À quoi elle sert                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Accueil**           | « À faire aujourd'hui » : nouvelles demandes, clients à rappeler, événements à venir, factures impayées        |
| **Demandes**          | Toutes les demandes, avec recherche (nom, téléphone, courriel, ville ou référence) et filtres par statut       |
| **Réservations**      | Les réservations confirmées à venir, par date d'événement                                                      |
| **Services**          | Les prestations sur place (décoration, installation…) et leur capacité par jour                                |
| **Matériel**          | Les articles en location : prix, stock, photos, état (disponible, en réparation, retiré)                       |
| **Clients**           | La fiche de chaque client et l'historique de ses demandes                                                      |
| **Devis et factures** | Tous les documents, leur état et les montants restant à payer                                                  |
| **Statistiques**      | Demandes reçues, taux de confirmation et montants facturés, par mois                                           |
| **Paramètres**        | Entreprise, taxes, catégories, fermetures, confidentialité, comptes, courriels envoyés, journal des opérations |

## Traiter une nouvelle demande

1. **Accueil** › « Nouvelles demandes à examiner » › cliquez sur la demande.
2. Regardez la section **Disponibilités** : un avertissement rouge signale un article déjà réservé à ces dates ou une fermeture.
3. Cliquez sur **Appeler** (sur téléphone, l'appel part directement).
4. Après l'appel, notez ce qui a été dit dans **Échanges avec le client** › « Enregistrer l'échange ». Vos collègues verront ainsi où en est le dossier.
5. Si le client change une quantité ou une date, utilisez **Modifier la demande**.
6. Choisissez la suite :
   - **Confirmer la réservation** : cochez « J'ai confirmé les détails par téléphone ». Si le stock ne suffit plus, l'application refuse la confirmation et indique pourquoi : ajustez la demande avec le client.
   - **À contacter** : vous n'avez pas encore pu joindre le client.
   - **En attente du client** : le client doit vous rappeler ou vous envoyer une information.
   - **Refuser la demande** : indiquez le motif. La case « Prévenir le client par courriel » est cochée par défaut : le motif lui est alors transmis.

Si un collègue a modifié la même demande en même temps que vous, un message vous demande de recharger la page : rien n'est perdu, vos informations n'ont simplement pas écrasé les siennes.

**Les statuts :** En attente de validation → À contacter → En attente de réponse du client → **Confirmée** → **Terminée** (après l'événement). Une demande peut aussi être **Refusée** ou **Annulée**.

## Devis, factures et paiements

- **Devis** : depuis la fiche de la demande, « Préparer un devis ». Les lignes sont reprises de la demande ; vous pouvez ajouter une livraison, une remise, une ligne libre. La TPS (5 %) et la TVQ (9,975 %) sont calculées automatiquement. Téléchargez le PDF pour l'envoyer au client, puis indiquez sa réponse (« Le client a accepté » ou « Le client a refusé »).
- **Facture** : « Préparer la facture » depuis le devis accepté ou depuis la demande. Tant qu'elle est en brouillon, elle se modifie ; une fois **émise** (« Émettre la facture »), elle reçoit son numéro définitif (`FAC-2026-0001`…) et ne peut plus être modifiée — c'est une obligation légale.
- **Corriger une facture émise** : sur la facture, « Corriger ou annuler la facture » › « Annuler par un avoir », puis préparez une nouvelle facture si nécessaire.
- **Paiement reçu** : sur la facture, section « Paiements » › « Enregistrer le paiement » (comptant, virement Interac, chèque, carte au terminal…). Les acomptes sont possibles ; le reste à payer est mis à jour. L'application ne stocke jamais de numéro de carte.

## Catalogue

- **Matériel** › « Ajouter » : nom, catégorie, prix et unité (par article et par jour, forfait…), **stock total**, photos. Le stock n'est jamais montré aux clients : le site affiche seulement « Disponible », « Disponibilité limitée » ou « À confirmer ».
- Un article abîmé ? Passez son état à **En réparation ou entretien** : il n'est plus compté dans le stock disponible.
- **Services** : indiquez combien de prestations l'équipe peut assurer par jour (capacité quotidienne).
- **Paramètres › Fermetures** : bloquez les congés et jours fériés ; les demandes sur ces dates sont signalées.

## Confidentialité (Loi 25)

- Les demandes terminées depuis plus longtemps que la **durée de conservation** (Paramètres › Confidentialité) sont **anonymisées automatiquement** chaque nuit : nom, coordonnées, adresse et notes sont effacés. Les factures, elles, sont conservées comme l'exige la loi fiscale.
- Un client demande l'effacement de ses données ? Ouvrez sa fiche (**Clients**) › « Effacer les données de ce client ». C'est impossible tant qu'il a une demande en cours : terminez-la ou annulez-la d'abord. Cette action est définitive.
- Ne notez dans les champs « notes » que ce qui est utile au service (pas d'informations de santé, de religion, etc.).

## Comptes et sécurité

- **Paramètres › Comptes et mot de passe** : ajoutez un compte pour **chaque** personne (ne partagez jamais un compte), désactivez celui d'une personne qui quitte l'entreprise.
- Choisissez une **phrase de passe** d'au moins 12 caractères, différente de vos autres comptes.
- **Paramètres › Journal des opérations** : qui a fait quoi et quand (connexions, confirmations, factures, paiements, anonymisations).
- **Paramètres › Courriels envoyés** : vérifiez qu'un courriel est bien parti ; un courriel en échec est réessayé automatiquement.

## En cas de problème

| Situation                               | Que faire                                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| Retour soudain à la page de connexion   | La session a expiré : reconnectez-vous, vous revenez sur la page où vous étiez            |
| Un client ne reçoit pas les courriels   | Vérifiez son adresse et « Courriels envoyés » ; demandez-lui de regarder ses indésirables |
| Impossible d'émettre une facture        | Vérifiez que les numéros de TPS et TVQ sont saisis (Paramètres › Taxes)                   |
| Impossible de confirmer une réservation | Lisez le message : stock insuffisant, fermeture ou appel non confirmé                     |
| Le site ne répond plus                  | Prévenez la personne responsable de l'hébergement (voir docs/deploiement.md)              |
