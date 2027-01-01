// Opens a PDF in the page. Nothing is sent anywhere: run.ts sends Claude the text and the pictures that are needed.
import { getDocument, GlobalWorkerOptions, type PDFPageProxy } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { readPage, type Piece } from './text.ts';

GlobalWorkerOptions.workerSrc = worker;

export interface Page {
  page: number;
  text: string;
  /** It looks like a map: many numbers by themselves, or hardly any text. */
  map: boolean;
}
export interface Ruled {
  picture: Blob;
  /** The height of the page on the ruler, which is 100 wide. */
  high: number;
}
export interface Book {
  name: string;
  pages: number;
  read(page: number): Promise<Page>;
  /** A small picture for the list of pages. */
  small(page: number, width?: number): Promise<HTMLCanvasElement>;
  /** The page with a ruler drawn over it, so that places on it can be told in numbers. */
  ruled(page: number): Promise<Ruled>;
  close(): void;
}

async function draw(page: PDFPageProxy, width: number): Promise<HTMLCanvasElement> {
  const full = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / full.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

export async function openBook(file: File): Promise<Book> {
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    wasmUrl: new URL('../pdf/', document.baseURI).href,
    enableXfa: false,
  });
  const doc = await task.promise;
  return {
    name: file.name.replace(/\.pdf$/i, ''),
    pages: doc.numPages,
    async read(n) {
      const page = await doc.getPage(n);
      const [, , , high] = page.view as [number, number, number, number];
      const wide = page.view[2]! - page.view[0]!;
      const { items } = await page.getTextContent();
      const pieces = items.flatMap((i): Piece[] => {
        if (!('str' in i) || !i.str.trim()) return [];
        const [a, b, , , x, y] = i.transform as number[];
        // Slanted and upright words are decoration or belong to a picture.
        if (Math.abs(b!) > Math.abs(a!) * 0.2) return [];
        const size = Math.hypot(i.transform[2], i.transform[3]) || i.height;
        return [{ text: i.str, x: x! - page.view[0]!, y: high - y!, width: i.width, size, font: i.fontName }];
      });
      const text = readPage(pieces, wide);
      const numbers = pieces.filter((p) => /^\d{1,3}[a-z]?\.?$/i.test(p.text.trim())).length;
      page.cleanup();
      return { page: n, text, map: numbers >= 8 || (n > 1 && text.length < 400) };
    },
    async small(n, width = 150) {
      return draw(await doc.getPage(n), width);
    },
    async ruled(n) {
      const page = await doc.getPage(n);
      const canvas = await draw(page, 1400);
      const ctx = canvas.getContext('2d')!;
      const unit = canvas.width / 100;
      const high = Math.round(canvas.height / unit);
      ctx.font = `bold ${Math.round(unit * 1.3)}px sans-serif`;
      ctx.textBaseline = 'middle';
      const number = (t: number, x: number, y: number) => {
        ctx.fillStyle = '#fffd';
        ctx.fillRect(x - unit * 1.1, y - unit * 0.8, unit * 2.2, unit * 1.6);
        ctx.fillStyle = '#d0006f';
        ctx.fillText(String(t), x, y);
      };
      ctx.textAlign = 'center';
      for (const across of [true, false]) {
        const [length, most] = across ? [canvas.height, 100] : [canvas.width, high];
        for (let t = 5; t < most; t += 5) {
          ctx.fillStyle = t % 10 ? '#ff0a8c55' : '#ff0a8cb0';
          if (across) ctx.fillRect(t * unit - 0.75, 0, 1.5, length);
          else ctx.fillRect(0, t * unit - 0.75, length, 1.5);
        }
      }
      for (let t = 10; t < 100; t += 10)
        for (const y of [unit, canvas.height / 2, canvas.height - unit]) number(t, t * unit, y);
      for (let t = 10; t < high; t += 10)
        for (const x of [unit * 1.2, canvas.width / 2, canvas.width - unit * 1.2]) number(t, x, t * unit);
      const picture = await new Promise<Blob>((ok, no) =>
        canvas.toBlob((b) => (b ? ok(b) : no(new Error('No picture'))), 'image/jpeg', 0.88),
      );
      page.cleanup();
      return { picture, high };
    },
    close: () => void task.destroy(),
  };
}
