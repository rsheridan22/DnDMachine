// The tools: their names, shortcuts, pictures and one-line instructions.
import { aboutOf, type MapKind } from './kinds.ts';

export type ToolId =
  | 'select'
  | 'pan'
  | 'brush'
  | 'box'
  | 'fill'
  | 'room'
  | 'wall'
  | 'door'
  | 'window'
  | 'object'
  | 'path'
  | 'label'
  | 'token'
  | 'erase'
  | 'fog'
  | 'measure'
  | 'area';
export interface Tool {
  id: ToolId;
  name: string;
  key: string;
  icon: string;
  help: string;
  /** Works in the players' view too, because it changes nothing. */
  safe?: boolean;
  /** Pressed, moved and released, rather than one press. */
  drags?: boolean;
  /** Where the keyboard's cursor stands: the middle of a square, a corner, or anywhere halfway. */
  at?: 'corner' | 'half';
}
export const TOOLS: Tool[] = [
  {
    id: 'select',
    name: 'Select',
    key: 'V',
    drags: true,
    icon: '<path d="M6 3l12 9-6 1 4 7-3 1-3-7-4 4z" fill="currentColor"/>',
    help: 'Press a token, label, door or object to change it. Drag to move it. Drag the ground to move the view.',
  },
  {
    id: 'pan',
    name: 'Move',
    key: 'H',
    safe: true,
    icon: '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
    help: 'Drag to move the view. Two fingers or the mouse wheel zoom. Holding Space does the same with any tool.',
  },
  {
    id: 'brush',
    name: 'Brush',
    key: 'B',
    drags: true,
    icon: '<path d="M20 4L10 13l2 2 9-10zM9 14c-3 0-3 4-6 5 3 2 8 2 8-3z" fill="currentColor"/>',
    help: 'Drag to paint the ground. The keys [ and ] change the size.',
  },
  {
    id: 'box',
    name: 'Rectangle',
    key: 'R',
    drags: true,
    icon: '<path d="M4 6h16v12H4z" fill="currentColor" fill-opacity=".35"/>',
    help: 'Drag from corner to corner to paint a rectangle.',
  },
  {
    id: 'fill',
    name: 'Fill',
    key: 'F',
    icon: '<path d="M5 12l7-7 7 7-7 7zM12 5L9 2M20 15c2 3 1 5 0 5s-2-2 0-5z" fill="currentColor" fill-opacity=".35"/>',
    help: 'Press to paint everything of the same kind, up to walls, railings, windows and doors.',
  },
  {
    id: 'room',
    name: 'Room',
    key: 'O',
    drags: true,
    icon: '<path d="M4 5h16v14H4z" stroke-width="3"/><path d="M8 9h8v6H8z" fill="currentColor" fill-opacity=".35" stroke="none"/>',
    help: 'Drag to lay a floor with walls around it. Walls inside are removed, so rooms can be joined.',
  },
  {
    id: 'wall',
    name: 'Wall',
    key: 'W',
    drags: true,
    at: 'corner',
    icon: '<path d="M4 7h16M4 12h16M4 17h16M9 7v5M15 12v5M9 17v3M15 4v3"/>',
    help: 'Drag along the lines of the grid.',
  },
  {
    id: 'door',
    name: 'Door',
    key: 'D',
    at: 'half',
    icon: '<path d="M6 21V3h12v18M3 21h18" /><circle cx="14.500" cy="12" r="1.200" fill="currentColor"/>',
    help: 'Press the side of a square to put a door there.',
  },
  {
    id: 'window',
    name: 'Window',
    key: 'K',
    at: 'half',
    icon: '<path d="M5 4h14v16H5zM12 4v16M5 12h14"/>',
    help: 'Press the side of a square to put a window there.',
  },
  {
    id: 'object',
    name: 'Object',
    key: 'P',
    icon: '<path d="M4 9h16v10H4zM4 9l3-4h10l3 4M4 13h16M11 12h2v3h-2z"/>',
    help: 'Press a square to put the object there. X turns it.',
  },
  {
    id: 'path',
    name: 'River, road',
    key: 'I',
    drags: true,
    icon: '<path d="M5 3c0 5 8 5 8 9s-7 4-7 9M12 3c0 4 7 5 7 9s-6 5-6 9"/>',
    help: 'Drag to draw a river, a road or a border.',
  },
  {
    id: 'label',
    name: 'Label',
    key: 'L',
    icon: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    help: 'Press where the label should go, then type its text.',
  },
  {
    id: 'token',
    name: 'Token',
    key: 'T',
    icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9.500" r="2.800" fill="currentColor"/><path d="M6.500 18c1-4 10-4 11 0" fill="currentColor"/>',
    help: 'Choose who under Characters, then press a square.',
  },
  {
    id: 'erase',
    name: 'Erase',
    key: 'E',
    drags: true,
    at: 'half',
    icon: '<path d="M13 5l7 7-7 7H8l-4-4zM9 9l7 7M4 21h16"/>',
    help: 'Press or drag. What you press first (token, label, door, window, wall, object or ground) is what gets erased. A door or window becomes wall.',
  },
  {
    id: 'fog',
    name: 'Fog',
    key: 'G',
    drags: true,
    icon: '<path d="M7 17a4 4 0 01-.5-8 5.500 5.500 0 0110.700-1A4.500 4.500 0 0117 17z" fill="currentColor" fill-opacity=".35"/><path d="M5 21h14"/>',
    help: 'Press a room to uncover it for the party, or drag a rectangle.',
  },
  {
    id: 'measure',
    name: 'Measure',
    key: 'M',
    safe: true,
    drags: true,
    icon: '<path d="M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2"/>',
    help: 'Drag from one square to another. A diagonal square counts the same as a straight one.',
  },
  {
    id: 'area',
    name: 'Area',
    key: 'A',
    safe: true,
    drags: true,
    at: 'corner',
    icon: '<path d="M4 12L19 4v16z" fill="currentColor" fill-opacity=".35"/>',
    help: 'Drag from where the area starts. It is not saved with the map.',
  },
];
/** What is different away from battle. */
const OTHER: Partial<Record<Exclude<MapKind, 'battle'>, Partial<Record<ToolId, string>>>> = {
  town: {
    box: 'Drag from corner to corner. With a roof, this puts down a building.',
    wall: 'Drag along the lines of the grid for the wall around the town.',
    door: 'Press a wall to put a gate there.',
  },
  continent: {
    object: 'Press a square to put a city, a castle or a ruin there.',
  },
};
const BOTH: Partial<Record<ToolId, string>> = {
  label: 'Press where the name should go, then type it. A label can open another map.',
  fog: 'Drag over the map to uncover it for the party.',
  measure: 'Drag from one place to another to see how far it is and how long the walk takes.',
};
export const helpOf = (t: Tool, kind: MapKind): string =>
  (kind !== 'battle' && (BOTH[t.id] ?? OTHER[kind]?.[t.id])) || t.help;
export const toolsFor = (kind: MapKind): Tool[] => {
  const tools = aboutOf(kind)?.tools;
  return TOOLS.filter((t) => (tools ? tools.has(t.id) : t.id !== 'path'));
};
export const toolOf = (id: ToolId): Tool => TOOLS.find((t) => t.id === id)!;
export const icon = (inner: string): string =>
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${inner}</svg>`;
