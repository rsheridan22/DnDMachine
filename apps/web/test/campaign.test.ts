import { Library, memoryBackend, readCampaign, readCharacter, readEncounter } from '@dnd/core';
import { expect, test } from 'vitest';
import { move, readOutline } from '../src/campaigns/scenes.ts';
import { newMap } from '../src/maps/model.ts';

test('an outline becomes scenes, without numbers and bullets', () => {
  const s = readOutline('1. The inn\n\n  2) Wolves on the road\n- 3 hidden doors\nRoom 12: the vault');
  expect(s.map((x) => x.title)).toEqual([
    'The inn',
    'Wolves on the road',
    '3 hidden doors',
    'Room 12: the vault',
  ]);
  expect(new Set(s.map((x) => x.id)).size).toBe(4);
  const [long] = readOutline(`4. The bridge is out. ${'They must find another way across. '.repeat(5)}`);
  expect(long!.title).toBe('The bridge is out');
  expect(long!.notes).toMatch(/^They must find/);
  const [endless] = readOutline('word '.repeat(60));
  expect(endless!.title.length).toBeLessThan(95);
  expect(endless!.notes).toBe('word '.repeat(60).trim());
});
test('scenes move, and stop at the ends', () => {
  const l = [{ id: 'a' }, { id: 'b' }];
  expect(move(l, 'b', -1).map((x) => x.id)).toEqual(['b', 'a']);
  expect(move(l, 'a', -1)).toBe(l);
  expect(move(l, 'b', 1)).toBe(l);
});
test('a campaign reads back unchanged, and bad values are dropped', () => {
  const c = readCampaign({
    id: 'camp-1',
    name: 'Keep',
    characters: ['a', 'a', '', 'b'],
    scenes: [{ id: 'scene-1', title: 'One', done: 1, mapId: 'map-1' }, { id: 'scene-1' }, null],
    sessions: [{ id: 'day-1', date: 'yesterday', text: 'Hi' }],
  });
  expect(c.characters).toEqual(['a', 'b']);
  expect(c.scenes).toHaveLength(2);
  expect(c.scenes[0]).toEqual({ id: 'scene-1', title: 'One', notes: '', done: true, mapId: 'map-1' });
  expect(c.sessions[0]!.date).toBe('');
  expect(readCampaign(JSON.parse(JSON.stringify(c)))).toEqual(c);
});
test('a downloaded campaign has all it uses, and a second copy points only at itself', async () => {
  const lib = new Library(memoryBackend());
  const hero = readCharacter({ id: 'hero000001', name: 'Ada', cls: 'fighter', lvl: 3 });
  const guest = readCharacter({ id: 'guest00001', name: 'Bo', cls: 'monk', lvl: 3 });
  await lib.save('characters', hero);
  await lib.save('characters', guest);
  await lib.save('characters', readCharacter({ id: 'other00001', name: 'No', cls: 'monk', lvl: 1 }));
  const map = { ...newMap('Hall', 5, 5, 5, ''), id: 'map-1' };
  map.tokens = [{ id: 'tok-1', x: 1, y: 1, size: 1, label: 'Ada', ref: { type: 'character', id: hero.id } }];
  await lib.save('maps', map);
  await lib.save('maps', { ...newMap('Not used', 5, 5, 5, ''), id: 'map-2' });
  await lib.save(
    'encounters',
    readEncounter({ id: 'enc-1', name: 'E', party: [hero.id, guest.id, 'standin:monk:3:0'], mapId: 'map-1' }),
  );
  const c = readCampaign({
    id: 'camp-1',
    name: 'Keep',
    characters: [hero.id],
    encounters: ['enc-1'],
    scenes: [{ title: 'One', encounterId: 'enc-1', mapId: 'map-1' }],
  });
  await lib.save('campaigns', c);
  const file = await lib.exportCampaign(c);
  expect(file.characters).toHaveLength(2);
  expect(file.maps).toHaveLength(1);

  const { added } = await lib.importFile(JSON.stringify(file));
  const [copy] = added.campaigns;
  const [m] = added.maps;
  const [e] = added.encounters;
  const ada = added.characters.find((x) => x.name === 'Ada')!;
  expect([copy!.id, m!.id, e!.id, ada.id]).not.toContain('camp-1');
  expect(copy!.characters).toEqual([ada.id]);
  expect(copy!.scenes[0]).toMatchObject({ encounterId: e!.id, mapId: m!.id });
  expect(e!.mapId).toBe(m!.id);
  expect(e!.party).toEqual([ada.id, added.characters.find((x) => x.name === 'Bo')!.id, 'standin:monk:3:0']);
  expect(m!.tokens[0]!.ref!.id).toBe(ada.id);
  // The first one is as it was.
  expect((await lib.list('campaigns')).find((x) => x.id === 'camp-1')).toEqual(c);
});
