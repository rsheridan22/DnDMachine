// Where a creature can get to this turn. No page code.
import type { GameMap, MapToken } from '@dnd/core';
import { solid as blocks } from './kinds.ts';
import { groundOf } from './model.ts';
import type { Speeds } from './creature.ts';
import { edgesOf, stopsMoving } from './walls.ts';

/** Ground that costs double: rubble and mud, but also snow, ice and shallow water, as the 2024 rules have it. */
export const DIFFICULT = new Set(['rubble', 'mud', 'snow', 'ice', 'water']);
export type Mode = 'walk' | 'fly';

/** Feet spent to enter a square, for each square one covers on the way, or Infinity when it can't be entered. */
function entry(ground: string, feet: number, speeds: Speeds, mode: Mode): number {
  if (blocks(ground)) return Infinity;
  if (mode === 'fly') return feet;
  if (ground === 'pit' || ground === 'lava') return Infinity;
  if (ground === 'deep') return speeds.swim ? feet : feet * 2;
  return DIFFICULT.has(ground) ? feet * 2 : feet;
}

export interface Reach {
  /** Feet needed to stand with the token's top left corner on each square. Infinity when it can't get there. */
  cost: Float64Array;
  /** Squares it can stand on this turn, by the square its top left corner is on. */
  ends: Set<number>;
  /** Every square it would cover on one of those. */
  covers: Set<number>;
}

/**
 * Walk outwards from a token. Walls and doors and windows that are not open stop it, railings too unless it flies, and it can't cut the corner of a wall. A
 * diagonal square costs the same as a straight one. Creatures on the other side block the way; it can pass its own
 * side but not stop there.
 */
export function reach(map: GameMap, token: MapToken, speeds: Speeds, mode: Mode): Reach {
  const { width, height, feetPerSquare } = map;
  const speed = speeds[mode] ?? 0;
  const n = Math.ceil(token.size);
  const edges = edgesOf(map);
  const enter = map.terrain.map((t) => entry(groundOf(t), feetPerSquare, speeds, mode));
  const foes = new Set<number>();
  const taken = new Set<number>();
  for (const t of map.tokens) {
    if (t.id === token.id || !t.ref) continue;
    for (const i of footprint(map, t.x, t.y, t.size)) {
      taken.add(i);
      if (token.ref && t.ref.type !== token.ref.type) foes.add(i);
    }
  }
  const shut = (e: number) => stopsMoving(e, mode === 'fly');
  /** Whether one square can be left for a neighbour. */
  const step = (x: number, y: number, dx: number, dy: number): boolean => {
    const solid = (sx: number, sy: number) => enter[sy * width + sx] === Infinity;
    const across = (sx: number, sy: number) => shut(edges.left(dx > 0 ? sx + 1 : sx, sy));
    const along = (sx: number, sy: number) => shut(edges.above(sx, dy > 0 ? sy + 1 : sy));
    if (solid(x + dx, y + dy)) return false;
    if (!dy) return !across(x, y);
    if (!dx) return !along(x, y);
    // Both ways round the corner must be free.
    return !(
      across(x, y) ||
      along(x, y) ||
      across(x, y + dy) ||
      along(x + dx, y) ||
      blocks(groundOf(map.terrain[y * width + x + dx])) ||
      blocks(groundOf(map.terrain[(y + dy) * width + x]))
    );
  };
  const cost = new Float64Array(width * height).fill(Infinity);
  const start = clampSquare(map, token);
  cost[start] = 0;
  // Costs are whole steps of one or two squares, so squares can be handled in buckets by cost.
  const buckets: number[][] = [[start]];
  for (let c = 0; c < buckets.length; c++)
    for (const i of buckets[c] ?? []) {
      if (cost[i] !== c * feetPerSquare) continue;
      const x = i % width;
      const y = (i - x) / width;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx + n > width || ny + n > height) continue;
          let most = feetPerSquare;
          for (let k = 0; k < n * n && most < Infinity; k++) {
            const [ox, oy] = [k % n, Math.floor(k / n)];
            const to = (ny + oy) * width + nx + ox;
            if (foes.has(to) || !step(x + ox, y + oy, dx, dy)) most = Infinity;
            else most = Math.max(most, enter[to]!);
          }
          const j = ny * width + nx;
          const total = c * feetPerSquare + most;
          if (total > speed || total >= cost[j]!) continue;
          cost[j] = total;
          (buckets[Math.round(total / feetPerSquare)] ??= []).push(j);
        }
    }
  const ends = new Set<number>();
  const covers = new Set<number>();
  for (let i = 0; i < cost.length; i++) {
    if (cost[i] === Infinity) continue;
    const x = i % width;
    const squares = footprint(map, x, (i - x) / width, token.size);
    if (i !== start && squares.some((s) => taken.has(s))) continue;
    ends.add(i);
    for (const s of squares) covers.add(s);
  }
  return { cost, ends, covers };
}

const clampSquare = (map: GameMap, t: MapToken) =>
  Math.min(map.height - 1, Math.floor(t.y)) * map.width + Math.min(map.width - 1, Math.floor(t.x));
/** The squares a token covers. */
export function footprint(map: GameMap, x: number, y: number, size: number): number[] {
  const out: number[] = [];
  for (let b = Math.floor(y); b < Math.min(map.height, y + size); b++)
    for (let a = Math.floor(x); a < Math.min(map.width, x + size); a++) out.push(b * map.width + a);
  return out;
}
