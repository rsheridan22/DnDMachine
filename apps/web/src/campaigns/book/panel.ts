// The screens that turn a PDF into a campaign: choose, set up, wait, check. run.ts does the asking.
import type { Campaign, Item, Monster } from '@dnd/core';
import { claude } from '../../shared/host.ts';
import { esc } from '../../shared/html.ts';
import { put } from '../../shared/put.ts';
import { picture } from '../../maps/draw.ts';
import { build, type Made } from './build.ts';
import type { Book, Page } from './pdf.ts';
import { MOST_LETTERS, Run, type Job } from './run.ts';
import { parts } from './text.ts';

interface Hooks {
  /** The campaign that gets the chapters, when there is one. */
  into(): Campaign | undefined;
  /** The page shows or hides its other parts. */
  shown(): void;
  items(): Item[];
  save(made: Made): Promise<void>;
}
/** Small pictures of more pages than this would take long. */
const MOST_PICTURES = 80;

let box: HTMLElement | null = null;
let hooks: Hooks;
let can: { images: boolean } | null = null;
let book: Book | null = null;
let pages: Page[] = [];
let from = 1;
let to = 1;
let maps = new Set<number>();
let run: Run | null = null;
let made: Made | null = null;
let without = new Set<number>();
let message = '';
let step: 'choose' | 'reading' | 'setup' | 'work' | 'check' | 'saving' = 'choose';
let free: { monsters: Monster[]; items: Item[] } | null = null;
/** Goes up with every book, so that late answers about an older one are dropped. */
let turn = 0;

export const isOpen = (): boolean => !!box;
export function closeBook(): void {
  if (!box) return;
  if (run?.asking) void claude.stop().catch(() => {});
  if (run) run.stopped = true;
  turn++;
  book?.close();
  book = run = made = null;
  pages = [];
  box.innerHTML = '';
  box.dataset.html = '';
  box = null;
  hooks.shown();
}
export async function openImport(el: HTMLElement, h: Hooks): Promise<void> {
  closeBook();
  box = el;
  hooks = h;
  step = 'choose';
  message = '';
  const mine = ++turn;
  box.innerHTML = '<h2 tabindex="-1">From a PDF</h2><p role="status">One moment…</p>';
  hooks.shown();
  scrollTo(0, 0);
  box.querySelector('h2')!.focus({ preventScroll: true });
  const answer = await claude.can().catch(() => null);
  if (mine !== turn) return;
  can = answer;
  draw();
}

const chosen = () => pages.filter((p) => p.page >= from && p.page <= to);
const letters = () => chosen().reduce((n, p) => n + p.text.length, 0);
const several = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const button = (a: string, text: string, more = '') =>
  `<button type="button" id="book-${a}" data-b="${a}" ${more}>${text}</button>`;

const WHY: Record<string, string> = {
  not_granted: 'Claude was not allowed to answer. Reload the page to be asked again.',
  sampling_disabled: 'Claude is not available for this account.',
  rate_limited: 'Your Claude limit is reached for now. What is done is kept as long as this page is open.',
  session_expired: 'Sign in to claude.ai again, then go on.',
  refused: 'Claude declined to answer this one.',
  invalid_json: 'The answer was cut short or could not be read. Trying again asks for less at a time.',
  prompt_too_large: 'That was too much text at once. Choose fewer pages.',
  cancelled: 'Stopped.',
};
const why = (j: Job) => WHY[j.why ?? ''] ?? 'Something went wrong on the way.';

function setup(): string {
  const n = letters();
  const count = chosen().length;
  const inRange = [...maps].filter((p) => p >= from && p <= to).length;
  const empty = n < count * 80;
  const large = n > MOST_LETTERS;
  const questions = 1 + parts(chosen()).length + inRange;
  const warning = large
    ? `That is too much for one go. Choose fewer pages, such as one chapter: about ${Math.max(1, Math.floor((count * MOST_LETTERS) / n))} at most. Add the next ones to the campaign later.`
    : empty
      ? 'These pages have hardly any text in them. A scanned book is only pictures, and this can’t read those.'
      : '';
  return `<h2 tabindex="-1">${esc(book!.name)}</h2>
<form id="book-range" class="row"><label>From page<input type="number" id="book-from" min="1" max="${book!.pages}" value="${from}"></label><label>to page<input type="number" id="book-to" min="1" max="${book!.pages}" value="${to}"></label><span class="dim">of ${book!.pages}</span></form>
<p class="dim">Leave out the cover, credits and rules. A long book goes chapter by chapter.</p>
${
  can!.images
    ? `<h3>Which pages have maps?</h3><p>Choose the pages with a battle map. Each is drawn again, roughly, as a map you can play on.${count > MOST_PICTURES ? ` Only the first ${MOST_PICTURES} pages are shown.` : ''}</p><div class="pages">${chosen()
        .slice(0, MOST_PICTURES)
        .map(
          (p) =>
            `<label><input type="checkbox" data-map="${p.page}" id="book-map-${p.page}" ${maps.has(p.page) ? 'checked' : ''}><span class="leaf" data-leaf="${p.page}"></span><span>Page ${p.page}</span></label>`,
        )
        .join('')}</div>`
    : '<p class="dim">Maps can’t be read here.</p>'
}
${warning ? `<p class="note" role="alert">${warning}</p>` : ''}
<p id="book-cost">The text${inRange ? ` and ${several(inRange, 'map page')}` : ''} will be sent to Claude in about ${several(questions, 'question')}. They count toward your own Claude usage.</p>
<div class="acts">${button('start', 'Start', `class="pri" ${warning || !n ? 'disabled' : ''}`)}${button('again', 'Choose another PDF')}${button('close', 'Cancel')}</div>`;
}
function work(r: Run): string {
  const done = r.jobs.filter((j) => j.state === 'done').length;
  const failed = r.jobs.filter((j) => j.state === 'failed');
  const reasons = [...new Set(failed.map(why))];
  const state = (j: Job) =>
    j.state === 'done'
      ? 'Done'
      : j.state === 'asking'
        ? j.letters
          ? `Writing… ${j.letters.toLocaleString()} letters`
          : 'Claude is thinking…'
        : j.state === 'failed'
          ? 'Not done'
          : 'Waiting';
  return `<h2 tabindex="-1">${r.asking ? 'Reading' : r.finished ? 'Read' : 'Paused'}: ${esc(book!.name)}</h2>
<p role="status">${done} of ${r.jobs.length} done${r.jobs.length === 1 ? '. The overview shows what comes next' : ''}.</p>
<ol class="jobs">${r.jobs.map((j) => `<li class="${j.state}"><span>${esc(j.name)}</span> <small>${state(j)}</small></li>`).join('')}</ol>
${r.asking ? '<p class="dim">This takes several minutes. Keep this page open.</p>' : ''}
${!r.asking && reasons.length ? `<p class="note" role="alert">${reasons.join(' ')}</p>` : ''}
<div class="acts">${
    r.asking
      ? button('stop', r.stopped ? 'Stopping…' : 'Stop', r.stopped ? 'disabled' : '')
      : `${button('start', failed.some((j) => j.why !== 'cancelled') ? 'Try the rest again' : 'Go on', 'class="pri"')}${r.result() ? button('enough', 'Use what there is') : ''}${button('close', 'Cancel')}`
  }</div>`;
}
function check(m: Made): string {
  const into = hooks.into();
  const old = into?.scenes.length ?? 0;
  const scenes = m.campaign.scenes.slice(old);
  const npcs = m.campaign.npcs.slice(into?.npcs.length ?? 0);
  const all = run!.result()!;
  const read = scenes.filter((s) => s.read).length;
  return `<h2 tabindex="-1">Check it</h2>
${into ? `<p>This is added to “${esc(into.name)}”.</p>` : `<label>Name<input id="book-name" maxlength="120" value="${esc(m.campaign.name)}"></label>`}
<p><b>${several(scenes.length, 'scene')}</b>, ${read} with text to read aloud, <b>${several(npcs.length, into ? 'new NPC' : 'NPC')}</b>, <b>${several(m.encounters.length, 'encounter')}</b>, <b>${several(m.maps.length, 'map')}</b>${m.items.length ? ` and <b>${several(m.items.length, 'new magic item')}</b>` : ''}. Claude can get things wrong, so compare it with the book before you play. Everything can be changed later.</p>
${m.checks.length ? `<h3>Look at these</h3><ul id="book-checks">${m.checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
${
  all.maps.length
    ? `<h3>Maps</h3><p>First the page of the book, then what was drawn from it. Leave out what isn’t close enough to correct by hand.</p>${all.maps
        .map(
          (d, i) =>
            `<div class="pair"><label><input type="checkbox" data-keep="${i}" id="book-keep-${i}" ${without.has(i) ? '' : 'checked'}> Use “${esc(d.map.name)}”</label><div><span class="leaf" data-leaf="${all.mapPages[i]}" data-wide></span><span class="leaf" data-drawn="${i}"></span></div></div>`,
        )
        .join('')}`
    : ''
}
<h3>Scenes</h3><ol class="found">${scenes.map((s) => `<li>${s.key ? `<b>${esc(s.key)}</b> ` : ''}${esc(s.title)}${s.part ? ` <small class="dim">${esc(s.part)}</small>` : ''}</li>`).join('')}</ol>
${npcs.length ? `<h3>NPCs</h3><p>${npcs.map((n) => esc(n.name)).join(', ')}</p>` : ''}
<div class="acts">${button('save', into ? 'Add to the campaign' : 'Make the campaign', `class="pri" ${step === 'saving' ? 'disabled' : ''}`)}${button('close', 'Throw it away')}</div>`;
}

let before = '';
function draw(): void {
  if (!box) return;
  const html =
    step === 'choose' || step === 'reading'
      ? `<h2 tabindex="-1">From a PDF</h2>${
          can
            ? `<p>Choose an adventure you own. Claude reads it and makes ${hooks.into() ? 'more scenes, people, encounters and maps for this campaign' : 'a campaign of it'}. You see everything before it is saved.</p>${step === 'reading' ? `<p role="status">${esc(message)}</p>` : `<label>PDF file<input type="file" id="book-file" accept=".pdf,application/pdf"></label>${message ? `<p class="note" role="alert">${esc(message)}</p>` : ''}`}`
            : '<p id="book-none">This needs Claude, so it works only in the version of this app on claude.ai.</p>'
        }<div class="acts">${button('close', 'Cancel')}</div>`
      : step === 'setup'
        ? setup()
        : step === 'work'
          ? work(run!)
          : check(made!);
  put(box, html);
  // A new step starts at its heading.
  const kind = step === 'saving' ? 'check' : step;
  if (before && before !== kind) {
    scrollTo(0, 0);
    box.querySelector('h2')?.focus({ preventScroll: true });
  }
  before = kind;
  void leaves();
}

const pictures = new Map<string, HTMLCanvasElement>();
let drawing = false;
/** Fill in the pictures one by one. Those that are made already come back at once. */
async function leaves(): Promise<void> {
  const place = () => {
    for (const el of box?.querySelectorAll<HTMLElement>('.leaf:empty') ?? []) {
      const c = pictures.get(nameOf(el));
      if (c) el.append(c);
    }
    return box?.querySelector<HTMLElement>('.leaf:empty') ?? null;
  };
  const nameOf = (el: HTMLElement) =>
    `${turn} ${el.dataset.drawn ? `map ${el.dataset.drawn}` : `${el.dataset.leaf} ${'wide' in el.dataset}`}`;
  if (!place() || drawing) return;
  drawing = true;
  try {
    for (let el = place(); el && book; el = place()) {
      const key = nameOf(el);
      const { drawn, leaf } = el.dataset;
      let c: HTMLCanvasElement;
      try {
        if (drawn) {
          const { map } = run!.result()!.maps[Number(drawn)]!;
          const px = Math.max(4, Math.min(40, Math.floor(700 / Math.max(map.width, map.height))));
          c = await picture(map, { x: 0, y: 0, w: map.width, h: map.height }, px, true, 1.6);
        } else c = await book.small(Number(leaf), 'wide' in el.dataset ? 700 : 150);
        c.setAttribute('role', 'img');
        c.setAttribute('aria-label', drawn ? 'The map that was drawn' : `Page ${leaf}`);
      } catch {
        // A page that can't be drawn stays empty.
        c = document.createElement('canvas');
      }
      pictures.set(key, c);
    }
  } finally {
    drawing = false;
  }
}

async function choose(file: File): Promise<void> {
  const mine = ++turn;
  pictures.clear();
  step = 'reading';
  message = 'Opening…';
  draw();
  try {
    const { openBook } = await import('./pdf.ts');
    const opened = await openBook(file);
    if (mine !== turn) return opened.close();
    book?.close();
    book = opened;
    pages = [];
    for (let n = 1; n <= opened.pages; n++) {
      if (n % 10 === 1) {
        message = `Reading page ${n} of ${opened.pages}…`;
        draw();
      }
      const page = await opened.read(n);
      if (mine !== turn) return;
      pages.push(page);
    }
  } catch (e) {
    if (mine !== turn) return;
    step = 'choose';
    message =
      (e as Error).name === 'PasswordException'
        ? 'This PDF needs a password. Save a copy without one, and choose that.'
        : 'This file could not be opened as a PDF.';
    return draw();
  }
  from = 1;
  // As many pages as fit in one go.
  let n = 0;
  to = Math.max(
    1,
    pages.findLast((p) => (n = pages.slice(0, p.page).reduce((m, q) => m + q.text.length, 0)) <= MOST_LETTERS)
      ?.page ?? 1,
  );
  maps = new Set(can!.images ? pages.filter((p) => p.map).map((p) => p.page) : []);
  step = 'setup';
  message = '';
  draw();
}

async function start(): Promise<void> {
  const mine = turn;
  if (!run) {
    if (!free) {
      const [{ srdMonsters }, { srdItems }] = await Promise.all([
        import('@dnd/content/monsters'),
        import('@dnd/content'),
      ]);
      free = { monsters: srdMonsters, items: srdItems };
    }
    if (mine !== turn || run) return;
    run = new Run(
      {
        pages: chosen(),
        maps: [...maps].filter((p) => p >= from && p <= to).sort((a, b) => a - b),
        ruled: (p) => book!.ruled(p),
        monsters: free.monsters.map((m) => m.name),
      },
      (q, images, letters) => claude.json(q, images, letters),
      () => step === 'work' && draw(),
    );
  }
  const r = run;
  step = 'work';
  draw();
  await r.go();
  if (r === run && r.finished) toCheck();
}
function toCheck(): void {
  const result = run?.result();
  if (!result) return;
  step = 'check';
  without = new Set();
  remake();
}
function remake(): void {
  const all = run!.result()!;
  made = build(
    { ...all, maps: all.maps.filter((_, i) => !without.has(i)) },
    { monsters: free!.monsters, items: [...hooks.items(), ...free!.items] },
    hooks.into(),
  );
  draw();
}

const press: Record<string, () => unknown> = {
  close: () => closeBook(),
  again: () => {
    step = 'choose';
    draw();
  },
  start,
  stop: () => {
    run!.stopped = true;
    draw();
    return claude.stop().catch(() => {});
  },
  enough: toCheck,
  save: async () => {
    const name = (document.getElementById('book-name') as HTMLInputElement | null)?.value.trim();
    const m = made!;
    if (name) m.campaign.name = name;
    step = 'saving';
    draw();
    try {
      await hooks.save(m);
    } catch {
      step = 'check';
      message = '';
      draw();
      box?.insertAdjacentHTML(
        'beforeend',
        '<p class="note" role="alert">It could not be saved. Try again in a moment.</p>',
      );
    }
  },
};
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]');
  if (box && b) void press[b.dataset.b!]?.();
});
document.addEventListener('submit', (e) => {
  if ((e.target as HTMLElement).id === 'book-range') e.preventDefault();
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (!box?.contains(el)) return;
  if (el.id === 'book-file' && el.files?.[0]) return void choose(el.files[0]);
  if (el.id === 'book-from' || el.id === 'book-to') {
    const n = Math.min(book!.pages, Math.max(1, Math.trunc(Number(el.value)) || 1));
    if (el.id === 'book-from') [from, to] = [n, Math.max(n, to)];
    else [from, to] = [Math.min(n, from), n];
    return draw();
  }
  if (el.dataset.map) {
    const n = Number(el.dataset.map);
    if (el.checked) maps.add(n);
    else maps.delete(n);
    return draw();
  }
  if (el.dataset.keep) {
    const n = Number(el.dataset.keep);
    if (el.checked) without.delete(n);
    else without.add(n);
    // A name that was typed stays.
    const name = (document.getElementById('book-name') as HTMLInputElement | null)?.value;
    remake();
    const field = document.getElementById('book-name') as HTMLInputElement | null;
    if (field && name) field.value = name;
  }
});
// Answers that are not saved yet would be lost.
addEventListener('beforeunload', (e) => {
  if (box && (run?.asking || step === 'check')) e.preventDefault();
});
