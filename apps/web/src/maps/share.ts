// Pictures and paper: saving a map as a PNG and printing it at 1 inch for each square.
import type { GameMap } from '@dnd/core';
import { picture } from './draw.ts';
import { inArtifact, saveFile } from '../shared/host.ts';
import { CAPTION, MARGIN, type Layout, type Sheet } from './paging.ts';
import { forget } from './textures.ts';

/** The most pixels a picture may have. Phones and older browsers fail far above this. */
const MOST = 64e6;
const LONGEST = 16000;
export const SIZES = [50, 70, 100, 140];
export const tooLarge = (map: GameMap, px: number): boolean =>
  map.width * map.height * px * px > MOST || Math.max(map.width, map.height) * px > LONGEST;

const blobOf = (c: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((ok, no) =>
    c.toBlob((b) => (b ? ok(b) : no(new Error('This browser could not make the picture.'))), type, quality),
  );
export const fileName = (name: string): string =>
  name
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'map';

export async function savePng(
  map: GameMap,
  px: number,
  grid: boolean,
  name: string,
  fog = '',
): Promise<void> {
  const c = await picture(map, { x: 0, y: 0, w: map.width, h: map.height }, px, grid, 0, fog);
  forget(px);
  await saveFile(name, await blobOf(c, 'image/png'));
}

const dataUrl = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

/** Dots per inch on paper. */
const INK = 150;
export const MOST_SHEETS = 150;

/** What to say under each sheet: its name, and which sheets go beside it. */
export function caption(l: Layout, s: Sheet): string {
  const at = (row: number, col: number) => l.sheets.find((o) => o.row === row && o.col === col)?.name;
  const [right, below] = [at(s.row, s.col + 1), at(s.row + 1, s.col)];
  return [
    `${s.name}, sheet ${l.sheets.indexOf(s) + 1} of ${l.sheets.length}`,
    right && `${right} goes to the right`,
    below && `${below} goes below`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Build the sheets, open the print window and tidy up afterwards. */
export async function printMap(
  map: GameMap,
  l: Layout,
  grid: boolean,
  title: string,
  progress: (done: number) => void,
  fog = '',
): Promise<void> {
  const holder = document.querySelector<HTMLElement>('#print')!;
  const urls: string[] = [];
  const style = document.createElement('style');
  const { w, h } = l.paper;
  // Sizes in inches. The sheet is a little shorter than the paper, so that rounding never adds an empty page.
  const css = `@page{size:${w}in ${h}in;margin:0}
#print section{width:${w}in;height:${h - 0.02}in;padding:${MARGIN}in}
#print p{height:${CAPTION}in;line-height:${CAPTION}in}`;
  const fit = l.inch !== 1;
  // A small picture of a whole land needs finer dots, and names that can still be read.
  const px = fit ? Math.max(8, Math.round(2 * INK * l.inch)) : INK;
  const done = () => {
    document.documentElement.classList.remove('printing');
    holder.replaceChildren();
    style.remove();
    for (const u of urls) URL.revokeObjectURL(u);
  };
  holder.replaceChildren();
  try {
    for (const [i, s] of l.sheets.entries()) {
      const c = await picture(map, s, px, grid, fit ? 0.1 * 2 * INK : 0, fog);
      const blob = await blobOf(c, 'image/jpeg', 0.92);
      const url = inArtifact ? await dataUrl(blob) : URL.createObjectURL(blob);
      urls.push(url);
      const img = Object.assign(new Image(), { src: url, alt: '' });
      img.style.width = `${s.w * l.inch}in`;
      img.style.height = `${s.h * l.inch}in`;
      const p = document.createElement('p');
      p.textContent = [fit ? '' : caption(l, s), title].filter(Boolean).join(' · ');
      const page = document.createElement('section');
      page.append(img, p);
      holder.append(page);
      await img.decode();
      progress(i + 1);
    }
  } catch (e) {
    done();
    throw e;
  } finally {
    forget(px);
  }
  if (inArtifact) {
    // Printing is not allowed there, so offer a page that prints itself once it is opened.
    const page = document.implementation.createHTMLDocument(title || 'Map');
    page.head.insertAdjacentHTML(
      'beforeend',
      '<meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}img{display:block}section{break-after:page;overflow:hidden}p{font:12px sans-serif}</style>',
    );
    page.head.append(Object.assign(page.createElement('style'), { textContent: css }));
    const sheets = page.createElement('div');
    sheets.id = 'print';
    sheets.append(...[...holder.children].map((x) => page.importNode(x, true)));
    page.body.append(sheets);
    page.body.setAttribute('onload', 'print()');
    done();
    return saveFile(
      `${fileName(title)}-to-print.html`,
      new Blob([`<!DOCTYPE html>${page.documentElement.outerHTML}`], { type: 'text/html' }),
    );
  }
  style.textContent = css;
  document.head.append(style);
  document.documentElement.classList.add('printing');
  window.addEventListener('afterprint', done, { once: true });
  window.print();
}
