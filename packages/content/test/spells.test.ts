import { expect, test } from 'vitest';
import { spellRulesData, srdSpells } from '@dnd/content';
test('every spell has full rules', () => {
  expect(new Set(srdSpells.map((s) => s.id)).size).toBe(srdSpells.length);
  expect(srdSpells.filter((s) => !spellRulesData[s.name]).map((s) => s.name)).toEqual([]);
  expect(srdSpells.find((s) => s.name === 'Fireball')).toMatchObject({
    level: 3,
    damage: '8d6 Fire',
    save: 'DEX',
    concentration: false,
  });
});
