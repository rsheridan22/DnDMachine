// A rough power check: finds items in the free rules that do at least as much, and says how rare they are.
// It only repeats what the item data says, and it never stops anyone from saving.
import { srdItems } from '@dnd/content';
import { describeEffect, type Effect, type Item, type Rarity } from '@dnd/core';

const RANK: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact'];
const rank = (r: Rarity) => RANK.indexOf(r);
const ONE_USE = ['Potion', 'Scroll', 'Ammunition'];

export interface Finding {
  /** high: stronger than its rarity suggests. low: the free rules have it at a lower rarity. ok: about right. */
  level: 'high' | 'ok' | 'low' | 'info';
  text: string;
}

const average = (dice: string) => {
  const [n, sides] = dice.split('d').map(Number);
  return (n! * (sides! + 1)) / 2;
};
type Of<K extends Effect['kind']> = Effect & { kind: K };
type Group = 'weapon' | 'armour' | 'shield' | 'other';
const group = (i: Item): Group =>
  i.type === 'Armor'
    ? 'armour'
    : i.type === 'Shield'
      ? 'shield'
      : i.type === 'Weapon' || i.bases.length
        ? 'weapon'
        : 'other';

/** Does one effect from the free rules do at least as much as this one? */
function covers(srd: Effect, mine: Effect): boolean {
  if (srd.kind !== mine.kind) return false;
  switch (mine.kind) {
    case 'bonus': {
      const s = srd as Of<'bonus'>;
      if (s.to !== mine.to || !!s.weapons !== !!mine.weapons) return false;
      if (s.weapons && mine.weapons!.some((w) => !s.weapons!.includes(w))) return false;
      if (s.when && s.when !== mine.when) return false;
      if (typeof s.value !== typeof mine.value) return false;
      return typeof s.value !== 'number' ? s.value === mine.value : s.value >= (mine.value as number);
    }
    case 'scoreAtLeast': {
      const s = srd as Of<'scoreAtLeast'>;
      return s.ability === mine.ability && s.value >= mine.value;
    }
    case 'scoreBonus': {
      const s = srd as Of<'scoreBonus'>;
      return s.ability === mine.ability && s.value >= mine.value && s.max >= mine.max;
    }
    case 'resist':
    case 'immune':
      return (srd as Of<'resist'>).damage.toLowerCase() === mine.damage.toLowerCase();
    case 'speed': {
      const s = srd as Of<'speed'>;
      return (
        s.mode === mine.mode &&
        (s.feet === mine.feet ||
          (typeof s.feet === 'number' && typeof mine.feet === 'number' && s.feet >= mine.feet))
      );
    }
    case 'speedAtLeast':
      return (srd as Of<'speedAtLeast'>).feet >= mine.feet;
    case 'darkvision':
      return (srd as Of<'darkvision'>).feet >= mine.feet;
    case 'advantage':
      return (srd as Of<'advantage'>).on.toLowerCase() === mine.on.trim().toLowerCase();
    case 'extraDamage': {
      const s = srd as Of<'extraDamage'>;
      return average(s.dice) >= average(mine.dice) && (!s.when || !!mine.when);
    }
    case 'acBase':
      return (srd as Of<'acBase'>).value >= mine.value;
    case 'spell':
      return (srd as Of<'spell'>).spell.toLowerCase() === mine.spell.toLowerCase();
    default:
      return false;
  }
}

/** The number to compare, for the few effects where the item data has every step and "nothing goes higher" is safe to say. */
function size(e: Effect, where: Group): number | null {
  if (e.kind === 'scoreAtLeast') return e.value;
  if (e.kind !== 'bonus' || typeof e.value !== 'number' || e.weapons || e.when) return null;
  if (e.to === 'attack' || e.to === 'damage') return where === 'weapon' ? e.value : null;
  if (e.to === 'ac') return where === 'armour' || where === 'shield' ? e.value : null;
  return null;
}
const sameThing = (a: Effect, b: Effect) =>
  a.kind === b.kind &&
  (a.kind === 'bonus'
    ? a.to === (b as Of<'bonus'>).to
    : a.kind === 'scoreAtLeast' && a.ability === (b as Of<'scoreAtLeast'>).ability);

const isGood = (e: Effect) =>
  e.kind !== 'text' &&
  e.kind !== 'charges' &&
  e.kind !== 'vulnerable' &&
  e.kind !== 'weapon' &&
  !((e.kind === 'bonus' || e.kind === 'scoreBonus') && typeof e.value === 'number' && e.value <= 0);

/** Does this item do nothing else? Then its rarity is the price of this one effect. */
const onlyThis = (i: Item, mine: Effect) =>
  i.effects.every(
    (x) =>
      x.kind === 'charges' ||
      covers(x, mine) ||
      (mine.kind === 'bonus' && mine.to === 'attack' && x.kind === 'bonus' && x.to === 'damage'),
  );

const and = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const a = (r: string) => (/^[AU]/.test(r) ? 'an' : 'a');
const place: Record<Group, string> = {
  weapon: 'weapon',
  armour: 'armour',
  shield: 'shield',
  other: 'item',
};

export function powerCheck(item: Item): Finding[] {
  const where = group(item);
  const oneUse = ONE_USE.includes(item.type);
  // Attack and damage bonuses, and armour class, mean different things on a weapon, a suit of armour and a ring.
  const pool = (e: Effect) =>
    srdItems.filter(
      (i) =>
        rank(i.rarity) >= 0 &&
        ONE_USE.includes(i.type) === oneUse &&
        (e.kind === 'extraDamage' || (e.kind === 'bonus' && /^(ac|attack|damage)$/.test(e.to))
          ? group(i) === where
          : true),
    );
  const twins = (e: Effect) =>
    e.kind === 'bonus' &&
    e.to === 'damage' &&
    item.effects.some(
      (x) =>
        x.kind === 'bonus' &&
        x.to === 'attack' &&
        x.value === e.value &&
        String(x.weapons) === String(e.weapons),
    );
  const mine = rank(item.rarity);
  const out: Finding[] = [];
  const lowest: number[] = [];
  let unknown = 0;
  for (const e of item.effects) {
    if (!isGood(e) || twins(e)) continue;
    const isPlus =
      e.kind === 'bonus' && e.to === 'attack' && where === 'weapon' && typeof e.value === 'number';
    const what = isPlus ? `a +${e.value} weapon` : describeEffect(e);
    const What = what[0]!.toUpperCase() + what.slice(1);
    const all = pool(e);
    const matches = all.filter((i) => i.effects.some((x) => covers(x, e)));
    if (!matches.length) {
      const mySize = size(e, where);
      const steps = all.flatMap((i) =>
        i.effects.filter((x) => sameThing(x, e)).map((x) => ({ i, n: size(x, where) ?? 0 })),
      );
      const top = Math.max(0, ...steps.map((x) => x.n));
      if (mySize !== null && top && mySize > top) {
        const best = steps.filter((x) => x.n === top).sort((x, y) => rank(x.i.rarity) - rank(y.i.rarity))[0]!
          .i;
        const score = e.kind === 'scoreAtLeast';
        out.push({
          level: 'high',
          text: `${What}: no ${place[where]} in the free rules goes above ${score ? '' : '+'}${top}. ${best.name}, with ${score ? '' : '+'}${top}, is ${best.rarity}.`,
        });
      } else unknown++;
      continue;
    }
    const low = Math.min(...matches.map((i) => rank(i.rarity)));
    lowest.push(low);
    // The simplest items show most clearly what this one effect is worth.
    const examples = matches
      .filter((i) => rank(i.rarity) === low)
      .sort((x, y) => x.effects.length - y.effects.length || x.text.length - y.text.length);
    const plain = examples.filter((i) => onlyThis(i, e));
    const shown = (plain.length ? plain : examples).slice(0, 2).map((i) => i.name);
    const verb = shown.length > 1 ? 'are' : 'is';
    if (mine < 0) out.push({ level: 'info', text: `${What}: ${and(shown)} ${verb} ${RANK[low]}.` });
    else if (mine < low && !plain.length)
      out.push({
        level: 'info',
        text: `${What}: the lowest rarity for this in the free rules is ${RANK[low]} (${and(shown)}), but ${shown.length > 1 ? 'those do' : 'that does'} more besides. Yours is marked ${item.rarity}.`,
      });
    else if (mine < low)
      out.push({
        level: 'high',
        text: isPlus
          ? `A +${e.value} weapon is ${RANK[low]} in the free rules (${and(shown)}). Yours is marked ${item.rarity}.`
          : `${What}: the lowest rarity for this in the free rules is ${RANK[low]} (${and(shown)}). Yours is marked ${item.rarity}.`,
      });
    else
      out.push({
        level: 'ok',
        text: `${What}: ${and(shown)} ${verb} ${RANK[low]}${low === mine ? ' too' : ''}.`,
      });
    if (!item.attunement && matches.length > 1 && matches.every((i) => i.attunement))
      out.push({
        level: 'info',
        text: `${What}: ${matches.length === 2 ? 'both' : `all ${matches.length}`} items in the free rules with this need attunement. Yours does not.`,
      });
  }
  if (mine >= 0 && lowest.length && !unknown && !out.some((f) => f.level === 'high')) {
    const top = Math.max(...lowest);
    if (mine - top >= 2)
      out.push({
        level: 'low',
        text: `Taken one by one, everything here appears on ${lowest.length > 1 ? `${RANK[top]} items or lower` : `${a(RANK[top]!)} ${RANK[top]} item`}. Yours is marked ${item.rarity}, so it may be modest for its rarity.`,
      });
  }
  if (lowest.length > 2)
    out.push({
      level: 'info',
      text: `This looks at each effect alone. Your item has ${lowest.length} of them together, which makes it stronger.`,
    });
  return out;
}

/** Items of the same rarity and type from the free rules, to compare by eye. Simplest first. */
export function peers(item: Item, count = 4): Item[] {
  return srdItems
    .filter((i) => i.rarity === item.rarity && i.type === item.type && i.id !== item.id && i.effects.length)
    .sort((x, y) => x.effects.length - y.effects.length || (x.name < y.name ? -1 : 1))
    .slice(0, count);
}
