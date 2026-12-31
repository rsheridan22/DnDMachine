import { saveFile } from './host.ts';

/** Offer text as a file. */
export function download(name: string, text: string, type: string): void {
  // A viewer who says no needs no message.
  saveFile(name, new Blob([text], { type })).catch(() => {});
}
