// The ground, drawn by code: soft noise for the colours, then details such as slabs, planks and blades of grass.
// Each texture covers 8 × 8 squares and repeats without a seam.
import { hash, noise, random, type Random } from './random.ts';

const S = 8;
type RGB = [number, number, number];
type Ctx = CanvasRenderingContext2D;
export function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

const N = 256;
/** Colour for each pixel from noise. `f` gets a place in squares and gives a value from 0 to 1. */
function base(colours: RGB[], f: (x: number, y: number) => number, grain = 0.05): HTMLCanvasElement {
  const [c, ctx] = canvas(N, N);
  const image = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const v = Math.min(0.999, Math.max(0, f((x * S) / N, (y * S) / N))) * (colours.length - 1);
      const i = Math.floor(v);
      const [a, b] = [colours[i]!, colours[i + 1]!];
      const g = 1 + (hash(x, y, 7) - 0.5) * 2 * grain;
      const at = (y * N + x) * 4;
      for (let k = 0; k < 3; k++) image.data[at + k] = (a[k]! + (b[k]! - a[k]!) * (v - i)) * g;
      image.data[at + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  return c;
}
/** Noise in layers. `scale` is how many bumps there are in a square. */
const cloud =
  (scale: number, seed: number, stretch = 1) =>
  (x: number, y: number) => {
    let v = 0;
    let part = 0.5;
    let s = scale;
    for (let k = 0; k < 4; k++, s *= 2, part /= 2)
      v += part * noise(x * s, y * s * stretch, Math.round(S * s), seed + k);
    // Layers average out near the middle, so spread them again.
    return (v / 0.9375 - 0.5) * 1.7 + 0.5;
  };
/** Distance to the nearest line between cells, for cracks: 0 on a crack. */
const cracks = (scale: number, seed: number) => (x: number, y: number) => {
  const p = S * scale;
  const wobble = 0.35;
  const px = x * scale + (noise(x * 3, y * 3, S * 3, seed + 5) - 0.5) * wobble;
  const py = y * scale + (noise(x * 3, y * 3, S * 3, seed + 6) - 0.5) * wobble;
  const [ix, iy] = [Math.floor(px), Math.floor(py)];
  let one = 9;
  let two = 9;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const [cx, cy] = [(ix + dx + p) % p, (iy + dy + p) % p];
      const d = Math.hypot(ix + dx + hash(cx, cy, seed) - px, iy + dy + hash(cx, cy, seed + 1) - py);
      if (d < one) [one, two] = [d, one];
      else if (d < two) two = d;
    }
  return two - one;
};

/** Draw things scattered over the texture, repeated over the seam where they cross it. */
function scatter(ctx: Ctx, n: number, seed: number, draw: (ctx: Ctx, rnd: Random) => void, reach = 0.5) {
  const place = random(seed);
  for (let i = 0; i < n; i++) {
    const x = place() * S;
    const y = place() * S;
    const own = Math.floor(place() * 1e9);
    for (const dx of [0, S, -S])
      for (const dy of [0, S, -S]) {
        const [px, py] = [x + dx, y + dy];
        if (px < -reach || py < -reach || px > S + reach || py > S + reach) continue;
        ctx.save();
        ctx.translate(px, py);
        draw(ctx, random(own));
        ctx.restore();
      }
  }
}
const blob = (ctx: Ctx, rnd: Random, r: number, points = 7) => {
  ctx.beginPath();
  for (let i = 0; i < points; i++) {
    const a = ((i + rnd() * 0.6) / points) * Math.PI * 2;
    const d = r * (0.7 + rnd() * 0.4);
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
};
const pebble = (light: string, dark: string, r: number) => (ctx: Ctx, rnd: Random) => {
  const size = r * (0.4 + rnd());
  ctx.translate(size * 0.2, size * 0.3);
  const again = Math.floor(rnd() * 1e9);
  ctx.fillStyle = 'rgba(20,14,8,.35)';
  blob(ctx, random(again), size);
  ctx.fill();
  ctx.translate(-size * 0.2, -size * 0.3);
  blob(ctx, random(again), size);
  ctx.fillStyle = dark;
  ctx.fill();
  ctx.translate(-size * 0.15, -size * 0.18);
  blob(ctx, random(again), size * 0.68);
  ctx.fillStyle = light;
  ctx.fill();
};
const stroke =
  (colours: string[], length: number, width: number, bend: number, angle: number, spread: number) =>
  (ctx: Ctx, rnd: Random) => {
    ctx.rotate(angle + (rnd() - 0.5) * spread);
    const l = length * (0.5 + rnd());
    ctx.strokeStyle = colours[Math.floor(rnd() * colours.length)]!;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(l / 2, (rnd() - 0.5) * bend, l, (rnd() - 0.5) * bend);
    ctx.stroke();
  };

/** Slabs of mixed sizes on a grid of half squares. */
function slabs(ctx: Ctx, seed: number) {
  const G = S * 2;
  const rnd = random(seed);
  const used = new Uint8Array(G * G);
  const free = (x: number, y: number) => !used[(y % G) * G + (x % G)];
  for (let y = 0; y < G; y++)
    for (let x = 0; x < G; x++) {
      if (!free(x, y)) continue;
      const sizes = (
        [
          [2, 2],
          [3, 2],
          [2, 1],
          [1, 2],
          [2, 2],
        ] as const
      ).filter(([w, h]) => {
        for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) if (!free(x + a, y + b)) return false;
        return true;
      });
      const [w, h] = sizes[Math.floor(rnd() * sizes.length)] ?? [1, 1];
      for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used[((y + b) % G) * G + ((x + a) % G)] = 1;
      const shade = rnd();
      const tint =
        shade > 0.5 ? `rgba(255,248,230,${(shade - 0.5) * 0.34})` : `rgba(30,26,34,${(0.5 - shade) * 0.34})`;
      const crack = rnd() < 0.16 ? Math.floor(rnd() * 1e9) : 0;
      for (const dx of [0, S])
        for (const dy of [0, S]) {
          const [px, py, pw, ph] = [x / 2 - dx, y / 2 - dy, w / 2, h / 2];
          if (px + pw < 0 || py + ph < 0) continue;
          const e = 0.022;
          ctx.fillStyle = tint;
          ctx.beginPath();
          ctx.roundRect(px + e, py + e, pw - 2 * e, ph - 2 * e, 0.045);
          ctx.fill();
          ctx.strokeStyle = 'rgba(34,29,30,.62)';
          ctx.lineWidth = 0.04;
          ctx.beginPath();
          ctx.roundRect(px + 0.006, py + 0.006, pw - 0.012, ph - 0.012, 0.05);
          ctx.stroke();
          ctx.lineWidth = 0.022;
          ctx.strokeStyle = 'rgba(255,250,235,.32)';
          ctx.beginPath();
          ctx.moveTo(px + 0.045, py + ph - 0.07);
          ctx.lineTo(px + 0.045, py + 0.045);
          ctx.lineTo(px + pw - 0.07, py + 0.045);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(20,16,20,.22)';
          ctx.beginPath();
          ctx.moveTo(px + 0.07, py + ph - 0.045);
          ctx.lineTo(px + pw - 0.045, py + ph - 0.045);
          ctx.lineTo(px + pw - 0.045, py + 0.07);
          ctx.stroke();
          if (crack) {
            const r = random(crack);
            ctx.strokeStyle = 'rgba(28,22,24,.5)';
            ctx.lineWidth = 0.018;
            ctx.beginPath();
            let [cx, cy] = [px + pw * (0.2 + r() * 0.6), py + 0.03];
            ctx.moveTo(cx, cy);
            while (cy < py + ph * 0.75) ctx.lineTo((cx += (r() - 0.5) * 0.18), (cy += 0.06 + r() * 0.1));
            ctx.stroke();
          }
        }
    }
}

function planks(ctx: Ctx, seed: number) {
  const rnd = random(seed);
  const rows = S * 3;
  const hgt = S / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * hgt;
    let x = rnd() * 3;
    const end = x + S;
    while (x < end - 0.01) {
      let l = 2 + rnd() * 2;
      if (end - x - l < 1.4) l = end - x;
      const shade = rnd();
      const own = Math.floor(rnd() * 1e9);
      for (const dx of [0, S, 2 * S]) {
        const px = x - dx;
        if (px + l < 0 || px > S) continue;
        const own1 = random(own);
        ctx.fillStyle =
          shade > 0.5 ? `rgba(255,214,150,${(shade - 0.5) * 0.36})` : `rgba(38,16,4,${(0.5 - shade) * 0.5})`;
        ctx.fillRect(px, y, l, hgt);
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, y, l, hgt);
        ctx.clip();
        ctx.lineWidth = 0.014;
        for (let g = 0; g < 5; g++) {
          const gy = y + (0.12 + own1() * 0.76) * hgt;
          ctx.strokeStyle = `rgba(52,24,8,${0.12 + own1() * 0.22})`;
          ctx.beginPath();
          ctx.moveTo(px, gy);
          ctx.bezierCurveTo(
            px + l * 0.3,
            gy + (own1() - 0.5) * 0.1,
            px + l * 0.6,
            gy + (own1() - 0.5) * 0.1,
            px + l,
            gy,
          );
          ctx.stroke();
        }
        if (own1() < 0.35) {
          const [kx, ky] = [px + l * (0.2 + own1() * 0.6), y + hgt / 2];
          for (const k of [0.07, 0.04]) {
            ctx.strokeStyle = 'rgba(48,20,6,.5)';
            ctx.beginPath();
            ctx.ellipse(kx, ky, k * 1.5, k * 0.8, 0, 0, 7);
            ctx.stroke();
          }
        }
        ctx.restore();
        ctx.fillStyle = 'rgba(28,12,4,.72)';
        ctx.fillRect(px, y, 0.028, hgt);
        ctx.fillStyle = 'rgba(25,12,6,.6)';
        for (const nx of [px + 0.09, px + l - 0.07])
          for (const ny of [y + hgt * 0.25, y + hgt * 0.75]) {
            ctx.beginPath();
            ctx.arc(nx, ny, 0.016, 0, 7);
            ctx.fill();
          }
      }
      x += l;
    }
    ctx.fillStyle = 'rgba(28,12,4,.62)';
    ctx.fillRect(0, y, S, 0.028);
    ctx.fillStyle = 'rgba(255,220,170,.14)';
    ctx.fillRect(0, y + 0.028, S, 0.018);
  }
}

const cobbles = (ctx: Ctx, seed: number) => {
  const G = S * 3;
  for (let y = -1; y <= G; y++)
    for (let x = -1; x <= G; x++) {
      const r = random(Math.floor(hash((x + G) % G, (y + G) % G, seed) * 1e9));
      const [cx, cy] = [(x + 0.5 + (y % 2 ? 0.5 : 0)) / 3, (y + 0.5) / 3];
      const v = 120 + Math.floor(r() * 50);
      const [rx, ry, a] = [0.15 + r() * 0.02, 0.135 + r() * 0.02, (r() - 0.5) * 0.5];
      ctx.fillStyle = `rgb(${v - 34},${v - 40},${v - 42})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, a, 0, 7);
      ctx.fill();
      ctx.fillStyle = `rgb(${v + 8},${v + 2},${v - 6})`;
      ctx.beginPath();
      ctx.ellipse(cx - 0.012, cy - 0.016, rx * 0.84, ry * 0.8, a, 0, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,250,235,.13)';
      ctx.beginPath();
      ctx.ellipse(cx - 0.04, cy - 0.045, rx * 0.4, ry * 0.32, a, 0, 7);
      ctx.fill();
    }
};

interface Texture {
  base: () => HTMLCanvasElement;
  detail: (ctx: Ctx) => void;
}
const wave = (colours: string[], n: number, seed: number) => (ctx: Ctx) =>
  scatter(ctx, n, seed, (c, r) => {
    const l = 0.18 + r() * 0.3;
    c.strokeStyle = colours[Math.floor(r() * colours.length)]!;
    c.lineWidth = 0.025 + r() * 0.02;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-l, 0);
    c.quadraticCurveTo(-l / 2, -0.1 - r() * 0.06, 0, 0);
    c.quadraticCurveTo(l / 2, 0.08, l, -0.02);
    c.stroke();
  });

const TEXTURES: Record<string, Texture> = {
  '': {
    base: () =>
      base(
        [
          [222, 207, 176],
          [235, 223, 197],
          [243, 234, 212],
        ],
        cloud(0.5, 3),
        0.025,
      ),
    detail: (ctx) => scatter(ctx, 260, 11, stroke(['rgba(120,92,52,.13)'], 0.12, 0.012, 0.04, 0, 7)),
  },
  stone: {
    base: () =>
      base(
        [
          [118, 113, 110],
          [146, 140, 133],
          [168, 161, 150],
        ],
        cloud(1, 21),
        0.07,
      ),
    detail: (ctx) => slabs(ctx, 5),
  },
  cobble: {
    base: () =>
      base(
        [
          [62, 55, 48],
          [82, 73, 62],
        ],
        cloud(2, 31),
        0.12,
      ),
    detail: (ctx) => cobbles(ctx, 77),
  },
  wood: {
    base: () =>
      base(
        [
          [122, 78, 42],
          [150, 98, 55],
          [170, 116, 68],
        ],
        cloud(1, 41, 6),
        0.05,
      ),
    detail: (ctx) => planks(ctx, 9),
  },
  grass: {
    base: () =>
      base(
        [
          [62, 92, 40],
          [84, 116, 50],
          [110, 140, 62],
          [128, 152, 72],
        ],
        cloud(0.5, 51),
        0.07,
      ),
    detail: (ctx) => {
      scatter(
        ctx,
        2600,
        1,
        stroke(['#3f6428', '#54802f', '#7ea144', '#93b455', '#496f2b'], 0.13, 0.02, 0.07, -1.6, 1.5),
        0.3,
      );
      scatter(ctx, 46, 2, (c, r) => {
        c.fillStyle = r() < 0.6 ? '#f1edd8' : '#e7c94e';
        for (let i = 0; i < 4; i++) {
          c.beginPath();
          c.arc(Math.cos(i * 1.57) * 0.024, Math.sin(i * 1.57) * 0.024, 0.018, 0, 7);
          c.fill();
        }
      });
    },
  },
  dirt: {
    base: () =>
      base(
        [
          [104, 76, 50],
          [128, 96, 64],
          [150, 116, 80],
        ],
        cloud(1, 61),
        0.09,
      ),
    detail: (ctx) => {
      scatter(ctx, 420, 3, stroke(['rgba(60,38,20,.35)', 'rgba(190,150,105,.35)'], 0.09, 0.022, 0.04, 0, 7));
      scatter(ctx, 130, 4, pebble('#b09a7d', '#7d6a53', 0.05));
    },
  },
  sand: {
    base: () =>
      base(
        [
          [206, 176, 122],
          [222, 194, 140],
          [234, 210, 160],
        ],
        cloud(0.5, 71),
        0.05,
      ),
    detail: (ctx) => {
      scatter(
        ctx,
        230,
        5,
        stroke(['rgba(150,112,58,.32)', 'rgba(255,240,205,.5)'], 0.5, 0.025, 0.16, 0.15, 0.35),
        1,
      );
      scatter(ctx, 40, 6, pebble('#d8c39a', '#a98f63', 0.03));
    },
  },
  snow: {
    base: () =>
      base(
        [
          [196, 210, 226],
          [226, 234, 243],
          [246, 249, 252],
        ],
        cloud(0.5, 81),
        0.015,
      ),
    detail: (ctx) => {
      scatter(ctx, 90, 7, stroke(['rgba(140,164,196,.35)'], 0.6, 0.03, 0.22, 0.2, 0.6), 1);
      scatter(ctx, 260, 8, (c, r) => {
        c.fillStyle = 'rgba(255,255,255,.95)';
        c.fillRect(0, 0, 0.012 + r() * 0.02, 0.012 + r() * 0.02);
      });
    },
  },
  mud: {
    base: () =>
      base(
        [
          [64, 48, 32],
          [86, 66, 44],
          [104, 82, 55],
        ],
        cloud(1, 91),
        0.05,
      ),
    detail: (ctx) => {
      scatter(ctx, 70, 9, (c, r) => {
        const size = 0.1 + r() * 0.22;
        c.scale(1.4, 0.8);
        blob(c, r, size, 9);
        c.fillStyle = 'rgba(38,28,20,.5)';
        c.fill();
        c.strokeStyle = 'rgba(190,170,140,.28)';
        c.lineWidth = 0.02;
        c.stroke();
      });
      scatter(ctx, 160, 10, stroke(['rgba(150,122,84,.4)', 'rgba(40,28,18,.4)'], 0.16, 0.025, 0.08, 0, 1));
    },
  },
  rubble: {
    base: () =>
      base(
        [
          [96, 88, 78],
          [118, 109, 97],
          [134, 125, 112],
        ],
        cloud(1, 101),
        0.1,
      ),
    detail: (ctx) => {
      scatter(ctx, 380, 12, pebble('#a89e8f', '#746a5e', 0.05));
      scatter(ctx, 150, 13, pebble('#b9afa0', '#7a7064', 0.13));
      scatter(ctx, 34, 14, pebble('#c4bbab', '#80766a', 0.24));
    },
  },
  water: {
    base: () =>
      base(
        [
          [58, 124, 142],
          [78, 150, 164],
          [112, 178, 184],
        ],
        cloud(0.5, 111),
        0.02,
      ),
    detail: wave(['rgba(214,242,240,.4)', 'rgba(255,255,255,.28)', 'rgba(30,86,106,.28)'], 210, 15),
  },
  deep: {
    base: () =>
      base(
        [
          [16, 48, 78],
          [26, 66, 98],
          [40, 88, 120],
        ],
        cloud(0.5, 121),
        0.02,
      ),
    detail: wave(['rgba(140,190,215,.24)', 'rgba(8,28,50,.4)'], 170, 16),
  },
  ice: {
    base: () =>
      base(
        [
          [158, 200, 220],
          [190, 222, 234],
          [220, 240, 246],
        ],
        cloud(0.5, 131),
        0.015,
      ),
    detail: (ctx) => {
      const c = cracks(0.5, 133);
      const [layer, l] = canvas(N * 2, N * 2);
      const image = l.createImageData(N * 2, N * 2);
      for (let i = 0; i < N * N * 4; i++) {
        const d = c(((i % (N * 2)) * S) / N / 2, (Math.floor(i / N / 2) * S) / N / 2);
        image.data.set([255, 255, 255, d < 0.05 ? 210 * (1 - d / 0.05) : 0], i * 4);
      }
      l.putImageData(image, 0, 0);
      ctx.drawImage(layer, 0, 0, S, S);
      scatter(
        ctx,
        60,
        17,
        stroke(['rgba(255,255,255,.4)', 'rgba(96,150,180,.3)'], 0.5, 0.03, 0.04, -0.8, 0.3),
        1,
      );
    },
  },
  lava: {
    base: () => {
      const crack = cracks(1, 141);
      const heat = cloud(0.5, 143);
      return base(
        [
          [255, 226, 120],
          [250, 150, 40],
          [214, 70, 18],
          [120, 30, 16],
          [66, 24, 20],
          [48, 22, 22],
        ],
        (x, y) => crack(x, y) * 1.5 + (heat(x, y) - 0.5) * 0.7,
        0.05,
      );
    },
    detail: (ctx) =>
      scatter(ctx, 90, 18, (c, r) => {
        c.fillStyle = 'rgba(255,214,110,.6)';
        c.beginPath();
        c.arc(0, 0, 0.012 + r() * 0.02, 0, 7);
        c.fill();
      }),
  },
  pit: {
    base: () =>
      base(
        [
          [16, 13, 16],
          [28, 24, 27],
          [40, 34, 36],
        ],
        cloud(1, 151),
        0.08,
      ),
    detail: (ctx) => scatter(ctx, 60, 19, pebble('rgba(70,60,60,.5)', 'rgba(30,25,28,.6)', 0.08)),
  },
  rock: {
    base: () => {
      const crack = cracks(1, 161);
      const c = cloud(1, 163);
      return base(
        [
          [34, 30, 34],
          [60, 54, 56],
          [78, 71, 70],
          [94, 86, 82],
        ],
        (x, y) => {
          const d = crack(x, y);
          return Math.min(1, d * 5) * (0.45 + c(x, y) * 0.55);
        },
      );
    },
    detail: (ctx) => {
      scatter(
        ctx,
        240,
        20,
        stroke(['rgba(160,148,136,.24)', 'rgba(14,11,14,.4)'], 0.2, 0.022, 0.08, 0.9, 0.7),
      );
      scatter(ctx, 50, 21, pebble('rgba(120,110,104,.8)', 'rgba(60,54,54,.9)', 0.07));
    },
  },
};
const paper = (a: Colour, b: Colour, c: Colour, seed: number, n: number, marks: string[]): Texture => ({
  base: () => base([a, b, c], cloud(0.5, seed), 0.045),
  detail: (ctx) => scatter(ctx, n, seed + 1, stroke(marks, 0.16, 0.02, 0.05, 0, 7)),
});
type Colour = [number, number, number];
/** Painted paper, for continents. Mountains and trees are drawn on top in land.ts. */
Object.assign(TEXTURES, {
  plains: paper([196, 196, 132], [208, 206, 146], [220, 214, 160], 201, 300, ['rgba(110,112,58,.16)']),
  forest: paper([142, 160, 98], [156, 174, 108], [170, 184, 120], 203, 300, ['rgba(60,84,40,.2)']),
  hills: paper([192, 176, 118], [206, 188, 130], [216, 200, 146], 205, 300, ['rgba(110,84,44,.18)']),
  mountains: paper([170, 156, 132], [186, 172, 148], [200, 188, 164], 207, 420, ['rgba(80,62,48,.2)']),
  desert: paper([226, 200, 138], [234, 210, 152], [242, 222, 170], 209, 300, ['rgba(160,116,58,.18)']),
  swamp: paper([130, 148, 110], [144, 160, 120], [158, 170, 130], 211, 300, ['rgba(50,76,66,.25)']),
  tundra: paper([214, 222, 224], [226, 232, 232], [238, 242, 240], 213, 200, ['rgba(120,140,160,.18)']),
  waste: paper([150, 124, 110], [166, 138, 120], [180, 152, 134], 215, 420, ['rgba(60,36,30,.25)']),
  sea: paper([74, 124, 146], [86, 138, 158], [98, 150, 168], 217, 160, ['rgba(220,240,240,.1)']),
  coast: paper([112, 164, 176], [124, 176, 184], [138, 188, 192], 219, 160, ['rgba(230,246,244,.14)']),
  field: {
    base: () =>
      base(
        [
          [150, 128, 66],
          [172, 150, 80],
          [188, 168, 96],
        ],
        cloud(1, 221),
        0.05,
      ),
    detail: (ctx: Ctx) => {
      for (let y = 0; y < S * 4; y++) {
        ctx.fillStyle = y % 2 ? 'rgba(84,62,26,.38)' : 'rgba(132,146,62,.42)';
        ctx.fillRect(0, y / 4 + 0.03, S, 0.13);
      }
      scatter(
        ctx,
        500,
        223,
        stroke(['rgba(94,112,40,.5)', 'rgba(220,200,120,.35)'], 0.1, 0.03, 0.02, 0, 0.4),
      );
    },
  },
} satisfies Record<string, Texture>);

/** Ground this version does not know, for example from a newer file. */
const OTHER: Texture = {
  base: () =>
    base(
      [
        [130, 118, 124],
        [156, 144, 148],
      ],
      cloud(1, 171),
    ),
  detail: () => {},
};

const cache = new Map<string, HTMLCanvasElement>();
/** The texture at a size: 8 × 8 squares of `px` pixels each. */
export function texture(key: string, px: number): HTMLCanvasElement {
  const name = `${key} ${px}`;
  const old = cache.get(name);
  if (old) return old;
  const [c, ctx] = canvas(px * S, px * S);
  if (px < 64) {
    // Shrinking the larger drawing step by step keeps small sizes clean.
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(texture(key, px * 2), 0, 0, c.width, c.height);
  } else {
    const t = Object.hasOwn(TEXTURES, key) ? TEXTURES[key]! : OTHER;
    ctx.imageSmoothingQuality = 'high';
    // Wrap the base over the edges as well, so that smoothing leaves no seam.
    const small = t.base();
    const [wide, w] = canvas(N + 4, N + 4);
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) w.drawImage(small, dx + 2, dy + 2);
    const edge = (c.width / N) * 2;
    ctx.drawImage(wide, -edge, -edge, c.width + 2 * edge, c.height + 2 * edge);
    ctx.scale(px, px);
    t.detail(ctx);
  }
  cache.set(name, c);
  return c;
}
/** Forget sizes made for one export or printout. */
export function forget(px: number): void {
  for (let p = px; ; p *= 2) {
    if (![8, 16, 32, 64, 128].includes(p))
      for (const k of cache.keys()) if (k.endsWith(` ${p}`)) cache.delete(k);
    if (p >= 64) break;
  }
}

const SHADE = 41;
let shades: HTMLCanvasElement | null = null;
/** Slow changes in light over many squares, which hide that textures repeat. 4 pixels to a square. */
export function shading(): HTMLCanvasElement {
  if (shades) return shades;
  const [c, ctx] = canvas(SHADE * 4, SHADE * 4);
  const image = ctx.createImageData(c.width, c.height);
  for (let i = 0; i < c.width * c.height; i++) {
    const x = (i % c.width) / 4;
    const y = Math.floor(i / c.width) / 4;
    const p = SHADE;
    const v = noise(x / 4.1, y / 4.1, 10, 5) * 0.65 + noise(x, y, p, 6) * 0.35 - 0.5;
    image.data.set(v > 0 ? [255, 246, 220, v * 70] : [16, 8, 30, -v * 120], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return (shades = c);
}
