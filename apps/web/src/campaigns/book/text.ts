// The text of a PDF page in the order people read it. No page code.
export interface Piece {
  text: string;
  /** The left end of the baseline, with y counted down from the top of the page. */
  x: number;
  y: number;
  width: number;
  /** The height of the letters. */
  size: number;
  font: string;
}
interface Line {
  text: string;
  x: number;
  right: number;
  y: number;
  size: number;
  font: string;
}

/** Pieces that follow each other on one baseline. A wide gap is the space between columns, so it ends a line. */
function linesOf(pieces: Piece[]): Line[] {
  const rows: Piece[][] = [];
  for (const p of [...pieces].filter((q) => q.text.trim()).sort((a, b) => a.y - b.y)) {
    const row = rows.findLast((r) => Math.abs(r[0]!.y - p.y) < Math.min(r[0]!.size, p.size) * 0.45);
    if (row) row.push(p);
    else rows.push([p]);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    let now: (Line & { longest: number }) | null = null;
    for (const p of row.sort((a, b) => a.x - b.x)) {
      const gap: number = now ? p.x - now.right : Infinity;
      if (!now || gap > Math.max(now.size, p.size) * 1.1) {
        now = { text: p.text, x: p.x, right: p.x + p.width, y: p.y, size: p.size, font: p.font, longest: 0 };
        lines.push(now);
      } else {
        now.text += (gap > p.size * 0.14 && !/\s$/.test(now.text) && !/^\s/.test(p.text) ? ' ' : '') + p.text;
        now.right = Math.max(now.right, p.x + p.width);
        now.size = Math.max(now.size, p.size);
      }
      // The line takes the typeface of most of its letters.
      if (p.text.length > now.longest) {
        now.longest = p.text.length;
        now.font = p.font;
      }
    }
  }
  return lines;
}

/** The middle of the white strip between two columns, or null when the page has one. */
function gutter(lines: Line[], width: number): number | null {
  let best: { at: number; crossing: number } | null = null;
  for (let at = width * 0.35; at <= width * 0.65; at += 3) {
    const left = lines.filter((l) => l.right <= at).length;
    const right = lines.filter((l) => l.x >= at).length;
    const crossing = lines.length - left - right;
    if (left < 4 || right < 4 || crossing > lines.length * 0.25) continue;
    if (!best || crossing < best.crossing) best = { at, crossing };
  }
  return best?.at ?? null;
}

/** Columns from left to right. A line across both, such as a title, comes between what is above and below it. */
function inOrder(lines: Line[], width: number): Line[][] {
  const at = gutter(lines, width);
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x - b.x);
  if (at === null) return [sorted];
  const out: Line[][] = [];
  let [left, right]: [Line[], Line[]] = [[], []];
  const flush = () => {
    out.push(left, right);
    [left, right] = [[], []];
  };
  for (const l of sorted) {
    if (l.right <= at) left.push(l);
    else if (l.x >= at) right.push(l);
    else {
      flush();
      out.push([l]);
    }
  }
  flush();
  return out.filter((c) => c.length);
}

const common = <T>(list: [T, number][]): T | undefined => {
  const n = new Map<T, number>();
  for (const [k, w] of list) n.set(k, (n.get(k) ?? 0) + w);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
};

/**
 * A page as text. An empty line starts a paragraph, `## ` marks a heading, and `| ` a line in another typeface than the
 * rest of the page: books set the text to read aloud that way.
 */
export function readPage(pieces: Piece[], width: number): string {
  const lines = linesOf(pieces);
  if (!lines.length) return '';
  const size = common(lines.map((l) => [Math.round(l.size * 2) / 2, l.text.length]))!;
  const font = common(
    lines.filter((l) => Math.abs(l.size - size) < 1).map((l): [string, number] => [l.font, l.text.length]),
  );
  let out = '';
  for (const column of inOrder(lines, width)) {
    let last: Line | null = null;
    // The left edge of the column, where paragraphs start a little further in.
    const edge = Math.min(...column.map((l) => l.x));
    for (const l of column) {
      const text = l.text.replace(/\s+/g, ' ').trim();
      const head = l.size > size * 1.15 && text.length < 90;
      const boxed = !head && l.font !== font && text.length > 24;
      const mark = head ? '## ' : boxed ? '| ' : '';
      const apart =
        !last ||
        l.y - last.y > Math.max(l.size, last.size) * 1.65 ||
        (l.x > edge + size * 0.5 &&
          l.x - last.x > size * 0.5 &&
          l.x - last.x < size * 4 &&
          !/^[•*–-]/.test(last.text)) ||
        head !== last.size > size * 1.15;
      out += `${out ? (apart ? '\n\n' : '\n') : ''}${mark}${text}`;
      last = l;
    }
  }
  return out;
}

/** Without the marks, line breaks and hyphens of the page. Paragraphs stay. */
export const plain = (text: string): string =>
  text
    .replace(/^(## |\| )/gm, '')
    .replace(/(\p{L})[-\u00ad]\n(\p{Ll})/gu, '$1$2')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

/** Letters and digits only, with the place of each in the text. */
function bare(text: string): { letters: string; at: number[] } {
  let letters = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (!/[\p{L}\p{N}]/u.test(text[i]!)) continue;
    for (const c of text[i]!.toLowerCase()) {
      letters += c;
      at.push(i);
    }
  }
  return { letters, at };
}
const MOST = 5000;
/**
 * A passage of the book by its first and last words, letter for letter as printed. Spaces, line ends and punctuation
 * in the two may differ. Null when it is not there.
 */
export function passage(text: string, first: string, last: string): string | null {
  const { letters, at } = bare(text);
  const [from, to] = [bare(first).letters, bare(last).letters];
  if (from.length < 6 || to.length < 4) return null;
  for (let a = letters.indexOf(from); a >= 0; a = letters.indexOf(from, a + 1)) {
    const b = letters.indexOf(to, a);
    if (b < 0 || b - a > MOST) continue;
    let end = at[b + to.length - 1]! + 1;
    let start = at[a]!;
    // The marks around it belong to it.
    while (/[.!?…,;:”"’')\]]/.test(text[end] ?? '')) end++;
    while (/[“"‘'([]/.test(text[start - 1] ?? '')) start--;
    return text.slice(start, end);
  }
  return null;
}

export interface Part {
  text: string;
  /** Pages, counted from 1. */
  from: number;
  to: number;
}
/** The pages in parts that are short enough for one question. Parts end before a heading where they can. */
export function parts(pages: { page: number; text: string }[], most = 12000): Part[] {
  const out: Part[] = [];
  let rest = '';
  const starts: { at: number; page: number }[] = [];
  for (const p of pages) {
    if (!p.text) continue;
    if (rest) rest += '\n\n';
    starts.push({ at: rest.length, page: p.page });
    rest += p.text;
  }
  const pageAt = (i: number) => starts.findLast((s) => s.at <= i)?.page ?? starts[0]!.page;
  let at = 0;
  while (at < rest.length) {
    let end = rest.length;
    if (end - at > most) {
      const piece = rest.slice(at, at + most);
      const cut = (mark: string, least: number) => {
        const i = piece.lastIndexOf(mark);
        return i > most * least ? i : -1;
      };
      const where = [cut('\n\n## ', 0.55), cut('\n\n', 0.4), cut('\n', 0.1), most].find((i) => i > 0)!;
      end = at + where;
    }
    const text = rest.slice(at, end);
    if (text.trim()) out.push({ text: text.trim(), from: pageAt(at), to: pageAt(end - 1) });
    at = end;
  }
  return out;
}
