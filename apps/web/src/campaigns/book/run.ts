// Asks Claude about a book, one question after the other, and keeps what has been answered. No page code.
import { blocksQuestion, mapQuestion, outlineQuestion, partQuestion, type Outline } from './ask.ts';
import type { Answers } from './build.ts';
import { drawMap, type Drawn } from './draw-map.ts';
import { parts, type Part } from './text.ts';

/** More than this is too much for the first question, and for one sitting. */
export const MOST_LETTERS = 200_000;
/** Questions on their way at the same time. */
const AT_ONCE = 2;

export interface Job {
  name: string;
  state: 'waiting' | 'asking' | 'done' | 'failed';
  /** Letters of the answer so far. */
  letters: number;
  /** The code of what went wrong. */
  why?: string;
  /** Asks, and keeps the answer. */
  run(): Promise<void>;
  /** Shorter questions to ask in its place, for an answer that was too long. */
  split?(): Job[];
}
type Ask = (question: string, images: Blob[], letters: (n: number) => void) => Promise<unknown>;
export interface Source {
  pages: { page: number; text: string }[];
  /** Pages with a map, as a picture with a ruler. */
  maps: number[];
  ruled(page: number): Promise<{ picture: Blob; high: number }>;
  monsters: string[];
}
const named = (x: unknown) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {});
const pagesText = (from: number, to: number) => (from === to ? `page ${from}` : `pages ${from} to ${to}`);

export class Run {
  jobs: Job[] = [];
  stopped = false;
  private outline: Outline | null = null;
  private answers: { at: number; part: Part; answer: unknown }[] = [];
  private blocks: unknown[] = [];
  private maps = new Map<number, Drawn[]>();
  private busy = false;

  constructor(
    private source: Source,
    private ask: Ask,
    private changed: () => void,
  ) {
    this.jobs.push(
      this.job('An overview', async (ask) => {
        const text = source.pages.map((p) => `[page ${p.page}]\n${p.text}`).join('\n\n');
        this.outline = named(await ask(outlineQuestion(text))) as Outline;
        this.plan();
      }),
    );
  }

  private job(
    name: string,
    work: (ask: (q: string, images?: Blob[]) => Promise<unknown>) => Promise<void>,
  ): Job {
    const job: Job = {
      name,
      state: 'waiting',
      letters: 0,
      run: () =>
        work((q, images = []) =>
          this.ask(q, images, (n) => {
            job.letters = n;
            this.changed();
          }),
        ),
    };
    return job;
  }

  /** Everything after the overview, which names the people and the chapters. */
  private plan(): void {
    const outline = this.outline!;
    parts(this.source.pages).forEach((p, i) => this.jobs.push(this.partJob(p, i)));
    const blocks = (Array.isArray(outline.blocks) ? outline.blocks : [])
      .map(named)
      .filter((b) => typeof b.name === 'string' && !this.source.monsters.includes(b.name as string))
      .slice(0, 40);
    for (let i = 0; i < blocks.length; i += 3) {
      const some = blocks.slice(i, i + 3);
      const names = some.map((b) => String(b.name));
      // A stat block may go on over the page.
      const on = new Set(some.flatMap((b) => [Number(b.page), Number(b.page) + 1]));
      const text = this.source.pages.filter((p) => on.has(p.page)).map((p) => p.text);
      if (!text.length) continue;
      this.jobs.push(
        this.job(`Stat blocks: ${names.join(', ')}`, async (ask) => {
          this.blocks.push(await ask(blocksQuestion(names, text.join('\n\n').slice(0, 40_000))));
        }),
      );
    }
    for (const page of this.source.maps)
      this.jobs.push(
        this.job(`The map on page ${page}`, async (ask) => {
          const { picture, high } = await this.source.ruled(page);
          const areas = [
            ...new Set(
              this.source.pages.flatMap((p) => p.text.match(/^## \d{1,3}[a-z]?\.? .{2,60}$/gim) ?? []),
            ),
          ].map((h) => h.slice(3));
          const answer = named(await ask(mapQuestion(page, high, areas), [picture]));
          const list = Array.isArray(answer.maps) ? answer.maps.slice(0, 12) : [];
          this.maps.set(
            page,
            list.flatMap((m, i) => drawMap(m, String(named(m).name || `Map ${i + 1} on page ${page}`)) ?? []),
          );
        }),
      );
  }
  private partJob(part: Part, at: number): Job {
    const job = this.job(`Scenes and people, ${pagesText(part.from, part.to)}`, async (ask) => {
      const answer = await ask(partQuestion(part, this.outline!, this.source.monsters));
      this.answers.push({ at, part, answer });
    });
    if (part.text.length > 3000)
      job.split = () =>
        // The pages of the halves are not known exactly.
        parts([{ page: part.from, text: part.text }], Math.ceil(part.text.length / 2) + 200).map((p, i) =>
          this.partJob({ ...p, from: part.from, to: part.to }, at + (i + 1) / 1000),
        );
    return job;
  }

  /** Ask what is not answered yet. After a failure the rest waits for the DM, so that nothing is asked in a loop. */
  async go(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.stopped = false;
    this.jobs = this.jobs.flatMap((j) => {
      if (j.state !== 'failed') return [j];
      if (j.why === 'invalid_json' && j.split) return j.split();
      Object.assign(j, { state: 'waiting', letters: 0, why: undefined });
      return [j];
    });
    this.changed();
    const ask = async (job: Job) => {
      job.state = 'asking';
      this.changed();
      try {
        await job.run();
        job.state = 'done';
      } catch (e) {
        job.state = 'failed';
        job.why = (e as { code?: string }).code || 'unknown';
        // These would happen to every other question as well.
        if (/granted|disabled|declared|removed|rate_limited|session_expired|cancelled/.test(job.why))
          this.stopped = true;
      }
      this.changed();
    };
    const worker = async () => {
      for (;;) {
        const job = this.stopped ? undefined : this.jobs.find((j) => j.state === 'waiting');
        if (!job) return;
        await ask(job);
      }
    };
    // The overview comes first and alone, because the others need its names.
    if (!this.outline) await ask(this.jobs[0]!);
    if (this.outline) await Promise.all(Array.from({ length: AT_ONCE }, worker));
    this.busy = false;
    this.changed();
  }

  get asking(): boolean {
    return this.busy;
  }
  get finished(): boolean {
    return !!this.outline && this.jobs.every((j) => j.state === 'done');
  }
  /** What there is to make a campaign from, or null. */
  result(): (Answers & { mapPages: number[] }) | null {
    if (!this.outline || (!this.answers.length && !this.maps.size)) return null;
    const maps = [...this.maps].sort((a, b) => a[0] - b[0]);
    return {
      outline: this.outline,
      parts: [...this.answers].sort((a, b) => a.at - b.at),
      blocks: this.blocks,
      maps: maps.flatMap(([, d]) => d),
      mapPages: maps.flatMap(([page, d]) => d.map(() => page)),
    };
  }
}
