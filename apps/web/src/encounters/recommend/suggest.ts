// Picks monsters and groups for a party. Everything here is repeatable: the same seed gives the same answer.
import type { Monster } from '@dnd/core';
import { rng } from '../sim/dice.ts';
import { budget, difficulty } from './budget.ts';
import { harmony, pair, type Reason } from './pairs.ts';
import { FAMILIES, PLACES } from './themes.ts';
import { look, plural, ROLE_TEXT } from './traits.ts';

export type Level = 'low' | 'moderate' | 'high';
export type Shape = 'any' | 'solo' | 'boss' | 'squad' | 'horde';
export interface Pick {
  monster: Monster;
  count: number;
}
/** What the DM asked for. Everything left out means "no preference". */
export interface Wishes {
  types?: string[];
  families?: string[];
  places?: string[];
  /** Monsters that must be in it: any one of `ids`. */
  include?: { ids: string[]; count?: number }[];
  not?: { types?: string[]; families?: string[]; ids?: string[] };
  shape?: Shape;
}
export interface Ask extends Wishes {
  levels: number[];
  aim: Level;
  /** Already in the encounter. */
  have?: Pick[];
  seed?: number;
}
export interface Group {
  picks: Pick[];
  /** XP of the new monsters only. */
  xp: number;
  /** XP and difficulty with what was already there. */
  total: number;
  difficulty: string;
  reasons: string[];
  clashes: string[];
  /** Set when nothing could reach the difficulty asked for. */
  short?: boolean;
  shape: string;
}

export const xpOf = (list: Pick[]): number => list.reduce((n, p) => n + p.monster.xp * p.count, 0);
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);

/** Not useful in a list of suggestions: harmless animals, and stat blocks that are only part of another. */
const useful = (m: Monster): boolean =>
  m.xp >= 25 &&
  !/Bat Form|Mist Form|Human Form|(?:Bear|Boar|Rat|Tiger|Wolf) Form|Troll Limb|Commoner/.test(m.name);

function barred(m: Monster, not: Wishes['not']): boolean {
  if (!not) return false;
  const l = look(m);
  return (
    !!not.ids?.includes(m.id) ||
    !!not.types?.some((t) => m.type.includes(t)) ||
    !!not.families?.some((f) => l.families.some((x) => x.id === f))
  );
}
/** Good creatures and water creatures are only suggested when the wishes, or the encounter, point that way. */
function usual(m: Monster, ask: Ask): boolean {
  const l = look(m);
  const have = ask.have ?? [];
  const asked = !!(ask.types?.length || ask.families?.length);
  if (l.aquatic && !asked && !ask.places?.includes('sea') && !have.some((p) => look(p.monster).aquatic))
    return false;
  if (l.side === 'good' && !asked && !have.some((p) => look(p.monster).side === 'good')) return false;
  return true;
}
/** How well one monster matches the wishes: 0 means not at all, when there are wishes. */
export function matches(m: Monster, w: Wishes): number {
  const l = look(m);
  let n = 0;
  const wantType = !!w.types?.length;
  const wantFamily = !!w.families?.length;
  const wantPlace = !!w.places?.length;
  if (!wantType && !wantFamily && !wantPlace) return 1;
  const type = wantType && w.types!.some((t) => m.type.includes(t));
  const family = wantFamily && w.families!.some((f) => l.families.some((x) => x.id === f));
  const place =
    wantPlace &&
    w.places!.some((id) => {
      const p = PLACES.find((x) => x.id === id);
      return !!p && (p.also?.includes(m.name) || l.families.some((f) => p.families.includes(f.id)));
    });
  // What a creature is counts for more than where it might be found.
  if (wantType || wantFamily) {
    if (!type && !family) return 0;
    n = 2;
    if (place) n += 1.5;
  } else n = place ? 2 : 0;
  return n;
}

/** The highest CR worth suggesting. The SRD warns about creatures above the party's level. */
const topCr = (levels: number[], solo: boolean): number => {
  const l = mean(levels);
  if (l < 2) return levels.length < 3 ? 0.5 : 1;
  return Math.max(1, l + (solo ? Math.min(4, 1 + l / 4) : 1));
};

const crowd = (levels: number[], horde: boolean) =>
  Math.max(2, Math.min(horde ? 16 : 10, levels.length * (horde ? 3 : 2)));

/** The XP a new group should cost: from just above the difficulty below, up to the budget. */
export function band(levels: number[], aim: Level, have = 0): [number, number] {
  const b = budget(levels);
  const top = b[aim];
  const floor = aim === 'low' ? b.low * 0.5 : aim === 'moderate' ? b.low : b.moderate;
  return [Math.max(0, floor - have), Math.max(0, top - have)];
}

/** Ready-made groups, best first. An empty list means that nothing fits in what is left of the budget. */
export function suggestGroups(all: Monster[], ask: Ask, want = 4): Group[] {
  const random = rng((ask.seed ?? 1) * 7919 + 17);
  const have = ask.have ?? [];
  const spent = xpOf(have);
  const [floor, top] = band(ask.levels, ask.aim, spent);
  if (!ask.levels.length || top < 25) return [];
  const must = (ask.include ?? []).map((x) => ({
    ...x,
    options: all.filter((m) => x.ids.includes(m.id) && !barred(m, ask.not)),
  }));
  const wished = !!(ask.types?.length || ask.families?.length || ask.places?.length);
  const allowed = all.filter((m) => useful(m) && m.xp <= top && !barred(m, ask.not));
  const pool = allowed.filter((m) => matches(m, ask) > 0 && usual(m, ask));
  const ids = new Set(pool.map((m) => m.id));
  // A leader from a neighbouring family, such as a demon for gnolls, when the theme alone is thin.
  const near = new Set(
    [...(ask.families ?? [])].flatMap((id) => FAMILIES.find((f) => f.id === id)?.near ?? []),
  );
  const guests = allowed.filter((m) => !ids.has(m.id) && look(m).families.some((f) => near.has(f.id)));
  if (!pool.length && !must.some((x) => x.options.length)) return [];
  const existing = new Set(have.map((p) => p.monster.id));

  interface Try {
    picks: Pick[];
    score: number;
    shape: string;
  }
  const tries = new Map<string, Try>();
  const pick = <T>(l: T[]): T | undefined => l[Math.floor(random() * l.length)];
  const max = crowd(ask.levels, ask.shape === 'horde');
  const room = Math.max(1, max - have.reduce((n, p) => n + p.count, 0));
  const shapes: Exclude<Shape, 'any'>[] =
    !ask.shape || ask.shape === 'any' ? ['boss', 'squad', 'squad', 'boss', 'solo', 'horde'] : [ask.shape];
  const soloTop = topCr(ask.levels, true);
  // Anyone who could lead: the theme, its neighbours, and creatures of the same kind as the ones named.
  const kinds = new Set(must.flatMap((x) => x.options.map((m) => m.type)));
  const leaders = [
    ...new Set([...pool, ...guests, ...allowed.filter((m) => kinds.has(m.type) && usual(m, ask))]),
  ].filter((m) => m.cr <= soloTop);
  const crewTop = topCr(ask.levels, false);

  for (let i = 0; i < 700; i++) {
    const shape = shapes[i % shapes.length]!;
    const picks: Pick[] = [];
    let left = top;
    let places = room;
    const add = (m: Monster | undefined, n: number) => {
      if (!m) return;
      n = Math.min(n, places, Math.floor(left / Math.max(1, m.xp)));
      if (n < 1) return;
      const same = picks.find((p) => p.monster.id === m.id);
      if (same) same.count += n;
      else picks.push({ monster: m, count: n });
      left -= n * m.xp;
      places -= n;
    };
    let ok = true;
    for (const x of must) {
      const fits = x.options.filter((m) => m.xp * (x.count ?? 1) <= left);
      const m = pick(fits);
      if (!m) {
        ok = false;
        break;
      }
      add(m, x.count ?? 1);
    }
    if (!ok) continue;
    const lead = picks[0]?.monster;
    const other = (l: Monster[]) => l.filter((m) => !picks.some((p) => p.monster.id === m.id));
    /** Someone who fits beside the ones already chosen: the best of a few drawn at random. */
    const friend = (l: Monster[]): Monster | undefined => {
      const with_ = [...picks, ...have];
      const draw = Array.from({ length: 6 }, () => pick(l)).filter((m) => !!m);
      if (!with_.length) return draw[0];
      return draw
        .map((m): [Monster, number] => [
          m,
          with_.reduce((n, p) => n + pair(p.monster, m, p.count, 2).reduce((a, r) => a + r.score, 0), 0) +
            matches(m, ask) +
            random(),
        ])
        .sort((p, q) => q[1] - p[1])[0]?.[0];
    };
    const wide = random() < 0.25 ? [...pool, ...guests] : pool;
    if (shape === 'solo') {
      if (!lead) add(pick(pool.filter((m) => m.cr <= soloTop && m.xp >= Math.max(floor, top * 0.6))), 1);
    } else if (shape === 'boss') {
      // A monster named in the wishes leads only if it is strong enough. Otherwise it is one of the minions.
      const strong = (m: Monster) => m.xp >= top * 0.25;
      const named = picks.filter((p) => !strong(p.monster)).map((p) => p.monster);
      if (!picks.some((p) => strong(p.monster))) {
        const weakest = Math.max(0, ...named.map((m) => m.xp)) * 3;
        const heads = leaders.filter((m) => m.xp > weakest && m.xp <= left);
        const right = heads.filter((m) => m.xp >= top * 0.35 && m.xp <= top * 0.8);
        // Nothing of the right size: take one of the strongest there are.
        add(friend(right.length ? right : heads.sort((a, b) => b.xp - a.xp).slice(0, 4)), 1);
      }
      if (!picks.length) continue;
      const boss = picks.reduce((a, p) => (p.monster.xp > a.xp ? p.monster : a), picks[0]!.monster);
      const small = (m: Monster) =>
        m !== boss && m.xp <= Math.max(25, boss.xp / 3) && m.xp <= left && m.cr <= crewTop;
      const minions = named.filter(small);
      const crew = minions.length ? minions : other(wide).filter(small);
      const first = friend(crew);
      if (first) add(first, Math.max(1, Math.round((left / first.xp) * (random() < 0.4 ? 0.5 : 1))));
      const second = friend(other(wide).filter(small));
      if (second && random() < 0.6) add(second, Math.floor(left / second.xp));
    } else {
      const horde = shape === 'horde';
      const fit = (m: Monster) => m.cr <= crewTop && m.xp <= left / (horde ? Math.max(4, places * 0.5) : 2);
      const first = lead ?? friend(pool.filter(fit));
      if (!first) continue;
      const most = Math.floor(left / first.xp);
      if (!lead) add(first, horde ? most : Math.max(2, Math.ceil(most * (0.4 + random() * 0.6))));
      else if (random() < 0.5) add(first, Math.ceil(most * random()));
      const second = friend(other(wide).filter((m) => m.xp <= left && m.cr <= crewTop));
      if (second && random() < 0.75) add(second, Math.floor(left / second.xp));
      const third = friend(other(wide).filter((m) => m.xp <= left && m.cr <= crewTop));
      if (third && random() < 0.25) add(third, Math.floor(left / third.xp));
    }
    if (!picks.length) continue;
    // Guests are welcome, but not without the hosts.
    if (wished && pool.length && !picks.some((p) => matches(p.monster, ask) > 0)) continue;
    const xp = xpOf(picks);
    const together = [...have, ...picks];
    const kinds = new Set(together.map((p) => p.monster.id)).size;
    const count = together.reduce((n, p) => n + p.count, 0);
    const h = harmony(together);
    const fill = xp > floor ? 1 + (xp / top) * 1.5 : (xp / Math.max(1, floor)) * 0.8 - 2;
    const wish = wished ? mean(picks.map((p) => matches(p.monster, ask))) : 0;
    let score = h.score * (have.length ? 1.6 : 1) + fill * 1.5 + wish * 1.5 + random() * 1.2;
    if (xp <= floor) score -= 8;
    if (kinds > 3) score -= (kinds - 3) * 2;
    if (count > 6) score -= (count - 6) * (ask.shape === 'horde' ? 0.05 : 0.25);
    const bosses = picks.reduce((n, p) => n + (p.monster.legendary.length ? p.count : 0), 0);
    if (bosses > 1) score -= (bosses - 1) * 1.5;
    if (count > ask.levels.length * 2 && ask.shape !== 'horde') score -= 1.5;
    if (h.reasons.some((r) => r.kind === 'clash' && r.score <= -2)) score -= 3;
    if (
      together.length === 1 &&
      count === 1 &&
      !together[0]!.monster.legendary.length &&
      ask.levels.length > 2
    )
      score -= ask.shape === 'solo' ? 0.5 : 2.5;
    if (mean(ask.levels) < 2.5 && count > ask.levels.length * 1.5) score -= 1;
    if (picks.some((p) => existing.has(p.monster.id))) score += 0.5;
    const key = picks
      .map((p) => p.monster.id)
      .sort()
      .join();
    const old = tries.get(key);
    if (!old || old.score < score) tries.set(key, { picks, score, shape });
  }

  // The best ones, each with a different leading monster.
  const out: Group[] = [];
  const leads = new Set<string>();
  const ranked = [...tries.values()].sort((a, b) => b.score - a.score);
  for (const t of ranked) t.picks.sort((a, b) => b.monster.xp - a.monster.xp);
  const first = ranked.filter((t) => {
    const lead = t.picks[0]!.monster.id;
    return leads.has(lead) ? false : !!leads.add(lead);
  });
  for (const t of [...first, ...ranked.filter((t) => !first.includes(t))].slice(0, want)) {
    const together = [...have, ...t.picks];
    const h = harmony(together);
    const xp = xpOf(t.picks);
    out.push({
      picks: t.picks,
      xp,
      total: xp + spent,
      difficulty: difficulty(xp + spent, budget(ask.levels)),
      reasons: explain(t.picks, h.reasons, ask),
      clashes: h.reasons.filter((r) => r.kind === 'clash').map((r) => r.text),
      ...(xp <= floor ? { short: true } : {}),
      shape: t.shape,
    });
  }
  return out;
}

function explain(picks: Pick[], reasons: Reason[], ask: Ask): string[] {
  const out: string[] = [];
  const place = ask.places
    ?.map((id) => PLACES.find((p) => p.id === id)!)
    .find((p) => picks.some((x) => matches(x.monster, { places: [p.id] }) > 0));
  if (place) out.push(`Suits ${place.name}`);
  const good = reasons.filter((r) => r.kind !== 'clash');
  const about = new Set<string>();
  for (const kind of ['family', 'type', 'synergy', 'roles', 'synergy'] as const) {
    const r = good.find((x) => x.kind === kind && !about.has(x.about));
    if (!r || (kind === 'type' && good.some((x) => x.kind === 'family'))) continue;
    about.add(r.about);
    out.push(r.text);
  }
  const boss = picks.find((p) => p.monster.legendary.length);
  if (boss)
    out.push(`${boss.monster.name} has legendary actions, so it can act between the characters’ turns`);
  if (picks.length === 1 && picks[0]!.count > 1 && !out.length)
    out.push(`${plural(picks[0]!.monster.name)} are easy to run: one stat block for the whole fight`);
  return out.slice(0, 4);
}

export interface Suggestion {
  monster: Monster;
  /** How many fit and make sense. */
  count: number;
  reasons: string[];
  clash: string;
}
/** Single monsters to add, best first. */
export function suggestMonsters(all: Monster[], ask: Ask, want = 8): Suggestion[] {
  const have = ask.have ?? [];
  const spent = xpOf(have);
  const [, top] = band(ask.levels, ask.aim, spent);
  if (!ask.levels.length || top < 25) return [];
  const random = rng((ask.seed ?? 1) * 104729 + 3);
  const crew = topCr(ask.levels, !have.length);
  const room = Math.max(1, crowd(ask.levels, ask.shape === 'horde') - have.reduce((n, p) => n + p.count, 0));
  const has = new Set(have.map((p) => p.monster.id));
  const rows = all
    .filter(
      (m) =>
        useful(m) &&
        usual(m, ask) &&
        m.xp <= top &&
        m.cr <= crew &&
        !barred(m, ask.not) &&
        matches(m, ask) > 0,
    )
    .map((m) => {
      const count = Math.min(room, Math.max(1, Math.min(Math.floor(top / m.xp), ask.levels.length)));
      const r = have.flatMap((p) => pair(p.monster, m, p.count, count));
      const score =
        r.reduce((n, x) => n + x.score, 0) / Math.max(1, have.length) +
        matches(m, ask) +
        Math.min(1, (m.xp * count) / top) * 1.5 +
        (has.has(m.id) ? -1 : 0) +
        random() * (have.length ? 0.8 : 2.5);
      const names = have.map((p) => plural(p.monster.name.split(',')[0]!));
      const good = r.filter((x) => x.kind !== 'clash').sort((a, b) => b.score - a.score);
      return {
        monster: m,
        count,
        score,
        reasons: [
          ...(good.some((x) => x.kind === 'family') ? [`Goes well with your ${names.join(' and ')}`] : []),
          ...good.filter((x, i, l) => l.findIndex((y) => y.about === x.about) === i).map((x) => x.text),
        ].slice(0, 3),
        clash: r.filter((x) => x.kind === 'clash').sort((a, b) => a.score - b.score)[0]?.text ?? '',
      };
    })
    .sort((a, b) => b.score - a.score);
  // No more than two from one family, so the list offers a choice.
  const used = new Map<string, number>();
  const out: Suggestion[] = [];
  for (const { score: _, ...x } of rows) {
    const f = look(x.monster).families[0]?.id ?? x.monster.type;
    const n = used.get(f) ?? 0;
    if (n >= (have.length || ask.families?.length ? 5 : 2)) continue;
    used.set(f, n + 1);
    out.push({
      ...x,
      reasons: x.reasons.length
        ? x.reasons
        : look(x.monster)
            .roles.slice(0, 1)
            .map((r) => ROLE_TEXT[r]),
    });
    if (out.length >= want) break;
  }
  return out;
}

export interface Warning {
  text: string;
  /** From the SRD's own advice, or ours. */
  from: 'rules' | 'ours';
}
export function warnings(have: Pick[], levels: number[]): Warning[] {
  const out: Warning[] = [];
  if (!have.length || !levels.length) return out;
  const count = have.reduce((n, p) => n + p.count, 0);
  const level = Math.min(...levels);
  const above = have.filter((p) => p.monster.cr > level).sort((a, b) => b.monster.cr - a.monster.cr);
  if (above.length) {
    const far = above[0]!.monster.cr >= level + 3;
    out.push({
      from: 'rules',
      text: `${above.map((p) => `${p.monster.name} (CR ${crText(p.monster.cr)})`).join(', ')}: above the ${levels.some((l) => l !== level) ? 'lowest ' : ''}party level of ${level}. ${far ? 'That is far above: one action could easily drop a character, and its AC and saves may be out of reach.' : 'One action might drop a character.'}`,
    });
  }
  if (count > levels.length * 2)
    out.push({
      from: 'rules',
      text: `More than two creatures for each character: a run of lucky rolls hurts much more than the XP suggests.${level <= 2 ? ' This matters most at levels 1 and 2.' : ''} Keep some of them easy to defeat.`,
    });
  if (count > 10)
    out.push({
      from: 'ours',
      text: `${count} creatures take a long time to run. Think about waves, or fewer and stronger ones.`,
    });
  const kinds = new Set(have.map((p) => p.monster.id)).size;
  if (kinds > 3)
    out.push({
      from: 'rules',
      text: `${kinds} different stat blocks are a lot to look up in one fight. Two or three are easier.`,
    });
  if (count === 1 && levels.length > 2 && !have[0]!.monster.legendary.length)
    out.push({
      from: 'ours',
      text: `One monster without legendary actions gets one turn for every ${levels.length} of the party’s. It is often easier than its XP says: add a few helpers.`,
    });
  for (const r of harmony(have).reasons.reverse())
    if (r.kind === 'clash') out.push({ from: 'ours', text: `${r.text}.` });
  return out;
}
export const crText = (cr: number): string => ({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' })[cr] ?? String(cr);
