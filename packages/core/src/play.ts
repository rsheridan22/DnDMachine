// Readers for homebrew monsters, encounters and maps. Files come from other people: bad values are dropped or clamped.
import {
  ABILITIES,
  type Ability,
  type Campaign,
  type Encounter,
  type Fight,
  type GameMap,
  type Monster,
  type MonsterAction,
} from './types.ts';

type Loose = Record<string, any>;
const obj = (x: unknown): Loose => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Loose) : {});
const list = (x: unknown, max: number): any[] => (Array.isArray(x) ? x.slice(0, max) : []);
const text = (x: unknown, max: number) =>
  typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, max) : '';
const num = (x: unknown, lo: number, hi: number, or: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or;
const int = (x: unknown, lo: number, hi: number, or: number) => Math.trunc(num(x, lo, hi, or));
const id = (x: unknown, prefix: string) =>
  typeof x === 'string' && /^[a-z0-9-]{3,80}$/.test(x) && !x.startsWith('srd-') ? x : newId(prefix);
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const DICE = /^\d{1,3}(d\d{1,3}([+-]\d{1,3})?)?$/;
function readAction(x: unknown): MonsterAction {
  const a = obj(x);
  const attack = obj(a.attack);
  const save = obj(a.save);
  const multi = list(a.multi, 10)
    .map((m) => ({ actions: list(m?.actions, 10).map((n) => text(n, 80)), count: int(m?.count, 1, 20, 1) }))
    .filter((m) => m.actions.length);
  return {
    name: text(a.name, 120) || 'Action',
    text: text(a.text, 5000),
    damage: list(a.damage, 10)
      .filter((d) => DICE.test(d?.dice))
      .map((d) => ({
        dice: d.dice,
        type: text(d.type, 40),
        ...(d.when ? { when: text(d.when, 200) } : {}),
        ...(d.instead ? { instead: true } : {}),
      })),
    ...(['melee', 'ranged', 'either'].includes(attack.kind)
      ? {
          attack: {
            kind: attack.kind,
            bonus: int(attack.bonus, -20, 40, 0),
            ...(attack.reach ? { reach: int(attack.reach, 0, 1000, 5) } : {}),
            ...(attack.range ? { range: int(attack.range, 0, 5000, 30) } : {}),
          },
        }
      : {}),
    ...(ABILITIES.includes(save.ability)
      ? { save: { ability: save.ability as Ability, dc: int(save.dc, 1, 40, 10), half: !!save.half } }
      : {}),
    ...(multi.length ? { multi } : {}),
    ...(a.recharge ? { recharge: int(a.recharge, 2, 6, 6) } : {}),
    ...(a.perDay ? { perDay: int(a.perDay, 1, 20, 1) } : {}),
  };
}

export function readMonster(input: unknown): Monster {
  const x = obj(input);
  const six = (o: unknown, lo: number, hi: number, or: (a: Ability) => number) =>
    Object.fromEntries(ABILITIES.map((a) => [a, int(obj(o)[a], lo, hi, or(a))])) as Record<Ability, number>;
  const scores = six(x.scores, 1, 30, () => 10);
  const words = (v: unknown) =>
    list(v, 30)
      .map((s) => text(s, 200))
      .filter(Boolean);
  const actions = (v: unknown) => list(v, 40).map(readAction);
  const cr = num(x.cr, 0, 30, 0);
  return {
    id: id(x.id, 'mon'),
    v: 1,
    source: 'homebrew',
    name: text(x.name, 120).trim() || 'Unnamed monster',
    size: text(x.size, 40) || 'Medium',
    type: text(x.type, 80),
    alignment: text(x.alignment, 80),
    ac: int(x.ac, 1, 40, 10),
    hp: int(x.hp, 1, 5000, 1),
    hitDice: DICE.test(x.hitDice) ? x.hitDice : '',
    speed: Object.fromEntries(
      ['walk', 'fly', 'swim', 'climb', 'burrow'].flatMap((k) =>
        obj(x.speed)[k] ? [[k, int(x.speed[k], 0, 1000, 0)]] : [],
      ),
    ),
    ...(x.hover ? { hover: true } : {}),
    scores,
    saves: six(x.saves, -10, 40, (a) => Math.floor((scores[a] - 10) / 2)),
    skills: Object.fromEntries(
      Object.entries(obj(x.skills))
        .filter(([, n]) => Number.isFinite(n))
        .slice(0, 20)
        .map(([k, n]) => [text(k, 40), int(n, -10, 40, 0)]),
    ),
    initiative: int(x.initiative, -10, 40, Math.floor((scores.dex - 10) / 2)),
    resist: words(x.resist),
    immune: words(x.immune),
    vulnerable: words(x.vulnerable),
    conditionImmune: words(x.conditionImmune),
    senses: text(x.senses, 300),
    passivePerception: int(x.passivePerception, 0, 60, 10),
    languages: text(x.languages, 300),
    cr,
    xp: int(x.xp, 0, 1_000_000, 0),
    pb: int(x.pb, 2, 9, Math.max(2, Math.ceil(cr / 4) + 1)),
    gear: text(x.gear, 500),
    traits: actions(x.traits),
    actions: actions(x.actions),
    bonusActions: actions(x.bonusActions),
    reactions: actions(x.reactions),
    legendary: actions(x.legendary),
  };
}

export function readEncounter(input: unknown): Encounter {
  const x = obj(input);
  return {
    id: id(x.id, 'enc'),
    v: 1,
    source: 'homebrew',
    name: text(x.name, 120).trim() || 'Unnamed encounter',
    party: list(x.party, 20)
      .map((p) => text(p, 80))
      .filter(Boolean),
    monsters: list(x.monsters, 60).flatMap((m) => {
      const monster = m?.monster ? readMonster(m.monster) : undefined;
      const ref = monster?.id ?? text(m?.id, 100);
      if (!ref) return [];
      const c = obj(m.changes);
      const changes = {
        ...(text(c.name, 120) ? { name: text(c.name, 120) } : {}),
        ...(Number.isFinite(c.hp) ? { hp: int(c.hp, 1, 5000, 1) } : {}),
        ...(Number.isFinite(c.ac) ? { ac: int(c.ac, 1, 40, 10) } : {}),
      };
      return [
        {
          id: ref,
          count: int(m.count, 1, 100, 1),
          ...(m.round > 1 ? { round: int(m.round, 1, 50, 1) } : {}),
          ...(Object.keys(changes).length ? { changes } : {}),
          ...(monster ? { monster } : {}),
        },
      ];
    }),
    ...(typeof x.mapId === 'string' && x.mapId ? { mapId: text(x.mapId, 80) } : {}),
    notes: text(x.notes, 20000),
  };
}

export const MAP_MAX = 200;
export function readMap(input: unknown): GameMap {
  const x = obj(input);
  const width = int(x.width, 1, MAP_MAX, 30);
  const height = int(x.height, 1, MAP_MAX, 20);
  const terrain = list(x.terrain, width * height).map((t) => text(t, 30));
  while (terrain.length < width * height) terrain.push('');
  const doors = ['open', 'closed', 'locked', 'secret', 'window', 'window-open', 'window-shut'];
  return {
    id: id(x.id, 'map'),
    v: 1,
    source: 'homebrew',
    ...(['town', 'continent'].includes(x.kind) ? { kind: x.kind } : {}),
    name: text(x.name, 120).trim() || 'Unnamed map',
    width,
    height,
    feetPerSquare: num(x.feetPerSquare, 1, x.kind === 'continent' ? 5280 * 1000 : 1000, 5),
    terrain,
    walls: list(x.walls, 20000).map((w) => ({
      x1: num(w?.x1, 0, width, 0),
      y1: num(w?.y1, 0, height, 0),
      x2: num(w?.x2, 0, width, 0),
      y2: num(w?.y2, 0, height, 0),
      ...(doors.includes(w?.door) ? { door: w.door } : w?.rail ? { rail: true as const } : {}),
    })),
    labels: list(x.labels, 1000).map((l) => ({
      x: num(l?.x, 0, width, 0),
      y: num(l?.y, 0, height, 0),
      text: text(l?.text, 300),
      ...(l?.secret ? { secret: true } : {}),
      ...(l?.big ? { big: true } : {}),
      ...(l?.to && typeof l.to === 'string' ? { to: text(l.to, 100) } : {}),
    })),
    ...(Array.isArray(x.paths) && x.paths.length
      ? {
          paths: list(x.paths, 500).flatMap((p) => {
            const points = list(p?.points, 4000).map((n, i) => num(n, 0, i % 2 ? height : width, 0));
            if (points.length % 2) points.pop();
            return ['river', 'road', 'border'].includes(p?.kind) && points.length >= 4
              ? [{ kind: p.kind, points }]
              : [];
          }),
        }
      : {}),
    tokens: list(x.tokens, 500).map((t) => ({
      id: text(t?.id, 80) || newId('tok'),
      x: num(t?.x, 0, width, 0),
      y: num(t?.y, 0, height, 0),
      size: num(t?.size, 0.5, 10, 1),
      label: text(t?.label, 80),
      ...(['character', 'monster'].includes(t?.ref?.type) && t.ref.id
        ? { ref: { type: t.ref.type, id: text(t.ref.id, 100) } }
        : {}),
      ...(t?.hidden ? { hidden: true } : {}),
      ...(t?.party ? { party: true } : {}),
      ...(t?.light > 0 ? { light: num(t.light, 5, 500, 40) } : {}),
    })),
    ...(x.fog && typeof x.fog === 'object'
      ? {
          fog: {
            seen: text(x.fog.seen, Math.ceil((width * height) / 4)).replace(/[^0-9a-f]/g, '0'),
            sight: ['line', 'hand'].includes(x.fog.sight)
              ? x.fog.sight
              : int(x.fog.sight, 5, 5280 * 10000, 60),
            ...(x.fog.dark ? { dark: true } : {}),
          },
        }
      : {}),
  };
}

export function readCampaign(input: unknown): Campaign {
  const x = obj(input);
  const ids = (v: unknown) => [
    ...new Set(
      list(v, 1000)
        .map((i) => text(i, 100))
        .filter(Boolean),
    ),
  ];
  /** Two scenes with one id could not be told apart. */
  const once = <T extends { id: string }>(l: T[]) => {
    const seen = new Set<string>();
    return l.filter((o) => !seen.has(o.id) && seen.add(o.id));
  };
  return {
    id: id(x.id, 'camp'),
    v: 1,
    source: 'homebrew',
    name: text(x.name, 120).trim() || 'Unnamed campaign',
    characters: ids(x.characters),
    encounters: ids(x.encounters),
    maps: ids(x.maps),
    items: ids(x.items),
    scenes: once(
      list(x.scenes, 500).map((s) => ({
        id: id(s?.id, 'scene'),
        title: text(s?.title, 300),
        notes: text(s?.notes, 20000),
        ...(text(s?.key, 12).trim() ? { key: text(s.key, 12).trim() } : {}),
        ...(text(s?.part, 120).trim() ? { part: text(s.part, 120).trim() } : {}),
        ...(text(s?.read, 20000) ? { read: text(s.read, 20000) } : {}),
        ...(ids(s?.npcs).length ? { npcs: ids(s.npcs) } : {}),
        ...(s?.done ? { done: true } : {}),
        ...(text(s?.encounterId, 80) ? { encounterId: text(s.encounterId, 80) } : {}),
        ...(text(s?.mapId, 80) ? { mapId: text(s.mapId, 80) } : {}),
      })),
    ),
    npcs: once(
      list(x.npcs, 500).map((n) => ({
        id: id(n?.id, 'npc'),
        name: text(n?.name, 120),
        role: text(n?.role, 300),
        look: text(n?.look, 5000),
        facts: once(
          list(n?.facts, 100)
            .filter((f) => text(f?.text, 1000).trim())
            .map((f) => ({
              id: id(f.id, 'fact'),
              text: text(f.text, 1000),
              ...(f.told ? { told: true } : {}),
            })),
        ),
        notes: text(n?.notes, 20000),
        ...(text(n?.monsterId, 100) ? { monsterId: text(n.monsterId, 100) } : {}),
      })),
    ),
    sessions: once(
      list(x.sessions, 1000).map((s) => ({
        id: id(s?.id, 'day'),
        date: /^\d{4}-\d{2}-\d{2}$/.test(s?.date) ? s.date : '',
        text: text(s?.text, 20000),
      })),
    ),
    notes: text(x.notes, 50000),
  };
}

export function readFight(input: unknown): Fight | null {
  const x = obj(input);
  if (!text(x.mapId, 80)) return null;
  const seen = new Set<string>();
  return {
    id: id(x.id, 'fight'),
    v: 1,
    source: 'homebrew',
    name: text(x.name, 120).trim() || 'Fight',
    mapId: text(x.mapId, 80),
    ...(text(x.encounterId, 80) ? { encounterId: text(x.encounterId, 80) } : {}),
    round: int(x.round, 0, 9999, 0),
    turn: text(x.turn, 80),
    ...(x.start && typeof x.start === 'object'
      ? { start: { x: num(x.start.x, 0, MAP_MAX, 0), y: num(x.start.y, 0, MAP_MAX, 0) } }
      : {}),
    ...(x.dash ? { dash: true } : {}),
    ...(['party', 'foes'].includes(x.surprised) ? { surprised: x.surprised } : {}),
    fighters: list(x.fighters, 500).flatMap((f) => {
      const key = text(f?.id, 80);
      if (!key || seen.has(key)) return [];
      seen.add(key);
      const max = int(f.max, 0, 5000, 0);
      return [
        {
          id: key,
          name: text(f.name, 120),
          side: f.side === 'party' ? ('party' as const) : ('foes' as const),
          initiative: Number.isFinite(f.initiative) ? num(f.initiative, -100, 100, 0) : null,
          bonus: int(f.bonus, -20, 40, 0),
          ac: int(f.ac, 0, 60, 10),
          hp: int(f.hp, 0, max, max),
          max,
          temp: int(f.temp, 0, 5000, 0),
          xp: int(f.xp, 0, 1_000_000, 0),
          conditions: list(f.conditions, 30).flatMap((c) =>
            text(c?.name, 60)
              ? [
                  {
                    name: text(c.name, 60),
                    ...(c.rounds > 0 ? { rounds: int(c.rounds, 1, 999, 1) } : {}),
                    ...(c.level > 0 ? { level: int(c.level, 1, 6, 1) } : {}),
                  },
                ]
              : [],
          ),
          ...(f.round > 1 ? { round: int(f.round, 1, 999, 1) } : {}),
          ...(f.deaths ? { deaths: { ok: int(f.deaths.ok, 0, 3, 0), bad: int(f.deaths.bad, 0, 3, 0) } } : {}),
          ...(f.dead ? { dead: true } : {}),
          ...(f.reacted ? { reacted: true } : {}),
        },
      ];
    }),
    log: list(x.log, 300).map((l) => text(l, 300)),
  };
}
