import { readMap, type Encounter, type GameMap } from '@dnd/core';
import { srdMonsters } from '@dnd/content/monsters';
import { describe, expect, it } from 'vitest';
import { generate, type DungeonOptions } from '../src/maps/generate.ts';
import { History } from '../src/maps/history.ts';
import * as M from '../src/maps/model.ts';
import { layout, letters } from '../src/maps/paging.ts';
import { openSquares, placeEncounter, walk } from '../src/maps/place.ts';
import { edgesOf, mergeWalls, nearestEdge, setLine, wallAt, type Wall } from '../src/maps/walls.ts';

const blank = (w = 10, h = 8) => M.newMap('Test', w, h, 5);
const w = (x1: number, y1: number, x2: number, y2: number, door?: Wall['door']): Wall => ({
  x1,
  y1,
  x2,
  y2,
  ...(door ? { door } : {}),
});

describe('walls', () => {
  it('joins pieces and cuts them out from under doors', () => {
    expect(mergeWalls([w(0, 0, 1, 0), w(2, 0, 1, 0), w(5, 0, 6, 0), w(1, 0, 4, 0)])).toEqual([
      w(0, 0, 4, 0),
      w(5, 0, 6, 0),
    ]);
    expect(mergeWalls([w(0, 0, 4, 0), w(1, 0, 2, 0, 'closed')])).toEqual([
      w(0, 0, 1, 0),
      w(1, 0, 2, 0, 'closed'),
      w(2, 0, 4, 0),
    ]);
    expect(mergeWalls([w(3, 3, 3, 3), w(0, 0, 2, 2)])).toEqual([w(0, 0, 2, 2)]);
  });
  it('sets and clears part of a wall', () => {
    const wall = [w(0, 2, 6, 2)];
    expect(setLine(wall, w(2, 2, 3, 2), null)).toEqual([w(0, 2, 2, 2), w(3, 2, 6, 2)]);
    const door = setLine(wall, w(2, 2, 3, 2), 'secret');
    expect(setLine(door, w(0, 2, 6, 2), 'wall', { keepDoors: true })).toEqual(door);
    expect(setLine(door, w(0, 2, 6, 2), 'wall')).toEqual(wall);
  });
  it('keeps railings apart from walls', () => {
    const rail = (x1: number, y1: number, x2: number, y2: number): Wall => ({
      ...w(x1, y1, x2, y2),
      rail: true,
    });
    expect(mergeWalls([rail(0, 0, 2, 0), rail(2, 0, 4, 0), w(3, 0, 6, 0)])).toEqual([
      rail(0, 0, 3, 0),
      w(3, 0, 6, 0),
    ]);
    const mixed = setLine([w(0, 2, 6, 2)], w(2, 2, 4, 2), 'rail');
    expect(mixed).toEqual([w(0, 2, 2, 2), rail(2, 2, 4, 2), w(4, 2, 6, 2)]);
    expect(setLine(mixed, w(3, 2, 4, 2), 'open')[2]).toEqual(w(3, 2, 4, 2, 'open'));
    expect(setLine(mixed, w(3, 2, 4, 2), null)[1]).toEqual(rail(2, 2, 3, 2));
    expect(setLine(mixed, w(0, 2, 6, 2), 'wall')).toEqual([w(0, 2, 6, 2)]);
    const map = { ...blank(), walls: mixed };
    expect(readMap(JSON.parse(JSON.stringify(map))).walls).toEqual(mixed);
    expect(M.playerMap(map, true).walls).toEqual(mixed);
    expect(M.resize(map, 12, 9, 1, 1).walls[1]).toEqual(rail(3, 3, 5, 3));
    // Filling stops at it, like at a wall.
    const across = { ...blank(4, 2), walls: [rail(0, 1, 4, 1)] };
    expect(M.area(across, 0, 0).size).toBe(4);
  });
  it('finds the nearest side and wall', () => {
    expect(nearestEdge(3.5, 2.1, 10, 8)).toEqual(w(3, 2, 4, 2));
    expect(nearestEdge(3.95, 2.5, 10, 8)).toEqual(w(4, 2, 4, 3));
    expect(nearestEdge(99, 99, 10, 8)).toMatchObject({ y2: 8 });
    expect(wallAt([w(0, 2, 6, 2)], 3, 2.2, 0.3)).toEqual(w(0, 2, 6, 2));
    expect(wallAt([w(0, 2, 6, 2)], 3, 2.5, 0.3)).toBeNull();
  });
});

describe('squares', () => {
  it('reads and writes ground, objects and turns', () => {
    expect(M.readSquare('wood+chair@2')).toEqual({ ground: 'wood', prop: 'chair', turn: 2 });
    expect(M.writeSquare({ ground: '', prop: 'tree', turn: 0 })).toBe('+tree');
    for (const g of M.TERRAIN.flatMap((t) => t.list))
      for (const p of M.PROPS) expect(`${g.key}+${p.key}@3`.length).toBeLessThanOrEqual(30);
  });
  it('paints under objects and returns the same map when nothing changes', () => {
    const m = M.editSquares(blank(), [3], () => ({ ground: '', prop: 'chest', turn: 1 }));
    const painted = M.paint(m, [3, 4], 'wood');
    expect(painted.terrain.slice(3, 5)).toEqual(['wood+chest@1', 'wood']);
    expect(M.paint(painted, [3, 4], 'wood')).toBe(painted);
    expect(m.terrain[4]).toBe('');
  });
  it('leaves no holes in a fast brush stroke', () => {
    expect(M.brush(blank(), 0.5, 0.5, 9.5, 0.5, 1).size).toBe(10);
    expect(M.brush(blank(), 0.5, 0.5, 0.5, 0.5, 3).size).toBe(4); // the part that is on the map
  });
  it('fills up to walls and doors, and only the same ground', () => {
    let m = M.room(blank(), { x: 2, y: 2, w: 3, h: 3 }, 'stone');
    m = { ...m, walls: setLine(m.walls, w(5, 3, 5, 4), 'open') };
    expect(M.fill(m, 3, 3, 'water').terrain.filter((t) => t === 'water')).toHaveLength(9);
    expect(M.fill(m, 0, 0, 'grass').terrain.filter((t) => t === 'grass')).toHaveLength(71);
  });
  it('lays a room, opening up what was inside and keeping doors on the edge', () => {
    let m = M.room(blank(), { x: 1, y: 1, w: 3, h: 3 }, 'stone');
    m = { ...m, walls: setLine(m.walls, w(1, 2, 1, 3), 'closed') };
    m = M.room(m, { x: 1, y: 1, w: 6, h: 3 }, 'wood');
    expect(m.walls.filter((x) => x.door)).toEqual([w(1, 2, 1, 3, 'closed')]);
    expect(m.walls).toHaveLength(6);
    expect(edgesOf(m).left(4, 2)).toBe(0);
    expect(edgesOf(m).left(7, 2)).toBe(1);
    expect(edgesOf(m).left(1, 2)).toBe(2);
  });
});

describe('size', () => {
  const start = (): GameMap => ({
    ...M.room(blank(), { x: 2, y: 2, w: 3, h: 3 }, 'stone'),
    labels: [{ x: 3.5, y: 3.5, text: 'Hall' }],
    tokens: [{ id: 'a', x: 4, y: 4, size: 1, label: 'A' }],
  });
  it('growing on any side loses nothing, and shrinking back gives the same map', () => {
    const m = start();
    expect(M.lost(m, 14, 12, 3, 2)).toEqual([]);
    const big = M.resize(m, 14, 12, 3, 2);
    expect(big.terrain[4 * 14 + 5]).toBe('stone');
    expect(big.tokens[0]).toMatchObject({ x: 7, y: 6 });
    expect(M.resize(big, 10, 8, -3, -2)).toEqual(m);
  });
  it('says what shrinking cuts off', () => {
    const m = start();
    expect(M.lost(m, 4, 8, 0, 0)).toEqual(['3 painted squares', '3 walls or doors', '1 token']);
    const small = M.resize(m, 4, 8);
    expect(small.walls).toEqual([w(2, 2, 4, 2), w(2, 5, 4, 5), w(2, 2, 2, 5)]);
    expect(small.tokens).toEqual([]);
    expect(readMap(JSON.parse(JSON.stringify(small)))).toEqual(small);
  });
});

describe('tokens', () => {
  it('takes its size from the creature and the scale of the map', () => {
    expect(
      ['Tiny', 'Medium or small', 'Large', 'Huge', 'Gargantuan'].map((s) => M.sizeInSquares(s, 5)),
    ).toEqual([0.5, 1, 2, 3, 4]);
    expect(M.sizeInSquares('Large', 10)).toBe(1);
    for (const m of srdMonsters) expect(M.sizeInSquares(m.size, 5)).toBeGreaterThan(0);
  });
  it('lines up with the squares and stays on the map', () => {
    const t = { id: 'a', x: 0, y: 0, size: 2, label: '' };
    expect(M.settle(blank(), t, 9.4, -3)).toMatchObject({ x: 8, y: 0 });
    expect(M.settle(blank(), { ...t, size: 0.5 }, 9.6, 1.2)).toMatchObject({ x: 9.5, y: 1 });
  });
  it('numbers creatures with the same name', () => {
    const t = (label: string) => ({ id: label, x: 0, y: 0, size: 1, label });
    expect(M.nextLabel([], 'Goblin')).toBe('Goblin');
    expect(M.nextLabel([t('Goblin'), t('Goblin 2')], 'Goblin')).toBe('Goblin 3');
  });
});

it('players see nothing of a room behind a secret door until the door is found', () => {
  // A hall, a secret door, a vault with its own door to a cell, and a hut elsewhere that nothing leads to.
  let hall = M.room(blank(), { x: 0, y: 0, w: 4, h: 4 }, 'stone');
  hall = M.room(hall, { x: 0, y: 6, w: 2, h: 2 }, 'wood');
  let full = M.room(hall, { x: 4, y: 1, w: 2, h: 2 }, 'stone');
  full = M.room(full, { x: 6, y: 1, w: 1, h: 2 }, 'stone');
  const door = (kind: 'secret' | 'closed'): GameMap => ({
    ...full,
    walls: setLine(setLine(full.walls, w(4, 1, 4, 2), kind), w(6, 1, 6, 2), 'closed'),
    labels: [{ x: 5, y: 2, text: 'Vault' }],
    tokens: [{ id: 'm', x: 5, y: 1, size: 1, label: 'Mummy', ref: { type: 'monster', id: 'y' } }],
  });
  const seen = M.playerMap(door('secret'), true);
  expect(seen.terrain).toEqual(hall.terrain);
  expect(seen.walls).toEqual(hall.walls);
  expect([seen.labels, seen.tokens]).toEqual([[], []]);
  expect(M.playerMap(door('closed'), true)).toEqual(door('closed'));
  // The party starts inside: then the vault is what they know.
  const within = door('secret');
  within.tokens.push({ id: 'h', x: 4, y: 1, size: 1, label: 'Hero', ref: { type: 'character', id: 'x' } });
  const other = M.playerMap(within, true);
  expect(M.groundOf(other.terrain[full.width + 5]!)).toBe('stone');
  expect(M.groundOf(other.terrain[0]!)).toBe('');
});

it('the players’ map is the same as if the secret door were wall', () => {
  const plain = M.room(blank(), { x: 2, y: 2, w: 3, h: 3 }, 'stone');
  const secret: GameMap = {
    ...plain,
    walls: setLine(plain.walls, w(5, 3, 5, 4), 'secret'),
    labels: [
      { x: 1, y: 1, text: 'Trap', secret: true },
      { x: 2, y: 2, text: 'Hall' },
    ],
    tokens: [
      { id: 'a', x: 0, y: 0, size: 1, label: 'Hero', ref: { type: 'character', id: 'x' } },
      { id: 'b', x: 1, y: 0, size: 1, label: 'Orc', ref: { type: 'monster', id: 'y' } },
    ],
  };
  const seen = M.playerMap(secret, false);
  expect(seen.walls).toEqual(plain.walls);
  expect(JSON.stringify(seen)).not.toMatch(/secret|Trap|Orc/);
  expect(M.playerMap(secret, true).tokens).toHaveLength(2);
  const locked = { ...plain, walls: setLine(plain.walls, w(5, 3, 5, 4), 'locked') };
  expect(JSON.stringify(M.playerMap(locked, true))).not.toContain('locked');
});

it('undoes and redoes, joining steps with the same key', () => {
  const h = new History('a');
  h.set('b');
  h.set('bc', 'type');
  h.set('bcd', 'type');
  expect(h.undo()).toBe('b');
  expect(h.redo()).toBe('bcd');
  h.undo();
  h.set('x', 'type');
  expect(h.canRedo).toBe(false);
  expect([h.undo(), h.undo(), h.undo()]).toEqual(['b', 'a', 'a']);
});

describe('printing', () => {
  it('splits on whole squares and covers each square once', () => {
    for (const paper of ['letter', 'a4', 'tabloid', 'a3'] as const)
      for (const turn of ['auto', 'portrait', 'landscape'] as const) {
        const l = layout(37, 23, paper, turn);
        const seen = new Set<string>();
        for (const s of l.sheets) {
          expect(s.w).toBeLessThanOrEqual(l.paper.w - 0.5);
          expect(s.h).toBeLessThanOrEqual(l.paper.h - 0.7);
          for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) seen.add(`${x},${y}`);
        }
        expect(seen.size).toBe(37 * 23);
        expect(l.sheets.reduce((a, s) => a + s.w * s.h, 0)).toBe(37 * 23);
        expect(l.sheets).toHaveLength(l.rows * l.cols);
      }
  });
  it('picks the way that needs fewer sheets', () => {
    expect(layout(8, 10, 'letter', 'auto').sheets).toHaveLength(1);
    expect(layout(10, 7, 'letter', 'auto').sheets).toHaveLength(1);
    expect(layout(10, 7, 'letter', 'portrait').sheets).toHaveLength(2);
    expect(layout(20, 15, 'letter', 'portrait').sheets.map((s) => s.name)).toEqual([
      'A1',
      'A2',
      'A3',
      'B1',
      'B2',
      'B3',
    ]);
    expect([letters(0), letters(25), letters(26)]).toEqual(['A', 'Z', 'AA']);
  });
});

describe('random dungeons', () => {
  const options = (seed: number): DungeonOptions => ({
    seed: String(seed),
    width: 15 + ((seed * 7) % 60),
    height: 15 + ((seed * 11) % 45),
    feetPerSquare: 5,
    rooms: (['few', 'some', 'many'] as const)[seed % 3]!,
    floor: 'stone',
    around: seed % 2 ? 'rock' : '',
    secrets: true,
    furnish: true,
  });
  it('gives the same dungeon for the same seed', () => {
    const plain = (m: GameMap) => ({ ...m, id: '' });
    expect(plain(generate(options(5)))).toEqual(plain(generate(options(5))));
    expect(generate(options(5)).terrain).not.toEqual(generate({ ...options(5), seed: 'other' }).terrain);
  });
  it('always joins every square, even without finding the secret doors', () => {
    let secrets = 0;
    for (let seed = 0; seed < 150; seed++) {
      const m = generate(options(seed));
      secrets += m.walls.filter((x) => x.door === 'secret').length;
      const open = m.terrain.map((t) => !['', 'rock'].includes(M.groundOf(t)));
      const start = m.terrain.findIndex((t) => t.includes('stairs-up'));
      expect(start).toBeGreaterThan(-1);
      expect(m.terrain.some((t) => t.includes('stairs-down'))).toBe(true);
      const far = walk(m, open, edgesOf(m), start);
      expect(open.every((o, i) => !o || far[i]! >= 0)).toBe(true);
      // Without secret doors: every room can still be reached.
      const shown = M.playerMap(m, true);
      const known = walk(shown, open, edgesOf(shown), start);
      for (const l of m.labels)
        expect(known[Math.floor(l.y) * m.width + Math.floor(l.x)]).toBeGreaterThanOrEqual(0);
      // Nothing leads off the map or into rock: walking through nothing but gaps stays on the floor.
      const every = walk(
        m,
        open.map(() => true),
        edgesOf(m),
        start,
      );
      expect(open.every((o, i) => o || every[i] === -1)).toBe(true);
      expect(readMap(JSON.parse(JSON.stringify(m)))).toEqual(m);
    }
    expect(secrets).toBeGreaterThan(20);
  });
});

describe('placing an encounter', () => {
  const encounter: Encounter = {
    id: 'enc-1',
    v: 1,
    source: 'homebrew',
    name: 'Ambush',
    party: ['a', 'b', 'gone'],
    monsters: [
      { id: 'srd-ogre', count: 2 },
      { id: 'srd-rat', count: 1, round: 3, changes: { name: 'Scout' } },
      { id: 'nothing', count: 4 },
    ],
    notes: '',
  };
  const heroes = ['a', 'b'].map((id) => ({ id, name: `Hero ${id}` })) as never;
  const find = (id: string) => srdMonsters.find((m) => m.id === id);
  it('puts everyone on open ground, apart, inside the walls and never twice', () => {
    for (let seed = 0; seed < 20; seed++) {
      let m = generate({
        seed: `p${seed}`,
        width: 40,
        height: 30,
        feetPerSquare: 5,
        rooms: 'some',
        floor: 'wood',
        around: 'rock',
        secrets: false,
        furnish: true,
      });
      m = { ...m, tokens: [{ id: 'mark', x: 0, y: 0, size: 1, label: 'Marker' }] };
      const once = placeEncounter(m, encounter, heroes, find);
      const { map, placed, missing, noRoom } = placeEncounter(once.map, encounter, heroes, find);
      expect({ placed, missing, noRoom }).toEqual({ placed: 5, missing: 5, noRoom: 0 });
      expect(map.tokens).toHaveLength(6);
      expect(map.tokens.map((t) => t.label)).toContain('Ogre 2');
      expect(map.tokens.map((t) => t.label)).toContain('Scout (round 3)');
      const open = openSquares(map);
      const used = new Set<number>();
      const edges = edgesOf(map);
      for (const t of map.tokens.filter((x) => x.ref))
        for (let y = t.y; y < t.y + t.size; y++)
          for (let x = t.x; x < t.x + t.size; x++) {
            const i = Math.floor(y) * map.width + Math.floor(x);
            expect(open[i]).toBe(true);
            expect(used.has(i)).toBe(false);
            used.add(i);
            if (x > t.x) expect(edges.left(x, y)).toBe(0);
          }
    }
  });
  it('works on blank paper and reports when there is no room', () => {
    expect(placeEncounter(blank(20, 20), encounter, heroes, find).placed).toBe(5);
    expect(placeEncounter(blank(2, 1), encounter, heroes, find)).toMatchObject({ placed: 2, noRoom: 3 });
  });
});
