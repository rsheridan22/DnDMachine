import type { Dice } from './types.ts';

export type Rng = () => number;

/** Seeded random numbers from 0 up to 1 (mulberry32): the same seed always gives the same fights. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A separate seed for fight number `i`, so any part of a run can be repeated on its own. */
export function seedFor(seed: number, i: number): number {
  let h = Math.imul((seed ^ 0x9e3779b9) >>> 0, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Read "2d6+3", "1d4 − 1" or "5". */
export function parseDice(s: string): Dice {
  const m = /^(\d+)(?:d(\d+)(?:([+−–-])(\d+))?)?$/.exec(s.replace(/\s/g, ''));
  if (!m) return { n: 0, d: 0, k: 0 };
  if (!m[2]) return { n: 0, d: 0, k: +m[1]! };
  return { n: +m[1]!, d: +m[2], k: m[4] ? (m[3] === '+' ? 1 : -1) * +m[4] : 0 };
}
export const average = (x: Dice): number => (x.n * (x.d + 1)) / 2 + x.k;

/** `low` counts every 1 and 2 as a 3 (Great Weapon Fighting). A critical hit doubles the dice, never the bonus. */
export function rollDice(x: Dice, random: Rng, crit = false, low = false): number {
  let sum = x.k;
  for (let i = crit ? x.n * 2 : x.n; i > 0; i--) {
    const r = 1 + Math.floor(random() * x.d);
    sum += low && r < 3 ? 3 : r;
  }
  return sum;
}
