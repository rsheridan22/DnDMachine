// Fog of war: which squares the party has discovered. It is saved with the map as a string with four squares in each
// hexadecimal digit. What is still covered is taken out of the players' map, not just painted over. No page code.
import type { GameMap, MapToken } from '@dnd/core';
import { groundOf, readSquare } from './model.ts';
import { cutPaths } from './paths.ts';
import { footprint } from './reach.ts';
import { clear } from './sight.ts';
import { edgesOf, mergeWalls, steps, stopsMoving, type Wall } from './walls.ts';

export type Fog = { seen: string };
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

/** Where one creature looks from, and how far it sees in the dark by itself and by the light it carries, in feet. */
export interface Eye {
  at: number[];
  dark: number;
  light: number;
  /** It knows only the squares it stands on. */
  blind?: boolean;
}
/** Something that gives light, and how many feet it reaches. */
export interface Light {
  at: number[];
  feet: number;
}
/** A fire or a lit fireplace on the map lights as much as a torch: 20 feet bright and 20 more dim. */
export const FIRE = 40;
/** The lights of a map: fires, and what tokens carry. */
export const lightsOf = (map: GameMap, tokens = map.tokens): Light[] => [
  ...map.terrain.flatMap((t, i) =>
    ['fire', 'hearth'].includes(readSquare(t).prop) ? [{ at: [i], feet: FIRE }] : [],
  ),
  ...tokens.flatMap((t) => (t.light ? [{ at: squaresOf(map, t), feet: t.light }] : [])),
];

/**
 * Mark what these eyes see, in `out`, where squares that are marked already are skipped. In the dark a creature sees
 * what its darkvision or its own light reaches, and what is in any other light, however far away that is. Dim light
 * counts as seen.
 */
export function look(map: GameMap, eyes: Eye[], lights: Light[], out: Uint8Array): Uint8Array {
  const { width, height, fog } = map;
  if (!fog || fog.sight === 'hand') return out;
  const edges = edgesOf(map);
  /** Mark the squares around one that can be seen from it, up to a number of feet, or wherever `also` is marked. */
  const around = (a: number, feet: number, into: Uint8Array, also?: Uint8Array) => {
    const ax = a % width;
    const ay = (a - ax) / width;
    const r = feet / map.feetPerSquare;
    into[a] = 1;
    const far = also ? Infinity : r;
    for (let y = Math.max(0, Math.ceil(ay - far)); y <= Math.min(height - 1, ay + far); y++)
      for (let x = Math.max(0, Math.ceil(ax - far)); x <= Math.min(width - 1, ax + far); x++) {
        const i = y * width + x;
        // Half a square more, so that the edge of the circle looks round.
        if (into[i] || (!also?.[i] && (!r || Math.hypot(x - ax, y - ay) > r + 0.5))) continue;
        if (clear(map, edges, { x: ax + 0.5, y: ay + 0.5 }, x, y)) into[i] = 1;
      }
  };
  const dark = fog.dark && fog.sight === 'line';
  let lit: Uint8Array | undefined;
  if (dark && lights.length) {
    lit = new Uint8Array(out.length);
    for (const l of lights) for (const a of l.at) around(a, l.feet, lit);
  }
  for (const e of eyes) {
    const feet = fog.sight !== 'line' ? fog.sight : dark ? Math.max(e.dark, e.light) : Infinity;
    for (const a of e.at) {
      if (e.blind) out[a] = 1;
      else around(a, feet, out, lit);
    }
  }
  return out;
}
/** Uncover what these eyes see. */
export function explore(map: GameMap, eyes: Eye[], lights: Light[] = lightsOf(map)): GameMap {
  if (!map.fog || map.fog.sight === 'hand') return map;
  const old = seenOf(map.fog, map.terrain.length);
  const seen = look(map, eyes, lights, old.slice());
  return seen.some((s, i) => s !== old[i]) ? withSeen(map, seen) : map;
}
/** The way a creature walked, worked out backwards from what each square cost to reach. Empty when it couldn't walk. */
export function wayTo(map: GameMap, cost: Float64Array, to: number, flies = false): number[] {
  if (!(cost[to]! < Infinity)) return [];
  const { width, height } = map;
  const edges = edgesOf(map);
  const next = (x: number, y: number, nx: number, ny: number) =>
    clear(map, edges, { x: x + 0.5, y: y + 0.5 }, nx, ny, (e) => stopsMoving(e, flies));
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
 * `playerMap` changed lie behind a secret door, and stay covered even when they were uncovered by hand. `now` is what
 * the party sees at this moment, if that is kept: monsters out of its sight go too. `ours` tells the party's own
 * characters, which are always shown.
 */
export function fogged(
  map: GameMap,
  all: GameMap,
  now: Uint8Array | null = null,
  ours: (t: MapToken) => boolean = (t) => t.ref?.type === 'character',
): GameMap {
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
    fog: {
      ...map.fog,
      seen: writeSeen(seen),
      ...(now ? { now: { seen: writeSeen(now.map((n, i) => n & seen[i]!)) } } : {}),
    },
    terrain: map.terrain.map((t, i) => {
      const x = i % width;
      return seen[i] ? t : beside(x, (i - x) / width);
    }),
    walls: mergeWalls(walls),
    ...(map.paths ? { paths: cutPaths(map.paths, on) } : {}),
    labels: map.labels.filter((l) => on(Math.min(l.x, width - 0.5), Math.min(l.y, height - 0.5))),
    // Players know where their own characters are, and remember things that don't move, which are the markers.
    tokens: map.tokens.filter(
      (t) => ours(t) || squaresOf(map, t).some((i) => seen[i] && (!now || !t.ref || now[i])),
    ),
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
