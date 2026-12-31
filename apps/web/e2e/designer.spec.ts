import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, fixture, importInto, stat, step, test } from './helpers.ts';

const HOSTILE = `<img src=x onerror="window.hacked=1">|'"&`;
const hero = async (page: Page, file = 'test-barbarian') => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture(file));
  await expect(page.locator('#msg')).toContainText('added.');
};
const effect = async (page: Page, id: string) => {
  const list = page.locator('details.add');
  if (!(await list.getAttribute('open').then((x) => x !== null))) await page.click('#add');
  await list.locator(`[data-v="${id}"]`).click();
  return page.locator('.fx').last();
};
const design = async (page: Page, name: string) => {
  await page.goto('/items/');
  await page.click('text=Design a new item');
  await page.fill('#i-name', name);
};
const saved = (page: Page) => expect(page.locator('#state')).toHaveText('Saved in this browser');
const json = (name: string, data: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(data)),
});

test('a homebrew sword, from the first idea to the printout, a reload and a file', async ({ page }) => {
  await hero(page);
  await design(page, 'Emberfang');
  await (await effect(page, 'plus')).getByLabel('How much').fill('1');
  const fire = await effect(page, 'extraDamage');
  await fire.getByLabel('How many dice').fill('1');
  await fire.getByLabel('Damage type').selectOption('Fire');
  await expect(fire).toContainText('On the sheet: Extra 1d6 fire damage');
  await expect(page.locator('#try')).toContainText('Attack: Emberfang');
  await expect(page.locator('#try')).toContainText('plus 1d6 fire');

  // Looking saves nothing; giving does.
  await page.click('[data-a=give]');
  await expect(page.locator('#roll')).toContainText('Given to Test Barbarian.');
  await saved(page);
  await page.click('#roll a');
  const attack = page.locator('#main tr', { hasText: 'Emberfang' });
  await expect(attack).toContainText('plus 1d6 fire');
  const print = async () => {
    const download = page.waitForEvent('download');
    await page.click('[data-a=dl][data-v=html]');
    return readFile(await (await download).path(), 'utf8');
  };
  const html = await print();
  expect(html).toMatch(/<b>Emberfang<\/b> \+\d+, 1d8\+\d+ Slashing plus 1d6 fire/);
  expect(html).toContain('<b>Emberfang</b> +1 to attack rolls. +1 to damage rolls. Extra 1d6 fire damage');
  await page.reload();
  await expect(attack).toContainText('plus 1d6 fire');

  // The character file is complete by itself.
  const download = page.waitForEvent('download');
  await page.click('[data-a=dl][data-v=json]');
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(file.carried[0].item).toMatchObject({ name: 'Emberfang', bases: ['Longsword'] });

  // Out to a file, deleted, and back in.
  await page.goto('/items/');
  const card = page.locator('.own .mi', { hasText: 'Emberfang' });
  const out = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Download' }).click();
  const item = await out;
  expect(item.suggestedFilename()).toBe('emberfang.json');
  const path = await item.path();
  await page.setInputFiles('#load', path);
  await expect(page.locator('#roll')).toHaveText('You already have Emberfang.');
  await card.getByRole('button', { name: 'Delete' }).click();
  await card.getByRole('button', { name: 'Really delete' }).click();
  await expect(card).toHaveCount(0);
  await page.setInputFiles('#load', path);
  await expect(card).toContainText('Extra 1d6 fire damage');
  await page.reload();
  await card.getByRole('button', { name: 'Copy' }).click();
  await expect(page.locator('.own .mi')).toHaveCount(2);
});

test('the builder offers your own items, and an update when you change one', async ({ page }) => {
  await hero(page);
  await design(page, 'Ward Ring');
  await page.selectOption('#i-type', 'Ring');
  await effect(page, 'ac');
  await page.click('#save');
  await saved(page);
  const designer = page.url();

  await page.goto('/characters/');
  await step(page, 'gear');
  const ac = +(await stat(page, 'Armour class'));
  await expect(page.locator('#main')).toContainText('304 magic items and 1 of your own');
  await page.fill('#q-magic', 'ward ring');
  await page.click('#g-magic button');
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 1);
  await expect(page.locator('.newer')).toHaveCount(0);
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.waitForTimeout(500);

  await page.goto(designer);
  await page.locator('.fx').getByLabel('How much').fill('3');
  await page.click('#save');
  await expect(page.locator('#roll')).toContainText('Test Barbarian still has the older version');
  await page.goto('/characters/');
  await step(page, 'gear');
  // Nothing changes until you say so.
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 1);
  await page.click('[data-a=mnew]');
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 3);
  await expect(page.locator('.newer')).toHaveCount(0);

  // The designer can do the same.
  await page.waitForTimeout(500);
  await page.goto(designer);
  await page.locator('.fx').getByLabel('How much').fill('2');
  await page.click('[data-a=refresh]');
  await expect(page.locator('#roll')).toContainText('now has the newest version');
  await page.goto('/characters/');
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 2);
});

test('a builder open in another tab picks up a gift instead of undoing it', async ({ page, context }) => {
  await hero(page);
  const builder = await context.newPage();
  await builder.goto('/characters/');
  await page.goto('/items/?id=srd-ring-of-protection');
  await page.click('[data-a=give]');
  await expect(page.locator('#roll')).toContainText('Given to');
  await builder.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await step(builder, 'sheet');
  await expect(builder.locator('#main')).toContainText('Ring of Protection');
});

test('browse, filter, copy an SRD item and read the power check', async ({ page }) => {
  await hero(page);
  await page.goto('/items/');
  await page.selectOption('#f-type', 'Weapon');
  await page.selectOption('#f-rarity', 'Rare');
  await expect(page.locator('#results')).toContainText('13 of 304');
  await page.fill('#f-text', 'weapon +2');
  await page.locator('.free button').first().click();
  await expect(page).toHaveURL(/id=srd-weapon-2/);
  await expect(page.locator('#main h2')).toHaveText('Weapon +2');
  await page.click('text=Change a copy of this');
  await expect(page.locator('#i-name')).toHaveValue('Weapon +2 copy');
  await page.selectOption('#i-rarity', 'Uncommon');
  await expect(page.locator('#power')).toContainText(
    'A +2 weapon is Rare in the free rules (Weapon +2). Yours is marked Uncommon.',
  );
  await page.click('text=Any axe');
  await expect(page.locator('#bases-count')).toHaveText('3 chosen');

  // Leaving with unsaved work asks first.
  await page.goBack();
  await page.click('#dlg [value=stay]');
  await expect(page.locator('#i-rarity')).toHaveValue('Uncommon');
  await page.click('[data-a=home]');
  await page.click('#dlg [value=save]');
  await expect(page.locator('.own')).toContainText('Weapon +2 copy');
});

test('every effect can be added, and unfinished ones are pointed out', async ({ page }) => {
  await hero(page, 'test-warlock');
  await design(page, 'Everything');
  const ids = await page
    .locator('details.add [data-a=add]')
    .evaluateAll((l) => l.map((b) => (b as HTMLElement).dataset.v!));
  expect(ids).toHaveLength(26);
  for (const id of ids) await effect(page, id);
  await expect(page.locator('.fx')).toHaveCount(26);
  await page.click('#save');
  await expect(page.locator('#problem')).toHaveText('Advantage on…: Say what the advantage is on.');
  await expect(page.locator(':focus')).toHaveAttribute('data-field', 'on');
  await page.keyboard.type('Stealth');
  await page.locator('[data-field=spell-pick]').selectOption('*');
  await page.getByLabel('Name of the spell').fill('Moonwalk');
  await page.getByLabel('The rule').fill('Hums at midnight.');
  await page.selectOption('[data-field=back-mode]', 'dice');
  await page.getByLabel('Plus').fill('1');
  await expect(page.locator('.fx', { hasText: 'How many charges' })).toContainText('regains 1d6 + 1 at dawn');
  await page.click('#save');
  await saved(page);
  await page.reload();
  // "To hit only" and "to damage only" with the same number are read back as one magic weapon bonus.
  await expect(page.locator('.fx')).toHaveCount(25);
  await expect(page.locator('.todo')).toHaveCount(0);
  await expect(page.locator('#try')).toContainText('Cast Moonwalk. Hums at midnight.');
  await expect(page.locator('#try')).toContainText('Warlock spell attacks');
});

test('hostile text stays text, and a broken file does no harm', async ({ page }) => {
  await hero(page);
  await page.goto('/items/');
  const item = {
    id: 'hb-hostile',
    name: HOSTILE,
    type: 'Weapon',
    rarity: 'Rare',
    bases: ['Longsword', 'Laser Rifle'],
    text: HOSTILE,
    effects: [
      { kind: 'resist', damage: '<img src=x onerror=hacked=1>' },
      { kind: 'advantage', on: HOSTILE },
      { kind: 'spell', spell: HOSTILE, cost: HOSTILE },
      { kind: 'extraDamage', dice: '1d6', damage: HOSTILE, when: HOSTILE },
      { kind: 'charges', max: 2, back: HOSTILE },
      { kind: 'text', text: HOSTILE },
    ],
  };
  await page.setInputFiles('#load', json('x.json', { format: 'dndmachine', v: 1, items: [item] }));
  await page.locator('.own [data-a=edit]').click();
  await expect(page.locator('#title')).toHaveText(HOSTILE);
  await page.click('[data-a=give]');
  await page.click('#roll a');
  await step(page, 'gear');
  await expect(page.locator('.mi b').first()).toHaveText(HOSTILE);
  await step(page, 'sheet');
  await expect(page.locator('#main')).toContainText('Magic items in use');
  await page.locator('#main tr', { hasText: HOSTILE }).locator('[data-a=dmg]').first().click();
  await expect(page.locator('#roll')).toContainText('damage');
  await expect(page.locator('#roll')).not.toContainText('NaN');
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
  await expect(page.locator('#main img')).toHaveCount(0);

  await page.goto('/items/');
  for (const bad of ['hello', '[]', { cls: 'wizard', name: 'x' }]) {
    await page.setInputFiles('#load', json('bad.json', bad));
    await expect(page.locator('#roll')).toHaveText('That file has no items from this app in it.');
  }
});

test('entries from other books can be edited, and reach the sheet and the printout', async ({ page }) => {
  await page.goto('/characters/');
  await importInto(page, fixture('test-warlock'));
  await step(page, 'story');
  await page.selectOption('#xk', 'Spell');
  await page.fill('#xn', 'Moonwalk');
  await page.fill('#xd', 'You glide.\nNobody sees your feet.');
  await page.click('[data-a=xadd]');
  await page.click('[data-a=xed][data-v="0"]');
  await expect(page.locator('#xn')).toBeFocused();
  await page.fill('#xn', HOSTILE);
  await page.fill('#xi', 'Level 2 · action');
  await page.click('[data-a=xsave]');
  await expect(page.locator('.ch')).toContainText('Level 2 · action');
  await page.click('[data-a=xed][data-v="0"]');
  await page.locator('#main').getByRole('button', { name: 'Cancel' }).click();
  await step(page, 'sheet');
  await expect(page.locator('.spl')).toContainText(HOSTILE);
  await expect(page.locator('.spl')).toContainText('Level 2 · action');
  const download = page.waitForEvent('download');
  await page.click('[data-a=dl][data-v=html]');
  const html = await readFile(await (await download).path(), 'utf8');
  expect(html).toContain('(Level 2 · action)</b> You glide.<br>Nobody sees your feet.');
  expect(html).not.toContain('<img');
  expect(html.indexOf('You glide.')).toBeLessThan(html.indexOf('<h2>Features</h2>'));
});

test('works by keyboard and fits a phone screen', async ({ page }) => {
  await hero(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await design(page, 'W'.repeat(110));
  await page.locator('details.add [data-v=attack]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.fx input').first()).toBeFocused();
  await page.locator('.fx [data-a=drop]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#add')).toBeFocused();
  await page.selectOption('#i-type', 'Wondrous');
  await page.locator('details.add [data-v=damage]').click();
  await page.locator('.picker summary').click();
  await page.getByLabel('Longbow').check();
  await expect(page.getByLabel('Longbow')).toBeFocused();
  await expect(page.locator('.says')).toContainText('+1 to damage rolls with longbow');
  await effect(page, 'spell');
  await fits();
  await page.locator('[data-field=spell-pick]').selectOption('Light');
  await page.click('[data-a=give]');
  await saved(page);
  await fits();
  await page.click('[data-a=home]');
  await expect(page.locator('.own')).toContainText('WWW');
  await fits();
  await page.click('.free button');
  await fits();
  await page.goto('/characters/');
  for (const s of ['gear', 'story', 'sheet']) {
    await step(page, s);
    await fits();
  }
});
