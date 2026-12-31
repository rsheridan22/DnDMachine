// What an item changes on one character. Everything happens on copies, so looking never saves anything.
import { ABILITIES, sheetOf, type Attack, type Character, type Item, type Sheet } from '@dnd/core';
import { ABN, SK } from '@dnd/core/engine';
import { attackNotes } from '../characters/items-panel.ts';
import { carry } from './carry.ts';

export interface Change {
  what: string;
  before: string;
  after: string;
  /** Better or worse for the character. Left out when it is neither. */
  good?: boolean;
}
export interface Preview {
  changes: Change[];
  /** Why the item does nothing now, for example too many attuned items. */
  idle: string;
  /** Warnings the sheet shows only with this item. */
  warnings: string[];
  /** Copies of this item already carried. They are left out of the comparison. */
  carried: number;
}

const names = ABN as unknown as Record<string, string>;
const signed = (n: number) => (n < 0 ? '−' : '+') + Math.abs(n);
const damage = (a: Attack) =>
  `${a.d ? a.d + (a.b ? signed(a.b) : '') : Math.max(0, a.b)} ${a.t.toLowerCase()}${attackNotes(a)}`;
const attack = (a: Attack) => `${a.hit === null ? a.dc : `${signed(a.hit)} to hit`}, ${damage(a)}`;

/** Every number on the sheet that differs, apart from attacks. */
export function numbersBetween(before: Sheet, after: Sheet): Change[] {
  const changes: Change[] = [];
  const number = (what: string, a: number, b: number, show: (n: number) => string = String) => {
    if (a !== b) changes.push({ what, before: show(a), after: show(b), good: b > a });
  };
  const list = (what: string, a: string[], b: string[], good: boolean) => {
    const added = b.filter((x) => !a.includes(x));
    if (added.length) changes.push({ what, before: a.join(', ') || 'none', after: b.join(', '), good });
  };
  /** Many numbers that all move together take one line. */
  const group = (all: string, rows: [string, number, number][]) => {
    const step = rows[0]![2] - rows[0]![1];
    if (step && rows.every(([, a, b]) => b - a === step))
      changes.push({
        what: all,
        before: rows.map(([n, a]) => `${n} ${signed(a)}`).join(', '),
        after: rows.map(([n, , b]) => `${n} ${signed(b)}`).join(', '),
        good: step > 0,
      });
    else for (const [n, a, b] of rows) number(all === 'All skills' ? n : `${n} save`, a, b, signed);
  };

  if (before.ac !== after.ac)
    changes.push({
      what: 'Armour class',
      before: `${before.ac} (${before.how})`,
      after: `${after.ac} (${after.how})`,
      good: after.ac > before.ac,
    });
  number('Maximum hit points', before.hp, after.hp);
  number('Speed', before.spd, after.spd, (n) => `${n} ft.`);
  for (const mode of new Set([...Object.keys(before.magic.speeds), ...Object.keys(after.magic.speeds)]))
    number(
      `${mode[0]!.toUpperCase()}${mode.slice(1)} speed`,
      before.magic.speeds[mode] ?? 0,
      after.magic.speeds[mode] ?? 0,
      (n) => (n ? `${n} ft.` : 'none'),
    );
  number('Initiative', before.init, after.init, signed);
  number('Proficiency bonus', before.pb, after.pb, signed);
  for (const a of ABILITIES)
    if (before.ab[a] !== after.ab[a])
      changes.push({
        what: `${names[a]} score`,
        before: `${before.ab[a]} (${signed(before.m[a])})`,
        after: `${after.ab[a]} (${signed(after.m[a])})`,
        good: after.ab[a] > before.ab[a],
      });
  group(
    'All saving throws',
    ABILITIES.map((a) => [names[a]!, before.sv[a], after.sv[a]]),
  );
  group(
    'All skills',
    (SK as unknown as string[]).map((s) => [s, before.sk[s]!, after.sk[s]!]),
  );
  number('Passive Perception', before.pp, after.pp);
  number('Darkvision', before.dv, after.dv, (n) => (n ? `${n} ft.` : 'none'));
  before.casts.forEach((x, i) => {
    const y = after.casts[i];
    if (!y) return;
    number(`${x.n} spell save DC`, x.dc, y.dc);
    number(`${x.n} spell attacks`, x.atk, y.atk, signed);
  });
  list('Resistances', before.rs, after.rs, true);
  list('Immunities', before.magic.immune, after.magic.immune, true);
  list('Vulnerabilities', before.magic.vulnerable, after.magic.vulnerable, false);
  const advantage = (s: Sheet) => s.magic.advantage.map((x) => x.on);
  list('Advantage on', advantage(before), advantage(after), true);
  return changes;
}
export const attackText = attack;

export function preview(character: Character, item: Item, base?: string): Preview {
  const start = structuredClone(character);
  const carried = start.carried.filter((x) => x.id === item.id).length;
  start.carried = start.carried.filter((x) => x.id !== item.id);
  const with_ = structuredClone(start);
  const before = sheetOf(start);
  const entry = carry(with_, before, item, base);
  const at = with_.carried.push(entry) - 1;
  // Ask for attunement even when there is no room, so the sheet itself says what is wrong.
  if (item.attunement) entry.attuned = true;
  const after = sheetOf(with_);

  const changes = numbersBetween(before, after);

  // The item's own attack is compared with the ordinary weapon it is made from.
  const mine = (after.mx as { at: number; name: string }[]).find((x) => x.at === at);
  const isMine = (a: Attack) => !!mine && !!entry.base && a.base === entry.base && a.n === mine.name;
  const ordinary = structuredClone(start);
  ordinary.carried.push({
    id: 'hb-ordinary',
    worn: true,
    attuned: false,
    ...(entry.base ? { base: entry.base } : {}),
    item: { ...item, id: 'hb-ordinary', attunement: false, effects: [] },
  });
  const plainAttack = (sheetOf(ordinary).at as Attack[]).filter((a) => a.base === entry.base).at(-1);
  const old = [...before.at];
  let found = false;
  const attacks: Change[] = [];
  for (const a of [...after.at].reverse()) {
    if (!found && isMine(a)) {
      found = true;
      const b = plainAttack && attack(plainAttack);
      attacks.push({
        what: `Attack: ${a.n}`,
        before: b ? `ordinary ${entry.base!.toLowerCase()}: ${b}` : 'none',
        after: attack(a),
        ...(b === attack(a) ? {} : { good: !plainAttack || (a.hit ?? 0) >= (plainAttack.hit ?? 0) }),
      });
      continue;
    }
    const i = old.findLastIndex((x) => x.n === a.n);
    const b = i >= 0 ? old.splice(i, 1)[0] : undefined;
    if (b && attack(a) !== attack(b))
      attacks.push({
        what: `Attack: ${a.n}`,
        before: attack(b),
        after: attack(a),
        good: (a.hit ?? 0) + a.b >= (b.hit ?? 0) + b.b,
      });
  }
  changes.push(...attacks.reverse());
  const had = new Set((before.res as [string, unknown][]).map((x) => x[0]));
  for (const [n, v] of after.res as [string, unknown][])
    if (!had.has(n) && / charges$/.test(n)) changes.push({ what: n, before: 'none', after: String(v) });

  return {
    changes,
    idle: after.magic.idle.find((x) => x.at === at)?.why ?? '',
    warnings: after.warn.filter((w) => !before.warn.includes(w)),
    carried,
  };
}

/** Effects the sheet shows in words only, so the preview can say so. */
export const isWordsOnly = (kind: string): boolean => kind === 'text' || kind === 'spell';
