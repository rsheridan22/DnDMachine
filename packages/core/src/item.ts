// Reads homebrew magic items. Anything malformed is dropped, never trusted, because files come from other people.
import { describeEffect } from './effects.ts';
import { GEAR } from './engine/tables.js';
import { ABILITIES, type Effect, type Item, type Rarity } from './types.ts';

const TYPES: Item['type'][] = [
  'Armor',
  'Shield',
  'Weapon',
  'Ring',
  'Rod',
  'Staff',
  'Wand',
  'Potion',
  'Scroll',
  'Ammunition',
  'Wondrous',
];
const RARITIES: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies'];
const text = (x: unknown, max: number) => String(x ?? '').slice(0, max);
const num = (x: unknown, lo: number, hi: number) =>
  Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.trunc(x as number))) : null;
/** Ordinary weapons and armour: the only things a magic item can be. */
const FORGED = (n: string) =>
  Object.hasOwn(GEAR, n) && ['Weapon', 'Armor'].includes((GEAR as Record<string, { c: string }>)[n]!.c);
/** These are worked out before the armour is chosen, so a condition on armour can't be applied to them. */
const NO_WHEN = ['pb', 'spellAttack', 'spellDc', 'attack', 'damage'];
const DICE = /^\d{1,2}d\d{1,3}$/;
const TARGET =
  /^(ac|saves|save:(str|dex|con|int|wis|cha)|checks|skill:[A-Z][A-Za-z ]{2,20}|initiative|hp|speed|spellAttack|spellDc|pb|attack|damage)$/;

const TRAINING =
  /^(skill:[A-Z][A-Za-z ]{2,20}|save:(str|dex|con|int|wis|cha)|armor:(light|medium|heavy|shield)|weapon:(simple|all)|(tool|lang):[^|\n]{1,60})$/;

export function readEffect(x: any): Effect | null {
  if (!x || typeof x !== 'object') return null;
  const ability = ABILITIES.includes(x.ability) ? x.ability : null;
  switch (x.kind) {
    case 'bonus': {
      const value =
        x.value === 'level' || x.value === 'pb' || ABILITIES.includes(x.value)
          ? x.value
          : num(x.value, -100, 100);
      // The proficiency bonus is worked out first, so it can't depend on the others.
      if (!value || !TARGET.test(x.to) || (x.to === 'pb' && typeof value === 'string')) return null;
      const e: Effect = {
        kind: 'bonus',
        to: x.to,
        value,
        ...(['unarmored', 'no-shield', 'unarmored-no-shield'].includes(x.when) ? { when: x.when } : {}),
        ...(Array.isArray(x.weapons) ? { weapons: x.weapons.map((w: unknown) => text(w, 40)) } : {}),
      };
      // Say it in words rather than count it at the wrong time.
      return e.when && NO_WHEN.includes(e.to) ? { kind: 'text', text: describeEffect(e) } : e;
    }
    case 'scoreAtLeast': {
      const value = num(x.value, 1, 30);
      return ability && value ? { kind: 'scoreAtLeast', ability, value } : null;
    }
    case 'scoreBonus': {
      const value = num(x.value, -10, 10);
      return ability && value ? { kind: 'scoreBonus', ability, value, max: num(x.max, 1, 30) ?? 20 } : null;
    }
    case 'resist':
    case 'immune':
    case 'vulnerable':
      return x.damage ? { kind: x.kind, damage: text(x.damage, 40) } : null;
    case 'speed': {
      const feet = x.feet === 'walk' ? 'walk' : num(x.feet, 0, 1000);
      return feet !== null && ['fly', 'swim', 'climb', 'burrow'].includes(x.mode)
        ? { kind: 'speed', mode: x.mode, feet }
        : null;
    }
    case 'speedAtLeast': {
      const feet = num(x.feet, 0, 1000);
      return feet ? { kind: 'speedAtLeast', feet } : null;
    }
    case 'darkvision': {
      const feet = num(x.feet, 0, 1000);
      const extend = num(x.extend, 0, 1000);
      return feet ? { kind: 'darkvision', feet, ...(extend ? { extend } : {}) } : null;
    }
    case 'advantage':
      return x.on ? { kind: 'advantage', on: text(x.on, 200) } : null;
    case 'extraDamage':
      return DICE.test(x.dice) && x.damage
        ? {
            kind: 'extraDamage',
            dice: x.dice,
            damage: text(x.damage, 40) as 'weapon',
            ...(x.when ? { when: text(x.when, 200) } : {}),
          }
        : null;
    case 'acBase': {
      const value = num(x.value, 1, 30);
      return value ? { kind: 'acBase', value } : null;
    }
    case 'weapon':
      return {
        kind: 'weapon',
        ...(x.damage ? { damage: text(x.damage, 40) as 'Radiant' } : {}),
        ...(x.finesse ? { finesse: true } : {}),
      };
    case 'proficiency':
      return TRAINING.test(x.in)
        ? {
            kind: 'proficiency',
            in: x.in,
            ...(x.expertise && x.in.startsWith('skill:') ? { expertise: true } : {}),
          }
        : null;
    case 'charges': {
      const max = num(x.max, 1, 999);
      const back = text(x.back, 60);
      return max
        ? {
            kind: 'charges',
            max,
            back: /^(all|\d{1,2}(d\d{1,3})?( [+-] \d{1,2})?) at \w+$/.test(back) ? back : 'never',
          }
        : null;
    }
    case 'spell':
      return x.spell
        ? { kind: 'spell', spell: text(x.spell, 80), ...(x.cost ? { cost: text(x.cost, 120) } : {}) }
        : null;
    case 'text':
      return x.text ? { kind: 'text', text: text(x.text, 2000) } : null;
    default:
      return null;
  }
}

/** Read an item made by someone. It is always marked homebrew, so it can never replace an SRD item. */
export function readItem(input: unknown): Item {
  const x = (input && typeof input === 'object' ? input : {}) as Record<string, any>;
  const name = text(x.name, 120).trim() || 'Unnamed item';
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  return {
    id: /^hb-[a-z0-9-]{3,80}$/.test(x.id)
      ? x.id
      : `hb-${
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 60) || 'item'
        }`,
    v: 1,
    name,
    source: 'homebrew',
    type: TYPES.includes(x.type) ? x.type : 'Wondrous',
    rarity: RARITIES.includes(x.rarity) ? x.rarity : 'Varies',
    attunement: !!x.attunement,
    bases: list(x.bases)
      .map((b) => text(b, 60))
      .filter(FORGED)
      .slice(0, 60),
    text: text(x.text, 20000),
    effects: list(x.effects)
      .map(readEffect)
      .filter((e) => e !== null)
      .slice(0, 60),
  };
}
