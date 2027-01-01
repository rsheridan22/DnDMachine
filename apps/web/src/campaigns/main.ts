// The campaign page: the adventure scene by scene, and everything it needs from the other tools. view.ts draws it.
import { newId, readCampaign, type Campaign, type Npc, type Scene } from '@dnd/core';
import { menuFor } from '../shared/campaign.ts';
import { download } from '../shared/download.ts';
import { beforeLeaving, library, savedText } from '../shared/host.ts';
import { esc } from '../shared/html.ts';
import { put } from '../shared/put.ts';
import { prose, readFacts, tell, today } from '../shared/story.ts';
import { closeBook, isOpen, openImport } from './book/panel.ts';
import { move, readNpcs, readOutline } from './scenes.ts';
import * as V from './view.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BLOCKED = 'This browser is blocking storage, so nothing can be saved.';
let now: Campaign | null = null;
const world: V.World = {
  characters: [],
  encounters: [],
  maps: [],
  items: [],
  fights: [],
  monsters: new Map(),
};
let noteTimer = 0;
function note(text: string): void {
  $('roll').textContent = text;
  $('roll').hidden = false;
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => ($('roll').hidden = true), 6000);
}

// ---- saving
let past: Campaign[] = [];
/** The field being typed in. Its letters are one step for Undo. */
let typing = '';
let timer = 0;
let unsaved: Campaign | null = null;
let onTheirWay = 0;
async function saveNow(): Promise<void> {
  clearTimeout(timer);
  const c = unsaved;
  unsaved = null;
  if (!c) return;
  onTheirWay++;
  try {
    await library.save('campaigns', c);
    if (!unsaved && onTheirWay === 1) $('saved').textContent = savedText();
  } catch {
    $('saved').textContent = 'Not saved';
    note(BLOCKED);
  } finally {
    onTheirWay--;
  }
}
/** `field` is given while typing: then the page is not drawn again and the save waits a moment. */
function update(next: Campaign, field = ''): void {
  if (!now || next === now) return;
  if (!field || field !== typing) past = [...past, now].slice(-60);
  typing = field;
  now = unsaved = next;
  $('saved').textContent = 'Saving…';
  clearTimeout(timer);
  if (field) timer = window.setTimeout(saveNow, 400);
  else {
    void saveNow();
    show();
  }
  $('b-undo').hidden = false;
}
const set = (part: Partial<Campaign>, field = '') => now && update({ ...now, ...part }, field);
const setScene = (id: string, part: Partial<Scene>, field = '') =>
  now && set({ scenes: now.scenes.map((s) => (s.id === id ? { ...s, ...part } : s)) }, field);

const setNpc = (id: string, part: Partial<Npc>, field = '') =>
  now && set({ npcs: now.npcs.map((n) => (n.id === id ? { ...n, ...part } : n)) }, field);
/** The text as it is read, above the fields it is typed in. */
function reshow(id: string): void {
  const el = document.getElementById(`shown-${id}`);
  const scene = now?.scenes.find((s) => s.id === id);
  const npc = now?.npcs.find((n) => n.id === id);
  if (!el || !now) return;
  if (scene) el.innerHTML = V.sceneText(now, scene);
  else if (npc) el.innerHTML = V.npcText(now, npc, world);
}

// ---- showing
let tab = new URLSearchParams(location.search).get('tab') === 'people' ? 'people' : 'story';
function show(): void {
  const c = now;
  const book = isOpen();
  $('book').hidden = !book;
  $('start').hidden = !!c || book;
  $('campaign').hidden = !c || tab !== 'story' || book;
  $('people').hidden = !c || tab !== 'people' || book;
  $('tabs').hidden = !c || book;
  $('b-book').hidden = book;
  $('acts').hidden = $('b-all').hidden = !c;
  $('b-undo').hidden = !c || !past.length;
  $('name').textContent = c?.name ?? 'Campaigns';
  document.title = `${c ? `${c.name} · ` : ''}Campaigns · DnDMachine`;
  menuFor(c?.id ?? '');
  if (!c) {
    $('saved').textContent = '';
    $('line').textContent = 'Everything for one adventure in one place.';
    return;
  }
  $('line').textContent = V.headline(c, world);
  put($('tabs'), V.tabs(c, tab));
  put($('people'), V.people(c, world));
  put($('scenes'), V.scenes(c, world));
  put($('sessions'), V.sessions(c));
  put($('notes'), V.notes(c));
  put($('party'), V.party(c, world));
  put($('encounters'), V.encounters(c, world));
  put($('maps'), V.maps(c, world));
  put($('items'), V.items(c, world));
}
/** Draw everything again, also fields whose text was typed since they were last drawn. */
function redraw(): void {
  for (const el of document.querySelectorAll<HTMLElement>('#people, #campaign > div > section'))
    el.dataset.html = '';
  show();
}
async function load(): Promise<Campaign[]> {
  const sorted = <T extends { name: string }>(l: T[]) =>
    l.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const [campaigns, characters, encounters, maps, items, fights] = await Promise.all([
    library.list('campaigns'),
    library.list('characters'),
    library.list('encounters'),
    library.list('maps'),
    library.list('items'),
    library.list('fights'),
  ]);
  Object.assign(world, {
    characters: sorted(characters),
    encounters: sorted(encounters),
    maps: sorted(maps),
    items: sorted(items),
    fights,
  });
  return sorted(campaigns);
}
async function route(message = ''): Promise<void> {
  await saveNow();
  const id = new URLSearchParams(location.search).get('id');
  let list: Campaign[] = [];
  try {
    list = await load();
  } catch {
    message ||= BLOCKED;
  }
  const found = list.find((c) => c.id === id) ?? null;
  if (id && !found) message ||= 'That campaign is not saved here.';
  if (found?.id !== now?.id) past = [];
  now = found;
  if (!now) $('start').innerHTML = V.start(list, world);
  else $('saved').textContent = savedText();
  show();
  if (message) note(message);
  if (now && !world.monsters.size) {
    const { srdMonsters } = await import('@dnd/content/monsters');
    world.monsters = new Map(srdMonsters.map((m) => [m.id, m]));
    show();
  }
}
function go(id: string, message = ''): void {
  closeBook();
  history.pushState(null, '', id ? `?id=${encodeURIComponent(id)}` : location.pathname);
  scrollTo(0, 0);
  void route(message);
}
addEventListener('popstate', () => {
  closeBook();
  void route();
});
/** Another page may have added a map or an encounter, or changed hit points. */
async function refresh(): Promise<void> {
  const before = now;
  if (!before) return void route();
  await saveNow();
  const fresh = (await load().catch(() => [])).find((c) => c.id === before.id);
  // Something typed in the meantime is newer.
  if (now !== before) return;
  if (fresh && JSON.stringify(fresh) !== JSON.stringify(before)) {
    now = fresh;
    past = [];
    return redraw();
  }
  show();
}
addEventListener('pagehide', () => void saveNow());
beforeLeaving(saveNow);
addEventListener('pageshow', (e) => e.persisted && void refresh());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void saveNow();
  else void refresh();
});

// ---- actions
function dialog(html: string): void {
  $('dlg').innerHTML = html;
  $<HTMLDialogElement>('dlg').showModal();
}
type Held = 'characters' | 'encounters' | 'maps' | 'items';
const KINDS: Held[] = ['characters', 'encounters', 'maps', 'items'];
const kindOf = (el: HTMLElement) => KINDS.find((k) => k === el.dataset.k)!;
/** The campaign with something added. An encounter brings its map. */
function having(c: Campaign, kind: Held, id: string): Campaign {
  if (!id) return c;
  const next = c[kind].includes(id) ? c : { ...c, [kind]: [...c[kind], id] };
  const map = kind === 'encounters' && world.encounters.find((e) => e.id === id)?.mapId;
  return map ? having(next, 'maps', map) : next;
}

/** Make a campaign from a PDF, or add one to the campaign that is open. */
async function importBook(): Promise<void> {
  const into = now?.id;
  await saveNow();
  await openImport($('book'), {
    into: () => (into ? (now ?? undefined) : undefined),
    shown: show,
    items: () => world.items,
    async save(made) {
      // An item of theirs with the same name stays as it is.
      const used = new Set((await library.list('items')).map((x) => x.id));
      const moved = new Map<string, string>();
      for (const item of made.items) {
        let id = item.id;
        while (used.has(id)) id += '-2';
        used.add(id);
        moved.set(item.id, id);
        await library.save('items', { ...item, id });
      }
      for (const m of made.maps) await library.save('maps', m);
      for (const e of made.encounters) await library.save('encounters', e);
      const c = { ...made.campaign, items: made.campaign.items.map((i) => moved.get(i) ?? i) };
      await library.save('campaigns', c);
      const n = made.campaign.scenes.length - (into ? (now?.scenes.length ?? 0) : 0);
      go(c.id, into ? `${n} scenes were added.` : `“${c.name}” is ready.`);
    },
  });
}

const actions: Record<string, (v: string, el: HTMLElement, c: Campaign) => void> = {
  all: () => go(''),
  undo: () => {
    const old = past.pop();
    if (!old) return;
    now = unsaved = old;
    typing = '';
    void saveNow();
    redraw();
    note('Taken back.');
  },
  rename: (_, __, c) =>
    dialog(
      `<form id="f-rename"><h2 id="dlg-title">Rename</h2><label>Name<input id="rename" maxlength="120" required value="${esc(c.name)}"></label><div class="end"><button type="button" data-a="close">Cancel</button><button class="pri">Rename</button></div></form>`,
    ),
  delete: (_, __, c) =>
    dialog(
      `<form id="f-delete"><h2 id="dlg-title">Delete “${esc(c.name)}”?</h2><p>Its scenes, session log and notes are deleted, and this can’t be undone. The characters, maps, encounters and items stay.</p><div class="end"><button type="button" data-a="close">Keep it</button><button class="pri">Delete</button></div></form>`,
    ),
  close: () => $<HTMLDialogElement>('dlg').close(),
  download: async (_, __, c) => {
    const file = `${
      c.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'campaign'
    }.json`;
    download(file, JSON.stringify(await library.exportCampaign(c)), 'application/json');
  },
  out: (v, el, c) => {
    const kind = kindOf(el);
    set({ [kind]: c[kind].filter((x) => x !== v) });
    note('Taken out of the campaign. It is still saved.');
  },
  tab: (v) => {
    tab = v;
    show();
    $(`tab-${v}`).focus({ preventScroll: true });
  },
  npc: (v) => {
    tab = 'people';
    show();
    const el = document.getElementById(`npc-${v}`) as HTMLDetailsElement | null;
    if (!el) return;
    el.open = true;
    el.scrollIntoView({ block: 'start' });
    el.querySelector('summary')!.focus({ preventScroll: true });
  },
  'npc-out': (v, el, c) =>
    setScene(v, { npcs: c.scenes.find((s) => s.id === v)?.npcs?.filter((n) => n !== el.dataset.n) }),
  'drop-npc': (v, _, c) => {
    set({
      npcs: c.npcs.filter((n) => n.id !== v),
      scenes: c.scenes.map((s) => (s.npcs?.includes(v) ? { ...s, npcs: s.npcs.filter((n) => n !== v) } : s)),
    });
    note('NPC removed. Undo brings them back.');
  },
  up: (v, _, c) => set({ scenes: move(c.scenes, v, -1) }),
  down: (v, _, c) => set({ scenes: move(c.scenes, v, 1) }),
  'drop-scene': (v, _, c) => {
    set({ scenes: c.scenes.filter((s) => s.id !== v) });
    note('Scene removed. Undo brings it back.');
  },
  session: (_, __, c) => {
    const id = newId('day');
    set({ sessions: [...c.sessions, { id, date: today(), text: '' }] });
    $(`log-${id}`).focus();
  },
  'drop-session': (v, _, c) => {
    set({ sessions: c.sessions.filter((s) => s.id !== v) });
    note('Session removed. Undo brings it back.');
  },
};
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (!el) return;
  const { a = '', v = '' } = el.dataset;
  if (a === 'open') {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    return go(v);
  }
  if (a === 'book') return void importBook();
  if (now) actions[a]?.(v, el, now);
});
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const { i, v = '' } = el.dataset;
  if (!now || !i) return;
  if (i === 'title') {
    setScene(v, { title: el.value }, el.id);
    el.closest('li')!.querySelector('summary span')!.textContent = V.titleOf(now!, v);
  }
  if (i === 'scene-notes') setScene(v, { notes: el.value }, el.id);
  if (i === 'scene-read') setScene(v, { read: el.value || undefined }, el.id);
  if (i === 'npc-name') setNpc(v, { name: el.value }, el.id);
  if (i === 'npc-role') setNpc(v, { role: el.value }, el.id);
  if (i === 'npc-look') setNpc(v, { look: el.value }, el.id);
  if (i === 'npc-notes') setNpc(v, { notes: el.value }, el.id);
  if (i === 'npc-facts') {
    const old = now.npcs.find((n) => n.id === v)?.facts ?? [];
    setNpc(v, { facts: readFacts(el.value, old, () => newId('fact')) }, el.id);
  }
  if (i === 'npc-name' || i === 'npc-role') {
    const head = el.closest('.npc')!.querySelector('summary')!;
    head.querySelector(i === 'npc-name' ? 'b' : 'small')!.textContent = el.value;
  }
  if (/^(scene|npc)-/.test(i)) reshow(v);
  if (i === 'notes') {
    set({ notes: el.value }, el.id);
    const shown = document.getElementById('shown-notes');
    if (shown) shown.innerHTML = prose(el.value);
  }
  if (i === 'session')
    set({ sessions: now.sessions.map((s) => (s.id === v ? { ...s, text: el.value } : s)) }, el.id);
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const { i, v = '' } = el.dataset;
  if (el.id === 'load') return void loadFile(el);
  if (!now || !i) return;
  // These move the scene or its number, so they wait until the field is left.
  if (i === 'part' || i === 'key') setScene(v, { [i]: el.value.trim() || undefined });
  if (i === 'told') update(tell(now, v, el.dataset.f!, el.checked));
  if (i === 'npc-monster') setNpc(v, { monsterId: el.value || undefined });
  if (i === 'who' && el.value)
    setScene(v, { npcs: [...(now.scenes.find((s) => s.id === v)?.npcs ?? []), el.value] });
  if (i === 'add') update(having(now, kindOf(el), el.value));
  if (i === 'done') {
    setScene(v, { done: el.checked || undefined });
    // On to the next one.
    if (el.checked)
      document.getElementById(`title-${v}`)?.closest('li')?.querySelector('details')?.removeAttribute('open');
    document.querySelector('.scenes .upnext details')?.setAttribute('open', '');
  }
  if (i === 'date') set({ sessions: now.sessions.map((s) => (s.id === v ? { ...s, date: el.value } : s)) });
  if (i === 'mapId' || i === 'encounterId') {
    // What a scene uses belongs to the campaign.
    const c = having(now, i === 'mapId' ? 'maps' : 'encounters', el.value);
    update({ ...c, scenes: c.scenes.map((s) => (s.id === v ? { ...s, [i]: el.value || undefined } : s)) });
  }
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const { id } = e.target as HTMLElement;
  const value = (x: string) => $<HTMLInputElement>(x).value;
  if (id === 'f-new') {
    const c = readCampaign({ id: newId('camp'), name: value('new-name') });
    library.save('campaigns', c).then(
      () => go(c.id),
      () => note(BLOCKED),
    );
  }
  if (!now) return;
  if (id === 'f-rename') {
    set({ name: value('rename').trim() || now.name });
    $<HTMLDialogElement>('dlg').close();
  }
  if (id === 'f-delete') {
    const { id: gone, name } = now;
    clearTimeout(timer);
    unsaved = null;
    $<HTMLDialogElement>('dlg').close();
    library.remove('campaigns', gone).then(
      () => go('', `“${name}” was deleted.`),
      () => note(BLOCKED),
    );
  }
  if (id === 'f-scenes') {
    const more = readOutline(value('outline'));
    if (!more.length) return $('outline').focus();
    $<HTMLTextAreaElement>('outline').value = '';
    set({ scenes: [...now.scenes, ...more] });
  }
  if (id === 'f-npcs') {
    const more = readNpcs(value('new-npcs'));
    if (!more.length) return $('new-npcs').focus();
    $<HTMLTextAreaElement>('new-npcs').value = '';
    set({ npcs: [...now.npcs, ...more] });
  }
  if (id === 'f-item') {
    const item = V.itemByName(world, value('item-name'));
    if (!item) return note('No item has that name. Choose one from the list, or design a new one.');
    $<HTMLInputElement>('item-name').value = '';
    update(having(now, 'items', item.id));
    $('item-name').focus();
  }
});
async function loadFile(el: HTMLInputElement): Promise<void> {
  const file = el.files?.[0];
  if (!file) return;
  try {
    const { added } = await library.importFile(await file.text());
    const [c] = added.campaigns;
    if (c) return go(c.id, `“${c.name}” was added.`);
    void route('That file has no campaign in it. What else it had was added.');
  } catch {
    note('That file is not a campaign from this app.');
  }
}
void route();
