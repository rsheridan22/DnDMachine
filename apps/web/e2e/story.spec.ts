import { expect, test } from './helpers.ts';

test('scenes have text to read aloud, chapters and NPCs who know things', async ({ page }) => {
  await page.goto('/campaigns/');
  await page.fill('#new-name', 'Fen');
  await page.click('text=Make the campaign');
  await page.fill('#outline', 'The ferry\nThe far bank');
  await page.click('text=Add scenes >> nth=-1');
  await page.click('#tab-people');
  await expect(page.locator('#campaign')).toBeHidden();
  await page.fill('#new-npcs', 'Old Tam, the ferryman');
  await page.click('#f-npcs .pri');
  const tam = page.locator('.npc', { hasText: 'Old Tam' });
  await tam.getByLabel('What they know').fill('The bell is cracked\nThe witch paid him');
  await tam.getByLabel('Only for you').fill('He **lies** about the witch.');
  await expect(tam.locator('.facts li')).toHaveCount(2);
  await tam.locator('.facts input').first().check();
  await tam.getByLabel('Stat block').selectOption({ label: 'Commoner' });
  await expect(tam).toContainText('Commoner: AC 10');

  await page.click('#tab-story');
  const ferry = page.locator('.scenes > li').first();
  await ferry.getByLabel('To read aloud').fill('Mist hangs over the water.\n\nA bell tolls.');
  await expect(ferry.locator('.aloud p')).toHaveCount(2);
  await ferry.getByLabel('Who is here').selectOption({ label: 'Old Tam' });
  await ferry.getByLabel('Chapter or part').fill('The river');
  await ferry.getByLabel('Chapter or part').press('Tab');
  await expect(page.locator('.part > summary')).toHaveText('The river 0 of 1 played');
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');
  await page.reload();
  await expect(ferry.locator('.aloud')).toContainText('A bell tolls.');
  // What is written is read first, and the fields wait behind Edit.
  await expect(ferry.getByLabel('To read aloud')).toBeHidden();
  await ferry.locator('.chips button', { hasText: 'Old Tam' }).first().click();
  await expect(tam.locator('.prose')).toContainText('He lies about the witch.');
  await expect(tam.locator('.facts .told')).toHaveText('The bell is cracked');
  await expect(tam).toContainText('In 1. The ferry');
  await tam.locator('.edit > summary').click();
  await tam.getByText('Remove', { exact: true }).click();
  await expect(tam).toHaveCount(0);
  await page.click('#b-undo');
  await expect(tam).toHaveCount(1);
});

test('the story is beside the map, and the party screen gets none of it', async ({ page }) => {
  const scene = (id: string, more: object) => ({ id, title: id, notes: '', mapId: 'map-t', ...more });
  const file = {
    format: 'dndmachine',
    v: 1,
    maps: [
      {
        id: 'map-t',
        name: 'Ferry house',
        width: 20,
        height: 12,
        feetPerSquare: 5,
        terrain: Array(240).fill('wood'),
        walls: [],
        labels: [{ x: 5, y: 5, text: '2A' }],
        tokens: [],
      },
    ],
    encounters: [
      { id: 'enc-t', name: 'Rats', mapId: 'map-t', monsters: [{ id: 'srd-giant-rat', count: 2 }] },
    ],
    campaigns: [
      {
        id: 'camp-t',
        name: 'Fen',
        maps: ['map-t'],
        npcs: [{ id: 'npc-tam', name: 'Old Tam', facts: [{ id: 'fact-a', text: 'The witch paid him' }] }],
        scenes: [
          scene('scene-hall', { key: '1', title: 'Hall', read: 'Dust everywhere.' }),
          scene('scene-attic', {
            key: '2',
            title: 'Attic',
            notes: 'A trap: DC 13.',
            npcs: ['npc-tam'],
            encounterId: 'enc-t',
          }),
        ],
      },
    ],
  };
  await page.goto('/campaigns/');
  await page.setInputFiles('#load', {
    name: 'fen.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.locator('#name')).toHaveText('Fen');
  await page.locator('#maps a', { hasText: 'Open' }).click();
  await page.click('#tab-story');
  await expect(page.locator('#panel .aloud')).toContainText('Dust everywhere.');
  await page.fill('#story-log', 'They took the ferry.');
  await page.locator('#panel summary', { hasText: '2. Attic' }).click();
  await page.click('#scene-at-scene-attic');
  await page.locator('#panel .npc summary', { hasText: 'Old Tam' }).click();
  await page.locator('#panel .facts input').check();
  await expect(page.locator('#saved')).toHaveText('Saved in this browser');

  // Selecting the label shows the same text.
  await page.click('#zoom-fit');
  const b = (await page.locator('#map').boundingBox())!;
  const s = Math.min((b.width - 24) / 20, (b.height - 24) / 12, 96);
  await page.mouse.click(b.x + b.width / 2 - 5 * s, b.y + b.height / 2 - s);
  await expect(page.locator('#label-story')).toContainText('A trap: DC 13.');
  await page.locator('#l-done-scene-attic').check();

  await page.click('#l-bring-scene-attic');
  await expect(page.locator('#roll')).toContainText('2 placed.');
  await expect(page.locator('#fight-')).toBeVisible();
  await expect(page.locator('#encounter')).toHaveValue('enc-t');
  // During a fight more of them join it.
  await page.click('#fight-');
  await page.click('#tab-story');
  await page.locator('#panel summary', { hasText: 'Attic' }).click();
  await page.click('#s-bring-scene-attic');
  await expect(page.locator('#panel .ini')).toHaveCount(4);
  await page.click('#fight-end-');
  await page.click('#fight-end-yes');

  await page.click('#party-open');
  await page.click('#party-start-');
  await expect(page.locator('#party-state')).toHaveText('The party sees this map.');
  const given = await page.evaluate(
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
  expect(given).toContain('wood');
  expect(given).not.toMatch(/Tam|witch|trap|Dust|ferry/i);

  await page.locator('#main-menu a', { hasText: '‹ Fen' }).click();
  await expect(page.locator('#sessions textarea')).toHaveValue('They took the ferry.');
  await expect(page.locator('#line')).toHaveText('1 of 2 scenes played');
  await page.click('#tab-people');
  await page.locator('.npc summary').first().click();
  await expect(page.locator('#people .told')).toHaveText('The witch paid him');
});
