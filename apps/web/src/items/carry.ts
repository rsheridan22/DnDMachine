// Items inside characters: handing one over, and noticing when the copy is older than the item in the designer.
import { findItem, itemName, type CarriedItem, type Character, type Item, type Sheet } from '@dnd/core';

/** What a character should carry: SRD items by id, the user's own with the item inside, so the file is complete. */
export function carry(c: Character, sheet: Sheet, item: Item, base?: string): CarriedItem {
  const kind =
    base && item.bases.includes(base)
      ? base
      : (item.bases.find((b) => c.items.some((i) => i.n === b)) ?? item.bases[0]);
  return {
    id: item.id,
    worn: true,
    attuned: item.attunement && sheet.magic.attuned < sheet.magic.attuneMax,
    ...(kind ? { base: kind } : {}),
    ...(findItem(item.id) ? {} : { item: structuredClone(item) }),
  };
}

const plain = (i: Item) =>
  JSON.stringify([i.name, i.type, i.rarity, i.attunement, i.bases, i.text, i.effects.map(sorted)]);
const sorted = (e: object) => Object.entries(e).sort(([a], [b]) => (a < b ? -1 : 1));
/** The same item, whatever its id. */
export const sameItem = (a: Item, b: Item): boolean => plain(a) === plain(b);

/** The newer version of a carried item, when the designer has one. */
export function newerOf(x: CarriedItem, own: Item[]): Item | undefined {
  const latest = x.item && own.find((i) => i.id === x.id);
  return latest && !sameItem(latest, x.item!) ? latest : undefined;
}

/** Put the newest version in place. It stays in use and attuned, and spent charges stay spent. */
export function updateCarried(c: Character, at: number, latest: Item): void {
  const x = c.carried[at];
  if (!x?.item) return;
  const charges = (item: Item, base?: string) => `${itemName(item, base ?? item.bases[0])} charges`;
  const before = charges(x.item, x.base);
  x.item = structuredClone(latest);
  if (!latest.bases.includes(x.base ?? '')) {
    if (latest.bases[0]) x.base = latest.bases[0];
    else delete x.base;
  }
  if (!latest.attunement) x.attuned = false;
  const after = charges(latest, x.base);
  if (after !== before && c.used[before]) {
    c.used[after] = c.used[before]!;
    delete c.used[before];
  }
}
