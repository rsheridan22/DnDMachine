import type { Page } from '@playwright/test';
import { characters, expect, fixture, test } from './helpers.ts';

const name = characters('four-characters')[0].name;
const saved = <T = any>(page: Page, kind: string): Promise<T[]> =>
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
    kind,
  );
/** A dungeon with the saved characters, goblins, and more goblins in round 2. */
async function ready(page: Page): Promise<void> {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#list')).toContainText(name);
  const party = (await saved(page, 'characters')).map((c) => c.id);
  const file = {
    format: 'dndmachine',
    v: 1,
    encounters: [
      {
        id: 'enc-test',
        name: 'Goblin ambush',
        party,
        monsters: [
          { id: 'srd-goblin-warrior', count: 2 },
          { id: 'srd-goblin-boss', count: 1, round: 2 },
        ],
      },
    ],
  };
  await page.setInputFiles('#load', {
    name: 'e.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator('#msg')).toContainText('1 added');
  await page.goto('/maps/index.html?encounter=enc-test');
  await page.fill('#dun-seed', 'fight');
  await page.click('text=Make the dungeon');
  await page.click('#tab-encounter');
  await page.click('[data-a=place-encounter]');
  await expect(page.locator('#roll')).toContainText('placed');
}
const now = (page: Page) => page.locator('#order [aria-current] b');

test('a whole fight: initiative, turns, damage, conditions, reinforcements, undo and the end', async ({
  page,
}) => {
  await ready(page);
  await page.click('#fight-');
  await expect(page.locator('#tab-encounter')).toHaveText('Fight');
  const box = page.locator('.ini', { hasText: name }).locator('input');
  await box.fill('30');
  await box.press('Enter');
  await box.blur();
  await page.click('#next-turn');
  await expect(now(page)).toHaveText(name);
  await expect(page.locator('#order')).not.toContainText('Goblin Boss');

  // Hit points on the card, the bar above and the record.
  const full = Number(await page.locator('#hp-now').innerText());
  await page.fill('#hit-n', '5');
  await page.click('#hurt-');
  await expect(page.locator('#hp-now')).toHaveText(String(full - 5));
  await expect(page.locator('#order [aria-current]')).toContainText(`${full - 5}/${full}`);
  await expect(page.locator('#hit-n')).toHaveValue('');
  await page.click('#fight-undo');
  await expect(page.locator('#hp-now')).toHaveText(String(full));
  await page.fill('#hit-n', '5');
  await page.click('#hurt-');

  await page.selectOption('#cond', 'Restrained');
  await page.fill('#cond-n', '1');
  await page.click('#add-cond-');
  await expect(page.locator('#moved')).toHaveText('Moved 0 of 0 ft.');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.reload();
  await expect(page.locator('#order [aria-current]')).toContainText(`${full - 5}/${full}`);
  await expect(page.locator('#order [aria-current]')).toContainText('Restrained');
  await page.keyboard.press('n');
  await expect(now(page)).not.toHaveText(name);
  await expect(page.locator('#order button', { hasText: name })).not.toContainText('Restrained');

  // Defeat a goblin: it is passed over from then on, and worth XP.
  await page.locator('#order button', { hasText: 'Goblin Warrior 1' }).click();
  await page.fill('#hit-n', '99');
  await page.click('#hurt-');
  await expect(page.locator('#hp-state')).toHaveText('Defeated');
  await expect(page.locator('#xp')).toContainText('50 XP');
  for (let i = 0; i < 12 && !(await page.locator('#turns').innerText()).includes('Round 2'); i++) {
    await page.click('#next-turn');
    await expect(now(page)).not.toHaveText('Goblin Warrior 1');
  }
  await expect(page.locator('#order')).toContainText('Goblin Boss');

  // Players see their own numbers, and nothing about the monsters.
  await page.click('#view-players');
  await expect(page.locator('#order')).toContainText(`${full - 5}/${full}`);
  await expect(page.locator('#order')).not.toContainText('Goblin');
  await page.check('#monsters');
  await expect(page.locator('#order button', { hasText: 'Goblin Boss' })).not.toContainText('/');
  await page.click('#view-dm');

  await page.click('#tab-encounter');
  await page.click('#fight-end-');
  await page.click('#fight-end-yes');
  await expect(page.locator('#turns')).toBeHidden();
  expect(await saved(page, 'fights')).toEqual([]);
  expect((await saved(page, 'characters')).find((c) => c.name === name).hp).toBe(full - 5);
});

test('movement counts from the start of the turn, and an area hurts everyone in it', async ({ page }) => {
  await page.goto('/maps/');
  await page.fill('#new-w', '20');
  await page.fill('#new-h', '12');
  await page.selectOption('#new-ground', 'stone');
  await page.click('text=Make the map');
  await page.waitForSelector('#map[data-ready=true]');
  const b = (await page.locator('#map').boundingBox())!;
  await page.click('#tab-people');
  await page.fill('#monster-search', 'ogre');
  const at = async (x: number, y: number): Promise<[number, number]> => {
    const c = (await page.locator('#map').boundingBox())!;
    const s = Math.min((c.width - 24) / 20, (c.height - 24) / 12, 96);
    return [c.x + (c.width - 20 * s) / 2 + x * s, c.y + (c.height - 12 * s) / 2 + y * s];
  };
  expect(b.width).toBeGreaterThan(300);
  await page.locator('[data-a=monster]').first().click();
  for (const x of [4, 9]) await page.mouse.click(...(await at(x, 5)));
  await page.click('#tool-select');
  await page.click('#tab-encounter');
  await page.click('#fight-');
  await page.click('#next-turn');
  await page.click('#zoom-fit');
  const mine = await now(page).innerText();
  const start = (await saved(page, 'fights'))[0].start;
  const drag = async (x1: number, y1: number, x2: number, y2: number) => {
    await page.mouse.move(...(await at(x1, y1)));
    await page.mouse.down();
    await page.mouse.move(...(await at(x2, y2)), { steps: 5 });
    await page.mouse.up();
  };
  const [cx, cy] = [start.x + 1, start.y + 1];
  await drag(cx, cy, cx, cy + 3);
  await expect(page.locator('#moved')).toHaveText('Moved 15 of 40 ft.');
  await drag(cx, cy + 3, cx, cy + 1);
  await expect(page.locator('#moved')).toHaveText('Moved 5 of 40 ft.');
  await page.click('#dash-');
  await expect(page.locator('#moved')).toHaveText('Moved 5 of 80 ft.');
  await page.click('#undo');
  await expect(page.locator('#moved')).toHaveText('Moved 15 of 80 ft.');

  await page.keyboard.press('a');
  await page.click('#area-kind-sphere');
  await drag(10, 6, 10, 0.5);
  await drag(8, 6, 19, 6);
  await expect(page.locator('#area-hit')).toContainText('2 creatures');
  await page.fill('#area-n', '21');
  await page.locator('#area-hit').getByRole('checkbox', { name: mine, exact: true }).check();
  await page.click('#hurt-area-');
  const hp = Object.fromEntries(
    (await saved(page, 'fights'))[0].fighters.map((x: any) => [x.name, x.max - x.hp]),
  );
  expect(hp[mine]).toBe(10);
  expect(Object.values(hp).sort()).toEqual([10, 21]);
});
