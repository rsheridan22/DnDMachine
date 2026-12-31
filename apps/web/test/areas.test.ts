import { readFileSync } from 'node:fs';
import { spellRulesData } from '@dnd/content';
import { srdMonsters } from '@dnd/content/monsters';
import { readCharacter, type GameMap, type MapToken } from '@dnd/core';
import { describe, expect, it } from 'vitest';
import {
  atPoint,
  characterAbilities,
  monsterAbilities,
  readAreas,
  readRange,
} from '../src/maps/abilities.ts';
import { aim, byHand, caught, covered, exit, type Shape } from '../src/maps/areas.ts';
import { feetTo, squaresFrom, within } from '../src/maps/measure.ts';
import { newMap, paint } from '../src/maps/model.ts';
import { clear, sees, sight } from '../src/maps/sight.ts';
import { edgesOf, setLine, type Door } from '../src/maps/walls.ts';

const W = 21;
const base = newMap('Test', W, W, 5, 'stone');
const token = (x: number, y: number, size = 1): MapToken => ({ id: `${x} ${y}`, x, y, size, label: '' });
const hero = token(10, 10);
const at = (x: number, y: number) => y * W + x;
/** The squares of a shape, as "x,y" from the token's square. */
const squares = (map: GameMap, s: Shape, x: number, y: number, point = false, t = hero) =>
  [...covered(map, edgesOf(map), aim(s, map.feetPerSquare, t, { x, y }, point))]
    .map((i) => `${(i % W) - 10},${Math.floor(i / W) - 10}`)
    .sort();
const wall = (x1: number, y1: number, x2: number, y2: number, door?: Door) => ({
  ...base,
  walls: setLine([], { x1, y1, x2, y2 }, door ?? 'wall'),
});

describe('areas on open ground', () => {
  it('a 15-foot cone straight ahead widens by a square for each square', () => {
    // From the middle of the right side: half a square wide at the first middle, then 1.5, then 2.5.
    expect(squares(base, { kind: 'cone', size: 15 }, 20.5, 10.5)).toEqual(
      ['1,0', '2,0', '3,-1', '3,0', '3,1'].sort(),
    );
  });
  it('a 15-foot cone on the diagonal is the same either side of the line', () => {
    const s = squares(base, { kind: 'cone', size: 15 }, 20.5, 20.5);
    expect(s).toContain('1,1');
    expect(s).toContain('2,2');
    expect(s.map((q) => q.split(',').reverse().join()).sort()).toEqual(s);
  });
  it('a line covers one row, or two when it is 10 feet wide', () => {
    expect(squares(base, { kind: 'line', size: 20, width: 5 }, 20.5, 10.5)).toEqual([
      '1,0',
      '2,0',
      '3,0',
      '4,0',
    ]);
    expect(squares(base, { kind: 'line', size: 15, width: 5 }, 13.5, 13.5)).toEqual(['1,1', '2,2']);
    const wide = squares(base, { kind: 'line', size: 20, width: 10 }, 20, 11, false, token(10, 10, 2));
    expect(wide).toHaveLength(8);
  });
  it('a sphere, a cube and an emanation', () => {
    expect(squares(base, { kind: 'sphere', size: 5 }, 14, 11, true)).toEqual(
      ['3,0', '3,1', '4,0', '4,1'].sort(),
    );
    expect(squares(base, { kind: 'sphere', size: 20 }, 10, 10, true)).toHaveLength(52);
    // Thunderwave: a cube against the caster's side.
    const cube = squares(base, { kind: 'cube', size: 15 }, 12.5, 10.5);
    expect(cube).toHaveLength(9);
    expect(cube).toContain('1,-1');
    expect(cube).not.toContain('0,0');
    expect(squares(base, { kind: 'cube', size: 10 }, 5, 5, true)).toHaveLength(4);
    // Five feet all round leaves the corners in, because their middles are 0.71 squares away.
    expect(squares(base, { kind: 'emanation', size: 5 }, 0, 0)).toHaveLength(8);
    expect(squares(base, { kind: 'emanation', size: 10 }, 0, 0)).toHaveLength(20 + 0);
    expect(squares(base, { kind: 'emanation', size: 5 }, 0, 0, false, token(10, 10, 2))).toHaveLength(12);
  });
  it('uses the scale of the map', () => {
    expect(squares({ ...base, feetPerSquare: 10 }, { kind: 'cone', size: 30 }, 20.5, 10.5)).toHaveLength(5);
  });
  it('starts at the nearest corner or side', () => {
    expect(exit(hero, { x: 20, y: 10.6 })).toEqual({ x: 11, y: 10.5 });
    expect(exit(hero, { x: 0, y: 0 })).toEqual({ x: 10, y: 10 });
  });
  it('drawn by hand: the size is how far it was dragged', () => {
    const draw = (k: Parameters<typeof byHand>[0], x: number, y: number) => {
      const { placed, size } = byHand(k, { x: 10.05, y: 10.05 }, { x, y });
      return [size, covered(base, edgesOf(base), placed).size];
    };
    expect(draw('sphere', 14, 10)).toEqual([4, 52]);
    expect(draw('cube', 7, 13)).toEqual([3, 9]);
    expect(draw('line', 16.5, 10.5)).toEqual([6, 6]);
  });
});

describe('areas and walls', () => {
  it('a wall stops a cone and a shut door does too, but not an open one', () => {
    const cone: Shape = { kind: 'cone', size: 15 };
    expect(squares(wall(12, 0, 12, W), cone, 20.5, 10.5)).toEqual(['1,0']);
    for (const d of ['closed', 'locked', 'secret'] as const)
      expect(squares(wall(12, 10, 12, 11, d), cone, 20.5, 10.5)).not.toContain('2,0');
    expect(squares(wall(12, 10, 12, 11, 'open'), cone, 20.5, 10.5)).toHaveLength(5);
  });
  it('a sphere on a wall bursts only on the caster’s side', () => {
    const s = squares(wall(14, 0, 14, W), { kind: 'sphere', size: 10 }, 14, 11, true);
    expect(s.length).toBeGreaterThan(4);
    expect(s.every((q) => +q.split(',')[0]! < 4)).toBe(true);
  });
  it('an emanation does not pass a wall beside the creature', () => {
    const s = squares(wall(11, 0, 11, W), { kind: 'emanation', size: 10 }, 0, 0);
    expect(s.every((q) => +q.split(',')[0]! <= 0)).toBe(true);
  });
  it('names the tokens caught, but not the one it comes from', () => {
    const map = { ...base, tokens: [hero, token(12, 10), token(13, 11, 2), token(5, 5)] };
    const area = covered(
      map,
      edgesOf(map),
      aim({ kind: 'cone', size: 15 }, 5, hero, { x: 20.5, y: 10.5 }, false),
    );
    expect(caught(map, area, hero.id).map((t) => t.id)).toEqual(['12 10', '13 11']);
  });
});

describe('lines of sight', () => {
  const from = { x: 10.5, y: 10.5 };
  it('is free on open ground, also exactly through corners', () => {
    for (const [x, y] of [
      [10, 10],
      [0, 0],
      [20, 20],
      [20, 3],
      [10, 0],
    ] as const)
      expect(clear(base, edgesOf(base), from, x, y)).toBe(true);
  });
  it('gets past the end of one wall at a corner, but not through a corner where two walls meet', () => {
    const one = wall(11, 10, 11, 11); // only the right side of the square
    expect(clear(one, edgesOf(one), from, 11, 10)).toBe(false);
    expect(clear(one, edgesOf(one), from, 11, 11)).toBe(true);
    const two = { ...base, walls: setLine(one.walls, { x1: 10, y1: 11, x2: 11, y2: 11 }, 'wall') };
    expect(clear(two, edgesOf(two), from, 11, 11)).toBe(false);
  });
  it('works the same in both directions', () => {
    let map = paint(base, [at(8, 8), at(12, 9), at(9, 13)], 'rock');
    map = { ...map, walls: [...wall(12, 5, 12, 9).walls, ...wall(6, 12, 10, 12).walls] };
    const e = edgesOf(map);
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        if (map.terrain[at(x, y)] === 'rock') continue;
        expect(clear(map, e, from, x, y)).toBe(clear(map, e, { x: x + 0.5, y: y + 0.5 }, 10, 10));
      }
  });
  it('a token is seen when any part of it is', () => {
    const map = wall(0, 10, 10, 10);
    const seen = sight(map, hero);
    expect(sees(map, seen, token(10, 5))).toBe(true);
    expect(sees(map, seen, token(3, 9))).toBe(false);
    expect(sees(map, seen, token(9, 8, 2))).toBe(true);
  });
});

it('measures from the edge of a token', () => {
  const ogre = token(10, 10, 2);
  expect([squaresFrom(ogre, 12, 11), squaresFrom(ogre, 11, 11), squaresFrom(ogre, 8, 13)]).toEqual([1, 0, 2]);
  expect(within(base, hero, 5).size).toBe(8);
  expect(within(base, ogre, 10).size).toBe(32);
  expect(feetTo(base, hero, { x: 14, y: 8 })).toBe(15);
});

describe('reading sizes', () => {
  it('reads each form, and never guesses', () => {
    const one = (s: string) => readAreas(s).areas;
    expect(one('each creature in a 60-foot Cone.')).toEqual([{ kind: 'cone', size: 60 }]);
    expect(one('a 100-foot-long, 5-foot-wide Line')).toEqual([{ kind: 'line', size: 100, width: 5 }]);
    expect(one('a 60-foot-long, 10-footwide Line')).toEqual([{ kind: 'line', size: 60, width: 10 }]);
    expect(one('a 5-foot-wide, 60-foot-long Line')).toEqual([{ kind: 'line', size: 60, width: 5 }]);
    expect(one('A Line of strong wind 60 feet long and 10 feet wide')).toEqual([
      { kind: 'line', size: 60, width: 10 },
    ]);
    expect(one('a 20-foot-radius, 40-foot-high Cylinder')).toEqual([
      { kind: 'cylinder', size: 20, high: 40 },
    ]);
    expect(one('a 20-foot-radius Sphere')).toEqual([{ kind: 'sphere', size: 20 }]);
    expect(readAreas('a Cube up to 100 feet on a side')).toEqual({ areas: [], unread: true });
    expect(readAreas('one creature you can see')).toEqual({ areas: [], unread: false });
  });
  it('reads nearly every spell and every monster area in the SRD', () => {
    const cant = (texts: [string, string][]) => texts.filter(([, t]) => readAreas(t).unread).map(([n]) => n);
    expect(cant(Object.entries(spellRulesData).map(([n, t]) => [n, t[0]!]))).toEqual([
      'Control Water',
      'Forcecage',
      'Private Sanctum',
    ]);
    const monsters = srdMonsters.flatMap((m) =>
      [...m.traits, ...m.actions, ...m.bonusActions, ...m.reactions, ...m.legendary].map(
        (a): [string, string] => [`${m.name}: ${a.name}`, a.text],
      ),
    );
    expect(cant(monsters)).toEqual(['Gelatinous Cube: Engulf']); // its own name, which the list leaves out
  });
  it('reads ranges', () => {
    expect(['120 feet', 'Touch', 'Self', '1 mile', 'Special', 'Sight'].map(readRange)).toEqual([
      120,
      5,
      0,
      5280,
      null,
      null,
    ]);
  });
  it('lists what characters and monsters can do', () => {
    const c = readCharacter(
      JSON.parse(readFileSync('packages/core/test/fixtures/test-warlock.json', 'utf8')),
    );
    const list = characterAbilities(c);
    expect(list.find((a) => a.name === 'Dagger')).toMatchObject({ range: 20, long: 60 });
    expect(list.find((a) => a.name === 'Fireball')).toMatchObject({
      range: 150,
      area: { kind: 'sphere', size: 20 },
    });
    expect(list.find((a) => a.name === 'Burning Hands')).toMatchObject({
      range: 0,
      area: { kind: 'cone', size: 15 },
    });
    expect(atPoint(list.find((a) => a.name === 'Fireball')!)).toBe(true);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    const dragon = monsterAbilities(srdMonsters.find((m) => m.name === 'Adult Red Dragon')!);
    expect(dragon.find((a) => a.area)?.area).toEqual({ kind: 'cone', size: 60 });
    for (const m of srdMonsters) {
      const ids = monsterAbilities(m).map((a) => a.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(monsterAbilities(m).some((a) => a.unread)).toBe(false);
    }
  });
});
