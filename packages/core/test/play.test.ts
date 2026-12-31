import { srdMonsters } from '@dnd/content/monsters';
import { expect, test } from 'vitest';
import { Library, memoryBackend, readEncounter, readMap, readMonster } from '../src/index.ts';

test('every SRD monster survives being copied into homebrew', () => {
  for (const m of srdMonsters) {
    const { id, source, ...copy } = readMonster(m);
    const { id: _, source: __, ...same } = m;
    expect(source).toBe('homebrew');
    expect(id.startsWith('mon-')).toBe(true);
    expect(copy).toEqual(same);
  }
});
test('encounters and maps save, back up and load unchanged', async () => {
  const e = readEncounter({
    name: 'Bridge',
    party: ['abc123'],
    monsters: [
      { id: 'srd-gnoll-warrior', count: 4, round: 2, changes: { hp: 30 } },
      { count: 1, monster: { name: 'Boss', hp: 100 } },
    ],
  });
  const m = readMap({
    name: 'Cave',
    width: 3,
    height: 2,
    terrain: ['water'],
    walls: [{ x1: 0, y1: 0, x2: 3, y2: 0, door: 'secret' }],
    tokens: [{ label: 'A', x: 1, y: 1, ref: { type: 'character', id: 'abc123' } }],
  });
  expect(m.terrain.length).toBe(6);
  const a = new Library(memoryBackend()),
    b = new Library(memoryBackend());
  await a.save('encounters', e);
  await a.save('maps', m);
  await b.importFile(JSON.stringify(await a.exportAll()));
  expect([await b.list('encounters'), await b.list('maps')]).toEqual([[e], [m]]);
});
test('nonsense becomes something safe', () => {
  for (const x of [
    null,
    7,
    [],
    {
      monsters: [null, 5],
      terrain: 'x',
      width: 1e9,
      height: -4,
      tokens: [null],
      walls: [null],
      actions: [null],
      scores: 4,
    },
  ]) {
    expect(readMap(x).width).toBeLessThanOrEqual(200);
    expect(readEncounter(x).monsters).toEqual([]);
    expect(readMonster(x).scores.str).toBe(10);
  }
});
