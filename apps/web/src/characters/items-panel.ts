// Magic items on the character: choosing them, switching them on, and what they do.
import { srdItems } from '@dnd/content';
import {
  describeEffect,
  findItem,
  itemName,
  itemOf,
  type Attack,
  type CarriedItem,
  type Character,
  type Item,
  type Sheet,
} from '@dnd/core';
import { carry, newerOf } from '../items/carry.ts';
import { esc, rulesHtml } from '../shared/html.ts';

type Button = (
  action: string,
  value: unknown,
  pressed: boolean | null,
  body: string,
  extra?: string,
) => string;
type Queries = Record<string, any>;

const nameOf = (x: CarriedItem) => {
  const item = itemOf(x);
  return item ? itemName(item, x.base ?? item.bases[0]) : x.id;
};
export const carriedText = (c: Character) => c.carried.map(nameOf).join(', ');

/** Items from the item designer, which the search offers next to the free rules. */
let own: Item[] = [];
export const setOwn = (items: Item[]): void => void (own = items);

export function addItem(c: Character, sheet: Sheet, id: string): void {
  const item = findItem(id) ?? own.find((i) => i.id === id);
  if (item) c.carried.push(carry(c, sheet, item));
}
/** The designer's version of a carried item, when it is not the one this character has. */
export const newest = (x: CarriedItem): Item | undefined => newerOf(x, own);

export function itemsPanel(c: Character, sheet: Sheet, q: Queries, B: Button): string {
  const { attuned, attuneMax, idle } = sheet.magic;
  const rows = c.carried.map((x, i) => {
    const item = itemOf(x);
    const why = idle.find((z) => z.at === i)?.why;
    const name = nameOf(x);
    const label = `aria-label="${esc(name)}`;
    return `<div class="mi${why ? ' off' : ''}"><p><b>${esc(name)}</b> <small class="dim">${item ? esc(`${item.rarity === 'Varies' ? '' : `${item.rarity} `}${item.type}`) : ''}</small></p>
 <div class="mic">${item && item.bases.length > 1 ? `<select data-mb="${i}" id="mb-${i}" ${label}: which kind">${item.bases.map((b) => `<option ${b === x.base ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : ''}${B('mworn', i, x.worn, 'In use', `${label}: in use"`)}${item?.attunement ? B('matt', i, x.attuned, 'Attuned', `${label}: attuned"`) : ''}${B('mrm', i, null, 'Remove', `${label}: remove"`)}</div>
 ${newest(x) ? `<p class="newer">You have changed this item since. ${B('mnew', i, null, 'Update to the newest version', `aria-label="Update ${esc(name)} to the newest version"`)}</p>` : ''}
 ${why ? `<p class="why">No effect now: ${esc(why[0]!.toLowerCase() + why.slice(1))}.</p>` : ''}
 ${item?.effects.length ? `<ul>${item.effects.map((e) => `<li>${esc(describeEffect(e))}</li>`).join('')}</ul>` : '<p class="dim">Changes no numbers on the sheet.</p>'}
 ${item?.text ? `<details data-d="mi${i}" ${q[`d:mi${i}`] ? 'open' : ''}><summary>Full rules<span class="vh"> for ${esc(name)}</span></summary>${rulesHtml(item.text)}</details>` : ''}</div>`;
  });
  return `<section class="grp"><h3>Magic items <span class="cnt">Attuned to ${attuned} of ${attuneMax}</span></h3>${rows.join('')}
 <p class="dim">Items in use change your sheet by themselves. Ask your DM before adding one.</p>
 <div class="row"><label>Search ${srdItems.length} magic items${own.length ? ` and ${own.length} of your own` : ''}<input type="search" id="q-magic" data-q="magic" value="${esc(q.magic)}" placeholder="Ring, cloak, legendary…"></label></div><div id="g-magic">${itemSearch(q, B)}</div><p style="margin-top:12px"><a href="../items/index.html">Design your own item</a></p></section>`;
}

export function itemSearch(q: Queries, B: Button): string {
  const words = String(q.magic ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const found = [...own, ...srdItems].filter((i) => {
    const s =
      `${i.name} ${i.type} ${i.rarity} ${i.attunement ? 'attunement' : ''} ${i.source === 'srd' ? '' : 'yours homebrew'}`.toLowerCase();
    return words.every((w) => s.includes(w));
  });
  const shown = q.mall ? found : found.slice(0, 12);
  if (!found.length) return '<p class="dim">Nothing matches that search.</p>';
  const more = found.length - shown.length;
  return `<div class="chips" style="margin-top:12px">${shown.map((i) => B('madd', i.id, null, `<b>${esc(i.name)}</b><small>${esc([i.source === 'srd' ? '' : 'Yours', i.type, i.rarity === 'Varies' ? '' : i.rarity, i.attunement ? 'attunement' : ''].filter(Boolean).join(' · '))}</small>`)).join('')}</div>${more ? `<p style="margin-top:10px">${B('mmore', '', null, `Show all ${found.length}`)}</p>` : ''}`;
}

const extras = ({ magic }: Sheet): [string, string][] => {
  const speeds = Object.entries(magic.speeds).map(([k, v]) => `${k} ${v} ft.`);
  return (
    [
      ['Advantage', magic.advantage.map((a) => `${a.on} (${a.from})`).join('; ')],
      ['Immune to', magic.immune.join(', ')],
      ['Vulnerable to', magic.vulnerable.join(', ')],
      ['Other speeds', speeds.join(', ')],
    ] as [string, string][]
  ).filter(([, v]) => v);
};

/** Extra damage from a magic weapon, for example " plus 2d6 fire while it is ablaze". */
export const attackNotes = (a: Attack): string =>
  (a.more ?? []).map((m) => ` plus ${m.dice} ${m.type.toLowerCase()}${m.when ? ` ${m.when}` : ''}`).join('');

export function magicSheet(sheet: Sheet): string {
  const more = extras(sheet);
  if (!sheet.magic.active.length && !more.length) return '';
  return `<section class="grp"><h3>${sheet.magic.active.length ? 'Magic items in use' : 'Always on'}</h3><dl>${sheet.magic.active.map((x) => `<div><dt>${esc(x.name)}</dt><dd>${esc(x.effects.join('. ')) || 'Changes no numbers.'}</dd></div>`).join('')}${more
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`)
    .join('')}</dl></section>`;
}

/** The same for the printout: one [heading, text] pair for each item, those not in use last. */
export const magicPage = (sheet: Sheet): [string, string][] => [
  ...sheet.magic.active.map((x): [string, string] => [x.name, x.effects.join('. ')]),
  ...extras(sheet),
  ...sheet.magic.idle.map((x): [string, string] => [x.name, `(${x.why.toLowerCase()})`]),
];
