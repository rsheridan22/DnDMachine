// The encounter page: the party, what to fight, how hard it is, and a simulation. The thinking happens in recommend/
// and sim/, which know nothing about this page.
import { newId, readEncounter, type Character, type Encounter, type Monster } from '@dnd/core';
import { srdMonsters } from '@dnd/content/monsters';
import { campaign, changing, joinCampaign, withCampaign } from '../shared/campaign.ts';
import { beforeLeaving, library, savedText } from '../shared/host.ts';
import { esc } from '../shared/html.ts';
import { editorHtml, newAttack, readForm } from './editor.ts';
import { budget, difficulty } from './recommend/budget.ts';
import { readPrompt, type Understood } from './recommend/prompt.ts';
import {
  crText,
  suggestGroups,
  suggestMonsters,
  warnings,
  xpOf,
  type Ask,
  type Group as Fight,
  type Level,
  type Pick,
  type Shape,
} from './recommend/suggest.ts';
import { FAMILIES, PLACES, TYPE_WORDS } from './recommend/themes.ts';
import { countName, learn, plural } from './recommend/traits.ts';
import type { Proposal } from './sim/aim.ts';
import { characterUnit, type Ready } from './sim/character.ts';
import { monsterUnit } from './sim/monster.ts';
import { assumptions, compare, drivers, leftOut, type LeftOut } from './sim/report.ts';
import { medianRounds, range, type Group } from './sim/run.ts';
import { CLASS_IDS, classFor, className, readStandIn, standIn, standInKey } from './sim/standin.ts';
import type { Rest, Skipped } from './sim/types.ts';
import type { Job, Reply, RunResult } from './sim/worker.ts';
import { num, percent, statBlock, summary } from './view.ts';

learn(srdMonsters);
const byId = new Map(srdMonsters.map((m) => [m.id, m]));
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---- what the page knows
type Member =
  | { kind: 'saved'; id: string; character: Character | null }
  | { kind: 'standin'; cls: string; level: number };
type Entry = Encounter['monsters'][number];
const MOST = 12;

let enc: Encounter = fresh();
let party: Member[] = [];
let saved: Character[] = [];
let read: Understood | null = null;
let promptText = '';
let ask: Omit<Ask, 'levels' | 'have'> & { labels: string[] } = plainAsk();
/** The monsters were put in by the prompt box, so another try may replace them. */
let auto = false;
let search = { q: '', type: '', min: '', max: '', shown: 8 };
let rest: Rest = 'fresh';
let sim: {
  result: RunResult;
  key: string;
  heroes: Ready[];
  groups: Group[];
  skipped: Skipped[];
  seed: number;
} | null = null;
let goal = { side: 'party' as 'party' | 'monsters', chance: 60 };
let proposals: { list: Proposal[]; key: string; target: number } | null = null;
let busy: { kind: 'run' | 'aim'; done: number } | null = null;
let worker: Worker | null = null;
let simError = '';

function fresh(): Encounter {
  return { ...readEncounter({ name: 'New encounter' }), id: newId('enc') };
}
function plainAsk(): typeof ask {
  return {
    aim: 'moderate',
    shape: 'any',
    types: [],
    families: [],
    places: [],
    include: [],
    not: {},
    labels: [],
    seed: 1,
  };
}
const monsterOf = (e: Entry): Monster | null => {
  const m = e.monster ?? byId.get(e.id);
  return m ? { ...m, ...e.changes } : null;
};
const entries = () => enc.monsters.map((e, i) => ({ e, i, m: monsterOf(e) }));
const picks = (): Pick[] => entries().flatMap(({ e, m }) => (m ? [{ monster: m, count: e.count }] : []));
const levelOf = (m: Member): number =>
  m.kind === 'standin'
    ? m.level
    : m.character
      ? Math.min(20, m.character.lvl + (m.character.c2 ? m.character.l2 : 0))
      : 0;
const levels = () => party.map(levelOf).filter((n) => n > 0);

// ---- saving
/** Encounters that were saved before. A new one goes into the campaign the page was opened from. */
const known = new Set<string>();
/** The characters of that campaign. */
let group: string[] = [];
let timer = 0;
function changed(): void {
  enc.party = party.map((p, i) => (p.kind === 'saved' ? p.id : standInKey(p.cls, p.level, i)));
  clearTimeout(timer);
  timer = window.setTimeout(save, 250);
  paintAll();
}
async function save(): Promise<void> {
  // An encounter with nothing in it isn't worth keeping.
  if (!enc.monsters.length && !enc.notes && enc.name === 'New encounter') return;
  try {
    await library.save('encounters', enc);
    $('saved').textContent = savedText();
    if (!known.has(enc.id)) {
      known.add(enc.id);
      void joinCampaign('encounters', enc.id).then((name) => name && say(`Added to ${name}.`));
    }
    history.replaceState(null, '', `?id=${encodeURIComponent(enc.id)}`);
  } catch {
    $('saved').textContent = 'This browser is blocking storage, so nothing is saved.';
  }
}
function open(e: Encounter): void {
  clearTimeout(timer);
  enc = e;
  party = e.party.map((id): Member => {
    const s = readStandIn(id);
    return s
      ? { kind: 'standin', ...s }
      : { kind: 'saved', id, character: saved.find((c) => c.id === id) ?? null };
  });
  read = null;
  promptText = '';
  ask = plainAsk();
  auto = false;
  stop();
  sim = proposals = null;
  $('saved').textContent = '';
  paintAll();
}

// ---- painting
/**
 * Leaving a box fires "change" in the middle of a click or a Tab. Painting right then would remove the very control
 * that is being reached, so the new HTML waits until that is over.
 */
let pressed = false;
const waiting = new Map<string, string>();
let holds = 0;
function hold(): void {
  holds++;
}
function release(): void {
  setTimeout(() => {
    holds = Math.max(0, holds - 1);
    if (holds) return;
    const l = [...waiting];
    waiting.clear();
    for (const [id, html] of l) paint(id, html);
  });
}
/** Replace a section and give the focus, and anything half typed, back to the same control. */
function paint(id: string, html: string): void {
  if (holds) return void waiting.set(id, html);
  const box = $(id);
  const old = document.activeElement as HTMLInputElement | null;
  const key = old && box.contains(old) ? old.id : '';
  const typed = key && 'defaultValue' in old! && old.value !== old.defaultValue ? old.value : null;
  const at = key && 'selectionStart' in old! && old.type !== 'number' ? old.selectionStart : null;
  const to = at === null ? null : old!.selectionEnd;
  box.innerHTML = html;
  if (!key) return;
  const next = document.getElementById(key) as HTMLInputElement | null;
  next?.focus({ preventScroll: true });
  if (next && typed !== null && next.value !== typed) {
    next.value = typed;
    next.dataset.typed = '1';
  }
  if (next && at !== null) next.setSelectionRange?.(at, to);
  // A number box selects its content when it is reached with Tab. Without this, typing would add to the old number.
  else if (next?.type === 'number' && typed === null) next.select();
}
const options = (l: [string, string][], now: string) =>
  l.map(([v, t]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t)}</option>`).join('');

let late = 0;
function paintAll(): void {
  paintTop();
  paintDescribe();
  paintParty();
  paintFight();
  paintSim();
  // Suggestions take a moment to work out, so they follow once the typing stops.
  clearTimeout(late);
  late = window.setTimeout(() => {
    paintSuggest();
    paintFind();
  }, 60);
}
function levelText(): string {
  const l = levels();
  if (!l.length) return 'No characters yet';
  const lo = Math.min(...l);
  const hi = Math.max(...l);
  return `${l.length} character${l.length === 1 ? '' : 's'}, level${lo === hi ? ` ${lo}` : `s ${lo} to ${hi}`}`;
}
function paintTop(): void {
  $('name').textContent = enc.name;
  document.title = `${enc.name} · DnDMachine`;
  const n = picks().reduce((a, p) => a + p.count, 0);
  const xp = xpOf(picks());
  const d = levels().length && n ? difficulty(xp, budget(levels())) || 'Below Low' : '';
  $('line').textContent = `${levelText()} · ${n} monster${n === 1 ? '' : 's'}${d ? ` · ${d}` : ''}`;
  $('mini').innerHTML = n
    ? `<b>${d || 'No party'}</b> ${num(xp)} XP, ${n} monster${n === 1 ? '' : 's'}`
    : 'No monsters yet';
}

function paintDescribe(): void {
  let html = `<h2>Describe the fight</h2>
    <p>Optional. Say who is playing, how hard it should be and what they meet. You can also fill in the fields below yourself.</p>
    <form id="f-prompt"><label>Your description<textarea id="prompt" maxlength="1000" placeholder="4 level 5 characters: a fighter, monk, druid and wizard. Hard fight, undead in a crypt, one boss with minions">${esc(promptText)}</textarea></label>
    <div class="row go"><button class="pri" id="b-read">Read it and pick monsters</button>${read ? '<button type="button" id="b-again" data-a="again">Try another</button>' : ''}</div></form>`;
  if (read) {
    const got = [
      read.party.length ? `the party (${esc(levelText())})` : '',
      read.aim ? `the difficulty (${ask.aim[0]!.toUpperCase()}${ask.aim.slice(1)})` : '',
      read.shape !== 'any' ? 'how the fight is built' : '',
      [read.include, read.types, read.families, read.places].some((x) => x.length)
        ? 'the monsters or place'
        : '',
      read.not.labels.length ? 'what to leave out' : '',
    ].filter(Boolean);
    html += `<div class="note" id="understood" role="status"><p><b>${got.length ? `Understood: ${got.join(', ')}.` : 'Nothing in that could be used.'}</b>
      ${got.length ? 'Check it in the fields below and change what is wrong.' : ''}</p>
      ${read.unknown.length ? `<p><b>Not understood:</b> ${read.unknown.map((w) => `“${esc(w)}”`).join(', ')}. ${read.unknown.length > 1 ? 'These words were' : 'This word was'} ignored.</p>` : ''}
      ${read.notes.map((n) => `<p>${esc(n)}</p>`).join('')}
      <p class="dim">This is a simple word list, not an AI. It knows numbers, levels, classes, difficulty, SRD monster names, creature types and some places.</p></div>`;
  }
  paint('describe', html);
}

function paintParty(): void {
  const stand = party.filter((p) => p.kind === 'standin').length;
  const rows = party
    .map((p, i) => {
      const drop = `<button id="p-drop-${i}" data-a="p-drop" data-v="${i}" aria-label="Remove character ${i + 1}">Remove</button>`;
      if (p.kind === 'saved')
        return `<li class="member"><span><b>${esc(p.character ? p.character.name || 'Unnamed' : 'Missing character')}</b><small>${
          p.character
            ? `Saved sheet · ${esc(characterLine(p.character))}`
            : 'This saved character isn’t saved any more, so it doesn’t count.'
        }</small></span>${drop}</li>`;
      return `<li class="member"><label><span class="vh">Class of character ${i + 1}</span><select id="p-cls-${i}" data-c="p-cls" data-v="${i}">${options(
        [['', 'Any class'], ...CLASS_IDS.map((c): [string, string] => [c, className(c)])],
        p.cls,
      )}</select></label><label class="lv"><span>Level</span><input id="p-lvl-${i}" data-c="p-lvl" data-v="${i}" type="number" min="1" max="20" value="${p.level}" aria-label="Level of character ${i + 1}"></label>${drop}</li>`;
    })
    .join('');
  const level = party.find((p) => p.kind === 'standin')?.level ?? 3;
  paint(
    'party',
    `<h2>The party</h2>
    <p>For the difficulty, a number of characters and their levels is enough. No saved characters needed.</p>
    <div class="row quick"><label>Characters<input id="q-count" data-c="q-count" type="number" min="0" max="${MOST}" value="${stand}"></label>
    <label>All at level<input id="q-level" data-c="q-level" type="number" min="1" max="20" value="${level}"></label></div>
    ${rows ? `<ul class="members">${rows}</ul>` : '<p class="dim">Nobody yet.</p>'}
    ${
      saved.length
        ? `<h4>Use saved characters</h4><div class="chips">${saved
            .map(
              (c, i) =>
                `<button id="c-${i}" data-a="c" data-v="${esc(c.id)}" aria-pressed="${party.some((p) => p.kind === 'saved' && p.id === c.id)}">${esc(c.name || 'Unnamed')}<small>${esc(characterLine(c))}</small></button>`,
            )
            .join('')}</div>`
        : '<p class="dim">Characters you make with the <a href="../characters/index.html">character builder</a> can be picked here. Their real numbers make the simulation better.</p>'
    }`,
  );
}
const characterLine = (c: Character): string =>
  `${className(c.cls)} ${c.lvl}${c.c2 ? ` / ${className(c.c2)} ${c.l2}` : ''}`;

/** The XP so far on a scale with the three budgets marked. */
function meter(xp: number, l: number[]): string {
  const b = budget(l);
  const end = Math.max(b.high * 1.15, xp * 1.05);
  const at = (n: number) => `${((100 * n) / end).toFixed(2)}%`;
  const d = xp ? difficulty(xp, b) || 'Below Low' : 'No monsters';
  const left = b[ask.aim] - xp;
  const aim = `${ask.aim[0]!.toUpperCase()}${ask.aim.slice(1)}`;
  return `<p class="verdict"><b id="difficulty">${d}</b> <span>${num(xp)} XP</span></p>
    <div class="meter" aria-hidden="true"><i style="width:${at(Math.min(xp, end))}"></i>${(
      ['low', 'moderate', 'high'] as const
    )
      .map((k) => `<u style="left:${at(b[k])}"></u>`)
      .join('')}</div>
    <table class="budget"><caption class="vh">XP budget for this party</caption><tr><th scope="col">Low, up to</th><th scope="col">Moderate, up to</th><th scope="col">High, up to</th></tr><tr><td>${num(b.low)}</td><td>${num(b.moderate)}</td><td>${num(b.high)}</td></tr></table>
    <p>${left > 0 ? `<b>${num(left)} XP left</b> for a ${aim} fight.` : left === 0 ? `Exactly a full ${aim} budget.` : `<b>${num(-left)} XP over</b> a ${aim} budget.`}</p>`;
}
function paintFight(): void {
  const l = levels();
  const list = entries();
  const warn = warnings(picks(), l);
  paint(
    'fight',
    `<h2>This encounter</h2>
    ${l.length ? meter(xpOf(picks()), l) : '<p class="warn">Add characters to see the difficulty.</p>'}
    ${list.length ? '' : '<p class="dim">Pick a suggestion or find a monster to start.</p>'}
    <ul class="foes">${list.map(({ e, i, m }) => foe(e, i, m)).join('')}</ul>
    ${
      warn.length
        ? `<h4>Worth knowing</h4><ul class="plain" id="warnings">${warn
            .map(
              (w) =>
                `<li>${esc(w.text)} <small class="dim">${w.from === 'rules' ? 'SRD advice' : 'Our advice'}</small></li>`,
            )
            .join('')}</ul>`
        : ''
    }`,
  );
}
function foe(e: Entry, i: number, m: Monster | null): string {
  if (!m)
    return `<li class="foe"><b>Unknown monster</b><p>This monster isn’t in the list, so it doesn’t count.</p><button id="m-drop-${i}" data-a="m-drop" data-v="${i}">Remove</button></li>`;
  const label = esc(m.name);
  const base = e.monster ?? byId.get(e.id)!;
  return `<li class="foe"><div class="head"><b>${label}</b><small>${e.monster ? 'Homebrew · ' : ''}CR ${crText(m.cr)} · ${e.count > 1 ? `${e.count} × ${num(m.xp)} = ` : ''}${num(m.xp * e.count)} XP</small></div>
    <div class="stepper"><button id="m-less-${i}" data-a="m-less" data-v="${i}" aria-label="One ${label} fewer">−</button><b aria-label="Count of ${label}">${e.count}</b><button id="m-more-${i}" data-a="m-more" data-v="${i}" aria-label="One ${label} more">+</button></div>
    <details id="m-det-${i}"${openDetails.has(`m-det-${i}`) ? ' open' : ''}><summary>AC ${m.ac}, ${num(m.hp)} HP, arrives in round ${e.round ?? 1}</summary>
    <div class="row"><label>Name<input id="m-name-${i}" data-c="m-name" data-v="${i}" maxlength="120" value="${label}"></label></div>
    <div class="row three"><label>HP<input id="m-hp-${i}" data-c="m-hp" data-v="${i}" type="number" min="1" max="5000" value="${m.hp}"></label>
    <label>AC<input id="m-ac-${i}" data-c="m-ac" data-v="${i}" type="number" min="1" max="40" value="${m.ac}"></label>
    <label>Arrives in round<input id="m-round-${i}" data-c="m-round" data-v="${i}" type="number" min="1" max="50" value="${e.round ?? 1}"></label></div>
    ${e.changes ? `<p class="dim">Changed from: ${esc(base.name)}, AC ${base.ac}, ${num(base.hp)} HP. The XP stays the same.</p>` : ''}
    <div class="chips"><button id="m-view-${i}" data-a="m-view" data-v="${i}">Stat block</button><button id="m-edit-${i}" data-a="m-edit" data-v="${i}">Make homebrew</button><button id="m-split-${i}" data-a="m-split" data-v="${i}">Add a second wave</button><button id="m-drop-${i}" data-a="m-drop" data-v="${i}">Remove</button></div></details></li>`;
}

function paintSuggest(): void {
  const l = levels();
  const now = auto ? [] : picks();
  const full: Ask = {
    ...ask,
    levels: l,
    have: now,
    // A monster that was asked for and is already there doesn't have to be in the next suggestion too.
    include: ask.include?.filter((x) => !now.some((p) => x.ids.includes(p.monster.id))) ?? [],
  };
  const themes: [string, string][] = [
    ['', 'Add a theme…'],
    ...PLACES.map((p): [string, string] => [`place:${p.id}`, `Place: ${p.name}`]),
    ...FAMILIES.map((f): [string, string] => [`family:${f.id}`, `Group: ${f.name}`]),
    ...Object.keys(TYPE_WORDS).map((t): [string, string] => [`type:${t}`, `Type: ${t}`]),
  ];
  const chip = (what: string, id: string, text: string) =>
    `<button id="w-${esc(what)}-${esc(id)}" data-a="w-drop" data-w="${esc(what)}" data-v="${esc(id)}" aria-label="Remove ${esc(text)}">${esc(text)} ✕</button>`;
  const chips = [
    ...(ask.places ?? []).map((id) => chip('places', id, PLACES.find((p) => p.id === id)!.name)),
    ...(ask.families ?? []).map((id) => chip('families', id, FAMILIES.find((f) => f.id === id)!.name)),
    ...(ask.types ?? []).map((t) => chip('types', t, `Type: ${t}`)),
    ...(ask.include ?? []).map((x, i) =>
      chip('include', String(i), `With ${x.count ? `${x.count} ` : ''}${ask.labels[i] ?? ''}`),
    ),
    ...notChips().map(([k, id, text]) => chip(`not-${k}`, id, `No ${text}`)),
  ];
  const groups = l.length ? suggestGroups(srdMonsters, full, 4) : [];
  const singles = l.length ? suggestMonsters(srdMonsters, full, 6) : [];
  const have = full.have!.length > 0;
  fights = groups;
  const names = [...new Set(picks().map((p) => plural(p.monster.name)))];
  paint(
    'suggest',
    `<h2>Suggestions</h2>
    <div class="row"><label>Difficulty to aim for<select id="w-aim" data-c="w-aim">${options(
      [
        ['low', 'Low'],
        ['moderate', 'Moderate'],
        ['high', 'High'],
      ],
      ask.aim,
    )}</select></label><label>Kind of fight<select id="w-shape" data-c="w-shape">${options(
      [
        ['any', 'Anything'],
        ['boss', 'A leader with helpers'],
        ['squad', 'A few equals'],
        ['horde', 'A crowd'],
        ['solo', 'One monster'],
      ],
      ask.shape ?? 'any',
    )}</select></label><label>Theme<select id="w-add" data-c="w-add">${options(themes, '')}</select></label></div>
    ${chips.length ? `<div class="chips wishes">${chips.join('')}</div>` : ''}
    ${
      !l.length
        ? '<p>Add characters first: the suggestions depend on their number and levels.</p>'
        : `<h3>${have ? `Groups to add to your ${esc(names.slice(0, 3).join(', '))}` : 'Ready-made fights'}</h3>
      ${groups.length ? `<div class="fights">${groups.map((g, i) => fightCard(g, i, have)).join('')}</div>` : `<p>${nothing(full)}</p>`}
      <button id="b-other" data-a="other">Try another</button>
      ${
        singles.length
          ? `<h3>${have ? 'Goes well with what you have' : 'Single monsters'}</h3><ul class="singles">${singles
              .map(
                (s) =>
                  `<li><div><b>${esc(countName(s.count, s.monster.name))}</b><small>CR ${crText(s.monster.cr)} · ${num(s.monster.xp * s.count)} XP</small><p>${s.reasons.map((r) => `${esc(r)}.`).join(' ')}${s.clash ? ` <b>But:</b> ${esc(s.clash)}.` : ''}</p></div>
                <div class="chips"><button data-a="view" data-v="${esc(s.monster.id)}" aria-label="Stat block of ${esc(s.monster.name)}">Stat block</button><button data-a="add" data-v="${esc(s.monster.id)}" data-n="${s.count}" aria-label="Add ${esc(countName(s.count, s.monster.name))}">Add</button></div></li>`,
              )
              .join('')}</ul>`
          : ''
      }`
    }
    <p class="dim">Which monsters belong together, and where, is our own suggestion. The SRD lists only a creature type. Links between abilities are read from the stat blocks.</p>`,
  );
}
let fights: Fight[] = [];
const notChips = (): [string, string, string][] => [
  ...(ask.not?.types ?? []).map((t): [string, string, string] => ['types', t, `${t}`]),
  ...(ask.not?.families ?? []).map((f): [string, string, string] => [
    'families',
    f,
    FAMILIES.find((x) => x.id === f)!.name,
  ]),
  ...(ask.not?.ids ?? []).map((id): [string, string, string] => [
    'ids',
    id,
    plural(byId.get(id)?.name ?? id),
  ]),
];
function nothing(a: Ask): string {
  const left = budget(a.levels)[a.aim] - xpOf(a.have ?? []);
  if (left < 25) return `The ${a.aim} budget is used up. Aim higher or take something out to see more.`;
  if (a.types?.length || a.families?.length || a.places?.length || a.include?.length)
    return 'Nothing that matches these wishes fits in the XP that is left. Remove a theme or aim higher.';
  return 'Nothing fits in the XP that is left.';
}
function fightCard(g: Fight, i: number, have: boolean): string {
  return `<article class="fightcard"><h4>${g.picks.map((p) => esc(countName(p.count, p.monster.name))).join(', ')}</h4>
    <p class="dim">${num(g.xp)} XP · ${have ? `${g.difficulty || 'Below Low'} with what you have` : g.difficulty || 'Below Low'}</p>
    ${g.short ? `<p><b>Easier than you asked for.</b> Nothing that matches comes closer.</p>` : ''}
    <ul class="plain">${g.reasons.map((r) => `<li>${esc(r)}.</li>`).join('')}${g.clashes
      .slice(0, 2)
      .map((r) => `<li><b>Watch out:</b> ${esc(r)}.</li>`)
      .join('')}</ul>
    <button id="g-${i}" data-a="group" data-v="${i}">${have ? 'Add these' : 'Use this fight'}</button></article>`;
}

function paintFind(): void {
  const q = search.q.trim().toLowerCase();
  const crs = [...new Set(srdMonsters.map((m) => m.cr))].sort((a, b) => a - b);
  const list = srdMonsters.filter(
    (m) =>
      (!q || q.split(/\s+/).every((w) => `${m.name} ${m.type}`.toLowerCase().includes(w))) &&
      (!search.type || m.type.includes(search.type)) &&
      (search.min === '' || m.cr >= +search.min) &&
      (search.max === '' || m.cr <= +search.max),
  );
  const cr = (now: string, any: string) =>
    options([['', any], ...crs.map((c): [string, string] => [String(c), crText(c)])], now);
  paint(
    'find',
    `<h2>Find a monster</h2>
    <div class="row"><label>Name<input id="s-q" type="search" data-i="s-q" value="${esc(search.q)}" autocomplete="off"></label>
    <label>Type<select id="s-type" data-c="s-type">${options(
      [
        ['', 'Any type'],
        ...Object.keys(TYPE_WORDS)
          .concat('ooze', 'swarm')
          .sort()
          .map((t): [string, string] => [t, t[0]!.toUpperCase() + t.slice(1)]),
      ],
      search.type,
    )}</select></label></div>
    <div class="row"><label>CR from<select id="s-min" data-c="s-min">${cr(search.min, 'Any')}</select></label><label>CR to<select id="s-max" data-c="s-max">${cr(search.max, 'Any')}</select></label></div>
    <p role="status" id="found">${list.length} of ${srdMonsters.length} monsters</p>
    <ul class="singles">${list
      .slice(0, search.shown)
      .map(
        (m) =>
          `<li><div><b>${esc(m.name)}</b><small>${summary(m)}</small></div><div class="chips"><button data-a="view" data-v="${esc(m.id)}" aria-label="Stat block of ${esc(m.name)}">Stat block</button><button data-a="add" data-v="${esc(m.id)}" data-n="1" aria-label="Add ${esc(m.name)}">Add</button></div></li>`,
      )
      .join('')}</ul>
    ${list.length > search.shown ? '<button id="s-more" data-a="s-more">Show more</button>' : ''}`,
  );
}

// ---- the simulation
/** Everything the result depends on: when it changes, the result is out of date. */
const simKey = () => JSON.stringify([enc.party, enc.monsters, rest]);
function build(): { heroes: Ready[]; groups: Group[]; skipped: Skipped[] } {
  const used = new Map<string, number>();
  const unique = (name: string) => {
    const n = (used.get(name) ?? 0) + 1;
    used.set(name, n);
    return n === 1 ? name : `${name} ${n}`;
  };
  const heroes = party.flatMap((p, i) => {
    if (p.kind === 'saved')
      return p.character
        ? [characterUnit(p.character, { id: `h${i}`, rest, name: unique(p.character.name || 'Unnamed') })]
        : [];
    const cls = classFor(p.cls, i);
    return [
      characterUnit(standIn(cls, p.level), {
        id: `h${i}`,
        rest: rest === 'sheet' ? 'fresh' : rest,
        name: unique(`${className(cls)} (stand-in)`),
      }),
    ];
  });
  const skipped = heroes.flatMap((h) => h.skipped);
  const groups = entries().flatMap(({ e, i, m }): Group[] => {
    if (!m) return [];
    const built = monsterUnit(m, { id: `m${i}`, group: `m${i}`, round: e.round ?? 1 });
    skipped.push(...built.skipped);
    return [{ unit: built.unit, count: e.count }];
  });
  return { heroes, groups, skipped };
}
function stop(): void {
  worker?.terminate();
  worker = null;
  busy = null;
}
function start(kind: 'run' | 'aim'): void {
  stop();
  simError = '';
  const { heroes, groups, skipped } = build();
  if (!heroes.length || !groups.length) return;
  const key = simKey();
  const seed = 1;
  const target = goal.side === 'party' ? goal.chance / 100 : 1 - goal.chance / 100;
  const base = { heroes: heroes.map((h) => h.unit), groups, seed };
  const job: Job = kind === 'run' ? { kind, ...base } : { kind, target, ...base };
  busy = { kind, done: 0 };
  paintSim();
  worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
  worker.onerror = () => {
    stop();
    simError = 'The simulation stopped because of an error. Change something and try again.';
    paintSim();
  };
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.kind === 'progress') {
      if (busy) busy.done = data.done;
      const bar = document.querySelector<HTMLProgressElement>('#sim progress');
      if (bar) bar.value = data.done;
      return;
    }
    stop();
    if (data.kind === 'run') {
      sim = { result: data.result, key, heroes, groups, skipped, seed };
      proposals = null;
    } else proposals = { list: data.proposals, key, target };
    paintSim();
    if (data.kind === 'run') document.getElementById('sim-result')?.focus({ preventScroll: true });
  };
  worker.postMessage(job);
}

function paintSim(): void {
  const ready = levels().length > 0 && picks().length > 0;
  const standins = party.filter((p) => p.kind === 'standin').length;
  const real = party.some((p) => p.kind === 'saved' && p.character);
  const progress = (kind: 'run' | 'aim', text: string) =>
    busy?.kind === kind
      ? `<label class="wait">${text}<progress max="1" value="${busy.done}"></progress></label>`
      : '';
  paint(
    'sim',
    `<h2>Next step: simulate it</h2>
    <p>The XP budget looks only at levels and XP. The simulation plays the fight many times with the characters’ and monsters’ own attacks, spells and defences. It gives an estimate, not a promise.</p>
    ${
      standins
        ? `<p class="note"><b>${real ? `${standins} of the characters are stand-ins` : 'These characters are stand-ins'}</b>, with typical numbers for their class and level and no magic items. That is rougher than real sheets.${party.some((p) => p.kind === 'standin' && !p.cls) ? ' Where no class is chosen, a fighter, cleric, rogue and wizard take turns.' : ''}</p>`
        : ''
    }
    <div class="row"><label>How rested is the party?<select id="s-rest" data-c="s-rest">${options(
      [
        ['fresh', 'Fully rested'],
        ['half', 'Full hit points, half their spells and other uses'],
        ['sheet', 'As on their sheets now'],
      ],
      rest,
    )}</select></label><button id="b-sim" class="pri" data-a="sim"${ready && !busy ? '' : ' disabled'}>Run the simulation</button></div>
    ${ready ? '' : '<p class="dim">Add characters and monsters first.</p>'}
    ${simError ? `<p class="warn" role="alert">${esc(simError)}</p>` : ''}
    ${progress('run', 'Fighting it out…')}
    ${sim ? simResult(sim) : ''}
    ${sim ? aimBox(progress('aim', 'Trying changes…')) : ''}
    ${sim ? leftOutBox(sim) : ''}
    <details id="d-assume"${openDetails.has('d-assume') ? ' open' : ''}><summary>How the simulation plays the fight</summary><ul>${assumptions()
      .map((x) => `<li>${esc(x)}</li>`)
      .join('')}</ul></details>`,
  );
}
function simResult(s: NonNullable<typeof sim>): string {
  const t = s.result.totals;
  const p = t.partyWins / t.runs;
  const [lo, hi] = range(t.partyWins, t.runs);
  const m = t.monsterWins / t.runs;
  const l = levels();
  const xp = xpOf(picks());
  const stale = s.key !== simKey();
  const diff = l.length ? difficulty(xp, budget(l)) : '';
  const [r1, r2, r3] = medianRounds(t);
  const total = t.heroes.reduce((n, h) => n + h.dealt, 0) || 1;
  const spread = s.result.others.map((o) => o.chance).concat(p);
  const low = Math.min(...spread);
  const high = Math.max(...spread);
  const wide = high - low > 0.1;
  const casters = [
    ...new Set(s.skipped.filter((x) => x.side === 1 && /^Spellcasting/.test(x.name)).map((x) => x.who)),
  ];
  const count = s.groups.reduce((n, g) => n + g.count, 0);
  return `<div id="sim-result" tabindex="-1">
    ${stale ? '<p class="warn"><b>Out of date.</b> The encounter has changed since this simulation. Run it again.</p>' : ''}
    <div class="tiles"><div><small>By the XP budget</small><b>${stale ? '…' : diff || 'Below Low'}</b><span>${stale ? 'changed since' : `${num(xp)} XP`}</span></div>
    <div><small>By simulation</small><b id="party-chance">${percent(p)}</b><span>chance that the party wins</span><span class="dim">${percent(lo) === percent(hi) ? '' : `between ${percent(lo)} and ${percent(hi)} from luck alone, `}in ${num(t.runs)} fights</span></div></div>
    <div class="versus" aria-hidden="true"><i class="us" style="flex-grow:${p}"></i>${t.open ? `<i class="open" style="flex-grow:${t.open / t.runs}"></i>` : ''}<i class="them" style="flex-grow:${m}"></i></div>
    <div class="key"><span><i class="us"></i>Party wins ${percent(p)}</span>${t.open ? `<span><i class="open"></i>No winner after 60 rounds ${percent(t.open / t.runs)}</span>` : ''}<span><i class="them"></i>Monsters win ${percent(m)}</span></div>
    ${stale ? '' : `<p>${esc(compare(diff, t, s.heroes.length, count))}</p>`}
    ${casters.length ? `<p class="warn"><b>${esc(casters.join(', '))}: most spells are missing.</b> This app’s data has no spell list for ${casters.length > 1 ? 'them' : 'it'}, so the real fight can be much harder than this result.</p>` : ''}
    ${wide ? `<p class="note"><b>This fight depends on how it is played.</b> With other tactics the party’s chance goes from ${percent(low)} to ${percent(high)}. Treat the result as a rough guide.</p>` : ''}
    <h3>What to expect</h3>
    <p>A fight usually takes ${r2} round${r2 === 1 ? '' : 's'}${r1 !== r3 ? ` (most take ${r1} to ${r3})` : ''}. The party wins with nobody dropping ${percent(t.clean / t.runs)} of the time, and with nobody dead ${percent(t.allAlive / t.runs)}.</p>
    <div class="scroll"><table class="who-table"><tr><th scope="col">Character</th><th scope="col">Drops to 0 HP</th><th scope="col">Dies</th><th scope="col">HP left</th><th scope="col">Share of damage</th></tr>${t.heroes
      .map(
        (h, i) =>
          `<tr><th scope="row"><b>${esc(h.name)}</b><small>${esc(s.heroes[i]!.line)}, AC ${s.heroes[i]!.unit.ac}</small></th><td>${bar(h.dropped / t.runs)}</td><td>${bar(h.died / t.runs)}</td><td>${bar(h.hp / t.runs)}</td><td>${bar(h.dealt / total)}</td></tr>`,
      )
      .join('')}</table></div>
    <h3>What decided it</h3><ul id="drivers">${drivers(
      t,
      s.heroes.map((h) => h.unit),
      s.groups,
    )
      .map((x) => `<li>${esc(x)}</li>`)
      .join('')}</ul>
    <details id="d-others"${openDetails.has('d-others') ? ' open' : ''}><summary>If it is played differently</summary><table><tr><th scope="col">Change</th><th scope="col">Party wins</th></tr>${s.result.others
      .map((o) => `<tr><td>${esc(o.text)}</td><td>${percent(o.chance)}</td></tr>`)
      .join('')}</table></details></div>`;
}
const bar = (x: number) =>
  `<span class="mark" title="${percent(x)}"><i style="width:${(100 * x).toFixed(1)}%"></i></span>${percent(x)}`;

function aimBox(waiting: string): string {
  const l = proposals && proposals.key === simKey() ? proposals : null;
  const mine = (p: number) => (goal.side === 'party' ? p : 1 - p);
  return `<div class="aim"><h3>Aim for a chance</h3>
    <p>The page looks for changes in hit points and numbers that bring the simulation to the chance you want.</p>
    <form id="f-aim" class="row"><label>I want<select id="a-side" data-c="a-side">${options(
      [
        ['party', 'the party'],
        ['monsters', 'the monsters'],
      ],
      goal.side,
    )}</select></label><label>to win about (%)<input id="a-chance" data-c="a-chance" type="number" min="5" max="95" value="${goal.chance}"></label><button id="b-aim"${busy || !picks().length || !levels().length ? ' disabled' : ''}>Find changes</button></form>
    ${waiting}
    ${
      l
        ? l.list.length
          ? `${l.list[0]!.close ? '' : '<p><b>Nothing came within 5 points.</b> This is the closest. Changing the monsters themselves will do more.</p>'}<ul class="singles" id="proposals">${l.list
              .map(
                (p, i) =>
                  `<li><div><b>${changeText(p)}</b><p>${goal.side === 'party' ? 'The party' : 'The monsters'} then win${goal.side === 'party' ? 's' : ''} about ${percent(mine(p.chance))} (between ${percent(Math.min(mine(p.low), mine(p.high)))} and ${percent(Math.max(mine(p.low), mine(p.high)))}).</p></div><button id="a-${i}" data-a="apply" data-v="${i}">Apply</button></li>`,
              )
              .join('')}</ul>`
          : '<p>The encounter is already as close as these changes can bring it.</p>'
        : ''
    }</div>`;
}
function changeText(p: Proposal): string {
  return p.changes
    .map((c) => {
      const { e, m } = entries()[+c.group.slice(1)]!;
      const name = esc(m!.name);
      const round = enc.monsters.filter((x) => x.id === e.id).length > 1 ? ` (round ${e.round ?? 1})` : '';
      if (c.count === 0) return `Leave out ${esc(plural(m!.name))}${round}`;
      return [
        c.count !== undefined && c.count !== e.count
          ? `${name}${round}: ${c.count} instead of ${e.count}`
          : '',
        c.hp !== undefined && c.hp !== m!.hp
          ? `${name}${round}: ${num(c.hp)} HP${e.count > 1 ? ' each' : ''} instead of ${num(m!.hp)}`
          : '',
      ]
        .filter(Boolean)
        .join('; ');
    })
    .filter(Boolean)
    .join('<br>');
}
function leftOutBox(s: NonNullable<typeof sim>): string {
  const { matter, minor } = leftOut(s.skipped);
  const group = (g: LeftOut) =>
    `<details><summary>${esc(g.who)} <span class="cnt">${g.items.length}</span></summary><dl>${g.items
      .map((x) => `<div><dt>${esc(x.name)}</dt><dd>${esc(x.text)}</dd></div>`)
      .join('')}</dl></details>`;
  const side = (n: 0 | 1) => matter.filter((g) => g.side === n);
  const notes = s.heroes.flatMap((h) => h.notes.map((n) => `${h.unit.name}: ${n}`));
  return `<section id="left-out"><h3>Not in the simulation</h3>
    <p>These abilities are on the sheets and stat blocks of this fight, but the simulation doesn’t use them. Keep them in mind when you read the result.</p>
    <h4>Monsters</h4>${side(1).length ? `<p>With these, the real fight is likely to be <b>harder</b> for the party.</p>${side(1).map(group).join('')}` : '<p>Nothing that should matter.</p>'}
    <h4>Characters</h4>${side(0).length ? `<p>With these, the real fight is likely to be <b>easier</b> for the party.</p>${side(0).map(group).join('')}` : '<p>Nothing that should matter.</p>'}
    ${minor.length ? `<details><summary>Also left out, and unlikely to matter</summary><p>${minor.map((g) => `<b>${esc(g.who)}:</b> ${esc(g.items.map((x) => x.name).join(', '))}.`).join(' ')}</p></details>` : ''}
    ${notes.length ? `<h4>Taken for granted</h4><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</section>`;
}
function paintNotes(): void {
  paint(
    'notes',
    `<h2>Notes</h2><label>For you, saved with the encounter<textarea id="n-text" data-i="n-text" maxlength="20000">${esc(enc.notes)}</textarea></label>`,
  );
}

// ---- doing things
function addMonster(id: string, count: number): void {
  const old = enc.monsters.find((e) => e.id === id && !e.round && !e.changes && !e.monster);
  if (old) old.count = Math.min(100, old.count + count);
  else if (enc.monsters.length < 60) enc.monsters.push({ id, count });
}
function useGroup(g: Fight, replace: boolean): void {
  if (replace) enc.monsters = [];
  for (const p of g.picks) addMonster(p.monster.id, p.count);
}
/** Put the best match for the prompt into an encounter that is empty or was filled this way before. */
function autoFill(): void {
  if (enc.monsters.length && !auto) return;
  const g = levels().length ? suggestGroups(srdMonsters, { ...ask, levels: levels() }, 1)[0] : undefined;
  if (g) useGroup(g, true);
  else enc.monsters = [];
  auto = !!g;
}
function readIt(): void {
  const text = $<HTMLTextAreaElement>('prompt').value;
  promptText = text;
  read = readPrompt(text, srdMonsters);
  if (read.party.length) {
    const before = levels()[0] ?? 3;
    party = read.party.map((p) => ({ kind: 'standin', cls: p.cls, level: p.level ?? before }));
  }
  const { not } = read;
  ask = {
    aim: read.aim ?? ask.aim,
    shape: read.shape,
    types: read.types,
    families: read.families,
    places: read.places,
    include: read.include.map(({ ids, count }) => ({ ids, ...(count ? { count } : {}) })),
    not: { types: not.types, families: not.families, ids: [...new Set(not.ids)] },
    labels: read.include.map((x) => x.label),
    seed: 1,
  };
  autoFill();
  changed();
}
function dialog(html: string): void {
  const d = $<HTMLDialogElement>('dlg');
  d.innerHTML = html;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
const closeButton = '<div class="end"><button data-a="close">Close</button></div>';
function showMonster(m: Monster): void {
  dialog(`<h2 id="dlg-title">${esc(m.name)}</h2>${statBlock(m)}${closeButton}`);
}
let editing: { m: Monster; at: number } | null = null;
function edit(m: Monster, at: number): void {
  editing = { m, at };
  dialog(editorHtml(m));
}
async function showList(): Promise<void> {
  await save();
  const l = (await library.list('encounters').catch(() => [])).reverse();
  dialog(
    `<h2 id="dlg-title">Your encounters</h2>${
      l.length
        ? l
            .map(
              (e) =>
                `<div class="ch"><button data-a="e-open" data-v="${esc(e.id)}"${e.id === enc.id ? ' aria-current="true"' : ''}><b>${esc(e.name)}</b><br><small>${e.party.length} characters · ${e.monsters.reduce((n, m) => n + m.count, 0)} monsters</small></button></div>`,
            )
            .join('')
        : '<p>None yet. An encounter is saved as soon as it has a monster in it.</p>'
    }${closeButton}`,
  );
}
const clamp = (v: string, lo: number, hi: number, or: number) => {
  const n = Math.trunc(Number(v));
  return v.trim() === '' || !Number.isFinite(n) ? or : Math.min(hi, Math.max(lo, n));
};
function change(e: Entry, key: 'name' | 'hp' | 'ac', value: string | number): void {
  const base = e.monster ?? byId.get(e.id);
  const { [key]: _, ...others } = e.changes ?? {};
  const next = base && base[key] !== value ? { ...others, [key]: value } : others;
  if (Object.keys(next).length) e.changes = next;
  else delete e.changes;
}

const clicks: Record<string, (b: HTMLElement, v: string) => void> = {
  close: () => $<HTMLDialogElement>('dlg').close(),
  again: () => {
    ask.seed = (ask.seed ?? 1) + 1;
    autoFill();
    changed();
  },
  other: () => {
    ask.seed = (ask.seed ?? 1) + 1;
    paintSuggest();
  },
  'p-drop': (_, v) => {
    party.splice(+v, 1);
    changed();
  },
  c: (_, v) => {
    const at = party.findIndex((p) => p.kind === 'saved' && p.id === v);
    if (at >= 0) party.splice(at, 1);
    else {
      // The first real character replaces the stand-ins nobody has touched.
      if (!party.some((p) => p.kind === 'saved')) party = party.filter((p) => p.kind !== 'standin' || p.cls);
      if (party.length < MOST)
        party.push({ kind: 'saved', id: v, character: saved.find((c) => c.id === v) ?? null });
    }
    changed();
  },
  'm-less': (_, v) => {
    const e = enc.monsters[+v]!;
    if (e.count > 1) e.count--;
    else enc.monsters.splice(+v, 1);
    auto = false;
    changed();
  },
  'm-more': (_, v) => {
    const e = enc.monsters[+v]!;
    e.count = Math.min(100, e.count + 1);
    auto = false;
    changed();
  },
  'm-drop': (_, v) => {
    enc.monsters.splice(+v, 1);
    auto = false;
    changed();
  },
  'm-split': (_, v) => {
    const e = structuredClone(enc.monsters[+v]!);
    e.round = Math.min(50, (e.round ?? 1) + 2);
    enc.monsters.splice(+v + 1, 0, e);
    openDetails.add(`m-det-${+v + 1}`);
    auto = false;
    changed();
  },
  'm-view': (_, v) => showMonster(monsterOf(enc.monsters[+v]!)!),
  'm-edit': (_, v) => edit(monsterOf(enc.monsters[+v]!)!, +v),
  view: (_, v) => {
    const m = byId.get(v);
    if (m) showMonster(m);
  },
  add: (b, v) => {
    addMonster(v, Number(b.dataset.n) || 1);
    auto = false;
    say(`${byId.get(v)?.name ?? 'Monster'} added.`);
    changed();
  },
  group: (_, v) => {
    const g = fights[+v];
    if (!g) return;
    useGroup(g, auto);
    auto = false;
    say('Added to the encounter.');
    changed();
  },
  'w-drop': (b, v) => {
    const w = b.dataset.w!;
    if (w === 'include') {
      ask.include!.splice(+v, 1);
      ask.labels.splice(+v, 1);
    } else if (w.startsWith('not-')) {
      const k = w.slice(4) as 'types' | 'families' | 'ids';
      ask.not![k] = ask.not![k]!.filter((x) => x !== v);
    } else {
      const k = w as 'types' | 'families' | 'places';
      ask[k] = ask[k]!.filter((x) => x !== v);
    }
    wished();
  },
  's-more': () => {
    search.shown += 40;
    paintFind();
  },
  sim: () => start('run'),
  apply: (_, v) => {
    const p = proposals?.list[+v];
    if (!p) return;
    const list = [...enc.monsters];
    for (const c of p.changes) {
      const e = list[+c.group.slice(1)]!;
      if (c.hp !== undefined) change(e, 'hp', c.hp);
      if (c.count !== undefined) e.count = c.count;
    }
    enc.monsters = list.filter((e) => e.count > 0);
    auto = false;
    changed();
    start('run');
  },
  'e-open': async (_, v) => {
    const e = (await library.list('encounters')).find((x) => x.id === v);
    $<HTMLDialogElement>('dlg').close();
    if (e) (known.add(e.id), open(e), paintNotes());
  },
};
/** The wishes changed: an encounter filled by the prompt follows them. */
function wished(): void {
  if (auto) autoFill();
  changed();
}
const inputs: Record<string, (el: HTMLInputElement, v: number) => void> = {
  'q-count': (el) => {
    const n = clamp(el.value, 0, MOST, 0);
    const level = clamp($<HTMLInputElement>('q-level').value, 1, 20, 3);
    const room = MOST - party.filter((p) => p.kind === 'saved').length;
    const mine = party.filter((p) => p.kind === 'standin').slice(0, Math.min(n, room));
    while (mine.length < Math.min(n, room)) mine.push({ kind: 'standin', cls: '', level });
    party = [...party.filter((p) => p.kind === 'saved'), ...mine];
    wished();
  },
  'q-level': (el) => {
    const level = clamp(el.value, 1, 20, 3);
    for (const p of party) if (p.kind === 'standin') p.level = level;
    wished();
  },
  'p-cls': (el, i) => {
    const p = party[i];
    if (p?.kind === 'standin') p.cls = el.value;
    changed();
  },
  'p-lvl': (el, i) => {
    const p = party[i];
    if (p?.kind === 'standin') p.level = clamp(el.value, 1, 20, p.level);
    wished();
  },
  'm-name': (el, i) => (
    change(enc.monsters[i]!, 'name', el.value.trim() || byId.get(enc.monsters[i]!.id)?.name || 'Monster'),
    changed()
  ),
  'm-hp': (el, i) => (
    change(enc.monsters[i]!, 'hp', clamp(el.value, 1, 5000, monsterOf(enc.monsters[i]!)!.hp)),
    changed()
  ),
  'm-ac': (el, i) => (
    change(enc.monsters[i]!, 'ac', clamp(el.value, 1, 40, monsterOf(enc.monsters[i]!)!.ac)),
    changed()
  ),
  'm-round': (el, i) => {
    const r = clamp(el.value, 1, 50, 1);
    if (r > 1) enc.monsters[i]!.round = r;
    else delete enc.monsters[i]!.round;
    changed();
  },
  'w-aim': (el) => ((ask.aim = el.value as Level), wished()),
  'w-shape': (el) => ((ask.shape = el.value as Shape), wished()),
  'w-add': (el) => {
    const [k, id] = el.value.split(':') as [string, string];
    const list = k === 'place' ? 'places' : k === 'family' ? 'families' : 'types';
    if (id && !ask[list]!.includes(id)) ask[list] = [...ask[list]!, id];
    wished();
  },
  's-type': (el) => ((search.type = el.value), (search.shown = 20), paintFind()),
  's-min': (el) => ((search.min = el.value), (search.shown = 20), paintFind()),
  's-max': (el) => ((search.max = el.value), (search.shown = 20), paintFind()),
  's-rest': (el) => ((rest = el.value as Rest), paintSim()),
  'a-side': (el) => ((goal.side = el.value as 'party'), (proposals = null), paintSim()),
  'a-chance': (el) => ((goal.chance = clamp(el.value, 5, 95, 60)), (proposals = null), paintSim()),
};
function say(text: string): void {
  $('saved').textContent = text;
}

const openDetails = new Set<string>();
document.addEventListener(
  'toggle',
  (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.id && d.isConnected) d.open ? openDetails.add(d.id) : openDetails.delete(d.id);
  },
  true,
);
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (b && !(b as HTMLButtonElement).disabled) clicks[b.dataset.a!]?.(b, b.dataset.v ?? '');
});
function edited(el: HTMLInputElement): void {
  delete el.dataset.typed;
  if (!el.dataset.c) return;
  hold();
  inputs[el.dataset.c]?.(el, Number(el.dataset.v));
  release();
}
document.addEventListener('change', (e) => edited(e.target as HTMLInputElement));
// The browser doesn't report a change to a value that was put back by paint().
document.addEventListener('focusout', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.dataset?.typed && el.isConnected && !holds) edited(el);
});
document.addEventListener('pointerdown', () => {
  if (!pressed) hold();
  pressed = true;
});
for (const type of ['pointerup', 'pointercancel'])
  document.addEventListener(type, () => {
    if (pressed) release();
    pressed = false;
  });

document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'prompt') promptText = el.value;
  if (el.dataset.i === 's-q') {
    search = { ...search, q: el.value, shown: 20 };
    paintFind();
  }
  if (el.dataset.i === 'n-text') {
    enc.notes = el.value;
    clearTimeout(timer);
    timer = window.setTimeout(save, 400);
  }
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  if (form.id === 'f-prompt') readIt();
  if (form.id === 'f-aim') {
    goal.chance = clamp($<HTMLInputElement>('a-chance').value, 5, 95, 60);
    start('aim');
  }
  if (form.id === 'f-name') {
    enc.name = $<HTMLInputElement>('new-name').value.trim().slice(0, 120) || 'Unnamed encounter';
    $<HTMLDialogElement>('dlg').close();
    changed();
  }
  if (form.id === 'f-delete') void remove();
  if (form.id === 'edit' && editing) {
    const m = readForm(form, editing.m);
    if (typeof m === 'string') {
      $('edit-error').hidden = false;
      $('edit-error').textContent = m;
      return;
    }
    const { at } = editing;
    const { changes: _, ...old } = enc.monsters[at]!;
    enc.monsters[at] = { ...old, id: m.id, monster: m };
    auto = false;
    $<HTMLDialogElement>('dlg').close();
    changed();
  }
});
$('dlg').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-drop],[data-attack]');
  if (!b || !editing) return;
  if (b.dataset.drop) return b.closest('fieldset')!.remove();
  // Keep what was typed, then show the form again with one more attack.
  const m = readForm($<HTMLFormElement>('edit'), editing.m);
  if (typeof m === 'string') return;
  m.actions.push(newAttack(m));
  editing.m = { ...m, id: editing.m.id, source: editing.m.source };
  dialog(editorHtml(editing.m));
  document.querySelector<HTMLInputElement>(`[name="actions.${m.actions.length - 1}.name"]`)?.focus();
});
async function remove(): Promise<void> {
  clearTimeout(timer);
  await library.remove('encounters', enc.id).catch(() => {});
  $<HTMLDialogElement>('dlg').close();
  startNew();
  say('Deleted.');
}
function startNew(): void {
  history.replaceState(null, '', location.pathname);
  open({
    ...fresh(),
    party: group.length ? group : Array.from({ length: 4 }, (_, i) => standInKey('', 3, i)),
  });
  paintNotes();
}
$('b-open').onclick = () => void showList();
$('b-new').onclick = async () => {
  await save();
  startNew();
};
$('b-map').onclick = async () => {
  clearTimeout(timer);
  await save();
  await changing();
  location.href = withCampaign(`../maps/index.html?encounter=${encodeURIComponent(enc.id)}`);
};
$('b-rename').onclick = () =>
  dialog(
    `<form id="f-name"><h2 id="dlg-title">Rename</h2><label>Name<input id="new-name" maxlength="120" value="${esc(enc.name)}"></label><div class="end"><button type="button" data-a="close">Cancel</button><button class="pri">Rename</button></div></form>`,
  );
$('b-copy').onclick = async () => {
  await save();
  const copy = readEncounter({
    ...structuredClone(enc),
    id: newId('enc'),
    name: `${enc.name} (copy)`.slice(0, 120),
  });
  open(copy);
  paintNotes();
  await save();
  say('This is the copy.');
};
$('b-delete').onclick = () =>
  dialog(
    `<form id="f-delete"><h2 id="dlg-title">Delete “${esc(enc.name)}”?</h2><p>This can’t be undone.</p><div class="end"><button type="button" data-a="close">Keep it</button><button class="pri">Delete</button></div></form>`,
  );
window.addEventListener('pagehide', () => void save());
beforeLeaving(save);

async function begin(): Promise<void> {
  let list: Encounter[] = [];
  try {
    saved = (await library.list('characters')).sort((a, b) => b.t - a.t);
    list = await library.list('encounters');
    for (const e of list) known.add(e.id);
    const ids = (await campaign)?.characters ?? [];
    group = ids.filter((id) => saved.some((c) => c.id === id)).slice(0, MOST);
  } catch {
    say('This browser is blocking storage, so nothing can be saved.');
  }
  const id = new URLSearchParams(location.search).get('id');
  const found = list.find((e) => e.id === id);
  if (found) (open(found), paintNotes());
  else startNew();
}
void begin();
