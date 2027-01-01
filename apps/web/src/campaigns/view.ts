// The parts of the campaign page, as HTML. Actions are data-a attributes, and fields data-i, that main.ts carries out.
import { srdItems } from '@dnd/content';
import {
  findItem,
  type Campaign,
  type Character,
  type Encounter,
  type Fight,
  type GameMap,
  type Item,
  type Monster,
  type Npc,
  type Scene,
} from '@dnd/core';
import { budget, difficulty } from '../encounters/recommend/budget.ts';
import { readStandIn } from '../encounters/sim/standin.ts';
import { fromCharacter, signed } from '../maps/creature.ts';
import { sizeLine } from '../maps/kinds.ts';
import { withCampaign } from '../shared/campaign.ts';
import { esc } from '../shared/html.ts';
import { aloud, facts, npcsOf, prose, sceneName } from '../shared/story.ts';

export interface World {
  characters: Character[];
  encounters: Encounter[];
  maps: GameMap[];
  items: Item[];
  fights: Fight[];
  /** Empty until they are loaded. */
  monsters: Map<string, Monster>;
}
const nameOf = (x: { name: string }) => x.name || 'Unnamed';
const level = (c: Character) => Math.min(20, c.lvl + (c.c2 ? c.l2 : 0));
/** What the campaign holds and still exists, in its order. */
const held = <T extends { id: string }>(ids: string[], all: T[]): T[] =>
  ids.flatMap((id) => all.find((x) => x.id === id) ?? []);
export const members = (c: Campaign, w: World) => held(c.characters, w.characters);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function headline(c: Campaign, w: World): string {
  const party = members(c, w);
  const levels = [...new Set(party.map(level))].sort((a, b) => a - b);
  const done = c.scenes.filter((s) => s.done).length;
  return [
    party.length &&
      `${count(party.length, 'character')}, level ${levels.length > 1 ? `${levels[0]} to ${levels.at(-1)}` : levels[0]}`,
    c.scenes.length && `${done} of ${count(c.scenes.length, 'scene')} played`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const link = (c: Campaign, tool: string, query: string, text: string, label = '') =>
  `<a class="btn" href="${esc(withCampaign(`../${tool}/index.html${query}`, c.id))}"${label ? ` aria-label="${esc(label)}"` : ''}>${text}</a>`;
const by = (id: string) => `?id=${encodeURIComponent(id)}`;
const takeOut = (kind: string, x: { id: string; name: string }) =>
  `<button data-a="out" data-k="${kind}" data-v="${esc(x.id)}" aria-label="Take ${esc(nameOf(x))} out of the campaign">Take out</button>`;
/** A list of what is saved but not in the campaign yet. */
function addOne(kind: string, what: string, ids: string[], all: { id: string; name: string }[]): string {
  const others = all.filter((x) => !ids.includes(x.id));
  if (!others.length) return '';
  return `<label class="add">Add one you have<select id="add-${kind}" data-i="add" data-k="${kind}"><option value="">Choose ${what}…</option>${others
    .map((x) => `<option value="${esc(x.id)}">${esc(nameOf(x))}</option>`)
    .join('')}</select></label>`;
}

export function party(c: Campaign, w: World): string {
  const list = members(c, w);
  return `<h3>The party</h3>${
    list.length
      ? `<div class="scroll"><table><tr><th>Character</th><th>HP</th><th>AC</th><th><abbr title="Passive Perception">Perc.</abbr></th><th><abbr title="Initiative">Init.</abbr></th><th></th></tr>${list
          .map((x) => {
            const s = fromCharacter(x);
            const hp = x.hp ?? s.hp;
            return `<tr><td><a href="${esc(withCampaign(`../characters/index.html${by(x.id)}`, c.id))}"><b>${esc(nameOf(x))}</b></a><small>${esc(s.line)}</small></td><td>${hp < s.hp ? `<b>${hp}</b>/${s.hp}` : s.hp}${x.tmp ? ` +${x.tmp}` : ''}</td><td>${s.ac}</td><td>${s.passive}</td><td>${signed(s.init)}</td><td>${takeOut('characters', x)}</td></tr>`;
          })
          .join('')}</table></div>`
      : '<p class="dim">Nobody yet. New encounters made from here start with the characters in this list.</p>'
  }<div class="row">${addOne('characters', 'a character', c.characters, w.characters)}${link(c, 'characters', '?new=1', 'New character')}</div>`;
}

/** How hard it is for the campaign's characters, or for its own party when the campaign has none. */
export function strength(e: Encounter, c: Campaign, w: World): string {
  if (!w.monsters.size) return '';
  let xp = 0;
  for (const m of e.monsters) {
    const found = m.monster ?? w.monsters.get(m.id);
    if (!found) return '';
    xp += found.xp * m.count;
  }
  const own = e.party.flatMap((id) => {
    const saved = w.characters.find((x) => x.id === id);
    const l = saved ? level(saved) : readStandIn(id)?.level;
    return l ? [l] : [];
  });
  const levels = members(c, w).map(level);
  return difficulty(xp, budget(levels.length ? levels : own));
}

export function encounters(c: Campaign, w: World): string {
  const list = held(c.encounters, w.encounters);
  return `<h3>Encounters</h3>${
    list.length
      ? `<ul class="things">${list
          .map((e) => {
            const map = w.maps.find((m) => m.id === e.mapId);
            const fight = map && w.fights.find((f) => f.mapId === map.id);
            const hard = strength(e, c, w);
            const n = e.monsters.reduce((a, m) => a + m.count, 0);
            return `<li><div><b>${esc(nameOf(e))}</b><small>${[count(n, 'monster'), hard && `${hard} difficulty`, map ? `on ${esc(nameOf(map))}` : 'no map yet', fight && `<strong>fight in ${fight.round ? `round ${fight.round}` : 'progress'}</strong>`].filter(Boolean).join(' · ')}</small></div><div class="chips">${link(c, 'encounters', by(e.id), 'Open', `Open ${nameOf(e)}`)}${link(c, 'maps', `?encounter=${encodeURIComponent(e.id)}`, fight ? 'Carry on' : map ? 'Run it' : 'Choose a map', `${fight ? 'Carry on' : map ? 'Run' : 'Choose a map for'} ${nameOf(e)}`)}${takeOut('encounters', e)}</div></li>`;
          })
          .join('')}</ul>`
      : ''
  }<div class="row">${addOne('encounters', 'an encounter', c.encounters, w.encounters)}${link(c, 'encounters', '', 'New encounter')}</div>`;
}

export function maps(c: Campaign, w: World): string {
  const list = held(c.maps, w.maps);
  return `<h3>Maps</h3>${
    list.length
      ? `<ul class="things">${list
          .map(
            (m) =>
              `<li><div><b>${esc(nameOf(m))}</b><small>${sizeLine(m)}</small></div><div class="chips">${link(c, 'maps', by(m.id), 'Open', `Open ${nameOf(m)}`)}${takeOut('maps', m)}</div></li>`,
          )
          .join('')}</ul>`
      : ''
  }<div class="row">${addOne('maps', 'a map', c.maps, w.maps)}${link(c, 'maps', '', 'New map')}</div>`;
}

export const itemById = (w: World, id: string): Item | undefined =>
  w.items.find((x) => x.id === id) ?? srdItems.find((x) => x.id === id) ?? findItem(id) ?? undefined;
export function itemByName(w: World, name: string): Item | undefined {
  const same = (x: Item) => x.name.toLowerCase() === name.trim().toLowerCase();
  return w.items.find(same) ?? srdItems.find(same);
}
export function items(c: Campaign, w: World): string {
  const list = c.items.flatMap((id) => itemById(w, id) ?? []);
  const others = [...w.items, ...srdItems].filter((x) => !c.items.includes(x.id));
  return `<h3>Magic items</h3>${
    list.length
      ? `<ul class="things">${list
          .map((x) => {
            const who = members(c, w).filter((p) => p.carried.some((i) => i.id === x.id));
            return `<li><div><b>${esc(nameOf(x))}</b><small>${esc([x.rarity, who.length ? `carried by ${who.map(nameOf).join(' and ')}` : 'not given out yet'].join(' · '))}</small></div><div class="chips">${link(c, 'items', by(x.id), 'Open', `Open ${nameOf(x)}`)}${takeOut('items', x)}</div></li>`;
          })
          .join('')}</ul>`
      : '<p class="dim">Treasure you plan to give out.</p>'
  }<form id="f-item" class="row"><label>Add by name<input id="item-name" list="item-names" autocomplete="off" placeholder="Yours or from the free rules"></label><datalist id="item-names">${others.map((x) => `<option value="${esc(x.name)}"></option>`).join('')}</datalist><button>Add</button>${link(c, 'items', '?new=1', 'Design a new item')}</form>`;
}

const pick = (s: Scene, key: 'encounterId' | 'mapId', what: string, all: { id: string; name: string }[]) =>
  `<label>${what}<select id="${key}-${esc(s.id)}" data-i="${key}" data-v="${esc(s.id)}"><option value="">None</option>${all
    .map(
      (x) => `<option value="${esc(x.id)}"${x.id === s[key] ? ' selected' : ''}>${esc(nameOf(x))}</option>`,
    )
    .join('')}</select></label>`;

export const titleOf = (c: Campaign, id: string): string =>
  sceneName(
    c,
    c.scenes.find((s) => s.id === id)!,
  );
/** A scene as it is read while playing. */
export const sceneText = (c: Campaign, s: Scene): string =>
  `${aloud(s.read ?? '')}${prose(s.notes)}${
    npcsOf(c, s).length
      ? `<p class="chips"><b>Who is here</b> ${npcsOf(c, s)
          .map((n) => `<button data-a="npc" data-v="${esc(n.id)}">${esc(nameOf(n))}</button>`)
          .join('')}</p>`
      : ''
  }`;
const area = (id: string, name: string, key: string, v: string, value: string, hint = '') =>
  `<label>${name}<textarea id="${id}" data-i="${key}" data-v="${v}" rows="3"${hint ? ` placeholder="${hint}"` : ''}>${esc(value)}</textarea></label>`;
export function scenes(c: Campaign, w: World): string {
  const next = c.scenes.find((s) => !s.done)?.id;
  const row = (s: Scene, i: number) => {
    const id = esc(s.id);
    const title = s.title || 'Untitled scene';
    const e = w.encounters.find((x) => x.id === s.encounterId);
    const m = w.maps.find((x) => x.id === (s.mapId ?? e?.mapId));
    const go = [
      e &&
        link(
          c,
          'maps',
          `?encounter=${encodeURIComponent(e.id)}`,
          `${m ? 'Run' : 'Choose a map for'} ${esc(nameOf(e))}`,
        ),
      m && !e && link(c, 'maps', by(m.id), `Open ${esc(nameOf(m))}`),
    ].filter(Boolean);
    const others = c.npcs.filter((n) => !s.npcs?.includes(n.id));
    const who = `<div class="chips">${npcsOf(c, s)
      .map(
        (n) =>
          `<button data-a="npc-out" data-v="${id}" data-n="${esc(n.id)}" aria-label="Take ${esc(nameOf(n))} out of this scene">${esc(nameOf(n))} ×</button>`,
      )
      .join(
        '',
      )}</div>${others.length ? `<label>Who is here<select id="who-${id}" data-i="who" data-v="${id}"><option value="">Add an NPC…</option>${others.map((n) => `<option value="${esc(n.id)}">${esc(nameOf(n))}</option>`).join('')}</select></label>` : ''}`;
    const blank = !s.read && !s.notes;
    return `<li class="${s.done ? 'done' : ''}${s.id === next ? ' upnext' : ''}"><input type="checkbox" id="done-${id}" data-i="done" data-v="${id}" aria-label="Played: ${esc(title)}"${s.done ? ' checked' : ''}><div><details data-d="${id}"${s.id === next ? ' open' : ''}><summary><span>${esc(titleOf(c, s.id))}</span>${s.id === next ? ' <em>Next</em>' : ''}</summary><div class="prose" id="shown-${id}">${sceneText(c, s)}</div><details class="edit" data-d="edit-${id}"${blank ? ' open' : ''}><summary>Edit</summary><label>Title<input id="title-${id}" data-i="title" data-v="${id}" maxlength="300" value="${esc(s.title)}"></label>${area(`text-${id}`, 'What happens', 'scene-notes', id, s.notes)}${area(`read-${id}`, 'To read aloud', 'scene-read', id, s.read ?? '', 'What the players see, hear and smell')}${who}<div class="row"><label>Chapter or part<input id="part-${id}" data-i="part" data-v="${id}" maxlength="120" value="${esc(s.part ?? '')}"></label><label class="narrow">Number on the map<input id="key-${id}" data-i="key" data-v="${id}" maxlength="12" value="${esc(s.key ?? '')}"></label></div><div class="row">${pick(s, 'encounterId', 'Encounter', w.encounters)}${pick(s, 'mapId', 'Map', w.maps)}</div><div class="chips"><button id="up-${id}" data-a="up" data-v="${id}"${i ? '' : ' disabled'}>Move up</button><button id="down-${id}" data-a="down" data-v="${id}"${i < c.scenes.length - 1 ? '' : ' disabled'}>Move down</button><button data-a="drop-scene" data-v="${id}">Remove</button></div></details></details>${go.length ? `<div class="chips">${go.join('')}</div>` : ''}</div></li>`;
  };
  // Scenes next to each other with the same part go under one heading.
  const parts: { name: string; list: Scene[] }[] = [];
  for (const s of c.scenes) {
    if (!parts.length || parts.at(-1)!.name !== (s.part ?? '')) parts.push({ name: s.part ?? '', list: [] });
    parts.at(-1)!.list.push(s);
  }
  const rows = (l: Scene[]) =>
    `<ol class="scenes">${l.map((s) => row(s, c.scenes.indexOf(s))).join('')}</ol>`;
  return `<h3>The adventure</h3>${
    c.scenes.length
      ? parts
          .map(({ name, list }) =>
            name
              ? `<details class="part" data-d="part-${esc(list[0]!.id)}"${list.some((s) => s.id === next) ? ' open' : ''}><summary>${esc(name)} <small>${list.filter((s) => s.done).length} of ${list.length} played</small></summary>${rows(list)}</details>`
              : rows(list),
          )
          .join('')
      : '<p>List what should happen, in order. Tick each scene when you have played it.</p>'
  }<form id="f-scenes"><label>Add scenes, one on each line<textarea id="outline" rows="3" placeholder="The party meets the innkeeper&#10;Wolves on the road&#10;The hidden door"></textarea></label><button class="pri">Add scenes</button></form>`;
}

const longDate = (d: string) =>
  d
    ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'No date';
export function sessions(c: Campaign): string {
  return `<h3>Session log</h3><p><button id="b-session" data-a="session">Add a session</button></p>${c.sessions
    .map((s, i) => ({ s, n: i + 1 }))
    .reverse()
    .map(({ s, n }) => {
      const id = esc(s.id);
      return `<details data-d="${id}"${n === c.sessions.length ? ' open' : ''}><summary>Session ${n} · ${esc(longDate(s.date))}</summary><label class="date">Date<input type="date" id="date-${id}" data-i="date" data-v="${id}" value="${s.date}"></label><label>What happened<textarea id="log-${id}" data-i="session" data-v="${id}" rows="6">${esc(s.text)}</textarea></label><button data-a="drop-session" data-v="${id}">Remove</button></details>`;
    })
    .join('')}`;
}

export const tabs = (c: Campaign, now: string): string =>
  [
    ['story', 'Adventure'],
    ['people', `NPCs${c.npcs.length ? ` (${c.npcs.length})` : ''}`],
  ]
    .map(
      ([k, name]) =>
        `<button role="tab" id="tab-${k}" data-a="tab" data-v="${k}" aria-selected="${k === now}" aria-controls="${k === 'story' ? 'campaign' : 'people'}" tabindex="${k === now ? 0 : -1}">${name}</button>`,
    )
    .join('');

/** Someone as they are read while playing. */
export function npcText(c: Campaign, n: Npc, w: World): string {
  const m = n.monsterId ? w.monsters.get(n.monsterId) : undefined;
  const at = c.scenes.filter((s) => s.npcs?.includes(n.id));
  return `${prose(n.look)}${n.facts.length ? `<h5>What they know</h5><p class="dim">Tick what the party has found out.</p>${facts(n, 'f')}` : ''}${n.notes ? `<h5>Only for you</h5>${prose(n.notes)}` : ''}${m ? `<p><b>Stat block</b> ${esc(m.name)}: AC ${m.ac}, HP ${m.hp}, CR ${m.cr}</p>` : ''}${at.length ? `<p class="dim">In ${at.map((s) => esc(sceneName(c, s))).join(', ')}</p>` : ''}`;
}
export function people(c: Campaign, w: World): string {
  const monsters = [...w.monsters.values()].sort((a, b) => a.name.localeCompare(b.name));
  return `<h3>NPCs</h3>${c.npcs.length ? '' : '<p>Who the party can meet, what each of them knows, and what only you know.</p>'}${c.npcs
    .map((n) => {
      const id = esc(n.id);
      const blank = !n.look && !n.facts.length && !n.notes;
      const list = n.facts.map((f) => f.text).join('\n');
      return `<details class="npc" id="npc-${id}" data-d="${id}"${blank ? ' open' : ''}><summary><b>${esc(nameOf(n))}</b> <small>${esc(n.role)}</small></summary><div class="prose" id="shown-${id}">${npcText(c, n, w)}</div><details class="edit" data-d="edit-${id}"${blank ? ' open' : ''}><summary>Edit</summary><label>Name<input id="npc-name-${id}" data-i="npc-name" data-v="${id}" maxlength="120" value="${esc(n.name)}"></label><label>Who they are<input id="npc-role-${id}" data-i="npc-role" data-v="${id}" maxlength="300" value="${esc(n.role)}" placeholder="Innkeeper, owes money to the baron"></label>${area(`npc-look-${id}`, 'How they look, speak and act', 'npc-look', id, n.look)}${area(`npc-facts-${id}`, 'What they know, one thing on each line', 'npc-facts', id, list)}${area(`npc-notes-${id}`, 'Only for you', 'npc-notes', id, n.notes, 'Secrets, lies, plans')}${monsters.length ? `<label>Stat block<select id="npc-monster-${id}" data-i="npc-monster" data-v="${id}"><option value="">None</option>${monsters.map((m) => `<option value="${esc(m.id)}"${m.id === n.monsterId ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>` : ''}<button data-a="drop-npc" data-v="${id}">Remove</button></details></details>`;
    })
    .join(
      '',
    )}<form id="f-npcs"><label>Add NPCs, one on each line<textarea id="new-npcs" rows="3" placeholder="Mirna, the innkeeper&#10;Old Tam, the ferryman"></textarea></label><button class="pri">Add NPCs</button></form>`;
}

export function notes(c: Campaign): string {
  const field = `<label for="campaign-notes" class="vh">Notes</label><textarea id="campaign-notes" data-i="notes" rows="8" placeholder="What is going on, places, secrets, loose ends">${esc(c.notes)}</textarea>`;
  // A long text is read first, and changed behind Edit.
  const body =
    c.notes.length > 400
      ? `<div class="prose" id="shown-notes">${prose(c.notes)}</div><details class="edit" data-d="edit-notes"><summary>Edit</summary>${field}</details>`
      : field;
  return `<h3>Background and notes</h3>${body}`;
}

export function start(list: Campaign[], w: World): string {
  return `${
    list.length
      ? `<h2>Your campaigns</h2><div class="cards">${list
          .map(
            (c) =>
              `<a class="card" href="${by(c.id)}" data-a="open" data-v="${esc(c.id)}"><b>${esc(nameOf(c))}</b><span>${esc(headline(c, w) || 'Nothing in it yet')}</span></a>`,
          )
          .join('')}</div>`
      : ''
  }<section class="grp"><h3>New campaign</h3><p>Keep the party, the adventure, its maps, encounters and treasure, and your session notes in one place.</p><form id="f-new" class="row"><label>Name<input id="new-name" maxlength="120" placeholder="The Sunken Keep" required></label><button class="pri">Make the campaign</button></form></section><section class="grp"><h3>From a PDF</h3><p>Claude reads an adventure you own and makes a campaign of it: scenes, people, encounters and rough maps, for you to check.</p><button data-a="book">Choose a PDF</button></section><section class="grp"><h3>From a file</h3><label>Load a campaign you downloaded<input type="file" id="load" accept=".json,application/json"></label></section>`;
}
