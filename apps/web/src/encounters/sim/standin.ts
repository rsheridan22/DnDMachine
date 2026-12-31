// Typical characters for a DM who has no sheets: built with the same rules engine from a class and a level, with
// ordinary gear and sensible choices. The same class and level always gives the same character.
import { sheetOf, type Character } from '@dnd/core';
import * as engine from '@dnd/core/engine';
import { SPELLS } from './spells.ts';

/* The rules engine is plain JavaScript, so choices are read loosely here. */
type Loose = any;
const { blank, CL } = engine as Loose;

export const CLASS_IDS = [
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
  'artificer',
] as const;
export const className = (cls: string): string => (cls && CL[cls] ? CL[cls].n : 'Any class');
/** Who stands in when no class was named: a balanced party. */
const MIXED = ['fighter', 'cleric', 'rogue', 'wizard'];
export const classFor = (cls: string, index: number): string => (cls && CL[cls] ? cls : MIXED[index % 4]!);

const BACKGROUND: Record<string, string> = {
  fighter: 'Soldier',
  barbarian: 'Soldier',
  paladin: 'Soldier',
  ranger: 'Criminal',
  rogue: 'Criminal',
  monk: 'Criminal',
  cleric: 'Acolyte',
  druid: 'Sage',
  wizard: 'Sage',
  artificer: 'Sage',
};
/** Gear bought on top of the starting pack, by level. */
const GEAR_UP: Record<string, [number, string[]][]> = {
  fighter: [
    [1, ['Greatsword']],
    [3, ['Splint Armor']],
    [6, ['Plate Armor']],
  ],
  paladin: [
    [1, ['Longsword']],
    [3, ['Splint Armor']],
    [6, ['Plate Armor']],
  ],
  cleric: [
    [1, ['Mace', 'Shield']],
    [3, ['Half-Plate Armor']],
  ],
  barbarian: [
    [1, ['Greataxe']],
    [3, ['Breastplate']],
  ],
  ranger: [
    [1, ['Longbow']],
    [3, ['Studded Leather Armor']],
  ],
  rogue: [
    [1, ['Shortbow', 'Rapier']],
    [3, ['Studded Leather Armor']],
  ],
  bard: [
    [1, ['Rapier']],
    [3, ['Studded Leather Armor']],
  ],
  warlock: [[3, ['Studded Leather Armor']]],
  artificer: [
    [1, ['Light Crossbow', 'Shield']],
    [3, ['Half-Plate Armor']],
  ],
};
/** Picked before anything else, best first. */
const LIKED = [
  'Great Weapon Fighting',
  'Agonizing Blast',
  'Eldritch Mind',
  'Pact of the Tome',
  'Potent Spellcasting',
  'Colossus Slayer',
  'Savage Attacker',
  'Fire Bolt',
  'Eldritch Blast',
  'Sacred Flame',
  'Starry Wisp',
  'Vicious Mockery',
  'Shield',
  'Mage Armor',
  'Healing Word',
  'Divine Smite',
  "Hunter's Mark",
  'Hex',
  'Bless',
  'Cure Wounds',
  'Guiding Bolt',
  'Fireball',
  'Spirit Guardians',
  'Spiritual Weapon',
  'Call Lightning',
  'Moonbeam',
  'Shatter',
  'Scorching Ray',
  'Magic Missile',
  'Mass Healing Word',
  'Mass Cure Wounds',
  'Heal',
  'Perception',
  'Athletics',
  'Stealth',
  'Longbow',
  'Shortbow',
  'Rapier',
  'Greatsword',
  'Greataxe',
  'Longsword',
  'Thaumaturge',
  'Magician',
];
const STYLE: Record<string, string> = {
  ranger: 'Archery',
  paladin: 'Defense',
  fighter: 'Great Weapon Fighting',
};

const cache = new Map<string, Character>();
export function standIn(cls: string, level: number): Character {
  const key = `${cls} ${level}`;
  const old = cache.get(key);
  if (old) return structuredClone(old);
  const c: Loose = blank();
  c.id = `standin${cls}${level}`.toLowerCase();
  c.t = 0;
  c.name = className(cls);
  c.cls = cls;
  c.lvl = level;
  c.sp = 'Human';
  c.bg = BACKGROUND[cls] ?? 'Acolyte';
  const order: string[] = CL[cls].pri.split(',');
  [15, 14, 13, 12, 10, 8].forEach((n, i) => (c.base[order[i]!] = n));
  c.shield = 0;
  for (const [from, names] of GEAR_UP[cls] ?? [])
    if (level >= from) for (const n of names) c.items.push({ n, q: 1, b: 0, free: 1 });
  // The best armour of the ones bought: a Greatsword needs both hands, so the fighter goes without a shield.
  if (cls === 'fighter') c.shield = 2;

  const like = (o: Loose): number => {
    if (o.v === STYLE[cls]) return 1000;
    const at = LIKED.indexOf(o.v);
    const row = SPELLS[o.v];
    return (at >= 0 ? 400 - at : 0) + (row ? 100 + row.level * 20 : 0) + (o.s ? o.s[1] : 0);
  };
  for (let i = 0; i < 60; i++) {
    const r: Loose = sheetOf(c);
    const boosts = order.filter((a) => r.bab.includes(a));
    if (r.bab.length === 3 && !c.b2) {
      c.b2 = boosts[0];
      c.b1 = boosts[1];
      continue;
    }
    const open = r.adv.find((x: string) => !c.adv[x].f);
    if (open) {
      const v = c.adv[open];
      if (r.epic(open)) {
        v.f = 'Boon of Fate';
        v.a = order[0];
      } else {
        v.f = 'Ability Score Improvement';
        // Two points at a time in the main ability, then the next one.
        const main = order.find((a) => r.ab[a] < 20)!;
        v.a = main;
        v.b = r.ab[main] <= 18 ? main : order.find((a) => a !== main && r.ab[a] < 20)!;
      }
      continue;
    }
    const g = r.groups.find((x: Loose) => x.v.length < x.n);
    if (!g) break;
    const free = g.opts
      .filter((o: Loose) => !o.no && !g.v.includes(o.v))
      .map((o: Loose, n: number) => ({ v: o.v, n, s: like(o) }))
      .sort((a: Loose, b: Loose) => b.s - a.s || a.n - b.n);
    c.p[g.id] = [...g.v, ...free.slice(0, g.n - g.v.length).map((o: Loose) => o.v)];
  }
  cache.set(key, structuredClone(c));
  return c as Character;
}

/** Stand-ins are kept in an encounter's party list as text, because the format has no field for them. */
export const standInKey = (cls: string, level: number, index: number): string =>
  `standin:${cls || 'any'}:${level}:${index}`;
export function readStandIn(id: string): { cls: string; level: number } | null {
  const m = /^standin:([a-z0-9]+):(\d+)(?::\d+)?$/.exec(id);
  if (!m || (m[1] !== 'any' && !CLASS_IDS.includes(m[1] as never))) return null;
  return { cls: m[1] === 'any' ? '' : m[1]!, level: Math.min(20, Math.max(1, +m[2]!)) };
}
