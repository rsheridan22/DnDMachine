// Walls, railings and doors as lines on the grid. No page code.
import type { GameMap } from '@dnd/core';

export type Wall = GameMap['walls'][number];
export type Door = NonNullable<Wall['door']>;
export const isWindow = (door: Door | undefined): boolean => !!door?.startsWith('window');
/** Such as "locked door" or "broken window". */
export const doorName = (door: Door): string =>
  ({ window: 'window', 'window-open': 'open or broken window', 'window-shut': 'shuttered window' })[
    door as string
  ] ?? `${door} door`;
/** What a line is, when it isn't plain wall. */
type Style = Door | 'rail' | undefined;
const styleOf = (w: Wall): Style => w.door ?? (w.rail ? 'rail' : undefined);
const styled = (s: Style) => (s === 'rail' ? { rail: true as const } : s ? { door: s } : {});
export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A line along the grid, as a range on one row or column. Null for slanted lines, which only imported files have. */
interface Range {
  across: boolean;
  at: number;
  from: number;
  to: number;
}
function range(w: Line): Range | null {
  if (w.y1 === w.y2) return { across: true, at: w.y1, from: Math.min(w.x1, w.x2), to: Math.max(w.x1, w.x2) };
  if (w.x1 === w.x2) return { across: false, at: w.x1, from: Math.min(w.y1, w.y2), to: Math.max(w.y1, w.y2) };
  return null;
}
const line = (r: Range, from: number, to: number, style?: Style): Wall => ({
  ...(r.across ? { x1: from, y1: r.at, x2: to, y2: r.at } : { x1: r.at, y1: from, x2: r.at, y2: to }),
  ...styled(style),
});

/** What is left of a range after taking others out. */
function without(from: number, to: number, cuts: [number, number][]): [number, number][] {
  const left: [number, number][] = [];
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (b <= from || a >= to) continue;
    if (a > from) left.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < to) left.push([from, to]);
  return left;
}

/** Joins ranges that touch or overlap. */
function join(ranges: [number, number][]): [number, number][] {
  const joined: [number, number][] = [];
  for (const [a, b] of ranges.sort((p, q) => p[0] - q[0])) {
    const last = joined.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else joined.push([a, b]);
  }
  return joined;
}

/** Joins touching and overlapping walls, and cuts walls out from under doors and railings out from under both. The order is always the same. */
export function mergeWalls(walls: Wall[]): Wall[] {
  const lines = new Map<
    string,
    { r: Range; plain: [number, number][]; rails: [number, number][]; doors: [number, number, Door][] }
  >();
  const slanted: Wall[] = [];
  for (const w of walls) {
    const r = range(w);
    if (!r) {
      slanted.push(w);
      continue;
    }
    if (r.from === r.to) continue;
    const k = `${r.across ? 'h' : 'v'}${r.at}`;
    let l = lines.get(k);
    if (!l) lines.set(k, (l = { r, plain: [], rails: [], doors: [] }));
    if (!w.door) (w.rail ? l.rails : l.plain).push([r.from, r.to]);
    else if (!l.doors.some(([a, b]) => a < r.to && b > r.from)) l.doors.push([r.from, r.to, w.door]);
  }
  const out: Wall[] = [];
  const order = [...lines.values()].sort(
    (a, b) => Number(b.r.across) - Number(a.r.across) || a.r.at - b.r.at,
  );
  for (const { r, plain, rails, doors } of order) {
    const walls = join(plain);
    const cuts = doors.map(([a, b]): [number, number] => [a, b]);
    const parts: [number, number, Style?][] = walls.flatMap(([a, b]) => without(a, b, cuts));
    for (const [a, b] of join(rails))
      for (const [from, to] of without(a, b, [...cuts, ...walls])) parts.push([from, to, 'rail']);
    parts.push(...doors);
    for (const [a, b, style] of parts.sort((p, q) => p[0] - q[0])) out.push(line(r, a, b, style));
  }
  return [...out, ...slanted];
}

/** Put a wall, a railing, a door or nothing on a line, replacing what is there. */
export function setLine(
  walls: Wall[],
  on: Line,
  what: 'wall' | 'rail' | Door | null,
  { keepDoors = false } = {},
): Wall[] {
  const r = range(on);
  if (!r)
    return what ? mergeWalls([...walls, { ...on, ...styled(what === 'wall' ? undefined : what) }]) : walls;
  if (r.from === r.to) return walls;
  const rest = walls.flatMap((w): Wall[] => {
    const q = range(w);
    if (!q || q.across !== r.across || q.at !== r.at || q.to <= r.from || q.from >= r.to) return [w];
    if (keepDoors && w.door) return [w];
    return without(q.from, q.to, [[r.from, r.to]]).map(([a, b]) => line(q, a, b, styleOf(w)));
  });
  if (what) rest.push(line(r, r.from, r.to, what === 'wall' ? undefined : what));
  return mergeWalls(rest);
}

/** Take away the walls inside a rectangle, leaving those on its edge. */
export function clearInside(walls: Wall[], x: number, y: number, w: number, h: number): Wall[] {
  return mergeWalls(
    walls.flatMap((wall): Wall[] => {
      const q = range(wall);
      if (!q) return [wall];
      const [lo, hi, a, b] = q.across ? [y, y + h, x, x + w] : [x, x + w, y, y + h];
      if (q.at <= lo || q.at >= hi) return [wall];
      return without(q.from, q.to, [[a, b]]).map(([from, to]) => line(q, from, to, styleOf(wall)));
    }),
  );
}

/** The side of a square nearest to a point, as a line one square long, kept on the map. */
export function nearestEdge(x: number, y: number, width: number, height: number): Line {
  const sx = Math.min(width - 1, Math.max(0, Math.floor(x)));
  const sy = Math.min(height - 1, Math.max(0, Math.floor(y)));
  const [fx, fy] = [x - sx, y - sy];
  const side = [fy, 1 - fy, fx, 1 - fx];
  switch (side.indexOf(Math.min(...side))) {
    case 0:
      return { x1: sx, y1: sy, x2: sx + 1, y2: sy };
    case 1:
      return { x1: sx, y1: sy + 1, x2: sx + 1, y2: sy + 1 };
    case 2:
      return { x1: sx, y1: sy, x2: sx, y2: sy + 1 };
    default:
      return { x1: sx + 1, y1: sy, x2: sx + 1, y2: sy + 1 };
  }
}

export function distanceToLine(w: Line, x: number, y: number): number {
  const [dx, dy] = [w.x2 - w.x1, w.y2 - w.y1];
  const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (y - w.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - w.x1 - t * dx, y - w.y1 - t * dy);
}
/** The wall or door nearest to a point, if one is within `reach` squares. Doors win over walls. */
export function wallAt(walls: Wall[], x: number, y: number, reach: number): Wall | null {
  let best: Wall | null = null;
  let least = reach;
  for (const w of walls) {
    const d = distanceToLine(w, x, y) - (w.door ? 0.05 : 0);
    if (d < least) [best, least] = [w, d];
  }
  return best;
}

/** For each side of each square: 0 nothing, 1 wall, 2 a door that is shut, 3 an open door or window, 4 a railing, 5 glass, 6 shutters. */
export interface Edges {
  /** The side above square (x, y). */
  above(x: number, y: number): number;
  /** The side left of square (x, y). */
  left(x: number, y: number): number;
}
/** What stops light, and so sight. */
export const stopsSight = (e: number): boolean => e === 1 || e === 2 || e === 6;
/** What stops a creature. One that flies gets over a railing. */
export const stopsMoving = (e: number, flies = false): boolean => !!e && e !== 3 && !(flies && e === 4);
/** What stops a spell or a breath: glass too, but not a railing. */
export const stopsAreas = (e: number): boolean => stopsSight(e) || e === 5;
const KINDS: Record<Door, number> = {
  open: 3,
  closed: 2,
  locked: 2,
  secret: 2,
  window: 5,
  'window-open': 3,
  'window-shut': 6,
};
export function edgesOf(map: Pick<GameMap, 'width' | 'height' | 'walls'>): Edges {
  const { width, height } = map;
  const h = new Uint8Array(width * (height + 1));
  const v = new Uint8Array((width + 1) * height);
  for (const w of map.walls) {
    const r = range(w);
    if (!r || !Number.isInteger(r.at)) continue;
    const kind = w.door ? KINDS[w.door] : w.rail ? 4 : 1;
    // A side counts when the wall covers its middle.
    for (let i = Math.ceil(r.from - 0.5); i < r.to - 0.5; i++)
      if (r.across) i < width && (h[r.at * width + i] = kind);
      else i < height && (v[i * (width + 1) + r.at] = kind);
  }
  return {
    above: (x, y) => h[y * width + x] ?? 0,
    left: (x, y) => v[y * (width + 1) + x] ?? 0,
  };
}

/** The squares you can step to from a square. Doors can be passed when `doors` is true. */
export function steps(edges: Edges, width: number, height: number, i: number, doors: boolean): number[] {
  const x = i % width;
  const y = (i - x) / width;
  const open = (e: number) => !e || (doors && (e === 2 || e === 3));
  const out: number[] = [];
  if (y > 0 && open(edges.above(x, y))) out.push(i - width);
  if (y < height - 1 && open(edges.above(x, y + 1))) out.push(i + width);
  if (x > 0 && open(edges.left(x, y))) out.push(i - 1);
  if (x < width - 1 && open(edges.left(x + 1, y))) out.push(i + 1);
  return out;
}

const key = (w: Wall) => `${w.x1},${w.y1},${w.x2},${w.y2},${styleOf(w) ?? ''}`;
/** Walls that are in only one of two lists. */
export function changedWalls(a: Wall[], b: Wall[]): Wall[] {
  if (a === b) return [];
  const ka = new Set(a.map(key));
  const kb = new Set(b.map(key));
  return [...a.filter((w) => !kb.has(key(w))), ...b.filter((w) => !ka.has(key(w)))];
}
