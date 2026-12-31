// The effect editor's list: every kind of effect in plain words, and what is still missing from one. No page code.
import { describeEffect, type Effect, type Item } from '@dnd/core';

/** One line in the editor. "Magic weapon bonus" is one line but two effects, to hit and to damage. */
export interface Row {
  key: number;
  choice: string;
  e: Effect;
}
/** What an effect belongs to: an item, or a feature of a subclass or feat. */
export type Owner = { type: Item['type'] | 'Feature'; bases?: string[] };
export interface Choice {
  id: string;
  group: string;
  label: string;
  help: string;
  start: Effect;
}

const bonus = (to: string, value = 1): Effect => ({ kind: 'bonus', to, value }) as Effect;
const c = (group: string, id: string, label: string, help: string, start: Effect): Choice => ({
  id,
  group,
  label,
  help,
  start,
});
/** Only a magic item can have these: a feature counts its own uses. */
const ITEM_ONLY = ['weapon', 'charges'];
export const CHOICES: Choice[] = [
  c('Attacks', 'plus', 'Magic weapon bonus', '+1, +2 or +3 to hit and to damage', bonus('attack')),
  c('Attacks', 'extraDamage', 'Extra damage on a hit', 'Such as 1d6 fire', {
    kind: 'extraDamage',
    dice: '1d6',
    damage: 'Fire',
  }),
  c('Attacks', 'attack', 'Bonus to hit only', 'Attack rolls, not damage', bonus('attack')),
  c('Attacks', 'damage', 'Bonus to damage only', 'Damage rolls, not to hit', bonus('damage')),
  c('Attacks', 'weapon', 'Changes the weapon itself', 'Another damage type, or Finesse', {
    kind: 'weapon',
    damage: 'Radiant',
  }),
  c('Defence', 'ac', 'Bonus to AC', 'Harder to hit', bonus('ac')),
  c('Defence', 'acBase', 'Sets AC without armour', 'Such as 13 + Dexterity', { kind: 'acBase', value: 13 }),
  c('Defence', 'saves', 'Bonus to saving throws', 'All of them or one', bonus('saves')),
  c('Defence', 'resist', 'Resistance to…', 'Half damage of one type', { kind: 'resist', damage: 'Fire' }),
  c('Defence', 'immune', 'Immunity to…', 'No damage of one type', { kind: 'immune', damage: 'Poison' }),
  c('Defence', 'hp', 'Bonus to maximum hit points', 'A number, or 1 for each level', bonus('hp', 5)),
  c('Abilities and skills', 'scoreAtLeast', 'Sets an ability score', 'Such as Strength 19', {
    kind: 'scoreAtLeast',
    ability: 'str',
    value: 19,
  }),
  c('Abilities and skills', 'scoreBonus', 'Raises an ability score', 'Such as +2, up to 20', {
    kind: 'scoreBonus',
    ability: 'str',
    value: 2,
    max: 20,
  }),
  c(
    'Abilities and skills',
    'skill',
    'Bonus to a skill',
    'One skill, or every ability check',
    bonus('skill:Stealth'),
  ),
  c('Abilities and skills', 'advantage', 'Advantage on…', 'Roll twice, keep the higher', {
    kind: 'advantage',
    on: '',
  }),
  c('Abilities and skills', 'initiative', 'Bonus to initiative', 'Act earlier', bonus('initiative')),
  c(
    'Abilities and skills',
    'pb',
    'Bonus to proficiency',
    'Raises everything they are proficient in',
    bonus('pb'),
  ),
  c('Movement and senses', 'speed', 'Bonus to speed', 'Walk further each turn', bonus('speed', 10)),
  c('Movement and senses', 'speedAtLeast', 'Sets a lowest speed', 'Slower wearers speed up to it', {
    kind: 'speedAtLeast',
    feet: 30,
  }),
  c('Movement and senses', 'move', 'Fly, swim, climb or burrow', 'A new way to move', {
    kind: 'speed',
    mode: 'fly',
    feet: 30,
  }),
  c('Movement and senses', 'darkvision', 'Darkvision', 'See in the dark', { kind: 'darkvision', feet: 60 }),
  c('Magic', 'magic', 'Bonus to spells', 'Spell attacks or spell save DC', bonus('spellAttack')),
  c('Magic', 'charges', 'Charges', 'Uses that run out and come back', {
    kind: 'charges',
    max: 3,
    back: 'all at dawn',
  }),
  c('Magic', 'spell', 'Casts a spell', 'With charges or freely', { kind: 'spell', spell: '' }),
  c('Anything else', 'text', 'A rule in words', 'Shown on the sheet, not worked out', {
    kind: 'text',
    text: '',
  }),
  c('Anything else', 'vulnerable', 'Vulnerability to…', 'A curse: double damage of one type', {
    kind: 'vulnerable',
    damage: 'Fire',
  }),
];
/** A feature can also train its owner. */
export const FEATURE_CHOICES: Choice[] = [
  ...CHOICES.filter((x) => !ITEM_ONLY.includes(x.id)),
  c(
    'Abilities and skills',
    'proficiency',
    'Proficiency or a language',
    'A skill, save, armour, weapons, tool',
    {
      kind: 'proficiency',
      in: 'skill:Stealth',
    },
  ),
];
export const choiceOf = (row: Row): Choice =>
  FEATURE_CHOICES.concat(CHOICES).find((x) => x.id === row.choice)!;

let next = 1;
export function newRow(choice: string, item?: Owner): Row {
  const e = structuredClone(choiceOf({ choice } as Row).start);
  if (item && !isWeapon(item) && e.kind === 'bonus' && /^(attack|damage)$/.test(e.to)) e.weapons = [];
  return { key: next++, choice, e };
}

function choiceFor(e: Effect): string {
  if (e.kind === 'speed') return 'move';
  if (e.kind !== 'bonus') return e.kind;
  if (e.to.startsWith('save')) return 'saves';
  if (e.to === 'checks' || e.to.startsWith('skill:')) return 'skill';
  if (e.to.startsWith('spell')) return 'magic';
  return e.to;
}
export function toRows(effects: Effect[]): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i]!;
    const after = effects[i + 1];
    const pair =
      e.kind === 'bonus' &&
      e.to === 'attack' &&
      after?.kind === 'bonus' &&
      after.to === 'damage' &&
      after.value === e.value &&
      String(after.weapons) === String(e.weapons);
    rows.push({ key: next++, choice: pair ? 'plus' : choiceFor(e), e: structuredClone(e) });
    if (pair) i++;
  }
  return rows;
}
export const rowEffects = ({ choice, e }: Row): Effect[] =>
  choice === 'plus' ? [e, { ...e, to: 'damage' } as Effect] : [e];
export const toEffects = (rows: Row[]): Effect[] => structuredClone(rows.flatMap(rowEffects));

/** What the sheet will say. */
export const wording = (row: Row): string => rowEffects(row).map(describeEffect).join('. ');

/** Weapons, and staffs or rods that can be used as one. */
export const isWeapon = (item: Owner): boolean =>
  item.type === 'Weapon' || (/^(Staff|Rod)$/.test(item.type) && !!item.bases?.length);

// ---- charges are kept as text such as "1d6 + 1 at dawn"
export interface Back {
  mode: 'never' | 'all' | 'number' | 'dice';
  n: number;
  die: number;
  plus: number;
  time: string;
}
export function readBack(back: string): Back {
  const m = /^(?:(all)|(\d+)(?:d(\d+))?(?: ([+-]) (\d+))?) at (\w+)$/.exec(back);
  if (!m) return { mode: 'never', n: 1, die: 6, plus: 0, time: 'dawn' };
  return {
    mode: m[1] ? 'all' : m[3] ? 'dice' : 'number',
    n: Number(m[2] ?? 1),
    die: Number(m[3] ?? 6),
    plus: Number(m[5] ?? 0) * (m[4] === '-' ? -1 : 1),
    time: m[6]!,
  };
}
export function writeBack(b: Back): string {
  if (b.mode === 'never') return 'never';
  const plus = b.plus ? ` ${b.plus < 0 ? '-' : '+'} ${Math.abs(b.plus)}` : '';
  const amount = b.mode === 'all' ? 'all' : b.mode === 'number' ? String(b.n) : `${b.n}d${b.die}${plus}`;
  return `${amount} at ${b.time}`;
}

/** Put what someone typed or chose into a row. `field` is the name the form uses. */
export function setField(row: Row, field: string, value: string): void {
  const e = row.e as Record<string, any> & Effect;
  const number = value.trim() === '' ? NaN : Number(value);
  switch (field) {
    case 'spell-pick':
      e.spell = value; // "*" until another spell is named
      return;
    case 'level':
      e.value = value === '1' ? 'level' : value || (e.to === 'hp' ? 5 : 1);
      return;
    case 'in-kind':
      e.in =
        { skill: 'skill:Stealth', save: 'save:wis', armor: 'armor:medium', weapon: 'weapon:all' }[value] ??
        `${value}:`;
      delete e.expertise;
      return;
    case 'in':
      e.in = `${e.in.split(':')[0]}:${value}`;
      return;
    case 'expertise':
      if (value) e.expertise = true;
      else delete e.expertise;
      return;
    case 'when':
      if (value.trim()) e.when = value;
      else delete e.when;
      return;
    case 'cost':
      if (value.trim()) e.cost = value;
      else delete e.cost;
      return;
    case 'n':
    case 'die': {
      const [n, die] = String(e.dice).split('d');
      e.dice = field === 'n' ? `${value.trim()}d${die}` : `${n}d${value}`;
      return;
    }
    case 'extend':
      if (number) e.extend = number;
      else delete e.extend;
      return;
    case 'walk':
      e.feet = value === 'walk' ? 'walk' : 30;
      return;
    case 'finesse':
      if (value) e.finesse = true;
      else delete e.finesse;
      return;
    case 'damage':
      if (value) e.damage = value;
      else delete e.damage;
      return;
    case 'back-mode':
    case 'back-n':
    case 'back-die':
    case 'back-plus':
    case 'back-time': {
      const b = readBack(e.back);
      const k = field.slice(5) as keyof Back;
      (b as any)[k] = k === 'mode' || k === 'time' ? value : Math.trunc(number) || 0;
      b.n = Math.max(0, b.n);
      if (k === 'mode' && value === 'dice') b.die ||= 6;
      e.back = writeBack(b);
      return;
    }
    case 'scope':
      if (value === 'own') delete e.weapons;
      else e.weapons ??= [];
      return;
    case 'value':
    case 'max':
    case 'feet':
      e[field] = number;
      return;
    default:
      e[field] = value;
  }
}

const whole = (x: unknown, lo: number, hi: number) =>
  Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
    ? ''
    : `Enter a whole number from ${lo < 0 ? `−${-lo}` : lo} to ${hi}.`;

/** What must be put right before this can be saved, or an empty string. */
export function problem(row: Row, item: Owner): string {
  const { e } = row;
  switch (e.kind) {
    case 'bonus':
      if (typeof e.value === 'number') {
        const wrong = whole(e.value, -100, 100);
        if (wrong) return wrong;
        if (e.value === 0) return 'Enter a number other than 0.';
      }
      if (/^(attack|damage)$/.test(e.to) && (e.weapons ? !e.weapons.length : !isWeapon(item)))
        return 'Choose which weapons this helps.';
      return '';
    case 'scoreAtLeast':
      return whole(e.value, 1, 30);
    case 'scoreBonus':
      return (
        whole(e.value, -10, 10) ||
        (e.value === 0 ? 'Enter a number other than 0.' : '') ||
        whole(e.max, 1, 30)
      );
    case 'speed':
      return e.feet === 'walk' ? '' : whole(e.feet, 1, 1000);
    case 'speedAtLeast':
      return whole(e.feet, 1, 1000);
    case 'darkvision':
      return whole(e.feet, 1, 1000) || (e.extend === undefined ? '' : whole(e.extend, 1, 1000));
    case 'advantage':
      return e.on.trim() ? '' : 'Say what the advantage is on.';
    case 'extraDamage':
      return /^[1-9]\d?d[1-9]\d{0,2}$/.test(e.dice) ? '' : 'Enter how many dice, from 1 to 99.';
    case 'acBase':
      return whole(e.value, 1, 30);
    case 'weapon':
      return e.damage || e.finesse ? '' : 'Choose a damage type, Finesse or both.';
    case 'proficiency':
      return e.in.split(':')[1]?.trim() ? '' : 'Name it.';
    case 'charges': {
      const b = readBack(e.back);
      return (
        whole(e.max, 1, 999) ||
        (b.mode === 'number' || b.mode === 'dice'
          ? b.n >= 1 && b.n <= 99 && Math.abs(b.plus) <= 99
            ? ''
            : 'Enter how many charges come back, from 1 to 99.'
          : '')
      );
    }
    case 'spell':
      return e.spell === '*' ? 'Name the spell.' : e.spell.trim() ? '' : 'Choose a spell.';
    case 'text':
      return e.text.trim() ? '' : 'Write the rule, or remove this.';
    default:
      return '';
  }
}

/** Something allowed that may not do what its maker expects. */
export function hint(row: Row, item: Owner, rows: Row[]): string {
  const { e } = row;
  if (item.type === 'Feature')
    return e.kind === 'spell' ? 'Always ready on their spell list. A cost is shown, not counted.' : '';
  if ((e.kind === 'extraDamage' || e.kind === 'weapon') && !isWeapon(item))
    return 'Only a weapon can do this by itself. On this item it is shown as words, and no attack changes.';
  if (e.kind === 'acBase' && item.type === 'Armor')
    return 'This item is armour, so this never counts: it needs a wearer without armour.';
  if (e.kind === 'bonus' && e.when?.startsWith('unarmored') && item.type === 'Armor')
    return 'This item is armour, so this never counts.';
  if (e.kind === 'bonus' && e.when?.endsWith('no-shield') && item.type === 'Shield')
    return 'This item is a shield, so this never counts.';
  if (e.kind === 'charges' && rows.find((r) => r.e.kind === 'charges') !== row)
    return 'This item has charges already. After a long rest only the first kind comes back by itself.';
  if (e.kind === 'spell' && e.cost && /charge/i.test(e.cost) && !rows.some((r) => r.e.kind === 'charges'))
    return 'This costs charges, but the item has none yet. Add “Charges” as well.';
  return '';
}
