// Draws a map: ground, walls and objects in `drawGround`, tokens and labels in `drawTop`. The screen, the exported
// image, the thumbnails and the printout all use these two functions, so they always look the same.
import type { GameMap, MapToken } from '@dnd/core';
import { drawFog } from './fog-draw.ts';
import { kindOf, type MapKind } from './kinds.ts';
import { crossed, drawLand, roofsOf, type Roof } from './land.ts';
import { readSquare } from './model.ts';
import { drawProp } from './props.ts';
import { hash, noise } from './random.ts';
import { canvas, forget, shading, texture } from './textures.ts';
import { edgesOf, isWindow, type Door, type Edges, type Wall } from './walls.ts';

type Ctx = CanvasRenderingContext2D;
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A map with what drawing needs worked out once. */
export interface Scene {
  map: GameMap;
  edges: Edges;
  roofs: Roof[];
  crossed: Set<number>;
}
export const sceneOf = (map: GameMap): Scene => ({
  map,
  edges: edgesOf(map),
  roofs: map.kind ? roofsOf(map) : [],
  crossed: crossed(map),
});

/** From the lowest to the highest: later ones spill over the edges of earlier ones. "?" is unknown ground. */
const ORDER = 'pit lava deep water ice wood stone cobble ? dirt mud sand snow grass rubble rock'.split(' ');
const LEVEL = new Map(ORDER.map((k, i) => [k, i + 1]));
const level = (ground: string) => (ground === '' ? 0 : (LEVEL.get(ground) ?? LEVEL.get('?')!));
const STRAIGHT = new Set(['', 'pit', 'wood', 'stone', 'cobble', '?']);
const SUNKEN = new Set(['pit', 'lava', 'deep', 'water']);

/** How far ground spills over a line at a place along it. The same place always gives the same answer. */
const spill = (along: number, line: number, across: boolean) =>
  0.05 + 0.2 * noise(along * 2.4 + line * 7.3, line * 3.1 + (across ? 0.5 : 40.5), 4096, 77);

export function drawGround(ctx: Ctx, scene: Scene, a: Area, px: number, grid: boolean): void {
  const { map } = scene;
  const { width, height } = map;
  // One square more on each side, so that spills and shadows from next door are there.
  const x0 = Math.max(0, a.x - 1);
  const y0 = Math.max(0, a.y - 1);
  const x1 = Math.min(width, a.x + a.w + 1);
  const y1 = Math.min(height, a.y + a.h + 1);
  ctx.save();
  ctx.translate(-a.x * px, -a.y * px);
  ctx.beginPath();
  ctx.rect(a.x * px, a.y * px, a.w * px, a.h * px);
  ctx.clip();

  if (map.kind) drawLand(ctx, scene, a, px, grid);
  else drawFloor(ctx, scene, [x0, y0, x1, y1], px, grid);

  ctx.scale(px, px);
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const s = readSquare(map.terrain[y * width + x] ?? '');
      if (s.prop) drawProp(ctx, s.prop, s.turn, x, y, px);
    }
  const near = map.walls.filter(
    (w) =>
      Math.min(w.x1, w.x2) <= x1 &&
      Math.max(w.x1, w.x2) >= x0 &&
      Math.min(w.y1, w.y2) <= y1 &&
      Math.max(w.y1, w.y2) >= y0,
  );
  // The wall of a town is thicker than that of a room.
  drawWalls(ctx, near, px, map.kind ? 0.42 : THICK);
  ctx.restore();
}

/** The ground of a battle map. It keeps to the squares. */
function drawFloor(
  ctx: Ctx,
  { map, edges }: Scene,
  [x0, y0, x1, y1]: [number, number, number, number],
  px: number,
  grid: boolean,
): void {
  const { width, height } = map;
  const ground = (x: number, y: number) => readSquare(map.terrain[y * width + x] ?? '').ground;
  /** The ground across a side, or null at a wall, a door or the end of the map. */
  const beyond = (x: number, y: number, dx: number, dy: number): string | null => {
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) return null;
    const wall = dy ? edges.above(x, dy > 0 ? y + 1 : y) : edges.left(dx > 0 ? x + 1 : x, y);
    return wall ? null : ground(nx, ny);
  };

  const kinds = new Map<string, [number, number][]>();
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const g = ground(x, y);
      let list = kinds.get(g);
      if (!list) kinds.set(g, (list = []));
      list.push([x, y]);
    }
  const pattern = (key: string) => ctx.createPattern(texture(key, px), 'repeat')!;
  ctx.fillStyle = pattern('');
  ctx.fillRect(x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px);

  const wet = new Path2D();
  const order = [...kinds].filter(([g]) => g).sort(([p], [q]) => level(p) - level(q) || (p < q ? -1 : 1));
  for (const [g, list] of order) {
    const mine = level(g);
    const shape = new Path2D();
    const border = new Path2D();
    /** Where higher, dry ground meets sunken ground. */
    const rim = new Path2D();
    const square = new Path2D();
    const add = (x: number, y: number, end: number) => {
      for (const p of [shape, square]) p.rect(x * px, y * px, (end - x) * px, px);
    };
    let run: [number, number, number] | null = null;
    for (const [x, y] of list) {
      if (run && run[1] === y && run[2] === x) run[2]++;
      else {
        if (run) add(...run);
        run = [x, y, x + 1];
      }
    }
    if (run) add(...run);
    const soft = !STRAIGHT.has(g) && LEVEL.has(g);
    const over = (x: number, y: number, dx: number, dy: number) => {
      const b = beyond(x, y, dx, dy);
      return b !== null && b !== g && level(b) < mine;
    };
    for (const [x, y] of list)
      for (const [dx, dy] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const) {
        const b = beyond(x, y, dx, dy);
        if (b === null || b === g) continue;
        // The side, clockwise round the square.
        const [ax, ay] = [x + (dx > 0 || dy > 0 ? 1 : 0), y + (dy > 0 || dx < 0 ? 1 : 0)];
        const [tx, ty] = [-dy, dx];
        for (const p of level(b) > mine && (g === 'pit' || !SUNKEN.has(b)) ? [border, rim] : [border]) {
          p.moveTo(ax * px, ay * px);
          p.lineTo((ax + tx) * px, (ay + ty) * px);
        }
        if (!soft || level(b) > mine) continue;
        const across = dy !== 0;
        const at = across ? ay : ax;
        const reach = (t: number) => spill(across ? ax + tx * t : ay + ty * t, at, across);
        const corner = (s: number) => over(x, y, s * tx, s * ty);
        // Close up only where the same ground goes on but a wall stops it from spilling.
        const open = (s: number) =>
          beyond(x, y, s * tx, s * ty) !== g || beyond(x + s * tx, y + s * ty, dx, dy) !== null;
        const open0 = open(-1);
        const open1 = open(1);
        shape.moveTo(ax * px, ay * px);
        for (let k = 0; k <= 6; k++) {
          const t = k / 6;
          const d = reach(t) * (open0 ? 1 : Math.min(1, t * 3)) * (open1 ? 1 : Math.min(1, (1 - t) * 3));
          shape.lineTo((ax + tx * t + dx * d) * px, (ay + ty * t + dy * d) * px);
        }
        shape.lineTo((ax + tx) * px, (ay + ty) * px);
        shape.closePath();
        if (corner(1)) {
          // Round off the corner between this side and the next one.
          const [cx, cy] = [ax + tx, ay + ty];
          const d1 = reach(1);
          const d2 = spill(across ? cy : cx, across ? cx : cy, !across);
          shape.moveTo(cx * px, cy * px);
          shape.lineTo((cx + dx * d1) * px, (cy + dy * d1) * px);
          shape.quadraticCurveTo(
            (cx + dx * d1 + tx * d2) * px,
            (cy + dy * d1 + ty * d2) * px,
            (cx + tx * d2) * px,
            (cy + ty * d2) * px,
          );
          shape.closePath();
        }
      }

    const rock = g === 'rock';
    ctx.save();
    if (soft && !SUNKEN.has(g)) {
      ctx.save();
      ctx.clip(wet);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(235,250,248,.42)';
      ctx.lineWidth = px * 0.16;
      ctx.stroke(shape);
      ctx.restore();
      ctx.shadowColor = rock ? 'rgba(8,4,10,.75)' : 'rgba(14,8,6,.5)';
      ctx.shadowBlur = px * (rock ? 0.4 : 0.14);
      ctx.shadowOffsetX = px * (rock ? 0.05 : 0.01);
      ctx.shadowOffsetY = px * (rock ? 0.09 : 0.03);
    }
    ctx.fillStyle = pattern(g);
    ctx.fill(shape);
    ctx.restore();
    if (SUNKEN.has(g)) {
      if (g !== 'pit' && g !== 'lava') wet.addPath(shape);
      ctx.save();
      ctx.clip(square);
      ctx.strokeStyle =
        g === 'pit' ? 'rgba(0,0,0,.95)' : g === 'lava' ? 'rgba(40,8,0,.7)' : 'rgba(4,26,44,.6)';
      ctx.lineWidth = px * 0.05;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = px * (g === 'pit' ? 0.6 : 0.32);
      ctx.shadowOffsetY = px * 0.06;
      ctx.stroke(rim);
      ctx.restore();
      if (g === 'pit')
        for (const [x, y] of list) {
          const b = beyond(x, y, 0, -1);
          if (b === null || b === 'pit') continue;
          // The far side of the pit catches some light.
          const face = ctx.createLinearGradient(0, y * px, 0, (y + 0.5) * px);
          face.addColorStop(0, 'rgba(142,120,100,.95)');
          face.addColorStop(1, 'rgba(60,48,44,0)');
          ctx.fillStyle = face;
          ctx.fillRect(x * px, y * px, px, px * 0.5);
          ctx.fillStyle = 'rgba(20,12,12,.4)';
          for (let k = 0; k < 5; k++)
            ctx.fillRect(
              (x + hash(x * 5 + k, y, 3)) * px,
              y * px,
              px * 0.03,
              px * (0.2 + 0.25 * hash(x * 5 + k, y, 4)),
            );
        }
    }
    if (!soft) {
      ctx.strokeStyle = 'rgba(26,18,14,.6)';
      ctx.lineWidth = px * 0.045;
      ctx.stroke(border);
    }
  }

  // Slow changes of light over the whole map.
  const light = ctx.createPattern(shading(), 'repeat')!;
  light.setTransform(new DOMMatrix().scale(px / 4));
  ctx.fillStyle = light;
  ctx.fillRect(x0 * px, y0 * px, (x1 - x0) * px, (y1 - y0) * px);

  if (grid) {
    ctx.fillStyle = `rgba(20,12,16,${px < 16 ? 0.13 : 0.24})`;
    const thick = Math.max(1, Math.round(px / 48));
    for (let x = x0; x <= x1; x++) ctx.fillRect(x * px - (thick >> 1), y0 * px, thick, (y1 - y0) * px);
    for (let y = y0; y <= y1; y++) ctx.fillRect(x0 * px, y * px - (thick >> 1), (x1 - x0) * px, thick);
  }
}

const THICK = 0.2;
const DARK = '#2b2320';
function drawWalls(ctx: Ctx, walls: Wall[], px: number, thick: number): void {
  const plain = walls.filter((w) => !w.door && !w.rail);
  drawRails(
    ctx,
    walls.filter((w) => w.rail && !w.door),
    px,
  );
  const line = (colour: string, width: number) => {
    ctx.lineCap = 'square';
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const w of plain) {
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
    }
    ctx.stroke();
  };
  // A wide soft shadow, then a close one towards the lower right.
  ctx.save();
  for (const [colour, blur, x, y] of [
    ['rgba(8,3,12,.5)', 0.55, 0.06, 0.1],
    ['rgba(8,3,12,.6)', 0.12, 0.05, 0.08],
  ] as const) {
    ctx.shadowColor = colour;
    ctx.shadowBlur = px * blur;
    ctx.shadowOffsetX = px * x;
    ctx.shadowOffsetY = px * y;
    line(DARK, thick + 0.05);
  }
  ctx.restore();

  for (const w of walls) if (w.door) drawDoor(ctx, w, px);

  ctx.save();
  line(DARK, thick + 0.05);
  line('#b3a793', thick - 0.03);
  // Blocks. Their size and shade depend only on where they are, so a hidden door leaves no trace.
  const half = (thick - 0.03) / 2;
  for (const w of plain) {
    if (w.x1 !== w.x2 && w.y1 !== w.y2) continue;
    const across = w.y1 === w.y2;
    const at = across ? w.y1 : w.x1;
    const from = across ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2);
    const to = across ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
    const rect = (a: number, b: number, s0: number, s1: number) =>
      across ? ctx.fillRect(a, at + s0, b - a, s1 - s0) : ctx.fillRect(at + s0, a, s1 - s0, b - a);
    for (let k = Math.floor(from * 2); k < to * 2; k++) {
      const n = hash(k, Math.round(at * 8) * 2 + (across ? 1 : 0), 9);
      ctx.fillStyle =
        n > 0.5 ? `rgba(255,246,224,${(n - 0.5) * 0.55})` : `rgba(48,36,34,${(0.5 - n) * 0.55})`;
      rect(Math.max(from, k / 2), Math.min(to, (k + 1) / 2), -half, half);
      const joint = k / 2 + (n - 0.5) * 0.16;
      if (px >= 24 && joint > from + 0.08 && joint < to - 0.08) {
        ctx.fillStyle = 'rgba(48,38,34,.55)';
        rect(joint - 0.012, joint + 0.012, -half, half);
      }
    }
    if (px >= 16) {
      ctx.fillStyle = 'rgba(255,250,232,.4)';
      rect(from - half, to + half, -half, -half + 0.03);
      ctx.fillStyle = 'rgba(40,28,28,.28)';
      rect(from - half, to + half, half - 0.035, half);
    }
  }
  ctx.restore();
}

/** Railings from above: a thin wooden handrail on posts. Walls are drawn over their ends. */
function drawRails(ctx: Ctx, rails: Wall[], px: number): void {
  if (!rails.length) return;
  const line = (colour: string, width: number, shift = 0) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const w of rails) {
      ctx.moveTo(w.x1 + shift, w.y1 + shift);
      ctx.lineTo(w.x2 + shift, w.y2 + shift);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.shadowColor = 'rgba(8,3,12,.6)';
  ctx.shadowBlur = px * 0.1;
  ctx.shadowOffsetX = px * 0.05;
  ctx.shadowOffsetY = px * 0.08;
  line('#2f1a0b', 0.12);
  ctx.shadowColor = 'transparent';
  line('#c08a4e', 0.07);
  line('rgba(255,226,176,.55)', 0.018, -0.02);
  // Posts at both ends and at every half square between, larger on the lines of the grid.
  for (const w of rails) {
    const long = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const n = Math.max(1, Math.round(long * 2));
    for (let i = 0; i <= n; i++) {
      const [x, y] = [w.x1 + ((w.x2 - w.x1) * i) / n, w.y1 + ((w.y2 - w.y1) * i) / n];
      const r = i % 2 ? 0.065 : 0.1;
      ctx.fillStyle = '#2f1a0b';
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = '#d9a765';
      ctx.fillRect(x - r + 0.025, y - r + 0.025, r * 2 - 0.05, r * 2 - 0.05);
    }
  }
  ctx.restore();
}

/** A window in a wall that runs from (0, 0) to (long, 0): a sill as wide as the wall, and what stands on it. */
function drawWindow(
  ctx: Ctx,
  kind: Door,
  long: number,
  px: number,
  rect: (colour: string, x: number, y: number, wide: number, high: number) => void,
  shadow: (on: boolean) => void,
): void {
  const half = THICK / 2;
  shadow(true);
  rect(DARK, 0, -half - 0.025, long, THICK + 0.05);
  shadow(false);
  rect('#e6dfd0', 0, -half + 0.01, long, THICK - 0.02);
  const [a, b] = [0.15, long - 0.15];
  if (kind === 'window-shut') {
    rect('#371d0c', a, -0.075, b - a, 0.15);
    for (let x = a + 0.02; x < b - 0.03; x += 0.08)
      rect('#9a6031', x, -0.055, Math.min(0.06, b - 0.02 - x), 0.11);
  } else {
    // Glass is a bright blue line. Without it, the dark opening shows, and a few splinters.
    rect('#22384a', a, -0.06, b - a, 0.12);
    if (kind === 'window') {
      rect('#8fd0ee', a, -0.04, b - a, 0.08);
      rect('rgba(255,255,255,.75)', a, -0.032, b - a, 0.022);
      const panes = Math.max(2, Math.round(long * 2));
      for (let i = 1; i < panes; i++) rect('#3b2210', a + ((b - a) * i) / panes - 0.018, -0.06, 0.036, 0.12);
    } else {
      ctx.fillStyle = '#a9def5';
      for (const [x, y, s] of [
        [a, -0.06, 0.13],
        [b, 0.06, -0.13],
        [a + (b - a) * 0.42, 0.06, -0.07],
        [a + (b - a) * 0.6, -0.06, 0.08],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x + s * 0.2, y + Math.sign(s) * 0.11);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  for (const x of [a - 0.05, b]) rect('#3b2210', x, -half + 0.01, 0.05, THICK - 0.02);
  if (px >= 16) rect('rgba(40,28,28,.28)', 0, half - 0.04, long, 0.03);
}

function drawDoor(ctx: Ctx, w: Wall, px: number): void {
  const long = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
  if (!long) return;
  const angle = Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
  const shadow = (on: boolean) => {
    ctx.shadowColor = on ? 'rgba(8,3,12,.6)' : 'transparent';
    ctx.shadowBlur = px * 0.16;
    ctx.shadowOffsetX = px * 0.05;
    ctx.shadowOffsetY = px * 0.08;
  };
  const rect = (colour: string, x: number, y: number, wide: number, high: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, wide, high);
  };
  ctx.save();
  ctx.translate(w.x1, w.y1);
  ctx.rotate(angle);
  if (w.door === 'secret') {
    // Only the DM sees this: wall in another colour with an S on it.
    shadow(true);
    rect('#3a2350', 0, -THICK / 2 - 0.025, long, THICK + 0.05);
    shadow(false);
    rect('#a98cc4', 0, -THICK / 2 + 0.015, long, THICK - 0.03);
    for (let x = 0.06; x < long - 0.05; x += 0.16) rect('#6d4c8d', x, -THICK / 2 + 0.015, 0.07, THICK - 0.03);
    ctx.translate(long / 2, 0);
    ctx.rotate(-angle);
    ctx.beginPath();
    ctx.arc(0, 0, 0.2, 0, 7);
    ctx.fillStyle = '#3a2350';
    ctx.fill();
    ctx.lineWidth = 0.03;
    ctx.strokeStyle = '#e9dcf5';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Browsers round tiny font sizes, so the letter is drawn larger and shrunk.
    ctx.scale(0.01, 0.01);
    ctx.font = "800 29px 'Alegreya Sans', sans-serif";
    ctx.fillText('S', 0, 1.5);
    ctx.restore();
    return;
  }
  if (isWindow(w.door)) {
    drawWindow(ctx, w.door!, long, px, rect, shadow);
    ctx.restore();
    return;
  }
  // The threshold, then one leaf, or two for a wide door.
  rect('rgba(40,28,24,.55)', 0, -0.05, long, 0.1);
  const leaf = (length: number) => {
    shadow(true);
    rect('#371d0c', 0, -0.085, length, 0.17);
    shadow(false);
    rect('#9a6031', 0.025, -0.06, length - 0.05, 0.12);
    rect('rgba(255,214,160,.35)', 0.025, -0.06, length - 0.05, 0.028);
    for (const t of [0.22, 0.72]) rect('#34302f', length * t, -0.075, 0.055, 0.15);
  };
  const leaves = long >= 1.75 ? 2 : 1;
  for (let i = 0; i < leaves; i++) {
    ctx.save();
    if (i) {
      ctx.translate(long, 0);
      ctx.scale(-1, 1);
    }
    ctx.translate(0.09, 0);
    if (w.door === 'open') ctx.rotate(1.25);
    leaf(long / leaves - (leaves === 1 ? 0.18 : 0.1));
    ctx.restore();
  }
  for (const x of [0, long]) {
    shadow(true);
    rect(DARK, x - 0.14, -0.15, 0.28, 0.3);
    shadow(false);
    rect('#cdc2ae', x - 0.105, -0.115, 0.21, 0.23);
  }
  if (w.door === 'locked') {
    ctx.translate(long / 2, 0);
    ctx.rotate(-angle);
    ctx.lineWidth = 0.045;
    ctx.strokeStyle = '#2b1c05';
    ctx.beginPath();
    ctx.arc(0, -0.06, 0.075, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-0.13, -0.06, 0.26, 0.21, 0.03);
    ctx.fillStyle = '#f2c230';
    ctx.fill();
    ctx.lineWidth = 0.025;
    ctx.stroke();
    rect('#2b1c05', -0.018, 0, 0.036, 0.09);
  }
  ctx.restore();
}

// ---- tokens and labels -------------------------------------------------------------------------------------

const FONT = "'Alegreya Sans', Candara, sans-serif";
/** The letters in the middle of a token, such as "G2" for "Goblin 2". */
export function initials(label: string): string {
  const words = label
    .replace(/\(.*\)/, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const number = words.length > 1 && /^\d+$/.test(words.at(-1)!) ? words.pop()! : '';
  const first = (s = '') => [...s][0]?.toUpperCase() ?? '';
  if (number) return first(words[0]) + number;
  return words.length > 1
    ? first(words[0]) + first(words.at(-1))
    : [...(words[0] ?? '')].slice(0, 2).join('');
}
export function tokenColour(ref: MapToken['ref']): string {
  if (!ref) return '#7a6a3a';
  let h = 2166136261;
  for (const c of ref.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  // Characters are green to blue, monsters red to purple.
  const turn = (h >>> 8) % 100;
  return ref.type === 'character'
    ? `hsl(${165 + turn * 0.65} 55% 34%)`
    : `hsl(${(320 + turn * 0.7) % 360} 55% 36%)`;
}

export function drawToken(ctx: Ctx, t: MapToken, px: number, chosen = false): void {
  const r = (t.size * px) / 2;
  const x = t.x * px + r;
  const y = t.y * px + r;
  const disc = (part: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.arc(x, y, r * part, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  ctx.save();
  ctx.shadowColor = 'rgba(5,0,10,.65)';
  ctx.shadowBlur = px * 0.16;
  ctx.shadowOffsetX = px * 0.04;
  ctx.shadowOffsetY = px * 0.08;
  disc(0.92, '#1d1720');
  ctx.shadowColor = 'transparent';
  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  const [light, dark] = {
    none: ['#ffffff', '#b9b2a5'],
    character: ['#fff3c4', '#b8892a'],
    monster: ['#e8e4ea', '#7d7783'],
  }[t.party ? 'character' : (t.ref?.type ?? 'none')] as [string, string];
  rim.addColorStop(0, light);
  rim.addColorStop(1, dark);
  disc(0.88, rim);
  disc(0.72, t.party ? '#1f6b52' : tokenColour(t.ref));
  const shine = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r * 0.75);
  shine.addColorStop(0, 'rgba(255,255,255,.3)');
  shine.addColorStop(1, 'rgba(0,0,0,.25)');
  disc(0.72, shine);
  const text = initials(t.label);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${r * (text.length > 2 ? 0.62 : 0.82)}px ${FONT}`;
  if (r > 5) ctx.fillText(text, x, y + r * 0.05, r * 1.3);
  if (chosen) {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.98, 0, 7);
    ctx.lineWidth = Math.max(3, px * 0.07);
    ctx.strokeStyle = '#f2c230';
    ctx.stroke();
  }
  ctx.restore();
}
/** Names go under tokens when there is space for them. `small` is the least text height in pixels. */
function drawName(ctx: Ctx, t: MapToken, px: number, small: number): void {
  const size = Math.max(small, px * 0.24);
  if (!t.label || px < size * 2.4) return;
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const max = Math.max(px * 1.9, t.size * px * 1.2);
  let text = t.label;
  while (text.length > 3 && ctx.measureText(text).width > max) text = `${text.slice(0, -2).trimEnd()}…`;
  const [x, y] = [(t.x + t.size / 2) * px, (t.y + t.size) * px - size * 0.15];
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.3;
  ctx.strokeStyle = 'rgba(24,16,26,.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#fff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

type Label = GameMap['labels'][number];
const LABEL = { battle: 0.42, town: 0.72, continent: 0.6 };
/** The size and lines of a label in pixels. */
export function labelBox(ctx: Ctx, l: Label, px: number, small: number, kind: MapKind = 'battle') {
  const big = l.big ? 1.45 : 1;
  const size = Math.max(small, px * LABEL[kind]) * big;
  ctx.font = `${l.big ? 'italic ' : ''}700 ${size}px ${FONT}`;
  ctx.letterSpacing = `${l.big ? size * 0.1 : 0}px`;
  const max = Math.max(px * 7, size * 12);
  const lines: string[] = [];
  // A label that opens another map has an arrow. Players never get that.
  for (const word of `${l.text}${l.to ? ' ↗' : ''}`.split(/\s+/)) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && ctx.measureText(longer).width <= max) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  const w = Math.max(...lines.map((s) => ctx.measureText(s).width), size * 0.6) + size * 0.8;
  const h = lines.length * size * 1.1 + size * 0.3;
  return { size, lines, w, h };
}
export function drawLabel(
  ctx: Ctx,
  l: Label,
  px: number,
  small: number,
  chosen = false,
  kind: MapKind = 'battle',
): void {
  ctx.save();
  const { size, lines, w, h } = labelBox(ctx, l, px, small, kind);
  const [x, y] = [l.x * px, l.y * px];
  const write = (draw: (s: string, x: number, y: number) => void) =>
    lines.forEach((s, i) => draw(s, x, y + (i - (lines.length - 1) / 2) * size * 1.1 + size * 0.06));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if ((kind === 'continent' || l.big) && !l.secret) {
    // Lettering straight on the map, as on a drawn one.
    if (chosen) {
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, size * 0.3);
      ctx.lineWidth = Math.max(3, size * 0.16);
      ctx.strokeStyle = '#f2c230';
      ctx.stroke();
    }
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.3;
    ctx.strokeStyle = l.big ? 'rgba(250,243,224,.6)' : 'rgba(250,243,224,.88)';
    write((...a) => ctx.strokeText(...a));
    ctx.fillStyle = l.big ? '#4a2f18' : '#22150a';
    write((...a) => ctx.fillText(...a));
    return ctx.restore();
  }
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, size * 0.3);
  ctx.fillStyle = l.secret ? 'rgba(58,35,80,.93)' : 'rgba(250,243,224,.9)';
  ctx.fill();
  if (l.secret) ctx.setLineDash([size * 0.25, size * 0.18]);
  ctx.strokeStyle = l.secret ? '#d9c4ee' : 'rgba(70,48,24,.75)';
  ctx.lineWidth = Math.max(1, size * 0.07);
  ctx.stroke();
  ctx.setLineDash([]);
  if (chosen) {
    ctx.lineWidth = Math.max(3, size * 0.16);
    ctx.strokeStyle = '#f2c230';
    ctx.stroke();
  }
  ctx.fillStyle = l.secret ? '#fff' : '#2a1b0c';
  write((...a) => ctx.fillText(...a));
  ctx.restore();
}

export interface Chosen {
  token?: string;
  label?: number;
}
export function drawTop(ctx: Ctx, map: GameMap, px: number, small: number, chosen: Chosen = {}): void {
  // Large creatures first, so that small ones standing in front of them can be seen.
  const tokens = [...map.tokens].sort((a, b) => b.size - a.size);
  for (const t of tokens) drawToken(ctx, t, px, t.id === chosen.token);
  for (const t of tokens) drawName(ctx, t, px, small);
  map.labels.forEach((l, i) => drawLabel(ctx, l, px, small, i === chosen.label, kindOf(map)));
}

/** Draw part of a map on a new canvas, with its fog when that gets a colour. Works in pieces, so that the page stays responsive on large maps. */
export async function picture(
  map: GameMap,
  a: Area,
  px: number,
  grid: boolean,
  small = 0,
  fog = '',
): Promise<HTMLCanvasElement> {
  const [out, ctx] = canvas(a.w * px, a.h * px);
  const scene = sceneOf(map);
  const step = Math.max(1, Math.floor(512 / px));
  let last = performance.now();
  for (let y = 0; y < a.h; y += step)
    for (let x = 0; x < a.w; x += step) {
      const [w, h] = [Math.min(step, a.w - x), Math.min(step, a.h - y)];
      const [piece, p] = canvas(w * px, h * px);
      drawGround(p, scene, { x: a.x + x, y: a.y + y, w, h }, px, grid);
      ctx.drawImage(piece, x * px, y * px);
      if (performance.now() - last > 40) {
        await new Promise((r) => setTimeout(r));
        last = performance.now();
      }
    }
  ctx.translate(-a.x * px, -a.y * px);
  if (fog) drawFog(ctx, map, px, fog);
  drawTop(ctx, map, px, small);
  return out;
}
export { forget };
