// Draws the ground of towns and continents. Coasts, woods and roads get smooth edges here, where a battle map follows
// its squares. Buildings get roofs, and a continent gets mountains, trees and waves.
import type { GameMap } from '@dnd/core';
import type { Area, Scene } from './draw.ts';
import { isRoof } from './kinds.ts';
import { groundOf, readSquare } from './model.ts';
import { lengthOf, type Path } from './paths.ts';
import { hash, noise } from './random.ts';
import { shading, texture } from './textures.ts';

type Ctx = CanvasRenderingContext2D;
export interface Roof extends Area {
  ground: string;
}
/** Roofs next to each other are one building. Any other shape than a rectangle becomes several wings. */
export function roofsOf(map: GameMap): Roof[] {
  const { width, height, terrain } = map;
  const used = new Uint8Array(terrain.length);
  const out: Roof[] = [];
  terrain.forEach((t, i) => {
    const ground = groundOf(t);
    if (used[i] || !isRoof(ground)) return;
    const x = i % width;
    const y = (i - x) / width;
    const mine = (a: number, b: number) =>
      a < width && b < height && !used[b * width + a] && groundOf(terrain[b * width + a]) === ground;
    let w = 1;
    while (mine(x + w, y)) w++;
    let h = 1;
    const row = (b: number) => {
      for (let a = x; a < x + w; a++) if (!mine(a, b)) return false;
      return true;
    };
    while (row(y + h)) h++;
    for (let b = y; b < y + h; b++) used.fill(1, b * width + x, b * width + x + w);
    out.push({ x, y, w, h, ground });
  });
  return out;
}
/** Squares with a road or a river, where no mountain or tree may stand on it. */
export function crossed(map: GameMap): Set<number> {
  const out = new Set<number>();
  for (const { points: p } of map.paths ?? [])
    for (let i = 2; i < p.length; i += 2) {
      const [x1, y1, x2, y2] = [p[i - 2]!, p[i - 1]!, p[i]!, p[i + 1]!];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 3));
      for (let k = 0; k <= n; k++)
        out.add(Math.floor(y1 + ((y2 - y1) * k) / n) * map.width + Math.floor(x1 + ((x2 - x1) * k) / n));
    }
  return out;
}

/** From the lowest to the highest ground. */
const ORDER = {
  town: 'deep water ice sand mud dirt grass snow rubble rock'.split(' '),
  continent: 'sea coast swamp plains desert tundra waste forest hills mountains'.split(' '),
};
const WET = new Set(['deep', 'water', 'ice', 'sea', 'coast']);
/** In towns these follow the squares. */
const STRAIGHT = (g: string) => ['', 'cobble', 'wood', 'field', 'stone'].includes(g) || isRoof(g);
/** Pieces of a square that edges are made of. */
const R = 4;

export function drawLand(ctx: Ctx, scene: Scene, a: Area, px: number, grid: boolean): void {
  const { map } = scene;
  const { width, height } = map;
  const land = map.kind === 'continent';
  const x0 = Math.max(0, a.x - 1);
  const y0 = Math.max(0, a.y - 1);
  const x1 = Math.min(width, a.x + a.w + 1);
  const y1 = Math.min(height, a.y + a.h + 1);
  const order = ORDER[land ? 'continent' : 'town'];
  const middle = order.indexOf(land ? 'plains' : 'dirt') + 1;
  /** -1 for ground that is drawn square by square, and 0 for blank paper. */
  const level = (g: string) => {
    if (land ? g === '' : STRAIGHT(g)) return land ? 0 : -1;
    return order.indexOf(g) + 1 || middle;
  };
  const ground = (x: number, y: number) =>
    groundOf(map.terrain[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]);
  const pattern = (key: string) => ctx.createPattern(texture(key, px), 'repeat')!;
  const all = (fill: string | CanvasPattern) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px);
  };
  all(pattern(''));

  // At each corner of the small pieces: the four squares around it and how near they are.
  const [W, H] = [(x1 - x0) * R + 1, (y1 - y0) * R + 1];
  const levels = new Int8Array(W * H * 4);
  const weights = new Float32Array(W * H * 4);
  const rough = new Float32Array(W * H);
  const found = new Map<number, string>();
  for (let y = y0 - 1; y <= y1; y++)
    for (let x = x0 - 1; x <= x1; x++) {
      const g = ground(x, y);
      const l = level(g);
      if (l > 0 && !found.has(l)) found.set(l, g);
    }
  const wild = land ? 0.62 : 0.34;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const [x, y] = [x0 + i / R, y0 + j / R];
      const [u, v] = [x - 0.5, y - 0.5];
      const [cx, cy] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [u - cx, v - cy];
      const k = (j * W + i) * 4;
      let total = 0;
      for (let q = 0; q < 4; q++) {
        const [qx, qy] = [q & 1, q >> 1];
        const l = level(ground(cx + qx, cy + qy));
        const w = l < 0 ? 0 : (qx ? fx : 1 - fx) * (qy ? fy : 1 - fy);
        levels[k + q] = l;
        weights[k + q] = w;
        total += w;
      }
      if (total) for (let q = 0; q < 4; q++) weights[k + q]! /= total;
      rough[j * W + i] =
        (noise(x * 1.1, y * 1.1, 4096, 31) * 0.6 + noise(x * 2.7, y * 2.7, 4096, 32) * 0.4 - 0.5) * wild;
    }
  const value = new Float32Array(W * H);
  const outline = (at: number) => {
    for (let n = 0; n < W * H; n++) {
      let sum = 0;
      for (let q = n * 4; q < n * 4 + 4; q++) if (levels[q]! >= at) sum += weights[q]!;
      value[n] = sum <= 0 || sum >= 0.999 ? sum - 0.5 : sum - 0.5 + rough[n]!;
    }
    const inner = new Path2D();
    const edge = new Path2D();
    const s = px / R;
    for (let j = 0; j < H - 1; j++) {
      let run = -1;
      const close = (i: number) => {
        if (run >= 0) inner.rect(x0 * px + run * s, y0 * px + j * s, (i - run) * s, s);
        run = -1;
      };
      for (let i = 0; i < W - 1; i++) {
        const n = j * W + i;
        const v = [value[n]!, value[n + 1]!, value[n + W + 1]!, value[n + W]!];
        const inside = v.filter((t) => t > 0).length;
        if (inside === 4) {
          if (run < 0) run = i;
          continue;
        }
        close(i);
        if (!inside) continue;
        const points: [number, number, number][] = [];
        for (let q = 0; q < 4; q++) {
          const [p, r] = [v[q]!, v[(q + 1) % 4]!];
          const [ax, ay] = [q === 1 || q === 2 ? 1 : 0, q >= 2 ? 1 : 0];
          const [bx, by] = [q === 0 || q === 1 ? 1 : 0, q === 1 || q === 2 ? 1 : 0];
          if (p > 0) points.push([ax, ay, 0]);
          if (p > 0 !== r > 0) {
            const t = p / (p - r);
            points.push([ax + (bx - ax) * t, ay + (by - ay) * t, p > 0 ? 1 : 2]);
          }
        }
        const place = ([x, y]: [number, number, number]) =>
          [x0 * px + (i + x) * s, y0 * px + (j + y) * s] as const;
        points.forEach((p, q) => (q ? inner.lineTo(...place(p)) : inner.moveTo(...place(p))));
        inner.closePath();
        points.forEach((p, q) => {
          const next = points[(q + 1) % points.length]!;
          if (p[2] !== 1 || next[2] !== 2) return;
          edge.moveTo(...place(p));
          edge.lineTo(...place(next));
        });
      }
      close(W - 1);
    }
    return { inner, edge };
  };
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  let dry = false;
  const line = (edge: Path2D, colour: string, wide: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(0.6, wide * px);
    ctx.stroke(edge);
  };
  for (const [at, g] of [...found].sort(([p], [q]) => p - q)) {
    const { inner, edge } = outline(at);
    const shore = !dry && !WET.has(g);
    if (shore) {
      dry = true;
      if (land) {
        line(edge, 'rgba(226,240,232,.2)', 0.95);
        line(edge, 'rgba(232,244,236,.28)', 0.5);
      } else line(edge, 'rgba(235,250,248,.4)', 0.3);
    }
    ctx.fillStyle = pattern(g);
    ctx.fill(inner);
    if (shore) line(edge, land ? 'rgba(58,38,22,.9)' : 'rgba(60,44,26,.55)', land ? 0.075 : 0.07);
    else if (!WET.has(g)) line(edge, land ? 'rgba(74,58,30,.16)' : 'rgba(50,40,20,.22)', 0.06);
  }
  ctx.restore();

  if (!land) drawStraight(ctx, map, [x0, y0, x1, y1], px, pattern);

  const light = ctx.createPattern(shading(), 'repeat')!;
  light.setTransform(new DOMMatrix().scale(px / 4));
  all(light as unknown as CanvasPattern);
  if (grid) {
    ctx.fillStyle = land ? 'rgba(40,26,14,.13)' : 'rgba(20,12,16,.14)';
    const thick = Math.max(1, Math.round(px / 64));
    for (let x = x0; x <= x1; x++) ctx.fillRect(x * px - (thick >> 1), y0 * px, thick, (y1 - y0) * px);
    for (let y = y0; y <= y1; y++) ctx.fillRect(x0 * px, y * px - (thick >> 1), (x1 - x0) * px, thick);
  }
  ctx.save();
  ctx.scale(px, px);
  for (const p of map.paths ?? []) drawPath(ctx, p);
  if (land)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x;
        const s = readSquare(map.terrain[i]!);
        if (!s.prop && !scene.crossed.has(i)) drawSign(ctx, s.ground, x, y, px);
      }
  for (const r of scene.roofs)
    if (r.x < x1 && r.y < y1 && r.x + r.w > x0 && r.y + r.h > y0) drawRoof(ctx, r, px);
  ctx.restore();
}

/** Streets, bridges and fields, which follow the squares. */
function drawStraight(
  ctx: Ctx,
  map: GameMap,
  [x0, y0, x1, y1]: [number, number, number, number],
  px: number,
  pattern: (key: string) => CanvasPattern,
): void {
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= map.width || y >= map.height ? null : groundOf(map.terrain[y * map.width + x]);
  for (const g of ['field', 'cobble', 'stone', 'wood']) {
    const shape = new Path2D();
    const edge = new Path2D();
    let any = false;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        if (at(x, y) !== g) continue;
        any = true;
        shape.rect(x * px, y * px, px, px);
        for (const [dx, dy] of [
          [0, -1],
          [1, 0],
          [0, 1],
          [-1, 0],
        ] as const) {
          const b = at(x + dx, y + dy);
          if (b === null || b === g || (g !== 'wood' && b === 'wood')) continue;
          const [ax, ay] = [x + (dx > 0 || dy > 0 ? 1 : 0), y + (dy > 0 || dx < 0 ? 1 : 0)];
          edge.moveTo(ax * px, ay * px);
          edge.lineTo((ax - dy) * px, (ay + dx) * px);
        }
      }
    if (!any) continue;
    ctx.save();
    if (g === 'wood') {
      ctx.shadowColor = 'rgba(6,16,26,.6)';
      ctx.shadowBlur = px * 0.25;
      ctx.shadowOffsetY = px * 0.1;
    }
    ctx.fillStyle = pattern(g);
    ctx.fill(shape);
    ctx.restore();
    ctx.lineCap = 'square';
    ctx.strokeStyle = g === 'field' ? 'rgba(66,52,22,.5)' : 'rgba(34,24,16,.5)';
    ctx.lineWidth = px * (g === 'field' ? 0.05 : 0.08);
    ctx.stroke(edge);
  }
}

const ROOF: Record<string, [light: string, dark: string, line: string, ridge: string]> = {
  'roof-tile': ['#c26a47', '#8d4029', '#5a2415', '#dd9270'],
  'roof-slate': ['#7f8b99', '#54606f', '#2e3641', '#a5b0bc'],
  'roof-thatch': ['#cfae68', '#9c7d3f', '#64491d', '#e6cd90'],
  'roof-wood': ['#a07a52', '#6f4f32', '#3c2716', '#bf9b72'],
};
function drawRoof(ctx: Ctx, r: Roof, px: number): void {
  const [light, dark, ink, ridge] = ROOF[r.ground] ?? ROOF['roof-tile']!;
  const e = 0.1;
  const [x, y, w, h] = [r.x + e, r.y + e, r.w - 2 * e, r.h - 2 * e];
  const level = w >= h;
  const half = (level ? h : w) / 2;
  // Larger and square houses have a roof that slopes on all four sides.
  const hip = Math.abs(w - h) < 1.1 || hash(r.x, r.y, 51) < 0.4 ? half * 0.9 : 0;
  ctx.save();
  ctx.shadowColor = 'rgba(12,6,14,.6)';
  ctx.shadowBlur = px * 0.3;
  ctx.shadowOffsetX = px * 0.12;
  ctx.shadowOffsetY = px * 0.16;
  ctx.fillStyle = dark;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  const [ax, ay, bx, by] = level
    ? [x + hip, y + half, x + w - hip, y + half]
    : [x + half, y + hip, x + half, y + h - hip];
  const face = (colour: string, ...p: number[]) => {
    ctx.beginPath();
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i]!, p[i + 1]!);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  };
  if (level) face(light, x, y, x + w, y, bx, by, ax, ay);
  else face(light, x, y, ax, ay, bx, by, x, y + h);
  if (hip) {
    if (level) {
      face(light, x, y, ax, ay, x, y + h);
      face('rgba(255,240,210,.14)', x, y, ax, ay, x, y + h);
      face('rgba(20,8,8,.16)', x + w, y, x + w, y + h, bx, by);
    } else {
      face(light, x, y, x + w, y, ax, ay);
      face('rgba(255,240,210,.14)', x, y, x + w, y, ax, ay);
      face('rgba(20,8,8,.16)', x, y + h, x + w, y + h, bx, by);
    }
  }
  if (px >= 12) {
    // Rows of tiles.
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    for (let d = 0.22; d < half * 2 - 0.1; d += 0.22) {
      const cut = hip * (1 - Math.abs(d - half) / half);
      if (level) {
        ctx.moveTo(x + cut, y + d);
        ctx.lineTo(x + w - cut, y + d);
      } else {
        ctx.moveTo(x + d, y + cut);
        ctx.lineTo(x + d, y + h - cut);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = ridge;
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  if (hip)
    for (const [cx, cy, near] of [
      [x, y, true],
      [x + w, y, !level],
      [x, y + h, level],
      [x + w, y + h, false],
    ] as const) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(near ? ax : bx, near ? ay : by);
    }
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 0.07;
  ctx.strokeRect(x, y, w, h);
  if (hash(r.x, r.y, 52) < 0.6 && Math.max(w, h) > 1.7) {
    const along = 0.25 + hash(r.x, r.y, 53) * 0.5;
    const [cx, cy] = level ? [x + w * along, y + half * 0.62] : [x + half * 0.62, y + h * along];
    ctx.fillStyle = '#4b3a34';
    ctx.fillRect(cx - 0.16, cy - 0.16, 0.34, 0.34);
    ctx.fillStyle = '#17100f';
    ctx.fillRect(cx - 0.07, cy - 0.07, 0.16, 0.16);
  }
}

/** A bend goes through the middle of each side, so that points on squares still give a flowing line. */
function bend(ctx: Ctx, p: number[], from = 0, to = p.length / 2 - 1): void {
  const x = (i: number) => p[i * 2]!;
  const y = (i: number) => p[i * 2 + 1]!;
  const last = p.length / 2 - 1;
  const mid = (i: number): [number, number] =>
    i <= 0 ? [x(0), y(0)] : i > last ? [x(last), y(last)] : [(x(i - 1) + x(i)) / 2, (y(i - 1) + y(i)) / 2];
  ctx.moveTo(...mid(from));
  for (let i = from; i <= to; i++) ctx.quadraticCurveTo(x(i), y(i), ...mid(i + 1));
}
export const INK = { river: '#3f86a3', road: '#7a4a22', border: '#9b2d2a' };
export function drawPath(ctx: Ctx, path: Path, chosen = false): void {
  const { points: p, kind } = path;
  const last = p.length / 2 - 1;
  const draw = (colour: string, wide: number, dash: number[] = []) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.setLineDash(dash);
    ctx.beginPath();
    bend(ctx, p);
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  if (chosen) {
    draw('#1d1720', 0.5);
    draw('#f2c230', 0.38);
  }
  if (kind === 'river') {
    // Narrow at the spring and wider towards the sea.
    for (const [colour, more] of [
      ['rgba(30,60,80,.75)', 0.07],
      [INK.river, 0],
    ] as const)
      for (let i = 0; i <= last; i++) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 0.07 + 0.15 * Math.min(1, lengthOf(p, i) / 14) + more;
        ctx.beginPath();
        bend(ctx, p, i, i);
        ctx.stroke();
      }
  } else if (kind === 'road') {
    draw('rgba(246,232,196,.8)', 0.2);
    draw(INK.road, 0.1, [0.26, 0.2]);
  } else {
    draw('rgba(250,236,206,.5)', 0.24);
    draw(INK.border, 0.1, [0.5, 0.22, 0.02, 0.22]);
  }
  ctx.restore();
}

/** Mountains, trees and the like: a sign for the ground of one square of a continent. */
function drawSign(ctx: Ctx, ground: string, x: number, y: number, px: number): void {
  const r = (n: number) => hash(x, y, 60 + n);
  const ink = 'rgba(58,40,24,.85)';
  ctx.save();
  ctx.translate(x + 0.5 + (r(0) - 0.5) * 0.3, y + 0.5 + (r(1) - 0.5) * 0.3);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(0.045, 0.6 / px);
  const arc = (ax: number, ay: number, w: number, h: number) => {
    ctx.beginPath();
    ctx.moveTo(ax - w, ay);
    ctx.quadraticCurveTo(ax, ay - h * 2, ax + w, ay);
  };
  switch (ground) {
    case 'mountains': {
      const s = 0.72 + r(2) * 0.5;
      const top: [number, number] = [(r(3) - 0.5) * 0.15, -0.72 * s];
      const [l, b] = [0.52 * s, 0.36];
      const ridge: [number, number] = [top[0] + 0.1 * s, -0.12 * s];
      const foot: [number, number] = [-0.02, b];
      ctx.beginPath();
      ctx.moveTo(-l, b);
      ctx.lineTo(-l * 0.42, -0.2 * s);
      ctx.lineTo(...top);
      ctx.lineTo(l * 0.5, -0.14 * s);
      ctx.lineTo(l, b);
      ctx.closePath();
      ctx.fillStyle = '#d9cdb4';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(...top);
      ctx.lineTo(...ridge);
      ctx.lineTo(...foot);
      ctx.lineTo(l, b);
      ctx.lineTo(l * 0.5, -0.14 * s);
      ctx.closePath();
      ctx.fillStyle = '#85735c';
      ctx.fill();
      if (s > 0.9) {
        ctx.beginPath();
        ctx.moveTo(...top);
        ctx.lineTo(top[0] - 0.19 * s, -0.42 * s);
        ctx.lineTo(top[0] - 0.05 * s, -0.48 * s);
        ctx.lineTo(top[0] + 0.05 * s, -0.38 * s);
        ctx.lineTo(top[0] + 0.19 * s, -0.47 * s);
        ctx.closePath();
        ctx.fillStyle = '#fbf8f0';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(-l, b);
      ctx.lineTo(-l * 0.42, -0.2 * s);
      ctx.lineTo(...top);
      ctx.lineTo(l * 0.5, -0.14 * s);
      ctx.lineTo(l, b);
      ctx.stroke();
      break;
    }
    case 'hills':
      for (const [dx, dy, s] of [
        [-0.16, 0, 0.9],
        [0.2, 0.18, 0.7],
      ] as const) {
        const w = (0.25 + r(2) * 0.1) * s;
        arc(dx, dy, w, w * 0.85);
        ctx.fillStyle = '#c9b87c';
        ctx.fill();
        ctx.stroke();
      }
      break;
    case 'forest':
      for (const [k, dx, dy] of [
        [0, -0.2, -0.12],
        [1, 0.2, -0.06],
        [2, -0.06, 0.16],
        [3, 0.3, 0.24],
      ] as const) {
        if (k === 3 && r(5) < 0.5) continue;
        const s = 0.15 + r(6 + k) * 0.06;
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx, dy + s * 1.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(dx, dy, s, 0, 7);
        ctx.fillStyle = '#4d7040';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(dx - s * 0.28, dy - s * 0.3, s * 0.5, 0, 7);
        ctx.fillStyle = 'rgba(160,190,104,.65)';
        ctx.fill();
      }
      break;
    case 'swamp':
      ctx.strokeStyle = 'rgba(44,62,38,.8)';
      ctx.beginPath();
      for (const d of [-0.14, 0, 0.14]) {
        ctx.moveTo(d * 0.5, 0.1);
        ctx.lineTo(d * 1.3, -0.16 + Math.abs(d) * 0.5);
      }
      ctx.moveTo(-0.3, 0.13);
      ctx.lineTo(0.28, 0.13);
      ctx.moveTo(-0.08, 0.24);
      ctx.lineTo(0.16, 0.24);
      ctx.stroke();
      break;
    case 'desert':
      if (r(2) > 0.7) break;
      ctx.strokeStyle = 'rgba(138,96,44,.7)';
      arc(0, 0, 0.3, 0.11);
      ctx.stroke();
      arc(0.2, 0.17, 0.2, 0.08);
      ctx.stroke();
      break;
    case 'tundra':
      if (r(2) > 0.35) break;
      ctx.strokeStyle = 'rgba(96,112,128,.6)';
      arc(0, 0, 0.24, 0.07);
      ctx.stroke();
      break;
    case 'waste':
      if (r(2) > 0.5) break;
      ctx.strokeStyle = 'rgba(60,40,36,.6)';
      ctx.beginPath();
      ctx.moveTo(-0.24, -0.06);
      ctx.lineTo(-0.06, 0.04);
      ctx.lineTo(0.02, -0.05);
      ctx.lineTo(0.22, 0.08);
      ctx.moveTo(-0.06, 0.04);
      ctx.lineTo(-0.1, 0.2);
      ctx.stroke();
      break;
    case 'plains':
      if (r(2) > 0.22) break;
      ctx.strokeStyle = 'rgba(92,98,48,.6)';
      ctx.beginPath();
      for (const d of [-0.08, 0, 0.08]) {
        ctx.moveTo(d, 0.06);
        ctx.lineTo(d * 1.8, -0.08 + Math.abs(d));
      }
      ctx.stroke();
      break;
    case 'sea':
      if (r(2) > 0.09) break;
      ctx.strokeStyle = 'rgba(224,238,236,.5)';
      for (const dy of [0, 0.14]) {
        ctx.beginPath();
        ctx.moveTo(-0.3 + dy, dy);
        ctx.quadraticCurveTo(-0.15 + dy, dy - 0.13, dy, dy);
        ctx.quadraticCurveTo(0.15 + dy, dy - 0.13, 0.3 + dy, dy);
        ctx.stroke();
      }
      break;
  }
  ctx.restore();
}
