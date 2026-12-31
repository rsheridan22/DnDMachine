import { readFileSync } from 'node:fs';
import { srdItems } from '@dnd/content';
import { findItem, readCharacter, readItem, sheetOf, type Item } from '@dnd/core';
import { describe, expect, it } from 'vitest';
import { ARMOUR, basesInWords, fitBases, QUICK_ARMOUR, QUICK_WEAPONS, safeItem, WEAPONS } from './bases.ts';
import { carry, newerOf, updateCarried } from './carry.ts';
import { CHOICES, newRow, problem, readBack, setField, toEffects, toRows, writeBack } from './effect-rows.ts';
import { itemsInFile } from './file.ts';
import { powerCheck } from './power.ts';
import { preview } from './preview.ts';

const fixture = (name: string) =>
  [
    JSON.parse(
      readFileSync(new URL(`../../../../packages/core/test/fixtures/${name}.json`, import.meta.url), 'utf8'),
    ),
  ].flat()[0];
const hero = () => readCharacter(fixture('test-barbarian'));
const make = (x: Partial<Item>) => readItem({ id: 'hb-test-item', name: 'Test', rarity: 'Rare', ...x });
const plus = (value: number): Item['effects'] => [
  { kind: 'bonus', to: 'attack', value },
  { kind: 'bonus', to: 'damage', value },
];
const srd = (name: string) => srdItems.find((i) => i.name === name)!;

describe('effect rows', () => {
  it('keep every SRD item exactly as it is', () => {
    for (const i of srdItems) expect(toEffects(toRows(i.effects)), i.name).toEqual(i.effects);
  });
  it('find nothing wrong with any SRD item', () => {
    for (const i of srdItems)
      for (const r of toRows(i.effects)) expect(problem(r, i), `${i.name}: ${r.choice}`).toBe('');
  });
  it('cover every kind of effect, and survive being saved once complete', () => {
    const kinds = new Set(CHOICES.map((x) => x.start.kind));
    for (const k of srdItems.flatMap((i) => i.effects.map((e) => e.kind))) expect(kinds).toContain(k);
    expect(kinds).toContain('vulnerable');
    for (const x of CHOICES) {
      const row = newRow(x.id, { type: 'Weapon' });
      for (const [f, v] of [
        ['on', 'Stealth'],
        ['spell', 'Light'],
        ['text', 'Glows.'],
      ] as const)
        if (f in row.e) setField(row, f, v);
      expect(problem(row, { type: 'Weapon' }), x.id).toBe('');
      const effects = toEffects([row]);
      expect(make({ type: 'Weapon', effects }).effects, x.id).toEqual(effects);
    }
  });
  it('say what is missing instead of losing it', () => {
    const row = newRow('ac');
    setField(row, 'value', '0');
    expect(problem(row, { type: 'Ring' })).toContain('other than 0');
    setField(row, 'value', '');
    expect(problem(row, { type: 'Ring' })).toContain('whole number');
    expect(problem(newRow('plus', { type: 'Ring' }), { type: 'Ring' })).toContain('which weapons');
    const dice = newRow('extraDamage');
    setField(dice, 'n', '');
    expect(problem(dice, { type: 'Weapon' })).not.toBe('');
    setField(dice, 'n', '2');
    expect(dice.e).toMatchObject({ dice: '2d6' });
  });
  it('read and write how charges come back', () => {
    for (const b of ['never', 'all at dawn', '1d6 + 1 at dawn', '1d8 - 1 at dusk', '3 at midnight'])
      expect(writeBack(readBack(b))).toBe(b);
    const row = newRow('charges');
    setField(row, 'back-mode', 'dice');
    setField(row, 'back-n', '-2');
    expect(problem(row, { type: 'Wand' })).toContain('come back');
  });
});

describe('ordinary items', () => {
  it('quick choices hold what they say', () => {
    const q = (label: string) => [...QUICK_WEAPONS, ...QUICK_ARMOUR].find((x) => x.label === label)!.names;
    expect(q('Any melee weapon')).toEqual(expect.arrayContaining(['Longsword', 'Club']));
    expect(q('Any melee weapon')).not.toContain('Longbow');
    expect(q('Any sword')).toEqual(['Greatsword', 'Longsword', 'Rapier', 'Scimitar', 'Shortsword']);
    expect(q('Any axe')).toEqual(['Battleaxe', 'Greataxe', 'Handaxe']);
    expect(q('Any heavy armour')).toContain('Plate Armor');
    expect(ARMOUR).not.toContain('Shield');
    expect(basesInWords(WEAPONS)).toBe('Any weapon');
  });
  it('fit the type', () => {
    expect(fitBases('Shield', [])).toEqual(['Shield']);
    expect(fitBases('Ring', ['Longsword'])).toEqual([]);
    expect(fitBases('Armor', ['Longsword', 'Plate Armor'])).toEqual(['Plate Armor']);
  });
  it('unknown ones are left out, because the engine stops on them', () => {
    const c = hero();
    c.carried = [{ id: 'hb-x', worn: true, attuned: false, item: make({ bases: ['Laser Rifle'] }) }];
    c.carried[0]!.item = safeItem(c.carried[0]!.item!);
    expect(() => sheetOf(c)).not.toThrow();
  });
});

describe('preview', () => {
  const what = (c: ReturnType<typeof hero>, i: Item, base?: string) =>
    Object.fromEntries(preview(c, i, base).changes.map((x) => [x.what, x]));
  it('shows the numbers that change, and leaves the character alone', () => {
    const c = hero();
    const before = JSON.stringify(c);
    const { ac } = sheetOf(structuredClone(c));
    const x = what(c, srd('Ring of Protection'));
    expect(x['Armour class']!.after).toMatch(new RegExp(`^${ac + 1} `));
    expect(Object.keys(x)).toEqual(['Armour class', 'All saving throws']);
    expect(JSON.stringify(c)).toBe(before);
  });
  it('compares a magic weapon with the ordinary one', () => {
    const item = make({
      name: 'Emberfang',
      type: 'Weapon',
      bases: ['Longsword'],
      effects: [...plus(1), { kind: 'extraDamage', dice: '1d6', damage: 'Fire' }],
    });
    const x = what(hero(), item)['Attack: Emberfang']!;
    expect(x.after).toContain('plus 1d6 fire');
    expect(x.before).toContain('ordinary longsword');
    const hit = (s: string) => Number(/([+−]\d+) to hit/.exec(s)![1]!.replace('−', '-'));
    expect(hit(x.after)).toBe(hit(x.before) + 1);
    expect(x.good).toBe(true);
  });
  it('covers scores, HP, speed, spells, resistances and bows', () => {
    const c = readCharacter(fixture('test-warlock'));
    const x = what(
      c,
      make({
        type: 'Wondrous',
        effects: [
          { kind: 'scoreAtLeast', ability: 'str', value: 25 },
          { kind: 'bonus', to: 'hp', value: 'level' },
          { kind: 'bonus', to: 'speed', value: 10 },
          { kind: 'speed', mode: 'fly', feet: 'walk' },
          { kind: 'bonus', to: 'spellDc', value: 1 },
          { kind: 'bonus', to: 'skill:Stealth', value: 5 },
          { kind: 'resist', damage: 'Cold' },
          { kind: 'vulnerable', damage: 'Fire' },
          { kind: 'charges', max: 3, back: 'never' },
        ],
      }),
    );
    for (const k of [
      'Strength score',
      'Maximum hit points',
      'Speed',
      'Fly speed',
      'Warlock spell save DC',
      'Stealth',
      'Resistances',
      'Vulnerabilities',
      'Test charges',
    ])
      expect(Object.keys(x)).toContain(k);
    expect(x.Vulnerabilities!.good).toBe(false);
  });
  it('says why nothing changes when attunement is full', () => {
    const c = hero();
    for (const n of ['Ring of Protection', 'Cloak of Protection', 'Amulet of Health'])
      c.carried.push({ id: srd(n).id, worn: true, attuned: true });
    const p = preview(c, srd('Headband of Intellect'));
    expect(p.changes).toEqual([]);
    expect(p.idle).toContain('only 3');
  });
});

describe('items inside characters', () => {
  const item = make({ type: 'Weapon', bases: ['Longsword', 'Dagger'], effects: plus(1) });
  it('carry the user’s own items whole, and SRD items by id', () => {
    const c = hero();
    const s = sheetOf(structuredClone(c));
    expect(carry(c, s, item, 'Dagger')).toMatchObject({ base: 'Dagger', worn: true, item: { name: 'Test' } });
    expect(carry(c, s, findItem('srd-ring-of-protection')!)).toEqual({
      id: 'srd-ring-of-protection',
      worn: true,
      attuned: true,
    });
  });
  it('notice a newer version and take it over, keeping spent charges', () => {
    const c = hero();
    const charged = { ...item, effects: [{ kind: 'charges' as const, max: 5, back: 'never' }] };
    c.carried = [{ ...carry(c, sheetOf(structuredClone(c)), charged, 'Dagger'), worn: true }];
    c.used = { 'Test (Dagger) charges': 2 };
    expect(newerOf(c.carried[0]!, [structuredClone(charged)])).toBeUndefined();
    const latest = { ...charged, name: 'Better', bases: ['Longsword'] };
    expect(newerOf(c.carried[0]!, [latest])).toBe(latest);
    updateCarried(c, 0, latest);
    expect(c.carried[0]).toMatchObject({ base: 'Longsword', worn: true, item: { name: 'Better' } });
    expect(c.used).toEqual({ 'Better charges': 2 });
    expect(newerOf(c.carried[0]!, [latest])).toBeUndefined();
  });
});

describe('power check', () => {
  const text = (x: Partial<Item>) => powerCheck(make(x)).map((f) => `${f.level}: ${f.text}`);
  it('compares magic weapons with the free rules', () => {
    const w = { type: 'Weapon' as const, bases: ['Longsword'] };
    expect(text({ ...w, rarity: 'Uncommon', effects: plus(2) })).toEqual([
      'high: A +2 weapon is Rare in the free rules (Weapon +2). Yours is marked Uncommon.',
    ]);
    expect(text({ ...w, rarity: 'Rare', effects: plus(2) })).toEqual([
      'ok: A +2 weapon: Weapon +2 is Rare too.',
    ]);
    expect(text({ ...w, rarity: 'Legendary', effects: plus(4) })[0]).toMatch(/high: .*goes above \+3/);
    expect(text({ ...w, rarity: 'Legendary', effects: plus(1) }).join()).toContain('low: ');
  });
  it('never calls an SRD item too strong for its own rarity', () => {
    for (const i of srdItems)
      expect(
        powerCheck(i).filter((f) => f.level === 'high'),
        i.name,
      ).toEqual([]);
  });
  it('is careful when the only example does more besides', () => {
    const l = text({
      type: 'Wand',
      rarity: 'Common',
      attunement: true,
      effects: [{ kind: 'spell', spell: 'Burning Hands' }],
    });
    expect(l[0]).toMatch(/^info: .*Staff of Fire.*does more besides/);
  });
  it('makes no claim about what the data cannot show', () => {
    expect(text({ type: 'Ring', effects: [{ kind: 'speed', mode: 'fly', feet: 500 }] })).toEqual([]);
    expect(text({ type: 'Ring', effects: [{ kind: 'text', text: 'Glows.' }] })).toEqual([]);
  });
});

describe('files', () => {
  it('give one item, or the items of a backup, and nothing else', () => {
    const i = make({ name: '<b>x</b>' });
    expect(itemsInFile(JSON.stringify(i))).toEqual([i]);
    expect(itemsInFile(JSON.stringify({ format: 'dndmachine', characters: [{}], items: [i, 5] }))).toEqual([
      i,
    ]);
    for (const bad of ['[]', 'null', '{"cls":"wizard","name":"x"}', 'hello'])
      expect(() => itemsInFile(bad)).toThrow();
  });
});
