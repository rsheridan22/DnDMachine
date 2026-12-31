// Drawing the fog of war over the ground.
import type { GameMap } from '@dnd/core';
import { seenOf, type Fog } from './fog.ts';

export const DARK = '#0b090d';
/** Over places that were discovered, but that nobody sees now. */
export const SHADE = 'rgba(11,9,20,.55)';
/** How far what is seen reaches over its edge, in squares, so that walls keep their full width. */
const EDGE = 0.14;
const shapes = new WeakMap<Fog, Path2D>();

function shapeOf(fog: Fog, width: number, height: number): Path2D {
  let path = shapes.get(fog);
  if (path) return path;
  path = new Path2D();
  const seen = seenOf(fog, width * height);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && !!seen[y * width + x];
  const cut = [0, EDGE, 1 - EDGE, 1];
  for (let y = 0; y < height; y++) {
    let run = 0;
    const end = (x: number) => {
      if (run) path!.rect(x - run, y, run, 1);
      run = 0;
    };
    for (let x = 0; x < width; x++) {
      if (on(x, y)) {
        end(x);
        continue;
      }
      let near = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near ||= on(x + dx, y + dy);
      if (!near) {
        run++;
        continue;
      }
      end(x);
      // Nine parts: the middle, and those along the sides that don't touch a square that is seen.
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          if (!on(x + dx, y) && !on(x, y + dy) && !on(x + dx, y + dy))
            path.rect(
              x + cut[dx + 1]!,
              y + cut[dy + 1]!,
              cut[dx + 2]! - cut[dx + 1]!,
              cut[dy + 2]! - cut[dy + 1]!,
            );
    }
    end(width);
  }
  shapes.set(fog, path);
  return path;
}

/** Cover what is not discovered with a colour, and shade what the party doesn't see at this moment. */
export function drawFog(
  ctx: CanvasRenderingContext2D,
  map: GameMap,
  px: number,
  colour: string,
  shade = '',
  now: Fog | undefined = map.fog?.now,
): void {
  if (!map.fog) return;
  ctx.save();
  ctx.scale(px, px);
  if (shade && now) {
    ctx.fillStyle = shade;
    ctx.fill(shapeOf(now, map.width, map.height));
  }
  ctx.fillStyle = colour;
  ctx.fill(shapeOf(map.fog, map.width, map.height));
  ctx.restore();
}
