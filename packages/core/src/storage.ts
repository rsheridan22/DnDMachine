// The one place that saves things. Tools use Library and never touch browser storage themselves.
import { readCharacter, isCharacter } from './character.ts';
import { readHomebrew } from './homebrew.ts';
import { readItem } from './item.ts';
import { readCampaign, readEncounter, readFight, readMap } from './play.ts';
import type { Campaign, Character, Encounter, Fight, GameMap, Homebrew, Item } from './types.ts';

export interface Kinds {
  characters: Character;
  items: Item;
  homebrew: Homebrew;
  encounters: Encounter;
  maps: GameMap;
  fights: Fight;
  campaigns: Campaign;
}
export type Kind = keyof Kinds;
export const KINDS: Kind[] = ['characters', 'items', 'homebrew', 'encounters', 'maps', 'fights', 'campaigns'];
/** What the party screen shows now. It is no part of a backup. */
export type Store = Kind | 'screen';
type Row = { id: string } & Record<string, unknown>;

/** Where records live. The browser uses IndexedDB; tests use memory. A server could be added here later. */
export interface Backend {
  all(kind: Store): Promise<Row[]>;
  put(kind: Store, row: Row): Promise<void>;
  remove(kind: Store, id: string): Promise<void>;
}

export function memoryBackend(): Backend {
  const data = new Map<string, Row>();
  return {
    all: async (kind) =>
      [...data].filter(([k]) => k.startsWith(`${kind}/`)).map(([, v]) => structuredClone(v)),
    put: async (kind, row) => void data.set(`${kind}/${row.id}`, structuredClone(row)),
    remove: async (kind, id) => void data.delete(`${kind}/${id}`),
  };
}

export function browserBackend(name = 'dndmachine'): Backend {
  let opening: Promise<IDBDatabase> | undefined;
  const open = () =>
    (opening ??= new Promise((resolve, reject) => {
      const q = indexedDB.open(name, 5);
      q.onupgradeneeded = () => {
        for (const k of [...KINDS, 'screen'])
          if (!q.result.objectStoreNames.contains(k)) q.result.createObjectStore(k, { keyPath: 'id' });
      };
      q.onsuccess = () => {
        // Let a newer version of the app in another tab change the database.
        q.result.onversionchange = () => {
          q.result.close();
          opening = undefined;
        };
        resolve(q.result);
      };
      q.onerror = () => {
        opening = undefined;
        reject(q.error);
      };
    }));
  const run = async <T>(kind: Store, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(kind, mode);
      const q = f(tx.objectStore(kind));
      // Wait for the whole transaction, so "saved" means it is on disk.
      tx.oncomplete = () => resolve(q.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
  return {
    all: (kind) => run(kind, 'readonly', (s) => s.getAll() as IDBRequest<Row[]>),
    put: async (kind, row) => void (await run(kind, 'readwrite', (s) => s.put(row))),
    remove: async (kind, id) => void (await run(kind, 'readwrite', (s) => s.delete(id))),
  };
}

/** Every reader takes anything and returns a valid record, or null when it can't be one. */
const readers: { [K in Kind]: (x: unknown) => Kinds[K] | null } = {
  characters: (x) => (isCharacter(x) ? readCharacter(x) : null),
  items: (x) => (x && typeof x === 'object' && 'name' in x ? readItem(x) : null),
  homebrew: (x) => readHomebrew(x),
  encounters: (x) => (x && typeof x === 'object' ? readEncounter(x) : null),
  maps: (x) => (x && typeof x === 'object' ? readMap(x) : null),
  fights: (x) => readFight(x),
  campaigns: (x) => (x && typeof x === 'object' ? readCampaign(x) : null),
};

export interface LibraryFile {
  format: 'dndmachine';
  v: 1;
  characters?: unknown[];
  items?: unknown[];
  homebrew?: unknown[];
  encounters?: unknown[];
  maps?: unknown[];
  fights?: unknown[];
  campaigns?: unknown[];
}

/** Point a record at the new ids of what it uses. */
function relink(kind: Kind, record: Kinds[Kind], now: (kind: Kind, id: string) => string): void {
  const r = record as Partial<Encounter & GameMap & Fight & Campaign>;
  if (r.mapId) r.mapId = now('maps', r.mapId);
  if (r.encounterId) r.encounterId = now('encounters', r.encounterId);
  if (kind === 'encounters') r.party = r.party!.map((x) => now('characters', x));
  if (kind === 'maps')
    for (const { ref } of r.tokens!) if (ref?.type === 'character') ref.id = now('characters', ref.id);
  if (kind === 'campaigns') {
    for (const k of ['characters', 'encounters', 'maps', 'items'] as const)
      r[k] = r[k]!.map((x) => now(k, x));
    for (const s of r.scenes!) {
      if (s.mapId) s.mapId = now('maps', s.mapId);
      if (s.encounterId) s.encounterId = now('encounters', s.encounterId);
    }
  }
}

export class Library {
  constructor(private backend: Backend) {}

  async list<K extends Kind>(kind: K): Promise<Kinds[K][]> {
    return (await this.backend.all(kind))
      .map((x) => readers[kind](x))
      .filter((x): x is Kinds[K] => x !== null);
  }
  async save<K extends Kind>(kind: K, record: Kinds[K]): Promise<void> {
    await this.backend.put(kind, JSON.parse(JSON.stringify(record)));
  }
  async remove(kind: Kind, id: string): Promise<void> {
    await this.backend.remove(kind, id);
  }

  /** Everything saved, for a backup file. */
  async exportAll(): Promise<LibraryFile> {
    const file: LibraryFile = { format: 'dndmachine', v: 1 };
    for (const k of KINDS) file[k] = await this.backend.all(k);
    return file;
  }

  /** One campaign with everything it uses, to share it or move it to another computer. */
  async exportCampaign(c: Campaign): Promise<LibraryFile> {
    const pick = async (kind: Kind, wanted: (x: Row) => boolean) =>
      (await this.backend.all(kind)).filter(wanted);
    const used = (key: 'encounterId' | 'mapId') => c.scenes.map((s) => s[key]);
    const encounters = await pick('encounters', (x) =>
      [...c.encounters, ...used('encounterId')].includes(x.id),
    );
    const mapIds = new Set([...c.maps, ...used('mapId'), ...encounters.map((x) => x.mapId)]);
    // And the maps that their labels open.
    const all = (await this.backend.all('maps')).map(readMap);
    for (const id of mapIds)
      for (const l of all.find((m) => m.id === id)?.labels ?? []) if (l.to) mapIds.add(l.to);
    const maps = await pick('maps', (x) => mapIds.has(x.id));
    // Characters who are only in an encounter or on a map belong to it as well.
    const people = new Set([
      ...c.characters,
      ...encounters.flatMap((x) => readEncounter(x).party),
      ...maps.flatMap((x) => readMap(x).tokens.map((t) => t.ref?.id)),
    ]);
    return {
      format: 'dndmachine',
      v: 1,
      characters: await pick('characters', (x) => people.has(x.id)),
      items: await pick('items', (x) => c.items.includes(x.id)),
      maps,
      encounters,
      fights: await pick('fights', (x) => mapIds.has(x.mapId as string)),
      campaigns: [c],
    };
  }

  /**
   * Read a file: one character, a list of characters (both from Character forge) or a backup. A record whose id is
   * already used gets a new one, so importing never overwrites. Throws when nothing in the file can be read.
   */
  async importFile(json: string): Promise<{ added: { [K in Kind]: Kinds[K][] }; skipped: number }> {
    const data: unknown = JSON.parse(json);
    const file: Partial<LibraryFile> =
      (data as LibraryFile)?.format === 'dndmachine' ? (data as LibraryFile) : { characters: [data].flat() };
    const added: { [K in Kind]: Kinds[K][] } = {
      characters: [],
      items: [],
      homebrew: [],
      encounters: [],
      maps: [],
      fights: [],
      campaigns: [],
    };
    let skipped = 0;
    /** Records that got a new id. Others point to them, so those come after. */
    const moved = new Map<string, string>();
    for (const kind of [
      'characters',
      'items',
      'homebrew',
      'maps',
      'encounters',
      'fights',
      'campaigns',
    ] as const) {
      const used = new Set((await this.backend.all(kind)).map((x) => x.id));
      for (const raw of Array.isArray(file[kind]) ? file[kind] : []) {
        const record = readers[kind](raw);
        if (!record) {
          skipped++;
          continue;
        }
        const { id } = record;
        relink(kind, record, (k, old) => moved.get(`${k}/${old}`) ?? old);
        while (used.has(record.id))
          record.id =
            kind === 'items' || kind === 'homebrew'
              ? `${record.id}-2`
              : Math.random().toString(36).slice(2, 12).padEnd(10, '0');
        if (record.id !== id) moved.set(`${kind}/${id}`, record.id);
        used.add(record.id);
        await this.save(kind, record as never);
        (added[kind] as unknown[]).push(record);
      }
    }
    // Maps can open each other, so their links wait until every map has its id.
    for (const map of added.maps) {
      const ids = map.labels.map((l) => (l.to ? moved.get(`maps/${l.to}`) : undefined));
      if (!ids.some(Boolean)) continue;
      map.labels = map.labels.map((l, i) => (ids[i] ? { ...l, to: ids[i] } : l));
      await this.save('maps', map);
    }
    if (!KINDS.some((k) => added[k].length)) throw new Error('Nothing in that file could be read.');
    return { added, skipped };
  }
}
