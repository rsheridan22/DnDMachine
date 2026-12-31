// The form for making a homebrew monster out of an existing one.
import { ABILITIES, newId, readMonster, type Ability, type Monster, type MonsterAction } from '@dnd/core';
import { srdMonsters } from '@dnd/content/monsters';
import { esc } from '../shared/html.ts';
import { average, parseDice } from './sim/dice.ts';
import { crText } from './recommend/suggest.ts';

/** XP for each CR, read from the SRD's own monsters. CRs without one are filled in by hand from its table. */
const XP: Record<number, number> = {
  ...Object.fromEntries(srdMonsters.map((m) => [m.cr, m.xp])),
  0: 10,
  18: 20000,
  25: 75000,
  26: 90000,
  27: 105000,
  28: 120000,
  29: 135000,
};
export const CRS = Object.keys(XP)
  .map(Number)
  .sort((a, b) => a - b);

const LISTS = ['traits', 'actions', 'bonusActions', 'reactions', 'legendary'] as const;
const TITLES = {
  traits: 'Traits',
  actions: 'Actions',
  bonusActions: 'Bonus actions',
  reactions: 'Reactions',
  legendary: 'Legendary actions',
};
const field = (label: string, name: string, value: string | number, type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;

function actionHtml(kind: string, i: number, a: MonsterAction): string {
  const n = `${kind}.${i}`;
  return `<fieldset data-action="${n}"><legend class="vh">${esc(a.name)}</legend>
    <div class="row">${field('Name', `${n}.name`, a.name)}
    ${a.attack ? field('To hit', `${n}.bonus`, a.attack.bonus, 'number', 'min="-20" max="40"') : ''}
    ${a.save ? field(`Save DC (${a.save.ability.toUpperCase()})`, `${n}.dc`, a.save.dc, 'number', 'min="1" max="40"') : ''}
    ${a.damage.map((d, k) => field(`Damage (${esc(d.type || 'any')})${d.when ? `, ${esc(d.when)}` : ''}`, `${n}.damage.${k}`, d.dice, 'text', 'pattern="\\d{1,3}(d\\d{1,3}([+\\-]\\d{1,3})?)?" title="Such as 2d6+3"')).join('')}</div>
    <label>Text<textarea name="${n}.text">${esc(a.text)}</textarea></label>
    <button type="button" data-drop="${n}">Remove ${esc(a.name)}</button></fieldset>`;
}
export function editorHtml(m: Monster): string {
  return `<form id="edit" novalidate>
    <h2 id="dlg-title">Homebrew monster</h2>
    <p>A copy of ${esc(m.name)}. It is kept inside this encounter; the original stays as it is.</p>
    <p id="edit-error" class="warn" role="alert" hidden></p>
    <div class="row">${field('Name', 'name', m.name, 'text', 'maxlength="120" required')}${field('Type', 'type', m.type)}
    <label>CR<select name="cr">${CRS.map((c) => `<option value="${c}"${c === m.cr ? ' selected' : ''}>${crText(c)} (${XP[c]!.toLocaleString('en-GB')} XP)</option>`).join('')}</select></label></div>
    <div class="row">${field('AC', 'ac', m.ac, 'number', 'min="1" max="40"')}${field('HP', 'hp', m.hp, 'number', 'min="1" max="5000"')}${field('Initiative', 'initiative', m.initiative, 'number', 'min="-10" max="40"')}</div>
    <h4>Saving throws</h4>
    <div class="six">${ABILITIES.map((a) => field(a.toUpperCase(), `saves.${a}`, m.saves[a], 'number', 'min="-10" max="40"')).join('')}</div>
    <div class="row">${field('Resistances', 'resist', m.resist.join(', '))}${field('Immunities', 'immune', m.immune.join(', '))}${field('Vulnerabilities', 'vulnerable', m.vulnerable.join(', '))}</div>
    ${LISTS.map((k) => (m[k].length || k === 'actions' ? `<h4>${TITLES[k]}</h4>${m[k].map((a, i) => actionHtml(k, i, a)).join('')}` : '')).join('')}
    <button type="button" data-attack>Add an attack</button>
    <p class="dim">The simulation uses the numbers in the boxes above. It reads conditions such as Prone from the text.</p>
    <div class="end"><button type="button" data-a="close">Cancel</button><button class="pri">Use this monster</button></div>
  </form>`;
}

/** Turns the form into a monster. Returns text when something is wrong. */
export function readForm(form: HTMLFormElement, from: Monster): Monster | string {
  const bad = [...form.elements].find(
    (e): e is HTMLInputElement => e instanceof HTMLInputElement && !e.checkValidity(),
  );
  if (bad) {
    bad.focus();
    return `Check “${bad.closest('label')?.firstChild?.textContent ?? 'the marked box'}”.`;
  }
  const data = new FormData(form);
  const text = (k: string) => String(data.get(k) ?? '');
  const n = (k: string, or: number) => (data.get(k) === null || text(k) === '' ? or : Number(text(k)));
  const m = structuredClone(from);
  m.id = from.source === 'homebrew' ? from.id : newId('mon');
  m.source = 'homebrew';
  m.name = text('name').trim();
  m.type = text('type').trim();
  m.cr = n('cr', from.cr);
  m.xp = m.cr === from.cr ? from.xp : (XP[m.cr] ?? from.xp);
  m.ac = n('ac', from.ac);
  m.hp = n('hp', from.hp);
  if (m.hp !== from.hp) m.hitDice = '';
  m.initiative = n('initiative', from.initiative);
  for (const a of ABILITIES) m.saves[a as Ability] = n(`saves.${a}`, from.saves[a]);
  for (const k of ['resist', 'immune', 'vulnerable'] as const)
    m[k] = text(k)
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
  const renamed: [string, string][] = [];
  for (const k of LISTS)
    m[k] = m[k].flatMap((a, i) => {
      const at = `${k}.${i}`;
      if (data.get(`${at}.name`) === null) return [];
      const name = text(`${at}.name`).trim() || a.name;
      if (name !== a.name) renamed.push([a.name, name]);
      // The rules text follows the boxes, so a stat block never shows two different numbers.
      let words = text(`${at}.text`);
      if (a.attack)
        words = words.replace(`Roll: +${a.attack.bonus}`, `Roll: +${n(`${at}.bonus`, a.attack.bonus)}`);
      if (a.save) words = words.replaceAll(`DC ${a.save.dc}`, `DC ${n(`${at}.dc`, a.save.dc)}`);
      a.damage.forEach((d, j) => {
        const dice = text(`${at}.damage.${j}`);
        const old = /^(\d+d\d+)([+-]\d+)?$/.exec(d.dice);
        if (!dice || dice === d.dice || !old) return;
        const shown = `${old[1]}${old[2] ? ` ?[+−-] ?${old[2].slice(1)}` : ''}`;
        words = words.replace(
          new RegExp(`\\d+ \\(${shown}\\)`),
          `${Math.floor(average(parseDice(dice)))} (${dice.replace(/([+-])/, ' $1 ')})`,
        );
      });
      return [
        {
          ...a,
          name,
          text: words,
          ...(a.attack ? { attack: { ...a.attack, bonus: n(`${at}.bonus`, a.attack.bonus) } } : {}),
          ...(a.save ? { save: { ...a.save, dc: n(`${at}.dc`, a.save.dc) } } : {}),
          damage: a.damage.map((d, j) => ({ ...d, dice: text(`${at}.damage.${j}`) || d.dice })),
        },
      ];
    });
  // Multiattack names the other actions, so a new name has to follow there too.
  for (const [old, name] of renamed)
    for (const a of m.actions) {
      if (a.multi)
        a.multi = a.multi.map((x) => ({ ...x, actions: x.actions.map((y) => (y === old ? name : y)) }));
      if (/^Multiattack/.test(a.name)) a.text = a.text.replaceAll(old, name);
    }
  return readMonster(m);
}
/** A plain attack to start from. */
export const newAttack = (m: Monster): MonsterAction => {
  const bonus = m.pb + Math.max(0, Math.floor((m.scores.str - 10) / 2));
  return {
    name: 'New attack',
    text: `Melee Attack Roll: +${bonus}, reach 5 ft.`,
    attack: { kind: 'melee', bonus, reach: 5 },
    damage: [{ dice: '1d8+2', type: 'Slashing' }],
  };
};
