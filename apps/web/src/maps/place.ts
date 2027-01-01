// Putting an encounter's party and monsters on a map. No page code.
import { newId, type Character, type Encounter, type GameMap, type MapToken, type Monster } from '@dnd/core';
import { characterSize } from './creature.ts';
import { groundOf, readSquare, sizeInSquares } from './model.ts';
import { edgesOf, steps, type Edges } from './walls.ts';

const NO_STANDING = new Set(['', 'rock', 'pit', 'deep', 'lava']);
/** Squares a creature can start on. On a map with no ground painted, that is every square. */
export function openSquares(map: GameMap): boolean[] {
  const open = map.terrain.map((t) => !NO_STANDING.has(groundOf(t)));
  return open.includes(true) ? open : map.terrain.map((t) => groundOf(t) === '');
}

/** How many steps each square is from a start, walking through doors but not walls. -1 when it can't be reached. */
export function walk(map: GameMap, open: boolean[], edges: Edges, from: number): Int32Array {
  const far = new Int32Array(open.length).fill(-1);
  far[from] = 0;
  let edge = [from];
  while (edge.length) {
    const next: number[] = [];
    for (const i of edge)
      for (const n of steps(edges, map.width, map.height, i, true))
        if (open[n] && far[n] === -1) {
          far[n] = far[i]! + 1;
          next.push(n);
        }
    edge = next;
  }
  return far;
}

/** Everything reachable from a square, nearest first; squares that can't be reached come last. */
const nearest = (map: GameMap, open: boolean[], edges: Edges, from: number): number[] => {
  const far = walk(map, open, edges, from);
  const rank = (i: number) => (far[i] === -1 ? 1e6 + i : far[i]!);
  return open.flatMap((o, i) => (o ? [i] : [])).sort((a, b) => rank(a) - rank(b));
};

type Unplaced = Omit<MapToken, 'x' | 'y'>;
const MOST_TOKENS = 500; // what a saved map can hold

/** Add tokens as near to a square as they fit: on open ground, not on each other and not across a wall. */
export function fitTokens(
  map: GameMap,
  list: Unplaced[],
  near: number,
  first: (i: number) => boolean = () => true,
): { map: GameMap; noRoom: number } {
  const open = openSquares(map);
  const edges = edgesOf(map);
  const all = nearest(map, open, edges, near);
  const order = [...all.filter(first), ...all.filter((i) => !first(i))];
  const taken = new Set<number>();
  const cells = (size: number, x0: number, y0: number) => {
    const n = Math.ceil(size);
    const out: number[] = [];
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) out.push(y * map.width + x);
    return out;
  };
  const fits = (size: number, i: number) => {
    const n = Math.ceil(size);
    const x0 = i % map.width;
    const y0 = (i - x0) / map.width;
    if (x0 + n > map.width || y0 + n > map.height) return false;
    if (cells(size, x0, y0).some((c) => !open[c] || taken.has(c))) return false;
    for (let y = y0; y < y0 + n; y++)
      for (let x = x0; x < x0 + n; x++)
        if ((x > x0 && edges.left(x, y)) || (y > y0 && edges.above(x, y))) return false;
    return true;
  };
  const tokens = [...map.tokens];
  for (const t of tokens) for (const c of cells(t.size, Math.floor(t.x), Math.floor(t.y))) taken.add(c);
  let noRoom = 0;
  for (const t of list) {
    const i = tokens.length < MOST_TOKENS ? order.find((o) => fits(t.size, o)) : undefined;
    if (i === undefined) {
      noRoom++;
      continue;
    }
    const x = i % map.width;
    const y = (i - x) / map.width;
    for (const c of cells(t.size, x, y)) taken.add(c);
    tokens.push({ ...t, x, y });
  }
  return { map: { ...map, tokens }, noRoom };
}

/** A character's token, before it has a place. */
export const characterToken = (c: Pick<Character, 'id' | 'name'>, size: string, feet: number): Unplaced => ({
  id: newId('tok'),
  size: sizeInSquares(size, feet),
  label: (c.name || 'Unnamed').slice(0, 80),
  ref: { type: 'character', id: c.id },
});

/** An encounter's monsters as tokens, before they have a place. */
function monstersOf(
  map: GameMap,
  encounter: Encounter,
  findMonster: (id: string) => Monster | undefined,
): { foes: Unplaced[]; missing: number } {
  let missing = 0;
  const foes: Unplaced[] = [];
  const names = new Map<string, number>();
  const total = new Map<string, number>();
  const known = encounter.monsters.flatMap((m) => {
    const monster = m.monster ?? findMonster(m.id);
    if (!monster) missing += m.count;
    return monster ? [{ m, monster, name: m.changes?.name ?? monster.name }] : [];
  });
  for (const { m, name } of known) total.set(name, (total.get(name) ?? 0) + m.count);
  for (const { m, monster, name } of known)
    for (let i = 0; i < m.count; i++) {
      const n = (names.get(name) ?? 0) + 1;
      names.set(name, n);
      const late = m.round && m.round > 1 ? ` (round ${m.round})` : '';
      foes.push({
        id: newId('tok'),
        size: sizeInSquares(monster.size, map.feetPerSquare),
        label: `${name.slice(0, 55)}${total.get(name)! > 1 ? ` ${n}` : ''}${late}`,
        ref: { type: 'monster', id: m.id },
      });
    }
  return { foes, missing };
}

/** Put only the monsters on the map, around a spot. The characters stay, and in a fight so do the monsters in it. */
export function bringIn(
  map: GameMap,
  encounter: Encounter,
  findMonster: (id: string) => Monster | undefined,
  spot: { x: number; y: number },
  fighting = false,
): { map: GameMap; placed: number; missing: number; noRoom: number } {
  const { foes, missing } = monstersOf(map, encounter, findMonster);
  const bare = { ...map, tokens: map.tokens.filter((t) => fighting || t.ref?.type !== 'monster') };
  const at = (n: number, end: number) => Math.min(end - 1, Math.max(0, Math.floor(n)));
  const r = fitTokens(bare, foes, at(spot.y, map.height) * map.width + at(spot.x, map.width));
  return { ...r, placed: foes.length - r.noRoom, missing };
}

export function placeEncounter(
  map: GameMap,
  encounter: Encounter,
  characters: Character[],
  findMonster: (id: string) => Monster | undefined,
): { map: GameMap; placed: number; missing: number; noRoom: number } {
  let missing = 0;
  const party: Unplaced[] = [];
  for (const id of encounter.party) {
    // A stand-in from the encounter page: a class and level without a sheet.
    const standIn = /^standin:([a-z]+)\d*:(\d+)/.exec(id);
    if (standIn) {
      const name = standIn[1] === 'any' ? 'Character' : standIn[1]![0]!.toUpperCase() + standIn[1]!.slice(1);
      const same = party.filter((t) => t.label.startsWith(name)).length;
      party.push({
        id: newId('tok'),
        size: sizeInSquares('Medium', map.feetPerSquare),
        label: same ? `${name} ${same + 1}` : name,
        ref: { type: 'character', id },
      });
      continue;
    }
    const c = characters.find((x) => x.id === id);
    if (!c) missing++;
    else {
      // A torch stays in hand.
      const light = map.tokens.find((t) => t.ref?.type === 'character' && t.ref.id === id)?.light;
      party.push({ ...characterToken(c, characterSize(c), map.feetPerSquare), ...(light ? { light } : {}) });
    }
  }
  const { foes, missing: unknown } = monstersOf(map, encounter, findMonster);
  missing += unknown;

  // Markers stay. Characters and monsters are replaced, so placing twice gives no doubles. An encounter that names no
  // party leaves the characters where they are.
  const stays = encounter.party.length ? undefined : map.tokens.find((t) => t.ref?.type === 'character');
  const bare = {
    ...map,
    tokens: map.tokens.filter((t) => !t.ref || (stays && t.ref.type === 'character')),
  };
  const open = openSquares(map);
  const edges = edgesOf(map);
  // The party starts at stairs up if there are any, otherwise at the left of the largest open part.
  let start = stays
    ? Math.floor(stays.y) * map.width + Math.floor(stays.x)
    : map.terrain.findIndex((t, i) => open[i] && readSquare(t).prop === 'stairs-up');
  if (start < 0) {
    const seen = new Uint8Array(open.length);
    let most = 0;
    for (let i = 0; i < open.length; i++) {
      if (!open[i] || seen[i]) continue;
      const part = [...walk(map, open, edges, i).entries()].filter(([, d]) => d >= 0).map(([c]) => c);
      for (const c of part) seen[c] = 1;
      if (part.length <= most) continue;
      most = part.length;
      const left = Math.min(...part.map((c) => c % map.width));
      const column = part.filter((c) => c % map.width === left);
      start = column[column.length >> 1]!;
    }
  }
  if (start < 0) return { map: bare, placed: 0, missing, noRoom: party.length + foes.length };
  const first = fitTokens(bare, party, start);

  // Monsters start about 60 feet away on foot, where there is the most space around them.
  const far = walk(map, open, edges, start);
  const furthest = far.reduce((a, b) => Math.max(a, b), 0);
  const want = Math.min(furthest, Math.max(3, Math.round(60 / map.feetPerSquare)));
  let best = start;
  let score = -Infinity;
  for (const [i, d] of far.entries()) {
    if (d < 0) continue;
    let space = 0;
    const x = i % map.width;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++)
        if (x + dx >= 0 && x + dx < map.width && open[i + dy * map.width + dx]) space++;
    const s = space - Math.abs(d - want) * 1.5;
    if (s > score) [best, score] = [i, s];
  }
  const near = Math.min(4, want - 1);
  const second = fitTokens(first.map, foes, best, (i) => far[i] === -1 || far[i]! > near);
  return {
    map: second.map,
    placed: second.map.tokens.length - bare.tokens.length,
    missing,
    noRoom: first.noRoom + second.noRoom,
  };
}
