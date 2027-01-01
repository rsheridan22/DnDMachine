// Turns a typed or pasted outline into scenes. No page code.
import { newId, type Npc, type Scene } from '@dnd/core';

const LONG = 90;
/** One scene for each line, without its number or bullet. A long line keeps its first sentence as the title. */
export function readOutline(text: string): Scene[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•–]|\(?\d{1,3}[.):])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 200)
    .map((line) => {
      const scene = { id: newId('scene'), title: line, notes: '' };
      if (line.length <= LONG) return scene;
      const end = /^.{8,90}?[.!?:](?=\s)/.exec(line)?.[0];
      const title = end ?? `${line.slice(0, LONG).replace(/\s+\S*$/, '')}…`;
      return {
        ...scene,
        title: title.replace(/[.:]$/, ''),
        notes: end ? line.slice(end.length).trim() : line,
      };
    });
}

/** One NPC for each line: the name, and after a comma or dash who they are. */
export const readNpcs = (text: string): Npc[] =>
  text
    .split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•–]|\(?\d{1,3}[.):])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 100)
    .map((line) => {
      const [, name = line, role = ''] = /^(.+?)(?:,\s+|:\s+|\s+[–—-]\s+)(.+)$/.exec(line) ?? [];
      return {
        id: newId('npc'),
        name: name.slice(0, 120),
        role: role.slice(0, 300),
        look: '',
        facts: [],
        notes: '',
      };
    });

/** Move one up (-1) or down (1). */
export function move<T extends { id: string }>(list: T[], id: string, by: -1 | 1): T[] {
  const at = list.findIndex((x) => x.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[at], next[to]] = [next[to]!, next[at]!];
  return next;
}
