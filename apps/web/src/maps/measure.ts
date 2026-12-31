// Distances and areas of effect, by the 2024 rules on a grid. No page code.
export interface Point {
  x: number;
  y: number;
}
/** A diagonal square costs the same as a straight one. */
export const squaresBetween = (a: Point, b: Point): number =>
  Math.max(Math.abs(Math.floor(a.x) - Math.floor(b.x)), Math.abs(Math.floor(a.y) - Math.floor(b.y)));

export type Shape = 'circle' | 'cone' | 'line' | 'cube';
export interface Template {
  shape: Shape;
  /** In squares, from a corner or the middle of a square. */
  from: Point;
  to: Point;
  /** Radius, length or side in squares. */
  size: number;
}
/** Areas start at a corner or the middle of a square, whichever is nearer. */
export const snap = (p: Point): Point => {
  const corner = { x: Math.round(p.x), y: Math.round(p.y) };
  const middle = { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
  const far = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  return far(corner) <= far(middle) ? corner : middle;
};
export function template(shape: Shape, from: Point, to: Point): Template {
  const [dx, dy] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
  const size = Math.max(1, Math.round(shape === 'cube' ? Math.max(dx, dy) : Math.hypot(dx, dy)));
  return { shape, from, to, size };
}

/** The outline as points, or null for a circle. A cone is as wide as it is far from its start. */
export function outline(t: Template): Point[] | null {
  const { from, size } = t;
  if (t.shape === 'circle') return null;
  if (t.shape === 'cube') {
    const x = from.x + (t.to.x < from.x ? -size : size);
    const y = from.y + (t.to.y < from.y ? -size : size);
    return [from, { x, y: from.y }, { x, y }, { x: from.x, y }];
  }
  const a = t.to.x === from.x && t.to.y === from.y ? 0 : Math.atan2(t.to.y - from.y, t.to.x - from.x);
  const at = (along: number, side: number): Point => ({
    x: from.x + Math.cos(a) * along - Math.sin(a) * side,
    y: from.y + Math.sin(a) * along + Math.cos(a) * side,
  });
  return t.shape === 'cone'
    ? [from, at(size, -size / 2), at(size, size / 2)]
    : [at(0, -0.5), at(size, -0.5), at(size, 0.5), at(0, 0.5)];
}

/** The squares an area covers: those whose middle is inside it. */
export function covered(t: Template, width: number, height: number): Point[] {
  const shape = outline(t);
  const near = 1e-6;
  const has = (x: number, y: number) => {
    if (!shape) return Math.hypot(x - t.from.x, y - t.from.y) <= t.size + near;
    let sign = 0;
    for (const [i, a] of shape.entries()) {
      const b = shape[(i + 1) % shape.length]!;
      const side = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
      if (Math.abs(side) < near) continue;
      if (sign && Math.sign(side) !== sign) return false;
      sign = Math.sign(side);
    }
    return true;
  };
  const r = t.size + 1;
  const out: Point[] = [];
  for (let y = Math.max(0, Math.floor(t.from.y - r)); y < Math.min(height, t.from.y + r); y++)
    for (let x = Math.max(0, Math.floor(t.from.x - r)); x < Math.min(width, t.from.x + r); x++)
      if (has(x + 0.5, y + 0.5)) out.push({ x, y });
  return out;
}
