// A random dungeon to start from: rooms, corridors and doors. The same settings always give the same dungeon, and
// every room can always be reached without finding a secret door. No page code.
import type { GameMap } from '@dnd/core';
import { newMap, paint, writeSquare } from './model.ts';
import { random, seedFrom } from './random.ts';
import { mergeWalls, type Door, type Wall } from './walls.ts';

export interface DungeonOptions {
  seed: string;
  width: number;
  height: number;
  feetPerSquare: number;
  rooms: 'few' | 'some' | 'many';
  floor: string;
  /** What fills the space between rooms: 'rock' or '' for blank paper. */
  around: string;
  secrets: boolean;
  furnish: boolean;
}
export const SMALLEST = 15;

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}
const middle = (r: Room) => [r.x + r.w / 2, r.y + r.h / 2] as const;
const apart = (a: Room, b: Room) => {
  const [ax, ay] = middle(a);
  const [bx, by] = middle(b);
  return Math.abs(ax - bx) + Math.abs(ay - by);
};

export function generate(o: DungeonOptions): GameMap {
  const W = Math.max(SMALLEST, o.width);
  const H = Math.max(SMALLEST, o.height);
  const rnd = random(seedFrom(o.seed));
  const pick = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const chance = (p: number) => rnd() < p;

  // Rooms, with solid ground between them.
  const rooms: Room[] = [];
  const each = { few: 260, some: 150, many: 95 }[o.rooms];
  const want = Math.max(2, Math.round((W * H) / each));
  const top = Math.min(10, Math.floor(Math.min(W, H) / 2) - 1);
  for (let tries = 0; tries < want * 60 && rooms.length < want; tries++) {
    const w = pick(3, chance(0.25) ? top : Math.min(7, top));
    const h = pick(3, chance(0.25) ? top : Math.min(6, top));
    const r = { x: pick(1, W - w - 1), y: pick(1, H - h - 1), w, h };
    const gap = 2;
    if (
      rooms.every(
        (q) =>
          r.x + w + gap <= q.x || q.x + q.w + gap <= r.x || r.y + h + gap <= q.y || q.y + q.h + gap <= r.y,
      )
    )
      rooms.push(r);
  }
  // Two rooms always fit; this covers the rare case where the first one was in the way.
  if (rooms.length < 2) rooms.splice(0, 1, { x: 1, y: 1, w: 4, h: 4 }, { x: W - 5, y: H - 5, w: 4, h: 4 });

  const owner = new Int16Array(W * H).fill(-1);
  rooms.forEach((r, n) => {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) owner[y * W + x] = n;
  });

  // Which rooms to join: the shortest set of links that reaches them all, then a few more for loops.
  const joined = new Set([0]);
  const links: { a: number; b: number; extra: boolean }[] = [];
  while (joined.size < rooms.length) {
    let best = { a: 0, b: 0, d: Infinity };
    for (const a of joined)
      rooms.forEach((r, b) => {
        const d = apart(rooms[a]!, r);
        if (!joined.has(b) && d < best.d) best = { a, b, d };
      });
    joined.add(best.b);
    links.push({ a: best.a, b: best.b, extra: false });
  }
  const spare = rooms
    .flatMap((r, a) => rooms.slice(a + 1).map((q, i) => ({ a, b: a + 1 + i, d: apart(r, q) })))
    .filter((l) => !links.some((k) => (k.a === l.a && k.b === l.b) || (k.a === l.b && k.b === l.a)))
    .sort((p, q) => p.d - q.d);
  for (const l of spare.slice(0, rooms.length)) if (chance(0.3)) links.push({ a: l.a, b: l.b, extra: true });

  // Dig the corridors with a shortest-path search that likes existing corridors and avoids other rooms.
  const dug = new Uint8Array(W * H);
  /** Openings between a room and a corridor, by the two squares they join. */
  const gaps = new Map<string, { a: number; b: number; extra: boolean }>();
  const gapKey = (a: number, b: number) => `${Math.min(a, b)},${Math.max(a, b)}`;
  const corner = (i: number) => {
    const r = rooms[owner[i]!]!;
    const [x, y] = [i % W, Math.floor(i / W)];
    return (x === r.x || x === r.x + r.w - 1) && (y === r.y || y === r.y + r.h - 1);
  };
  const centre = (r: Room) => Math.floor(r.y + r.h / 2) * W + Math.floor(r.x + r.w / 2);
  for (const link of links) {
    const from = centre(rooms[link.a]!);
    const to = centre(rooms[link.b]!);
    // The state is a square and the direction we came from, so that turning can cost something.
    const cost = new Float64Array(W * H * 4).fill(Infinity);
    const back = new Int32Array(W * H * 4).fill(-1);
    const heap: [number, number][] = [];
    const push = (c: number, s: number) => {
      heap.push([c, s]);
      for (let i = heap.length - 1; i > 0;) {
        const p = (i - 1) >> 1;
        if (heap[p]![0] <= heap[i]![0]) break;
        [heap[p], heap[i]] = [heap[i]!, heap[p]!];
        i = p;
      }
    };
    const pop = () => {
      const first = heap[0]!;
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let k = 2 * i + 1;
          if (k >= heap.length) break;
          if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++;
          if (heap[i]![0] <= heap[k]![0]) break;
          [heap[i], heap[k]] = [heap[k]!, heap[i]!];
          i = k;
        }
      }
      return first;
    };
    for (let d = 0; d < 4; d++) {
      cost[from * 4 + d] = 0;
      push(0, from * 4 + d);
    }
    let end = -1;
    while (heap.length) {
      const [c, s] = pop();
      if (c > cost[s]!) continue;
      const i = s >> 2;
      if (i === to) {
        end = s;
        break;
      }
      const x = i % W;
      const y = (i - x) / W;
      for (let d = 0; d < 4; d++) {
        const nx = x + [1, 0, -1, 0][d]!;
        const ny = y + [0, 1, 0, -1][d]!;
        if (nx < 1 || ny < 1 || nx > W - 2 || ny > H - 2) continue;
        const n = ny * W + nx;
        const [here, there] = [owner[i]!, owner[n]!];
        let step = 1;
        if (there >= 0) step = there === link.a || there === link.b ? 0.5 : 6;
        else if (dug[n]) step = 0.4;
        else {
          // Keep a wall's thickness between corridors and rooms where there is space.
          for (const [ox, oy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const near = (ny + oy) * W + nx + ox;
            if (owner[near]! >= 0 && here < 0) step += 1.5;
            if (dug[near] && near !== i) step += 1.2;
          }
        }
        if (here !== there) {
          step += 1;
          if (!gaps.has(gapKey(i, n))) {
            step += 2;
            if (corner(here >= 0 ? i : n)) step += 5;
          }
        }
        if (d !== (s & 3)) step += 0.8;
        const t = n * 4 + d;
        if (c + step < cost[t]!) {
          cost[t] = c + step;
          back[t] = s;
          push(c + step, t);
        }
      }
    }
    for (let s = end; s >= 0 && back[s]! >= 0; s = back[s]!) {
      const i = s >> 2;
      const p = back[s]! >> 2;
      if (owner[i]! < 0) dug[i] = 1;
      if (owner[p]! < 0) dug[p] = 1;
      if (owner[i] !== owner[p]) {
        const k = gapKey(i, p);
        const old = gaps.get(k);
        // An opening that a needed corridor uses must never be secret.
        gaps.set(k, { a: Math.min(i, p), b: Math.max(i, p), extra: link.extra && (old?.extra ?? true) });
      }
    }
  }

  // Ground and walls.
  let map = newMap(`Dungeon ${o.seed}`.slice(0, 120), W, H, o.feetPerSquare, o.around);
  const floor: number[] = [];
  for (let i = 0; i < W * H; i++) if (owner[i]! >= 0 || dug[i]) floor.push(i);
  map = paint(map, floor, o.floor);
  const isFloor = (i: number) => owner[i]! >= 0 || !!dug[i];
  const walls: Wall[] = [];
  const side = (a: number, b: number, w: Wall) => {
    const [fa, fb] = [isFloor(a), isFloor(b)];
    if (!fa && !fb) return;
    if (fa && fb) {
      if (owner[a] === owner[b]) return;
      const gap = gaps.get(gapKey(a, b));
      if (gap) {
        const roll = rnd();
        let door: Door | null = roll < 0.58 ? 'closed' : roll < 0.7 ? 'open' : roll < 0.82 ? 'locked' : null;
        if (gap.extra && o.secrets && chance(0.6)) door = 'secret';
        if (door) walls.push({ ...w, door });
        return;
      }
    }
    walls.push(w);
  };
  // The outermost squares are never floor, so only the lines between squares matter.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x + 1 < W) side(i, i + 1, { x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
      if (y + 1 < H) side(i, i + W, { x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
    }
  map = { ...map, walls: mergeWalls(walls) };

  // Stairs, furniture and room numbers.
  const terrain = [...map.terrain];
  const set = (x: number, y: number, prop: string, turn = 0, ground = o.floor) =>
    (terrain[y * W + x] = writeSquare({ ground, prop, turn }));
  const far = rooms.reduce(
    (best, r, i) => (apart(rooms[0]!, r) > apart(rooms[0]!, rooms[best]!) ? i : best),
    0,
  );
  /** Squares just inside an opening stay clear. */
  const clear = new Set([...gaps.values()].flatMap((g) => [g.a, g.b]));
  const stand = (r: Room) => {
    for (const [x, y] of [
      [r.x, r.y],
      [r.x + r.w - 1, r.y],
      [r.x, r.y + r.h - 1],
      [r.x + r.w - 1, r.y + r.h - 1],
      [r.x + 1, r.y],
      [r.x + 1, r.y + r.h - 1],
      [r.x + 1, r.y + 1],
    ] as const)
      if (!clear.has(y * W + x) && terrain[y * W + x] === o.floor) return [x, y] as const;
    return [r.x + 1, r.y + 1] as const;
  };
  if (o.furnish)
    rooms.forEach((r, n) => {
      if (n === 0 || n === far) return;
      const roll = rnd();
      if (r.w >= 7 && r.h >= 5 && roll < 0.6) {
        for (const x of [r.x + 1, r.x + r.w - 2])
          for (const y of [r.y + 1, r.y + r.h - 2]) set(x, y, 'pillar');
        const [cx, cy] = [Math.floor(r.x + r.w / 2), Math.floor(r.y + r.h / 2)];
        set(cx, cy, ['altar', 'statue', 'fountain', 'fire'][pick(0, 3)]!);
      } else if (r.w >= 5 && r.h >= 5 && roll < 0.8) {
        const ground = ['water', 'rubble', 'pit'][pick(0, 2)]!;
        for (let y = r.y + 1; y < r.y + r.h - 1; y++)
          for (let x = r.x + 1; x < r.x + r.w - 1; x++)
            if (ground !== 'rubble' || chance(0.6)) set(x, y, '', 0, ground);
      } else
        for (let k = pick(0, 2); k > 0; k--) {
          const [x, y] = stand(r);
          set(x, y, ['chest', 'barrel', 'crate', 'boulder', 'barrel'][pick(0, 4)]!);
        }
    });
  for (const [r, prop] of [
    [rooms[0]!, 'stairs-up'],
    [rooms[far]!, 'stairs-down'],
  ] as const)
    set(...stand(r), prop);
  return {
    ...map,
    terrain,
    labels: rooms.map((r, i) => ({
      x: r.x + r.w / 2,
      y: r.y + r.h / 2 + (r.h % 2 ? 0 : 0.5),
      text: `${i + 1}`,
      secret: true,
    })),
  };
}
