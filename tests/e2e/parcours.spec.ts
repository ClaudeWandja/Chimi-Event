import { expect, test } from '@playwright/test';
import { createRequest, E2E, inDays, uniqueCustomer } from './support';

/**
 * Les six parcours exigés par le cahier des charges, dans un vrai navigateur,
 * contre l'API et une base PostgreSQL réelles.
 */

test.describe('1. Consultation du catalogue', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('un visiteur parcourt, filtre et ouvre une fiche', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('sans compte à créer');
    await page.getByRole('link', { name: 'Découvrir le catalogue' }).click();

    await expect(page.getByRole('heading', { name: 'Catalogue' })).toBeVisible();
    await expect(page.getByText('3 prestations au catalogue')).toBeVisible();

    await page.getByRole('button', { name: 'Prestations sur place' }).click();
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('article')).toContainText('Sur devis');

    await page.getByRole('button', { name: 'Tout' }).click();
    await page.getByRole('searchbox', { name: 'Rechercher dans le catalogue' }).fill('chiavari');
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/q=chiavari/);
    await page.getByRole('link', { name: E2E.chairName }).click();

    await expect(page.getByRole('heading', { name: E2E.chairName })).toBeVisible();
    await expect(page.getByText('5,00 $ par article et par jour')).toBeVisible();
    // Le stock n'est jamais affiché au public.
    await expect(page.getByText(String(E2E.chairStock), { exact: true })).toHaveCount(0);
  });
});

test.describe('2. Demande sans compte client', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('un client compose et envoie sa demande, puis la suit', async ({ page }) => {
    const customer = uniqueCustomer('Visiteur');
    await page.goto(`/catalogue/${E2E.chairSlug}`);
    await page.getByRole('spinbutton', { name: 'Quantité' }).fill('4');
    await page.getByRole('button', { name: 'Ajouter à ma demande' }).click();
    await expect(page.getByText('Ajouté à votre demande')).toBeVisible();
    await page.getByRole('link', { name: 'Voir ma demande' }).click();

    await page.getByLabel('Date de début').fill(inDays(30));
    await expect(page.getByText(/Disponible à ces dates|Disponibilité limitée/)).toBeVisible();
    await expect(page.getByText('20,00 $')).toBeVisible(); // 4 × 5,00 $
    await page.getByRole('link', { name: 'Continuer' }).click();

    await page.getByLabel('Type d’événement').fill('Anniversaire');
    await page.getByLabel('Ville').fill('Laval');
    await page.getByRole('button', { name: 'Étape suivante' }).click();
    await page.getByLabel('Nom complet').fill(customer.fullName);
    await page.getByLabel('Adresse e-mail').fill(customer.email);
    await page.getByLabel('Téléphone').fill('450 555-0142');
    await page.getByRole('button', { name: 'Étape suivante' }).click();

    await expect(page.getByText(`${E2E.chairName} × 4`)).toBeVisible();
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click();
    await expect(page.getByText(/acceptez que nous utilisions vos coordonnées/)).toBeVisible();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click();

    await expect(page.getByRole('heading', { name: 'Demande bien reçue !' })).toBeVisible();
    await expect(page.getByText('Ce n’est pas encore une réservation confirmée.')).toBeVisible();
    const reference = await page.locator('p.font-mono').innerText();
    expect(reference).toMatch(/^CHM-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    await expect(page.getByRole('link', { name: /Ma demande, 0 prestation/ })).toBeVisible();

    await page.getByRole('main').getByRole('link', { name: 'Suivre ma demande' }).click();
    await expect(page.getByRole('heading', { name: 'Suivi de ma demande' })).toBeVisible();
    await expect(page.getByText(reference, { exact: true })).toBeVisible();
    await expect(page.getByText(`${E2E.chairName} × 4`)).toBeVisible();
    await expect(page.getByText('En attente de validation').first()).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('link', { name: '514 555-0100' }),
    ).toHaveAttribute('href', 'tel:+15145550100');
  });
});

test.describe('3 et 4. Connexion de l’administrateur', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('un mauvais mot de passe est refusé, le bon ouvre le tableau de bord', async ({ page }) => {
    await page.goto('/admin/demandes');
    await expect(page).toHaveURL(/\/admin\/connexion\?suite=/);
    await page.getByLabel('Adresse e-mail').fill(E2E.adminEmail);
    await page.getByLabel('Mot de passe').fill('mot de passe erroné');
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page.getByText('Adresse e-mail ou mot de passe incorrect.')).toBeVisible();

    await page.getByLabel('Mot de passe').fill(E2E.adminPassword);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    // Retour à la page demandée au départ.
    await expect(page.getByRole('heading', { name: 'Demandes', exact: true })).toBeVisible();
  });
});

test.describe('3. Réception de la demande dans l’administration', () => {
  test('une demande envoyée apparaît dans le tableau de bord et la liste', async ({
    page,
    request,
  }) => {
    const customer = uniqueCustomer('Reception');
    const { reference } = await createRequest(request, {
      ...customer,
      quantity: 2,
      date: inDays(20),
    });

    await page.goto('/admin');
    await expect(
      page.getByRole('heading', { name: 'Nouvelles demandes à examiner' }),
    ).toBeVisible();
    await expect(page.getByText(customer.fullName)).toBeVisible();

    await page
      .getByRole('navigation', { name: 'Menu de l’administration' })
      .getByRole('link', { name: /^Demandes/ })
      .click();
    await page.getByRole('searchbox', { name: 'Rechercher une demande' }).fill(reference);
    await page.getByRole('button', { name: 'Rechercher' }).click();
    await page
      .getByRole('link', { name: `Voir la demande de ${customer.fullName} (${reference})` })
      .click();

    await expect(page.getByRole('heading', { name: new RegExp(customer.fullName) })).toBeVisible();
    await expect(page.getByText('En attente de validation').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Appeler le client/ })).toHaveAttribute(
      'href',
      'tel:+15145550123',
    );
  });
});

test.describe('5. Validation ou refus d’une demande', () => {
  test('l’équipe confirme après l’appel, et le client le voit', async ({ page, request }) => {
    const customer = uniqueCustomer('Confirmation');
    const { trackingToken } = await createRequest(request, {
      ...customer,
      quantity: 3,
      date: inDays(25),
    });

    await page.goto('/admin/demandes');
    await page
      .getByRole('link', { name: new RegExp(`Voir la demande de ${customer.fullName}`) })
      .click();
    await page.getByLabel('Ce qui a été dit').fill('Client joint, livraison la veille.');
    await page.getByRole('button', { name: 'Enregistrer l’échange' }).click();
    await expect(page.getByText('Échange enregistré.')).toBeVisible();

    await page.getByRole('button', { name: 'Confirmer la réservation' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Confirmer la réservation' })).toBeDisabled();
    await dialog.getByRole('checkbox', { name: /J’ai confirmé les détails par téléphone/ }).check();
    await dialog.getByRole('button', { name: 'Confirmer la réservation' }).click();
    await expect(page.getByText('Statut mis à jour : Confirmée.')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: new RegExp(`${customer.fullName}.*Confirmée`) }),
    ).toBeVisible();

    // Le client voit la confirmation sur sa page de suivi.
    const visitor = await page.context().browser()!.newPage();
    await visitor.goto(`/suivi/${trackingToken}`);
    await expect(
      visitor.getByText('Votre réservation est confirmée.', { exact: false }),
    ).toBeVisible();
    await visitor.close();
  });

  test('l’équipe refuse une demande en indiquant le motif', async ({ page, request }) => {
    const customer = uniqueCustomer('Refus');
    await createRequest(request, { ...customer, quantity: 1, date: inDays(28) });

    await page.goto('/admin/demandes');
    await page
      .getByRole('link', { name: new RegExp(`Voir la demande de ${customer.fullName}`) })
      .click();
    await page.getByRole('button', { name: 'Refuser la demande' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Refuser la demande' }).click();
    await expect(dialog.getByText(/Indiquez le motif/)).toBeVisible();
    await dialog.getByRole('textbox').fill('Date déjà complète');
    await dialog.getByRole('button', { name: 'Refuser la demande' }).click();

    await expect(page.getByText('Statut mis à jour : Refusée.')).toBeVisible();
    await expect(page.getByText('Date déjà complète')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirmer la réservation' })).toHaveCount(0);
  });
});

test.describe('6. Prévention d’une réservation incompatible avec les disponibilités', () => {
  test('la confirmation est refusée quand le stock ne suffit plus', async ({ page, request }) => {
    const customer = uniqueCustomer('Conflit');
    const remaining = E2E.chairStock - E2E.chairBooked; // 2 chaises encore libres
    await createRequest(request, { ...customer, quantity: 5, date: inDays(E2E.conflictInDays) });

    await page.goto('/admin/demandes');
    await page
      .getByRole('link', { name: new RegExp(`Voir la demande de ${customer.fullName}`) })
      .click();

    await expect(page.getByText('Disponibilités insuffisantes')).toBeVisible();
    await expect(page.getByText(`il ne reste que ${remaining} disponibles`)).toBeVisible();

    await page.getByRole('button', { name: 'Confirmer la réservation' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: /J’ai confirmé/ }).check();
    await dialog.getByRole('button', { name: 'Confirmer la réservation' }).click();
    await expect(dialog.getByText(/Impossible de confirmer cette réservation/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).click();

    // La demande reste en attente : aucune surréservation n'a été enregistrée.
    await page.reload();
    await expect(page.getByText('En attente de validation').first()).toBeVisible();
    await expect(
      page.getByRole('heading', { name: new RegExp(`${customer.fullName}.*Confirmée`) }),
    ).toHaveCount(0);
  });
});
