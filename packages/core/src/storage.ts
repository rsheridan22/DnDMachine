// The one place that saves things. Tools use Library and never touch browser storage themselves.
import { readCharacter, isCharacter } from './character.ts';
import { readItem } from './item.ts';
import { readEncounter, readFight, readMap } from './play.ts';
import type { Character, Encounter, Fight, GameMap, Item } from './types.ts';

export interface Kinds {
  characters: Character;
  items: Item;
  encounters: Encounter;
  maps: GameMap;
  fights: Fight;
}
export type Kind = keyof Kinds;
export const KINDS: Kind[] = ['characters', 'items', 'encounters', 'maps', 'fights'];
type Row = { id: string } & Record<string, unknown>;

/** Where records live. The browser uses IndexedDB; tests use memory. A server could be added here later. */
export interface Backend {
  all(kind: Kind): Promise<Row[]>;
  put(kind: Kind, row: Row): Promise<void>;
  remove(kind: Kind, id: string): Promise<void>;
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
      const q = indexedDB.open(name, 2);
      q.onupgradeneeded = () => {
        for (const k of KINDS)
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
  const run = async <T>(kind: Kind, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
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
  encounters: (x) => (x && typeof x === 'object' ? readEncounter(x) : null),
  maps: (x) => (x && typeof x === 'object' ? readMap(x) : null),
  fights: (x) => readFight(x),
};

export interface LibraryFile {
  format: 'dndmachine';
  v: 1;
  characters?: unknown[];
  items?: unknown[];
  encounters?: unknown[];
  maps?: unknown[];
  fights?: unknown[];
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
      encounters: [],
      maps: [],
      fights: [],
    };
    let skipped = 0;
    /** Maps that got a new id. Encounters and fights point to them, so those come after. */
    const moved = new Map<string, string>();
    for (const kind of ['characters', 'items', 'maps', 'encounters', 'fights'] as const) {
      const used = new Set((await this.backend.all(kind)).map((x) => x.id));
      for (const raw of Array.isArray(file[kind]) ? file[kind] : []) {
        const record = readers[kind](raw);
        if (!record) {
          skipped++;
          continue;
        }
        const { id } = record;
        const placed = record as { mapId?: string };
        if (placed.mapId) placed.mapId = moved.get(placed.mapId) ?? placed.mapId;
        while (used.has(record.id))
          record.id =
            kind === 'items' ? `${record.id}-2` : Math.random().toString(36).slice(2, 12).padEnd(10, '0');
        if (kind === 'maps' && record.id !== id) moved.set(id, record.id);
        used.add(record.id);
        await this.save(kind, record as never);
        (added[kind] as unknown[]).push(record);
      }
    }
    if (!KINDS.some((k) => added[k].length)) throw new Error('Nothing in that file could be read.');
    return { added, skipped };
  }
}
