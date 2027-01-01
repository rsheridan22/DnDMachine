// Where things are saved, and how files are offered. On its own the app uses this browser. Inside a claude.ai artifact
// it asks the outer page (artifact/index.html), which can reach the viewer's account.
import { browserBackend, Library, type Backend, type Store } from '@dnd/core';

import type { SentMap, SentNow } from './screen.ts';

/** Filled in by vite.config.ts. */
declare const MODE: string;
const hosted = MODE === 'artifact' && window.parent !== window;
/** True inside the artifact, which allows no printing. */
export const inArtifact = hosted;

type Rows = { id: string }[];
let watching: { rows: (rows: Rows) => void; lost: () => void } | null = null;
/** What went wrong, with the code of a question to Claude. */
export class HostError extends Error {
  constructor(
    message: string,
    readonly code = '',
  ) {
    super(message);
  }
}
const calls = new Map<
  number,
  { ok: (v: any) => void; no: (e: Error) => void; part?: (letters: number) => void }
>();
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
    if ('rows' in data) return watching?.rows(data.rows);
    if ('lost' in data) return lost();
    const c = calls.get(data.n);
    if ('letters' in data) return c?.part?.(data.letters);
    calls.delete(data.n);
    if ('error' in data) c?.no(new HostError(data.error, data.code));
    else c?.ok(data.value);
  };
  const page = location.pathname.split('/').at(-2) ?? '';
  window.parent.postMessage({ dndmachine: 'hello', page }, '*', [port2]);
});
const ask = <T>(op: string, ...args: unknown[]): Promise<T> => call(op, args);
const call = async <T>(op: string, args: unknown[], part?: (letters: number) => void): Promise<T> => {
  const port = (await link)!;
  return new Promise<T>((ok, no) => {
    calls.set(++last, { ok, no, ...(part ? { part } : {}) });
    port.postMessage({ n: last, op, args });
  });
};

const local = browserBackend();
const away: Backend = {
  all: (kind: Store) => ask('all', kind),
  put: (kind, row) => ask('put', kind, row),
  remove: (kind, id) => ask('remove', kind, id),
};
const where = async () => {
  await link;
  return onAccount ? away : local;
};
const writing = new Set<Promise<unknown>>();
const track = (p: Promise<void>): Promise<void> => {
  const done = p.catch(() => {}).finally(() => writing.delete(done));
  writing.add(done);
  return p;
};
export const library = new Library({
  all: async (kind) => (await where()).all(kind),
  put: (kind, row) => track(where().then((b) => b.put(kind, row))),
  remove: (kind, id) => track(where().then((b) => b.remove(kind, id))),
});

// ---- the party screen: one page writes what players see, and another shows it at once

/** Tells other windows of this browser. In an account the database does that. */
let channel: BroadcastChannel | null = null;
const others = () => (channel ??= new BroadcastChannel('dndmachine screen'));
function lost(): void {
  watching?.lost();
  setTimeout(() => void follow(), 8000);
}
async function follow(): Promise<void> {
  try {
    if ((await where()) === away) return await ask('watch', 'screen');
    const read = async () => watching?.rows(await local.all('screen'));
    others().onmessage = () => void read().catch(lost);
    await read();
  } catch {
    lost();
  }
}
export const screen = {
  read: async (): Promise<Rows> => (await where()).all('screen'),
  put: (row: SentMap | SentNow): Promise<void> =>
    track(
      where().then(async (b) => {
        await b.put('screen', row as unknown as { id: string } & Record<string, unknown>);
        if (b === local) others().postMessage('changed');
      }),
    ),
  /** Calls back with what is there now, and again after every change. */
  watch(rows: (rows: Rows) => void, gone: () => void): void {
    watching = { rows, lost: gone };
    void follow();
  },
};

const flushes: (() => unknown)[] = [];
/** Something to finish before a link to another page is followed, such as a save that is waiting. */
export const beforeLeaving = (finish: () => unknown): void => void flushes.push(finish);
/** A page that closes takes unfinished saves with it, so links between the tools wait for them. */
addEventListener('click', async (e) => {
  const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (a.target || a.origin !== location.origin || a.getAttribute('href')!.startsWith('#')) return;
  e.preventDefault();
  const finish = async () => {
    // Twice: a first save may lead to another, such as adding a new map to its campaign.
    for (let i = 0; i < 2; i++) {
      await Promise.allSettled(flushes.map(async (f) => f()));
      await Promise.all(writing);
    }
  };
  // An account that doesn't answer must not hold the page.
  await Promise.race([finish(), new Promise((ok) => setTimeout(ok, 4000))]);
  location.href = a.href;
});
/** Questions to Claude. They use the viewer's own allowance, and only the artifact can send them. */
export const claude = {
  /** Whether it can be asked here, and with pictures. */
  can: async (): Promise<{ images: boolean } | null> => (hosted ? ask('claude') : null),
  /** The answer as data. `part` is told how many letters are written so far. */
  json: (question: string, images: Blob[] = [], part?: (letters: number) => void): Promise<unknown> =>
    call('ask', [question, images], part),
  /** Ends every question that is not answered yet. */
  stop: (): Promise<void> => ask('hush'),
};

/** What to show after saving. */
export const savedText = (): string => (onAccount ? 'Saved to your account' : 'Saved in this browser');

/** Offer a file. In the artifact the viewer is asked first, and may say no. */
export async function saveFile(name: string, data: Blob): Promise<void> {
  if (hosted) return ask('download', name, data);
  const url = URL.createObjectURL(data);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
