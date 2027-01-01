import { expect, test } from './helpers.ts';

/** The version for claude.ai: see playwright.config.ts. */
const ARTIFACT = '/claude/index.html';
const BOOK = `<style>body{font:12px serif}.text{columns:2;height:700px;column-fill:auto}h1{font-size:30px}h2{font-size:18px}.box{font-family:sans-serif}
.map{break-before:page;position:relative;height:500px}.map i{position:absolute;border:3px solid;display:grid;place-items:center}</style>
<div class="text"><h1>The Old Mill</h1><p>${'The mill has been empty for many years, and nobody in the town goes there. '.repeat(12)}</p>
<h2>1. Cellar</h2><p class="box">Water drips from the black beams above you, and the dark at the far end of the cellar looks back at you.</p>
<p>${'Two ghouls wait here behind the barrels until somebody comes close. '.repeat(8)}</p></div>
<div class="map"><i style="left:0;top:0;width:120px;height:120px">1</i><i style="left:120px;top:0;width:90px;height:120px">2</i></div>`;
const PART = {
  scenes: [
    {
      key: '1',
      title: 'Cellar <b>x</b>',
      chapter: 'The mill',
      read: [['Water drips from the black', 'looks back at you']],
      notes: '- **DC 12** to hear them',
      people: ['Ada'],
      monsters: [{ name: 'Ghoul', count: 2, like: 'Ghoul', same: true }],
    },
  ],
  people: [{ name: 'Ada', role: 'The miller', knows: ['The cellar is haunted.'] }],
  items: [{ name: 'Millstone Ring', type: 'Ring', rarity: 'Rare', text: 'Heavy.' }],
};
const MAP = {
  maps: [
    {
      name: 'Mill',
      square: 3,
      rooms: [
        { key: '1', x: 5, y: 5, w: 15, h: 15, floor: 'stone' },
        { key: '2', x: 20, y: 5, w: 12, h: 15, floor: 'wood' },
      ],
      doors: [{ x: 20, y: 12, kind: 'closed' }],
    },
  ],
};

test('a PDF becomes a campaign, and more can be added to it', async ({ page, browser }) => {
  const printer = await browser.newPage();
  await printer.setContent(BOOK);
  const pdf = { name: 'The Old Mill.pdf', mimeType: 'application/pdf', buffer: await printer.pdf() };
  await printer.close();

  const asked: { question: string; picture: string }[] = [];
  let limit = true;
  await page.exposeFunction('reply', (question: string, picture: string) => {
    asked.push({ question, picture });
    if (question.includes('an overview')) return { title: 'The Old Mill', about: 'A mill.', people: ['Ada'] };
    if (question.includes('pink ruler')) return MAP;
    if (limit) return 'limit';
    return PART;
  });
  // Claude, as an artifact sees it.
  await page.addInitScript(() => {
    if (window.parent !== window) return;
    const json = async (question: string, { images = [], onText }: any) => {
      onText({ text: 'some' });
      const answer = await (window as any).reply(question, images[0] instanceof Blob ? images[0].type : '');
      if (answer === 'limit') throw { code: 'rate_limited', message: 'no' };
      return answer;
    };
    const sample = { json, limits: async () => ({ images: { maxCount: 4 } }) };
    (window as any).claude = { use: async (name: string) => (name === 'sample' ? sample : null) };
  });
  await page.goto(`${ARTIFACT}#campaigns`);
  const app = page.frameLocator('#page');
  await app.getByRole('button', { name: 'Choose a PDF' }).click();
  await app.locator('#book-file').setInputFiles({ ...pdf, buffer: Buffer.from('not a pdf') });
  await expect(app.locator('#book')).toContainText('could not be opened');
  await app.locator('#book-file').setInputFiles(pdf);
  await expect(app.locator('#book-map-2')).toBeVisible();
  await app.locator('#book-map-2').check();
  await expect(app.locator('.leaf canvas')).toHaveCount(2);

  // The limit is reached after the overview. What is done stays.
  await app.locator('#book-start').click();
  await expect(app.locator('#book')).toContainText('Your Claude limit is reached');
  limit = false;
  await app.locator('#book-start').click();
  await expect(app.locator('#book-save')).toBeVisible();
  expect(asked.filter((a) => a.question.includes('an overview'))).toHaveLength(1);
  expect(asked.find((a) => a.question.includes('pink ruler'))!.picture).toBe('image/jpeg');

  await expect(app.locator('#book')).toContainText('1 scene, 1 with text to read aloud');
  await expect(app.locator('.pair canvas')).toHaveCount(2);
  await expect(app.locator('.found')).toContainText('Cellar <b>x</b>');
  await app.locator('#book-name').fill('Mill night');
  await app.locator('#book-save').click();
  await expect(app.locator('#name')).toHaveText('Mill night');
  await expect(app.locator('.aloud').first()).toContainText(
    'Water drips from the black beams above you, and the dark at the far end of the cellar looks back at you.',
  );
  await expect(app.locator('#encounters')).toContainText('1: Cellar');
  await expect(app.locator('#maps')).toContainText('Mill');
  await expect(app.locator('#items')).toContainText('Millstone Ring');

  // Once more, without the map, into the same campaign.
  await app.getByRole('button', { name: 'Add from a PDF' }).click();
  await app.locator('#book-file').setInputFiles(pdf);
  await app.locator('#book-start').click();
  await expect(app.locator('#book-save')).toHaveText('Add to the campaign');
  if (await app.locator('[data-keep]').count()) await app.locator('[data-keep]').uncheck();
  await app.locator('#book-save').click();
  await expect(app.locator('#line')).toContainText('0 of 2 scenes');
  await expect(app.locator('#tab-people')).toContainText('(1)');
  // The first ring is still there, beside the new one.
  await expect(app.locator('#items')).toContainText('Millstone Ring');
});

test('without Claude the page says where it works', async ({ page }) => {
  await page.goto('/campaigns/');
  await page.getByRole('button', { name: 'Choose a PDF' }).click();
  await expect(page.locator('#book-none')).toBeVisible();
  await page.click('#book-close');
  await expect(page.locator('#new-name')).toBeVisible();
});
