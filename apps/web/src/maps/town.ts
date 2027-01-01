// A random town to start from: streets, buildings, perhaps a river or harbour and a wall with gates. The same settings
// always give the same town. No page code.
import type { GameMap } from '@dnd/core';
import { isRoof } from './kinds.ts';
import { newMap, type Box } from './model.ts';
import { Names } from './names.ts';
import { noise, random, seedFrom } from './random.ts';
import { mergeWalls, setLine, type Line, type Wall } from './walls.ts';

export interface TownOptions {
  seed: string;
  name?: string;
  size: 'village' | 'town' | 'city';
  water: 'none' | 'river' | 'harbour';
  walls: boolean;
}
const SIZE = {
  village: { w: 56, h: 42, core: 0.62, lot: 6, fill: 0.55, street: 1, block: 12, places: 6 },
  town: { w: 84, h: 62, core: 0.66, lot: 5, fill: 0.86, street: 2, block: 13, places: 10 },
  city: { w: 124, h: 92, core: 0.76, lot: 5, fill: 0.95, street: 2, block: 14, places: 16 },
};
const PLACES = [
  'Town hall',
  'Smithy',
  'General store',
  'Stables',
  'Healer',
  'Guard house',
  'Bakery',
  'Tailor',
  'Curiosity shop',
  'Brewery',
  'Library',
  'Guild hall',
  'Alchemist',
  'Bathhouse',
  'Carpenter',
];

export function generateTown(o: TownOptions): GameMap {
  const at = SIZE[o.size];
  const { w: W, h: H } = at;
  const rnd = random(seedFrom(`${o.seed} town`));
  const pick = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const chance = (p: number) => rnd() < p;
  const names = new Names(rnd);
  const noiseSeed = Math.floor(rnd() * 1e6);
  const t: string[] = Array(W * H).fill('grass');
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const get = (x: number, y: number) => (inside(x, y) ? t[y * W + x]! : '');
  const set = (x: number, y: number, v: string) => inside(x, y) && (t[y * W + x] = v);
  const wet = (v: string) => v === 'water' || v === 'deep';
  const wave = (n: number, k: number) => noise(n / 11, k, 4096, noiseSeed) - 0.5;
  const street = o.size === 'village' ? 'dirt' : 'cobble';

  // The built-up part, a little off the middle. A harbour lies at the bottom.
  const cw = Math.round(W * at.core);
  const ch = Math.round(H * at.core * (o.water === 'harbour' ? 0.92 : 1));
  const core: Box = {
    x: Math.round((W - cw) / 2) + pick(-2, 2),
    y: o.water === 'harbour' ? Math.round(H * 0.84) - ch : Math.round((H - ch) / 2) + pick(-1, 1),
    w: cw,
    h: ch,
  };
  const end = { x: core.x + core.w, y: core.y + core.h };

  if (o.water === 'harbour')
    for (let x = 0; x < W; x++) {
      const shore = Math.round(end.y + 1.5 + wave(x, 3) * 3);
      for (let y = shore; y < H; y++) set(x, y, y < shore + 1 ? 'sand' : y < shore + 4 ? 'water' : 'deep');
    }
  if (o.water === 'river') {
    const from = core.x + core.w * (chance(0.5) ? 0.27 : 0.73);
    const wide = o.size === 'village' ? 3 : 5;
    for (let y = 0; y < H; y++) {
      const x0 = Math.round(from - wide / 2 + wave(y, 5) * 9);
      for (let k = 0; k < wide; k++) set(x0 + k, y, k && k < wide - 1 ? 'deep' : 'water');
    }
  }

  // Cut the built-up part into blocks. What is left between them are the streets.
  const blocks: Box[] = [];
  const cuts: { level: boolean; at: number; from: number; to: number; wide: number }[] = [];
  const split = (b: Box, depth: number) => {
    const level = b.h > b.w * (0.8 + rnd() * 0.5);
    const long = level ? b.h : b.w;
    if (long < at.block + at.street) return void blocks.push(b);
    const wide = depth < 1 ? at.street + 1 : at.street;
    const k = Math.round(long * (0.36 + rnd() * 0.28) - wide / 2);
    if (level) {
      cuts.push({ level, at: b.y + k, from: b.x, to: b.x + b.w, wide });
      split({ ...b, h: k }, depth + 1);
      split({ ...b, y: b.y + k + wide, h: b.h - k - wide }, depth + 1);
    } else {
      cuts.push({ level, at: b.x + k, from: b.y, to: b.y + b.h, wide });
      split({ ...b, w: k }, depth + 1);
      split({ ...b, x: b.x + k + wide, w: b.w - k - wide }, depth + 1);
    }
  };
  split(core, 0);
  const pave = (x: number, y: number, bridge: boolean) => {
    if (wet(get(x, y)) || get(x, y) === 'wood') {
      if (bridge) set(x, y, 'wood');
    } else set(x, y, street);
  };
  /** One lane of a street. It crosses water on a bridge, but stops where it would run along a river. */
  const lane = (from: number, to: number, at: (n: number) => [number, number], bridges = true) => {
    for (let n = from; n < to; n++) {
      let end = n;
      while (end < to && wet(get(...at(end)))) end++;
      if (end === n) pave(...at(n), false);
      else {
        if (bridges && end - n <= 9) for (let k = n; k < end; k++) pave(...at(k), true);
        n = end - 1;
      }
    }
  };
  cuts.forEach((c, i) => {
    for (let k = 0; k < c.wide; k++)
      lane(c.from, c.to, (n) => (c.level ? [n, c.at + k] : [c.at + k, n]), i < 3);
  });
  // A street all round, inside the wall.
  if (o.walls) {
    for (const y of [core.y - 1, end.y]) lane(core.x - 1, end.x + 1, (x) => [x, y]);
    for (const x of [core.x - 1, end.x]) lane(core.y, end.y, (y) => [x, y]);
  }

  // The first two cuts in each direction go on as roads out of town.
  const main = [cuts.find((c) => c.level), cuts.find((c) => !c.level)].filter((c) => !!c);
  const gates: { side: 'n' | 's' | 'w' | 'e'; at: number; wide: number }[] = [];
  for (const c of main) {
    const line = (from: number, step: number, side: 'n' | 's' | 'w' | 'e') => {
      if (o.water === 'harbour' && side === 's') return;
      // A cut that stops at an earlier one is carried on to the edge of town, and then out of it.
      gates.push({ side, at: c.at, wide: c.wide });
      const edge = { n: core.y, s: end.y - 1, w: core.x, e: end.x - 1 }[side];
      for (let n = from; n !== edge; n += step)
        for (let k = 0; k < c.wide; k++) pave(c.level ? n : c.at + k, c.level ? c.at + k : n, true);
      for (let n = edge, far = 0; n >= 0 && n < (c.level ? W : H); n += step, far++) {
        const off = Math.round(wave(n + c.at * 9, 8) * Math.min(12, Math.max(0, far - 4) * 1.4));
        for (let k = -1; k < c.wide + (far > 4 ? 1 : 0); k++) {
          if (k < 0 && far <= 4) continue;
          const [x, y] = c.level ? [n, c.at + k + off] : [c.at + k + off, n];
          if (far > 4 && !wet(get(x, y)) && get(x, y) !== 'wood') {
            if (k >= 0 && k < c.wide) set(x, y, 'dirt');
          } else if (k >= 0 && k < c.wide) pave(x, y, true);
        }
      }
    };
    if (c.level) {
      line(c.from, -1, 'w');
      line(c.to - 1, 1, 'e');
    } else {
      line(c.from, -1, 'n');
      line(c.to - 1, 1, 's');
    }
  }

  // The market square is the block nearest the middle that is dry; the temple gets the next one.
  const far = (b: Box) => Math.hypot(b.x + b.w / 2 - W / 2, b.y + b.h / 2 - H / 2);
  const dry = (b: Box) => {
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) if (wet(get(x, y))) return false;
    return true;
  };
  const free = blocks.filter((b) => b.w >= 5 && b.h >= 5 && dry(b)).sort((a, b) => far(a) - far(b));
  const [square, holy] = free;
  const labels: GameMap['labels'] = [];
  const say = (b: Box, text: string) => labels.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, text });
  if (square) {
    const b = square;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, street);
    const [cx, cy] = [Math.floor(b.x + b.w / 2), Math.floor(b.y + b.h / 2)];
    for (let y = b.y + 1; y < b.y + b.h - 1; y += 2)
      for (let x = b.x + 1; x < b.x + b.w - 1; x += 2)
        if (Math.abs(x - cx) + Math.abs(y - cy) > 2 && chance(0.5))
          set(x, y, `${street}+${chance(0.85) ? 'stall' : 'cart'}${chance(0.5) ? '' : '@1'}`);
    set(cx, cy, `${street}+${o.size === 'village' ? 'well' : 'fountain'}`);
    labels.push({ x: cx + 0.5, y: Math.max(1, b.y + 0.5), text: o.size === 'village' ? 'Green' : 'Market' });
  }

  // Buildings: each block is cut into lots, and a lot gets one building, its long side along the lot.
  const roofs =
    o.size === 'village' ? ['thatch', 'thatch', 'wood', 'tile'] : ['tile', 'tile', 'slate', 'wood'];
  const houses: Box[] = [];
  const build = (b: Box, roof: string): boolean => {
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) if (!inside(x, y) || get(x, y) !== 'grass') return false;
    // Two buildings never touch, so that each keeps its own roof.
    for (let y = b.y - 1; y <= b.y + b.h; y++)
      for (let x = b.x - 1; x <= b.x + b.w; x++) if (isRoof(get(x, y))) return false;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) set(x, y, `roof-${roof}`);
    return true;
  };
  const lots = (b: Box): void => {
    const level = b.h > b.w;
    const long = level ? b.h : b.w;
    if (long >= at.lot * 2 - 1 || (long > at.lot && chance(0.6))) {
      const k = Math.round(long * (0.42 + rnd() * 0.16));
      lots(level ? { ...b, h: k } : { ...b, w: k });
      return lots(level ? { ...b, y: b.y + k, h: b.h - k } : { ...b, x: b.x + k, w: b.w - k });
    }
    if (b.w < 3 || b.h < 3) return;
    if (!chance(at.fill)) {
      if (chance(0.7)) set(b.x + pick(0, b.w - 1), b.y + pick(0, b.h - 1), 'grass+tree');
      return;
    }
    const h: Box = { x: b.x, y: b.y, w: b.w - 1, h: b.h - 1 };
    if (h.w > 2 && chance(0.4)) {
      h.w--;
      h.x += pick(0, 1);
    }
    if (h.h > 2 && chance(0.4)) {
      h.h--;
      h.y += pick(0, 1);
    }
    if (build(h, roofs[pick(0, 3)]!)) houses.push(h);
  };
  if (holy) {
    const b = { x: holy.x + 1, y: holy.y + 1, w: Math.min(9, holy.w - 2), h: Math.min(6, holy.h - 2) };
    if (build(b, 'slate')) {
      say(b, o.size === 'city' ? 'Cathedral' : 'Temple');
      for (let y = b.y + b.h + 1; y < holy.y + holy.h; y += 1)
        for (let x = holy.x + 1; x < holy.x + holy.w - 1; x += 2) if (chance(0.7)) set(x, y, 'grass+grave');
    }
  }
  for (const b of blocks) if (b !== square && b !== holy) lots(b);

  // Fields, farms and trees around the town.
  const open = (b: Box) => {
    for (let y = b.y; y < b.y + b.h; y++)
      for (let x = b.x; x < b.x + b.w; x++) {
        if (get(x, y) !== 'grass') return false;
        if (x >= core.x - 3 && x < end.x + 3 && y >= core.y - 3 && y < end.y + 3) return false;
      }
    return true;
  };
  for (let i = 0; i < (W * H) / 130; i++) {
    const b = { x: pick(0, W - 6), y: pick(0, H - 5), w: pick(6, 11), h: pick(4, 8) };
    if (!open(b)) continue;
    for (let y = b.y; y < b.y + b.h - 1; y++) for (let x = b.x; x < b.x + b.w - 1; x++) set(x, y, 'field');
    if (chance(0.45)) {
      const farm = { x: b.x, y: b.y, w: 3, h: 2 };
      for (let y = b.y; y < b.y + 3; y++) for (let x = b.x; x < b.x + 4; x++) set(x, y, 'grass');
      build(farm, 'thatch');
    }
  }
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== 'grass') continue;
    const [x, y] = [i % W, Math.floor(i / W)];
    const out = x < core.x - 2 || y < core.y - 2 || x > end.x + 1 || y > end.y + 1;
    if (chance(out ? Math.max(0.02, (noise(x / 7, y / 7, 4096, noiseSeed + 1) - 0.55) * 1.5) : 0.05))
      t[i] = chance(0.85) ? 'grass+tree' : 'grass+bush';
  }
  // Docks and boats.
  if (o.water === 'harbour')
    for (let x = core.x + 4; x < end.x - 3; x += pick(6, 11)) {
      let y = end.y - 1;
      while (y < H && !wet(get(x, y))) y++;
      for (let yy = y - 1; yy < Math.min(H - 1, y + 6); yy++) for (const k of [0, 1]) set(x + k, yy, 'wood');
      if (chance(0.7) && wet(get(x + 2, y + 3))) set(x + 2, y + 3, `${get(x + 2, y + 3)}+boat`);
    }

  // Names for the larger buildings, spread over the town.
  const places = ['inn', ...(o.water === 'harbour' ? ['Harbour master'] : []), ...PLACES];
  if (o.size === 'city') places.splice(4, 0, 'inn');
  const spread = Math.min(W, H) / (o.size === 'city' ? 9 : 7);
  for (const b of houses.sort((p, q) => q.w * q.h - p.w * p.h || far(p) - far(q))) {
    if (labels.length >= at.places || !places.length) break;
    const [x, y] = [b.x + b.w / 2, b.y + b.h / 2];
    if (labels.some((l) => Math.abs(l.x - x) < spread * 1.5 && Math.abs(l.y - y) < spread * 0.6)) continue;
    const p = places.shift()!;
    say(b, p === 'inn' ? names.inn() : p);
  }

  // The wall, one square outside the street that runs round the town.
  let walls: Wall[] = [];
  if (o.walls) {
    const [x1, y1, x2, y2] = [core.x - 1, core.y - 1, end.x + 1, end.y + 1];
    const c = o.size === 'village' ? 2 : 4;
    const corners = [
      [x1 + c, y1],
      [x2 - c, y1],
      [x2 - c, y1 + 1],
      [x2, y1 + 1],
      [x2, y2],
      [x1, y2],
      [x1, y1 + 1],
      [x1 + c, y1 + 1],
    ] as const;
    corners.forEach(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length]!;
      if (o.water === 'harbour' && ay === y2 && by === y2) return;
      walls.push({ x1: ax, y1: ay, x2: bx, y2: by });
    });
    // Walls leave the river open.
    const river: Line[] = [];
    for (const y of [y1, y1 + 1, y2])
      for (let x = x1; x < x2; x++)
        if (['water', 'deep'].includes(get(x, y).split('+')[0]!))
          river.push({ x1: x, y1: y, x2: x + 1, y2: y });
    for (const l of river) walls = setLine(walls, l, null);
    for (const g of gates) {
      const on: Line =
        g.side === 'n' || g.side === 's'
          ? { x1: g.at, x2: g.at + g.wide, y1: g.side === 'n' ? y1 : y2, y2: g.side === 'n' ? y1 : y2 }
          : { y1: g.at, y2: g.at + g.wide, x1: g.side === 'w' ? x1 : x2, x2: g.side === 'w' ? x1 : x2 };
      // Where the corner is cut away the wall runs one square further in.
      if (g.side === 'n' && (g.at < x1 + c || g.at + g.wide > x2 - c)) on.y1 = on.y2 = y1 + 1;
      walls = setLine(walls, on, 'open');
    }
    for (const [x, y] of [
      [x1, y1 + 1],
      [x2 - 1, y1 + 1],
      ...(o.water === 'harbour'
        ? []
        : [
            [x1, y2 - 1],
            [x2 - 1, y2 - 1],
          ]),
    ] as [number, number][])
      if (!wet(get(x, y).split('+')[0]!)) set(x, y, `${get(x, y).split('+')[0]}+keep`);
  }
  const map = newMap(o.name?.trim() || names.town(), W, H, 10);
  return { ...map, kind: 'town', terrain: t, walls: mergeWalls(walls), labels };
}

/** One floor of a building, to start a battle map from. */
export function building(name: string): GameMap {
  const map = newMap(name, 26, 20, 5, 'cobble');
  const terrain = map.terrain.map((g, i) => {
    const [x, y] = [i % 26, Math.floor(i / 26)];
    return x >= 5 && x < 21 && y >= 4 && y < 15 ? 'wood' : g;
  });
  const wall = (x1: number, y1: number, x2: number, y2: number, door?: Wall['door']): Wall => ({
    x1,
    y1,
    x2,
    y2,
    ...(door ? { door } : {}),
  });
  return {
    ...map,
    terrain,
    walls: mergeWalls([
      wall(5, 4, 21, 4),
      wall(5, 15, 21, 15),
      wall(5, 4, 5, 15),
      wall(21, 4, 21, 15),
      wall(15, 4, 15, 15),
      wall(15, 9, 21, 9),
      wall(10, 15, 12, 15, 'closed'),
      wall(15, 6, 15, 7, 'closed'),
      wall(15, 11, 15, 12, 'closed'),
    ]),
  };
}
