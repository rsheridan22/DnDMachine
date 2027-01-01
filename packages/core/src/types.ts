// The shared formats every tool reads and writes. Only the foundation or review agent changes this file.

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export const DAMAGE_TYPES = [
  'Acid',
  'Bludgeoning',
  'Cold',
  'Fire',
  'Force',
  'Lightning',
  'Necrotic',
  'Piercing',
  'Poison',
  'Psychic',
  'Radiant',
  'Slashing',
  'Thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

/** Where something comes from. SRD content is CC-BY-4.0 and needs its attribution shown. */
export type Source = 'srd' | 'homebrew';

/** Everything that can be saved has these. `v` is the format version, so old files can be upgraded. */
export interface Entity {
  id: string;
  v: number;
  name: string;
  source: Source;
}

// ---- effects -------------------------------------------------------------------------------------------

export type BonusTarget =
  | 'ac'
  | 'saves'
  | `save:${Ability}`
  | 'checks'
  | `skill:${string}`
  | 'initiative'
  | 'hp'
  | 'speed'
  | 'spellAttack'
  | 'spellDc'
  | 'pb'
  /** Attack and damage rolls of one weapon (for a weapon item) or of every weapon named in `weapons`. */
  | 'attack'
  | 'damage';

/** Something that must be true for an effect to count. */
export type When = 'unarmored' | 'no-shield' | 'unarmored-no-shield';

/** How much: a number, 1 for each level, the proficiency bonus, or an ability modifier (at least 1). */
export type Amount = number | 'level' | 'pb' | Ability;

/** One change a magic item, feat or homebrew feature makes. */
export type Effect =
  | { kind: 'bonus'; to: BonusTarget; value: Amount; when?: When; weapons?: string[] }
  /** The score becomes this number, unless it is already higher. */
  | { kind: 'scoreAtLeast'; ability: Ability; value: number }
  /** The score goes up, to a maximum. */
  | { kind: 'scoreBonus'; ability: Ability; value: number; max: number }
  | { kind: 'resist' | 'immune' | 'vulnerable'; damage: DamageType | string }
  | { kind: 'speed'; mode: 'fly' | 'swim' | 'climb' | 'burrow'; feet: number | 'walk' }
  | { kind: 'speedAtLeast'; feet: number }
  /** Sets darkvision, or extends it by `extend` if the character already has some. */
  | { kind: 'darkvision'; feet: number; extend?: number }
  | { kind: 'advantage'; on: string }
  /** Extra dice on a hit with this weapon. `when` is shown to the player, for example "against Dragons". */
  | { kind: 'extraDamage'; dice: string; damage: DamageType | 'weapon'; when?: string }
  /** Worn without armour, your AC is this number plus Dexterity. */
  | { kind: 'acBase'; value: number }
  /** Changes the weapon itself. */
  | { kind: 'weapon'; damage?: DamageType; finesse?: boolean }
  /** `in` is such as "skill:Stealth", "save:wis", "armor:medium", "weapon:all", "tool:Thieves' Tools" or "lang:Elvish". */
  | { kind: 'proficiency'; in: string; expertise?: boolean }
  | { kind: 'charges'; max: number; back: string }
  | { kind: 'spell'; spell: string; cost?: string }
  /** A rule the engine can't work out. It is shown on the sheet as text and marked as not calculated. */
  | { kind: 'text'; text: string };

// ---- items ---------------------------------------------------------------------------------------------

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Very Rare' | 'Legendary' | 'Artifact' | 'Varies';

export interface Item extends Entity {
  type:
    | 'Armor'
    | 'Shield'
    | 'Weapon'
    | 'Ring'
    | 'Rod'
    | 'Staff'
    | 'Wand'
    | 'Potion'
    | 'Scroll'
    | 'Ammunition'
    | 'Wondrous';
  rarity: Rarity;
  attunement: boolean;
  /** For weapons and armour: the ordinary items this can be. Empty when it isn't one. */
  bases: string[];
  text: string;
  effects: Effect[];
}

/** A magic item a character carries. Homebrew items travel inside the character, so a file is complete. */
export interface CarriedItem {
  id: string;
  /** Worn, held or otherwise in use. */
  worn: boolean;
  attuned: boolean;
  /** Which ordinary item it is, for items with a choice, such as Flame Tongue. */
  base?: string;
  /** The item itself, for homebrew. SRD items are looked up by `id`. */
  item?: Item;
}

// ---- spells -------------------------------------------------------------------------------------------

export interface Spell extends Entity {
  /** 0 for a cantrip. */
  level: number;
  school: string;
  /** Class ids, such as "wizard". */
  classes: string[];
  time: string;
  range: string;
  components: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  /** Dice and type at the lowest level, such as "8d6 Fire". Empty when there is none. */
  damage: string;
  save: string;
  attack: string;
  summary: string;
}

// ---- homebrew subclasses, feats and spells ------------------------------------------------------------

/** One thing a subclass or feat gives. */
export interface Feature {
  name: string;
  /** From this level: of the class for a subclass, of the character for a feat. */
  level: number;
  text: string;
  /** Where it goes in "Your turn". */
  slot?: 'act' | 'hit' | 'bonus' | 'free' | 'react';
  uses?: { n: Amount; back: 'short' | 'long' };
  /** Spends something the class already has, such as Channel Divinity. */
  cost?: { of: string; n: number };
  effects: Effect[];
}
export interface HomeSubclass extends Entity {
  type: 'subclass';
  /** Class id, such as "wizard". */
  cls: string;
  text: string;
  features: Feature[];
  /** Always prepared, from this class level. */
  spells: { level: number; spell: string }[];
  /** Casting ability, for a class that has none of its own. */
  cast?: Ability;
}
export interface HomeFeat extends Entity {
  type: 'feat';
  /** Origin, general, fighting style or epic boon. */
  category: 'o' | 'g' | 'f' | 'b';
  text: string;
  /** One of these goes up by 1, for general feats and boons. */
  abilities: Ability[];
  features: Feature[];
  /** Casting ability for the spells it gives. */
  cast?: Ability;
}
export interface HomeSpell extends Spell {
  type: 'spell';
  /** The full rules. */
  text: string;
  higher: string;
  materials: string;
}
export type Homebrew = HomeSubclass | HomeFeat | HomeSpell;

// ---- monsters ------------------------------------------------------------------------------------------

export interface Damage {
  dice: string;
  type: string;
  /** Only in this case, for example "if the attack roll had Advantage". */
  when?: string;
  /** When `when` holds, this replaces the first damage in the list. Without this it is added. */
  instead?: boolean;
}

export interface MonsterAction {
  name: string;
  text: string;
  attack?: { kind: 'melee' | 'ranged' | 'either'; bonus: number; reach?: number; range?: number };
  save?: { ability: Ability; dc: number; half: boolean };
  damage: Damage[];
  /** Multiattack: how many attacks, and which actions each of them can be. */
  multi?: { actions: string[]; count: number }[];
  /** Recharge on this number or higher on a d6. */
  recharge?: number;
  perDay?: number;
}

export interface Monster extends Entity {
  size: string;
  type: string;
  alignment: string;
  ac: number;
  hp: number;
  hitDice: string;
  speed: Partial<Record<'walk' | 'fly' | 'swim' | 'climb' | 'burrow', number>>;
  hover?: boolean;
  scores: Record<Ability, number>;
  saves: Record<Ability, number>;
  skills: Record<string, number>;
  initiative: number;
  resist: string[];
  immune: string[];
  vulnerable: string[];
  conditionImmune: string[];
  senses: string;
  passivePerception: number;
  languages: string;
  cr: number;
  xp: number;
  pb: number;
  gear: string;
  traits: MonsterAction[];
  actions: MonsterAction[];
  bonusActions: MonsterAction[];
  reactions: MonsterAction[];
  legendary: MonsterAction[];
}

// ---- encounters and maps (the tools in phase 2 build on these) --------------------------------------------

export interface Encounter extends Entity {
  /** Ids of saved characters. */
  party: string[];
  monsters: {
    id: string;
    count: number;
    /** The round they arrive in; from the start when left out. */
    round?: number;
    changes?: Partial<Pick<Monster, 'name' | 'hp' | 'ac'>>;
    monster?: Monster;
  }[];
  mapId?: string;
  notes: string;
}

export interface MapToken {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  ref?: { type: 'character' | 'monster'; id: string };
  /** Players don't see it. */
  hidden?: boolean;
  /** The whole party in one token, on a map of a town or a continent. */
  party?: boolean;
  /** How many feet its light reaches: half of that bright, the rest dim. */
  light?: number;
}

/** A square-grid map. Terrain is stored row by row, one entry for each square. */
export interface GameMap extends Entity {
  /** A battle map when left out. */
  kind?: 'town' | 'continent';
  width: number;
  height: number;
  feetPerSquare: number;
  terrain: string[];
  /**
   * `rail` makes it a railing: it stops walking, but not sight. A `door` can also be a window: shut (`window`), open or
   * broken (`window-open`) or behind shutters (`window-shut`).
   */
  walls: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    door?: 'open' | 'closed' | 'locked' | 'secret' | 'window' | 'window-open' | 'window-shut';
    rail?: true;
  }[];
  /** `big` is for the name of a region. `to` is the map that the label opens. */
  labels: { x: number; y: number; text: string; secret?: boolean; big?: boolean; to?: string }[];
  /** Rivers, roads and borders: x and y of one point after the other. */
  paths?: { kind: 'river' | 'road' | 'border'; points: number[] }[];
  tokens: MapToken[];
  /**
   * Fog of war, when it is used. `seen` has four squares in each hexadecimal digit, 1 for what the party discovered.
   * `sight` is how far characters uncover it as they move: anything in line, a number of feet, or only by hand.
   * With `dark` there is no light but what tokens carry and fires give, so darkvision counts.
   * `now` is what the party sees at this moment. It is only in the map made for players, and never saved.
   */
  fog?: { seen: string; sight: 'line' | 'hand' | number; dark?: boolean; now?: { seen: string } };
}

/** One creature in a fight. `id` is its token on the map, so that moving and renaming stay the map's business. */
export interface Fighter {
  id: string;
  /** The name when it joined, for a token that is no longer on the map. */
  name: string;
  side: 'party' | 'foes';
  /** Null until it is rolled. */
  initiative: number | null;
  /** Initiative modifier: rolls use it, and it settles ties. */
  bonus: number;
  ac: number;
  hp: number;
  /** 0 means that hit points are not kept for it. */
  max: number;
  temp: number;
  xp: number;
  /** `rounds` counts down at the end of the creature's own turn. `level` is for Exhaustion. */
  conditions: { name: string; rounds?: number; level?: number }[];
  /** The round it arrives in; from the start when left out. */
  round?: number;
  deaths?: { ok: number; bad: number };
  dead?: boolean;
  /** It has used its reaction since its last turn. */
  reacted?: boolean;
}

/** A fight being played on a map. */
export interface Fight extends Entity {
  mapId: string;
  encounterId?: string;
  /** 0 while initiative is being rolled. */
  round: number;
  /** Whose turn it is. */
  turn: string;
  /** Where that creature stood when its turn began. */
  start?: { x: number; y: number };
  dash?: boolean;
  /** Who rolls initiative with disadvantage. */
  surprised?: 'party' | 'foes';
  fighters: Fighter[];
  /** What happened, oldest first. */
  log: string[];
}

/** One part of the adventure: a place, a meeting, a fight. */
export interface Scene {
  id: string;
  title: string;
  /** What the DM needs to know. */
  notes: string;
  /** The number of the place on its map, such as 12 or 23A. */
  key?: string;
  /** The chapter or part of the adventure. Scenes next to each other with the same one are shown together. */
  part?: string;
  /** To read to the players. */
  read?: string;
  /** Who is there. */
  npcs?: string[];
  done?: boolean;
  encounterId?: string;
  mapId?: string;
}

/** Someone the party can meet. Players never get any of it. */
export interface Npc {
  id: string;
  name: string;
  /** Who they are, in one line. */
  role: string;
  /** How they look, speak and act. */
  look: string;
  /** What they know. `told` when the party has found it out. */
  facts: { id: string; text: string; told?: boolean }[];
  /** What only the DM knows about them. */
  notes: string;
  /** Their stat block. */
  monsterId?: string;
}

/** Everything for one adventure. It holds ids only, so a map or character can be in several campaigns. */
export interface Campaign extends Entity {
  characters: string[];
  encounters: string[];
  maps: string[];
  /** Homebrew and SRD items. */
  items: string[];
  /** In the order they are played. */
  scenes: Scene[];
  npcs: Npc[];
  /** What happened at the table, oldest first. `date` is YYYY-MM-DD or empty. */
  sessions: { id: string; date: string; text: string }[];
  notes: string;
}

// ---- characters ------------------------------------------------------------------------------------------

/** A saved character: the choices made, never the numbers worked out from them. */
export interface Character {
  id: string;
  /** Format version. Files from before this repository have none. */
  v?: number;
  /** When it was last changed, in milliseconds. */
  t: number;
  name: string;
  cls: string;
  lvl: number;
  /** Second class, or an empty string. */
  c2: string;
  l2: number;
  sp: string;
  bg: string;
  base: Record<Ability, number>;
  /** Picks for each choice, by the choice's id. */
  p: Record<string, string[]>;
  items: { n: string; q: number; b: number; free?: number }[];
  carried: CarriedItem[];
  /** Homebrew this character uses. It travels inside, so a file is complete. */
  brew?: Homebrew[];
  hp: number | null;
  tmp: number;
  used: Record<string, number>;
  [other: string]: unknown;
}

export interface Attack {
  /** Name. */
  n: string;
  /** Bonus to hit, or null when the target saves instead (see `dc`). */
  hit: number | null;
  dc?: string;
  d: string;
  b: number;
  t: string;
  /** Extra damage: dice, type and when it applies. */
  more?: { dice: string; type: string; when?: string }[];
  [other: string]: unknown;
}

/** The numbers worked out from a character. */
export interface Sheet {
  L: number;
  pb: number;
  ac: number;
  how: string;
  hp: number;
  spd: number;
  init: number;
  /** Ability scores, modifiers and saves. */
  ab: Record<Ability, number>;
  m: Record<Ability, number>;
  sv: Record<Ability, number>;
  sk: Record<string, number>;
  pp: number;
  dv: number;
  /** Damage resistances. */
  rs: string[];
  at: Attack[];
  casts: { n: string; a: Ability; dc: number; atk: number }[];
  slots: number[] | null;
  pact: number[] | null;
  warn: string[];
  left: number;
  /** What worn magic items add that isn't already in the numbers above. */
  magic: MagicSummary;
  [other: string]: unknown;
}

export interface MagicSummary {
  /** Items whose effects count now. */
  active: { name: string; effects: string[] }[];
  /** Homebrew features that count now. */
  features: { name: string; effects: string[] }[];
  /** Carried items that do nothing at the moment, and why. `at` is the place in `carried`. */
  idle: { name: string; why: string; at: number }[];
  advantage: { on: string; from: string }[];
  immune: string[];
  vulnerable: string[];
  speeds: Record<string, number>;
  attuned: number;
  attuneMax: number;
}
