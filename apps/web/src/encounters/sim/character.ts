// Turns a character sheet into a unit for the fight, and lists everything on the sheet that the fight leaves out.
import { sheetOf, type Ability, type Character } from '@dnd/core';
import * as engine from '@dnd/core/engine';
import { average, parseDice } from './dice.ts';
import { hitChance } from './fight.ts';
import { castAt, SPELLS } from './spells.ts';
import type { Part, Pc, PcSpell, Rest, Skipped, Strike, Unit, WeaponInfo } from './types.ts';

// The rules engine is plain JavaScript, so its results are read loosely here and nowhere else.
type Loose = any;
const { CL, SPELL, turns } = engine as Loose;

/** Entries of the turn list and features that the fight does use. Everything else goes on the "left out" list. */
const USED = new Set(
  `Attack|Attack with a second Light weapon|Cast a cantrip|Cast a spell|Opportunity attack|Savage Attacker|Stunning Strike|Rage damage|Frenzy|Sneak Attack|
  Improved Critical|Superior Critical|Radiant Strikes|Divine Strike|Primal Strike|Hunter’s Mark|Hex|Colossus Slayer|
  Great Weapon Fighting|Vex|Sap|Topple|Graze|Cleave|Nick|Bonus Unarmed Strike|Flurry of Blows|Rage|Second Wind|
  Lay On Hands|Steady Aim|Innate Sorcery|Fire your cannon|Command your Steel Defender|Drink a Potion of Healing|
  Action Surge|Indomitable|Uncanny Metabolism|Luck|Relentless Endurance|Reckless Attack|Deflect Attacks|Uncanny Dodge|
  Breath Weapon (replaces one attack)|Fire’s Burn|Frost’s Chill|Spellcasting|Pact Magic|Weapon Mastery|Extra Attack|
  Two Extra Attacks|Three Extra Attacks|Unarmored Defense|Martial Arts|Monk’s Focus|Danger Sense|Fast Movement|
  Primal Knowledge|Paladin’s Smite|Divine Order|Primal Order|Evasion|Fighting Style|Ability Score Improvement|
  Epic Boon|Subclass|Blessed Strikes|Elemental Fury|Potent Spellcasting|Agonizing Blast|Armor of Shadows|Eldritch Mind|
  Thirsting Blade|Devouring Blade|Pact of the Blade|Conjure your pact weapon|Defense|Archery|Two-Weapon Fighting|Alert|
  Feral Instinct|Aura of Courage|Eldritch Invocations|Favored Enemy|Hunter’s Prey|Primal Champion|Body and Mind|
  Deflect Energy|Draconic Resilience|Empowered Strikes|Deft Explorer|Create an Eldritch Cannon|Protector|Warden|
  Thaumaturge|Magician|Magic Initiate|Skilled|Improved Blessed Strikes|Improved Elemental Fury|Metamagic|Unarmored Movement`
    .split('|')
    .map((x) => x.replace(/\s+/g, ' ').trim()),
);
/** Never decides a fight on this map-less table: movement, senses, travel, skills. */
const MINOR =
  /^(Slow|Push|Patient Defense$|Step of the Wind|Slow Fall|Cunning Action|Divine Sense|Wild Companion|Large Form|Stonecunning|Fleet Step|Fast Hands|Dragon Wings|Draconic Flight|Leave beast form|Create a spell slot|Font of Magic|Wild Resurgence|Cloud’s Jaunt|Second-Story Work|Thieves’ Cant|Druidic|Expertise|Jack of All Trades|Ritual Adept|Scholar|Tactical Mind|Reliable Talent|Roving|Tireless|Speedy|Acrobatic Movement|Self-Restoration|Timeless|Arcane Recovery|Magical (Secrets|Discoveries)|Words of Creation|Bonus Proficiencies|Faithful Steed|Wild Shape form|Blink Steps|Memorize Spell|Slippery Mind|Hunter’s Lore|Font of Inspiration|Divine Intervention from|Adrenaline Rush|Extended Spell|Distant Spell|Subtle Spell|Tinker|Magic Item|Replicate)/;
/** Counted as able to matter whatever the short text says. */
const ALWAYS =
  /^(Bardic Inspiration|Quickened|Improved (Brutal|Cunning)|Holy Nimbus|Nature’s (Veil|Sanctuary)|Perfect Focus|Persistent Rage|Smite of Protection|Sorcery Incarnate|Spell Mastery|Signature Spells|Stroke of Luck|Devious|Thief’s Reflexes|Divine Intervention|Greater Divine|Fiendish Vigor|Foe Slayer|Superior Inspiration|Aura|Dragon Companion|Heightened|Sculpt|Tactical Master|Arcane Apo|Wild Shape|Channel Divinity|Magical Cunning|Archdruid|Step of the Wind, stronger|Patient Defense, stronger)/;
const FIGHTS =
  /damage|attack|saving throw|inspiration|wild shape|lasts? 1 minute|spell slot|\bsaves?\b|hit points?|\bHP\b|\bAC\b|Advantage|Incapacitated|Frightened|Stunned|heal/i;
/** Spells that hardly ever change a fight. Any other spell the fight leaves out is listed as one that may matter. */
const UTILITY =
  /^(Alarm|Alter Self|Animal Messenger|Arcane Eye|Arcane Lock|Astral|Clairvoyance|Commune|Comprehend|Contact Other|Continual|Control Weather|Create Food|Create or|Create Undead|Creation|Dancing|Darkvision|Daylight|Detect|Disguise|Dream|Druidcraft|Elementalism|Etherealness|Fabricate|Feather|Find the|Find Traps|Find Familiar|Floating|Forbiddance|Freedom of|Gate|Geas|Gentle|Glyph|Guidance|Hallow|Hallucinatory|Identify|Illusory|Instant|Jump|Knock|Legend|Light$|Locate|Longstrider|Mage Hand|Magic Circle|Magic Mouth|Meld|Mending|Message|Minor Illusion|Mislead|Modify|Move Earth|Nondetection|Pass without|Passwall|Phantom Steed|Planar|Plane|Prestidigitation|Private|Programmed|Project|Purify|Raise|Reincarnate|Remove Curse|Resurrection|Rope|Scrying|Secret Chest|Seeming|Sending|Silent Image|Simulacrum|Spare|Speak|Spider|Stone Shape|Symbol|Telepathic|Teleport|Thaumaturgy|Tiny Hut|Tongues|Transport|Tree Stride|True Resurrection|True Seeing|Unseen|Water|Wind Walk|Zone of|Antipathy|Charm Person|Charm Monster|Word of Recall|Clone|Demiplane|Magnificent)/;

const PLURAL_TYPES =
  /\b(aberration|beast|celestial|construct|dragon|elemental|fey|fiend|giant|humanoid|monstrosity|ooze|plant|undead)s?\b/gi;
const TYPES = new Set(
  'acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder'.split(
    ' ',
  ),
);
const quote = (s: string) => s.replace(/'/g, '’');

export interface Ready {
  unit: Unit;
  skipped: Skipped[];
  /** What was taken for granted about this character. */
  notes: string[];
  /** "Paladin 5". */
  line: string;
}

export function characterUnit(character: Character, opts: { id: string; rest?: Rest; name?: string }): Ready {
  const rest = opts.rest ?? 'fresh';
  const c: Loose = structuredClone(character);
  const notes: string[] = [];
  if (c.form) notes.push(`Out of ${c.form} form: the fight uses their own shape.`);
  c.form = '';
  const r: Loose = sheetOf(c);
  const list: { s: string; n: string; t: string }[] = turns(r, c) as Loose;
  const who = opts.name || character.name || 'Unnamed character';
  const has = (n: string) => list.some((x) => x.n === n);
  const lv = (k: string): number => r.CS.find((z: Loose) => z.k === k)?.L ?? 0;
  const at = (k: string, t: string): number => +(r.CS.find((z: Loose) => z.k === k)?.at(t) ?? 0);
  const feat = (n: string) => r.feats.some((f: Loose) => f[0] === n);
  const opt = (n: string) => r.opts.some((f: Loose) => f[0] === n);
  const feature = (n: string) => r.fe.some((f: Loose) => quote(f[1]) === n);
  const m: Record<Ability, number> = r.m;

  // ---- what is left of each resource
  const usedUp = (key: string) => (rest === 'sheet' ? +(c.used[key] ?? 0) : 0);
  const left = (max: number, key: string) =>
    rest === 'half' ? Math.ceil(max / 2) : Math.max(0, max - usedUp(key));
  const res = (n: string): number => {
    const e = r.res.find((x: Loose) => x[0] === n);
    const max = e ? parseInt(String(e[1]), 10) : 0;
    return Number.isFinite(max) ? left(max, n) : 0;
  };
  const slots = Array<number>(10).fill(0);
  (r.slots ?? []).forEach((n: number, i: number) => (slots[i + 1]! += n ? left(n, `s${i + 1}`) : 0));
  (r.pact ?? []).forEach((n: number, i: number) => (slots[i + 1]! += n ? left(n, `p${i + 1}`) : 0));
  const slotted = slots.some((n) => n > 0);

  // ---- weapons
  const skipped: Skipped[] = [];
  const skip = (name: string, text: string, matters?: boolean) => {
    if (!skipped.some((x) => x.name === name))
      skipped.push({
        who,
        side: 0,
        name,
        text,
        matters: matters ?? (ALWAYS.test(name) || FIGHTS.test(text)),
      });
  };
  const weapons: Strike[] = [];
  let unarmed: Strike | null = null;
  let cannon: Strike | null = null;
  let rend: Strike | null = null;
  const cantrips: PcSpell[] = [];
  const bladePact = opt('Pact of the Blade');
  const monk = lv('monk') > 0;
  const plain = (n: string) => n.replace(/ \+\d$/, '');
  for (const a of r.at as Loose[]) {
    const p = String(a.p ?? '');
    const type = String(a.t ?? '').toLowerCase();
    const damage = (dice: string): Part => {
      const d = parseDice(dice || '0');
      return { dice: { ...d, k: d.k + (+a.b || 0) }, type: TYPES.has(type) ? type : 'choice' };
    };
    if (/Cantrip|beam/.test(p)) {
      if (!a.d) continue;
      const src = r.known.get(a.n)?.src;
      const part = damage(a.d);
      const own = r.CS.find((z: Loose) => z.C.n === src);
      if (opt('Potent Spellcasting') && own && /cleric|druid/.test(own.k)) part.dice.k += Math.max(0, m.wis);
      const beams = /(\d+) beam/.exec(p);
      const dc = /^(\w{3}) (\d+)/.exec(String(a.dc ?? ''));
      cantrips.push({
        name: a.n,
        level: 0,
        at: [
          {
            name: a.n,
            spell: true,
            parts: [part],
            riders: [],
            ...(a.hit != null
              ? {
                  kind: 'attack',
                  bonus: a.hit,
                  melee: /Touch|Self|5 feet/.test(a.rg) && a.n !== 'Produce Flame',
                }
              : {
                  kind: 'save',
                  ability: (dc?.[1]?.toLowerCase() ?? 'dex') as Ability,
                  dc: +(dc?.[2] ?? 10),
                }),
            ...(beams ? { rays: +beams[1]! } : {}),
            ...(a.n === 'Acid Splash' ? { area: { shape: 'sphere', feet: 5 } } : {}),
          },
        ],
      });
      if (a.n === 'Vicious Mockery')
        skip('Vicious Mockery: Disadvantage', 'Only its damage is counted.', false);
      continue;
    }
    if (a.hit == null) {
      skip(a.n, 'This attack uses a save. It is not in the fight.', true);
      continue;
    }
    const ranged = /Ammunition/.test(p) || (/^\d/.test(a.rg) && !/Thrown/.test(p));
    const hands = !r.sh && !!a.v && !/Light/.test(p);
    const bare = a.n === 'Unarmed strike';
    const dex = ranged || ((/Finesse/.test(p) || (monk && !/Heavy|Two-Handed/.test(p))) && m.dex > m.str);
    let mod = dex ? m.dex : m.str;
    let bonus = +a.hit;
    const main = damage(hands ? a.v : a.d);
    if (bladePact && !ranged && !bare && m.cha > mod) {
      bonus += m.cha - mod;
      main.dice.k += m.cha - mod;
      mod = m.cha;
      if (!notes.some((n) => /pact/.test(n))) notes.push('Attacks with a melee pact weapon use Charisma.');
    }
    const parts: Part[] = [main];
    const against: NonNullable<WeaponInfo['against']> = [];
    for (const x of a.more ?? []) {
      const part: Part = {
        dice: parseDice(x.dice),
        type: x.type === 'weapon' ? main.type : String(x.type).toLowerCase(),
      };
      const types = /^if the target is/.test(x.when ?? '') ? x.when.match(PLURAL_TYPES) : null;
      if (!x.when || /ablaze/.test(x.when)) {
        parts.push(part);
        if (x.when) notes.push(`${a.n} is already ablaze.`);
      } else if (types)
        against.push({ types: types.map((t: string) => t.toLowerCase().replace(/s$/, '')), part });
      else skip(`${a.n}: extra damage`, `${x.dice} ${x.type} ${x.when}.`, true);
    }
    const strike: Strike = {
      name: a.n,
      kind: 'attack',
      parts,
      riders: [],
      bonus,
      melee: !ranged,
      weapon: {
        str: !dex && mod === m.str,
        sneaky: ranged || /Finesse/.test(p),
        light: /Light/.test(p),
        gwf: feat('Great Weapon Fighting') && !ranged && (/Two-Handed/.test(p) || hands),
        unarmed: bare,
        mod,
        mastery: String(a.x ?? ''),
        masteryDc: 8 + r.pb + mod,
        ...(against.length ? { against } : {}),
        ...(a.n === 'Lightning Launcher'
          ? { oncePerTurn: { dice: { n: 1, d: 6, k: 0 }, type: 'lightning' } }
          : {}),
      },
    };
    if (/^Cannon: Force/.test(a.n))
      cannon = { ...strike, spell: true, weapon: undefined } as unknown as Strike;
    else if (/^Defender/.test(a.n)) rend = { ...strike, weapon: undefined } as unknown as Strike;
    else {
      if (bare) unarmed = strike;
      if (!weapons.some((s) => s.name === strike.name)) weapons.push(strike);
    }
  }
  for (const s of [cannon, rend] as (Strike | null)[]) if (s) delete s.weapon;

  let attacks: number = r.nAtk || 1;
  if (bladePact) attacks = Math.max(attacks, opt('Devouring Blade') ? 3 : opt('Thirsting Blade') ? 2 : 1);
  const value = (s: Strike) =>
    hitChance(s.bonus ?? 0, 15) * s.parts.reduce((n, p) => n + average(p.dice), 0) * (s.rays ?? 1);

  // ---- two Light weapons
  let dual: Pc['dual'];
  const lights = weapons.filter((s) => s.weapon!.light && s.melee);
  const amount = (s: Strike) =>
    r.inv
      .filter((i: Loose) => i.n === plain(s.name) || i.mg?.name === s.name)
      .reduce((n: number, i: Loose) => n + i.q, 0);
  if (!r.sh && !monk && lights.length && (lights.length > 1 || amount(lights[0]!) > 1)) {
    const best = [...lights].sort((x, y) => value(y) - value(x));
    const main = best[0]!;
    const second =
      best.find((s) => s !== main && s.weapon!.mastery === 'Nick') ?? (amount(main) > 1 ? main : best[1]);
    if (second) {
      const off = feat('Two-Weapon Fighting')
        ? second
        : {
            ...second,
            parts: second.parts.map((p, i) =>
              i ? p : { ...p, dice: { ...p.dice, k: p.dice.k - Math.max(0, second.weapon!.mod) } },
            ),
          };
      const top = Math.max(...weapons.map(value)) * attacks;
      const both = value(main) * attacks + value(off);
      if (both > top) dual = { main, off, free: [main, second].some((s) => s.weapon!.mastery === 'Nick') };
    }
  }

  // ---- spells
  const casts: { n: string; a: Ability; dc: number; atk: number }[] = r.casts;
  const bestCast = [...casts].sort((x, y) => y.dc - x.dc)[0];
  const castFor = (name: string) => {
    const k = r.known.get(name);
    if (!k) return null;
    const own = casts.find((x) => x.n === k.src || x.a === k.ca);
    if (own) return own;
    if (k.ca)
      return { n: '', a: k.ca as Ability, dc: 8 + r.pb + m[k.ca as Ability], atk: r.pb + m[k.ca as Ability] };
    return bestCast ?? null;
  };
  const free: Record<string, number> = {};
  const spells: PcSpell[] = [...cantrips];
  const handled = new Set<string>(cantrips.map((s) => s.name));
  const canCast = (name: string): boolean => r.known.has(name) && (slotted || !!free[name]);
  for (const [name, k] of r.known as Map<string, Loose>) {
    const level: number = SPELL[name]?.[1] ?? 0;
    const species = k.src === 'Magic Initiate' || (c.lin && k.src === c.lin) || (c.sp && k.src === c.sp);
    if (level && species && !usedUp(name) && rest !== 'half') free[name] = 1;
  }
  for (const name of (r.known as Map<string, Loose>).keys()) {
    const row = SPELLS[name];
    const by = castFor(name);
    if (!row || !by || !canCast(name)) continue;
    const ready: Strike[] = [];
    for (let l = row.level; l <= 9; l++) ready[l] = castAt(name, l, by.atk, by.dc)!;
    spells.push({ name, level: row.level, at: ready, ...(row.lasting ? { lasting: row.lasting } : {}) });
    handled.add(name);
  }
  const modFor = (name: string): number => {
    const x = castFor(name);
    return x ? Math.max(0, m[x.a]) : 0;
  };
  const use = (name: string): boolean => {
    if (!canCast(name)) return false;
    handled.add(name);
    return true;
  };
  const heals: Pc['heals'] = [];
  for (const [name, kind] of [
    ['Healing Word', 'word'],
    ['Mass Healing Word', 'massWord'],
    ['Cure Wounds', 'cure'],
    ['Mass Cure Wounds', 'massCure'],
    ['Heal', 'heal'],
  ] as const)
    if (use(name)) heals.push({ kind, mod: modFor(name) });
  const shield = use('Shield');
  const bless = use('Bless');
  const favor = use('Divine Favor');
  const smite = lv('paladin') > 0 && use('Divine Smite');
  if (r.known.has('Mage Armor')) handled.add('Mage Armor');

  let ac: number = r.ac;
  if (r.known.has('Mage Armor') && !r.wear && 13 + m.dex + (r.sh ? 2 : 0) > ac && !/Mage Armor/.test(r.how)) {
    const paid = opt('Armor of Shadows') || !!free['Mage Armor'] || slots[1]! > 0;
    if (paid) {
      if (!opt('Armor of Shadows') && !free['Mage Armor']) slots[1]!--;
      ac = 13 + m.dex + (r.sh ? 2 : 0);
      notes.push('Mage Armor is already cast.');
    }
  }

  let mark: Pc['mark'];
  const ranger = lv('ranger');
  if (use("Hunter's Mark") || (r.known.has("Hunter's Mark") && res('Free Hunter’s Mark') > 0)) {
    handled.add("Hunter's Mark");
    mark = { name: "Hunter's Mark", part: { dice: { n: 1, d: ranger >= 20 ? 10 : 6, k: 0 }, type: 'force' } };
    free["Hunter's Mark"] = res('Free Hunter’s Mark');
  } else if (use('Hex')) mark = { name: 'Hex', part: { dice: { n: 1, d: 6, k: 0 }, type: 'necrotic' } };
  // A caster with Fireball has better uses for concentration and for their slots.
  if (mark?.name === "Hunter's Mark" && !weapons.length) mark = undefined;
  const sw = use('Spiritual Weapon') ? castFor('Spiritual Weapon') : null;

  // ---- everything else
  const goliath = has('Fire’s Burn')
    ? { part: { dice: { n: 1, d: 10, k: 0 }, type: 'fire' }, uses: res('Fire’s Burn') }
    : has('Frost’s Chill')
      ? { part: { dice: { n: 1, d: 6, k: 0 }, type: 'cold' }, uses: res('Frost’s Chill') }
      : undefined;
  const tier = r.L >= 17 ? 4 : r.L >= 11 ? 3 : r.L >= 5 ? 2 : 1;
  const breath: Pc['breath'] = has('Breath Weapon (replaces one attack)')
    ? {
        uses: res('Breath Weapon'),
        strike: {
          name: 'Breath Weapon',
          kind: 'save',
          parts: [
            {
              dice: { n: tier, d: 10, k: 0 },
              type: TYPES.has(String(r.lin?.d).toLowerCase()) ? String(r.lin.d).toLowerCase() : 'choice',
            },
          ],
          riders: [],
          ability: 'dex',
          dc: 8 + r.pb + m.con,
          half: true,
          area: { shape: 'cone', feet: 15 },
        },
      }
    : undefined;
  const fighter = lv('fighter');
  const hands = r.res.find((x: Loose) => x[0] === 'Lay On Hands pool');
  const bonusAttack: Pc['bonusAttack'] =
    has('Bonus Unarmed Strike') && unarmed
      ? { strike: unarmed, times: 1 }
      : cannon
        ? { strike: cannon, times: 1 }
        : rend
          ? { strike: rend, times: 1 }
          : undefined;
  const pc: Pc = {
    attacks,
    weapons,
    ...(dual ? { dual } : {}),
    ...(bonusAttack ? { bonusAttack } : {}),
    ...(has('Flurry of Blows') && unarmed && has('Bonus Unarmed Strike')
      ? { flurry: { strike: unarmed, times: lv('monk') >= 10 ? 3 : 2 } }
      : {}),
    // Uncanny Metabolism gives every point back when initiative is rolled.
    focus:
      has('Uncanny Metabolism') && !usedUp('Uncanny Metabolism') && rest === 'sheet'
        ? at('monk', 'focus_points')
        : res('Focus points'),
    stunDc: has('Stunning Strike') ? 8 + r.pb + m.wis : 0,
    sneak: at('rogue', 'sneak_attack'),
    steadyAim: has('Steady Aim'),
    uncannyDodge: has('Uncanny Dodge'),
    deflect: has('Deflect Attacks') ? m.dex + lv('monk') : 0,
    deflectAll: lv('monk') >= 13,
    ...(has('Rage') ? { rage: { uses: res('Rages'), damage: at('barbarian', 'rage_damage_bonus') } } : {}),
    reckless: has('Reckless Attack'),
    frenzy: has('Frenzy'),
    colossus: has('Colossus Slayer'),
    ...(has('Divine Strike')
      ? { turnStrike: { dice: { n: lv('cleric') >= 14 ? 2 : 1, d: 8, k: 0 }, type: 'radiant' } }
      : has('Primal Strike')
        ? { turnStrike: { dice: { n: lv('druid') >= 15 ? 2 : 1, d: 8, k: 0 }, type: 'choice' } }
        : {}),
    radiantStrikes: has('Radiant Strikes'),
    savage: has('Savage Attacker'),
    ...(goliath ? { hitExtra: goliath } : {}),
    smite,
    freeSmite: smite && lv('paladin') >= 2 && !usedUp('Divine Smite') ? 1 : 0,
    surge: res('Action Surge'),
    secondWind: res('Second Wind'),
    fighterLevel: fighter,
    layOnHands: hands ? left(+hands[1], 'Lay On Hands pool') : 0,
    potions: r.inv
      .filter((i: Loose) => i.n === 'Potion of Healing')
      .reduce((n: number, i: Loose) => n + i.q, 0),
    indomitable: res('Indomitable'),
    relentless: has('Relentless Endurance') && !usedUp('Relentless Endurance') ? 1 : 0,
    lucky: c.sp === 'Halfling',
    dangerSense: lv('barbarian') >= 2,
    concentrationAdv: opt('Eldritch Mind'),
    slots,
    spells,
    free,
    ...(breath ? { breath } : {}),
    innate: res('Innate Sorcery'),
    heals,
    shield,
    bless,
    ...(mark ? { mark } : {}),
    favor,
    ...(sw ? { spiritWeapon: { bonus: sw.atk, mod: Math.max(0, m[sw.a]) } } : {}),
  };

  // ---- defences
  const mult: Record<string, number> = {};
  const defence = (l: string[], n: number, label: string) => {
    for (const x of l ?? []) {
      const k = String(x).toLowerCase();
      if (TYPES.has(k)) mult[k] = Math.min(mult[k] ?? 1, n) * (n > 1 ? n : 1);
      else skip(`${label}: ${x}`, 'This defence is not counted.', true);
    }
  };
  defence(r.magic.vulnerable, 2, 'Vulnerability');
  defence(r.rs, 0.5, 'Resistance');
  defence(r.magic.immune, 0, 'Immunity');
  const saveAdv: string[] = [];
  let initAdv = lv('barbarian') >= 7;
  if (c.sp === 'Gnome') saveAdv.push('int', 'wis', 'cha');
  if (c.sp === 'Halfling') saveAdv.push('frightened');
  if (c.sp === 'Dwarf') saveAdv.push('poisoned');
  for (const { on } of r.magic.advantage as { on: string }[]) {
    if (/initiative/i.test(on)) initAdv = true;
    else if (/sav/i.test(on)) {
      const one = /(str|dex|con|int|wis|cha)\w* sav/i.exec(on);
      if (/spell|magic/i.test(on)) saveAdv.push('spells');
      else if (one) saveAdv.push(one[1]!.toLowerCase());
      else if (/^(?:all )?sav/i.test(on)) saveAdv.push('all');
      else skip(`Advantage on ${on}`, 'This Advantage is not counted.', true);
    }
  }
  // ---- the "left out" list
  const kept = (n: string) => USED.has(n) || USED.has(n.replace(/ \(.*\)$/, ''));
  for (const x of list) {
    const name = quote(x.n);
    if (kept(name) || [...r.known.keys()].some((k: string) => quote(k) === name)) continue;
    skip(name, x.t, MINOR.test(name) && !ALWAYS.test(name) ? false : undefined);
  }
  for (const f of r.fe as Loose[]) {
    const name = quote(String(f[1]));
    if (kept(name) || list.some((x) => quote(x.n) === name)) continue;
    skip(name, String(f[2] ?? ''), MINOR.test(name) && !ALWAYS.test(name) ? false : undefined);
  }
  for (const [n, text] of [...r.opts, ...r.feats] as [string, string][]) {
    const name = quote(n);
    if (kept(name) || list.some((x) => quote(x.n).startsWith(name))) continue;
    if (r.feats.some((f: Loose) => f[0] === n))
      skip(name, 'A feat. Whatever isn’t in the numbers on the sheet is left out.', true);
    else skip(name, text, MINOR.test(name) && !ALWAYS.test(name) ? false : undefined);
  }
  for (const name of (r.known as Map<string, Loose>).keys()) {
    if (handled.has(name)) continue;
    const row = SPELL[name];
    if (!row) continue;
    skip(
      name,
      `${row[1] ? `Level ${row[1]} spell` : 'Cantrip'}: ${row[13]}.`.replace(/\.\.$/, '.'),
      !UTILITY.test(name),
    );
  }
  for (const a of r.mx ?? [])
    if (a.live) for (const e of a.item.effects) if (e.kind === 'text') skip(a.name, e.text);

  const melee = weapons.filter((s) => s.melee);
  const swing = dual
    ? value(dual.main) * attacks + value(dual.off)
    : Math.max(0, ...weapons.map(value)) * attacks;
  const extra =
    (pc.sneak ? pc.sneak * 3.5 * 0.7 : 0) +
    (bonusAttack ? value(bonusAttack.strike) * (pc.flurry?.times ?? 1) : 0) +
    (pc.rage ? pc.rage.damage * attacks * 0.6 : 0);
  const spell = Math.max(
    0,
    ...spells.map((s) => {
      const top = s.level ? slots.reduce((b, n, l) => (n > 0 && l >= s.level ? l : b), 0) : 0;
      const x = s.level ? s.at[top] : s.at[0];
      if (!x) return 0;
      if (x.kind === 'attack') return value(x);
      return x.parts.reduce((n, p) => n + average(p.dice), 0) * (x.rays ?? 1) * (x.kind === 'auto' ? 1 : 0.7);
    }),
  );
  const bestMelee = Math.max(0, ...melee.map(value));
  const front =
    melee.length > 0 &&
    bestMelee >= 0.95 * Math.max(0, ...weapons.map(value)) &&
    swing + extra >
      Math.max(0, ...cantrips.map((s) => value({ ...s.at[0]!, bonus: s.at[0]!.bonus ?? 5 }))) * 1.05;
  const hpNow = rest === 'sheet' && c.hp != null ? Math.min(r.hp, Math.max(0, c.hp)) : r.hp;
  return {
    line: r.CS.map((z: Loose) => `${CL[z.k].n} ${z.L}`).join(' / '),
    notes: [...new Set(notes)],
    skipped,
    unit: {
      id: opts.id,
      group: opts.id,
      name: who,
      side: 0,
      hero: true,
      type: 'humanoid',
      ac,
      hp: r.hp,
      startHp: hpNow,
      temp: rest === 'sheet' ? c.tmp : 0,
      init: r.init,
      initAdv,
      saves: r.sv,
      saveAdv,
      mult,
      immuneConds: feature('Aura of Courage') ? ['frightened'] : [],
      escape: Math.max(r.sk.Athletics ?? 0, r.sk.Acrobatics ?? 0),
      round: 1,
      front,
      threat: Math.max(1, swing + extra, spell),
      critOn: has('Improved Critical') ? (fighter >= 15 ? 18 : 19) : 20,
      evasion: feature('Evasion'),
      limits: [],
      plans: [],
      bonus: [],
      legendary: [],
      legendaryUses: 0,
      legendaryResist: 0,
      pack: false,
      fury: false,
      furySaves: false,
      bloodFrenzy: false,
      blurred: false,
      fortitude: false,
      parry: 0,
      pc,
    },
  };
}
