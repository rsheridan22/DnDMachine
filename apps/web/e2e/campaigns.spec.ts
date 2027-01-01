import { readFileSync } from 'node:fs';
import { characters, expect, fixture, test } from './helpers.ts';

const name = characters('four-characters')[0].name;
const back = /‹ The Sunken Keep/;

test('a campaign gathers what is made for it in every tool', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#list')).toContainText(name);
  await page.locator('#campaigns a', { hasText: 'New campaign' }).click();
  await page.fill('#new-name', 'The Sunken Keep');
  await page.click('text=Make the campaign');
  await expect(page.locator('#name')).toHaveText('The Sunken Keep');

  await page.selectOption('#add-characters', { label: name });
  await expect(page.locator('#party table')).toContainText(name);
  await page.fill('#item-name', 'Bag of Holding');
  await page.click('#f-item button:text("Add")');
  await expect(page.locator('#items .things')).toContainText('not given out yet');

  // A new encounter starts with the party, and joins.
  await page.click('#encounters >> text=New encounter');
  await expect(page.locator('#party')).toContainText(name);
  await page.fill('#describe textarea', 'moderate fight, goblins');
  await page.locator('#describe button.pri').click();
  await expect(page.locator('#saved')).toHaveText('Added to The Sunken Keep.');
  await expect(page.locator('#main-menu')).toContainText(back);
  // So does the map it is put on.
  await page.click('#b-map');
  await page.click('text=Make the dungeon');
  await expect(page.locator('#roll')).toHaveText('Added to The Sunken Keep.');
  await page.click('#tab-encounter');
  await page.click('[data-a=place-encounter]');
  await expect(page.locator('#roll')).toContainText('placed');
  await page.locator('#main-menu a', { hasText: back }).click();
  await expect(page.locator('#maps .things li')).toHaveCount(1);
  await expect(page.locator('#encounters .things')).toContainText(/difficulty · on Dungeon/);

  // The menu keeps the campaign on the way to a tool.
  await page.locator('#main-menu a', { hasText: 'Magic items' }).click();
  await expect(page.locator('#main-menu')).toContainText(back);
  await page.goto(page.url().replace('?', '?new=1&'));
  await page.fill('#i-name', 'Keep Key');
  await page.locator('button', { hasText: /^Save/ }).first().click();
  await expect(page.locator('#roll')).toContainText('Added to The Sunken Keep.');
  await page.locator('#main-menu a', { hasText: back }).click();
  await expect(page.locator('#items .things')).toContainText('Keep Key');
  await page.locator('#party a', { hasText: 'New character' }).click();
  await page.locator('main .cards button').first().click();
  await expect(page.locator('#saved')).toHaveText('Added to The Sunken Keep.');
  await page.locator('#main-menu a', { hasText: back }).click();
  await expect(page.locator('#line')).toContainText('2 characters');

  // Running it from here goes straight to the map.
  await page.locator('#encounters a', { hasText: 'Run it' }).click();
  await page.click('#fight-');
  await page.click('#next-turn');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.locator('#main-menu a', { hasText: back }).click();
  await expect(page.locator('#encounters')).toContainText('fight in round 1');
});

test('scenes, the session log, undo, a file and deleting', async ({ page }) => {
  await page.goto('/campaigns/');
  await page.fill('#new-name', 'Keep');
  await page.click('text=Make the campaign');
  await page.fill('#outline', '1. The inn\n2. Wolves on the road\n3. The hidden door');
  await page.click('text=Add scenes >> nth=-1');
  const rows = page.locator('.scenes > li');
  await expect(rows).toHaveCount(3);
  await expect(page.locator('.upnext')).toContainText('The inn');
  await rows.nth(0).locator('input[type=checkbox]').check();
  await expect(page.locator('.upnext')).toContainText('Wolves');
  await expect(page.locator('#line')).toHaveText('1 of 3 scenes played');

  await rows.nth(1).getByLabel('What happens').fill('Four wolves & a <b>leader</b>');
  await rows.nth(1).locator('text=Move down').click();
  await expect(rows.nth(2)).toContainText('3. Wolves on the road');
  await expect(rows.nth(2).getByLabel('What happens')).toHaveValue('Four wolves & a <b>leader</b>');
  await rows.nth(2).locator('text=Remove').click();
  await expect(rows).toHaveCount(2);
  await page.click('#b-undo');
  await expect(rows).toHaveCount(3);

  await page.click('#b-session');
  await page.keyboard.type('We met the innkeeper.');
  await page.fill('#campaign-notes', 'first');
  await page.click('#b-undo');
  await expect(page.locator('#campaign-notes')).toHaveValue('');
  await page.fill('#campaign-notes', 'The innkeeper lies.');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.reload();
  await expect(page.locator('#sessions textarea')).toHaveValue('We met the innkeeper.');
  await expect(page.locator('#campaign-notes')).toHaveValue('The innkeeper lies.');

  const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=Download')]);
  const file = await d.path();
  expect(JSON.parse(readFileSync(file, 'utf8')).campaigns).toHaveLength(1);
  await page.click('#acts [data-a=delete]');
  await page.click('#f-delete .pri');
  await expect(page.locator('#start')).not.toContainText('Your campaigns');
  await page.setInputFiles('#load', file);
  await expect(page.locator('#name')).toHaveText('Keep');
  await expect(rows).toHaveCount(3);
  await expect(page.locator('#campaign-notes')).toHaveValue('The innkeeper lies.');
});
