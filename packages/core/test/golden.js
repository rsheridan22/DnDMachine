// The move into this repository must not change a single number. golden.json was recorded from the original code.
import { createHash } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import golden from './golden.json';
import { blank, derive, fillRest, rests, turns } from '../src/engine/index.js';

const real = Math.random;
let seed = 42;
Math.random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
afterAll(() => void (Math.random = real));

const text = (v) =>
  JSON.stringify(v, (k, x) =>
    k === 'id' || k === 't' || typeof x === 'function'
      ? undefined
      : x instanceof Map
        ? { map: [...x] }
        : x instanceof Set
          ? { set: [...x] }
          : x,
  );
const hash = (v) => createHash('sha1').update(text(v)).digest('hex').slice(0, 12);

export function goldenPart(part, of) {
  const cases = golden.filter((_, i) => i % of === part);
  test(`${cases.length} characters give the same results as the original engine`, { timeout: 60_000 }, () => {
    const changed = [];
    for (const { in: input, h } of cases) {
      seed = 42;
      const c = Object.assign(blank(), structuredClone(input));
      if (!input.saved) fillRest(c);
      delete c.saved;
      const r = derive(c);
      const guide = turns(r, c),
        rest = rests(r, c);
      // Added since, and empty for characters without magic items.
      expect(r.magic.active).toEqual([]);
      delete c.carried;
      delete r.magic;
      delete r.mx;
      const now = [c, r, guide, rest].map(hash);
      if (now.join() !== h.join())
        changed.push(
          `${input.cls} ${input.lvl} ${input.name || input.c2 || ''}: ${now.map((x, i) => (x === h[i] ? '-' : 'CDTR'[i])).join('')}`,
        );
    }
    expect(changed).toEqual([]);
  });
}
