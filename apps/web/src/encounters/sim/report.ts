// Puts the result of a simulation into words. Keep `assumptions` in step with fight.ts.
import { hitChance, saveChance } from './fight.ts';
import type { Group, Totals } from './run.ts';
import type { Skipped, Unit } from './types.ts';

export const assumptions = (): string[] => [
  'There is no map. Everyone can reach everyone from the first round: no walking, distance, cover, difficult ground, flying out of reach or opportunity attacks.',
  'An area effect catches half of the other side, up to a number that fits its size. It never hits its own side.',
  'Monsters pick a target and stay on it until it drops. Melee monsters pick front-line characters three times as often as the others.',
  'Monsters leave characters alone once they are down.',
  'The party attacks the monster with the fewest hit points left.',
  'Everyone does what should deal the most damage right now, and spends their strongest spells and limited uses first. Nobody saves anything for a later fight.',
  'Healing in the fight is for characters who have dropped. Second Wind and Lay On Hands also help their owner when low.',
  'Barbarians rage in the first round and attack recklessly while above half hit points. Paladins smite on critical hits and whenever it doesn’t waste damage.',
  'Monsters of one kind act together. Nobody is surprised, nobody runs away and nobody surrenders. The DM changes nothing during the fight.',
  'A legendary monster takes three legendary actions a round, and uses Legendary Resistance only against effects that disable it.',
  'The monsters win when every character is down at the same moment.',
];

const pc = (x: number) => `${Math.round(100 * x)}%`;
const list = (l: string[]) =>
  l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`;
const ABILITY = {
  str: 'Strength',
  dex: 'Dexterity',
  con: 'Constitution',
  int: 'Intelligence',
  wis: 'Wisdom',
  cha: 'Charisma',
};

/** What decided the fight, most important first. */
export function drivers(t: Totals, heroes: Unit[], groups: Group[]): string[] {
  const out: string[] = [];
  const heroDamage = t.heroes.reduce((n, h) => n + h.dealt, 0);
  const foeDamage = t.groups.reduce((n, g) => n + g.dealt, 0);
  const top = (by: Record<string, number>) => Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  if (heroDamage && t.heroes.length > 1) {
    const h = [...t.heroes].sort((a, b) => b.dealt - a.dealt)[0]!;
    const best = top(h.by);
    out.push(
      `${h.name} deals the most damage for the party: ${pc(h.dealt / heroDamage)} of it${best ? `, mostly with ${best[0]}` : ''}.`,
    );
  }
  if (foeDamage) {
    const all: [Group, string, number][] = t.groups.flatMap((g, i) =>
      Object.entries(g.by).map(([name, n]): [Group, string, number] => [groups[i]!, name, n]),
    );
    const best = all.sort((a, b) => b[2] - a[2])[0];
    if (best) {
      const [g, name, n] = best;
      const strikes = [...g.unit.plans.flatMap((p) => p.steps.flat()), ...g.unit.bonus, ...g.unit.legendary];
      const s = strikes.find((x) => x.name === name);
      let how = '';
      if (s?.kind === 'save' && s.ability) {
        const chances = heroes.map((h): [string, number] => [
          h.name,
          1 - saveChance(h.saves[s.ability!], s.dc!),
        ]);
        chances.sort((a, b) => b[1] - a[1]);
        how = ` It needs a DC ${s.dc} ${ABILITY[s.ability]} save, which ${chances[0]![0]} fails ${pc(chances[0]![1])} of the time.`;
      } else if (s?.kind === 'attack') {
        const l = heroes
          .map((h): [string, number] => [h.name, hitChance(s.bonus!, h.ac)])
          .sort((a, b) => b[1] - a[1]);
        how = ` It hits ${l[0]![0]} on ${pc(l[0]![1])} of normal rolls${l.length > 1 ? ` and ${l[l.length - 1]![0]} on ${pc(l[l.length - 1]![1])}` : ''}.`;
      }
      out.push(`${pc(n / foeDamage)} of the monsters’ damage comes from ${name} (${g.unit.name}).${how}`);
    }
  }
  const first = [...t.heroes].sort((a, b) => b.first - a.first)[0];
  if (first && t.heroes.length > 1 && first.first / t.runs > 0.1) {
    const u = heroes.find((h) => h.id === first.id)!;
    out.push(
      `${first.name} (AC ${u.ac}, ${u.startHp} HP) is the first to drop most often: in ${pc(first.first / t.runs)} of the fights.`,
    );
  }
  const wasted = [...t.heroes]
    .filter((h) => h.lost > 0.15 * (h.dealt + h.lost))
    .sort((a, b) => b.lost - a.lost);
  if (wasted.length)
    out.push(
      `Resistance and Immunity take away ${list(wasted.slice(0, 3).map((h) => `${pc(h.lost / (h.dealt + h.lost))} of ${h.name}’s damage`))}.`,
    );
  // How well weapons and saves work against the toughest monster.
  const boss = [...groups].sort((a, b) => b.unit.hp - a.unit.hp)[0];
  if (boss) {
    const swings = heroes.flatMap((h) => {
      const w = h.pc?.weapons.reduce((a, b) => ((b.bonus ?? 0) > (a.bonus ?? 0) ? b : a), h.pc.weapons[0]!);
      return h.front && w ? [hitChance(w.bonus!, boss.unit.ac)] : [];
    });
    if (swings.length && Math.max(...swings) <= 0.45)
      out.push(
        `${boss.unit.name} is hard to hit: with AC ${boss.unit.ac}, weapon attacks land at most ${pc(Math.max(...swings))} of the time.`,
      );
    if (boss.unit.legendaryResist)
      out.push(
        `${boss.unit.name} can turn ${boss.unit.legendaryResist} failed saves into successes (Legendary Resistance).`,
      );
  }
  const late = groups.filter((g) => g.unit.round > 1);
  if (late.length) {
    const rounds = Object.entries(t.rounds);
    const never = late.map((g) => {
      const over = rounds.reduce((n, [r, k]) => n + (+r < g.unit.round ? k : 0), 0);
      return over / t.runs > 0.2 ? `${g.unit.name} (round ${g.unit.round}) ${pc(over / t.runs)}` : '';
    });
    const l = never.filter(Boolean);
    if (l.length) out.push(`Some fights are lost before reinforcements arrive: ${list(l)} of the time.`);
  }
  return out;
}

/** What each difficulty promises, in the SRD's sense: even a High fight is one the party should normally win. */
const MEANS: Record<string, { text: string; atLeast: number }> = {
  '': { text: 'next to no danger', atLeast: 0.97 },
  Low: { text: 'a scary moment or two, but a win', atLeast: 0.97 },
  Moderate: { text: 'a win, with a small chance that somebody dies', atLeast: 0.9 },
  High: { text: 'a fight that can kill somebody, but one the party should normally win', atLeast: 0.75 },
  'Beyond High': { text: 'more than the rules plan for', atLeast: 0 },
};
/** One paragraph that sets the budget's difficulty beside the simulated chance. */
export function compare(level: string, t: Totals, party: number, monsters: number): string {
  const { text, atLeast } = MEANS[level]!;
  const chance = t.partyWins / t.runs;
  const clean = t.clean / t.runs;
  const says = `The XP budget says ${level || 'below Low'}: ${text}.`;
  if (chance < atLeast) {
    const why =
      monsters > party * 1.5
        ? 'the monsters outnumber the party, so they get many more attacks than their XP suggests'
        : 'this party’s own AC, hit points and damage are lower than the budget takes for granted, or these monsters hit harder than their XP suggests';
    return `The two disagree. ${says} In the simulation the party wins only ${pc(chance)} of the fights. The budget looks only at levels and XP. A likely reason: ${why}.`;
  }
  const easy = level === 'High' ? 0.6 : level === 'Beyond High' ? 0.35 : level === 'Moderate' ? 0.8 : 2;
  if ((level === 'Beyond High' && chance > 0.9) || (chance > 0.95 && clean > easy)) {
    const why =
      monsters < party / 1.5
        ? 'the party gets several turns for each turn of the monsters'
        : 'the party starts with its strongest spells and abilities unspent, and uses them all';
    return `The two disagree. ${says} In the simulation it is easier: the party nearly always wins, and in ${pc(clean)} of the fights nobody even drops. A likely reason: ${why}. The simulation also leaves out some abilities of the monsters (listed below), which can make the real fight harder.`;
  }
  return `The two fit together. ${says} In the simulation somebody drops to 0 HP in ${pc(1 - clean)} of the fights.`;
}

export interface LeftOut {
  who: string;
  side: 0 | 1;
  items: Skipped[];
}
/** Everything left out, grouped by creature, with what can matter first. */
export function leftOut(all: Skipped[]): { matter: LeftOut[]; minor: LeftOut[] } {
  const group = (l: Skipped[]): LeftOut[] => {
    const by = new Map<string, LeftOut>();
    for (const s of l) {
      const k = `${s.side}${s.who}`;
      const g = by.get(k) ?? { who: s.who, side: s.side, items: [] };
      if (!g.items.some((x) => x.name === s.name && x.text === s.text)) g.items.push(s);
      by.set(k, g);
    }
    return [...by.values()].sort((a, b) => b.side - a.side);
  };
  return { matter: group(all.filter((s) => s.matters)), minor: group(all.filter((s) => !s.matters)) };
}
