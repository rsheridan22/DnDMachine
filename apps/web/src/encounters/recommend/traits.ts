// What a stat block says about how a monster fights: its roles, and what it does for or to those beside it.
import type { Monster } from '@dnd/core';
import { average } from '../sim/dice.ts';
import { monsterUnit } from '../sim/monster.ts';
import type { Cond, Strike } from '../sim/types.ts';
import { FAMILIES, type Family } from './themes.ts';

export type Role =
  'boss' | 'brute' | 'skirmisher' | 'archer' | 'caster' | 'controller' | 'support' | 'soldier';
export const ROLE_TEXT: Record<Role, string> = {
  boss: 'Boss: it has legendary actions',
  brute: 'Brute: a lot of hit points for its CR',
  skirmisher: 'Skirmisher: fast, or hard to pin down',
  archer: 'Archer: fights as well from far away',
  caster: 'Caster: it has spells',
  controller: 'Controller: it can take a target out of the fight or hold it',
  support: 'Support: it helps those beside it',
  soldier: 'Soldier: a plain melee fighter',
};

export interface Look {
  monster: Monster;
  roles: Role[];
  families: Family[];
  /** Conditions it can cause. */
  causes: Set<Cond>;
  /** Damage it does to everyone near it or in an area, by type. `aura`: every turn, friends included. */
  areas: { name: string; types: string[]; aura: boolean }[];
  melee: boolean;
  pack: boolean;
  /** Can hardly move on land. */
  aquatic: boolean;
  /** The trait that helps allies, if any. */
  helps?: { name: string; text: string };
  /** "good", "evil" or "". */
  side: string;
}

const seen = new WeakMap<Monster, Look>();

/** Usual hit points for a CR: the middle value among the SRD's own monsters, set once by `learn`. */
const usual = new Map<number, number>();
export function learn(all: Monster[]): void {
  const by = new Map<number, number[]>();
  for (const m of all) by.set(m.cr, [...(by.get(m.cr) ?? []), m.hp]);
  for (const [cr, l] of by) {
    l.sort((a, b) => a - b);
    usual.set(cr, l[Math.floor(l.length / 2)]!);
  }
}

export function look(m: Monster): Look {
  const known = seen.get(m);
  if (known) return known;
  const { unit } = monsterUnit(m, { id: 'x', group: 'x' });
  const strikes: Strike[] = [
    ...unit.plans.flatMap((p) => p.steps.flat()),
    ...unit.bonus,
    ...unit.legendary,
    ...(unit.deathBurst ? [unit.deathBurst] : []),
  ];
  const riders = strikes.flatMap((s) => s.riders.flatMap((r) => (r.then ? [r, r.then] : [r])));
  const causes = new Set(riders.flatMap((r) => r.conds));
  const hit = (s: Strike) => s.parts.reduce((n, p) => n + (p.when ? 0 : average(p.dice)), 0);
  const best = (melee: boolean) =>
    Math.max(
      0,
      ...strikes
        .filter((s) => s.kind === 'attack' && !s.spell)
        .filter((s) => (melee ? s.melee : reach(m, s)))
        .map(hit),
    );
  const text = [...m.traits, ...m.actions, ...m.bonusActions].map((a) => `${a.name}. ${a.text}`).join('\n');
  const roles: Role[] = [];
  if (m.legendary.length) roles.push('boss');
  if (m.actions.some((a) => /^Spellcasting/.test(a.name))) roles.push('caster');
  if (
    ['paralyzed', 'stunned', 'restrained', 'petrified', 'unconscious', 'frightened'].some((c) =>
      causes.has(c as Cond),
    )
  )
    roles.push('controller');
  if (best(false) > 0 && best(false) >= best(true) * 0.8) roles.push('archer');
  if (
    /Flyby|Nimble Escape|Cunning Action|Misty Step/.test(text) ||
    Math.max(0, ...Object.values(m.speed)) >= 50 ||
    /provoking Opportunity Attacks/.test(text)
  )
    roles.push('skirmisher');
  const helper =
    [...m.traits, ...m.bonusActions, ...m.actions].find((a) =>
      /(?:its|and) allies have Advantage|one creature of its choice .* gains|touches another creature/.test(
        a.text,
      ),
    ) ?? undefined;
  if (helper) roles.push('support');
  if (m.cr >= 0.5 && m.hp >= (usual.get(m.cr) ?? m.hp + 1) * 1.15 && best(true) > 0) roles.push('brute');
  if (!roles.length || (best(true) > 0 && roles.every((r) => r === 'skirmisher'))) roles.push('soldier');
  const areas = strikes
    .filter((s) => s.area && s.parts.length)
    .map((s) => ({ name: s.name, types: [...new Set(s.parts.map((p) => p.type))], aura: false }));
  if (unit.aura)
    areas.push({
      name: m.traits.find((t) => /Aura/.test(t.name))?.name ?? 'Aura',
      types: [unit.aura.part.type],
      // The azer picks who its aura hurts.
      aura: !/of the [\w ’]+’s choice/.test(m.traits.find((t) => /Aura/.test(t.name))?.text ?? ''),
    });
  const out: Look = {
    monster: m,
    roles,
    families: FAMILIES.filter((f) => f.members.includes(m.name)),
    causes,
    areas: areas.filter((a, i) => areas.findIndex((b) => b.name === a.name) === i),
    melee: best(true) > 0,
    pack: unit.pack,
    aquatic: !!m.speed.swim && !m.speed.fly && (m.speed.walk ?? 0) <= 10,
    ...(helper ? { helps: { name: helper.name, text: helper.text } } : {}),
    side: /\bgood\b/.test(m.alignment) ? 'good' : /\bevil\b/.test(m.alignment) ? 'evil' : '',
  };
  seen.set(m, out);
  return out;
}
/** Ranged attacks that reach more than a throw. */
function reach(m: Monster, s: Strike): boolean {
  const a = m.actions.find((x) => x.name === s.name);
  return !!a?.attack && a.attack.kind !== 'melee' && (a.attack.range ?? 0) >= 60;
}
export const immuneTo = (m: Monster, type: string): boolean => m.immune.some((x) => x.toLowerCase() === type);

/** "Gnoll Warriors", "Dire Wolves", "Swarms of Rats". */
export function plural(name: string): string {
  const [base, form] = name.split(', ') as [string, string?];
  const of = /^(.+?)( of .+)$/.exec(base);
  const head = of ? of[1]! : base;
  const rules: [RegExp, string][] = [
    [/(Infantry|Erinyes|Triceratops|Merfolk)$/, '$1'],
    [/(Inc|Succ)ubus$/, '$1ubi'],
    [/olf$/, 'olves'],
    [/([^aeiou])y$/, '$1ies'],
    [/(s|x|z|ch|sh)$/, '$1es'],
    [/$/, 's'],
  ];
  const [re, to] = rules.find(([x]) => x.test(head))!;
  return head.replace(re, to) + (of ? of[2]! : '') + (form ? ` (${form})` : '');
}
export const countName = (n: number, name: string): string =>
  n === 1 ? `1 ${name}` : `${n} ${plural(name)}`;
