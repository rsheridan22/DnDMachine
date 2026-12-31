import { srdItems } from '@dnd/content';
import { expect, test } from 'vitest';
import { rests, turns } from '../src/engine/index.js';
import {
  describeEffect,
  findItem,
  Library,
  memoryBackend,
  newCharacter,
  readCharacter,
  readItem,
  roll,
  sheetOf,
  usedAfterLongRest,
  type CarriedItem,
  type Character,
  type Effect,
} from '../src/index.ts';

const carry = (id: string, more: Partial<CarriedItem> = {}): CarriedItem => {
  if (id.startsWith('srd-') && !findItem(id)) throw new Error(`No item ${id}`);
  return { id, worn: true, attuned: true, ...more };
};
/** A level 5 fighter: Str 16, Dex 14, Con 14, chain mail (16) and a longsword. */
const fighter = (...carried: CarriedItem[]): Character =>
  Object.assign(newCharacter(), {
    cls: 'fighter',
    lvl: 5,
    sp: 'Human',
    bg: 'Soldier',
    base: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    items: [
      { n: 'Chain Mail', q: 1, b: 0, free: 1 },
      { n: 'Longsword', q: 1, b: 0, free: 1 },
    ],
    armor: 'Chain Mail',
    shield: 2,
    carried,
  });
const wizard = (...carried: CarriedItem[]) =>
  Object.assign(newCharacter(), {
    cls: 'wizard',
    lvl: 5,
    sp: 'Elf',
    lin: 'High Elf',
    bg: 'Sage',
    base: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
    armor: 'none',
    p: { ct: ['Fire Bolt'] },
    carried,
  });
const plain = sheetOf(fighter());

test('a +1 sword changes its own attack only', () => {
  const s = sheetOf(fighter(carry('srd-weapon-1', { base: 'Longsword' })));
  const own = s.at.find((a) => a.n === 'Longsword +1')!;
  const old = plain.at.find((a) => a.n === 'Longsword')!;
  expect([own.hit! - old.hit!, own.b - old.b]).toEqual([1, 1]);
  expect(s.at.find((a) => a.n === 'Longsword')).toEqual(old);
});
test('a Ring of Protection adds 1 to AC and every save', () => {
  const s = sheetOf(fighter(carry('srd-ring-of-protection')));
  expect(s.ac - plain.ac).toBe(1);
  for (const a of ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const) expect(s.sv[a] - plain.sv[a]).toBe(1);
});
test('nothing happens until it is worn and attuned, and the sheet says why', () => {
  for (const [state, why] of [
    [{ worn: false }, 'Not in use'],
    [{ attuned: false }, 'You are not attuned to it'],
  ] as const) {
    const s = sheetOf(fighter(carry('srd-ring-of-protection', state)));
    expect(s.ac).toBe(plain.ac);
    expect(s.magic.idle).toEqual([{ name: 'Ring of Protection', why, at: 0 }]);
  }
});
test('the same item twice does not add up, and different items do', () => {
  expect(
    sheetOf(fighter(carry('srd-ring-of-protection'), carry('srd-ring-of-protection'))).ac - plain.ac,
  ).toBe(1);
  expect(
    sheetOf(fighter(carry('srd-ring-of-protection'), carry('srd-cloak-of-protection'))).ac - plain.ac,
  ).toBe(2);
});
test('only three attuned items count, more for a high-level artificer', () => {
  const four = [
    'ring-of-protection',
    'cloak-of-protection',
    'ioun-stone-protection',
    'scarab-of-protection',
  ].map((x) => carry(`srd-${x}`));
  expect(sheetOf(fighter(...four)).ac - plain.ac).toBe(3);
  const c = fighter(...four);
  Object.assign(c, { cls: 'artificer', lvl: 10 });
  const none = fighter();
  Object.assign(none, { cls: 'artificer', lvl: 10 });
  expect(sheetOf(c).ac - sheetOf(none).ac).toBe(4);
});
test('magic armour and shields replace ordinary ones', () => {
  expect(sheetOf(fighter(carry('srd-armor-2', { base: 'Plate Armor' }))).ac).toBe(20);
  expect(sheetOf(fighter(carry('srd-shield-1'))).ac).toBe(plain.ac + 3);
  const two = sheetOf(
    fighter(carry('srd-armor-1', { base: 'Chain Mail' }), carry('srd-armor-3', { base: 'Chain Mail' })),
  );
  expect(two.ac).toBe(19);
  expect(two.magic.idle[0]!.why).toMatch(/one at a time/);
});
test('Bracers of Defense need no armour and no shield', () => {
  const b = carry('srd-bracers-of-defense');
  expect(sheetOf(fighter(b)).ac).toBe(plain.ac);
  expect(sheetOf(wizard(b)).ac - sheetOf(wizard()).ac).toBe(2);
});
test('ability score items follow through to everything built on the score', () => {
  const s = sheetOf(fighter(carry('srd-belt-of-giant-strength-storm')));
  expect([s.ab.str, s.m.str]).toEqual([29, 9]);
  expect(s.at.find((a) => a.n === 'Longsword')!.hit! - plain.at.find((a) => a.n === 'Longsword')!.hit!).toBe(
    9 - plain.m.str,
  );
  expect(sheetOf(fighter(carry('srd-amulet-of-health'))).hp - plain.hp).toBe(5 * (4 - plain.m.con));
  const strong = fighter(carry('srd-gauntlets-of-ogre-power'));
  strong.base.str = 20;
  expect(sheetOf(strong).ab.str).toBe(20);
  expect(sheetOf(fighter(carry('srd-ioun-stone-agility'))).ab.dex - plain.ab.dex).toBe(2);
});
test('an item does not help with the multiclass requirement', () => {
  const c = fighter(carry('srd-headband-of-intellect'));
  Object.assign(c, { c2: 'wizard', l2: 1 });
  expect(sheetOf(c).warn.join()).toMatch(/Multiclassing with Wizard/);
});
test('spell items change the save DC, attack bonus and cantrips', () => {
  const a = sheetOf(wizard()),
    b = sheetOf(wizard(carry('srd-robe-of-the-archmagi')));
  expect([b.casts[0]!.dc - a.casts[0]!.dc, b.casts[0]!.atk - a.casts[0]!.atk]).toEqual([2, 2]);
  expect(b.ac).toBe(15 + b.m.dex);
  expect(b.at.find((x) => x.n === 'Fire Bolt')!.hit! - a.at.find((x) => x.n === 'Fire Bolt')!.hit!).toBe(2);
});
test('extra damage, changed damage type and named weapons', () => {
  const s = sheetOf(
    fighter(
      carry('srd-frost-brand', { base: 'Longsword' }),
      carry('srd-sun-blade'),
      carry('srd-bracers-of-archery'),
      { id: 'srd-weapon-1', worn: true, attuned: false, base: 'Longbow' },
    ),
  );
  expect(s.at.find((a) => a.n === 'Frost Brand (Longsword)')!.more).toEqual([
    { dice: '1d6', type: 'Cold', when: undefined },
  ]);
  expect(s.rs).toContain('Fire');
  expect(s.at.find((a) => a.n === 'Sun Blade')!.t).toBe('Radiant');
  const bow = s.at.find((a) => a.n === 'Longbow +1')!;
  expect(bow.b - s.m.dex).toBe(3);
});
test('an unattuned magic weapon is still a weapon', () => {
  const s = sheetOf(fighter(carry('srd-flame-tongue', { base: 'Greatsword', attuned: false })));
  const a = s.at.find((x) => x.n === 'Flame Tongue (Greatsword)')!;
  expect(a.d).toBe('2d6');
  expect(a.more).toBeUndefined();
});
test('Stone of Good Luck helps checks, initiative and passive Perception', () => {
  const s = sheetOf(fighter(carry('srd-stone-of-good-luck-luckstone')));
  expect([s.sk.Athletics! - plain.sk.Athletics!, s.init - plain.init, s.pp - plain.pp]).toEqual([1, 1, 1]);
});
test('speeds and darkvision', () => {
  const s = sheetOf(
    fighter(
      carry('srd-goggles-of-night'),
      carry('srd-slippers-of-spider-climbing'),
      carry('srd-ring-of-swimming'),
    ),
  );
  expect(s.dv).toBe(60);
  expect(s.magic.speeds).toEqual({ climb: s.spd, swim: 40 });
  const elf = wizard(carry('srd-goggles-of-night'));
  expect(sheetOf(elf).dv).toBe(120);
});
test('charges, spells from items and what a long rest gives back', () => {
  const c = wizard(carry('srd-staff-of-fire'), carry('srd-scarab-of-protection'));
  const s = sheetOf(c) as any;
  const t = turns(s, c).find((x: any) => x.n === 'Fireball from Staff of Fire') as any;
  expect([t.s, t.u, t.k, t.cost]).toEqual(['act', 'Staff of Fire charges', 3, '3 charges']);
  expect(JSON.stringify(rests(s, c))).toMatch(/Staff of Fire charges \(10\): regain 1d6 \+ 4 at dawn/);
  const used = { 'Staff of Fire charges': 9, 'Scarab of Protection charges': 2, s1: 3 };
  expect(usedAfterLongRest(s, used, () => 0)).toEqual({
    'Staff of Fire charges': 4,
    'Scarab of Protection charges': 2,
  });
  expect(usedAfterLongRest(s, used, () => 0.99)).toEqual({ 'Scarab of Protection charges': 2 });
});
test('Wild Shape forms are worked out without magic items', () => {
  const druid = (...x: CarriedItem[]) =>
    Object.assign(newCharacter(), {
      cls: 'druid',
      lvl: 5,
      sp: 'Halfling',
      bg: 'Hermit',
      base: { str: 8, dex: 14, con: 14, int: 10, wis: 16, cha: 10 },
      p: { ws: ['Wolf'] },
      carried: x,
    });
  const f = (c: Character) => (sheetOf(c) as any).forms.map((x: any) => [x.n, x.ac, x.sv, x.sk]);
  const a = f(druid());
  expect(a.length).toBeGreaterThan(0);
  expect(f(druid(carry('srd-ring-of-protection'), carry('srd-belt-of-giant-strength-fire')))).toEqual(a);
});
test('every SRD item can be carried by every class without breaking the sheet', () => {
  for (const [i, item] of srdItems.entries()) {
    const c =
      i % 2
        ? fighter(carry(item.id, { base: item.bases.at(-1) }))
        : wizard(carry(item.id, { base: item.bases[0] }));
    const s = sheetOf(c) as any;
    turns(s, c);
    rests(s, c);
    expect([
      item.name,
      Number.isFinite(s.ac),
      Number.isFinite(s.hp),
      s.at.every((a: any) => a.hit === null || Number.isFinite(a.hit)),
    ]).toEqual([item.name, true, true, true]);
    for (const e of item.effects)
      expect(`${item.name}: ${describeEffect(e)}`).not.toMatch(/undefined|null|NaN/);
  }
});
test('every SRD effect survives the reader that homebrew goes through', () => {
  for (const item of srdItems) expect([item.name, readItem(item).effects]).toEqual([item.name, item.effects]);
});
test('bad homebrew is dropped, not trusted', () => {
  const bad = {
    id: 'srd-weapon-1',
    name: '<img src=x>',
    source: 'srd',
    effects: [
      { kind: 'bonus', to: 'ac', value: 'x' },
      { kind: 'bonus', to: '__proto__', value: 1 },
      { kind: 'extraDamage', dice: '99999d6', damage: 'Fire' },
      null,
      7,
      { kind: 'bonus', to: 'ac', value: 1e9 },
    ],
  };
  const i = readItem(bad);
  expect([i.source, i.id.startsWith('hb-')]).toEqual(['homebrew', true]);
  expect(i.effects).toEqual([{ kind: 'bonus', to: 'ac', value: 100 }]);
});
test('an ordinary item the rules do not know is dropped, not left to break the sheet', () => {
  const item = readItem({
    name: 'Odd',
    type: 'Weapon',
    bases: ['Laser Rifle', 'constructor', 'Rope', 'Longsword'],
  });
  expect(item.bases).toEqual(['Longsword']);
  expect(sheetOf(fighter({ id: item.id, worn: true, attuned: false, item })).at.map((a) => a.n)).toContain(
    'Odd',
  );
});
const made = (type: string, effect: object, more: object = {}): CarriedItem => {
  const item = readItem({ name: `Test ${type}`, type, effects: [effect], ...more });
  return { id: item.id, worn: true, attuned: false, item };
};
test('a condition on armour holds for speed and saves too, and is shown in words where it cannot be counted', () => {
  const fast = made('Ring', { kind: 'bonus', to: 'speed', value: 10, when: 'unarmored' });
  expect(sheetOf(fighter(fast)).spd).toBe(30);
  expect(sheetOf(Object.assign(fighter(fast), { armor: 'none' })).spd).toBe(40);
  const dc = made('Ring', { kind: 'bonus', to: 'spellDc', value: 2, when: 'unarmored' });
  expect(dc.item!.effects).toEqual([{ kind: 'text', text: '+2 to spell save DC while you wear no armour' }]);
});
test('a ring that adds to attack rolls helps every weapon and unarmed strikes', () => {
  const hits = (c: Character) => sheetOf(c).at.map((a) => a.hit);
  expect(hits(fighter(made('Ring', { kind: 'bonus', to: 'attack', value: 1 })))).toEqual(
    hits(fighter()).map((n) => (n ?? 0) + 1),
  );
});
test('the best magic armour is chosen whatever the order, also when its bonus is your level', () => {
  const a = made(
    'Armor',
    { kind: 'bonus', to: 'ac', value: 'level' },
    { name: 'A', bases: ['Leather Armor'] },
  );
  const b = made('Armor', { kind: 'bonus', to: 'ac', value: 1 }, { name: 'B', bases: ['Leather Armor'] });
  expect([sheetOf(fighter(a, b)).ac, sheetOf(fighter(b, a)).ac]).toEqual([18, 18]);
});
test('weapon groups have a name', () => {
  const all = readItem({
    effects: [
      {
        kind: 'bonus',
        to: 'attack',
        value: 1,
        weapons: srdItems.find((i) => i.id === 'srd-weapon-1')!.bases,
      },
    ],
  });
  expect(describeEffect(all.effects[0]!)).toBe('+1 to attack rolls with any weapon');
});
test('homebrew items work and travel inside the character', () => {
  const item = readItem({
    name: 'Moon Amulet',
    attunement: true,
    effects: [{ kind: 'bonus', to: 'skill:Stealth', value: 2 }] satisfies Effect[],
  });
  const c = readCharacter(
    JSON.parse(JSON.stringify(fighter({ id: item.id, worn: true, attuned: true, item }))),
  );
  expect(sheetOf(c).sk.Stealth! - plain.sk.Stealth!).toBe(2);
});
test('old files: magic item names become carried items that are switched off', () => {
  const old: any = { ...fighter(), magic: ['Ring of Protection', 'Orb of Somewhere Else'] };
  delete old.carried;
  const c = readCharacter(old);
  expect(c.carried.map((x) => [x.id, x.worn])).toEqual([
    ['srd-ring-of-protection', false],
    ['hb-orb-of-somewhere-else', false],
  ]);
  expect('magic' in c).toBe(false);
  expect(readCharacter(c).carried).toEqual(c.carried);
});
test('the library saves, backs up and never overwrites on import', async () => {
  const a = new Library(memoryBackend()),
    b = new Library(memoryBackend());
  const c = { ...fighter(), name: 'Ann' };
  await a.save('characters', c);
  await a.save('items', readItem({ name: 'Moon Amulet' }));
  const file = JSON.stringify(await a.exportAll());
  await b.importFile(file);
  const again = await b.importFile(file);
  expect(again.added.characters[0]!.id).not.toBe(c.id);
  expect((await b.list('characters')).map((x) => x.name)).toEqual(['Ann', 'Ann']);
  expect((await b.list('items')).length).toBe(2);
  await expect(b.importFile('{"hello":1}')).rejects.toThrow();
  await expect(b.importFile('nonsense')).rejects.toThrow();
});
test('dice', () => {
  expect([roll('1d6 + 4', () => 0), roll('2d8 + 4', () => 0.999), roll('3')]).toEqual([5, 20, 3]);
});
