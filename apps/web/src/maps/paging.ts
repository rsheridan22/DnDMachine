// Splitting a map over sheets of paper at 1 inch for each square. No page code.
export const PAPER = {
  letter: { name: 'Letter', w: 8.5, h: 11 },
  a4: { name: 'A4', w: 210 / 25.4, h: 297 / 25.4 },
  tabloid: { name: 'Tabloid (11 × 17 in.)', w: 11, h: 17 },
  a3: { name: 'A3', w: 297 / 25.4, h: 420 / 25.4 },
} as const;
export type Paper = keyof typeof PAPER;
export type Turn = 'auto' | 'portrait' | 'landscape';

/** Inches kept free at the edges, because most printers can't reach them, and for the line with the page's name. */
export const MARGIN = 0.25;
export const CAPTION = 0.2;

export interface Sheet {
  /** Rows are letters and columns numbers, so B3 goes below A3 and to the right of B2. */
  name: string;
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Layout {
  paper: { w: number; h: number };
  rows: number;
  cols: number;
  sheets: Sheet[];
  /** Inches for each square. */
  inch: number;
}

/** A, B, … Z, AA, AB. */
export function letters(n: number): string {
  let s = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** With `fit` the whole map goes on one sheet, however small that makes it. */
export function layout(width: number, height: number, paper: Paper, turn: Turn, fit = false): Layout {
  const { w, h } = PAPER[paper];
  const one = (pw: number, ph: number): Layout => {
    if (fit) {
      const inch = Math.min((pw - 2 * MARGIN) / width, (ph - 2 * MARGIN - CAPTION) / height);
      const sheets = [{ name: 'A1', row: 0, col: 0, x: 0, y: 0, w: width, h: height }];
      return { paper: { w: pw, h: ph }, rows: 1, cols: 1, sheets, inch };
    }
    const across = Math.floor(pw - 2 * MARGIN);
    const down = Math.floor(ph - 2 * MARGIN - CAPTION);
    const [cols, rows] = [Math.ceil(width / across), Math.ceil(height / down)];
    const sheets: Sheet[] = [];
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const [x, y] = [col * across, row * down];
        sheets.push({
          name: `${letters(row)}${col + 1}`,
          row,
          col,
          x,
          y,
          w: Math.min(across, width - x),
          h: Math.min(down, height - y),
        });
      }
    return { paper: { w: pw, h: ph }, rows, cols, sheets, inch: 1 };
  };
  const portrait = one(w, h);
  if (turn === 'portrait') return portrait;
  const landscape = one(h, w);
  if (fit && turn === 'auto') return landscape.inch > portrait.inch ? landscape : portrait;
  return turn === 'landscape' || landscape.sheets.length < portrait.sheets.length ? landscape : portrait;
}
