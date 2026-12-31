// One fight, from initiative until one side has nobody standing. No map: everyone can reach everyone. The tactics are
// written out for the DM in `assumptions` in report.ts; change them together.
import type { Ability } from '@dnd/core';
import { average, rollDice, type Rng } from './dice.ts';
import type { Area, Cond, Part, Pc, PcSpell, Plan, Rider, Strike, Tactics, Unit } from './types.ts';

export const MAX_ROUNDS = 60;

interface Fx extends Rider {
  src: Body;
  /** Put on during the source's own turn, so that turn's end doesn't count. */
  fresh: boolean;
}

/** A unit during one fight. */
export interface Body {
  u: Unit;
  hp: number;
  temp: number;
  /** Characters at 0 HP are down; `gone` is dead. */
  down: boolean;
  gone: boolean;
  wasDown: boolean;
  stable: boolean;
  passes: number;
  fails: number;
  init: number;
  fx: Fx[];
  c: Record<Cond, boolean>;
  reaction: boolean;
  bonusLeft: boolean;
  slotUsed: boolean;
  /** Once-per-turn things already used this turn. */
  done: Set<string>;
  left: number[];
  legendary: number;
  legendaryDone: Set<string>;
  resists: number;
  noRegen: boolean;
  focus: Body | null;
  /** Somebody it hurt this turn was already Bloodied. */
  blood: boolean;
  /** The next attack against it has Advantage. */
  marked: boolean;
  /** Its next attack has Disadvantage (Sap), until this body's next turn. */
  sappedBy: Body | null;
  /** Advantage against this target on the next attack (Vex). */
  vex: Body | null;
  vexFresh: boolean;
  acBonus: number;
  reckless: boolean;
  aim: boolean;
  dealt: number;
  /** Damage dealt by each attack or spell, and damage lost to Resistance and Immunity. */
  by: Record<string, number>;
  lost: number;
  // characters
  raging: boolean;
  innate: boolean;
  favor: boolean;
  conc: { kind: 'bless' | 'mark' | 'weapon' | 'zone' | 'repeat'; strike?: Strike; target?: Body } | null;
  blessedBy: Body | null;
  slots: number[];
  free: Record<string, number>;
  pool: {
    rage: number;
    focus: number;
    surge: number;
    wind: number;
    hands: number;
    potions: number;
    indomitable: number;
    relentless: number;
    breath: number;
    extra: number;
    innate: number;
    smite: number;
  };
}

export interface Outcome {
  /** 1: the party wins. 0: every character is down. -1: nobody has won after the last round. */
  winner: 1 | 0 | -1;
  rounds: number;
  bodies: Body[];
  /** The first character to drop. */
  first: Body | null;
}

const CONDS: Cond[] = [
  'prone',
  'restrained',
  'blinded',
  'poisoned',
  'frightened',
  'grappled',
  'incapacitated',
  'stunned',
  'paralyzed',
  'unconscious',
  'petrified',
];
const CHOICE = ['acid', 'cold', 'fire', 'lightning', 'poison', 'thunder'];
const PHYSICAL = new Set(['bludgeoning', 'piercing', 'slashing']);

function start(u: Unit): Body {
  const pc = u.pc;
  return {
    u,
    hp: u.startHp,
    temp: u.temp,
    down: u.startHp <= 0,
    gone: false,
    wasDown: u.startHp <= 0,
    stable: false,
    passes: 0,
    fails: 0,
    init: 0,
    fx: [],
    c: Object.fromEntries(CONDS.map((c) => [c, false])) as Record<Cond, boolean>,
    reaction: true,
    bonusLeft: true,
    slotUsed: false,
    done: new Set(),
    left: u.limits.map((l) => l.uses ?? 1),
    legendary: u.legendaryUses,
    legendaryDone: new Set(),
    resists: u.legendaryResist,
    noRegen: false,
    focus: null,
    blood: false,
    marked: false,
    sappedBy: null,
    vex: null,
    vexFresh: false,
    acBonus: 0,
    reckless: false,
    aim: false,
    dealt: 0,
    by: {},
    lost: 0,
    raging: false,
    innate: false,
    favor: false,
    conc: null,
    blessedBy: null,
    slots: pc ? [...pc.slots] : [],
    free: pc ? { ...pc.free } : {},
    pool: {
      rage: pc?.rage?.uses ?? 0,
      focus: pc?.focus ?? 0,
      surge: pc?.surge ?? 0,
      wind: pc?.secondWind ?? 0,
      hands: pc?.layOnHands ?? 0,
      potions: pc?.potions ?? 0,
      indomitable: pc?.indomitable ?? 0,
      relentless: pc?.relentless ?? 0,
      breath: pc?.breath?.uses ?? 0,
      extra: pc?.hitExtra?.uses ?? 0,
      innate: pc?.innate ?? 0,
      smite: pc?.freeSmite ?? 0,
    },
  };
}

/** The chance that an attack roll hits: a 1 always misses and a 20 always hits. `adv` is 1, 0 or -1. */
export function hitChance(bonus: number, ac: number, adv = 0, critOn = 20): number {
  const p = Math.min(0.95, Math.max((21 - critOn) / 20, (21 + bonus - ac) / 20));
  return adv > 0 ? 1 - (1 - p) ** 2 : adv < 0 ? p * p : p;
}
/** The chance to pass a save. Unlike attacks, a 1 or a 20 has no special meaning. */
export function saveChance(bonus: number, dc: number, adv = 0): number {
  const p = Math.min(1, Math.max(0, (21 + bonus - dc) / 20));
  return adv > 0 ? 1 - (1 - p) ** 2 : adv < 0 ? p * p : p;
}
/** How many of `standing` creatures an area catches: a share of them, limited by its size. */
export function caught(area: Area | undefined, standing: number, share: number): number {
  if (!area) return Math.min(1, standing);
  if (area.targets) return Math.min(area.targets, standing);
  const f = area.feet;
  const cap =
    area.shape === 'line'
      ? 3
      : area.shape === 'sphere'
        ? f <= 5
          ? 2
          : f <= 10
            ? 3
            : f <= 20
              ? 6
              : 99
        : f <= 5
          ? 2
          : f <= 15
            ? 3
            : f <= 30
              ? 6
              : 99;
  return Math.min(standing, cap, Math.max(1, Math.ceil(standing * share - 1e-9)));
}

export function fight(units: Unit[], tactics: Tactics, random: Rng, maxRounds = MAX_ROUNDS): Outcome {
  const all = units.map(start);
  const sides: [Body[], Body[]] = [all.filter((b) => b.u.side === 0), all.filter((b) => b.u.side === 1)];
  const lastArrival = Math.max(1, ...units.map((u) => u.round));
  const limit = maxRounds + lastArrival - 1;
  const here = new Set<Body>();
  let order: Body[] = [];
  let turn: Body | null = null;
  let first: Body | null = null;
  /** The attack or spell being worked out, for the damage totals. */
  let label = '';

  const d = (n: number) => 1 + Math.floor(random() * n);
  const roll = (x: Part['dice'], crit = false, low = false) => rollDice(x, random, crit, low);
  const up = (b: Body) => !b.gone && !b.down && here.has(b);
  const standing = (side: 0 | 1) => sides[side].filter(up);
  const foes = (b: Body) => standing(b.u.side === 0 ? 1 : 0);
  const helpless = (b: Body) =>
    b.c.incapacitated || b.c.stunned || b.c.paralyzed || b.c.unconscious || b.c.petrified;
  const bloodied = (b: Body) => b.hp <= b.u.hp / 2;
  const pick = <T>(l: T[]): T => l[Math.floor(random() * l.length)]!;

  function d20(b: Body, adv: number): number {
    const one = () => {
      const r = d(20);
      return r === 1 && b.u.pc?.lucky ? d(20) : r;
    };
    const a = one();
    return adv > 0 ? Math.max(a, one()) : adv < 0 ? Math.min(a, one()) : a;
  }

  // ---- conditions
  function refresh(b: Body) {
    for (const c of CONDS) b.c[c] = false;
    for (const f of b.fx) for (const c of f.conds) b.c[c] = true;
    if (helpless(b) && b.conc) dropConc(b);
    if (helpless(b)) b.raging = false;
    if (b.gone || helpless(b)) freeGrapples(b);
  }
  function freeGrapples(src: Body) {
    for (const b of all)
      if (b !== src && b.fx.some((f) => f.ends === 'escape' && f.src === src)) {
        b.fx = b.fx.filter((f) => !(f.ends === 'escape' && f.src === src));
        refresh(b);
      }
  }
  function addFx(t: Body, r: Rider, src: Body) {
    if (t.gone || t.down) return;
    const conds = r.conds.filter((c) => !t.u.immuneConds.includes(c));
    if (!conds.length) return;
    t.fx = t.fx.filter((f) => f.conds.join() !== conds.join() || f.ends === 'fight');
    t.fx.push({ ...r, conds, src, fresh: turn === src });
    refresh(t);
  }
  function endFx(b: Body, gone: (f: Fx) => boolean) {
    const n = b.fx.length;
    b.fx = b.fx.filter((f) => !gone(f));
    if (b.fx.length !== n) refresh(b);
  }

  // ---- saves
  function saveAdv(t: Body, ability: Ability, spell: boolean, conds: Cond[]): number {
    let adv = 0;
    const has = t.u.saveAdv;
    if (has.includes('all') || (spell && has.includes('spells')) || has.includes(ability)) adv = 1;
    if (conds.some((c) => has.includes(c))) adv = 1;
    if (ability === 'str' && t.raging) adv = 1;
    if (ability === 'dex' && t.u.pc?.dangerSense && !helpless(t)) adv = 1;
    if (t.u.furySaves && bloodied(t)) adv = 1;
    if (ability === 'dex' && t.c.restrained) adv -= 1;
    return adv;
  }
  /** True when the save succeeds. `disabling`: worth a Legendary Resistance. */
  function save(t: Body, ability: Ability, dc: number, spell: boolean, conds: Cond[] = []): boolean {
    let ok = false;
    const autoFail =
      (ability === 'str' || ability === 'dex') &&
      (t.c.paralyzed || t.c.stunned || t.c.unconscious || t.c.petrified);
    if (!autoFail) {
      const adv = saveAdv(t, ability, spell, conds);
      const bonus = t.u.saves[ability] + (blessed(t) ? d(4) : 0);
      ok = d20(t, adv) + bonus >= dc;
      if (!ok && t.pool.indomitable > 0) {
        t.pool.indomitable--;
        ok = d20(t, adv) + bonus + t.u.pc!.fighterLevel >= dc;
      }
    }
    if (!ok && t.resists > 0 && conds.some((c) => c !== 'prone' && c !== 'grappled')) {
      t.resists--;
      ok = true;
    }
    return ok;
  }
  const blessed = (t: Body) => t.blessedBy?.conc?.kind === 'bless';
  function dropConc(b: Body) {
    b.conc = null;
  }

  // ---- damage
  const mult = (t: Body, type: string): number => {
    if (type === 'choice') return Math.max(...CHOICE.map((x) => t.u.mult[x] ?? 1));
    const m = t.u.mult[type] ?? 1;
    return t.raging && m >= 1 && PHYSICAL.has(type) ? m / 2 : m;
  };
  type Hit = [string, number][];
  function hurt(t: Body, hit: Hit, by: Body, how: { attack?: boolean; crit?: boolean; dexSave?: boolean }) {
    if (t.gone) return;
    let total = 0;
    let holy = false;
    for (const [type, n] of hit) {
      const m = mult(t, type);
      const got = m === 0 ? 0 : Math.floor(Math.max(0, n) * m);
      total += got;
      if (m < 1) by.lost += n - got;
      if (got && type === 'radiant') holy = true;
      if (got && t.u.regen?.stop.includes(type)) t.noRegen = true;
    }
    const pc = t.u.pc;
    if (pc && how.attack && total > 0 && t.reaction && !t.down && !helpless(t)) {
      if (pc.deflect && (pc.deflectAll || hit.some(([x]) => PHYSICAL.has(x)))) {
        t.reaction = false;
        total = Math.max(0, total - d(10) - pc.deflect);
      } else if (pc.uncannyDodge) {
        t.reaction = false;
        total = Math.floor(total / 2);
      }
    }
    if (total <= 0) return;
    if (t.down) {
      t.stable = false;
      t.fails += how.crit ? 2 : 1;
      if (total >= t.u.hp || t.fails >= 3) die(t);
      return;
    }
    if (bloodied(t)) by.blood = true;
    const real = Math.min(total, t.hp + t.temp);
    by.dealt += real;
    by.by[label] = (by.by[label] ?? 0) + real;
    const soaked = Math.min(t.temp, total);
    t.temp -= soaked;
    const rest = total - soaked;
    t.hp -= rest;
    if (t.fx.some((f) => f.wakes)) endFx(t, (f) => !!f.wakes);
    if (t.hp <= 0) {
      const over = -t.hp;
      t.hp = 0;
      if (t.u.hero) {
        if (over >= t.u.hp) return die(t);
        if (t.pool.relentless > 0) {
          t.pool.relentless--;
          t.hp = 1;
        } else return fall(t);
      } else if (
        t.u.fortitude &&
        !holy &&
        !how.crit &&
        d20(t, 0) + t.u.saves.con + (blessed(t) ? d(4) : 0) >= 5 + total
      )
        t.hp = 1;
      else return die(t);
    }
    if (t.conc && !save2(t, Math.min(30, Math.max(10, Math.floor(total / 2))))) dropConc(t);
  }
  /** A Constitution save to keep concentrating. */
  function save2(t: Body, dc: number): boolean {
    const adv = saveAdv(t, 'con', false, []) || (t.u.pc?.concentrationAdv ? 1 : 0);
    return d20(t, adv) + t.u.saves.con + (blessed(t) ? d(4) : 0) >= dc;
  }
  function clear(t: Body) {
    t.fx = [];
    t.raging = false;
    t.reckless = false;
    dropConc(t);
    refresh(t);
  }
  function fall(t: Body) {
    first ??= t;
    t.down = true;
    t.wasDown = true;
    t.stable = false;
    t.passes = t.fails = 0;
    t.temp = 0;
    clear(t);
    freeGrapples(t);
  }
  function die(t: Body) {
    if (t.u.hero) first ??= t;
    t.hp = 0;
    t.down = t.gone = true;
    t.wasDown = true;
    clear(t);
    freeGrapples(t);
    const burst = t.u.deathBurst;
    if (burst) area(t, burst, undefined);
  }
  function heal(t: Body, n: number) {
    if (t.gone || n <= 0) return;
    t.hp = Math.min(t.u.hp, t.hp + n);
    if (t.down) {
      t.down = t.stable = false;
      t.passes = t.fails = 0;
      // It falls Prone when it drops, and stands up at the start of its turn.
      addFx(t, { conds: ['prone'], ends: 'stand' }, t);
    }
  }

  // ---- attacks
  function advOf(b: Body, s: Strike, t: Body): number {
    let adv = 0;
    let dis = 0;
    const w = s.weapon;
    if (
      t.down ||
      t.c.restrained ||
      t.c.blinded ||
      t.c.stunned ||
      t.c.paralyzed ||
      t.c.unconscious ||
      t.c.petrified
    )
      adv++;
    if (t.c.prone) s.melee ? adv++ : dis++;
    if (t.reckless || t.marked || b.aim || b.vex === t) adv++;
    if (b.reckless && w?.str) adv++;
    if (s.spell && b.innate) adv++;
    if (s.advGrappled && t.c.grappled) adv++;
    if (b.u.pack && sides[b.u.side].some((x) => x !== b && up(x) && !helpless(x))) adv++;
    if (b.u.fury && bloodied(b)) adv++;
    if (b.u.bloodFrenzy && t.hp < t.u.hp) adv++;
    if (b.c.poisoned || b.c.frightened || b.c.restrained || b.c.blinded || b.c.prone) dis++;
    if (b.sappedBy) dis++;
    if (t.u.blurred && !helpless(t)) dis++;
    return adv && !dis ? 1 : dis && !adv ? -1 : 0;
  }
  const partOn = (p: Part, adv: number, b: Body, t: Body) =>
    !p.when || (p.when === 'advantage' ? adv > 0 : p.when === 'grappled' ? t.c.grappled : bloodied(b));
  function partsFor(s: Strike, adv: number, b: Body, t: Body): Part[] {
    const l = s.parts;
    if (!l.some((p) => p.when)) return l;
    const instead = l.find((p) => p.instead && partOn(p, adv, b, t));
    return l.filter((p, i) => (p.instead ? p === instead : !(instead && i === 0) && partOn(p, adv, b, t)));
  }
  /** One attack roll. Returns true on a hit. */
  function attack(b: Body, s: Strike, t: Body): boolean {
    label = s.name;
    const adv = advOf(b, s, t);
    b.aim = false;
    t.marked = false;
    b.sappedBy = null;
    if (b.vex === t) b.vex = null;
    const pc = b.u.pc;
    const w = s.weapon;
    const r = d20(b, adv);
    const total = r + s.bonus! + (blessed(b) ? d(4) : 0);
    let crit = r >= (w ? b.u.critOn : 20);
    let ac = t.u.ac + t.acBonus;
    let hit = r !== 1 && (crit || total >= ac);
    if (hit && !crit && t.reaction && !t.down && !helpless(t)) {
      const tp = t.u.pc;
      if (t.u.parry && s.melee && total < ac + t.u.parry) {
        t.reaction = false;
        hit = false;
      } else if (tp?.shield && total < ac + 5) {
        const slot = lowest(t, 1);
        if (slot) {
          t.slots[slot]!--;
          t.reaction = false;
          t.acBonus = 5;
          ac += 5;
          hit = false;
        }
      }
    }
    if (!hit) {
      if (s.missHalf)
        hurt(
          t,
          s.parts.map((p) => [p.type, Math.floor(roll(p.dice) / 2)]),
          b,
          {},
        );
      if (w?.mastery === 'Graze' && w.mod > 0) hurt(t, [[s.parts[0]!.type, w.mod]], b, {});
      if (s.also) area(b, s.also, t);
      return false;
    }
    if (s.melee && (t.c.paralyzed || t.c.unconscious || t.down)) crit = true;
    const out: Hit = [];
    for (const [i, p] of partsFor(s, adv, b, t).entries()) {
      let n = roll(p.dice, crit, i === 0 && w?.gwf);
      if (i === 0 && w && pc?.savage && !w.unarmed && !b.done.has('savage')) {
        b.done.add('savage');
        n = Math.max(n, roll(p.dice, crit, w.gwf));
      }
      out.push([p.type, n]);
    }
    if (s.extraParts) for (const p of s.extraParts) out.push([p.type, roll(p.dice, crit)]);
    const extra = (p: Part) => out.push([p.type, roll(p.dice, crit)]);
    if (pc) {
      if (b.conc?.kind === 'mark' && b.conc.target === t) extra(pc.mark!.part);
      if (w) {
        for (const a of w.against ?? []) if (a.types.some((x) => t.u.type.includes(x))) extra(a.part);
        const once = (key: string, p: Part) => {
          if (b.done.has(key)) return;
          b.done.add(key);
          extra(p);
        };
        if (w.oncePerTurn) once('weapon', w.oncePerTurn);
        if (b.favor && !w.unarmed) extra({ dice: { n: 1, d: 4, k: 0 }, type: 'radiant' });
        if (b.raging && w.str) out[0]![1] += pc.rage!.damage;
        if (pc.frenzy && b.raging && b.reckless && w.str)
          once('frenzy', { dice: { n: pc.rage!.damage, d: 6, k: 0 }, type: s.parts[0]!.type });
        if (pc.sneak && w.sneaky && adv >= 0 && (adv > 0 || allyNear(b)))
          once('sneak', { dice: { n: pc.sneak, d: 6, k: 0 }, type: s.parts[0]!.type });
        if (pc.colossus && !w.unarmed && t.hp < t.u.hp)
          once('colossus', { dice: { n: 1, d: 8, k: 0 }, type: s.parts[0]!.type });
        if (pc.turnStrike && !w.unarmed) once('strike', pc.turnStrike);
        if (pc.radiantStrikes && s.melee) extra({ dice: { n: 1, d: 8, k: 0 }, type: 'radiant' });
        if (pc.smite && s.melee && b.bonusLeft && turn === b) smite(b, t, out, crit);
      }
      if (pc.hitExtra && b.pool.extra > 0 && turn === b) {
        b.pool.extra--;
        extra(pc.hitExtra.part);
      }
    }
    hurt(t, out, b, { attack: true, crit });
    if (up(t)) {
      if (s.marks) t.marked = true;
      for (const r of s.riders) rider(b, r, t, !!s.spell);
      if (w) {
        if (w.mastery === 'Vex') {
          b.vex = t;
          b.vexFresh = true;
        } else if (w.mastery === 'Sap') t.sappedBy = b;
        else if (w.mastery === 'Topple' && !t.c.prone && !save(t, 'con', w.masteryDc, false, ['prone']))
          addFx(t, { conds: ['prone'], ends: 'stand' }, b);
        if (pc?.stunDc && s.melee && b.pool.focus > 0 && !b.done.has('stun') && !t.c.stunned && turn === b) {
          b.done.add('stun');
          b.pool.focus--;
          if (save(t, 'con', pc.stunDc, false, ['stunned'])) t.marked = true;
          else addFx(t, { conds: ['stunned'], ends: 'sourceStart' }, b);
        }
      }
    }
    if (w?.mastery === 'Cleave' && !b.done.has('cleave') && turn === b) {
      b.done.add('cleave');
      const other = foes(b).filter((x) => x !== t);
      if (other.length) {
        const first = s.parts[0]!;
        attack(
          b,
          {
            ...s,
            parts: [
              {
                ...first,
                dice: { ...first.dice, k: first.dice.k - Math.max(0, w.mod) },
              },
              ...s.parts.slice(1),
            ],
          },
          pick(other),
        );
      }
    }
    if (s.also) area(b, s.also, t);
    return true;
  }
  const allyNear = (b: Body) => sides[b.u.side].some((x) => x !== b && up(x) && !helpless(x));
  function smite(b: Body, t: Body, out: Hit, crit: boolean) {
    const sum = out.reduce((a, [type, n]) => a + n * mult(t, type), 0);
    if (!crit && t.hp <= sum) return;
    let level = 0;
    if (b.pool.smite > 0) {
      b.pool.smite--;
      level = 1;
    } else if (!b.slotUsed) {
      level = highest(b);
      if (!level) return;
      b.slots[level]!--;
      b.slotUsed = true;
    } else return;
    b.bonusLeft = false;
    const n = 1 + Math.min(level, 9) + (/fiend|undead/.test(t.u.type) ? 1 : 0);
    out.push(['radiant', roll({ n, d: 8, k: 0 }, crit)]);
  }
  function rider(b: Body, r: Rider, t: Body, spell: boolean, saved = false) {
    if (r.save && !saved && save(t, r.save.ability, r.save.dc, spell, r.conds)) return;
    addFx(t, r, b);
  }

  // ---- areas and saves
  function area(b: Body, s: Strike, first: Body | undefined) {
    const others = foes(b).filter((x) => x !== first && fits(s, x));
    if (!first || !up(first)) first = others.length ? pick(others) : undefined;
    if (!first) return;
    const n = caught(s.area, others.includes(first) ? others.length : others.length + 1, tactics.area);
    const targets = [first];
    const pool = others.filter((x) => x !== first);
    while (targets.length < n && pool.length)
      targets.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
    // One damage roll for everyone in the area.
    const rolled = s.parts.map((p): [Part, number] => [p, roll(p.dice)]);
    const later = (s.extraParts ?? []).map((p): [string, number] => [p.type, roll(p.dice)]);
    for (const t of targets) resolve(b, s, t, rolled, later);
  }
  function resolve(b: Body, s: Strike, t: Body, rolled: [Part, number][], later: Hit) {
    label = s.name;
    const dc = s.dc! + (s.spell && b.innate ? 1 : 0);
    const conds = s.riders.flatMap((r) => r.conds);
    const ok = save(t, s.ability!, dc, !!s.spell, conds);
    const evade = t.u.evasion && s.ability === 'dex' && s.half && !helpless(t);
    const factor = ok ? (s.half && !evade ? 0.5 : 0) : evade ? 0.5 : 1;
    if (factor) {
      const hit: Hit = rolled
        .filter(([p]) => partOn(p, 0, b, t))
        .map(([p, n]) => [p.type, Math.floor(n * factor)]);
      if (!ok) hit.push(...later);
      hurt(t, hit, b, {});
    }
    if (!ok && up(t)) for (const r of s.riders) rider(b, r, t, !!s.spell, true);
  }
  const fits = (s: Strike, t: Body) => !s.needs || s.needs.some((c) => t.c[c]);

  /** Do one strike, spending its limit. */
  function use(b: Body, s: Strike, t: Body) {
    if (s.limit !== undefined) b.left[s.limit]!--;
    if (s.kind === 'save') return area(b, s, t);
    for (let i = s.rays ?? 1; i > 0; i--) {
      if (!up(t)) {
        const next = target(b, s);
        if (!next) return;
        t = next;
      }
      label = s.name;
      if (s.kind === 'attack') attack(b, s, t);
      else
        hurt(
          t,
          s.parts.map((p) => [p.type, roll(p.dice)]),
          b,
          {},
        );
    }
  }

  // ---- worth: what a strike is expected to do, capped by the hit points left
  function avgHit(s: Strike, b: Body, t: Body, adv: number): number {
    let n = 0;
    for (const p of partsFor(s, adv, b, t)) n += average(p.dice) * mult(t, p.type);
    for (const p of s.extraParts ?? []) n += average(p.dice) * mult(t, p.type);
    const pc = b.u.pc;
    if (pc) {
      if (b.conc?.kind === 'mark' && b.conc.target === t) n += average(pc.mark!.part.dice);
      if (s.weapon) {
        if (b.raging && s.weapon.str) n += pc.rage!.damage * mult(t, s.parts[0]!.type);
        for (const a of s.weapon.against ?? [])
          if (a.types.some((x) => t.u.type.includes(x))) n += average(a.part.dice) * mult(t, a.part.type);
        if (pc.sneak && s.weapon.sneaky && !b.done.has('sneak') && adv >= 0) n += pc.sneak * 3.5;
      }
    }
    return n;
  }
  const HEAVY = new Set<Cond>(['stunned', 'paralyzed', 'unconscious', 'petrified', 'incapacitated']);
  function riderWorth(r: Rider[], t: Body): number {
    let n = 0;
    for (const x of r)
      for (const c of x.conds)
        if (!t.c[c] && !t.u.immuneConds.includes(c))
          n +=
            t.u.threat *
            (HEAVY.has(c) ? 1 : c === 'grappled' ? 0.05 : c === 'prone' ? 0.15 : 0.3) *
            (x.save ? 0.5 : 1);
    return n;
  }
  function worthOne(b: Body, s: Strike, t: Body): number {
    if (s.kind === 'attack') {
      const adv = advOf(b, s, t);
      const p = hitChance(s.bonus! + (blessed(b) ? 2.5 : 0), t.u.ac + t.acBonus, adv);
      const each = p * (avgHit(s, b, t, adv) + riderWorth(s.riders, t));
      return Math.min(t.hp * 1.05, each * (s.rays ?? 1)) + (s.also ? worthArea(b, s.also, t) : 0);
    }
    if (s.kind === 'auto')
      return Math.min(
        t.hp,
        (s.rays ?? 1) * s.parts.reduce((a, p) => a + average(p.dice) * mult(t, p.type), 0),
      );
    const adv = saveAdv(t, s.ability!, !!s.spell, []);
    const fail = 1 - saveChance(t.u.saves[s.ability!], s.dc!, adv);
    const dmg = avgHit(s, b, t, 0);
    return Math.min(t.hp, dmg * (fail + (s.half ? (1 - fail) / 2 : 0))) + fail * riderWorth(s.riders, t);
  }
  function worthArea(b: Body, s: Strike, t: Body): number {
    const list = foes(b).filter((x) => fits(s, x));
    if (!list.length) return 0;
    const n = caught(s.area, list.length, tactics.area);
    if (n === 1) return fits(s, t) ? worthOne(b, s, t) : 0;
    let sum = 0;
    for (const x of list) sum += worthOne(b, s, x);
    return (sum / list.length) * n;
  }
  const worth = (b: Body, s: Strike, t: Body): number =>
    s.kind === 'save' ? worthArea(b, s, t) : worthOne(b, s, t);

  // ---- choosing a target
  function target(b: Body, s?: Strike): Body | null {
    let l = foes(b);
    if (s?.needs) l = l.filter((x) => fits(s, x));
    if (!l.length) return null;
    if (l.length === 1) return l[0]!;
    if (b.u.hero) {
      if (tactics.party === 'spread') return b.focus && l.includes(b.focus) ? b.focus : (b.focus = pick(l));
      const best = tactics.party === 'weakest' ? (x: Body) => -x.hp : (x: Body) => x.u.threat * 1000 - x.hp;
      return l.reduce((a, x) => (best(x) > best(a) ? x : a));
    }
    if (tactics.monsters === 'focus') return l.reduce((a, x) => (x.hp < a.hp ? x : a));
    if (tactics.monsters === 'mixed' && b.focus && l.includes(b.focus)) return b.focus;
    // Melee monsters mostly meet the front line: three times as likely as anyone behind it.
    const near = !s || s.melee !== false;
    const weight = (x: Body) => (near && x.u.front ? 3 : 1);
    let r = random() * l.reduce((a, x) => a + weight(x), 0);
    b.focus = l.find((x) => (r -= weight(x)) < 0) ?? l[l.length - 1]!;
    return b.focus;
  }

  // ---- monsters
  const ready = (b: Body, s: Strike) => s.limit === undefined || b.left[s.limit]! > 0;
  function bestOf(b: Body, choices: Strike[], t: Body | null): [Strike, Body, number] | null {
    let best: [Strike, Body, number] | null = null;
    for (const s of choices) {
      if (!ready(b, s)) continue;
      const x = t && up(t) && fits(s, t) ? t : target(b, s);
      if (!x) continue;
      const w = worth(b, s, x);
      if (w > 0 && (!best || w > best[2])) best = [s, x, w];
    }
    return best;
  }
  function planWorth(b: Body, p: Plan, t: Body): number {
    let sum = 0;
    const spent = new Set<number>();
    for (const step of p.steps) {
      const open = step.filter((s) => s.limit === undefined || !spent.has(s.limit));
      const x = bestOf(b, open, t);
      if (!x) continue;
      if (x[0].limit !== undefined) spent.add(x[0].limit);
      sum += x[2];
    }
    return sum;
  }
  function monsterTurn(b: Body) {
    const t = target(b);
    if (t) {
      let best: Plan | null = null;
      let top = 0;
      for (const p of b.u.plans) {
        const w = planWorth(b, p, t);
        if (w > top) {
          top = w;
          best = p;
        }
      }
      let on: Body | null = t;
      if (best)
        for (const step of best.steps) {
          if (helpless(b) || b.gone) break;
          if (tactics.finish && on?.down && !on.gone) {
            const s = step.find((x) => x.kind === 'attack' && x.melee && ready(b, x));
            if (s) {
              attack(b, s, on);
              continue;
            }
          }
          if (tactics.monsters === 'spread') on = null;
          const x = bestOf(b, step, on);
          if (!x) continue;
          on = x[1];
          use(b, x[0], x[1]);
        }
      if (!b.gone && b.u.rampage && b.blood && ready(b, b.u.rampage)) {
        const x = target(b, b.u.rampage);
        if (x) {
          b.bonusLeft = false;
          use(b, b.u.rampage, x);
        }
      }
      if (!b.gone && b.bonusLeft && b.u.bonus.length) {
        const x = bestOf(b, b.u.bonus, on);
        if (x) use(b, x[0], x[1]);
      }
    }
    if (b.u.aura && !b.gone && !helpless(b)) {
      const l = foes(b);
      const { part, feet } = b.u.aura;
      label = 'Aura';
      const n = caught({ shape: 'emanation', feet }, l.length, tactics.area);
      for (let i = 0; i < n && l.length; i++)
        hurt(l.splice(Math.floor(random() * l.length), 1)[0]!, [[part.type, roll(part.dice)]], b, {});
    }
  }
  function legendary(after: Body) {
    for (const b of all) {
      if (b === after || !b.legendary || !up(b) || helpless(b) || !foes(b).length) continue;
      const x = bestOf(
        b,
        b.u.legendary.filter((s) => !b.legendaryDone.has(s.name)),
        null,
      );
      if (!x) continue;
      b.legendary--;
      if (x[0].once) b.legendaryDone.add(x[0].name);
      use(b, x[0], x[1]);
    }
  }

  // ---- characters
  const lowest = (b: Body, from: number): number => {
    for (let i = from; i < b.slots.length; i++) if (b.slots[i]! > 0) return i;
    return 0;
  };
  const highest = (b: Body): number => {
    for (let i = b.slots.length - 1; i > 0; i--) if (b.slots[i]! > 0) return i;
    return 0;
  };
  /** Pay for a spell: a free casting first, then a slot of this level. */
  function pay(b: Body, name: string, slot: number): boolean {
    if (!slot) return true;
    if (b.free[name]) {
      b.free[name]!--;
      return true;
    }
    if (b.slotUsed || !(b.slots[slot]! > 0)) return false;
    b.slots[slot]!--;
    b.slotUsed = true;
    return true;
  }
  const slotFor = (b: Body, name: string, level: number): number =>
    b.free[name] ? level : b.slotUsed ? 0 : lowest(b, level);

  /** Get fallen friends up. Returns true when the action was used. */
  function rescue(b: Body, pc: Pc): boolean {
    const fallen = sides[b.u.side]
      .filter((x) => x.down && !x.gone && here.has(x))
      .sort((x, y) => y.fails - x.fails);
    const t = fallen[0];
    if (!t) return false;
    const spell = (kind: Pc['heals'][number]['kind']) => pc.heals.find((h) => h.kind === kind);
    const cast = (name: string, level: number): number => {
      const slot = slotFor(b, name, level);
      return slot && pay(b, name, slot) ? slot : 0;
    };
    const group = (n: number, dice: () => number) => {
      const amount = dice();
      const hurtOnes = sides[b.u.side].filter((x) => up(x) && x.hp < x.u.hp).sort((x, y) => x.hp - y.hp);
      for (const x of [...fallen, ...hurtOnes].slice(0, n)) heal(x, amount);
    };
    if (b.bonusLeft) {
      const mass = spell('massWord');
      const word = spell('word');
      let slot = 0;
      if (mass && fallen.length > 1 && (slot = cast('Mass Healing Word', 3)))
        group(6, () => roll({ n: 2 + slot - 3, d: 4, k: mass.mod }));
      else if (word && (slot = cast('Healing Word', 1))) heal(t, roll({ n: 2 * slot, d: 4, k: word.mod }));
      else if (b.pool.hands > 0) {
        const n = Math.min(b.pool.hands, Math.max(5, Math.ceil(b.pool.hands / 2)), t.u.hp);
        b.pool.hands -= n;
        heal(t, n);
      } else if (b.pool.potions > 0) {
        b.pool.potions--;
        heal(t, roll({ n: 2, d: 4, k: 2 }));
      }
      if (!t.down) {
        b.bonusLeft = false;
        return false;
      }
    }
    const big = spell('heal');
    const wave = spell('massCure');
    const cure = spell('cure');
    let slot = 0;
    if (big && (slot = cast('Heal', 6))) heal(t, 70 + 10 * (slot - 6));
    else if (wave && fallen.length > 1 && (slot = cast('Mass Cure Wounds', 5)))
      group(6, () => roll({ n: 5 + slot - 5, d: 8, k: wave.mod }));
    else if (cure && (slot = cast('Cure Wounds', 1))) heal(t, roll({ n: 2 * slot, d: 8, k: cure.mod }));
    return !t.down;
  }

  function bestWeapon(b: Body, list: Strike[], t: Body): Strike | null {
    let best: Strike | null = null;
    let top = -1;
    for (const s of list) {
      const w = worthOne(b, s, t);
      if (w > top) {
        top = w;
        best = s;
      }
    }
    return best;
  }
  function attackAction(b: Body, pc: Pc) {
    for (let i = 0; i < pc.attacks; i++) {
      const t = target(b);
      if (!t || helpless(b) || b.down) return;
      const s = pc.dual ? pc.dual.main : bestWeapon(b, pc.weapons, t);
      if (!s) return;
      if (i === 0 && pc.breath && b.pool.breath > 0 && worth(b, pc.breath.strike, t) > worthOne(b, s, t)) {
        b.pool.breath--;
        area(b, pc.breath.strike, t);
        continue;
      }
      attack(b, s, t);
    }
    if (pc.dual?.free && !b.done.has('off')) {
      b.done.add('off');
      const t = target(b);
      if (t) attack(b, pc.dual.off, t);
    }
  }
  function attackWorth(b: Body, pc: Pc, t: Body): number {
    const s = pc.dual ? pc.dual.main : bestWeapon(b, pc.weapons, t);
    return s ? Math.min(t.hp * 1.3, worthOne(b, s, t) * pc.attacks) : 0;
  }
  type Cast = { spell: PcSpell; slot: number; strike: Strike; worth: number };
  function bestSpell(b: Body, pc: Pc, t: Body): Cast | null {
    let best: Cast | null = null;
    for (const spell of pc.spells) {
      if (spell.lasting && b.conc) continue;
      const free = b.free[spell.name];
      for (let slot = spell.level; slot < spell.at.length; slot++) {
        const strike = spell.at[slot];
        if (!strike) continue;
        if (slot && !(free && slot === spell.level) && (b.slotUsed || !(b.slots[slot]! > 0))) continue;
        let w = worth(b, strike, t);
        // Spells that last are worth about three rounds of their effect.
        if (spell.lasting) w *= 3;
        // A higher slot has to earn its keep.
        if (!best || w > best.worth * (slot > best.slot ? 1.1 : 1)) best = { spell, slot, strike, worth: w };
        if (!slot) break;
      }
    }
    return best;
  }

  function heroTurn(b: Body, pc: Pc) {
    const action = !rescue(b, pc);
    let swung = false;
    if (!foes(b).length) return;
    let t = target(b)!;

    // Bonus actions that come before the attack.
    if (pc.rage && !b.raging && b.bonusLeft && b.pool.rage > 0) {
      b.pool.rage--;
      b.raging = true;
      b.bonusLeft = false;
      dropConc(b);
    }
    selfHeal(b, pc);
    if (pc.innate && b.pool.innate > 0 && !b.innate && b.bonusLeft) {
      b.pool.innate--;
      b.innate = true;
      b.bonusLeft = false;
    }
    if (pc.mark && b.bonusLeft && !b.raging) {
      if (b.conc?.kind === 'mark') {
        if (!up(b.conc.target!)) {
          b.conc.target = t;
          b.bonusLeft = false;
        }
      } else if (!b.conc) {
        const slot = slotFor(b, pc.mark.name, 1);
        if (slot && t.hp > 8 && pay(b, pc.mark.name, slot)) {
          b.conc = { kind: 'mark', target: t };
          b.bonusLeft = false;
        }
      }
    }
    if (pc.spiritWeapon && b.bonusLeft && !b.conc) {
      const slot = b.slotUsed ? 0 : lowest(b, 2);
      if (slot && pay(b, 'Spiritual Weapon', slot))
        b.conc = {
          kind: 'weapon',
          strike: {
            name: 'Spiritual Weapon',
            kind: 'attack',
            spell: true,
            melee: true,
            bonus: pc.spiritWeapon.bonus,
            parts: [{ dice: { n: slot - 1, d: 8, k: pc.spiritWeapon.mod }, type: 'force' }],
            riders: [],
          },
        };
    }
    if (b.conc?.kind === 'weapon' && b.bonusLeft) {
      b.bonusLeft = false;
      attack(b, b.conc.strike!, t);
    }
    if (pc.favor && !b.favor && b.bonusLeft && !b.slotUsed) {
      const slot = lowest(b, 1);
      if (slot && pay(b, 'Divine Favor', slot)) {
        b.favor = true;
        b.bonusLeft = false;
      }
    }
    if (pc.reckless && b.hp > b.u.hp / 2) b.reckless = true;
    if (pc.steadyAim && b.bonusLeft && (!pc.dual || pc.dual.free)) {
      b.aim = true;
      b.bonusLeft = false;
    }

    const next = target(b);
    if (!next) return;
    t = next;
    if (action) {
      const spell = b.raging ? null : bestSpell(b, pc, t);
      const swing = attackWorth(b, pc, t);
      const held = b.conc?.kind === 'repeat' ? worth(b, b.conc.strike!, t) : 0;
      const friends = standing(b.u.side);
      const blessSlot = pc.bless && !b.conc && !b.raging ? slotFor(b, 'Bless', 1) : 0;
      // +1d4 on every attack: about an eighth more hits, for three rounds.
      const blessed = friends
        .map((x) => x.u.threat)
        .sort((x, y) => y - x)
        .slice(0, 2 + blessSlot);
      const blessWorth =
        blessSlot && friends.length > 1 ? (blessed.reduce((x, y) => x + y, 0) / 0.65) * 0.125 * 3 : 0;
      const top = Math.max(spell?.worth ?? 0, swing, held, blessWorth);
      if (blessWorth && blessWorth === top && pay(b, 'Bless', blessSlot)) {
        b.conc = { kind: 'bless' };
        friends
          .sort((x, y) => y.u.threat - x.u.threat)
          .slice(0, 2 + blessSlot)
          .forEach((x) => (x.blessedBy = b));
      } else if (held && held === top) area(b, b.conc!.strike!, t);
      else if (spell && spell.worth >= swing && pay(b, spell.spell.name, spell.slot)) {
        if (spell.spell.lasting) b.conc = { kind: spell.spell.lasting, strike: spell.strike };
        // Spirit Guardians does nothing until enemies end their turns in it.
        if (spell.spell.name !== 'Spirit Guardians') use(b, spell.strike, t);
      } else {
        attackAction(b, pc);
        swung = true;
      }
    }
    if (b.pool.surge > 0 && foes(b).length && pc.weapons.length && !b.down && !helpless(b)) {
      b.pool.surge--;
      attackAction(b, pc);
      swung = true;
    }
    if (b.down || helpless(b) || !b.bonusLeft) return;
    selfHeal(b, pc);
    if (!b.bonusLeft) return;
    const strike =
      pc.flurry && b.pool.focus > 0 ? pc.flurry : pc.dual && !pc.dual.free ? null : pc.bonusAttack;
    if (strike) {
      b.bonusLeft = false;
      if (strike === pc.flurry) b.pool.focus--;
      for (let i = 0; i < strike.times; i++) {
        const x = target(b);
        if (x) use(b, strike.strike, x);
      }
    } else if (pc.dual && swung) {
      const x = target(b);
      b.bonusLeft = false;
      if (x) attack(b, pc.dual.off, x);
    }
  }
  /** Second Wind below half, Lay On Hands on oneself below a third. */
  function selfHeal(b: Body, pc: Pc) {
    if (!b.bonusLeft) return;
    if (b.pool.wind > 0 && b.hp <= b.u.hp / 2) {
      b.pool.wind--;
      b.bonusLeft = false;
      heal(b, d(10) + pc.fighterLevel);
    } else if (b.pool.hands >= 5 && b.hp <= b.u.hp / 3) {
      const n = Math.min(b.pool.hands, b.u.hp - b.hp);
      b.pool.hands -= n;
      b.bonusLeft = false;
      heal(b, n);
    }
  }

  // ---- a turn
  function deathSave(b: Body) {
    if (b.stable) return;
    const r = d20(b, 0);
    if (r === 20) return heal(b, 1);
    if (r === 1) b.fails += 2;
    else if (r + (blessed(b) ? d(4) : 0) >= 10) b.passes++;
    else b.fails++;
    if (b.fails >= 3) die(b);
    else if (b.passes >= 3) b.stable = true;
  }
  function takeTurn(b: Body) {
    turn = b;
    // Effects that last until the start of this creature's next turn end here, even if it has died since.
    for (const x of all) {
      if (x.fx.length) endFx(x, (f) => f.ends === 'sourceStart' && f.src === b);
      if (x.sappedBy === b) x.sappedBy = null;
    }
    if (!b.gone) {
      b.reaction = true;
      b.bonusLeft = true;
      b.slotUsed = false;
      b.done.clear();
      b.legendary = b.u.legendaryUses;
      b.legendaryDone.clear();
      b.acBonus = 0;
      b.reckless = false;
      b.blood = false;
      if (b.u.hero && b.down) deathSave(b);
      if (up(b)) {
        if (b.u.regen && b.hp < b.u.hp && !b.noRegen) heal(b, b.u.regen.hp);
        b.noRegen = false;
        b.u.limits.forEach((l, i) => {
          if (l.recharge && b.left[i]! < 1 && d(6) >= l.recharge) b.left[i] = 1;
        });
        if (b.fx.length) endFx(b, (f) => f.ends === 'targetStart' || (f.ends === 'stand' && !helpless(b)));
        if (!helpless(b)) b.u.pc ? heroTurn(b, b.u.pc) : monsterTurn(b);
        if (up(b)) endTurn(b);
      }
      if (b.vexFresh) b.vexFresh = false;
      else b.vex = null;
    }
    for (const x of all)
      if (x.fx.some((f) => f.src === b && f.ends === 'sourceEnd')) {
        endFx(x, (f) => f.src === b && f.ends === 'sourceEnd' && !f.fresh);
        for (const f of x.fx) if (f.src === b) f.fresh = false;
      }
    turn = null;
  }
  function endTurn(b: Body) {
    for (const f of [...b.fx]) {
      if (f.ends === 'targetEnd') endFx(b, (x) => x === f);
      else if (f.ends === 'escape') {
        if (d20(b, 0) + b.u.escape >= f.dc!) endFx(b, (x) => x === f);
      } else if ((f.ends === 'save' || f.ends === 'once') && f.save) {
        const ok = save(b, f.save.ability, f.save.dc, false, f.conds);
        if (ok || f.ends === 'once') endFx(b, (x) => x === f);
        if (!ok && f.then) addFx(b, f.then, f.src);
      }
    }
    // Spirit Guardians and Moonbeam.
    for (const x of foes(b)) {
      if (x.conc?.kind !== 'zone' || !up(b)) continue;
      const s = x.conc.strike!;
      const l = standing(b.u.side);
      if (random() * l.length < caught(s.area, l.length, tactics.area))
        resolve(
          x,
          s,
          b,
          s.parts.map((p) => [p, roll(p.dice)]),
          [],
        );
    }
  }

  // ---- the fight
  const lost = (side: 0 | 1) => !sides[side].some((b) => up(b) && !b.c.petrified);
  const waiting = (side: 0 | 1) => sides[side].some((b) => !here.has(b));
  let round = 0;
  while (round < limit) {
    round++;
    const groups = new Map<string, number>();
    let arrived = false;
    for (const b of all) {
      if (here.has(b) || b.u.round > round) continue;
      here.add(b);
      arrived = true;
      const r = groups.get(b.u.group) ?? d20(b, b.u.initAdv ? 1 : 0) + b.u.init + random() * 0.9;
      groups.set(b.u.group, r);
      b.init = r;
    }
    if (arrived) order = [...here].sort((x, y) => y.init - x.init);
    for (const b of order) {
      if (b.gone && !all.some((x) => x.fx.some((f) => f.src === b))) continue;
      takeTurn(b);
      if (!b.gone) legendary(b);
      if (lost(0) || (lost(1) && !waiting(1))) break;
    }
    if (lost(0) || (lost(1) && !waiting(1))) break;
  }
  const winner = lost(0) ? 0 : lost(1) && !waiting(1) ? 1 : -1;
  return { winner, rounds: round, bodies: all, first };
}
