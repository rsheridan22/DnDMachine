import { describe, expect, test } from 'vitest';
import { Library, memoryBackend, readCampaign, readMap, type GameMap } from '@dnd/core';
import { generateLand, type LandOptions } from '../src/maps/continent.ts';
import { fogged, writeSeen } from '../src/maps/fog.ts';
import { aboutOf, farText, isRoof, MILE, sizeLine, TOWN_AND_LAND, walkTime } from '../src/maps/kinds.ts';
import { roofsOf } from '../src/maps/land.ts';
import { groundOf, newMap, playerMap, propOf, readSquare, resize, terrainName } from '../src/maps/model.ts';
import { layout } from '../src/maps/paging.ts';
import { awayFrom, cutPaths, lengthOf, tidy } from '../src/maps/paths.ts';
import { canDraw } from '../src/maps/props.ts';
import { sight } from '../src/maps/sight.ts';
import { toolsFor } from '../src/maps/tools.ts';
import { building, generateTown, type TownOptions } from '../src/maps/town.ts';

const clean = (m: GameMap) => JSON.parse(JSON.stringify({ ...m, id: 'map-x' }));
const land = (o: Partial<LandOptions> = {}) =>
  generateLand({
    seed: 'a',
    width: 60,
    height: 40,
    miles: 12,
    shape: 'continent',
    climate: 'mild',
    settled: 'some',
    ...o,
  });
const town = (o: Partial<TownOptions> = {}) =>
  generateTown({ seed: 'a', size: 'town', water: 'river', walls: true, ...o });

describe('palettes', () => {
  test('everything on offer has a name and a picture, and fits in a saved square', () => {
    for (const a of Object.values(TOWN_AND_LAND)) {
      for (const g of a.grounds.flatMap((x) => x.list)) {
        expect(terrainName(g.key)).not.toBe('Other ground');
        for (const p of a.props) expect(`${g.key}+${p.key}@3`.length).toBeLessThanOrEqual(30);
      }
      for (const p of a.props) {
        expect(propOf(p.key), p.key).toBeTruthy();
        expect(canDraw(p.key), p.key).toBe(true);
      }
      expect(a.grounds.flatMap((x) => x.list).some((g) => g.key === a.ground)).toBe(true);
      expect(a.props.some((p) => p.key === a.prop)).toBe(true);
    }
  });
  test('tools that make no sense are left out', () => {
    const ids = (k: Parameters<typeof toolsFor>[0]) => toolsFor(k).map((t) => t.id);
    expect(ids('battle')).not.toContain('path');
    expect(ids('battle')).toContain('area');
    expect(ids('town')).toContain('door');
    expect(ids('town')).not.toContain('room');
    expect(ids('continent')).toContain('path');
    expect(ids('continent')).not.toContain('wall');
    expect(aboutOf('battle')).toBeNull();
  });
});

test('distances read as feet or miles with the time to walk them', () => {
  expect(farText(300)).toBe('300 ft., 1 minute on foot');
  expect(farText(MILE)).toBe('1 mile, 18 minutes on foot');
  expect(farText(6 * MILE)).toBe('6 miles, 2 hours on foot');
  expect(walkTime(24 * MILE)).toBe('1 day on foot');
  expect(walkTime(36 * MILE)).toBe('1½ days on foot');
  expect(farText(1200 * MILE)).toBe('1,200 miles, 50 days on foot');
  expect(sizeLine({ ...newMap('x', 3, 2, 5), kind: 'town' })).toBe('Town, 3 × 2 squares');
});

describe('random towns', () => {
  const all = (['village', 'town', 'city'] as const).flatMap((size) =>
    (['none', 'river', 'harbour'] as const).map((water) => ({ size, water })),
  );
  test.each(all)('$size with $water', ({ size, water }) => {
    for (const seed of ['one', 'two', 'three']) {
      const m = town({ seed, size, water });
      expect(clean(readMap(clean(m)))).toEqual(clean(m));
      expect(clean(town({ seed, size, water })).terrain).toEqual(m.terrain);
      const houses = roofsOf(m);
      expect(houses.length).toBeGreaterThan(size === 'city' ? 60 : size === 'town' ? 20 : 5);
      // Every building is a rectangle of its own.
      for (const r of houses) expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(2);
      const gates = m.walls.filter((w) => w.door);
      expect(gates.length).toBeGreaterThanOrEqual(water === 'harbour' ? 2 : 3);
      // Each gate has a street on both sides, or a bridge.
      for (const g of gates) {
        const [x, y] = [Math.floor((g.x1 + g.x2) / 2), Math.floor((g.y1 + g.y2) / 2)];
        const beside = g.y1 === g.y2 ? [y - 1, y].map((b) => [x, b]) : [x - 1, x].map((a) => [a, y]);
        for (const [a, b] of beside)
          expect(['cobble', 'dirt', 'wood']).toContain(groundOf(m.terrain[b! * m.width + a!]));
      }
      const names = m.labels.map((l) => l.text);
      expect(names.length).toBeGreaterThanOrEqual(3);
      expect(new Set(names).size).toBe(names.length);
      const wet = m.terrain.some((t) => groundOf(t) === 'deep');
      expect(wet).toBe(water !== 'none');
    }
  });
  test('a building to start from has a way in', () => {
    const m = building('The Old Wheel');
    expect(m.kind).toBeUndefined();
    expect(clean(readMap(clean(m)))).toEqual(clean(m));
    expect(m.walls.filter((w) => w.door)).toHaveLength(3);
  });
});

describe('random continents', () => {
  const all = (['continent', 'islands', 'inland'] as const).flatMap((shape) =>
    (['mild', 'cold', 'hot'] as const).map((climate) => ({ shape, climate })),
  );
  test.each(all)('$shape, $climate', ({ shape, climate }) => {
    for (const seed of ['one', 'two', 'three']) {
      const m = land({ seed, shape, climate });
      const back = readMap(clean(m));
      expect(back.terrain).toEqual(m.terrain);
      expect(back.paths).toEqual(m.paths);
      expect(back.feetPerSquare).toBe(12 * MILE);
      expect(land({ seed, shape, climate }).paths).toEqual(m.paths);
      const ground = (x: number, y: number) =>
        groundOf(
          m.terrain[Math.min(39, Math.max(0, Math.floor(y))) * 60 + Math.min(59, Math.max(0, Math.floor(x)))],
        );
      const wet = m.terrain.filter((t) => ['sea', 'coast'].includes(groundOf(t))).length / 2400;
      if (shape === 'inland') expect(wet).toBeLessThan(0.15);
      else expect(wet).toBeGreaterThan(0.4);
      // Towns stand on land, and no two places share a name.
      for (const t of m.terrain.map(readSquare)) if (t.prop) expect(['sea', 'coast']).not.toContain(t.ground);
      expect(new Set(m.labels.map((l) => l.text)).size).toBe(m.labels.length);
      expect(m.terrain.filter((t) => t.endsWith('+city')).length).toBeGreaterThanOrEqual(2);
      // Every river ends in the sea or in another river.
      const rivers = m.paths!.filter((p) => p.kind === 'river');
      expect(rivers.length).toBeGreaterThan(0);
      for (const r of rivers) {
        const [x, y] = r.points.slice(-2) as [number, number];
        const sea = [-1, 0, 1].some((dx) =>
          [-1, 0, 1].some((dy) => ['sea', 'coast'].includes(ground(x + dx * 0.6, y + dy * 0.6))),
        );
        expect(sea || rivers.some((o) => o !== r && awayFrom(o, x, y) < 0.01)).toBe(true);
      }
      // Roads stay on land.
      for (const r of m.paths!.filter((p) => p.kind === 'road'))
        for (let i = 0; i < r.points.length; i += 2)
          expect(['sea', 'coast']).not.toContain(ground(r.points[i]!, r.points[i + 1]!));
    }
  });
  test('the smallest and the largest', () => {
    for (const [width, height] of [
      [20, 15],
      [200, 200],
    ] as const) {
      const m = readMap(clean(land({ width, height, settled: 'many' })));
      expect(m.terrain).toHaveLength(width * height);
      expect(m.terrain.some((t) => t.includes('+'))).toBe(true);
    }
  });
});

describe('rivers and roads', () => {
  test('a line drawn by hand keeps its bends and ends', () => {
    const points = [0, 1, 2, 3, 4, 5].map((x) => ({ x, y: 0 })).concat([{ x: 5, y: 3 }]);
    expect(tidy(points)).toEqual([0, 0, 5, 0, 5, 3]);
    expect(lengthOf([0, 0, 5, 0, 5, 3])).toBe(8);
    expect(awayFrom({ kind: 'road', points: [0, 0, 5, 0] }, 2, 2)).toBe(2);
  });
  test('the reader drops what is no line, and keeps the rest on the map', () => {
    const m = readMap({
      ...clean(newMap('x', 10, 10, 5)),
      kind: 'continent',
      paths: [
        { kind: 'road', points: [1, 1, 50, -4, 7] },
        { kind: 'canal', points: [1, 1, 2, 2] },
        { kind: 'river', points: [1, 1] },
        null,
      ],
    });
    expect(m.paths).toEqual([{ kind: 'road', points: [1, 1, 10, 0] }]);
    expect(readMap({ ...clean(newMap('x', 2, 2, 5)), kind: 'moon' }).kind).toBeUndefined();
  });
  test('the players get only the parts they discovered', () => {
    const seen = new Uint8Array(100);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 4; x++) seen[y * 10 + x] = 1;
    const map: GameMap = {
      ...newMap('x', 10, 10, 5, 'plains'),
      kind: 'continent',
      fog: { seen: writeSeen(seen), sight: 'hand' },
      paths: [
        { kind: 'road', points: [0.5, 5, 9.5, 5] },
        { kind: 'river', points: [6, 1, 8, 9] },
      ],
      labels: [
        { x: 2, y: 2, text: 'Seen', to: 'map-secret' },
        { x: 8, y: 2, text: 'Far' },
      ],
      tokens: [{ id: 'p', x: 8, y: 8, size: 1, label: 'Party', party: true }],
    };
    const out = fogged(playerMap(map, false), map, null, (t) => !!t.party);
    expect(out.paths).toHaveLength(1);
    expect(Math.max(...out.paths![0]!.points.filter((_, i) => i % 2 === 0))).toBeLessThan(4);
    expect(out.labels).toEqual([{ x: 2, y: 2, text: 'Seen' }]);
    expect(out.tokens).toHaveLength(1);
    expect(JSON.stringify(out)).not.toContain('map-secret');
  });
  test('a smaller map cuts them off, and a moved one moves them', () => {
    const map: GameMap = { ...newMap('x', 10, 4, 5), paths: [{ kind: 'road', points: [1, 1, 9, 1] }] };
    expect(resize(map, 12, 4, 2, 0).paths).toEqual([{ kind: 'road', points: [3, 1, 11, 1] }]);
    const cut = resize(map, 5, 4).paths!;
    expect(cut[0]!.points.at(-2)).toBeLessThanOrEqual(5);
    expect(cutPaths(map.paths!, () => false)).toEqual([]);
  });
});

test('buildings block the view in a town', () => {
  const map: GameMap = { ...newMap('x', 7, 1, 10, 'cobble'), kind: 'town' };
  map.terrain[3] = 'roof-tile';
  const seen = sight(map, { id: 'a', x: 0, y: 0, size: 1, label: '' });
  expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  expect(isRoof('roof-tile')).toBe(true);
});

test('a whole map fits on one sheet, turned the way that makes it larger', () => {
  const l = layout(60, 40, 'letter', 'auto', true);
  expect(l.sheets).toHaveLength(1);
  expect(l.paper.w).toBe(11);
  expect(l.sheets[0]!.w * l.inch).toBeLessThanOrEqual(10.5 + 1e-9);
  expect(l.sheets[0]!.h * l.inch).toBeLessThanOrEqual(7.8 + 1e-9);
  expect(layout(60, 40, 'letter', 'auto').inch).toBe(1);
});

test('maps that open each other keep their links when a file is read twice', async () => {
  const library = new Library(memoryBackend());
  const a: GameMap = {
    ...newMap('Land', 2, 2, 5),
    id: 'map-a',
    kind: 'continent',
    labels: [{ x: 1, y: 1, text: 'T', to: 'map-b' }],
  };
  const b: GameMap = {
    ...newMap('Town', 2, 2, 5),
    id: 'map-b',
    kind: 'town',
    labels: [
      { x: 1, y: 1, text: 'Up', to: 'map-a' },
      { x: 0, y: 0, text: 'Gone', to: 'map-none' },
    ],
  };
  const file = JSON.stringify({ format: 'dndmachine', v: 1, maps: [a, b] });
  await library.importFile(file);
  const { added } = await library.importFile(file);
  const [a2, b2] = added.maps as [GameMap, GameMap];
  expect(a2.id).not.toBe('map-a');
  const saved = (await library.list('maps')) as GameMap[];
  expect(saved).toHaveLength(4);
  const find = (id: string) => saved.find((m) => m.id === id)!;
  expect(find(a2.id).labels[0]!.to).toBe(b2.id);
  expect(find(b2.id).labels[0]!.to).toBe(a2.id);
  expect(find('map-a').labels[0]!.to).toBe('map-b');

  // A campaign that holds only the land brings the town along.
  const campaign = readCampaign({ id: 'camp-a', name: 'C', maps: ['map-a'] });
  const out = await library.exportCampaign(campaign);
  expect(out.maps!.map((m: any) => m.id).sort()).toEqual(['map-a', 'map-b']);
});
