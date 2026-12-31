// The typed way into the rules engine, and the reader for saved characters of any age.
import * as engine from './engine/index.js';
import { findItem } from './effects.ts';
import { readHomebrew } from './homebrew.ts';
import { readItem } from './item.ts';
import type { CarriedItem, Character, Homebrew, Sheet } from './types.ts';

export const CHARACTER_VERSION = 2;

const { AB, BG, CL, GEAR, SPE } = engine as unknown as {
  AB: (keyof Character['base'])[];
  BG: Record<string, unknown>;
  CL: Record<string, { n: string }>;
  GEAR: Record<string, unknown>;
  SPE: Record<string, unknown>;
};

export const newCharacter = () => ({ ...engine.blank(), v: CHARACTER_VERSION }) as unknown as Character;

/**
 * Work out the sheet. The engine also tidies choices that no longer apply, so `c` can change. `offered` is homebrew the
 * character could choose, besides what it already has inside.
 */
export const sheetOf = (c: Character, offered: Homebrew[] = []) =>
  engine.derive(c, offered as never) as unknown as Sheet;

export const isCharacter = (x: unknown): boolean =>
  !!x && typeof x === 'object' && Object.hasOwn(CL, String((x as Character).cls));

/**
 * Bring any saved or imported object into the current format. Files from Character forge (version 1) kept magic items
 * as names only: they become carried items that are switched off, because their bonus may already be in "Other AC".
 */
export function readCharacter(input: unknown): Character {
  const obj = (x: unknown): Record<string, any> =>
    x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, any>) : {};
  const arr = (x: unknown): any[] => (Array.isArray(x) ? x : []);
  const int = (x: unknown, lo: number, hi: number, or = lo) =>
    Math.min(hi, Math.max(lo, Math.floor(Number(x)) || or));
  const r: Record<string, any> = { ...engine.blank(), ...structuredClone(obj(input)) };

  if (!Object.hasOwn(CL, r.cls)) r.cls = 'fighter';
  if (!Object.hasOwn(CL, r.c2)) r.c2 = '';
  r.lvl = int(r.lvl, 1, 20);
  r.l2 = int(r.l2, 1, 19);
  if (r.sp !== 'Custom' && !Object.hasOwn(SPE, r.sp)) r.sp = '';
  if (!Object.hasOwn(BG, r.bg)) r.bg = '';
  for (const k of ['base', 'adv', 'p', 'det', 'cs', 'cb', 'used']) r[k] = obj(r[k]);
  for (const a of AB) r.base[a] = int(r.base[a], 0, 20);
  for (const k in r.p) r.p[k] = arr(r.p[k]).map(String);
  for (const k in r.adv) r.adv[k] = { f: '', a: '', b: '', ...obj(r.adv[k]) };
  r.items = arr(r.items)
    .filter((i) => i && Object.hasOwn(GEAR, i.n))
    .map((i) => ({ n: i.n, q: int(i.q, 1, 999), b: int(i.b, 0, 3), free: i.free ? 1 : 0 }));
  r.cx = arr(r.cx).filter((x) => x && typeof x === 'object');
  r.used = Object.fromEntries(Object.entries(r.used).map(([k, n]) => [k, int(n, 0, 9999)]));
  for (const k of ['gp', 'acx', 'tmp', 'shield', 'pk', 'bpk']) r[k] = +r[k] || 0;
  r.pool = Array.isArray(r.pool) && r.pool.length === 6 ? r.pool.map(Number) : undefined;
  r.hp = r.hp == null ? null : +r.hp || 0;
  r.id = /^[a-z0-9]{6,40}$/.test(r.id) ? r.id : engine.uid();
  r.form = String(r.form || '');
  r.t = +r.t || Date.now();
  delete r.rolls;

  const carried = arr(r.carried)
    .map(readCarried)
    .filter((x) => x !== null);
  for (const name of arr(r.magic)) carried.push(fromName(String(name)));
  r.carried = carried;
  const brew = arr(r.brew)
    .slice(0, 200)
    .map(readHomebrew)
    .filter((x) => x !== null);
  if (brew.length) r.brew = brew;
  else delete r.brew;
  delete r.magic;
  r.v = CHARACTER_VERSION;
  return r as unknown as Character;
}

function readCarried(x: any): CarriedItem | null {
  if (!x || typeof x !== 'object') return null;
  const item = x.item ? readItem(x.item) : undefined;
  return {
    id: item?.id ?? String(x.id ?? ''),
    worn: !!x.worn,
    attuned: !!x.attuned,
    ...(typeof x.base === 'string' ? { base: x.base } : {}),
    ...(item ? { item } : {}),
  };
}

function fromName(name: string): CarriedItem {
  const id =
    'srd-' +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  if (findItem(id)) return { id, worn: false, attuned: false };
  // An item from another book, or a family such as "Ioun Stone": keep the name so nothing is lost.
  const item = readItem({ name });
  return { id: item.id, worn: false, attuned: false, item };
}
