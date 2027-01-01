// A random continent to start from: land and sea, mountains, rivers that reach the sea, cities and the roads between
// them. The same settings always give the same land. No page code.
import type { GameMap } from '@dnd/core';
import { MILE } from './kinds.ts';
import { newMap } from './model.ts';
import { Names } from './names.ts';
import { hash, noise, random, seedFrom } from './random.ts';

export interface LandOptions {
  seed: string;
  name?: string;
  width: number;
  height: number;
  miles: number;
  shape: 'continent' | 'islands' | 'inland';
  climate: 'mild' | 'cold' | 'hot';
  settled: 'few' | 'some' | 'many';
}
type Path = NonNullable<GameMap['paths']>[number];

/** The smallest number first. */
class Heap {
  private a: [number, number][] = [];
  get size(): number {
    return this.a.length;
  }
  push(cost: number, i: number): void {
    const { a } = this;
    a.push([cost, i]);
    for (let k = a.length - 1; k > 0;) {
      const p = (k - 1) >> 1;
      if (a[p]![0] <= a[k]![0]) break;
      [a[p], a[k]] = [a[k]!, a[p]!];
      k = p;
    }
  }
  pop(): [number, number] {
    const { a } = this;
    const first = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let k = 0; ;) {
        let c = 2 * k + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1]![0] < a[c]![0]) c++;
        if (a[k]![0] <= a[c]![0]) break;
        [a[k], a[c]] = [a[c]!, a[k]!];
        k = c;
      }
    }
    return first;
  }
}

export function generateLand(o: LandOptions): GameMap {
  const W = Math.max(20, o.width);
  const H = Math.max(15, o.height);
  const N = W * H;
  const rnd = random(seedFrom(`${o.seed} land`));
  const names = new Names(rnd);
  const seed = Math.floor(rnd() * 1e6);
  const big = Math.min(W, H);
  const clouds = (x: number, y: number, size: number, k: number) => {
    let [v, part, s] = [0, 0.5, 1 / size];
    for (let i = 0; i < 4; i++, s *= 2, part /= 2)
      v += part * noise(x * s + 9, y * s + 9, 4096, seed + k + i);
    return v / 0.9375;
  };
  const around = (i: number): number[] => {
    const [x, y] = [i % W, Math.floor(i / W)];
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) out.push(i + dy * W + dx);
    return out;
  };
  const slant = (a: number, b: number) => (a % W !== b % W && Math.abs(a - b) > 1 ? 1.4 : 1);

  // Height, and how much of the map is land.
  const height = Float64Array.from({ length: N }, (_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    const [u, v] = [(x + 0.5) / W - 0.5, (y + 0.5) / H - 0.5];
    const edge = Math.max(Math.abs(u), Math.abs(v)) * 2;
    const h = clouds(x, y, o.shape === 'islands' ? big / 4.5 : big / 2.4, 0);
    if (o.shape === 'inland') return h;
    return o.shape === 'islands'
      ? h - Math.max(0, edge - 0.72) * 1.8
      : h * 0.62 + (1 - Math.hypot(u, v) * 1.9) * 0.42 - Math.max(0, edge - 0.78) * 2;
  });
  const sorted = [...height].sort((a, b) => a - b);
  const share = { continent: 0.5, islands: 0.66, inland: 0.08 }[o.shape];
  const sea = sorted[Math.floor(N * share)]!;
  const land = (i: number) => height[i]! > sea;
  // Mountains stand along ridges, so that they make ranges rather than one round heap.
  const rise = Float64Array.from({ length: N }, (_, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    const ridge = Math.max(0, 1 - Math.abs(clouds(x, y, big / 1.9, 20) - 0.5) * 9);
    return ridge * 0.5 + clouds(x, y, big / 3.5, 25) * 0.75 + Math.min(0.12, height[i]! - sea);
  });
  const rises = [...rise].filter((_, i) => land(i)).sort((a, b) => a - b);
  const high = rises[Math.floor(rises.length * 0.89)]!;
  const hilly = rises[Math.floor(rises.length * 0.78)]!;
  const ground: string[] = [];
  for (let i = 0; i < N; i++) {
    const [x, y] = [i % W, Math.floor(i / W)];
    if (!land(i)) {
      ground.push(around(i).some(land) ? 'coast' : 'sea');
      continue;
    }
    const h = rise[i]!;
    const warm =
      y / H + (clouds(x, y, big / 2, 30) - 0.5) * 0.5 + { mild: 0, cold: -0.38, hot: 0.3 }[o.climate];
    const damp = clouds(x, y, big / 3.2, 40) + (around(i).every(land) ? 0 : 0.04);
    ground.push(
      h > high
        ? 'mountains'
        : h > hilly
          ? 'hills'
          : warm < 0.14
            ? 'tundra'
            : warm > 0.72 && damp < 0.47
              ? 'desert'
              : damp > 0.63 && height[i]! < sea + 0.06
                ? 'swamp'
                : damp > 0.52
                  ? 'forest'
                  : 'plains',
    );
  }

  // Rivers follow the way down to the nearest sea. Working inland from the coast makes sure that there always is one.
  const down = new Int32Array(N).fill(-1);
  const level = new Float64Array(N).fill(Infinity);
  const heap = new Heap();
  for (let i = 0; i < N; i++)
    if (!land(i)) {
      level[i] = 0;
      heap.push(0, i);
    }
  while (heap.size) {
    const [c, i] = heap.pop();
    if (c > level[i]!) continue;
    for (const n of around(i)) {
      if (!land(n)) continue;
      const cost = c + (0.25 + rise[n]! * 1.5 + rnd() * 0.6) * slant(i, n);
      if (cost < level[n]!) {
        level[n] = cost;
        down[n] = i;
        heap.push(cost, n);
      }
    }
  }
  const paths: Path[] = [];
  /** What stands on a square. */
  const prop = new Map<number, string>();
  // Not quite the middle of each square, which would look drawn with a ruler.
  const centre = (i: number) =>
    prop.has(i)
      ? [(i % W) + 0.5, Math.floor(i / W) + 0.5]
      : [1, 2].map(
          (k) =>
            Math.round(((k === 1 ? i % W : Math.floor(i / W)) + 0.5 + (hash(i, k, seed) - 0.5) * 0.5) * 100) /
            100,
        );
  const river = new Set<number>();
  const springs = ground
    .flatMap((g, i) => (g === 'mountains' || g === 'hills' ? [i] : []))
    .sort((a, b) => level[b]! - level[a]!);
  const sources: number[] = [];
  const wanted = Math.round(N / (o.shape === 'islands' ? 260 : 200));
  const gap = (a: number, b: number) => Math.hypot((a % W) - (b % W), Math.floor(a / W) - Math.floor(b / W));
  for (const s of springs) {
    if (sources.length >= wanted) break;
    if (level[s] === Infinity || sources.some((q) => gap(q, s) < big / 7) || river.has(s)) continue;
    const way = [s];
    while (land(way.at(-1)!) && !river.has(way.at(-1)!)) way.push(down[way.at(-1)!]!);
    if (way.length < 5) continue;
    sources.push(s);
    for (const i of way) if (land(i)) river.add(i);
    const points = way.flatMap(centre);
    // At the sea a river stops on the coast. One that joins another ends in it.
    if (!land(way.at(-1)!))
      for (const k of [1, 2]) points[points.length - k] = (points.at(-k)! + points.at(-k - 2)!) / 2;
    paths.push({ kind: 'river', points });
  }

  // Where people live: near water and on good land, not too close together.
  const good: Record<string, number> = {
    plains: 1,
    forest: 0.55,
    hills: 0.5,
    desert: 0.1,
    tundra: 0.1,
    swamp: 0,
  };
  const inner = (i: number) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    return x > 1 && y > 1 && x < W - 2 && y < H - 3;
  };
  const worth = ground.map((g, i) =>
    land(i) && g !== 'mountains' && inner(i)
      ? (good[g] ?? 0) + (river.has(i) ? 0.7 : 0) + (around(i).some((n) => !land(n)) ? 0.7 : 0) + rnd() * 0.7
      : -1,
  );
  const scale = { few: 0.55, some: 1, many: 1.6 }[o.settled] * Math.sqrt(N / 2400);
  const sites = worth.map((_, i) => i).sort((a, b) => worth[b]! - worth[a]!);
  const placed: { at: number; prop: string; name: string }[] = [];
  /** Names of about ten letters must not lie on top of each other. */
  const apart = (a: number, b: number, wide = 6) =>
    Math.abs((a % W) - (b % W)) >= wide || Math.abs(Math.floor(a / W) - Math.floor(b / W)) >= 2;
  const settle = (n: number, what: string, space: number) => {
    for (let k = 0; k < Math.max(1, Math.round(n * scale)); k++) {
      const at = sites.find(
        (i) => worth[i]! > 0 && placed.every((p) => gap(p.at, i) >= space && apart(p.at, i)),
      );
      if (at === undefined) return;
      placed.push({ at, prop: what, name: names.town() });
      prop.set(at, what);
    }
  };
  settle(3, 'city', big / 2.8);
  settle(6, 'town', big / 6.5);
  settle(7, 'village', big / 10);

  // Roads: each city and town is joined to the nearest one that is joined already, over the easiest ground.
  const slow: Record<string, number> = {
    plains: 1,
    forest: 1.8,
    hills: 2.2,
    desert: 1.7,
    tundra: 1.7,
    swamp: 4,
    mountains: 9,
  };
  const road = new Set<number>();
  const walk = (from: number, goal: (i: number) => boolean): number[] | null => {
    const cost = new Float64Array(N).fill(Infinity);
    const back = new Int32Array(N).fill(-1);
    const heap = new Heap();
    cost[from] = 0;
    heap.push(0, from);
    while (heap.size) {
      const [c, i] = heap.pop();
      if (c > cost[i]!) continue;
      if (i !== from && goal(i)) {
        const way = [i];
        while (back[way[0]!]! >= 0) way.unshift(back[way[0]!]!);
        return way;
      }
      for (const n of around(i)) {
        if (!land(n)) continue;
        const step = (road.has(n) ? 0.35 : slow[ground[n]!]! + (river.has(n) ? 1 : 0)) * slant(i, n);
        if (c + step < cost[n]!) {
          cost[n] = c + step;
          back[n] = i;
          heap.push(c + step, n);
        }
      }
    }
    return null;
  };
  const joined = new Set<number>();
  for (const p of placed.filter((x) => x.prop !== 'village')) {
    const way = joined.size ? walk(p.at, (i) => joined.has(i)) : null;
    joined.add(p.at);
    if (!way) continue;
    // Only the parts where no road lies yet, each with the squares at its ends.
    let run: number[] = [];
    const end = () => {
      if (run.length > 1) paths.push({ kind: 'road', points: run.flatMap(centre) });
      run = [];
    };
    way.forEach((i, k) => {
      if (run.length || !road.has(i) || !road.has(way[k + 1] ?? i)) run.push(i);
      if (road.has(i) && run.length > 1) {
        end();
        if (!road.has(way[k + 1] ?? i)) run.push(i);
      }
    });
    end();
    for (const i of way) road.add(i);
  }

  // Places for adventures, away from the towns.
  const wild: [string, string[], string[]][] = [
    ['ruin', ['forest', 'desert', 'plains', 'swamp'], ['Ruins of ?', 'Old ?']],
    ['cave', ['hills', 'mountains'], ['? Caves', '? Deeps']],
    ['castle', ['hills', 'plains', 'forest'], ['Castle ?', '? Keep']],
    ['lair', ['mountains', 'swamp', 'desert', 'waste'], ['?’s Lair']],
    ['watch', ['tundra', 'hills', 'forest', 'desert'], ['Tower of ?']],
    ['shrine', ['forest', 'hills', 'plains'], ['Shrine of ?']],
  ];
  const spots: typeof placed = [];
  wild.forEach(([what, on, forms]) => {
    const free = ground.flatMap((g, i) =>
      on.includes(g) &&
      inner(i) &&
      !river.has(i) &&
      !road.has(i) &&
      [...placed, ...spots].every((p) => gap(p.at, i) > big / 11 && apart(p.at, i, 7.5))
        ? [i]
        : [],
    );
    if (!free.length) return;
    const at = free[Math.floor(rnd() * free.length)]!;
    spots.push({
      at,
      prop: what,
      name: forms[Math.floor(rnd() * forms.length)]!.replace('?', names.continent()),
    });
    prop.set(at, what);
  });

  const labels: GameMap['labels'] = [...placed, ...spots].map((p) => ({
    x: (p.at % W) + 0.5,
    y: Math.min(H - 0.5, Math.floor(p.at / W) + 1.5),
    text: p.name,
  }));
  // The largest part of each kind of land gets a name, at the square of it that lies deepest inside.
  for (const g of ['sea', 'mountains', 'forest', 'desert', 'swamp', 'tundra']) {
    const depth = new Int32Array(N).fill(-1);
    let edge = ground.flatMap((x, i) => (x === g && around(i).some((n) => ground[n] !== g) ? [i] : []));
    for (const i of edge) depth[i] = 0;
    for (let d = 1; edge.length; d++) {
      const next: number[] = [];
      for (const i of edge)
        for (const n of around(i))
          if (ground[n] === g && depth[n]! < 0) {
            depth[n] = d;
            next.push(n);
          }
      edge = next;
    }
    const size = ground.filter((x) => x === g).length;
    const text = names.region(g);
    // About how many squares a name takes when the whole map fits on the screen.
    const half = (t: string, large?: boolean) => t.length * (large ? 0.5 : 0.27) * Math.max(1, W / 60);
    const mine = half(text, true);
    let best = -1;
    let most = -Infinity;
    for (let i = 0; i < N; i++) {
      const [x, y] = [i % W, Math.floor(i / W)];
      if (ground[i] !== g || y < 1 || y > H - 3 || x < mine || x > W - mine) continue;
      // Keep clear of the names that are there.
      const near = Math.min(
        ...labels.map((l) =>
          Math.max(Math.abs(l.x - x) - mine - half(l.text, l.big), Math.abs(l.y - 0.4 - y) - 1.9),
        ),
      );
      const v = Math.min(depth[i]!, 5) + Math.min(near, 3) * 0.3;
      if (near > 0 && v > most) [most, best] = [v, i];
    }
    if (size > N * 0.012 && best >= 0)
      labels.push({
        x: (best % W) + 0.5,
        y: Math.floor(best / W) + 0.5,
        text,
        big: true,
      });
  }
  const map = newMap(o.name?.trim() || names.continent(), W, H, o.miles * MILE);
  return {
    ...map,
    kind: 'continent',
    terrain: ground.map((g, i) => (prop.has(i) ? `${g}+${prop.get(i)}` : g)),
    labels,
    paths,
  };
}
