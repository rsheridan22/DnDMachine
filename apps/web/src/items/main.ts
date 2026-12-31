// The item designer's page: a list to search, a form to design with, and a preview on a saved character.
import { srdItems } from '@dnd/content';
import { describeEffect, findItem, readItem, sheetOf, type Character, type Item } from '@dnd/core';
import { CL } from '@dnd/core/engine';
import { download } from '../shared/download.ts';
import { joinCampaign } from '../shared/campaign.ts';
import { library, savedText } from '../shared/host.ts';
import { esc, rulesHtml } from '../shared/html.ts';
import { basesFor, basesInWords, fitBases, QUICK_WEAPONS } from './bases.ts';
import { carry, newerOf, sameItem, updateCarried } from './carry.ts';
import { effectRow, picker, says, suggestions } from './effect-form.ts';
import { CHOICES, isWeapon, newRow, problem, setField, toEffects, toRows, type Row } from './effect-rows.ts';
import { itemsInFile } from './file.ts';
import { peers, powerCheck } from './power.ts';
import { isWordsOnly, preview } from './preview.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const BLOCKED = 'This browser is blocking storage, so nothing can be saved.';

const TYPES: [Item['type'], string][] = [
  ['Weapon', 'Weapon'],
  ['Armor', 'Armour'],
  ['Shield', 'Shield'],
  ['Ring', 'Ring'],
  ['Wondrous', 'Wondrous item'],
  ['Staff', 'Staff'],
  ['Rod', 'Rod'],
  ['Wand', 'Wand'],
  ['Potion', 'Potion'],
  ['Scroll', 'Scroll'],
  ['Ammunition', 'Ammunition'],
];
const RARITIES: Item['rarity'][] = [
  'Common',
  'Uncommon',
  'Rare',
  'Very Rare',
  'Legendary',
  'Artifact',
  'Varies',
];
const typeName = (t: Item['type']) => TYPES.find(([k]) => k === t)![1];
const meta = (i: Item) =>
  [typeName(i.type), i.rarity === 'Varies' ? 'rarity varies' : i.rarity, i.attunement && 'needs attunement']
    .filter(Boolean)
    .join(' · ');

// ---- what the page is showing
/** The form: an item whose effects are kept as editable rows. `id` is empty until it is first saved. */
type Draft = Omit<Item, 'effects'> & { rows: Row[] };
let own: Item[] = [];
let party: Character[] = [];
let shown: { page: 'list' } | { page: 'read'; item: Item } | { page: 'edit'; draft: Draft } = {
  page: 'list',
};
let savedAs = '';
let here = location.href;
let who = '';
let base = '';
let sure = '';
const filter = { text: '', type: '', rarity: '', attune: '', all: false };
const open: Record<string, boolean> = {};
const isOpen = (id: string) => !!open[id];

const draftItem = (d: Draft, rows = d.rows): Item => {
  const { rows: _, ...rest } = d;
  const item = readItem({ ...rest, id: d.id || 'hb-new-item', effects: toEffects(rows) });
  return item;
};
/** The item as it stands, leaving out effects that aren't finished. */
const current = (): Item | null =>
  shown.page === 'read'
    ? shown.item
    : shown.page === 'edit'
      ? draftItem(
          shown.draft,
          shown.draft.rows.filter((r) => !problem(r, (shown as { draft: Draft }).draft)),
        )
      : null;
const snapshot = (d: Draft) => JSON.stringify({ ...d, rows: d.rows.map((r) => [r.choice, r.e]) });
const dirty = () => shown.page === 'edit' && snapshot(shown.draft) !== savedAs;

let timer: ReturnType<typeof setTimeout>;
function toast(html: string): void {
  const e = $('roll');
  e.innerHTML = html;
  e.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (e.hidden = true), 8000);
}

async function load(): Promise<void> {
  try {
    own = (await library.list('items')).sort((a, b) => a.name.localeCompare(b.name));
    party = (await library.list('characters')).sort((a, b) => b.t - a.t);
  } catch {
    toast(BLOCKED);
  }
  if (!party.some((c) => c.id === who)) who = party[0]?.id ?? '';
}
const nameOf = (c: Character) => c.name || 'Unnamed';
const className = (k: string) => (CL as Record<string, { n: string }>)[k]?.n ?? '';

// ---- the list
function results(): string {
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (i: Item) => {
    if (filter.type && i.type !== filter.type) return false;
    if (filter.rarity && i.rarity !== filter.rarity) return false;
    if (filter.attune && i.attunement !== (filter.attune === 'yes')) return false;
    const s =
      `${i.name} ${typeName(i.type)} ${i.type} ${i.rarity} ${i.effects.map(describeEffect).join(' ')}`.toLowerCase();
    return words.every((w) => s.includes(w));
  };
  const mine = own.filter(fits);
  // Names first: "weapon +2" also finds the Sun Blade, which has "+2" among its effects.
  const inName = (i: Item) => words.every((w) => i.name.toLowerCase().includes(w));
  const all = srdItems.filter(fits);
  const free = [...all.filter(inName), ...all.filter((i) => !inName(i))];
  const first = filter.all ? free : free.slice(0, 24);
  return `<section class="grp"><h3>Your items <span class="cnt">${mine.length === own.length ? own.length : `${mine.length} of ${own.length}`}</span></h3>${
    mine.length
      ? `<div class="own">${mine.map(ownCard).join('')}</div>`
      : `<p class="dim">${own.length ? 'None of yours match that search.' : 'Nothing here yet. Design a new item, or open one below and change a copy of it.'}</p>`
  }</section>
  <section class="grp"><h3>From the free rules <span class="cnt">${free.length === srdItems.length ? free.length : `${free.length} of ${srdItems.length}`}</span></h3>${
    free.length
      ? `<div class="cards free">${first.map((i) => `<button class="t" data-a="read" data-v="${esc(i.id)}"><b>${esc(i.name)}</b><span>${esc(meta(i))}</span></button>`).join('')}</div>`
      : '<p class="dim">Nothing matches that search.</p>'
  }${free.length > first.length ? `<p><button data-a="all">Show all ${free.length}</button></p>` : ''}</section>`;
}
function ownCard(i: Item): string {
  const label = (what: string) => `aria-label="${what} ${esc(i.name)}"`;
  const does = i.effects.map(describeEffect).join('. ');
  return `<article class="mi"><p><b>${esc(i.name)}</b> <small class="dim">${esc(meta(i))}</small></p>${does ? `<p class="short">${esc(does)}</p>` : ''}
  <div class="mic"><button data-a="edit" data-v="${esc(i.id)}" ${label('Change')}>Change</button><button data-a="copy" data-v="${esc(i.id)}" ${label('Copy')}>Copy</button><button data-a="file" data-v="${esc(i.id)}" ${label('Download')}>Download</button><button data-a="del" data-v="${esc(i.id)}" ${label(sure === i.id ? 'Really delete' : 'Delete')}>${sure === i.id ? 'Really delete?' : 'Delete'}</button></div></article>`;
}
const pick = (id: string, label: string, list: [string, string][], now: string) =>
  `<label>${label}<select id="${id}">${list.map(([v, l]) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
function listPage(): string {
  return `<div class="top"><button class="pri" data-a="new">Design a new item</button><label class="filebtn">Add an item from a file<input type="file" id="load" accept=".json,application/json"></label></div>
  <div class="row filters"><label class="find">Search<input type="search" id="f-text" value="${esc(filter.text)}" placeholder="Sword, fire, stealth…"></label>${pick('f-type', 'Type', [['', 'Any'], ...TYPES], filter.type)}${pick('f-rarity', 'Rarity', [['', 'Any'], ...RARITIES.map((r): [string, string] => [r, r])], filter.rarity)}${pick(
    'f-attune',
    'Attunement',
    [
      ['', 'Any'],
      ['no', 'Not needed'],
      ['yes', 'Needed'],
    ],
    filter.attune,
  )}</div><div id="results">${results()}</div>`;
}

// ---- one item from the free rules
const effectsList = (i: Item) =>
  i.effects.length
    ? `<ul>${i.effects.map((e) => `<li>${esc(describeEffect(e))}</li>`).join('')}</ul>`
    : '<p class="dim">Changes no numbers on the sheet.</p>';
const readPage = (i: Item) =>
  `<p><button data-a="home">Back to all items</button></p><div class="desk"><div><h2>${esc(i.name)}</h2><p class="dim">${esc(meta(i))}${i.bases.length ? `<br>Can be: ${esc(basesInWords(i.bases))}` : ''}</p>
  <h3>On the sheet</h3>${effectsList(i)}<h3>Full rules</h3>${rulesHtml(i.text)}
  <p><button class="pri" data-a="remake" data-v="${esc(i.id)}">Change a copy of this</button></p></div>${aside()}</div>`;

// ---- the form
const groups = [...new Set(CHOICES.map((x) => x.group))];
function editPage(d: Draft): string {
  const { all, quick, needed } = basesFor(d.type);
  return `<p><button data-a="home">Back to all items</button></p><div class="desk"><form id="form" novalidate>
  <section class="grp first"><h2 class="vh">The item</h2><label>Name<input id="i-name" maxlength="120" value="${esc(d.name)}" autocomplete="off"></label>
  <div class="row">${pick('i-type', 'Type', TYPES, d.type)}${pick(
    'i-rarity',
    'Rarity',
    RARITIES.map((r): [string, string] => [r, r === 'Varies' ? 'Not decided' : r]),
    d.rarity,
  )}</div>
  <label class="tick"><input type="checkbox" id="i-att" ${d.attunement ? 'checked' : ''}>Needs attunement (a character can have three such items at once)</label></section>
  ${
    all.length
      ? `<section class="grp"><h3>${needed ? 'What kind can it be?' : 'Can it be used as a weapon?'}</h3><p class="dim">${needed ? 'Choose one or more. Whoever carries it picks one of them.' : 'Leave this empty if it can’t.'}</p>${picker('bases', needed ? 'Ordinary items it can be' : 'Works as', all, quick, d.bases, isOpen('bases') || !quick.length)}</section>`
      : ''
  }
  <section class="grp"><h3>What it does <span class="cnt">${d.rows.length || ''}</span></h3>${
    d.rows.length ? '' : '<p class="dim">Nothing yet. Choose from the list below; you can add several.</p>'
  }<div id="fx">${d.rows.map((r) => effectRow(r, d, d.rows, isOpen)).join('')}</div>${suggestions}
  <details class="add" data-d="add" ${isOpen('add') || !d.rows.length ? 'open' : ''}><summary id="add">Add an effect</summary>${groups
    .map(
      (g) =>
        `<h4>${esc(g)}</h4><div class="chips">${CHOICES.filter((x) => x.group === g)
          .map(
            (x) =>
              `<button type="button" data-a="add" data-v="${x.id}">${esc(x.label)}<small>${esc(x.help)}</small></button>`,
          )
          .join('')}</div>`,
    )
    .join('')}</details></section>
  <section class="grp"><h3><label for="i-text">Description</label></h3><p class="dim">How it looks, and any rules in full. Shown with the item on the character’s Equipment step.</p><textarea id="i-text" maxlength="20000" rows="6">${esc(d.text)}</textarea></section>
  <p id="problem" class="warn" role="alert" hidden></p>
  <div class="acts"><button type="submit" class="pri" id="save">Save item</button><button type="button" data-a="filedraft">Download as a file</button><span id="state" class="dim">${state()}</span></div>
  </form>${aside()}</div>`;
}
const state = () => (dirty() ? 'Not saved yet' : shown.page === 'edit' && shown.draft.id ? savedText() : '');

// ---- preview and power check
const aside = () =>
  `<aside aria-label="Preview"><div id="try">${tryOut()}</div><div id="power">${power()}</div></aside>`;
function tryOut(): string {
  const item = current()!;
  const head = '<section class="grp first"><h3>Try it on a character</h3>';
  const c = party.find((x) => x.id === who);
  if (!c)
    return `${head}<p>You have no saved characters yet. <a href="../characters/index.html?new=1">Make one</a>, then come back to see what this changes.</p></section>`;
  if (!item.bases.includes(base))
    base = item.bases.find((b) => c.items.some((i) => i.n === b)) ?? item.bases[0] ?? '';
  const p = preview(c, item, base || undefined);
  const words = item.effects.filter((e) => isWordsOnly(e.kind)).map(describeEffect);
  const outdated = c.carried.some((x) => x.id === item.id && newerOf(x, [item]));
  const waiting = shown.page === 'edit' && (dirty() || !shown.draft.id);
  return `${head}<div class="row">${pick(
    't-who',
    'Character',
    party.map((x): [string, string] => [
      x.id,
      `${nameOf(x)}, ${className(x.cls)} ${x.lvl}${x.c2 ? ` / ${className(x.c2)} ${x.l2}` : ''}`,
    ]),
    c.id,
  )}${
    item.bases.length > 1
      ? pick(
          't-base',
          'As a',
          item.bases.map((b): [string, string] => [b, b]),
          base,
        )
      : ''
  }</div>
  ${p.idle ? `<p class="warn">No effect now: ${esc(p.idle[0]!.toLowerCase() + p.idle.slice(1))}.</p>` : ''}
  ${
    p.changes.length
      ? `<ul class="diff">${p.changes
          .map(
            (x) =>
              `<li><b>${esc(x.what)}</b>${x.good === undefined ? '' : x.good ? ' <span class="up">▲<span class="vh"> better</span></span>' : ' <span class="down">▼<span class="vh"> worse</span></span>'}<br><span class="was">${esc(x.before)}</span> <span aria-hidden="true">→</span><span class="vh"> becomes </span> <strong>${esc(x.after)}</strong></li>`,
          )
          .join('')}</ul>`
      : p.idle
        ? ''
        : `<p>None of ${esc(nameOf(c))}’s numbers change.</p>`
  }
  ${p.warnings.map((w) => `<p class="warn">${esc(w)}</p>`).join('')}
  ${words.length ? `<p class="dim">Shown on the sheet as words, not worked out: ${esc(words.join('. '))}</p>` : ''}
  ${p.carried ? `<p class="dim">${esc(nameOf(c))} already carries this. The numbers compare having it with not having it.</p>` : ''}
  <div class="acts">${outdated ? `<button type="button" class="pri" data-a="refresh">${waiting ? 'Save, and update' : 'Update'} ${esc(nameOf(c))}’s copy</button>` : ''}<button type="button" class="${p.carried ? '' : 'pri'}" data-a="give">${waiting ? 'Save, and give' : 'Give'} ${p.carried ? 'another ' : ''}to ${esc(nameOf(c))}</button></div>
  <p class="dim small">Looking changes nothing. Only the button does.</p></section>`;
}
const MARK = { high: 'Strong', ok: 'Fits', low: 'Modest', info: 'Note' };
function power(): string {
  const item = current()!;
  if (shown.page !== 'edit') return '';
  const found = powerCheck(item);
  const like = peers(item);
  return `<section class="grp"><h3>Rough power check</h3>${
    found.length
      ? `<ul class="power">${found.map((f) => `<li class="${f.level}"><b>${MARK[f.level]}</b> ${esc(f.text)}</li>`).join('')}</ul>`
      : `<p>${item.effects.length ? 'Nothing in the free rules is close enough to compare.' : 'Add an effect to compare it with the free rules.'}</p>`
  }${
    like.length
      ? `<details data-d="peers" ${isOpen('peers') ? 'open' : ''}><summary>Other ${esc(item.rarity)} items of this type</summary><ul>${like.map((i) => `<li><b>${esc(i.name)}</b>${i.attunement ? ' (attunement)' : ''}: ${esc(i.effects.map(describeEffect).join('. '))}</li>`).join('')}</ul></details>`
      : ''
  }<p class="dim small">Advice only, from the ${srdItems.length} items in the free rules. Powers those items describe only in words can’t be compared. Your DM decides.</p></section>`;
}

// ---- drawing
function draw(): void {
  const id = document.activeElement?.id;
  $('main').innerHTML =
    shown.page === 'list' ? listPage() : shown.page === 'read' ? readPage(shown.item) : editPage(shown.draft);
  title();
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
}
function title(): void {
  const name =
    shown.page === 'edit'
      ? shown.draft.name || 'New item'
      : shown.page === 'read'
        ? 'Magic items'
        : 'Magic items';
  $('title').textContent = name;
  $('line').textContent =
    shown.page === 'edit'
      ? 'Describe it in plain words. The sheet works out the numbers.'
      : 'Find one in the free rules, or design your own.';
  document.title = `${shown.page === 'read' ? shown.item.name : name} · DnDMachine`;
}
/** After typing: everything except the form itself, so the cursor stays where it is. */
function drawAround(): void {
  if (shown.page === 'list') return;
  const id = document.activeElement?.id;
  $('try').innerHTML = tryOut();
  $('power').innerHTML = power();
  if (shown.page === 'edit') {
    const { draft } = shown;
    title();
    $('state').textContent = state();
    const wrong = !$('problem').hidden && missing(draft);
    $('problem').hidden = !wrong;
    if (wrong) $('problem').textContent = wrong[0];
    for (const r of draft.rows) {
      const e = $(`says${r.key}`);
      const html = says(r, draft, draft.rows);
      if (e && e.innerHTML !== html) e.innerHTML = html;
    }
  }
  if (id && document.activeElement?.id !== id) document.getElementById(id)?.focus({ preventScroll: true });
}

// ---- moving between pages
function start(d: Draft, clean: boolean): void {
  shown = { page: 'edit', draft: d };
  savedAs = clean ? snapshot(d) : '';
  open.add = false;
  base = '';
}
const blank = (): Draft => ({
  id: '',
  v: 1,
  name: '',
  source: 'homebrew',
  type: 'Weapon',
  rarity: 'Uncommon',
  attunement: false,
  bases: ['Longsword'],
  text: '',
  rows: [],
});
const asDraft = ({ effects, ...rest }: Item): Draft => ({ ...structuredClone(rest), rows: toRows(effects) });
function route(): void {
  here = location.href;
  const u = new URLSearchParams(location.search);
  const id = u.get('id') ?? '';
  const from = u.get('from') ?? '';
  const mine = own.find((i) => i.id === id);
  const free = findItem(id);
  if (mine) start(asDraft(mine), true);
  else if (free) {
    shown = { page: 'read', item: free };
    base = '';
  } else if (u.has('new')) {
    const source = findItem(from);
    const d = source ? { ...asDraft(source), id: '', source: 'homebrew' as const } : blank();
    if (source) d.name = `${source.name} copy`;
    start(d, !source);
  } else shown = { page: 'list' };
  sure = '';
  $('roll').hidden = true;
  draw();
}
function go(query: string): void {
  const move = () => {
    history.pushState(null, '', `${location.pathname}${query}`);
    route();
    scrollTo(0, 0);
    $('title').focus({ preventScroll: true });
  };
  leave(move);
}
/** Ask first when there are changes that aren't saved. */
function leave(then: () => void): void {
  if (!dirty()) return then();
  const d = $<HTMLDialogElement>('dlg');
  d.innerHTML = `<h2 id="dlg-h">Save your changes?</h2><p>This item has changes that are not saved.</p><div class="acts"><button class="pri" value="save">Save</button><button value="drop">Don’t save</button><button value="stay">Stay here</button></div>`;
  d.onclick = async (e) => {
    const v = (e.target as HTMLElement).closest('button')?.value;
    if (!v) return;
    d.close();
    if (v === 'stay' || (v === 'save' && !(await save()))) return;
    savedAs = shown.page === 'edit' ? snapshot(shown.draft) : '';
    then();
  };
  d.showModal();
}
addEventListener('popstate', () => {
  if (!dirty()) return route();
  const target = location.href;
  history.pushState(null, '', here);
  leave(() => {
    history.replaceState(null, '', target);
    route();
  });
});
addEventListener('beforeunload', (e) => {
  if (dirty()) e.preventDefault();
});

// ---- saving
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
    .replace(/-$/, '') || 'item';
const newId = (name: string) => `hb-${slug(name)}-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

/** What is missing, and where. */
function missing(d: Draft): [string, string] | null {
  if (!d.name.trim()) return ['Give the item a name first.', 'i-name'];
  if (basesFor(d.type).needed && !d.bases.length)
    return [`Choose at least one kind of ${d.type === 'Armor' ? 'armour' : 'weapon'} it can be.`, 'bases-q0'];
  for (const r of d.rows) {
    const p = problem(r, d);
    if (p) return [`${CHOICES.find((x) => x.id === r.choice)!.label}: ${p}`, `fx${r.key}`];
  }
  return null;
}
/** True when the item is complete. If not, says what is missing and goes there. */
function complete(): boolean {
  if (shown.page !== 'edit') return true;
  const wrong = missing(shown.draft);
  const e = $('problem');
  e.hidden = !wrong;
  if (!wrong) return true;
  e.textContent = wrong[0];
  const at = $(wrong[1]);
  const input = at.matches('input, button')
    ? at
    : at.querySelector<HTMLElement>('.fxf :is(input, select, textarea, button)');
  input?.focus();
  at.scrollIntoView({ block: 'center' });
  toast(esc(wrong[0]));
  return false;
}
async function save(): Promise<Item | null> {
  if (shown.page !== 'edit') return current();
  const { draft } = shown;
  if (!complete()) return null;
  const fresh = !draft.id;
  if (fresh) draft.id = newId(draft.name);
  const item = draftItem(draft);
  try {
    await library.save('items', item);
  } catch {
    if (fresh) draft.id = '';
    toast('Not saved: this browser is blocking storage. Download the item as a file instead.');
    return null;
  }
  draft.name = item.name;
  // A search made earlier must not hide the item that was just made.
  if (fresh) Object.assign(filter, { text: '', type: '', rarity: '', attune: '', all: false });
  savedAs = snapshot(draft);
  await load();
  history.replaceState(null, '', `${location.pathname}?id=${item.id}`);
  here = location.href;
  const joined = fresh ? await joinCampaign('items', item.id) : '';
  const old = party.filter((c) => c.carried.some((x) => newerOf(x, [item]))).map(nameOf);
  toast(
    `Saved.${joined ? ` Added to ${esc(joined)}.` : ''}${old.length ? ` ${esc(old.join(', '))} still ${old.length > 1 ? 'have' : 'has'} the older version. Update it here, or on the Equipment step.` : ''}`,
  );
  drawAround();
  return item;
}
/** Change the character as it is saved now, which may be newer than what this page last read. */
async function withCharacter(change: (c: Character) => string): Promise<void> {
  const item =
    shown.page === 'edit' && (dirty() || !shown.draft.id || !complete()) ? await save() : current();
  if (!item) return;
  try {
    const c = (await library.list('characters')).find((x) => x.id === who);
    if (!c) return toast('That character is no longer saved.');
    const done = change(c);
    c.t = Date.now();
    await library.save('characters', c);
    await load();
    drawAround();
    toast(`${esc(done)} <a href="../characters/index.html?id=${esc(c.id)}">Open the sheet</a>`);
  } catch {
    toast(BLOCKED);
  }
}
const toFile = (item: Item) =>
  download(
    `${slug(item.name)}.json`,
    JSON.stringify({ format: 'dndmachine', v: 1, items: [item] }, null, 1),
    'application/json',
  );
async function fromFile(file: File): Promise<void> {
  try {
    const wanted = itemsInFile(await file.text());
    const have = wanted.filter((x) => own.some((i) => sameItem(i, x)));
    const fresh = wanted.filter((x) => !have.includes(x));
    if (fresh.length) await library.importFile(JSON.stringify({ format: 'dndmachine', v: 1, items: fresh }));
    await load();
    draw();
    toast(
      esc(
        [
          fresh.length && `Added ${fresh.length === 1 ? fresh[0]!.name : `${fresh.length} items`}.`,
          have.length && `You already have ${have.length === 1 ? have[0]!.name : `${have.length} of them`}.`,
        ]
          .filter(Boolean)
          .join(' '),
      ),
    );
  } catch {
    toast('That file has no items from this app in it.');
  }
}

// ---- what the buttons do
const draftOf = () => (shown as { draft: Draft }).draft;
const listOf = (id: string): [names: string[], set: (l: string[]) => void] => {
  const d = draftOf();
  if (id === 'bases') return [d.bases, (l) => (d.bases = fitBases(d.type, l))];
  const e = d.rows.find((r) => `w${r.key}` === id)!.e as { weapons?: string[] };
  return [e.weapons ?? [], (l) => (e.weapons = l)];
};
const actions: Record<string, (v: string, b: HTMLElement) => unknown> = {
  home: () => go(''),
  new: () => go('?new=1'),
  read: (v) => go(`?id=${encodeURIComponent(v)}`),
  edit: (v) => go(`?id=${encodeURIComponent(v)}`),
  remake: (v) => go(`?new=1&from=${encodeURIComponent(v)}`),
  all() {
    filter.all = true;
    $('results').innerHTML = results();
  },
  async copy(v) {
    const i = own.find((x) => x.id === v)!;
    const name = `${i.name.slice(0, 115)} copy`;
    try {
      await library.save('items', { ...structuredClone(i), id: newId(name), name });
      await load();
      draw();
      toast(`Copied as ${esc(name)}.`);
    } catch {
      toast(BLOCKED);
    }
  },
  file: (v) => toFile(own.find((x) => x.id === v)!),
  filedraft() {
    if (complete()) toFile(draftItem({ ...draftOf(), id: draftOf().id || newId(draftOf().name) }));
  },
  async del(v) {
    const { name } = own.find((x) => x.id === v)!;
    if (sure !== v) {
      sure = v;
      $('results').innerHTML = results();
      document.querySelector<HTMLElement>(`[data-a="del"][data-v="${v}"]`)?.focus();
      return;
    }
    sure = '';
    try {
      await library.remove('items', v);
      await load();
      draw();
      $('f-text').focus();
      toast(`Deleted ${esc(name)}. Characters who carry it keep their copy.`);
    } catch {
      toast(BLOCKED);
    }
  },
  add(v) {
    const d = draftOf();
    const row = newRow(v, d);
    d.rows.push(row);
    open.add = false;
    draw();
    const e = $(`fx${row.key}`);
    e.querySelector<HTMLElement>('input:not([type=checkbox]), select, textarea')?.focus();
    e.scrollIntoView({ block: 'nearest' });
  },
  drop(v) {
    const d = draftOf();
    d.rows = d.rows.filter((r) => r.key !== +v);
    draw();
    $('add').focus();
  },
  quick(v, b) {
    const id = b.dataset.list!;
    const quick = id === 'bases' ? basesFor(draftOf().type).quick : QUICK_WEAPONS;
    const [now, set] = listOf(id);
    const { names } = quick[+v]!;
    // Pressing a choice that is on clears it.
    set(names.length === now.length && names.every((n) => now.includes(n)) ? [] : names);
    draw();
  },
  give: () =>
    withCharacter((c) => {
      const item = current()!;
      c.carried.push(carry(c, sheetOf(structuredClone(c)), item, base));
      return `Given to ${nameOf(c)}.`;
    }),
  refresh: () =>
    withCharacter((c) => {
      const item = current()!;
      c.carried.forEach((x, i) => newerOf(x, [item]) && updateCarried(c, i, item));
      return `${nameOf(c)} now has the newest version.`;
    }),
};
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (b) actions[b.dataset.a!]?.(b.dataset.v ?? '', b);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  void save();
});
document.addEventListener(
  'toggle',
  (e) => {
    const t = e.target as HTMLDetailsElement;
    if (t.dataset?.d) open[t.dataset.d] = t.open;
  },
  true,
);
/** Typing into a text or number box. */
document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'f-text') {
    filter.text = t.value;
    filter.all = false;
    $('results').innerHTML = results();
    return;
  }
  if (shown.page !== 'edit' || t.matches('select, [type=checkbox]')) return;
  const d = shown.draft;
  if (t.id === 'i-name') d.name = t.value;
  else if (t.id === 'i-text') d.text = t.value;
  else if (t.dataset.row)
    setField(
      d.rows.find((r) => r.key === +t.dataset.row!)!,
      t.dataset.field!,
      t.value,
    );
  else return;
  drawAround();
});
/** Choosing from a list, or ticking a box. */
document.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'load') {
    const f = t.files?.[0];
    t.value = '';
    if (f) void fromFile(f);
  } else if (/^f-(type|rarity|attune)$/.test(t.id)) {
    filter[t.id.slice(2) as 'type'] = t.value;
    filter.all = false;
    $('results').innerHTML = results();
  } else if (t.id === 't-who' || t.id === 't-base') {
    if (t.id === 't-who') who = t.value;
    else base = t.value;
    drawAround();
  } else if (shown.page === 'edit') {
    const d = shown.draft;
    if (t.dataset.list && t.type === 'checkbox') {
      const [now, set] = listOf(t.dataset.list);
      set(t.checked ? [...now, t.value] : now.filter((n) => n !== t.value));
      draw();
    } else if (t.id === 'i-att') {
      d.attunement = t.checked;
      drawAround();
    } else if (t.id === 'i-rarity') {
      d.rarity = t.value as Item['rarity'];
      drawAround();
    } else if (t.id === 'i-type') {
      d.type = t.value as Item['type'];
      d.bases = fitBases(d.type, d.bases);
      if (d.type === 'Staff' && !d.bases.length) d.bases = ['Quarterstaff'];
      if (isWeapon(d))
        for (const { e: x } of d.rows) if (x.kind === 'bonus' && x.weapons?.length === 0) delete x.weapons;
      draw();
    } else if (t.matches('select') && t.dataset.row) {
      setField(
        d.rows.find((r) => r.key === +t.dataset.row!)!,
        t.dataset.field!,
        t.value,
      );
      draw();
    }
  }
});
// Another tab may have changed a character or an item.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await load();
  if (shown.page === 'list') $('results').innerHTML = results();
  else drawAround();
});

await load();
route();
