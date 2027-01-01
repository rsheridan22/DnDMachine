import type { GameMap } from '@dnd/core';
import type { Page } from '@playwright/test';
import { expect, test } from './helpers.ts';

const rows = <T>(page: Page, store: string): Promise<T[]> =>
  page.evaluate(
    (k) =>
      new Promise<any[]>((ok) => {
        const q = indexedDB.open('dndmachine');
        q.onsuccess = () => {
          const all = q.result.transaction(k).objectStore(k).getAll();
          all.onsuccess = () => {
            q.result.close();
            ok(all.result);
          };
        };
      }),
    store,
  );
const savedMap = async (page: Page): Promise<GameMap> => {
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  const id = new URL(page.url()).searchParams.get('id');
  return (await rows<GameMap>(page, 'maps')).find((m) => m.id === id)!;
};
const ready = (page: Page) => page.waitForSelector('#map[data-ready=true]');
async function spot(page: Page, x: number, y: number): Promise<[number, number]> {
  const { width, height } = await savedMap(page);
  const b = (await page.locator('#map').boundingBox())!;
  const s = Math.min((b.width - 24) / width, (b.height - 24) / height, 96);
  return [b.x + (b.width - width * s) / 2 + x * s, b.y + (b.height - height * s) / 2 + y * s];
}
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await spot(page, x, y)));
async function drag(page: Page, ...points: [number, number][]): Promise<void> {
  const at = [];
  for (const p of points) at.push(await spot(page, ...p));
  await page.mouse.move(...at[0]!);
  await page.mouse.down();
  for (const p of at.slice(1)) await page.mouse.move(...p, { steps: 8 });
  await page.mouse.up();
}
async function emptyLand(page: Page, w = 20, h = 12): Promise<void> {
  await page.goto('/maps/');
  await page.click('#kind-continent');
  await page.fill('#land-name', 'Testland');
  await page.fill('#land-w', String(w));
  await page.fill('#land-h', String(h));
  await page.selectOption('#land-ground', 'plains');
  await page.click('#new-land .pri');
  await ready(page);
}

test('each kind of map has its own start, tools and ground', async ({ page }) => {
  await page.goto('/maps/');
  await expect(page.locator('#new-map')).toBeVisible();
  await page.click('#kind-town');
  await expect(page.locator('#new-map')).toBeHidden();
  await page.fill('#town-name', 'Emptyham');
  await page.click('#new-town .pri');
  await ready(page);
  let m = await savedMap(page);
  expect([m.kind, m.name, m.feetPerSquare, m.terrain[0]]).toEqual(['town', 'Emptyham', 10, 'grass']);
  await expect(page.locator('#tab-encounter')).toHaveCount(0);
  await expect(page.locator('#tool-path')).toHaveCount(0);
  // A roof with the rectangle tool is a building.
  await page.click('#tool-box');
  await page.click('#ground-roof-slate');
  await drag(page, [10.5, 10.5], [14.5, 12.5]);
  m = await savedMap(page);
  expect(m.terrain.filter((t) => t === 'roof-slate')).toHaveLength(15);
  await page.click('#b-maps');
  await expect(page.locator('.card')).toContainText('Town, 80 × 60 squares');
  // The choice stays for the next map.
  await expect(page.locator('#new-town')).toBeVisible();
  await page.click('#kind-battle');
  await page.click('#new-map .pri');
  await ready(page);
  m = await savedMap(page);
  expect(m.kind).toBeUndefined();
  await expect(page.locator('#tab-encounter')).toBeVisible();
  await expect(page.locator('#tool-room')).toBeVisible();
  await page.click('#tool-brush');
  await expect(page.locator('#ground-stone')).toHaveAttribute('aria-pressed', 'true');
});

test('random towns and continents can be made again from their seed', async ({ page }) => {
  for (const [kind, form, seed] of [
    ['town', 'random-town', 'rt-seed'],
    ['continent', 'random-land', 'rl-seed'],
  ] as const) {
    const made: GameMap[] = [];
    for (let i = 0; i < 2; i++) {
      await page.goto('/maps/');
      await page.click(`#kind-${kind}`);
      await page.fill(`#${seed}`, 'again');
      await page.click(`#${form} .pri`);
      await ready(page);
      made.push(await savedMap(page));
    }
    expect(made[0]!.kind).toBe(kind);
    expect(made[0]!.id).not.toBe(made[1]!.id);
    expect({ ...made[1]!, id: '' }).toEqual({ ...made[0]!, id: '' });
  }
});

test('rivers and roads are drawn, measured, changed, erased and taken back', async ({ page }) => {
  await emptyLand(page);
  await page.click('#tool-path');
  await page.click('#path-road');
  await drag(page, [2, 6], [12, 6]);
  let [road] = (await savedMap(page)).paths!;
  expect(road!.kind).toBe('road');
  expect(road!.points).toHaveLength(4);
  await page.click('#tool-select');
  await click(page, 7, 6);
  // Ten squares of 12 miles, at 24 miles a day.
  await expect(page.locator('#path-far')).toHaveText('120 miles, 5 days on foot');
  await page.click('#path-now-border');
  [road] = (await savedMap(page)).paths!;
  expect(road!.kind).toBe('border');
  await page.click('#tool-measure');
  await drag(page, [2.5, 2.5], [5.5, 6.5]);
  await expect(page.locator('#hint')).toContainText('60 miles, 2½ days on foot');
  await page.click('#tool-erase');
  await click(page, 7, 6);
  expect((await savedMap(page)).paths ?? []).toHaveLength(0);
  await page.click('#undo');
  expect((await savedMap(page)).paths).toHaveLength(1);
  await page.click('#tab-map');
  await page.fill('#miles', '24');
  await page.press('#miles', 'Tab');
  await expect(page.locator('#across')).toHaveText('The map is 480 miles across: 20 days on foot.');
});

test('a label opens a town, and the town leads to a building and back', async ({ page }) => {
  await emptyLand(page);
  await page.click('#tool-object');
  await page.click('#object-village');
  await click(page, 10.5, 5.5);
  await page.click('#tool-label');
  await click(page, 10.5, 6.5);
  await page.fill('#label-text', 'Fairwick');
  await page.click('#make-map-town');
  await expect(page.locator('#map-name')).toHaveValue('Fairwick');
  let m = await savedMap(page);
  expect(m.kind).toBe('town');
  // The sign said village.
  expect(m.width).toBe(56);
  await expect(page.locator('#views .up')).toHaveText('‹ Testland');

  await click(page, m.labels[0]!.x, m.labels[0]!.y);
  await expect(page.locator('#label-text')).toHaveValue(m.labels[0]!.text);
  await page.click('#make-map-building');
  await expect(page.locator('#map-name')).toHaveValue(m.labels[0]!.text);
  m = await savedMap(page);
  expect(m.kind).toBeUndefined();
  expect(m.feetPerSquare).toBe(5);
  await page.click('#views .up');
  await expect(page.locator('#map-name')).toHaveValue('Fairwick');
  await page.click('#views .up');
  await expect(page.locator('#map-name')).toHaveValue('Testland');
  await page.click('#tool-select');
  await click(page, 10.5, 6.5);
  await page.click('#picked [data-a=goto]');
  await expect(page.locator('#map-name')).toHaveValue('Fairwick');
});

test('the party travels over a continent and discovers it, without learning more', async ({
  page,
  context,
}) => {
  await emptyLand(page);
  await page.click('#tool-path');
  await page.click('#path-road');
  await drag(page, [1, 6], [19, 6]);
  await page.click('#tool-label');
  await click(page, 17, 3);
  await page.fill('#label-text', 'Hidden Vale');
  await page.click('#tool-label');
  await click(page, 3, 4);
  await page.fill('#label-text', 'Homestead');
  await page.click('#make-map-town');
  await expect(page.locator('#map-name')).toHaveValue('Homestead');
  const town = (await savedMap(page)).id;
  await page.click('#views .up');
  await expect(page.locator('#map-name')).toHaveValue('Testland');
  await page.click('#tab-people');
  await page.click('#whole-party-');
  await click(page, 2.5, 6.5);
  let m = await savedMap(page);
  expect(m.tokens).toMatchObject([{ label: 'Party', party: true, x: 2, y: 6 }]);
  await page.click('#tool-fog');
  await page.click('#fog-on');
  m = await savedMap(page);
  expect(m.fog!.sight).toBe(2 * 12 * 5280);
  await page.click('#party-open');
  await page.click('#party-start-');
  await expect(page.locator('#party-state')).toHaveText('The party sees this map.');
  const given = async () => JSON.stringify(await rows(page, 'screen'));
  let text = await given();
  expect(text).toContain('Homestead');
  expect(text).toContain('"party":true');
  expect(text).not.toContain('Hidden Vale');
  expect(text).not.toContain('Testland');
  expect(text).not.toContain(town);
  const far = () =>
    given().then((t) => {
      const map = JSON.parse(t).find((r: any) => r.id === 'map').map as GameMap;
      return Math.max(...map.paths!.flatMap((p) => p.points.filter((_, i) => i % 2 === 0)));
    });
  expect(await far()).toBeLessThan(6);
  await page.click('#party-open');
  await page.click('#tool-select');
  await drag(page, [2.5, 6.5], [8.5, 6.5]);
  await expect.poll(far).toBeGreaterThan(9);
  expect(await far()).toBeLessThan(12);
  // By hand, the fog goes away under the brush.
  await page.click('#tool-fog');
  await drag(page, [16.5, 3.5], [17.5, 3.5]);
  await expect.poll(given).toContain('Hidden Vale');
  text = await given();
  expect(text).not.toContain(town);
  const table = await context.newPage();
  await table.route(/fonts\./, (r) => r.abort());
  await table.goto('/table/');
  await expect(table.locator('#map')).toHaveAttribute('data-ready', 'true');
});

test('a town is printed on one sheet, or at an inch for each square', async ({ page }) => {
  await page.goto('/maps/');
  await page.click('#kind-town');
  await page.click('#random-town .pri');
  await ready(page);
  await page.click('#tab-export');
  await expect(page.locator('#sheets')).toBeHidden();
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = String(document.querySelectorAll('#print section').length);
    };
  });
  await page.click('#print-');
  await expect(page.locator('body')).toHaveAttribute('data-printed', '1');
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await page.selectOption('#fit', 'inch');
  await expect(page.locator('#sheets')).toContainText('sheets');
});
