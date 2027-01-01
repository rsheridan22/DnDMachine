// A battle map from rooms, halls and doors that were measured on a picture. No page code.
import type { GameMap } from '@dnd/core';
import { newMap, PROPS, TERRAIN } from '../../maps/model.ts';
import { mergeWalls, setLine, type Line, type Wall } from '../../maps/walls.ts';

type Loose = Record<string, unknown>;
const obj = (x: unknown): Loose => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Loose) : {});
const list = (x: unknown, most: number): Loose[] => (Array.isArray(x) ? x.slice(0, most).map(obj) : []);
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : NaN);
const words = (x: unknown): string =>
  typeof x === 'string' || typeof x === 'number' ? String(x).trim() : '';
const GROUNDS = TERRAIN.flatMap((g) => g.list.map((t) => t.key));

interface Space {
  x: number;
  y: number;
  w: number;
  h: number;
  floor: string;
  key: string;
  shape: [number, number][];
}
function space(s: Loose, or: string): Space | null {
  const shape = (Array.isArray(s.shape) ? s.shape : [])
    .slice(0, 60)
    .map((p): [number, number] => (Array.isArray(p) ? [num(p[0]), num(p[1])] : [NaN, NaN]))
    .filter(([x, y]) => x >= 0 && y >= 0 && x <= 1000 && y <= 1000);
  let [x, y, w, h] = [num(s.x), num(s.y), num(s.w), num(s.h)];
  if (shape.length >= 3) {
    x = Math.min(...shape.map((p) => p[0]));
    y = Math.min(...shape.map((p) => p[1]));
    w = Math.max(...shape.map((p) => p[0])) - x;
    h = Math.max(...shape.map((p) => p[1])) - y;
  }
  if (!(x >= -5 && y >= -5 && w > 0 && h > 0 && x + w <= 1000 && y + h <= 1000)) return null;
  const floor = words(s.floor);
  return {
    ...{ x, y, w, h },
    floor: GROUNDS.includes(floor) ? floor : or,
    key: words(s.key).slice(0, 40),
    shape: shape.length >= 3 ? shape : [],
  };
}
/** Whether a point is inside a shape: a line to the right crosses its sides an odd number of times. */
const within = (shape: [number, number][], x: number, y: number): boolean =>
  shape.reduce((odd, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]!;
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false);

const DOORS = ['open', 'closed', 'locked', 'secret'] as const;
/** Squares of solid ground around the rooms. */
const EDGE = 2;
const WIDEST = 120;

export interface Drawn {
  map: GameMap;
  /** The numbers and names on it. */
  keys: string[];
  /** Spaces that cannot be reached. */
  shut: string[];
}
export function drawMap(input: unknown, name: string): Drawn | null {
  const m = obj(input);
  const halls = list(m.halls, 300).flatMap((s) => space(s, 'stone') ?? []);
  const rooms = list(m.rooms, 300).flatMap((s) => space(s, 'stone') ?? []);
  const all = [...halls, ...rooms];
  if (!rooms.length) return null;
  const left = Math.min(...all.map((s) => s.x));
  const top = Math.min(...all.map((s) => s.y));
  const wide = Math.max(...all.map((s) => s.x + s.w)) - left;
  const high = Math.max(...all.map((s) => s.y + s.h)) - top;
  // Without a believable square, the map is about 30 across.
  let square = num(m.square);
  if (!(square > 0) || Math.max(wide, high) / square < 2) square = Math.max(wide, high) / 30;
  square = Math.max(square, Math.max(wide, high) / WIDEST);
  const col = (x: number) => Math.round((x - left) / square) + EDGE;
  const row = (y: number) => Math.round((y - top) / square) + EDGE;
  const width = Math.max(...all.map((s) => Math.max(col(s.x + s.w), col(s.x) + 1))) + EDGE;
  const height = Math.max(...all.map((s) => Math.max(row(s.y + s.h), row(s.y) + 1))) + EDGE;
  const outside = words(m.outside);
  const feet = num(m.feet);
  const map = newMap(
    name.slice(0, 120),
    width,
    height,
    feet >= 1 && feet <= 100 ? feet : 5,
    GROUNDS.includes(outside) ? outside : 'rock',
  );

  // Who each square belongs to: 0 is outside, 1 a hall, and then each room by itself.
  const owner = new Int32Array(width * height);
  const fill = (s: Space, who: number) => {
    const [x1, y1] = [col(s.x), row(s.y)];
    const [x2, y2] = [Math.max(col(s.x + s.w), x1 + 1), Math.max(row(s.y + s.h), y1 + 1)];
    let squares = 0;
    for (let y = y1; y < y2; y++)
      for (let x = x1; x < x2; x++) {
        const at: [number, number] = [left + (x - EDGE + 0.5) * square, top + (y - EDGE + 0.5) * square];
        if (s.shape.length && !within(s.shape, ...at)) continue;
        owner[y * width + x] = who;
        map.terrain[y * width + x] = s.floor;
        squares++;
      }
    return squares;
  };
  for (const s of halls) fill(s, 1);
  // Large rooms first, so that a closet drawn inside one keeps its squares.
  const order = rooms.map((s, i) => ({ s, who: i + 2 })).sort((a, b) => b.s.w * b.s.h - a.s.w * a.s.h);
  for (const { s, who } of order) if (!fill(s, who)) fill({ ...s, shape: [] }, who);

  const own = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : owner[y * width + x]!;
  // Gaps between the rooms of a house are solid, not a lawn.
  const open = new Set<number>([0]);
  for (const i of open)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const [x, y] = [(i % width) + dx, Math.floor(i / width) + dy];
      if (x >= 0 && y >= 0 && x < width && y < height && !own(x, y)) open.add(y * width + x);
    }
  for (let i = 0; i < owner.length; i++) if (!owner[i] && !open.has(i)) map.terrain[i] = 'rock';

  interface Edge extends Line {
    a: number;
    b: number;
  }
  const edges: Edge[] = [];
  for (let y = 0; y <= height; y++)
    for (let x = 0; x <= width; x++) {
      const here = own(x, y);
      if (here !== own(x - 1, y)) edges.push({ x1: x, y1: y, x2: x, y2: y + 1, a: own(x - 1, y), b: here });
      if (here !== own(x, y - 1)) edges.push({ x1: x, y1: y, x2: x + 1, y2: y, a: own(x, y - 1), b: here });
    }
  let walls: Wall[] = mergeWalls(edges.map(({ x1, y1, x2, y2 }) => ({ x1, y1, x2, y2 })));

  // A door goes to the nearest wall. One between two spaces is more likely than one to the outside.
  const joined = new Map<number, Set<number>>();
  const join = (a: number, b: number) => {
    joined.set(a, (joined.get(a) ?? new Set()).add(b));
    joined.set(b, (joined.get(b) ?? new Set()).add(a));
  };
  for (const d of list(m.doors, 400)) {
    const [x, y] = [(num(d.x) - left) / square + EDGE, (num(d.y) - top) / square + EDGE];
    if (!Number.isFinite(x + y)) continue;
    const far = (e: Edge) =>
      Math.hypot((e.x1 + e.x2) / 2 - x, (e.y1 + e.y2) / 2 - y) + (e.a && e.b ? 0 : 0.8);
    const e = edges.reduce<Edge | null>((p, q) => (!p || far(q) < far(p) ? q : p), null);
    if (!e || far(e) > 3) continue;
    const kind = DOORS.find((k) => k === d.kind) ?? (d.kind === 'gap' ? null : 'closed');
    walls = setLine(walls, e, kind);
    join(e.a, e.b);
  }

  for (const p of list(m.props, 300)) {
    const kind = PROPS.find((k) => k.key === p.kind)?.key;
    const [x, y] = [
      Math.floor((num(p.x) - left) / square) + EDGE,
      Math.floor((num(p.y) - top) / square) + EDGE,
    ];
    if (!kind || !own(x, y)) continue;
    map.terrain[y * width + x] = `${map.terrain[y * width + x]!.split('+')[0]}+${kind}`;
  }

  const labels: GameMap['labels'] = [];
  const shut: string[] = [];
  rooms.forEach((s, i) => {
    const squares: [number, number][] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) if (own(x, y) === i + 2) squares.push([x + 0.5, y + 0.5]);
    if (!squares.length) return;
    if (!joined.has(i + 2)) shut.push(s.key || 'a room without a number');
    if (!s.key) return;
    // The square nearest to the middle, so that the number of a bent room is inside it.
    const mid = [0, 1].map((k) => squares.reduce((n, q) => n + q[k]!, 0) / squares.length);
    const off = (q: [number, number]) => Math.hypot(q[0] - mid[0]!, q[1] - mid[1]!);
    const [x, y] = squares.reduce((p, q) => (off(q) < off(p) ? q : p));
    labels.push({ x, y, text: s.key, secret: true });
  });
  return {
    map: {
      ...map,
      walls,
      labels,
      fog: {
        seen: '0'.repeat(Math.ceil((width * height) / 4)),
        sight: 'line',
        ...(m.dark ? { dark: true } : {}),
      },
    },
    keys: labels.map((l) => l.text),
    shut,
  };
}
