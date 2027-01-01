// How the text of an adventure is shown, on the campaign page and beside the map. No page code.
import type { Campaign, GameMap, Npc, Scene } from '@dnd/core';
import { esc } from './html.ts';

/** Written text as HTML. An empty line starts a paragraph, "- " a list and "## " a heading, and ** makes it bold. */
export function prose(text: string): string {
  const inline = (s: string) => esc(s).replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>');
  return text
    .split(/\n\s*\n/)
    .map((block) => {
      let html = '';
      let plain: string[] = [];
      let items: string[] = [];
      const flush = () => {
        if (plain.length) html += `<p>${plain.join('<br>')}</p>`;
        if (items.length) html += `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
        plain = [];
        items = [];
      };
      for (const line of block.split('\n')) {
        const item = /^\s*[-•*]\s+(.+)/.exec(line);
        const head = /^#{1,4}\s+(.+)/.exec(line);
        if ((item ? plain : items).length || head) flush();
        if (head) html += `<h5>${inline(head[1]!)}</h5>`;
        else if (item) items.push(inline(item[1]!));
        else if (line.trim()) plain.push(inline(line.trim()));
      }
      flush();
      return html;
    })
    .join('');
}

/** What to read to the players, in a box that stands out. */
export const aloud = (text: string): string =>
  text.trim() ? `<div class="aloud"><small>Read aloud</small>${prose(text)}</div>` : '';

/** "12. The cellar", or only the title when neither the scene nor its place in the list gives a number. */
export function sceneName(c: Campaign, s: Scene): string {
  const title = s.title || 'Untitled scene';
  if (s.key) return `${s.key}. ${title}`;
  // Beside numbers from a book, our own would only confuse.
  return c.scenes.some((x) => x.key) ? title : `${c.scenes.indexOf(s) + 1}. ${title}`;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The scene that a label on a map stands for: "12" and "12A" both mean scene 12, and a name means the same title. */
export function sceneOf(c: Campaign, map: string, label: string): Scene | undefined {
  if (!label.trim()) return undefined;
  const here = c.scenes.filter((s) => s.mapId === map);
  const number = /^\s*([a-z]?\d+)\s*[a-z]?\s*$/i.exec(label)?.[1];
  return (
    here.find((s) => s.key && same(s.key, label)) ??
    here.find((s) => s.key && number && same(s.key, number)) ??
    here.find((s) => same(s.title, label)) ??
    c.scenes.find((s) => same(s.title, label))
  );
}
/** Where a scene is on its map. */
export const labelOf = (c: Campaign, map: GameMap, s: Scene): GameMap['labels'][number] | undefined =>
  map.labels.find((l) => sceneOf(c, map.id, l.text) === s);

export const npcsOf = (c: Campaign, s: Scene): Npc[] =>
  (s.npcs ?? []).flatMap((id) => c.npcs.find((n) => n.id === id) ?? []);

/** What someone knows. A tick means that the party has found it out. */
export const facts = (n: Npc, where: string): string =>
  n.facts.length
    ? `<ul class="facts">${n.facts
        .map(
          (f) =>
            `<li${f.told ? ' class="told"' : ''}><label class="tick"><input type="checkbox" id="${where}-${esc(f.id)}" data-i="told" data-v="${esc(n.id)}" data-f="${esc(f.id)}"${f.told ? ' checked' : ''}> <span>${esc(f.text)}</span></label></li>`,
        )
        .join('')}</ul>`
    : '';
export const tell = (c: Campaign, npc: string, fact: string, told: boolean): Campaign => ({
  ...c,
  npcs: c.npcs.map((n) =>
    n.id === npc
      ? { ...n, facts: n.facts.map((f) => (f.id === fact ? { ...f, told: told || undefined } : f)) }
      : n,
  ),
});
/** Typed lines as facts. A line that was there before keeps its tick, and so does one that was only reworded. */
export function readFacts(lines: string, old: Npc['facts'], id: () => string): Npc['facts'] {
  const texts = lines
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s+/, '').trim())
    .filter(Boolean);
  const left = old.filter((f) => !texts.includes(f.text));
  const used = new Set<string>();
  return texts.map((text, i) => {
    const before =
      old.find((f) => f.text === text && !used.has(f.id)) ??
      (left.includes(old[i]!) && !used.has(old[i]!.id) ? old[i] : undefined);
    if (before) used.add(before.id);
    return before ? { ...before, text } : { id: id(), text };
  });
}

/** Write in today's entry of the session log, and start one when there is none. */
export function logToday(c: Campaign, date: string, id: string, text: string): Campaign {
  const last = c.sessions.at(-1);
  if (last?.date === date)
    return { ...c, sessions: c.sessions.map((s) => (s === last ? { ...s, text } : s)) };
  return text.trim() ? { ...c, sessions: [...c.sessions, { id, date, text }] } : c;
}
/** The day where the user is, as YYYY-MM-DD. */
export const today = (): string => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
