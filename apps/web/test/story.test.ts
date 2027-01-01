import { newId, readCampaign, readEncounter, type GameMap } from '@dnd/core';
import { srdMonsters } from '@dnd/content/monsters';
import { expect, test } from 'vitest';
import { readNpcs } from '../src/campaigns/scenes.ts';
import { newMap } from '../src/maps/model.ts';
import { bringIn, placeEncounter } from '../src/maps/place.ts';
import { logToday, prose, readFacts, sceneName, sceneOf, tell } from '../src/shared/story.ts';

const book = readCampaign({
  id: 'camp-1',
  name: 'Book',
  scenes: [
    { id: 'scene-a', title: 'The road', part: 'One', read: 'Fog.', npcs: ['npc-1', 'npc-1'] },
    { id: 'scene-b', title: 'Cellar', key: '12', mapId: 'map-1' },
    { id: 'scene-c', title: 'Crypt', key: '23A', mapId: 'map-1' },
    { id: 'scene-d', title: 'Crypts', key: '23', mapId: 'map-1' },
    { id: 'scene-e', title: 'Other cellar', key: '12', mapId: 'map-2' },
  ],
  npcs: [
    {
      id: 'npc-1',
      name: 'Mirna',
      facts: [{ id: 'fact-1', text: 'The bridge is out', told: 1 }, { text: ' ' }],
    },
    { id: 'npc-1', name: 'Twice' },
  ],
});

test('NPCs, chapters and read-aloud text read back unchanged, and bad values are dropped', () => {
  expect(readCampaign(JSON.parse(JSON.stringify(book)))).toEqual(book);
  expect(book.npcs).toEqual([
    {
      id: 'npc-1',
      name: 'Mirna',
      role: '',
      look: '',
      facts: [{ id: 'fact-1', text: 'The bridge is out', told: true }],
      notes: '',
    },
  ]);
  expect(book.scenes[0]!.npcs).toEqual(['npc-1']);
  // Campaigns from before there were NPCs.
  expect(readCampaign({ name: 'Old' }).npcs).toEqual([]);
});
test('a label leads to the scene with its number or title, on its own map first', () => {
  const at = (map: string, label: string) => sceneOf(book, map, label)?.id;
  expect(at('map-1', '12')).toBe('scene-b');
  expect(at('map-1', ' 12b ')).toBe('scene-b');
  expect(at('map-2', '12')).toBe('scene-e');
  expect(at('map-1', '23A')).toBe('scene-c');
  expect(at('map-1', '23F')).toBe('scene-d');
  expect(at('map-3', '12')).toBeUndefined();
  expect(at('map-3', 'the ROAD')).toBe('scene-a');
  expect(at('map-1', '12 goblins')).toBeUndefined();
  expect(at('map-1', '')).toBeUndefined();
});
test('numbers come from the book when it has any', () => {
  expect(book.scenes.slice(0, 2).map((s) => sceneName(book, s))).toEqual(['The road', '12. Cellar']);
  const own = readCampaign({ scenes: [{ title: 'Inn' }, {}] });
  expect(own.scenes.map((s) => sceneName(own, s))).toEqual(['1. Inn', '2. Untitled scene']);
});
test('written text is formatted, and markup in it is only text', () => {
  expect(prose('One\ntwo\n\n## Trap\nDC **15**\n- a\n- <b>\nend')).toBe(
    '<p>One<br>two</p><h5>Trap</h5><p>DC <b>15</b></p><ul><li>a</li><li>&#60;b&#62;</li></ul><p>end</p>',
  );
  expect(prose('')).toBe('');
});
test('facts keep their ticks when lines are added, moved or reworded', () => {
  let n = 0;
  const id = () => `new-${++n}`;
  const old = [
    { id: 'a', text: 'One', told: true },
    { id: 'b', text: 'Two' },
  ];
  expect(readFacts('Zero\n- One\nTwo', old, id)).toEqual([{ id: 'new-1', text: 'Zero' }, old[0], old[1]]);
  expect(readFacts('One!\nTwo', old, id)[0]).toEqual({ id: 'a', text: 'One!', told: true });
  expect(readFacts('Same\nSame', [{ id: 'a', text: 'Same' }], id).map((f) => f.id)).toEqual(['a', 'new-2']);
  const told = tell(book, 'npc-1', 'fact-1', false);
  expect(told.npcs[0]!.facts[0]!.told).toBeUndefined();
});
test('notes from the map go into the entry of today', () => {
  const one = logToday(book, '2026-05-01', 'day-1', 'Hi');
  expect(one.sessions).toEqual([{ id: 'day-1', date: '2026-05-01', text: 'Hi' }]);
  expect(logToday(one, '2026-05-01', 'day-2', 'Hi there').sessions).toHaveLength(1);
  expect(logToday(one, '2026-05-02', 'day-2', 'Next').sessions).toHaveLength(2);
  expect(logToday(one, '2026-05-02', 'day-2', ' ')).toBe(one);
});
test('NPCs from a list', () => {
  expect(
    readNpcs('1. Mirna, the innkeeper\n- Jean-Luc\n\nOld Tam – ferryman').map((n) => [n.name, n.role]),
  ).toEqual([
    ['Mirna', 'the innkeeper'],
    ['Jean-Luc', ''],
    ['Old Tam', 'ferryman'],
  ]);
  expect(newId('npc')).toMatch(/^npc-/);
});

test('the monsters of a scene come in at its place, and the characters stay', () => {
  const find = (id: string) => srdMonsters.find((m) => m.id === id);
  const e = readEncounter({ id: 'enc-1', name: 'Ghouls', monsters: [{ id: 'srd-ghoul', count: 3 }] });
  const hero = {
    id: 'a',
    x: 1,
    y: 1,
    size: 1,
    label: 'Ada',
    ref: { type: 'character' as const, id: 'hero' },
  };
  const old = {
    id: 'b',
    x: 15,
    y: 15,
    size: 1,
    label: 'Rat',
    ref: { type: 'monster' as const, id: 'srd-rat' },
  };
  const map: GameMap = { ...newMap('m', 20, 20, 5, 'stone'), tokens: [hero, old] };
  const r = bringIn(map, e, find, { x: 15.5, y: 15.5 });
  expect(r).toMatchObject({ placed: 3, missing: 0, noRoom: 0 });
  expect(r.map.tokens[0]).toEqual(hero);
  expect(r.map.tokens.map((t) => t.label)).toEqual(['Ada', 'Ghoul 1', 'Ghoul 2', 'Ghoul 3']);
  for (const t of r.map.tokens.slice(1)) expect(Math.hypot(t.x - 15, t.y - 15)).toBeLessThan(2);
  // So they do when an encounter names no party.
  const placed = placeEncounter(map, e, [], find);
  expect(placed.placed).toBe(3);
  expect(placed.map.tokens[0]).toEqual(hero);
  const far = placed.map.tokens.slice(1).map((t) => Math.max(t.x - 1, t.y - 1));
  expect(Math.min(...far)).toBeGreaterThan(4);
});
