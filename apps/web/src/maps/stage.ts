// The canvas: what part of the map it shows, and turning mouse, pen and touch into presses and drags on the map.
import type { GameMap } from '@dnd/core';
import type { Point } from './measure.ts';
import { Tiles, type View } from './tiles.ts';

export interface Hands {
  /** A press at a place on the map, in squares. Return true to drag the view along instead. */
  press(p: Point): boolean;
  drag(p: Point): void;
  release(): void;
  cancel(): void;
  hover(p: Point | null): void;
}
/** Draws over the ground. The context is moved so that (0, 0) is the top left of the map, in screen pixels. */
export type Painter = (ctx: CanvasRenderingContext2D, view: View) => void;

export class Stage {
  view: View = { x: 0, y: 0, scale: 32 };
  private tiles = new Tiles();
  private ctx: CanvasRenderingContext2D;
  private map: GameMap | null = null;
  private asked = false;
  private pointers = new Map<number, Point>();
  private doing: 'nothing' | 'tool' | 'pan' | 'pinch' = 'nothing';
  /** Held space, or the pan tool: a press moves the view. */
  panning = false;
  /** Once the view was moved by hand, a new window size no longer fits the whole map. */
  private moved = false;

  /** Show this part of the map and nothing around it. */
  only: { x: number; y: number; w: number; h: number } | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private hands: Hands,
    private paintOver: Painter,
  ) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => {
      if (!this.moved) this.fit();
      this.redraw();
    }).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e, false));
    canvas.addEventListener('pointercancel', (e) => this.up(e, true));
    canvas.addEventListener('pointerleave', () => this.hands.hover(null));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
  }

  setMap(map: GameMap, grid: boolean): void {
    this.map = map;
    this.tiles.setMap(map, grid);
    this.redraw();
  }
  get size(): { w: number; h: number } {
    return { w: this.canvas.clientWidth || 1, h: this.canvas.clientHeight || 1 };
  }
  /** Show the whole map, or the part that may be shown. */
  fit(): void {
    if (!this.map) return;
    const { w, h } = this.size;
    const a = this.only ?? { x: 0, y: 0, w: this.map.width, h: this.map.height };
    const [edge, most] = this.only ? [0, 200] : [24, 96];
    const scale = Math.max(2, Math.min((w - edge) / a.w, (h - edge) / a.h, most));
    this.view = { scale, x: a.x + (a.w - w / scale) / 2, y: a.y + (a.h - h / scale) / 2 };
    this.moved = false;
    this.redraw();
  }
  /** Zoom by a factor, keeping one place of the canvas still (its middle when left out). */
  zoom(by: number, at: Point = { x: this.size.w / 2, y: this.size.h / 2 }): void {
    const p = this.place(at);
    const scale = Math.min(200, Math.max(2, this.view.scale * by));
    this.view = { scale, x: p.x - at.x / scale, y: p.y - at.y / scale };
    this.hold();
  }
  /** Move the view by screen pixels. */
  pan(dx: number, dy: number): void {
    this.view.x -= dx / this.view.scale;
    this.view.y -= dy / this.view.scale;
    this.hold();
  }
  /** Bring a place into view: to the middle, or only as far as needed. */
  show(p: Point, middle = false): void {
    const [vw, vh] = [this.size.w / this.view.scale, this.size.h / this.view.scale];
    const edge = Math.min(2, vw / 4, vh / 4);
    const near = (n: number, from: number, seen: number) =>
      middle ? n - seen / 2 : Math.min(n - edge, Math.max(n + edge - seen, from));
    const [x, y] = [near(p.x, this.view.x, vw), near(p.y, this.view.y, vh)];
    if (x === this.view.x && y === this.view.y) return;
    Object.assign(this.view, { x, y });
    this.hold();
  }
  /** The part of the map that can be seen now. */
  inView(): { x: number; y: number; w: number; h: number } | null {
    if (!this.map) return null;
    const { x, y, scale } = this.view;
    const [x0, y0] = [Math.max(0, x), Math.max(0, y)];
    const w = Math.min(this.map.width, x + this.size.w / scale) - x0;
    const h = Math.min(this.map.height, y + this.size.h / scale) - y0;
    return w > 0.5 && h > 0.5 ? { x: x0, y: y0, w, h } : null;
  }
  /** Zoom in until this part of the map fills the view. It never zooms out further than the whole map. */
  frame(x: number, y: number, w: number, h: number): void {
    this.fit();
    const scale = Math.min(70, Math.max(this.view.scale, Math.min(this.size.w / w, this.size.h / h)));
    if (scale === this.view.scale) return;
    this.view.scale = scale;
    this.show({ x: x + w / 2, y: y + h / 2 }, true);
    this.redraw();
  }
  /** The map can't be moved out of sight. */
  private hold(): void {
    this.moved = true;
    if (!this.map) return;
    const keep = (n: number, max: number, seen: number) =>
      Math.min(Math.max(max, seen) - seen * 0.4, Math.max(-seen * 0.6, n));
    this.view.x = keep(this.view.x, this.map.width, this.size.w / this.view.scale);
    this.view.y = keep(this.view.y, this.map.height, this.size.h / this.view.scale);
    this.redraw();
  }
  /** From the canvas to the map. */
  place(p: Point): Point {
    return { x: this.view.x + p.x / this.view.scale, y: this.view.y + p.y / this.view.scale };
  }
  /** From the window to the map. */
  spotOf(e: { clientX: number; clientY: number }): Point {
    return this.place(this.local(e));
  }
  redraw(): void {
    if (this.asked) return;
    this.asked = true;
    requestAnimationFrame(() => {
      this.asked = false;
      this.paint();
    });
  }
  private paint(): void {
    const { w, h } = this.size;
    const { canvas, ctx, view } = this;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const [cw, ch] = [Math.round(w * ratio), Math.round(h * ratio)];
    if (canvas.width !== cw || canvas.height !== ch) Object.assign(canvas, { width: cw, height: ch });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (!this.map) return;
    const more = this.tiles.paint(ctx, view, w, h, ratio);
    ctx.setTransform(ratio, 0, 0, ratio, -view.x * view.scale * ratio, -view.y * view.scale * ratio);
    this.paintOver(ctx, view);
    if (this.only) {
      const { x, y, w: aw, h: ah } = this.only;
      const [x0, y0] = [(x - view.x) * view.scale, (y - view.y) * view.scale];
      const [x1, y1] = [x0 + aw * view.scale, y0 + ah * view.scale];
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, y0);
      ctx.clearRect(0, y1, w, h - y1);
      ctx.clearRect(0, 0, x0, h);
      ctx.clearRect(x1, 0, w - x1, h);
    }
    // Tests wait for this before they look at the picture.
    canvas.dataset.ready = String(!more);
    if (more) this.redraw();
  }

  private local(e: { clientX: number; clientY: number }): Point {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private down(e: PointerEvent): void {
    e.preventDefault();
    this.canvas.focus({ preventScroll: true });
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.local(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      // A second finger: the first one was not meant to draw.
      if (this.doing === 'tool') this.hands.cancel();
      this.doing = 'pinch';
    } else if (this.pointers.size === 1) {
      if (e.button === 1 || e.button === 2 || this.panning) this.doing = 'pan';
      else if (e.button === 0) this.doing = this.hands.press(this.place(p)) ? 'pan' : 'tool';
    }
  }
  private move(e: PointerEvent): void {
    const p = this.local(e);
    const old = this.pointers.get(e.pointerId);
    if (!old) {
      if (e.pointerType !== 'touch') this.hands.hover(this.place(p));
      return;
    }
    if (this.doing === 'pinch') {
      const pair = () => {
        const [a, b] = [...this.pointers.values()] as [Point, Point];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, wide: Math.hypot(a.x - b.x, a.y - b.y) };
      };
      const before = pair();
      this.pointers.set(e.pointerId, p);
      const after = pair();
      this.pan(after.x - before.x, after.y - before.y);
      if (before.wide > 5) this.zoom(after.wide / before.wide, after);
      return;
    }
    this.pointers.set(e.pointerId, p);
    if (this.doing === 'pan') this.pan(p.x - old.x, p.y - old.y);
    else if (this.doing === 'tool') {
      this.hands.drag(this.place(p));
      this.hands.hover(this.place(p));
    }
  }
  private up(e: PointerEvent, broken: boolean): void {
    if (!this.pointers.delete(e.pointerId)) return;
    if (this.doing === 'tool') {
      if (broken) this.hands.cancel();
      else this.hands.release();
    }
    // The finger left over from a pinch does nothing until it is lifted.
    this.doing = 'nothing';
  }
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const at = this.local(e);
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
    const step = Math.exp(-Math.sign(dy) * 0.18);
    // Pinching a trackpad sends "ctrl". A mouse wheel moves in large steps; two fingers move in small ones.
    if (e.ctrlKey || e.metaKey) this.zoom(Math.abs(dy) >= 60 ? step : Math.exp(-dy / 100), at);
    else if (e.shiftKey && !dx) this.pan(-dy, 0);
    else if (!dx && Math.abs(dy) >= 60) this.zoom(step, at);
    else this.pan(-dx, -dy);
  }
}
