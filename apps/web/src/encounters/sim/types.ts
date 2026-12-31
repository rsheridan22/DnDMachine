// What the simulator works with. A character sheet or a stat block is turned into a Unit first, so the fight
// itself knows nothing about files, pages or classes of the rules engine.
import type { Ability } from '@dnd/core';

/** n dice with d sides, plus k. */
export interface Dice {
  n: number;
  d: number;
  k: number;
}

export type Cond =
  | 'prone'
  | 'restrained'
  | 'blinded'
  | 'poisoned'
  | 'frightened'
  | 'grappled'
  | 'incapacitated'
  | 'stunned'
  | 'paralyzed'
  | 'unconscious'
  | 'petrified';

export interface Part {
  dice: Dice;
  /** Lower case. "choice" means the attacker picks the best energy type. */
  type: string;
  when?: 'advantage' | 'grappled' | 'bloodied';
  instead?: boolean;
}

/**
 * When a condition ends. "source" is whoever caused it. `stand`: at the start of the target's turn. `save`: a save at
 * the end of each of its turns. `once`: a single save at the end of its next turn, and `then` follows on a failure.
 * `escape`: a free escape roll at the end of each of its turns. `fight`: lasts for the rest of the fight.
 */
export type Ends =
  'targetStart' | 'targetEnd' | 'sourceStart' | 'sourceEnd' | 'stand' | 'save' | 'once' | 'escape' | 'fight';

export interface Rider {
  conds: Cond[];
  ends: Ends;
  /** A save that avoids it, and that later ends it for `save` and `once`. */
  save?: { ability: Ability; dc: number };
  /** For `escape`. */
  dc?: number;
  then?: Rider;
  /** Ends when the target takes damage. */
  wakes?: boolean;
}

export interface Area {
  shape: 'cone' | 'line' | 'sphere' | 'cube' | 'emanation';
  feet: number;
  /** A fixed number of targets, for spells such as Chain Lightning. */
  targets?: number;
}

/** Something done to a target: an attack roll, a save, or damage that always lands. */
export interface Strike {
  name: string;
  kind: 'attack' | 'save' | 'auto';
  parts: Part[];
  riders: Rider[];
  /** Attacks made in one go, such as Scorching Ray. */
  rays?: number;
  spell?: boolean;
  // attacks
  bonus?: number;
  melee?: boolean;
  /** Advantage when the target is Grappled. */
  advGrappled?: boolean;
  /** Half damage on a miss. */
  missHalf?: boolean;
  /** The next attack against the target has Advantage. */
  marks?: boolean;
  /** Follows whether or not the attack hits. */
  also?: Strike;
  // saves
  ability?: Ability;
  dc?: number;
  half?: boolean;
  /** Damage only on a hit or a failed save: never halved. */
  extraParts?: Part[];
  area?: Area;
  /** The target must have one of these conditions. */
  needs?: Cond[];
  /** A legendary action that can be used only once each round. */
  once?: boolean;
  /** Index into the unit's `limits`. */
  limit?: number;
  weapon?: WeaponInfo;
}

export interface WeaponInfo {
  str: boolean;
  /** Finesse or ranged: Sneak Attack works. */
  sneaky: boolean;
  light: boolean;
  /** Great Weapon Fighting applies. */
  gwf: boolean;
  unarmed: boolean;
  mod: number;
  mastery: string;
  masteryDc: number;
  /** Extra dice against one kind of creature. */
  against?: { types: string[]; part: Part }[];
  /** Extra dice once per turn. */
  oncePerTurn?: Part;
}

/** Each step picks the best of its choices; an action is a list of steps. */
export interface Plan {
  name: string;
  steps: Strike[][];
}

export interface Limit {
  recharge?: number;
  uses?: number;
}

export interface Unit {
  /** Unique in the fight. */
  id: string;
  /** Which entry of the encounter it comes from: units of one group share initiative. */
  group: string;
  name: string;
  side: 0 | 1;
  /** Characters fall unconscious at 0 HP and roll death saves; monsters die. */
  hero: boolean;
  type: string;
  ac: number;
  hp: number;
  startHp: number;
  temp: number;
  init: number;
  initAdv: boolean;
  saves: Record<Ability, number>;
  /** "all", "spells", an ability, or a condition. */
  saveAdv: string[];
  /** Damage multiplier for each damage type that isn't 1. */
  mult: Record<string, number>;
  immuneConds: string[];
  escape: number;
  /** The round it arrives in. */
  round: number;
  /** Fights in melee, so melee monsters reach it more often. */
  front: boolean;
  /** Rough damage per round, for choosing targets. */
  threat: number;
  critOn: number;
  evasion: boolean;
  limits: Limit[];
  plans: Plan[];
  bonus: Strike[];
  legendary: Strike[];
  legendaryUses: number;
  legendaryResist: number;
  pack: boolean;
  /** Advantage on attacks: while Bloodied itself, or against anyone already hurt. */
  fury: boolean;
  furySaves: boolean;
  bloodFrenzy: boolean;
  /** Attacks against it have Disadvantage. */
  blurred: boolean;
  /** Attack made as a bonus action after hurting someone already Bloodied. */
  rampage?: Strike;
  regen?: { hp: number; stop: string[] };
  fortitude: boolean;
  /** Damage around it at the end of each of its turns. */
  aura?: { part: Part; feet: number };
  deathBurst?: Strike;
  /** Bonus to AC against one melee attack, as a reaction. */
  parry: number;
  pc?: Pc;
}

/** A character's own options and resources. */
export interface Pc {
  attacks: number;
  weapons: Strike[];
  /** Fighting with two Light weapons: used instead of `weapons` when it is better. */
  dual?: { main: Strike; off: Strike; free: boolean };
  /** Bonus-action attacks that need no resource, such as a cannon or a Monk's strike. */
  bonusAttack?: { strike: Strike; times: number };
  flurry?: { strike: Strike; times: number };
  focus: number;
  stunDc: number;
  sneak: number;
  steadyAim: boolean;
  uncannyDodge: boolean;
  /** Deflect Attacks: 1d10 plus this. */
  deflect: number;
  deflectAll: boolean;
  rage?: { uses: number; damage: number };
  reckless: boolean;
  frenzy: boolean;
  colossus: boolean;
  /** Once a turn on a weapon hit: Divine Strike and Primal Strike. */
  turnStrike?: Part;
  radiantStrikes: boolean;
  savage: boolean;
  /** Goliath and similar: extra damage on a hit, a few times. */
  hitExtra?: { part: Part; uses: number };
  smite: boolean;
  freeSmite: number;
  surge: number;
  secondWind: number;
  fighterLevel: number;
  layOnHands: number;
  potions: number;
  indomitable: number;
  relentless: number;
  lucky: boolean;
  dangerSense: boolean;
  concentrationAdv: boolean;
  /** Slots left by level; index 0 is unused. */
  slots: number[];
  spells: PcSpell[];
  /** Free castings, by spell name. */
  free: Record<string, number>;
  breath?: { strike: Strike; uses: number };
  innate: number;
  heals: { kind: 'word' | 'cure' | 'massWord' | 'massCure' | 'heal'; mod: number }[];
  shield: boolean;
  bless: boolean;
  mark?: { name: string; part: Part };
  favor: boolean;
  spiritWeapon?: { bonus: number; mod: number };
}

export interface PcSpell {
  name: string;
  level: number;
  /** Ready-made strikes by slot level. A cantrip has only index 0. */
  at: Strike[];
  /** Concentration spells that keep working. */
  lasting?: 'zone' | 'repeat';
}

/** An ability the simulation leaves out. */
export interface Skipped {
  who: string;
  side: 0 | 1;
  name: string;
  text: string;
  /** False for things such as movement, senses and languages, which rarely decide a fight. */
  matters: boolean;
}

export interface Tactics {
  /** Who monsters go for. */
  monsters: 'mixed' | 'focus' | 'spread';
  party: 'weakest' | 'strongest' | 'spread';
  /** Share of the other side that an area catches. */
  area: number;
  /** Monsters keep attacking characters who are down. */
  finish: boolean;
}
export const TACTICS: Tactics = { monsters: 'mixed', party: 'weakest', area: 0.5, finish: false };
/** How rested the party is when the fight starts. */
export type Rest = 'fresh' | 'sheet' | 'half';
