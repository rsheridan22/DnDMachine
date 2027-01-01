// The adventure beside the map: the scenes of this map, who is in them, and notes for today's session.
import type { Campaign, Scene } from '@dnd/core';
import { withCampaign } from '../shared/campaign.ts';
import { esc } from '../shared/html.ts';
import { aloud, facts, labelOf, npcsOf, prose, sceneName, sceneOf, today } from '../shared/story.ts';
import type { Studio } from './studio.ts';

function scene(c: Campaign, s: Scene, where: string, studio: Studio): string {
  const fight = studio.encounters.find((e) => e.id === s.encounterId);
  const bring =
    fight && !studio.map.kind
      ? `<button type="button" id="${where}-bring-${esc(s.id)}" data-a="bring" data-v="${esc(s.id)}">Bring in ${esc(fight.monsters.map((m) => `${m.count > 1 ? `${m.count} × ` : ''}${m.changes?.name ?? m.monster?.name ?? studio.findMonster(m.id)?.name ?? '…'}`).join(', '))}</button>`
      : '';
  const people = npcsOf(c, s)
    .map(
      (n) =>
        `<details class="npc" data-d="${where}-${esc(s.id)}-${esc(n.id)}"><summary><b>${esc(n.name)}</b>${n.role ? ` <small>${esc(n.role)}</small>` : ''}</summary>${prose(n.look)}${n.facts.length ? `<h5>What they know</h5>${facts(n, `${where}-${esc(s.id)}`)}` : ''}${n.notes ? `<h5>Only for you</h5>${prose(n.notes)}` : ''}</details>`,
    )
    .join('');
  return `<div class="story">${aloud(s.read ?? '')}${prose(s.notes)}${people ? `<h5>Who is here</h5>${people}` : ''}${bring}${!s.read && !s.notes && !people ? '<p class="dim">Nothing is written for it yet.</p>' : ''}<label class="tick"><input type="checkbox" id="${where}-done-${esc(s.id)}" data-i="scene-done" data-v="${esc(s.id)}"${s.done ? ' checked' : ''}> Played</label></div>`;
}

/** The scene that a label stands for, above the fields to change the label. */
export function labelStory(c: Campaign | null, s: Studio, text: string): string {
  const found = c && sceneOf(c, s.map.id, text);
  return found
    ? `<div id="label-story"><h3>${esc(sceneName(c, found))}</h3>${scene(c, found, 'l', s)}</div>`
    : '';
}

export function storyTab(c: Campaign, s: Studio): string {
  const here = c.scenes.filter((x) => x.mapId === s.map.id);
  const next = here.find((x) => !x.done)?.id;
  const log = c.sessions.at(-1);
  const page = esc(withCampaign(`../campaigns/index.html?id=${encodeURIComponent(c.id)}`, c.id));
  return `<h3>${esc(c.name)}</h3><label>Notes from today<textarea id="story-log" data-i="story-log" rows="4" placeholder="What happened, who they met, what you promised">${esc(log?.date === today() ? log.text : '')}</textarea></label><p class="dim small">Kept in the campaign’s session log. Players never see this page.</p>${
    here.length
      ? `<h4>On this map</h4>${here
          .map((x) => {
            const at = labelOf(c, s.map, x);
            return `<details data-d="st-${esc(x.id)}" class="${x.done ? 'done' : ''}"${x.id === next ? ' open' : ''}><summary>${esc(sceneName(c, x))}</summary>${at ? `<button type="button" id="scene-at-${esc(x.id)}" data-a="scene-at" data-v="${esc(x.id)}">Show on the map</button>` : ''}${scene(c, x, 's', s)}</details>`;
          })
          .join(
            '',
          )}<p class="dim small">A label with the number or title of a scene shows its text when you select it.</p>`
      : '<p>No scene uses this map yet. Choose the map in a scene on the campaign page, and its text shows here.</p>'
  }<a class="btn" href="${page}">Open the campaign</a>`;
}
