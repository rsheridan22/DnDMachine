import type { Page } from '@playwright/test';
import { expect, fixture, stat, step, test } from './helpers.ts';

const saved = (page: Page) => expect(page.locator('#state')).toHaveText('Saved in this browser');
const add = async (page: Page, id: string) => {
  const list = page.locator('details.add').first();
  if ((await list.getAttribute('open')) === null) await list.locator('summary').click();
  await list.locator(`[data-v="${id}"]`).click();
  return page.locator('.fx').last();
};
/** The menu waits for unfinished saves, as it does for a player. */
const toHomebrew = (page: Page) => page.locator('#main-menu a', { hasText: 'Homebrew' }).click();
const openHero = async (page: Page) => {
  await page.goto('/');
  await page.locator('#list a', { hasText: 'Test Barbarian' }).click();
};

test('a subclass is designed, chosen, changed, updated and kept in the file', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('test-barbarian'));
  await expect(page.locator('#msg')).toContainText('added.');
  await page.goto('/homebrew/');
  await page.click('[data-a=new][data-v=subclass]');
  await page.fill('#p-name', 'Path of <b>Embers</b>');
  await page.selectOption('#p-cls', 'barbarian');
  await page.fill('[id="p-features.0.name"]', 'Cinder Skin');
  await page.fill('[id="p-features.0.text"]', 'Your skin smoulders.');
  await page.selectOption('[id="p-features.0.slot"]', 'bonus');
  await page.selectOption('[id="p-features.0.limit"]', 'uses');
  await page.selectOption('[id="p-features.0.n"]', 'con');
  await (await add(page, 'ac')).getByLabel('How much').fill('2');
  await expect(page.locator('#try')).toContainText('Armour class');
  await expect(page.locator('#try')).toContainText('Cinder Skin (');
  await saved(page);

  await openHero(page);
  const ac = Number(await stat(page, 'Armour class'));
  await step(page, 'class');
  await page.locator('[data-a=sub]', { hasText: 'Path of <b>Embers</b>' }).click();
  expect(Number(await stat(page, 'Armour class'))).toBe(ac + 2);
  await step(page, 'sheet');
  await expect(page.locator('.turn')).toContainText('Cinder Skin');
  await expect(page.locator('#main')).toContainText('Your skin smoulders.');
  await page.click('[aria-label="Use Cinder Skin"]');
  await expect(page.locator('[aria-label="Cinder Skin use 1"]')).toHaveAttribute('aria-pressed', 'true');

  // A change is offered, never forced.
  await toHomebrew(page);
  await page.click('[data-a=edit]');
  await page.locator('.fx').getByLabel('How much').fill('3');
  await expect(page.locator('#try')).toContainText('has an older version');
  await saved(page);
  await openHero(page);
  expect(Number(await stat(page, 'Armour class'))).toBe(ac + 2);
  await page.click('[data-a=bnew]');
  expect(Number(await stat(page, 'Armour class'))).toBe(ac + 3);
  await expect(page.locator('[data-a=bnew]')).toHaveCount(0);

  // Deleting it leaves the character whole, and so does another reload.
  await toHomebrew(page);
  await page.click('[data-a=del]');
  await page.click('[data-a=del]');
  await expect(page.locator('#roll')).toContainText('Deleted');
  await openHero(page);
  expect(Number(await stat(page, 'Armour class'))).toBe(ac + 3);
});

test('a feat and a spell are offered in the builder', async ({ page }) => {
  await page.goto('/homebrew/?new=feat');
  await page.fill('#p-name', 'Fleet');
  await (await add(page, 'speed')).getByLabel('How much').fill('15');
  await expect(page.locator('#try')).toContainText('Speed');
  await saved(page);
  await page.goto('/homebrew/?new=spell');
  await page.fill('#p-name', 'Fireball');
  await expect(page.locator('#clash')).toContainText('Fireball (homebrew)');
  await page.fill('#p-name', 'Ember Dart');
  await page.selectOption('#p-level', '0');
  await page.fill('#p-dice', '1d8');
  await page.selectOption('#p-dtype', 'Fire');
  await page.selectOption('#p-attack', 'Ranged attack');
  await page.check('#c-classes-wizard');
  await page.fill('#p-text', 'A dart of **flame**.');
  await saved(page);
  await page.reload();
  await expect(page.locator('#p-dice')).toHaveValue('1d8');

  // The example is a level 3 wizard.
  await page.goto('/characters/');
  await page.locator('#lvl').fill('4');
  await step(page, 'abilities');
  const speed = parseInt(await stat(page, 'Speed'));
  await page.selectOption('#af-4', 'Fleet');
  expect(parseInt(await stat(page, 'Speed'))).toBe(speed + 15);
  await step(page, 'spells');
  await page.locator('#g-ct [data-a=pick]', { hasText: 'A dart of flame' }).click();
  await step(page, 'sheet');
  await expect(page.locator('#main tr', { hasText: 'Ember Dart' })).toContainText('1d8');
  await page.locator('details[data-d="r:Ember Dart"] summary').click();
  await expect(page.locator('details[data-d="r:Ember Dart"] b').first()).toHaveText('flame');
});
