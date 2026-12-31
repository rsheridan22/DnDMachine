// Which ordinary weapons and armour a magic item can be, and quick ways to choose many at once.
import { GEAR } from '@dnd/core/engine';
import type { Character, Item } from '@dnd/core';

interface Gear {
  n: string;
  c: string;
  /** Weapons: martial, ranged, properties. */
  m?: number;
  r?: number;
  p?: string[];
  /** Armour: light, medium, heavy or shield. */
  a?: string;
}
const gear = Object.values(GEAR as unknown as Record<string, Gear>);
const names = (test: (g: Gear) => boolean) => gear.filter(test).map((g) => g.n);

export const WEAPONS = names((g) => g.c === 'Weapon');
export const ARMOUR = names((g) => g.c === 'Armor' && g.a !== 'shield');
const FORGED = new Set(names((g) => g.c === 'Weapon' || g.c === 'Armor'));

export interface Quick {
  label: string;
  names: string[];
}
const weapon = (label: string, test: (g: Gear) => boolean): Quick => ({
  label,
  names: names((g) => g.c === 'Weapon' && test(g)),
});
const armour = (label: string, kind: string): Quick => ({ label, names: names((g) => g.a === kind) });
export const QUICK_WEAPONS: Quick[] = [
  { label: 'Any weapon', names: WEAPONS },
  weapon('Any melee weapon', (g) => !g.r),
  weapon('Any ranged weapon', (g) => !!g.r),
  weapon('Any simple weapon', (g) => !g.m),
  weapon('Any martial weapon', (g) => !!g.m),
  weapon('Any sword', (g) => /sword|Rapier|Scimitar/.test(g.n)),
  weapon('Any axe', (g) => /axe/i.test(g.n)),
  weapon('Any bow or crossbow', (g) => /bow$/i.test(g.n)),
];
export const QUICK_ARMOUR: Quick[] = [
  { label: 'Any armour', names: ARMOUR },
  armour('Any light armour', 'light'),
  armour('Any medium armour', 'medium'),
  armour('Any heavy armour', 'heavy'),
];

/** The ordinary items a type can be. Shields can only be shields, so there is nothing to choose. */
export function basesFor(type: Item['type']): { all: string[]; quick: Quick[]; needed: boolean } {
  if (type === 'Weapon') return { all: WEAPONS, quick: QUICK_WEAPONS, needed: true };
  if (type === 'Armor') return { all: ARMOUR, quick: QUICK_ARMOUR, needed: true };
  if (type === 'Staff' || type === 'Rod') return { all: WEAPONS, quick: [], needed: false };
  return { all: [], quick: [], needed: false };
}
/** Keep only the bases that fit the type. A shield is always one. */
export function fitBases(type: Item['type'], bases: string[]): string[] {
  if (type === 'Shield') return ['Shield'];
  const { all } = basesFor(type);
  return all.filter((b) => bases.includes(b));
}

/**
 * Leave out ordinary items the rules don't know. Core keeps them, and working out a sheet with one stops with an error,
 * so a file from someone else could otherwise break the page.
 */
export const safeItem = (item: Item): Item => ({ ...item, bases: item.bases.filter((b) => FORGED.has(b)) });
export function safeCharacter(c: Character): Character {
  for (const x of c.carried) if (x.item) x.item = safeItem(x.item);
  return c;
}

/** "Any melee weapon" instead of thirty names. */
export function basesInWords(bases: string[]): string {
  const same = [...QUICK_WEAPONS, ...QUICK_ARMOUR].find(
    (q) => q.names.length === bases.length && q.names.every((n) => bases.includes(n)),
  );
  if (same) return same.label;
  return bases.length > 8 ? `${bases.slice(0, 8).join(', ')} and ${bases.length - 8} more` : bases.join(', ');
}
