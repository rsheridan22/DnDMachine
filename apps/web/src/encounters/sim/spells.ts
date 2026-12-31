// Damage spells the simulator can cast. The numbers come from the SRD 5.2.1; a test checks them against its text.
import type { Ability } from '@dnd/core';
import { parseDice } from './dice.ts';
import type { Area, Part, Strike } from './types.ts';

interface SpellRow {
  level: number;
  kind: Strike['kind'];
  /** [dice, type, extra dice for each higher slot level]. */
  parts: [string, string, string?][];
  save?: Ability;
  half?: boolean;
  area?: Area;
  rays?: number;
  raysUp?: number;
  marks?: boolean;
  poison?: boolean;
  blind?: boolean;
  missHalf?: boolean;
  /** Extra damage after a failed save, or after a hit. */
  later?: [string, string, string?];
  burst?: { parts: [string, string, string?]; save: Ability; area: Area };
  targetsUp?: number;
  lasting?: 'zone' | 'repeat';
}
const cone = (feet: number): Area => ({ shape: 'cone', feet });
const ball = (feet: number): Area => ({ shape: 'sphere', feet });
const save = (
  level: number,
  ability: Ability,
  dice: string,
  type: string,
  up: string,
  area?: Area,
): SpellRow => ({
  level,
  kind: 'save',
  parts: [[dice, type, up]],
  save: ability,
  half: true,
  ...(area ? { area } : {}),
});

export const SPELLS: Record<string, SpellRow> = {
  'Burning Hands': save(1, 'dex', '3d6', 'fire', '1d6', cone(15)),
  'Chromatic Orb': { level: 1, kind: 'attack', parts: [['3d8', 'choice', '1d8']] },
  'Dissonant Whispers': save(1, 'wis', '3d6', 'psychic', '1d6'),
  'Guiding Bolt': { level: 1, kind: 'attack', parts: [['4d6', 'radiant', '1d6']], marks: true },
  'Ice Knife': {
    level: 1,
    kind: 'attack',
    parts: [['1d10', 'piercing']],
    burst: { parts: ['2d6', 'cold', '1d6'], save: 'dex', area: ball(5) },
  },
  'Inflict Wounds': save(1, 'con', '2d10', 'necrotic', '1d10'),
  'Magic Missile': { level: 1, kind: 'auto', parts: [['1d4 + 1', 'force']], rays: 3, raysUp: 1 },
  'Ray of Sickness': { level: 1, kind: 'attack', parts: [['2d8', 'poison', '1d8']], poison: true },
  Thunderwave: save(1, 'con', '2d8', 'thunder', '1d8', { shape: 'cube', feet: 15 }),
  'Acid Arrow': {
    level: 2,
    kind: 'attack',
    parts: [['4d4', 'acid', '1d4']],
    later: ['2d4', 'acid', '1d4'],
    missHalf: true,
  },
  'Scorching Ray': { level: 2, kind: 'attack', parts: [['2d6', 'fire']], rays: 3, raysUp: 1 },
  Shatter: save(2, 'con', '3d8', 'thunder', '1d8', ball(10)),
  'Mind Spike': save(2, 'wis', '3d8', 'psychic', '1d8'),
  Moonbeam: { ...save(2, 'con', '2d10', 'radiant', '1d10', ball(5)), lasting: 'zone' },
  Fireball: save(3, 'dex', '8d6', 'fire', '1d6', ball(20)),
  'Lightning Bolt': save(3, 'dex', '8d6', 'lightning', '1d6', { shape: 'line', feet: 100 }),
  'Call Lightning': { ...save(3, 'dex', '3d10', 'lightning', '1d10', ball(5)), lasting: 'repeat' },
  'Spirit Guardians': {
    ...save(3, 'wis', '3d8', 'radiant', '1d8', { shape: 'emanation', feet: 15 }),
    lasting: 'zone',
  },
  Blight: save(4, 'con', '8d8', 'necrotic', '1d8'),
  'Ice Storm': {
    ...save(4, 'dex', '2d10', 'bludgeoning', '1d10', ball(20)),
    parts: [
      ['2d10', 'bludgeoning', '1d10'],
      ['4d6', 'cold'],
    ],
  },
  'Vitriolic Sphere': { ...save(4, 'dex', '10d4', 'acid', '2d4', ball(20)), later: ['5d4', 'acid'] },
  'Cone of Cold': save(5, 'con', '8d8', 'cold', '1d8', cone(60)),
  'Flame Strike': {
    ...save(5, 'dex', '5d6', 'fire', '1d6', ball(10)),
    parts: [
      ['5d6', 'fire', '1d6'],
      ['5d6', 'radiant', '1d6'],
    ],
  },
  'Chain Lightning': {
    ...save(6, 'dex', '10d8', 'lightning', '', { shape: 'sphere', feet: 30, targets: 4 }),
    targetsUp: 1,
  },
  'Circle of Death': save(6, 'con', '8d8', 'necrotic', '2d8', ball(60)),
  Disintegrate: { ...save(6, 'dex', '10d6 + 40', 'force', '3d6'), half: false },
  'Freezing Sphere': save(6, 'con', '10d6', 'cold', '1d6', ball(60)),
  Harm: save(6, 'con', '14d6', 'necrotic', ''),
  'Delayed Blast Fireball': save(7, 'dex', '12d6', 'fire', '1d6', ball(20)),
  'Finger of Death': save(7, 'con', '7d8 + 30', 'necrotic', ''),
  'Fire Storm': save(7, 'dex', '7d10', 'fire', '', ball(20)),
  Sunburst: { ...save(8, 'con', '12d6', 'radiant', '', ball(60)), blind: true },
  'Meteor Swarm': {
    ...save(9, 'dex', '20d6', 'fire', '', ball(60)),
    parts: [
      ['20d6', 'fire'],
      ['20d6', 'bludgeoning'],
    ],
  },
};

/** A spell cast with one slot level, by someone with this attack bonus and save DC. */
export function castAt(name: string, slot: number, bonus: number, dc: number): Strike | null {
  const s = SPELLS[name];
  if (!s || slot < s.level) return null;
  const more = slot - s.level;
  const part = ([dice, type, up]: [string, string, string?]): Part => {
    const d = parseDice(dice);
    const u = parseDice(up || '0');
    return { dice: { ...d, n: d.n + more * u.n }, type };
  };
  const area = s.area && s.targetsUp ? { ...s.area, targets: s.area.targets! + more * s.targetsUp } : s.area;
  return {
    name,
    kind: s.kind,
    spell: true,
    parts: s.parts.map(part),
    riders: s.poison
      ? [{ conds: ['poisoned'], ends: 'sourceEnd' }]
      : s.blind
        ? [{ conds: ['blinded'], ends: 'save', save: { ability: 'con', dc } }]
        : [],
    ...(s.rays ? { rays: s.rays + more * (s.raysUp ?? 0) } : {}),
    ...(s.kind === 'attack' ? { bonus, melee: false } : {}),
    ...(s.marks ? { marks: true } : {}),
    ...(s.missHalf ? { missHalf: true } : {}),
    ...(s.save ? { ability: s.save, dc, half: !!s.half } : {}),
    ...(s.later ? { extraParts: [part(s.later)] } : {}),
    ...(area ? { area } : {}),
    ...(s.burst
      ? {
          also: {
            name: `${name} burst`,
            kind: 'save',
            spell: true,
            parts: [part(s.burst.parts)],
            riders: [],
            ability: s.burst.save,
            dc,
            half: false,
            area: s.burst.area,
          },
        }
      : {}),
  };
}
