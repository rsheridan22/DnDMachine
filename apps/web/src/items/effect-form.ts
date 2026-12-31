// The inputs for each effect, as HTML. What they mean is in effect-rows.ts.
import { srdSpells } from '@dnd/content';
import { ABILITIES, DAMAGE_TYPES, type Effect } from '@dnd/core';
import { ABN, SK } from '@dnd/core/engine';
import { esc } from '../shared/html.ts';
import { QUICK_WEAPONS, WEAPONS, type Quick } from './bases.ts';
import { choiceOf, hint, isWeapon, problem, readBack, wording, type Owner, type Row } from './effect-rows.ts';

const abilities = ABN as unknown as Record<string, string>;
const skills = SK as unknown as string[];
type Option = [value: string, label: string];
type Target = Owner;

const field = (row: Row, name: string) =>
  `id="e${row.key}-${name}" data-row="${row.key}" data-field="${name}"`;
const options = (list: Option[], now: string) =>
  list
    .map(([v, l]) => `<option value="${esc(v)}" ${v === now ? 'selected' : ''}>${esc(l)}</option>`)
    .join('');
const select = (row: Row, name: string, label: string, list: Option[], now: string) => {
  // Keep a value from a file even when this page would not offer it.
  const all = list.some(([v]) => v === now) || !now ? list : [...list, [now, now] as Option];
  return `<label>${label}<select ${field(row, name)}>${options(all, now)}</select></label>`;
};
const number = (row: Row, name: string, label: string, now: unknown, lo: number, hi: number) =>
  `<label class="num">${label}<input type="number" inputmode="numeric" min="${lo}" max="${hi}" step="1" ${field(row, name)} value="${typeof now === 'number' && !Number.isNaN(now) ? now : ''}"></label>`;
const words = (row: Row, name: string, label: string, now: unknown, max: number, extra = '') =>
  `<label class="wide">${label}<input ${field(row, name)} maxlength="${max}" value="${esc(now)}" ${extra}></label>`;

const DAMAGE: Option[] = DAMAGE_TYPES.map((d) => [d, d.toLowerCase()]);
const ABILITY: Option[] = ABILITIES.map((a) => [a, abilities[a]!]);
const DICE: Option[] = [4, 6, 8, 10, 12, 20].map((d) => [String(d), `d${d}`]);

const LEVELS = [...new Set(srdSpells.map((s) => s.level))].sort((a, b) => a - b);
function spells(row: Row, now: string): string {
  const known = srdSpells.some((s) => s.name === now);
  const other = !!now && !known;
  return `<label>Spell<select ${field(row, 'spell-pick')}><option value="">Choose a spell</option>${LEVELS.map(
    (l) =>
      `<optgroup label="${l ? `Level ${l}` : 'Cantrips'}">${options(
        srdSpells
          .filter((s) => s.level === l)
          .map((s): Option => [s.name, s.name])
          .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
        now,
      )}</optgroup>`,
  ).join('')}<option value="*" ${other ? 'selected' : ''}>Another spell…</option></select></label>${
    other ? words(row, 'spell', 'Name of the spell', now === '*' ? '' : now, 80) : ''
  }`;
}

/** Tick boxes for ordinary items, with buttons that choose many at once. `id` says whose list it is. */
export function picker(
  id: string,
  legend: string,
  all: string[],
  quick: Quick[],
  chosen: string[],
  open: boolean,
): string {
  const on = new Set(chosen);
  return `<fieldset class="picker"><legend>${legend}</legend>${
    quick.length
      ? `<div class="chips">${quick
          .map((q, i) => {
            const same = q.names.length === on.size && q.names.every((n) => on.has(n));
            return `<button type="button" id="${id}-q${i}" data-a="quick" data-list="${id}" data-v="${i}" aria-pressed="${same}">${esc(q.label)}</button>`;
          })
          .join('')}</div>`
      : ''
  }<details data-d="${id}" ${open ? 'open' : ''}><summary>Choose one by one <span class="cnt" id="${id}-count">${on.size} chosen</span></summary><div class="ticks">${all
    .map(
      (n, i) =>
        `<label class="tick"><input type="checkbox" id="${id}-${i}" data-list="${id}" value="${esc(n)}" ${on.has(n) ? 'checked' : ''}>${esc(n)}</label>`,
    )
    .join('')}</div></details></fieldset>`;
}

const ADVANTAGE = [
  ...skills,
  'initiative',
  'saves against spells',
  'saves against spells and magical effects',
  'saves against being poisoned',
  'saves against being frightened',
  'saves against being charmed',
  'death saves',
];
export const suggestions = `<datalist id="adv-list">${ADVANTAGE.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;

function fields(row: Row, item: Target, open: (id: string) => boolean): string {
  const e: Effect = row.e;
  /** The number, and what else a bonus needs. */
  const target = (value: string): string => {
    if (e.kind !== 'bonus') return value;
    switch (row.choice) {
      case 'ac':
        return (
          value +
          select(
            row,
            'when',
            'When it counts',
            [
              ['', 'Always'],
              ['unarmored', 'While they wear no armour'],
              ['no-shield', 'While they use no shield'],
              ['unarmored-no-shield', 'With no armour and no shield'],
            ],
            e.when ?? '',
          )
        );
      case 'saves':
        return (
          value +
          select(
            row,
            'to',
            'Which saves',
            [['saves', 'All saving throws'], ...ABILITY.map(([a, n]): Option => [`save:${a}`, `${n} saves`])],
            e.to,
          )
        );
      case 'skill':
        return (
          value +
          select(
            row,
            'to',
            'Which skill',
            [...skills.map((s): Option => [`skill:${s}`, s]), ['checks', 'Every ability check']],
            e.to,
          )
        );
      case 'magic':
        return (
          value +
          select(
            row,
            'to',
            'What it helps',
            [
              ['spellAttack', 'Spell attack rolls'],
              ['spellDc', 'Spell save DC'],
            ],
            e.to,
          )
        );
      case 'plus':
      case 'attack':
      case 'damage': {
        const own = isWeapon(item);
        return `${value}${
          own
            ? select(
                row,
                'scope',
                'Which weapons',
                [
                  ['own', 'This weapon'],
                  ['list', 'Weapons I choose'],
                ],
                e.weapons ? 'list' : 'own',
              )
            : ''
        }${
          e.weapons || !own
            ? picker(
                `w${row.key}`,
                'Weapons this helps',
                [...WEAPONS, 'Unarmed strike'],
                QUICK_WEAPONS,
                e.weapons ?? [],
                open(`w${row.key}`),
              )
            : ''
        }`;
      }
    }
    return value;
  };
  switch (e.kind) {
    case 'bonus': {
      const value =
        typeof e.value === 'string'
          ? ''
          : number(row, 'value', 'How much', e.value, -100, row.choice === 'hp' ? 100 : 30);
      const kinds: Option[] = [
        ['', 'A number'],
        ['1', '1 for each level'],
        ...(item.type === 'Feature' && row.choice !== 'pb'
          ? [['pb', 'Proficiency bonus'] as Option, ...ABILITY.map(([a, n]): Option => [a, `${n} modifier`])]
          : []),
      ];
      const kind = select(
        row,
        'level',
        'Kind of bonus',
        kinds,
        e.value === 'level' ? '1' : typeof e.value === 'string' ? e.value : '',
      );
      if (item.type === 'Feature' && row.choice !== 'pb') return kind + target(value);
      return row.choice === 'hp' || typeof e.value === 'string' ? kind + target(value) : target(value);
    }
    case 'scoreAtLeast':
      return (
        select(row, 'ability', 'Ability', ABILITY, e.ability) +
        number(row, 'value', 'The score becomes', e.value, 1, 30)
      );
    case 'scoreBonus':
      return (
        select(row, 'ability', 'Ability', ABILITY, e.ability) +
        number(row, 'value', 'How much', e.value, -10, 10) +
        number(row, 'max', 'But no higher than', e.max, 1, 30)
      );
    case 'resist':
    case 'immune':
    case 'vulnerable':
      return select(row, 'damage', 'Damage type', DAMAGE, e.damage);
    case 'speed':
      return (
        select(
          row,
          'mode',
          'How they move',
          [
            ['fly', 'Fly'],
            ['swim', 'Swim'],
            ['climb', 'Climb'],
            ['burrow', 'Burrow'],
          ],
          e.mode,
        ) +
        select(
          row,
          'walk',
          'How fast',
          [
            ['walk', 'As fast as they walk'],
            ['feet', 'A number of feet'],
          ],
          e.feet === 'walk' ? 'walk' : 'feet',
        ) +
        (e.feet === 'walk' ? '' : number(row, 'feet', 'Feet', e.feet, 1, 1000))
      );
    case 'speedAtLeast':
      return number(row, 'feet', 'Feet', e.feet, 1, 1000);
    case 'darkvision':
      return (
        number(row, 'feet', 'Feet', e.feet, 1, 1000) +
        number(row, 'extend', 'If they have it already, add (optional)', e.extend, 1, 1000)
      );
    case 'advantage':
      return words(
        row,
        'on',
        'On what',
        e.on,
        200,
        'list="adv-list" placeholder="Stealth, saves against spells…"',
      );
    case 'extraDamage': {
      const [n, die] = e.dice.split('d');
      return (
        number(row, 'n', 'How many dice', n ? Number(n) : NaN, 1, 99) +
        select(row, 'die', 'Dice', DICE, die!) +
        select(row, 'damage', 'Damage type', [...DAMAGE, ['weapon', 'same as the weapon']], e.damage) +
        words(row, 'when', 'Only when (optional)', e.when, 200, 'placeholder="against dragons"')
      );
    }
    case 'acBase':
      return number(row, 'value', 'AC before Dexterity', e.value, 1, 30);
    case 'weapon':
      return (
        select(row, 'damage', 'Damage type', [['', 'Stays the same'], ...DAMAGE], e.damage ?? '') +
        select(
          row,
          'finesse',
          'Finesse (Strength or Dexterity)',
          [
            ['', 'No change'],
            ['1', 'Has Finesse'],
          ],
          e.finesse ? '1' : '',
        )
      );
    case 'proficiency': {
      const [what, name = ''] = [e.in.split(':')[0]!, e.in.split(':').slice(1).join(':')];
      const lists: Record<string, Option[]> = {
        skill: skills.map((s) => [s, s]),
        save: ABILITY,
        armor: [
          ['light', 'Light armour'],
          ['medium', 'Medium armour'],
          ['heavy', 'Heavy armour'],
          ['shield', 'Shields'],
        ],
        weapon: [
          ['all', 'Simple and martial'],
          ['simple', 'Simple'],
        ],
      };
      return (
        select(
          row,
          'in-kind',
          'In what',
          [
            ['skill', 'A skill'],
            ['save', 'Saving throws'],
            ['armor', 'Armour'],
            ['weapon', 'Weapons'],
            ['tool', 'A tool or instrument'],
            ['lang', 'A language'],
          ],
          what,
        ) +
        (lists[what]
          ? select(row, 'in', 'Which', lists[what], name)
          : words(row, 'in', 'Its name', name, 60)) +
        (what === 'skill'
          ? select(
              row,
              'expertise',
              'How good',
              [
                ['', 'Proficient'],
                ['1', 'Expertise (twice the bonus)'],
              ],
              e.expertise ? '1' : '',
            )
          : '')
      );
    }
    case 'charges': {
      const b = readBack(e.back);
      return (
        number(row, 'max', 'How many charges', e.max, 1, 999) +
        select(
          row,
          'back-mode',
          'What comes back',
          [
            ['all', 'All of them'],
            ['dice', 'A dice roll'],
            ['number', 'A set number'],
            ['never', 'None, ever'],
          ],
          b.mode,
        ) +
        (b.mode === 'dice'
          ? number(row, 'back-n', 'How many dice', b.n, 1, 99) +
            select(row, 'back-die', 'Dice', DICE, String(b.die)) +
            number(row, 'back-plus', 'Plus', b.plus, -99, 99)
          : b.mode === 'number'
            ? number(row, 'back-n', 'How many', b.n, 1, 99)
            : '') +
        (b.mode === 'never'
          ? ''
          : select(
              row,
              'back-time',
              'Every day at',
              [
                ['dawn', 'Dawn'],
                ['dusk', 'Dusk'],
                ['midnight', 'Midnight'],
              ],
              b.time,
            ))
      );
    }
    case 'spell':
      return (
        spells(row, e.spell) +
        words(row, 'cost', 'Cost or limit (optional)', e.cost, 120, 'placeholder="1 charge"')
      );
    case 'text':
      return `<label class="wide">The rule<textarea ${field(row, 'text')} maxlength="2000">${esc(e.text)}</textarea></label>`;
  }
}

export function says(row: Row, item: Target, rows: Row[]): string {
  const wrong = problem(row, item);
  if (wrong) return `<span class="todo">${esc(wrong)}</span>`;
  const h = hint(row, item, rows);
  return `<b>On the sheet:</b> ${esc(wording(row))}${h ? `<br><span class="hint">${esc(h)}</span>` : ''}`;
}
export function effectRow(row: Row, item: Target, rows: Row[], open: (id: string) => boolean): string {
  const { label } = choiceOf(row);
  return `<section class="fx" id="fx${row.key}" aria-label="${esc(label)}"><div class="fxh"><h4>${esc(label)}</h4><button type="button" data-a="drop" data-v="${row.key}" aria-label="Remove ${esc(label)}">Remove</button></div><div class="fxf">${fields(row, item, open)}</div><p class="says" id="says${row.key}" role="status">${says(row, item, rows)}</p></section>`;
}
