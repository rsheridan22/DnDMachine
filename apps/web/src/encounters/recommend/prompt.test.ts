import { expect, test } from 'vitest';
import { srdMonsters } from '@dnd/content/monsters';
import { readPrompt, type Understood } from './prompt.ts';

const names = new Map(srdMonsters.map((m) => [m.id, m.name]));
/** One line for each reading, so a wrong one is easy to see. */
function line(u: Understood): string {
  const party = u.party.map((p) => `${p.cls || 'any'} ${p.level ?? '?'}`).join(', ');
  const parts = [
    party,
    u.aim ?? '',
    u.shape === 'any' ? '' : u.shape,
    ...u.types.map((x) => `type:${x}`),
    ...u.families.map((x) => `family:${x}`),
    ...u.places.map((x) => `place:${x}`),
    ...u.include.map((x) => `has:${x.count ? `${x.count} ` : ''}${x.label}`),
    ...[...u.not.types.map((x) => `type:${x}`), ...u.not.ids.map((x) => names.get(x))].map((x) => `not:${x}`),
    u.unknown.length ? `?? ${u.unknown.join(' ')}` : '',
  ];
  return parts.filter(Boolean).join(' | ');
}
const CASES: [string, string][] = [
  [
    '4 level 5 characters: a fighter, monk, druid and wizard. Hard fight, undead in a crypt, one boss with minions',
    'fighter 5, monk 5, druid 5, wizard 5 | high | boss | type:undead | place:crypt',
  ],
  [
    'four 5th-level PCs, deadly encounter with gnolls',
    'any 5, any 5, any 5, any 5 | high | family:gnolls | has:gnoll',
  ],
  [
    'party of 3 at level 2, easy, goblins in the forest',
    'any 2, any 2, any 2 | low | family:goblinoids | place:forest | has:goblin',
  ],
  ['levels 3, 4 and 5, medium difficulty, no dragons', 'any 3, any 4, any 5 | moderate | not:type:dragon'],
  [
    '2 level 5 fighters and a level 4 rogue vs a red dragon',
    'fighter 5, fighter 5, rogue 4 | has:1 red dragon',
  ],
  [
    'Barbarian 6, bard 5, cleric 6 fighting 3 ogres',
    'barbarian 6, bard 5, cleric 6 | family:hill-giants | has:3 ogre',
  ],
  [
    'a wizard, a cleric and two rogues, level 8, horde of zombies',
    'wizard 8, cleric 8, rogue 8, rogue 8 | horde | family:dead | has:zombie',
  ],
  [
    '5 players level 10. Something brutal in a volcano',
    'any 10, any 10, any 10, any 10, any 10 | high | place:volcano',
  ],
  ['solo level 3 rogue against a werewolf', 'rogue 3 | family:wolves | has:1 werewolf'],
  ['level 7 party, sea monsters, not too hard', 'any 7, any 7, any 7, any 7 | moderate | family:sea'],
  [
    'two heroes of level 12, two trolls and a hag, swamp',
    'any 12, any 12 | family:trolls | family:hags | place:swamp | has:2 troll | has:1 hag',
  ],
  [
    '3 level 1 characters, no undead or beasts, city',
    'any 1, any 1, any 1 | place:city | not:type:undead | not:type:beast',
  ],
  ['2 PCs level 11 with a lich boss alone', 'any 11, any 11 | solo | family:dead | has:1 lich'],
  [
    'two characters at level 4 and one at level 3, bandits ambush on the road',
    'any 4, any 4, any 3 | family:outlaws | place:road | has:bandit',
  ],
  [
    'my party of two level 9 adventurers wants a hard dragon fight without kobolds',
    'any 9, any 9 | high | type:dragon | not:Kobold Warrior',
  ],
  [
    'Easy fight for 2 level 2 characters with purple flumphs and wolves',
    'any 2, any 2 | low | family:wolves | has:wolf | ?? purple flumphs',
  ],
  ['tough fight, 2 lvl 6, a mind flayer', 'any 6, any 6 | high | ?? mind flayer'],
  [
    'goblin boss and 6 goblin minions for 2 level 2 pcs',
    'any 2, any 2 | has:goblin boss | has:6 goblin minion',
  ],
  ['demons', 'family:demons'],
  ['4 level 5 characters', 'any 5, any 5, any 5, any 5'],
  [
    'paladin, ranger, sorcerer and warlock at 5th level; moderate; a vampire spawn and her bats in a castle',
    'paladin 5, ranger 5, sorcerer 5, warlock 5 | moderate | place:castle | has:1 vampire spawn | has:bat',
  ],
  [
    'one PC is level 4, two PCs are level 5, high difficulty, spiders',
    'any 4, any 5, any 5 | high | family:spiders | has:spider',
  ],
  [
    'wizard level 3, fighter level 3, average encounter with animated armor in a wizard’s tower',
    'wizard 3, fighter 3 | moderate | place:tower | has:animated armor',
  ],
  [
    'level 5 druid, level 5 monk, level 6 fighter. Medium. Gnolls, waves',
    'druid 5, monk 5, fighter 6 | moderate | horde | family:gnolls | has:gnoll',
  ],
  ['2x level 5, hard, evil druid in the woods', 'any 5, any 5 | high | place:forest | has:evil druid'],
  [
    'A group of 2 fifth level characters exploring an old tomb. Not deadly. No mummies.',
    'any 5, any 5 | moderate | place:crypt | not:Mummy',
  ],
  ['', ''],
  ['make me something cool', '?? cool'],
  ['3 characters, hard', 'any ?, any ?, any ? | high'],
  ['<img src=x onerror=alert(1)>', '?? img src onerror alert 1'],
];
test.each(CASES)('reads: %s', (input, want) => {
  const u = readPrompt(input, srdMonsters);
  expect(
    line(u)
      .split(' | ')
      .map((x) => (/^\w+ (?:\d+|\?),|^any|^rogue 3/.test(x) ? x.split(', ').sort().join(', ') : x))
      .join(' | '),
  ).toBe(
    want
      .split(' | ')
      .map((x) => (/^\w+ (?:\d+|\?),|^any|^rogue 3/.test(x) ? x.split(', ').sort().join(', ') : x))
      .join(' | '),
  );
});
test('says how it read words that the rules don’t have', () => {
  expect(readPrompt('deadly fight', srdMonsters).notes[0]).toContain('stop at High');
  expect(readPrompt('level 5 party', srdMonsters).notes[0]).toContain('four were assumed');
  expect(readPrompt('99 level 5 characters', srdMonsters).party).toHaveLength(12);
});
