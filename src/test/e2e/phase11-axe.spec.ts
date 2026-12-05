import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { backendId, groupId, installApiMock, seedSignedInSession } from './fixtures';

test.use({ serviceWorkers: 'block' });

async function checkSeriousAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))).toEqual([]);
}

test('axe has no serious or critical violations on auth, Home, group, Add, and settings', async ({ page }) => {
  await page.goto('/sign-in');
  await checkSeriousAxeViolations(page);

  await installApiMock(page);
  await seedSignedInSession(page);
  for (const route of [
    '/',
    `/groups/${backendId}/${groupId}/balances`,
    '/add',
    `/groups/${backendId}/${groupId}/settings`,
  ]) {
    await page.goto(route);
    if (route === '/add') {
      await page.getByRole('button', { name: /E2E House/ }).click();
      await expect(page.getByLabel('What was it for?')).toBeVisible();
    } else if (route.includes('/groups/')) {
      await expect(page.getByRole('heading', { name: 'E2E House' })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    }
    await checkSeriousAxeViolations(page);
  }
});
