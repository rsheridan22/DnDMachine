// Fog of war: which squares the party has discovered. It is saved with the map as a string with four squares in each
// hexadecimal digit. What is still covered is taken out of the players' map, not just painted over. No page code.
import type { GameMap, MapToken } from '@dnd/core';
import { groundOf } from './model.ts';
import { footprint } from './reach.ts';
import { clear } from './sight.ts';
import { edgesOf, mergeWalls, steps, type Wall } from './walls.ts';

export type Fog = NonNullable<GameMap['fog']>;
const read = new WeakMap<Fog, Uint8Array>();
/** 1 for each discovered square. Don't change it. */
export function seenOf(fog: Fog, squares: number): Uint8Array {
  let out = read.get(fog);
  if (!out || out.length !== squares) {
    out = new Uint8Array(squares);
    for (let i = 0; i < squares; i++) out[i] = (parseInt(fog.seen[i >> 2] ?? '0', 16) >> (3 - (i & 3))) & 1;
    read.set(fog, out);
  }
  return out;
}
export function writeSeen(seen: Uint8Array): string {
  let out = '';
  for (let i = 0; i < seen.length; i += 4)
    out += (
      (seen[i]! << 3) |
      ((seen[i + 1] ?? 0) << 2) |
      ((seen[i + 2] ?? 0) << 1) |
      (seen[i + 3] ?? 0)
    ).toString(16);
  return out;
}
const withSeen = (map: GameMap, seen: Uint8Array): GameMap => ({
  ...map,
  fog: { ...map.fog!, seen: writeSeen(seen) },
});

/** Uncover squares, or cover them again. Returns the same map when nothing is different. */
export function uncover(map: GameMap, squares: Iterable<number>, on = true): GameMap {
  if (!map.fog) return map;
  const old = seenOf(map.fog, map.terrain.length);
  let seen: Uint8Array | null = null;
  for (const i of squares)
    if (old[i] !== undefined && !!old[i] !== on) (seen ??= old.slice())[i] = on ? 1 : 0;
  return seen ? withSeen(map, seen) : map;
}
/** The room or corridor around a square: up to walls and doors, open or not, and the face of solid rock. */
export function roomAt(map: GameMap, at: number): Set<number> {
  const edges = edgesOf(map);
  const out = new Set([at]);
  for (const i of out)
    if (groundOf(map.terrain[i]) !== 'rock')
      for (const n of steps(edges, map.width, map.height, i, false)) out.add(n);
  return out;
}

/** Uncover what is seen from these squares. */
export function explore(map: GameMap, from: Iterable<number>): GameMap {
  const { fog, width, height } = map;
  if (!fog || fog.sight === 'hand') return map;
  const r = fog.sight === 'line' ? Infinity : fog.sight / map.feetPerSquare;
  const edges = edgesOf(map);
  const old = seenOf(fog, map.terrain.length);
  const seen = old.slice();
  for (const a of new Set(from)) {
    const ax = a % width;
    const ay = (a - ax) / width;
    seen[a] = 1;
    for (let y = Math.max(0, Math.ceil(ay - r)); y <= Math.min(height - 1, ay + r); y++)
      for (let x = Math.max(0, Math.ceil(ax - r)); x <= Math.min(width - 1, ax + r); x++) {
        const i = y * width + x;
        if (seen[i] || Math.hypot(x - ax, y - ay) > r + 0.5) continue;
        if (clear(map, edges, { x: ax + 0.5, y: ay + 0.5 }, x, y)) seen[i] = 1;
      }
  }
  return seen.some((s, i) => s !== old[i]) ? withSeen(map, seen) : map;
}
/** The way a creature walked, worked out backwards from what each square cost to reach. Empty when it couldn't walk. */
export function wayTo(map: GameMap, cost: Float64Array, to: number): number[] {
  if (!(cost[to]! < Infinity)) return [];
  const { width, height } = map;
  const edges = edgesOf(map);
  const next = (x: number, y: number, nx: number, ny: number) =>
    clear(map, edges, { x: x + 0.5, y: y + 0.5 }, nx, ny);
  /** Like walking: it can't cut the corner of a wall. */
  const free = (x: number, y: number, nx: number, ny: number) =>
    x === nx || y === ny
      ? next(x, y, nx, ny)
      : next(x, y, nx, y) && next(x, y, x, ny) && next(nx, y, nx, ny) && next(x, ny, nx, ny);
  const out = [to];
  for (let at = to; cost[at]! > 0;) {
    const x = at % width;
    const y = (at - x) / width;
    let best = -1;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++)
      for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
        const i = ny * width + nx;
        if (cost[i]! < cost[best < 0 ? at : best]! && free(x, y, nx, ny)) best = i;
      }
    if (best < 0) break;
    out.push((at = best));
  }
  return out;
}
export const squaresOf = (map: GameMap, t: MapToken): number[] => footprint(map, t.x, t.y, t.size);

/**
 * Take everything out of the players' map that the party has not discovered. `all` is the DM's map: squares that
 * `playerMap` changed lie behind a secret door, and stay covered even when they were uncovered by hand.
 */
export function fogged(map: GameMap, all: GameMap): GameMap {
  if (!map.fog) return map;
  const { width, height } = map;
  const seen = seenOf(map.fog, map.terrain.length).slice();
  map.terrain.forEach((t, i) => t !== all.terrain[i] && (seen[i] = 0));
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? -1 : Math.floor(y) * width + Math.floor(x);
  const on = (x: number, y: number) => seen[at(x, y)] === 1;
  // The drawing shows a sliver around what is seen, for the outer half of the walls. It gets the ground from inside.
  const beside = (x: number, y: number) => {
    for (const [dx, dy] of [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      if (on(x + dx, y + dy)) return groundOf(map.terrain[at(x + dx, y + dy)]);
    return '';
  };
  const walls = map.walls.flatMap((w): Wall[] => {
    const level = w.y1 === w.y2;
    if (!level && w.x1 !== w.x2) return on((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2) ? [w] : [];
    const [from, to] = level ? [w.x1, w.x2].sort((a, b) => a - b) : [w.y1, w.y2].sort((a, b) => a - b);
    const out: Wall[] = [];
    for (let i = Math.floor(from!); i < to!; i++) {
      const [a, b] = [Math.max(from!, i), Math.min(to!, i + 1)];
      const shown = level
        ? on(i, Math.ceil(w.y1) - 1) || on(i, Math.floor(w.y1))
        : on(Math.ceil(w.x1) - 1, i) || on(Math.floor(w.x1), i);
      if (shown) out.push(level ? { ...w, x1: a, x2: b } : { ...w, y1: a, y2: b });
    }
    return out.length === Math.ceil(to!) - Math.floor(from!) ? [w] : out;
  });
  return {
    ...map,
    fog: { ...map.fog, seen: writeSeen(seen) },
    terrain: map.terrain.map((t, i) => {
      const x = i % width;
      return seen[i] ? t : beside(x, (i - x) / width);
    }),
    walls: mergeWalls(walls),
    labels: map.labels.filter((l) => on(Math.min(l.x, width - 0.5), Math.min(l.y, height - 0.5))),
    // Players know where their own characters are.
    tokens: map.tokens.filter((t) => t.ref?.type === 'character' || squaresOf(map, t).some((i) => seen[i])),
  };
}

/** The part of the map with everything discovered, and one square around it. Null when that is nothing. */
export function seenBox(map: GameMap): { x: number; y: number; w: number; h: number } | null {
  if (!map.fog) return null;
  const { width, height } = map;
  let [x1, y1, x2, y2] = [width, height, -1, -1];
  seenOf(map.fog, map.terrain.length).forEach((s, i) => {
    if (!s) return;
    const x = i % width;
    const y = (i - x) / width;
    [x1, y1, x2, y2] = [Math.min(x1, x), Math.min(y1, y), Math.max(x2, x), Math.max(y2, y)];
  });
  if (x2 < 0) return null;
  [x1, y1, x2, y2] = [
    Math.max(0, x1 - 1),
    Math.max(0, y1 - 1),
    Math.min(width, x2 + 2),
    Math.min(height, y2 + 2),
  ];
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}
