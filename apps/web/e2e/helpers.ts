import { readFileSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';

/** Fails a test when the page logs an error or throws. Fonts are left out, so tests need no internet. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on(
      'console',
      (m) => m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text()) && errors.push(m.text()),
    );
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };
export const FILES = ['four-characters', 'norville', 'test-warlock', 'test-barbarian'];
export const fixture = (name: string) =>
  new URL(`../../../packages/core/test/fixtures/${name}.json`, import.meta.url).pathname;
export const characters = (name: string) => [JSON.parse(readFileSync(fixture(name), 'utf8'))].flat();
export const STEPS = ['class', 'origin', 'abilities', 'skills', 'spells', 'gear', 'story', 'sheet'];

export async function importInto(page: Page, file: string): Promise<void> {
  await page.click('#b-roster');
  await page.setInputFiles('#imp', file);
  await expect(page.locator('#line')).not.toContainText('Example');
  if (await page.locator('#dlg[open]').count()) await page.click('#dlg [data-a=close]');
}
export async function openNamed(page: Page, name: string): Promise<void> {
  await page.click('#b-roster');
  await page.locator('#dlg .ch', { hasText: name }).first().locator('[data-a=open]').click();
  await expect(page.locator('#name')).toHaveText(name);
}
export const step = (page: Page, s: string) => page.click(`#s-${s}`);
export const stat = (page: Page, label: string) =>
  page.locator('#stats div', { hasText: label }).locator('b').innerText();
