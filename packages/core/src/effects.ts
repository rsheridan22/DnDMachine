// Turns the magic items a character carries into numbers. The rules engine asks this module; nothing else adds effects.
import { srdItems } from '@dnd/content';
import { GEAR } from './engine/tables.js';
import type {
  Ability,
  Amount,
  BonusTarget,
  CarriedItem,
  Effect,
  Feature,
  Item,
  MagicSummary,
  When,
} from './types.ts';

const byId = new Map(srdItems.map((i) => [i.id, i]));
export const findItem = (id: string): Item | undefined => byId.get(id);
export const itemOf = (x: CarriedItem): Item | undefined => x.item ?? byId.get(x.id);

/** "Weapon +1" used as a longsword reads "Longsword +1"; "Flame Tongue" reads "Flame Tongue (Longsword)". */
export function itemName(item: Item, base?: string): string {
  if (!base || item.bases.length < 2) return item.name;
  const plain = /^(?:Weapon|Armor) (\+\d)$/.exec(item.name);
  return plain ? `${base} ${plain[1]}` : `${item.name} (${base})`;
}

const FULL: Record<string, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
const TO: Record<string, string> = {
  ac: 'AC',
  saves: 'all saving throws',
  checks: 'ability checks',
  initiative: 'initiative',
  hp: 'maximum HP',
  speed: 'speed',
  spellAttack: 'spell attacks',
  spellDc: 'spell save DC',
  attack: 'attack rolls',
  damage: 'damage rolls',
  pb: 'proficiency bonus',
};
const WHEN: Record<When, string> = {
  unarmored: ' while you wear no armour',
  'no-shield': ' while you use no shield',
  'unarmored-no-shield': ' while you wear no armour and use no shield',
};
const WEAPONS = Object.values(GEAR as Record<string, { n: string; c: string; r?: number }>).filter(
  (g) => g.c === 'Weapon',
);
const GROUPS: [string, string[]][] = [
  ['any weapon', WEAPONS.map((g) => g.n)],
  ['any melee weapon', WEAPONS.filter((g) => !g.r).map((g) => g.n)],
  ['any ranged weapon', WEAPONS.filter((g) => g.r).map((g) => g.n)],
];
const weaponsInWords = (names: string[]) =>
  GROUPS.find(([, all]) => all.length === new Set(names).size && all.every((n) => names.includes(n)))?.[0] ??
  names.join(' or ').toLowerCase();
const signed = (n: number) => (n < 0 ? '−' : '+') + Math.abs(n);

export const amountInWords = (v: Amount): string =>
  v === 'level'
    ? '+1 for each level'
    : v === 'pb'
      ? '+your proficiency bonus'
      : typeof v === 'string'
        ? `+your ${FULL[v]} modifier (at least +1)`
        : signed(v);
function trainingInWords(x: string): string {
  const [what, ...rest] = x.split(':');
  const name = rest.join(':');
  if (what === 'save') return `${FULL[name]} saves`;
  if (what === 'armor') return name === 'shield' ? 'shields' : `${name} armour`;
  if (what === 'weapon') return name === 'all' ? 'simple and martial weapons' : 'simple weapons';
  return name;
}

/** One effect in words, for the sheet and the item editor. */
export function describeEffect(e: Effect): string {
  switch (e.kind) {
    case 'bonus': {
      const to = e.to.startsWith('save:')
        ? `${FULL[e.to.slice(5)]} saves`
        : e.to.startsWith('skill:')
          ? e.to.slice(6)
          : TO[e.to];
      return `${amountInWords(e.value)} to ${to}${e.weapons ? ` with ${weaponsInWords(e.weapons)}` : ''}${e.when ? WHEN[e.when] : ''}`;
    }
    case 'scoreAtLeast':
      return `${FULL[e.ability]} becomes ${e.value}, unless yours is higher`;
    case 'scoreBonus':
      return `${signed(e.value)} ${FULL[e.ability]}, up to ${e.max}`;
    case 'resist':
      return `Resistance to ${e.damage.toLowerCase()} damage`;
    case 'immune':
      return `Immunity to ${e.damage.toLowerCase()} damage`;
    case 'vulnerable':
      return `Vulnerability to ${e.damage.toLowerCase()} damage`;
    case 'speed':
      return `${e.mode[0]!.toUpperCase()}${e.mode.slice(1)} speed ${e.feet === 'walk' ? 'equal to your speed' : `${e.feet} ft.`}`;
    case 'speedAtLeast':
      return `Speed at least ${e.feet} ft.`;
    case 'darkvision':
      return `Darkvision ${e.feet} ft.${e.extend ? `, or ${e.extend} ft. more than you have` : ''}`;
    case 'advantage':
      return `Advantage on ${e.on}`;
    case 'extraDamage':
      return `Extra ${e.dice} ${e.damage === 'weapon' ? 'damage' : `${e.damage.toLowerCase()} damage`}${e.when ? ` ${e.when}` : ''}`;
    case 'acBase':
      return `AC ${e.value} + Dexterity while you wear no armour`;
    case 'weapon':
      return [e.damage && `Deals ${e.damage.toLowerCase()} damage`, e.finesse && 'has Finesse']
        .filter(Boolean)
        .join(' and ');
    case 'proficiency':
      return e.in.startsWith('lang:')
        ? `You know ${trainingInWords(e.in)}`
        : `${e.expertise ? 'Expertise' : 'Proficiency'} ${/^(armor|weapon)/.test(e.in) ? 'with' : 'in'} ${trainingInWords(e.in)}`;
    case 'charges':
      return `${e.max} charges${e.back === 'never' ? ', which do not come back' : `, regains ${e.back}`}`;
    case 'spell':
      return `Cast ${e.spell}${e.cost ? ` (${e.cost})` : ''}`;
    case 'text':
      return e.text;
  }
}

export interface ActiveItem {
  /** Its place in `carried`. */
  at: number;
  item: Item;
  entry: CarriedItem;
  name: string;
  base?: string;
  /** False when attunement is missing: a weapon or armour still works as an ordinary one. */
  live: boolean;
}

/** A homebrew feature the character has. */
export interface ActiveFeature {
  name: string;
  /** The subclass or feat it comes from. */
  source: string;
  feature: Feature;
  /** Casting ability for spells it gives. */
  cast?: Ability;
  /** The name its uses are counted under. */
  uses?: string;
}

export class ActiveEffects {
  features: ActiveFeature[] = [];
  /** The engine fills these in as soon as it knows them. */
  pb = 0;
  mods: Partial<Record<Ability, number>> = {};
  items: ActiveItem[] = [];
  idle: MagicSummary['idle'] = [];
  attuned = 0;
  /** What is worn. The engine sets it once it has chosen the armour, before it asks for any bonus that can have a `when`. */
  now = { armor: false, shield: false };

  constructor(
    carried: CarriedItem[],
    private level: number,
    public attuneMax: number,
  ) {
    const seen = new Set<string>();
    for (const [at, entry] of carried.entries()) {
      const item = itemOf(entry);
      if (!item) {
        this.idle.push({ name: entry.id, why: 'This item is not in this version of the app', at });
        continue;
      }
      const base = item.bases.includes(entry.base ?? '') ? entry.base : item.bases[0];
      const name = itemName(item, base);
      const needs = item.attunement && !entry.attuned;
      if (item.attunement && entry.attuned) this.attuned++;
      const why = !entry.worn
        ? 'Not in use'
        : needs
          ? 'You are not attuned to it'
          : item.attunement && this.attuned > attuneMax
            ? `You can be attuned to only ${attuneMax} items`
            : // Two of the same item don't add up, apart from weapons, which only change their own attacks.
              item.type !== 'Weapon' && seen.has(item.name)
              ? 'You already use one, and they do not add up'
              : '';
      if (why) this.idle.push({ name, why, at });
      else seen.add(item.name);
      if (entry.worn || base) this.items.push({ at, item, entry, name, base, live: !why });
    }
  }

  get any(): boolean {
    return this.items.some((x) => x.live);
  }
  /** Effects that apply to the character. */
  *all(): Generator<{ e: Effect; from: ActiveItem | ActiveFeature }> {
    for (const from of this.items) if (from.live) for (const e of from.item.effects) yield { e, from };
    for (const from of this.features) for (const e of from.feature.effects) yield { e, from };
  }
  of<K extends Effect['kind']>(kind: K): (Effect & { kind: K })[] {
    return [...this.all()].filter((x) => x.e.kind === kind).map((x) => x.e as Effect & { kind: K });
  }
  worth = (v: Amount): number =>
    typeof v === 'number'
      ? v
      : v === 'level'
        ? this.level
        : v === 'pb'
          ? this.pb
          : Math.max(1, this.mods[v] ?? 0);
  /** "magic items", "features" or both, for the note on where a bonus comes from. */
  source(to: BonusTarget): string {
    const from = [...this.all()].filter(({ e }) => e.kind === 'bonus' && e.to === to).map((x) => x.from);
    return [from.some((x) => 'item' in x) && 'magic items', from.some((x) => 'feature' in x) && 'features']
      .filter(Boolean)
      .join(' and ');
  }

  /** The total bonus to one thing. Attack and damage bonuses of a weapon itself are left out: see `weapon`. */
  sum(to: BonusTarget): number {
    const { now } = this;
    let n = 0;
    for (const e of this.of('bonus')) {
      if (e.to !== to || e.weapons) continue;
      if (now.armor && e.when?.startsWith('unarmored')) continue;
      if (now.shield && e.when?.endsWith('no-shield')) continue;
      n += this.worth(e.value);
    }
    return n;
  }
  /**
   * Attack or damage bonus for one weapon: its own, plus items such as Bracers of Archery that name it, plus items that
   * are no weapon themselves and name none, which help every attack.
   */
  weapon(to: 'attack' | 'damage', base: string, own?: ActiveItem): number {
    let n = 0;
    for (const { e, from } of this.all()) {
      if (e.kind !== 'bonus' || e.to !== to) continue;
      if (e.weapons ? e.weapons.includes(base) : from === own || !('base' in from && from.base))
        n += this.worth(e.value);
    }
    return n;
  }
  score(ability: string, value: number): number {
    for (const e of this.of('scoreBonus'))
      if (e.ability === ability && value < e.max) value = Math.min(e.max, value + e.value);
    for (const e of this.of('scoreAtLeast')) if (e.ability === ability) value = Math.max(value, e.value);
    return value;
  }
  summary(walk: number): MagicSummary {
    const speeds: Record<string, number> = {};
    for (const e of this.of('speed'))
      speeds[e.mode] = Math.max(speeds[e.mode] ?? 0, e.feet === 'walk' ? walk : e.feet);
    return {
      active: this.items
        .filter((x) => x.live)
        .map((x) => ({ name: x.name, effects: x.item.effects.map(describeEffect) })),
      features: this.features
        .filter((x) => x.feature.effects.length)
        .map((x) => ({ name: x.name, effects: x.feature.effects.map(describeEffect) })),
      idle: this.idle,
      advantage: [...this.all()].flatMap(({ e, from }) =>
        e.kind === 'advantage' ? [{ on: e.on, from: from.name }] : [],
      ),
      immune: [...new Set(this.of('immune').map((e) => e.damage))],
      vulnerable: [...new Set(this.of('vulnerable').map((e) => e.damage))],
      speeds,
      attuned: this.attuned,
      attuneMax: this.attuneMax,
    };
  }
}
