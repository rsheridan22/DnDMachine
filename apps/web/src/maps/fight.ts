// Running a fight: initiative, turns, hit points and conditions. Every function returns a new record and changes
// nothing in place, so earlier states can be kept for undo. No page code.
import {
  newId,
  type Character,
  type Encounter,
  type Fight,
  type Fighter,
  type GameMap,
  type MapToken,
} from '@dnd/core';
import type { Creature, Speeds } from './creature.ts';

/** What each condition does, in short. */
export const CONDITIONS: Record<string, string> = {
  Blinded:
    'Can’t see. Attacks against it have advantage, its own have disadvantage. Fails checks that need sight.',
  Charmed: 'Can’t attack or harm the charmer, who has advantage on social checks with it.',
  Concentration: 'Keeping up a spell. Damage calls for a Constitution save; being incapacitated ends it.',
  Deafened: 'Can’t hear. Fails checks that need hearing.',
  Exhaustion: '−2 on every d20 test and −5 ft. speed for each level. Dies at level 6.',
  Frightened:
    'Disadvantage on checks and attacks while it sees what scares it. Can’t willingly move closer to it.',
  Grappled: 'Speed 0. Disadvantage on attacks against anyone but the grappler.',
  Incapacitated: 'No actions, bonus actions or reactions. Can’t speak or concentrate.',
  Invisible: 'Attacks against it have disadvantage and its own have advantage, unless it can be seen.',
  Paralyzed:
    'Incapacitated, speed 0. Fails Strength and Dexterity saves. Attacks against it have advantage, and hits from within 5 ft. are critical.',
  Petrified:
    'Incapacitated, speed 0. Resistant to all damage. Fails Strength and Dexterity saves. Attacks against it have advantage.',
  Poisoned: 'Disadvantage on attacks and ability checks.',
  Prone:
    'Crawls or spends half its speed to stand. Disadvantage on attacks. Attacks from within 5 ft. have advantage, others disadvantage.',
  Restrained:
    'Speed 0. Attacks against it have advantage, its own have disadvantage. Disadvantage on Dexterity saves.',
  Stunned: 'Incapacitated. Fails Strength and Dexterity saves. Attacks against it have advantage.',
  Unconscious:
    'Incapacitated and prone, speed 0. Fails Strength and Dexterity saves. Attacks have advantage, and hits from within 5 ft. are critical.',
};
export const DAMAGE = [
  'Acid',
  'Bludgeoning',
  'Cold',
  'Fire',
  'Force',
  'Lightning',
  'Necrotic',
  'Piercing',
  'Poison',
  'Psychic',
  'Radiant',
  'Slashing',
  'Thunder',
];
const STILL = ['Grappled', 'Paralyzed', 'Petrified', 'Restrained', 'Unconscious'];
const HELPLESS = ['Incapacitated', 'Paralyzed', 'Petrified', 'Stunned', 'Unconscious'];
const MOST_LOG = 300;

export type Random = () => number;
const d20 = (random: Random) => 1 + Math.floor(random() * 20);
export const has = (f: Fighter, name: string): boolean => f.conditions.some((c) => c.name === name);
/** The end of a label that says when a creature arrives. */
const LATE = / \(round (\d+)\)$/;
export const plainName = (label: string): string => label.replace(LATE, '');

/** Change one fighter, and write down what happened. */
function change(f: Fight, id: string, edit: (x: Fighter) => Fighter, ...log: string[]): Fight {
  return {
    ...f,
    fighters: f.fighters.map((x) => (x.id === id ? edit(x) : x)),
    log: [...f.log, ...log.filter(Boolean).map((l) => (f.round ? `Round ${f.round}: ${l}` : l))].slice(
      -MOST_LOG,
    ),
  };
}
export const update = (f: Fight, id: string, part: Partial<Fighter>, log = ''): Fight =>
  change(f, id, (x) => ({ ...x, ...part }), log);

// ---- who is in it --------------------------------------------------------------------------------------------

/** The line of the encounter that a monster's token comes from. */
function entryOf(t: MapToken, e: Encounter | undefined, name: string) {
  const list = e?.monsters.filter((m) => m.id === t.ref?.id) ?? [];
  const round = Number(LATE.exec(t.label)?.[1] ?? 1);
  const rank = (m: Encounter['monsters'][number]) =>
    (plainName(t.label).startsWith((m.changes?.name ?? m.monster?.name ?? name).slice(0, 55)) ? 2 : 0) +
    ((m.round ?? 1) === round ? 1 : 0);
  return list.sort((a, b) => rank(b) - rank(a))[0];
}
/** A token as it enters the fight. Its numbers come from the sheet or stat block, with the encounter's changes. */
export function join(
  t: MapToken,
  c: Creature | null,
  saved: Character | undefined,
  encounter?: Encounter,
): Fighter {
  const m = t.ref?.type === 'monster' ? entryOf(t, encounter, c?.name ?? '') : undefined;
  const max = m?.changes?.hp ?? c?.hp ?? 0;
  const round = Number(LATE.exec(t.label)?.[1] ?? m?.round ?? 1);
  const hp = saved && saved.hp !== null ? Math.min(max, Math.max(0, saved.hp)) : max;
  return {
    id: t.id,
    name: plainName(t.label) || 'Unnamed',
    side: t.ref?.type === 'character' ? 'party' : 'foes',
    initiative: null,
    bonus: c?.init ?? 0,
    ac: m?.changes?.ac ?? c?.ac ?? 10,
    hp,
    max,
    temp: saved?.tmp ?? 0,
    xp: c?.xp ?? 0,
    conditions: max && !hp ? [{ name: 'Unconscious' }] : [],
    ...(round > 1 ? { round } : {}),
  };
}
/** Everyone on the map, with initiative rolled for the monsters: one roll for each kind, as the rules advise. */
export function prepare(
  map: GameMap,
  creature: (t: MapToken) => Creature | null,
  saved: (id: string) => Character | undefined,
  encounter?: Encounter,
  surprised?: Fight['surprised'],
  random: Random = Math.random,
): Fight {
  const rolls = new Map<string, number>();
  const fighters = map.tokens
    .filter((t) => t.ref)
    .map((t) => {
      const x = join(t, creature(t), t.ref!.type === 'character' ? saved(t.ref!.id) : undefined, encounter);
      if (x.side === 'party') return x;
      const kind = `${t.ref!.id} ${x.name.replace(/ \d+$/, '')}`;
      if (!rolls.has(kind)) rolls.set(kind, rollFor(x, surprised, random));
      return { ...x, initiative: rolls.get(kind)! };
    });
  return {
    id: newId('fight'),
    v: 1,
    source: 'homebrew',
    name: encounter?.name ?? map.name,
    mapId: map.id,
    ...(encounter ? { encounterId: encounter.id } : {}),
    round: 0,
    turn: '',
    ...(surprised ? { surprised } : {}),
    fighters,
    log: [],
  };
}
/** Surprise means disadvantage on the initiative roll. */
export function rollFor(x: Fighter, surprised: Fight['surprised'], random: Random = Math.random): number {
  const a = d20(random);
  return (surprised === x.side ? Math.min(a, d20(random)) : a) + x.bonus;
}
export const rollMissing = (f: Fight, random: Random = Math.random): Fight => ({
  ...f,
  fighters: f.fighters.map((x) =>
    x.initiative === null ? { ...x, initiative: rollFor(x, f.surprised, random) } : x,
  ),
});
/** A creature that comes on the map while the fight is going on. */
export function add(f: Fight, x: Fighter, random: Random = Math.random): Fight {
  if (f.fighters.some((o) => o.id === x.id)) return f;
  // Without a round of its own it is here now, whatever round it is.
  const joined = { ...x, initiative: x.initiative ?? rollFor(x, undefined, random) };
  return change({ ...f, fighters: [...f.fighters, joined] }, '', (o) => o, `${x.name} joins the fight.`);
}

// ---- turns ---------------------------------------------------------------------------------------------------

/** Not here yet: it arrives in a later round. */
export const isWaiting = (f: Fight, x: Fighter): boolean => (x.round ?? 1) > Math.max(1, f.round);
/** Highest initiative first. Ties: the higher modifier, then the characters. */
export const order = (f: Fight): Fighter[] =>
  f.fighters
    .filter((x) => !isWaiting(f, x))
    .map((x, i) => [x, i] as const)
    .sort(
      ([a, i], [b, j]) =>
        (b.initiative ?? -999) - (a.initiative ?? -999) ||
        b.bonus - a.bonus ||
        (a.side === b.side ? i - j : a.side === 'party' ? -1 : 1),
    )
    .map(([x]) => x);
export const isStable = (x: Fighter): boolean => (x.deaths?.ok ?? 0) >= 3;
/** Whether it gets a turn. Someone dying does, for the death save. */
const acts = (x: Fighter, here: Map<string, MapToken>): boolean => !x.dead && !isStable(x) && here.has(x.id);

/** Conditions that last a number of rounds count down at the end of the creature's turn. */
function tick(x: Fighter, log: string[]): Fighter {
  if (!x.conditions.some((c) => c.rounds)) return x;
  const conditions = x.conditions.flatMap((c) => {
    if (!c.rounds) return [c];
    if (c.rounds > 1) return [{ ...c, rounds: c.rounds - 1 }];
    log.push(`${c.name} ends on ${x.name}.`);
    return [];
  });
  return { ...x, conditions };
}
/** End this turn and begin the next one. The first call begins round 1. Null when nobody can take a turn. */
export function next(f: Fight, tokens: MapToken[]): Fight | null {
  const here = new Map(tokens.map((t) => [t.id, t]));
  const g: Fight = f.round ? { ...f } : { ...rollMissing(f), round: 1 };
  const log: string[] = [];
  const note = (text: string) => log.push(`Round ${g.round}: ${text}`);
  if (!f.round) note('the fight begins.');
  let list = order(g);
  let at = f.round ? list.findIndex((x) => x.id === g.turn) : -1;
  const last = Math.max(g.round, ...g.fighters.map((x) => x.round ?? 1)) + 1;
  while (g.round <= last) {
    const done = list[at];
    if (done) {
      const ended: string[] = [];
      const after = tick(
        g.fighters.find((x) => x.id === done.id)!,
        ended,
      );
      ended.forEach(note);
      g.fighters = g.fighters.map((x) => (x.id === done.id ? after : x));
    }
    at++;
    if (at >= list.length) {
      g.round++;
      at = 0;
      const come = g.fighters.filter((x) => x.round === g.round && here.has(x.id));
      if (come.length)
        note(`${come.map((x) => x.name).join(', ')} ${come.length > 1 ? 'arrive' : 'arrives'}.`);
      list = order(g);
    }
    const x = list[at];
    if (!x || !acts(x, here)) continue;
    const { x: left, y: top } = here.get(x.id)!;
    return {
      ...g,
      turn: x.id,
      start: { x: left, y: top },
      dash: undefined,
      fighters: g.fighters.map((o) => (o.id === x.id ? { ...o, reacted: undefined } : o)),
      log: [...g.log, ...log].slice(-MOST_LOG),
    };
  }
  return null;
}
/** Bring late creatures in now. */
export const arrive = (f: Fight, ids: string[]): Fight =>
  change(
    { ...f, fighters: f.fighters.map((x) => (ids.includes(x.id) ? { ...x, round: undefined } : x)) },
    '',
    (x) => x,
    `${f.fighters
      .filter((x) => ids.includes(x.id))
      .map((x) => x.name)
      .join(', ')} ${ids.length > 1 ? 'arrive' : 'arrives'} early.`,
  );

/** Speeds after conditions. Prone counts as half, which is what standing up or crawling comes to. */
export function speedsNow(speeds: Speeds, x: Fighter | undefined, dash = false): Speeds {
  if (!x) return speeds;
  const still = x.dead || x.conditions.some((c) => STILL.includes(c.name));
  const tired = 5 * (x.conditions.find((c) => c.name === 'Exhaustion')?.level ?? 0);
  const times = (has(x, 'Prone') ? 0.5 : 1) + (dash ? 1 : 0);
  return Object.fromEntries(
    Object.entries(speeds).map(([k, n]) => [k, still ? 0 : Math.floor(Math.max(0, n - tired) * times)]),
  );
}

// ---- hit points ------------------------------------------------------------------------------------------------

export type Traits = Pick<Creature, 'resist' | 'immune' | 'vulnerable'>;
/** Damage after a save, then resistance, then vulnerability, each rounded down. */
export function taken(
  x: Fighter,
  amount: number,
  type: string,
  traits: Traits | null,
  half = false,
): { amount: number; why: string } {
  const on = (l: string[] | undefined) => !!type && !!l?.some((t) => t.toLowerCase() === type.toLowerCase());
  const why: string[] = [];
  let n = Math.max(0, Math.floor(amount));
  if (half) n = Math.floor(n / 2);
  if (half) why.push('saved');
  if (on(traits?.immune)) return { amount: 0, why: `immune to ${type.toLowerCase()}` };
  if (on(traits?.resist) || has(x, 'Petrified')) {
    n = Math.floor(n / 2);
    why.push('resistant');
  }
  if (on(traits?.vulnerable)) {
    n *= 2;
    why.push('vulnerable');
  }
  return { amount: n, why: why.join(', ') };
}

const without = (x: Fighter, ...names: string[]) => x.conditions.filter((c) => !names.includes(c.name));
export interface Result {
  fight: Fight;
  /** For the DM, now. */
  text: string;
}
/** Damage: temporary hit points go first. At 0 a monster dies, and a character falls and starts death saves. */
export function hurt(
  f: Fight,
  id: string,
  amount: number,
  type = '',
  traits: Traits | null = null,
  half = false,
): Result {
  const x = f.fighters.find((o) => o.id === id);
  if (!x || x.dead || !x.max) return { fight: f, text: '' };
  const t = taken(x, amount, type, traits, half);
  const kind = type ? ` ${type.toLowerCase()}` : '';
  const said = [`${x.name} takes ${t.amount}${kind} damage${t.why ? ` (${t.why})` : ''}`];
  if (!t.amount) return { fight: change(f, id, (o) => o, `${said[0]}.`), text: `${said[0]}.` };
  const temp = Math.max(0, x.temp - t.amount);
  const through = t.amount - (x.temp - temp);
  const hp = Math.max(0, x.hp - through);
  const next: Fighter = { ...x, temp, hp };
  if (!x.hp && through) {
    // Already down: a failed death save, or two for a critical hit, which the DM adds.
    const bad = Math.min(3, (x.deaths?.bad ?? 0) + 1);
    const dead = bad >= 3 || through >= x.max;
    Object.assign(next, { deaths: { ok: 0, bad }, ...(dead ? { dead: true } : {}) });
    said.push(dead ? 'and dies' : 'which is a failed death save (two for a critical hit)');
  } else if (!hp && through) {
    const dead = x.side === 'foes' || through - x.hp >= x.max;
    next.conditions = without(x, 'Concentration', 'Unconscious');
    if (dead) next.dead = true;
    else {
      next.conditions = [...next.conditions, { name: 'Unconscious' }];
      next.deaths = { ok: 0, bad: 0 };
    }
    said.push(dead ? (x.side === 'foes' ? 'and is defeated' : 'and dies outright') : 'and falls unconscious');
  }
  let text = `${said.join(' ')}.`;
  if (hp && has(x, 'Concentration'))
    text += ` Constitution save, DC ${Math.min(30, Math.max(10, Math.floor(t.amount / 2)))}, to keep concentration.`;
  return { fight: change(f, id, () => next, text), text };
}
/** Healing also brings back someone at 0, or a creature marked as defeated by mistake. */
export function heal(f: Fight, id: string, amount: number): Result {
  const x = f.fighters.find((o) => o.id === id);
  const n = Math.max(0, Math.floor(amount));
  if (!x || !n || !x.max) return { fight: f, text: '' };
  const hp = Math.min(x.max, x.hp + n);
  const text = `${x.name} gets ${hp - x.hp} hit points back${x.hp ? '' : ' and is up again'}.`;
  return {
    fight: change(
      f,
      id,
      () => ({
        ...x,
        hp,
        dead: undefined,
        deaths: undefined,
        conditions: x.hp ? x.conditions : without(x, 'Unconscious'),
      }),
      text,
    ),
    text,
  };
}
/** Temporary hit points don't add up: the higher number stays. */
export function shield(f: Fight, id: string, amount: number): Result {
  const x = f.fighters.find((o) => o.id === id);
  const n = Math.max(0, Math.floor(amount));
  if (!x || !n) return { fight: f, text: '' };
  const text =
    n > x.temp
      ? `${x.name} has ${n} temporary hit points.`
      : `${x.name} keeps the ${x.temp} temporary hit points it had.`;
  return { fight: update(f, id, { temp: Math.max(x.temp, n) }, text), text };
}
export type Death = 'ok' | 'bad' | 'one' | 'twenty';
export function deathSave(f: Fight, id: string, how: Death): Result {
  const x = f.fighters.find((o) => o.id === id);
  if (!x || x.hp || x.dead || !x.max) return { fight: f, text: '' };
  if (how === 'twenty') {
    const r = heal(f, id, 1);
    return { ...r, text: `Natural 20: ${r.text}` };
  }
  const old = x.deaths ?? { ok: 0, bad: 0 };
  const deaths = {
    ok: Math.min(3, old.ok + (how === 'ok' ? 1 : 0)),
    bad: Math.min(3, old.bad + (how === 'bad' ? 1 : how === 'one' ? 2 : 0)),
  };
  const dead = deaths.bad >= 3;
  const text = dead
    ? `${x.name} dies.`
    : deaths.ok >= 3
      ? `${x.name} is stable.`
      : `${x.name}: ${deaths.ok} death saves made, ${deaths.bad} failed.`;
  return { fight: update(f, id, { deaths, ...(dead ? { dead: true } : {}) }, text), text };
}

// ---- conditions ------------------------------------------------------------------------------------------------

export function addCondition(f: Fight, id: string, name: string, rounds = 0, immune: string[] = []): Result {
  const x = f.fighters.find((o) => o.id === id);
  if (!x || !Object.hasOwn(CONDITIONS, name)) return { fight: f, text: '' };
  if (immune.some((i) => i.toLowerCase() === name.toLowerCase()))
    return { fight: f, text: `${x.name} is immune to ${name}.` };
  const old = x.conditions.find((c) => c.name === name);
  const level = name === 'Exhaustion' ? Math.min(6, (old?.level ?? 0) + 1) : 0;
  const lost = HELPLESS.includes(name) && has(x, 'Concentration');
  const text = `${x.name} is now ${name === 'Concentration' ? 'concentrating' : name.toLowerCase().replace('exhaustion', `at exhaustion level ${level}`)}${rounds ? ` for ${rounds} ${rounds > 1 ? 'rounds' : 'round'}` : ''}.${lost ? ' That ends its concentration.' : ''}${level === 6 ? ' That is deadly.' : ''}`;
  return {
    fight: change(
      f,
      id,
      () => ({
        ...x,
        ...(level === 6 ? { dead: true } : {}),
        conditions: [
          ...without(x, name, ...(lost ? ['Concentration'] : [])),
          { name, ...(rounds > 0 ? { rounds } : {}), ...(level ? { level } : {}) },
        ],
      }),
      text,
    ),
    text,
  };
}
/** Exhaustion goes down one level at a time. */
export function endCondition(f: Fight, id: string, name: string): Fight {
  const x = f.fighters.find((o) => o.id === id);
  const old = x?.conditions.find((c) => c.name === name);
  if (!x || !old) return f;
  const less = old.level && old.level > 1 ? old.level - 1 : 0;
  return update(
    f,
    id,
    {
      conditions: less
        ? x.conditions.map((c) => (c === old ? { ...c, level: less } : c))
        : x.conditions.filter((c) => c !== old),
    },
    less ? `${x.name} goes down to exhaustion level ${less}.` : `${name} ends on ${x.name}.`,
  );
}

/** What the defeated monsters are worth, in total and for each character. */
export function reward(f: Fight): { total: number; each: number } {
  const total = f.fighters.reduce((n, x) => n + (x.side === 'foes' && x.dead ? x.xp : 0), 0);
  const party = f.fighters.filter((x) => x.side === 'party').length;
  return { total, each: party ? Math.floor(total / party) : 0 };
}
