// Areas of effect: which squares a cone, line, cube, sphere, cylinder or emanation covers. No page code.
import type { GameMap, MapToken } from '@dnd/core';
import type { Point, Space } from './measure.ts';
import { footprint } from './reach.ts';
import { clear } from './sight.ts';
import { stopsAreas, type Edges } from './walls.ts';

export const GRID_RULE =
  'A square counts when its middle is inside the area. Areas start at the corner or side of a square and are stopped by walls, shut doors, shut windows and solid rock. A diagonal square counts the same as a straight one.';

export type Kind = 'cone' | 'line' | 'cube' | 'sphere' | 'cylinder' | 'emanation';
/** Lengths are in feet. `size` is the radius, the length of a cone or line, or the side of a cube. */
export interface Shape {
  kind: Kind;
  size: number;
  /** Only for lines. */
  width?: number;
  /** Only for cylinders. It is shown but has no effect on a flat map. */
  high?: number;
}
export const shapeName = (s: Shape): string =>
  s.kind === 'line'
    ? `${s.size}-foot-long, ${s.width ?? 5}-foot-wide line`
    : s.kind === 'cylinder'
      ? `${s.size}-foot-radius${s.high ? `, ${s.high}-foot-high` : ''} cylinder`
      : `${s.size}-foot${s.kind === 'sphere' ? '-radius' : ''} ${s.kind}`;

/** An area in its place. Lengths are in squares. */
export interface Placed {
  kind: Kind;
  /** The point of origin, moved a hair towards its caster so that it lies on their side of a wall. */
  origin: Point;
  /** The outline, or null for a round area. */
  outline: Point[] | null;
  round?: { x0: number; y0: number; x1: number; y1: number; r: number };
}

/** The corner nearest to a point, or the middle of its square if that is nearer. */
export const snap = (p: Point): Point => {
  const corner = { x: Math.round(p.x), y: Math.round(p.y) };
  const middle = { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
  const far = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  return far(corner) <= far(middle) ? corner : middle;
};
const toward = (p: Point, q: Point): Point => {
  const d = Math.hypot(q.x - p.x, q.y - p.y);
  return d < 0.01 ? p : { x: p.x + ((q.x - p.x) / d) * 0.01, y: p.y + ((q.y - p.y) / d) * 0.01 };
};

/** A cone or a line from a point. A cone is as wide at any place as it is far from its start. */
function pointed(kind: 'cone' | 'line', from: Point, to: Point, size: number, width: number): Point[] {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const at = (along: number, side: number): Point => ({
    x: from.x + Math.cos(a) * along - Math.sin(a) * side,
    y: from.y + Math.sin(a) * along + Math.cos(a) * side,
  });
  return kind === 'cone'
    ? [from, at(size, -size / 2), at(size, size / 2)]
    : [at(0, -width / 2), at(size, -width / 2), at(size, width / 2), at(0, width / 2)];
}
const box = (x: number, y: number, n: number): Point[] => [
  { x, y },
  { x: x + n, y },
  { x: x + n, y: y + n },
  { x, y: y + n },
];

/** The corner or the middle of a side of a token's space that lies most in the direction of a point. */
export function exit(t: Space, to: Point): Point {
  const [cx, cy, h] = [t.x + t.size / 2, t.y + t.size / 2, t.size / 2];
  const d = Math.hypot(to.x - cx, to.y - cy) || 1;
  const [ux, uy] = [(to.x - cx) / d, (to.y - cy) / d];
  let best = { x: cx + h, y: cy };
  let most = -Infinity;
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1]) {
      if (!x && !y) continue;
      const dot = (x * ux + y * uy) / Math.hypot(x, y);
      if (dot > most + 1e-9) [best, most] = [{ x: cx + x * h, y: cy + y * h }, dot];
    }
  return best;
}

/**
 * Put a creature's area on the map, aimed at a point. Cones, lines and cubes from the creature itself start at the
 * edge of its space. `atPoint` is for areas that appear at a chosen point within range.
 */
export function aim(shape: Shape, feetPerSquare: number, t: Space, to: Point, atPoint: boolean): Placed {
  const size = shape.size / feetPerSquare;
  const middle = { x: t.x + t.size / 2, y: t.y + t.size / 2 };
  switch (shape.kind) {
    case 'emanation':
      return {
        kind: shape.kind,
        origin: middle,
        outline: null,
        round: { x0: t.x, y0: t.y, x1: t.x + t.size, y1: t.y + t.size, r: size },
      };
    case 'sphere':
    case 'cylinder': {
      const p = { x: Math.round(to.x), y: Math.round(to.y) };
      return {
        kind: shape.kind,
        origin: toward(p, middle),
        outline: null,
        round: { x0: p.x, y0: p.y, x1: p.x, y1: p.y, r: size },
      };
    }
    case 'cube': {
      let x = Math.round(to.x - size / 2);
      let y = Math.round(to.y - size / 2);
      if (!atPoint) {
        // Against the side of the creature that faces the point, sliding along it with the pointer.
        const [dx, dy] = [to.x - middle.x, to.y - middle.y];
        const slide = (n: number, from: number) => Math.min(from + t.size, Math.max(from - size, n));
        if (Math.abs(dx) >= Math.abs(dy)) {
          x = dx < 0 ? t.x - size : t.x + t.size;
          y = slide(y, t.y);
        } else {
          y = dy < 0 ? t.y - size : t.y + t.size;
          x = slide(x, t.x);
        }
      }
      const near = {
        x: Math.min(x + size, Math.max(x, middle.x)),
        y: Math.min(y + size, Math.max(y, middle.y)),
      };
      return { kind: shape.kind, origin: toward(near, middle), outline: box(x, y, size) };
    }
    default: {
      const from = exit(t, to);
      const far = Math.hypot(to.x - middle.x, to.y - middle.y) || 1;
      // Keep the direction from the middle of the creature to the pointer.
      const ahead = { x: from.x + (to.x - middle.x) / far, y: from.y + (to.y - middle.y) / far };
      if (to.x === middle.x && to.y === middle.y) ahead.x = from.x + 1;
      return {
        kind: shape.kind,
        origin: toward(from, middle),
        outline: pointed(shape.kind, from, ahead, size, (shape.width ?? 5) / feetPerSquare),
      };
    }
  }
}

/** An area drawn by hand from one place to another. Its size, rounded to whole squares, is how far it was dragged. */
export function byHand(
  kind: 'cone' | 'line' | 'cube' | 'sphere',
  pressed: Point,
  to: Point,
): { placed: Placed; size: number } {
  // A line starts at the edge of the square that was pressed, as it would from a creature standing there.
  const square = { x: Math.floor(pressed.x), y: Math.floor(pressed.y), size: 1 };
  const middle = { x: square.x + 0.5, y: square.y + 0.5 };
  const from = kind === 'line' ? exit(square, to) : snap(pressed);
  const start = kind === 'line' ? middle : from;
  const [dx, dy] = [to.x - start.x, to.y - start.y];
  const size = Math.max(
    1,
    Math.round(kind === 'cube' ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy)),
  );
  const origin = toward(from, kind === 'line' ? middle : pressed);
  if (kind === 'sphere')
    return {
      size,
      placed: {
        kind,
        origin,
        outline: null,
        round: { x0: from.x, y0: from.y, x1: from.x, y1: from.y, r: size },
      },
    };
  const outline =
    kind === 'cube'
      ? box(dx < 0 ? from.x - size : from.x, dy < 0 ? from.y - size : from.y, size)
      : pointed(kind, from, { x: from.x + (dx || dy ? dx : 1), y: from.y + dy }, size, 1);
  return { size, placed: { kind, origin, outline } };
}

/** Whether a place is inside an area, its edge included. */
export function inArea(a: Placed, x: number, y: number): boolean {
  if (a.round) {
    const { x0, y0, x1, y1, r } = a.round;
    return Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(y0 - y, y - y1, 0)) <= r + 1e-6;
  }
  let sign = 0;
  const o = a.outline ?? [];
  for (const [i, p] of o.entries()) {
    const q = o[(i + 1) % o.length]!;
    const side = (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
    if (Math.abs(side) < 1e-6) continue;
    if (sign && Math.sign(side) !== sign) return false;
    sign = Math.sign(side);
  }
  return o.length > 0;
}

/** The squares an area covers. An emanation leaves out the creature it comes from and is measured from all its squares. */
export function covered(map: GameMap, edges: Edges, a: Placed): Set<number> {
  const points = a.round
    ? [
        { x: a.round.x0 - a.round.r, y: a.round.y0 - a.round.r },
        { x: a.round.x1 + a.round.r, y: a.round.y1 + a.round.r },
      ]
    : a.outline!;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let from = [a.origin];
  let own = new Set<number>();
  if (a.kind === 'emanation' && a.round) {
    own = new Set(footprint(map, a.round.x0, a.round.y0, a.round.x1 - a.round.x0));
    from = [...own].map((i) => ({ x: (i % map.width) + 0.5, y: Math.floor(i / map.width) + 0.5 }));
  }
  const out = new Set<number>();
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(map.height, Math.max(...ys)); y++)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(map.width, Math.max(...xs)); x++) {
      const i = y * map.width + x;
      if (
        !own.has(i) &&
        inArea(a, x + 0.5, y + 0.5) &&
        from.some((p) => clear(map, edges, p, x, y, stopsAreas))
      )
        out.add(i);
    }
  return out;
}

/** The tokens with any of their squares in an area. */
export const caught = (map: GameMap, squares: Set<number>, but = ''): MapToken[] =>
  map.tokens.filter((t) => t.id !== but && footprint(map, t.x, t.y, t.size).some((i) => squares.has(i)));
