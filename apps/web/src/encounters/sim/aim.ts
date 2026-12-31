// "I want the party to win about 35% of the time": tries changes to hit points and numbers until the simulation agrees.
import { run, range, type Group } from './run.ts';
import { TACTICS, type Tactics, type Unit } from './types.ts';

export interface Change {
  group: string;
  hp?: number;
  count?: number;
}
export interface Proposal {
  kind: 'hp' | 'boss' | 'count' | 'both';
  changes: Change[];
  /** Hit points multiplied by this. */
  factor?: number;
  /** The party's chance, checked with fresh random numbers. */
  chance: number;
  low: number;
  high: number;
  /** Within 5 points of the target. */
  close: boolean;
}
const QUICK = 250;
const CHECK = 1500;

function changed(groups: Group[], changes: Change[]): Group[] {
  return groups
    .map((g) => {
      const c = changes.find((x) => x.group === g.unit.group);
      if (!c) return g;
      const hp = c.hp ?? g.unit.hp;
      return { unit: { ...g.unit, hp, startHp: hp }, count: c.count ?? g.count };
    })
    .filter((g) => g.count > 0);
}
const scale = (hp: number, f: number) => Math.max(1, Math.round(hp * f));

/** `target` is the party's chance to win, from 0 to 1. `progress` gets a share from 0 to 1. */
export function aim(
  heroes: Unit[],
  groups: Group[],
  target: number,
  seed: number,
  tactics: Tactics = TACTICS,
  progress: (done: number) => void = () => {},
): Proposal[] {
  // Every try uses the same random numbers, so a difference between two tries comes from the change, not from luck.
  const chance = (changes: Change[], runs = QUICK, s = seed) => {
    const t = run(heroes, changed(groups, changes), runs, s, tactics);
    return t.partyWins / t.runs;
  };
  const out: Proposal[] = [];
  const propose = (kind: Proposal['kind'], changes: Change[], factor?: number) => {
    const real = changes.filter((c) => {
      const g = groups.find((x) => x.unit.group === c.group)!;
      return (c.hp !== undefined && c.hp !== g.unit.hp) || (c.count !== undefined && c.count !== g.count);
    });
    if (!real.length || out.some((p) => JSON.stringify(p.changes) === JSON.stringify(real))) return;
    const t = run(heroes, changed(groups, real), CHECK, seed + 7919, tactics);
    const [low, high] = range(t.partyWins, t.runs);
    const p = t.partyWins / t.runs;
    out.push({
      kind,
      changes: real,
      ...(factor ? { factor } : {}),
      chance: p,
      low,
      high,
      close: Math.abs(p - target) <= 0.05,
    });
  };
  /** The hit point factor that comes closest, between 0.4 and 2 times. */
  const factorFor = (make: (f: number) => Change[], lo = 0.4, hi = 2): number => {
    if (chance(make(lo)) <= target) return lo;
    if (chance(make(hi)) >= target) return hi;
    for (let i = 0; i < 7; i++) {
      const mid = Math.sqrt(lo * hi);
      if (chance(make(mid)) > target) lo = mid;
      else hi = mid;
    }
    return Math.round(Math.sqrt(lo * hi) * 20) / 20;
  };
  const boss = [...groups].sort((a, b) => b.unit.threat * b.unit.hp - a.unit.threat * a.unit.hp)[0];
  if (!boss) return [];
  const all = (f: number): Change[] => groups.map((g) => ({ group: g.unit.group, hp: scale(g.unit.hp, f) }));
  const f = factorFor(all);
  propose('hp', all(f), f);
  progress(0.3);
  if (groups.length > 1) {
    const one = (x: number): Change[] => [{ group: boss.unit.group, hp: scale(boss.unit.hp, x) }];
    const b = factorFor(one);
    propose('boss', one(b), b);
  }
  progress(0.5);
  // Numbers: one kind at a time, leaving a lone leader alone when there are others.
  const kinds = groups.filter((g) => groups.length === 1 || g !== boss || g.count > 1).slice(0, 4);
  const tries: { group: Group; count: number; p: number }[] = [];
  kinds.forEach((g, i) => {
    let lo = groups.length > 1 ? 0 : 1;
    let hi = Math.min(30, g.count * 3 + 4);
    const at = (n: number) => chance([{ group: g.unit.group, count: n }]);
    // More monsters never help the party, so halve the range each time.
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (at(mid) > target) lo = mid;
      else hi = mid;
    }
    for (const n of [lo, hi]) tries.push({ group: g, count: n, p: at(n) });
    progress(0.5 + (0.3 * (i + 1)) / kinds.length);
  });
  tries.sort((a, b) => Math.abs(a.p - target) - Math.abs(b.p - target));
  const seen = new Set<Group>();
  for (const t of tries) {
    if (seen.has(t.group) || t.count === t.group.count) continue;
    seen.add(t.group);
    const count: Change = { group: t.group.unit.group, count: t.count };
    if (Math.abs(t.p - target) <= 0.05) propose('count', [count]);
    else {
      // The step from one monster to the next is too big: even it out with a small change in hit points.
      const both = (x: number): Change[] =>
        groups.map((g) => ({
          group: g.unit.group,
          hp: scale(g.unit.hp, x),
          ...(g === t.group ? { count: t.count } : {}),
        }));
      const x = factorFor(both, 0.7, 1.4);
      propose('both', t.count ? both(x) : both(x).map((c) => (c.count === 0 ? count : c)), x);
    }
    if (seen.size >= 2) break;
  }
  progress(1);
  // When something comes close, there is no need to show what doesn't.
  const good = out.filter((p) => p.close);
  return (good.length ? good : out).sort(
    (a, b) => Number(b.close) - Number(a.close) || Math.abs(a.chance - target) - Math.abs(b.chance - target),
  );
}
export { changed };
