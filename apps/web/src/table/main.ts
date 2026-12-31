// The party screen: it draws what the DM's map sends, and has nothing to press. See shared/screen.ts for what that is.
import { readMap, type GameMap } from '@dnd/core';
import { drawTop } from '../maps/draw.ts';
import { seenBox } from '../maps/fog.ts';
import { DARK, drawFog, SHADE } from '../maps/fog-draw.ts';
import { drawMarks } from '../maps/marks.ts';
import { Stage } from '../maps/stage.ts';
import { screen } from '../shared/host.ts';
import { esc } from '../shared/html.ts';
import { put } from '../shared/put.ts';
import { rowsOf, type SentMap, type SentNow } from '../shared/screen.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let now: SentNow | null = null;
let map: GameMap | null = null;
let view: { seen: string } | undefined;
let kept: { key: string; map: GameMap } | null = null;

const stage = new Stage(
  $<HTMLCanvasElement>('map'),
  { press: () => false, drag() {}, release() {}, cancel() {}, hover() {} },
  (ctx, { scale }) => {
    if (!map || !now) return;
    drawFog(ctx, map, scale, DARK, SHADE, view);
    // Names stay readable from across the room.
    drawTop(ctx, map, scale, 16);
    drawMarks(ctx, map.tokens, scale, now.marks, now.fight?.turn);
  },
);

function turns(f: NonNullable<SentNow['fight']>): string {
  const secret = !f.order.some((x) => x.id === f.turn);
  return `<b class="round">Round ${Number(f.round)}</b>${secret ? '<b class="secret">A monster’s turn</b>' : ''}<ol>${f.order
    .map(
      (x) =>
        `<li class="${x.side === 'party' ? 'party' : 'foes'}${x.dead ? ' dead' : ''}"${x.id === f.turn ? ' aria-current="true"' : ''}><i>${x.initiative === null ? '?' : Number(x.initiative)}</i><span><b>${esc(x.name)}</b>${x.lines.map((l) => `<small>${esc(l)}</small>`).join('')}</span></li>`,
    )
    .join('')}</ol>`;
}

function show(sent?: SentMap, next?: SentNow): void {
  const on = !!next?.mapId;
  if (on && kept?.key !== next.key) {
    // The two halves arrive one after the other. Until both are here, the screen stays as it was.
    if (sent?.key !== next.key) return;
    kept = { key: sent.key, map: readMap(sent.map) };
  }
  now = on ? next : null;
  document.body.classList.toggle('on', on);
  $('wait').hidden = on;
  $('shown').hidden = !on;
  if (!now || !kept) {
    map = null;
    return;
  }
  const { fight } = now;
  $('turns').hidden = !fight || now.dark;
  if (fight) put($('turns'), turns(fight));
  $('curtain').hidden = !now.dark;
  $('curtain').firstElementChild!.textContent = now.words;
  const tokens = readMap({ ...kept.map, terrain: [], walls: [], labels: [], tokens: now.tokens }).tokens;
  map = { ...kept.map, tokens };
  if (now.view !== view?.seen) view = now.view ? { seen: now.view } : undefined;
  stage.only = (now.area === 'seen' ? seenBox(map) : now.area) ?? { x: 0, y: 0, w: map.width, h: map.height };
  stage.setMap(map, now.grid);
  stage.fit();
  document
    .querySelector('#turns [aria-current]')
    ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

screen.watch(
  (rows) => {
    $('lost').hidden = true;
    const { map, now } = rowsOf(rows);
    show(map, now);
  },
  () => ($('lost').hidden = false),
);

// The menu and the button go away while nobody touches the screen.
let idle = 0;
function touched(): void {
  document.body.classList.add('awake');
  clearTimeout(idle);
  idle = window.setTimeout(() => document.body.classList.remove('awake'), 3500);
}
for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, touched);
if (document.fullscreenEnabled) $('full').hidden = false;
$('full').onclick = () =>
  void (
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  ).catch(() => ($('full').hidden = true));
document.addEventListener(
  'fullscreenchange',
  () => ($('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'),
);

/** Keep the screen from going to sleep, where the browser allows it. */
async function stayAwake(): Promise<void> {
  if (document.visibilityState === 'visible') await navigator.wakeLock?.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', () => void stayAwake());
void stayAwake();
void document.fonts?.ready.then(() => stage.redraw());
