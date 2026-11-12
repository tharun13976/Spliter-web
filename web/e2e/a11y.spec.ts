import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

async function runAxe(page: Page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    // @ts-expect-error injected global
    const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return r.violations.map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  });
}

// Unauthenticated routes only; signed-in screens need a mock backend (not set up yet).
for (const path of ['/', '/privacy', '/delete-account']) {
  test(`no axe violations at ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await runAxe(page)).toEqual([]);
  });
}

test('skip link exists and targets main', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="#main"], a.skip-link').first()).toBeAttached();
});

test('manifest is valid and linked', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBeTruthy();
  const res = await request.get(new URL(href!, page.url()).toString());
  const m = await res.json();
  expect(m.name).toBeTruthy();
  expect(m.icons.length).toBeGreaterThan(0);
});
