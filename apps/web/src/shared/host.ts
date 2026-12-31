// Where things are saved, and how files are offered. On its own the app uses this browser. Inside a claude.ai artifact
// it asks the outer page (artifact/index.html), which can reach the viewer's account.
import { browserBackend, Library, type Backend, type Kind } from '@dnd/core';

/** Filled in by vite.config.ts. */
declare const MODE: string;
const hosted = MODE === 'artifact' && window.parent !== window;
/** True inside the artifact, which allows no printing. */
export const inArtifact = hosted;

const calls = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
let last = 0;
let onAccount = false;
const link = new Promise<MessagePort | null>((resolve) => {
  if (!hosted) return resolve(null);
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => {
    if ('account' in data) {
      onAccount = data.account;
      return resolve(port1);
    }
    const c = calls.get(data.n);
    calls.delete(data.n);
    if ('error' in data) c?.no(new Error(data.error));
    else c?.ok(data.value);
  };
  const page = location.pathname.split('/').at(-2) ?? '';
  window.parent.postMessage({ dndmachine: 'hello', page }, '*', [port2]);
});
const ask = async <T>(op: string, ...args: unknown[]): Promise<T> => {
  const port = (await link)!;
  return new Promise<T>((ok, no) => {
    calls.set(++last, { ok, no });
    port.postMessage({ n: last, op, args });
  });
};

const local = browserBackend();
const away: Backend = {
  all: (kind: Kind) => ask('all', kind),
  put: (kind, row) => ask('put', kind, row),
  remove: (kind, id) => ask('remove', kind, id),
};
const where = async () => {
  await link;
  return onAccount ? away : local;
};
export const library = new Library({
  all: async (kind) => (await where()).all(kind),
  put: async (kind, row) => (await where()).put(kind, row),
  remove: async (kind, id) => (await where()).remove(kind, id),
});
/** What to show after saving. */
export const savedText = (): string => (onAccount ? 'Saved to your account' : 'Saved in this browser');

/** Offer a file. In the artifact the viewer is asked first, and may say no. */
export async function saveFile(name: string, data: Blob): Promise<void> {
  if (hosted) return ask('download', name, data);
  const url = URL.createObjectURL(data);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
