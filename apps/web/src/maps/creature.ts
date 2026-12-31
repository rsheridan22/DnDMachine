// The numbers the map shows for a character or a monster, read from the character sheet or the stat block. Nothing
// here is ever saved: a token holds only a reference, so changes made elsewhere are picked up. No page code.
import {
  sheetOf,
  type Ability,
  type Attack,
  type Character,
  type Monster,
  type MonsterAction,
  type Sheet,
} from '@dnd/core';
import { CL, SPE } from '@dnd/core/engine';

export type Speeds = Partial<Record<'walk' | 'fly' | 'swim' | 'climb' | 'burrow', number>>;
export interface Creature {
  type: 'character' | 'monster';
  name: string;
  /** Level, species and class; or size and type. */
  line: string;
  size: string;
  ac: number;
  hp: number;
  speeds: Speeds;
  saves: Record<Ability, number>;
  passive: number;
  darkvision: number;
  /** Spell save DCs, such as "15 (Wisdom)". */
  dc: string[];
  attacks: { name: string; text: string }[];
  /** Initiative modifier. */
  init: number;
  xp: number;
  resist: string[];
  immune: string[];
  vulnerable: string[];
  conditionImmune: string[];
}
export const ABILITY: Record<Ability, string> = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
const damage = (dice: string, bonus: number, type: string) =>
  `${dice}${bonus ? signed(bonus) : ''} ${type.toLowerCase()}`.trim();

type Species = Record<string, { sz: string[] }>;
/** Size as chosen in the builder, or the species' first one. */
export function characterSize(c: Character): string {
  if (typeof c.size === 'string' && c.size) return c.size;
  return Object.hasOwn(SPE, c.sp) ? ((SPE as unknown as Species)[c.sp]?.sz[0] ?? 'Medium') : 'Medium';
}

interface Form {
  n: string;
  ac: number;
  spd: number;
  pp: number;
  sv: Record<Ability, number>;
  at: Attack[];
  b: { sz: string; sp: Speeds; se?: string };
}
export function fromCharacter(saved: Character): Creature {
  // Working out a sheet tidies the character, so it gets a copy.
  const c = structuredClone(saved);
  const s: Sheet = sheetOf(c);
  const form = (s.form ?? null) as Form | null;
  const classes = CL as Record<string, { n: string }>;
  const cls = [
    `${classes[c.cls]?.n ?? ''}${c.c2 ? ` ${c.lvl}` : ''}`,
    ...(c.c2 ? [`${classes[c.c2]?.n ?? ''} ${c.l2}`] : []),
  ].join(' / ');
  const species = c.sp === 'Custom' ? String((c.cs as { name?: string })?.name || '') : c.sp;
  return {
    type: 'character',
    name: saved.name || 'Unnamed',
    line: `Level ${s.L} ${species} ${cls}`.replace(/\s+/g, ' ') + (form ? `, in ${form.n} form` : ''),
    size: form?.b.sz ?? characterSize(c),
    ac: form?.ac ?? s.ac,
    hp: s.hp,
    speeds: form ? { ...form.b.sp } : { walk: s.spd, ...(s.magic.speeds as Speeds) },
    saves: form?.sv ?? s.sv,
    passive: form?.pp ?? s.pp,
    darkvision: Math.max(s.dv, form ? feetOf(form.b.se ?? '', 'Darkvision') : 0),
    dc: s.casts.map((z) => `${z.dc}${s.casts.length > 1 ? ` (${ABILITY[z.a]})` : ''}`),
    init: s.init,
    xp: 0,
    resist: s.rs,
    immune: s.magic.immune,
    vulnerable: s.magic.vulnerable,
    conditionImmune: [],
    attacks: (form ?? s).at.map((a) => ({
      name: a.n,
      text: [
        a.hit === null ? (a.dc ?? '') : signed(a.hit),
        [
          damage(a.d, a.b, a.t),
          ...(a.more ?? []).map((m) => `${m.dice} ${m.type.toLowerCase()}${m.when ? ` ${m.when}` : ''}`),
        ].join(' plus '),
      ]
        .filter(Boolean)
        .join(', '),
    })),
  };
}

/** The feet after a word, as in "Darkvision 60 ft., Blindsight 10 ft." */
export const feetOf = (senses: string, word: string): number =>
  Number(new RegExp(`${word} (\\d+)`, 'i').exec(senses)?.[1] ?? 0);

function actionText(a: MonsterAction): string {
  const hit = a.attack
    ? [
        `${signed(a.attack.bonus)} to hit`,
        a.attack.reach ? `reach ${a.attack.reach} ft.` : '',
        a.attack.range ? `range ${a.attack.range} ft.` : '',
      ]
    : [];
  const save = a.save ? [`${ABILITY[a.save.ability]} save DC ${a.save.dc}`] : [];
  const hurt = a.damage
    .filter((d) => !d.when)
    .map((d) =>
      damage(
        d.dice.replace(/([+-])(\d+)$/, (_, s, n) => (s === '-' ? `−${n}` : `+${n}`)),
        0,
        d.type,
      ),
    )
    .join(' plus ');
  return [...hit, ...save, hurt].filter(Boolean).join(', ');
}
export function fromMonster(m: Monster, changes: { name?: string; hp?: number; ac?: number } = {}): Creature {
  const all = [...m.traits, ...m.actions];
  const dcs = all.flatMap((a) => /spell save DC (\d+)/i.exec(a.text)?.[1] ?? []);
  return {
    type: 'monster',
    name: changes.name ?? m.name,
    line: `${m.size} ${m.type}, challenge rating ${({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' } as Record<number, string>)[m.cr] ?? m.cr}`,
    size: m.size,
    ac: changes.ac ?? m.ac,
    hp: changes.hp ?? m.hp,
    speeds: m.speed,
    saves: m.saves,
    passive: m.passivePerception,
    darkvision: Math.max(feetOf(m.senses, 'Darkvision'), feetOf(m.senses, 'Truesight')),
    dc: [...new Set(dcs)],
    init: m.initiative,
    xp: m.xp,
    resist: m.resist,
    immune: m.immune,
    vulnerable: m.vulnerable,
    conditionImmune: m.conditionImmune,
    attacks: m.actions.map((a) => ({
      name: a.name,
      text: a.multi?.length
        ? a.multi.map((x) => `${x.count} × ${x.actions.join(' or ')}`).join(', ')
        : actionText(a),
    })),
  };
}
export const speedText = (s: Speeds): string =>
  Object.entries(s)
    .filter(([, n]) => n)
    .map(([k, n]) => (k === 'walk' ? `${n} ft.` : `${k} ${n} ft.`))
    .join(', ') || '0 ft.';
