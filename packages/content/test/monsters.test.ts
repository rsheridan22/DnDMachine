import { expect, test } from 'vitest';
import { srdMonsters } from '@dnd/content/monsters';

const average = (d: string) => {
  const m = /^(\d+)(?:d(\d+)([+-]\d+)?)?$/.exec(d)!;
  return m[2] ? Math.floor((+m[1]! * (+m[2] + 1)) / 2 + +(m[3] ?? 0)) : +m[1]!;
};
const XP: Record<number, number> = {
  0: 10,
  0.125: 25,
  0.25: 50,
  0.5: 100,
  1: 200,
  2: 450,
  3: 700,
  4: 1100,
  5: 1800,
  10: 5900,
  20: 25000,
  30: 155000,
};
const actions = (m: (typeof srdMonsters)[number]) => [
  ...m.actions,
  ...m.bonusActions,
  ...m.reactions,
  ...m.legendary,
];

test('341 monsters with unique ids', () => {
  expect(srdMonsters.length).toBe(341);
  expect(new Set(srdMonsters.map((m) => m.id)).size).toBe(341);
});
test('the numbers in each stat block agree with each other', () => {
  const wrong: string[] = [];
  for (const m of srdMonsters) {
    if (average(m.hitDice) !== m.hp) wrong.push(`${m.name}: ${m.hp} HP, ${m.hitDice}`);
    if (XP[m.cr] && m.xp !== XP[m.cr] && m.cr > 0) wrong.push(`${m.name}: CR ${m.cr}, ${m.xp} XP`);
    if (m.pb !== Math.max(2, Math.ceil(m.cr / 4) + 1)) wrong.push(`${m.name}: proficiency ${m.pb}`);
    // The Shrieker only reacts, and a vampire in mist form can't act.
    if (!m.actions.length && !/^Shrieker|Mist Form/.test(m.name)) wrong.push(`${m.name}: no actions`);
    for (const a of actions(m)) {
      if (/Attack Roll/.test(a.text) && !a.attack) wrong.push(`${m.name}: ${a.name} has no attack`);
      if (/Saving Throw: DC/.test(a.text) && !a.save) wrong.push(`${m.name}: ${a.name} has no save`);
      for (const d of a.damage)
        if (!Number.isFinite(average(d.dice))) wrong.push(`${m.name}: ${a.name} ${d.dice}`);
    }
  }
  expect(wrong).toEqual([]);
});
