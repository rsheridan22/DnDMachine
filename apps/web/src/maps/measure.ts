// Distances on the grid. No page code.
import type { GameMap } from '@dnd/core';

export interface Point {
  x: number;
  y: number;
}
/** Where a token stands: its top left corner and how many squares wide it is. */
export interface Space extends Point {
  size: number;
}
/** A diagonal square costs the same as a straight one. */
export const squaresBetween = (a: Point, b: Point): number =>
  Math.max(Math.abs(Math.floor(a.x) - Math.floor(b.x)), Math.abs(Math.floor(a.y) - Math.floor(b.y)));

/** Squares from a token to a square: 1 for the squares next to it. */
export function squaresFrom(t: Space, x: number, y: number): number {
  const gap = (n: number, from: number, to: number) => (n < from ? from - n : n >= to ? n - to + 1 : 0);
  const [x0, y0] = [Math.floor(t.x), Math.floor(t.y)];
  return Math.max(gap(x, x0, Math.ceil(t.x + t.size)), gap(y, y0, Math.ceil(t.y + t.size)));
}
/** The squares within a number of feet of a token, without the ones it stands on. */
export function within(map: GameMap, t: Space, feet: number): Set<number> {
  const far = Math.floor(feet / map.feetPerSquare + 1e-9);
  const out = new Set<number>();
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      const d = squaresFrom(t, x, y);
      if (d && d <= far) out.add(y * map.width + x);
    }
  return out;
}
/** Feet from a token to a place such as the corner where a spell bursts. */
export function feetTo(map: GameMap, t: Space, p: Point): number {
  const gap = (n: number, from: number, to: number) => Math.max(from - n, n - to, 0);
  return Math.max(gap(p.x, t.x, t.x + t.size), gap(p.y, t.y, t.y + t.size)) * map.feetPerSquare;
}
