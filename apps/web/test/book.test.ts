import { describe, expect, test } from 'vitest';
import { readCampaign } from '@dnd/core';
import { srdItems } from '@dnd/content';
import { srdMonsters } from '@dnd/content/monsters';
import { build, type Answers } from '../src/campaigns/book/build.ts';
import { drawMap } from '../src/campaigns/book/draw-map.ts';
import { Run } from '../src/campaigns/book/run.ts';
import { parts, passage, plain, readPage, type Piece } from '../src/campaigns/book/text.ts';
import { groundOf } from '../src/maps/model.ts';

const free = { monsters: srdMonsters, items: srdItems };
const line = (text: string, x: number, y: number, size = 10, font = 'body'): Piece => ({
  text,
  x,
  y,
  width: text.length * size * 0.45,
  size,
  font,
});

describe('the text of a page', () => {
  test('goes down the left column first, with headings, paragraphs and boxed text', () => {
    const left = [
      'The mill stands on a',
      'hill above the town. It',
      'has been empty for long-',
      'er than anyone knows.',
    ];
    const pieces = [
      line('The Old Mill', 200, 40, 24),
      ...left.map((t, i) => line(t, 50, 80 + i * 12)),
      ...['Dust lies on every beam here,', 'and something moves above you.'].map((t, i) =>
        line(t, 320, 80 + i * 12, 10, 'box'),
      ),
      line('1. Cellar', 320, 130, 14),
      ...['The cellar is dark and wet', 'and it smells of old grain.'].map((t, i) =>
        line(t, 320, 150 + i * 12),
      ),
    ];
    const text = readPage(pieces.reverse(), 600);
    expect(text.split('\n')).toEqual([
      '## The Old Mill',
      '',
      ...left,
      '',
      '| Dust lies on every beam here,',
      '| and something moves above you.',
      '',
      '## 1. Cellar',
      '',
      'The cellar is dark and wet',
      'and it smells of old grain.',
    ]);
    expect(plain(text)).toContain('empty for longer than anyone knows.\n\nDust lies on every beam here, and');
  });

  test('a passage is taken as printed, by its first and last words', () => {
    const text =
      'Before. “The door, black with age, swings open. Cold air meets you!” After it, the door closes.';
    expect(passage(text, 'the door black with', 'Air meets you')).toBe(
      '“The door, black with age, swings open. Cold air meets you!”',
    );
    expect(passage(text, 'The door is red', 'meets you')).toBeNull();
    expect(passage(text, '', '')).toBeNull();
  });

  test('parts end before a heading, and lose nothing', () => {
    const page = (n: number) => `## Room ${n}\n\n${`word${n} `.repeat(120).trim()}`;
    const pages = [1, 2, 3, 4, 5].map((n) => ({ page: n, text: page(n) }));
    const all = parts(pages, 1700);
    expect(all.length).toBeGreaterThan(2);
    for (const p of all) {
      expect(p.text.startsWith('## Room')).toBe(true);
      expect(p.text.length).toBeLessThanOrEqual(1700);
    }
    expect(all.map((p) => p.text).join('\n\n')).toBe(pages.map((p) => p.text).join('\n\n'));
    expect([all[0]!.from, all.at(-1)!.to]).toEqual([1, 5]);
    // Also where there is nothing to cut at.
    expect(parts([{ page: 1, text: 'x'.repeat(3000) }], 1000).map((p) => p.text.length)).toEqual([
      1000, 1000, 1000,
    ]);
  });
});

const house = {
  name: 'Mill',
  square: 2,
  feet: 5,
  outside: 'grass',
  rooms: [
    { key: '1', x: 10.1, y: 10, w: 7.9, h: 8, floor: 'wood' },
    { key: '2', x: 18, y: 10, w: 8, h: 8.2, floor: 'nonsense' },
    { key: '3', x: 40, y: 10, w: 6, h: 6, floor: 'stone' },
  ],
  halls: [{ x: 26, y: 12, w: 8, h: 2 }],
  doors: [
    { x: 18.3, y: 14, kind: 'secret' },
    { x: 26, y: 13, kind: 'gap' },
    { x: 'no', y: 3 },
  ],
  props: [
    { x: 11, y: 11, kind: 'table' },
    { x: 11, y: 11, kind: 'dragon' },
    { x: 90, y: 90, kind: 'bed' },
  ],
};
describe('a map from measured places', () => {
  test('has rooms on the grid, walls, doors and numbers', () => {
    const { map, keys, shut } = drawMap(house, 'Mill')!;
    expect([map.width, map.height]).toEqual([22, 8]);
    const at = (x: number, y: number) => groundOf(map.terrain[y * map.width + x]);
    expect([at(2, 2), at(5, 5), at(6, 2), at(10, 3), at(10, 4), at(0, 0)]).toEqual([
      'wood',
      'wood',
      'stone',
      'stone',
      'grass',
      'grass',
    ]);
    expect(map.terrain[2 * map.width + 2]).toBe('wood+table');
    expect(map.walls.filter((w) => w.door)).toEqual([{ x1: 6, y1: 3, x2: 6, y2: 4, door: 'secret' }]);
    // The gap is open.
    expect(map.walls.some((w) => w.x1 === 10 && w.x2 === 10 && w.y1 <= 3 && w.y2 >= 4)).toBe(false);
    expect(keys).toEqual(['1', '2', '3']);
    expect(shut).toEqual(['3']);
    expect(map.labels.every((l) => l.secret)).toBe(true);
  });
  test('nonsense gives no map, or one of a sensible size', () => {
    for (const x of [
      null,
      'map',
      {},
      { rooms: [] },
      { rooms: [{ x: 'a' }] },
      { rooms: [{ x: 1, y: 1, w: -4, h: 2 }] },
    ])
      expect(drawMap(x, 'x')).toBeNull();
    const huge = drawMap({ square: 0.0001, rooms: [{ x: 0, y: 0, w: 900, h: 900 }] }, 'x')!;
    expect(huge.map.width).toBeLessThanOrEqual(130);
    expect(drawMap({ rooms: [{ x: 0, y: 0, w: 60, h: 60 }] }, 'x')!.map.width).toBe(34);
  });
});

const part = {
  from: 1,
  to: 2,
  text: '## 1. Cellar\n\n| Water drips from the beams, and the\n| dark looks back at you.\n\nTwo ghouls wait here.',
};
const answer = {
  scenes: [
    {
      key: '1',
      title: 'Cellar',
      chapter: 'The mill',
      read: [
        ['Water drips from the', 'looks back at you'],
        ['Not in the book', 'at all anywhere'],
      ],
      notes: '- **DC 12** to hear them',
      people: ['Ada'],
      monsters: [
        { name: 'Ghouls', count: 2, like: 'Ghoul', same: true },
        { name: 'Mill Horror', count: 1, like: 'Ogre', same: false },
        { name: 'Flour Wight', count: 1, like: 'Wight', same: false, hp: 20 },
        { name: 'Zzz', count: 1, like: 'Qqq' },
      ],
    },
    { title: '' },
    'junk',
  ],
  people: [
    { name: 'Ada Miller', role: 'The miller', knows: ['The cellar is haunted.'], like: 'Commoner' },
    { name: 'Ada', knows: ['the cellar is haunted', 'Her key is lost.'] },
  ],
  items: [
    { name: 'Cloak of protection' },
    { name: 'Millstone Ring', type: 'Ring', rarity: 'Rare', text: 'Heavy.' },
  ],
};
const horror = {
  monsters: [{ name: 'Mill Horror', hp: 44, ac: 13, cr: 2, actions: [{ name: 'Bite', text: 'Bites.' }] }],
};
const answers = (): Answers => ({
  outline: { title: 'The Old Mill', about: '## In short\nA mill.' },
  parts: [
    { part, answer },
    { part, answer: null },
  ],
  blocks: [horror, 7],
  maps: [drawMap(house, 'Mill')!],
});

describe('the campaign', () => {
  test('holds scenes, people, encounters, maps and items that belong together', () => {
    const { campaign: c, encounters, maps, items, checks } = build(answers(), free);
    expect(c).toMatchObject({ name: 'The Old Mill', notes: '## In short\nA mill.' });
    expect(c.scenes).toHaveLength(1);
    expect(c.scenes[0]).toMatchObject({
      key: '1',
      part: 'The mill',
      read: 'Water drips from the beams, and the dark looks back at you.',
      npcs: [c.npcs[0]!.id],
      mapId: maps[0]!.id,
      encounterId: encounters[0]!.id,
    });
    expect(c.npcs).toHaveLength(1);
    expect(c.npcs[0]).toMatchObject({ name: 'Ada Miller', monsterId: 'srd-commoner' });
    expect(c.npcs[0]!.facts.map((f) => f.text)).toEqual(['The cellar is haunted.', 'Her key is lost.']);
    const [ghoul, own, wight] = encounters[0]!.monsters;
    expect(ghoul).toEqual({ id: 'srd-ghoul', count: 2 });
    expect(own!.monster).toMatchObject({ name: 'Mill Horror', hp: 44 });
    expect(wight).toMatchObject({ id: 'srd-wight', changes: { name: 'Flour Wight', hp: 20 } });
    expect(encounters[0]!.mapId).toBe(maps[0]!.id);
    expect(c.scenes[0]!.notes).toContain('1 × Zzz');
    expect(c.items).toEqual(['srd-cloak-of-protection', 'hb-millstone-ring']);
    expect(items.map((i) => i.name)).toEqual(['Millstone Ring']);
    const all = checks.join('\n');
    for (const t of [
      'Not in the book',
      'Flour Wight (Wight)',
      'Zzz',
      'no scene for 2, 3',
      'no door was seen for 3',
    ])
      expect(all).toContain(t);
  });
  test('more chapters go after what a campaign has', () => {
    const old = readCampaign({
      id: 'camp-1',
      name: 'Mine',
      notes: 'My notes',
      characters: ['hero'],
      scenes: [{ id: 'scene-1', title: 'Before', done: true }],
      npcs: [{ id: 'npc-1', name: 'Ada Miller', role: 'Aunt', facts: [], look: '', notes: '' }],
    });
    const copy = structuredClone(old);
    const { campaign: c } = build(answers(), free, old);
    expect(old).toEqual(copy);
    expect(c).toMatchObject({ id: 'camp-1', name: 'Mine', characters: ['hero'] });
    expect(c.notes.startsWith('My notes\n\n## The Old Mill')).toBe(true);
    expect(c.scenes.map((s) => s.title)).toEqual(['Before', 'Cellar']);
    expect(c.npcs).toHaveLength(1);
    expect(c.npcs[0]).toMatchObject({ id: 'npc-1', role: 'Aunt' });
  });
  test('any answer at all gives a valid campaign', () => {
    for (const x of [
      null,
      3,
      'text',
      [],
      { scenes: {} },
      { scenes: [{ title: 5, read: [1], monsters: [null, { name: 'Ghoul', count: 1e9 }] }] },
    ])
      expect(() =>
        build({ outline: {}, parts: [{ part, answer: x }], blocks: [x], maps: [] }, free),
      ).not.toThrow();
  });
});

describe('asking', () => {
  const source = {
    pages: [1, 2, 3, 4].map((page) => ({ page, text: `## Room ${page}\n\n${'word '.repeat(1100)}` })),
    maps: [2],
    ruled: async () => ({ picture: new Blob(), high: 130 }),
    monsters: ['Ghoul'],
  };
  test('a limit stops everything, and going on asks only what is left', async () => {
    const asked: string[] = [];
    let full = true;
    const run = new Run(
      source,
      async (q) => {
        asked.push(q);
        if (q.includes('pink ruler')) return { maps: [house] };
        if (q.includes('an overview')) return { title: 'T' };
        if (full && asked.length > 2) throw { code: 'rate_limited' };
        return answer;
      },
      () => {},
    );
    await run.go();
    expect(run.finished).toBe(false);
    expect(run.jobs.some((j) => j.state === 'waiting')).toBe(true);
    expect(run.result()!.parts).toHaveLength(1);
    full = false;
    await run.go();
    expect(run.finished).toBe(true);
    expect(asked.filter((q) => q.includes('an overview'))).toHaveLength(1);
    expect(run.result()).toMatchObject({ mapPages: [2] });
    expect(run.result()!.parts.length).toBe(run.jobs.length - 2);
  });
  test('an answer that was too long is asked again in two halves, in the right order', async () => {
    let cut = true;
    const run = new Run(
      { ...source, maps: [] },
      async (q) => {
        if (q.includes('an overview')) return {};
        if (cut && q.includes('## Room 1')) {
          cut = false;
          throw { code: 'invalid_json' };
        }
        return { scenes: [] };
      },
      () => {},
    );
    await run.go();
    const before = run.jobs.length;
    await run.go();
    expect(run.finished).toBe(true);
    expect(run.jobs.length).toBeGreaterThan(before);
    const text = run
      .result()!
      .parts.map((p) => p.part.text)
      .join('\n\n');
    expect([1, 2, 3, 4].map((n) => text.indexOf(`Room ${n}`))).toEqual(
      [1, 2, 3, 4].map((n) => text.indexOf(`Room ${n}`)).sort((a, b) => a - b),
    );
  });
  test('without an overview nothing else is asked', async () => {
    let n = 0;
    const run = new Run(
      source,
      async () => (n++, Promise.reject({ code: 'not_granted' })),
      () => {},
    );
    await run.go();
    expect(n).toBe(1);
    expect(run.result()).toBeNull();
  });
});
