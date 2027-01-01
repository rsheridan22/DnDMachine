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
  type Scene,
} from '@dnd/core';
import { budget, difficulty } from '../encounters/recommend/budget.ts';
import { readStandIn } from '../encounters/sim/standin.ts';
import { fromCharacter, signed } from '../maps/creature.ts';
import { sizeLine } from '../maps/kinds.ts';
import { withCampaign } from '../shared/campaign.ts';
import { esc } from '../shared/html.ts';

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

export function titleOf(c: Campaign, id: string): string {
  const i = c.scenes.findIndex((s) => s.id === id);
  return `${i + 1}. ${c.scenes[i]?.title || 'Untitled scene'}`;
}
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
    return `<li class="${s.done ? 'done' : ''}${s.id === next ? ' upnext' : ''}"><input type="checkbox" id="done-${id}" data-i="done" data-v="${id}" aria-label="Played: ${esc(title)}"${s.done ? ' checked' : ''}><div><details data-d="${id}"${s.id === next ? ' open' : ''}><summary><span>${esc(titleOf(c, s.id))}</span>${s.id === next ? ' <em>Next</em>' : ''}</summary><label>Title<input id="title-${id}" data-i="title" data-v="${id}" maxlength="300" value="${esc(s.title)}"></label><label>What happens<textarea id="text-${id}" data-i="scene-notes" data-v="${id}" rows="4">${esc(s.notes)}</textarea></label><div class="row">${pick(s, 'encounterId', 'Encounter', w.encounters)}${pick(s, 'mapId', 'Map', w.maps)}</div><div class="chips"><button id="up-${id}" data-a="up" data-v="${id}"${i ? '' : ' disabled'}>Move up</button><button id="down-${id}" data-a="down" data-v="${id}"${i < c.scenes.length - 1 ? '' : ' disabled'}>Move down</button><button data-a="drop-scene" data-v="${id}">Remove</button></div></details>${go.length ? `<div class="chips">${go.join('')}</div>` : ''}</div></li>`;
  };
  return `<h3>The adventure</h3>${
    c.scenes.length
      ? `<ol class="scenes">${c.scenes.map(row).join('')}</ol>`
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

export const notes = (c: Campaign): string =>
  `<h3>Notes</h3><label for="campaign-notes" class="vh">Notes</label><textarea id="campaign-notes" data-i="notes" rows="8" placeholder="People, places, secrets, loose ends">${esc(c.notes)}</textarea>`;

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
  }<section class="grp"><h3>New campaign</h3><p>Keep the party, the adventure, its maps, encounters and treasure, and your session notes in one place.</p><form id="f-new" class="row"><label>Name<input id="new-name" maxlength="120" placeholder="The Sunken Keep" required></label><button class="pri">Make the campaign</button></form></section><section class="grp"><h3>From a file</h3><label>Load a campaign you downloaded<input type="file" id="load" accept=".json,application/json"></label></section>`;
}
