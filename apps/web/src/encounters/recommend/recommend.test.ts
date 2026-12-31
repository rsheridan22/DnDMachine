import { describe, expect, test } from 'vitest';
import { srdMonsters } from '@dnd/content/monsters';
import { budget, difficulty } from './budget.ts';
import { pair } from './pairs.ts';
import { readPrompt } from './prompt.ts';
import { suggestGroups, suggestMonsters, warnings, xpOf, type Level, type Pick } from './suggest.ts';
import { FAMILIES, PLACES } from './themes.ts';
import { learn, look, plural } from './traits.ts';

learn(srdMonsters);
const by = (n: string) => {
  const m = srdMonsters.find((x) => x.name === n);
  if (!m) throw new Error(n);
  return m;
};
const pick = (n: string, count = 1): Pick => ({ monster: by(n), count });
const party = (n: number, level: number) => Array.from({ length: n }, () => level);

describe('tables', () => {
  test('every name in the theme tables is a monster in the SRD', () => {
    const names = new Set(srdMonsters.map((m) => m.name));
    const used = [...FAMILIES.flatMap((f) => f.members), ...PLACES.flatMap((p) => p.also ?? [])];
    expect(used.filter((n) => !names.has(n))).toEqual([]);
    const ids = new Set(FAMILIES.map((f) => f.id));
    expect(
      [...FAMILIES.flatMap((f) => f.near ?? []), ...PLACES.flatMap((p) => p.families)].filter(
        (f) => !ids.has(f),
      ),
    ).toEqual([]);
  });
  test('budget adds up over a mixed party', () => {
    // SRD table: level 1 is 50/75/100, level 5 is 500/750/1,100.
    expect(budget([5, 5, 5, 5])).toEqual({ low: 2000, moderate: 3000, high: 4400 });
    expect(budget([1, 5])).toEqual({ low: 550, moderate: 825, high: 1200 });
    const b = budget([5, 5, 5, 5]);
    expect([0, 2000, 2001, 3000, 3001, 4400, 4401].map((x) => difficulty(x, b))).toEqual([
      '',
      'Low',
      'Moderate',
      'Moderate',
      'High',
      'High',
      'Beyond High',
    ]);
  });
});

describe('groups', () => {
  const aims: Level[] = ['low', 'moderate', 'high'];
  test('fit the budget for 1 to 8 characters at levels 1 to 20', () => {
    for (let n = 1; n <= 8; n++)
      for (let level = 1; level <= 20; level++) {
        const aim = aims[(n + level) % 3]!;
        const levels = party(n, level);
        const groups = suggestGroups(srdMonsters, { levels, aim, seed: n * level });
        expect(groups.length, `${n} at ${level} ${aim}`).toBeGreaterThan(0);
        const b = budget(levels);
        for (const g of groups) {
          expect(g.xp).toBe(xpOf(g.picks));
          expect(g.xp).toBeLessThanOrEqual(b[aim]);
          expect(g.picks.every((p) => p.count >= 1)).toBe(true);
        }
        // The first one should reach the difficulty that was asked for.
        const want = { low: 'Low', moderate: 'Moderate', high: 'High' }[aim];
        expect(groups[0]!.difficulty, `${n} at ${level} ${aim}`).toBe(want);
        expect(
          suggestMonsters(srdMonsters, { levels, aim }).every((s) => s.monster.xp * s.count <= b[aim]),
        ).toBe(true);
      }
  }, 60_000);
  test('repeat with the same seed and differ with another', () => {
    const ask = { levels: party(4, 5), aim: 'high' as const };
    const key = (seed: number) =>
      JSON.stringify(
        suggestGroups(srdMonsters, { ...ask, seed }).map((g) => g.picks.map((p) => [p.monster.id, p.count])),
      );
    expect(key(3)).toBe(key(3));
    expect(key(3)).not.toBe(key(4));
  });
  test('leave out what was excluded', () => {
    for (let seed = 1; seed < 25; seed++) {
      const not = { types: ['dragon', 'undead'], ids: [by('Ogre').id], families: ['spiders'] };
      const ask = { levels: party(4, 6), aim: 'high' as const, seed, not };
      const all = [
        ...suggestGroups(srdMonsters, ask).flatMap((g) => g.picks.map((p) => p.monster)),
        ...suggestMonsters(srdMonsters, ask).map((s) => s.monster),
      ];
      for (const m of all) {
        expect(m.type).not.toMatch(/dragon|undead/);
        expect(m.name).not.toBe('Ogre');
        expect(look(m).families.some((f) => f.id === 'spiders')).toBe(false);
      }
    }
  });
  test('keep to the type asked for, include named monsters and fit what is left', () => {
    for (const g of suggestGroups(srdMonsters, { levels: party(4, 5), aim: 'high', types: ['undead'] }))
      expect(g.picks.some((p) => p.monster.type === 'undead')).toBe(true);
    for (const g of suggestGroups(srdMonsters, {
      levels: party(4, 5),
      aim: 'high',
      include: [{ ids: [by('Ogre').id], count: 3 }],
    }))
      expect(g.picks.find((p) => p.monster.name === 'Ogre')?.count).toBeGreaterThanOrEqual(3);
    const have = [pick('Gnoll Warrior', 5)];
    const left = budget(party(3, 5)).moderate - xpOf(have);
    for (const g of suggestGroups(srdMonsters, { levels: party(3, 5), aim: 'moderate', have })) {
      expect(g.xp).toBeLessThanOrEqual(left);
      expect(g.total).toBe(g.xp + 500);
    }
  });
  test('offer nothing when the budget is spent', () => {
    const ask = { levels: [1], aim: 'low' as const, have: [pick('Ogre')] };
    expect(suggestGroups(srdMonsters, ask)).toEqual([]);
    expect(suggestMonsters(srdMonsters, ask)).toEqual([]);
  });
});

describe('pairs', () => {
  const text = (a: string, b: string) =>
    pair(by(a), by(b), 2, 2)
      .map((r) => r.text)
      .join('\n');
  test('give reasons in words', () => {
    expect(text('Gnoll Warrior', 'Hyena')).toContain('They go together as gnolls and their hyenas');
    expect(text('Ghoul', 'Zombie')).toContain(
      'Ghouls can paralyse a target, and then Zombies attack it with Advantage',
    );
    expect(text('Hell Hound', 'Fire Giant')).toContain('immune to the fire damage');
  });
  test('name the clashes', () => {
    expect(text('Fire Elemental', 'Troll')).toContain('hurts Trolls');
    expect(text('Deva', 'Zombie')).toContain('Devas are good and Zombies are evil');
    expect(text('Vrock', 'Bone Devil')).toContain('old enemies');
  });
  test('hyenas are the first thing suggested to go with gnolls, near the top', () => {
    const l = suggestMonsters(srdMonsters, {
      levels: party(4, 3),
      aim: 'moderate',
      have: [pick('Gnoll Warrior', 3)],
    });
    const hyena = l.find((s) => /Hyena/.test(s.monster.name));
    expect(hyena?.reasons[0]).toBe('Goes well with your Gnoll Warriors');
  });
  test('plurals', () => {
    expect(
      ['Dire Wolf', 'Mummy', 'Swarm of Rats', 'Lich', 'Incubus', 'Werewolf, Hybrid Form'].map(plural),
    ).toEqual(['Dire Wolves', 'Mummies', 'Swarms of Rats', 'Liches', 'Incubi', 'Werewolves (Hybrid Form)']);
  });
});

describe('warnings', () => {
  const said = (have: Pick[], levels: number[]) =>
    warnings(have, levels)
      .map((w) => w.text)
      .join('\n');
  test('about CR, crowds and lone monsters', () => {
    expect(said([pick('Troll')], party(4, 1))).toMatch(/far above/);
    expect(said([pick('Troll')], party(4, 5))).toMatch(/without legendary actions/);
    expect(said([pick('Adult Red Dragon')], party(4, 17))).toBe('');
    expect(said([pick('Goblin Warrior', 12)], party(4, 3))).toMatch(
      /More than two creatures.*\n12 creatures/s,
    );
    expect(said([pick('Ogre', 2), pick('Hill Giant')], party(4, 5))).toBe('');
  });
});

test('named monsters too weak to lead become the minions of a real boss, and the fight reaches the difficulty', () => {
  const words = [
    '3 level 5 characters. Hard fight, gnolls, one boss with minions',
    '4 level 3 characters, hard, a boss and goblins',
    '4 level 8 characters, hard fight, skeletons with a boss',
    '5 level 4 characters, moderate, kobolds with a boss',
  ];
  for (const w of words) {
    const r = readPrompt(w, srdMonsters);
    const levels = r.party.map((p) => p.level!);
    for (let seed = 1; seed <= 6; seed++) {
      const [g] = suggestGroups(srdMonsters, { ...r, levels, aim: r.aim!, seed });
      const names = g!.picks.map((p) => `${p.count} ${p.monster.name}`).join(', ');
      // The free rules have no undead boss of the right strength for level 8, and the page says so.
      expect(!!g!.short, `${w}: ${names}`).toBe(w.includes('skeletons'));
      expect(g!.picks[0]!.count, names).toBe(1);
      expect(
        g!.picks.reduce((n, p) => n + p.count, 0),
        names,
      ).toBeGreaterThan(2);
    }
  }
});
