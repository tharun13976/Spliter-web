import { expect, test } from '@playwright/test';
import { installApiMock, seedSignedInSession } from './fixtures';

test('offline Home renders its cached group and makes a write failure recoverable', async ({ page, context }) => {
  const setApiOnline = await installApiMock(page);
  await seedSignedInSession(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'E2E House' })).toBeVisible();

  setApiOnline(false);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('link', { name: 'E2E House' })).toBeVisible();
  await expect(page.getByText(/showing saved data for this account/i)).toBeVisible();

  setApiOnline(true);
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /E2E House/ }).click();
  await expect(page.getByLabel('What was it for?')).toBeVisible();
  await page.getByLabel('What was it for?').fill('Offline retry dinner');
  await page.getByLabel('Amount').fill('24.00');
  setApiOnline(false);
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByRole('alert')).toContainText(/couldn't reach the server/i, { timeout: 5000 });
  await expect(page.getByLabel('What was it for?')).toHaveValue('Offline retry dinner');
  await expect(page.getByLabel('Amount')).toHaveValue('24.00');
});
