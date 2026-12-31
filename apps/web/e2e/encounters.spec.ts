import type { Page } from '@playwright/test';
import { expect, fixture, test } from './helpers.ts';

const SAVED = 'Saved in this browser';
const add = async (page: Page, name: string, times = 1) => {
  await page.fill('#s-q', name);
  for (let i = 0; i < times; i++)
    await page
      .getByRole('button', { name: `Add ${name}`, exact: true })
      .last()
      .click();
};
const setParty = async (page: Page, count: number, level: number) => {
  await page.fill('#q-count', String(count));
  await page.locator('#q-count').blur();
  await page.fill('#q-level', String(level));
  await page.locator('#q-level').blur();
};
const simulate = async (page: Page) => {
  await page.click('#b-sim');
  await expect(page.locator('#sim-result')).toBeVisible({ timeout: 30_000 });
};
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('difficulty follows the party and the monsters, with no saved characters', async ({ page }) => {
  await page.goto('/encounters/');
  await setParty(page, 4, 5);
  await expect(page.locator('#fight .budget')).toContainText('2,000');
  await expect(page.locator('#fight .budget')).toContainText('4,400');
  await add(page, 'Ogre', 4);
  // 4 × 450 XP.
  await expect(page.locator('#fight')).toContainText('1,800 XP');
  await expect(page.locator('#difficulty')).toHaveText('Low');
  await page.fill('#p-lvl-0', '1');
  await page.locator('#p-lvl-0').blur();
  // Levels 1, 5, 5, 5: 50 + 3 × 500 = 1,550 for Low.
  await expect(page.locator('#fight .budget')).toContainText('1,550');
  await expect(page.locator('#difficulty')).toHaveText('Moderate');
  await expect(page.locator('#warnings')).toContainText('above the lowest party level of 1');
});

test('suggestions go with what is there, and fit', async ({ page }) => {
  await page.goto('/encounters/');
  await setParty(page, 4, 5);
  await add(page, 'Gnoll Warrior', 3);
  await expect(page.locator('#suggest')).toContainText('Goes well with your Gnoll Warriors');
  await expect(page.locator('#suggest')).toContainText('our own suggestion');
  await page.locator('#g-0').click();
  await expect(page.locator('#fight .foe')).not.toHaveCount(1);
  await expect(page.locator('#difficulty')).toHaveText(/Low|Moderate/);
});

test('a description fills in the party and picks monsters', async ({ page }) => {
  await page.goto('/encounters/');
  await page.fill(
    '#prompt',
    '4 level 5 characters: a fighter, monk, druid and wizard. Hard fight, undead in a crypt with flumphs, one boss with minions',
  );
  await page.click('#b-read');
  await expect(page.locator('#understood')).toContainText('Not understood: “flumphs”');
  await expect(page.locator('#p-cls-1')).toHaveValue('monk');
  await expect(page.locator('#p-lvl-3')).toHaveValue('5');
  await expect(page.locator('#w-aim')).toHaveValue('high');
  await expect(page.locator('#w-shape')).toHaveValue('boss');
  await expect(page.locator('.wishes')).toContainText('a crypt or graveyard');
  await expect(page.locator('#difficulty')).toHaveText('High');
  const first = await page.locator('.foes').innerText();
  await page.click('#b-again');
  await expect(page.locator('.foes')).not.toHaveText(first);
  await expect(page.locator('#difficulty')).toHaveText('High');
  // What was understood can be changed, and the pick follows.
  await page.selectOption('#w-aim', 'low');
  await expect(page.locator('#difficulty')).toHaveText('Low');
});

test('change a monster, save, reopen, duplicate and delete', async ({ page }) => {
  await page.goto('/encounters/');
  await add(page, 'Ogre');
  await page.locator('#m-det-0 summary').click();
  await page.fill('#m-name-0', 'Old <b>Grim</b>');
  await page.fill('#m-hp-0', '90');
  await page.locator('#m-hp-0').blur();
  await page.fill('#m-round-0', '3');
  await page.locator('#m-round-0').blur();
  await expect(page.locator('#m-det-0 summary')).toHaveText('AC 11, 90 HP, arrives in round 3');
  await page.click('#b-rename');
  await page.fill('#new-name', 'Bridge fight');
  await page.keyboard.press('Enter');
  await page.fill('#n-text', 'The bridge breaks.');
  await expect(page.locator('#saved')).toHaveText(SAVED);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('#name')).toHaveText('Bridge fight');
  await expect(page.locator('.foe .head b')).toHaveText('Old <b>Grim</b>');
  await expect(page.locator('#n-text')).toHaveValue('The bridge breaks.');
  await page.click('#b-copy');
  await expect(page.locator('#name')).toHaveText('Bridge fight (copy)');
  await page.click('#b-delete');
  await page.locator('#f-delete .pri').click();
  await expect(page.locator('#name')).toHaveText('New encounter');
  await page.click('#b-open');
  await expect(page.locator('#dlg .ch')).toHaveCount(1);
  await page.locator('#dlg .ch button').click();
  await expect(page.locator('#name')).toHaveText('Bridge fight');
});

test('a homebrew monster keeps its new numbers', async ({ page }) => {
  await page.goto('/encounters/');
  await add(page, 'Ogre');
  await page.locator('#m-det-0 summary').click();
  await page.click('#m-edit-0');
  await page.fill('[name=name]', 'Ogre Chief');
  await page.fill('[name=ac]', '16');
  await page.selectOption('[name=cr]', '4');
  await page.fill('[name="actions.0.bonus"]', '8');
  await page.fill('[name="actions.0.damage.0"]', '3d8+5');
  await page.locator('#edit .pri').click();
  await expect(page.locator('.foe .head')).toContainText('Homebrew · CR 4 · 1,100 XP');
  await page.waitForTimeout(600);
  await page.reload();
  await page.locator('#m-det-0 summary').click();
  await page.click('#m-view-0');
  await expect(page.locator('#dlg')).toContainText('+8');
  await expect(page.locator('#dlg')).toContainText('18 (3d8 + 5)');
});

test('simulate with stand-ins, then aim for a chance and apply a change', async ({ page }) => {
  await page.goto('/encounters/');
  await setParty(page, 4, 5);
  await add(page, 'Troll', 2);
  await add(page, 'Gnoll Warrior', 4);
  await simulate(page);
  await expect(page.locator('#sim')).toContainText('rougher than real sheets');
  await expect(page.locator('.tiles')).toContainText('By the XP budget');
  await expect(page.locator('#party-chance')).toHaveText(/%/);
  await expect(page.locator('#drivers li').first()).toBeVisible();
  await expect(page.locator('#left-out')).toContainText('Not in the simulation');
  const once = await page.locator('#party-chance').innerText();
  await simulate(page);
  await expect(page.locator('#party-chance')).toHaveText(once);

  await page.selectOption('#a-side', 'monsters');
  await page.fill('#a-chance', '65');
  await page.click('#b-aim');
  await expect(page.locator('#proposals')).toContainText('The monsters then win about', { timeout: 60_000 });
  await page.click('#a-0');
  await expect(page.locator('.key .them').locator('..')).toHaveText(/Monsters win (5\d|6\d|7\d)%/, {
    timeout: 30_000,
  });
  await page.locator('#m-more-0').click();
  await expect(page.locator('#sim-result')).toContainText('Out of date');
});

test('simulate with saved characters', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#load', fixture('four-characters'));
  await expect(page.locator('#msg')).toContainText('added');
  await page.goto('/encounters/');
  await expect(page.locator('#party [data-a=c]').first()).toBeVisible();
  for (const b of await page.locator('#party [data-a=c]').all()) await b.click();
  await expect(page.locator('#party')).toContainText('Saved sheet · Paladin 5');
  await add(page, 'Mage');
  await simulate(page);
  await expect(page.locator('.who-table')).toContainText('Paladin 5');
  await expect(page.locator('#sim')).not.toContainText('stand-ins');
  // The data has no spell list for the Mage, and the page has to say so.
  await expect(page.locator('#sim-result')).toContainText('Mage: most spells are missing');
});

test('fits a phone, and works with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/encounters/');
  await add(page, 'Troll', 2);
  await page.locator('#m-det-0 summary').click();
  expect(await noOverflow(page)).toBe(0);
  await page.locator('#m-more-0').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.foe .stepper b')).toHaveText('3');
  await expect(page.locator('#m-more-0')).toBeFocused();
  await simulate(page);
  expect(await noOverflow(page)).toBe(0);
  // Every control has a name.
  const nameless = await page.evaluate(
    () =>
      [...document.querySelectorAll('main button, main input, main select, main textarea')].filter(
        (e) =>
          !(e.getAttribute('aria-label') || e.textContent?.trim() || e.closest('label')?.textContent?.trim()),
      ).length,
  );
  expect(nameless).toBe(0);
});
