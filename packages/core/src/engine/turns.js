import { describeEffect } from '../effects.ts';
import { GEAR, META, sg } from './tables.js';
// "Your turn": what this character can do as an action, on a hit, as a bonus action, for free and as a reaction.
// Item: {s:slot, n:name, t:text, cost:text, u:resource, k:how many, at:attack to roll, x:times}
export const SLOTN = {
  act: 'Action: pick one',
  hit: 'When you hit',
  bonus: 'Bonus action: pick one',
  free: 'Costs no action',
  react: 'Reaction: one between turns',
};
export const BSP = {
  Barkskin: 'Touch someone: their AC is at least 17 for 1 hour.',
  'Divine Favor': 'Your weapon hits deal an extra 1d4 Radiant for 1 minute.',
  'Divine Smite':
    'Right after you hit with a melee weapon or unarmed strike: 2d8 extra Radiant damage, 3d8 against a Fiend or Undead, and 1d8 more for each slot level above 1.',
  'Divine Word':
    'Creatures you choose within 30 feet make a Charisma save; the fewer hit points they have, the worse it is.',
  'Dragon’s Breath':
    'Touch someone: they can use an action to breathe a 15-foot cone, 3d6 damage, Dexterity save for half.',
  'Ensnaring Strike':
    'Right after you hit with a weapon: Strength save or the target is Restrained and takes 1d6 at the start of each of its turns.',
  'Expeditious Retreat': 'Dash now, and again as a bonus action on later turns.',
  'Flame Blade':
    'A fiery blade in your hand. Attack with it as an action for 3d6 Fire plus your spellcasting modifier.',
  'Healing Word':
    'Someone within 60 feet regains 2d4 + your spellcasting modifier, and 2d4 more for each slot level above 1.',
  Hex: 'Curse a target within 90 feet: each of your attacks that hits it deals an extra 1d6 Necrotic. If it drops to 0 HP, a later bonus action moves the curse.',
  'Hunter’s Mark':
    'Mark a target within 90 feet: each of your attack rolls that hits it deals an extra Force die (1d6). If it drops to 0 HP, a later bonus action moves the mark.',
  Jump: 'Touch someone: once on each of their turns they can jump up to 30 feet by spending 10 feet of movement.',
  'Lesser Restoration': 'Touch someone: end Blinded, Deafened, Paralyzed or Poisoned.',
  'Magic Weapon': 'Touch a nonmagical weapon: +1 to hit and damage for 1 hour.',
  'Mass Healing Word': 'Up to six creatures within 60 feet regain 2d4 + your spellcasting modifier.',
  'Misty Step': 'Teleport up to 30 feet to a space you can see.',
  'Produce Flame': 'A flame in your hand. Later, throw it as an action.',
  Sanctuary:
    'Protect someone within 30 feet: attackers must pass a Wisdom save or pick another target. Ends if the protected creature attacks, casts a spell or deals damage.',
  'Searing Smite':
    'Right after you hit with a melee weapon or unarmed strike: 1d6 extra Fire, and 1d6 more at the start of each of its turns until it passes a Constitution save.',
  'Shield of Faith': 'Someone within 60 feet gains +2 AC.',
  Shillelagh:
    'Your club or quarterstaff attacks with your spellcasting modifier and a bigger damage die for 1 minute.',
  'Shining Smite':
    'Right after you hit with a melee weapon or unarmed strike: 2d6 extra Radiant, and attacks against the target have Advantage.',
  'Spiritual Weapon':
    'A floating weapon attacks at once: 1d8 Force + your spellcasting modifier. On later turns, move it 20 feet and attack again as a bonus action, with no new slot.',
  'Magic Stone': 'Touch up to three pebbles; each can then be thrown or slung as a spell attack.',
  'Kinetic Jaunt':
    '+10 feet of speed, no opportunity attacks against you, and you can pass through creatures.',
  'Ashardalon’s Stride':
    '+20 feet of speed, no opportunity attacks against you, and creatures you pass take 1d6 Fire.',
  Shield: 'When an attack hits you: +5 AC, counting against that attack, until your next turn starts.',
  'Absorb Elements':
    'When you take Acid, Cold, Fire, Lightning or Thunder damage: resist it until your next turn starts, and your first melee hit on your next turn deals 1d6 extra of that type, and 1d6 more for each slot level above 1.',
  'Hellish Rebuke':
    'When a creature you can see within 60 feet damages you: it takes 2d10 Fire, Dexterity save for half. 1d10 more for each slot level above 1.',
  Counterspell:
    'When you see a creature within 60 feet cast a spell: it makes a Constitution save, or the spell fails.',
  'Feather Fall': 'When you or others within 60 feet fall: up to five creatures drift down safely.',
};
export const MAST = {
  Cleave:
    'once per turn, attack a second creature within 5 feet of the first (no ability modifier on that damage).',
  Graze: 'on a miss, still deal damage equal to the ability modifier you attacked with.',
  Nick: 'the extra attack with a second Light weapon is part of your Attack action, so your bonus action stays free. Once per turn.',
  Push: 'push a Large or smaller target up to 10 feet away.',
  Sap: 'the target has Disadvantage on its next attack before your next turn.',
  Slow: 'if it takes damage, its speed drops 10 feet until your next turn.',
  Topple: 'Constitution save or it falls Prone.',
  Vex: 'if it takes damage, you have Advantage on your next attack against it before the end of your next turn.',
};
const short = (t) => {
  if (t.length <= 320) return t;
  const cut = t.slice(0, 320),
    end = cut.lastIndexOf('. ');
  return (
    (end > 80 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(' ')) + '…') + ' More under Features.'
  );
};
export function turns(r, c) {
  const { SPELL } = r;
  const L = r.L,
    m = r.m,
    pb = r.pb,
    o = [],
    lv = (n) => r.CS.find((z) => z.k == n)?.L || 0,
    sub = (n) => !!r.CS.find((z) => z.k == n)?.sub,
    own = (n) => r.CS.find((z) => z.own == n && z.X),
    opt = (n) => r.opts.some((x) => x[0] == n),
    ft = (n) => r.feats.some((f) => f[0] == n),
    at1 = (m) => Math.max(1, m);
  const F = r.form,
    A = GEAR[r.wear],
    plain = !A && !r.sh,
    dc = (a) => 8 + pb + m[a],
    tier = L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1;
  const add = (s, n, t, x = {}) => {
    if (x.u) {
      const e = r.res.find((y) => y[0] == x.u);
      if (e ? typeof e[1] != 'number' : !x.max) delete x.u;
      else if (!e) r.res.push([x.u, x.max]);
    }
    if (x.u) {
      x.k = x.k || 1;
      x.cost = x.cost || (x.once ? x.once : x.k + ' ' + (x.w || 'use') + (x.k > 1 ? 's' : ''));
    }
    o.push({ s, n, t, ...x, cost: x.cost || (x.atk || x.info ? '' : 'free') });
  };
  const fp = { u: 'Focus points', w: 'focus point' };
  // ---- the Attack action
  let n = 1;
  for (const k of ['barbarian', 'monk', 'paladin', 'ranger', 'fighter']) if (lv(k) >= 5) n = 2;
  if (own('Armorer')?.L >= 5 || own('Battle Smith')?.L >= 5) n = 2;
  if (lv('fighter') >= 11) n = 3;
  if (lv('fighter') >= 20) n = 4;
  const tb = opt('Thirsting Blade') && opt('Pact of the Blade') ? (opt('Devouring Blade') ? 3 : 2) : 1,
    N = ['', 'one attack', 'two attacks', 'three attacks', 'four attacks'],
    multi = F && F.b.tr.find((t) => t[0] == 'Multiattack');
  const mo = r.CS.find((z) => z.k == 'monk'),
    md = mo ? mo.at('martial_arts_die') : 0;
  r.nAtk = n;
  add(
    'act',
    'Attack',
    `Make ${N[n]}${F ? ' as a ' + F.n.toLowerCase() : ''}${n > 1 ? ' (Extra Attack is already counted)' : ''}.${Math.max(n, tb) > 1 ? ' For each one, roll' : ' Roll'} to hit, then damage.${Math.max(n, tb) > 1 ? ' You can move between attacks and change targets.' : ''}${tb > n ? ` With your pact weapon, make ${N[tb]} (${tb > 2 ? 'Devouring' : 'Thirsting'} Blade).` : ''}${multi ? ' Or use Multiattack: ' + multi[1] : ''}${F ? '' : ` ${n > 1 ? 'Any' : 'The'} attack can be a grapple or shove instead: the target saves against DC ${8 + pb + (md && plain ? Math.max(m.str, m.dex) : m.str)}.`}`,
    { atk: 1 },
  );
  if (c.sp == 'Dragonborn' && !F)
    add(
      'act',
      'Breath Weapon (replaces one attack)',
      `15-foot cone or 30-foot line: ${tier}d10 ${r.lin ? r.lin.d : 'damage'}, Dexterity save DC ${dc('con')} for half.`,
      { u: 'Breath Weapon', max: pb, part: 1 },
    );
  // ---- spells
  const beast = F && lv('druid') < 18,
    sp = [...r.known.keys()].map((k) => [k, SPELL[k]]),
    by = (t) => (beast ? [] : sp.filter((x) => x[1][4] == t).sort((a, b) => a[1][1] - b[1][1]));
  const pact = r.pact && !r.slots?.some((x) => x),
    pl = pact ? r.pact.findIndex((x) => x) + 1 : 0,
    top = Math.max(0, ...[r.slots, r.pact].flatMap((a) => (a || []).map((n, i) => (n ? i + 1 : 0)))),
    scost = (s) =>
      s[1] ? (pl && s[1] <= pl ? '1 pact slot (level ' + pl + ')' : 'level ' + s[1] + '+ slot') : 'free',
    list = (l) => l.map((x) => x[0]).join(', ');
  const sa = by('Action'),
    can = sa.filter((x) => !x[1][1]),
    slo = sa.filter((x) => x[1][1]);
  if (can.length) add('act', 'Cast a cantrip', list(can) + '.', { cost: 'free' });
  if (slo.length)
    add('act', 'Cast a spell', list(slo) + '.', {
      cost: !top ? 'each once per long rest' : pl ? '1 pact slot' : '1 spell slot',
    });
  if (beast && sp.length)
    add('act', 'No spellcasting in beast form', 'You keep concentrating on a spell you already cast.', {
      info: 1,
    });
  // ---- on a hit
  if (ft('Savage Attacker'))
    add(
      'hit',
      'Savage Attacker',
      'Once per turn, when you hit with a weapon: roll the weapon’s damage dice twice and use the better roll. Add your bonus once.' +
        (md
          ? ' Unarmed strikes aren’t weapons, so this works with a dagger or spear, not with punches.'
          : ''),
      { cost: 'free' },
    );
  if (lv('monk') >= 5)
    add(
      'hit',
      'Stunning Strike',
      `Once per turn, after a hit with a monk weapon or unarmed strike: Constitution save DC ${dc('wis')}. Fails: Stunned until your next turn starts. Passes: its speed is halved and the next attack against it has Advantage.`,
      fp,
    );
  if (lv('barbarian')) {
    const b = r.CS.find((z) => z.k == 'barbarian').at('rage_damage_bonus');
    add('hit', 'Rage damage', `While raging, add +${b} damage to every hit made with Strength.`, {
      cost: 'free',
    });
    if (sub('barbarian'))
      add(
        'hit',
        'Frenzy',
        `While raging, if you used Reckless Attack: the first target you hit on your turn with a Strength attack takes ${b}d6 extra.`,
        { cost: 'free' },
      );
    if (lv('barbarian') >= 9) {
      const B = lv('barbarian');
      add(
        'hit',
        'Brutal Strike',
        `If you used Reckless Attack, give up Advantage on one Strength attack. If it hits: ${B >= 17 ? 2 : 1}d10 extra and ${B >= 17 ? 'two different effects' : 'one effect'}: Forceful Blow (push 15 feet, then you can move half your speed after it), Hamstring Blow (speed −15 feet)${B >= 13 ? ', Staggering Blow (Disadvantage on its next save, no opportunity attacks) or Sundering Blow (+5 to the next attack by someone else)' : ''}.`,
        { cost: 'your Advantage' },
      );
    }
  }
  if (lv('rogue')) {
    const d = r.CS.find((z) => z.k == 'rogue').at('sneak_attack'),
      R = lv('rogue');
    add(
      'hit',
      'Sneak Attack',
      `Once per turn, with a Finesse or ranged weapon: ${d}d6 extra if you have Advantage, or if an ally is within 5 feet of the target and you don’t have Disadvantage.`,
      { cost: 'free' },
    );
    if (R >= 5)
      add(
        'hit',
        'Cunning Strike',
        `Give up Sneak Attack dice before rolling them${R >= 11 ? ', for up to two effects' : ''}. Save DC ${dc('dex')}. 1d6: Poison (Constitution, needs a Poisoner’s Kit), Trip (Dexterity or Prone, Large or smaller) or Withdraw (move half your speed safely).${R >= 14 ? ' 2d6: Daze. 3d6: Obscure (Blinded). 6d6: Knock Out.' : ''}`,
        { cost: 'Sneak Attack dice' },
      );
  }
  if (lv('fighter') >= 3 && sub('fighter'))
    add(
      'hit',
      'Improved Critical',
      `Your weapon and unarmed attacks are critical hits on ${lv('fighter') >= 15 ? '18 to 20' : '19 or 20'}: roll the damage dice twice.`,
      { cost: 'free' },
    );
  if (lv('paladin') >= 11)
    add(
      'hit',
      'Radiant Strikes',
      'Every hit with a melee weapon or unarmed strike deals 1d8 extra Radiant.',
      { cost: 'free' },
    );
  if (opt('Divine Strike'))
    add(
      'hit',
      'Divine Strike',
      `Once on your turn, a weapon hit deals ${lv('cleric') >= 14 ? 2 : 1}d8 extra Necrotic or Radiant.`,
      { cost: 'free' },
    );
  if (opt('Primal Strike'))
    add(
      'hit',
      'Primal Strike',
      `Once on your turn, a weapon or beast-form hit deals ${lv('druid') >= 15 ? 2 : 1}d8 extra Cold, Fire, Lightning or Thunder.`,
      { cost: 'free' },
    );
  if (r.known.has("Hunter's Mark"))
    add(
      'hit',
      'Hunter’s Mark',
      `Each attack roll that hits your marked target deals 1d${lv('ranger') >= 20 ? 10 : 6} extra Force.${lv('ranger') >= 11 && sub('ranger') ? ' Once per turn, another creature within 30 feet of it takes that extra damage too.' : ''}`,
      { cost: 'while the mark lasts' },
    );
  if (r.known.has('Hex'))
    add('hit', 'Hex', 'Each attack roll that hits your hexed target deals 1d6 extra Necrotic.', {
      cost: 'while the hex lasts',
    });
  if (opt('Colossus Slayer'))
    add(
      'hit',
      'Colossus Slayer',
      'Once per turn, a weapon hit deals 1d8 extra if the target is already missing hit points.',
      { cost: 'free' },
    );
  if (opt('Horde Breaker'))
    add(
      'free',
      'Horde Breaker',
      'Once on your turn, when you attack with a weapon: attack a second creature within 5 feet of the first with the same weapon.',
      { cost: 'free' },
    );
  if (opt('Eldritch Smite') && opt('Pact of the Blade'))
    add(
      'hit',
      'Eldritch Smite',
      'Once per turn, when your pact weapon hits: 1d8 Force plus 1d8 per slot level, and a Huge or smaller target falls Prone.',
      { cost: '1 pact slot' },
    );
  if (lv('warlock') >= 14 && sub('warlock'))
    add(
      'hit',
      'Hurl Through Hell',
      `Once per turn after a hit: Charisma save DC ${dc('cha')} or it vanishes until the end of your next turn and takes 8d10 Psychic (not Fiends).`,
      { u: 'Hurl Through Hell', max: 1, once: 'once per long rest' },
    );
  if (lv('monk') >= 17 && sub('monk'))
    add(
      'hit',
      'Quivering Palm',
      `After an unarmed hit, plant vibrations. Later, give up an attack or use an action to end them: 10d12 Force, Constitution save DC ${dc('wis')} for half.`,
      { ...fp, k: 4 },
    );
  if (lv('monk') >= 3 && sub('monk'))
    add(
      'hit',
      'Open Hand Technique',
      `Each Flurry of Blows hit can also do one of these: Addle (no opportunity attacks), Push (Strength save DC ${dc('wis')} or 15 feet away) or Topple (Dexterity save DC ${dc('wis')} or Prone).`,
      { cost: 'free' },
    );
  if (c.sp == 'Goliath' && c.lin && /Fire|Frost|Hill/.test(c.lin)) {
    const [a, b] = {
      Fire: ['Fire’s Burn', '1d10 extra Fire damage.'],
      Frost: ['Frost’s Chill', '1d6 extra Cold damage, and its speed drops 10 feet until your next turn.'],
      Hill: ['Hill’s Tumble', 'a Large or smaller target falls Prone, no save.'],
    }[c.lin];
    add('hit', a, 'After an attack roll hits and deals damage: ' + b, { u: a, max: pb });
  }
  if (own('Battle Smith')?.L >= 9)
    add(
      'hit',
      'Arcane Jolt',
      `Once per turn, when your magic weapon or defender hits: ${own('Battle Smith').L >= 15 ? 4 : 2}d6 extra Force, or heal someone within 30 feet of the target by that much.`,
      { u: 'Arcane Jolt' },
    );
  if (ft('Grappler'))
    add(
      'hit',
      'Grappler',
      'Once per turn, an unarmed hit from your Attack action can deal damage and also grapple. You have Advantage against creatures you hold.',
      { cost: 'free' },
    );
  if (ft('Great Weapon Fighting'))
    add(
      'hit',
      'Great Weapon Fighting',
      'With a melee weapon held in two hands, count every 1 or 2 on a damage die as a 3.',
      { cost: 'free' },
    );
  if (!F) {
    const ms = {};
    for (const a of r.at) if (MAST[a.x]) (ms[a.x] = ms[a.x] || new Set()).add(a.n.replace(/ \+\d$/, ''));
    for (const x in ms)
      add('hit', x + ' (' + [...ms[x]].join(', ') + ')', MAST[x][0].toUpperCase() + MAST[x].slice(1), {
        cost: 'free',
      });
  }
  // ---- bonus actions
  const light = r.inv.filter((i) => GEAR[i.n]?.c == 'Weapon' && GEAR[i.n].p.includes('Light'));
  const ua = r.at.find((a) => a.n == 'Unarmed strike'),
    pun = F ? {} : { at: ua };
  if (lv('monk')) {
    if (plain)
      add(
        'bonus',
        'Bonus Unarmed Strike',
        'Make one unarmed strike. You can do this every turn, even if you didn’t attack with your action.',
        { cost: 'free', ...pun, x: 1 },
      );
    if (lv('monk') >= 2) {
      const h = lv('monk') >= 10;
      add(
        'bonus',
        'Flurry of Blows',
        `Make ${h ? 'three' : 'two'} unarmed strikes. This replaces the single bonus strike; you don’t get both.`,
        { ...fp, ...pun, x: h ? 3 : 2 },
      );
      add('bonus', 'Patient Defense', 'Disengage: your movement provokes no opportunity attacks this turn.', {
        cost: 'free',
      });
      add(
        'bonus',
        'Patient Defense, stronger',
        'Disengage and Dodge: attacks against you have Disadvantage until your next turn.' +
          (h ? ` You also gain 2d${md} temporary hit points.` : ''),
        fp,
      );
      add('bonus', 'Step of the Wind', `Dash: move up to ${r.spd} more feet.`, { cost: 'free' });
      add(
        'bonus',
        'Step of the Wind, stronger',
        `Dash and Disengage, and your jumps go twice as far this turn.${h ? ' You can bring a willing creature within 5 feet along.' : ''}`,
        fp,
      );
    }
    if (sub('monk') && lv('monk') >= 6)
      add('bonus', 'Wholeness of Body', `Regain 1d${md}${sg(m.wis)} hit points.`, {
        u: 'Wholeness of Body',
        max: at1(m.wis),
      });
    if (sub('monk') && lv('monk') >= 11)
      add('free', 'Fleet Step', 'After any other bonus action, you can also use Step of the Wind.', {
        cost: 'free, or 1 focus point for the stronger one',
      });
  }
  if (!F && !r.sh && (light.length > 1 || light.some((i) => i.q > 1)))
    add(
      'bonus',
      'Attack with a second Light weapon',
      `After you attack with a Light weapon using your action, make one attack with a different one (${[...new Set(light.map((i) => i.n.toLowerCase()))].join(', ')}). ${ft('Two-Weapon Fighting') ? 'Add your modifier to the damage as normal.' : 'Don’t add your ability modifier to the damage.'}`,
      { cost: 'free' },
    );
  if (lv('barbarian') && A?.a != 'heavy')
    add(
      'bonus',
      'Rage',
      `Resist Bludgeoning, Piercing and Slashing damage, deal extra damage with Strength, and have Advantage on Strength checks and saves. No spells. ${lv('barbarian') >= 15 ? 'Lasts 10 minutes.' : 'Lasts to the end of your next turn; keep it going by attacking an enemy, forcing a save or spending a bonus action.'}${lv('barbarian') >= 7 ? ' You can move half your speed as you start.' : ''}`,
      { u: 'Rages', w: 'rage' },
    );
  if (lv('barbarian') >= 14 && sub('barbarian'))
    add(
      'bonus',
      'Intimidating Presence',
      `Creatures you choose within 30 feet: Wisdom save DC ${dc('str')} or Frightened for 1 minute.`,
      { u: 'Intimidating Presence', max: 1, once: 'once per long rest' },
    );
  if (lv('bard'))
    add(
      'bonus',
      'Bardic Inspiration',
      `Give someone within 60 feet a d${r.CS.find((z) => z.k == 'bard').at('bardic_inspiration_die')}. In the next hour they can add it to one failed d20 roll.`,
      { u: 'Inspiration' },
    );
  if (lv('druid') >= 2)
    add(
      'bonus',
      F ? 'Leave beast form' : 'Wild Shape',
      F
        ? 'Return to your own shape.'
        : 'Turn into a beast you know. Pick it in the Wild Shape section, which also spends the use.',
      { cost: F ? 'free' : '1 Wild Shape use', nb: 1 },
    );
  if (lv('fighter'))
    add(
      'bonus',
      'Second Wind',
      `Regain 1d10+${lv('fighter')} hit points.${lv('fighter') >= 5 ? ' You can also move half your speed without opportunity attacks.' : ''}`,
      { u: 'Second Wind' },
    );
  if (lv('paladin')) {
    add(
      'bonus',
      'Lay On Hands',
      `Touch someone, or yourself: heal any amount from your pool of ${5 * lv('paladin')}. 5 points end Poisoned instead.`,
      { cost: 'points from your pool' },
    );
    if (lv('paladin') >= 3)
      add(
        'bonus',
        'Divine Sense',
        'For 10 minutes, know where Celestials, Fiends and Undead are within 60 feet.',
        { u: 'Channel Divinity', w: 'Channel Divinity' },
      );
    if (lv('paladin') >= 20 && sub('paladin'))
      add(
        'bonus',
        'Holy Nimbus',
        `For 10 minutes, enemies starting their turn in your aura take ${m.cha + pb} Radiant.`,
        { u: 'Holy Nimbus', max: 1, once: 'once per long rest' },
      );
  }
  if (lv('ranger') >= 14)
    add('bonus', 'Nature’s Veil', 'Turn Invisible until the end of your next turn.', {
      u: 'Nature’s Veil',
      max: at1(m.wis),
    });
  if (lv('rogue') >= 2) add('bonus', 'Cunning Action', 'Dash, Disengage or Hide.', { cost: 'free' });
  if (lv('rogue') >= 3) {
    add(
      'bonus',
      'Steady Aim',
      'Advantage on your next attack this turn. Only if you haven’t moved, and you can’t move afterwards.',
      { cost: 'your movement' },
    );
    if (sub('rogue'))
      add('bonus', 'Fast Hands', 'Pick a lock or pocket, disarm a trap, or use an object or magic item.', {
        cost: 'free',
      });
  }
  if (lv('sorcerer')) {
    add(
      'bonus',
      'Innate Sorcery',
      'For 1 minute: your Sorcerer spells have +1 save DC and Advantage on attack rolls.',
      { u: 'Innate Sorcery' },
    );
    if (opt('Quickened Spell'))
      add(
        'bonus',
        'Quickened Spell',
        'Cast a spell that normally takes an action. You can’t also cast another level 1+ spell this turn.',
        { u: 'Sorcery points', w: 'sorcery point', k: 2 },
      );
    if (lv('sorcerer') >= 2)
      add(
        'bonus',
        'Create a spell slot',
        'Level 1 costs 2 points, level 2 costs 3, level 3 costs 5, level 4 costs 6, level 5 costs 7.',
        { cost: 'sorcery points' },
      );
    if (lv('sorcerer') >= 14 && sub('sorcerer'))
      add('bonus', 'Dragon Wings', 'Fly 60 feet for 1 hour.', {
        u: 'Dragon Wings',
        max: 1,
        once: 'once per long rest',
      });
  }
  if (opt('Pact of the Blade'))
    add(
      'bonus',
      'Conjure your pact weapon',
      'A melee weapon of your choice appears in your hand. It can attack with Charisma.',
      { cost: 'free' },
    );
  if (own('Artillerist')) {
    add('act', 'Create an Eldritch Cannon', 'Place a small or tiny cannon within 5 feet. It lasts 1 hour.', {
      u: 'Free cannon',
      once: 'one free per long rest, then a slot',
    });
    add(
      'bonus',
      'Fire your cannon',
      'Within 60 feet of it: move it 15 feet and use its effect. The numbers are under Attacks.',
      { cost: 'free' },
    );
  }
  if (own('Battle Smith'))
    add(
      'bonus',
      'Command your Steel Defender',
      'It attacks (Rend), repairs, or takes another action. Without this it only Dodges.',
      { cost: 'free' },
    );
  if (r.CS.some((z) => z.model == 'Guardian'))
    add('bonus', 'Defensive Field', `Gain ${lv('artificer14')} temporary hit points.`, {
      u: 'Defensive Field',
    });
  if (c.sp == 'Goliath' && c.lin == 'Cloud')
    add('bonus', 'Cloud’s Jaunt', 'Teleport up to 30 feet to a space you can see.', {
      u: 'Cloud’s Jaunt',
      max: pb,
    });
  if (c.sp == 'Goliath' && L >= 5)
    add(
      'bonus',
      'Large Form',
      'For 10 minutes: Large size, Advantage on Strength checks and +10 feet of speed.',
      { u: 'Large Form', max: 1, once: 'once per long rest' },
    );
  if (c.sp == 'Orc')
    add('bonus', 'Adrenaline Rush', `Dash, and gain ${pb} temporary hit points.`, {
      u: 'Adrenaline Rush',
      max: pb,
    });
  if (c.sp == 'Dragonborn' && L >= 5)
    add('bonus', 'Draconic Flight', 'Fly at your speed for 10 minutes.', {
      u: 'Draconic Flight',
      max: 1,
      once: 'once per long rest',
    });
  if (c.sp == 'Dwarf')
    add('bonus', 'Stonecunning', 'On stone, sense movement within 60 feet (Tremorsense) for 10 minutes.', {
      u: 'Stonecunning',
      max: pb,
    });
  if (ft('Boon of the Night Spirit'))
    add('bonus', 'Merge with Shadows', 'In dim light or darkness, turn Invisible until you act.', {
      cost: 'free',
    });
  if (r.inv.some((i) => i.n == 'Potion of Healing'))
    add(
      'bonus',
      'Drink a Potion of Healing',
      'Regain 2d4 + 2 hit points, or give it to someone within 5 feet.',
      { cost: '1 potion' },
    );
  const spell = (s, x) => {
    const q = x[0].replace(/'/g, '’'),
      t = x[1];
    add(
      s,
      q,
      (BSP[q] || t[13] + '.').replace('(1d6)', lv('ranger') >= 20 ? '(1d10)' : '(1d6)') +
        (t[8] ? ' Concentration.' : ''),
      {
        cost: scost(t) + (q == 'Divine Smite' && lv('paladin') >= 2 ? ', or free once a day' : ''),
        ...(t[1] > top && t[1] ? { u: q, max: 1, once: 'once per long rest', cost: '' } : { lv: t[1] }),
        ...(q == 'Hunter’s Mark' && lv('ranger')
          ? { u: 'Free Hunter’s Mark', cost: 'a free casting, or a level 1+ slot', soft: 1 }
          : {}),
      },
    );
  };
  const sb = by('Bonus Action');
  sb.forEach((x) => spell('bonus', x));
  r.oneSlot = top > 0 && sb.some((x) => x[1][1]) && slo.length > 0;
  // ---- other actions
  if (lv('cleric') >= 2) {
    const C = lv('cleric'),
      cd = { u: 'Channel Divinity', w: 'Channel Divinity' },
      d = C >= 18 ? 4 : C >= 13 ? 3 : C >= 7 ? 2 : 1;
    add(
      'act',
      'Divine Spark',
      `One creature within 30 feet: heal it by ${d}d8${sg(m.wis)}, or deal that much Necrotic or Radiant (Constitution save DC ${dc('wis')} for half).`,
      cd,
    );
    add(
      'act',
      'Turn Undead',
      `Undead you choose within 30 feet: Wisdom save DC ${dc('wis')} or Frightened and Incapacitated for 1 minute or until damaged, fleeing from you.${C >= 5 ? ` They also take ${at1(m.wis)}d8 Radiant.` : ''}`,
      cd,
    );
    if (C >= 3 && sub('cleric'))
      add(
        'act',
        'Preserve Life',
        `Share ${5 * C} hit points among Bloodied creatures within 30 feet, up to half of each one’s maximum.`,
        cd,
      );
    if (C >= 10)
      add(
        'act',
        'Divine Intervention',
        'Cast any Cleric spell of level 5 or lower, with no slot or materials.',
        { u: 'Divine Intervention', max: 1, once: 'once per long rest' },
      );
  }
  if (lv('druid') >= 2) {
    const ws = { u: 'Wild Shape', w: 'Wild Shape use' },
      D = lv('druid');
    add(
      'act',
      'Wild Companion',
      'Cast Find Familiar at once. The familiar stays until your next long rest.',
      { ...ws, cost: '1 Wild Shape use or a spell slot' },
    );
    if (D >= 3 && sub('druid'))
      add(
        'act',
        'Land’s Aid',
        `10-foot sphere within 60 feet: enemies take ${D >= 14 ? 4 : D >= 10 ? 3 : 2}d6 Necrotic (Constitution save DC ${dc('wis')} for half), and one creature regains the same dice.`,
        ws,
      );
    if (D >= 14 && sub('druid'))
      add(
        'act',
        'Nature’s Sanctuary',
        '15-foot cube of spectral trees within 120 feet for 1 minute: you and allies in it have Half Cover.',
        ws,
      );
    if (D >= 5)
      add(
        'free',
        'Wild Resurgence',
        'Once on your turn, with no Wild Shape uses left, turn a spell slot into one use.',
        { cost: '1 spell slot' },
      );
  }
  if (lv('paladin') >= 9)
    add(
      'act',
      'Abjure Foes',
      `Up to ${at1(m.cha)} creature${at1(m.cha) > 1 ? 's' : ''} within 60 feet: Wisdom save DC ${dc('cha')} or Frightened for 1 minute or until damaged, able only to move, act or use a bonus action.`,
      { u: 'Channel Divinity', w: 'Channel Divinity' },
    );
  if (lv('ranger') >= 10)
    add('act', 'Tireless', `Gain 1d8${sg(m.wis)} temporary hit points.`, { u: 'Tireless', max: at1(m.wis) });
  // ---- no action needed
  if (lv('barbarian') >= 2)
    add(
      'free',
      'Reckless Attack',
      'Decide on your first attack roll of the turn: your Strength attacks have Advantage until your next turn, and so do attacks against you.',
      { cost: 'free' },
    );
  if (lv('fighter') >= 2)
    add(
      'free',
      'Action Surge',
      `Take one more action this turn, but not to cast a spell. With Attack, that is ${N[n].replace(/ attack/, ' more attack')}.`,
      { u: 'Action Surge', surge: 1 },
    );
  if (lv('fighter') >= 9)
    add('free', 'Indomitable', `When you fail a save, reroll it with +${lv('fighter')}.`, {
      u: 'Indomitable',
    });
  if (lv('monk') >= 2)
    add(
      'free',
      'Uncanny Metabolism',
      `When you roll initiative: get all focus points back and regain 1d${md}+${lv('monk')} hit points.`,
      { u: 'Uncanny Metabolism', max: 1, once: 'once per long rest', fill: 'Focus points' },
    );
  if (lv('monk') >= 14) add('free', 'Disciplined Survivor', 'When you fail a save, reroll it.', fp);
  if (lv('monk') >= 18)
    add(
      'free',
      'Superior Defense',
      'At the start of your turn: resist all damage except Force for 1 minute.',
      { ...fp, k: 3 },
    );
  if (lv('paladin') >= 3 && sub('paladin'))
    add(
      'free',
      'Sacred Weapon',
      `When you take the Attack action: +${at1(m.cha)} to hit with one melee weapon for 10 minutes, and it can deal Radiant damage.`,
      { u: 'Channel Divinity', w: 'Channel Divinity' },
    );
  if (lv('bard') >= 14 && sub('bard'))
    add(
      'free',
      'Peerless Skill',
      'When you fail an ability check or attack roll, add your inspiration die. Only spent if that makes it succeed.',
      { u: 'Inspiration' },
    );
  if (lv('warlock') >= 6 && sub('warlock'))
    add('free', 'Dark One’s Own Luck', 'Add 1d10 to an ability check or save, after seeing the roll.', {
      u: 'Dark One’s Own Luck',
      max: at1(m.cha),
    });
  if (lv('rogue') >= 20)
    add('free', 'Stroke of Luck', 'Turn a failed d20 roll into a 20.', {
      u: 'Stroke of Luck',
      max: 1,
      once: 'once per rest',
    });
  for (const x of r.opts)
    if (META.some((y) => y[0] == x[0]) && x[0] != 'Quickened Spell')
      add('free', x[0], 'When you cast a spell: ' + x[1].replace(/^\d points?: /, '') + '.', {
        u: 'Sorcery points',
        w: 'sorcery point',
        k: +x[1][0],
      });
  if (ft('Boon of Combat Prowess'))
    add('free', 'Boon of Combat Prowess', 'Once per turn, turn a missed attack into a hit.', {
      cost: 'free',
    });
  if (ft('Boon of Dimensional Travel'))
    add('free', 'Blink Steps', 'Right after an Attack or Magic action, teleport up to 30 feet.', {
      cost: 'free',
    });
  if (c.sp == 'Halfling')
    add('free', 'Luck', 'When you roll a 1 on a d20, reroll it and use the new roll.', { cost: 'free' });
  if (c.sp == 'Orc')
    add('free', 'Relentless Endurance', 'When you drop to 0 HP, drop to 1 instead.', {
      u: 'Relentless Endurance',
      max: 1,
      once: 'once per long rest',
    });
  if (lv('barbarian') >= 11)
    add(
      'free',
      'Relentless Rage',
      `If you drop to 0 HP while raging: Constitution save DC 10, 5 higher each time until you rest, to have ${2 * lv('barbarian')} HP instead.`,
      { cost: 'free' },
    );
  // ---- reactions
  add(
    'react',
    'Opportunity attack',
    `When an enemy you can see leaves your reach: make one melee attack.${n > 1 ? ' Only one, Extra Attack doesn’t count here.' : ''}`,
    { cost: 'free' },
  );
  if (lv('monk') >= 3) {
    const M = lv('monk');
    add(
      'react',
      'Deflect Attacks',
      `When an attack hits you${M >= 13 ? '' : ' with Bludgeoning, Piercing or Slashing damage'}: reduce the damage by 1d10+${m.dex + M}.`,
      { cost: 'free' },
    );
    add(
      'react',
      'Deflect Attacks, sent back',
      `Only if you reduced the damage to 0, as part of the same reaction: a creature within 5 feet (60 if the attack was ranged) makes a Dexterity save DC ${dc('wis')} or takes 2d${md}${sg(m.dex)}.`,
      { ...fp, part: 1 },
    );
    if (M >= 4) add('react', 'Slow Fall', `Take ${5 * M} less falling damage.`, { cost: 'free' });
  }
  if (lv('barbarian') >= 10 && sub('barbarian'))
    add(
      'react',
      'Retaliation',
      'When a creature within 5 feet damages you: make one melee attack against it.',
      { cost: 'free' },
    );
  if (lv('rogue') >= 5)
    add('react', 'Uncanny Dodge', 'When an attacker you can see hits you: halve the damage.', {
      cost: 'free',
    });
  if (lv('bard') >= 3 && sub('bard'))
    add(
      'react',
      'Cutting Words',
      'When a creature within 60 feet succeeds on a check or attack, or rolls damage: subtract your inspiration die.',
      { u: 'Inspiration' },
    );
  if (lv('bard') >= 7)
    add(
      'react',
      'Countercharm',
      'When you or someone within 30 feet fails a save against being Charmed or Frightened: they reroll with Advantage.',
      { cost: 'free' },
    );
  if (lv('ranger') >= 15 && sub('ranger'))
    add(
      'react',
      'Superior Hunter’s Defense',
      'When you take damage: resist that type until the end of the turn.',
      { cost: 'free' },
    );
  if (r.res.some((x) => x[0] == 'Flash of Genius'))
    add(
      'react',
      'Flash of Genius',
      `When you or someone within 30 feet makes a check or save: add +${at1(m.int)}.`,
      { u: 'Flash of Genius' },
    );
  if (c.sp == 'Goliath' && c.lin == 'Stone')
    add('react', 'Stone’s Endurance', `When you take damage: reduce it by 1d12${sg(m.con)}.`, {
      u: 'Stone’s Endurance',
      max: pb,
    });
  if (c.sp == 'Goliath' && c.lin == 'Storm')
    add('react', 'Storm’s Thunder', 'When a creature within 60 feet damages you: it takes 1d8 Thunder.', {
      u: 'Storm’s Thunder',
      max: pb,
    });
  by('Reaction').forEach((x) => spell('react', x));
  // spells cast from magic items
  if (!F)
    for (const a of r.mx || [])
      if (a.live)
        for (const e of a.item.effects) {
          const q = e.kind == 'spell' && SPELL[e.spell],
            s = q && { Action: 'act', 'Bonus Action': 'bonus', Reaction: 'react' }[q[4]];
          if (!s) continue;
          const k = /charge/.test(e.cost || '') && a.charges ? parseInt(e.cost) : NaN;
          add(s, `${e.spell} from ${a.name}`, `${q[13]}. The item’s own text gives its save DC and limits.`, {
            ...(k > 0 ? { u: a.charges, k } : {}),
            cost: k === 0 ? 'free' : e.cost || 'see the item',
          });
        }
  // homebrew features
  for (const f of r.traits || []) {
    const { slot, text, effects, cost } = f.feature;
    if (slot)
      add(slot, f.name, short(text) || effects.map(describeEffect).join('. ') || 'See Features.', {
        ...(f.uses ? { u: f.uses } : cost ? { u: cost.of, k: cost.n } : {}),
        cost: !f.uses && cost && !r.res.some((x) => x[0] == cost.of) ? cost.n + ' ' + cost.of : '',
      });
  }
  r.extra = r.CS.some((z) => z.own && !z.X && !z.H) || c.cx.some((x) => /Feat/.test(x.k));
  return o;
}
// What a short rest gives back. The Short rest button uses the same lists.
export const SRALL = (r) => [
    'Focus points',
    'Action Surge',
    'Adrenaline Rush',
    'Stroke of Luck',
    ...((r.CS.find((z) => z.k == 'bard')?.L || 0) >= 5 ? ['Inspiration'] : []),
    ...(r.traits || []).filter((f) => f.uses && f.feature.uses.back == 'short').map((f) => f.uses),
  ],
  SRONE = ['Rages', 'Channel Divinity', 'Wild Shape', 'Second Wind'];
export function rests(r, c) {
  const m = r.m.con,
    lv = (n) => r.CS.find((z) => z.k == n)?.L || 0,
    sub = (n) => !!r.CS.find((z) => z.k == n)?.sub,
    num = r.res.filter((x) => typeof x[1] == 'number'),
    nm = (x) => x[0] + ' (' + x[1] + ')',
    all = SRALL(r),
    o = [];
  const slots = (n) =>
    'Spell slots worth up to ' +
    n +
    ' level' +
    (n > 1 ? 's' : '') +
    ' in total, none of level 6 or higher. Once per long rest.';
  const hd = r.CS.map((z) => ({ n: z.L, d: z.C.hd, cn: z.C.n })),
    avg = (d) => {
      let t = 0;
      for (let i = 1; i <= d; i++) t += Math.max(1, i + m);
      t /= d;
      return String(Math.round(t * 10) / 10);
    };
  o.push([
    'Hit dice',
    `You have ${hd.map((h) => h.n + 'd' + h.d + (hd[1] ? ' from ' + h.cn : '')).join(' and ')}: one for each level.`,
  ]);
  o.push([
    'Getting HP back',
    `For each hit die you spend, roll ${hd.map((h) => '1d' + h.d + (m ? sg(m) : '') + (hd[1] ? ' (' + h.cn + ')' : '')).join(' or ')} and regain that many HP, at least 1. That is the die plus your Constitution modifier (${sg(m)}), about ${hd
      .map((h) => avg(h.d))
      .filter((x, i, a) => a.indexOf(x) == i)
      .join(
        ' or ',
      )} HP a die. Spend as many as you like, deciding after each roll. You can’t go above ${r.hp} HP.`,
  ]);
  const A = num.filter((x) => all.includes(x[0])).map(nm);
  if (r.pact?.some((x) => x)) A.unshift('All pact slots (' + r.pact.reduce((a, x) => a + (x || 0), 0) + ')');
  if (lv('wizard') >= 20) A.push('Signature Spells');
  if (r.feats.some((f) => f[0] == 'Boon of Fate')) A.push('Boon of Fate');
  if (A.length) o.push(['Fully back', A.join(', ') + '.']);
  const O = num.filter((x) => SRONE.includes(x[0]));
  if (O.length) o.push(['One use back', O.map(nm).join(', ') + '. The rest return on a long rest.']);
  if (lv('wizard')) o.push(['Arcane Recovery', slots(Math.ceil(lv('wizard') / 2))]);
  if (lv('druid') >= 6 && sub('druid')) o.push(['Natural Recovery', slots(Math.ceil(lv('druid') / 2))]);
  if (lv('sorcerer') >= 5)
    o.push([
      'Sorcerous Restoration',
      `Up to ${Math.floor(lv('sorcerer') / 2)} sorcery points. Once per long rest.`,
    ]);
  if (lv('ranger') >= 10) o.push(['Tireless', 'Your Exhaustion drops by 1 level.']);
  if (lv('barbarian') >= 11) o.push(['Relentless Rage', 'Its save DC goes back to 10.']);
  if (lv('wizard') >= 5)
    o.push(['Memorize Spell', 'Swap one prepared level 1+ Wizard spell for another from your spellbook.']);
  if (lv('ranger') >= 3 && sub('ranger'))
    o.push([
      'Hunter options',
      'You can switch your Hunter’s Prey choice' +
        (lv('ranger') >= 7 ? ' and your Defensive Tactics choice' : '') +
        '.',
    ]);
  if (lv('warlock') >= 10 && sub('warlock'))
    o.push(['Fiendish Resilience', 'Choose a damage type to resist, except Force.']);
  const LR = num
    .filter(
      (x) => !all.includes(x[0]) && !SRONE.includes(x[0]) && !/at once|can have made| charges$/.test(x[0]),
    )
    .map(nm);
  if (r.slots?.some((x) => x)) LR.unshift('Spell slots');
  if (lv('paladin')) LR.push('Lay On Hands pool (' + 5 * lv('paladin') + ')');
  if (
    lv('paladin') >= 2 ||
    (c.lin && r.lin?.s?.length > 1) ||
    r.feats.some((f) => f[0] == 'Magic Initiate') ||
    lv('warlock') >= 9
  )
    LR.push('spells you can cast free once a day');
  if (lv('warlock') >= 2) LR.push('Magical Cunning');
  const ch = (r.mx || []).filter((a) => a.charges);
  if (ch.length)
    o.push([
      'Magic items',
      ch
        .map((a) => {
          const e = a.item.effects.find((e) => e.kind == 'charges');
          return `${a.charges} (${e.max}): ${e.back == 'never' ? 'do not come back' : 'regain ' + e.back}.`;
        })
        .join(' ') + ' A short rest does not restore them.',
    ]);
  o.push([
    'Not back until a long rest',
    (LR.length ? LR.join(', ') + ', and spent' : 'Spent') + ' hit dice.',
  ]);
  return o;
}
export const RESTI =
    'A short rest is 1 hour of quiet: talking, eating, reading or keeping watch. You need at least 1 HP to start. Rolling initiative, taking damage or casting anything but a cantrip interrupts it, and an interrupted rest gives nothing.',
  RESTL =
    'A long rest is at least 8 hours. It returns all your HP and all your hit dice, along with everything above.';
export const ANY =
  'Anyone can also use an action to Dash (move your speed again), Disengage (no opportunity attacks), Dodge (attacks against you have Disadvantage), Help, Hide, Ready, Search, Study, Influence or Utilize an object.';
