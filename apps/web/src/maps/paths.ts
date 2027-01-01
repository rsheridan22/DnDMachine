// Rivers, roads and borders: lines that run freely over the squares. No page code.
import type { GameMap } from '@dnd/core';
import type { Point } from './measure.ts';

export type Path = NonNullable<GameMap['paths']>[number];
export const PATHS = [
  { key: 'river', name: 'River', help: 'Start at the spring: it gets wider towards the sea.' },
  { key: 'road', name: 'Road', help: 'Select it later to see how long the journey takes.' },
  { key: 'border', name: 'Border', help: 'For kingdoms and their neighbours.' },
] as const;

/** How many squares long it is, all of it or up to one of its points. */
export function lengthOf(points: number[], upTo = points.length / 2 - 1): number {
  let sum = 0;
  for (let i = 1; i <= upTo; i++)
    sum += Math.hypot(points[i * 2]! - points[i * 2 - 2]!, points[i * 2 + 1]! - points[i * 2 - 1]!);
  return sum;
}
/** How far a place is from a line, in squares. */
export function awayFrom({ points: p }: Path, x: number, y: number): number {
  let best = Infinity;
  for (let i = 2; i < p.length; i += 2) {
    const [ax, ay] = [p[i - 2]!, p[i - 1]!];
    const [dx, dy] = [p[i]! - ax, p[i + 1]! - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
/** A line drawn by hand, with no more points than its bends need. */
export function tidy(points: Point[], off = 0.12): number[] {
  const keep = (from: number, to: number): Point[] => {
    let [far, at] = [off, -1];
    for (let i = from + 1; i < to; i++) {
      const line: Path = {
        kind: 'road',
        points: [points[from]!.x, points[from]!.y, points[to]!.x, points[to]!.y],
      };
      const d = awayFrom(line, points[i]!.x, points[i]!.y);
      if (d > far) [far, at] = [d, i];
    }
    return at < 0 ? [points[from]!] : [...keep(from, at), ...keep(at, to)];
  };
  const two = (n: number) => Math.round(n * 100) / 100;
  return [...keep(0, points.length - 1), points.at(-1)!].flatMap((p) => [two(p.x), two(p.y)]);
}
/** The parts of lines that run over certain squares. What is left out can't be worked out from the rest. */
export function cutPaths(paths: Path[], on: (x: number, y: number) => boolean): Path[] {
  return paths.flatMap(({ kind, points: p }) => {
    const out: Path[] = [];
    let run: number[] = [];
    const end = () => {
      if (run.length >= 4) out.push({ kind, points: run });
      run = [];
    };
    for (let i = 0; i < p.length; i += 2) {
      const last = i + 2 >= p.length;
      const [dx, dy] = last ? [0, 0] : [p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!];
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) * 4));
      for (let k = 0; k < (last ? 1 : n); k++) {
        const [x, y] = [p[i]! + (dx * k) / n, p[i + 1]! + (dy * k) / n];
        if (!on(x, y)) end();
        else if (!k || !run.length) run.push(x, y);
        else if (!on(p[i]! + (dx * (k + 1)) / n, p[i + 1]! + (dy * (k + 1)) / n)) run.push(x, y);
      }
    }
    end();
    return out;
  });
}
