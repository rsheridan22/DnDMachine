// The three kinds of map: a battle map, a town and a continent. What each has on offer, and how its distances read.
// No page code.
import type { GameMap } from '@dnd/core';
import type { Kind as Item } from './model.ts';
import type { ToolId } from './tools.ts';

export type MapKind = 'battle' | 'town' | 'continent';
export const kindOf = (map: Pick<GameMap, 'kind'>): MapKind => map.kind ?? 'battle';
export const MILE = 5280;

interface About {
  name: string;
  /** One line for choosing. */
  text: string;
  grounds: { group: string; list: Item[] }[];
  props: (Item & { turns?: boolean })[];
  /** What a new map is covered with. */
  ground: string;
  prop: string;
  tools: Set<ToolId>;
  size: [number, number];
  /** Feet for each square. */
  feet: number;
}
const SHARED: ToolId[] = ['select', 'pan', 'brush', 'box', 'fill', 'object', 'label', 'token'];

export const ROOFS: Item[] = [
  { key: 'roof-tile', name: 'Red tiles' },
  { key: 'roof-slate', name: 'Slate' },
  { key: 'roof-thatch', name: 'Thatch' },
  { key: 'roof-wood', name: 'Shingles' },
];
export const isRoof = (ground: string): boolean => ground.startsWith('roof-');

/** Nobody looks or walks through it. */
export const solid = (ground: string): boolean => ground === 'rock' || isRoof(ground);

export const TOWN_AND_LAND: Record<Exclude<MapKind, 'battle'>, About> = {
  town: {
    name: 'Town map',
    text: 'Streets, buildings, walls and gates, from a hamlet to a city.',
    grounds: [
      {
        group: 'Streets and land',
        list: [
          { key: 'cobble', name: 'Cobbles' },
          { key: 'dirt', name: 'Dirt road' },
          { key: 'grass', name: 'Grass' },
          { key: 'field', name: 'Field' },
          { key: 'sand', name: 'Sand' },
          { key: 'snow', name: 'Snow' },
          { key: 'mud', name: 'Mud' },
          { key: 'rock', name: 'Cliff' },
        ],
      },
      {
        group: 'Water',
        list: [
          { key: 'water', name: 'Shallow water' },
          { key: 'deep', name: 'Deep water' },
          { key: 'wood', name: 'Bridge or dock' },
        ],
      },
      { group: 'Roofs', list: ROOFS },
    ],
    props: [
      { key: 'well', name: 'Well' },
      { key: 'stall', name: 'Market stall', turns: true },
      { key: 'fountain', name: 'Fountain' },
      { key: 'statue', name: 'Statue' },
      { key: 'keep', name: 'Tower' },
      { key: 'tree', name: 'Tree' },
      { key: 'bush', name: 'Bush' },
      { key: 'cart', name: 'Cart', turns: true },
      { key: 'boat', name: 'Boat', turns: true },
      { key: 'tent', name: 'Tent', turns: true },
      { key: 'grave', name: 'Grave', turns: true },
      { key: 'fire', name: 'Fire' },
      { key: 'crate', name: 'Crate' },
      { key: 'barrel', name: 'Barrel' },
      { key: 'boulder', name: 'Boulder' },
    ],
    ground: 'grass',
    prop: 'well',
    tools: new Set([...SHARED, 'wall', 'door', 'erase', 'fog', 'measure']),
    size: [80, 60],
    feet: 10,
  },
  continent: {
    name: 'Continent map',
    text: 'Coasts, mountains, rivers, roads and cities, measured in miles.',
    grounds: [
      {
        group: 'Land',
        list: [
          { key: 'plains', name: 'Plains' },
          { key: 'forest', name: 'Forest' },
          { key: 'hills', name: 'Hills' },
          { key: 'mountains', name: 'Mountains' },
          { key: 'desert', name: 'Desert' },
          { key: 'swamp', name: 'Swamp' },
          { key: 'tundra', name: 'Tundra' },
          { key: 'waste', name: 'Wasteland' },
        ],
      },
      {
        group: 'Water',
        list: [
          { key: 'sea', name: 'Open sea' },
          { key: 'coast', name: 'Lake or coast' },
        ],
      },
    ],
    props: [
      { key: 'city', name: 'City' },
      { key: 'town', name: 'Town' },
      { key: 'village', name: 'Village' },
      { key: 'castle', name: 'Castle' },
      { key: 'port', name: 'Port' },
      { key: 'watch', name: 'Tower' },
      { key: 'shrine', name: 'Temple' },
      { key: 'ruin', name: 'Ruins' },
      { key: 'cave', name: 'Cave' },
      { key: 'lair', name: 'Lair' },
      { key: 'camp', name: 'Camp' },
    ],
    ground: 'sea',
    prop: 'city',
    tools: new Set([...SHARED, 'path', 'erase', 'fog', 'measure']),
    size: [60, 40],
    feet: 12 * MILE,
  },
};
export const aboutOf = (kind: MapKind): About | null => (kind === 'battle' ? null : TOWN_AND_LAND[kind]);

const round = (n: number) => (n < 10 ? Math.round(n * 10) / 10 : Math.round(n)).toLocaleString('en-US');
/** How long a walk takes at a normal pace: 300 feet a minute, 3 miles an hour, 24 miles a day. */
export function walkTime(feet: number): string {
  const miles = feet / MILE;
  if (miles >= 24) {
    const days = Math.round((miles / 24) * 2) / 2;
    return `${days % 1 ? `${days === 0.5 ? '' : Math.floor(days)}½` : days} ${days <= 1 ? 'day' : 'days'} on foot`;
  }
  if (miles >= 3) return `${round(miles / 3)} hours on foot`;
  const minutes = Math.max(1, Math.round(feet / 300));
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} on foot`;
}
export const lengthText = (feet: number): string =>
  feet >= MILE ? `${round(feet / MILE)} ${feet === MILE ? 'mile' : 'miles'}` : `${round(feet)} ft.`;
/** Away from battle a line is as long as it looks: diagonals cost more than straight ones. */
export const farText = (feet: number): string => `${lengthText(feet)}, ${walkTime(feet)}`;

/** For a list of maps. */
export const sizeLine = (m: GameMap): string =>
  `${m.kind ? `${m.kind === 'town' ? 'Town' : 'Continent'}, ` : ''}${m.width} × ${m.height} squares`;
