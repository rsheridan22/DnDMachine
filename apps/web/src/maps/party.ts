// The DM's side of the party screen: what is sent to it, and the box with its buttons.
import { newId, type GameMap } from '@dnd/core';
import { inArtifact, screen } from '../shared/host.ts';
import { esc } from '../shared/html.ts';
import { nothing, rowsOf, type SentNow } from '../shared/screen.ts';
import { publicFight } from './fight-panel.ts';
import { button, check } from './panels.ts';
import type { Studio } from './studio.ts';

export class PartyScreen {
  /** Whether the box with the buttons is open. */
  open = false;
  state: 'sent' | 'sending' | 'failed' = 'sent';
  private now: SentNow = nothing;
  /** The map as it was last sent, as text. */
  private map = '';
  private last = '';
  private busy = false;
  private again = false;

  /** Something about sending changed. */
  constructor(private changed: () => void) {}

  shows(s: Studio): boolean {
    return this.now.mapId === s.map.id;
  }
  /** The party sees a map that is not the one open here. */
  elsewhere(s: Studio): boolean {
    return !!this.now.mapId && !this.shows(s);
  }
  get text(): string {
    return this.now.words;
  }
  get dark(): boolean {
    return this.now.dark;
  }
  /** Carry on with what was shown before the page was loaded. */
  async load(s: Studio): Promise<void> {
    if (this.now.mapId || this.busy) return;
    const { now } = rowsOf(await screen.read().catch(() => []));
    if (!now?.mapId || this.now.mapId || this.busy) return;
    this.now = { ...nothing, ...now };
    if (this.shows(s)) s.showMonsters = this.now.monsters;
  }
  start(s: Studio): void {
    // A curtain that is down stays down, so that the next map can be made ready behind it.
    const { dark, words } = this.now;
    this.now = { ...nothing, dark, words, mapId: s.map.id, area: s.map.fog ? 'seen' : null };
    this.send(s);
  }
  async stop(): Promise<void> {
    this.now = nothing;
    this.map = this.last = '';
    try {
      await screen.put({ ...nothing });
      this.state = 'sent';
    } catch {
      this.state = 'failed';
    }
    this.changed();
  }
  /** Stop when this map is the one shown, because it is being deleted. */
  async gone(mapId: string): Promise<void> {
    if (this.now.mapId === mapId) await this.stop();
  }
  curtain(s: Studio, dark: boolean): void {
    this.now = { ...this.now, dark };
    this.send(s);
  }
  words(s: Studio, words: string): void {
    this.now = { ...this.now, words: words.slice(0, 200) };
    this.send(s);
  }
  area(s: Studio, area: SentNow['area']): void {
    this.now = { ...this.now, area };
    this.send(s);
  }

  /** Send what changed. While something is on its way, the newest state waits for it. */
  send(s: Studio): void {
    if (!this.shows(s)) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    const { map, tokens, view } = this.picture(s);
    const mapText = JSON.stringify(map);
    const newMap = mapText !== this.map;
    const { fight, marks } = publicFight(s);
    // A change of size can leave the part to show outside the map.
    const a = this.now.area;
    const area = a === 'seen' || (a && a.x < map.width && a.y < map.height) ? a : null;
    const now: SentNow = {
      ...this.now,
      key: newMap ? newId('sent') : this.now.key,
      monsters: s.showMonsters,
      grid: s.grid,
      area,
      view,
      tokens,
      marks,
      fight,
    };
    const text = JSON.stringify({ ...now, key: '' });
    if (!newMap && text === this.last) return;
    this.busy = true;
    this.state = 'sending';
    void (async () => {
      try {
        if (newMap) await screen.put({ id: 'map', key: now.key, map });
        await screen.put({ ...now });
        // Unless something else was asked for meanwhile, such as to stop.
        if (this.now.mapId === now.mapId) {
          this.now = { ...this.now, key: now.key };
          this.map = mapText;
          this.last = text;
        }
        this.state = 'sent';
      } catch {
        this.state = 'failed';
      }
      this.busy = false;
      // Stopping while something was on its way: that came after, so stop again.
      if (!this.now.mapId) return void this.stop();
      if (this.again) {
        this.again = false;
        this.send(s);
      }
      this.changed();
    })();
  }
  private picture(s: Studio): { map: GameMap; tokens: GameMap['tokens']; view: string | null } {
    const { tokens, fog, ...rest } = s.forParty;
    // What they see now changes with every step, so it goes along with the tokens.
    // The map's name can give something away.
    const { now, ...kept } = fog ?? { seen: '', sight: 'line' };
    return {
      map: { ...rest, name: 'Map', tokens: [], ...(fog ? { fog: kept } : {}) },
      tokens,
      view: now?.seen ?? null,
    };
  }
}

export function partyBox(s: Studio, p: PartyScreen): string {
  if (!p.open) return '';
  const head = `<div class="end2 row"><h3>Party screen</h3>${button('party-box', '', '×', null, 'class="x" aria-label="Close"')}</div>`;
  const how = inArtifact
    ? '<p class="small">On the other device, sign in to the same Claude account, open this page and choose <b>Party screen</b> in the menu.</p>'
    : `<p class="small"><a href="../table/index.html" target="_blank" id="party-link">Open the party screen</a> in a second window of this browser, and drag it to the projector or TV.</p>`;
  const fog = `<div class="chips">${button('fog-tool', '', s.map.fog ? 'Fog of war: on' : 'Fog of war: off')}</div>`;
  if (!p.shows(s))
    return `${head}${p.elsewhere(s) ? '<p id="party-state"><b>The party still sees another map.</b></p>' : ''}<p>Players see this map without secret doors, secret labels or anything you hide.</p>${fog}${how}${check('monsters', 'Show monsters and markers', s.showMonsters, 'data-i="monsters"')}<div class="chips">${button('party-start', '', 'Show this map', null, 'class="pri"')}${p.elsewhere(s) ? button('party-stop', '', 'Stop showing') : ''}</div>`;
  const status = {
    sent: p.dark ? 'The curtain is down.' : 'The party sees this map.',
    sending: 'Sending…',
    failed: 'The last change could not be sent. It is tried again with your next one.',
  }[p.state];
  return `${head}<p role="status" id="party-state">${status}</p><div class="chips">${button('party-dark', '', p.dark ? 'Lift the curtain' : 'Drop the curtain', null, 'class="pri"')}</div><label>Words on the curtain<input id="party-words" data-i="party-words" maxlength="200" value="${esc(p.text)}" autocomplete="off"></label><h4>What they see</h4><div class="chips">${button('party-area', 'mine', 'Only what I see now')}${s.map.fog ? button('party-area', 'seen', 'What they discovered') : ''}${button('party-area', '', 'The whole map')}</div>${fog}${check('monsters', 'Show monsters and markers', s.showMonsters, 'data-i="monsters"')}<p class="small dim">To keep one creature secret, select it and tick “Hidden from the party”.</p>${how}<div class="chips">${button('party-stop', '', 'Stop showing')}</div>`;
}
