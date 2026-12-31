import { expect, test } from 'vitest';
import {
  newCharacter,
  readCharacter,
  readHomebrew,
  sheetOf,
  type Character,
  type Sheet,
} from '../src/index.ts';
import { rests, turns } from '../src/engine/index.js';

type Loose = any;
const make = (x: object): Character =>
  Object.assign(newCharacter(), {
    cls: 'fighter',
    lvl: 5,
    sp: 'Dwarf',
    bg: 'Soldier',
    base: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 14 },
    ...x,
  }) as Character;
const guard = readHomebrew({
  type: 'subclass',
  name: 'Lantern Guard',
  cls: 'fighter',
  cast: 'cha',
  spells: [
    { level: 3, spell: 'Light' },
    { level: 9, spell: 'Daylight' },
    { level: 3, spell: 'Not A Real Spell' },
  ],
  features: [
    {
      level: 3,
      name: 'Bright Shield',
      text: 'You glow.',
      slot: 'react',
      uses: { n: 'cha', back: 'short' },
      effects: [
        { kind: 'bonus', to: 'ac', value: 1 },
        { kind: 'bonus', to: 'saves', value: 'cha' },
        { kind: 'proficiency', in: 'skill:Arcana', expertise: true },
        { kind: 'proficiency', in: 'save:wis' },
        { kind: 'extraDamage', dice: '1d4', damage: 'Radiant', when: 'once a turn' },
      ],
    },
    { level: 7, name: 'Later', effects: [{ kind: 'bonus', to: 'ac', value: 5 }] },
    { level: 3, name: 'Again', slot: 'bonus', cost: { of: 'Second Wind', n: 1 }, text: 'Burn a wind.' },
  ],
})!;
const feat = readHomebrew({
  type: 'feat',
  name: 'Stone Legs',
  category: 'g',
  abilities: ['con'],
  features: [
    {
      effects: [
        { kind: 'scoreBonus', ability: 'con', value: 1, max: 20 },
        { kind: 'bonus', to: 'speed', value: 10 },
        { kind: 'bonus', to: 'pb', value: 1 },
      ],
    },
  ],
})!;
const spell = readHomebrew({
  type: 'spell',
  name: 'Ember Dart',
  level: 0,
  classes: ['wizard'],
  damage: '1d8 Fire',
  attack: 'Ranged attack',
  text: 'A dart of flame. It burns.',
})!;

test('a subclass changes numbers from its level, and counts its own uses', () => {
  const plain = sheetOf(make({ own: 'My subclass' }));
  const c = make({ own: 'Lantern Guard' });
  const s = sheetOf(c, [guard]) as Sheet & Loose;
  expect(s.ac).toBe(plain.ac + 1);
  expect(s.how).toContain('+1 from features');
  expect(s.sv.str).toBe(plain.sv.str + 2);
  expect(s.sv.wis).toBe(plain.sv.wis + 2 + s.pb);
  expect(s.sk.Arcana).toBe(2 * s.pb);
  expect(s.at[0].more).toEqual([{ dice: '1d4', type: 'Radiant', when: 'once a turn' }]);
  expect(s.res).toContainEqual(['Bright Shield', 2]);
  expect(s.known.has('Light')).toBe(true);
  expect(s.known.has('Daylight')).toBe(false);
  expect(s.opts.some((o: string[]) => o[0] === 'Also prepared: Not A Real Spell')).toBe(true);
  expect(s.casts).toContainEqual({ n: 'Lantern Guard', a: 'cha', mx: 0, dc: 13, atk: 5 });
  expect(s.fe.map((f: string[]) => f[1])).toContain('Bright Shield');
  expect(s.fe.map((f: string[]) => f[1])).not.toContain('Later');
  const list = turns(s, c) as Loose[];
  expect(list.find((x) => x.n === 'Bright Shield')).toMatchObject({ s: 'react', u: 'Bright Shield', k: 1 });
  expect(list.find((x) => x.n === 'Again')).toMatchObject({
    s: 'bonus',
    u: 'Second Wind',
    t: 'Burn a wind.',
  });
  expect(rests(s, c).find((x: string[]) => x[0] === 'Fully back')![1]).toContain('Bright Shield (2)');
  expect(s.brewed).toEqual([guard]);
  expect(sheetOf(make({ own: 'Lantern Guard', lvl: 7 }), [guard]).ac).toBe(plain.ac + 6);
});

test('a feat raises scores and proficiency before anything uses them', () => {
  const adv = { 4: { f: 'Stone Legs', a: 'con', b: '' } };
  const plain = sheetOf(make({}));
  const s = sheetOf(make({ adv }), [feat]) as Sheet & Loose;
  expect(s.ab.con).toBe(16);
  expect(s.hp).toBe(plain.hp + 5);
  expect(s.spd).toBe(plain.spd + 10);
  expect(s.pb).toBe(4);
  expect(s.at[0]!.hit).toBe(plain.at[0]!.hit! + 1);
  // Without the feat itself, its name means nothing.
  const c = make({ adv: structuredClone(adv) });
  sheetOf(c);
  expect((c.adv as Loose)[4].f).toBe('');
});

test('a spell is offered to its classes, attacks, and travels with the character', () => {
  const wizard = { cls: 'wizard', base: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 } };
  const offer = (cls: string) =>
    (sheetOf(make({ ...wizard, cls }), [spell]) as Loose).groups
      .find((g: Loose) => g.id === 'ct')
      .opts.some((o: Loose) => o.v === 'Ember Dart');
  expect(offer('wizard')).toBe(true);
  expect(offer('cleric')).toBe(false);
  const c = make({ ...wizard, p: { ct: ['Ember Dart'] } });
  const s = sheetOf(c, [spell]) as Loose;
  expect(s.at).toContainEqual(expect.objectContaining({ n: 'Ember Dart', hit: 6, d: '2d8', t: 'Fire' }));
  c.brew = s.brewed;
  const file = readCharacter(JSON.parse(JSON.stringify(c)));
  expect(file.brew).toEqual([spell]);
  expect((sheetOf(file) as Loose).known.has('Ember Dart')).toBe(true);
  expect(s.SPELL['Ember Dart'][13]).toBe('A dart of flame');
});

test('reading never trusts a file', () => {
  expect(readHomebrew(null)).toBe(null);
  expect(readHomebrew({ type: 'subclass', cls: 'constructor', name: 'x' })).toBe(null);
  expect(readHomebrew({ type: 'spell', name: 'Fireball' })!.name).toBe('Fireball (homebrew)');
  expect(readHomebrew({ type: 'feat', name: 'Alert' })!.name).toBe('Alert (homebrew)');
  const bad = readHomebrew({
    type: 'feat',
    id: '../x',
    name: 'A|B charges',
    category: 'zz',
    abilities: ['str', 'luck'],
    features: [null, { uses: { n: -5 }, slot: 'x', effects: [{ kind: 'proficiency', in: 'skill:<b>' }, 7] }],
  })!;
  expect(bad).toEqual(readHomebrew(bad));
  expect(bad).toMatchObject({
    name: 'A/B Charges',
    category: 'g',
    abilities: ['str'],
    features: [{ effects: [] }, { uses: { n: 1, back: 'long' }, effects: [] }],
  });
});
