// Reads homebrew subclasses, feats and spells. Like items they come from other people, so nothing in them is trusted.
import * as engine from './engine/tables.js';
import { readEffect } from './item.ts';
import {
  ABILITIES,
  type Ability,
  type Amount,
  type Feature,
  type Homebrew,
  type HomeFeat,
  type HomeSpell,
  type HomeSubclass,
} from './types.ts';

const { CL, FT, SPELL } = engine as unknown as {
  CL: Record<string, { n: string; subs?: string[] }>;
  FT: Record<string, unknown>;
  SPELL: Record<string, unknown>;
};
export const SCHOOLS = [
  'Abjuration',
  'Conjuration',
  'Divination',
  'Enchantment',
  'Evocation',
  'Illusion',
  'Necromancy',
  'Transmutation',
];
type Loose = Record<string, any>;
const obj = (x: unknown): Loose => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Loose) : {});
const list = (x: unknown, max: number): any[] => (Array.isArray(x) ? x.slice(0, max) : []);
const text = (x: unknown, max: number) =>
  typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, max) : '';
const int = (x: unknown, lo: number, hi: number, or: number) =>
  Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.trunc(x as number))) : or;
/** Names are also keys on the sheet, where "|" separates and " charges" marks a magic item's charges. */
const named = (x: unknown, or: string) =>
  text(x, 80)
    .replaceAll('|', '/')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/ charges$/, ' Charges') || or;
const amount = (x: unknown): Amount =>
  x === 'level' || x === 'pb' || ABILITIES.includes(x as Ability) ? (x as Amount) : int(x, 1, 99, 1);

/** True when the free rules already use this name, so the sheet could not tell the two apart. */
export const nameTaken = (type: Homebrew['type'], name: string, cls = ''): boolean =>
  type === 'feat'
    ? Object.hasOwn(FT, name)
    : type === 'spell'
      ? Object.hasOwn(SPELL, name)
      : !!CL[cls]?.subs?.includes(name) || name === 'My subclass';

/** The line for lists: the one written for it, or the first sentence of the rules. */
export const spellLine = (s: HomeSpell): string =>
  s.summary ||
  s.text
    .replaceAll('*', '')
    .split(/(?<=\.)\s/)[0]!
    .slice(0, 200)
    .replace(/\.$/, '');

function readFeature(input: unknown, or: string): Feature {
  const x = obj(input);
  const uses = obj(x.uses);
  const of = named(obj(x.cost).of, '');
  return {
    name: named(x.name, or),
    level: int(x.level, 1, 20, 1),
    text: text(x.text, 8000),
    ...(['act', 'hit', 'bonus', 'free', 'react'].includes(x.slot) ? { slot: x.slot } : {}),
    ...(x.uses ? { uses: { n: amount(uses.n), back: uses.back === 'short' ? 'short' : 'long' } } : {}),
    ...(of && !x.uses ? { cost: { of, n: int(x.cost.n, 1, 20, 1) } } : {}),
    effects: list(x.effects, 40)
      .map(readEffect)
      .filter((e) => e !== null),
  };
}

export function readHomebrew(input: unknown): Homebrew | null {
  const x = obj(input);
  if (!['subclass', 'feat', 'spell'].includes(x.type)) return null;
  const type = x.type as Homebrew['type'];
  if (type === 'subclass' && !Object.hasOwn(CL, x.cls)) return null;
  let name = named(x.name, `Unnamed ${type}`);
  if (nameTaken(type, name, x.cls)) name = `${name.slice(0, 69)} (homebrew)`;
  const base = {
    id: /^hb-[a-z0-9-]{3,80}$/.test(x.id)
      ? (x.id as string)
      : `hb-${`${type}-${name}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60)}`,
    v: 1,
    name,
    source: 'homebrew' as const,
  };
  const cast = ABILITIES.includes(x.cast) ? { cast: x.cast as Ability } : {};
  if (type === 'subclass')
    return {
      ...base,
      type,
      cls: x.cls,
      text: text(x.text, 20000),
      features: list(x.features, 60)
        .map((f) => readFeature(f, 'Feature'))
        .map((f) => ({ ...f, level: Math.max(3, f.level) }))
        .sort((a, b) => a.level - b.level),
      spells: list(x.spells, 60)
        .map((s) => ({ level: int(s?.level, 3, 20, 3), spell: named(s?.spell, '') }))
        .filter((s) => s.spell)
        .sort((a, b) => a.level - b.level),
      ...cast,
    } satisfies HomeSubclass;
  if (type === 'feat') {
    const category = ['o', 'g', 'f', 'b'].includes(x.category) ? x.category : 'g';
    return {
      ...base,
      type,
      category,
      text: text(x.text, 20000),
      abilities: /[gb]/.test(category) ? ABILITIES.filter((a) => list(x.abilities, 6).includes(a)) : [],
      features: list(x.features, 30).map((f) => readFeature(f, name)),
      ...cast,
    } satisfies HomeFeat;
  }
  return {
    ...base,
    type: 'spell',
    level: int(x.level, 0, 9, 0),
    school: SCHOOLS.includes(x.school) ? x.school : 'Evocation',
    classes: Object.keys(CL).filter((k) => list(x.classes, 30).includes(k)),
    time: text(x.time, 60) || 'Action',
    range: text(x.range, 60) || 'Self',
    components: /^V?S?M?$/.test(x.components) ? x.components : 'VS',
    duration: text(x.duration, 60) || 'Instantaneous',
    concentration: !!x.concentration,
    ritual: !!x.ritual,
    damage: /^\d{1,2}d\d{1,3} [A-Z][a-z]+$/.test(x.damage) ? x.damage : '',
    save: ABILITIES.includes(String(x.save).toLowerCase() as Ability) ? String(x.save).toUpperCase() : '',
    attack: ['Melee attack', 'Ranged attack'].includes(x.attack) ? x.attack : '',
    summary: text(x.summary, 200).trim(),
    text: text(x.text, 20000),
    higher: text(x.higher, 2000),
    materials: text(x.materials, 300),
  } satisfies HomeSpell;
}
