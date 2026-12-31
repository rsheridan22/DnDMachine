// The fight, as HTML: the turn order above the map, a creature's hit points and conditions, and the Fight tab. Every
// action is a data-a attribute that main.ts carries out.
import type { Fight, Fighter } from '@dnd/core';
import type { Mark, SentNow } from '../shared/screen.ts';
import { esc } from '../shared/html.ts';
import { signed } from './creature.ts';
import { CONDITIONS, DAMAGE, isStable, isWaiting, order, reward } from './fight.ts';
import { button, check, option } from './panels.ts';
import type { Studio } from './studio.ts';

/** What is typed in the damage form, kept while the panel is drawn again. */
export interface Hit {
  amount: string;
  type: string;
  /** Creatures in an area that made their save. */
  saved: Set<string>;
  /** What those take. */
  half: boolean;
}

const state = (x: Fighter): string =>
  x.dead
    ? x.side === 'foes'
      ? 'Defeated'
      : 'Dead'
    : x.max && !x.hp
      ? isStable(x)
        ? 'Stable'
        : 'Dying'
      : x.max && x.hp <= x.max / 2
        ? 'Bloodied'
        : '';
const points = (x: Fighter) => (x.max ? `${x.hp}/${x.max}${x.temp ? ` +${x.temp}` : ''}` : '');

/** What the party knows of a creature. */
const lines = (x: Fighter): string[] =>
  [x.side === 'party' ? points(x) : state(x), x.conditions.map((c) => c.name).join(', ')].filter(Boolean);
/** The turn order for the party. Defeated monsters leave it. */
const publicOrder = (s: Studio): Fighter[] => {
  const on = new Set(s.forParty.tokens.map((t) => t.id));
  return order(s.fight!).filter((x) => on.has(x.id) && !(x.dead && x.side === 'foes'));
};
/** The signs on the tokens. Players get no hit points of monsters, and nothing about what they can't see. */
export function marksOf(s: Studio, players: boolean): Record<string, Mark> {
  const marks: Record<string, Mark> = {};
  const f = s.fight;
  for (const t of (players ? s.forParty : s.map).tokens) {
    const x = f?.fighters.find((o) => o.id === t.id);
    const mark: Mark = {};
    if (f && x) {
      if (x.dead) mark.dead = true;
      else if (isWaiting(f, x)) mark.soon = x.round;
      else if (x.max && (!players || x.side === 'party')) mark.part = x.hp / x.max;
    }
    if (t.hidden && !players) mark.hidden = true;
    if (Object.keys(mark).length) marks[t.id] = mark;
  }
  return marks;
}
/** The fight as the party screen gets it. */
export function publicFight(s: Studio): Pick<SentNow, 'fight' | 'marks'> {
  const marks = marksOf(s, true);
  const f = s.fight;
  if (!f?.round) return { marks, fight: null };
  const list = publicOrder(s);
  return {
    marks,
    fight: {
      round: f.round,
      turn: list.some((x) => x.id === f.turn) ? f.turn : null,
      order: list.map((x) => ({
        id: x.id,
        name: s.nameOf(x),
        side: x.side,
        initiative: x.initiative ?? null,
        lines: lines(x),
        dead: !!x.dead,
      })),
    },
  };
}

/** The strip above the map: the round, whose turn it is and who comes after. */
export function turnBar(s: Studio, canUndo: boolean): string {
  const f = s.fight;
  if (!f) return '';
  const on = new Set(s.map.tokens.map((t) => t.id));
  const undo = s.players
    ? ''
    : `<button type="button" id="fight-undo" data-a="fight-undo" ${canUndo ? '' : 'disabled'} title="Take back the last change in the fight">Undo</button>`;
  if (!f.round)
    return `<div class="now"><b>Roll initiative</b><button type="button" id="next-turn" data-a="next-turn" class="pri">Begin round 1</button>${undo}</div>`;
  const list = s.players ? publicOrder(s) : order(f).filter((x) => on.has(x.id));
  const hidden = s.players && !list.some((x) => x.id === f.turn);
  return `<div class="now"><b>Round ${f.round}</b><button type="button" id="next-turn" data-a="next-turn" class="pri" title="Next turn (N)">Next turn</button>${undo}${hidden ? '<span>A monster’s turn</span>' : ''}</div><ol id="order" aria-label="Turn order">${list
    .map((x) => {
      const more = s.players
        ? x.side === 'party'
          ? points(x)
          : state(x)
        : [state(x), points(x)].filter(Boolean).join(' ');
      return `<li><button type="button" id="who-${esc(x.id)}" data-a="who" data-v="${esc(x.id)}" class="${x.side}${x.dead ? ' dead' : ''}"${x.id === f.turn ? ' aria-current="true"' : ''}><i>${x.initiative ?? '?'}</i><span><b>${esc(s.nameOf(x))}</b><small>${esc(more)}</small>${x.conditions.length ? `<small>${esc(x.conditions.map((c) => c.name).join(', '))}</small>` : ''}</span></button></li>`;
    })
    .join('')}</ol>`;
}

const typeSelect = (id: string, now: string) =>
  `<label>Type<select id="${id}" data-i="hit-type">${option('', 'Not given', !now)}${DAMAGE.map((d) => option(d, d, d === now)).join('')}</select></label>`;

/** Hit points, conditions and the turn, on the card of the selected token. */
export function fightCard(s: Studio, x: Fighter, hit: Hit): string {
  const f = s.fight!;
  const now = f.round > 0 && f.turn === x.id;
  const c = s.creature(s.token?.ref);
  let html = '';
  if (isWaiting(f, x))
    html += `<p class="note">Arrives in round ${x.round}. ${button('arrive', x.id, 'Bring it in now')}</p>`;
  if (now) {
    const speed = s.speeds(s.token!)[s.mode === 'fly' ? 'fly' : 'walk'] ?? 0;
    const used = s.moved;
    html += `<div class="turn"><p><b>Its turn.</b> ${used === null ? (c ? 'No way to walk there was found.' : '') : `<span id="moved">Moved ${used} of ${speed} ft.</span>${used > speed ? ' <b>Too far.</b>' : ''}`}</p><div class="chips">${c ? button('dash', '', 'Dash', !!f.dash) : ''}${button('next-turn', 'card', 'End turn', null, 'class="pri"')}</div></div>`;
  }
  if (x.max) {
    const part = Math.round((x.hp / x.max) * 100);
    html += `<div id="hp"><p class="big"><b id="hp-now">${x.hp}</b> of ${x.max} HP${x.temp ? ` <span id="hp-temp">+${x.temp} temporary</span>` : ''}${state(x) ? ` <em id="hp-state">${state(x)}</em>` : ''}</p><div class="bar2" aria-hidden="true"><i style="width:${part}%" class="${part > 50 ? '' : part ? 'low' : 'none'}"></i></div>`;
    if (!x.hp && x.side === 'party' && !x.dead)
      html += `<p><b>Death saves:</b> <span id="deaths">${x.deaths?.ok ?? 0} made, ${x.deaths?.bad ?? 0} failed</span></p>${isStable(x) ? '' : `<div class="chips">${button('death', 'ok', 'Made (10+)')}${button('death', 'bad', 'Failed')}${button('death', 'one', 'Natural 1')}${button('death', 'twenty', 'Natural 20')}</div>`}`;
    html += `<div class="row"><label class="narrow">Amount<input type="number" id="hit-n" data-i="hit-n" min="0" max="9999" inputmode="numeric" value="${esc(hit.amount)}"></label>${typeSelect('hit-type', hit.type)}</div><div class="chips">${button('hurt', '', 'Damage', null, 'class="pri"')}${button('heal', '', 'Heal')}${button('shield', '', 'Temporary HP')}${x.dead ? '' : button('defeat', '', x.side === 'foes' ? 'Defeated' : 'Dead')}</div>${
      c?.resist.length || c?.immune.length || c?.vulnerable.length
        ? `<p class="dim small">${esc(
            [
              c.resist.length ? `Resistant to ${c.resist.join(', ').toLowerCase()}.` : '',
              c.immune.length ? `Immune to ${c.immune.join(', ').toLowerCase()}.` : '',
              c.vulnerable.length ? `Vulnerable to ${c.vulnerable.join(', ').toLowerCase()}.` : '',
            ]
              .filter(Boolean)
              .join(' '),
          )} Give the type and this is worked out.</p>`
        : ''
    }</div>`;
  } else
    html += `<div class="row"><label class="narrow">Hit points<input type="number" id="max-hp" data-i="max-hp" min="1" max="5000" placeholder="None"></label></div><p class="dim small">Type its hit points to keep track of them.</p>`;
  html += `<h4>Conditions</h4>${
    x.conditions.length
      ? `<ul class="plain" id="conds">${x.conditions
          .map(
            (d) =>
              `<li><b>${esc(d.name)}${d.level ? ` ${d.level}` : ''}</b>${d.rounds ? ` <span class="dim">${d.rounds} more ${d.rounds > 1 ? 'turns' : 'turn'}</span>` : ''} ${button('end-cond', d.name, d.level && d.level > 1 ? 'One less' : 'End', null, `aria-label="End ${esc(d.name)}"`)}<small>${CONDITIONS[d.name] ?? ''}</small></li>`,
          )
          .join('')}</ul>`
      : ''
  }<div class="row"><label>Add<select id="cond">${Object.keys(CONDITIONS)
    .map((n) => option(n, n, false))
    .join(
      '',
    )}</select></label><label class="narrow">For turns<input type="number" id="cond-n" min="1" max="999" placeholder="Until ended"></label>${button('add-cond', '', 'Add')}</div>${check('reacted', 'Reaction used', !!x.reacted, 'data-i="reacted"')}`;
  return `<section id="fighter" aria-label="In the fight">${html}</section>`;
}

/** Damage to everyone an area covers. */
export function areaDamage(s: Studio, hit: Hit): string {
  const f = s.fight;
  if (!f?.round || !s.area) return '';
  const list = s.area.hit.flatMap((t) => {
    const x = s.fighter(t.id);
    return x?.max ? [x] : [];
  });
  if (!list.length) return '';
  return `<div id="area-hit"><h4>Damage everyone in it</h4><div class="row"><label class="narrow">Amount<input type="number" id="area-n" data-i="hit-n" min="0" max="9999" inputmode="numeric" value="${esc(hit.amount)}"></label>${typeSelect('area-type', hit.type)}</div><p>Tick who made the save:</p>${list
    .map((x) =>
      check(`saved-${esc(x.id)}`, s.nameOf(x), hit.saved.has(x.id), `data-i="saved" data-v="${esc(x.id)}"`),
    )
    .join(
      '',
    )}<label>They take<select id="area-half" data-i="hit-half">${option('half', 'half', hit.half)}${option('none', 'nothing', !hit.half)}</select></label>${button('hurt-area', '', `Damage ${list.length} ${list.length > 1 ? 'creatures' : 'creature'}`, null, 'class="pri"')}</div>`;
}

/** Shown under the encounter until a fight begins. */
export function startFight(s: Studio, loading: boolean): string {
  const n = s.map.tokens.filter((t) => t.ref).length;
  return `<h4>Run the fight</h4>${
    n
      ? `<p>Turn order, movement, hit points and conditions for the ${n} ${n > 1 ? 'creatures' : 'creature'} on the map.</p><label>Surprised<select id="surprised">${option('', 'Nobody', true)}${option('party', 'The characters', false)}${option('foes', 'The monsters', false)}</select></label>${button('fight', '', 'Start the fight', null, `class="pri" ${loading ? 'disabled' : ''}`)}`
      : '<p class="dim">Put characters or monsters on the map first.</p>'
  }`;
}

const initiative = (s: Studio, x: Fighter) =>
  `<li class="ini"><label><span>${esc(s.nameOf(x))} <small class="dim">${signed(x.bonus)}${x.round ? `, round ${x.round}` : ''}</small></span><input type="number" step="any" id="ini-${esc(x.id)}" data-i="ini" data-v="${esc(x.id)}" value="${x.initiative ?? ''}" placeholder="Roll"></label></li>`;

export function fightTab(s: Studio, f: Fight, sure: boolean): string {
  const on = new Set(s.map.tokens.map((t) => t.id));
  const here = f.fighters.filter((x) => on.has(x.id));
  const party = here.filter((x) => x.side === 'party');
  const saved = party.some((x) => {
    const ref = s.map.tokens.find((t) => t.id === x.id)?.ref;
    return ref && s.characters.some((c) => c.id === ref.id);
  });
  const end = sure
    ? `<div class="note" id="end-ask"><p><b>End this fight?</b> The turn order, conditions and log go. The map stays.</p>${saved && f.round ? check('keep-hp', 'Write the hit points on the character sheets', true) : ''}<div class="chips">${button('fight-end', 'yes', 'End the fight', null, 'class="pri"')}${button('fight-end', 'no', 'Keep going')}</div></div>`
    : button('fight-end', '', f.round ? 'End the fight' : 'Cancel the fight');
  if (!f.round) {
    const foes = here.filter((x) => x.side === 'foes');
    return `<h3>Initiative</h3>${f.surprised ? `<p class="note">${f.surprised === 'party' ? 'The characters are' : 'The monsters are'} surprised: they roll with disadvantage.</p>` : ''}${party.length ? `<p>Type what the players rolled, with their modifier. Empty ones are rolled for you.</p><ul class="plain">${party.map((x) => initiative(s, x)).join('')}</ul>${button('roll-all', '', 'Roll the empty ones')}` : ''}${foes.length ? `<h4>Monsters</h4><p class="dim">Already rolled, once for each kind.</p><ul class="plain">${foes.map((x) => initiative(s, x)).join('')}</ul>` : ''}${button('next-turn', 'tab', 'Begin round 1', null, 'class="pri"')}<h4>Changed your mind?</h4>${end}`;
  }
  const later = new Map<number, Fighter[]>();
  for (const x of here) if (isWaiting(f, x)) later.set(x.round!, [...(later.get(x.round!) ?? []), x]);
  const out = s.map.tokens.filter((t) => !f.fighters.some((x) => x.id === t.id));
  const xp = reward(f);
  return `<h3>${esc(f.name)}</h3><p class="dim">Press a creature in the turn order or on the map for its hit points and conditions. Drag it to move it.</p>
${
  later.size
    ? `<h4>Still to come</h4><ul class="plain" id="later">${[...later]
        .sort(([a], [b]) => a - b)
        .map(
          ([r, l]) =>
            `<li><b>Round ${r}:</b> ${esc(l.map((x) => s.nameOf(x)).join(', '))} ${button('arrive', `round ${r}`, 'Bring in now')}</li>`,
        )
        .join('')}</ul>`
    : ''
}
${out.length ? `<h4>On the map, not in the fight</h4><ul class="plain" id="not-in">${out.map((t) => `<li>${esc(t.label || 'Marker')} ${button('join', t.id, 'Add', null, `aria-label="Add ${esc(t.label || 'Marker')}"`)}</li>`).join('')}</ul>` : ''}
${xp.total ? `<h4>Defeated so far</h4><p id="xp">${xp.total.toLocaleString('en')} XP${xp.each ? `, ${xp.each.toLocaleString('en')} for each character` : ''}</p>` : ''}
<details data-d="ini"><summary>Change initiative</summary><ul class="plain">${here
    .slice()
    .sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0))
    .map((x) => initiative(s, x))
    .join('')}</ul></details>
<h4>What happened</h4>${
    f.log.length
      ? `<ol class="plain" id="log" reversed>${f.log
          .slice(-40)
          .reverse()
          .map((l) => `<li>${esc(l)}</li>`)
          .join('')}</ol>`
      : '<p class="dim">Nothing yet.</p>'
  }
<h4>When it is over</h4>${end}`;
}
