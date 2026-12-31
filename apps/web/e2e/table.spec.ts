import type { Page } from '@playwright/test';
import { characters, expect, fixture, test } from './helpers.ts';

const name = characters('four-characters')[0].name;
/** All that the party screen has been given, as text. */
const given = (page: Page): Promise<string> =>
  page.evaluate(
    () =>
      new Promise<string>((ok) => {
        const q = indexedDB.open('dndmachine');
        q.onsuccess = () => {
          const all = q.result.transaction('screen').objectStore('screen').getAll();
          all.onsuccess = () => {
            q.result.close();
            ok(JSON.stringify(all.result));
          };
        };
      }),
  );
const sent = (page: Page) => expect(page.locator('#party-state')).toHaveText('The party sees this map.');
/** The colour in the middle of a square on the party screen. */
const colour = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector<HTMLCanvasElement>('#map')!;
      return [...c.getContext('2d')!.getImageData(c.width * x!, c.height * y!, 1, 1).data];
    },
    [x, y],
  );

test('the party screen follows the map and the fight, and gets no secrets', async ({ page, context }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#list')).toContainText(name);
  const file = {
    format: 'dndmachine',
    v: 1,
    maps: [
      {
        id: 'map-t',
        name: 'The traitor’s cellar',
        width: 20,
        height: 10,
        feetPerSquare: 5,
        terrain: Array(200).fill('stone'),
        walls: [{ x1: 10, y1: 0, x2: 10, y2: 1, door: 'locked' }],
        labels: [
          { x: 3, y: 3, text: 'Great hall' },
          { x: 5, y: 5, text: 'TRAP HERE', secret: true },
        ],
        tokens: [
          {
            id: 'a',
            x: 2,
            y: 2,
            size: 1,
            label: 'Goblin One',
            ref: { type: 'monster', id: 'srd-goblin-warrior' },
          },
          { id: 'b', x: 4, y: 2, size: 1, label: 'Lurker', ref: { type: 'monster', id: 'srd-goblin-boss' } },
        ],
      },
    ],
  };
  await page.setInputFiles('#load', {
    name: 'm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator('#msg')).toContainText('1 added');

  const table = await context.newPage();
  const errors: string[] = [];
  table.on('pageerror', (e) => errors.push(e.message));
  await table.route(/fonts\./, (r) => r.abort());
  await table.setViewportSize({ width: 1600, height: 900 });
  await table.goto('/table/');
  await expect(table.locator('#wait')).toBeVisible();

  await page.goto('/maps/index.html?id=map-t');
  await page.click('#tab-people');
  await page.locator('[data-a=party]').click();
  await page.click('#party-open');
  await page.click('#party-start-');
  await sent(page);
  await expect(table.locator('#shown')).toBeVisible();
  await expect(table.locator('#wait')).toBeHidden();
  await expect(table.locator('#map')).toHaveAttribute('data-ready', 'true');
  // A tab at the back draws nothing, and pressing buttons waits for drawing.
  await page.bringToFront();
  let all = await given(page);
  expect(all).toContain('Great hall');
  for (const secret of ['TRAP', 'traitor', 'Goblin', 'Lurker', 'locked']) expect(all).not.toContain(secret);

  // Monsters, but not the hidden one.
  await page.check('#monsters');
  await sent(page);
  await expect.poll(() => given(page)).toContain('Lurker');
  await page.click('#party-open');
  await page.click('#tab-encounter');
  await page.click('#fight-');
  for (const box of await page.locator('.ini input').all()) {
    await box.fill('10');
    await box.blur();
  }
  const lurker = page.locator('.ini', { hasText: 'Lurker' }).locator('input');
  await lurker.fill('30');
  await lurker.blur();
  await page.click('#next-turn');
  await expect(table.locator('#turns [aria-current]')).toContainText('Lurker');
  await page.check('#token-hidden');
  await expect(table.locator('#turns')).toContainText('A monster’s turn');
  await expect(table.locator('#turns')).toContainText('Goblin One');
  await expect(table.locator('#turns')).not.toContainText('Lurker');
  expect(await given(page)).not.toContain('Lurker');

  // Hit points: numbers for the party, words for monsters.
  await page.locator('#order button', { hasText: 'Goblin One' }).click();
  const hp = Number(await page.locator('#hp-now').innerText());
  await page.fill('#hit-n', String(hp - 1));
  await page.click('#hurt-');
  await expect(table.locator('#turns li', { hasText: 'Goblin One' })).toContainText('Bloodied');
  await expect(table.locator('#turns li', { hasText: name })).toContainText(/\d+\/\d+/);
  expect(await given(page)).not.toContain(`1/${hp}`);

  // Only a part of the map, then the curtain.
  await page.click('#zoom-in');
  await page.click('#zoom-in');
  await page.click('#zoom-in');
  await page.click('#party-open');
  await page.click('#party-area-mine');
  await expect.poll(() => given(page)).toContain('"area":{');
  await page.fill('#party-words', 'Meanwhile <b>elsewhere</b>');
  await page.click('#party-dark-');
  await expect(table.locator('#curtain')).toHaveText('Meanwhile <b>elsewhere</b>');
  await expect(table.locator('#turns')).toBeHidden();

  // Both sides find their way back after a reload.
  await expect(page.locator('#party-state')).toHaveText('The curtain is down.');
  await page.reload();
  await table.reload();
  await expect(table.locator('#curtain')).toBeVisible();
  await expect(page.locator('#party-open')).toHaveText('On screen');
  await page.click('#party-open');
  await expect(page.locator('#party-words')).toHaveValue('Meanwhile <b>elsewhere</b>');
  await page.click('#party-dark-');
  await expect(table.locator('#curtain')).toBeHidden();
  await expect(table.locator('#turns')).toBeVisible();
  await page.click('#party-area-');
  await page.click('#party-stop-');
  await expect(table.locator('#wait')).toBeVisible();
  all = await given(page);
  expect(all).toContain('"mapId":null');
  expect(errors).toEqual([]);
});

test('what lies outside the chosen part is never drawn', async ({ page, context }) => {
  await page.goto('/maps/');
  await page.fill('#new-w', '40');
  await page.fill('#new-h', '20');
  await page.locator('#new-map button').click();
  await page.click('#party-open');
  await page.click('#party-start-');
  await sent(page);
  const table = await context.newPage();
  await table.route(/fonts\./, (r) => r.abort());
  await table.setViewportSize({ width: 1600, height: 500 });
  await table.goto('/table/');
  await expect(table.locator('#map')).toHaveAttribute('data-ready', 'true');
  // A map of 40 by 20 is 1000 wide here, in the middle.
  expect((await colour(table, 0.25, 0.5))[3]).toBe(255);
  await page.bringToFront();
  for (let i = 0; i < 4; i++) await page.click('#zoom-in');
  await page.click('#party-area-mine');
  await sent(page);
  await table.bringToFront();
  await expect.poll(async () => (await colour(table, 0.1, 0.5))[3]).toBe(0);
  expect((await colour(table, 0.5, 0.5))[3]).toBe(255);
});
