// What can be seen from where. Walls, doors that are not open and solid rock block the view. Railings do not. No page code.
import type { GameMap, MapToken } from '@dnd/core';
import type { Point } from './measure.ts';
import { solid } from './kinds.ts';
import { groundOf } from './model.ts';
import { footprint } from './reach.ts';
import { edgesOf, type Edges } from './walls.ts';

/**
 * Whether a straight line from a place to the middle of square (bx, by) is free. It follows the line from square to
 * square. A line exactly through a corner gets past when either way round that corner is free. `rails` makes railings
 * count as walls, for the way somebody walked.
 */
export function clear(
  map: GameMap,
  edges: Edges,
  from: Point,
  bx: number,
  by: number,
  rails = false,
): boolean {
  const [dx, dy] = [bx + 0.5 - from.x, by + 0.5 - from.y];
  const [sx, sy] = [Math.sign(dx), Math.sign(dy)];
  const shut = (e: number) => e === 1 || e === 2 || (rails && e === 4);
  // The last square may be rock: its near face can be seen.
  const rock = (x: number, y: number) =>
    !(x === bx && y === by) && solid(groundOf(map.terrain[y * map.width + x]));
  const across = (x: number, y: number) => shut(edges.left(sx > 0 ? x + 1 : x, y));
  const along = (x: number, y: number) => shut(edges.above(x, sy > 0 ? y + 1 : y));
  // From a corner or a side, the line starts in the square it is heading into.
  const first = (n: number, s: number) => (Number.isInteger(n) && s < 0 ? n - 1 : Math.floor(n));
  let x = first(from.x, sx);
  let y = first(from.y, sy);
  while (x !== bx || y !== by) {
    // How far along the line the next upright and the next level grid line are.
    const tx = x === bx ? Infinity : ((sx > 0 ? x + 1 : x) - from.x) / dx;
    const ty = y === by ? Infinity : ((sy > 0 ? y + 1 : y) - from.y) / dy;
    if (Math.abs(tx - ty) < 1e-9) {
      const one = !across(x, y) && !along(x + sx, y) && !rock(x + sx, y);
      const two = !along(x, y) && !across(x, y + sy) && !rock(x, y + sy);
      if (!one && !two) return false;
      x += sx;
      y += sy;
    } else if (tx < ty) {
      if (across(x, y)) return false;
      x += sx;
    } else {
      if (along(x, y)) return false;
      y += sy;
    }
    if (rock(x, y)) return false;
  }
  return true;
}

/** Squares a token can see, looking from the middle of every square it covers; up to a distance, or any distance. */
export function sight(map: GameMap, token: MapToken, feet = Infinity): Set<number> {
  const edges = edgesOf(map);
  const r = feet / map.feetPerSquare;
  const out = new Set<number>();
  for (const from of footprint(map, token.x, token.y, token.size)) {
    const ax = from % map.width;
    const ay = (from - ax) / map.width;
    out.add(from);
    for (let y = Math.max(0, Math.ceil(ay - r)); y <= Math.min(map.height - 1, ay + r); y++)
      for (let x = Math.max(0, Math.ceil(ax - r)); x <= Math.min(map.width - 1, ax + r); x++) {
        const i = y * map.width + x;
        // Half a square more, so that the edge of the circle looks round.
        if (out.has(i) || Math.hypot(x - ax, y - ay) > r + 0.5) continue;
        if (clear(map, edges, { x: ax + 0.5, y: ay + 0.5 }, x, y)) out.add(i);
      }
  }
  return out;
}

/** Whether one token sees any part of another. */
export const sees = (map: GameMap, seen: Set<number>, other: MapToken): boolean =>
  footprint(map, other.x, other.y, other.size).some((i) => seen.has(i));
