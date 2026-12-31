// Reads a sentence such as "4 level 5 characters, a hard fight with undead in a crypt, no vampires". There is no AI
// here: only lists of words and a few patterns. Whatever isn't in them is reported in `unknown`, never guessed at.
import type { Monster } from '@dnd/core';
import type { Level, Shape } from './suggest.ts';
import { FAMILIES, PLACES, TYPE_WORDS } from './themes.ts';
import { plural } from './traits.ts';

export interface Understood {
  /** `cls` is a class id of the rules engine, or "" when no class was named. */
  party: { cls: string; level: number | null }[];
  aim: Level | null;
  types: string[];
  families: string[];
  places: string[];
  include: { label: string; ids: string[]; count?: number }[];
  not: { types: string[]; families: string[]; ids: string[]; labels: string[] };
  shape: Shape;
  /** Words that meant nothing to the parser, in the order they were written. */
  unknown: string[];
  /** Anything the DM should know about how the words were read. */
  notes: string[];
}

const NUMBER: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  couple: 2,
  pair: 2,
  trio: 3,
};
const CLASSES: Record<string, string> = {
  barbarian: 'barbarian',
  barb: 'barbarian',
  bard: 'bard',
  cleric: 'cleric',
  druid: 'druid',
  fighter: 'fighter',
  monk: 'monk',
  paladin: 'paladin',
  pally: 'paladin',
  ranger: 'ranger',
  rogue: 'rogue',
  thief: 'rogue',
  sorcerer: 'sorcerer',
  sorceress: 'sorcerer',
  sorc: 'sorcerer',
  warlock: 'warlock',
  wizard: 'wizard',
  artificer: 'artificer',
};
const AIMS: [Level, string[]][] = [
  ['low', ['easy', 'low', 'trivial', 'light', 'simple', 'warm-up', 'warmup', 'gentle', 'quick', 'weak']],
  ['moderate', ['medium', 'moderate', 'normal', 'standard', 'average', 'fair', 'balanced']],
  [
    'high',
    [
      'hard',
      'high',
      'difficult',
      'tough',
      'challenging',
      'deadly',
      'lethal',
      'brutal',
      'punishing',
      'dangerous',
      'nasty',
      'epic',
      'climactic',
      'final',
    ],
  ],
];
const FILLER = new Set(
  `a an the of for with and or in at on to from by vs versus against fight encounter combat battle some any all my our
  their your this that these those it is are be there i we you want need would like make give me build create please some
  difficulty budget set level levels lvl lv party group team adventurers adventurer characters character heroes hero pcs pc players player
  monsters monster enemies enemy creatures creature foes foe baddies bad guys theme themed setting set place placed located
  where who which has have having plus also but then so just only very really about around roughly up inside into near under
  themselves including include includes made consisting each every one ones other others maybe perhaps kind sort type types
  lots few couple pair trio led leading leader surrounded backed supported fighting facing versus should could can not no
  nothing wizard's fighter's druid's scenario session campaign adventure something somewhere being them they out as if e g ie eg etc mix mixed evil
  thing things exploring explore wants her his its while during old big small dark deep x`
    .split(/\s+/)
    .filter(Boolean),
);
/** Meaningful words among the fillers: worth reporting when they are left over. */
const REPORT = /^(?:not|no|other|big|small|mixed)$/;

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9' -]/g, ' ');
/** The word and its plural, for matching. */
const forms = (w: string): string[] => {
  const p = plain(plural(w));
  return [...new Set([w, p, `${w}s`, ...(w.endsWith('f') ? [`${w.slice(0, -1)}ves`] : [])])];
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');

export function readPrompt(input: string, monsters: Monster[]): Understood {
  const out: Understood = {
    party: [],
    aim: null,
    types: [],
    families: [],
    places: [],
    include: [],
    not: { types: [], families: [], ids: [], labels: [] },
    shape: 'any',
    unknown: [],
    notes: [],
  };
  // Same length throughout: a part that is understood is replaced by spaces, so what is left can be reported.
  let text = ` ${input
    .slice(0, 1000)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[\n\t]/g, ' ')} `;
  // Number words become digits, padded to the same length.
  text = text.replace(/[a-z]+/g, (w, at: number) => {
    const n = NUMBER[w];
    if (
      n === undefined ||
      (/^(second|first|third|pair|couple|trio)$/.test(w) &&
        !/^[ -]*(level|lvl|of)/.test(text.slice(at + w.length)))
    )
      return w;
    return String(n).padEnd(w.length, ' ');
  });
  text = text.replace(/(\d+)(?:st|nd|rd|th)\b/g, (m, n: string) => n.padEnd(m.length));
  const blank = (at: number, n: number) => (text = text.slice(0, at) + ' '.repeat(n) + text.slice(at + n));
  const each = (re: RegExp, f: (m: RegExpExecArray) => boolean | void) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    for (let m = g.exec(text); m; m = g.exec(text)) {
      if (f(m) !== false) blank(m.index, m[0].length);
      g.lastIndex = m.index + Math.max(1, m[0].length);
    }
  };
  const oneOf = (words: string[]) =>
    `(?:${words
      .sort((a, b) => b.length - a.length)
      .map((w) => escape(w).replace(/ /g, '[ -]+'))
      .join('|')})`;

  // ---- what each name can mean, longest first
  interface Meaning {
    words: string[];
    label: string;
    type?: string;
    family?: string;
    ids?: string[];
  }
  const meanings: Meaning[] = [];
  const named = new Map<string, string[]>();
  const put = (word: string, id: string) => {
    const l = named.get(word) ?? [];
    if (!l.includes(id)) named.set(word, [...l, id]);
  };
  for (const m of monsters) {
    if (/Bat Form|Mist Form|Human Form|(?:Bear|Boar|Rat|Tiger|Wolf) Form/.test(m.name)) continue;
    const base = plain(m.name.split(',')[0]!).trim();
    put(base, m.id);
    // "a red dragon" can be of any age: the budget decides.
    const age = /^(?:adult|ancient|young) (.+)$/.exec(base) ?? /^(.+ dragon) wyrmling$/.exec(base);
    if (age) put(age[1]!, m.id);
    if (/ dragon wyrmling$/.test(base)) put('wyrmling', m.id);
    if (/^mage$/.test(base)) put('enemy wizard', m.id);
    if (/^druid$/.test(base)) (put('enemy druid', m.id), put('evil druid', m.id));
  }
  for (const [word, ids] of named) {
    if (word === 'druid' || word === 'tough') continue;
    meanings.push({ words: word === 'mummy' ? ['mummy', 'mummies'] : forms(word), label: word, ids });
  }
  for (const f of FAMILIES)
    for (const w of f.words)
      if (!named.has(w) && !CLASSES[w]) meanings.push({ words: forms(w), label: w, family: f.id });
  for (const [type, words] of Object.entries(TYPE_WORDS))
    for (const w of words)
      meanings.push({ words: type === 'undead' || type === 'fey' ? [w] : forms(w), label: w, type });
  meanings.push({ words: ['angels'], label: 'angel', family: 'heavens' });
  const lookup = new Map<string, Meaning>();
  // Names of monsters win over families, and families over types.
  for (const m of [...meanings].reverse()) for (const w of m.words) lookup.set(w, m);
  const NAMES = oneOf([...lookup.keys()]);
  const find = (w: string) => lookup.get(w.replace(/[ -]+/g, ' ')) ?? lookup.get(w);

  // ---- "no dragons or undead"
  each(
    new RegExp(
      `\\b(?:but )?(?:no|not|without(?: any)?|avoid(?:ing)?|except(?: for)?|excluding|exclude|skip|don't (?:want|use)(?: any)?|do not (?:want|use)(?: any)?|nothing with)(?: any| more)? +((?:${NAMES}(?:(?: *, *| +)(?:and |or |nor |any )?(?=${NAMES}))?)+)\\b`,
    ),
    (m) => {
      for (const w of m[1]!.matchAll(new RegExp(NAMES, 'g'))) {
        const x = find(w[0]);
        if (!x) continue;
        out.not.labels.push(w[0]);
        if (x.type) out.not.types.push(x.type);
        // "No goblins" bars the monsters called that, not the whole family table with its wolves.
        if (x.ids) out.not.ids.push(...x.ids);
        if (x.family) {
          const hits = monsters.filter((q) => new RegExp(`\\b${escape(x.label)}`, 'i').test(q.name));
          if (hits.length) out.not.ids.push(...hits.map((q) => q.id));
          else out.not.families.push(x.family);
        }
        if (x.label === 'vampire')
          out.not.ids.push(...monsters.filter((q) => /Vampire/.test(q.name)).map((q) => q.id));
      }
    },
  );

  // ---- the party
  const CLS = Object.keys(CLASSES).flatMap((c) => [c, c === 'thief' ? 'thieves' : `${c}s`]);
  const cls = (w: string) =>
    CLASSES[w] ?? CLASSES[w.replace(/ves$/, 'f')] ?? CLASSES[w.replace(/s$/, '')] ?? '';
  const LV = '(?:level|lvl|lv)s?\\.?';
  const PEOPLE =
    '(?:player characters?|characters?|adventurers?|players?|pcs?|heroes|hero|people|friends|party members|members)';
  const level = (n: string | undefined): number | null => (n ? Math.min(20, Math.max(1, +n)) : null);
  let size: number | null = null;
  let common: number | null = null;
  const push = (n: number, c: string, l: number | null) => {
    for (let i = 0; i < Math.min(12, n) && out.party.length < 12; i++) out.party.push({ cls: c, level: l });
  };
  const C = oneOf(CLS);
  each(new RegExp(`\\b(?:solo|lone|single)(?= +(?:${LV}|${C}|${PEOPLE}))`), () => {
    size = 1;
  });
  // "2 level 5 fighters", "a 3 level rogue", "level 4 wizard", "wizard 5", "fighter (level 3)"
  each(new RegExp(`\\b(?:(\\d+|an?) +)?(?:${LV}[ -]*(\\d+)|(\\d+)[ -]+${LV})[ -]+(${C})\\b`), (m) =>
    push(+(m[1] ?? 1) || 1, cls(m[4]!), level(m[2] ?? m[3])),
  );
  each(
    new RegExp(
      `\\b(?:(\\d+|an?) +)?(${C})s? *[(,]? *(?:at |of )?(?:${LV} *(\\d+)|(?<!, *)(\\d+))\\b(?! *(?:${LV}|${PEOPLE}|${C}|${NAMES}))\\)?`,
    ),
    (m) => push(+(m[1] ?? 1) || 1, cls(m[2]!), level(m[3] ?? m[4])),
  );
  each(new RegExp(`(?<!enemy |evil )\\b(?:(\\d+|an?) +)?(${C})\\b(?!')`), (m) =>
    push(+(m[1] ?? 1) || 1, cls(m[2]!), null),
  );
  // "3 level 5 characters and 1 level 4", "4 5th-level PCs", "party of 4 at level 5", "one PC is level 4"
  const groups: { n: number; level: number }[] = [];
  each(
    new RegExp(
      `\\b(\\d+) *(?:x +)?(?:${PEOPLE} *)?(?:(?:at|of|is|are|who are|being|,) *)?${LV} *(\\d+)(?:[ -]*${PEOPLE})?\\b`,
    ),
    (m) => {
      groups.push({ n: +m[1]!, level: level(m[2])! });
    },
  );
  each(new RegExp(`\\b(\\d+) +(\\d+)[ -]*${LV}(?:[ -]*${PEOPLE})?\\b`), (m) => {
    groups.push({ n: +m[1]!, level: level(m[2])! });
  });
  // "levels 3, 4 and 5"
  each(new RegExp(`\\b${LV} *((?:\\d+ *(?:,|and|&|/) *(?:and *)?)+\\d+)\\b`), (m) => {
    for (const n of m[1]!.match(/\d+/g)!) groups.push({ n: 1, level: level(n)! });
  });
  each(
    new RegExp(
      `\\b(?:party|group|team|table) of +(\\d+)(?: *${PEOPLE})?\\b|\\b(\\d+)(?:[ -]person|[ -]player|[ -]man)(?: +(?:party|group))?\\b|\\b(\\d+) *${PEOPLE}\\b`,
    ),
    (m) => {
      size = +(m[1] ?? m[2] ?? m[3])!;
    },
  );
  each(
    new RegExp(`\\b(?:all |everyone |average )?(?:at |of |is |are )?${LV} *(\\d+)\\b|\\b(\\d+)[ -]*${LV}\\b`),
    (m) => {
      common = level(m[1] ?? m[2]);
    },
  );
  const total = groups.reduce((n, g) => n + g.n, 0);
  if (out.party.length) {
    // Classes with a shared level or a list of levels: "a fighter, a monk and a wizard, level 5".
    const list = groups.flatMap((g) => Array.from({ length: Math.min(12, g.n) }, () => g.level));
    const bare = out.party.filter((p) => p.level === null);
    if (list.length === bare.length) bare.forEach((p, i) => (p.level = list[i]!));
    else {
      const all = common ?? groups[0]?.level ?? null;
      const same = groups.length === 1 && total >= out.party.length;
      for (const p of bare) p.level = all ?? out.party.find((q) => q.level)?.level ?? null;
      const wanted = same ? total : (size ?? 0);
      if (!same && total)
        for (const g of groups) if (g !== groups[0] || common !== null) push(g.n, '', g.level);
      while (out.party.length < Math.min(12, wanted)) out.party.push({ cls: '', level: all });
      if (wanted && wanted < out.party.length)
        out.notes.push(
          `You wrote ${wanted} characters but named ${out.party.length} classes. All of them were added.`,
        );
    }
  } else if (groups.length) {
    for (const g of groups) push(g.n, '', g.level);
    const s: number | null = size;
    while (s && out.party.length < Math.min(12, s) && common) out.party.push({ cls: '', level: common });
  } else if (size) push(size, '', common);
  else if (common)
    (push(4, '', common),
      out.notes.push('You gave a level but not how many characters, so four were assumed.'));
  if (Math.max(size ?? 0, total) > 12) out.notes.push('At most 12 characters can be used.');
  if (out.party.length && out.party.some((p) => p.level === null))
    out.notes.push('No level was given for some characters. Set it below.');

  // ---- how the fight is built
  const shape = (re: RegExp, s: Shape) => {
    let hit = false;
    each(re, () => {
      hit = true;
    });
    if (hit) out.shape = s;
    return hit;
  };
  const SOLO =
    /\b(?:solo (?:boss|monster|enemy|fight|creature)|(?:single|lone|1) (?:big |strong |large |powerful )?(?:monster|enemy|creature)|1 (?:big|strong|large|powerful) (?:monster|enemy|creature)|alone|by itself|no (?:minions|helpers|adds))\b/;
  const solo = shape(SOLO, 'solo');
  // "Goblin Boss" and "Goblin Minion" are monsters, so look for the plain words only outside their names.
  const outside = (m: RegExpExecArray) =>
    !/(?:goblin|tough) $/.test(text.slice(Math.max(0, m.index - 7), m.index));
  let boss = false;
  let minions = false;
  each(
    /\b(?:(?:a|an|the|1) +)?(?:big |main |strong )?(?:boss|leader|commander|villain|bbeg|chief)(?:es|s)?(?: (?:fight|monster|battle))?\b/,
    (m) => {
      if (!outside(m)) return false;
      boss = true;
    },
  );
  each(
    /\b(?:(?:a few|some|many|several|lots of|weak|weaker|smaller|\d+) +)*(?:minions?|henchmen|followers|lackeys|underlings|servants?|adds|bodyguards|helpers|mooks|thralls)\b/,
    (m) => {
      if (!outside(m)) return false;
      minions = true;
    },
  );
  if (minions) out.shape = 'boss';
  else if (boss && !solo) out.shape = 'boss';
  shape(
    /\b(?:horde|hordes|army of|mob|waves?|swarmed|lots of (?:weak )?(?:monsters|enemies|creatures)|many (?:weak )?(?:monsters|enemies|creatures)|outnumbered|crowd|legion)\b/,
    'horde',
  );

  // ---- how hard
  let not = false;
  each(
    /\b(?:not|nothing|isn't|don't make it) (?:too |very |so |that )?(hard|deadly|difficult|tough|lethal|challenging|high)\b/,
    () => {
      not = true;
    },
  );
  for (const [aim, words] of AIMS)
    each(
      new RegExp(
        `\\b(?:very |quite |fairly |pretty |really |extremely )?(${words.map(escape).join('|')})(?:[ -]+(?:difficulty|fight|encounter|battle|combat))?\\b`,
      ),
      (m) => {
        if (
          /^(final|light|quick|weak|epic|low|high|simple)$/.test(m[1]!) &&
          !/(difficulty|fight|encounter|battle|combat)$/.test(m[0]) &&
          !/difficulty[: ]+$/.test(text.slice(0, m.index))
        )
          return false;
        if (/deadly|lethal|brutal/.test(m[1]!))
          out.notes.push(`The 2024 rules stop at High, so “${m[1]}” was read as High.`);
        out.aim = aim;
      },
    );
  if (not) {
    out.aim ??= 'moderate';
    out.notes.push('“Not too hard” was read as Moderate.');
  }

  // ---- monsters, families, types, places
  const inPlace = PLACES.flatMap((p) => p.words.map((w) => [w, p.id] as const));
  const PLACE = oneOf(inPlace.flatMap(([w]) => forms(w)));
  const place = (w: string) => inPlace.find(([x]) => forms(x).includes(w.replace(/[ -]+/g, ' ')))?.[1];
  each(
    new RegExp(
      `\\b(?:in|on|at|inside|near|under|by|through|into|beneath) +(?:an? |the |some )?(?:old |dark |ruined |abandoned |haunted |deep |ancient |evil |frozen |snowy |icy |small |big )*(${PLACE})\\b`,
    ),
    (m) => {
      const id = place(m[1]!);
      if (!id) return false;
      if (!out.places.includes(id)) out.places.push(id);
      if (/frozen|snowy|icy/.test(m[0]) && !out.places.includes('snow')) out.places.push('snow');
      if (/haunted/.test(m[0]) && !out.places.includes('crypt')) out.places.push('crypt');
    },
  );
  each(
    new RegExp(
      `\\b(?:(\\d+|an?|the|some) +)?(?:evil |enemy |undead (?=${NAMES}))?(${NAMES})(?:[ -]themed)?\\b`,
    ),
    (m) => {
      const x = find(m[2]!);
      if (!x) return false;
      const count = m[1] && /\d/.test(m[1]) ? Math.min(30, +m[1]) : /^an?$/.test(m[1] ?? '') ? 1 : undefined;
      if (/^undead /.test(m[0].trim()) && !out.types.includes('undead') && !x.ids) out.types.push('undead');
      if (x.ids) {
        const families = FAMILIES.filter((f) => f.words.includes(x.label));
        out.include.push({ label: x.label, ids: x.ids, ...(count ? { count } : {}) });
        for (const f of families) if (!out.families.includes(f.id)) out.families.push(f.id);
      } else if (x.family) {
        if (!out.families.includes(x.family)) out.families.push(x.family);
        const own = monsters.filter(
          (q) => new RegExp(`\\b${escape(x.label)}`, 'i').test(q.name) && q.xp >= 25,
        );
        if (own.length)
          out.include.push({ label: x.label, ids: own.map((q) => q.id), ...(count ? { count } : {}) });
        else if (count && count > 1)
          out.notes.push(`“${m[0].trim()}” was read as a theme, not as an exact number.`);
      } else if (x.type) {
        if (!out.types.includes(x.type)) out.types.push(x.type);
        if (count && count > 1)
          out.notes.push(`“${m[0].trim()}” was read as a theme, not as an exact number.`);
      }
    },
  );
  each(new RegExp(`\\b(${PLACE})\\b`), (m) => {
    const id = place(m[1]!);
    if (id && !out.places.includes(id)) out.places.push(id);
  });

  // ---- what is left
  for (const m of text.matchAll(/[a-z0-9][a-z0-9'-]*/g)) {
    const w = m[0];
    if (FILLER.has(w) && !REPORT.test(w)) continue;
    if (/^(?:a|an|the|'s|s|t)$/.test(w)) continue;
    if (w === 'and' || w === 'or') continue;
    if (!out.unknown.includes(w)) out.unknown.push(w);
  }
  return out;
}
