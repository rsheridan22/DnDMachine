// HTML for stat blocks and small pieces. Every piece of text goes through esc().
import { ABILITIES, type Monster, type MonsterAction } from '@dnd/core';
import { esc } from '../shared/html.ts';
import { crText } from './recommend/suggest.ts';
import { look, ROLE_TEXT } from './recommend/traits.ts';

export const num = (n: number): string => n.toLocaleString('en-GB');
export const sign = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
/** A share as text. It never claims certainty: a simulation can't show 0% or 100%. */
export const percent = (x: number): string =>
  x > 0.99 ? 'over 99%' : x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`;

const NAMES = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' };

export function statBlock(m: Monster): string {
  const line = (label: string, text: string) => (text ? `<p><b>${label}</b> ${esc(text)}</p>` : '');
  const part = (title: string, l: MonsterAction[]) =>
    l.length
      ? `<h4>${title}</h4>${l
          .map((a) => {
            const [first = '', ...rest] = a.text.split('\n');
            const more = a.recharge
              ? ` (Recharge ${a.recharge === 6 ? '6' : `${a.recharge}–6`})`
              : a.perDay && !/\/Day/.test(a.name)
                ? ` (${a.perDay}/Day)`
                : '';
            const label = /Recharge/.test(a.name) ? '' : more;
            return `<p><b>${esc(a.name)}${label}.</b> ${esc(first)}</p>${rest.map((x) => `<p>${esc(x)}</p>`).join('')}`;
          })
          .join('')}`
      : '';
  const speed = Object.entries(m.speed)
    .map(([k, v]) => `${k === 'walk' ? '' : `${k} `}${v} ft.`)
    .join(', ');
  const cells = (f: (a: (typeof ABILITIES)[number]) => string | number) =>
    ABILITIES.map((a) => `<td>${f(a)}</td>`).join('');
  return `<div class="block">
    <p class="dim">${esc(`${m.size} ${m.type}${m.alignment ? `, ${m.alignment}` : ''}`)}</p>
    <p><b>AC</b> ${m.ac} · <b>HP</b> ${num(m.hp)}${m.hitDice ? ` (${esc(m.hitDice)})` : ''} · <b>Initiative</b> ${sign(m.initiative)} · <b>Speed</b> ${esc(speed || '0 ft.')}</p>
    <p><b>CR</b> ${crText(m.cr)} (${num(m.xp)} XP) · <b>Proficiency bonus</b> ${sign(m.pb)}</p>
    <div class="scroll"><table class="st"><tr><td></td>${ABILITIES.map((a) => `<th>${NAMES[a]}</th>`).join('')}</tr>
    <tr><th>Score</th>${cells((a) => m.scores[a])}</tr><tr><th>Save</th>${cells((a) => sign(m.saves[a]))}</tr></table></div>
    ${line(
      'Skills',
      Object.entries(m.skills)
        .map(([k, v]) => `${k} ${sign(v)}`)
        .join(', '),
    )}
    ${line('Resistances', m.resist.join(', '))}${line('Vulnerabilities', m.vulnerable.join(', '))}
    ${line('Immunities', [...m.immune, ...m.conditionImmune].join(', '))}
    ${line('Senses', [m.senses, `Passive Perception ${m.passivePerception}`].filter(Boolean).join('; '))}
    ${line('Languages', m.languages)}${line('Gear', m.gear)}
    ${part('Traits', m.traits)}${part('Actions', m.actions)}${part('Bonus actions', m.bonusActions)}
    ${part('Reactions', m.reactions)}${part('Legendary actions', m.legendary)}
    <p class="ours"><b>How it fights</b> (our reading): ${look(m)
      .roles.map((r) => esc(ROLE_TEXT[r]))
      .join('. ')}.</p>
  </div>`;
}
/** "CR 5 · 1,800 XP · giant" */
export const summary = (m: Monster): string =>
  `CR ${crText(m.cr)} · ${num(m.xp)} XP · ${esc(m.type)} · AC ${m.ac} · ${num(m.hp)} HP`;
