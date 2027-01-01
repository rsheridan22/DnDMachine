// The map page: saved maps, saving, and carrying out what buttons, keys and forms ask for.
import {
  newId,
  readMap,
  type Campaign,
  type Encounter,
  type Fight,
  type GameMap,
  type LibraryFile,
} from '@dnd/core';
import { campaign, changeCampaign, changing, joinCampaign } from '../shared/campaign.ts';
import { beforeLeaving, library, savedText } from '../shared/host.ts';
import { put } from '../shared/put.ts';
import { labelOf, logToday, tell, today } from '../shared/story.ts';
import { download } from '../shared/download.ts';
import { drawGround, picture, sceneOf } from './draw.ts';
import * as F from './fight.ts';
import { turnBar } from './fight-panel.ts';
import { DARK } from './fog-draw.ts';
import { generateLand, type LandOptions } from './continent.ts';
import { generate, type DungeonOptions } from './generate.ts';
import { aboutOf, kindOf, MILE, type MapKind } from './kinds.ts';
import { newMap, resize } from './model.ts';
import { layout, type Paper, type Turn } from './paging.ts';
import { kindChoice, shift, side, start, toolbar, views, zoomBar, type Panel, type Tab } from './panels.ts';
import { bringIn, placeEncounter } from './place.ts';
import { partyBox, PartyScreen } from './party.ts';
import { drawProp } from './props.ts';
import { fileName, printMap, savePng, SIZES, tooLarge } from './share.ts';
import { Studio, type Look } from './studio.ts';
import { texture } from './textures.ts';
import { toolOf, toolsFor, type ToolId } from './tools.ts';
import { building, generateTown, type TownOptions } from './town.ts';
import type { Path } from './paths.ts';
import { mergeWalls, setLine, type Door } from './walls.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const value = (id: string) => $<HTMLInputElement | HTMLSelectElement>(id).value;
const whole = (id: string, lo: number, hi: number, or: number) => {
  const n = Math.round(Number(value(id)));
  return Number.isFinite(n) && value(id) !== '' ? Math.min(hi, Math.max(lo, n)) : or;
};

let studio: Studio | null = null;
const panel: Panel = {
  tab: 'draw',
  campaign: null,
  search: '',
  encounter: '',
  size: null,
  sure: false,
  png: 70,
  exportPlayers: false,
  paper: /^en-(US|CA)|^es-MX/.test(navigator.language) ? 'letter' : 'a4',
  turn: 'auto',
  fit: true,
  busy: '',
  loading: true,
  hit: { amount: '', type: '', saved: new Set(), half: true },
};

/** What the party sees on the projector. */
const party = new PartyScreen(() => studio && show());

let noteTimer = 0;
function note(text: string): void {
  $('roll').textContent = text;
  $('roll').hidden = false;
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => ($('roll').hidden = true), 6000);
}

// ---- saving --------------------------------------------------------------------------------------------------

let timer = 0;
/** The map waiting to be saved. */
let waiting: GameMap | null = null;
let saving = Promise.resolve();
function saveSoon(map: GameMap): void {
  waiting = map;
  $('saved').textContent = 'Saving…';
  clearTimeout(timer);
  timer = window.setTimeout(saveNow, 400);
}
function saveNow(): Promise<void> {
  clearTimeout(timer);
  const map = waiting;
  waiting = null;
  if (!map) return saving;
  // Asked for at once, not after an earlier save, so that it still happens while the page is closing.
  const mine = library.save('maps', studio?.map.id === map.id ? studio.named(map) : map);
  return (saving = Promise.all([saving, mine])
    .then(() => {
      if (!waiting && !unsaved) $('saved').textContent = savedText();
    })
    .catch(() => {
      $('saved').textContent = 'Not saved';
      note('This browser is blocking storage, so the map is not saved. Save it as a file under Map.');
    }));
}
addEventListener('pagehide', () => void saveNow());
beforeLeaving(saveNow);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void saveNow();
  else if (studio) void loadOthers();
});

/** Change the campaign's story from beside the map. */
function setStory(change: (c: Campaign) => Campaign): void {
  const c = panel.campaign;
  if (!c) return;
  panel.campaign = change(c);
  unsaved++;
  $('saved').textContent = 'Saving…';
  changeCampaign(c.id, change).then(
    () => {
      if (!--unsaved && !waiting) $('saved').textContent = savedText();
    },
    () => {
      unsaved--;
      $('saved').textContent = 'Not saved';
      note('That could not be saved.');
    },
  );
}
let logTimer = 0;
let logText: string | null = null;
function saveLog(): void {
  clearTimeout(logTimer);
  const text = logText;
  logText = null;
  const id = newId('day');
  if (text !== null) setStory((c) => logToday(c, today(), id, text));
}
addEventListener('pagehide', saveLog);
beforeLeaving(() => {
  saveLog();
  return changing();
});

// ---- showing ---------------------------------------------------------------------------------------------------

function show(): void {
  if (!studio) return;
  put($('tools'), toolbar(studio));
  put($('views'), views(studio, party.open, party.shows(studio)));
  put($('party-box'), partyBox(studio, party));
  $('party-box').hidden = !party.open;
  // Not before characters and the fight are here, or they would be missing for a moment.
  if (!panel.loading) party.send(studio);
  put($('zoom'), zoomBar());
  put($('side'), side(studio, panel));
  put($('turns'), turnBar(studio, pastFights.length > 0));
  $('turns').hidden = !studio.fight;
  document.body.classList.toggle('fighting', !!studio.fight);
  swatches();
  sheetView();
  const name = $<HTMLInputElement>('map-name');
  if (document.activeElement !== name) name.value = studio.map.name;
  document.title = `${studio.map.name} · Maps · DnDMachine`;
  document.body.classList.toggle('players', studio.players);
}
/** Little pictures of the ground and the objects on their buttons. */
function swatches(): void {
  for (const c of document.querySelectorAll<HTMLCanvasElement>(
    '#side canvas[data-ground]:not([data-done])',
  )) {
    c.dataset.done = '1';
    const ctx = c.getContext('2d')!;
    const kind = studio!.map.kind;
    if (kind) sample(ctx, kind, c.dataset.ground!);
    else ctx.drawImage(texture(c.dataset.ground!, 64), 0, 0, 88, 56, 0, 0, 88, 56);
  }
  for (const c of document.querySelectorAll<HTMLCanvasElement>(
    '#side canvas[data-object]:not([data-done])',
  )) {
    c.dataset.done = '1';
    const ctx = c.getContext('2d')!;
    const { kind } = studio!;
    ctx.drawImage(
      texture({ battle: 'stone', town: 'grass', continent: 'plains' }[kind], 64),
      0,
      0,
      80,
      80,
      0,
      0,
      80,
      80,
    );
    // Signs on a continent are larger than their square.
    const px = kind === 'continent' ? 46 : 80;
    ctx.scale(px, px);
    const at = (80 / px - 1) / 2;
    drawProp(ctx, c.dataset.object!, 0, at, at, px);
  }
}
/** A piece of a town or continent with one kind of ground. */
function sample(ctx: CanvasRenderingContext2D, kind: 'town' | 'continent', ground: string): void {
  const [w, h] = ground.startsWith('roof-') ? [4, 3] : [6, 4];
  const map: GameMap = { ...newMap('', w, h, 5, ground), kind };
  const px = Math.ceil(88 / w);
  ctx.save();
  if (ground.startsWith('roof-')) ctx.translate(0, -5);
  drawGround(ctx, sceneOf(map), { x: 0, y: 0, w, h }, px, false);
  ctx.restore();
}
/** The map with the edges of the sheets of paper over it. */
let small: { map: GameMap; grid: boolean; image: Promise<HTMLCanvasElement> } | null = null;
async function sheetView(): Promise<void> {
  const c = document.querySelector<HTMLCanvasElement>('#sheet-view');
  if (!c || !studio) return;
  const map = panel.exportPlayers ? studio.forPlayers(studio.map) : studio.map;
  const fit = !!map.kind && panel.fit;
  const l = layout(map.width, map.height, panel.paper, panel.turn, fit);
  if (!small || small.map !== studio.map || small.grid !== panel.exportPlayers)
    small = { map: studio.map, grid: panel.exportPlayers, image: thumbnail(map, panel.exportPlayers) };
  const image = await small.image;
  if (!c.isConnected) return;
  const s = 600 / map.width;
  c.height = Math.round(map.height * s);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(image, 0, 0, 600, c.height);
  if (fit) return;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of l.sheets) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 5;
    ctx.strokeRect(p.x * s, p.y * s, p.w * s, p.h * s);
    ctx.strokeStyle = '#b3261e';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(p.x * s, p.y * s, p.w * s, p.h * s);
    const size = Math.min(44, p.w * s * 0.5, p.h * s * 0.6);
    ctx.font = `800 ${size}px 'Alegreya Sans', sans-serif`;
    ctx.lineWidth = size / 5;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(p.name, (p.x + p.w / 2) * s, (p.y + p.h / 2) * s);
    ctx.fillStyle = '#b3261e';
    ctx.fillText(p.name, (p.x + p.w / 2) * s, (p.y + p.h / 2) * s);
  }
}
/** A small picture. Text would be too small to read, so labels are left out. */
const thumbnail = (map: GameMap, players = false): Promise<HTMLCanvasElement> => {
  const px = [32, 16].find((n) => n * map.width <= 700) ?? 8;
  return picture(
    { ...map, labels: [] },
    { x: 0, y: 0, w: map.width, h: map.height },
    px,
    false,
    0,
    players ? DARK : '',
  );
};

/** The kind of map chosen on the first page. */
let making: MapKind = 'battle';
const newSeed = () => Math.random().toString(36).slice(2, 7);
async function showStart(message = ''): Promise<void> {
  await saveNow();
  let maps: GameMap[] = [];
  try {
    maps = await library.list('maps');
  } catch {
    message ||= 'This browser is blocking storage, so nothing can be saved here.';
  }
  maps.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  studio?.escape();
  for (const id of ['studio', 'turns', 'map-name', 'b-maps']) $(id).hidden = true;
  $('saved').textContent = '';
  document.title = 'Maps · DnDMachine';
  document.body.classList.remove('editing', 'players', 'fighting');
  $('start').innerHTML = start(maps, newSeed(), making);
  $('start').hidden = false;
  $('msg').textContent = message;
  scrollTo(0, 0);
  for (const m of maps) {
    const c = document.querySelector<HTMLCanvasElement>(`canvas[data-thumb="${CSS.escape(m.id)}"]`);
    if (!c) return;
    const image = await thumbnail(m);
    const ctx = c.getContext('2d')!;
    const s = Math.min(320 / image.width, 200 / image.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      image,
      160 - (image.width * s) / 2,
      100 - (image.height * s) / 2,
      image.width * s,
      image.height * s,
    );
  }
}

function openMap(saved: GameMap, push = true): void {
  // Files from elsewhere may have a wall lying under a door.
  const map = { ...saved, walls: mergeWalls(saved.walls) };
  if (push) history.pushState(null, '', `?id=${encodeURIComponent(map.id)}`);
  document.body.classList.add('editing');
  $('start').hidden = true;
  $('start').innerHTML = '';
  for (const id of ['studio', 'map-name', 'b-maps']) $(id).hidden = false;
  $('saved').textContent = savedText();
  Object.assign(panel, { size: null, sure: false, encounter: '', busy: '', loading: true });
  // From one floor to the next, the story stays open.
  if (panel.tab !== 'story') panel.tab = 'draw';
  saveLog();
  pastFights = [];
  small = null;
  if (!studio)
    studio = new Studio(
      $<HTMLCanvasElement>('map'),
      map,
      (what) => {
        if (what === 'map') {
          panel.size = null;
          panel.sure = false;
          saveSoon(studio!.map);
        }
        show();
      },
      (text, aloud) => {
        $('hint').textContent = text;
        if (aloud) $('say').textContent = text;
      },
    );
  studio.open(map);
  studio.say();
  show();
  scrollTo(0, 0);
  void loadOthers();
}
/** Characters and encounters may have been changed in another tab. Monsters are loaded once, when a map is open. */
async function loadOthers(): Promise<void> {
  const s = studio;
  if (!s) return;
  try {
    await savingFight;
    const before = s.fight;
    const map = s.map.id;
    const from = await campaign;
    const [characters, encounters, fights, maps, campaigns] = await Promise.all([
      library.list('characters'),
      library.list('encounters'),
      library.list('fights'),
      library.list('maps'),
      library.list('campaigns'),
    ]);
    if (s.map.id !== map) return;
    if (!unsaved && logText === null)
      panel.campaign =
        campaigns.find((c) => c.id === from?.id) ??
        campaigns.find((c) => c.maps.includes(map) || c.scenes.some((x) => x.mapId === map)) ??
        null;
    s.maps = maps;
    const fight = fights.find((f) => f.mapId === map) ?? null;
    // Another tab may have carried on with the fight. A change made here in the meantime wins.
    if (s.fight === before && JSON.stringify(fight) !== JSON.stringify(before)) {
      s.fight = fight;
      pastFights = [];
      if (fight && !before) panel.tab = 'encounter';
    }
    await party.load(s);
    s.characters = characters.sort((a, b) => b.t - a.t);
    s.encounters = encounters.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    // Saving says so when storage is blocked.
  }
  s.update();
  if (!s.monsters.length) s.monsters = (await import('@dnd/content/monsters')).srdMonsters;
  panel.loading = false;
  s.update();
}
/** Open another saved map, such as the one behind a label. */
async function visit(id: string): Promise<void> {
  const map = await library
    .list('maps')
    .then((all) => all.find((m) => m.id === id))
    .catch(() => undefined);
  if (map) openMap(map);
  else note('That map is no longer saved here.');
}
/** A new map for what a label names. */
function mapFor(what: string, s: Studio, l: GameMap['labels'][number]): GameMap {
  const seed = newSeed();
  if (what === 'building') return building(l.text);
  if (what === 'dungeon')
    return {
      ...generate({
        seed,
        width: 40,
        height: 30,
        feetPerSquare: 5,
        rooms: 'some',
        floor: 'stone',
        around: 'rock',
        secrets: true,
        furnish: true,
      }),
      name: l.text,
    };
  // The sign above the name says how large the place is, and the land around it whether there is water.
  const near = s.around(l, 1.6);
  const has = (...keys: string[]) => keys.some((k) => near.some((t) => t.split('+').includes(k)));
  const size = has('city', 'castle') ? 'city' : has('village', 'camp') ? 'village' : 'town';
  const water = has('port', 'coast', 'sea') ? 'harbour' : s.riverNear(l, 1.6) ? 'river' : 'none';
  return generateTown({ seed, name: l.text, size, water, walls: size !== 'village' });
}
async function create(map: GameMap): Promise<void> {
  // Through the reader, so that what is shown is exactly what will be read back.
  const clean = readMap(JSON.parse(JSON.stringify(map)));
  openMap(clean);
  waiting = clean;
  await saveNow();
  const joined = await joinCampaign('maps', clean.id);
  if (joined) note(`Added to ${joined}.`);
}

/** Open what the address asks for. */
async function route(): Promise<void> {
  const q = new URLSearchParams(location.search);
  const id = q.get('id');
  const encounter = q.get('encounter');
  if (!id && !encounter) return showStart();
  try {
    const maps = await library.list('maps');
    if (id) {
      const map = maps.find((m) => m.id === id);
      return map ? openMap(map, false) : await showStart('That map is not among your saved maps.');
    }
    const e = (await library.list('encounters')).find((x) => x.id === encounter);
    const map = maps.find((m) => m.id === e?.mapId);
    if (!map)
      return await showStart(e ? `“${e.name}” has no map yet. Open or make one, then choose Encounter.` : '');
    openMap(map, false);
    panel.tab = 'encounter';
    panel.encounter = e!.id;
    show();
  } catch {
    await showStart();
  }
}
addEventListener('popstate', () => void saveNow().then(route));

// ---- encounters ------------------------------------------------------------------------------------------------

/** Read the encounter again before changing it: the encounter page may have saved it meanwhile. */
async function link(id: string, mapId: string | undefined): Promise<Encounter | null> {
  const e = (await library.list('encounters')).find((x) => x.id === id);
  if (!e) return null;
  const next = { ...e };
  if (mapId) next.mapId = mapId;
  else delete next.mapId;
  await library.save('encounters', next);
  // A campaign with the encounter gets its map as well.
  if (mapId)
    for (const c of await library.list('campaigns'))
      if (c.encounters.includes(id) && !c.maps.includes(mapId))
        await changeCampaign(c.id, (x) => ({ ...x, maps: [...x.maps, mapId] }));
  return next;
}
async function placeOnMap(id: string): Promise<void> {
  const s = studio!;
  const e = await link(id, s.map.id);
  if (!e) return note('That encounter is no longer saved here.');
  s.encounters = s.encounters.map((x) => (x.id === id ? e : x));
  const r = placeEncounter(s.map, e, s.characters, (m) => s.findMonster(m));
  s.commit(r.map);
  s.choose(null);
  s.update();
  note(
    [
      `${r.placed} placed.`,
      r.noRoom ? `${r.noRoom} did not fit.` : '',
      r.missing ? `${r.missing} could not be found.` : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}

// ---- the fight ---------------------------------------------------------------------------------------------------

/** Earlier states of the fight, for its own Undo. The map has a separate one. */
let pastFights: Fight[] = [];
let savingFight: Promise<unknown> = Promise.resolve();
let unsaved = 0;
function keep(fight: Fight): void {
  unsaved++;
  $('saved').textContent = 'Saving…';
  savingFight = Promise.all([savingFight, library.save('fights', fight)]).then(
    () => {
      if (!--unsaved && !waiting) $('saved').textContent = savedText();
    },
    () => {
      unsaved--;
      $('saved').textContent = 'Not saved';
      note('The fight could not be saved. It goes on here, but is lost when the page closes.');
    },
  );
}
function setFight(fight: Fight, text = ''): void {
  const s = studio!;
  if (text) note(text);
  if (fight === s.fight) return;
  if (s.fight) pastFights = [...pastFights, s.fight].slice(-100);
  s.fight = fight;
  keep(fight);
  s.update();
}
const did = (r: F.Result) => setFight(r.fight, r.text);
/** Select a creature and bring it into view. */
function goTo(s: Studio, id: string): void {
  const t = s.map.tokens.find((x) => x.id === id);
  if (!t || s.players) return;
  if (s.tool !== 'select') s.setTool('select');
  s.choose({ kind: 'token', id });
  if (s.mode === 'off') s.mode = 'walk';
  s.stage.show({ x: t.x + t.size / 2, y: t.y + t.size / 2 });
  $('side').scrollTop = 0;
  s.update();
}
function nextTurn(s: Studio): void {
  if (!s.fight || s.busy) return;
  const fight = F.next(s.fight, s.map.tokens);
  if (!fight) return note('Nobody on the map can take a turn.');
  const old = s.fight.round;
  const come = fight.log.slice(s.fight.log.length).filter((l) => / arrives?\.$/.test(l));
  panel.hit.saved.clear();
  panel.sure = false;
  setFight(fight, s.players ? '' : come.join(' '));
  if (!old) {
    const all = s.map.tokens.filter((t) => s.fighter(t.id));
    const [left, top] = [Math.min(...all.map((t) => t.x)), Math.min(...all.map((t) => t.y))];
    const right = Math.max(...all.map((t) => t.x + t.size));
    const bottom = Math.max(...all.map((t) => t.y + t.size));
    // Two squares around them, and room for the buttons at the top and the hint below.
    s.stage.frame(left - 2, top - 3, right - left + 4, bottom - top + 6);
  }
  goTo(s, fight.turn);
  const x = s.fighter(fight.turn)!;
  const hidden = s.players && !s.forParty.tokens.some((t) => t.id === x.id);
  $('say').textContent =
    `${fight.round !== old ? `Round ${fight.round}. ` : ''}${hidden ? 'A monster' : s.nameOf(x)} has the turn.`;
  document.querySelector('#order [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
/** Typed in the damage form. */
const amount = () => Math.min(9999, Math.max(0, Math.floor(Number(panel.hit.amount)) || 0));
function hitPoints(s: Studio, f: (fight: Fight, id: string, n: number) => F.Result): void {
  const id = s.token?.id;
  if (!s.fight || !id) return;
  if (!amount()) {
    note('Type an amount first.');
    return $('hit-n').focus();
  }
  const r = f(s.fight, id, amount());
  panel.hit.amount = '';
  did(r);
  show();
}
async function endFight(s: Studio): Promise<void> {
  const fight = s.fight!;
  const wanted = !!document.querySelector<HTMLInputElement>('#keep-hp')?.checked;
  try {
    if (wanted) {
      const now = await library.list('characters');
      for (const x of fight.fighters) {
        const ref = s.map.tokens.find((t) => t.id === x.id)?.ref;
        const c = ref?.type === 'character' && now.find((o) => o.id === ref.id);
        if (c && x.max)
          await library.save('characters', { ...c, hp: x.hp >= x.max ? null : x.hp, tmp: x.temp });
      }
    }
    await savingFight;
    await library.remove('fights', fight.id);
  } catch {
    return note('That could not be saved, so the fight is still open.');
  }
  if (s.fight === fight) s.fight = null;
  pastFights = [];
  panel.sure = false;
  await loadOthers();
  note(wanted ? 'The fight is over. The hit points are on the sheets.' : 'The fight is over.');
}

// ---- actions ---------------------------------------------------------------------------------------------------

async function busy(text: string, job: () => Promise<void>): Promise<void> {
  if (panel.busy) return;
  panel.busy = text;
  show();
  try {
    await job();
  } catch (e) {
    note(e instanceof Error ? e.message : 'That did not work.');
  }
  panel.busy = '';
  show();
}
const exported = (s: Studio, players: boolean) => (players ? s.forPlayers(s.named(s.map)) : s.named(s.map));

const actions: Record<string, (v: string, s: Studio) => void> = {
  undo: (_, s) => s.undo(),
  redo: (_, s) => s.redo(),
  tool: (v, s) => {
    s.setTool(v as ToolId);
    if (!s.players) panel.tab = v === 'token' ? 'people' : 'draw';
    show();
  },
  view: (v, s) => s.setPlayers(v === 'players'),
  'party-box': () => {
    party.open = !party.open;
    show();
  },
  'party-start': (_, s) => {
    party.start(s);
    show();
  },
  'party-stop': () => void party.stop(),
  'party-dark': (_, s) => {
    party.curtain(s, !party.dark);
    show();
  },
  'party-area': (v, s) => {
    party.area(s, v === 'mine' ? s.stage.inView() : v === 'seen' ? 'seen' : null);
    note(
      v === 'mine'
        ? 'The party sees only this part of the map.'
        : v
          ? 'The party screen shows what they discovered, as large as it fits.'
          : 'The party sees the whole map.',
    );
  },
  fog: (v, s) => {
    if (v === 'on') s.startFog();
    else if (v === 'all') s.fog(s.map.terrain.keys(), false);
    else s.commit({ ...s.map, fog: undefined });
    if (v === 'all' && s.fogNote) note(s.fogNote);
    s.update();
  },
  'fog-do': (v, s) => {
    s.covering = v === 'cover';
    s.update();
  },
  'fog-tool': (_, s) => {
    party.open = false;
    actions.tool!('fog', s);
  },
  zoom: (v, s) => {
    if (v === 'fit') s.stage.fit();
    else if (v === 'full') void fullScreen();
    else s.stage.zoom(v === 'in' ? 1.3 : 1 / 1.3);
  },
  tab: (v) => {
    panel.tab = v as Tab;
    panel.sure = false;
    show();
  },
  ground: (v, s) => {
    s.ground = v;
    s.update();
  },
  door: (v, s) => {
    s.door = v as Door;
    s.update();
  },
  glass: (v, s) => {
    s.glass = v as Door;
    s.update();
  },
  rail: (v, s) => {
    s.rail = v === 'rail';
    s.update();
  },
  'door-now': (v, s) => {
    if (s.picked?.kind === 'door')
      s.commit({ ...s.map, walls: setLine(s.map.walls, s.picked.line, v as Door) });
  },
  object: (v, s) => {
    s.object = v;
    s.update();
  },
  turn: (_, s) => s.turnObject(),
  path: (v, s) => {
    s.path = v as Path['kind'];
    s.update();
  },
  'path-now': (v, s) => s.picked?.kind === 'path' && s.changePath(s.picked.at, v as Path['kind']),
  'scene-at': (v, s) => {
    const c = panel.campaign;
    const scene = c?.scenes.find((x) => x.id === v);
    const l = scene && labelOf(c!, s.map, scene);
    if (l) s.stage.show({ x: l.x, y: l.y }, true);
  },
  bring: (v, s) => {
    const c = panel.campaign;
    const scene = c?.scenes.find((x) => x.id === v);
    const e = s.encounters.find((x) => x.id === scene?.encounterId);
    if (!c || !scene || !e || panel.loading) return;
    // Around the label of the scene, or else where the characters are.
    const spot = labelOf(c, s.map, scene) ??
      s.map.tokens.find((t) => t.ref?.type === 'character') ?? { x: s.map.width / 2, y: s.map.height / 2 };
    const before = new Set(s.map.tokens.map((t) => t.id));
    const r = bringIn(s.map, e, (m) => s.findMonster(m), spot, !!s.fight);
    s.commit(r.map);
    // During a fight they join it.
    if (s.fight) {
      const added = r.map.tokens.filter((t) => !before.has(t.id));
      setFight(added.reduce((f, t) => F.add(f, F.join(t, s.creature(t.ref), undefined, e)), s.fight));
    }
    s.choose(null);
    panel.encounter = e.id;
    panel.tab = 'encounter';
    s.stage.show({ x: spot.x, y: spot.y });
    s.update();
    note(
      `${r.placed} placed.${r.noRoom ? ` ${r.noRoom} did not fit.` : ''}${r.missing ? ` ${r.missing} could not be found.` : ''}${s.fight ? '' : ' Undo takes them away again.'}`,
    );
  },
  goto: (v) => void saveNow().then(() => visit(v)),
  'make-map': (v, s) => {
    if (s.picked?.kind !== 'label') return;
    const { at } = s.picked;
    const l = s.map.labels[at]!;
    const map = mapFor(v, s, l);
    s.changeLabel(at, { to: map.id });
    void saveNow().then(() => create(map));
  },
  'whole-party': (_, s) => {
    const again = s.hand?.type === 'party' && s.tool === 'token';
    s.hand = again ? null : { type: 'party' };
    s.setTool(again ? 'select' : 'token');
  },
  'area-kind': (v, s) => {
    s.areaKind = v as Studio['areaKind'];
    s.update();
  },
  unpick: (_, s) => {
    s.choose(null);
    s.update();
  },
  remove: (_, s) => s.remove(),
  mode: (v, s) => {
    s.mode = v as Studio['mode'];
    s.setAbility(null);
    s.update();
  },
  ability: (v, s) => {
    const list = s.abilities(s.token?.ref);
    s.setAbility(s.ability?.id === v ? null : (list.find((a) => a.id === v) ?? null));
    if (s.tool !== 'select') s.tool = 'select';
    s.update();
  },
  hold: (v, s) => {
    const again = s.hand?.type === 'character' && s.hand.id === v && s.tool === 'token';
    s.hand = again ? null : { type: 'character', id: v };
    s.setTool(again ? 'select' : 'token');
  },
  monster: (v, s) => {
    s.hand = { type: 'monster', id: v };
    s.setTool('token');
  },
  marker: (_, s) => {
    s.hand = { type: 'marker' };
    s.setTool('token');
  },
  find: (v, s) => {
    const t = s.tokenOf(v);
    if (!t) return;
    s.setTool('select');
    s.choose({ kind: 'token', id: t.id });
    s.stage.show({ x: t.x + t.size / 2, y: t.y + t.size / 2 }, true);
    s.update();
  },
  party: (_, s) => {
    const left = s.placeParty(s.characters.map((c) => c.id));
    if (left) note(`${left} did not fit on the map.`);
    s.update();
  },
  fight: (_, s) => {
    if (s.fight || panel.loading || !s.map.tokens.some((t) => t.ref)) return;
    const linked = s.encounters.filter((x) => x.mapId === s.map.id);
    // The one that was chosen, or else the one whose monsters are here. A map can have many.
    const here = (e: Encounter) =>
      e.monsters.length > 0 && e.monsters.every((m) => s.map.tokens.some((t) => t.ref?.id === m.id));
    const chosen = s.encounters.find((x) => x.id === panel.encounter);
    const encounter =
      chosen && (chosen.mapId === s.map.id || here(chosen)) ? chosen : (linked.find(here) ?? linked[0]);
    const surprised = (value('surprised') || undefined) as Fight['surprised'];
    const people = (id: string) => s.characters.find((c) => c.id === id);
    s.choose(null);
    setFight(F.prepare(s.map, (t) => s.creature(t.ref), people, encounter, surprised));
    $('side').scrollTop = 0;
  },
  'roll-all': (_, s) => s.fight && setFight(F.rollMissing(s.fight)),
  'next-turn': (_, s) => nextTurn(s),
  'fight-undo': (_, s) => {
    const old = pastFights.pop();
    if (!old) return;
    s.fight = old;
    keep(old);
    s.update();
    note('Taken back.');
  },
  'fight-end': (v, s) => {
    if (v === 'yes') return void endFight(s);
    panel.sure = v !== 'no';
    show();
  },
  who: (v, s) => goTo(s, v),
  dash: (_, s) => s.fight && setFight({ ...s.fight, dash: !s.fight.dash || undefined }),
  hurt: (_, s) => hitPoints(s, (f, id, n) => F.hurt(f, id, n, panel.hit.type, s.creature(s.token!.ref))),
  heal: (_, s) => hitPoints(s, F.heal),
  shield: (_, s) => hitPoints(s, F.shield),
  defeat: (_, s) => {
    const x = s.fighter(s.token?.id);
    if (!s.fight || !x) return;
    setFight(
      F.update(s.fight, x.id, { dead: true, hp: 0, conditions: [] }, `${s.nameOf(x)} is out of the fight.`),
    );
  },
  'hurt-area': (_, s) => {
    if (!s.fight || !s.area) return;
    if (!amount()) {
      note('Type an amount first.');
      return $('area-n').focus();
    }
    let { fight } = s;
    const said: string[] = [];
    for (const t of s.area.hit) {
      const saved = panel.hit.saved.has(t.id);
      if (saved && !panel.hit.half) continue;
      const r = F.hurt(fight, t.id, amount(), panel.hit.type, s.creature(t.ref), saved);
      fight = r.fight;
      if (r.text) said.push(r.text);
    }
    panel.hit.amount = '';
    panel.hit.saved.clear();
    setFight(fight, said.join(' ') || 'Everyone made the save.');
    show();
  },
  death: (v, s) => s.fight && s.token && did(F.deathSave(s.fight, s.token.id, v as F.Death)),
  'add-cond': (_, s) => {
    if (!s.fight || !s.token) return;
    const rounds = Math.min(999, Math.max(0, Math.floor(Number(value('cond-n'))) || 0));
    const immune = s.creature(s.token.ref)?.conditionImmune;
    did(F.addCondition(s.fight, s.token.id, value('cond'), rounds, immune));
  },
  'end-cond': (v, s) => s.fight && s.token && setFight(F.endCondition(s.fight, s.token.id, v)),
  arrive: (v, s) => {
    const f = s.fight;
    if (!f) return;
    const round = Number(/^round (\d+)$/.exec(v)?.[1] ?? 0);
    const ids = f.fighters.filter((x) => (round ? x.round === round : x.id === v)).map((x) => x.id);
    setFight(F.arrive(f, ids));
  },
  join: (v, s) => {
    const t = s.map.tokens.find((x) => x.id === v);
    if (!s.fight || !t) return;
    const saved = s.characters.find((c) => c.id === t.ref?.id);
    const encounter = s.encounters.find((e) => e.id === s.fight!.encounterId);
    setFight(F.add(s.fight, { ...F.join(t, s.creature(t.ref), saved, encounter), round: undefined }));
  },
  'place-encounter': (v) => void placeOnMap(v).catch(() => note('This browser is blocking storage.')),
  unlink: (v, s) =>
    void link(v, undefined).then((e) => {
      s.encounters = s.encounters.map((x) => (x.id === v && e ? e : x));
      s.update();
    }),
  resize: (_, s) => {
    if (!panel.size) return;
    s.commit(resize(s.map, panel.size.w, panel.size.h, ...shift(s.map, panel.size)));
    s.stage.fit();
  },
  duplicate: (_, s) => {
    const copy = { ...structuredClone(s.map), id: newId('map'), name: `${s.map.name} copy`.slice(0, 120) };
    void saveNow().then(() => create(copy));
    note('This is the copy.');
  },
  file: (_, s) => {
    const file: LibraryFile = { format: 'dndmachine', v: 1, maps: [s.named(s.map)] };
    download(`${fileName(s.map.name)}.json`, JSON.stringify(file), 'application/json');
  },
  delete: (_, s) => {
    if (!panel.sure) {
      panel.sure = true;
      return show();
    }
    const { id, name } = s.map;
    clearTimeout(timer);
    waiting = null;
    void saving
      .then(() => library.remove('maps', id))
      .then(async () => {
        for (const e of s.encounters.filter((x) => x.mapId === id)) await link(e.id, undefined);
        await party.gone(id);
        for (const f of await library.list('fights'))
          if (f.mapId === id) await library.remove('fights', f.id);
        history.pushState(null, '', location.pathname);
        await showStart(`“${name}” was deleted.`);
      })
      .catch(() => note('The map could not be deleted.'));
  },
  'export-view': (v) => {
    panel.exportPlayers = v === 'players';
    show();
  },
  png: (_, s) => {
    const players = s.players || panel.exportPlayers;
    const px = tooLarge(s.map, panel.png) ? SIZES.findLast((n) => !tooLarge(s.map, n)) : panel.png;
    if (!px) return note('This map is too large for one picture.');
    void busy('Drawing the picture…', () =>
      savePng(
        exported(s, players),
        px,
        s.grid,
        `${fileName(s.map.name)}${players ? '-players' : ''}.png`,
        players ? DARK : '',
      ),
    );
  },
  print: (_, s) => {
    const l = layout(s.map.width, s.map.height, panel.paper, panel.turn, !!s.map.kind && panel.fit);
    // A map's name can give something away, so the players' printout leaves it out.
    void busy('Drawing the sheets…', () =>
      printMap(
        exported(s, panel.exportPlayers),
        l,
        s.grid,
        panel.exportPlayers ? '' : s.map.name,
        (n) => {
          panel.busy = `Sheet ${n} of ${l.sheets.length}…`;
          $('busy').textContent = panel.busy;
          // White on paper: black would use up the ink.
        },
        panel.exportPlayers ? '#fff' : '',
      ),
    );
  },
};
async function fullScreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('board').requestFullscreen();
  } catch {
    note('This browser can’t show the map on the full screen.');
  }
}

document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (!el) return;
  const { a = '', v = '' } = el.dataset;
  if (a === 'open') {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    history.pushState(null, '', `?id=${encodeURIComponent(v)}`);
    return void route();
  }
  if (a === 'seed') return void ($<HTMLInputElement>(v).value = newSeed());
  if (a === 'kind') {
    making = v as MapKind;
    put($('kinds'), kindChoice(making));
    for (const x of document.querySelectorAll<HTMLElement>('#start [data-kind]'))
      x.hidden = x.dataset.kind !== making;
    return;
  }
  if (studio) actions[a]?.(v, studio);
});
$('b-maps').onclick = () => {
  history.pushState(null, '', location.pathname);
  void showStart();
};
$('map-name').oninput = () =>
  studio?.commit({ ...studio.map, name: value('map-name').trim() || 'Unnamed map' }, 'name');
$('map-name').onblur = () => {
  studio?.history.split();
  show();
};

document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  const s = studio;
  const at = s?.picked?.kind === 'label' ? s.picked.at : -1;
  if (!s || !el.dataset.i) return;
  switch (el.dataset.i) {
    case 'brush-size':
      s.size = Number(el.value);
      return s.update();
    case 'token-label':
      return s.token ? s.changeToken(s.token.id, { label: el.value }, 'token-label') : undefined;
    case 'token-hidden':
      return s.token ? s.changeToken(s.token.id, { hidden: el.checked || undefined }) : undefined;
    case 'party-words':
      return party.words(s, el.value);
    case 'token-size': {
      const size = Number(el.value);
      if (s.token && size >= 0.5 && size <= 10) s.changeToken(s.token.id, { size: Math.round(size * 2) / 2 });
      return;
    }
    case 'label-text':
      return s.changeLabel(at, { text: el.value }, 'label-text');
    case 'label-secret':
      return s.changeLabel(at, { secret: el.checked || undefined });
    case 'label-big':
      return s.changeLabel(at, { big: el.checked || undefined });
    case 'label-to':
      return s.changeLabel(at, { to: el.value || undefined });
    case 'story-log':
      logText = el.value;
      $('saved').textContent = 'Saving…';
      clearTimeout(logTimer);
      logTimer = window.setTimeout(saveLog, 600);
      return;
    case 'told':
      setStory((c) => tell(c, el.dataset.v!, el.dataset.f!, el.checked));
      return show();
    case 'scene-done':
      setStory((c) => ({
        ...c,
        scenes: c.scenes.map((x) => (x.id === el.dataset.v ? { ...x, done: el.checked || undefined } : x)),
      }));
      return show();
    case 'fit':
      panel.fit = el.value === 'one';
      return show();
    case 'look':
      s.look = el.value as Look;
      return s.update();
    case 'monster-search':
      panel.search = el.value;
      return show();
    case 'marker-text':
      s.markerText = el.value;
      return;
    case 'encounter':
      panel.encounter = el.value;
      return show();
    case 'size':
      panel.size = {
        w: whole('size-w', 1, 200, s.map.width),
        h: whole('size-h', 1, 200, s.map.height),
        from: value('size-from') as 'end',
      };
      // Not while a number is half typed: that waits for "change".
      return;
    case 'hit-n':
      panel.hit.amount = el.value;
      return;
    case 'hit-type':
      panel.hit.type = el.value;
      return;
    case 'hit-half':
      panel.hit.half = el.value === 'half';
      return;
    case 'saved':
      if (el.checked) panel.hit.saved.add(el.dataset.v!);
      else panel.hit.saved.delete(el.dataset.v!);
      return;
    case 'reacted':
      return s.fight && s.token
        ? setFight(F.update(s.fight, s.token.id, { reacted: el.checked || undefined }))
        : undefined;
    case 'fog-sight':
      return s.setFog({
        sight: el.value === 'line' || el.value === 'hand' ? el.value : Number(el.value),
      });
    case 'fog-dark':
      if (s.map.fog) return s.setFog({ dark: el.checked || undefined });
      s.startDark = el.checked;
      return s.update();
    case 'light':
      return s.changeToken(el.dataset.v!, { light: Number(el.value) || undefined });
    case 'grid':
      s.grid = el.checked;
      return s.update();
    case 'monsters':
      s.showMonsters = el.checked;
      return s.update();
    case 'png-size':
      panel.png = Number(el.value);
      return;
    case 'paper':
      panel.paper = el.value as Paper;
      return show();
    case 'turn':
      panel.turn = el.value as Turn;
      return show();
  }
});
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'load') return void load(el);
  if (el.dataset.i === 'size') show();
  if (el.dataset.i === 'ini' && studio?.fight) {
    const n = Number(el.value);
    const initiative = el.value === '' || !Number.isFinite(n) ? null : Math.min(100, Math.max(-100, n));
    // During the fight an empty box would leave no place in the order.
    if (initiative !== null || !studio.fight.round)
      setFight(F.update(studio.fight, el.dataset.v!, { initiative }));
    else show();
  }
  if (el.dataset.i === 'max-hp' && studio?.fight && studio.token && Number(el.value) >= 1) {
    const max = Math.min(5000, Math.floor(Number(el.value)));
    setFight(F.update(studio.fight, studio.token.id, { max, hp: max }));
  }
  if (el.dataset.i === 'feet' && studio)
    studio.commit({ ...studio.map, feetPerSquare: whole('feet', 1, 1000, studio.map.feetPerSquare) });
  if (el.dataset.i === 'miles' && studio) {
    const now = Math.round(studio.map.feetPerSquare / MILE);
    studio.commit({ ...studio.map, feetPerSquare: whole('miles', 1, 1000, now) * MILE });
  }
  if (el.dataset.i?.startsWith('label') || el.dataset.i === 'token-label') studio?.history.split();
});
async function load(el: HTMLInputElement): Promise<void> {
  const file = el.files?.[0];
  if (!file) return;
  try {
    const { added } = await library.importFile(await file.text());
    const others =
      added.characters.length +
      added.items.length +
      added.encounters.length +
      added.fights.length +
      added.campaigns.length;
    if (added.maps.length === 1 && !others) return openMap(added.maps[0]!);
    await showStart(
      `${added.maps.length} ${added.maps.length === 1 ? 'map' : 'maps'} added${others ? `, and ${others} other records` : ''}.`,
    );
  } catch {
    $('msg').textContent = 'That file is not a map or a backup from this app.';
  }
}

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = (e.target as HTMLElement).id;
  if (form === 'new-map')
    void create(
      newMap(
        value('new-name').trim() || 'Unnamed map',
        whole('new-w', 1, 200, 30),
        whole('new-h', 1, 200, 20),
        whole('new-feet', 1, 1000, 5),
        value('new-ground'),
      ),
    );
  for (const [id, kind, unit] of [
    ['town', 'town', 1],
    ['land', 'continent', MILE],
  ] as const) {
    if (form !== `new-${id}`) continue;
    const { size } = aboutOf(kind)!;
    const name = value(`${id}-name`).trim() || `Unnamed ${id}`;
    const scale = whole(id === 'town' ? 'town-feet' : 'land-miles', 1, 1000, 10) * unit;
    const [w, h] = [whole(`${id}-w`, 1, 200, size[0]), whole(`${id}-h`, 1, 200, size[1])];
    void create({ ...newMap(name, w, h, scale, value(`${id}-ground`)), kind });
  }
  if (form === 'random-town')
    void create(
      generateTown({
        seed: value('rt-seed').trim() || newSeed(),
        name: value('rt-name'),
        size: value('rt-size') as TownOptions['size'],
        water: value('rt-water') as TownOptions['water'],
        walls: $<HTMLInputElement>('rt-walls').checked,
      }),
    );
  if (form === 'random-land')
    void create(
      generateLand({
        seed: value('rl-seed').trim() || newSeed(),
        name: value('rl-name'),
        width: whole('rl-w', 20, 200, 60),
        height: whole('rl-h', 15, 200, 40),
        miles: whole('rl-miles', 1, 1000, 12),
        shape: value('rl-shape') as LandOptions['shape'],
        climate: value('rl-climate') as LandOptions['climate'],
        settled: value('rl-settled') as LandOptions['settled'],
      }),
    );
  if (form === 'new-dungeon')
    void create(
      generate({
        seed: value('dun-seed').trim() || newSeed(),
        width: whole('dun-w', 15, 200, 40),
        height: whole('dun-h', 15, 200, 30),
        feetPerSquare: 5,
        rooms: value('dun-rooms') as DungeonOptions['rooms'],
        floor: value('dun-floor'),
        around: value('dun-around'),
        secrets: $<HTMLInputElement>('dun-secrets').checked,
        furnish: $<HTMLInputElement>('dun-furnish').checked,
      }),
    );
});

// Dragging a character from the list onto the map, with a mouse. Touch uses Place and then a press.
document.addEventListener('dragstart', (e) => {
  const id = (e.target as HTMLElement).closest?.<HTMLElement>('[data-drag]')?.dataset.drag;
  if (id) e.dataTransfer?.setData('application/x-character', id);
});
$('map').addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types.includes('application/x-character')) e.preventDefault();
});
$('map').addEventListener('drop', (e) => {
  const id = e.dataTransfer?.getData('application/x-character');
  if (!id || !studio || studio.players) return;
  e.preventDefault();
  studio.hand = { type: 'character', id };
  studio.placeHand(studio.stage.spotOf(e));
});

// ---- keys ------------------------------------------------------------------------------------------------------

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
document.addEventListener('keydown', (e) => {
  const s = studio;
  if (!s || $('studio').hidden) return;
  const el = e.target as HTMLElement;
  const typing = el.matches('input:not([type=checkbox]):not([type=range]), select, textarea');
  const command = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (command && !e.altKey && (key === 'z' || key === 'y')) {
    // Text boxes undo their own typing.
    if (typing || s.players) return;
    e.preventDefault();
    return key === 'y' || e.shiftKey ? s.redo() : s.undo();
  }
  if (el.getAttribute('role') === 'tab' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    const tabs = [...document.querySelectorAll<HTMLElement>('#tabs [role=tab]')];
    const next = tabs[(tabs.indexOf(el) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]!;
    const { id } = next;
    next.click();
    return $(id).focus();
  }
  if (e.key === 'Escape') {
    if (typing) return el.blur();
    return s.escape();
  }
  if (typing || command || e.altKey) return;
  if (el.id === 'map') {
    const by = ARROWS[e.key];
    if (by) {
      e.preventDefault();
      return s.tool === 'pan' ? s.stage.pan(-by[0] * 60, -by[1] * 60) : s.moveCursor(...by);
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      return s.pressCursor();
    }
    if (e.key === ' ') {
      e.preventDefault();
      s.stage.panning = true;
      return;
    }
  }
  if (e.key === 'Delete' || e.key === 'Backspace') return s.players ? undefined : s.remove();
  if (key === '+' || key === '=') return s.stage.zoom(1.3);
  if (key === '-') return s.stage.zoom(1 / 1.3);
  if (key === '0') return s.stage.fit();
  if (s.players && key === 'x') return;
  if (key === 'x') return s.turnObject();
  if (key === '[' || key === ']') {
    s.size = Math.min(9, Math.max(1, s.size + (key === ']' ? 1 : -1)));
    return s.update();
  }
  if (key === 'n' && s.fight) return nextTurn(s);
  const tool = toolsFor(s.kind).find((t) => t.key.toLowerCase() === key);
  if (tool && (!s.players || tool.safe)) actions.tool!(tool.id, s);
});
document.addEventListener('keyup', (e) => {
  if (e.key === ' ' && studio) studio.stage.panning = toolOf(studio.tool).id === 'pan';
});

// Names on the map use the page's font, which may arrive after the first drawing.
void document.fonts?.ready.then(() => studio?.stage.redraw());
void route();
