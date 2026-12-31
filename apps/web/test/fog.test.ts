import { readMap, type GameMap } from '@dnd/core';
import { expect, test } from 'vitest';
import { explore, fogged, roomAt, seenBox, seenOf, uncover, wayTo, writeSeen } from '../src/maps/fog.ts';
import * as M from '../src/maps/model.ts';
import { reach } from '../src/maps/reach.ts';

/** Three rooms of 4 by 4 in a row, each with walls. A closed door, then a secret one. */
function rooms(): GameMap {
  let m = M.newMap('Rooms', 12, 4, 5, 'rock');
  for (const x of [0, 4, 8]) m = M.room(m, { x, y: 0, w: 4, h: 4 }, 'stone');
  return {
    ...m,
    walls: [
      ...M.room(m, { x: 0, y: 0, w: 12, h: 4 }, 'stone').walls,
      { x1: 4, y1: 0, x2: 4, y2: 1 },
      { x1: 4, y1: 1, x2: 4, y2: 2, door: 'closed' },
      { x1: 4, y1: 2, x2: 4, y2: 4 },
      { x1: 8, y1: 0, x2: 8, y2: 1 },
      { x1: 8, y1: 1, x2: 8, y2: 2, door: 'secret' },
      { x1: 8, y1: 2, x2: 8, y2: 4 },
    ],
    labels: [
      { x: 1.5, y: 1.5, text: 'Hall' },
      { x: 5.5, y: 1.5, text: 'Den' },
    ],
    tokens: [
      { id: 'pc', x: 0, y: 1, size: 1, label: 'Ann', ref: { type: 'character', id: 'c1' } },
      { id: 'm1', x: 5, y: 1, size: 1, label: 'Ogre', ref: { type: 'monster', id: 'srd-ogre' } },
    ],
    fog: { seen: '', sight: 'line' },
  };
}
const count = (m: GameMap) => seenOf(m.fog!, m.terrain.length).reduce((a, b) => a + b, 0);
const left = Array.from({ length: 48 }, (_, i) => i).filter((i) => i % 12 < 4);

test('what is discovered is written and read', () => {
  const seen = Uint8Array.from({ length: 48 }, (_, i) => (i % 3 ? 0 : 1));
  expect([...seenOf({ seen: writeSeen(seen), sight: 'line' }, 48)]).toEqual([...seen]);
  const m = uncover(rooms(), [0, 47]);
  expect(readMap(JSON.parse(JSON.stringify(m)))).toEqual(m);
  expect(uncover(m, [0])).toBe(m);
  expect(count(uncover(m, [0], false))).toBe(1);
  expect(readMap({ width: 4, height: 1, fog: { seen: '<b>', sight: 'x' } }).fog).toEqual({
    seen: '0',
    sight: 60,
  });
  expect(readMap({ width: 4, height: 1 }).fog).toBeUndefined();
});

test('characters see up to walls and shut doors, and through open ones', () => {
  const m = explore(rooms(), [12]);
  expect(count(m)).toBe(16);
  const open = {
    ...m,
    walls: m.walls.map((w) => (w.door === 'closed' ? { ...w, door: 'open' as const } : w)),
  };
  expect(count(explore(open, [12]))).toBeGreaterThan(16);
  expect(count(explore({ ...rooms(), fog: { seen: '', sight: 5 } }, [12]))).toBe(6);
  const hand = { ...rooms(), fog: { seen: '', sight: 'hand' as const } };
  expect(explore(hand, [12])).toBe(hand);
  expect([...roomAt(rooms(), 13)].sort((a, b) => a - b)).toEqual(left);
});

test('a walk uncovers what was seen on the way', () => {
  let m = rooms();
  m = { ...m, walls: m.walls.map((w) => (w.door === 'closed' ? { ...w, door: 'open' as const } : w)) };
  const { cost } = reach({ ...m, tokens: [m.tokens[0]!] }, m.tokens[0]!, { walk: 200 }, 'walk');
  const way = wayTo(m, cost, 12 * 3 + 5);
  expect(way.at(-1)).toBe(12);
  expect(way).toContain(12 + 3);
  expect(way).toContain(12 + 4);
  expect(wayTo(m, cost, 12 + 9)).toEqual([]);
});

test('covered squares are not in the players’ map at all', () => {
  const all = explore(rooms(), [12]);
  const seen = fogged(M.playerMap(all, true), all);
  const text = JSON.stringify(seen);
  expect(text).toContain('Hall');
  expect(text).not.toContain('Den');
  expect(seen.tokens.map((t) => t.label)).toEqual(['Ann']);
  expect(seen.walls.every((w) => w.x1 <= 4 && w.x2 <= 4)).toBe(true);
  expect(seen.walls.some((w) => w.door === 'closed')).toBe(true);
  // One column beside the room repeats its floor, for the outer half of the wall.
  expect(seen.terrain.slice(0, 12)).toEqual([...Array(5).fill('stone'), ...Array(7).fill('')]);
  expect(seenBox(seen)).toEqual({ x: 0, y: 0, w: 5, h: 4 });
  expect(seenBox(rooms())).toBeNull();
  // Uncovered by hand, the secret room still stays out, and so does its shape.
  const both = uncover(
    all,
    Array.from({ length: 48 }, (_, i) => i),
  );
  const known = fogged(M.playerMap(both, true), both);
  expect(count(known)).toBe(32);
  expect(known.tokens.map((t) => t.label)).toEqual(['Ann', 'Ogre']);
  expect(known.walls.some((w) => w.door === 'secret')).toBe(false);
});

test('a new size keeps what was discovered in its place', () => {
  const m = uncover(rooms(), [0, 13]);
  const big = M.resize(m, 15, 6, 2, 1);
  expect(seenOf(big.fog!, 90)[15 + 2]).toBe(1);
  expect(seenOf(big.fog!, 90)[2 * 15 + 3]).toBe(1);
  expect(count(big)).toBe(2);
  expect(M.resize(big, 12, 4, -2, -1).fog).toEqual(m.fog);
});

test('the largest map stays quick', () => {
  const m = { ...M.newMap('Field', 200, 200, 5, 'grass'), fog: { seen: '', sight: 'line' as const } };
  const start = performance.now();
  const half = explore(m, [100 * 200 + 100]);
  const first = performance.now() - start;
  expect(count(half)).toBe(40000);
  explore(half, [5, 500, 9000]);
  console.log(
    `first look ${first.toFixed(0)} ms, the next ${(performance.now() - start - first).toFixed(0)} ms`,
  );
  expect(first).toBeLessThan(1500);
});
