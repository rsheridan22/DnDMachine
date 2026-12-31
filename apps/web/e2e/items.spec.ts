import { readFile } from 'node:fs/promises';
import { expect, fixture, importInto, stat, step, test } from './helpers.ts';

const add = async (page: any, search: string, name: string) => {
  await page.fill('#q-magic', search);
  await page.locator('#g-magic button', { hasText: name }).first().click();
};

test('a +1 sword and a Ring of Protection change the sheet by themselves', async ({ page }) => {
  await page.goto('/characters/');
  await importInto(page, fixture('test-barbarian'));
  await step(page, 'gear');
  const ac = +(await stat(page, 'Armour class'));
  await add(page, 'ring protection', 'Ring of Protection');
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 1);
  await add(page, 'weapon +1', 'Weapon +1');
  await page.selectOption('[data-mb="1"]', 'Longsword');
  await step(page, 'sheet');
  await expect(page.locator('#main')).toContainText('Longsword +1');
  await expect(page.locator('#main')).toContainText('Magic items in use');

  const download = page.waitForEvent('download');
  await page.click('[data-a=dl][data-v=html]');
  const html = await readFile(await (await download).path(), 'utf8');
  expect(html).toContain('<b>Longsword +1</b>');
  expect(html).toContain('<h2>Magic items</h2>');

  // Still there after a reload, and gone once taken off.
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.waitForTimeout(500);
  await page.reload();
  expect(+(await stat(page, 'Armour class'))).toBe(ac + 1);
  await step(page, 'gear');
  await page.click('[data-a=mworn][data-v="0"]');
  expect(+(await stat(page, 'Armour class'))).toBe(ac);
  await expect(page.locator('.mi.off')).toContainText('No effect now: not in use');
  await page.click('[data-a=mworn][data-v="0"]');
  await page.click('[data-a=matt][data-v="0"]');
  await expect(page.locator('.mi.off')).toContainText('you are not attuned to it');
});

test('charges are spent and come back by the item’s own rule', async ({ page }) => {
  await page.goto('/characters/');
  await importInto(page, fixture('test-warlock'));
  await step(page, 'gear');
  await add(page, 'scarab', 'Scarab of Protection');
  await add(page, 'wand of fear', 'Wand of Fear');
  await step(page, 'sheet');
  const pips = (n: string) => page.locator('.pips', { hasText: n });
  for (const n of ['Scarab of Protection charges', 'Wand of Fear charges'])
    await pips(n).getByText('Spend one').click();
  await expect(pips('Scarab')).toContainText('11 of 12');
  await expect(pips('Wand of Fear')).toContainText('6 of 7');
  await page.click('[data-a=rest]');
  await expect(pips('Wand of Fear')).toContainText('7 of 7'); // 1d6 + 1 always covers one
  await expect(pips('Scarab')).toContainText('11 of 12'); // never come back
});

test('the backup restores everything in another browser', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#msg')).toHaveText('3 added.');
  const download = page.waitForEvent('download');
  await page.click('#save');
  const file = await (await download).path();
  const other = await (await browser.newContext()).newPage();
  await other.goto(baseURL!);
  await other.setInputFiles('#load', file);
  await expect(other.locator('#msg')).toHaveText('3 added.');
  await other.setInputFiles('#load', {
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('hello'),
  });
  await expect(other.locator('#msg')).toContainText('not a backup');
  await other.locator('#list a').first().click();
  await expect(other.locator('#main')).toContainText('Character sheet');
});

test('new, copy, delete and undo', async ({ page }) => {
  await page.goto('/');
  await page.click('text=New character');
  await expect(page).toHaveURL(/characters\/index\.html$/);
  await page.click('#b-new');
  await page.click('#b-fill');
  for (const s of ['class', 'origin', 'abilities', 'skills', 'spells', 'gear', 'story', 'sheet'])
    await step(page, s);
  await step(page, 'story');
  await page.fill('#name-i', 'Test Hero');
  await page.click('#b-roster');
  await page.locator('.ch', { hasText: 'Test Hero' }).locator('[data-a=dup]').click();
  await expect(page.locator('#name')).toHaveText('Test Hero copy');
  await page.click('#b-roster');
  const del = page.locator('.ch', { hasText: 'Test Hero copy' }).locator('[data-a=del]');
  await del.click();
  await del.click();
  await expect(page.locator('.ch')).toHaveCount(1);
  await page.click('#dlg [data-a=close]');
  await page.waitForTimeout(500);
  await page.goto('/');
  await expect(page.locator('#list a')).toHaveCount(2); // the hero and "New character"
});

test('fits a phone screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/characters/');
  await importInto(page, fixture('norville'));
  await step(page, 'gear');
  for (const [s, n] of [
    ['staff of power', 'Staff of Power'],
    ['flame', 'Flame Tongue'],
  ])
    await add(page, s!, n!);
  for (const s of ['gear', 'sheet']) {
    await step(page, s);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});
