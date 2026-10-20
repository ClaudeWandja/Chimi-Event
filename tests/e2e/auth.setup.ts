import { expect, test as setup } from '@playwright/test';
import { E2E } from './support';

/** Connexion unique de l'administrateur de test ; la session est réutilisée par les autres tests. */
setup('connexion de l’administrateur de test', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Connexion à l’administration' })).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill(E2E.adminEmail);
  await page.getByLabel('Mot de passe').fill(E2E.adminPassword);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Bonjour !' })).toBeVisible();
  await page.context().storageState({ path: 'tests/e2e/.auth/admin.json' });
});
