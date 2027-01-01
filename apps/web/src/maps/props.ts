// Stairs, furniture and plants, drawn from above in a square from (0, 0) to (1, 1).
import { random } from './random.ts';

type Ctx = CanvasRenderingContext2D;
const circle = (c: Ctx, x: number, y: number, r: number, fill: string | CanvasGradient, line?: string) => {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.strokeStyle = line;
    c.stroke();
  }
};
const box = (c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, line?: string) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (line) {
    c.strokeStyle = line;
    c.stroke();
  }
};
const lines = (c: Ctx, colour: string, width: number, ...list: [number, number, number, number][]) => {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.beginPath();
  for (const [a, b, x, y] of list) {
    c.moveTo(a, b);
    c.lineTo(x, y);
  }
  c.stroke();
};
/** A lump with an uneven edge, lighter towards the top left. */
const lump = (
  c: Ctx,
  r: number,
  seed: number,
  points: number,
  rough: number,
  dark: string,
  mid: string,
  light: string,
) => {
  const g = c.createRadialGradient(0.5 - r * 0.35, 0.5 - r * 0.4, r * 0.1, 0.5, 0.5, r * 1.05);
  g.addColorStop(0, light);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, dark);
  const rnd = random(seed);
  c.beginPath();
  for (let i = 0; i <= points; i++) {
    const a = ((i % points) / points) * Math.PI * 2;
    const d = r * (1 - rough / 2);
    if (!i) c.moveTo(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d);
    else {
      const before = ((i - 0.5) / points) * Math.PI * 2;
      const out = r * (1 + rough * (0.2 + rnd()));
      c.quadraticCurveTo(
        0.5 + Math.cos(before) * out,
        0.5 + Math.sin(before) * out,
        0.5 + Math.cos(a) * d,
        0.5 + Math.sin(a) * d,
      );
    }
  }
  c.closePath();
  c.fillStyle = g;
  c.fill();
};

const WOOD = '#8a5a30';
const WOOD_LIGHT = '#a87343';
const EDGE = '#3b2210';
const STONE = '#a9a196';
const STONE_EDGE = '#4a443e';

/** A fireplace with its back flat against the wall at the top, and its opening towards the room. */
const hearth = (lit: boolean) => (c: Ctx, plain: () => void) => {
  c.lineWidth = 0.03;
  // The stone floor in front, then the two sides and the back.
  box(c, 0.1, 0.4, 0.8, 0.22, 0.02, '#8d857b', STONE_EDGE);
  box(c, 0.02, 0, 0.96, 0.46, 0.02, STONE, STONE_EDGE);
  plain();
  lines(c, 'rgba(74,68,62,.7)', 0.018, [0.02, 0.23, 0.2, 0.23], [0.8, 0.23, 0.98, 0.23]);
  lines(c, 'rgba(74,68,62,.7)', 0.018, [0.37, 0.48, 0.37, 0.61], [0.63, 0.48, 0.63, 0.61]);
  c.fillStyle = '#1d1512';
  c.fillRect(0.2, 0.1, 0.6, 0.37);
  if (lit) {
    const glow = c.createRadialGradient(0.5, 0.36, 0.05, 0.5, 0.42, 0.55);
    glow.addColorStop(0, 'rgba(255,170,60,.7)');
    glow.addColorStop(1, 'rgba(255,140,30,0)');
    c.fillStyle = glow;
    c.fillRect(-0.05, 0.1, 1.1, 0.87);
  }
  c.lineCap = 'round';
  lines(c, lit ? EDGE : '#5d5148', 0.08, [0.3, 0.38, 0.7, 0.3], [0.32, 0.28, 0.68, 0.39]);
  if (!lit) return;
  for (const [r, colour] of [
    [1, '#e4571b'],
    [0.7, '#f9a126'],
    [0.38, '#fff0a8'],
  ] as const) {
    c.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const d = i % 2 ? r * 0.6 : r;
      c.lineTo(0.5 + Math.cos(a) * d * 0.25, 0.3 + Math.sin(a) * d * 0.16);
    }
    c.closePath();
    c.fillStyle = colour;
    c.fill();
  }
};

/** Steps get narrower and darker towards the lower end, so the direction can be read. */
const stairs = (up: boolean) => (c: Ctx, plain: () => void) => {
  const n = 6;
  box(c, 0.04, 0, 0.92, 1, 0, '#37312e');
  plain();
  for (let i = 0; i < n; i++) {
    const t = 1 - i / (n - 1);
    const v = Math.round(92 + 100 * (up ? 1 - t : t));
    const inset = 0.05 + (1 - t) * 0.13;
    const y = 1 - (i + 1) / n;
    c.fillStyle = `rgb(${v},${v - 5},${v - 13})`;
    c.fillRect(inset, y + 0.02, 1 - 2 * inset, 1 / n - 0.028);
    c.fillStyle = 'rgba(255,250,235,.35)';
    c.fillRect(inset, y + (up ? 0.02 : 1 / n - 0.03), 1 - 2 * inset, 0.022);
  }
  // An arrow that points the way you walk to go up or down.
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [colour, width] of [
    ['rgba(20,14,10,.85)', 0.1],
    [up ? '#ffe08a' : '#a9d8ff', 0.05],
  ] as const) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(0.5, 0.74);
    c.lineTo(0.5, 0.28);
    c.moveTo(0.37, 0.42);
    c.lineTo(0.5, 0.28);
    c.lineTo(0.63, 0.42);
    c.stroke();
  }
};

/** `plain` turns the shadow off once the outer shape is drawn. */
const DRAW: Record<string, (c: Ctx, plain: () => void) => void> = {
  'stairs-up': stairs(true),
  'stairs-down': stairs(false),
  ladder(c) {
    c.lineCap = 'round';
    lines(c, EDGE, 0.13, [0.3, 0.06, 0.3, 0.94], [0.7, 0.06, 0.7, 0.94]);
    const rungs = [0.18, 0.34, 0.5, 0.66, 0.82].map((y): [number, number, number, number] => [
      0.3,
      y,
      0.7,
      y,
    ]);
    lines(c, EDGE, 0.1, ...rungs);
    c.shadowColor = 'transparent';
    lines(c, WOOD_LIGHT, 0.055, ...rungs);
    lines(c, WOOD_LIGHT, 0.08, [0.3, 0.06, 0.3, 0.94], [0.7, 0.06, 0.7, 0.94]);
  },
  pillar(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.13, 0.13, 0.74, 0.74, 0.05, '#8d857a', STONE_EDGE);
    const g = c.createRadialGradient(0.4, 0.38, 0.03, 0.5, 0.5, 0.33);
    g.addColorStop(0, '#e6dfd2');
    g.addColorStop(1, '#948b7e');
    circle(c, 0.5, 0.5, 0.31, g, STONE_EDGE);
    plain();
    c.lineWidth = 0.02;
    c.beginPath();
    c.arc(0.5, 0.5, 0.21, 0, 7);
    c.strokeStyle = 'rgba(74,68,62,.45)';
    c.stroke();
  },
  statue(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.1, 0.1, 0.8, 0.8, 0.06, STONE, STONE_EDGE);
    plain();
    c.lineWidth = 0.02;
    box(c, 0.17, 0.17, 0.66, 0.66, 0.04, '#bdb5a8', 'rgba(74,68,62,.5)');
    c.shadowColor = 'rgba(0,0,0,.5)';
    c.beginPath();
    c.ellipse(0.5, 0.54, 0.28, 0.15, 0, 0, 7);
    c.fillStyle = '#dcd5c8';
    c.fill();
    c.strokeStyle = STONE_EDGE;
    c.stroke();
    c.lineCap = 'round';
    lines(c, STONE_EDGE, 0.1, [0.72, 0.52, 0.76, 0.26]);
    lines(c, '#dcd5c8', 0.06, [0.72, 0.52, 0.76, 0.26]);
    c.lineWidth = 0.02;
    circle(c, 0.5, 0.5, 0.12, '#f0eadf', STONE_EDGE);
  },
  altar(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.05, 0.22, 0.9, 0.56, 0.03, '#c9c1b3', STONE_EDGE);
    plain();
    box(c, 0.33, 0.22, 0.34, 0.56, 0, '#8f2632');
    lines(c, '#dcb350', 0.025, [0.37, 0.22, 0.37, 0.78], [0.63, 0.22, 0.63, 0.78]);
    for (const x of [0.17, 0.83]) {
      circle(c, x, 0.5, 0.09, 'rgba(255,205,90,.35)');
      circle(c, x, 0.5, 0.05, '#f7ecd0');
      circle(c, x, 0.5, 0.022, '#f59b23');
    }
    c.lineWidth = 0.02;
    circle(c, 0.5, 0.5, 0.09, '#dcb350', '#6b4d10');
    circle(c, 0.5, 0.5, 0.055, '#7a5a16');
  },
  fountain(c, plain) {
    c.lineWidth = 0.035;
    circle(c, 0.5, 0.5, 0.45, STONE, STONE_EDGE);
    plain();
    const g = c.createRadialGradient(0.5, 0.5, 0.05, 0.5, 0.5, 0.36);
    g.addColorStop(0, '#d5f3f3');
    g.addColorStop(0.5, '#6db7c4');
    g.addColorStop(1, '#357d94');
    c.lineWidth = 0.025;
    circle(c, 0.5, 0.5, 0.35, g, STONE_EDGE);
    c.strokeStyle = 'rgba(255,255,255,.6)';
    c.lineWidth = 0.018;
    for (const r of [0.2, 0.28]) {
      c.beginPath();
      c.arc(0.5, 0.5, r, 0.4, 5.2);
      c.stroke();
    }
    c.lineWidth = 0.02;
    circle(c, 0.5, 0.5, 0.1, '#d8d1c4', STONE_EDGE);
    circle(c, 0.5, 0.5, 0.045, '#fff');
  },
  fire(c, plain) {
    plain();
    const glow = c.createRadialGradient(0.5, 0.5, 0.05, 0.5, 0.5, 0.75);
    glow.addColorStop(0, 'rgba(255,170,60,.65)');
    glow.addColorStop(1, 'rgba(255,140,30,0)');
    c.fillStyle = glow;
    c.fillRect(-0.3, -0.3, 1.6, 1.6);
    c.lineWidth = 0.02;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      circle(
        c,
        0.5 + Math.cos(a) * 0.32,
        0.5 + Math.sin(a) * 0.32,
        0.085,
        i % 2 ? '#8d857b' : '#a39a8e',
        '#3d3732',
      );
    }
    c.lineCap = 'round';
    lines(c, EDGE, 0.1, [0.32, 0.6, 0.68, 0.42], [0.36, 0.38, 0.66, 0.64]);
    const flame = (r: number, colour: string) => {
      c.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const d = i % 2 ? r * 0.55 : r;
        c.lineTo(0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d);
      }
      c.closePath();
      c.fillStyle = colour;
      c.fill();
    };
    flame(0.25, '#e4571b');
    flame(0.18, '#f9a126');
    flame(0.1, '#fff0a8');
  },
  hearth: hearth(true),
  'hearth-out': hearth(false),
  table(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.05, 0.14, 0.9, 0.72, 0.05, WOOD, EDGE);
    plain();
    lines(c, 'rgba(50,26,8,.55)', 0.02, [0.07, 0.38, 0.93, 0.38], [0.07, 0.62, 0.93, 0.62]);
    lines(c, 'rgba(255,220,170,.3)', 0.02, [0.09, 0.18, 0.91, 0.18]);
    c.lineWidth = 0.015;
    circle(c, 0.3, 0.44, 0.09, '#d9cfbd', '#6e6355');
    circle(c, 0.3, 0.44, 0.055, '#c2ae8c');
    circle(c, 0.66, 0.56, 0.05, '#c79a3c', '#5f4310');
  },
  chair(c, plain) {
    c.lineWidth = 0.03;
    box(c, 0.27, 0.3, 0.46, 0.44, 0.05, WOOD_LIGHT, EDGE);
    plain();
    box(c, 0.24, 0.24, 0.52, 0.11, 0.04, WOOD, EDGE);
  },
  bed(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.14, 0.04, 0.72, 0.92, 0.05, WOOD, EDGE);
    plain();
    c.lineWidth = 0.02;
    box(c, 0.19, 0.09, 0.62, 0.82, 0.04, '#e9e2d2', '#7d7363');
    box(c, 0.27, 0.12, 0.46, 0.19, 0.07, '#fffaf0', '#a79c88');
    box(c, 0.19, 0.38, 0.62, 0.53, 0.04, '#4f6b8f', '#2b3d56');
    box(c, 0.19, 0.38, 0.62, 0.1, 0.03, '#d9dfe8');
  },
  shelf(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.03, 0.06, 0.94, 0.4, 0.02, WOOD, EDGE);
    plain();
    box(c, 0.08, 0.11, 0.84, 0.3, 0, '#2f1a0b');
    const rnd = random(4);
    const books = ['#8f2f2b', '#2f5d6e', '#b98a32', '#4d6b3a', '#6a4a78', '#c7b694'];
    for (let x = 0.09; x < 0.88;) {
      const w = 0.04 + rnd() * 0.035;
      const h = 0.2 + rnd() * 0.08;
      box(c, x, 0.41 - h, w, h, 0.008, books[Math.floor(rnd() * books.length)]!);
      x += w + 0.008;
    }
  },
  /** Small, and just clear of the wall, which covers the first eighth of the square. */
  painting(c, plain) {
    c.translate(0, 0.035);
    c.lineWidth = 0.018;
    box(c, 0.29, 0.1, 0.42, 0.2, 0.012, '#c99a35', '#4a3208');
    plain();
    box(c, 0.325, 0.133, 0.35, 0.134, 0, '#a9c4cf', '#5f4310');
    c.beginPath();
    c.rect(0.33, 0.138, 0.34, 0.124);
    c.clip();
    circle(c, 0.59, 0.17, 0.02, '#fff0b8');
    shape(c, '#5d7466', 0.33, 0.24, 0.42, 0.165, 0.5, 0.24);
    c.fillStyle = '#3f5a37';
    c.fillRect(0.33, 0.222, 0.34, 0.05);
  },
  /** Nothing in particular: a dumbwaiter, a hatch, a shaft, a safe. It stands against the wall. */
  small(c, plain) {
    c.lineWidth = 0.03;
    box(c, 0.31, 0.14, 0.38, 0.38, 0.02, '#b9b2a6', '#2e2a27');
    plain();
    c.lineWidth = 0.02;
    box(c, 0.365, 0.195, 0.27, 0.27, 0.01, '#6b655e', '#2e2a27');
  },
  chest(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.14, 0.24, 0.72, 0.52, 0.06, WOOD, EDGE);
    plain();
    box(c, 0.14, 0.24, 0.72, 0.3, 0.06, WOOD_LIGHT, EDGE);
    c.fillStyle = '#c99a35';
    for (const x of [0.22, 0.7]) c.fillRect(x, 0.24, 0.07, 0.52);
    c.lineWidth = 0.02;
    box(c, 0.44, 0.47, 0.12, 0.14, 0.02, '#e7c05a', '#5f4310');
    circle(c, 0.5, 0.54, 0.02, '#33220a');
  },
  barrel(c, plain) {
    c.lineWidth = 0.05;
    circle(c, 0.5, 0.5, 0.35, WOOD, '#4d4a4a');
    plain();
    lines(
      c,
      'rgba(45,22,6,.6)',
      0.02,
      [0.36, 0.2, 0.36, 0.8],
      [0.5, 0.17, 0.5, 0.83],
      [0.64, 0.2, 0.64, 0.8],
    );
    c.lineWidth = 0.03;
    c.beginPath();
    c.arc(0.5, 0.5, 0.29, 0, 7);
    c.strokeStyle = '#6d4522';
    c.stroke();
    circle(c, 0.6, 0.42, 0.035, '#2c1606');
  },
  crate(c, plain) {
    c.lineWidth = 0.035;
    box(c, 0.13, 0.13, 0.74, 0.74, 0.02, WOOD_LIGHT, EDGE);
    plain();
    lines(c, 'rgba(60,30,10,.5)', 0.02, [0.38, 0.15, 0.38, 0.85], [0.62, 0.15, 0.62, 0.85]);
    lines(c, EDGE, 0.13, [0.2, 0.8, 0.8, 0.2]);
    lines(c, '#94602f', 0.09, [0.2, 0.8, 0.8, 0.2]);
    c.strokeStyle = '#94602f';
    c.lineWidth = 0.09;
    c.strokeRect(0.19, 0.19, 0.62, 0.62);
    c.strokeStyle = 'rgba(45,22,6,.7)';
    c.lineWidth = 0.018;
    c.strokeRect(0.24, 0.24, 0.52, 0.52);
  },
  tree(c, plain) {
    lump(c, 0.56, 3, 11, 0.24, '#26421c', '#3c6428', '#5c8a38');
    plain();
    const rnd = random(8);
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 7;
      const d = Math.sqrt(rnd()) * 0.42;
      const lit = 0.5 - (Math.cos(a) + Math.sin(a)) * d;
      circle(
        c,
        0.5 + Math.cos(a) * d,
        0.5 + Math.sin(a) * d,
        0.07 + rnd() * 0.05,
        lit > 0.5 ? 'rgba(150,190,86,.4)' : 'rgba(24,48,20,.34)',
      );
    }
  },
  bush(c, plain) {
    lump(c, 0.33, 6, 8, 0.3, '#34551f', '#527a30', '#80a64a');
    plain();
    for (const [x, y] of [
      [0.42, 0.4],
      [0.58, 0.46],
      [0.46, 0.6],
      [0.63, 0.62],
    ] as const)
      circle(c, x, y, 0.028, '#c8413a');
  },
  boulder(c, plain) {
    lump(c, 0.4, 12, 7, 0.1, '#5c544c', '#8d8478', '#c3bbad');
    plain();
    c.lineJoin = 'round';
    lines(
      c,
      'rgba(50,44,40,.6)',
      0.022,
      [0.4, 0.3, 0.5, 0.48],
      [0.5, 0.48, 0.42, 0.66],
      [0.5, 0.48, 0.72, 0.52],
    );
  },
};
const INK = '#3a2414';
const RED = '#b0492f';
const WALL = '#efe0bd';
const SLATE = '#5d6b7c';
const shape = (c: Ctx, fill: string, ...p: number[]) => {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.stroke();
};
/** Signs on a continent are seen from the front, standing on `y`. */
const house = (c: Ctx, x: number, y: number, w: number, h: number, roof = RED) => {
  shape(c, WALL, x, y, x, y - h, x + w, y - h, x + w, y);
  shape(c, roof, x - 0.03, y - h, x + w / 2, y - h - w * 0.62, x + w + 0.03, y - h);
};
const tower = (c: Ctx, x: number, y: number, w: number, h: number, roof = '') => {
  shape(c, WALL, x, y, x, y - h, x + w, y - h, x + w, y);
  if (roof) return shape(c, roof, x - 0.03, y - h, x + w / 2, y - h - w * 1.3, x + w + 0.03, y - h);
  const t = w / 5;
  c.fillStyle = WALL;
  for (const k of [0, 2, 4]) {
    c.fillRect(x + k * t, y - h - t, t, t);
    c.strokeRect(x + k * t, y - h - t, t, t);
  }
};
const SIGNS: typeof DRAW = {
  city(c, plain) {
    tower(c, 0.42, 0.62, 0.17, 0.42, RED);
    plain();
    house(c, 0.18, 0.64, 0.2, 0.2);
    house(c, 0.64, 0.64, 0.19, 0.22, SLATE);
    house(c, 0.32, 0.7, 0.15, 0.14, SLATE);
    house(c, 0.53, 0.7, 0.15, 0.14);
    tower(c, 0.06, 0.86, 0.14, 0.3);
    tower(c, 0.8, 0.86, 0.14, 0.3);
    shape(c, '#d6c49a', 0.2, 0.86, 0.2, 0.68, 0.8, 0.68, 0.8, 0.86);
    shape(c, INK, 0.44, 0.86, 0.44, 0.76, 0.5, 0.72, 0.56, 0.76, 0.56, 0.86);
  },
  town(c, plain) {
    tower(c, 0.44, 0.66, 0.15, 0.3, SLATE);
    plain();
    house(c, 0.18, 0.74, 0.25, 0.18);
    house(c, 0.58, 0.74, 0.25, 0.18);
    house(c, 0.36, 0.84, 0.28, 0.18);
  },
  village(c, plain) {
    house(c, 0.22, 0.66, 0.26, 0.17);
    plain();
    house(c, 0.5, 0.78, 0.28, 0.18);
  },
  castle(c, plain) {
    tower(c, 0.36, 0.7, 0.28, 0.48);
    plain();
    tower(c, 0.14, 0.82, 0.18, 0.4);
    tower(c, 0.68, 0.82, 0.18, 0.4);
    shape(c, '#d6c49a', 0.32, 0.82, 0.32, 0.56, 0.68, 0.56, 0.68, 0.82);
    shape(c, INK, 0.43, 0.82, 0.43, 0.7, 0.5, 0.64, 0.57, 0.7, 0.57, 0.82);
    c.beginPath();
    c.moveTo(0.5, 0.16);
    c.lineTo(0.5, 0.02);
    c.stroke();
    shape(c, RED, 0.5, 0.02, 0.66, 0.06, 0.5, 0.11);
  },
  port(c, plain) {
    circle(c, 0.5, 0.5, 0.36, WALL, INK);
    plain();
    c.strokeStyle = '#24506a';
    c.lineWidth = 0.065;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0.5, 0.29, 0.055, 0, 7);
    c.moveTo(0.5, 0.35);
    c.lineTo(0.5, 0.72);
    c.moveTo(0.39, 0.43);
    c.lineTo(0.61, 0.43);
    c.moveTo(0.3, 0.56);
    c.quadraticCurveTo(0.33, 0.72, 0.5, 0.73);
    c.quadraticCurveTo(0.67, 0.72, 0.7, 0.56);
    c.stroke();
  },
  watch(c, plain) {
    tower(c, 0.38, 0.84, 0.24, 0.52, SLATE);
    plain();
    shape(c, INK, 0.47, 0.84, 0.47, 0.72, 0.53, 0.72, 0.53, 0.84);
    shape(c, INK, 0.47, 0.5, 0.47, 0.42, 0.53, 0.42, 0.53, 0.5);
  },
  shrine(c, plain) {
    shape(c, WALL, 0.14, 0.42, 0.5, 0.2, 0.86, 0.42);
    shape(c, WALL, 0.14, 0.82, 0.14, 0.75, 0.86, 0.75, 0.86, 0.82);
    plain();
    for (const x of [0.2, 0.38, 0.55, 0.72]) shape(c, WALL, x, 0.75, x, 0.42, x + 0.08, 0.42, x + 0.08, 0.75);
  },
  ruin(c, plain) {
    shape(c, '#cfc3a8', 0.16, 0.82, 0.16, 0.36, 0.24, 0.42, 0.3, 0.32, 0.34, 0.56, 0.34, 0.82);
    shape(c, '#cfc3a8', 0.62, 0.82, 0.62, 0.5, 0.7, 0.56, 0.76, 0.44, 0.82, 0.5, 0.82, 0.82);
    plain();
    for (const [x, y] of [
      [0.43, 0.76],
      [0.54, 0.79],
    ] as const)
      shape(c, '#b8ab90', x - 0.05, y + 0.05, x - 0.04, y - 0.03, x + 0.04, y - 0.04, x + 0.05, y + 0.05);
  },
  cave(c, plain) {
    lump(c, 0.4, 21, 9, 0.16, '#6f6354', '#94866f', '#c0b294');
    plain();
    c.beginPath();
    c.moveTo(0.32, 0.82);
    c.quadraticCurveTo(0.34, 0.38, 0.52, 0.4);
    c.quadraticCurveTo(0.7, 0.42, 0.7, 0.82);
    c.closePath();
    c.fillStyle = '#1b1210';
    c.fill();
    c.stroke();
  },
  lair(c, plain) {
    circle(c, 0.5, 0.44, 0.27, '#f4ead2', INK);
    shape(c, '#f4ead2', 0.38, 0.64, 0.38, 0.82, 0.62, 0.82, 0.62, 0.64);
    plain();
    c.fillStyle = '#f4ead2';
    c.fillRect(0.4, 0.58, 0.2, 0.1);
    circle(c, 0.4, 0.45, 0.075, INK);
    circle(c, 0.6, 0.45, 0.075, INK);
    shape(c, INK, 0.47, 0.6, 0.5, 0.54, 0.53, 0.6);
    lines(c, INK, 0.03, [0.46, 0.68, 0.46, 0.8], [0.54, 0.68, 0.54, 0.8]);
  },
  camp(c, plain) {
    shape(c, '#d8b777', 0.12, 0.8, 0.5, 0.24, 0.88, 0.8);
    plain();
    shape(c, INK, 0.38, 0.8, 0.5, 0.42, 0.62, 0.8);
    lines(c, INK, 0.035, [0.44, 0.16, 0.5, 0.25], [0.56, 0.16, 0.5, 0.25]);
  },
};
/** Things in the streets of a town, seen from above. */
Object.assign(DRAW, {
  well(c, plain) {
    circle(c, 0.5, 0.5, 0.36, STONE, STONE_EDGE);
    plain();
    circle(c, 0.5, 0.5, 0.24, '#1f4453', STONE_EDGE);
    lines(c, EDGE, 0.13, [0.1, 0.5, 0.9, 0.5]);
    lines(c, WOOD_LIGHT, 0.08, [0.11, 0.5, 0.89, 0.5]);
  },
  stall(c, plain) {
    box(c, 0.08, 0.16, 0.84, 0.66, 0.03, '#f0e6cf', EDGE);
    plain();
    c.fillStyle = '#b8452f';
    for (const k of [0, 2, 4]) c.fillRect(0.1 + k * 0.16, 0.18, 0.16, 0.62);
    c.fillStyle = 'rgba(30,10,10,.2)';
    c.fillRect(0.1, 0.5, 0.8, 0.3);
  },
  keep(c, plain) {
    circle(c, 0.5, 0.5, 0.56, STONE, STONE_EDGE);
    plain();
    c.strokeStyle = STONE_EDGE;
    c.lineWidth = 0.1;
    c.setLineDash([0.16, 0.13]);
    c.beginPath();
    c.arc(0.5, 0.5, 0.5, 0, 7);
    c.stroke();
    c.setLineDash([]);
    circle(c, 0.5, 0.5, 0.36, '#867c70', STONE_EDGE);
  },
  cart(c, plain) {
    for (const y of [0.16, 0.74]) box(c, 0.3, y, 0.36, 0.1, 0.03, '#2b1a0e');
    box(c, 0.16, 0.26, 0.56, 0.48, 0.03, WOOD_LIGHT, EDGE);
    plain();
    lines(c, EDGE, 0.05, [0.72, 0.36, 0.96, 0.42], [0.72, 0.64, 0.96, 0.58]);
    lines(c, 'rgba(60,30,10,.5)', 0.02, [0.18, 0.42, 0.7, 0.42], [0.18, 0.58, 0.7, 0.58]);
    circle(c, 0.36, 0.44, 0.09, '#cfae63');
    circle(c, 0.52, 0.56, 0.1, '#b98f4b');
  },
  boat(c, plain) {
    const hull = (r: number, fill: string) => {
      c.beginPath();
      c.moveTo(0.5, 0.5 - r * 1.75);
      c.quadraticCurveTo(0.5 + r * 1.15, 0.5 - r * 0.5, 0.5 + r * 0.72, 0.5 + r * 1.6);
      c.lineTo(0.5 - r * 0.72, 0.5 + r * 1.6);
      c.quadraticCurveTo(0.5 - r * 1.15, 0.5 - r * 0.5, 0.5, 0.5 - r * 1.75);
      c.fillStyle = fill;
      c.fill();
    };
    hull(0.28, EDGE);
    plain();
    hull(0.25, WOOD);
    hull(0.19, '#5b3718');
    lines(c, WOOD_LIGHT, 0.07, [0.36, 0.42, 0.64, 0.42], [0.35, 0.64, 0.65, 0.64]);
  },
  tent(c, plain) {
    c.lineWidth = 0.03;
    box(c, 0.1, 0.14, 0.8, 0.72, 0.02, '#c9a768', EDGE);
    plain();
    c.fillStyle = '#e0c48c';
    c.fillRect(0.115, 0.155, 0.385, 0.69);
    lines(c, EDGE, 0.035, [0.5, 0.06, 0.5, 0.94]);
    shape(c, '#3a2414', 0.42, 0.86, 0.5, 0.62, 0.58, 0.86);
  },
  grave(c, plain) {
    box(c, 0.3, 0.3, 0.4, 0.58, 0.05, 'rgba(74,54,34,.75)');
    plain();
    box(c, 0.28, 0.12, 0.44, 0.17, 0.06, STONE, STONE_EDGE);
  },
} satisfies typeof DRAW);
export const canDraw = (key: string): boolean => Object.hasOwn(DRAW, key) || Object.hasOwn(SIGNS, key);

/** Draw an object on the square at (x, y). The context must be scaled so that a square is 1 unit. */
export function drawProp(ctx: Ctx, key: string, turn: number, x: number, y: number, px: number): void {
  if (!canDraw(key)) return;
  ctx.save();
  ctx.translate(x + 0.5, y + 0.5);
  ctx.rotate((turn * Math.PI) / 2);
  const sign = Object.hasOwn(SIGNS, key);
  // Signs stand out a little beyond their square, or they could not be read on a whole continent.
  if (sign) ctx.scale(1.55, 1.55);
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.translate(-0.5, -0.5);
  // Shadows are given in pixels and do not turn with the object.
  ctx.shadowColor = 'rgba(10,6,12,.55)';
  ctx.shadowBlur = px * 0.13;
  ctx.shadowOffsetX = px * 0.05;
  ctx.shadowOffsetY = px * 0.07;
  (sign ? SIGNS : DRAW)[key]!(ctx, () => (ctx.shadowColor = 'transparent'));
  ctx.restore();
}
