// What homebrew changes on one character. Everything happens on copies.
import {
  newCharacter,
  sheetOf,
  type Attack,
  type Character,
  type HomeFeat,
  type HomeSubclass,
  type Sheet,
} from '@dnd/core';
import { fillRest } from '@dnd/core/engine';
import { attackText, numbersBetween, type Change } from '../items/preview.ts';

const examples = new Map<string, Character>();
/** A ready-made character of this class and level, always the same one while the page is open. */
export function example(cls: string, lvl: number): Character {
  const key = `${cls} ${lvl}`;
  if (!examples.has(key)) {
    const c = newCharacter();
    Object.assign(c, { cls, lvl, name: 'Example' });
    fillRest(c as never);
    examples.set(key, c);
  }
  return examples.get(key)!;
}
/** The place for a feat: the last improvement that isn't an epic boon. */
const placeFor = (s: Sheet): string | undefined =>
  (s.adv as string[]).filter((x) => !(s.epic as (x: string) => boolean)(x)).at(-1);
export const canTry = (c: Character, b: HomeSubclass | HomeFeat): boolean =>
  b.type === 'subclass'
    ? (c.cls === b.cls && c.lvl >= 3) || (c.c2 === b.cls && c.l2 >= 3)
    : !!placeFor(sheetOf(structuredClone(c)));

export function tryOn(character: Character, b: HomeSubclass | HomeFeat): Change[] {
  const without = structuredClone(character);
  without.brew = (without.brew ?? []).filter(
    (x) => x.type !== b.type || (x.id !== b.id && x.name !== b.name),
  );
  const with_ = structuredClone(without);
  if (b.type === 'subclass') {
    const own = without.cls === b.cls ? 'own' : 'own2';
    // "Another subclass" gives nothing by itself, so the comparison is with the bare class.
    without[own] = 'My subclass';
    with_[own] = b.name;
    with_.brew!.push(b);
  } else {
    const at = placeFor(sheetOf(structuredClone(without)))!;
    (without.adv as Record<string, unknown>)[at] = { f: '', a: '', b: '' };
    (with_.adv as Record<string, unknown>)[at] = { f: b.name, a: b.abilities[0] ?? '', b: '' };
    // Any kind of feat can be tried in that place.
    with_.brew!.push({ ...b, category: 'g' });
  }
  const before = sheetOf(without);
  const after = sheetOf(with_);
  const changes = numbersBetween(before, after);
  const old = [...before.at];
  for (const a of after.at) {
    const i = old.findIndex((x: Attack) => x.n === a.n);
    const was = i < 0 ? undefined : old.splice(i, 1)[0];
    if (!was || attackText(was) !== attackText(a))
      changes.push({
        what: `Attack: ${a.n}`,
        before: was ? attackText(was) : 'none',
        after: attackText(a),
        good: !was || (a.hit ?? 0) + a.b >= (was.hit ?? 0) + was.b,
      });
  }
  const more = (what: string, a: Iterable<string>, l: Iterable<string>) => {
    const had = new Set(a);
    const added = [...l].filter((x) => !had.has(x));
    if (added.length) changes.push({ what, before: 'none', after: added.join(', '), good: true });
  };
  const keys = (s: Sheet, k: string) => (s[k] as Map<string, unknown>).keys();
  const res = (s: Sheet) => (s.res as [string, unknown][]).map(([n, v]) => `${n} (${v})`);
  more('New skills', keys(before, 'skills'), keys(after, 'skills'));
  more('New tools', keys(before, 'tools'), keys(after, 'tools'));
  more('New armour training', before.arm as Set<string>, after.arm as Set<string>);
  more('New weapon training', [before.weText as string], [after.weText as string]);
  more('New languages', before.langs as string[], after.langs as string[]);
  more('Spells always ready', keys(before, 'known'), keys(after, 'known'));
  more('Uses to keep count of', res(before), res(after));
  return changes;
}
