// Runs a fight many times and adds up what happened.
import { rng, seedFor } from './dice.ts';
import { fight } from './fight.ts';
import { TACTICS, type Tactics, type Unit } from './types.ts';

/** One line of the encounter: the same monster `count` times. */
export interface Group {
  unit: Unit;
  count: number;
}
export function expand(heroes: Unit[], groups: Group[]): Unit[] {
  return [
    ...heroes,
    ...groups.flatMap(({ unit, count }) =>
      Array.from({ length: count }, (_, i) => ({ ...unit, id: `${unit.group}#${i + 1}` })),
    ),
  ];
}

export interface HeroTotal {
  id: string;
  name: string;
  /** Fights in which they dropped to 0 HP at least once, died, and dropped before anyone else. */
  dropped: number;
  died: number;
  first: number;
  /** Sum over all fights of the share of hit points left. */
  hp: number;
  dealt: number;
  lost: number;
  by: Record<string, number>;
}
export interface GroupTotal {
  id: string;
  name: string;
  count: number;
  /** Monsters still standing, added up over all fights. */
  standing: number;
  dealt: number;
  by: Record<string, number>;
}
export interface Totals {
  runs: number;
  partyWins: number;
  monsterWins: number;
  /** Nobody had won after the last round. */
  open: number;
  /** How often a fight took this many rounds. */
  rounds: Record<number, number>;
  /** Fights the party won with everyone alive, and with nobody ever dropping. */
  allAlive: number;
  clean: number;
  heroes: HeroTotal[];
  groups: GroupTotal[];
}

export function emptyTotals(heroes: Unit[], groups: Group[]): Totals {
  return {
    runs: 0,
    partyWins: 0,
    monsterWins: 0,
    open: 0,
    rounds: {},
    allAlive: 0,
    clean: 0,
    heroes: heroes.map((u) => ({
      id: u.id,
      name: u.name,
      dropped: 0,
      died: 0,
      first: 0,
      hp: 0,
      dealt: 0,
      lost: 0,
      by: {},
    })),
    groups: groups.map((g) => ({
      id: g.unit.group,
      name: g.unit.name,
      count: g.count,
      standing: 0,
      dealt: 0,
      by: {},
    })),
  };
}
const add = (to: Record<string, number>, from: Record<string, number>) => {
  for (const k in from) to[k] = (to[k] ?? 0) + from[k]!;
};

/** Fights number `from` up to `from + runs`, added to `totals`. Each fight has its own seed, so a run can be split. */
export function run(
  heroes: Unit[],
  groups: Group[],
  runs: number,
  seed: number,
  tactics: Tactics = TACTICS,
  totals = emptyTotals(heroes, groups),
  from = totals.runs,
): Totals {
  const units = expand(heroes, groups);
  const group = new Map(totals.groups.map((g) => [g.id, g]));
  for (let i = from; i < from + runs; i++) {
    const o = fight(units, tactics, rng(seedFor(seed, i)));
    totals.runs++;
    if (o.winner === 1) totals.partyWins++;
    else if (o.winner === 0) totals.monsterWins++;
    else totals.open++;
    totals.rounds[o.rounds] = (totals.rounds[o.rounds] ?? 0) + 1;
    let dead = 0;
    let dropped = 0;
    o.bodies.forEach((b, n) => {
      if (n < heroes.length) {
        const h = totals.heroes[n]!;
        if (b.wasDown) (h.dropped++, dropped++);
        if (b.gone) (h.died++, dead++);
        if (o.first === b) h.first++;
        h.hp += b.hp / b.u.hp;
        h.dealt += b.dealt;
        h.lost += b.lost;
        add(h.by, b.by);
      } else {
        const g = group.get(b.u.group)!;
        if (!b.gone) g.standing++;
        g.dealt += b.dealt;
        add(g.by, b.by);
      }
    });
    if (o.winner === 1 && !dead) totals.allAlive++;
    if (o.winner === 1 && !dropped) totals.clean++;
  }
  return totals;
}

/** The 95% range for a share of `n` fights (Wilson score interval), from 0 to 1. */
export function range(hits: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96;
  const p = hits / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
export function medianRounds(t: Totals): [number, number, number] {
  const at = (share: number) => {
    let left = share * t.runs;
    for (const k of Object.keys(t.rounds)
      .map(Number)
      .sort((a, b) => a - b)) {
      left -= t.rounds[k]!;
      if (left <= 0) return k;
    }
    return 0;
  };
  return [at(0.1), at(0.5), at(0.9)];
}

export interface WhatIf {
  text: string;
  tactics: Tactics;
}
/** The same fight played in other ways: the spread shows how much the result depends on our guesses. */
export const WHAT_IFS: WhatIf[] = [
  { text: 'Monsters all go for the weakest character', tactics: { ...TACTICS, monsters: 'focus' } },
  { text: 'Monsters spread their attacks at random', tactics: { ...TACTICS, monsters: 'spread' } },
  { text: 'Monsters keep hitting characters who are down', tactics: { ...TACTICS, finish: true } },
  {
    text: 'The party goes for the most dangerous monster first',
    tactics: { ...TACTICS, party: 'strongest' },
  },
  { text: 'Areas catch few targets (a quarter)', tactics: { ...TACTICS, area: 0.25 } },
  { text: 'Areas catch many targets (three quarters)', tactics: { ...TACTICS, area: 0.75 } },
];
