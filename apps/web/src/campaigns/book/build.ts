// The answers about a book, checked and put together as a campaign with its encounters, maps and items. No page code.
import {
  newId,
  readCampaign,
  readEncounter,
  readItem,
  readMonster,
  type Campaign,
  type Encounter,
  type GameMap,
  type Item,
  type Monster,
  type Npc,
  type Scene,
} from '@dnd/core';
import type { Outline } from './ask.ts';
import type { Drawn } from './draw-map.ts';
import { passage, plain, type Part } from './text.ts';

type Loose = Record<string, unknown>;
const obj = (x: unknown): Loose => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Loose) : {});
const list = (x: unknown, most = 300): unknown[] => (Array.isArray(x) ? x.slice(0, most) : []);
const words = (x: unknown, most = 20000): string =>
  typeof x === 'string' || typeof x === 'number' ? String(x).trim().slice(0, most) : '';
const same = (s: string) =>
  s
    .toLowerCase()
    .replace(/^(the|a|an) /, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export interface Answers {
  outline: Outline;
  parts: { part: Part; answer: unknown }[];
  blocks: unknown[];
  maps: Drawn[];
}
export interface Free {
  monsters: Monster[];
  items: Item[];
}
export interface Made {
  campaign: Campaign;
  encounters: Encounter[];
  maps: GameMap[];
  items: Item[];
  /** What the DM should look at, because something could not be matched. */
  checks: string[];
}

const byName = <T extends { name: string }>(all: T[], name: unknown): T | undefined => {
  const n = same(words(name));
  return (
    (n && (all.find((x) => same(x.name) === n) ?? all.find((x) => same(x.name) === n.replace(/s$/, '')))) ||
    undefined
  );
};
/** The digits of a number on the map: 12A belongs to 12. */
const keyOf = (s: string) => s.trim().toLowerCase();
const wholeKey = (s: string) => /^(\d+)[a-z]$/.exec(keyOf(s))?.[1] ?? keyOf(s);

/** `into` is a campaign that gets more chapters. Its own things stay as they are. */
export function build(a: Answers, free: Free, into?: Campaign): Made {
  const checks: string[] = [];
  const own = a.blocks
    .flatMap((b) => list(obj(b).monsters, 60))
    .filter((m) => words(obj(m).name) && Number(obj(m).hp) > 0)
    .map((m) => readMonster({ ...obj(m), id: undefined }));

  // ---- people: one answer for each part, so someone in three parts is put together from three
  const npcs: Npc[] = structuredClone(into?.npcs ?? []);
  const personOf = (name: unknown): Npc | undefined => {
    const n = same(words(name));
    if (!n) return;
    const exact = npcs.find((p) => same(p.name) === n);
    if (exact) return exact;
    // "Rose" is "Rose Miller" when there is only one.
    const near = npcs.filter(
      (p) => ` ${same(p.name)} `.includes(` ${n} `) || ` ${n} `.includes(` ${same(p.name)} `),
    );
    return near.length === 1 ? near[0] : undefined;
  };
  const more = (old: string, next: string) =>
    !next || old.includes(next) ? old : old ? `${old}\n\n${next}` : next;
  for (const { answer } of a.parts)
    for (const raw of list(obj(answer).people)) {
      const p = obj(raw);
      const name = words(p.name, 120);
      if (!name) continue;
      let npc = personOf(name);
      if (!npc) npcs.push((npc = { id: newId('npc'), name, role: '', look: '', facts: [], notes: '' }));
      npc.role ||= words(p.role, 300);
      npc.look = more(npc.look, words(p.look, 2000));
      npc.notes = more(npc.notes, words(p.notes, 5000));
      for (const f of list(p.knows, 40)) {
        const text = words(f, 1000);
        if (text && !npc.facts.some((o) => same(o.text) === same(text)))
          npc.facts.push({ id: newId('fact'), text });
      }
      const stats = byName(free.monsters, p.name) ?? byName(free.monsters, p.like);
      if (stats && !npc.monsterId) npc.monsterId = stats.id;
    }

  // ---- scenes, in the order of the book
  const scenes: Scene[] = [];
  const encounters: Encounter[] = [];
  const standIns = new Map<string, string>();
  const unknown = new Set<string>();
  for (const { part, answer } of a.parts) {
    const text = plain(part.text);
    for (const raw of list(obj(answer).scenes)) {
      const s = obj(raw);
      const title = words(s.title, 300);
      const key = words(s.key, 12);
      if (!title && !key) continue;
      const read = list(s.read, 20).flatMap((r) => {
        const [first, last] = Array.isArray(r) ? r : [];
        const found = passage(text, words(first), words(last));
        if (!found)
          checks.push(
            `“${title || key}”: text to read aloud was not found in the PDF. Look for “${words(first, 80)}…”.`,
          );
        return found ?? [];
      });
      const people = [...new Set(list(s.people, 60).flatMap((n) => personOf(n)?.id ?? []))];
      let notes = words(s.notes);
      const fight: unknown[] = [];
      const remarks: string[] = [];
      for (const rawMonster of list(s.monsters, 30)) {
        const m = obj(rawMonster);
        const name = words(m.name, 120);
        if (!name) continue;
        const book = byName(own, name);
        const exact =
          byName(free.monsters, name) ?? (m.same === false ? undefined : byName(free.monsters, m.like));
        const near = exact ?? (book ? undefined : byName(free.monsters, m.like));
        const count = Math.max(1, Math.min(40, Math.trunc(Number(m.count)) || 1));
        const note = words(m.note, 500);
        if (note) remarks.push(`- **${name}:** ${note}`);
        // The free rules have more detail than a stat block that was read from a page.
        const use = exact ?? book ?? near;
        if (!use) {
          unknown.add(name);
          notes += `\n\n**Also here:** ${count} × ${name}, not in the free rules.`;
          continue;
        }
        if (use === near && !exact) {
          standIns.set(name, near.name);
          remarks.push(`- **${name}** is not in the free rules. ${near.name} stands in for it.`);
        }
        const hp = Math.trunc(Number(m.hp));
        const changes = {
          ...(same(name).replace(/s$/, '') !== same(use.name) && count === 1 ? { name } : {}),
          ...(hp > 0 && hp !== use.hp ? { hp } : {}),
        };
        fight.push({
          id: use.id,
          count,
          ...(use === book ? { monster: use } : {}),
          ...(Object.keys(changes).length ? { changes } : {}),
        });
      }
      let encounterId: string | undefined;
      if (fight.length) {
        const e = readEncounter({
          id: newId('enc'),
          name: `${key ? `${key}: ` : ''}${title || 'Fight'}`,
          party: [],
          monsters: fight,
          notes: remarks.join('\n'),
        });
        encounters.push(e);
        encounterId = e.id;
      }
      const chapter = words(s.chapter, 120);
      // An area that starts in one part and ends in the next comes twice.
      const old = key
        ? scenes.find((o) => o.key && keyOf(o.key) === keyOf(key) && o.part === (chapter || undefined))
        : undefined;
      if (old) {
        old.notes = more(old.notes, notes);
        if (read.length) old.read = more(old.read ?? '', read.join('\n\n'));
        old.npcs = [...new Set([...(old.npcs ?? []), ...people])];
        old.encounterId ??= encounterId;
        continue;
      }
      scenes.push({
        id: newId('scene'),
        title,
        notes,
        ...(key ? { key } : {}),
        ...(chapter ? { part: chapter } : {}),
        ...(read.length ? { read: read.join('\n\n') } : {}),
        ...(people.length ? { npcs: people } : {}),
        ...(encounterId ? { encounterId } : {}),
      });
    }
  }
  if (standIns.size)
    checks.push(
      `Not in the free rules, so another monster stands in: ${[...standIns].map(([a, b]) => `${a} (${b})`).join(', ')}.`,
    );
  if (unknown.size) checks.push(`No stat block for: ${[...unknown].join(', ')}. Their scenes say so.`);

  // ---- maps: a scene belongs to the map with its number. When two have it, the one with more of the same chapter.
  const has = (d: Drawn, s: Scene) =>
    !!s.key && d.keys.some((k) => keyOf(k) === keyOf(s.key!) || wholeKey(k) === keyOf(s.key!));
  for (const s of scenes) {
    const on = a.maps.filter((d) => has(d, s));
    const near = (d: Drawn) => scenes.filter((o) => o.part === s.part && has(d, o)).length;
    const best = on.reduce<Drawn | null>((p, q) => (!p || near(q) > near(p) ? q : p), null);
    if (best) s.mapId = best.map.id;
  }
  for (const e of encounters) {
    const at = scenes.find((s) => s.encounterId === e.id)?.mapId;
    if (at) e.mapId = at;
  }
  for (const d of a.maps) {
    const lost = d.keys.filter(
      (k) => /^\d/.test(k) && !scenes.some((s) => s.key && [keyOf(k), wholeKey(k)].includes(keyOf(s.key))),
    );
    if (lost.length) checks.push(`${d.map.name}: no scene for ${lost.join(', ')}.`);
    if (d.shut.length) checks.push(`${d.map.name}: no door was seen for ${d.shut.join(', ')}.`);
  }

  // ---- items
  const ids = new Set(into?.items ?? []);
  const items: Item[] = [];
  for (const { answer } of a.parts)
    for (const raw of list(obj(answer).items, 60)) {
      const x = obj(raw);
      const known = byName(free.items, x.name) ?? byName(items, x.name);
      const item = known ?? (words(x.name) ? readItem({ ...x, id: undefined, effects: [] }) : null);
      if (!item) continue;
      if (!known) items.push(item);
      ids.add(item.id);
    }

  const about = words(a.outline.about);
  const title = words(a.outline.title, 120) || 'Adventure from a PDF';
  const maps = a.maps.map((d) => d.map);
  const campaign = readCampaign({
    ...(into ?? { id: newId('camp'), name: title, characters: [], sessions: [], notes: '' }),
    npcs,
    scenes: [...(into?.scenes ?? []), ...scenes],
    encounters: [...(into?.encounters ?? []), ...encounters.map((e) => e.id)],
    maps: [...(into?.maps ?? []), ...maps.map((m) => m.id)],
    items: [...ids],
    notes: into ? more(into.notes, about ? `## ${title}\n${about}` : '') : about,
  });
  return { campaign, encounters, maps, items, checks };
}
