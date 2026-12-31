// Runs simulations away from the page, so it stays usable. Everything it needs comes in the message.
import { aim, type Proposal } from './aim.ts';
import { emptyTotals, run, WHAT_IFS, type Group, type Totals } from './run.ts';
import { TACTICS, type Unit } from './types.ts';

export type Job = { heroes: Unit[]; groups: Group[]; seed: number } & (
  { kind: 'run' } | { kind: 'aim'; target: number }
);
export interface RunResult {
  totals: Totals;
  /** The party's chance if the fight is played differently. */
  others: { text: string; chance: number }[];
}
export type Reply =
  | { kind: 'progress'; done: number }
  | { kind: 'run'; result: RunResult }
  | { kind: 'aim'; proposals: Proposal[] };

/** Fewer fights when there are many creatures, so a run takes a few seconds at most. */
const size = (heroes: Unit[], groups: Group[]) => {
  const n = heroes.length + groups.reduce((a, g) => a + g.count, 0);
  return n <= 14 ? 2000 : n <= 26 ? 1000 : 400;
};
const page = self as unknown as { postMessage(r: Reply): void; onmessage: (e: MessageEvent<Job>) => void };
page.onmessage = ({ data }) => {
  const { heroes, groups, seed } = data;
  const progress = (done: number) => page.postMessage({ kind: 'progress', done });
  if (data.kind === 'aim')
    return page.postMessage({
      kind: 'aim',
      proposals: aim(heroes, groups, data.target, seed, TACTICS, progress),
    });
  const runs = size(heroes, groups);
  const totals = emptyTotals(heroes, groups);
  for (let i = 0; i < 10; i++) {
    run(heroes, groups, runs / 10, seed, TACTICS, totals);
    progress((i + 1) / 20);
  }
  const others = WHAT_IFS.map(({ text, tactics }, i) => {
    const t = run(heroes, groups, runs / 5, seed, tactics);
    progress(0.5 + (i + 1) / (2 * WHAT_IFS.length));
    return { text, chance: t.partyWins / t.runs };
  });
  page.postMessage({ kind: 'run', result: { totals, others } });
};
