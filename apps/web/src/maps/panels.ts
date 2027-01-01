// The panel beside the map, as HTML. Every action is a data-a attribute that main.ts carries out.
import { inArtifact } from '../shared/host.ts';
import type { Campaign, Encounter, GameMap, MapToken } from '@dnd/core';
import { crest } from '../characters/crest.js';
import { esc } from '../shared/html.ts';
import type { Ability } from './abilities.ts';
import { GRID_RULE, shapeName } from './areas.ts';
import { ABILITY, signed, speedText, type Creature } from './creature.ts';
import { initials, tokenColour } from './draw.ts';
import { areaDamage, fightCard, fightTab, startFight, type Hit } from './fight-panel.ts';
import { aboutOf, farText, kindOf, lengthText, MILE, ROOFS, sizeLine, type MapKind } from './kinds.ts';
import { PATHS } from './paths.ts';
import { lost, PROPS, propOf, readSquare, TERRAIN, terrainName } from './model.ts';
import { layout, MARGIN, PAPER, type Paper, type Turn } from './paging.ts';
import { MOST_SHEETS, SIZES, tooLarge } from './share.ts';
import { labelStory, storyTab } from './story.ts';
import type { Studio } from './studio.ts';
import { isWindow } from './walls.ts';
import { helpOf, icon, toolOf, toolsFor } from './tools.ts';

export type Tab = 'story' | 'draw' | 'people' | 'encounter' | 'map' | 'export';
/** Settings of the panel itself. */
export interface Panel {
  tab: Tab;
  /** The campaign that this map belongs to, for its text. */
  campaign: Campaign | null;
  search: string;
  encounter: string;
  /** Asked size of the map, before it is applied. */
  size: { w: number; h: number; from: 'end' | 'start' | 'middle' } | null;
  sure: boolean;
  png: number;
  exportPlayers: boolean;
  paper: Paper;
  turn: Turn;
  /** Towns and continents are printed on one sheet, unless this is off. */
  fit: boolean;
  busy: string;
  loading: boolean;
  /** The fight has a form for damage, shared by one creature and an area. */
  hit: Hit;
}

export const button = (
  a: string,
  v: unknown,
  body: string,
  pressed: boolean | null = null,
  extra = '',
): string =>
  `<button type="button" id="${a}-${esc(String(v).replace(/[^\w-]/g, '_'))}" data-a="${a}" data-v="${esc(v)}"${pressed === null ? '' : ` aria-pressed="${pressed}"`} ${extra}>${body}</button>`;
export const option = (v: unknown, text: string, on: boolean) =>
  `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(text)}</option>`;
export const check = (id: string, text: string, on: boolean, extra = '') =>
  `<label class="tick"><input type="checkbox" id="${id}"${on ? ' checked' : ''} ${extra}> ${esc(text)}</label>`;

export function toolbar(s: Studio): string {
  const undo = icon('<path d="M9 7H15a5 5 0 010 10H8M9 3L5 7l4 4"/>');
  const redo = icon('<path d="M15 7H9a5 5 0 000 10h7M15 3l4 4-4 4"/>');
  return `<div class="pair"><button type="button" id="undo" data-a="undo" ${s.history.canUndo && !s.players ? '' : 'disabled'} title="Undo (Ctrl+Z)">${undo}<span>Undo</span></button><button type="button" id="redo" data-a="redo" ${s.history.canRedo && !s.players ? '' : 'disabled'} title="Redo (Ctrl+Shift+Z)">${redo}<span>Redo</span></button></div>${toolsFor(
    s.kind,
  )
    .map(
      (t) =>
        `<button type="button" id="tool-${t.id}" data-a="tool" data-v="${t.id}" aria-pressed="${s.tool === t.id}" aria-keyshortcuts="${t.key}" ${s.players && !t.safe ? 'disabled' : ''}>${icon(t.icon)}<span>${t.name}</span><kbd>${t.key}</kbd></button>`,
    )
    .join('')}`;
}
/** The maps with a label that opens this one. */
const above = (s: Studio) =>
  s.maps.filter((m) => m.id !== s.map.id && m.labels.some((l) => l.to === s.map.id)).slice(0, 2);
export const views = (s: Studio, open: boolean, live: boolean): string =>
  above(s)
    .map((m) => button('goto', m.id, `‹ ${esc(m.name)}`, null, 'class="up"'))
    .join('') +
  button('view', 'dm', 'DM view', !s.players) +
  button('view', 'players', 'Players’ view', s.players) +
  `<button type="button" id="party-open" data-a="party-box" aria-expanded="${open}" class="${live ? 'live' : ''}">${live ? 'On screen' : 'Party screen'}</button>`;
export const zoomBar = (): string =>
  button('zoom', 'out', '−', null, 'aria-label="Zoom out" title="Zoom out (−)"') +
  button('zoom', 'in', '+', null, 'aria-label="Zoom in" title="Zoom in (+)"') +
  button('zoom', 'fit', 'Fit', null, 'title="Show the whole map (0)"') +
  button('zoom', 'full', 'Full screen');

// ---- what is selected --------------------------------------------------------------------------------------

const rangeText = (a: Ability): string => {
  const point = a.area && a.area.kind !== 'emanation';
  const range =
    a.range === null
      ? 'range not read'
      : a.range === 0
        ? a.area && point
          ? 'from itself'
          : ''
        : `${a.range}${a.long ? `/${a.long}` : ''} ft.`;
  return [range, a.area ? shapeName(a.area) : a.unread ? 'area not read' : ''].filter(Boolean).join(', ');
};

function numbers(c: Creature): string {
  const saves = Object.entries(c.saves)
    .map(
      ([k, n]) =>
        `<span><abbr title="${ABILITY[k as keyof typeof ABILITY]}">${k.toUpperCase()}</abbr> ${signed(n)}</span>`,
    )
    .join(' ');
  return `<dl class="nums"><div><dt>Armour class</dt><dd data-n="ac">${c.ac}</dd></div><div><dt>${c.type === 'character' ? 'Maximum HP' : 'Hit points'}</dt><dd data-n="hp">${c.hp}</dd></div><div><dt>Passive Perception</dt><dd data-n="pp">${c.passive}</dd></div>${c.dc.length ? `<div><dt>Spell DC</dt><dd data-n="dc">${esc(c.dc.join(', '))}</dd></div>` : ''}</dl>
<p><b>Speed</b> <span data-n="speed">${esc(speedText(c.speeds))}</span>${c.darkvision ? ` <b>Darkvision</b> ${c.darkvision} ft.` : ''}</p><p class="saves"><b>Saves</b> ${saves}</p>`;
}

function abilityList(s: Studio, p: Panel, list: Ability[]): string {
  if (!list.length) return '';
  const groups = [...new Set(list.map((a) => a.group))];
  const a = s.ability;
  const area = a && s.area;
  const now = !a
    ? ''
    : a.unread
      ? `<p class="warn">The size of this area could not be read from its text. Set it by hand with the Area tool. ${button('tool', 'area', 'Use the Area tool')}</p>`
      : area
        ? `<div class="caught" id="caught"><p><b>In the area (${area.squares.size} squares):</b> ${esc(area.hit.map((t) => t.label || 'a token').join(', ')) || 'nobody'}</p>${area.far ? '<p><b>Out of range.</b></p>' : ''}${a.range === null ? '<p>The range could not be read, so check it yourself.</p>' : ''}</div>${areaDamage(s, p.hit)}`
        : `<div class="caught" id="caught"><p><b>In range and in line:</b> ${esc(inRange(s)) || 'nobody'}</p></div>`;
  return `<h4>Reach, range and area</h4>${now}${a ? button('ability', '', 'Stop showing it') : ''}${groups
    .map(
      (g, i) =>
        `<details data-d="ab-${g}" ${s.ability?.group === g || (!s.ability && !i) ? 'open' : ''}><summary>${g}</summary><div class="abl">${list
          .filter((x) => x.group === g)
          .map((x) =>
            button(
              'ability',
              x.id,
              `<b>${esc(x.name)}</b><small>${esc(rangeText(x))}</small>`,
              s.ability?.id === x.id,
            ),
          )
          .join('')}</div></details>`,
    )
    .join(
      '',
    )}<p class="dim small">${GRID_RULE} Ranges are drawn the same way, and only where a line of sight is free. Cover isn’t worked out.</p>`;
}
const inRange = (s: Studio): string => {
  const r = s.range;
  const { map, token } = s;
  if (!r || !token) return '';
  const on = (t: (typeof map.tokens)[number], set: Set<number>) => {
    for (let y = Math.floor(t.y); y < t.y + t.size; y++)
      for (let x = Math.floor(t.x); x < t.x + t.size; x++) if (set.has(y * map.width + x)) return true;
    return false;
  };
  return s
    .named(map)
    .tokens.filter((t) => t.id !== token.id)
    .flatMap((t) => (on(t, r.near) ? [t.label] : r.long && on(t, r.long) ? [`${t.label} (long range)`] : []))
    .join(', ');
};

function tokenCard(s: Studio, p: Panel): string {
  const t = s.token!;
  const f = s.fighter(t.id);
  const base = s.creature(t.ref);
  // An encounter can change a monster's numbers.
  const c = base && f?.max ? { ...base, ac: f.ac, hp: f.max } : base;
  const speeds = s.speeds(t);
  const player = t.ref?.type === 'character';
  const saved = player ? s.characters.find((x) => x.id === t.ref!.id) : undefined;
  const face = saved
    ? `<span class="crest">${crest(saved.cls, saved.sp)}</span>`
    : `<span class="disc" style="background:${tokenColour(c ? t.ref : undefined)}">${esc(initials(t.label))}</span>`;
  const head = `<div class="who2">${face}<div><h3>${esc(saved ? saved.name || 'Unnamed' : t.label || 'Marker')}</h3>${c ? `<p class="dim">${esc(c.line)}</p>` : ''}</div></div>`;
  const links = saved
    ? `<div class="row links"><a class="btn" id="sheet-link" href="../characters/index.html?id=${esc(encodeURIComponent(saved.id))}">Open the sheet</a><a class="btn" href="../characters/index.html?new=1">New character</a></div>`
    : '';
  const missing =
    t.ref && !c
      ? `<p class="dim">${t.ref.id.startsWith('standin:') ? 'A stand-in character without a sheet, so there are no numbers to show.' : player ? 'This character is no longer saved here, so the token is a plain marker.' : 'No stat block was found for this monster.'}</p>`
      : '';
  const edit = saved
    ? ''
    : `<div class="row"><label>Name<input id="token-label" data-i="token-label" maxlength="80" value="${esc(t.label)}"></label></div>`;
  const hide =
    check('token-hidden', 'Hidden from the party', !!t.hidden, 'data-i="token-hidden"') +
    (t.ref?.type === 'monster' && !t.hidden && s.inView(t) === false
      ? '<p class="dim small" id="unseen">No character sees it now, so it is not on the party screen.</p>'
      : '') +
    (!s.map.kind && (s.map.fog?.dark || t.light) ? lightOf('token-light', 'Light it carries', t) : '');
  const size = `<label class="narrow">Squares wide<input id="token-size" data-i="token-size" type="number" min="0.5" max="10" step="0.5" value="${t.size}"></label>`;
  if (s.map.kind)
    return `${head}${missing}${c ? numbers(c) : ''}${links}${edit}${hide}<p class="dim small">For a fight, open a battle map: there this token shows its speed, reach and abilities.</p><div class="row end2">${size}${button('remove', '', 'Take off the map')}</div>`;
  let play = '';
  if (c) {
    const modes = (['walk', 'fly'] as const).filter((m) => c.speeds[m]);
    play = `<h4>Move this turn</h4><div class="chips">${button('mode', 'off', 'Hide', s.mode === 'off')}${modes
      .map((m) => button('mode', m, `${m === 'walk' ? 'Walk' : 'Fly'} ${speeds[m]} ft.`, s.mode === m))
      .join(
        '',
      )}</div><p class="dim small">Rubble, mud, snow, ice and shallow water cost double, and so does deep water without a swimming speed. Walls, railings, windows and shut doors stop it. It can pass its own side but not the other.</p>`;
  }
  const dark = c?.darkvision ?? 0;
  const look = s.inSight;
  const names = (l: { label: string }[]) => esc(l.map((x) => x.label || 'a token').join(', ')) || 'nobody';
  play += `<label>Line of sight<select id="look" data-i="look">${option('off', 'Not shown', s.look === 'off')}${option('line', 'Everything in line', s.look === 'line')}${dark ? option('dark', `Darkvision, ${dark} ft.`, s.look === 'dark') : ''}${option('torch', 'Torch, 40 ft.', s.look === 'torch')}</select></label>${
    look
      ? `<div class="caught" id="in-sight"><p><b>Seen:</b> ${names(look.yes)}</p><p><b>Not seen:</b> ${names(look.no)}</p></div><p class="dim small">Shaded squares can’t be seen. A square is seen when a line from the middle of the token’s square to its middle is free. Walls, shut doors, shutters and solid rock block it.</p>`
      : ''
  }`;
  return `${head}${missing}${f ? fightCard(s, f, p.hit) : ''}${c ? numbers(c) : ''}${links}${edit}${hide}${play}${abilityList(s, p, s.abilities(t.ref))}${
    c?.attacks.length
      ? `<details data-d="attacks"><summary>${c.type === 'character' ? 'Attacks' : 'Actions'}</summary><ul class="plain" id="attacks">${c.attacks.map((a) => `<li><b>${esc(a.name)}</b> ${esc(a.text)}</li>`).join('')}</ul></details>`
      : ''
  }<div class="row end2">${size}${button('remove', '', 'Take off the map')}</div>`;
}

const DOORS = [
  ['closed', 'Closed'],
  ['open', 'Open'],
  ['locked', 'Locked'],
  ['secret', 'Secret'],
] as const;
const WINDOWS = [
  ['window', 'Glass'],
  ['window-open', 'Open or broken'],
  ['window-shut', 'Shuttered'],
] as const;
const WINDOW_RULE =
  'A window lets everyone see through, and light too, but nobody gets in and spell areas stop at the glass. Open or broken, it is like an open door. Shutters block everything.';
/** The map that a label opens, and ways to make one. */
function opens(s: Studio, l: GameMap['labels'][number]): string {
  const others = s.maps
    .filter((m) => m.id !== s.map.id)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const to = others.find((m) => m.id === l.to);
  const make =
    s.kind === 'continent'
      ? button('make-map', 'town', 'Make a town') + button('make-map', 'dungeon', 'Make a dungeon')
      : s.kind === 'town'
        ? button('make-map', 'building', 'Make the inside') + button('make-map', 'dungeon', 'Make a dungeon')
        : '';
  if (!make && !others.length) return '';
  return `<h4>Opens another map</h4>${to ? `<div class="chips">${button('goto', to.id, `Open ${esc(to.name)}`, null, 'class="pri"')}</div>` : ''}${others.length ? `<label>Map<select id="label-to" data-i="label-to">${option('', 'None', !to)}${others.map((m) => option(m.id, m.name, m === to)).join('')}</select></label>` : ''}${to ? '' : `<div class="chips">${make}</div>`}<p class="dim small">Players never see that there is another map.</p>`;
}
export function picked(s: Studio, panel: Panel): string {
  const p = s.picked;
  if (!p || s.players) return '';
  let body = '';
  if (p.kind === 'token' && s.token) body = tokenCard(s, panel);
  else if (p.kind === 'label') {
    const l = s.map.labels[p.at];
    if (l)
      body = `${labelStory(panel.campaign, s, l.text)}<h3>Label</h3><label>Text<input id="label-text" data-i="label-text" maxlength="300" value="${esc(l.text)}"></label>${check('label-secret', 'Only the DM sees it', !!l.secret, 'data-i="label-secret"')}${s.map.kind ? check('label-big', 'Large, for the name of a region', !!l.big, 'data-i="label-big"') : ''}${opens(s, l)}<div class="row end2">${button('remove', '', 'Delete label')}</div>`;
  } else if (p.kind === 'path') {
    const x = s.map.paths?.[p.at];
    if (x)
      body = `<h3>${PATHS.find((k) => k.key === x.kind)!.name}</h3><p id="path-far"><b>${s.pathText(x)}</b></p><div class="chips">${PATHS.map((k) => button('path-now', k.key, k.name, x.kind === k.key)).join('')}</div><div class="row end2">${button('remove', '', 'Delete')}</div>`;
  } else if (p.kind === 'door') {
    const d = s.map.walls.find(
      (w) => w.door && w.x1 === p.line.x1 && w.y1 === p.line.y1 && w.x2 === p.line.x2 && w.y2 === p.line.y2,
    );
    if (d)
      body = `<h3>${isWindow(d.door) ? 'Window' : s.kind === 'town' ? 'Gate' : 'Door'}</h3><div class="chips">${(isWindow(d.door) ? WINDOWS : DOORS).map(([k, n]) => button('door-now', k, n, d.door === k)).join('')}</div>${isWindow(d.door) ? `<p class="dim small">${WINDOW_RULE}</p>` : ''}<div class="row end2">${button('remove', '', 'Turn into wall')}</div>`;
  } else if (p.kind === 'object') {
    const o = readSquare(s.map.terrain[p.at] ?? '');
    const kind = propOf(o.prop);
    body = `<h3>${esc(kind?.name ?? 'Object')}</h3><div class="row end2">${kind?.turns ? button('turn', '', 'Turn <kbd>X</kbd>') : ''}${button('remove', '', 'Remove')}</div>`;
  }
  return (
    body &&
    `<section id="picked" aria-label="Selected">${button('unpick', '', '×', null, 'class="x" aria-label="Close"')}${body}</section>`
  );
}

// ---- the tabs ----------------------------------------------------------------------------------------------

function draw(s: Studio, p: Panel): string {
  const { tool } = s;
  const about = aboutOf(s.kind);
  const grounds = `<div class="swatches">${(about?.grounds ?? TERRAIN)
    .map(
      (g) =>
        `<h4>${g.group}</h4><div class="sw">${g.list
          .map((t) =>
            button(
              'ground',
              t.key,
              `<canvas data-ground="${t.key}" width="88" height="56"></canvas><span>${t.name}</span>`,
              s.ground === t.key,
              t.note ? `title="${t.name}, ${t.note}"` : '',
            ),
          )
          .join('')}</div>`,
    )
    .join(
      '',
    )}<div class="sw">${button('ground', '', `<canvas data-ground="" width="88" height="56"></canvas><span>Blank paper</span>`, s.ground === '')}</div></div>`;
  const size = `<label>Brush, ${s.size} ${s.size === 1 ? 'square' : 'squares'} wide<input type="range" id="brush-size" data-i="brush-size" min="1" max="9" value="${s.size}"></label>`;
  const name = s.kind === 'town' && tool === 'door' ? 'Gate' : toolOf(tool).name;
  const title = `<h3>${name}</h3><p class="dim">${helpOf(toolOf(tool), s.kind)}</p>`;
  switch (tool) {
    case 'brush':
      return title + size + grounds;
    case 'path':
      return `${title}<div class="chips">${PATHS.map((k) => button('path', k.key, k.name, s.path === k.key)).join('')}</div><p class="dim">${PATHS.find((k) => k.key === s.path)!.help}</p>`;
    case 'box':
    case 'fill':
    case 'room':
      return title + grounds;
    case 'wall':
      return s.kind === 'battle'
        ? `${title}<div class="chips">${button('rail', 'wall', 'Wall', !s.rail)}${button('rail', 'rail', 'Railing', s.rail)}</div><p class="dim">A railing is for a balcony, a gallery or a bridge. Nobody walks through it, but everyone sees over it. Draw over a wall to turn it into a railing, or the other way round.</p>`
        : title;
    case 'door':
      return `${title}<div class="chips">${DOORS.map(([k, n]) => button('door', k, n, s.door === k)).join('')}</div><p class="dim">Players see a secret door as plain wall, and a locked door as a closed one.</p>`;
    case 'window':
      return `${title}<div class="chips">${WINDOWS.map(([k, n]) => button('glass', k, n, s.glass === k)).join('')}</div><p class="dim">${WINDOW_RULE} To break one during play, select it with <kbd>V</kbd>.</p>`;
    case 'object':
      return `${title}<div class="sw objects">${(about?.props ?? PROPS)
        .map((p) =>
          button(
            'object',
            p.key,
            `<canvas data-object="${p.key}" width="80" height="80"></canvas><span>${p.name}</span>`,
            s.object === p.key,
          ),
        )
        .join('')}</div>${propOf(s.object)?.turns ? button('turn', '', 'Turn it <kbd>X</kbd>') : ''}`;
    case 'area':
      return `${title}<div class="chips">${(
        [
          ['cone', 'Cone'],
          ['sphere', 'Circle'],
          ['cube', 'Cube'],
          ['line', 'Line'],
        ] as const
      )
        .map(([k, n]) => button('area-kind', k, n, s.areaKind === k))
        .join(
          '',
        )}</div>${s.area ? `<div class="caught" id="caught"><p><b>${esc(s.area.text)}</b></p><p>In it: ${esc(s.area.hit.map((t) => t.label || 'a token').join(', ')) || 'nobody'}</p></div>${s.players ? '' : areaDamage(s, p.hit)}` : ''}<p class="dim small">${GRID_RULE}</p>`;
    case 'fog':
      return title + (s.map.kind && s.map.fog ? size : '') + fogPanel(s);
    case 'token':
      return `${title}${button('tab', 'people', 'Choose who')}`;
    default:
      return `${title}<p class="dim">Ctrl+Z undoes and Ctrl+Shift+Z repeats. Every tool has a letter, shown on its button.</p>`;
  }
}

const LIGHTS = [
  [0, 'No light'],
  [10, 'Candle, 10 ft.'],
  [40, 'Torch or Light spell, 40 ft.'],
  [60, 'Hooded lantern, 60 ft.'],
  [120, 'Daylight spell, 120 ft.'],
] as const;
/** What a token carries. The feet are how far it reaches, half of that bright. */
const lightOf = (id: string, name: string, t: MapToken) =>
  `<label>${name}<select id="${id}" data-i="light" data-v="${esc(t.id)}">${LIGHTS.map(([n, text]) => option(String(n), text, n === (t.light ?? 0))).join('')}${LIGHTS.some(([n]) => n === (t.light ?? 0)) ? '' : option(String(t.light), `Light, ${t.light} ft.`, true)}</select></label>`;

function darkPart(s: Studio): string {
  const { fog } = s.map;
  const on = fog ? !!fog.dark : s.startDark;
  const tick = check('fog-dark', 'It is dark here', on, 'data-i="fog-dark"');
  if (!fog || !on)
    return `${tick}<p class="dim small">In the dark, characters need darkvision or a light to see.</p>`;
  const blind = s.party.filter((x) => !x.dark && !x.token.light);
  return `${tick}<h4>Who sees in the dark</h4>${
    s.party
      .map((x, i) =>
        lightOf(
          `light-${i}`,
          `${esc(x.token.label)}, ${x.dark ? `darkvision ${x.dark} ft.` : 'no darkvision'}`,
          x.token,
        ),
      )
      .join('') || '<p class="dim">No characters are on the map yet.</p>'
  }${blind.length ? `<p class="warn" id="blind">${esc(blind.map((x) => x.token.label).join(', '))} can only see what someone or something else lights.</p>` : ''}<p class="dim small">Fires on the map light 40 ft. To put a lantern on the floor or a torch in a monster’s hand, select its token.</p>`;
}

function fogPanel(s: Studio): string {
  const { fog } = s.map;
  if (!fog)
    return `<p>With fog of war, the party sees only what it has discovered. You keep seeing the whole map, with the covered part shaded.</p>${s.map.kind ? '' : darkPart(s)}${button('fog', 'on', 'Turn the fog on', null, 'class="pri"')}<p class="dim small">Everything is covered at first, except what the characters on the map see.</p>`;
  return `<div class="chips">${button('fog-do', 'uncover', 'Uncover', !s.covering)}${button('fog-do', 'cover', 'Cover', s.covering)}</div><label>Characters uncover, as they move<select id="fog-sight" data-i="fog-sight">${s.kind === 'continent' ? '' : option('line', 'All they have in line of sight', fog.sight === 'line')}${[
    ...new Set([
      ...(s.kind === 'continent' ? [1, 2, 4, 6].map((n) => n * s.map.feetPerSquare) : [30, 60, 120]),
      ...(typeof fog.sight === 'number' ? [fog.sight] : []),
    ]),
  ]
    .sort((a, b) => a - b)
    .map((n) => option(String(n), `What is within ${lengthText(n)}`, fog.sight === n))
    .join(
      '',
    )}${option('hand', 'Nothing: I do it by hand', fog.sight === 'hand')}</select></label><p class="dim small">${s.kind === 'continent' ? '' : s.kind === 'town' ? 'Walls, shut gates and buildings block their sight. ' : 'Walls, shut doors, shutters and solid rock block their sight. '}Undo takes back a move together with what it uncovered.</p>${fog.sight === 'line' && !s.map.kind ? darkPart(s) : ''}${fog.sight === 'hand' ? '' : '<p class="dim small">Places they have left are shaded, and the party screen leaves out monsters that none of them sees now.</p>'}<div class="chips">${button('fog', 'all', 'Uncover everything')}${button('fog', 'on', 'Cover everything')}${button('fog', 'off', 'Turn the fog off')}</div><p class="dim small">“Cover everything” leaves what the characters see now.</p>`;
}

function people(s: Studio, p: Panel): string {
  const rows = s.characters.map((c) => {
    const x = s.creature({ type: 'character', id: c.id });
    const on = s.tokenOf(c.id);
    const name = esc(c.name || 'Unnamed');
    const held = s.hand?.type === 'character' && s.hand.id === c.id;
    return `<li class="person" draggable="true" data-drag="${esc(c.id)}"><span class="crest">${crest(c.cls, c.sp)}</span><div><b>${name}</b><small>${esc(x?.line ?? '')}</small>${x ? `<small class="dim">AC ${x.ac} · HP ${x.hp} · ${esc(speedText({ walk: x.speeds.walk ?? 0 }))} · passive Perception ${x.passive}</small>` : ''}<div class="mini">${button('hold', c.id, on ? 'Move' : 'Place', held, `aria-label="${on ? 'Move' : 'Place'} ${name}"`)}${on ? button('find', c.id, 'Show', null, `aria-label="Show ${name} on the map"`) : ''}<a href="../characters/index.html?id=${esc(encodeURIComponent(c.id))}" aria-label="Sheet of ${name}">Sheet</a></div></div></li>`;
  });
  const waiting = s.characters.filter((c) => !s.tokenOf(c.id)).length;
  const words = p.search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = s.monsters.filter((m) => {
    const text = `${m.name} ${m.type} ${m.size} cr${m.cr}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const held = s.hand;
  const whole = s.map.kind
    ? `<h3>The party</h3><p class="dim">One token for everyone, to follow the journey.</p><div class="chips">${button('whole-party', '', s.map.tokens.some((t) => t.party) ? 'Move the party' : 'Place the party', held?.type === 'party')}</div>`
    : '';
  return `${whole}<h3>Characters</h3>${
    rows.length
      ? `<p class="dim">Press Place and then a square, or drag a row onto the map.</p><ul class="people">${rows.join('')}</ul>${waiting ? button('party', '', waiting === s.characters.length ? 'Place everyone' : `Place the other ${waiting}`, null, 'class="pri"') : '<p class="dim">Everyone is on the map.</p>'}`
      : '<p>You have no saved characters yet.</p>'
  }<a class="btn" href="../characters/index.html?new=1">New character</a>
<h3>Monsters</h3>${
    p.loading
      ? '<p class="dim">Loading…</p>'
      : `<label>Search ${s.monsters.length} monsters<input type="search" id="monster-search" data-i="monster-search" value="${esc(p.search)}" placeholder="Name, type or size"></label><div class="chips mons">${found
          .slice(0, words.length ? 40 : 8)
          .map((m) =>
            button(
              'monster',
              m.id,
              `${esc(m.name)}<small>${esc(m.size)} ${esc(m.type)}</small>`,
              held?.type === 'monster' && held.id === m.id,
            ),
          )
          .join('')}</div>${found.length ? '' : '<p class="dim">Nothing matches that search.</p>'}`
  }
<h3>Marker</h3><p class="dim">For anything else, such as a trap or a boat.</p><div class="row"><label>Name<input id="marker-text" data-i="marker-text" maxlength="80" value="${esc(s.markerText)}"></label>${button('marker', '', 'Place', held?.type === 'marker')}</div>`;
}

function encounterTab(s: Studio, p: Panel): string {
  if (s.fight) return fightTab(s, s.fight, p.sure);
  const list = s.encounters;
  const e = list.find((x) => x.id === p.encounter) ?? list.find((x) => x.mapId === s.map.id) ?? list[0];
  if (!e)
    return (
      '<h3>Encounter</h3><p>You have no saved encounters yet. Build one with the encounter tool, then place it here.</p>' +
      startFight(s, p.loading)
    );
  const name = (id: string) => s.person(id)?.name || 'A character that is not saved here';
  const linked = list.filter((x) => x.mapId === s.map.id);
  const monster = (m: Encounter['monsters'][number]) =>
    `${m.count} × ${m.changes?.name ?? m.monster?.name ?? s.findMonster(m.id)?.name ?? (p.loading ? '…' : 'unknown monster')}${m.round && m.round > 1 ? `, from round ${m.round}` : ''}`;
  return `<h3>Encounter</h3><label>Saved encounter<select id="encounter" data-i="encounter">${list.map((x) => option(x.id, x.name, x === e)).join('')}</select></label>
<h4>Party</h4><p>${esc(e.party.map(name).join(', ')) || 'Nobody yet.'}</p><h4>Monsters</h4><p>${esc(e.monsters.map(monster).join(', ')) || 'None yet.'}</p>
${button('place-encounter', e.id, 'Place it on this map', null, 'class="pri"')}<p class="dim">${e.party.length ? 'The party starts at stairs up, if there are any, and the monsters about 60 ft. away. This replaces the characters and monsters on the map' : 'The monsters start about 60 ft. from the characters, who stay where they are. This replaces other monsters on the map'} and links the encounter to it. Markers stay.</p>
${startFight(s, p.loading)}
<h4>Linked to this map</h4>${linked.length ? `<ul class="plain" id="linked">${linked.map((x) => `<li>${esc(x.name)} ${button('unlink', x.id, 'Unlink', null, `aria-label="Unlink ${esc(x.name)}"`)}</li>`).join('')}</ul>` : '<p class="dim">Nothing yet.</p>'}`;
}

function mapTab(s: Studio, p: Panel): string {
  const { map } = s;
  const size = p.size ?? { w: map.width, h: map.height, from: 'end' as const };
  const cut = p.size && lost(map, size.w, size.h, ...shift(map, size));
  return `<h3>Size</h3><div class="row"><label>Squares across<input type="number" id="size-w" data-i="size" min="1" max="200" value="${size.w}"></label><label>Squares down<input type="number" id="size-h" data-i="size" min="1" max="200" value="${size.h}"></label></div><label>Add or take away<select id="size-from" data-i="size">${option('end', 'at the right and bottom', size.from === 'end')}${option('start', 'at the left and top', size.from === 'start')}${option('middle', 'evenly on all sides', size.from === 'middle')}</select></label>${cut?.length ? `<p class="warn" id="cut">This cuts off ${esc(cut.join(', '))}. Undo brings it back.</p>` : ''}${button('resize', '', cut?.length ? 'Cut it off' : 'Change the size', null, p.size && (size.w !== map.width || size.h !== map.height) ? '' : 'disabled')}
${
  s.kind === 'continent'
    ? `<label>Miles for each square<input type="number" id="miles" data-i="miles" min="1" max="1000" value="${Math.round(map.feetPerSquare / MILE)}"></label><p class="dim" id="across">The map is ${lengthText(map.width * map.feetPerSquare)} across: ${farText(
        map.width * map.feetPerSquare,
      )
        .split(', ')
        .pop()}.</p>`
    : `<label>Feet for each square<input type="number" id="feet" data-i="feet" min="1" max="1000" value="${map.feetPerSquare}"></label><p class="dim">The map is ${map.width * map.feetPerSquare} × ${map.height * map.feetPerSquare} ft.</p>`
}
${check('grid', 'Show the grid', s.grid, 'data-i="grid"')}
<h3>This map</h3><div class="chips">${button('duplicate', '', 'Duplicate')}${button('file', '', 'Save as a file')}${button('delete', '', p.sure ? 'Really delete?' : 'Delete')}</div>`;
}
/** How far everything moves when squares are added on some side. */
export function shift(map: GameMap, size: NonNullable<Panel['size']>): [number, number] {
  const [dx, dy] = [size.w - map.width, size.h - map.height];
  return size.from === 'end'
    ? [0, 0]
    : size.from === 'start'
      ? [dx, dy]
      : [Math.trunc(dx / 2), Math.trunc(dy / 2)];
}

function exportTab(s: Studio, p: Panel): string {
  const { map } = s;
  const fit = !!map.kind && p.fit;
  const l = layout(map.width, map.height, p.paper, p.turn, fit);
  const n = l.sheets.length;
  const first = l.sheets[0]!;
  const wait = p.busy ? 'disabled' : '';
  return `<h3>What to show</h3><div class="chips">${button('export-view', 'dm', 'Everything, for the DM', !p.exportPlayers)}${button('export-view', 'players', 'The players’ view', p.exportPlayers)}</div>${check('monsters', 'Show monsters and markers to players', s.showMonsters, 'data-i="monsters"')}${check('grid', 'Show the grid', s.grid, 'data-i="grid"')}
<h3>Picture</h3><label>Pixels for each square<select id="png-size" data-i="png-size">${SIZES.map((x) => `<option value="${x}"${x === p.png ? ' selected' : ''}${tooLarge(map, x) ? ' disabled' : ''}>${x} (${map.width * x} × ${map.height * x})</option>`).join('')}</select></label>${button('png', '', 'Save PNG', null, `class="pri" ${wait}`)}
${map.kind ? `<h3>Print</h3><label>Size<select id="fit" data-i="fit">${option('one', 'The whole map on one sheet', p.fit)}${option('inch', '1 inch for each square', !p.fit)}</select></label>` : '<h3>Print to scale</h3><p>1 inch for each square.</p>'}<div class="row"><label>Paper<select id="paper" data-i="paper">${Object.entries(
    PAPER,
  )
    .map(([k, x]) => option(k, x.name, k === p.paper))
    .join(
      '',
    )}</select></label><label>Turned<select id="turn" data-i="turn">${option('auto', 'whichever needs less paper', p.turn === 'auto')}${option('portrait', 'upright', p.turn === 'portrait')}${option('landscape', 'sideways', p.turn === 'landscape')}</select></label></div>
<p id="sheets"${fit ? ' hidden' : ''}><b>${n} ${n === 1 ? 'sheet' : 'sheets'}</b>${n > 1 ? `, ${l.cols} across and ${l.rows} down` : ''}, up to ${first.w} × ${first.h} squares on each.</p><canvas id="sheet-view" width="600" height="10" role="img" aria-label="How the sheets cover the map"></canvas>
${n > MOST_SHEETS ? `<p class="warn">That is more than ${MOST_SHEETS} sheets. Choose larger paper, or make a smaller copy of the map.</p>` : ''}${button('print', '', inArtifact ? 'Save a page to print' : 'Print', null, `class="pri" ${wait || (n > MOST_SHEETS ? 'disabled' : '')}`)}<p class="dim">${inArtifact ? 'Open the saved file in your browser, and it prints. ' : ''}${fit ? '' : `In the print window choose “Actual size” or 100%, not “Fit to page”. Cut along the edge of the squares: ${MARGIN} in. is left free around them.`}</p><p role="status" id="busy">${esc(p.busy)}</p>`;
}

const TABS: [Tab, string][] = [
  ['story', 'Story'],
  ['draw', 'Draw'],
  ['people', 'Characters'],
  ['encounter', 'Encounter'],
  ['map', 'Map'],
  ['export', 'Export'],
];
export function side(s: Studio, p: Panel): string {
  if (s.players)
    return `<div id="panel"><h3>Players’ view</h3><p>Secret doors look like wall and secret labels are hidden. Rooms that can only be reached through a secret door are left out, going by where the characters stand, and so is everything under the fog of war. When players find a door, change it to an ordinary one. Nothing can be changed here, so this view is safe to share.</p>${check('monsters', 'Show monsters and markers to players', s.showMonsters, 'data-i="monsters"')}${check('grid', 'Show the grid', s.grid, 'data-i="grid"')}<div class="chips">${button('png', '', 'Save PNG', null, p.busy ? 'disabled' : '')}</div><p role="status" id="busy">${esc(p.busy)}</p>${s.tool === 'area' ? draw(s, p) : ''}</div>`;
  const now = p.tab === 'story' && !p.campaign ? 'draw' : p.tab;
  const body = {
    story: () => storyTab(p.campaign!, s),
    draw,
    people,
    encounter: encounterTab,
    map: mapTab,
    export: exportTab,
  }[now](s, p);
  return `${picked(s, p)}<div role="tablist" id="tabs" aria-label="Settings">${TABS.filter(
    ([k]) => (k !== 'encounter' || !s.map.kind) && (k !== 'story' || p.campaign),
  )
    .map(([k, name]) => {
      const n = k === 'encounter' && s.fight ? 'Fight' : name;
      return `<button type="button" role="tab" id="tab-${k}" data-a="tab" data-v="${k}" aria-selected="${k === now}" aria-controls="panel" tabindex="${k === now ? 0 : -1}">${n}</button>`;
    })
    .join('')}</div><div id="panel" role="tabpanel" aria-labelledby="tab-${now}">${body}</div>`;
}

// ---- the first page ----------------------------------------------------------------------------------------

export const GROUNDS = (now: string, blank: string): string =>
  option('', blank, now === '') +
  TERRAIN.flatMap((g) => g.list)
    .filter((t) => !['pit', 'lava', 'deep'].includes(t.key))
    .map((t) => option(t.key, terrainName(t.key), now === t.key))
    .join('');
const KINDS: [MapKind, string, string][] = [
  ['battle', 'Battle map', 'Rooms, caves and clearings for a fight, with a square for each step.'],
  ...(['town', 'continent'] as const).map((k): [MapKind, string, string] => {
    const a = aboutOf(k)!;
    return [k, a.name, a.text];
  }),
];
/** The boxes to choose what kind of map to make. */
export const kindChoice = (now: MapKind): string =>
  KINDS.map(([k, name, text]) => button('kind', k, `<b>${name}</b><small>${text}</small>`, k === now)).join(
    '',
  );
export function start(maps: GameMap[], seed: string, now: MapKind = 'battle'): string {
  const cards = maps
    .map(
      (m) =>
        `<a class="card" href="?id=${esc(encodeURIComponent(m.id))}" data-a="open" data-v="${esc(m.id)}"><canvas data-thumb="${esc(m.id)}" width="320" height="200"></canvas><b>${esc(m.name)}</b><small>${sizeLine(m)}</small></a>`,
    )
    .join('');
  const size = (id: string, name: string, value: number, min = 1, max = 200) =>
    `<label>${name}<input type="number" id="${id}" name="${id}" min="${min}" max="${max}" value="${value}" required></label>`;
  const name = (id: string, hint: string) =>
    `<label>Name<input name="name" id="${id}" maxlength="120" placeholder="${hint}"></label>`;
  const choose = (id: string, title: string, list: [string, string][], on: string) =>
    `<label>${title}<select id="${id}">${list.map(([k, n]) => option(k, n, k === on)).join('')}</select></label>`;
  const seeds = (id: string, what: string) =>
    `<div class="row"><label>Seed<input id="${id}" maxlength="60" value="${esc(seed)}"></label><button type="button" data-a="seed" data-v="${id}">Another</button></div><p class="dim">The same seed and settings give the same ${what}.</p>`;
  const part = (k: MapKind, body: string) =>
    `<div class="two" data-kind="${k}"${k === now ? '' : ' hidden'}>${body}</div>`;
  const town = aboutOf('town')!;
  const land = aboutOf('continent')!;
  const covers = (k: 'town' | 'continent', on: string) =>
    aboutOf(k)!
      .grounds.flatMap((g) => g.list)
      .filter((t) => !ROOFS.includes(t))
      .map((t) => option(t.key, t.name, t.key === on))
      .join('') + option('', 'Blank paper', false);
  return `<h1>Maps</h1><p>Draw battle maps, towns and whole continents, put your characters and monsters on them, and show them to the party or print them.</p>
${maps.length ? `<h2>Your maps</h2><div class="maps">${cards}</div>` : ''}
<h2>New map</h2><div class="kinds" id="kinds" role="group" aria-label="What kind of map">${kindChoice(now)}</div>
${part(
  'battle',
  `<form id="new-map" class="grp"><h3>New map</h3>${name('new-name', 'Unnamed map')}<div class="row">${size('new-w', 'Squares across', 30)}${size('new-h', 'Squares down', 20)}<label>Feet for each square<input type="number" name="feet" id="new-feet" min="1" max="1000" value="5" required></label></div><label>Covered with<select name="ground" id="new-ground">${GROUNDS('', 'Blank paper')}</select></label><button class="pri">Make the map</button></form>
<form id="new-dungeon" class="grp"><h3>Random dungeon</h3><p>Rooms, corridors and doors to start from. Every room can be reached.</p><div class="row">${size('dun-w', 'Squares across', 40, 15)}${size('dun-h', 'Squares down', 30, 15)}<label>Rooms<select id="dun-rooms">${option('few', 'Few', false)}${option('some', 'Some', true)}${option('many', 'Many', false)}</select></label></div><div class="row"><label>Floor<select id="dun-floor">${['stone', 'cobble', 'wood', 'dirt', 'sand'].map((k) => option(k, terrainName(k), k === 'stone')).join('')}</select></label><label>Around the rooms<select id="dun-around">${option('rock', 'Solid rock', true)}${option('', 'Blank paper, saves ink', false)}</select></label></div>${check('dun-secrets', 'Some secret doors', true)}${check('dun-furnish', 'Pillars, pools and chests', true)}${seeds('dun-seed', 'dungeon')}<button class="pri">Make the dungeon</button></form>`,
)}
${part(
  'town',
  `<form id="new-town" class="grp"><h3>Empty town map</h3>${name('town-name', 'Unnamed town')}<div class="row">${size('town-w', 'Squares across', town.size[0])}${size('town-h', 'Squares down', town.size[1])}${size('town-feet', 'Feet for each square', town.feet, 1, 1000)}</div><label>Covered with<select id="town-ground">${covers('town', town.ground)}</select></label><button class="pri">Make the town map</button></form>
<form id="random-town" class="grp"><h3>Random town</h3><p>Streets, houses, a market, a temple and named places to start from.</p>${name('rt-name', 'A made-up name')}<div class="row">${choose(
    'rt-size',
    'Size',
    [
      ['village', 'Village'],
      ['town', 'Town'],
      ['city', 'City'],
    ],
    'town',
  )}${choose(
    'rt-water',
    'Water',
    [
      ['none', 'None'],
      ['river', 'A river'],
      ['harbour', 'A harbour'],
    ],
    'river',
  )}</div>${check('rt-walls', 'A wall with gates', true)}${seeds('rt-seed', 'town')}<button class="pri">Make the town</button></form>`,
)}
${part(
  'continent',
  `<form id="new-land" class="grp"><h3>Empty continent map</h3>${name('land-name', 'Unnamed land')}<div class="row">${size('land-w', 'Squares across', land.size[0])}${size('land-h', 'Squares down', land.size[1])}${size('land-miles', 'Miles for each square', land.feet / MILE, 1, 1000)}</div><label>Covered with<select id="land-ground">${covers('continent', land.ground)}</select></label><button class="pri">Make the continent map</button></form>
<form id="random-land" class="grp"><h3>Random continent</h3><p>Coasts, mountains, rivers that reach the sea, and cities with roads between them, all with names.</p>${name('rl-name', 'A made-up name')}<div class="row">${size('rl-w', 'Squares across', land.size[0], 20)}${size('rl-h', 'Squares down', land.size[1], 15)}${size('rl-miles', 'Miles for each square', land.feet / MILE, 1, 1000)}</div><div class="row">${choose(
    'rl-shape',
    'Land',
    [
      ['continent', 'One continent'],
      ['islands', 'Islands'],
      ['inland', 'Inland, hardly any sea'],
    ],
    'continent',
  )}${choose(
    'rl-climate',
    'Climate',
    [
      ['mild', 'Mild'],
      ['cold', 'Cold'],
      ['hot', 'Hot'],
    ],
    'mild',
  )}${choose(
    'rl-settled',
    'Towns',
    [
      ['few', 'Few'],
      ['some', 'Some'],
      ['many', 'Many'],
    ],
    'some',
  )}</div>${seeds('rl-seed', 'continent')}<button class="pri">Make the continent</button></form>`,
)}
<section class="grp"><h3>From a file</h3><label>Open a map file or a backup<input type="file" id="load" accept=".json,application/json"></label><p id="msg" role="status"></p></section>`;
}
