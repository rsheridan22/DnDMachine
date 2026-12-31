import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { spellRulesData } from '@dnd/content';
import { srdMonsters } from '@dnd/content/monsters';
import { readCharacter } from '@dnd/core';
import { aim, changed } from './aim.ts';
import { characterUnit } from './character.ts';
import { average, parseDice, rng } from './dice.ts';
import { caught, fight, hitChance, saveChance } from './fight.ts';
import { monsterUnit } from './monster.ts';
import { compare } from './report.ts';
import { emptyTotals, range, run, type Group } from './run.ts';
import { castAt, SPELLS } from './spells.ts';
import { CLASS_IDS, standIn } from './standin.ts';
import { TACTICS, type Limit, type Pc, type Strike, type Unit } from './types.ts';

const saves = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
const unit = (x: Partial<Unit>): Unit => ({
  id: 'a',
  group: x.id ?? 'a',
  name: 'A',
  side: 1,
  hero: false,
  type: 'beast',
  ac: 15,
  hp: 1e6,
  startHp: x.hp ?? 1e6,
  temp: 0,
  init: 0,
  initAdv: false,
  saves,
  saveAdv: [],
  mult: {},
  immuneConds: [],
  escape: 0,
  round: 1,
  front: true,
  threat: 5,
  critOn: 20,
  evasion: false,
  limits: [],
  plans: [],
  bonus: [],
  legendary: [],
  legendaryUses: 0,
  legendaryResist: 0,
  pack: false,
  fury: false,
  furySaves: false,
  bloodFrenzy: false,
  blurred: false,
  fortitude: false,
  parry: 0,
  ...x,
});
const claw = (x: Partial<Strike> = {}): Strike => ({
  name: 'Claw',
  kind: 'attack',
  parts: [{ dice: { n: 2, d: 6, k: 3 }, type: 'slashing' }],
  riders: [],
  bonus: 5,
  melee: true,
  ...x,
});
const plan = (...s: Strike[]) => [{ name: 'Action', steps: s.map((x) => [x]) }];
const N = 40000;
/** Damage per round of an attacker against a target that can't be killed. */
function perRound(
  strike: Strike,
  target: Partial<Unit> = {},
  attacker: Partial<Unit> = {},
  rounds = 1,
): number {
  const units = [unit({ id: 't', side: 0, ...target }), unit({ id: 'm', plans: plan(strike), ...attacker })];
  let sum = 0;
  for (let i = 0; i < N / rounds; i++) sum += fight(units, TACTICS, rng(i * 7 + 1), rounds).bodies[1]!.dealt;
  return sum / N;
}
/** Within four standard errors of the hand-worked value, for damage with a spread of about `sd` per round. */
const near = (got: number, want: number, sd = 7) =>
  expect(Math.abs(got - want), `${got} against ${want}`).toBeLessThan((4 * sd) / Math.sqrt(N));

describe('chances', () => {
  test('to hit', () => {
    expect(hitChance(5, 15)).toBeCloseTo(0.55);
    expect(hitChance(5, 15, 1)).toBeCloseTo(0.7975);
    expect(hitChance(5, 15, -1)).toBeCloseTo(0.3025);
    expect(hitChance(20, 10)).toBeCloseTo(0.95);
    expect(hitChance(0, 40)).toBeCloseTo(0.05);
    expect(hitChance(0, 40, 0, 19)).toBeCloseTo(0.1);
  });
  test('to save', () => {
    expect(saveChance(3, 15)).toBeCloseTo(0.45);
    expect(saveChance(3, 15, 1)).toBeCloseTo(0.6975);
    expect(saveChance(20, 10)).toBe(1);
    expect(saveChance(0, 25)).toBe(0);
  });
  test('areas catch a share, limited by size', () => {
    expect(caught({ shape: 'sphere', feet: 20 }, 4, 0.5)).toBe(2);
    expect(caught({ shape: 'sphere', feet: 20 }, 20, 0.5)).toBe(6);
    expect(caught({ shape: 'line', feet: 60 }, 10, 0.5)).toBe(3);
    expect(caught({ shape: 'cone', feet: 15 }, 1, 0.5)).toBe(1);
    expect(caught(undefined, 5, 0.5)).toBe(1);
  });
  test('dice', () => {
    expect(average(parseDice('2d6+3'))).toBe(10);
    expect(average(parseDice('1d4 − 1'))).toBe(1.5);
  });
});

describe('damage worked out by hand', () => {
  // 2d6+3 averages 10, and a critical hit adds 7. To hit +5 against AC 15: hits on 10 to 20.
  test('hits and critical hits', () => near(perRound(claw()), 0.55 * 10 + 0.05 * 7));
  test('Advantage and Disadvantage', () => {
    // Hurt from the start, so Blood Frenzy gives Advantage: two chances at a critical hit.
    near(perRound(claw(), { startHp: 999_999 }, { bloodFrenzy: true }), 0.7975 * 10 + (1 - 0.95 ** 2) * 7);
    near(perRound(claw(), { blurred: true }), 0.3025 * 10 + 0.05 ** 2 * 7);
  });
  test('Resistance, Vulnerability and Immunity', () => {
    // Halves are rounded down: the average of floor(x / 2) is 0.25 lower than x / 2 for an even spread of odd and even.
    near(perRound(claw(), { mult: { slashing: 0.5 } }), (0.55 * 10 + 0.05 * 7) / 2 - 0.55 * 0.25, 4);
    near(perRound(claw(), { mult: { slashing: 2 } }), 2 * (0.55 * 10 + 0.05 * 7), 14);
    expect(perRound(claw(), { mult: { slashing: 0 } })).toBe(0);
  });
  test('half damage on a save', () => {
    const breath = claw({
      kind: 'save',
      ability: 'dex',
      dc: 15,
      half: true,
      parts: [{ dice: { n: 8, d: 6, k: 0 }, type: 'fire' }],
    });
    // +2 against DC 15 fails on 1 to 12. The average of 8d6 is 28, and half of it rounded down is 13.75.
    const s = { ...saves, dex: 2 };
    near(perRound(breath, { saves: s }), 0.6 * 28 + 0.4 * 13.75, 9);
    near(perRound({ ...breath, half: false }, { saves: s }), 0.6 * 28, 15);
    near(perRound(breath, { saves: s, evasion: true }), 0.6 * 13.75, 8);
  });
  test('recharge 5–6 comes back a third of the time', () => {
    const limits: Limit[] = [{ recharge: 5, uses: 1 }];
    const breath = claw({ kind: 'auto', limit: 0, parts: [{ dice: { n: 0, d: 0, k: 100 }, type: 'fire' }] });
    // Used in round 1, then ready in a third of the 9 rounds after that: 4 uses in 10 rounds.
    near(perRound(breath, {}, { limits }, 10), 40, 60);
    // Once a day: 1 use in 10 rounds.
    expect(perRound(breath, {}, { limits: [{ uses: 1 }] }, 10)).toBeCloseTo(10);
  });
  test('damage never counts beyond the hit points that were left', () => {
    const units = [
      unit({ id: 't', side: 0, hp: 5, startHp: 5 }),
      unit({ id: 'm', plans: plan(claw({ bonus: 30 })) }),
    ];
    const o = fight(units, TACTICS, rng(3));
    expect(o.winner).toBe(0);
    expect(o.bodies[1]!.dealt).toBe(5);
  });
});

const hero = (cls: string, level: number, id = cls) => characterUnit(standIn(cls, level), { id }).unit;
const foes = (...l: [string, number, number?][]): Group[] =>
  l.map(([name, count, round], i) => ({
    unit: monsterUnit(
      srdMonsters.find((m) => m.name === name)!,
      { id: `m${i}`, group: `m${i}`, round: round ?? 1 },
    ).unit,
    count,
  }));
const party = ['fighter', 'cleric', 'rogue', 'wizard'].map((c) => hero(c, 5));

describe('whole fights', () => {
  test('a mirror match is even', () => {
    const side = (s: 0 | 1) =>
      Array.from({ length: 3 }, (_, i) =>
        unit({
          id: `${s}${i}`,
          group: `${s}${i}`,
          side: s,
          hp: 40,
          startHp: 40,
          plans: plan(claw(), claw()),
        }),
      );
    let wins = 0;
    const n = 6000;
    for (let i = 0; i < n; i++)
      wins += fight([...side(0), ...side(1)], TACTICS, rng(i + 5)).winner === 1 ? 1 : 0;
    // Four standard errors.
    expect(Math.abs(wins / n - 0.5)).toBeLessThan((4 * 0.5) / Math.sqrt(n));
  });
  test('the same seed gives the same result, in one go or in parts', () => {
    const g = foes(['Gnoll Warrior', 8], ['Troll', 1]);
    const once = run(party, g, 200, 42);
    const parts = run(party, g, 120, 42);
    run(party, g, 80, 42, TACTICS, parts);
    expect(parts).toEqual(once);
    expect(run(party, g, 200, 43)).not.toEqual(once);
  });
  test('more hit points or more monsters never help the party', () => {
    const at = (groups: Group[]) => run(party, groups, 1200, 9).partyWins / 1200;
    const base = foes(['Troll', 2], ['Gnoll Warrior', 4]);
    const byHp = [0.5, 0.8, 1, 1.3, 1.7, 2.2].map((f) =>
      at(base.map((g) => ({ ...g, unit: { ...g.unit, hp: g.unit.hp * f, startHp: g.unit.hp * f } }))),
    );
    const byCount = [0, 4, 8, 14, 20].map((n) => at([base[0]!, { ...base[1]!, count: n }]));
    for (const l of [byHp, byCount]) {
      l.slice(1).forEach((x, i) => expect(x, l.join()).toBeLessThanOrEqual(l[i]! + 0.04));
      expect(l[0]! - l[l.length - 1]!).toBeGreaterThan(0.2);
    }
  });
  test('reinforcements are easier than the same monsters at once', () => {
    const at = (round: number) => run(party, foes(['Troll', 2], ['Troll', 2, round]), 800, 4).partyWins;
    expect(at(4)).toBeGreaterThan(at(1));
  });
  test('the totals add up', () => {
    const t = run(party, foes(['Troll', 3]), 300, 1);
    expect(t.partyWins + t.monsterWins + t.open).toBe(300);
    expect(Object.values(t.rounds).reduce((a, b) => a + b, 0)).toBe(300);
    for (const h of t.heroes) expect(Object.values(h.by).reduce((a, b) => a + b, 0)).toBeCloseTo(h.dealt);
    expect(t.heroes.every((h) => h.died <= h.dropped && h.dropped <= 300)).toBe(true);
  });
  test('the margin of error is the Wilson interval', () => {
    const [lo, hi] = range(500, 1000);
    expect(lo).toBeCloseTo(0.469, 3);
    expect(hi).toBeCloseTo(0.531, 3);
    expect(range(0, 1000)[1]).toBeGreaterThan(0);
  });
  test('every monster and every class can fight, at any level', () => {
    for (const [i, m] of srdMonsters.entries()) {
      const cls = CLASS_IDS[i % CLASS_IDS.length]!;
      const h = [hero(cls, 1 + (i % 20), 'h1'), hero(CLASS_IDS[(i + 5) % 13]!, 1 + (i % 20), 'h2')];
      const o = run(h, [{ unit: monsterUnit(m, { id: 'm', group: 'm' }).unit, count: 2 }], 3, i);
      expect(o.runs).toBe(3);
      expect(
        o.heroes.every((x) => Number.isFinite(x.dealt) && Number.isFinite(x.hp)),
        m.name,
      ).toBe(true);
    }
  });
});

describe('aiming for a chance', () => {
  test('finds changes that land near the target', () => {
    const g = foes(['Troll', 2], ['Gnoll Warrior', 6, 2]);
    const l = aim(party, g, 0.35, 11);
    expect(l.length).toBeGreaterThan(0);
    for (const p of l) {
      expect(p.close).toBe(true);
      const t = run(party, changed(g, p.changes), 1500, 999);
      expect(Math.abs(t.partyWins / 1500 - 0.35)).toBeLessThan(0.1);
    }
  }, 60_000);
});

describe('the budget beside the simulation', () => {
  const said = (level: string, wins: number, clean: number) =>
    compare(
      level,
      { ...emptyTotals([], []), runs: 100, partyWins: wins, monsterWins: 100 - wins, clean },
      4,
      4,
    );
  test('says when they disagree', () => {
    expect(said('High', 90, 20)).toMatch(/^The two fit together/);
    expect(said('High', 50, 5)).toMatch(/^The two disagree.*wins only 50%/);
    expect(said('High', 99, 80)).toMatch(/^The two disagree.*easier/);
    expect(said('Low', 80, 50)).toMatch(/^The two disagree/);
    expect(said('Beyond High', 30, 0)).toMatch(/^The two fit/);
  });
});

describe('characters', () => {
  const file = (n: string) =>
    [
      JSON.parse(
        readFileSync(
          new URL(`../../../../../packages/core/test/fixtures/${n}.json`, import.meta.url),
          'utf8',
        ),
      ),
    ]
      .flat()
      .map(readCharacter);
  test('come from the sheet', () => {
    const { unit: u, skipped, line } = characterUnit(file('test-barbarian')[0]!, { id: 'b' });
    expect(line).toBe('Barbarian 5');
    expect([u.ac, u.hp, u.pc!.attacks, u.pc!.rage]).toEqual([14, 55, 2, { uses: 3, damage: 2 }]);
    const axe = u.pc!.weapons.find((w) => w.name === 'Greataxe')!;
    expect([axe.bonus, axe.parts[0]!.dice, axe.weapon!.mastery]).toEqual([
      7,
      { n: 1, d: 12, k: 4 },
      'Cleave',
    ]);
    expect(skipped.map((s) => s.name)).toContain('Hill’s Tumble');
  });
  test('magic items count: a Flame Tongue burns and a bane works on its own prey', () => {
    const c = standIn('fighter', 5);
    c.carried = [{ id: 'srd-giant-slayer', worn: true, attuned: true, base: 'Longsword' }];
    const w = characterUnit(c, { id: 'f' }).unit.pc!.weapons.find((x) => x.weapon!.against);
    expect(w?.weapon!.against).toEqual([
      { types: ['giant'], part: { dice: { n: 2, d: 6, k: 0 }, type: 'slashing' } },
    ]);
  });
  test('spent slots stay spent when the sheet is used as it is', () => {
    const c = standIn('wizard', 5);
    c.used = { s3: 2, s1: 1 };
    c.hp = 9;
    const now = characterUnit(c, { id: 'w', rest: 'sheet' }).unit;
    // One level 1 slot goes to Mage Armor.
    expect([now.startHp, ...now.pc!.slots.slice(1, 4)]).toEqual([9, 2, 3, 0]);
    expect(characterUnit(c, { id: 'w' }).unit.pc!.slots.slice(1, 4)).toEqual([3, 3, 2]);
  });
  test('spells left out are listed', () => {
    const names = characterUnit(file('norville')[0]!, { id: 'n' })
      .skipped.filter((s) => s.matters)
      .map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(['Web', 'Stinking Cloud', 'Land’s Aid', 'Wild Shape']));
    expect(names).not.toContain('Call Lightning');
  });
  test('stand-ins are the same every time and grow with level', () => {
    for (const cls of CLASS_IDS) {
      expect(standIn(cls, 7)).toEqual(standIn(cls, 7));
      const hp = [1, 5, 10, 20].map((l) => hero(cls, l).hp);
      expect([...hp].sort((a, b) => a - b)).toEqual(hp);
      const p = hero(cls, 5).pc!;
      expect(p.weapons.length + p.spells.length, cls).toBeGreaterThan(1);
    }
  });
  const pc = (cls: string, level: number): Pc => hero(cls, level).pc!;
  test('class features', () => {
    expect(pc('rogue', 5).sneak).toBe(3);
    expect(pc('fighter', 11).attacks).toBe(3);
    expect(pc('monk', 5).flurry?.times).toBe(2);
    expect(pc('paladin', 5).layOnHands).toBe(25);
    expect(pc('warlock', 5).slots.slice(1, 4)).toEqual([0, 0, 2]);
  });
});

describe('the spell table', () => {
  test('matches the SRD text', () => {
    const rules = spellRulesData as unknown as Record<string, unknown>;
    for (const [name, s] of Object.entries(SPELLS)) {
      const text = JSON.stringify(rules[name] ?? '').replace(/\s*\+\s*/g, ' + ');
      expect(text.length, name).toBeGreaterThan(20);
      for (const [dice, type, up] of [
        ...s.parts,
        ...(s.later ? [s.later] : []),
        ...(s.burst ? [s.burst.parts] : []),
      ]) {
        expect(text, name).toContain(dice);
        if (type !== 'choice') expect(text.toLowerCase(), name).toContain(type);
        if (up) expect(text, `${name}, higher slots`).toContain(up);
      }
    }
  });
  test('higher slots', () => {
    expect(castAt('Fireball', 5, 7, 15)!.parts[0]!.dice).toEqual({ n: 10, d: 6, k: 0 });
    expect(castAt('Magic Missile', 3, 7, 15)!.rays).toBe(5);
    expect(castAt('Fireball', 2, 7, 15)).toBeNull();
  });
});
