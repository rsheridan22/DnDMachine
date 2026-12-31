// Why two monsters work well together, or don't, each reason in words. Families and rivals are our own suggestions; the
// rest is read from the stat blocks.
import type { Monster } from '@dnd/core';
import type { Cond } from '../sim/types.ts';
import { RIVALS } from './themes.ts';
import { immuneTo, look, plural, type Look } from './traits.ts';

export interface Reason {
  score: number;
  text: string;
  /** What it is about, so a list doesn't say the same thing twice. */
  about: string;
  kind: 'family' | 'type' | 'roles' | 'synergy' | 'clash';
}
const COND_TEXT: [Cond, string][] = [
  ['paralyzed', 'paralyse'],
  ['stunned', 'stun'],
  ['restrained', 'hold'],
  ['unconscious', 'knock out'],
];

/** "the Hill Giant" or "Ogres", with verbs to match. */
interface Who {
  look: Look;
  n: number;
  name: string;
  s: (one: string, many: string) => string;
}
const who = (m: Monster, n: number): Who => {
  const base = m.name.split(',')[0]!;
  return {
    look: look(m),
    n,
    name: n === 1 ? `the ${base}` : plural(base),
    s: (one, many) => (n === 1 ? one : many),
  };
};
const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

/** One way only: what `a` does for `b`. */
function gives(a: Who, b: Who): Reason[] {
  const out: Reason[] = [];
  const A = a.look;
  const B = b.look;
  const add = (kind: Reason['kind'], score: number, about: string, text: string) =>
    out.push({ kind, score, about, text: cap(text) });
  const cond = COND_TEXT.find(([c]) => A.causes.has(c));
  if (cond && (B.melee || !A.melee))
    add(
      'synergy',
      1.5,
      'hold',
      `${a.name} can ${cond[1]} a target, and then ${b.name} ${b.s('attacks', 'attack')} it with Advantage`,
    );
  else if (A.causes.has('prone') && B.melee)
    add(
      'synergy',
      1.2,
      'prone',
      `${a.name} can knock a target Prone, which gives ${b.name} Advantage in melee`,
    );
  if (B.pack)
    add(
      'synergy',
      0.8,
      'pack',
      `${b.name} ${b.s('has', 'have')} Pack Tactics, so ${a.name} beside ${b.s('it', 'them')} ${a.s('means', 'mean')} more Advantage`,
    );
  if (A.helps && /allies have Advantage/.test(A.helps.text))
    add('synergy', 1.5, 'help', `${A.helps.name} of ${a.name} gives ${b.name} Advantage`);
  // An aura matters most, then the first area.
  const area = A.areas.find((x) => x.aura) ?? A.areas[0];
  if (area) {
    const safe = area.types.every((t) => immuneTo(B.monster, t));
    if (safe)
      add(
        'synergy',
        1.5,
        'immune',
        `${b.name} ${b.s('is', 'are')} immune to the ${area.types.join(' and ')} damage of ${a.name} (${area.name}), so ${b.s('it', 'they')} can stand in it`,
      );
    else if (area.aura)
      add(
        'clash',
        -4,
        'aura',
        `${area.name} of ${a.name} hurts ${b.name} when ${b.s('it stands', 'they stand')} close`,
      );
    else if (b.n > 3)
      add('clash', -0.4, 'area', `${area.name} of ${a.name} can catch ${b.name} on its own side`);
  }
  return out;
}

const front = (x: Look) => x.melee && (x.roles.includes('brute') || x.roles.includes('soldier'));
/** Large creatures are better in front, whatever they throw. */
const back = (x: Look) =>
  (x.roles.includes('archer') || x.roles.includes('caster')) && /Medium|Small|Tiny/i.test(x.monster.size);
const kindOf = (m: Monster) => m.type.replace(/^swarm of tiny (\w+?)s?$/, '$1');

export function pair(m1: Monster, m2: Monster, n1 = 1, n2 = 1): Reason[] {
  const a = who(m1, n1);
  const b = who(m2, n2);
  const x = a.look;
  const y = b.look;
  if (m1.id === m2.id)
    return x.pack && n1 > 1
      ? [
          {
            kind: 'synergy',
            score: 1,
            about: 'pack',
            text: `${cap(a.name)} have Pack Tactics, so they hunt well together`,
          },
        ]
      : [];
  const out: Reason[] = [];
  const add = (kind: Reason['kind'], score: number, about: string, text: string) =>
    out.push({ kind, score, about, text: cap(text) });
  const family = x.families.find((f) => y.families.includes(f));
  if (family) add('family', 3, family.id, `they go together as ${family.name}`);
  else {
    const near = x.families.find((f) =>
      y.families.some((g) => f.near?.includes(g.id) || g.near?.includes(f.id)),
    );
    if (near) {
      const other = y.families.find((g) => near.near?.includes(g.id) || g.near?.includes(near.id))!;
      add('family', 1.8, `${near.id}+${other.id}`, `${near.name} may well side with ${other.name}`);
    }
  }
  const type = kindOf(m1);
  if (type === kindOf(m2) && !family && !/monstrosity|beast|humanoid|dragon/.test(type))
    add('type', 1.2, type, `both are ${type === 'undead' || type === 'fey' ? type : `${type}s`}`);
  const line = (f: Who, r: Who) =>
    add(
      'roles',
      1.3,
      'line',
      `${f.name} ${f.s('holds', 'hold')} the front while ${r.name} ${r.s('attacks', 'attack')} from behind`,
    );
  if (front(x) && back(y) && !front(y)) line(a, b);
  else if (front(y) && back(x) && !front(x)) line(b, a);
  out.push(...gives(a, b), ...gives(b, a));

  // ---- clashes
  if (x.side && y.side && x.side !== y.side)
    add(
      'clash',
      -5,
      'side',
      `${a.name} ${a.s('is', 'are')} ${x.side} and ${b.name} ${b.s('is', 'are')} ${y.side}, so they need a reason to work together`,
    );
  const isIn = (z: Look, id: string) => z.families.some((f) => f.id === id);
  if (!family)
    for (const [f, g, why] of RIVALS)
      if ((isIn(x, f) && isIn(y, g)) || (isIn(x, g) && isIn(y, f))) add('clash', -5, 'rivals', why);
  if (x.aquatic !== y.aquatic && !y.monster.speed.swim && !x.monster.speed.swim)
    add(
      'clash',
      -3,
      'water',
      `one of ${a.name} and ${b.name} needs deep water and the other can’t swim well`,
    );
  if (!out.some((r) => r.kind === 'family' || r.kind === 'type'))
    add('clash', -2, 'stranger', `${a.name} and ${b.name} have no obvious reason to be together`);
  return out;
}
/** The total for a whole group, with the best reasons first and no repeats. */
export function harmony(list: { monster: Monster; count: number }[]): { score: number; reasons: Reason[] } {
  const all: Reason[] = [];
  let score = 0;
  let pairs = 0;
  for (let i = 0; i < list.length; i++)
    for (let j = i; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      if (i === j && a.count < 2) continue;
      const r = pair(a.monster, b.monster, a.count, b.count);
      all.push(...r);
      score += r.reduce((n, x) => n + x.score, 0);
      pairs++;
    }
  const reasons = all
    .filter((r, i) => all.findIndex((q) => q.text === r.text) === i)
    .sort((p, q) => q.score - p.score);
  return { score: pairs ? score / pairs : 0, reasons };
}
