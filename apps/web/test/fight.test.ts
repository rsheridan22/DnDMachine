import { srdMonsters } from '@dnd/content/monsters';
import {
  Library,
  memoryBackend,
  readFight,
  type Encounter,
  type Fight,
  type Fighter,
  type MapToken,
} from '@dnd/core';
import { expect, test } from 'vitest';
import { fromMonster } from '../src/maps/creature.ts';
import * as F from '../src/maps/fight.ts';
import { newMap } from '../src/maps/model.ts';
import { placeEncounter } from '../src/maps/place.ts';

const one = (id: string, part: Partial<Fighter> = {}): Fighter => ({
  id,
  name: id,
  side: 'party',
  initiative: 10,
  bonus: 0,
  ac: 12,
  hp: 20,
  max: 20,
  temp: 0,
  xp: 0,
  conditions: [],
  ...part,
});
const fight = (...fighters: Fighter[]): Fight => ({
  id: 'fight-1',
  v: 1,
  source: 'homebrew',
  name: 'Test',
  mapId: 'map-1',
  round: 0,
  turn: '',
  fighters,
  log: [],
});
const on = (f: Fight, ...gone: string[]): MapToken[] =>
  f.fighters
    .filter((x) => !gone.includes(x.id))
    .map((x, i) => ({ id: x.id, x: i, y: 0, size: 1, label: x.id }));
const get = (f: Fight, id: string) => f.fighters.find((x) => x.id === id)!;
/** Whose turn it is, for a number of turns. */
function turns(f: Fight, n: number, tokens = on(f)): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    f = F.next(f, tokens)!;
    out.push(`${f.round}${f.turn}`);
  }
  return out;
}

test('turns go by initiative, then modifier, then characters first', () => {
  const f = fight(
    one('low', { initiative: 3 }),
    one('foe', { side: 'foes', initiative: 15, bonus: 2 }),
    one('hero', { initiative: 15, bonus: 2 }),
    one('quick', { initiative: 15, bonus: 5 }),
  );
  expect(turns(f, 6)).toEqual(['1quick', '1hero', '1foe', '1low', '2quick', '2hero']);
});
test('the defeated, the stable and tokens off the map are passed over; the dying are not', () => {
  const f = fight(
    one('a', { initiative: 9 }),
    one('dead', { initiative: 8, dead: true }),
    one('dying', { initiative: 7, hp: 0, deaths: { ok: 1, bad: 1 } }),
    one('stable', { initiative: 6, hp: 0, deaths: { ok: 3, bad: 0 } }),
    one('gone', { initiative: 5 }),
  );
  expect(turns(f, 3, on(f, 'gone'))).toEqual(['1a', '1dying', '2a']);
  expect(F.next(fight(one('x', { dead: true })), on(fight(one('x'))))).toBeNull();
  expect(F.next(fight(), [])).toBeNull();
});
test('the turn goes on when the creature whose turn it is dies or disappears', () => {
  const f = fight(one('a', { initiative: 9 }), one('b', { initiative: 8 }), one('c', { initiative: 7 }));
  const b = F.next(F.next(f, on(f))!, on(f))!;
  expect(b.turn).toBe('b');
  expect(F.next(F.update(b, 'b', { dead: true }), on(f))!.turn).toBe('c');
  expect(F.next(b, on(f, 'b'))!.turn).toBe('c');
});
test('reinforcements join the order in their round, or when they are called', () => {
  const f = fight(one('a'), one('late', { side: 'foes', initiative: 20, round: 3 }));
  expect(turns(f, 4)).toEqual(['1a', '2a', '3late', '3a']);
  let g = F.next(f, on(f))!;
  expect(F.order(g).map((x) => x.id)).toEqual(['a']);
  g = F.arrive(g, ['late']);
  expect(F.next(g, on(f))!.turn).toBe('late');
  // With nobody else left, the rounds pass until they come.
  const alone = fight(one('a', { dead: true }), one('late', { round: 4 }));
  expect(turns(alone, 1)).toEqual(['4late']);
});
test('conditions count down at the end of the creature’s own turn', () => {
  let f = F.next(
    fight(one('a', { initiative: 9 }), one('b', { initiative: 8 })),
    on(fight(one('a'), one('b'))),
  )!;
  const t = on(f);
  f = F.addCondition(f, 'b', 'Poisoned', 2).fight;
  f = F.addCondition(f, 'b', 'Prone').fight;
  f = F.next(f, t)!; // b's turn
  expect(get(f, 'b').conditions).toContainEqual({ name: 'Poisoned', rounds: 2 });
  f = F.next(f, t)!; // b's first turn ends
  expect(get(f, 'b').conditions).toContainEqual({ name: 'Poisoned', rounds: 1 });
  f = F.next(F.next(f, t)!, t)!;
  expect(get(f, 'b').conditions).toEqual([{ name: 'Prone' }]);
  expect(f.log.at(-1)).toContain('Poisoned ends on b');
});
test('damage: save, resistance and vulnerability in that order, temporary hit points first', () => {
  const x = one('a', { temp: 5 });
  const t = { resist: ['fire'], immune: ['poison'], vulnerable: ['cold'] };
  expect(F.taken(x, 15, 'Fire', t, true).amount).toBe(3);
  expect(F.taken(x, 15, 'Cold', t).amount).toBe(30);
  expect(F.taken(x, 15, 'Poison', t).amount).toBe(0);
  expect(F.taken(x, 15, '', t).amount).toBe(15);
  const r = get(F.hurt(fight(x), 'a', 8).fight, 'a');
  expect([r.temp, r.hp]).toEqual([0, 17]);
  expect(get(F.shield(fight(x), 'a', 3).fight, 'a').temp).toBe(5);
});
test('a monster dies at 0; a character falls, rolls death saves and can be brought back', () => {
  let f = fight(one('foe', { side: 'foes' }), one('a', { conditions: [{ name: 'Concentration' }] }));
  expect(get(F.hurt(f, 'foe', 25).fight, 'foe').dead).toBe(true);
  expect(F.hurt(f, 'a', 5).text).toContain('DC 10');
  f = F.hurt(f, 'a', 25).fight;
  expect(get(f, 'a')).toMatchObject({
    hp: 0,
    conditions: [{ name: 'Unconscious' }],
    deaths: { ok: 0, bad: 0 },
  });
  f = F.deathSave(f, 'a', 'ok').fight;
  f = F.hurt(f, 'a', 3).fight;
  expect(get(f, 'a').deaths).toEqual({ ok: 0, bad: 1 });
  expect(get(F.deathSave(f, 'a', 'one').fight, 'a').dead).toBe(true);
  expect(get(F.deathSave(f, 'a', 'twenty').fight, 'a')).toMatchObject({ hp: 1, conditions: [] });
  expect(get(F.heal(f, 'a', 99).fight, 'a')).toMatchObject({ hp: 20, conditions: [] });
  expect(get(F.hurt(fight(one('a')), 'a', 40).fight, 'a').dead).toBe(true);
});
test('conditions change speed, end concentration and respect immunity', () => {
  const speeds = { walk: 30, fly: 60 };
  const cond = (...names: string[]) => one('a', { conditions: names.map((name) => ({ name })) });
  expect(F.speedsNow(speeds, cond('Grappled'))).toEqual({ walk: 0, fly: 0 });
  expect(F.speedsNow(speeds, cond('Prone')).walk).toBe(15);
  expect(F.speedsNow(speeds, cond('Prone'), true).walk).toBe(45);
  expect(F.speedsNow(speeds, one('a', { conditions: [{ name: 'Exhaustion', level: 2 }] }), true).walk).toBe(
    40,
  );
  const f = fight(cond('Concentration'));
  expect(get(F.addCondition(f, 'a', 'Stunned').fight, 'a').conditions).toEqual([{ name: 'Stunned' }]);
  expect(F.addCondition(f, 'a', 'Poisoned', 0, ['Poisoned']).fight).toBe(f);
  let g = F.addCondition(F.addCondition(f, 'a', 'Exhaustion').fight, 'a', 'Exhaustion').fight;
  expect(get(g, 'a').conditions).toContainEqual({ name: 'Exhaustion', level: 2 });
  g = F.endCondition(g, 'a', 'Exhaustion');
  expect(get(g, 'a').conditions).toContainEqual({ name: 'Exhaustion', level: 1 });
});
test('a placed encounter keeps its changed numbers, its rounds and one roll for each kind', () => {
  const by = (n: string) => srdMonsters.find((m) => m.name === n)!;
  const [gnoll, troll] = [by('Gnoll Warrior'), by('Troll')];
  const e: Encounter = {
    id: 'enc-1',
    v: 1,
    source: 'homebrew',
    name: 'Ambush',
    party: ['standin:fighter:5:0'],
    monsters: [
      { id: gnoll.id, count: 3 },
      { id: gnoll.id, count: 2, round: 3 },
      { id: gnoll.id, count: 1, changes: { name: 'Pack Lord', hp: 60, ac: 17 } },
      { id: troll.id, count: 1 },
    ],
    notes: '',
  };
  const find = (id: string) => srdMonsters.find((m) => m.id === id);
  const { map } = placeEncounter(newMap('m', 30, 30, 5, 'stone'), e, [], find);
  let n = 0;
  const f = F.prepare(
    map,
    (t) => (t.ref!.type === 'monster' ? fromMonster(find(t.ref!.id)!) : null),
    () => undefined,
    e,
    undefined,
    () => (n++ % 20) / 20,
  );
  expect(f.fighters).toHaveLength(8);
  expect(f.fighters.filter((x) => x.round === 3)).toHaveLength(2);
  expect(f.fighters.find((x) => x.name === 'Pack Lord')).toMatchObject({ max: 60, hp: 60, ac: 17 });
  const plain = f.fighters.filter((x) => /^Gnoll/.test(x.name));
  expect(plain.every((x) => x.max === gnoll.hp && x.ac === gnoll.ac)).toBe(true);
  expect(new Set(plain.map((x) => x.initiative)).size).toBe(1);
  expect(f.fighters.find((x) => x.side === 'party')!.initiative).toBeNull();
  const g = F.next(f, map.tokens)!;
  expect(g.fighters.every((x) => x.initiative !== null)).toBe(true);
  expect(F.reward(F.hurt(g, g.fighters.find((x) => x.name === 'Troll')!.id, 999).fight).total).toBe(troll.xp);
});
test('a fight saves unchanged, and follows its map when a backup is loaded twice', async () => {
  const f = F.addCondition(fight(one('a', { round: 2, temp: 3 })), 'a', 'Prone', 2).fight;
  expect(readFight(JSON.parse(JSON.stringify(f)))).toEqual(f);
  expect(readFight({})).toBeNull();
  expect(
    readFight({ mapId: 'm', fighters: [{ id: 'a', max: 5, hp: 99 }, { id: 'a' }, null] })!.fighters,
  ).toHaveLength(1);
  const lib = new Library(memoryBackend());
  await lib.save('maps', { ...newMap('m', 5, 5, 5, ''), id: 'map-1' });
  await lib.save('fights', f);
  const { added } = await lib.importFile(JSON.stringify(await lib.exportAll()));
  expect(added.maps[0]!.id).not.toBe('map-1');
  expect(added.fights[0]!.mapId).toBe(added.maps[0]!.id);
  expect((await lib.list('fights')).filter((x) => x.mapId === 'map-1')).toHaveLength(1);
});
