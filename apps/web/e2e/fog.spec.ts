import type { Page } from '@playwright/test';
import { expect, fixture, test } from './helpers.ts';

/** What the party screen was sent. */
const given = (page: Page): Promise<any[]> =>
  page.evaluate(
    () =>
      new Promise<any[]>((ok) => {
        const q = indexedDB.open('dndmachine');
        q.onsuccess = () => {
          const all = q.result.transaction('screen').objectStore('screen').getAll();
          all.onsuccess = () => {
            q.result.close();
            ok(all.result);
          };
        };
      }),
  );
const text = async (page: Page) => JSON.stringify(await given(page));
const wall = (x: number, door?: string) => [
  { x1: x, y1: 0, x2: x, y2: 4 },
  { x1: x, y1: 4, x2: x, y2: 5, ...(door ? { door } : {}) },
  { x1: x, y1: 5, x2: x, y2: 10 },
];
/** The place of a square in the window. The whole map is in view. */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
  const b = (await page.locator('#map').boundingBox())!;
  const s = Math.min((b.width - 24) / 30, (b.height - 24) / 10, 96);
  return [b.x + b.width / 2 + (x + 0.5 - 15) * s, b.y + b.height / 2 + (y + 0.5 - 5) * s];
}

test('fog covers the map, and lifts as the party moves and doors open', async ({ page, context }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#list a').first()).toBeVisible();
  const map = {
    id: 'map-f',
    name: 'Three rooms',
    width: 30,
    height: 10,
    feetPerSquare: 5,
    terrain: Array(300).fill('stone'),
    walls: [...wall(10, 'closed'), ...wall(20, 'secret')],
    labels: [
      { x: 14, y: 1, text: 'Crypt' },
      { x: 25, y: 1, text: 'Vault' },
    ],
    tokens: [{ id: 'o', x: 14, y: 6, size: 1, label: 'Ogre', ref: { type: 'monster', id: 'srd-ogre' } }],
  };
  await page.setInputFiles('#load', {
    name: 'm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'dndmachine', v: 1, maps: [map] })),
  });
  await expect(page.locator('#msg')).toContainText('1 added');
  await page.goto('/maps/index.html?id=map-f');
  await page.click('#tab-people');
  await page.locator('[data-a=hold]').first().click();
  await page.mouse.click(...(await at(page, 2, 4)));
  await expect(page.locator('#picked')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.click('#party-open');
  await page.click('#fog-tool-');
  await page.click('#fog-on');
  await expect(page.locator('#fog-do-uncover')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#party-open');
  await page.click('#monsters');
  await page.click('#party-start-');
  await expect(page.locator('#party-state')).toHaveText('The party sees this map.');
  let all = await text(page);
  for (const secret of ['Crypt', 'Vault', 'Ogre']) expect(all).not.toContain(secret);

  // The projector shows the first room and nothing else, and it fills the screen.
  const table = await context.newPage();
  await table.route(/fonts\./, (r) => r.abort());
  await table.setViewportSize({ width: 1100, height: 1000 });
  await table.goto('/table/');
  await expect(table.locator('#map')).toHaveAttribute('data-ready', 'true');
  const colour = (x: number, y: number) =>
    table.evaluate(
      ([x, y]) => {
        const c = document.querySelector<HTMLCanvasElement>('#map')!;
        return [...c.getContext('2d')!.getImageData(x!, y!, 1, 1).data].slice(0, 3);
      },
      [x, y],
    );
  expect(Math.max(...(await colour(500, 500)))).toBeGreaterThan(40);
  // The last of eleven columns is covered.
  expect(await colour(1060, 500)).toEqual([11, 9, 13]);

  // Opening the door lets them see through it.
  await page.bringToFront();
  await page.click('#party-open');
  await page.click('#tool-select');
  await page.mouse.click(...(await at(page, 9.5, 4)));
  await page.click('#door-now-open');
  await expect.poll(() => text(page)).toContain('"door":"open"');
  const seen = async () => (await given(page)).find((r) => r.id === 'map').map.fog.seen as string;
  const before = await seen();
  expect(await text(page)).not.toContain('Crypt');

  // Walking in shows the room, its label and the ogre. Undo takes all of that back.
  await page.mouse.move(...(await at(page, 2, 4)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, 11, 4)), { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => text(page)).toContain('Crypt');
  all = await text(page);
  expect(all).toContain('Ogre');
  expect(all).not.toContain('Vault');
  await page.click('#undo');
  await expect.poll(seen).toBe(before);
  await page.click('#redo');
  await expect.poll(() => text(page)).toContain('Crypt');

  // By hand: a room behind a secret door stays secret, and the DM is told.
  await page.click('#tool-fog');
  await page.mouse.click(...(await at(page, 25, 6)));
  await expect(page.locator('#hint')).toContainText('behind a secret door');
  expect(await text(page)).not.toContain('Vault');
  await page.click('#fog-do-cover');
  await page.mouse.click(...(await at(page, 14, 8)));
  await expect.poll(() => text(page)).not.toContain('Ogre');

  // It is saved with the map, and can be turned off.
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.reload();
  await page.click('#tool-fog');
  await page.selectOption('#fog-sight', 'hand');
  await page.click('#fog-off');
  await expect.poll(() => text(page)).toContain('Ogre');
  expect(await text(page)).not.toContain('Vault');
});

test('in the dark, the party sees by torchlight and loses sight of monsters', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#list a').first()).toBeVisible();
  const map = {
    id: 'map-f',
    name: 'Cave',
    width: 30,
    height: 10,
    feetPerSquare: 5,
    terrain: Array(300).fill('stone'),
    walls: [],
    labels: [],
    tokens: [
      { id: 'pc', x: 1, y: 4, size: 1, label: 'A', ref: { type: 'character', id: 'standin:fighter:3' } },
      { id: 'o', x: 7, y: 4, size: 1, label: 'Ogre', ref: { type: 'monster', id: 'srd-ogre' } },
      { id: 'c', x: 7, y: 6, size: 1, label: 'Chest' },
    ],
  };
  await page.setInputFiles('#load', {
    name: 'm.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'dndmachine', v: 1, maps: [map] })),
  });
  await expect(page.locator('#msg')).toContainText('1 added');
  await page.goto('/maps/index.html?id=map-f');
  await page.click('#tool-fog');
  await page.check('#fog-dark');
  await page.click('#fog-on');
  await expect(page.locator('#blind')).toBeVisible();
  await page.click('#party-open');
  await page.click('#monsters');
  await page.click('#party-start-');
  await expect(page.locator('#party-state')).toHaveText('The party sees this map.');
  await page.click('#party-open');
  expect(await text(page)).not.toContain('Ogre');

  // A torch shows the ogre, 30 feet away.
  await page.selectOption('#light-0', '40');
  await expect(page.locator('#blind')).toHaveCount(0);
  await expect.poll(() => text(page)).toContain('Ogre');

  // Walking away hides it again, but the chest is remembered.
  await page.click('#tool-select');
  const drag = async (x: number, to: number) => {
    await page.mouse.move(...(await at(page, x, 4)));
    await page.mouse.down();
    await page.mouse.move(...(await at(page, to, 4)), { steps: 5 });
    await page.mouse.up();
  };
  await drag(7, 20);
  await expect(page.locator('#unseen')).toBeVisible();
  await expect.poll(() => text(page)).not.toContain('Ogre');
  expect(await text(page)).toContain('Chest');

  // With a torch of its own it is seen from afar.
  await page.selectOption('#token-light', '40');
  await expect.poll(() => text(page)).toContain('Ogre');
  await page.click('#undo');
  await expect.poll(() => text(page)).not.toContain('Ogre');
});
