// The new page must show exactly what Character forge showed, step by step, and print the same sheet.
import { readFile } from 'node:fs/promises';
import { characters, expect, FILES, fixture, importInto, openNamed, step, STEPS, test } from './helpers.ts';

const forge = new URL('../../../character-forge/index.html', import.meta.url).href;
// The parts that are meant to differ: the magic item panel, a sentence on Wild Shape, and the download buttons, which
// the old page hid outside claude.ai. On the Story step, entries from other books can now be edited and have one more box.
// Both the Class and the Story step point to the Homebrew page.
const same = (s: string) =>
  s
    .replace(/Magic items\s+(\d+ carried|Attuned)[\s\S]*?(?=\n(Back|Next))/i, '')
    .replace('The form’s numbers here leave magic items out: your DM decides which still work. ', '')
    .replace(/(What it does)\s+Where it is from \(optional\)(?=\s+Add)/, '$1')
    .replace('Design your own subclass, and the sheet works out its numbers.', '')
    .replace(
      /such as other subclasses, feats and spells\. It appears on your sheet as words\. To have .*? instead\./,
      'such as other subclasses, feats, spells or homebrew. It appears on your sheet.',
    )
    .replace(/\sEdit(?=\s+Remove\b)/g, '')
    .replace(/Download (printable sheet|character file)\s*/g, '')
    .replace(/\s+/g, ' ');

for (const file of FILES)
  test(`${file}: every step and the printout`, async ({ page, context }) => {
    test.setTimeout(60_000);
    const old = await context.newPage();
    await old.route(/fonts\./, (r) => r.abort());
    await old.goto(forge);
    await page.goto('/characters/');
    for (const p of [old, page]) await importInto(p, fixture(file));
    for (const { name } of characters(file)) {
      for (const p of [old, page]) await openNamed(p, name);
      for (const s of STEPS) {
        for (const p of [old, page]) await step(p, s);
        const [a, b] = await Promise.all([old, page].map((p) => p.locator('#main').innerText()));
        expect(same(b!), `${name}, ${s}`).toBe(same(a!));
      }
      expect(await page.locator('#stats').innerText()).toBe(await old.locator('#stats').innerText());
      const download = page.waitForEvent('download');
      await page.click('[data-a=dl][data-v=html]');
      const printed = await readFile(await (await download).path(), 'utf8');
      expect(
        printed.replace(
          'The form’s numbers here leave magic items out: your DM decides which still work. ',
          '',
        ),
      ).toBe(await old.evaluate('page()'));
    }
  });
