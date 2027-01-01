// What is on a map and how it changes. Every function returns a new map and leaves the old one alone, which is
// what makes undo simple. No page code.
import { newId, type GameMap, type MapToken } from '@dnd/core';
import { seenOf, writeSeen } from './fog.ts';
import { TOWN_AND_LAND } from './kinds.ts';
import { cutPaths } from './paths.ts';
import { clearInside, edgesOf, mergeWalls, setLine, steps, type Wall } from './walls.ts';

export interface Kind {
  key: string;
  name: string;
  note?: string;
}
export const TERRAIN: { group: string; list: Kind[] }[] = [
  {
    group: 'Floors',
    list: [
      { key: 'stone', name: 'Stone floor' },
      { key: 'cobble', name: 'Cobbles' },
      { key: 'wood', name: 'Wood' },
    ],
  },
  {
    group: 'Outdoors',
    list: [
      { key: 'grass', name: 'Grass' },
      { key: 'dirt', name: 'Dirt' },
      { key: 'sand', name: 'Sand' },
      { key: 'snow', name: 'Snow' },
      { key: 'mud', name: 'Mud', note: 'difficult ground' },
      { key: 'rubble', name: 'Rubble', note: 'difficult ground' },
    ],
  },
  {
    group: 'Water and dangers',
    list: [
      { key: 'water', name: 'Shallow water' },
      { key: 'deep', name: 'Deep water' },
      { key: 'ice', name: 'Ice' },
      { key: 'lava', name: 'Lava' },
      { key: 'pit', name: 'Pit' },
      { key: 'rock', name: 'Solid rock' },
    ],
  },
];
export const PROPS: (Kind & { turns?: boolean })[] = [
  { key: 'stairs-up', name: 'Stairs up', turns: true },
  { key: 'stairs-down', name: 'Stairs down', turns: true },
  { key: 'ladder', name: 'Ladder', turns: true },
  { key: 'pillar', name: 'Pillar' },
  { key: 'statue', name: 'Statue' },
  { key: 'altar', name: 'Altar', turns: true },
  { key: 'fountain', name: 'Fountain' },
  { key: 'fire', name: 'Fire' },
  { key: 'hearth', name: 'Fireplace', turns: true },
  { key: 'hearth-out', name: 'Fireplace, unlit', turns: true },
  { key: 'table', name: 'Table', turns: true },
  { key: 'chair', name: 'Chair', turns: true },
  { key: 'bed', name: 'Bed', turns: true },
  { key: 'shelf', name: 'Bookshelf', turns: true },
  { key: 'painting', name: 'Painting', turns: true },
  { key: 'small', name: 'Small square', turns: true },
  { key: 'chest', name: 'Chest', turns: true },
  { key: 'barrel', name: 'Barrel' },
  { key: 'crate', name: 'Crate' },
  { key: 'tree', name: 'Tree' },
  { key: 'bush', name: 'Bush' },
  { key: 'boulder', name: 'Boulder' },
];
const OTHERS = Object.values(TOWN_AND_LAND);
export const terrainName = (key: string): string =>
  key === ''
    ? 'Blank'
    : ([...TERRAIN, ...OTHERS.flatMap((o) => o.grounds)].flatMap((g) => g.list).find((t) => t.key === key)
        ?.name ?? 'Other ground');
export const propOf = (key: string) =>
  [...PROPS, ...OTHERS.flatMap((o) => o.props)].find((p) => p.key === key);

/**
 * One square of `terrain`: the ground, then "+" and an object if one stands there, then "@" and how many quarter
 * turns it has. "wood+chair@2" is a chair on a wooden floor, facing the other way.
 */
export interface Square {
  ground: string;
  prop: string;
  turn: number;
}
const squares = new Map<string, Square>();
export function readSquare(text: string): Square {
  let s = squares.get(text);
  if (!s) {
    const [ground = '', rest = ''] = text.split('+');
    const [prop = '', turn = ''] = rest.split('@');
    s = { ground, prop, turn: /^[123]$/.test(turn) ? +turn : 0 };
    if (squares.size > 5000) squares.clear();
    squares.set(text, s);
  }
  return s;
}
export const writeSquare = ({ ground, prop, turn }: Square): string =>
  `${ground}${prop ? `+${prop}${turn % 4 ? `@${turn % 4}` : ''}` : ''}`;
export const groundOf = (text: string | undefined): string => (text ? readSquare(text).ground : '');

export function newMap(
  name: string,
  width: number,
  height: number,
  feetPerSquare: number,
  fill = '',
): GameMap {
  return {
    id: newId('map'),
    v: 1,
    source: 'homebrew',
    name,
    width,
    height,
    feetPerSquare,
    terrain: Array.from({ length: width * height }, () => fill),
    walls: [],
    labels: [],
    tokens: [],
  };
}

const inside = (m: GameMap, x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height;

/** Change some squares. Returns the same map when nothing is different. */
export function editSquares(map: GameMap, list: Iterable<number>, change: (s: Square) => Square): GameMap {
  let terrain: string[] | null = null;
  for (const i of list) {
    const old = (terrain ?? map.terrain)[i];
    if (old === undefined) continue;
    const next = writeSquare(change(readSquare(old)));
    if (next !== old) (terrain ??= [...map.terrain])[i] = next;
  }
  return terrain ? { ...map, terrain } : map;
}
/** Paint the ground. Objects stay where they are. */
export const paint = (map: GameMap, list: Iterable<number>, ground: string) =>
  editSquares(map, list, (s) => ({ ...s, ground }));

/** The squares under a square brush of `size`, dragged from one point to another. */
export function brush(
  map: GameMap,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  size: number,
): Set<number> {
  const out = new Set<number>();
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 2));
  for (let k = 0; k <= n; k++) {
    const x0 = Math.round(x1 + ((x2 - x1) * k) / n - size / 2);
    const y0 = Math.round(y1 + ((y2 - y1) * k) / n - size / 2);
    for (let y = y0; y < y0 + size; y++)
      for (let x = x0; x < x0 + size; x++) if (inside(map, x, y)) out.add(y * map.width + x);
  }
  return out;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The squares between two points, both included, kept on the map. */
export function boxOf(map: GameMap, x1: number, y1: number, x2: number, y2: number): Box {
  const clamp = (n: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(n)));
  const [ax, bx] = [clamp(Math.min(x1, x2), map.width), clamp(Math.max(x1, x2), map.width)];
  const [ay, by] = [clamp(Math.min(y1, y2), map.height), clamp(Math.max(y1, y2), map.height)];
  return { x: ax, y: ay, w: bx - ax + 1, h: by - ay + 1 };
}
export function* inBox(map: GameMap, b: Box): Generator<number> {
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) yield y * map.width + x;
}

/** All squares with the same ground that can be reached without crossing a wall or door. */
export function area(map: GameMap, x: number, y: number): Set<number> {
  const out = new Set<number>();
  if (!inside(map, x, y)) return out;
  const edges = edgesOf(map);
  const from = y * map.width + x;
  const ground = groundOf(map.terrain[from]);
  const todo = [from];
  out.add(from);
  while (todo.length)
    for (const n of steps(edges, map.width, map.height, todo.pop()!, false))
      if (!out.has(n) && groundOf(map.terrain[n]) === ground) {
        out.add(n);
        todo.push(n);
      }
  return out;
}
export const fill = (map: GameMap, x: number, y: number, ground: string) =>
  paint(map, area(map, x, y), ground);

/** Lay a floor with walls around it. Walls inside go, and doors already on its edge stay. */
export function room(map: GameMap, b: Box, ground: string): GameMap {
  let walls = clearInside(map.walls, b.x, b.y, b.w, b.h);
  const [x2, y2] = [b.x + b.w, b.y + b.h];
  for (const on of [
    { x1: b.x, y1: b.y, x2, y2: b.y },
    { x1: b.x, y1: y2, x2, y2 },
    { x1: b.x, y1: b.y, x2: b.x, y2 },
    { x1: x2, y1: b.y, x2, y2 },
  ])
    walls = setLine(walls, on, 'wall', { keepDoors: true });
  return { ...paint(map, inBox(map, b), ground), walls };
}

// ---- size ----------------------------------------------------------------------------------------------

/** What would be cut off by a new size. `dx` and `dy` say how far everything moves. */
export function lost(map: GameMap, width: number, height: number, dx: number, dy: number): string[] {
  const out = (x: number, y: number) => x + dx < 0 || y + dy < 0 || x + dx > width || y + dy > height;
  const count = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  const painted = map.terrain.filter((t, i) => {
    const x = i % map.width;
    return t && (out(x, (i - x) / map.width) || out(x + 1, (i - x) / map.width + 1));
  }).length;
  return [
    ...count(painted, 'painted square', 'painted squares'),
    ...count(
      map.walls.filter((w) => out(w.x1, w.y1) || out(w.x2, w.y2)).length,
      'wall or door',
      'walls or doors',
    ),
    ...count(map.labels.filter((l) => out(l.x, l.y)).length, 'label', 'labels'),
    ...count(map.tokens.filter((t) => out(t.x + 0.4, t.y + 0.4)).length, 'token', 'tokens'),
  ];
}

export function resize(map: GameMap, width: number, height: number, dx = 0, dy = 0): GameMap {
  const terrain = Array.from({ length: width * height }, (_, i) => {
    const x = (i % width) - dx;
    const y = Math.floor(i / width) - dy;
    return inside(map, x, y) ? map.terrain[y * map.width + x]! : '';
  });
  const cut = (n: number, max: number) => Math.min(max, Math.max(0, n));
  const out = (x: number, y: number) => x < 0 || y < 0 || x > width || y > height;
  const next = { ...map, width, height, terrain };
  if (map.fog) {
    const old = seenOf(map.fog, map.terrain.length);
    const seen = Uint8Array.from(terrain, (_, i) => {
      const [x, y] = [(i % width) - dx, Math.floor(i / width) - dy];
      return inside(map, x, y) ? old[y * map.width + x]! : 0;
    });
    next.fog = { ...map.fog, seen: writeSeen(seen) };
  }
  return {
    ...next,
    walls: mergeWalls(
      map.walls.flatMap((w): Wall[] => {
        const [x1, y1, x2, y2] = [w.x1 + dx, w.y1 + dy, w.x2 + dx, w.y2 + dy];
        if (!out(x1, y1) && !out(x2, y2)) return [{ ...w, x1, y1, x2, y2 }];
        // A line along the grid is shortened. It is dropped when its row or column is gone.
        if (y1 === y2 ? y1 < 0 || y1 > height : x1 !== x2 || x1 < 0 || x1 > width) return [];
        return [{ ...w, x1: cut(x1, width), y1: cut(y1, height), x2: cut(x2, width), y2: cut(y2, height) }];
      }),
    ),
    ...(map.paths
      ? {
          paths: cutPaths(
            map.paths.map((p) => ({ ...p, points: p.points.map((n, i) => n + (i % 2 ? dy : dx)) })),
            (x, y) => !out(x, y),
          ),
        }
      : {}),
    labels: map.labels.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })).filter((l) => !out(l.x, l.y)),
    tokens: map.tokens
      .map((t) => ({ ...t, x: t.x + dx, y: t.y + dy }))
      .filter((t) => !out(t.x + 0.4, t.y + 0.4))
      .map((t) => settle(next, t, t.x, t.y)),
  };
}

// ---- tokens --------------------------------------------------------------------------------------------

/** How many squares wide a creature is. Tokens start at the top left square they cover. */
export function sizeInSquares(size: string, feetPerSquare: number): number {
  const feet = { tiny: 2.5, small: 5, large: 10, huge: 15, gargantuan: 20 }[
    size.split(' ')[0]!.toLowerCase()
  ];
  return Math.min(10, Math.max(0.5, Math.round(((feet ?? 5) / feetPerSquare) * 2) / 2));
}
/** Move a token to the nearest place that lines up with the squares and is on the map. */
export function settle(map: Pick<GameMap, 'width' | 'height'>, t: MapToken, x: number, y: number): MapToken {
  const step = t.size < 1 ? 0.5 : 1;
  const fit = (n: number, max: number) =>
    Math.max(0, Math.min(Math.round(n / step) * step, Math.floor(max - t.size)));
  // The smallest tokens share a square, so they may use its far half.
  const half = (n: number, max: number) => Math.max(0, Math.min(Math.round(n * 2) / 2, max - t.size));
  return t.size < 1
    ? { ...t, x: half(x, map.width), y: half(y, map.height) }
    : { ...t, x: fit(x, map.width), y: fit(y, map.height) };
}
/** "Goblin", then "Goblin 2", then "Goblin 3". */
export function nextLabel(tokens: MapToken[], name: string): string {
  const used = new Set(tokens.map((t) => t.label));
  if (!used.has(name) && !used.has(`${name} 1`)) return name;
  let n = 2;
  while (used.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

// ---- the players' view ------------------------------------------------------------------------------------

/**
 * Take out the rooms and corridors that can only be reached through a secret door, because seeing them would give the
 * door away. What players know starts where the characters stand, or else at the stairs up, or else in the largest part.
 * Parts that no door leads to stay, since nothing about them is secret.
 */
function withoutSecretParts(map: GameMap): GameMap {
  const { width, height } = map;
  if (!map.walls.some((w) => w.door === 'secret')) return map;
  const floor = map.terrain.map((t) => !['', 'rock'].includes(groundOf(t)));
  const flood = (walls: Wall[], from: number[]): Set<number> => {
    const edges = edgesOf({ width, height, walls });
    const seen = new Set(from);
    for (const i of seen) for (const n of steps(edges, width, height, i, true)) if (floor[n]) seen.add(n);
    return seen;
  };
  const known = map.walls.map((w) => (w.door === 'secret' ? { ...w, door: undefined } : w));
  let start = map.tokens
    .filter((t) => t.ref?.type === 'character')
    .map((t) => Math.floor(t.y) * width + Math.floor(t.x))
    .filter((i) => floor[i]);
  if (!start.length)
    start = floor.flatMap((f, i) => (f && readSquare(map.terrain[i]!).prop === 'stairs-up' ? [i] : []));
  if (!start.length) {
    const seen = new Set<number>();
    let most = 0;
    for (const [i, f] of floor.entries()) {
      if (!f || seen.has(i)) continue;
      const part = flood(known, [i]);
      for (const n of part) seen.add(n);
      if (part.size > most) [most, start] = [part.size, [i]];
    }
  }
  const shown = flood(known, start);
  const hidden = new Set([...flood(map.walls, start)].filter((i) => !shown.has(i)));
  if (!hidden.size) return map;

  // Make them look like whatever fills the space between the rooms.
  const count = (g: string) => map.terrain.filter((t) => groundOf(t) === g).length;
  const filler = count('') > count('rock') ? '' : 'rock';
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x);
  const inside = (x: number, y: number) => hidden.has(at(Math.floor(x), Math.floor(y)));
  /** A side goes when it borders a hidden square and nothing that is still shown. */
  const keep = (a: number, b: number) =>
    !(hidden.has(a) || hidden.has(b)) || [a, b].some((i) => floor[i] && !hidden.has(i));
  const walls = map.walls.flatMap((w): Wall[] => {
    const level = w.y1 === w.y2;
    if (!level && w.x1 !== w.x2) return inside((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2) ? [] : [w];
    const [from, to] = level ? [w.x1, w.x2].sort((a, b) => a - b) : [w.y1, w.y2].sort((a, b) => a - b);
    const out: Wall[] = [];
    for (let i = Math.floor(from!); i < to!; i++) {
      const [a, b] = [Math.max(from!, i), Math.min(to!, i + 1)];
      const sides = level
        ? [at(i, Math.ceil(w.y1) - 1), at(i, Math.floor(w.y1))]
        : [at(Math.ceil(w.x1) - 1, i), at(Math.floor(w.x1), i)];
      if (keep(sides[0]!, sides[1]!)) out.push(level ? { ...w, x1: a, x2: b } : { ...w, y1: a, y2: b });
    }
    // Leave a wall or door whole when nothing was taken from it.
    return out.length === Math.ceil(to!) - Math.floor(from!) ? [w] : out;
  });
  return {
    ...map,
    terrain: map.terrain.map((t, i) => (hidden.has(i) ? filler : t)),
    walls,
    labels: map.labels.filter((l) => !inside(l.x, l.y)),
    tokens: map.tokens.filter((t) => !inside(t.x, t.y)),
  };
}

/**
 * The map as players may see it. Secret doors become plain wall and are joined to the wall beside them, so nothing
 * in the drawing gives them away, and what lies only behind them is left out. Locked doors look like closed ones.
 */
export function playerMap(all: GameMap, showMonsters: boolean): GameMap {
  const map = withoutSecretParts(all);
  return {
    ...map,
    walls: mergeWalls(
      map.walls.map((w) => {
        if (w.door === 'secret') return { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 };
        return w.door === 'locked' ? { ...w, door: 'closed' } : w;
      }),
    ),
    // Which map a label opens is for the DM alone.
    labels: map.labels.filter((l) => !l.secret).map(({ to: _, ...l }) => l),
    tokens: map.tokens.filter((t) => !t.hidden && (showMonsters || t.party || t.ref?.type === 'character')),
  };
}
