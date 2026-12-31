// Turns a stat block into a Unit, and lists what the simulation leaves out. Anything not understood is reported:
// a sentence has to match a known pattern to be left off that list.
import type { Ability, Monster, MonsterAction } from '@dnd/core';
import { average, parseDice } from './dice.ts';
import { hitChance } from './fight.ts';
import { castAt, SPELLS } from './spells.ts';
import type { Area, Cond, Limit, Part, Plan, Rider, Skipped, Strike, Unit } from './types.ts';

const COND: Record<string, Cond> = {
  Prone: 'prone',
  Restrained: 'restrained',
  Blinded: 'blinded',
  Poisoned: 'poisoned',
  Frightened: 'frightened',
  Grappled: 'grappled',
  Incapacitated: 'incapacitated',
  Stunned: 'stunned',
  Paralyzed: 'paralyzed',
  Unconscious: 'unconscious',
  Petrified: 'petrified',
};
const NAMES = Object.keys(COND).join('|');
const TYPES =
  'Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder';
/** "7 (2d6)" or "5". */
const AMOUNT = String.raw`\d+(?: \(\d+d\d+(?: ?[+−–-] ?\d+)?\))?`;
const DAMAGE = `${AMOUNT} (?:${TYPES}) damage`;

export interface Built {
  unit: Unit;
  skipped: Skipped[];
}

/** Traits and actions that only change movement, senses or talk. They are listed apart from the rest. */
const MINOR_NAMES =
  /^(Amphibious|Spider Climb|Water Breathing|Hold Breath|Illumination|Web Walker|Ice Walk|Amorphous|Siege Monster|Incorporeal Movement|Flyby|Standing Leap|Running Leap|Tunneler|Earth Glide|Air Form|Water Form|Mimicry|Limited (Amphibiousness|Telepathy)|Telepathic Bond|Speak with|Shark Telepathy|Probing Telepathy|Ethereal|Divine Awareness|Inscrutable|Sense Magic|Shielded Mind|Transparent|Swarm$|Beast of Burden|Jumper|Agile|Treasure Sense|Iron Scent|Vile Appearance|.* Restoration|Wishes|Training|Immutable Form|Spirit Jar|Vampiric Connection|Forbiddance|Running Water|Stake to the Heart|Shape-Shift|Nimble Escape|Teleport$|Leap$|Charge$|Cunning Action|Misty Step|Change Shape)/;
const MINOR_TEXT =
  /^(?:[^.]*(?:moves?|jumps?|flies|fly|teleports?|leaps?|swims?|burrows?) (?:up to|straight|to)[^.]*|[^.]*\b[Ss]peed\b[^.]*|[^.]*(?:pushed|pulled|pulls|pushes)[^.]*|[^.]*(?:Dash|Disengage|Hide) action[^.]*)\.?$/;

function areaOf(text: string): Area | undefined {
  const m =
    /each [^.:]*? in an? (\d+)-? ?foot(?:-(radius|long)(?:, \d+-?foot-? ?wide)?)?[^.:]*? (Cone|Line|Sphere|Emanation|Cube|Cylinder)/.exec(
      text,
    );
  if (m) {
    const shape = { Cone: 'cone', Line: 'line', Sphere: 'sphere', Cylinder: 'sphere', Cube: 'cube' }[m[3]!];
    return { shape: (shape ?? 'emanation') as Area['shape'], feet: +m[1]! };
  }
  if (/Saving Throw: DC \d+, each (?:creature|enemy)|Each creature/i.test(text)) {
    const feet = /within (\d+) feet/.exec(text);
    return { shape: 'sphere', feet: feet ? +feet[1]! : 5 };
  }
  return undefined;
}

/** Conditions in rules text. Every sentence understood is removed, and what remains is `left`. */
function readRiders(
  text: string,
  save?: { ability: Ability; dc: number },
): { riders: Rider[]; left: string } {
  const riders: Rider[] = [];
  const saveAt = text.search(/Saving Throw: DC/);
  let left = text;
  // Understood text is blanked out with spaces, so places in `left` and `text` stay the same.
  const take = (re: RegExp, make: (m: RegExpExecArray) => Rider | null) => {
    for (let i = 0; i < 4; i++) {
      const m = re.exec(left);
      const r = m && make(m);
      if (!m || !r) return;
      riders.push(r);
      left = left.slice(0, m.index) + ' '.repeat(m[0].length) + left.slice(m.index + m[0].length);
    }
  };
  const gated = (at: number) => (save && saveAt >= 0 && at > saveAt ? { save } : {});
  const has = `(?:the target|it|the creature) has the (${NAMES})(?: and (${NAMES}))? conditions?`;
  const big = String.raw`(?:If (?:the )?target is (?:a )?(?:Huge|Large|Medium)(?: or smaller)?(?: creature)?, )?`;
  const S = save ?? { ability: 'con' as Ability, dc: 10 };
  // Two-step effects: a first failure, then a second one a turn later.
  take(
    /(?:First )?Failure:? The target has the (Incapacitated|Restrained) condition(?: until the end of its next turn, (?:when|at which point) it repeats the save|(?:\. The target| and) repeats the save at the end of its next turn[^.]*)\. Second Failure:? The target has the (Paralyzed|Petrified|Unconscious) condition([^.]*\.)(?: This effect ends for the target if it takes damage[^.]*\.)?/,
    (m) => ({
      conds: [COND[m[1]!]!],
      ends: 'once',
      save: S,
      then: {
        conds: [COND[m[2]!]!],
        ends: /repeats the save/.test(m[3]!) ? 'save' : 'fight',
        save: S,
        ...(/if it takes damage/.test(m[0]) ? { wakes: true } : {}),
      },
    }),
  );
  take(
    /(?:The|the) target has the (\w+) condition,? and (?:it )?repeats the save at the end of each of its turns, ending the effect on itself on a success\.(?: After 1 minute, it succeeds automatically\.)?(?: While Poisoned, the target has the (Paralyzed) condition\.)?/,
    (m) =>
      COND[m[1]!] ? { conds: [COND[m[1]!]!, ...(m[2] ? [COND[m[2]]!] : [])], ends: 'save', save: S } : null,
  );
  const timed: [RegExp, Rider['ends']][] = [
    [/ until the end of its next turn/, 'targetEnd'],
    [/ until the start of its next turn/, 'targetStart'],
    [/ until the start of the [^.,]*?['’]s next turn/, 'sourceStart'],
    [/ until the end of the [^.,]*?['’]s next turn/, 'sourceEnd'],
  ];
  for (const [re, ends] of timed)
    take(new RegExp(big + has + re.source, 'i'), (m) => ({
      conds: [m[1], m[2]].flatMap((x) => (x ? [COND[x[0]!.toUpperCase() + x.slice(1)]!] : [])),
      ends,
      ...gated(m.index),
    }));
  take(
    new RegExp(
      `${big}(?:the target|it) has the Grappled condition \\(escape DC (\\d+)\\)(?: from [^.,]*)?(?:,? and it has the (Restrained) condition until the grapple ends|\\. (?:Until the grapple ends|While Grappled), the target has the (Restrained) condition)?`,
      'i',
    ),
    (m) => ({
      conds: m[2] || m[3] ? ['grappled', 'restrained'] : ['grappled'],
      ends: 'escape',
      dc: +m[1]!,
      ...gated(m.index),
    }),
  );
  take(
    new RegExp(`${big}(?:the target|it) has the (${NAMES}) condition for 1 (?:minute|hour)`, 'i'),
    (m) => ({
      conds: [COND[m[1]!]!],
      ends: 'fight',
      ...gated(m.index),
    }),
  );
  take(
    /The target is pushed up to \d+ feet straight away from the [^.]*? and has the Prone condition/,
    (m) => ({
      conds: ['prone'],
      ends: 'stand',
      ...gated(m.index),
    }),
  );
  take(new RegExp(`${big}(?:the target|it) has the Prone condition`, 'i'), (m) =>
    // Only after a charge: there is no movement here, so leave it on the list.
    /moved \d+/.test(text.slice(text.lastIndexOf('.', m.index) + 1, m.index))
      ? null
      : { conds: ['prone'], ends: 'stand', ...gated(m.index) },
  );
  return { riders, left };
}

/** Damage of an action. A few stat blocks have it in the text only. */
export function partsOf(a: MonsterAction): Part[] {
  let list = a.damage;
  if (!list.length && a.attack) {
    const m = new RegExp(`(\\d+)(?: \\((\\d+d\\d+(?: ?[+−–-] ?\\d+)?)\\))? (${TYPES}) damage`).exec(a.text);
    if (m) list = [{ dice: m[2] ?? m[1]!, type: m[3]! }];
  }
  return list.flatMap((x): Part[] => {
    const p: Part = { dice: parseDice(x.dice), type: x.type.toLowerCase() };
    if (!x.when) return [p];
    const when = /Advantage/.test(x.when)
      ? 'advantage'
      : /Grappled/.test(x.when)
        ? 'grappled'
        : /Bloodied/.test(x.when)
          ? 'bloodied'
          : null;
    return when ? [{ ...p, when, ...(x.instead ? { instead: true } : {}) }] : [];
  });
}

const KNOWN: RegExp[] = [
  /(?:Melee or Ranged|Melee|Ranged) Attack Roll: [+−–-]\d+.*?(?:reach|range) [^.]*?(?:ft\.|feet\.)(?: or range [^.]*?ft\.)?,?/g,
  /\bHit: /g,
  new RegExp(
    `,? ?(?:plus |or |and )?${DAMAGE}(?: if (?:the attack roll had Advantage|the target is Grappled by[^.,]*|the swarm is Bloodied))?`,
    'g',
  ),
  /(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw: DC \d+(?:, [^.]*)?\./g,
  /(?:First |Second )?(?:Failure|Success)(?: or Success)?:/g,
  /Half damage(?: only)?\.?/g,
  /If the target is a (?:non-Undead )?creature(?: that isn’t[^.,]*)?, it (?:is subjected to the following effect|must make the following saving throw)\./g,
  /The [^.]*? can’t take this action again until the start of its next turn\./g,
  /The [^.]*? explodes when it dies\./g,
  /After 1 minute, it succeeds automatically\./g,
];
/**
 * The sentences that say something the simulator doesn't do. `left` is `text` with what the simulator does blanked out,
 * so a sentence is shown whole even when only half of it is missing.
 */
function unread(text: string, left: string): string[] {
  for (const re of KNOWN) left = left.replace(re, (m) => ' '.repeat(m.length));
  const filler =
    /\b(?:and|the|target|creature|it|that|takes?|is|a|an|only|also|subjected|to|following|effect|until|end|of|its|next|turn)\b/gi;
  const out: string[] = [];
  for (const m of left.matchAll(/[^.!?]+[.!?]*/g)) {
    if (m[0].replace(filler, '').replace(/[^a-z]/gi, '').length < 4) continue;
    const s = text.slice(m.index, m.index + m[0].length).trim();
    out.push(s.replace(/^(?:Hit|Failure|Success): /, '').replace(/^./, (x) => x.toUpperCase()));
  }
  return out;
}

const spellIn = (text: string): [string, number] | null => {
  const m = /casts? ([A-Z][\w’']*(?: (?:[A-Z][\w’']*|of|the|and|from))*)(?: \(level (\d) version\))?/.exec(
    text,
  );
  return m ? [m[1]!, m[2] ? +m[2] : 0] : null;
};

/** `at.id` must be unique in the fight; units with the same `group` share an initiative roll. */
export function monsterUnit(
  m: Monster,
  at: { id: string; group: string; name?: string; round?: number; side?: 0 | 1 },
): Built {
  const side = at.side ?? 1;
  const skipped: Skipped[] = [];
  const seen = new Set<string>();
  const skip = (name: string, text: string) => {
    const key = `${name}|${text}`;
    if (!seen.has(key))
      skipped.push({
        who: m.name,
        side,
        name,
        text,
        matters: !(MINOR_NAMES.test(name) || MINOR_TEXT.test(text)),
      });
    seen.add(key);
  };
  const limits: Limit[] = [];
  const casting = [...m.actions, ...m.traits, ...m.bonusActions].find((a) => /^Spellcasting/.test(a.name));
  const spellDc = +(/spell save DC (\d+)/.exec(casting?.text ?? '')?.[1] ?? 0);
  const spellHit = +(/\+(\d+) to hit with spell/.exec(casting?.text ?? '')?.[1] ?? spellDc - 8);
  const cast = (name: string, level: number): Strike | null =>
    spellDc && SPELLS[name] && !SPELLS[name].lasting
      ? castAt(name, level || SPELLS[name].level, spellHit, spellDc)
      : null;

  /** One action as a strike, or null when nothing of it can be simulated. */
  function strike(a: MonsterAction): Strike | null {
    if (/swallow/i.test(a.text)) return null;
    const { riders, left } = readRiders(a.text, a.save);
    const parts = partsOf(a);
    const header = a.text.split(/Failure:|Hit:/)[0]!;
    const report = () => {
      const l = unread(a.text, left);
      if (l.length) skip(a.name, l.join(' '));
    };
    const limited = () => {
      if (!a.recharge && !a.perDay) return {};
      limits.push(a.recharge ? { recharge: a.recharge, uses: 1 } : { uses: a.perDay });
      return { limit: limits.length - 1 };
    };
    if (a.attack && (parts.length || riders.length)) {
      const adv = /Attack Roll: [+−–-]\d+ \(with ([^)]+)\)/.exec(a.text)?.[1] ?? '';
      if (adv && !/Grappled/.test(adv)) skip(a.name, `Attack roll with ${adv}.`);
      report();
      return {
        name: a.name,
        kind: 'attack',
        bonus: a.attack.bonus,
        melee: a.attack.kind !== 'ranged',
        parts,
        riders,
        ...(/Grappled/.test(adv) ? { advGrappled: true } : {}),
        ...limited(),
      };
    }
    if (a.save && (parts.length || riders.length)) {
      const needs = [
        ...(/Grappled/.test(header) ? ['grappled'] : []),
        ...(/has the[^.]*Prone/.test(header) ? ['prone'] : []),
        ...(/has the[^.]*Restrained/.test(header) ? ['restrained', 'incapacitated'] : []),
      ] as Cond[];
      const area = areaOf(header);
      report();
      return {
        name: a.name,
        kind: 'save',
        ability: a.save.ability,
        dc: a.save.dc,
        half: a.save.half,
        parts,
        riders: riders.map(({ save, ...r }) =>
          r.ends === 'save' || r.ends === 'once' ? { ...r, ...(save ? { save } : {}) } : r,
        ),
        ...(area ? { area } : {}),
        ...(needs.length ? { needs } : {}),
        ...limited(),
      };
    }
    return null;
  }

  // ---- actions
  const made = new Map<string, Strike>();
  const byName = (name: string) => made.get(name.trim());
  for (const a of m.actions) {
    if (a.multi || /^Multiattack/.test(a.name)) continue;
    if (/^Spellcasting/.test(a.name)) {
      skip(
        a.name,
        'The spell list is missing from this app’s monster data. The only spells it casts here are damage spells named in one of its other actions.',
      );
      continue;
    }
    const s = strike(a);
    if (s) made.set(a.name, s);
    else skip(a.name, a.text);
  }
  const plans: Plan[] = [];
  /** The strikes named in a phrase such as "Fling, Lightning Strike, or Swallow". */
  const named = (text: string): Strike[] => {
    const l = [...made.values()].filter((s) =>
      new RegExp(`\\b${s.name.replace(/[^\w ]/g, '.')}\\b`).test(text),
    );
    const spell = spellIn(text);
    const s = spell && cast(...spell);
    return s ? [...l, s] : l;
  };
  for (const a of m.actions) {
    if (!a.multi) continue;
    const orAt = a.text.search(/,? or (?:it )?makes /);
    const lists: Strike[][][] = [[], []];
    const conditional = orAt >= 0 && /if (?:it|the)/.test(a.text.slice(orAt).split('.')[0]!);
    let cursor = 0;
    for (const x of a.multi) {
      const i = a.text.indexOf(x.actions[0]!, cursor);
      if (i >= 0) cursor = i + 1;
      const list = lists[orAt >= 0 && i > orAt ? 1 : 0]!;
      const choices = x.actions.flatMap((n) => byName(n) ?? []);
      if (choices.length) for (let k = 0; k < x.count; k++) list.push([...choices]);
      else skip(a.name, `Its ${x.actions.join(' or ')} attack could not be read.`);
    }
    if (conditional) {
      skip(a.name, a.text.slice(orAt).replace(/^,? /, ''));
      lists[1] = [];
    }
    const alt = / or uses ([A-Z][^.]*?) twice/.exec(a.text);
    if (alt) lists[1] = named(alt[1]!).flatMap((s) => [[s], [s]]);
    const uses =
      /(?:,| and|, and it|, it) uses (?:either )?([^.]+?)(?: if available)?(?=\.|, and makes)/.exec(a.text);
    if (uses && !alt) {
      const l = named(uses[1]!);
      if (l.length) for (let k = /twice/.test(uses[1]!) ? 2 : 1; k > 0; k--) lists[0]!.push(l);
    }
    const swap =
      /can replace (one|two|any|the ([\w ’]+?))(?: of (?:its|these|those))? attacks? with ([^.]+)/.exec(
        a.text,
      );
    if (swap) {
      const l = named(swap[3]!);
      const spell = /cast/.test(swap[3]!) ? spellIn(swap[3]!) : null;
      if (spell && !cast(...spell)) skip(a.name, `It can replace an attack by casting ${spell[0]}.`);
      const n = swap[1] === 'one' || swap[2] ? 1 : swap[1] === 'two' ? 2 : 99;
      for (const list of lists)
        for (let i = list.length - 1, k = n; i >= 0 && k > 0; i--)
          if (!swap[2] || list[i]!.some((s) => s.name === swap[2])) {
            list[i] = [...list[i]!, ...l];
            k--;
          }
    }
    for (const steps of lists) if (steps.length) plans.push({ name: a.name, steps });
  }
  for (const s of made.values()) plans.push({ name: s.name, steps: [[s]] });

  // ---- bonus actions, reactions, legendary actions
  const bonus: Strike[] = [];
  let rampage: Strike | undefined;
  for (const a of m.bonusActions) {
    const after =
      /dealing damage to a creature that (?:is|was) already Bloodied.*makes one ([\w ]+?) attack/.exec(
        a.text,
      );
    const s = after ? byName(after[1]!) : null;
    if (s) {
      if (a.perDay || a.recharge) {
        limits.push(a.recharge ? { recharge: a.recharge, uses: 1 } : { uses: a.perDay });
        rampage = { ...s, limit: limits.length - 1 };
      } else rampage = s;
      continue;
    }
    const own = strike(a);
    if (own) bonus.push(own);
    else skip(a.name, a.text);
  }
  let parry = 0;
  for (const a of m.reactions) {
    const p = /hit by a melee attack roll[^]*adds (\d+) to its AC against that attack/.exec(a.text);
    if (p) {
      parry = +p[1]!;
      const more = a.text.split(/possibly causing it to miss\./)[1]?.trim();
      if (more) skip(a.name, more);
    } else skip(a.name, a.text);
  }
  const legendary: Strike[] = [];
  for (const a of m.legendary) {
    const once = /can’t take this action again/.test(a.text) ? { once: true } : {};
    const own = a.damage.length || a.save ? strike(a) : null;
    if (own) {
      legendary.push({ ...own, ...once });
      continue;
    }
    const attack = /makes one ([^.]+?) attack/.exec(a.text);
    const l = attack
      ? attack[1]!.split(/, or | or |, /).flatMap((n) => byName(n) ?? [])
      : named(/(?:uses|casts?) ([^.]+)/.exec(a.text)?.[0] ?? '');
    if (l.length) for (const s of l) legendary.push({ ...s, ...once });
    else skip(a.name, a.text);
  }

  // ---- traits
  const done = new Set<MonsterAction>();
  const take = (re: RegExp, text?: RegExp): MonsterAction | undefined => {
    const t = m.traits.find((x) => re.test(x.name));
    if (!t || (text && !text.test(t.text))) return undefined;
    done.add(t);
    return t;
  };
  const resist = take(/^Legendary Resistance/);
  const uses = +(/(\d+)\/Day/.exec(resist?.name ?? '')?.[1] ?? resist?.perDay ?? (resist ? 3 : 0));
  const magic = take(/^Magic Resistance/, /Advantage on saving throws against spells/);
  const pack = take(/^Pack Tactics/);
  const fury = take(/^Bloodied (Fury|Frenzy)/, /Advantage on (?:melee )?attack rolls/);
  const frenzy = take(/^Blood Frenzy/, /doesn’t have all its Hit Points/);
  const fort = take(/^Undead Fortitude/);
  const evasion = take(/^Evasion/);
  const blurred = take(/^Blurred Form/);
  const regenT = take(/^Regeneration/, /regains \d+ Hit Points at the start of each of its turns/);
  const auraT = take(/^(Fire|Heat) Aura/, /At the end of each of the [^]* takes \d+ \(/);
  const burstT = m.traits.find((t) => /when it dies/.test(t.text) && t.save && t.damage.length);
  const deathBurst = burstT ? strike(burstT) : null;
  if (deathBurst) done.add(burstT!);
  let regen: Unit['regen'];
  if (regenT) {
    const stop =
      /If the [^.]*? takes ([^.]*?) damage, this trait doesn’t function/.exec(regenT.text)?.[1] ?? '';
    regen = {
      hp: +/regains (\d+)/.exec(regenT.text)![1]!,
      stop: stop
        .toLowerCase()
        .split(/ or |, /)
        .filter(Boolean),
    };
    if (/dies only if/.test(regenT.text))
      skip(regenT.name, 'It dies at 0 HP here, instead of getting up again unless acid or fire stops it.');
  }
  let aura: Unit['aura'];
  if (auraT) {
    const x = /(\d+)-foot Emanation[^.]*takes \d+ \((\d+d\d+)\) (\w+) damage/.exec(auraT.text)!;
    aura = { part: { dice: parseDice(x[2]!), type: x[3]!.toLowerCase() }, feet: +x[1]! };
  }
  for (const t of m.traits) if (!done.has(t)) skip(t.name, t.text);

  const mult: Record<string, number> = {};
  const words = (l: string[], n: number, label: string) => {
    for (const w of l) {
      const k = w.toLowerCase().trim();
      if (new RegExp(`^(?:${TYPES})$`, 'i').test(k)) mult[k] = (mult[k] ?? 1) * n;
      else skip(label, w);
    }
  };
  words(m.resist, 0.5, 'Resistance');
  words(m.vulnerable, 2, 'Vulnerability');
  words(m.immune, 0, 'Immunity');

  const swing = (s: Strike): number => {
    const dmg = s.parts.filter((p) => !p.when).reduce((n, p) => n + average(p.dice), 0) * (s.rays ?? 1);
    return s.kind === 'attack' ? dmg * hitChance(s.bonus!, 15) : dmg * (s.half ? 0.75 : 0.55);
  };
  const threat = Math.max(
    1,
    ...plans.map((p) => p.steps.reduce((n, step) => n + Math.max(0, ...step.map(swing)), 0)),
  );
  const attacks = [...made.values()].filter((s) => s.kind === 'attack');
  return {
    skipped,
    unit: {
      id: at.id,
      group: at.group,
      name: at.name ?? m.name,
      side,
      hero: false,
      type: m.type.toLowerCase(),
      ac: m.ac,
      hp: m.hp,
      startHp: m.hp,
      temp: 0,
      init: m.initiative,
      initAdv: false,
      saves: m.saves,
      saveAdv: magic ? ['spells'] : [],
      mult,
      immuneConds: m.conditionImmune.map((c) => c.toLowerCase().trim()),
      escape: Math.max(
        m.skills['Athletics'] ?? Math.floor((m.scores.str - 10) / 2),
        m.skills['Acrobatics'] ?? Math.floor((m.scores.dex - 10) / 2),
      ),
      round: at.round ?? 1,
      front: attacks.some((s) => s.melee),
      threat,
      critOn: 20,
      evasion: !!evasion,
      limits,
      plans,
      bonus,
      legendary,
      legendaryUses: legendary.length ? 3 : 0,
      legendaryResist: uses,
      pack: !!pack,
      fury: !!fury,
      furySaves: !!fury && /saving throws/.test(fury.text),
      bloodFrenzy: !!frenzy,
      blurred: !!blurred,
      ...(rampage ? { rampage } : {}),
      ...(regen ? { regen } : {}),
      fortitude: !!fort,
      ...(aura ? { aura } : {}),
      ...(deathBurst ? { deathBurst } : {}),
      parry,
    },
  };
}
