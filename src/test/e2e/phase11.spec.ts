import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('removes invitation fragments immediately and keeps the token in the join form', async ({ page }) => {
  const token = 'SPL1-TEST-INVITATION-FRAGMENT';
  await page.goto(`/join#${token}`);

  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole('heading', { name: 'Join a group' })).toBeVisible();
  await expect(page.getByLabel('Invitation')).toHaveValue(token);
});

test('public welcome and join routes have no serious or critical axe violations', async ({ page }) => {
  for (const route of ['/welcome', '/join']) {
    await page.goto(route);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))).toEqual([]);
  }
});

test('desktop keyboard can open the invitation route from Welcome', async ({ page }) => {
  await page.goto('/welcome');
  const joinLink = page.getByRole('link', { name: 'Join with an invitation' });
  await joinLink.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole('heading', { name: 'Join a group' })).toBeVisible();
});
