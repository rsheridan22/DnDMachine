// Free content only: the SRD 5.2.1 (CC-BY-4.0), plus our own summaries. See README.md for the attribution.
import characters from './data/characters.json';
import items from './data/magic-items.json';
import spellRules from './data/spell-rules.json';
import type { Item, Spell } from '../../core/src/types.ts';
export const characterData = characters;
export const srdItems = items as unknown as Item[];
/** Full rules by spell name: [rules, at higher levels, materials, trigger]. */
export const spellRulesData = spellRules as unknown as Record<string, string[]>;

type SpellRow = [
  string,
  number,
  string,
  string[],
  string,
  string,
  string,
  string,
  number,
  number,
  string,
  string,
  string,
  string,
];
/** Spells from the free rules. The ones the engine adds from other books, in our own words, are not here. */
export const srdSpells: Spell[] = (characters.spells as unknown as SpellRow[]).map((s) => ({
  id: 'srd-' + s[0].toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  v: 1,
  source: 'srd',
  name: s[0],
  level: s[1],
  school: s[2],
  classes: s[3],
  time: s[4],
  range: s[5],
  components: s[6],
  duration: s[7],
  concentration: !!s[8],
  ritual: !!s[9],
  damage: s[10],
  save: s[11],
  attack: s[12],
  summary: s[13],
}));
