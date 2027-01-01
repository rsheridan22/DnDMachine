// The state of the map page while a map is open: the map with its history, the tools, what is selected, and what is
// drawn over the ground. Panels and buttons call this; it tells them when something changed.
import {
  newId,
  type Character,
  type Encounter,
  type Fight,
  type Fighter,
  type GameMap,
  type MapToken,
  type Monster,
} from '@dnd/core';
import { classFor, readStandIn, standIn } from '../encounters/sim/standin.ts';
import { atPoint, characterAbilities, monsterAbilities, type Ability } from './abilities.ts';
import { aim, byHand, caught, covered, shapeName, type Kind, type Placed } from './areas.ts';
import { characterSize, fromCharacter, fromMonster, type Creature } from './creature.ts';
import { drawLabel, drawToken, drawTop, labelBox } from './draw.ts';
import { aboutOf, farText, kindOf, lengthText, type MapKind } from './kinds.ts';
import { drawPath } from './land.ts';
import { awayFrom, lengthOf, tidy, type Path } from './paths.ts';
import { marksOf } from './fight-panel.ts';
import { has, isWaiting, plainName, speedsNow } from './fight.ts';
import {
  explore,
  fogged,
  lightsOf,
  look,
  roomAt,
  seenOf,
  squaresOf,
  uncover,
  wayTo,
  writeSeen,
  type Eye,
  type Light,
} from './fog.ts';
import { DARK, drawFog, SHADE } from './fog-draw.ts';
import { History } from './history.ts';
import { drawMarks } from './marks.ts';
import { feetTo, squaresBetween, squaresFrom, within, type Point } from './measure.ts';
import * as M from './model.ts';
import { characterToken, fitTokens } from './place.ts';
import { drawProp } from './props.ts';
import { reach, type Mode, type Reach } from './reach.ts';
import { sees, sight } from './sight.ts';
import { Stage } from './stage.ts';
import { helpOf, toolOf, toolsFor, type ToolId } from './tools.ts';
import { doorName, edgesOf, nearestEdge, setLine, wallAt, type Door, type Line } from './walls.ts';

export type Picked =
  | { kind: 'token'; id: string }
  | { kind: 'label'; at: number }
  | { kind: 'door'; line: Line }
  | { kind: 'object'; at: number }
  | { kind: 'path'; at: number };
export type Hand =
  | { type: 'character'; id: string }
  | { type: 'monster'; id: string }
  | { type: 'marker' }
  | { type: 'party' };
export type Look = 'off' | 'line' | 'dark' | 'torch';

type Gesture = { from: Point; to: Point } & (
  | { do: 'brush' | 'box' | 'fog' | 'room' | 'wall' | 'measure' | 'area' | 'aim' }
  | { do: 'erase'; what: string }
  | { do: 'path'; points: Point[] }
  | { do: 'token'; token: MapToken; reach: Reach | null }
  | { do: 'label'; at: number }
  | { do: 'object'; at: number }
);

/** Works something out again only when what it depends on has changed. */
function memo() {
  const kept = new Map<string, { on: unknown[]; value: unknown }>();
  return <T>(name: string, on: unknown[], f: () => T): T => {
    const old = kept.get(name);
    if (old && old.on.length === on.length && old.on.every((x, i) => Object.is(x, on[i])))
      return old.value as T;
    const value = f();
    kept.set(name, { on, value });
    return value;
  };
}

export class Studio {
  history: History<GameMap>;
  tool: ToolId = 'select';
  players = false;
  showMonsters = false;
  grid = true;
  ground = 'stone';
  size = 1;
  door: Door = 'closed';
  glass: Door = 'window';
  /** The wall tool draws railings. */
  rail = false;
  object = 'stairs-up';
  turn = 0;
  path: Path['kind'] = 'river';
  hand: Hand | null = null;
  markerText = 'Marker';
  areaKind: 'cone' | 'line' | 'cube' | 'sphere' = 'cone';
  picked: Picked | null = null;
  mode: Mode | 'off' = 'walk';
  look: Look = 'off';
  ability: Ability | null = null;
  /** What the fog tool does. */
  covering = false;
  /** Whether the map is dark once the fog is turned on. */
  startDark = false;
  characters: Character[] = [];
  encounters: Encounter[] = [];
  /** All saved maps, for labels that open one. */
  maps: GameMap[] = [];
  monsters: Monster[] = [];
  /** The fight being played on this map. main.ts changes and saves it. */
  fight: Fight | null = null;

  readonly stage: Stage;
  private gesture: Gesture | null = null;
  /** The map in the middle of a stroke, before it becomes a step that can be undone. */
  private draft: GameMap | null = null;
  private pointer: Point | null = null;
  private cursor: Point | null = null;
  /** The last measurement or area drawn by hand, or where an ability is aimed. */
  private drawn: { do: 'measure' | 'area'; from: Point; to: Point } | null = null;
  private target: Point | null = null;
  private fixed = false;
  private memo = memo();

  constructor(
    canvas: HTMLCanvasElement,
    map: GameMap,
    private changed: (what: 'map' | 'state') => void,
    private hint: (text: string, aloud?: boolean) => void,
  ) {
    this.history = new History(map);
    this.stage = new Stage(
      canvas,
      {
        press: (p) => this.press(p),
        drag: (p) => this.drag(p),
        release: () => this.release(),
        cancel: () => this.cancel(),
        hover: (p) => this.hover(p),
      },
      (ctx, view) => this.paint(ctx, view.scale),
    );
  }

  // ---- the map -----------------------------------------------------------------------------------------------

  get map(): GameMap {
    return this.history.now;
  }
  get kind(): MapKind {
    return kindOf(this.map);
  }
  /** How many squares a creature covers. Away from battle a token only says where somebody is. */
  private space(size: string): number {
    return this.map.kind ? 1 : M.sizeInSquares(size, this.map.feetPerSquare);
  }
  /** Straight from one square to another, in feet. */
  private far(a: Point, b: Point): number {
    const { map } = this;
    return map.kind
      ? Math.hypot(Math.floor(a.x) - Math.floor(b.x), Math.floor(a.y) - Math.floor(b.y)) * map.feetPerSquare
      : squaresBetween(a, b) * map.feetPerSquare;
  }
  private farText(feet: number): string {
    return this.map.kind ? farText(feet) : `${feet} ft.`;
  }
  /** "40 × 30 ft." */
  private sizeText(w: number, h: number): string {
    const f = this.map.feetPerSquare;
    return this.map.kind ? `${lengthText(w * f)} × ${lengthText(h * f)}` : `${w * f} × ${h * f} ft.`;
  }
  open(map: GameMap): void {
    const about = aboutOf(kindOf(map));
    const grounds = about?.grounds ?? M.TERRAIN;
    if (!grounds.some((g) => g.list.some((t) => t.key === this.ground)))
      this.ground = about ? (map.kind === 'town' ? 'cobble' : 'plains') : 'stone';
    if (!(about?.props ?? M.PROPS).some((p) => p.key === this.object))
      this.object = about?.prop ?? 'stairs-up';
    this.hand = null;
    this.history = new History(map);
    this.gesture = this.draft = this.pointer = this.cursor = this.drawn = null;
    this.choose(null);
    this.players = false;
    this.fight = null;
    if (toolOf(this.tool).id !== 'select') this.tool = 'select';
    this.refresh();
    this.stage.fit();
  }
  /** Make a change that can be undone. */
  commit(map: GameMap, join = '', way: Eye[] = []): void {
    if (map === this.map) return;
    const old = this.map;
    // Characters uncover the fog when they move, and when a door opens. Not when the fog itself was changed.
    if (
      map.fog &&
      map.fog === old.fog &&
      (map.tokens !== old.tokens || map.walls !== old.walls || map.terrain !== old.terrain)
    )
      map = explore(map, [...way, ...this.eyes(map)], this.lights(map));
    this.history.set(map, join);
    this.keepPick();
    this.refresh();
    this.changed('map');
  }
  /** The party's eyes. */
  private eyes(map: GameMap): Eye[] {
    return map.tokens.filter((t) => this.scouts(t)).map((t) => this.eye(map, t));
  }
  private eye(map: GameMap, t: MapToken): Eye {
    const f = this.fighter(t.id);
    return {
      at: squaresOf(map, t),
      dark: this.creature(t.ref)?.darkvision ?? 0,
      light: t.light ?? 0,
      blind: !!f && (!!f.dead || has(f, 'Blinded') || has(f, 'Unconscious')),
    };
  }
  /** Light that the party can see. What a hidden creature carries, or one still to come, would give it away. */
  private lights(map: GameMap): Light[] {
    const { fight } = this;
    const later = new Set(fight?.fighters.filter((x) => isWaiting(fight, x)).map((x) => x.id));
    return lightsOf(
      map,
      map.tokens.filter((t) => !t.hidden && !later.has(t.id)),
    );
  }
  /** What the party sees at this moment, or null when that is not kept: by hand, or without characters. */
  private view(map: GameMap): Uint8Array | null {
    const { fog, terrain, walls, tokens } = map;
    if (!fog || fog.sight === 'hand') return null;
    return this.memo(
      'view',
      [terrain, walls, tokens, map.feetPerSquare, fog.sight, fog.dark, this.fight, this.characters],
      () => {
        const eyes = this.eyes(map);
        return eyes.length ? look(map, eyes, this.lights(map), new Uint8Array(terrain.length)) : null;
      },
    );
  }
  /** Whether the party sees a token now, or null when it isn't kept. */
  inView(t: MapToken): boolean | null {
    const view = this.view(this.map);
    return view && squaresOf(this.map, t).some((i) => view[i]);
  }
  /** The party's characters on this map, with their darkvision. */
  get party(): { token: MapToken; dark: number }[] {
    return this.named(this.map)
      .tokens.filter((t) => this.scouts(t))
      .map((token) => ({ token, dark: this.creature(token.ref)?.darkvision ?? 0 }));
  }
  /** Whether what it sees is seen by the party. A villain made as a character shows them nothing. */
  private scouts(t: MapToken): boolean {
    return (!!t.party || t.ref?.type === 'character') && !t.hidden && this.fighter(t.id)?.side !== 'foes';
  }
  /** Cover the whole map, except what the characters see now. */
  startFog(): void {
    const { fog } = this.map;
    const dark = fog ? fog.dark : this.startDark;
    const map: GameMap = {
      ...this.map,
      fog: { seen: '', sight: fog?.sight ?? this.usualSight, ...(dark ? { dark } : {}) },
    };
    this.commit(explore(map, this.eyes(map), this.lights(map)));
  }
  /** Streets and rooms are seen in line. Over a continent the party knows what it passes. */
  private get usualSight(): 'line' | number {
    return this.kind === 'continent' ? 2 * this.map.feetPerSquare : 'line';
  }
  setFog(change: Partial<NonNullable<GameMap['fog']>>): void {
    if (!this.map.fog) return;
    const map: GameMap = { ...this.map, fog: { ...this.map.fog, ...change } };
    this.commit(explore(map, this.eyes(map), this.lights(map)));
  }
  /** Uncover squares for the party, or cover them. */
  fog(squares: Iterable<number>, covering = this.covering): void {
    const list = [...squares];
    this.commit(uncover(this.map, list, !covering));
    this.fogNote = '';
    const { fog } = this.forParty;
    if (!covering && fog) {
      const seen = seenOf(fog, this.map.terrain.length);
      if (list.some((i) => !seen[i]))
        this.fogNote =
          'Part of that is behind a secret door, so the party still can’t see it. Change the door to a closed or open one first.';
    }
  }
  /** What to say about the last use of the fog tool. */
  fogNote = '';
  undo(): void {
    this.step(() => this.history.undo());
  }
  redo(): void {
    this.step(() => this.history.redo());
  }
  private step(go: () => void): void {
    if (this.gesture) this.cancel();
    const { width, height } = this.map;
    go();
    this.keepPick();
    this.refresh();
    if (this.map.width !== width || this.map.height !== height) this.stage.fit();
    this.changed('map');
  }
  /** Characters' tokens carry their current names. A character that is gone leaves its last name behind. */
  named(map: GameMap): GameMap {
    let same = true;
    const tokens = map.tokens.map((t) => {
      const c = t.ref?.type === 'character' && this.characters.find((x) => x.id === t.ref!.id);
      const label = c ? (c.name || 'Unnamed').slice(0, 80) : t.label;
      if (label === t.label) return t;
      same = false;
      return { ...t, label };
    });
    return same ? map : { ...map, tokens };
  }
  /** What the screen shows: the players' view, or all of it. */
  get shown(): GameMap {
    const map = this.draft ?? this.map;
    return this.memo('shown', [map, this.players, this.showMonsters, this.characters, this.fight], () =>
      this.known(this.players ? this.forPlayers(map) : this.arrived(map)),
    );
  }
  /** What the party screen shows. */
  get forParty(): GameMap {
    return this.memo('party', [this.map, this.showMonsters, this.characters, this.fight], () =>
      this.known(this.forPlayers(this.map)),
    );
  }
  /** With current names. A token whose character was deleted is drawn as a plain marker. */
  private known(map: GameMap): GameMap {
    const seen = this.named(map);
    const gone = (t: MapToken) => t.ref?.type === 'character' && !this.person(t.ref.id);
    if (!seen.tokens.some(gone)) return seen;
    return {
      ...seen,
      tokens: seen.tokens.map((t) => (gone(t) ? { ...t, ref: undefined } : t)) as MapToken[],
    };
  }
  /** Reinforcements lose the "(round 3)" in their name once they are here. */
  private arrived(map: GameMap): GameMap {
    const { fight } = this;
    if (!fight?.round) return map;
    const here = new Set(fight.fighters.filter((x) => !isWaiting(fight, x)).map((x) => x.id));
    return {
      ...map,
      tokens: map.tokens.map((t) =>
        here.has(t.id) && plainName(t.label) !== t.label ? { ...t, label: plainName(t.label) } : t,
      ),
    };
  }
  /** The map for players. Reinforcements that are still to come would give the plan away. */
  forPlayers(map: GameMap): GameMap {
    const { fight } = this;
    const m = fogged(M.playerMap(this.arrived(map), this.showMonsters), map, this.view(map), (t) =>
      this.scouts(t),
    );
    if (!fight) return m;
    const later = new Set(fight.fighters.filter((x) => isWaiting(fight, x)).map((x) => x.id));
    return { ...m, tokens: m.tokens.filter((t) => !later.has(t.id)) };
  }
  refresh(): void {
    this.stage.setMap(this.shown, this.grid);
  }
  /** Show new settings on the page. */
  update(): void {
    this.refresh();
    this.changed('state');
  }

  // ---- creatures ---------------------------------------------------------------------------------------------

  fighter(token: string | undefined): Fighter | undefined {
    return this.fight?.fighters.find((x) => x.id === token);
  }
  /** Its token's name now, or the one it had. */
  nameOf(x: Fighter): string {
    const t = this.map.tokens.find((o) => o.id === x.id);
    return (t && plainName(this.named({ ...this.map, tokens: [t] }).tokens[0]!.label)) || x.name;
  }
  /** Creatures that take up space now: not the defeated, and not the ones still to come. */
  private get inPlay(): GameMap {
    const { map, fight } = this;
    if (!fight) return map;
    return this.memo('in play', [map, fight], () => {
      const out = new Set(fight.fighters.filter((x) => x.dead || isWaiting(fight, x)).map((x) => x.id));
      return { ...map, tokens: map.tokens.filter((t) => !out.has(t.id)) };
    });
  }
  /** Speeds of a token now, after conditions and Dash. */
  speeds(t: MapToken): Creature['speeds'] {
    const now = this.fight?.turn === t.id;
    return speedsNow(this.creature(t.ref)?.speeds ?? {}, this.fighter(t.id), now && this.fight?.dash);
  }
  /** Where it began: in a fight, movement counts from the start of the creature's turn. */
  private from(t: MapToken): MapToken {
    const { fight } = this;
    return fight?.turn === t.id && fight.start ? { ...t, ...fight.start } : t;
  }
  /** Feet used this turn by the creature whose turn it is, or null when it can't be worked out. */
  get moved(): number | null {
    const { fight, map } = this;
    const t = fight?.round ? map.tokens.find((o) => o.id === fight.turn) : undefined;
    if (!t || !this.creature(t.ref)) return null;
    const from = this.from(t);
    if (from.x === t.x && from.y === t.y) return 0;
    const mode = this.mode === 'off' ? 'walk' : this.mode;
    const far = this.memo('moved', [this.inPlay, from.x, from.y, mode], () =>
      reach(this.inPlay, from, { ...this.speeds(t), [mode]: 40 * map.feetPerSquare }, mode),
    );
    const feet = far.cost[Math.floor(t.y) * map.width + Math.floor(t.x)];
    return feet === undefined || feet === Infinity ? null : feet;
  }

  /** A saved character, or a typical one for a stand-in from the encounter page. */
  person(id: string): Character | undefined {
    const saved = this.characters.find((c) => c.id === id);
    const s = saved ? null : readStandIn(id);
    if (!s) return saved;
    let made = this.standIns.get(id);
    if (!made) {
      made = standIn(classFor(s.cls, Number(id.split(':')[3] ?? 0)), s.level);
      this.standIns.set(id, made);
    }
    return made;
  }
  private standIns = new Map<string, Character>();
  findMonster(id: string): Monster | undefined {
    return (
      this.monsters.find((m) => m.id === id) ??
      this.encounters.flatMap((e) => e.monsters).find((m) => m.id === id)?.monster
    );
  }
  /** The numbers for a token's character or monster, or null for markers and creatures that can't be found. */
  creature(ref: MapToken['ref']): Creature | null {
    if (!ref) return null;
    const source = ref.type === 'character' ? this.person(ref.id) : this.findMonster(ref.id);
    if (!source) return null;
    return this.memo(`creature ${ref.id}`, [source], () =>
      ref.type === 'character' ? fromCharacter(source as Character) : fromMonster(source as Monster),
    );
  }
  abilities(ref: MapToken['ref']): Ability[] {
    if (!ref) return [];
    const source = ref.type === 'character' ? this.person(ref.id) : this.findMonster(ref.id);
    if (!source) return [];
    return this.memo(`abilities ${ref.id}`, [source], () =>
      ref.type === 'character'
        ? characterAbilities(source as Character)
        : monsterAbilities(source as Monster),
    );
  }
  get token(): MapToken | null {
    const p = this.picked;
    return (p?.kind === 'token' && (this.draft ?? this.map).tokens.find((t) => t.id === p.id)) || null;
  }
  tokenOf(character: string): MapToken | undefined {
    return this.map.tokens.find((t) => t.ref?.type === 'character' && t.ref.id === character);
  }

  // ---- choosing ----------------------------------------------------------------------------------------------

  setTool(id: ToolId): void {
    if (this.players && !toolOf(id).safe) return;
    if (!toolsFor(this.kind).some((t) => t.id === id)) return;
    if (this.gesture) this.cancel();
    this.tool = id;
    this.stage.panning = id === 'pan';
    this.drawn = null;
    if (id !== 'select') this.choose(null);
    this.say();
    this.update();
  }
  setPlayers(on: boolean): void {
    if (this.gesture) this.cancel();
    this.players = on;
    this.choose(null);
    this.tool = on ? 'pan' : 'select';
    this.stage.panning = on;
    this.drawn = null;
    this.say();
    this.update();
  }
  choose(what: Picked | null): void {
    const same = what && this.picked && JSON.stringify(what) === JSON.stringify(this.picked);
    if (same) return;
    this.picked = what;
    this.setAbility(null);
    this.history.split();
  }
  setAbility(a: Ability | null): void {
    this.ability = a;
    this.fixed = false;
    const t = this.token;
    // Aim to the right until the pointer or the arrow keys say otherwise.
    this.target = a?.area && t ? { x: t.x + t.size + 2.5, y: t.y + t.size / 2 } : null;
    this.cursor = null;
    this.say();
    this.stage.redraw();
  }
  /** After undo or a change, let go of a selection that no longer exists. */
  private keepPick(): void {
    const p = this.picked;
    if (!p) return;
    const { tokens, labels, walls, terrain, paths } = this.map;
    const there =
      p.kind === 'path'
        ? !!paths?.[p.at]
        : p.kind === 'token'
          ? tokens.some((t) => t.id === p.id)
          : p.kind === 'label'
            ? !!labels[p.at]
            : p.kind === 'door'
              ? walls.some((w) => w.door && sameLine(w, p.line))
              : !!M.readSquare(terrain[p.at] ?? '').prop;
    if (!there) this.choose(null);
  }
  /** Find what is at a place: labels and tokens first, then doors, then objects. */
  private find(p: Point): Picked | null {
    const { map } = this;
    const { scale } = this.stage.view;
    const ctx = this.stage.canvas.getContext('2d')!;
    ctx.save();
    const label = map.labels.findLastIndex((l) => {
      const { w, h } = labelBox(ctx, l, scale, SMALL, this.kind);
      return Math.abs(p.x - l.x) * scale <= w / 2 && Math.abs(p.y - l.y) * scale <= h / 2;
    });
    ctx.restore();
    if (label >= 0) return { kind: 'label', at: label };
    const token = map.tokens
      .filter(
        (t) => Math.hypot(p.x - t.x - t.size / 2, p.y - t.y - t.size / 2) <= Math.max(t.size / 2, 8 / scale),
      )
      .sort((a, b) => a.size - b.size)[0];
    if (token) return { kind: 'token', id: token.id };
    const door = wallAt(
      map.walls.filter((w) => w.door),
      p.x,
      p.y,
      Math.min(0.45, Math.max(0.25, 10 / scale)),
    );
    if (door) return { kind: 'door', line: { x1: door.x1, y1: door.y1, x2: door.x2, y2: door.y2 } };
    const at = this.squareAt(p);
    if (at !== null && M.readSquare(map.terrain[at]!).prop) return { kind: 'object', at };
    const path = this.pathAt(map, p);
    return path < 0 ? null : { kind: 'path', at: path };
  }
  private pathAt(map: GameMap, p: Point): number {
    const near = Math.max(0.25, 8 / this.stage.view.scale);
    return (map.paths ?? []).findLastIndex((x) => awayFrom(x, p.x, p.y) <= near);
  }
  /** The ground and objects around a place. */
  around(p: Point, far: number): string[] {
    const { width, terrain } = this.map;
    return terrain.filter(
      (_, i) => Math.hypot((i % width) + 0.5 - p.x, Math.floor(i / width) + 0.5 - p.y) <= far,
    );
  }
  riverNear(p: Point, far: number): boolean {
    return !!this.map.paths?.some((x) => x.kind === 'river' && awayFrom(x, p.x, p.y) <= far);
  }
  private squareAt(p: Point): number | null {
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    return x < 0 || y < 0 || x >= this.map.width || y >= this.map.height ? null : y * this.map.width + x;
  }

  /** Remove what is selected. */
  remove(): void {
    const p = this.picked;
    const { map } = this;
    if (!p) return;
    if (p.kind === 'token') this.commit({ ...map, tokens: map.tokens.filter((t) => t.id !== p.id) });
    if (p.kind === 'label') this.commit({ ...map, labels: map.labels.filter((_, i) => i !== p.at) });
    if (p.kind === 'door') this.commit({ ...map, walls: setLine(map.walls, p.line, 'wall') });
    if (p.kind === 'path') this.commit({ ...map, paths: map.paths?.filter((_, i) => i !== p.at) });
    if (p.kind === 'object') this.commit(M.editSquares(map, [p.at], (s) => ({ ...s, prop: '', turn: 0 })));
    this.choose(null);
    this.update();
  }
  changeToken(id: string, change: Partial<MapToken>, join = ''): void {
    const { map } = this;
    this.commit(
      {
        ...map,
        tokens: map.tokens.map((t) =>
          t.id === id ? M.settle(map, { ...t, ...change }, change.x ?? t.x, change.y ?? t.y) : t,
        ),
      },
      join,
    );
  }
  changeLabel(at: number, change: Partial<GameMap['labels'][number]>, join = ''): void {
    this.commit(
      { ...this.map, labels: this.map.labels.map((l, i) => (i === at ? { ...l, ...change } : l)) },
      join,
    );
  }
  changePath(at: number, kind: Path['kind']): void {
    this.commit({ ...this.map, paths: this.map.paths?.map((p, i) => (i === at ? { ...p, kind } : p)) });
  }
  /** How long a road or river is, and how long it takes to walk along it. */
  pathText(p: Path): string {
    return farText(lengthOf(p.points) * this.map.feetPerSquare);
  }
  turnObject(): void {
    if (this.picked?.kind === 'object')
      this.commit(M.editSquares(this.map, [this.picked.at], (s) => ({ ...s, turn: (s.turn + 1) % 4 })));
    else this.turn = (this.turn + 1) % 4;
    this.update();
  }
  /** Put the characters on the map that aren't there yet, near the middle of the view. */
  placeParty(ids: string[]): number {
    const list = this.characters
      .filter((c) => ids.includes(c.id) && !this.tokenOf(c.id))
      .map((c) => ({
        ...characterToken(c, characterSize(c), this.map.feetPerSquare),
        size: this.space(characterSize(c)),
      }));
    const { w, h } = this.stage.size;
    const p = this.stage.place({ x: w / 2, y: h / 2 });
    const x = Math.min(this.map.width - 1, Math.max(0, Math.floor(p.x)));
    const y = Math.min(this.map.height - 1, Math.max(0, Math.floor(p.y)));
    const { map, noRoom } = fitTokens(this.map, list, y * this.map.width + x);
    this.commit(map);
    return noRoom;
  }

  // ---- pressing and dragging ------------------------------------------------------------------------------------

  private press(p: Point): boolean {
    this.cursor = null;
    return this.start(p);
  }
  private start(p: Point): boolean {
    const { map, tool } = this;
    const g = { from: p, to: p };
    const at = this.squareAt(p);
    this.drawn = null;
    if (tool === 'select') {
      if (this.ability?.area) {
        this.gesture = { ...g, do: 'aim' };
        this.drag(p);
        return false;
      }
      const found = this.find(p);
      this.choose(found);
      this.changed('state');
      this.stage.redraw();
      if (found?.kind === 'token') {
        const token = this.token!;
        const c = this.creature(token.ref);
        const mode = this.mode === 'off' ? 'walk' : this.mode;
        // Costs far beyond one turn, so that a long drag still says how far it was.
        const speeds = c && { ...c.speeds, [mode]: 40 * map.feetPerSquare };
        this.gesture = {
          ...g,
          do: 'token',
          token,
          reach: !map.kind && speeds ? reach(this.inPlay, this.from(token), speeds, mode) : null,
        };
      } else if (found?.kind === 'label') this.gesture = { ...g, do: 'label', at: found.at };
      else if (found?.kind === 'object') this.gesture = { ...g, do: 'object', at: found.at };
      else return !found;
      return false;
    }
    switch (tool) {
      case 'fog':
        if (!map.fog) {
          this.hint('First turn the fog on, under Fog.', true);
          break;
        }
      // falls through
      case 'brush':
      case 'box':
      case 'room':
      case 'wall':
      case 'measure':
      case 'area':
        this.gesture = { ...g, do: tool };
        this.drag(p);
        break;
      case 'path':
        this.gesture = { ...g, do: 'path', points: [this.onMap(p)] };
        break;
      case 'erase': {
        const found = this.find(p);
        const wall = !found && wallAt(map.walls, p.x, p.y, 0.3);
        const what = found?.kind ?? (wall ? 'wall' : 'ground');
        this.gesture = { ...g, do: 'erase', what };
        this.drag(p);
        break;
      }
      case 'fill':
        if (at !== null) this.commit(M.fill(map, Math.floor(p.x), Math.floor(p.y), this.ground));
        break;
      case 'door':
      case 'window': {
        const on = nearestEdge(p.x, p.y, map.width, map.height);
        this.commit({
          ...map,
          walls: setLine(map.walls, on, this.tool === 'window' ? this.glass : this.door),
        });
        break;
      }
      case 'object':
        if (at !== null)
          this.commit(
            M.editSquares(map, [at], (s) => ({
              ...s,
              prop: this.object,
              turn: M.propOf(this.object)?.turns ? this.turn : 0,
            })),
          );
        break;
      case 'label': {
        const x = Math.min(map.width, Math.max(0, Math.round(p.x * 2) / 2));
        const y = Math.min(map.height, Math.max(0, Math.round(p.y * 2) / 2));
        this.commit({ ...map, labels: [...map.labels, { x, y, text: 'Label' }] });
        this.picked = { kind: 'label', at: this.map.labels.length - 1 };
        this.changed('state');
        setTimeout(() => {
          const box = document.querySelector<HTMLInputElement>('#label-text');
          box?.focus();
          box?.select();
        });
        break;
      }
      case 'token':
        this.placeHand(p);
        break;
    }
    return false;
  }

  /** Put down the character, monster or marker in hand. A character that is on the map already moves there. */
  placeHand(p: Point): void {
    const { map, hand } = this;
    if (!hand) return this.hint('First choose a character, monster or marker under Characters.', true);
    let made: Omit<MapToken, 'x' | 'y'> | undefined;
    if (hand.type === 'character') {
      const c = this.characters.find((x) => x.id === hand.id);
      made =
        this.tokenOf(hand.id) ??
        (c && {
          ...characterToken(c, characterSize(c), map.feetPerSquare),
          size: this.space(characterSize(c)),
        });
    } else if (hand.type === 'monster') {
      const m = this.findMonster(hand.id);
      if (m)
        made = {
          id: newId('tok'),
          size: this.space(m.size),
          label: M.nextLabel(map.tokens, m.name),
          ref: { type: 'monster', id: m.id },
        };
    } else if (hand.type === 'party')
      made = map.tokens.find((t) => t.party) ?? { id: newId('tok'), size: 1, label: 'Party', party: true };
    else
      made = {
        id: newId('tok'),
        size: 1,
        label: M.nextLabel(map.tokens, this.markerText.trim() || 'Marker'),
      };
    if (!made) return;
    const token = M.settle(map, { ...made, x: 0, y: 0 }, p.x - made.size / 2, p.y - made.size / 2);
    this.commit({ ...map, tokens: [...map.tokens.filter((t) => t.id !== token.id), token] });
    if (hand.type === 'character' || hand.type === 'party') {
      this.hand = null;
      this.tool = 'select';
      this.choose({ kind: 'token', id: token.id });
    }
    this.update();
  }

  private drag(p: Point): void {
    const g = this.gesture;
    if (!g) return;
    const from = g.to;
    g.to = p;
    const { map } = this;
    const now = this.draft ?? map;
    if (g.do === 'fog' && map.kind) {
      this.draft = uncover(now, M.brush(map, from.x, from.y, p.x, p.y, this.size), !this.covering);
      this.refresh();
      return this.stage.redraw();
    }
    switch (g.do) {
      case 'path': {
        const at = this.onMap(p);
        const last = g.points.at(-1)!;
        if (Math.hypot(at.x - last.x, at.y - last.y) >= 0.2) g.points.push(at);
        this.hint(farText(lengthOf(tidy(g.points)) * map.feetPerSquare));
        break;
      }
      case 'brush':
        this.draft = M.paint(now, M.brush(map, from.x, from.y, p.x, p.y, this.size), this.ground);
        break;
      case 'erase':
        this.draft = this.erase(now, g.what, from, p);
        break;
      case 'token': {
        const t = M.settle(map, g.token, g.token.x + p.x - g.from.x, g.token.y + p.y - g.from.y);
        this.draft = { ...map, tokens: map.tokens.map((x) => (x.id === t.id ? t : x)) };
        const i = Math.floor(t.y) * map.width + Math.floor(t.x);
        const feet = g.reach?.cost[i];
        const speed = this.speeds(t)[this.mode === 'off' ? 'walk' : this.mode] ?? 0;
        if (t.x === g.token.x && t.y === g.token.y) this.say();
        else if (map.kind) this.hint(farText(this.far(g.token, t)));
        else if (feet === undefined || feet === Infinity)
          this.hint(
            `${squaresBetween(g.token, t) * map.feetPerSquare} ft. in a straight line${g.reach ? ', with no way to walk there nearby' : ''}`,
          );
        else this.hint(`Moved ${feet} of ${speed} ft.${feet > speed ? ' That is more than one move.' : ''}`);
        break;
      }
      case 'label': {
        const l = map.labels[g.at]!;
        const half = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n * 2) / 2));
        const x = half(l.x + p.x - g.from.x, map.width);
        const y = half(l.y + p.y - g.from.y, map.height);
        this.draft = { ...map, labels: map.labels.map((o, i) => (i === g.at ? { ...l, x, y } : o)) };
        break;
      }
      case 'aim':
        this.target = p;
        this.fixed = true;
        this.report();
        break;
      case 'box':
      case 'fog':
      case 'room': {
        const b = M.boxOf(map, g.from.x, g.from.y, p.x, p.y);
        this.hint(`${b.w} × ${b.h} squares, ${this.sizeText(b.w, b.h)}`);
        break;
      }
      case 'wall': {
        const l = this.wallLine(g.from, p);
        this.hint(
          `${(Math.abs(l.x2 - l.x1) + Math.abs(l.y2 - l.y1)) * map.feetPerSquare} ft. of ${this.wallKind === 'rail' ? 'railing' : 'wall'}`,
        );
        break;
      }
      case 'measure': {
        this.drawn = { do: 'measure', from: g.from, to: p };
        this.hint(this.farText(this.far(g.from, p)));
        break;
      }
      case 'area':
        this.drawn = { do: 'area', from: g.from, to: p };
        this.report();
        break;
    }
    this.refresh();
    this.stage.redraw();
  }

  private release(): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    const { map, draft } = this;
    this.draft = null;
    if (g.do === 'box')
      this.commit(M.paint(map, M.inBox(map, M.boxOf(map, g.from.x, g.from.y, g.to.x, g.to.y)), this.ground));
    else if (g.do === 'path') {
      const points = tidy([...g.points, this.onMap(g.to)]);
      if (lengthOf(points) >= 0.5)
        this.commit({ ...map, paths: [...(map.paths ?? []), { kind: this.path, points }] });
    } else if (g.do === 'fog' && map.kind) {
      if (draft) this.commit(draft);
    } else if (g.do === 'fog') {
      const b = M.boxOf(map, g.from.x, g.from.y, g.to.x, g.to.y);
      const at = this.squareAt(g.from);
      if (b.w > 1 || b.h > 1) this.fog(M.inBox(map, b));
      else if (at !== null) this.fog(roomAt(map, at));
    } else if (g.do === 'room')
      this.commit(M.room(map, M.boxOf(map, g.from.x, g.from.y, g.to.x, g.to.y), this.ground || 'stone'));
    else if (g.do === 'wall')
      this.commit({ ...map, walls: setLine(map.walls, this.wallLine(g.from, g.to), this.wallKind) });
    else if (g.do === 'object') {
      const to = this.squareAt(g.to);
      if (to !== null && to !== g.at) {
        const { prop, turn } = M.readSquare(map.terrain[g.at]!);
        const lifted = M.editSquares(map, [g.at], (s) => ({ ...s, prop: '', turn: 0 }));
        this.commit(M.editSquares(lifted, [to], (s) => ({ ...s, prop, turn })));
        this.choose({ kind: 'object', at: to });
      }
    } else if (draft && !sameMap(draft, map)) {
      const t = g.do === 'token' && draft.tokens.find((x) => x.id === g.token.id);
      const way =
        t && g.reach && map.fog && this.scouts(t)
          ? wayTo(map, g.reach.cost, Math.floor(t.y) * map.width + Math.floor(t.x), this.mode === 'fly')
          : [];
      this.commit(draft, '', t ? way.map((i) => ({ ...this.eye(map, t), at: [i] })) : []);
    }
    if (g.do === 'measure' || g.do === 'area' || g.do === 'aim') this.update();
    else {
      this.say();
      if (g.do === 'fog' && this.fogNote) this.hint(this.fogNote, true);
      this.update();
    }
  }
  cancel(): void {
    this.gesture = null;
    this.draft = null;
    this.drawn = null;
    this.say();
    this.update();
  }
  /** Escape: stop the stroke, then the ability, then the selection. */
  escape(): void {
    if (this.gesture) this.cancel();
    else if (this.ability) this.setAbility(null);
    else if (this.drawn) this.drawn = null;
    else if (this.picked) this.choose(null);
    else if (this.tool !== 'select' && !this.players) this.setTool('select');
    this.update();
  }
  get busy(): boolean {
    return !!this.gesture;
  }

  /** The same place, kept on the map. */
  private onMap(p: Point): Point {
    const { width, height } = this.map;
    return { x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) };
  }
  /** Railings are for battle maps: a town's wall is a wall. */
  private get wallKind(): 'wall' | 'rail' {
    return this.rail && !this.map.kind ? 'rail' : 'wall';
  }
  /** A wall goes straight across or straight down, whichever the drag is nearer to. */
  private wallLine(a: Point, b: Point): Line {
    const { width, height } = this.map;
    const at = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)));
    const [x1, y1] = [at(a.x, width), at(a.y, height)];
    const [x2, y2] = [at(b.x, width), at(b.y, height)];
    return Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? { x1, y1, x2, y2: y1 } : { x1, y1, x2: x1, y2 };
  }

  private erase(map: GameMap, what: string, from: Point, to: Point): GameMap {
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 4));
    for (let k = 0; k <= n; k++) {
      const p = { x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n };
      const at = this.squareAt(p);
      if (what === 'ground' || what === 'object') {
        if (at !== null)
          map = M.editSquares(map, [at], (s) =>
            what === 'ground' ? { ground: '', prop: '', turn: 0 } : { ...s, prop: '', turn: 0 },
          );
      } else if (what === 'wall') {
        const on = nearestEdge(p.x, p.y, map.width, map.height);
        const wall = wallAt(map.walls, p.x, p.y, 0.3);
        if (!wall || wall.door) continue;
        // Slanted walls, from imported files, go as a whole.
        if (wall.x1 !== wall.x2 && wall.y1 !== wall.y2)
          map = { ...map, walls: map.walls.filter((w) => w !== wall) };
        else {
          const walls = setLine(map.walls, on, null, { keepDoors: true });
          if (walls.length !== map.walls.length || JSON.stringify(walls) !== JSON.stringify(map.walls))
            map = { ...map, walls };
        }
      } else if (what === 'path') {
        const on = this.pathAt(map, p);
        if (on >= 0) map = { ...map, paths: map.paths!.filter((_, i) => i !== on) };
      } else if (what === 'door') {
        const door = wallAt(
          map.walls.filter((w) => w.door),
          p.x,
          p.y,
          0.45,
        );
        if (door) map = { ...map, walls: setLine(map.walls, door, 'wall') };
      } else if (what === 'token') {
        const tokens = map.tokens.filter(
          (t) => Math.hypot(p.x - t.x - t.size / 2, p.y - t.y - t.size / 2) > t.size / 2,
        );
        if (tokens.length !== map.tokens.length) map = { ...map, tokens };
      } else if (what === 'label' && k === 0 && from === to) {
        const found = this.find(p);
        if (found?.kind === 'label') map = { ...map, labels: map.labels.filter((_, i) => i !== found.at) };
      }
    }
    return map;
  }

  private hover(p: Point | null): void {
    this.pointer = p;
    if (p && this.ability?.area && !this.fixed && this.tool === 'select') {
      this.target = p;
      this.report();
    }
    this.stage.redraw();
  }

  // ---- keyboard ----------------------------------------------------------------------------------------------

  /** Arrow keys move a cursor that works like the pointer. */
  moveCursor(dx: number, dy: number): void {
    const { width, height } = this.map;
    const aiming = this.tool === 'select' && !!this.ability?.area;
    const kind = aiming ? 'half' : toolOf(this.tool).at;
    const step = kind === 'half' ? 0.5 : 1;
    const { w, h } = this.stage.size;
    const start = aiming && !this.cursor ? this.target : null;
    const c = this.cursor ?? start ?? this.stage.place({ x: w / 2, y: h / 2 });
    const line = (n: number, d: number, max: number) => {
      const on =
        kind === 'corner' ? Math.round(n) : kind === 'half' ? Math.round(n * 2) / 2 : Math.floor(n) + 0.5;
      const edge = kind ? 0 : 0.5;
      return Math.min(max - edge, Math.max(edge, on + (this.cursor || start ? d * step : 0)));
    };
    this.cursor = { x: line(c.x, dx, width), y: line(c.y, dy, height) };
    this.stage.show(this.cursor);
    if (this.gesture) this.drag(this.cursor);
    else if (aiming) {
      this.target = this.cursor;
      this.fixed = true;
      this.report(true);
    } else this.describe(this.cursor);
    this.stage.redraw();
  }
  /** Enter presses, and for tools that drag, Enter again lets go. */
  pressCursor(): void {
    if (this.gesture) return this.release();
    if (!this.cursor) return this.moveCursor(0, 0);
    const at = this.cursor;
    if (this.stage.panning || (this.tool === 'select' && this.ability?.area)) return;
    this.start(at);
    this.cursor = at;
    if (this.gesture)
      this.hint('Move with the arrow keys, then press Enter again to finish or Escape to stop.', true);
    this.stage.redraw();
  }
  private describe(p: Point): void {
    const at = this.squareAt(p);
    if (at === null) return this.hint(`Corner ${p.x}, ${p.y}`, true);
    const s = M.readSquare(this.shown.terrain[at]!);
    const here = this.shown.tokens.filter((t) => squaresFrom(t, Math.floor(p.x), Math.floor(p.y)) === 0);
    const labels = this.shown.labels.filter(
      (l) => Math.floor(l.x) === Math.floor(p.x) && Math.floor(l.y) === Math.floor(p.y),
    );
    const door = wallAt(this.shown.walls, p.x, p.y, 0.1);
    this.hint(
      [
        `Column ${Math.floor(p.x) + 1}, row ${Math.floor(p.y) + 1}: ${M.terrainName(s.ground).toLowerCase()}`,
        s.prop && (M.propOf(s.prop)?.name ?? 'object').toLowerCase(),
        door && (door.door ? doorName(door.door) : door.rail ? 'railing' : 'wall'),
        ...here.map((t) => t.label),
        ...labels.map((l) => `label “${l.text}”`),
      ]
        .filter(Boolean)
        .join(', '),
      true,
    );
  }

  // ---- distances, sight and areas -----------------------------------------------------------------------------

  private get reach(): Reach | null {
    const t = this.token;
    const c = t && this.creature(t.ref);
    const { mode } = this;
    if (!t || !c || mode === 'off' || this.ability || this.map.kind) return null;
    // While a token is dragged, what counts is where it started.
    const from = this.from(this.gesture?.do === 'token' ? this.gesture.token : t);
    const speeds = this.speeds(t);
    const { inPlay } = this;
    return this.memo('reach', [inPlay, from.id, from.x, from.y, mode, c, speeds[mode]], () =>
      reach(inPlay, from, speeds, mode),
    );
  }
  /** What the selected token can see, or null when that isn't shown. */
  get seen(): Set<number> | null {
    const t = this.token;
    if (!t || this.look === 'off') return null;
    const dark = this.creature(t.ref)?.darkvision ?? 0;
    const feet = this.look === 'line' ? Infinity : this.look === 'dark' ? dark : 40;
    const { terrain, walls } = this.map;
    return this.memo('seen', [terrain, walls, t.x, t.y, t.size, feet], () => sight(this.map, t, feet));
  }
  /** Other tokens, by whether the selected one sees them. */
  get inSight(): { yes: MapToken[]; no: MapToken[] } | null {
    const { seen, token } = this;
    if (!seen || !token) return null;
    const others = this.named(this.arrived(this.inPlay)).tokens.filter((t) => t.id !== token.id);
    return {
      yes: others.filter((t) => sees(this.map, seen, t)),
      no: others.filter((t) => !sees(this.map, seen, t)),
    };
  }
  /** Squares in reach or range of the chosen ability that a line can be drawn to. */
  get range(): { near: Set<number>; long: Set<number> | null } | null {
    const { ability: a, token: t, map } = this;
    if (!a || !t || !a.range) return null;
    return this.memo('range', [map.terrain, map.walls, t.x, t.y, t.size, a], () => {
      const seen = sight(map, t);
      const free = (feet: number) => new Set([...within(map, t, feet)].filter((i) => seen.has(i)));
      return { near: free(a.range!), long: a.long ? free(a.long) : null };
    });
  }
  /** The area being aimed or drawn, with its squares and the tokens in it. */
  get area(): { placed: Placed; squares: Set<number>; hit: MapToken[]; text: string; far: boolean } | null {
    const map = this.shown;
    const f = map.feetPerSquare;
    const make = (placed: Placed, text: string, own: string, far = false) => {
      const squares = covered(
        map,
        this.memo('edges', [map.walls, map.width], () => edgesOf(map)),
        placed,
      );
      const there = new Set(this.inPlay.tokens.map((o) => o.id));
      const hit = caught(map, squares, own).filter((o) => there.has(o.id));
      return { placed, squares, hit, text, far };
    };
    const t = this.token;
    if (this.ability?.area && t && this.target) {
      const { ability: a, target } = this;
      return this.memo('aimed', [map, this.fight, t.x, t.y, a, target.x, target.y], () => {
        const point = atPoint(a);
        const placed = aim(a.area!, f, t, target, point);
        const middle = placed.round
          ? { x: placed.round.x0, y: placed.round.y0 }
          : { x: Math.round(placed.origin.x), y: Math.round(placed.origin.y) };
        const feet = point ? feetTo(map, t, middle) : 0;
        return make(placed, `${a.name}, ${shapeName(a.area!)}`, t.id, !!(point && a.range && feet > a.range));
      });
    }
    if (this.drawn?.do === 'area') {
      const { from, to } = this.drawn;
      return this.memo('drawn', [map, this.fight, this.areaKind, from, to], () => {
        const { placed, size } = byHand(this.areaKind, from, to);
        const kind: Kind = this.areaKind;
        return make(placed, shapeName({ kind, size: size * f, width: f }), '');
      });
    }
    return null;
  }
  /** Say who is in the area. */
  private report(aloud = false): void {
    const a = this.area;
    if (!a) return;
    const who = a.hit.map((t) => t.label || 'a token').join(', ') || 'nobody';
    this.hint(
      `${a.text}: ${a.squares.size} squares, ${who}.${a.far ? ' That point is out of range.' : ''}`,
      aloud,
    );
    this.changed('state');
  }
  say(): void {
    const a = this.ability;
    this.hint(
      a?.area
        ? 'Point to aim, press to hold it there. Arrow keys aim too. Escape ends it.'
        : a
          ? 'The marked squares are in reach or range. Escape ends it.'
          : helpOf(toolOf(this.tool), this.kind),
    );
  }

  // ---- drawing over the ground --------------------------------------------------------------------------------

  private squares(
    ctx: CanvasRenderingContext2D,
    name: string,
    set: Set<number>,
    px: number,
    fill: string,
    line = '',
  ) {
    const { width } = this.map;
    const { inner, edge } = this.memo(name, [set, width], () => shapeOf(set, width));
    ctx.save();
    ctx.scale(px, px);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(inner);
    }
    if (line) {
      ctx.strokeStyle = 'rgba(20,12,24,.65)';
      ctx.lineCap = 'round';
      ctx.lineWidth = 4 / px;
      ctx.stroke(edge);
      ctx.strokeStyle = line;
      ctx.lineWidth = 2 / px;
      ctx.stroke(edge);
    }
    ctx.restore();
  }

  private paint(ctx: CanvasRenderingContext2D, px: number): void {
    const map = this.shown;
    const { seen, range, area, picked } = this;
    if (this.players) drawFog(ctx, map, px, DARK, SHADE);
    else {
      const view = this.view(this.map);
      const now = view ? this.memo('now', [view], () => ({ seen: writeSeen(view) })) : undefined;
      drawFog(ctx, map, px, 'rgba(16,10,34,.55)', 'rgba(16,10,34,.3)', now);
    }
    if (seen) {
      const { inner } = this.memo('unseen', [seen, map.width, map.height], () => {
        const all = new Set<number>();
        for (let i = 0; i < map.width * map.height; i++) if (!seen.has(i)) all.add(i);
        return shapeOf(all, map.width);
      });
      ctx.save();
      ctx.scale(px, px);
      ctx.fillStyle = 'rgba(12,8,24,.6)';
      ctx.fill(inner);
      ctx.restore();
    }
    const go = this.reach;
    if (go && go.ends.size > 1) this.squares(ctx, 'go', go.covers, px, 'rgba(70,150,255,.24)', '#9fd0ff');
    if (range?.long) this.squares(ctx, 'long', range.long, px, 'rgba(242,194,48,.08)', '#c9ae5c');
    if (range) this.squares(ctx, 'near', range.near, px, area ? '' : 'rgba(242,194,48,.16)', '#ffdf70');
    if (area) {
      this.squares(
        ctx,
        'area',
        area.squares,
        px,
        area.far ? 'rgba(120,120,130,.45)' : 'rgba(235,70,40,.42)',
        '#ffb49c',
      );
      this.outline(ctx, area.placed, px);
    }
    if (picked?.kind === 'path' && map.paths?.[picked.at]) {
      ctx.save();
      ctx.scale(px, px);
      drawPath(ctx, map.paths[picked.at]!, true);
      ctx.restore();
    }
    drawTop(ctx, map, px, SMALL, {
      token: picked?.kind === 'token' ? picked.id : undefined,
      label: picked?.kind === 'label' ? picked.at : undefined,
    });
    drawMarks(ctx, map.tokens, px, marksOf(this, this.players), this.fight?.turn);
    if (area) for (const t of area.hit) this.ring(ctx, t, px, area.far ? '#ddd' : '#ff5a36');
    if (picked?.kind === 'door') this.mark(ctx, picked.line, px);
    if (picked?.kind === 'object') {
      const x = picked.at % map.width;
      this.frame(ctx, x, (picked.at - x) / map.width, 1, 1, px);
    }
    this.preview(ctx, px);
    if (this.cursor) {
      const { x, y } = this.cursor;
      ctx.save();
      for (const [c, w] of [
        ['#1d1720', 5],
        ['#f2c230', 2.5],
      ] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        if (Number.isInteger(x * 2) && !Number.isInteger(x) && !Number.isInteger(y))
          ctx.rect((x - 0.5) * px, (y - 0.5) * px, px, px);
        else ctx.arc(x * px, y * px, Math.max(7, px * 0.22), 0, 7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  private ring(ctx: CanvasRenderingContext2D, t: MapToken, px: number, colour: string): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc((t.x + t.size / 2) * px, (t.y + t.size / 2) * px, (t.size * px) / 2, 0, 7);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = colour;
    ctx.stroke();
    ctx.restore();
  }
  private outline(ctx: CanvasRenderingContext2D, a: Placed, px: number): void {
    ctx.save();
    ctx.beginPath();
    if (a.round) {
      const { x0, y0, x1, y1, r } = a.round;
      ctx.roundRect((x0 - r) * px, (y0 - r) * px, (x1 - x0 + 2 * r) * px, (y1 - y0 + 2 * r) * px, r * px);
    } else {
      for (const p of a.outline!) ctx.lineTo(p.x * px, p.y * px);
      ctx.closePath();
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (a.kind !== 'emanation') {
      ctx.beginPath();
      ctx.arc(a.origin.x * px, a.origin.y * px, 4, 0, 7);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    ctx.restore();
  }
  private frame(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    px: number,
    fill = '',
  ): void {
    ctx.save();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fillRect(x * px, y * px, w * px, h * px);
    }
    for (const [c, l] of [
      ['rgba(29,23,32,.8)', 4],
      ['#f2c230', 2],
    ] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = l;
      ctx.strokeRect(x * px, y * px, w * px, h * px);
    }
    ctx.restore();
  }
  private mark(ctx: CanvasRenderingContext2D, l: Line, px: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    for (const [c, w] of [
      ['rgba(29,23,32,.8)', Math.max(8, px * 0.3)],
      ['#f2c230', Math.max(4, px * 0.18)],
    ] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(l.x1 * px, l.y1 * px);
      ctx.lineTo(l.x2 * px, l.y2 * px);
      ctx.stroke();
    }
    ctx.restore();
  }
  private tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
    ctx.save();
    ctx.font = "800 15px 'Alegreya Sans', Candara, sans-serif";
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(29,23,32,.92)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 12, w, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  }

  /** What the next press or the current drag will do. */
  private preview(ctx: CanvasRenderingContext2D, px: number): void {
    const { map, gesture: g, tool } = this;
    if (this.drawn?.do === 'measure') {
      const { from, to } = this.drawn;
      const [a, b] = [from, to].map((p) => ({
        x: (Math.floor(p.x) + 0.5) * px,
        y: (Math.floor(p.y) + 0.5) * px,
      })) as [Point, Point];
      ctx.save();
      ctx.lineCap = 'round';
      for (const [c, w] of [
        ['#1d1720', 6],
        ['#f2c230', 3],
      ] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
      this.tag(ctx, this.farText(this.far(from, to)), (a.x + b.x) / 2, (a.y + b.y) / 2);
      return;
    }
    if (g?.do === 'path') {
      ctx.save();
      ctx.scale(px, px);
      if (g.points.length > 1) drawPath(ctx, { kind: this.path, points: tidy(g.points) });
      ctx.restore();
      return;
    }
    if (g?.do === 'box' || g?.do === 'room' || (g?.do === 'fog' && !map.kind)) {
      const b = M.boxOf(map, g.from.x, g.from.y, g.to.x, g.to.y);
      this.frame(ctx, b.x, b.y, b.w, b.h, px, 'rgba(242,194,48,.25)');
      this.tag(ctx, this.sizeText(b.w, b.h), (b.x + b.w / 2) * px, (b.y + b.h / 2) * px);
      return;
    }
    if (g?.do === 'wall') return this.mark(ctx, this.wallLine(g.from, g.to), px);
    if (g?.do === 'object') {
      const to = this.squareAt(g.to);
      if (to !== null)
        this.frame(ctx, to % map.width, Math.floor(to / map.width), 1, 1, px, 'rgba(242,194,48,.25)');
      return;
    }
    const p = this.pointer ?? this.cursor;
    if (!p || g) return;
    const at = this.squareAt(p);
    if (at === null) return;
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    if (tool === 'brush' || (tool === 'fog' && map.kind)) {
      const n = this.size;
      this.frame(ctx, Math.round(p.x - n / 2), Math.round(p.y - n / 2), n, n, px);
    } else if (tool === 'box' || tool === 'fill' || tool === 'room' || tool === 'fog')
      this.frame(ctx, x, y, 1, 1, px);
    else if (tool === 'door' || tool === 'window')
      this.mark(ctx, nearestEdge(p.x, p.y, map.width, map.height), px);
    else if (tool === 'wall') {
      const l = this.wallLine(p, p);
      this.mark(ctx, l, px);
    } else if (tool === 'object') {
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.scale(px, px);
      drawProp(ctx, this.object, M.propOf(this.object)?.turns ? this.turn : 0, x, y, px);
      ctx.restore();
    } else if (tool === 'token' && this.hand) {
      const { hand } = this;
      const one = hand.type === 'marker' || hand.type === 'party';
      const size = one ? 1 : this.space(this.sizeOf(hand));
      const t = M.settle(map, { id: '', x: 0, y: 0, size, label: '' }, p.x - size / 2, p.y - size / 2);
      ctx.save();
      ctx.globalAlpha = 0.6;
      drawToken(
        ctx,
        { ...t, ...(one ? { party: hand.type === 'party' } : { ref: hand as MapToken['ref'] }) },
        px,
      );
      ctx.restore();
    } else if (tool === 'label') {
      ctx.save();
      ctx.globalAlpha = 0.6;
      drawLabel(
        ctx,
        { x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2, text: 'Label' },
        px,
        SMALL,
        false,
        this.kind,
      );
      ctx.restore();
    }
  }
  private sizeOf(hand: { type: 'character' | 'monster'; id: string }): string {
    if (hand.type === 'monster') return this.findMonster(hand.id)?.size ?? 'Medium';
    const c = this.characters.find((x) => x.id === hand.id);
    return c ? characterSize(c) : 'Medium';
  }
}

/** The least height of text on the map, in screen pixels. */
const SMALL = 12;
const sameLine = (a: Line, b: Line) => a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;
/** Whether a stroke changed nothing, such as a token put back where it was. */
const sameMap = (a: GameMap, b: GameMap) =>
  a.terrain === b.terrain &&
  a.walls === b.walls &&
  a.paths === b.paths &&
  JSON.stringify([a.tokens, a.labels]) === JSON.stringify([b.tokens, b.labels]);

/** Squares as one shape to fill, and the lines around it. */
function shapeOf(set: Set<number>, width: number): { inner: Path2D; edge: Path2D } {
  const inner = new Path2D();
  const edge = new Path2D();
  const side = (x1: number, y1: number, x2: number, y2: number) => {
    edge.moveTo(x1, y1);
    edge.lineTo(x2, y2);
  };
  for (const i of set) {
    const x = i % width;
    const y = (i - x) / width;
    const left = x > 0 && set.has(i - 1);
    if (!left) {
      let end = x + 1;
      while (end < width && set.has(y * width + end)) end++;
      inner.rect(x, y, end - x, 1);
      side(x, y, x, y + 1);
    }
    if (!(x < width - 1 && set.has(i + 1))) side(x + 1, y, x + 1, y + 1);
    if (!set.has(i - width)) side(x, y, x + 1, y);
    if (!set.has(i + width)) side(x, y + 1, x + 1, y + 1);
  }
  return { inner, edge };
}
