// What the DM's map sends to the party screen. It holds only what players may see, because the party screen shows all
// that it gets. The map itself is sent apart from the rest, so that moving a token sends little.
import type { GameMap, MapToken } from '@dnd/core';

/** A creature in the turn order. */
export interface Seen {
  id: string;
  name: string;
  side: 'party' | 'foes';
  initiative: number | null;
  /** Hit points for the party, "Bloodied" and the like for monsters, and conditions. */
  lines: string[];
  dead: boolean;
}
export interface Mark {
  dead?: boolean;
  /** The round in which it arrives. */
  soon?: number;
  /** Hit points left, from 0 to 1. */
  part?: number;
  hidden?: boolean;
}
export type Rect = { x: number; y: number; w: number; h: number };
export interface SentMap {
  id: 'map';
  /** Changes with every change of the map. */
  key: string;
  map: GameMap;
}
export interface SentNow {
  id: 'now';
  /** The map this goes with. */
  key: string;
  /** Null when nothing is shown. */
  mapId: string | null;
  /** The curtain is down, with these words on it. */
  dark: boolean;
  words: string;
  monsters: boolean;
  grid: boolean;
  /** The part to show: all of it when null, or as much as the party has discovered. */
  area: Rect | 'seen' | null;
  /** What the party sees at this moment, written like the fog. Null when that is not kept. */
  view: string | null;
  tokens: MapToken[];
  marks: Record<string, Mark>;
  fight: { round: number; turn: string | null; order: Seen[] } | null;
}
export const nothing: SentNow = {
  id: 'now',
  key: '',
  mapId: null,
  dark: false,
  words: '',
  monsters: false,
  grid: true,
  area: null,
  view: null,
  tokens: [],
  marks: {},
  fight: null,
};
export const rowsOf = (rows: { id: string }[]) => ({
  map: rows.find((r) => r.id === 'map') as SentMap | undefined,
  now: rows.find((r) => r.id === 'now') as SentNow | undefined,
});
