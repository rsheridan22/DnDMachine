// The Homebrew page: your own subclasses, feats and spells, saved as you type, with what they change on a character.
import { srdSpells } from '@dnd/content';
import {
  ABILITIES,
  DAMAGE_TYPES,
  nameTaken,
  readHomebrew,
  SCHOOLS,
  spellLine,
  type Character,
  type Homebrew,
} from '@dnd/core';
import { ABN, CL } from '@dnd/core/engine';
// Keeps the campaign in the menu's links.
import '../shared/campaign.ts';
import { download } from '../shared/download.ts';
import { beforeLeaving, library, savedText } from '../shared/host.ts';
import { esc } from '../shared/html.ts';
import { QUICK_WEAPONS } from '../items/bases.ts';
import { effectRow, says, suggestions } from '../items/effect-form.ts';
import { FEATURE_CHOICES, newRow, setField, type Row } from '../items/effect-rows.ts';
import { newerBrew, updateBrew } from './carry.ts';
import { FEATURE, fromDraft, newFeature, POOLS, toDraft, type Draft, type FeatureDraft } from './draft.ts';
import { canTry, example, tryOn } from './try.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Type = Homebrew['type'];
type Option = [value: string, label: string];
const abilities = ABN as unknown as Record<string, string>;
const classes = Object.entries(CL as unknown as Record<string, { n: string; cast?: string; sub?: string }>);
const className = (k: string) => classes.find(([x]) => x === k)?.[1].n ?? k;
const TYPES: [Type, string, string, string][] = [
  ['subclass', 'Subclasses', 'New subclass', 'Features by level, for one class'],
  ['feat', 'Feats', 'New feat', 'Origin, general, fighting style or boon'],
  ['spell', 'Spells', 'New spell', 'For the spell lists you choose'],
];
const FEATS: Option[] = [
  ['g', 'General feat, from level 4'],
  ['o', 'Origin feat'],
  ['f', 'Fighting style'],
  ['b', 'Epic boon, from level 19'],
];
const ABILITY: Option[] = ABILITIES.map((a) => [a, abilities[a]!]);

// ---- what the page is showing
let own: Homebrew[] = [];
let party: Character[] = [];
let draft: Draft | null = null;
let who = '';
let sure = '';
const open: Record<string, boolean> = {};
const isOpen = (id: string) => !!open[id];

let timer: ReturnType<typeof setTimeout>;
function toast(html: string): void {
  const e = $('roll');
  e.innerHTML = html;
  e.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (e.hidden = true), 8000);
}
const BLOCKED = 'Not saved: this browser is blocking storage. Download it as a file instead.';
async function load(): Promise<void> {
  try {
    own = (await library.list('homebrew')).sort((a, b) => a.name.localeCompare(b.name));
    party = (await library.list('characters')).sort((a, b) => b.t - a.t);
  } catch {
    toast('This browser is blocking storage, so nothing can be saved.');
  }
}

// ---- saving, a moment after each change
let waiting: ReturnType<typeof setTimeout> | undefined;
let note = '';
const setNote = (t: string) => {
  note = t;
  if ($('state')) $('state').textContent = t;
};
async function store(): Promise<void> {
  if (!waiting || !draft) return;
  clearTimeout(waiting);
  waiting = undefined;
  // Nothing is kept until it has a name.
  if (!draft.name.trim()) return setNote('Give it a name to save it.');
  const b = fromDraft(draft);
  own = [...own.filter((x) => x.id !== b.id), b].sort((a, z) => a.name.localeCompare(z.name));
  try {
    await library.save('homebrew', b);
    // A reload should open this one, not another new one.
    if (new URLSearchParams(location.search).has('new'))
      history.replaceState(null, '', `${location.pathname}?id=${b.id}`);
    if (!waiting) setNote(savedText());
  } catch {
    setNote(BLOCKED);
  }
}
function changed(): void {
  setNote('Saving…');
  clearTimeout(waiting);
  waiting = setTimeout(() => void store(), 400);
}
beforeLeaving(store);
addEventListener('pagehide', () => void store());

// ---- the list
const line = (b: Homebrew): string =>
  b.type === 'subclass'
    ? `${className(b.cls)}, ${b.features.length} feature${b.features.length === 1 ? '' : 's'}`
    : b.type === 'feat'
      ? FEATS.find(([k]) => k === b.category)![1]
      : `${b.level ? `Level ${b.level}` : 'Cantrip'}, ${b.school}`;
function listPage(): string {
  return `<div class="top">${TYPES.map(([t, , make, help]) => `<button class="pri" data-a="new" data-v="${t}">${make}<small>${help}</small></button>`).join('')}<label class="filebtn">Add from a file<input type="file" id="load" accept=".json,application/json"></label></div>
  <p>What you make here can be chosen in the character builder, and changes the sheet by itself.</p>${TYPES.map(
    ([t, title]) => {
      const mine = own.filter((b) => b.type === t);
      return `<section class="grp"><h3>${title} <span class="cnt">${mine.length}</span></h3>${
        mine.length
          ? `<div class="own">${mine
              .map((b) => {
                const label = (what: string) => `aria-label="${what} ${esc(b.name)}"`;
                return `<article class="mi"><p><b>${esc(b.name)}</b> <small class="dim">${esc(line(b))}</small></p><div class="mic"><button data-a="edit" data-v="${b.id}" ${label('Change')}>Change</button><button data-a="copy" data-v="${b.id}" ${label('Copy')}>Copy</button><button data-a="file" data-v="${b.id}" ${label('Download')}>Download</button><button data-a="del" data-v="${b.id}" ${label(sure === b.id ? 'Really delete' : 'Delete')}>${sure === b.id ? 'Really delete?' : 'Delete'}</button></div></article>`;
              })
              .join('')}</div>`
          : '<p class="dim">Nothing here yet.</p>'
      }</section>`;
    },
  ).join('')}`;
}

// ---- the form. `data-p` is the place in the draft; `data-r` draws the form again, because it shows other fields.
const options = (l: Option[], now: unknown) =>
  (l.some(([v]) => v === String(now)) || !now ? l : [...l, [String(now), String(now)] as Option])
    .map(([v, t]) => `<option value="${esc(v)}" ${v === String(now) ? 'selected' : ''}>${esc(t)}</option>`)
    .join('');
const at = (p: string) => `id="p-${p}" data-p="${p}"`;
const select = (p: string, label: string, l: Option[], now: unknown, again = false) =>
  `<label>${label}<select ${at(p)} ${again ? 'data-r' : ''}>${options(l, now)}</select></label>`;
const input = (p: string, label: string, now: unknown, max = 80, extra = '') =>
  `<label>${label}<input ${at(p)} maxlength="${max}" value="${esc(now)}" autocomplete="off" ${extra}></label>`;
const area = (p: string, label: string, now: string, rows = 4, max = 20000) =>
  `<label class="gap">${label}<textarea ${at(p)} rows="${rows}" maxlength="${max}">${esc(now)}</textarea></label>`;
const LEVELS = (from: number): Option[] =>
  Array.from({ length: 21 - from }, (_, i) => [String(i + from), `Level ${i + from}`]);
const checks = (list: string, legend: string, l: Option[], on: string[]) =>
  `<fieldset class="checks"><legend>${legend}</legend><div>${l.map(([v, t]) => `<label class="tick"><input type="checkbox" id="c-${list}-${v}" data-set="${list}" value="${v}" ${on.includes(v) ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div></fieldset>`;

const groups = [...new Set(FEATURE_CHOICES.map((x) => x.group))];
function featureForm(f: FeatureDraft, i: number, d: Draft): string {
  const p = (k: string) => `features.${i}.${k}`;
  const sub = d.type === 'subclass';
  const pools = sub ? (POOLS[d.cls] ?? []) : [...new Set(Object.values(POOLS).flat())];
  return `<details class="feat" data-d="f${f.key}" ${isOpen(`f${f.key}`) ? 'open' : ''}><summary id="h${f.key}">${featureTitle(f, d)}</summary>
  <div class="row">${sub ? select(p('level'), 'From', LEVELS(3), f.level) : ''}${input(p('name'), 'Name', f.name)}</div>
  ${area(p('text'), 'What it does, in words', f.text, 3, 8000)}
  <div class="row gap">${select(
    p('slot'),
    'Show under “Your turn”',
    [
      ['', 'No, only under Features'],
      ['act', 'As an action'],
      ['bonus', 'As a bonus action'],
      ['react', 'As a reaction'],
      ['hit', 'When they hit'],
      ['free', 'Costs no action'],
    ],
    f.slot ?? '',
  )}${select(
    p('limit'),
    'How often',
    [
      ['', 'No limit to count'],
      ['uses', 'A number of uses'],
      ...(pools.length ? [['cost', 'Spends something they have'] as Option] : []),
    ],
    f.limit,
    true,
  )}</div>
  ${
    f.limit === 'uses'
      ? `<div class="row">${select(p('n'), 'Uses', [...[1, 2, 3, 4, 5, 6].map((n): Option => [String(n), String(n)]), ['pb', 'Proficiency bonus'], ['level', 'One for each level'], ...ABILITY.map(([a, n]): Option => [a, `${n} modifier (at least 1)`])], f.n)}${select(
          p('back'),
          'They come back after',
          [
            ['long', 'A long rest'],
            ['short', 'A short or long rest'],
          ],
          f.back,
        )}</div>`
      : f.limit === 'cost'
        ? `<div class="row">${select(
            p('of'),
            'What it spends',
            pools.map((x) => [x, x]),
            f.of,
          )}${input(p('k'), 'How many', f.k, 2, 'type="number" min="1" max="20" inputmode="numeric"')}</div>`
        : ''
  }
  <h4>What it changes on the sheet</h4>${f.rows.length ? '' : '<p class="dim">Nothing yet. Leave it so if the words say it all.</p>'}
  ${f.rows.map((r) => effectRow(r, FEATURE, f.rows, isOpen)).join('')}
  <details class="add" data-d="a${f.key}" ${isOpen(`a${f.key}`) ? 'open' : ''}><summary id="a${f.key}">Add a change</summary>${groups
    .map(
      (g) =>
        `<h4>${esc(g)}</h4><div class="chips">${FEATURE_CHOICES.filter((x) => x.group === g)
          .map(
            (x) =>
              `<button type="button" data-a="add" data-v="${x.id}" data-f="${i}">${esc(x.label)}<small>${esc(x.help)}</small></button>`,
          )
          .join('')}</div>`,
    )
    .join('')}</details>
  <div class="acts"><button type="button" data-a="unfeature" data-v="${i}">Remove this ${sub ? 'feature' : 'part'}</button></div></details>`;
}
const featureTitle = (f: FeatureDraft, d: Draft) =>
  `${d.type === 'subclass' ? `Level ${f.level}: ` : ''}${esc(f.name || (d.type === 'feat' && d.features.length === 1 ? 'What it does' : 'New feature'))}`;

function subclassForm(d: Draft & { type: 'subclass' }): string {
  const caster = !!classes.find(([k]) => k === d.cls)?.[1].cast;
  return `<section class="grp"><h3>Features <span class="cnt">${d.features.length || ''}</span></h3>${d.features.map((f, i) => featureForm(f, i, d)).join('')}
  <p class="gap"><button type="button" class="pri" data-a="feature" id="feature">Add a feature</button></p></section>
  <section class="grp"><h3>Spells they always have ready</h3>${d.spells
    .map(
      (s, i) =>
        `<div class="ready">${select(`spells.${i}.level`, 'From', LEVELS(3), s.level)}${input(`spells.${i}.spell`, 'Spell', s.spell, 80, 'list="spell-list"')}<button type="button" data-a="unspell" data-v="${i}" aria-label="Remove ${esc(s.spell || 'this spell')}">Remove</button></div>`,
    )
    .join(
      '',
    )}<button type="button" data-a="spell" id="spell">Add a spell</button>${d.spells.length && !caster ? `<div class="row">${select('cast', 'They cast with', [['', 'Choose'], ...ABILITY], d.cast ?? '')}</div><p class="dim">This class has no spell slots, and the sheet does not add any.</p>` : ''}</section>`;
}
const featForm = (d: Draft & { type: 'feat' }) =>
  `${/[gb]/.test(d.category) ? checks('abilities', 'Raises one of these by 1 (tick what they can choose from)', ABILITY, d.abilities) : ''}
  <section class="grp"><h3>What it gives</h3>${d.features.map((f, i) => featureForm(f, i, d)).join('')}<p class="gap"><button type="button" data-a="feature" id="feature">Add another part</button></p>${
    d.features.some((f) => f.rows.some((r) => r.e.kind === 'spell'))
      ? `<div class="row">${select('cast', 'They cast its spells with', [['', 'Their best casting ability'], ...ABILITY], d.cast ?? '')}</div>`
      : ''
  }</section>`;
function spellForm(d: Draft & { type: 'spell' }): string {
  const same = (l: string[]): Option[] => l.map((x) => [x, x]);
  const [dice = '', type = ''] = d.damage.split(' ');
  return `<div class="row">${select('level', 'Level', [['0', 'Cantrip'], ...LEVELS(1).slice(0, 9)], d.level)}${select('school', 'School', same(SCHOOLS), d.school)}${select('time', 'Casting time', same(['Action', 'Bonus Action', 'Reaction', '1 minute', '10 minutes', '1 hour', '8 hours']), d.time)}</div>
  <div class="row">${input('range', 'Range', d.range, 60, 'list="ranges"')}${input('duration', 'Duration', d.duration, 60, 'list="durations"')}${select(
    'components',
    'Components',
    [
      ['V', 'V'],
      ['S', 'S'],
      ['M', 'M'],
      ['VS', 'V, S'],
      ['VM', 'V, M'],
      ['SM', 'S, M'],
      ['VSM', 'V, S, M'],
    ],
    d.components,
    true,
  )}</div>
  ${d.components.includes('M') ? input('materials', 'Materials', d.materials, 300) : ''}
  <label class="tick"><input type="checkbox" ${at('concentration')} ${d.concentration ? 'checked' : ''}>Needs concentration</label><label class="tick"><input type="checkbox" ${at('ritual')} ${d.ritual ? 'checked' : ''}>Can be cast as a ritual</label>
  <div class="row">${input('dice', 'Damage dice', dice, 8, 'placeholder="8d6"')}${select('dtype', 'Damage type', [['', 'None'], ...same([...DAMAGE_TYPES])], type)}</div>
  <div class="row">${select('save', 'Saving throw', [['', 'None'], ...ABILITY.map(([a, n]): Option => [a.toUpperCase(), n])], d.save)}${select('attack', 'Attack roll', [['', 'None'], ...same(['Melee attack', 'Ranged attack'])], d.attack)}</div>
  ${checks(
    'classes',
    'On the spell list of',
    classes.map(([k, x]) => [k, x.n]),
    d.classes,
  )}
  ${input('summary', 'In one line, for lists and “Your turn”', d.summary, 200)}
  <datalist id="ranges">${same(['Self', 'Touch', '30 feet', '60 feet', '90 feet', '120 feet']).map(([x]) => `<option value="${x}">`)}</datalist><datalist id="durations">${same(['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours']).map(([x]) => `<option value="${x}">`)}</datalist>`;
}
function editPage(d: Draft): string {
  return `<p><button data-a="home">Back to all homebrew</button></p><div class="desk"><form id="form" novalidate>
  <section class="grp first"><h2 class="vh">The basics</h2>${input('name', 'Name', d.name)}<p id="clash" class="warn" role="status" hidden></p>
  ${
    d.type === 'subclass'
      ? `<div class="row">${select(
          'cls',
          'Subclass of',
          classes.map(([k, x]) => [k, x.n]),
          d.cls,
          true,
        )}</div>`
      : d.type === 'feat'
        ? `<div class="row">${select('category', 'Kind', FEATS, d.category, true)}</div>`
        : spellForm(d)
  }${area('text', d.type === 'spell' ? 'Full rules' : 'Description', d.text, d.type === 'spell' ? 8 : 3)}${d.type === 'spell' ? area('higher', d.level ? 'With a higher-level slot (optional)' : 'As they level up (optional)', d.higher, 2, 2000) : ''}</section>
  ${d.type === 'subclass' ? subclassForm(d) : d.type === 'feat' ? featForm(d) : ''}${suggestions}
  <datalist id="spell-list">${[...srdSpells, ...own.filter((b) => b.type === 'spell')].map((s) => `<option value="${esc(s.name)}"></option>`).join('')}</datalist>
  <div class="acts gap"><button type="button" data-a="filedraft">Download as a file</button><span id="state" class="dim" role="status">${esc(note)}</span></div></form><aside aria-label="Preview"><div id="try"></div></aside></div>`;
}

// ---- the preview
function tryOut(): string {
  const d = draft!;
  const b = fromDraft(d);
  if (b.type === 'spell')
    return `<section class="grp first"><h3>In the builder</h3><p><b>${esc(b.name)}</b><br>${esc(spellLine(b) || 'Write the rules, or a line about it.')}<br><small class="dim">${esc([b.level ? `Level ${b.level}` : 'Cantrip', b.school, b.time, b.range, b.duration, b.concentration && 'concentration', b.ritual && 'ritual', b.damage, b.save && `${b.save} save`, b.attack.toLowerCase()].filter(Boolean).join(' · '))}</small></p>${b.classes.length ? `<p>Offered to every ${esc(b.classes.map(className).join(', '))} on the Spells step.</p>` : '<p class="warn">On no spell list yet. Tick a class, or give it with a subclass or feat.</p>'}</section>${usedBy(b)}`;
  const lvls = b.type === 'subclass' ? [3, 5, 9, 13, 17, 20] : [4, 8, 12, 19];
  const kind = b.type === 'subclass' ? b.cls : 'fighter';
  const fits = party.filter((c) => canTry(c, b));
  const list: Option[] = [
    ...fits.map((c): Option => [
      c.id,
      `${c.name || 'Unnamed'}, ${className(c.cls)} ${c.lvl}${c.c2 ? ` / ${className(c.c2)} ${c.l2}` : ''}`,
    ]),
    ...lvls.map((l): Option => [`example-${l}`, `An example ${className(kind)}, level ${l}`]),
  ];
  if (!list.some(([v]) => v === who)) who = list[0]![0];
  const c = fits.find((x) => x.id === who) ?? example(kind, Number(who.split('-')[1]));
  const changes = tryOn(c, b);
  return `<section class="grp first"><h3>What it changes</h3><div class="row"><label>On<select id="t-who">${options(list, who)}</select></label></div>
  ${
    changes.length
      ? `<ul class="diff">${changes.map((x) => `<li><b>${esc(x.what)}</b>${x.good === undefined ? '' : x.good ? ' <span class="up">▲<span class="vh"> better</span></span>' : ' <span class="down">▼<span class="vh"> worse</span></span>'}<br><span class="was">${esc(x.before)}</span> <span aria-hidden="true">→</span><span class="vh"> becomes </span> <strong>${esc(x.after)}</strong></li>`).join('')}</ul>`
      : '<p>No numbers yet. Its words still show on the sheet.</p>'
  }
  <p class="dim small">Compared with ${b.type === 'subclass' ? 'the class without a subclass' : 'having no feat in its place'}. Looking changes nothing.</p>
  ${fits.includes(c) ? `<p><a href="../characters/index.html?id=${esc(c.id)}">Open ${esc(c.name || 'this character')}</a> and choose it under ${b.type === 'subclass' ? 'Class' : b.category === 'o' ? 'Origin' : b.category === 'f' ? 'Skills and choices' : 'Abilities'}.</p>` : ''}</section>${usedBy(b)}`;
}
/** Characters keep their own copy, so a change here doesn't alter a sheet behind its player's back. */
function usedBy(b: Homebrew): string {
  const users = party.filter((c) => c.brew?.some((x) => x.id === b.id && x.type === b.type));
  if (!users.length) return '';
  return `<section class="grp"><h3>Characters who have it</h3>${users
    .map((c) => {
      const old = c.brew!.some((x) => newerBrew(x, [b]));
      return `<p><b>${esc(c.name || 'Unnamed')}</b> ${old ? `has an older version. <button type="button" data-a="update" data-v="${esc(c.id)}">Update ${esc(c.name || 'this character')}</button>` : 'has this version.'}</p>`;
    })
    .join('')}</section>`;
}
function drawAround(): void {
  const d = draft;
  if (!d) return;
  const id = document.activeElement?.id;
  $('try').innerHTML = tryOut();
  title();
  const clash = $('clash');
  const cls = d.type === 'subclass' ? d.cls : '';
  const name = d.name.trim();
  clash.textContent = nameTaken(d.type, name, cls)
    ? `The free rules already use this name, so it is saved as “${name} (homebrew)”.`
    : own.some(
          (b) =>
            b.id !== d.id && b.type === d.type && b.name === name && (b.type !== 'subclass' || b.cls === cls),
        )
      ? 'You have another with this name. A character can’t tell the two apart, so change one of them.'
      : '';
  clash.hidden = !clash.textContent;
  for (const f of d.features) {
    if ($(`h${f.key}`)) $(`h${f.key}`).innerHTML = featureTitle(f, d);
    for (const r of f.rows) {
      const e = $(`says${r.key}`);
      const html = says(r, FEATURE, f.rows);
      if (e && e.innerHTML !== html) e.innerHTML = html;
    }
  }
  if (id && document.activeElement?.id !== id) document.getElementById(id)?.focus({ preventScroll: true });
}
function title(): void {
  const name = draft ? draft.name || `New ${draft.type}` : 'Homebrew';
  $('title').textContent = name;
  $('line').textContent = draft
    ? 'Saved as you go. The sheet works out the numbers.'
    : 'Your own subclasses, feats and spells.';
  document.title = `${name} · DnDMachine`;
}
function draw(): void {
  const id = document.activeElement?.id;
  $('main').innerHTML = draft ? editPage(draft) : listPage();
  title();
  if (draft) drawAround();
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
}

// ---- moving between pages
const newId = (t: string) => `hb-${t}-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
function route(): void {
  const u = new URLSearchParams(location.search);
  const mine = own.find((b) => b.id === u.get('id'));
  const type = u.get('new');
  note = mine ? savedText() : '';
  sure = '';
  draft = null;
  if (mine) draft = toDraft(mine);
  else if (TYPES.some(([t]) => t === type)) {
    draft = toDraft(
      readHomebrew({ type, id: newId(type!), cls: 'fighter', name: 'x', time: 'Action', range: '60 feet' })!,
    );
    draft.name = '';
    if (type !== 'spell') draft.features = [newFeature({ level: type === 'feat' ? 1 : 3 })];
    note = 'Give it a name to save it.';
  }
  if (draft && draft.features.length < 3) for (const f of draft.features) open[`f${f.key}`] = true;
  draw();
}
async function go(query: string): Promise<void> {
  await store();
  history.pushState(null, '', `${location.pathname}${query}`);
  route();
  scrollTo(0, 0);
  $('title').focus({ preventScroll: true });
}
addEventListener('popstate', async () => {
  await store();
  route();
});

// ---- changing the draft
function put(path: string, value: unknown): void {
  const d = draft as any;
  if (path === 'dice' || path === 'dtype') {
    const [dice = '', type = ''] = d.damage.split(' ');
    d.damage = path === 'dice' ? `${String(value).trim()} ${type}` : `${dice} ${value}`;
    return;
  }
  const keys = path.split('.');
  const last = keys.pop()!;
  const to = keys.reduce((o, k) => o[k], d);
  if (['level', 'k'].includes(last)) to[last] = Number(value) || 1;
  else if (last === 'n') to[last] = /^\d/.test(String(value)) ? Number(value) : value;
  else if ((last === 'slot' || last === 'cast') && !value) delete to[last];
  else to[last] = value;
  if (path === 'level' && value === '0') to.level = 0;
  if (last === 'limit' && value === 'cost')
    to.of ||= (d.type === 'subclass' ? POOLS[d.cls] : Object.values(POOLS).flat())?.[0] ?? '';
  if (path === 'cls')
    for (const f of d.features as FeatureDraft[])
      if (f.limit === 'cost' && !POOLS[d.cls]?.includes(f.of)) {
        f.of = POOLS[d.cls]?.[0] ?? '';
        if (!f.of) f.limit = '';
      }
}
const rowOf = (key: string | undefined): Row =>
  draft!.features.flatMap((f) => f.rows).find((r) => r.key === Number(key))!;
const weaponsOf = (list: string) => rowOf(list.slice(1)).e as { weapons?: string[] };
const again = () => {
  changed();
  draw();
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'homebrew';
const toFile = (b: Homebrew) =>
  download(
    `${slug(b.name)}.json`,
    JSON.stringify({ format: 'dndmachine', v: 1, homebrew: [b] }, null, 1),
    'application/json',
  );
async function fromFile(file: File): Promise<void> {
  try {
    const data = JSON.parse(await file.text());
    const wanted = (Array.isArray(data?.homebrew) ? data.homebrew : [data])
      .map(readHomebrew)
      .filter((b: Homebrew | null) => b !== null) as Homebrew[];
    if (!wanted.length) throw new Error('none');
    const fresh = wanted.filter((b) => !own.some((o) => JSON.stringify(o) === JSON.stringify(b)));
    if (fresh.length)
      await library.importFile(JSON.stringify({ format: 'dndmachine', v: 1, homebrew: fresh }));
    await load();
    draw();
    toast(
      fresh.length
        ? `Added ${fresh.length === 1 ? esc(fresh[0]!.name) : `${fresh.length} things`}.`
        : 'You already have everything in that file.',
    );
  } catch {
    toast('That file has no homebrew from this app in it.');
  }
}

const actions: Record<string, (v: string, b: HTMLElement) => unknown> = {
  home: () => go(''),
  new: (v) => go(`?new=${v}`),
  edit: (v) => go(`?id=${v}`),
  file: (v) => toFile(own.find((b) => b.id === v)!),
  filedraft: () => toFile(fromDraft(draft!)),
  async copy(v) {
    const b = structuredClone(own.find((x) => x.id === v)!);
    b.id = newId(b.type);
    b.name = `${b.name.slice(0, 74)} copy`;
    try {
      await library.save('homebrew', b);
      await load();
      draw();
      toast(`Copied as ${esc(b.name)}.`);
    } catch {
      toast(BLOCKED);
    }
  },
  async del(v) {
    if (sure !== v) {
      sure = v;
      draw();
      document.querySelector<HTMLElement>(`[data-a="del"][data-v="${v}"]`)?.focus();
      return;
    }
    sure = '';
    const { name } = own.find((b) => b.id === v)!;
    try {
      await library.remove('homebrew', v);
      await load();
      draw();
      $('title').focus();
      toast(`Deleted ${esc(name)}. Characters who have it keep their copy.`);
    } catch {
      toast(BLOCKED);
    }
  },
  feature() {
    const d = draft!;
    const f = newFeature({ level: d.type === 'feat' ? 1 : (d.features.at(-1)?.level ?? 3) });
    d.features.push(f);
    open[`f${f.key}`] = true;
    again();
    $(`p-features.${d.features.length - 1}.name`).focus();
  },
  unfeature(v) {
    draft!.features.splice(+v, 1);
    again();
    $('feature').focus();
  },
  spell() {
    if (draft!.type !== 'subclass') return;
    draft!.spells.push({ level: draft!.spells.at(-1)?.level ?? 3, spell: '' });
    again();
    $(`p-spells.${draft!.spells.length - 1}.spell`).focus();
  },
  unspell(v) {
    if (draft!.type !== 'subclass') return;
    draft!.spells.splice(+v, 1);
    again();
    $('spell').focus();
  },
  add(v, b) {
    const f = draft!.features[+b.dataset.f!]!;
    const row = newRow(v, FEATURE);
    f.rows.push(row);
    open[`a${f.key}`] = false;
    again();
    const e = $(`fx${row.key}`);
    e.querySelector<HTMLElement>('input:not([type=checkbox]), select, textarea')?.focus();
    e.scrollIntoView({ block: 'nearest' });
  },
  drop(v) {
    const f = draft!.features.find((x) => x.rows.some((r) => r.key === +v))!;
    f.rows = f.rows.filter((r) => r.key !== +v);
    again();
    $(`a${f.key}`).focus();
  },
  quick(v, b) {
    const e = weaponsOf(b.dataset.list!);
    const { names } = QUICK_WEAPONS[+v]!;
    const now = e.weapons ?? [];
    // Pressing a choice that is on clears it.
    e.weapons = names.length === now.length && names.every((n) => now.includes(n)) ? [] : [...names];
    again();
  },
  async update(v) {
    await store();
    try {
      const c = (await library.list('characters')).find((x) => x.id === v);
      if (!c) return toast('That character is no longer saved.');
      updateBrew(c, fromDraft(draft!));
      c.t = Date.now();
      await library.save('characters', c);
      await load();
      drawAround();
      toast(
        `${esc(c.name || 'This character')} now has the newest version. <a href="../characters/index.html?id=${esc(c.id)}">Open the sheet</a>`,
      );
    } catch {
      toast(BLOCKED);
    }
  },
};
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (b) actions[b.dataset.a!]?.(b.dataset.v ?? '', b);
});
document.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener(
  'toggle',
  (e) => {
    const t = e.target as HTMLDetailsElement;
    if (t.dataset?.d) open[t.dataset.d] = t.open;
  },
  true,
);
document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (!draft || t.matches('select, [type=checkbox], [type=file]')) return;
  if (t.dataset.p) put(t.dataset.p, t.value);
  else if (t.dataset.row) setField(rowOf(t.dataset.row), t.dataset.field!, t.value);
  else return;
  changed();
  drawAround();
});
document.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'load') {
    const f = t.files?.[0];
    t.value = '';
    if (f) void fromFile(f);
  } else if (t.id === 't-who') {
    who = t.value;
    drawAround();
  } else if (!draft) return;
  else if (t.dataset.set) {
    const d = draft as unknown as Record<string, string[]>;
    const l = d[t.dataset.set]!;
    d[t.dataset.set] = t.checked ? [...l, t.value] : l.filter((x) => x !== t.value);
    changed();
    drawAround();
  } else if (t.dataset.list) {
    const x = weaponsOf(t.dataset.list);
    x.weapons = t.checked ? [...(x.weapons ?? []), t.value] : x.weapons!.filter((n) => n !== t.value);
    again();
  } else if (t.type === 'checkbox' && t.dataset.p) {
    put(t.dataset.p, t.checked);
    changed();
    drawAround();
  } else if (t.matches('select') && t.dataset.p) {
    put(t.dataset.p, t.value);
    changed();
    if (t.dataset.r !== undefined) draw();
    else drawAround();
  } else if (t.matches('select') && t.dataset.row) {
    setField(rowOf(t.dataset.row), t.dataset.field!, t.value);
    again();
  }
});
// Another tab may have changed a character.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return void store();
  await load();
  if (draft) drawAround();
  else draw();
});

await load();
route();
