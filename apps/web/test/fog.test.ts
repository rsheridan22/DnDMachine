import { readMap, type GameMap } from '@dnd/core';
import { expect, test } from 'vitest';
import {
  explore,
  fogged,
  lightsOf,
  look,
  roomAt,
  seenBox,
  seenOf,
  uncover,
  wayTo,
  writeSeen,
  type Eye,
} from '../src/maps/fog.ts';
import * as M from '../src/maps/model.ts';
import { reach } from '../src/maps/reach.ts';
import { sight } from '../src/maps/sight.ts';
import { aim, covered } from '../src/maps/areas.ts';
import { edgesOf } from '../src/maps/walls.ts';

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
const eye = (...at: number[]): Eye[] => [{ at, dark: 0, light: 0 }];
const w = (x: number, door: 'closed') => ({ x1: x, y1: 0, x2: x, y2: 1, door });
const count = (m: GameMap) => seenOf(m.fog!, m.terrain.length).reduce((a, b) => a + b, 0);
const left = Array.from({ length: 48 }, (_, i) => i).filter((i) => i % 12 < 4);

test('what is discovered is written and read', () => {
  const seen = Uint8Array.from({ length: 48 }, (_, i) => (i % 3 ? 0 : 1));
  expect([...seenOf({ seen: writeSeen(seen) }, 48)]).toEqual([...seen]);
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
  const m = explore(rooms(), eye(12));
  expect(count(m)).toBe(16);
  const open = {
    ...m,
    walls: m.walls.map((w) => (w.door === 'closed' ? { ...w, door: 'open' as const } : w)),
  };
  expect(count(explore(open, eye(12)))).toBeGreaterThan(16);
  expect(count(explore({ ...rooms(), fog: { seen: '', sight: 5 } }, eye(12)))).toBe(6);
  const hand = { ...rooms(), fog: { seen: '', sight: 'hand' as const } };
  expect(explore(hand, eye(12))).toBe(hand);
  expect([...roomAt(rooms(), 13)].sort((a, b) => a - b)).toEqual(left);
});

test('in the dark, sight takes darkvision or light', () => {
  const m: GameMap = {
    ...M.newMap('Hall', 40, 1, 5, 'stone'),
    fog: { seen: '', sight: 'line', dark: true },
  };
  const see = (map: GameMap, e: Partial<Eye>) =>
    [...look(map, [{ at: [0], dark: 0, light: 0, ...e }], lightsOf(map), new Uint8Array(40))]
      .map((on, i) => (on ? i : -1))
      .filter((i) => i >= 0);
  const upTo = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  expect(see(m, {})).toEqual([0]);
  expect(see(m, { dark: 60 })).toEqual(upTo(0, 12));
  expect(see(m, { light: 40 })).toEqual(upTo(0, 8));
  expect(see(m, { dark: 60, light: 40 })).toEqual(upTo(0, 12));
  // A torch far away, in someone else's hand, and a fire.
  const torch = { id: 't', x: 30, y: 0, size: 1, label: 'Torch', light: 10 };
  const lit = { ...m, tokens: [torch] };
  expect(see(lit, {})).toEqual([0, ...upTo(28, 32)]);
  expect(see(lit, { dark: 60, blind: true })).toEqual([0]);
  expect(
    see(
      M.editSquares(m, [20], (s) => ({ ...s, prop: 'fire' })),
      {},
    ),
  ).toEqual([0, ...upTo(12, 28)]);
  // A lit fireplace gives the same light, whichever way it faces. An unlit one gives none.
  const hearth = (prop: string) => M.editSquares(m, [20], (s) => ({ ...s, prop, turn: 2 }));
  expect(see(hearth('hearth'), {})).toEqual([0, ...upTo(12, 28)]);
  expect(see(hearth('hearth-out'), {})).toEqual([0]);
  // A shut door between them keeps the light out of sight. By day, none of this matters.
  const door = { ...lit, walls: [w(15, 'closed')] };
  expect(see(door, {})).toEqual([0]);
  expect(see({ ...lit, fog: { seen: '', sight: 'line' } }, {})).toEqual(upTo(0, 39));
  expect(readMap(JSON.parse(JSON.stringify(lit)))).toEqual(lit);
  expect(readMap({ ...m, fog: { ...m.fog!, now: { seen: 'f' } } }).fog).not.toHaveProperty('now');
});

test('monsters out of sight are left out, markers are remembered', () => {
  const all = uncover(
    { ...rooms(), tokens: [...rooms().tokens, { id: 'x', x: 6, y: 1, size: 1, label: 'Chest' }] },
    Array.from({ length: 48 }, (_, i) => i),
  );
  const now = look(all, eye(12), [], new Uint8Array(48));
  const seen = fogged(M.playerMap(all, true), all, now);
  expect(seen.tokens.map((t) => t.label)).toEqual(['Ann', 'Chest']);
  expect(count({ ...seen, fog: { ...seen.fog!, seen: seen.fog!.now!.seen } })).toBe(16);
  // A villain made as a character is not the party's.
  const none = fogged(M.playerMap(explore(rooms(), eye(17)), true), rooms(), now, () => false);
  expect(none.tokens).toEqual([]);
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
  const all = explore(rooms(), eye(12));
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
  const half = explore(m, eye(100 * 200 + 100));
  const first = performance.now() - start;
  expect(count(half)).toBe(40000);
  const party = Array.from({ length: 6 }, (_, i) => ({ at: [i * 6000 + 5], dark: 0, light: 0 }));
  const again = performance.now();
  look(m, party, [], new Uint8Array(40000));
  expect(performance.now() - again).toBeLessThan(2000);
  explore(half, eye(5, 500, 9000));
  console.log(
    `first look ${first.toFixed(0)} ms, the next ${(performance.now() - start - first).toFixed(0)} ms`,
  );
  expect(first).toBeLessThan(1500);
});

test('a railing stops walking, but not sight, light or flying', () => {
  // A balcony above, a hall below, and a railing between them that leaves one way round at the right.
  const rail = { x1: 0, y1: 1, x2: 7, y2: 1, rail: true as const };
  const ann = { id: 'a', x: 0, y: 0, size: 1, label: 'Ann' };
  const m = { ...M.newMap('Gallery', 8, 3, 5, 'wood'), walls: [rail], tokens: [ann] };
  const all = Array.from({ length: 24 }, (_, i) => i);
  expect([...sight(m, ann)].sort((a, b) => a - b)).toEqual(all);
  expect([...sight({ ...m, walls: [{ ...rail, rail: undefined }] }, ann)].length).toBeLessThan(24);
  const walk = reach(m, ann, { walk: 100 }, 'walk').cost;
  const fly = reach(m, ann, { fly: 100 }, 'fly').cost;
  expect([walk[7], walk[15], walk[8], fly[8]]).toEqual([35, 40, 75, 5]);
  // The way that was walked goes round it, and the way that was flown over it.
  expect(wayTo(m, walk, 8)).toContain(7);
  expect(wayTo(m, fly, 8, true)).toEqual([8, 0]);
  expect(roomAt({ ...m, walls: [{ ...rail, x2: 8 }] }, 0).size).toBe(8);
});

test('a window is seen through, and broken it is a way in', () => {
  // Two rooms of four squares in a row, with a wall between them that has a window.
  const ann = { id: 'a', x: 1, y: 0, size: 1, label: 'Ann' };
  const behind = (door: 'window' | 'window-open' | 'window-shut') => {
    const wall = { x1: 2, y1: 0, x2: 2, y2: 1, door };
    const m = { ...M.newMap('Window', 4, 1, 5, 'wood'), walls: [wall], tokens: [ann] };
    expect(readMap(JSON.parse(JSON.stringify(m))).walls).toEqual([wall]);
    expect(M.playerMap(m, true).walls).toEqual([wall]);
    expect(roomAt(m, 0).size).toBe(2);
    const line = aim({ kind: 'line', size: 20, width: 5 }, 5, ann, { x: 4, y: 0.5 }, false);
    return [
      sight(m, ann).has(3),
      reach(m, ann, { walk: 30 }, 'walk').cost[3] === 10,
      reach(m, ann, { fly: 30 }, 'fly').cost[3] === 10,
      covered(m, edgesOf(m), line).has(3),
    ];
  };
  expect(behind('window')).toEqual([true, false, false, false]);
  expect(behind('window-open')).toEqual([true, true, true, true]);
  expect(behind('window-shut')).toEqual([false, false, false, false]);
});
