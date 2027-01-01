// The drawn ground, kept in square pieces so that moving about is quick and a change redraws only what it touches.
import type { GameMap } from '@dnd/core';
import { drawGround, sceneOf, type Area, type Scene } from './draw.ts';
import { canvas } from './textures.ts';
import { changedWalls } from './walls.ts';

/** Pixels for each square, and how many squares wide a piece is at that size. */
const LEVELS = [
  { px: 8, n: 32 },
  { px: 16, n: 16 },
  { px: 32, n: 8 },
  { px: 64, n: 6 },
  { px: 128, n: 4 },
];
const MOST_PIXELS = 48e6;
/** Milliseconds of drawing in one frame. The rest waits for the next one. */
const BUDGET = 14;

interface Piece {
  image: HTMLCanvasElement;
  stale: boolean;
  used: number;
}
export interface View {
  /** The place on the map at the top left of the canvas, in squares. */
  x: number;
  y: number;
  /** Screen pixels for each square. */
  scale: number;
}

export class Tiles {
  private pieces = new Map<string, Piece>();
  private scene: Scene | null = null;
  private grid = true;
  private time = 0;

  setMap(map: GameMap, grid: boolean): void {
    const old = this.scene?.map;
    if (old === map && grid === this.grid) return;
    if (!old || grid !== this.grid || old.width !== map.width || old.height !== map.height)
      this.pieces.clear();
    else if (old.terrain !== map.terrain || old.walls !== map.walls || old.paths !== map.paths) {
      const before = this.scene!;
      this.scene = sceneOf(map);
      return this.markStale(before, this.scene);
    } else {
      this.scene = { ...this.scene!, map };
      return;
    }
    this.grid = grid;
    this.scene = sceneOf(map);
  }

  private markStale(before: Scene, after: Scene): void {
    const [old, map] = [before.map, after.map];
    const boxes: [number, number, number, number][] = [];
    if (old.terrain !== map.terrain)
      for (let i = 0; i < map.terrain.length; i++)
        if (old.terrain[i] !== map.terrain[i]) {
          const x = i % map.width;
          const y = (i - x) / map.width;
          const last = boxes.at(-1);
          if (last && last[1] === y && last[2] === x) last[2]++;
          else boxes.push([x, y, x + 1, y + 1]);
        }
    for (const w of changedWalls(old.walls, map.walls))
      boxes.push([
        Math.floor(Math.min(w.x1, w.x2)),
        Math.floor(Math.min(w.y1, w.y2)),
        Math.ceil(Math.max(w.x1, w.x2)),
        Math.ceil(Math.max(w.y1, w.y2)),
      ]);
    // A roof changes as a whole, and so does a river or a road.
    const roof = (r: Scene['roofs'][number]) => `${r.x} ${r.y} ${r.w} ${r.h} ${r.ground}`;
    for (const [a, b] of [
      [before, after],
      [after, before],
    ] as const) {
      const same = new Set(b.roofs.map(roof));
      for (const r of a.roofs) if (!same.has(roof(r))) boxes.push([r.x, r.y, r.x + r.w, r.y + r.h]);
      const kept = new Set(b.map.paths);
      for (const p of a.map.paths ?? [])
        if (!kept.has(p))
          for (let i = 2; i < p.points.length; i += 2) {
            const [x1, y1, x2, y2] = p.points.slice(i - 2, i + 2) as [number, number, number, number];
            boxes.push([
              Math.floor(Math.min(x1, x2)) - 1,
              Math.floor(Math.min(y1, y2)) - 1,
              Math.ceil(Math.max(x1, x2)) + 1,
              Math.ceil(Math.max(y1, y2)) + 1,
            ]);
          }
    }
    if (boxes.length > 4000) {
      for (const p of this.pieces.values()) p.stale = true;
      return;
    }
    for (const [x0, y0, x1, y1] of boxes)
      for (const { px, n } of LEVELS)
        for (let cy = Math.floor((y0 - 1) / n); cy <= Math.floor(y1 / n); cy++)
          for (let cx = Math.floor((x0 - 1) / n); cx <= Math.floor(x1 / n); cx++) {
            const p = this.pieces.get(`${px} ${cx} ${cy}`);
            if (p) p.stale = true;
          }
  }

  private areaOf(n: number, cx: number, cy: number): Area {
    const { width, height } = this.scene!.map;
    return { x: cx * n, y: cy * n, w: Math.min(n, width - cx * n), h: Math.min(n, height - cy * n) };
  }

  /** Draw what can be seen. Returns true when some pieces are still to be drawn in a later frame. */
  paint(ctx: CanvasRenderingContext2D, view: View, width: number, height: number, ratio: number): boolean {
    const scene = this.scene;
    if (!scene) return false;
    const { map } = scene;
    const found = LEVELS.findIndex((l) => l.px >= view.scale * ratio * 0.9);
    const at = found < 0 ? LEVELS.length - 1 : found;
    const { px, n } = LEVELS[at]!;
    this.time++;
    const start = performance.now();
    let waiting = false;
    const [w, h] = [width / view.scale, height / view.scale];
    const list: { cx: number; cy: number; far: number }[] = [];
    for (let cy = Math.max(0, Math.floor(view.y / n)); cy * n < Math.min(map.height, view.y + h); cy++)
      for (let cx = Math.max(0, Math.floor(view.x / n)); cx * n < Math.min(map.width, view.x + w); cx++)
        list.push({
          cx,
          cy,
          far: Math.hypot((cx + 0.5) * n - view.x - w / 2, (cy + 0.5) * n - view.y - h / 2),
        });
    list.sort((a, b) => a.far - b.far);
    for (const { cx, cy } of list) {
      const key = `${px} ${cx} ${cy}`;
      const area = this.areaOf(n, cx, cy);
      let p = this.pieces.get(key);
      if (!p || p.stale) {
        if (performance.now() - start < BUDGET) {
          const image = p?.image ?? canvas(area.w * px, area.h * px)[0];
          drawGround(image.getContext('2d')!, scene, area, px, this.grid);
          this.pieces.set(key, (p = { image, stale: false, used: 0 }));
        } else waiting = true;
      }
      if (p) {
        p.used = this.time;
        this.put(ctx, p.image, area, view, ratio);
      } else this.stopGap(ctx, area, at, view, ratio);
    }
    this.tidy();
    return waiting;
  }

  /** Copied to whole pixels, so that no line shows between two pieces. */
  private put(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, a: Area, view: View, ratio: number) {
    const s = view.scale * ratio;
    const x0 = Math.round((a.x - view.x) * s);
    const y0 = Math.round((a.y - view.y) * s);
    const x1 = Math.round((a.x + a.w - view.x) * s);
    const y1 = Math.round((a.y + a.h - view.y) * s);
    ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0);
  }

  /** Until a piece is drawn, show the same place from other sizes, the nearest size on top. */
  private stopGap(ctx: CanvasRenderingContext2D, area: Area, at: number, view: View, ratio: number): void {
    const s = view.scale * ratio;
    ctx.save();
    ctx.beginPath();
    ctx.rect((area.x - view.x) * s, (area.y - view.y) * s, area.w * s, area.h * s);
    ctx.clip();
    ctx.fillStyle = '#d8ccb0';
    ctx.fill();
    const others = LEVELS.map((l, i) => ({ ...l, far: Math.abs(i - at) }))
      .filter((l) => l.far)
      .sort((a, b) => b.far - a.far);
    for (const { px, n } of others)
      for (let cy = Math.floor(area.y / n); cy * n < area.y + area.h; cy++)
        for (let cx = Math.floor(area.x / n); cx * n < area.x + area.w; cx++) {
          const p = this.pieces.get(`${px} ${cx} ${cy}`);
          if (p) this.put(ctx, p.image, this.areaOf(n, cx, cy), view, ratio);
        }
    ctx.restore();
  }

  /** Let go of the pieces not used for the longest time. */
  private tidy(): void {
    let total = 0;
    for (const p of this.pieces.values()) total += p.image.width * p.image.height;
    if (total <= MOST_PIXELS) return;
    for (const [key, p] of [...this.pieces].sort(([, a], [, b]) => a.used - b.used)) {
      if (p.used === this.time || total <= MOST_PIXELS * 0.75) break;
      total -= p.image.width * p.image.height;
      this.pieces.delete(key);
    }
  }
}
