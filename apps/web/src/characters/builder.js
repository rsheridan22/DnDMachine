// @ts-nocheck
// The character builder's page, carried over from Character forge. Numbers come from @dnd/core, never from here.
import {
  SRALL,
  RESTL,
  SRD,
  AB,
  ABN,
  SK,
  GEAR,
  crT,
  spT,
  sg,
  STD,
  COST,
  CL,
  MC,
  T,
  SPE,
  BG,
  ALIGN,
  pkg,
  uid,
  blank,
  derive,
  spent,
  rnd,
  randName,
  fillRest,
  SLOTN,
  turns,
  SRONE,
  rests,
  RESTI,
  ANY,
} from '@dnd/core/engine';
import { readCharacter, usedAfterLongRest } from '@dnd/core';
import { spellRulesData as RULES } from '@dnd/content';
import { download } from '../shared/download.ts';
import { crest } from './crest.js';
import {
  addItem,
  attackNotes,
  carriedText,
  itemSearch,
  itemsPanel,
  magicPage,
  magicSheet,
  newest,
  setOwn,
} from './items-panel.ts';
import { updateCarried } from '../items/carry.ts';
import { joinCampaign } from '../shared/campaign.ts';
import { newerBrew, updateBrew } from '../homebrew/carry.ts';
import { beforeLeaving, library, savedText } from '../shared/host.ts';
const $ = (i) => document.getElementById(i),
  E = (s) => String(s ?? '').replace(/[&<>"']/g, (x) => '&#' + x.charCodeAt() + ';');
const STEPS = [
  ['class', 'Class'],
  ['origin', 'Origin'],
  ['abilities', 'Abilities'],
  ['skills', 'Skills and choices'],
  ['spells', 'Spells'],
  ['gear', 'Equipment'],
  ['story', 'Story'],
  ['sheet', 'Sheet'],
];
let c,
  step = 'class',
  R,
  past = [],
  q = {},
  adv = 0,
  example = false,
  log = [];
// ---- saving
let all = {},
  mine = [],
  brews = [],
  tm = {};
// Characters that were saved before. A new one goes into the campaign the page was opened from.
const known = new Set();
const norm = readCharacter;
const note = (t) => ($('saved').textContent = t);
async function store(id) {
  delete tm[id];
  try {
    if (all[id]) await library.save('characters', all[id]);
    else await library.remove('characters', id);
    note(savedText());
    if (all[id] && !known.has(id)) {
      known.add(id);
      const name = await joinCampaign('characters', id);
      if (name) note(`Added to ${name}.`);
    }
  } catch {
    note('Not saved: this browser is blocking storage. Download your character file instead.');
  }
}
// Write what is still waiting when the page is hidden or closed.
const flush = () =>
  Promise.all(
    Object.keys(tm).map((id) => {
      clearTimeout(tm[id]);
      return store(id);
    }),
  );
addEventListener('pagehide', flush);
beforeLeaving(flush);
// The item designer may be open in another tab: pick up what it changed, so saving here doesn't undo it.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState != 'visible') return flush();
  try {
    const items = await library.list('items'),
      hb = await library.list('homebrew'),
      l = await library.list('characters');
    let redraw = JSON.stringify(items) != JSON.stringify(mine) && step == 'gear';
    redraw ||= JSON.stringify(hb) != JSON.stringify(brews);
    brews = hb;
    setOwn((mine = items));
    for (const x of l)
      if (!tm[x.id] && x.t > (all[x.id]?.t || 0)) {
        all[x.id] = x;
        if (x.id == c.id) {
          mark();
          c = norm(x);
          redraw = true;
        }
      }
    if (redraw) draw();
  } catch {
    // Storage is blocked: there is nothing to pick up.
  }
});
function save() {
  c.t = Date.now();
  all[c.id] = JSON.parse(JSON.stringify(c));
  example = false;
  const id = c.id;
  clearTimeout(tm[id]);
  tm[id] = setTimeout(() => store(id), 300);
}
const list = () => Object.values(all).sort((a, b) => b.t - a.t);
const mark = () => {
  past.push(JSON.stringify(c));
  if (past.length > 60) past.shift();
};
function change(f) {
  mark();
  f();
  draw();
  save();
}
function open(o) {
  example = false;
  c = norm(o);
  past = [];
  step = 'class';
  q = {};
  draw();
  $('dlg').close();
}
// ---- drawing
const B = (act, v, on, body, x = '') =>
  `<button data-a="${act}" data-v="${E(v)}" ${on == null ? '' : `aria-pressed="${!!on}"`} ${x}>${body}</button>`;
const sel = (id, v, o, x = '') =>
  `<select id="${id}" ${x}>${o.map(([a, b, d]) => `<option value="${E(a)}" ${a == v ? 'selected' : ''} ${d ? 'disabled' : ''}>${E(b)}</option>`).join('')}</select>`;
const spLine = (s) =>
  [
    s[1] ? 'Level ' + s[1] : 'Cantrip',
    s[2],
    s[4],
    s[5],
    s[7],
    s[8] && 'concentration',
    s[9] && 'ritual',
    s[10],
    s[11] && s[11] + ' save',
    s[12].toLowerCase(),
  ]
    .filter(Boolean)
    .join(' · ');
// The full rules of a spell from the free rules, or of one of the user's own: [text, higher levels, materials, trigger].
const rulesOf = (n) => {
  if (RULES[n]) return RULES[n];
  const s = [...(c.brew || []), ...brews].find((b) => b.type == 'spell' && b.name == n);
  return s?.text || s?.higher ? [s.text, s.higher, s.materials, ''] : undefined;
};
// Full spell rules (spelltext.js): paragraphs, bold and italic run-ins, bullets and tables.
const inl = (t) =>
  E(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\*(\S.*?)\*/g, '<i>$1</i>');
function rul(n) {
  const x = rulesOf(n);
  if (!x) return '';
  let h = '',
    tb = [];
  const s = R.SPELL[n],
    end = () => {
      if (tb.length) {
        const [a, ...b] = tb,
          td = (l, t) => `<tr>${l.map((v) => `<${t}>${inl(v)}</${t}>`).join('')}</tr>`;
        h += `<table>${td(a, 'th')}${b.map((l) => td(l, 'td')).join('')}</table>`;
        tb = [];
      }
    };
  if (x[3])
    h += `<p><b>Trigger.</b> ${E(x[3].replace(/^which you take (when|in response)/, 'You take this Reaction $1'))}.</p>`;
  for (const l of x[0].split('\n')) {
    if (l[0] == '|') {
      const v = l
        .split('|')
        .slice(1, -1)
        .map((y) => y.trim());
      if (!v.every((y) => /^-*$/.test(y))) tb.push(v);
      continue;
    }
    end();
    if (l.trim()) h += /^- /.test(l) ? `<p class="li">${inl(l.slice(2))}</p>` : `<p>${inl(l)}</p>`;
  }
  end();
  if (x[1]) h += `<p><b>${s[1] ? 'With a higher-level slot.' : 'As you level up.'}</b> ${inl(x[1])}</p>`;
  if (x[2]) h += `<p><b>Materials.</b> ${E(x[2][0].toUpperCase() + x[2].slice(1))}.</p>`;
  if (s[8])
    h +=
      '<p><b>Concentration.</b> Ends if you cast another concentration spell, are Incapacitated, or fail a Constitution save after taking damage (DC 10, or half the damage if higher, up to 30).</p>';
  return h;
}
function chips(g) {
  const full = g.v.length >= g.n && g.n > 1;
  const bst = g.opts[0]?.b,
    spell = g.opts[0]?.s,
    s = (q[g.id] || '').toLowerCase();
  let o = g.opts;
  const btn = (o) => {
    const on = g.v.includes(o.v);
    const b = B(
      'pick',
      g.id + '|' + o.v,
      on,
      `<b>${E(o.l || o.v)}</b>${o.no ? `<small>${E(o.no)}</small>` : spell ? `<small>${E(o.note)}</small><small>${E(spLine(o.s))}</small>` : o.note ? `<small>${E(o.note)}</small>` : ''}`,
      o.no || (full && !on) ? 'disabled' : '',
    );
    return spell && rulesOf(o.v)
      ? `<div>${b}<details data-r="${E(o.v)}"><summary>Full rules<span class="vh"> for ${E(o.v)}</span></summary></details></div>`
      : b;
  };
  let body;
  if (spell) {
    o = o.filter(
      (x) => g.v.includes(x.v) || (x.v + ' ' + x.note + ' ' + spLine(x.s)).toLowerCase().includes(s),
    );
    const ls = [...new Set(o.map((x) => x.s[1]))].sort((a, b) => a - b);
    body =
      ls
        .map(
          (l) =>
            `<div class="lh">${l ? 'Level ' + l : 'Cantrips'}</div><div class="sp">${o
              .filter((x) => x.s[1] == l)
              .map(btn)
              .join('')}</div>`,
        )
        .join('') || '<p class="dim">Nothing matches that search.</p>';
  } else if (bst) {
    o = o.filter((x) => g.v.includes(x.v) || (x.v + ' ' + x.note).toLowerCase().includes(s));
    body =
      [...new Set(o.map((x) => x.b.cr))]
        .map(
          (l) =>
            `<div class="lh">Challenge rating ${crT(l)}</div><div class="sp">${o
              .filter((x) => x.b.cr == l)
              .map(btn)
              .join('')}</div>`,
        )
        .join('') || '<p class="dim">Nothing matches that search.</p>';
  } else body = `<div class="chips">${o.map(btn).join('')}</div>`;
  return `<section class="grp"><h3>${E(g.label)} <span class="cnt">${g.v.length} of ${g.n}</span></h3>${g.help ? `<p class="dim">${E(g.help)}</p>` : ''}${(spell || bst) && g.opts.length > 14 ? `<input type="search" id="q-${g.id}" data-q="${g.id}" value="${E(q[g.id] || '')}" placeholder="${bst ? 'Search by name, speed, attack…' : 'Search by name, school, damage, save…'}" aria-label="Search ${E(g.label)}" style="max-width:420px">` : ''}<div id="g-${g.id}">${body}</div></section>`;
}
const gs = (s) =>
  R.groups
    .filter((g) => g.step == s)
    .map(
      (g) =>
        chips(g) +
        (/^ws/.test(g.id)
          ? `${R.forms.map((f) => det('p' + f.n, `${E(f.n)} stat block`, block(f))).join('')}${det('rules', 'Wild Shape rules', wsRules())}`
          : ''),
    )
    .join('');
const fld = (id, l, v, x = '') => `<label>${l}<input id="${id}" data-f="${id}" value="${E(v)}" ${x}></label>`;
// The form for something from another book: a new entry, or one being edited at place `i`.
const XI = {
  Feature: ['Where it is from', 'Subclass or species, and level'],
  Feat: ['Where it is from', 'Level or background'],
  Spell: ['At a glance', 'Level 2 · action · 60 feet · concentration'],
  Item: ['Details', 'Amount, weight or cost'],
};
const extra = (x, i) =>
  `<div class="xf"><div class="row"><label>Kind${sel(
    'xk',
    x.k,
    Object.keys(XI).map((k) => [k, k]),
  )}</label><label style="flex:2 1 200px">Name<input id="xn" maxlength="80" value="${E(x.n)}"></label></div><label style="margin-top:10px">What it does<textarea id="xd" maxlength="4000">${E(x.d)}</textarea></label><div class="row" style="margin-top:10px"><label style="flex:3 1 240px"><span id="xil">${(XI[x.k] || XI.Feature)[0]}</span> (optional)<input id="xi" maxlength="160" value="${E(x.i)}" placeholder="${(XI[x.k] || XI.Feature)[1]}"></label>${i == null ? B('xadd', '', null, 'Add') : B('xsave', i, null, 'Save changes', 'class="pri"') + B('xed', '', null, 'Cancel')}</div></div>`;
// The user's own subclasses for a class, and whether a name is one the builder knows.
const subs = (z) =>
    [...(c.brew || []), ...brews].filter(
      (b, i, a) =>
        b.type == 'subclass' &&
        b.cls == z.k &&
        a.findIndex((x) => x.type == b.type && x.cls == b.cls && x.name == b.name) == i,
    ),
  named = (z, v) => (z.C.subs || []).includes(v) || subs(z).some((b) => b.name == v);
const V = {
  class() {
    const two = R.CS[1],
      sl = (id, v, max, l) =>
        `<div class="lvl"><label for="${id}">${l}</label><b id="${id}n">${v}</b><input type="range" id="${id}" min="1" max="${max}" value="${v}"></div>`;
    return `<h2>Choose a class</h2><p class="dim">Your class shapes how you fight, explore and cast.${two ? ' This is the class you take at level 1; it sets your saving throws and starting kit.' : ''}</p>${sl('lvl', c.lvl, two ? 20 - c.l2 : 20, two ? R.C.n + ' level' : 'Level')}
 <div class="cards">${Object.entries(CL)
   .map(([k, x]) => B('cls', k, k == c.cls, crest(k, c.sp) + `<b>${x.n}</b><span>${E(x.d)}</span>`))
   .join('')}</div>
 <section class="grp"><h3>Second class <span class="cnt">${two ? 'Character level ' + R.L : 'Optional'}</span></h3><p class="dim">Multiclassing usually needs a score of 13 in each class’s main ability. Ask your DM first.</p>
 ${
   c.lvl < 20
     ? `<div class="row" style="max-width:420px;margin-bottom:12px"><label>Multiclass with${sel('c2', c.c2, [
         ['', 'No second class'],
         ...Object.entries(CL)
           .filter(([k]) => k.slice(0, 9) != c.cls.slice(0, 9))
           .map(([k, x]) => [k, x.n]),
       ])}</label></div>`
     : '<p>Lower your class level to make room for a second class.</p>'
 }${two ? sl('l2', c.l2, 20 - c.lvl, two.C.n + ' level') : ''}${R.warn
   .filter((w) => /^Multiclassing/.test(w))
   .map((w) => `<p class="warn">${E(w)}</p>`)
   .join('')}</section>
 ${R.CS.map((z) => {
   const o = z.x ? 'own2' : 'own',
     v = c[o];
   return `<section class="grp"><h3>${z.C.n} at a glance</h3><p>Hit die d${z.C.hd}. ${z.x ? '' : 'Saving throws: ' + z.C.sv.map((a) => ABN[a]).join(' and ') + '. '}${z.C.cast ? 'Casts with ' + ABN[z.C.cast] + '. ' : ''}</p>${z.k == 'artificer14' ? '<p class="dim">From Tasha’s Cauldron of Everything, in short summaries. Please check these in your book, because the printouts cut them off: starting kits, the infusion list, some subclass spells, and how often Arcane Jolt works. Spells marked “see your book” are not in the free rules. This is an older class than the rest of the builder, so ask your DM.</p>' : z.k == 'artificer' ? '<p class="dim">Artificer is not in the free rules, so this has its numbers and feature names only. Read the full rules in your copy of the book, check them against this, and add anything missing under Story.</p>' : ''}
 ${
   z.L >= 3
     ? `<h4>Subclass</h4><div class="chips">${z.C.sub ? B('sub', o + '|', !v, `<b>${E(z.C.sub)}</b><small>${E(z.C.subd)}</small>`) : (z.C.subs || []).map((n) => B('sub', o + '|' + n, v == n, E(n))).join('')}${subs(
         z,
       )
         .map((b) => B('sub', o + '|' + b.name, v == b.name, `<b>${E(b.name)}</b><small>Yours</small>`))
         .join(
           '',
         )}${B('sub', o + '|My subclass', !!v && !named(z, v), '<b>Another from your own books</b><small>Name it here, add features under Story</small>')}</div>${v && !named(z, v) ? `<div class="row" style="max-width:420px;margin-top:10px">${fld(o, 'Subclass name', v)}</div>` : ''}<p class="dim" style="margin-top:10px"><a href="../homebrew/index.html">Design your own subclass</a>, and the sheet works out its numbers.</p>`
     : `<p class="dim">You choose a subclass at ${z.C.n} level 3.</p>`
 }</section>`;
 }).join('')}
 <section class="grp"><h3>Features so far</h3><p>${E(R.weText)}. Armour: ${[...R.arm].join(', ') || 'none'}.</p>${feats()}</section>`;
  },
  origin() {
    const S = R.S,
      b = BG[c.bg];
    return `<h2>Background and species</h2><h3>Background</h3><div class="cards">${Object.entries(BG)
      .map(([n, x]) =>
        B(
          'bg',
          n,
          n == c.bg,
          `<b>${n}</b><span>${E(x.d)}${x.ab.length ? '<br>' + x.ab.map((a) => ABN[a]).join(', ') + '<br>' + x.sk.join(', ') + '<br>Feat: ' + x.ft : ''}</span>`,
          'class="t"',
        ),
      )
      .join('')}</div>
 ${c.bg == 'Custom' ? `<div class="row">${fld('cb.name', 'Background name', c.cb.name)}${fld('cb.tool', 'Tool proficiency', c.cb.tool)}</div>` : ''}${R.groups
   .filter((g) => /^(cb|bgt)/.test(g.id))
   .map(chips)
   .join('')}
 <h3>Species</h3><div class="cards">${[...Object.entries(SPE), ['Custom', { d: 'Build your own, or enter one from a book you own.' }]].map(([n, x]) => B('sp', n, n == c.sp, crest(c.cls, n) + `<b>${n}</b><span>${E(x.d)}</span>`)).join('')}</div>
 ${c.sp == 'Custom' ? `<div class="row">${fld('cs.name', 'Species name', c.cs.name)}${fld('cs.speed', 'Speed in feet', c.cs.speed || 30, 'type="number" min="0" max="120"')}${fld('cs.dv', 'Darkvision in feet', c.cs.dv || 0, 'type="number" min="0" max="300"')}</div><label style="margin-top:10px">Traits<textarea id="cs.tr" data-f="cs.tr">${E(c.cs.tr)}</textarea></label>` : ''}
 ${
   S
     ? `<section class="grp"><h3>${E(c.sp == 'Custom' ? c.cs.name || 'Your species' : c.sp)} traits</h3><p>Speed ${S.sp} ft.${S.dv ? ' Darkvision ' + S.dv + ' ft.' : ''}</p>${S.sz.length > 1 ? `<div class="chips" style="margin-bottom:12px">${S.sz.map((z) => B('size', z, (c.size || S.sz[0]) == z, z)).join('')}</div>` : ''}<dl>${S.tr.map((t) => `<div><dt>${E(t.n)}${t.l > 1 ? ` <small>level ${t.l}</small>` : ''}</dt><dd>${E(t.d)}</dd></div>`).join('')}</dl>${
         S.l
           ? `<h4>${S.ln}</h4><div class="chips">${Object.entries(S.l)
               .map(([n, l]) =>
                 B(
                   'lin',
                   n,
                   n == c.lin,
                   `<b>${n}</b><small>${E(l.d)}${l.s ? '<br>' + l.s.join(', ') : ''}</small>`,
                 ),
               )
               .join('')}</div>`
           : ''
       }</section>`
     : ''
 }${R.groups
   .filter((g) => /^(hs|hf|es|la)$/.test(g.id))
   .map(chips)
   .join('')}`;
  },
  abilities() {
    const M = c.met,
      pool = M == 'std' ? STD : c.pool || [];
    const left = (a) => {
      const p = pool.slice();
      for (const x of AB)
        if (x != a && c.base[x]) {
          const i = p.indexOf(c.base[x]);
          if (i >= 0) p.splice(i, 1);
        }
      return [...new Set(p)].sort((x, y) => y - x);
    };
    return `<h2>Ability scores</h2><p class="dim">For a ${R.C.n}, favour ${R.C.pri
      .split(',')
      .slice(0, 2)
      .map((a) => ABN[a])
      .join(', then ')}.${
      R.CS[1]
        ? ` To multiclass you need 13 in ${E(
            [...new Set(R.CS.flatMap((z) => MC[z.k][4]))]
              .map((q) =>
                q
                  .split('|')
                  .map((a) => ABN[a])
                  .join(' or '),
              )
              .join(' and '),
          )}.`
        : ''
    }</p><div class="chips">${[
      ['std', 'Standard array', '15, 14, 13, 12, 10, 8'],
      ['buy', 'Point buy', '27 points'],
      ['roll', 'Roll', '4d6, drop the lowest'],
      ['man', 'Enter your own', 'Any score from 3 to 20'],
    ]
      .map(([k, n, d]) => B('met', k, k == M, `<b>${n}</b><small>${d}</small>`))
      .join('')}</div>
 ${M == 'buy' ? `<p style="margin-top:12px"><b>${27 - spent(c)}</b> points left</p>` : M == 'roll' ? `<p style="margin-top:12px">${c.pool ? 'You rolled <b>' + c.pool.join(', ') + '</b>. ' : ''}${B('reroll', '', null, c.pool ? 'Roll again' : 'Roll six scores')}</p>` : ''}
 <div class="abs">${AB.map((a) => `<div class="ab ${a == R.C.pri.split(',')[0] ? 'k' : ''}"><b>${ABN[a]}</b><span class="m">${c.base[a] ? sg(R.m[a]) : '–'}</span><p class="dim">${c.base[a] ? 'Score ' + R.ab[a] : 'Not set'}</p>${M == 'buy' ? `<div class="stepper">${B('dn', a, null, '−', `aria-label="Lower ${ABN[a]}" ${c.base[a] <= 8 ? 'disabled' : ''}`)}<b>${c.base[a]}</b>${B('up', a, null, '+', `aria-label="Raise ${ABN[a]}" ${c.base[a] >= 15 || spent(c) + COST[c.base[a] + 1] - COST[c.base[a]] > 27 ? 'disabled' : ''}`)}</div>` : M == 'man' ? `<input type="number" min="3" max="20" id="ba-${a}" data-b="${a}" value="${c.base[a] || ''}" aria-label="${ABN[a]} base score">` : sel('ba-' + a, c.base[a], [[0, 'Choose'], ...left(a).map((n) => [n, n])], `data-b="${a}" aria-label="${ABN[a]} base score" ${pool.length ? '' : 'disabled'}`)}</div>`).join('')}</div>
 <section class="grp"><h3>Background bonuses</h3>${R.bab.length < 3 ? `<p>${c.bg == 'Custom' ? 'Pick three background abilities on the Origin step first.' + (c.bm == '111' && R.bab.length ? ' ' + R.bab.map((a) => ABN[a]).join(' and ') + ' already rise by 1.' : '') : 'Choose a background first; it decides which abilities can rise.'}</p>` : `<div class="chips" style="margin-bottom:12px">${B('bm', '21', c.bm != '111', '+2 and +1')}${B('bm', '111', c.bm == '111', '+1 to all three')}</div>${c.bm == '111' ? `<p>${R.bab.map((a) => ABN[a]).join(', ')} each rise by 1.</p>` : `<div class="row" style="max-width:480px"><label>+2 to${sel('b2', c.b2, [['', 'Choose'], ...R.bab.map((a) => [a, ABN[a], a == c.b1])])}</label><label>+1 to${sel('b1', c.b1, [['', 'Choose'], ...R.bab.map((a) => [a, ABN[a], a == c.b2])])}</label></div>`}`}</section>
 ${R.adv
   .map((l) => {
     const v = c.adv[l],
       f = R.FT[v.f],
       o = (f && f[2]) || AB,
       e = Object.keys(R.FT).filter(
         (x) =>
           R.FT[x][0] == 'g' ||
           (R.epic(l) && R.FT[x][0] == 'b') ||
           ((R.FT[x][0] == 'o' || (R.FT[x][0] == 'f' && R.fsOK)) &&
             (x == v.f || (!/^(Magic Initiate|Skilled)$/.test(x) && !R.feats.some((g) => g[0] == x)))),
       ),
       grp = (a) => [['', 'Choose'], ...a.map((x) => [x, ABN[x]])];
     return `<section class="grp"><h3>${E(R.advn(l))} improvement</h3><div class="row"><label style="flex:2 1 240px">Feat${sel('af-' + l, v.f, [['', 'Choose'], ...e.map((x) => [x, x])], `data-l="${l}" data-k="f"`)}</label>${v.f == 'Ability Score Improvement' || (f && f[2]) ? `<label>+1 to${sel('aa-' + l, v.a, grp(o), `data-l="${l}" data-k="a"`)}</label>` : ''}${v.f == 'Ability Score Improvement' ? `<label>+1 to${sel('ab-' + l, v.b, grp(AB), `data-l="${l}" data-k="b"`)}</label>` : ''}</div>${f ? `<p class="dim pre" style="margin-top:8px">${E(f[1])}</p>` : ''}</section>`;
   })
   .join('')}`;
  },
  skills() {
    return `<h2>Skills and class choices</h2><p class="dim">From ${E(c.bg || 'your background')} and elsewhere you already have: ${E(
      [...R.skills]
        .filter(([, w]) => !R.CS.some((z) => z.C.n == w))
        .map(([s]) => s)
        .join(', ') || 'nothing yet',
    )}.</p>${gs('skills')}`;
  },
  spells() {
    const al = [...R.known].filter(([, x]) => x.al);
    const g = gs('spells');
    return `<h2>Spells</h2>${R.casts.length ? R.casts.map((x) => `<p><b>${x.n}</b>: save DC <b>${x.dc}</b>, attack bonus <b>${sg(x.atk)}</b>. ${x.mx ? 'You can prepare spells up to level ' + x.mx + '.' : ''}</p>`).join('') + (R.cl ? `<p>Your classes share one pool of spell slots, as a level ${R.cl} caster. You may have slots above the highest spell you can prepare; use them to cast lower spells more strongly.</p>` : '') : g || al.length ? '' : `<p>A ${R.C.n} casts no spells from class features. The Magic Initiate feat, some species and other classes do.</p>`}${al.length ? `<section class="grp"><h3>Always ready</h3><dl>${al.map(([n, x]) => spd(n, x)).join('')}</dl></section>` : ''}${g}`;
  },
  gear() {
    const P = R.C.pk,
      b = BG[c.bg],
      pt = (p) =>
        pkg(p)
          .map(([n, q]) => (q > 1 ? q + ' ' : '') + n)
          .join(', ');
    return `<h2>Equipment</h2>${R.warn.map((w) => `<p class="warn">${E(w)}</p>`).join('')}
 <h3>${R.C.n} starting kit</h3><div class="cards">${P.map((p, i) => B('pk', i, i == c.pk, `<b>${p[0] ? (P.length > 2 ? 'Kit ' + 'AB'[i] : 'Kit') : 'Gold only'}</b><span>${E(pt(p))}${p[0] ? ' and ' : ''}${p[1]} gp</span>`, 'class="t"')).join('')}</div>
 ${b && c.bg != 'Custom' ? `<h3>${c.bg} kit</h3><div class="cards">${[b.pk, ['', 50]].map((p, i) => B('bpk', i, i == c.bpk, `<b>${p[0] ? 'Kit' : 'Gold only'}</b><span>${E(pt(p))}${p[0] ? ' and ' : ''}${p[1]} gp</span>`, 'class="t"')).join('')}</div>` : ''}
 <section class="grp"><h3>What you wear <span class="cnt">Armour class ${R.ac}</span></h3><p class="dim">${E(R.how)}</p><div class="row"><label>Armour${sel('armor', c.armor, [['', 'Best available (' + (R.wear || 'none') + ')'], ['none', 'None'], ...R.armors.map((a) => [a, a])])}</label><label>Shield${sel('shield', c.shield, [[0, R.hasShield ? 'Carried' : 'No shield owned'], ...(R.hasShield ? [[2, 'Stowed']] : [])])}</label>${fld('acx', 'Other AC bonus', c.acx, 'type="number" min="-10" max="20"')}</div></section>
 <section class="grp"><h3>Pack <span class="cnt">${R.gold} gp, ${R.wt} of ${R.cap} lb.</span></h3><div class="row" style="max-width:320px">${fld('gp', 'Extra gold found or spent', c.gp, 'type="number" step="0.01"')}</div>
 <table style="margin-top:12px"><thead><tr><th>Item</th><th>Amount</th><th>Magic bonus</th><th></th></tr></thead><tbody>${R.inv
   .filter((i) => !i.mg)
   .map(
     (i) =>
       `<tr><td>${E(i.n)}${i.free ? ' <small class="dim">found</small>' : ''}</td><td>${i.own ? `<input type="number" min="1" max="999" id="iq-${i.ix}" data-iq="${i.ix}" value="${i.q}" style="width:76px" aria-label="Amount of ${E(i.n)}">` : i.q}</td><td>${
         i.own && /Armor|Weapon/.test(GEAR[i.n].c)
           ? sel(
               'ib-' + i.ix,
               i.b,
               [
                 [0, 'None'],
                 [1, '+1'],
                 [2, '+2'],
                 [3, '+3'],
               ],
               `data-ib="${i.ix}" style="width:90px" aria-label="Magic bonus of ${E(i.n)}"`,
             )
           : ''
       }</td><td>${i.own ? B('rm', i.ix, null, 'Remove', `aria-label="Remove ${E(i.n)}"`) : ''}</td></tr>`,
   )
   .join('')}</tbody></table></section>
 <section class="grp"><h3>Add equipment</h3><div class="row"><label>Search ${SRD.gear.length} items<input type="search" id="q-gear" data-q="gear" value="${E(q.gear)}" placeholder="Rope, longbow, tent…"></label><label>Type${sel('gcat', q.gcat || '', [['', 'All'], ...['Weapon', 'Armor', 'Pack', 'Tool', 'Gear'].map((x) => [x, x])])}</label></div><div id="g-gear">${shop()}</div></section>
 ${magicPanel()}`;
  },
  story() {
    const d = c.det;
    if (!c.cx[q.xe]) q.xe = null;
    return `<h2>Story and details</h2><div class="row"><label style="flex:3 1 240px">Name<input id="name-i" data-f="name" value="${E(c.name)}" maxlength="80"></label>${B('rname', '', null, 'Suggest a name')}</div>
 <h4>Alignment</h4><div class="chips">${ALIGN.map((a) => B('al', a, d.al == a, a)).join('')}</div>
 <div class="row" style="margin-top:16px">${[
   ['age', 'Age'],
   ['ht', 'Height'],
   ['wt', 'Weight'],
   ['eyes', 'Eyes'],
   ['hair', 'Hair'],
   ['skin', 'Skin'],
   ['pro', 'Pronouns'],
   ['faith', 'Faith'],
   ['player', 'Player'],
 ]
   .map(([k, l]) => fld('det.' + k, l, d[k]))
   .join('')}</div>
 <div class="two" style="margin-top:14px">${[
   ['look', 'Appearance'],
   ['pers', 'Personality'],
   ['ideal', 'Ideals'],
   ['bond', 'Bonds'],
   ['flaw', 'Flaws'],
   ['back', 'Backstory'],
   ['ally', 'Allies and enemies'],
   ['notes', 'Notes'],
 ]
   .map(([k, l]) => `<label>${l}<textarea id="det.${k}" data-f="det.${k}">${E(d[k])}</textarea></label>`)
   .join('')}</div>
 <section class="grp"><h3>Add from your own books</h3><p class="dim">Anything outside the free rules, such as other subclasses, feats and spells. It appears on your sheet as words. To have it change the numbers, make it under <a href="../homebrew/index.html">Homebrew</a> instead.</p>${q.xe == null ? extra({ k: q.xk || 'Feature' }) : ''}${c.cx.map((x, i) => (q.xe == i ? extra(x, i) : `<div class="ch"><span class="xt"><b>${E(x.n)}</b> <small class="dim">${E(x.k)}</small>${x.i ? ` <small class="dim">${E(x.i)}</small>` : ''}<br>${E(x.d)}</span>${B('xed', i, null, 'Edit', `id="xe-${i}" aria-label="Edit ${E(x.n)}"`)}${B('xrm', i, null, 'Remove', `aria-label="Remove ${E(x.n)}"`)}</div>`)).join('')}</section>`;
  },
  sheet() {
    const X = R.form || R,
      hp = c.hp == null ? R.hp : Math.min(R.hp, c.hp),
      td = Object.entries(R.todo).flatMap(([s, x]) => x.map((t) => [s, t])),
      K = [...R.known],
      pip = (n, k, max) =>
        `<div class="pips"><b>${n}</b> ${Array.from({ length: max }, (_, i) => B('pip', k + '|' + i, i < (c.used[k] || 0), i < (c.used[k] || 0) ? '×' : '', `aria-label="${E(n)} use ${i + 1}"`)).join('')}</div>`;
    return `<h2>Character sheet</h2>${td.length ? `<section><p><b>${td.length} thing${td.length > 1 ? 's' : ''} left to choose</b></p><div class="chips">${td.map(([s, t]) => B('go', s, null, E(t))).join('')}</div></section>` : '<p>Every choice is made. Select any bonus to roll it.</p>'}
 ${R.warn.map((w) => `<p class="warn" style="margin-top:10px">${E(w)}</p>`).join('')}
 <div class="chips" style="margin:16px 0">${B('dl', 'html', null, 'Download printable sheet')}${B('dl', 'json', null, 'Download character file')}${B('copy', '', null, 'Copy as text')}${B('adv', '0', adv == 0, 'Normal roll')}${B('adv', '1', adv == 1, 'Advantage')}${B('adv', '-1', adv == -1, 'Disadvantage')}</div>
 ${R.ws ? wild() : ''}
 <div class="abs">${AB.map(
   (a) =>
     `<div class="ab ${castOf(a).length ? 'cast' : ''}">${
       castOf(a).length
         ? `<div class="ct">Spellcasting<small>${castOf(a)
             .map((x) => (castL().length > 1 ? x.n + ': ' : '') + 'DC ' + x.dc + ', attack ' + sg(x.atk))
             .filter((t, i, l) => l.indexOf(t) == i)
             .join('<br>')}</small></div>`
         : ''
     }<b>${ABN[a]}</b><span class="m">${sg(X.m[a])}</span><p class="dim">Score ${X.ab[a]}${R.form && AB.indexOf(a) < 3 ? ', ' + E(R.form.n.toLowerCase()) : ''}</p>${B('d20', ABN[a] + ' check|' + X.m[a], null, 'Check')} ${B('d20', ABN[a] + ' save|' + X.sv[a], null, 'Save ' + sg(X.sv[a]) + (X.ps.has(a) ? ' ●' : ''))}</div>`,
 ).join('')}</div>
 <div class="two"><section class="grp"><h3>Hit points</h3><div class="hpb"><b>${hp}</b> of ${R.hp}${c.tmp ? ` <span>+${c.tmp} temporary</span>` : ''}<input type="number" id="hpn" value="1" min="0" max="999" aria-label="Amount">${B('hp', '-1', null, 'Damage')}${B('hp', '1', null, 'Heal')}${B('hp', 't', null, 'Temporary')}</div><p style="margin-top:10px">Hit dice ${R.hdt}. ${B('srest', '', null, 'Short rest')} ${B('rest', '', null, 'Long rest')} ${B('d20', 'Initiative|' + X.init, null, 'Roll initiative ' + sg(X.init))} ${B('d20', 'Death save|0', null, 'Death save')}</p>
 ${R.res.map(([n, v]) => (typeof v == 'string' ? `<p><b>${E(n)}</b> ${E(v)}</p>` : / charges$/.test(n) ? `<div class="pips"><b>${E(n)}</b> ${left(n)} of ${v} left ${B('chg', n + '|1', null, 'Spend one', left(n) ? '' : 'disabled')} ${B('chg', n + '|-1', null, 'Put one back', left(n) < v ? '' : 'disabled')}</div>` : v > 10 ? `<p><b>${E(n)}</b> ${left(n)} of ${v} left</p>` : pip(n, n, v))).join('')}${R.slots ? R.slots.map((n, i) => (n ? pip('Level ' + (i + 1) + ' slots', 's' + (i + 1), n) : '')).join('') : ''}${R.pact ? R.pact.map((n, i) => (n ? pip('Pact slots, level ' + (i + 1), 'p' + (i + 1), n) : '')).join('') : ''}</section>
 <section class="grp"><h3>Skills</h3><div class="sk">${SK.map((s) => B('d20', s + '|' + X.sk[s], null, `<span class="${(X.pk || R.skills).has(s) ? 'p' : ''}">${s}${R.exp.has(s) ? ' ●●' : (X.pk || R.skills).has(s) ? ' ●' : ''}</span><b>${sg(X.sk[s])}</b>`)).join('')}</div><p class="dim" style="margin-top:8px">Passive Perception ${X.pp}</p></section></div>
 ${turnV()}
 <section class="grp"><h3>Attacks${R.form ? ` <span class="cnt">${E(R.form.n)} form</span>` : ''}</h3>${atk(X.at)}</section>
 ${R.comp.map(([n, l]) => `<section class="grp"><h3>${n}</h3><dl>${l.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section>`).join('')}
 ${
   K.length || c.cx.some((x) => x.k == 'Spell')
     ? `<section class="grp"><h3>Spells ${R.form ? '<span class="cnt">Can’t cast in this form</span>' : ''} ${castL()
         .map((x) => `<span class="cnt">${x.n} DC ${x.dc}, attack ${sg(x.atk)}</span>`)
         .join(
           ' ',
         )}</h3>${K.length ? `<p>${B('rules', K.every(([n]) => !rulesOf(n) || q['d:r:' + n]) ? '' : '1', null, K.every(([n]) => !rulesOf(n) || q['d:r:' + n]) ? 'Hide all spell rules' : 'Show all spell rules')}</p>` : ''}<dl class="spl">${K.sort(
         (a, b) => R.SPELL[a[0]][1] - R.SPELL[b[0]][1] || a[0].localeCompare(b[0]),
       )
         .map(([n, x]) => spd(n, x))
         .join('')}${own('Spell')}</dl></section>`
     : ''
 }
 ${magicSheet(R)}<section class="grp"><h3>Features and traits</h3>${feats(1)}</section>
 <div class="two"><section class="grp"><h3>Proficiencies</h3><p><b>Armour</b> ${[...R.arm].join(', ') || 'none'}</p><p><b>Weapons</b> ${E(R.weText)}</p><p><b>Tools</b> ${E([...R.tools.keys()].join(', ') || 'none')}</p><p><b>Languages</b> ${E(R.langs.join(', '))}</p>${R.rs.length ? `<p><b>Resistances</b> ${E(R.rs.join(', '))}</p>` : ''}${R.dv ? `<p><b>Darkvision</b> ${R.dv} ft.</p>` : ''}</section>
 <section class="grp"><h3>Belongings</h3><p>${E(
   R.inv
     .filter((i) => !i.mg)
     .map((i) => (i.q > 1 ? i.q + ' ' : '') + i.n + (i.b ? ' +' + i.b : ''))
     .join(', ') || 'Nothing yet',
 )}</p>${carriedText(c) ? `<p><b>Magic</b> ${E(carriedText(c))}</p>` : ''}<dl>${own('Item')}</dl><p><b>${R.gold} gp</b></p></section></div>
 <section class="grp rests"><h3>Short rests</h3><p>${RESTI}</p><dl>${rests(R, c)
   .map(([a, b]) => `<div><dt>${E(a)}</dt><dd>${E(b)}</dd></div>`)
   .join('')}</dl><p>${RESTL}</p></section>
 ${
   Object.entries(DET).some(([k]) => c.det[k])
     ? `<section class="grp"><h3>Story</h3><dl>${Object.entries(DET)
         .filter(([k]) => c.det[k])
         .map(([k, l]) => `<div><dt>${l}</dt><dd>${E(c.det[k])}</dd></div>`)
         .join('')}</dl></section>`
     : ''
 }`;
  },
};
const DET = {
  al: 'Alignment',
  pro: 'Pronouns',
  age: 'Age',
  ht: 'Height',
  wt: 'Weight',
  eyes: 'Eyes',
  hair: 'Hair',
  skin: 'Skin',
  faith: 'Faith',
  player: 'Player',
  look: 'Appearance',
  pers: 'Personality',
  ideal: 'Ideals',
  bond: 'Bonds',
  flaw: 'Flaws',
  back: 'Backstory',
  ally: 'Allies and enemies',
  notes: 'Notes',
};
const atk = (l) =>
  `<div class="scroll"><table><thead><tr><th>Attack</th><th>To hit</th><th>Damage</th><th>Notes</th></tr></thead><tbody>${l.map((a) => `<tr><td><b>${E(a.n)}</b></td><td>${a.hit == null ? E(a.dc) : B('d20', a.n + '|' + a.hit, null, sg(a.hit))}</td><td>${B('dmg', a.n + '|' + a.d + '|' + a.b, null, dt(a))} ${E(a.t.toLowerCase())}${E(attackNotes(a))}${a.v ? ' ' + B('dmg', a.n + ' two-handed|' + a.v + '|' + a.b, null, a.v + (a.b ? sg(a.b) : '')) : ''}${a.x2 ? ' plus ' + B('dmg', a.n + ' ' + a.x2[1].toLowerCase() + '|' + a.x2[0] + '|0', null, a.x2[0]) + ' ' + a.x2[1].toLowerCase() : ''}</td><td class="dim">${E([a.rg, a.p, a.x && (R.form || a.x.endsWith('.') ? a.x : 'Mastery: ' + a.x)].filter(Boolean).join('; '))}</td></tr>`).join('')}</tbody></table></div>`;
// a beast's block as it plays for this character
function block(F) {
  const b = F.b,
    sk = SK.filter((s) => F.pk.has(s)),
    kv = (k, v) => (v ? `<p><b>${k}</b> ${v}</p>` : '');
  return `<div class="sb"><p class="dim">${E(b.sz)} beast shape, challenge rating ${crT(b.cr)}</p><p><b>AC</b> ${F.ac} &nbsp; <b>Speed</b> ${E(spT(b))} &nbsp; <b>Initiative</b> ${sg(F.init)} &nbsp; <b>HP</b> yours, plus ${R.wsTmp} temporary</p>
 <div class="scroll"><table class="st"><thead><tr><th></th>${AB.map((a) => `<th>${a.toUpperCase()}</th>`).join('')}</tr></thead><tbody><tr><th>Score</th>${AB.map((a, i) => `<td>${F.ab[a]}${i > 2 ? '*' : ''}</td>`).join('')}</tr><tr><th>Bonus</th>${AB.map((a) => `<td>${sg(F.m[a])}</td>`).join('')}</tr><tr><th>Save</th>${AB.map((a) => `<td>${sg(F.sv[a])}</td>`).join('')}</tr></tbody></table></div><p class="dim">* Your own score</p>
 ${kv('Skills', sk.map((s) => s + ' ' + sg(F.sk[s])).join(', '))}${kv('Senses', E([b.se, 'Passive Perception ' + F.pp].filter(Boolean).join(', ')))}
 ${b.tr.map((t) => `<p><b>${E(t[0])}${t[2] ? ` <small>${t[2].toLowerCase()}</small>` : ''}</b> ${E(t[1])}</p>`).join('')}${b.at.length ? atk(F.at) : ''}</div>`;
}
const WS = () => [
  [
    'Changing',
    'Bonus action. Spend one use to take a form you know, and gain ' + R.wsTmp + ' temporary hit points.',
  ],
  [
    'How long',
    'Up to ' +
      R.wsHrs +
      ' hour' +
      (R.wsHrs > 1 ? 's' : '') +
      '. It ends early if you change again, are incapacitated or die, or you can end it as a bonus action.',
  ],
  [
    'You keep',
    'Your hit points and hit dice, Intelligence, Wisdom and Charisma, creature type, class features, languages, feats and memories.',
  ],
  [
    'You take',
    'The beast’s other statistics, such as Strength, Dexterity, Constitution, armour class, speed, senses and attacks.',
  ],
  [
    'Proficiencies',
    'You keep your skills and saves with your own proficiency bonus, and add the beast’s. If the beast’s number is higher, use that.',
  ],
  ['Spells', 'You can’t cast in beast form, but changing doesn’t break concentration.'],
  [
    'Equipment',
    'It falls to the ground, merges with you or is worn, as you choose. The form’s numbers here leave magic items out: your DM decides which still work. Worn items must fit the form, which your DM decides.',
  ],
  ['Uses', 'One use returns after a short rest, and all of them after a long rest.'],
];
const wsRules = () =>
  `<dl>${WS()
    .map(([a, b]) => `<div><dt>${a}</dt><dd>${E(b)}</dd></div>`)
    .join('')}</dl>`;
// ---- your turn: q.t holds what is spent this turn, c.used what is spent until a rest
const left = (n) => Math.max(0, (R.res.find((x) => x[0] == n)?.[1] || 0) - (c.used[n] || 0));
const pay = (x) => {
  if (x.soft && left(x.u) > 0) return [x.u, 1];
  if (x.u && !x.soft) return left(x.u) >= x.k ? [x.u, x.k] : null;
  if (!x.lv) return ['', 0];
  for (const [a, p] of [
    [R.pact, 'p'],
    [R.slots, 's'],
  ])
    for (let i = x.lv - 1; i < (a || []).length; i++)
      if (a[i] > (c.used[p + (i + 1)] || 0)) return [p + (i + 1), 1];
  return null;
};
const payT = (p) =>
  p && /^[sp]\d$/.test(p[0]) ? ` This used a level ${p[0][1]} ${p[0][0] == 'p' ? 'pact ' : ''}slot.` : '';
function nextV() {
  const t = q.t || {},
    b = R.turn.filter((x) => x.s == 'bonus'),
    ok = b.filter((x) => pay(x)),
    a = t.act,
    u = R.turn.find((x) => x.surge && pay(x)),
    l = [];
  if (!a && !t.bonus)
    return `<b>Start of your turn.</b> Pick one action${b.length ? ' and one bonus action, in either order,' : ''} and move up to ${R.form ? R.form.spd : R.spd} feet, split up however you like.`;
  if (a)
    l.push(
      `<b>Action used: ${E(a.n)}.</b>${a.n == 'Attack' ? ' Roll your ' + ['', 'attack', 'two attacks', 'three attacks', 'four attacks'][R.nAtk] + ' and check “When you hit”.' : /^Cast a spell/.test(a.n) && (R.slots || R.pact) ? ' Tick the slot you used under Hit points.' : ''}`,
    );
  if (t.bonus) l.push(`<b>Bonus action used: ${E(t.bonus.n)}.</b>${payT(t.bonus.p)}`);
  if (!a) l.push('You still have your action.');
  if (!t.bonus && b.length)
    l.push(
      ok.length
        ? `<b>Next, one bonus action:</b> ${ok.map((x) => E(x.n) + (x.cost ? ` (${E(x.cost)})` : '')).join(', ')}.`
        : 'You have no bonus action left to use.',
    );
  if (a && u) l.push('You can also use Action Surge for another action.');
  l.push(
    a && (t.bonus || !b.length)
      ? 'Use any movement you have left, then end your turn.'
      : 'You can still move if you have speed left.',
  );
  return l.join(' ');
}
function turnV() {
  const t = q.t || {},
    I = R.turn,
    fp = R.res.find((x) => x[0] == 'Focus points');
  return `<section class="grp turn"><h3>Your turn</h3><div class="next" role="status"><p>${nextV()}</p>${B('nturn', '', null, 'New turn')}</div>${fp ? `<p><b>Focus points: ${left(fp[0])} of ${fp[1]} left.</b> You spend them on the options marked with a focus point cost. They all come back after a short or long rest.</p>` : ''}
 ${Object.keys(SLOTN)
   .map((s) => {
     const l = I.filter((x) => x.s == s);
     if (!l.length) return '';
     const on = t[s],
       sl = /act|bonus/.test(s);
     return `<h4>${SLOTN[s]}${on ? ' <span class="cnt">used</span>' : ''}</h4><div class="opts">${l
       .map((x) => {
         const me = on && on.n == x.n,
           p = pay(x),
           can = p && !(on && sl && !me && !x.part),
           btn = !x.info && !x.nb && (sl || x.u);
         return `<div class="op${on && !me && sl && !x.part ? ' off' : ''}"><p><b>${E(x.n)}</b>${x.cost ? ` <span class="cost${x.cost == 'free' ? ' fr' : ''}">${E(x.cost)}</span>` : ''}${x.u && x.u != 'Focus points' ? ` <small class="dim">${left(x.u)} left</small>` : ''}</p><p>${E(x.t)}</p>${x.at || btn ? `<div>${btn ? B('use', x.s + '|' + x.n, sl ? me : null, me ? 'Used' : 'Use', (can || me ? '' : 'disabled') + ` aria-label="${me ? 'Take back' : 'Use'} ${E(x.n)}"`) : ''}${x.at ? ' ' + B('d20', x.at.n + '|' + x.at.hit, null, 'Hit ' + sg(x.at.hit)) + ' ' + B('dmg', x.at.n + '|' + x.at.d + '|' + x.at.b, null, 'Damage ' + dt(x.at)) + (x.x > 1 ? ` <small>Roll ${x.x} times</small>` : '') : ''}</div>` : ''}</div>`;
       })
       .join(
         '',
       )}</div>${s == 'act' ? `<p class="dim">${ANY}</p>` : s == 'bonus' && R.oneSlot ? '<p class="dim">You can spend only one spell slot per turn. If your bonus action uses one, use your action for a cantrip or something else.</p>' : ''}`;
   })
   .join('')}
 ${R.extra ? '<p class="dim">Your own additions and subclasses from other books aren’t sorted in here. Check them under Features.</p>' : ''}</section>`;
}
const wsLeft = () => (R.res.find((x) => x[0] == 'Wild Shape')?.[1] || 0) - (c.used['Wild Shape'] || 0);
const det = (k, t, b) =>
  `<details data-d="${E(k)}" ${q['d:' + k] ? 'open' : ''}><summary>${t}</summary>${b}</details>`;
function wild() {
  const n = wsLeft(),
    F = R.form;
  return `<section class="grp ${F ? 'wsx' : ''}"><h3>Wild Shape <span class="cnt">${n} use${n == 1 ? '' : 's'} left</span></h3>${F ? `<p><b>You are in ${E(F.n)} form.</b> The numbers, skills and attacks below are for this form.</p>` : R.forms.length ? '<p class="dim">Choose a form to transform. The whole sheet changes to match, and it spends one use.</p>' : ''}
 <div class="chips">${F ? B('unshape', '', null, 'Return to normal', 'class="pri"') : ''}${R.forms
   .filter((f) => f != F)
   .map((f) =>
     B('shape', f.n, null, `${E(f.n)}<small>AC ${f.ac}, ${E(spT(f.b))}</small>`, n < 1 ? 'disabled' : ''),
   )
   .join(
     '',
   )}${R.forms.length ? '' : B('go', 'skills', null, 'Choose your forms')}</div>${n < 1 && R.forms.length ? '<p style="margin-top:8px">No uses left. Rest, or clear a Wild Shape box under Hit points to get one back.</p>' : ''}
 ${F ? block({ ...F, at: [], b: { ...F.b, at: [] } }) : ''}
 ${R.forms
   .filter((f) => f != F)
   .map((f) => det(f.n, `${E(f.n)} stat block`, block(f)))
   .join('')}${det('rules', 'Wild Shape rules', wsRules())}</section>`;
}
const castL = () => [...R.casts, ...(R.lc && !R.casts.some((x) => x.a == R.lc.a) ? [R.lc] : [])],
  castOf = (a) => castL().filter((x) => x.a == a);
const dt = (a) => (a.d ? a.d + (a.b ? sg(a.b) : '') : String(Math.max(0, a.b)));
const spd = (n, x) => {
  const s = R.SPELL[n];
  return `<div><dt>${E(n)} <small>${E(x.src)}</small></dt><dd>${E(s[13])}<br><small>${E(spLine(s))} · ${s[6]}</small>${rulesOf(n) ? det('r:' + n, `Full rules<span class="vh"> for ${E(n)}</span>`, rul(n)) : ''}</dd></div>`;
};
const own = (k) =>
  c.cx
    .filter((x) => x.k == k)
    .map(
      (x) =>
        `<div><dt>${E(x.n)}${x.i ? ` <small>${E(x.i)}</small>` : ''}</dt><dd class="pre">${E(x.d)}</dd></div>`,
    )
    .join('');
const feats = (f) =>
  `<dl>${R.fe.map((x) => `<div><dt>${E(x[1])} <small>${x[4] ? E(x[4]) + ' ' : ''}level ${x[0]}${x[3] ? ', ' + E(x[3]) : ''}</small></dt><dd class="pre">${E(x[2])}</dd></div>`).join('')}${
    f
      ? R.opts.map((o) => `<div><dt>${E(o[0])}</dt><dd>${E(o[1])}</dd></div>`).join('') +
        R.feats
          .map(
            (o) =>
              `<div><dt>${E(o[0])} <small>feat, ${E(o[1].toLowerCase())}</small></dt><dd class="pre">${E(R.FT[o[0]][1])}</dd></div>`,
          )
          .join('') +
        (R.S
          ? R.S.tr
              .filter((t) => t.l <= R.L && t.d)
              .map((t) => `<div><dt>${E(t.n)} <small>species</small></dt><dd>${E(t.d)}</dd></div>`)
              .join('') +
            (R.lin
              ? `<div><dt>${E(c.lin)} <small>${E(R.S.ln.toLowerCase())}</small></dt><dd>${E(R.lin.d)}</dd></div>`
              : '')
          : '') +
        own('Feature') +
        own('Feat')
      : ''
  }</dl>`;
function shop() {
  const s = (q.gear || '').toLowerCase(),
    o = SRD.gear.filter(
      (g) =>
        (!q.gcat || g.c == q.gcat) && (g.n + ' ' + (g.p || '') + ' ' + (g.x || '')).toLowerCase().includes(s),
    ),
    n = q.all ? o : o.slice(0, 12);
  return `<table style="margin-top:12px"><tbody>${n.map((g) => `<tr><td><b>${E(g.n)}</b><br><small class="dim">${E([g.gp + ' gp', g.w && g.w + ' lb.', g.d && g.d + ' ' + g.t.toLowerCase(), g.p && g.p.join(', '), g.x && 'mastery ' + g.x, g.ac && (g.a == 'shield' ? '+2 AC' : g.a + ' armour, AC ' + g.ac), g.sd && 'noisy'].filter(Boolean).join(' · '))}</small></td><td style="text-align:right;padding-right:0">${B('buy', g.n, null, 'Buy')} ${B('get', g.n, null, 'Add free')}</td></tr>`).join('')}</tbody></table>${o.length > n.length ? `<p style="margin-top:10px">${B('more', '', null, 'Show all ' + o.length)}</p>` : o.length ? '' : '<p class="dim">Nothing matches that search.</p>'}`;
}
const magicPanel = () => itemsPanel(c, R, q, B),
  mag = () => itemSearch(q, B);
function head() {
  R = derive(c, brews);
  // What is chosen travels inside the character. What came in a file stays on offer after it is swapped for another.
  if (R.brewed) {
    const has = c.brew || [],
      keep = [
        ...R.brewed.map((b) => (has.includes(b) ? b : structuredClone(b))),
        ...has.filter((b) => !R.brewed.includes(b) && !brews.some((o) => o.id == b.id)),
      ];
    if (keep.length) c.brew = keep;
    else delete c.brew;
  }
  R.turn = turns(R, c);
  const x = R.C;
  document.documentElement.style.setProperty('--k', x.col);
  $('crest').innerHTML = crest(c.cls, c.sp, 1);
  $('name').textContent = c.name || 'Unnamed ' + x.n.toLowerCase();
  const bg = c.bg == 'Custom' ? c.cb.name || 'Custom' : c.bg,
    sp =
      c.sp == 'Custom'
        ? c.cs.name || 'Custom species'
        : /Elf|Gnome|Drow/.test(c.lin)
          ? c.lin
          : c.lin
            ? c.lin + ' ' + c.sp
            : c.sp;
  $('line').textContent =
    (example ? 'Example: ' : '') +
    ['Level ' + R.L, sp, R.CS.map((z) => z.C.n + (R.CS[1] ? ' ' + z.L : '')).join(' / ')]
      .filter(Boolean)
      .join(' ') +
    (R.sub ? ', ' + R.sub : '') +
    (bg ? ', ' + bg + ' background' : '') +
    (R.form ? '. In ' + R.form.n + ' form' : '');
  const X = R.form || R;
  $('stats').innerHTML = [
    ['Armour class', X.ac],
    ['Hit points', R.hp],
    ['Speed', X.spd],
    ['Initiative', sg(X.init)],
    ['Proficiency', sg(R.pb)],
    ...(R.dc ? [['Spell DC', R.dc]] : []),
  ]
    .map(([a, b]) => `<div><b>${b}</b>${a}</div>`)
    .join('');
  $('b-undo').disabled = !past.length;
  $('b-fill').disabled = !R.left;
  const nav = $('steps'),
    sl = nav.scrollLeft;
  nav.innerHTML = STEPS.map(([k, n]) => {
    const l = (R.todo[k] || []).length;
    return `<button id="s-${k}" data-a="go" data-v="${k}" ${k == step ? 'aria-current="step"' : ''}>${n}${k == 'sheet' ? '' : l ? `<i aria-label="${l} left">${l}</i>` : '<i aria-label="done">✓</i>'}</button>`;
  }).join('');
  nav.scrollLeft = sl;
}
function draw() {
  const f = document.activeElement,
    fid = f?.id,
    fa = f?.dataset?.a,
    fv = f?.dataset?.v;
  head();
  const i = STEPS.findIndex((s) => s[0] == step);
  $('main').innerHTML =
    (c.brew || [])
      .filter((b) => newerBrew(b, brews))
      .map(
        (b) =>
          `<p class="newer">You have changed ${E(b.name)} since. ${B('bnew', b.id, null, 'Update to the newest version', `aria-label="Update ${E(b.name)} to the newest version"`)}</p>`,
      )
      .join('') +
    V[step]() +
    `<div class="end">${i ? B('go', STEPS[i - 1][0], null, 'Back') : '<span></span>'}${STEPS[i + 1] ? B('go', STEPS[i + 1][0], null, 'Next: ' + STEPS[i + 1][1], 'class="pri"') : ''}</div>`;
  const e =
    (fid && $(fid)) ||
    (fa && [...document.querySelectorAll(`[data-a="${fa}"]`)].find((b) => b.dataset.v == fv));
  if (e && e != document.activeElement) e.focus({ preventScroll: true });
}
function go(s) {
  step = s;
  draw();
  const n = $('steps'),
    b = $('s-' + s);
  n.scrollLeft = b.offsetLeft - n.clientWidth / 2 + b.offsetWidth / 2;
  if (n.getBoundingClientRect().top <= 0 || scrollY > n.offsetTop) scrollTo(0, $('top').offsetHeight);
}
// ---- dice
const die = (n) => 1 + Math.floor(Math.random() * n);
let rt;
function show(t, v, d) {
  const e = $('roll');
  e.hidden = false;
  e.textContent = t + ' ';
  const b = document.createElement('b');
  b.textContent = v;
  e.append(b, ' ' + d);
  clearTimeout(rt);
  rt = setTimeout(() => (e.hidden = true), 6000);
}
const d20 = (t, m) => {
  const a = die(20),
    b = die(20),
    r = adv > 0 ? Math.max(a, b) : adv < 0 ? Math.min(a, b) : a;
  show(
    t,
    r + m,
    `(d20: ${adv ? a + ' and ' + b : a}${m ? ', ' + sg(m) : ''})${r == 20 ? ' Natural 20!' : r == 1 ? ' Natural 1.' : ''}`,
  );
};
// ---- exports
const wsText = (F) => [
  ['AC', F.ac + ', speed ' + spT(F.b) + ', initiative ' + sg(F.init)],
  [
    'Scores',
    AB.map((a) => a.toUpperCase() + ' ' + F.ab[a] + ' (' + sg(F.m[a]) + ', save ' + sg(F.sv[a]) + ')').join(
      ', ',
    ),
  ],
  [
    'Skills',
    SK.filter((s) => F.pk.has(s))
      .map((s) => s + ' ' + sg(F.sk[s]))
      .join(', '),
  ],
  ['Senses', [F.b.se, 'Passive Perception ' + F.pp].filter(Boolean).join(', ')],
  ...F.b.tr.map((t) => [t[0] + (t[2] ? ' (' + t[2].toLowerCase() + ')' : ''), t[1]]),
  ...F.at.map((a) => [
    a.n,
    (a.hit == null ? a.dc : sg(a.hit)) +
      ', ' +
      a.rg +
      ', ' +
      dt(a) +
      ' ' +
      a.t.toLowerCase() +
      (a.x2 ? ' plus ' + a.x2.join(' ').toLowerCase() : '') +
      '. ' +
      a.x,
  ]),
];
function text() {
  const l = [
    c.name || 'Unnamed',
    $('line').textContent,
    '',
    `AC ${R.ac} | HP ${R.hp} | Speed ${R.spd} ft. | Initiative ${sg(R.init)} | Proficiency ${sg(R.pb)}`,
    AB.map((a) => a.toUpperCase() + ' ' + R.ab[a] + ' (' + sg(R.m[a]) + ')').join('  '),
    'Saves: ' + AB.map((a) => a.toUpperCase() + ' ' + sg(R.sv[a])).join(', '),
    'Skills: ' + [...R.skills.keys()].map((s) => s + ' ' + sg(R.sk[s])).join(', '),
    'Languages: ' + R.langs.join(', '),
    'Tools: ' + [...R.tools.keys()].join(', '),
    '',
    'ATTACKS',
    ...R.at.map((a) => `${a.n}: ${a.hit == null ? a.dc : sg(a.hit)}, ${dt(a)} ${a.t}${attackNotes(a)}`),
  ];
  for (const [n, x] of R.comp) l.push('', n.toUpperCase(), ...x.map((y) => y.join(': ')));
  for (const F of R.forms)
    l.push('', 'WILD SHAPE: ' + F.n.toUpperCase(), ...wsText(F).map((x) => x.join(': ')));
  if (R.known.size)
    l.push(
      '',
      R.dc ? `SPELLS (DC ${R.dc}, attack ${sg(R.atk)})` : 'SPELLS',
      ...[...R.known.keys()].map((n) => `${n}: ${spLine(R.SPELL[n])}`),
    );
  l.push(
    '',
    'FEATURES',
    ...R.fe.map((f) => f[1] + ': ' + f[2]),
    ...R.opts.map((f) => f.join(': ')),
    ...R.feats.map((f) => f[0] + ': ' + R.FT[f[0]][1]),
    ...c.cx.map((x) => x.n + ' (' + [x.k, x.i].filter(Boolean).join(', ') + '): ' + x.d),
    '',
    'EQUIPMENT',
    R.inv
      .filter((i) => !i.mg)
      .map((i) => (i.q > 1 ? i.q + ' ' : '') + i.n + (i.b ? ' +' + i.b : ''))
      .concat(carriedText(c) || [])
      .join(', '),
    R.gold + ' gp',
    '',
    ...Object.entries(DET)
      .filter(([k]) => c.det[k])
      .map(([k, n]) => n + ': ' + c.det[k]),
  );
  return l.join('\n');
}
const LIC =
  'Includes material from the System Reference Document 5.2.1 by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd, licensed under CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/legalcode). Features are condensed; spell rules are quoted, with “DM” for “GM” and stat blocks laid out again. Spells that are not in that document are described in our own words.';
// Headings that only say "you made a choice": the printout shows the choice itself instead.
const CHOICE = new Set([
  'Ability Score Improvement',
  'Epic Boon',
  'Eldritch Invocations',
  'Metamagic',
  'Fighting Style',
  'Additional Fighting Style',
]);
function page() {
  const kn = [...R.known.keys()].sort((a, b) => R.SPELL[a][1] - R.SPELL[b][1] || a.localeCompare(b)),
    T = (h, r) =>
      r.length
        ? `<h2>${h}</h2><ul>${r.map((x) => `<li><b>${E(x[0])}</b> ${x[2] ? E(x[1]).replace(/\n/g, '<br>') : E(x[1])}</li>`).join('')}</ul>`
        : '',
    // Entries from other books keep their line breaks.
    cx = (f) => c.cx.filter(f).map((x) => [x.n + (x.i ? ' (' + x.i + ')' : ''), x.d, 1]);
  return (
    `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>${E(c.name || 'Character')}</title><style>body{font:11pt/1.35 Georgia,serif;margin:14mm;color:#000}h1{margin:0}h2{font-size:13pt;border-bottom:2px solid;margin:14px 0 6px;break-after:avoid}table{width:100%;border-collapse:collapse}td{border:1px solid;padding:6px;text-align:center}td b{display:block;font-size:17pt}ul{columns:2;list-style:none;padding:0;margin:0}li{break-inside:avoid;margin-bottom:4px}small{font-size:8pt}h3{font-size:11.5pt;margin:10px 0 3px;break-after:avoid}p{white-space:pre-wrap}.rests p{margin:4px 0}.sr{break-before:page}.cols{columns:2;column-gap:8mm;font-size:9.5pt}.cols h3{font-size:11.5pt;margin:10px 0 0;break-after:avoid}.cols p{margin:0 0 4px;white-space:normal}.cols .li{margin-left:10px}.cols td,.cols th{font-size:8.5pt;padding:2px 4px;text-align:left;border:1px solid}.cols td b{display:inline;font-size:inherit}</style><h1>${E(c.name || 'Unnamed')}</h1><div>${E($('line').textContent)}</div><h2>Abilities</h2><table><tr>${AB.map((a) => `<td${castOf(a).length ? ' style="border:3px solid"' : ''}>${ABN[a]}${castOf(a).length ? ' (spellcasting)' : ''}<b>${sg(R.m[a])}</b>${R.ab[a]}, save ${sg(R.sv[a])}</td>`).join('')}</tr></table><table style="margin-top:8px"><tr>${[['Armour class', R.ac], ['Max HP', R.hp], ['Current HP', '&nbsp;'], ['Speed', R.spd], ['Initiative', sg(R.init)], ['Proficiency', sg(R.pb)], ['Passive Perception', R.pp], ...(R.dc ? [['Spell DC', R.dc]] : [])].map(([a, b]) => `<td>${a}<b>${b}</b></td>`).join('')}</tr></table>` +
    T(
      'Skills',
      SK.map((s) => [
        sg(R.sk[s]),
        s + (R.exp.has(s) ? ' (expertise)' : R.skills.has(s) ? ' (proficient)' : ''),
      ]),
    ) +
    T(
      'Attacks',
      R.at.map((a) => [
        a.n,
        (a.hit == null ? a.dc : sg(a.hit)) +
          ', ' +
          dt(a) +
          ' ' +
          a.t +
          attackNotes(a) +
          (a.x ? ', ' + a.x : ''),
      ]),
    ) +
    `<h2>Your turn</h2><p style="margin:0">Each turn: move up to ${R.spd} feet, take one action and one bonus action, in any order. Between turns you have one reaction.</p>` +
    Object.keys(SLOTN)
      .map((s) => {
        const l = R.turn.filter((x) => x.s == s);
        return l.length
          ? `<h3>${SLOTN[s]}</h3><ul>${l.map((x) => `<li><b>${E(x.n)}</b>${x.cost ? ` <i>(${E(x.cost)})</i>` : ''} ${E(x.t)}${x.at ? ` To hit ${sg(x.at.hit)}, damage ${dt(x.at)}.` : ''}</li>`).join('')}</ul>${s == 'act' ? `<p style="margin:4px 0"><small>${ANY}</small></p>` : ''}`
          : '';
      })
      .join('') +
    R.comp.map(([n, l]) => T(n, l)).join('') +
    R.forms.map((F) => T('Wild Shape: ' + E(F.n), wsText(F))).join('') +
    T('Resources', [
      ...R.res.map(([a, b]) => [a, b]),
      ...(R.slots || []).map((n, i) => ['Level ' + (i + 1) + ' slots', n]).filter((x) => x[1]),
      ...(R.pact || []).map((n, i) => ['Pact slots, level ' + (i + 1), n]).filter((x) => x[1]),
    ]) +
    T('Spells', [...kn.map((n) => [n, spLine(R.SPELL[n])]), ...cx((x) => x.k == 'Spell')]) +
    (kn.length ? '<p><small>Full rules for each spell are at the end.</small></p>' : '') +
    T('Features', [
      ...R.fe.filter((f) => !CHOICE.has(f[1])).map((f) => [f[1], f[2], 1]),
      ...R.opts,
      ...R.feats.filter((f) => !CHOICE.has(f[0])).map((f) => [f[0], R.FT[f[0]][1], 1]),
      ...(R.S ? R.S.tr.filter((t) => t.l <= R.L).map((t) => [t.n, t.d]) : []),
      ...cx((x) => x.k != 'Spell'),
    ]) +
    T('Proficiencies', [
      ['Languages', R.langs.join(', ')],
      ['Tools', [...R.tools.keys()].join(', ')],
      ['Weapons', R.weText],
      ['Armour', [...R.arm].join(', ') || 'none'],
    ]) +
    T('Magic items', magicPage(R)) +
    T('Equipment', [
      ...R.inv.filter((i) => !i.mg).map((i) => [i.q + ' ×', i.n + (i.b ? ' +' + i.b : '')]),
      ['Gold', R.gold + ' gp'],
    ]) +
    T(
      'Story',
      Object.entries(DET)
        .filter(([k]) => c.det[k])
        .map(([k, n]) => [n, c.det[k]]),
    ) +
    `<section class="rests"><h2>Short rests</h2><p>${RESTI}</p><p><b>Hit dice used</b> ${R.CS.map((z) => `d${z.C.hd}: ${'☐ '.repeat(z.L)}`).join('&nbsp; ')}</p>${T('', rests(R, c)).replace('<h2></h2>', '')}<p>${RESTL}</p></section>` +
    (kn.length
      ? `<section class="sr"><h2>Spell rules</h2><p>${castL()
          .map((x) => `${E(x.n)}: spell save DC ${x.dc}, spell attack ${sg(x.atk)}`)
          .join(
            '. ',
          )}</p><div class="cols">${kn.map((n) => `<article><h3>${E(n)}</h3><p><small>${E(spLine(R.SPELL[n]))} · ${R.SPELL[n][6]}</small></p>${rul(n) || `<p>${E(R.SPELL[n][13])}</p>`}</article>`).join('')}</div></section>`
      : '') +
    `<p><small>${LIC}</small></p></html>`
  );
}
async function dlsave(k) {
  const n =
    (c.name || 'character')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'character';
  download(
    n + '.' + k,
    k == 'json' ? JSON.stringify(c, null, 1) : page(),
    k == 'json' ? 'application/json' : 'text/html',
  );
}
// ---- roster
let sure = '';
function roster() {
  const d = $('dlg'),
    l = list();
  d.innerHTML = `<h2>Your characters</h2>${l.length ? l.map((x) => `<div class="ch">${B('open', x.id, x.id == c.id, `<b>${E(x.name || 'Unnamed')}</b><br><small>${E(x.sp)} ${E(CL[x.cls]?.n)} ${E(x.lvl)}${CL[x.c2] ? ' / ' + CL[x.c2].n + ' ' + E(x.l2) : ''}</small>`)}${B('dup', x.id, null, 'Copy')}${B('del', x.id, null, sure == x.id ? 'Really delete?' : 'Delete')}</div>`).join('') : '<p>Nothing saved yet. Your first change saves automatically.</p>'}<h4>Import</h4><label>Character file<input type="file" id="imp" accept=".json,application/json"></label><p id="impm" role="status"></p><p style="margin-top:16px">${B('close', '', null, 'Close')}</p>`;
  if (!d.open) d.showModal();
}
const fresh = () => {
  mark();
  c = blank();
  q = {};
  step = 'class';
  example = false;
  draw();
  save();
  scrollTo(0, 0);
};
const set = (p, v) => {
  const [a, b] = p.split('.');
  b ? (c[a][b] = v) : (c[a] = v);
};
const typedX = () => {
  const n = $('xn').value.trim();
  if (!n) return void $('xn').focus();
  return { k: $('xk').value, n, d: $('xd').value.trim(), i: $('xi').value.trim() };
};
const A = {
  go,
  cls: (v) =>
    change(() => {
      if (v != c.cls) {
        c.cls = v;
        c.own = '';
        c.pk = 0;
        c.armor = '';
        c.hp = null;
        c.used = {};
      }
    }),
  sub: (v) =>
    change(() => {
      const [o, n] = v.split('|');
      c[o] = n;
    }),
  bg: (v) => change(() => (c.bg = v)),
  sp: (v) =>
    change(() => {
      c.sp = v;
      c.lin = '';
      c.size = '';
    }),
  lin: (v) => change(() => (c.lin = v)),
  size: (v) => change(() => (c.size = v)),
  rules: (v) => {
    for (const n of R.known.keys()) q['d:r:' + n] = !!v;
    draw();
  },
  pick: (v) =>
    change(() => {
      const i = v.indexOf('|'),
        g = R.groups.find((g) => g.id == v.slice(0, i)),
        x = v.slice(i + 1),
        p = c.p[g.id] || [];
      c.p[g.id] = p.includes(x) ? p.filter((y) => y != x) : g.n == 1 ? [x] : [...p, x];
    }),
  met: (v) =>
    change(() => {
      if (v == c.met) return;
      c.met = v;
      if (v != 'man') for (const a of AB) c.base[a] = v == 'buy' ? 8 : 0;
    }),
  reroll: () =>
    change(() => {
      c.pool = Array.from({ length: 6 }, () => {
        const d = [1, 2, 3, 4].map(() => die(6)).sort();
        return d[1] + d[2] + d[3];
      }).sort((a, b) => b - a);
      for (const a of AB) c.base[a] = 0;
    }),
  up: (v) => change(() => c.base[v]++),
  dn: (v) => change(() => c.base[v]--),
  bm: (v) => change(() => (c.bm = v)),
  pk: (v) =>
    change(() => {
      c.pk = +v;
      c.armor = '';
    }),
  bpk: (v) => change(() => (c.bpk = +v)),
  buy: (v) => change(() => add(v, 0)),
  get: (v) => change(() => add(v, 1)),
  rm: (v) => change(() => c.items.splice(+v, 1)),
  more() {
    q.all = 1;
    $('g-gear').innerHTML = shop();
  },
  mmore() {
    q.mall = 1;
    $('g-magic').innerHTML = mag();
  },
  madd: (v) => change(() => addItem(c, R, v)),
  mrm: (v) => change(() => c.carried.splice(+v, 1)),
  mnew: (v) =>
    change(() => {
      const x = newest(c.carried[v]);
      if (x) updateCarried(c, +v, x);
    }),
  bnew: (v) =>
    change(() =>
      updateBrew(
        c,
        brews.find((b) => b.id == v),
      ),
    ),
  mworn: (v) =>
    change(() => {
      const x = c.carried[v];
      x.worn = !x.worn;
    }),
  matt: (v) =>
    change(() => {
      const x = c.carried[v];
      x.attuned = !x.attuned;
    }),
  chg(v) {
    const i = v.lastIndexOf('|'),
      k = v.slice(0, i),
      n = +v.slice(i + 1);
    change(() => {
      c.used[k] = Math.max(0, Math.min(R.res.find((x) => x[0] == k)[1], (c.used[k] || 0) + n));
    });
  },
  rname: () => change(() => (c.name = randName())),
  al: (v) => change(() => (c.det.al = c.det.al == v ? '' : v)),
  xadd() {
    const x = typedX();
    if (x) change(() => c.cx.push(x));
  },
  // Without a place this closes the form.
  xed(v) {
    const was = q.xe;
    q.xe = v === '' ? null : +v;
    draw();
    $(v === '' ? 'xe-' + was : 'xn').focus();
  },
  xsave(v) {
    const x = typedX();
    if (!x) return;
    q.xe = null;
    change(() => (c.cx[v] = { ...c.cx[v], ...x }));
    $('xe-' + v).focus();
  },
  xrm: (v) =>
    change(() => {
      c.cx.splice(+v, 1);
      q.xe = null;
    }),
  adv(v) {
    adv = +v;
    draw();
  },
  d20(v) {
    const i = v.lastIndexOf('|');
    d20(v.slice(0, i), +v.slice(i + 1));
  },
  dmg(v) {
    const [, n, d, b] = /^(.*)\|(.*)\|(.*)$/s.exec(v); // a name may have a | of its own
    if (!d) return show(n + ' damage', Math.max(0, +b), '');
    const [x, y] = d.split('d').map(Number),
      r = Array.from({ length: x }, () => die(y));
    show(
      n + ' damage',
      Math.max(0, r.reduce((a, z) => a + z, 0) + +b),
      `(${r.join(' + ')}${+b ? ', ' + sg(+b) : ''})`,
    );
  },
  hp(v) {
    const n = Math.max(0, Math.floor(+$('hpn').value) || 0);
    change(() => {
      let h = c.hp == null ? R.hp : Math.min(R.hp, c.hp);
      if (v == 't') c.tmp = Math.max(c.tmp, n);
      else if (v == '1') c.hp = Math.min(R.hp, h + n);
      else {
        const t = Math.min(c.tmp, n);
        c.tmp -= t;
        c.hp = Math.max(0, h - (n - t));
        if (!c.hp) c.form = '';
      }
    });
  },
  shape: (v) => {
    if (wsLeft() < 1) return;
    (q.t || (q.t = {})).bonus = { n: 'Wild Shape', p: ['', 0] };
    change(() => {
      c.form = v;
      c.used['Wild Shape'] = (c.used['Wild Shape'] || 0) + 1;
      c.tmp = Math.max(c.tmp, R.wsTmp);
    });
    show(v + ' form.', '', 'You gain ' + R.wsTmp + ' temporary hit points.');
  },
  unshape: () => change(() => (c.form = '')),
  nturn() {
    q.t = {};
    draw();
  },
  use(v) {
    const i = v.indexOf('|'),
      s = v.slice(0, i),
      x = R.turn.find((y) => y.s == s && y.n == v.slice(i + 1)),
      t = q.t || (q.t = {});
    if (!x) return;
    const slot = /act|bonus/.test(s) && !x.part;
    if (slot && t[s]) {
      if (t[s].n != x.n) return;
      const p = t[s].p;
      delete t[s];
      return p[1] ? change(() => (c.used[p[0]] = Math.max(0, (c.used[p[0]] || 0) - p[1]))) : draw();
    }
    const p = pay(x);
    if (!p) return;
    if (slot) t[s] = { n: x.n, p };
    if (x.surge) delete t.act;
    if (x.part && s == 'act' && !t.act) t.act = { n: 'Attack', p: ['', 0] };
    if (p[1])
      change(() => {
        c.used[p[0]] = (c.used[p[0]] || 0) + p[1];
        if (x.fill) c.used[x.fill] = 0;
      });
    else draw();
  },
  srest: () =>
    change(() => {
      q.t = {};
      const u = c.used;
      for (const k of [...SRALL(R), ...Object.keys(u).filter((k) => /^p\d$/.test(k))]) delete u[k];
      for (const k of SRONE) if (u[k]) u[k]--;
    }),
  rest: () =>
    change(() => {
      q.t = {};
      c.form = '';
      c.hp = null;
      c.tmp = 0;
      c.used = usedAfterLongRest(R, c.used);
    }),
  pip: (v) =>
    change(() => {
      const [k, i] = v.split('|'),
        u = c.used[k] || 0;
      c.used[k] = +i < u ? +i : +i + 1;
    }),
  async copy() {
    try {
      await navigator.clipboard.writeText(text() + '\n\n' + LIC);
      show('Copied to your clipboard.', '', '');
    } catch {
      show('Copying was blocked by the browser.', '', '');
    }
  },
  dl: dlsave,
  open: (v) => open(all[v]),
  dup(v) {
    const n = norm(all[v]);
    n.id = uid();
    n.name = (n.name || 'Unnamed') + ' copy';
    open(n);
    save();
  },
  del(v) {
    if (sure != v) {
      sure = v;
      return roster();
    }
    sure = '';
    delete all[v];
    store(v);
    if (v == c.id) {
      const n = list()[0];
      if (n) c = norm(n);
      else c = blank();
      past = [];
      draw();
    }
    roster();
  },
  close() {
    $('dlg').close();
  },
};
const add = (n, free) => {
  const e = c.items.find((i) => i.n == n && !i.b && !!i.free == !!free);
  e ? e.q++ : c.items.push({ n, q: 1, b: 0, free });
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (b && !b.disabled) A[b.dataset.a](b.dataset.v);
});
$('b-roster').onclick = () => {
  sure = '';
  roster();
};
$('b-new').onclick = fresh;
$('b-fill').onclick = () => change(() => fillRest(c));
$('b-rand').onclick = () => {
  if (!example) save();
  mark();
  const l = c.lvl;
  c = blank();
  c.lvl = l;
  c.cls = rnd(Object.keys(CL));
  c.sp = rnd(Object.keys(SPE));
  fillRest(c);
  draw();
  save();
};
$('b-undo').onclick = () => {
  if (!past.length) return;
  c = norm(JSON.parse(past.pop()));
  draw();
  save();
};
let typing = 0;
const typed = () => {
  if (!typing) {
    mark();
    typing = 1;
  }
};
document.addEventListener(
  'toggle',
  (e) => {
    const t = e.target,
      k = t.dataset?.d,
      n = t.dataset?.r;
    if (k) q['d:' + k] = t.open;
    if (n && t.open && t.children.length < 2) t.insertAdjacentHTML('beforeend', rul(n));
  },
  true,
);
document.addEventListener('focusout', () => (typing = 0));
document.addEventListener('input', (e) => {
  const t = e.target,
    d = t.dataset;
  if (t.id == 'lvl' || t.id == 'l2') {
    typed();
    c[t.id] = +t.value;
    $(t.id + 'n').textContent = t.value;
    head();
    return;
  }
  if (d.q) {
    q[d.q] = t.value;
    if (d.q == 'gear') ((q.all = 0), ($('g-gear').innerHTML = shop()));
    else if (d.q == 'magic') ((q.mall = 0), ($('g-magic').innerHTML = mag()));
    else {
      const n = document.createElement('div');
      n.innerHTML = chips(R.groups.find((g) => g.id == d.q));
      $('g-' + d.q).innerHTML = n.querySelector('#g-' + d.q).innerHTML;
    }
    return;
  }
  if (d.f) {
    typed();
    set(d.f, t.type == 'number' ? +t.value || 0 : t.value);
    head();
    save();
  }
});
document.addEventListener('change', (e) => {
  const t = e.target,
    d = t.dataset;
  if (d.mb) {
    change(() => (c.carried[d.mb].base = t.value));
    return;
  }
  if (t.id == 'imp') {
    const f = t.files[0];
    if (!f) return;
    f.text()
      .then((s) => library.importFile(s))
      .then(({ added, skipped }) => {
        const l = added.characters;
        for (const x of l) all[x.id] = x;
        if (!l.length) {
          $('impm').textContent = 'That file has no characters in it.';
          return;
        }
        open(l[l.length - 1]);
        if (l.length > 1 || skipped) {
          show(l.length + ' characters imported.', '', skipped ? skipped + ' could not be read.' : '');
          roster();
        }
      })
      .catch(() => ($('impm').textContent = 'That file is not a character saved from this app.'));
    return;
  }
  if (t.id == 'lvl' || t.id == 'l2') {
    draw();
    save();
  } else if (t.id == 'c2')
    change(() => {
      c.c2 = t.value;
      c.l2 = 1;
      c.own2 = '';
      c.used = {};
    });
  else if (t.id == 'gcat') {
    q.gcat = t.value;
    q.all = 0;
    $('g-gear').innerHTML = shop();
  } else if (t.id == 'xk') {
    if (q.xe == null) q.xk = t.value;
    $('xil').textContent = XI[t.value][0];
    $('xi').placeholder = XI[t.value][1];
  } else if (d.b) {
    const v = Math.floor(+t.value) || 0;
    change(() => (c.base[d.b] = v ? Math.min(20, Math.max(3, v)) : 0));
  } else if (d.l)
    change(() => {
      const v = c.adv[d.l];
      v[d.k] = t.value;
      if (d.k == 'f') v.a = v.b = '';
    });
  else if (d.iq) change(() => (c.items[d.iq].q = Math.min(999, Math.max(1, Math.floor(+t.value) || 1))));
  else if (d.ib) change(() => (c.items[d.ib].b = +t.value));
  else if (t.id == 'b2' || t.id == 'b1' || t.id == 'armor') change(() => (c[t.id] = t.value));
  else if (t.id == 'shield') change(() => (c.shield = +t.value));
  else if (d.f && /^(acx|gp|own2?|c[sb]\.)/.test(d.f)) {
    if (/^own/.test(d.f) && !c[d.f]) c[d.f] = 'My subclass';
    setTimeout(draw);
  }
});
function sample() {
  const x = blank();
  Object.assign(x, {
    name: 'Wren Nightingale',
    cls: 'wizard',
    lvl: 3,
    sp: 'Elf',
    lin: 'High Elf',
    bg: 'Sage',
    b2: 'int',
    b1: 'con',
    base: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
  });
  x.p = { sk: ['Investigation', 'Medicine'], ct: ['Fire Bolt', 'Mage Hand', 'Light'] };
  return x;
}
async function start() {
  try {
    for (const x of await library.list('characters')) {
      all[x.id] = x;
      known.add(x.id);
    }
    setOwn((mine = await library.list('items')));
    brews = await library.list('homebrew');
  } catch {
    note('This browser is blocking storage, so nothing can be saved.');
  }
  const u = new URLSearchParams(location.search),
    want = u.get('id');
  if (u.has('new')) {
    history.replaceState(null, '', location.pathname);
    c = blank();
    return draw();
  }
  const l = all[want] || list()[0];
  if (l) {
    c = norm(l);
    if (want) step = 'sheet';
    note(savedText());
  } else {
    c = sample();
    example = true;
  }
  draw();
}
start();
