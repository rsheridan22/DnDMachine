import { readFileSync } from 'node:fs';
import { readCharacter, sheetOf, type GameMap, type MapToken, type Monster } from '@dnd/core';
import { srdMonsters } from '@dnd/content/monsters';
import { describe, expect, it } from 'vitest';
import { characterSize, fromCharacter, fromMonster, speedText } from '../src/maps/creature.ts';
import { newMap, paint } from '../src/maps/model.ts';
import { characterToken, fitTokens } from '../src/maps/place.ts';
import { footprint, reach } from '../src/maps/reach.ts';
import { sight } from '../src/maps/sight.ts';
import { setLine, type Door } from '../src/maps/walls.ts';

const W = 21;
const at = (x: number, y: number) => y * W + x;
const base = newMap('Test', W, 21, 5, 'stone');
const hero: MapToken = { id: 'h', x: 10, y: 10, size: 1, label: 'H', ref: { type: 'character', id: 'h' } };
const orc: MapToken = { id: 'o', x: 12, y: 10, size: 1, label: 'O', ref: { type: 'monster', id: 'o' } };
/** A wall across the whole map below row 9, with one door. */
const split = (door?: Door): GameMap => {
  let walls = setLine([], { x1: 0, y1: 10, x2: W, y2: 10 }, 'wall');
  if (door) walls = setLine(walls, { x1: 10, y1: 10, x2: 11, y2: 10 }, door);
  return { ...base, walls };
};

describe('movement', () => {
  it('covers a square on open ground, because diagonals cost the same', () => {
    const r = reach(base, hero, { walk: 30 }, 'walk');
    expect(r.ends.size).toBe(13 * 13);
    expect(r.cost[at(16, 4)]).toBe(30);
    expect(r.cost[at(17, 10)]).toBe(Infinity);
    expect(reach(base, hero, {}, 'walk').ends.size).toBe(1);
  });
  it('is stopped by walls and shut doors but not open ones', () => {
    for (const door of [undefined, 'closed', 'locked', 'secret'] as const)
      expect(reach(split(door), hero, { walk: 30 }, 'walk').cost[at(10, 9)]).toBe(Infinity);
    const r = reach(split('open'), hero, { walk: 30 }, 'walk');
    expect(r.cost[at(10, 9)]).toBe(5);
    // Not diagonally past the door post: down the line first, then through.
    expect(r.cost[at(11, 9)]).toBe(10);
  });
  it('pays double for difficult ground, and goes round it when that is cheaper', () => {
    const mud = paint(base, [at(11, 9), at(11, 10), at(11, 11)], 'mud');
    const r = reach(mud, hero, { walk: 30 }, 'walk');
    expect(r.cost[at(11, 10)]).toBe(10);
    expect(r.cost[at(12, 10)]).toBe(15);
    expect(reach(mud, hero, { walk: 10, fly: 60 }, 'fly').cost[at(12, 10)]).toBe(10);
  });
  it('does not walk into pits, lava or rock, and swims in deep water', () => {
    for (const g of ['pit', 'lava', 'rock'])
      expect(reach(paint(base, [at(11, 10)], g), hero, { walk: 30 }, 'walk').cost[at(11, 10)]).toBe(Infinity);
    const pit = paint(base, [at(11, 10)], 'pit');
    expect(reach(pit, hero, { fly: 30 }, 'fly').cost[at(11, 10)]).toBe(5);
    const deep = paint(base, [at(11, 10)], 'deep');
    expect(reach(deep, hero, { walk: 30 }, 'walk').cost[at(11, 10)]).toBe(10);
    expect(reach(deep, hero, { walk: 30, swim: 30 }, 'walk').cost[at(11, 10)]).toBe(5);
    // No cutting the corner of solid rock.
    expect(reach(paint(base, [at(11, 10)], 'rock'), hero, { walk: 30 }, 'walk').cost[at(11, 11)]).toBe(10);
  });
  it('can pass its own side without stopping there, and can’t pass the other side', () => {
    const lane = split();
    const walls = setLine(lane.walls, { x1: 0, y1: 11, x2: W, y2: 11 }, 'wall');
    const corridor = { ...base, walls, tokens: [hero, orc] };
    expect(reach(corridor, hero, { walk: 30 }, 'walk').cost[at(13, 10)]).toBe(Infinity);
    const friend = { ...orc, ref: { type: 'character' as const, id: 'f' } };
    const r = reach({ ...corridor, tokens: [hero, friend] }, hero, { walk: 30 }, 'walk');
    expect(r.cost[at(13, 10)]).toBe(15);
    expect(r.ends.has(at(12, 10))).toBe(false);
    expect(r.ends.has(at(13, 10))).toBe(true);
  });
  it('needs room for all of a large creature', () => {
    const ogre = { ...orc, x: 10, y: 10, size: 2 };
    expect(reach(split('open'), ogre, { walk: 30 }, 'walk').cost[at(10, 9)]).toBe(Infinity);
    const wide = { ...base, walls: setLine(split().walls, { x1: 10, y1: 10, x2: 12, y2: 10 }, 'open') };
    const r = reach(wide, ogre, { walk: 30 }, 'walk');
    expect(r.cost[at(10, 8)]).toBe(10);
    expect(r.covers.has(at(11, 9))).toBe(true);
    expect(footprint(base, 20, 20, 2)).toEqual([at(20, 20)]);
  });
  it('uses the scale of the map', () => {
    expect(reach({ ...base, feetPerSquare: 10 }, hero, { walk: 30 }, 'walk').ends.size).toBe(7 * 7);
  });
});

describe('sight', () => {
  it('is round and stops at walls, shut doors and rock', () => {
    const open = sight(base, hero, 30);
    expect(open.has(at(16, 10))).toBe(true);
    expect(open.has(at(16, 4))).toBe(false);
    const shut = sight(split('closed'), hero, 30);
    expect([...shut].every((i) => i >= at(0, 10))).toBe(true);
    const door = sight(split('open'), hero, 30);
    expect(door.has(at(10, 5))).toBe(true);
    expect(door.has(at(14, 9))).toBe(false);
    const rock = sight(paint(base, [at(12, 10)], 'rock'), hero, 30);
    expect(rock.has(at(12, 10))).toBe(true); // its near face
    expect(rock.has(at(13, 10))).toBe(false);
  });
});

describe('creatures', () => {
  const load = (f: string) =>
    readCharacter(JSON.parse(readFileSync(`packages/core/test/fixtures/${f}.json`, 'utf8')));
  it('shows the numbers of the sheet and leaves the character alone', () => {
    for (const f of ['norville', 'test-barbarian', 'test-warlock']) {
      const c = load(f);
      const before = JSON.stringify(c);
      const x = fromCharacter(c);
      expect(JSON.stringify(c)).toBe(before);
      const s = sheetOf(structuredClone(c));
      expect(x).toMatchObject({ ac: s.ac, hp: s.hp, passive: s.pp, saves: s.sv, darkvision: s.dv });
      expect(x.speeds.walk).toBe(s.spd);
      expect(x.attacks).toHaveLength(s.at.length);
    }
    expect(characterSize(load('norville'))).toBe('Small');
    expect(fromCharacter(load('test-warlock')).dc[0]).toMatch(/^\d+/);
  });
  it('reads every monster', () => {
    for (const m of srdMonsters) {
      const x = fromMonster(m);
      expect(x.attacks.map((a) => a.text).join()).not.toMatch(/undefined|NaN/);
      expect(speedText(x.speeds)).toMatch(/ft/);
    }
    const goblin = srdMonsters.find((m) => m.name === 'Ogre') as Monster;
    expect(fromMonster(goblin, { name: 'Boss', hp: 99 })).toMatchObject({
      name: 'Boss',
      hp: 99,
      ac: goblin.ac,
    });
  });
  it('places a party together without overlap', () => {
    const list = ['a', 'b', 'c'].map((id) => characterToken({ id, name: id }, 'Small', 5));
    const { map, noRoom } = fitTokens(base, list, at(10, 10));
    expect(noRoom).toBe(0);
    expect(new Set(map.tokens.map((t) => at(t.x, t.y))).size).toBe(3);
    expect(map.tokens[0]).toMatchObject({ x: 10, y: 10 });
  });
});
