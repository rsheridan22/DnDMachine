import { characters, expect, fixture, test } from './helpers.ts';

test('the menu leads to every tool, and all share what is saved', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  const name = characters('four-characters')[0].name;
  await expect(page.locator('#list')).toContainText(name);
  for (const [link, at] of [
    ['Campaigns', '/campaigns/'],
    ['Characters', '/characters/'],
    ['Maps', '/maps/'],
    ['Encounters', '/encounters/'],
    ['Magic items', '/items/'],
  ] as const) {
    await page.locator('#main-menu a', { hasText: link }).click();
    await expect(page).toHaveURL(new RegExp(at));
    await expect(page.locator('#main-menu [aria-current]')).toHaveText(link);
  }
  // The menu stays while a map is open.
  await page.locator('#main-menu a', { hasText: 'Maps' }).click();
  await page.getByText('Make the dungeon').click();
  await page.locator('#main-menu a', { hasText: 'Encounters' }).click();
  await expect(page.locator('#party')).toContainText(name);
  await page.locator('#main-menu a', { hasText: 'DnDMachine' }).click();
  await expect(page.locator('#list')).toContainText(name);
});

test('an encounter with stand-in characters goes onto a map', async ({ page }) => {
  await page.goto('/encounters/');
  await page.fill(
    '#describe textarea',
    '3 level 3 characters: a fighter, a monk and a wizard. Moderate fight, goblins',
  );
  await page.locator('#describe button.pri').click();
  await expect(page.locator('#fight')).toContainText(/goblin/i);
  await page.click('#b-map');
  await expect(page).toHaveURL(/maps/);
  await page.getByText('Make the dungeon').click();
  await page.locator('[role=tab]', { hasText: 'Encounter' }).click();
  await page.locator('#panel [data-a=place-encounter]').first().click();
  await expect(page.locator('body')).toContainText(/\d+ placed\./);
  await expect(page.locator('body')).not.toContainText('could not be found');
});
