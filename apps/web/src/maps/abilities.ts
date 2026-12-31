// What a creature can do at a distance: reach, range and area, read from the sheet, the spell rules and the stat
// block. A size that isn't written in a form this understands is reported as unread, never guessed. No page code.
import { spellRulesData, srdSpells } from '@dnd/content';
import { sheetOf, type Character, type Monster, type MonsterAction } from '@dnd/core';
import type { Shape } from './areas.ts';

export interface Ability {
  id: string;
  name: string;
  group: 'Attacks' | 'Spells' | 'Features' | 'Actions';
  /** Reach or range in feet. 0 comes from the creature itself; null isn't written in a form that could be read. */
  range: number | null;
  /** The far range of a weapon, where attacks have disadvantage. */
  long?: number;
  area?: Shape;
  /** It has an area, but its size could not be read. */
  unread?: boolean;
}

const N = '(\\d+)[- ]?(?:foot|feet|ft\\.?)';
const PATTERNS: [RegExp, (m: number[]) => Shape][] = [
  [new RegExp(`${N}[- ]?long, ${N}[- ]?wide Line`, 'g'), ([a, b]) => ({ kind: 'line', size: a!, width: b! })],
  [new RegExp(`${N}[- ]?wide, ${N}[- ]?long Line`, 'g'), ([a, b]) => ({ kind: 'line', size: b!, width: a! })],
  [
    /Line(?: of [a-z ]+?)? (\d+) feet long and (\d+) feet wide/g,
    ([a, b]) => ({ kind: 'line', size: a!, width: b! }),
  ],
  [new RegExp(`${N} Cone`, 'g'), ([a]) => ({ kind: 'cone', size: a! })],
  [new RegExp(`${N}[- ]Cube`, 'g'), ([a]) => ({ kind: 'cube', size: a! })],
  [new RegExp(`${N} Emanation`, 'g'), ([a]) => ({ kind: 'emanation', size: a! })],
  [new RegExp(`${N}[- ]radius Sphere`, 'g'), ([a]) => ({ kind: 'sphere', size: a! })],
  [
    new RegExp(`${N}[- ]radius, ${N}[- ](?:high|tall) Cylinder`, 'g'),
    ([a, b]) => ({ kind: 'cylinder', size: a!, high: b! }),
  ],
  [
    new RegExp(`${N}[- ](?:high|tall), ${N}[- ]radius Cylinder`, 'g'),
    ([a, b]) => ({ kind: 'cylinder', size: b!, high: a! }),
  ],
  [
    /Cylinder that is (\d+) feet tall with a (\d+)-foot radius/g,
    ([a, b]) => ({ kind: 'cylinder', size: b!, high: a! }),
  ],
];
/** Every different area in a text, in the order they are named. `unread` when it names one without a clear size. */
export function readAreas(text: string): { areas: Shape[]; unread: boolean } {
  const found: { at: number; shape: Shape }[] = [];
  for (const [pattern, make] of PATTERNS)
    for (const m of text.matchAll(pattern)) found.push({ at: m.index, shape: make(m.slice(1).map(Number)) });
  found.sort((a, b) => a.at - b.at);
  const areas: Shape[] = [];
  for (const { shape } of found)
    if (shape.size > 1 && !areas.some((s) => JSON.stringify(s) === JSON.stringify(shape))) areas.push(shape);
  return { areas, unread: !found.length && /\b(Cone|Cube|Sphere|Cylinder|Emanation|Line)\b/.test(text) };
}

/** "120 feet" is 120, "Touch" is 5, "Self" is 0, "1 mile" is 5280. Anything else can't be read. */
export function readRange(text: string): number | null {
  if (/^self/i.test(text)) return 0;
  if (/^touch/i.test(text)) return 5;
  const [, n, unit] = /^([\d,]+) (feet|foot|ft|miles?)/i.exec(text) ?? [];
  return n ? Number(n.replace(',', '')) * (/^mile/i.test(unit!) ? 5280 : 1) : null;
}

/** One entry for each area, or one without when there is none. */
function withAreas(base: Ability, text: string): Ability[] {
  const { areas, unread } = readAreas(text);
  if (!areas.length) return [unread ? { ...base, unread } : base];
  return areas.map((area, i) => ({ ...base, id: i ? `${base.id} ${i}` : base.id, area }));
}

interface SheetAttack {
  n: string;
  rg?: string;
  p?: string;
}
const SPELLS = new Map(srdSpells.map((s) => [s.name, s]));

export function characterAbilities(saved: Character): Ability[] {
  const s = sheetOf(structuredClone(saved));
  const form = s.form as { at: SheetAttack[] } | null;
  const known = [...((s.known as Map<string, unknown> | undefined)?.keys() ?? [])];
  const out: Ability[] = [];
  for (const a of (form?.at ?? s.at) as unknown as SheetAttack[]) {
    if (known.includes(a.n)) continue; // attack spells are listed with the spells
    const base = { id: `attack ${a.n}`, name: a.n, group: 'Attacks' as const };
    const thrown = /^(\d+)\/(\d+)/.exec(a.rg ?? '');
    if (thrown) out.push({ ...base, range: Number(thrown[1]), long: Number(thrown[2]) });
    else if (!a.rg || a.rg === 'melee') out.push({ ...base, range: /\bReach\b/.test(a.p ?? '') ? 10 : 5 });
    else out.push({ ...base, range: readRange(a.rg) });
  }
  for (const n of known.sort()) {
    const spell = SPELLS.get(n);
    // A spell from another book has no rules text here, so there is nothing to read a size from.
    if (!spell) continue;
    const base = { id: `spell ${n}`, name: n, group: 'Spells' as const, range: readRange(spell.range) };
    out.push(...withAreas(base, spellRulesData[n]?.[0] ?? '').filter((a) => a.range || a.area || a.unread));
  }
  const features = [
    ...((s.S as { tr?: { n: string; d: string; l?: number }[] } | null)?.tr ?? [])
      .filter((t) => (t.l ?? 1) <= s.L)
      .map((t) => [t.n, t.d] as const),
    ...((s.fe as [number, string, string][] | undefined) ?? []).map((f) => [f[1], f[2]] as const),
  ];
  for (const [n, text] of features)
    out.push(
      ...withAreas({ id: `feature ${n}`, name: n, group: 'Features', range: 0 }, text).filter((a) => a.area),
    );
  return out;
}

export function monsterAbilities(m: Monster): Ability[] {
  const out: Ability[] = [];
  const add = (a: MonsterAction, i: number) => {
    const base = { id: `${i} ${a.name}`, name: a.name, group: 'Actions' as const };
    if (a.attack?.reach) out.push({ ...base, range: a.attack.reach });
    if (a.attack?.range)
      out.push({
        ...base,
        id: `${base.id} far`,
        name: a.attack.reach ? `${a.name} (ranged)` : a.name,
        range: a.attack.range,
        ...(() => {
          const long = new RegExp(`range ${a.attack.range}/(\\d+)`, 'i').exec(a.text)?.[1];
          return long ? { long: Number(long) } : {};
        })(),
      });
    // A Gelatinous Cube is not an area.
    const text = m.name.split(' ').reduce((t, word) => t.replaceAll(word, ''), a.text);
    const { areas, unread } = readAreas(text);
    if (!areas.length && !unread) return;
    const burst = areas.some((s) => s.kind === 'sphere' || s.kind === 'cylinder' || s.kind === 'cube');
    const within = /within (\d+) feet/.exec(text)?.[1];
    out.push(
      ...withAreas(
        { ...base, id: `${base.id} area`, range: burst ? (within ? Number(within) : null) : 0 },
        text,
      ),
    );
  };
  [...m.actions, ...m.bonusActions, ...m.reactions, ...m.legendary, ...m.traits].forEach(add);
  return out;
}

/** Whether the area appears at a chosen point rather than spreading from the creature. */
export const atPoint = (a: Ability): boolean =>
  !!a.area &&
  (a.area.kind === 'sphere' || a.area.kind === 'cylinder' || (a.area.kind === 'cube' && a.range !== 0));
