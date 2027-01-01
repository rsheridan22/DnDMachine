import { readFile } from 'node:fs/promises';
import type { GameMap } from '@dnd/core';
import type { Page } from '@playwright/test';
import { characters, expect, fixture, stat, test } from './helpers.ts';

const saved = <T = any>(page: Page, kind: string): Promise<T[]> =>
  page.evaluate(
    (k) =>
      new Promise<any[]>((ok, no) => {
        const q = indexedDB.open('dndmachine');
        q.onerror = () => no(q.error);
        q.onsuccess = () => {
          const all = q.result.transaction(k).objectStore(k).getAll();
          all.onsuccess = () => {
            q.result.close();
            ok(all.result);
          };
        };
      }),
    kind,
  );
const savedMap = async (page: Page): Promise<GameMap> => {
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  const id = new URL(page.url()).searchParams.get('id');
  return (await saved<GameMap>(page, 'maps')).find((m) => m.id === id)!;
};
const ready = (page: Page) => page.waitForSelector('#map[data-ready=true]');
async function newMap(page: Page, w: number, h: number, ground = ''): Promise<void> {
  if (!page.url().includes('/maps/')) await page.goto('/maps/');
  await page.fill('#new-w', String(w));
  await page.fill('#new-h', String(h));
  await page.selectOption('#new-ground', ground);
  await page.click('text=Make the map');
  await ready(page);
}
/** Where a place on the map is in the window, while the whole map is shown. */
async function spot(page: Page, x: number, y: number): Promise<[number, number]> {
  const { width, height } = await savedMap(page);
  const b = (await page.locator('#map').boundingBox())!;
  const s = Math.min((b.width - 24) / width, (b.height - 24) / height, 96);
  return [b.x + (b.width - width * s) / 2 + x * s, b.y + (b.height - height * s) / 2 + y * s];
}
async function drag(page: Page, x1: number, y1: number, x2: number, y2: number): Promise<void> {
  await page.mouse.move(...(await spot(page, x1, y1)));
  await page.mouse.down();
  await page.mouse.move(...(await spot(page, x2, y2)), { steps: 6 });
  await page.mouse.up();
}
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await spot(page, x, y)));
async function png(page: Page): Promise<Buffer> {
  const download = page.waitForEvent('download');
  await page.click('#png-');
  return readFile(await (await download).path());
}
const loadAll = async (page: Page, ...files: string[]) => {
  await page.goto('/');
  for (const f of files) {
    await page.setInputFiles('#load', fixture(f));
    await expect(page.locator('#msg')).toContainText('added');
    await page.locator('#msg').evaluate((el) => (el.textContent = ''));
  }
};

test('a room with a secret door is saved, and players see only wall', async ({ page }) => {
  await newMap(page, 12, 10);
  await page.keyboard.press('o');
  await drag(page, 2.5, 2.5, 7.5, 6.5);
  let map = await savedMap(page);
  expect(map.terrain.filter((t) => t === 'stone')).toHaveLength(30);
  expect(map.walls).toHaveLength(4);
  await page.click('#tab-export');
  await page.click('#export-view-players');
  const plain = await png(page);

  await page.keyboard.press('d');
  await page.click('#door-secret');
  await click(page, 8.05, 4.5);
  await page.keyboard.press('l');
  await click(page, 4, 4);
  await expect(page.locator('#label-text')).toBeFocused();
  await page.keyboard.type('Trapped <b>');
  await page.check('#label-secret');
  await page.waitForTimeout(500);
  await page.reload();
  await ready(page);
  map = await savedMap(page);
  expect(map.walls.filter((w) => w.door)).toEqual([{ x1: 8, y1: 4, x2: 8, y2: 5, door: 'secret' }]);
  expect(map.labels).toEqual([{ x: 4, y: 4, text: 'Trapped <b>', secret: true }]);

  // The strongest check there is: the players' picture is the same, byte for byte, as before the secrets.
  await page.click('#tab-export');
  const all = await png(page);
  await page.click('#export-view-players');
  const hidden = await png(page);
  expect(hidden.equals(plain)).toBe(true);
  expect(all.equals(plain)).toBe(false);
  expect([hidden.readUInt32BE(16), hidden.readUInt32BE(20)]).toEqual([12 * 70, 10 * 70]);

  // The same on the screen, where nothing can be changed.
  await page.click('#view-players');
  await expect(page.locator('#tool-brush')).toBeDisabled();
  await expect(page.locator('#side')).not.toContainText('Trapped');
  await page.keyboard.press('e');
  await click(page, 4, 4);
  expect(await savedMap(page)).toEqual(map);
});

test('undo and redo go through every kind of change', async ({ page }) => {
  await newMap(page, 12, 10);
  const steps = [await savedMap(page)];
  const did = async () => {
    await page.waitForTimeout(450);
    steps.push(await savedMap(page));
    expect(steps.at(-1)).not.toEqual(steps.at(-2));
  };
  await page.keyboard.press('b');
  await page.click('#ground-grass');
  await drag(page, 1.5, 1.5, 9.5, 1.5);
  expect((await did(), steps.at(-1)!.terrain.filter((t) => t === 'grass'))).toHaveLength(9);
  await page.keyboard.press('f');
  await page.click('#ground-water');
  await click(page, 0.5, 8.5);
  await did();
  await page.keyboard.press('w');
  await drag(page, 2, 5, 9, 5.3);
  await did();
  expect(steps.at(-1)!.walls).toEqual([{ x1: 2, y1: 5, x2: 9, y2: 5 }]);
  await page.keyboard.press('p');
  await page.click('#object-chest');
  await click(page, 5.5, 7.5);
  await did();
  await page.keyboard.press('v');
  await drag(page, 5.5, 7.5, 6.5, 7.5);
  await did();
  expect(steps.at(-1)!.terrain[7 * 12 + 6]).toBe('water+chest');
  await page.keyboard.press('e');
  await drag(page, 3.5, 5, 4.5, 5);
  await did();
  expect(steps.at(-1)!.walls).toHaveLength(2);
  await page.click('#tab-map');
  await page.fill('#size-w', '6');
  await page.keyboard.press('Tab');
  await expect(page.locator('#cut')).toContainText('cuts off');
  await page.click('#resize-');
  await did();
  await page.locator('#map').focus();
  for (let i = steps.length - 2; i >= 0; i--) {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(450);
    expect(await savedMap(page)).toEqual(steps[i]);
  }
  await expect(page.locator('#undo')).toBeDisabled();
  for (let i = 1; i < steps.length; i++) await page.keyboard.press('Control+Shift+Z');
  await page.waitForTimeout(450);
  expect(await savedMap(page)).toEqual(steps.at(-1));
});

test('a random dungeon is connected and prints to scale', async ({ page }) => {
  await page.goto('/maps/');
  await page.fill('#dun-seed', 'cellar');
  await page.click('text=Make the dungeon');
  await ready(page);
  const map = await savedMap(page);
  // Every floor square can be reached from every other one, going through doors but not walls.
  const floor = map.terrain.map((t) => !!t && !t.startsWith('rock'));
  const blocked = (x: number, y: number, x2: number, y2: number) =>
    map.walls.some(
      (w) =>
        !w.door &&
        (x === x2
          ? w.y1 === w.y2 && w.y1 === Math.max(y, y2) && Math.min(w.x1, w.x2) <= x && x < Math.max(w.x1, w.x2)
          : w.x1 === w.x2 &&
            w.x1 === Math.max(x, x2) &&
            Math.min(w.y1, w.y2) <= y &&
            y < Math.max(w.y1, w.y2)),
    );
  const seen = new Set([floor.indexOf(true)]);
  for (const i of seen) {
    const [x, y] = [i % map.width, Math.floor(i / map.width)];
    for (const [a, b] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as [number, number][])
      if (
        a >= 0 &&
        b >= 0 &&
        a < map.width &&
        b < map.height &&
        floor[b * map.width + a] &&
        !blocked(x, y, a, b)
      )
        seen.add(b * map.width + a);
  }
  expect(seen.size).toBeGreaterThan(100);
  expect(seen.size).toBe(floor.filter(Boolean).length);

  // 40 × 30 squares on Letter paper: 10 × 7 sideways needs 4 × 5 = 20 sheets, 8 × 10 upright 5 × 3 = 15.
  await page.click('#tab-export');
  await page.selectOption('#paper', 'letter');
  await expect(page.locator('#sheets')).toContainText('15 sheets, 5 across and 3 down');
  await page.evaluate(() => {
    window.print = () => ((window as any).printed = true);
  });
  await page.click('#print-');
  await page.waitForFunction(() => (window as any).printed, null, { timeout: 25_000 });
  await expect(page.locator('#print section')).toHaveCount(15);
  await expect(page.locator('#print section').first()).toContainText('A2 goes to the right · B1 goes below');
  await page.emulateMedia({ media: 'print' });
  // 96 CSS pixels are one inch.
  const first = (await page.locator('#print img').first().boundingBox())!;
  expect([first.width, first.height]).toEqual([8 * 96, 10 * 96]);
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(15);
  expect(pdf).toContain('/MediaBox [0 0 612 792]');
  await page.emulateMedia({ media: null });
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print section')).toHaveCount(0);
  await expect(page.locator('#map')).toBeVisible();
});

test('the party goes on the map with the numbers of the character page', async ({ page }) => {
  await loadAll(page, 'four-characters', 'test-warlock');
  await page.goto('/characters/?id=testwarlock');
  const want = {
    ac: await stat(page, 'Armour class'),
    hp: await stat(page, 'Hit points'),
    speed: `${await stat(page, 'Speed')} ft.`,
    dc: await stat(page, 'Spell DC'),
  };
  const passive = /Passive Perception (\d+)/.exec(await page.locator('#main').innerText())![1];
  await newMap(page, 24, 16, 'grass');
  await page.click('#tab-people');
  await expect(page.locator('.person')).toHaveCount(4);
  await page.click('text=Place everyone');
  await expect(page.locator('#panel')).toContainText('Everyone is on the map.');
  await page.waitForTimeout(450);
  const { tokens } = await savedMap(page);
  expect(tokens.map((t) => t.ref!.id).sort()).toEqual(
    [...characters('four-characters').map((c) => c.id), 'testwarlock'].sort(),
  );

  await page.click('#find-testwarlock');
  const card = page.locator('#picked');
  await expect(card.locator('h3')).toHaveText('Test Warlock');
  for (const [k, v] of Object.entries({ ...want, pp: passive }))
    await expect(card.locator(`[data-n=${k}]`)).toHaveText(v!);
  // Moving is never a second token.
  await page.click('#hold-testwarlock');
  await page.click('#zoom-fit');
  await click(page, 2.5, 2.5);
  await page.waitForTimeout(450);
  let now = (await savedMap(page)).tokens;
  expect(now).toHaveLength(4);
  expect(now.find((t) => t.ref!.id === 'testwarlock')).toMatchObject({ x: 2, y: 2 });

  await page.click('#sheet-link');
  await expect(page.locator('#name')).toHaveText('Test Warlock');
  // A new name on the sheet is the name on the map, and a deleted character leaves a marker.
  await page.click('#s-story');
  await page.fill('#name-i', 'Renamed');
  await page.waitForTimeout(500);
  await page.goBack();
  await ready(page);
  await click(page, 2.5, 2.5);
  await expect(card.locator('h3')).toHaveText('Renamed');
  await page.click('#tool-room');
  await drag(page, 10.5, 10.5, 12.5, 12.5);
  await page.waitForTimeout(450);
  await page.evaluate(
    () =>
      new Promise<void>((ok) => {
        const q = indexedDB.open('dndmachine');
        q.onsuccess = () => {
          const tx = q.result.transaction('characters', 'readwrite');
          tx.objectStore('characters').delete('testwarlock');
          tx.oncomplete = () => (q.result.close(), ok());
        };
      }),
  );
  await page.reload();
  await ready(page);
  await click(page, 2.5, 2.5);
  await expect(card.locator('h3')).toHaveText('Renamed');
  await expect(card).toContainText('plain marker');
  now = (await savedMap(page)).tokens;
  expect(now).toHaveLength(4);
});

test('ability areas and lines of sight stop at walls', async ({ page }) => {
  await loadAll(page, 'test-warlock');
  await page.goto('/maps/');
  await newMap(page, 20, 12, 'stone');
  await page.click('#tab-people');
  await page.fill('#monster-search', 'ogre');
  await page.click('#monster-srd-ogre');
  await click(page, 9, 5);
  await click(page, 17, 5);
  await page.keyboard.press('w');
  await drag(page, 12, 0, 12, 12);
  await page.click('#tab-people');
  await page.click('#hold-testwarlock');
  await click(page, 4.5, 5.5);
  const card = page.locator('#picked');
  await expect(card.locator('h3')).toHaveText('Test Warlock');
  await page.selectOption('#look', 'line');
  await expect(page.locator('#in-sight')).toContainText('Seen: Ogre');
  await expect(page.locator('#in-sight')).toContainText('Not seen: Ogre 2');

  await page.click('summary:text-is("Spells")');
  await page.click('.abl button:has-text("Fireball")');
  const caught = page.locator('#caught');
  // Beside the wall: both Ogres are within 20 feet of the point, but the wall protects the second.
  await click(page, 12, 5);
  await expect(caught).toContainText(/In the area \(\d+ squares\): Ogre$/);
  // By keyboard: a cone of 15 feet to the right reaches 3 squares, so not the Ogre at 5.
  await page.click('.abl button:has-text("Burning Hands")');
  await expect(caught).toContainText('(5 squares): nobody');
  // Fireball again, aimed with the arrow keys: the wall is at 12, and past it only the second Ogre is caught.
  await page.click('.abl button:has-text("Fireball")');
  await click(page, 11, 5);
  await expect(caught).toContainText(/squares\): Ogre$/);
  await page.locator('#map').focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await expect(caught).toContainText('Ogre 2');
  await expect(caught).not.toContainText(/Ogre, /);
  await page.keyboard.press('Escape');
  await expect(caught).toHaveCount(0);
  // A monster has the same panel.
  await click(page, 9, 5);
  await expect(card).toContainText('Large giant');
  await expect(card.locator('[data-n=ac]')).toHaveText('11');
  await expect(card).toContainText('Walk 40 ft.');
});

test('an encounter is placed and linked', async ({ page }) => {
  await loadAll(page, 'test-warlock');
  await page.evaluate(
    () =>
      new Promise<void>((ok) => {
        const q = indexedDB.open('dndmachine');
        q.onsuccess = () => {
          const tx = q.result.transaction('encounters', 'readwrite');
          tx.objectStore('encounters').put({
            id: 'enc-test',
            v: 1,
            source: 'homebrew',
            name: 'Bridge',
            party: ['testwarlock'],
            monsters: [{ id: 'srd-ogre', count: 3 }],
            notes: 'Keep me',
          });
          tx.oncomplete = () => (q.result.close(), ok());
        };
      }),
  );
  await page.goto('/maps/');
  await page.click('text=Make the dungeon');
  await ready(page);
  await page.click('#tab-encounter');
  await expect(page.locator('#panel')).toContainText('3 × Ogre');
  await page.click('text=Place it on this map');
  await expect(page.locator('#roll')).toHaveText('4 placed.');
  await expect(page.locator('#linked')).toContainText('Bridge');
  await page.waitForTimeout(450);
  const map = await savedMap(page);
  expect(map.tokens.map((t) => t.label)).toEqual(['Test Warlock', 'Ogre 1', 'Ogre 2', 'Ogre 3']);
  expect(await saved(page, 'encounters')).toEqual([
    expect.objectContaining({ mapId: map.id, notes: 'Keep me' }),
  ]);
  await page.goto('/maps/?encounter=enc-test');
  await ready(page);
  await expect(page.locator('#map-name')).toHaveValue(map.name);
  await page.click('#unlink-enc-test');
  await expect(page.locator('#panel')).toContainText('Nothing yet.');
  expect((await saved(page, 'encounters'))[0].mapId).toBeUndefined();
});

test('duplicate, file and delete', async ({ page }) => {
  await newMap(page, 8, 6, 'wood');
  await page.fill('#map-name', 'Tavern');
  await page.click('#tab-map');
  const download = page.waitForEvent('download');
  await page.click('#file-');
  const file = await (await download).path();
  await page.click('#duplicate-');
  await expect(page.locator('#map-name')).toHaveValue('Tavern copy');
  await page.click('#b-maps');
  await expect(page.locator('.card')).toHaveCount(2);
  await page.setInputFiles('#load', file);
  await expect(page.locator('#map-name')).toHaveValue('Tavern');
  await page.click('#b-maps');
  await expect(page.locator('.card')).toHaveCount(3);
  await page.locator('.card', { hasText: 'Tavern copy' }).click();
  await page.click('#tab-map');
  await page.click('#delete-');
  await page.click('#delete-');
  await expect(page.locator('#msg')).toHaveText('“Tavern copy” was deleted.');
  await expect(page.locator('.card')).toHaveCount(2);
  await page.setInputFiles('#load', {
    name: 'x.json',
    mimeType: 'application/json',
    buffer: Buffer.from('no'),
  });
  await expect(page.locator('#msg')).toContainText('not a map');
});

test('drawing with the keyboard alone', async ({ page }) => {
  await newMap(page, 9, 9);
  await page.keyboard.press('o');
  await page.locator('#map').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#say')).toHaveText('Column 5, row 5: blank');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  const map = await savedMap(page);
  expect(map.terrain.flatMap((t, i) => (t === 'stone' ? [i] : []))).toEqual([40, 41, 49, 50]);
  expect(map.walls).toHaveLength(4);
});

test('fits a phone, where one finger draws', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
  await page.goto('/maps/');
  expect(await wide()).toBeLessThanOrEqual(390);
  await newMap(page, 10, 10);
  await page.tap('#tool-fill');
  await page.touchscreen.tap(...(await spot(page, 5.5, 5.5)));
  await page.waitForTimeout(450);
  expect((await savedMap(page)).terrain.every((t) => t === 'stone')).toBe(true);
  for (const t of ['draw', 'people', 'encounter', 'map', 'export']) {
    await page.tap(`#tab-${t}`);
    expect(await wide(), t).toBeLessThanOrEqual(390);
  }
  expect(errors).toEqual([]);
  await context.close();
});

test('stays quick on 100 × 100 squares', async ({ page }) => {
  await page.goto('/maps/');
  await page.fill('#dun-w', '100');
  await page.fill('#dun-h', '100');
  await page.click('text=Make the dungeon');
  await ready(page);
  await page.keyboard.press('b');
  const [x, y] = await spot(page, 20, 50);
  const [x2] = await spot(page, 80, 50);
  const frames = page.evaluate(
    () =>
      new Promise<number[]>((ok) => {
        const out: number[] = [];
        let last = performance.now();
        const tick = (t: number) => {
          out.push(t - last);
          last = t;
          if (out.length < 60) requestAnimationFrame(tick);
          else ok(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x2, y, { steps: 40 });
  await page.mouse.up();
  const times = (await frames).sort((a, b) => a - b);
  console.log(`frame: median ${times[30]!.toFixed(0)} ms, slowest tenth ${times[54]!.toFixed(0)} ms`);
  // Generous, because test machines are slow and draw without a graphics card.
  expect(times[30]).toBeLessThan(120);
});

test('fireplaces, a painting and a small square go against a wall', async ({ page }) => {
  await newMap(page, 8, 6, 'wood');
  await page.keyboard.press('p');
  await page.getByRole('button', { name: 'Fireplace', exact: true }).click();
  await click(page, 2.5, 0.5);
  await page.keyboard.press('x');
  await click(page, 7.5, 2.5);
  await page.getByRole('button', { name: 'Fireplace, unlit' }).click();
  await page.keyboard.press('x');
  await click(page, 4.5, 5.5);
  await page.getByRole('button', { name: 'Painting' }).click();
  await page.keyboard.press('x');
  await click(page, 0.5, 2.5);
  await page.getByRole('button', { name: 'Small square' }).click();
  await click(page, 0.5, 3.5);
  const at = (await savedMap(page)).terrain;
  expect([at[2], at[23], at[44], at[16], at[24]]).toEqual([
    'wood+hearth',
    'wood+hearth@1',
    'wood+hearth-out@2',
    'wood+painting@3',
    'wood+small@3',
  ]);
});

test('a balcony gets a railing, drawn with the wall tool', async ({ page }) => {
  await newMap(page, 8, 6, 'wood');
  await page.keyboard.press('w');
  await drag(page, 1, 1, 7, 1);
  await page.getByRole('button', { name: 'Railing' }).click();
  await drag(page, 1, 4, 7, 4);
  // Over a part of the wall, which turns into railing.
  await drag(page, 2, 1, 4, 1);
  await expect(page.getByRole('button', { name: 'Railing' })).toHaveAttribute('aria-pressed', 'true');
  expect((await savedMap(page)).walls).toEqual([
    { x1: 1, y1: 1, x2: 2, y2: 1 },
    { x1: 2, y1: 1, x2: 4, y2: 1, rail: true },
    { x1: 4, y1: 1, x2: 7, y2: 1 },
    { x1: 1, y1: 4, x2: 7, y2: 4, rail: true },
  ]);
  await page.keyboard.press('e');
  await click(page, 3.5, 4.05);
  expect((await savedMap(page)).walls.filter((w) => w.rail)).toHaveLength(3);
});

test('a window is set in a wall, broken and turned back into wall', async ({ page }) => {
  await newMap(page, 8, 6, 'wood');
  await page.keyboard.press('w');
  await drag(page, 1, 2, 7, 2);
  await page.keyboard.press('k');
  await click(page, 3.5, 2.05);
  const doors = async () => (await savedMap(page)).walls.map((w) => w.door);
  expect(await doors()).toEqual([undefined, 'window', undefined]);
  await page.keyboard.press('v');
  await click(page, 3.5, 2);
  await expect(page.locator('#picked h3')).toHaveText('Window');
  await page.locator('#picked').getByRole('button', { name: 'Open or broken' }).click();
  expect(await doors()).toEqual([undefined, 'window-open', undefined]);
  await page.locator('#picked').getByRole('button', { name: 'Turn into wall' }).click();
  expect(await doors()).toEqual([undefined]);
});
