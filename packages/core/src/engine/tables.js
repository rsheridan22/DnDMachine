import { characterData } from '@dnd/content';
// A private copy: the lines below add the artificer and extra spells to it.
export const SRD = structuredClone(characterData);
// Rules engine: tables, choices and derived numbers. No DOM here, so it can be tested in Node.
// Artificer is NOT in the SRD. Only its numbers, feature names and spell tags are here, with brief original notes; players add details from their own book.
{
  const p = [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
    st = (...a) => Array.from({ length: 20 }, (_, i) => a.reduce((v, [l, n]) => (i + 1 >= l ? n : v), 0));
  SRD.cs.artificer = {
    cantrips_known: st([1, 2], [10, 3], [14, 4]),
    prepared_spells: p,
    plans: st([2, 4], [6, 5], [10, 6], [14, 7], [18, 8]),
    made: st([2, 2], [6, 3], [10, 4], [14, 5], [18, 6]),
  };
  SRD.feat.artificer = [
    [1, 'Spellcasting', 'Cast and prepare Artificer spells, using tools as your focus.'],
    [1, 'Tinker’s Magic', 'Conjure simple mundane items.'],
    [2, 'Replicate Magic Item', 'Learn plans and make temporary magic items from them.'],
    [6, 'Magic Item Tinker', 'More ways to use the items you make.'],
    [7, 'Flash of Genius', 'Use Intelligence to help a failed check or save.'],
    [10, 'Magic Item Adept', 'Attune to more magic items.'],
    [11, 'Spell-Storing Item', 'Put a spell in an item for others to use.'],
    [14, 'Advanced Artifice', 'Better attunement, and Flash of Genius recovers faster.'],
    [18, 'Magic Item Master', 'Attune to still more magic items.'],
    [20, 'Soul of Artifice', 'Your items help keep you alive.'],
  ];
  const l =
    "Acid Splash|Dancing Lights|Elementalism|Fire Bolt|Guidance|Light|Mage Hand|Mending|Message|Poison Spray|Prestidigitation|Ray of Frost|Resistance|Shocking Grasp|Spare the Dying|True Strike|Alarm|Cure Wounds|Detect Magic|Disguise Self|Expeditious Retreat|Faerie Fire|False Life|Feather Fall|Grease|Identify|Jump|Longstrider|Purify Food and Drink|Sanctuary|Aid|Alter Self|Arcane Lock|Blur|Continual Flame|Darkvision|Dragon's Breath|Enhance Ability|Enlarge/Reduce|Heat Metal|Invisibility|Lesser Restoration|Levitate|Magic Mouth|Magic Weapon|Protection from Poison|Rope Trick|See Invisibility|Spider Climb|Web|Blink|Create Food and Water|Dispel Magic|Fly|Glyph of Warding|Haste|Protection from Energy|Revivify|Water Breathing|Water Walk|Arcane Eye|Fabricate|Freedom of Movement|Faithful Hound|Private Sanctum|Resilient Sphere|Secret Chest|Stone Shape|Stoneskin|Animate Objects|Arcane Hand|Creation|Greater Restoration|Wall of Stone".split(
      '|',
    );
  for (const n of l) {
    const x = SRD.spells.find((s) => s[0] == n);
    if (!x) throw Error('No spell ' + n);
    x[3].push('artificer');
    if (!/^(Elementalism|True Strike|Dragon's Breath)$/.test(n)) x[3].push('artificer14');
  }
  // Artificer spells outside the SRD: casting facts with original notes. name|level|school|time|range|components|duration|conc|ritual|damage|save|attack|note
  for (const q of `Booming Blade|0|Evocation|Action|Self|SM|1 round||||||Weapon hit that punishes the target for moving
Create Bonfire|0|Conjuration|Action|60 feet|VS|1 minute|1||1d8 Fire|DEX||Small fire that burns whoever stands in it
Frostbite|0|Evocation|Action|60 feet|VS|Instantaneous|||1d6 Cold|CON||Numbing cold spoils a weapon attack
Green-Flame Blade|0|Evocation|Action|Self|SM|Instantaneous||||||Weapon hit whose fire leaps to a neighbour
Magic Stone|0|Transmutation|Bonus Action|Touch|VS|1 minute||||||Pebbles thrown with your casting stat
Sword Burst|0|Conjuration|Action|Self|V|Instantaneous|||1d6 Force|DEX||Spectral blades hit everyone beside you
Thorn Whip|0|Transmutation|Action|30 feet|VSM|Instantaneous|||1d6 Piercing||Melee attack|Vine that drags a creature closer
Thunderclap|0|Evocation|Action|Self|S|Instantaneous|||1d6 Thunder|CON||Loud blast hits everyone beside you
Absorb Elements|1|Abjuration|Reaction|Self|S|1 round||||||Resist an element, then hit back with it
Catapult|1|Transmutation|Action|60 feet|S|Instantaneous|||3d8 Bludgeoning|DEX||Fling an object at someone
Snare|1|Abjuration|1 minute|Touch|SM|8 hours||||DEX||Hidden rope trap hoists a creature
Tasha's Caustic Brew|1|Evocation|Action|Self|VSM|1 minute|1||2d4 Acid|DEX||Line of acid that keeps burning
Air Bubble|2|Conjuration|Action|60 feet|S|24 hours||||||Fresh air around a creature's head
Kinetic Jaunt|2|Transmutation|Bonus Action|Self|S|1 minute|1|||||Move faster and slip past enemies
Pyrotechnics|2|Transmutation|Action|60 feet|VS|Instantaneous||||CON||Turn a fire into blinding flashes or smoke
Skywrite|2|Transmutation|Action|Sight|VS|1 day|1|1||||Write words in the clouds
Vortex Warp|2|Conjuration|Action|90 feet|VS|Instantaneous||||CON||Teleport another creature
Ashardalon's Stride|3|Transmutation|Bonus Action|Self|VS|1 minute|1||1d6 Fire|||Run fast, scorching those you pass
Catnap|3|Enchantment|Action|30 feet|SM|10 minutes||||||A short rest in ten minutes
Elemental Weapon|3|Transmutation|Action|Touch|VS|1 hour|1|||||Weapon gains accuracy and elemental damage
Flame Arrows|3|Transmutation|Action|Touch|VS|1 hour|1||1d6 Fire|||Ammunition deals extra fire damage
Intellect Fortress|3|Abjuration|Action|30 feet|V|1 hour|1|||||Protect a mind from mental attacks
Tiny Servant|3|Transmutation|1 minute|Touch|VS|8 hours||||||A small object becomes your helper
Elemental Bane|4|Transmutation|Action|90 feet|VS|1 minute|1|||CON||Strip resistance to one element
Summon Construct|4|Conjuration|Action|90 feet|VSM|1 hour|1|||||Call a construct spirit to fight
Create Spelljamming Helm|5|Transmutation|Action|Touch|VSM|Instantaneous||||||Turn a chair into a ship's magical helm
Skill Empowerment|5|Transmutation|Action|Touch|VS|1 hour|1|||||Grant expertise in a skill
Transmute Rock|5|Transmutation|Action|120 feet|VSM|Instantaneous||||||Turn rock to mud, or mud to rock`.split(
    '\n',
  )) {
    const v = q.split('|');
    if (v.length != 13) throw Error(q);
    SRD.spells.push([
      v[0],
      +v[1],
      v[2],
      ['artificer14'],
      v[3],
      v[4],
      v[5],
      v[6],
      +v[7],
      +v[8],
      v[9],
      v[10],
      v[11],
      v[12] + ' (see your book)',
    ]);
  }
  // Druid spells outside the SRD, as listed on a player's own sheet. Same columns as above.
  for (const n of ['Magic Stone', 'Absorb Elements', 'Skywrite', 'Flame Arrows'])
    SRD.spells.find((s) => s[0] == n)[3].push('druid');
  for (const q of `Gust|0|Transmutation|Action|30 feet|VS|Instantaneous||||STR||Shove a creature or object with wind
Beast Bond|1|Divination|Action|Touch|VSM|10 minutes|1|||||Share thoughts with a friendly beast
Earth Tremor|1|Evocation|Action|10 feet|VS|Instantaneous|||1d6 Bludgeoning|DEX||Shake the ground and topple those near you
Dust Devil|2|Conjuration|Action|60 feet|VSM|1 minute|1||1d8 Bludgeoning|STR||Small whirlwind that batters and pushes
Earthbind|2|Transmutation|Action|300 feet|V|1 minute|1|||STR||Drag a flying creature down
Warding Wind|2|Evocation|Action|Self|V|10 minutes|1|||||Gale around you hampers arrows and gas
Erupting Earth|3|Transmutation|Action|120 feet|VSM|Instantaneous|||3d12 Bludgeoning|DEX||Ground bursts open and stays rough
Tidal Wave|3|Conjuration|Action|120 feet|VSM|Instantaneous|||4d8 Bludgeoning|DEX||Crashing wave knocks creatures over
Wall of Water|3|Evocation|Action|60 feet|VSM|10 minutes|1|||||Water barrier that weakens shots and fire
Freedom of the Waves|3|Conjuration|Action|120 feet|VSM|Instantaneous||||STR||Surge of water around a point you choose`.split(
    '\n',
  )) {
    const v = q.split('|');
    if (v.length != 13) throw Error(q);
    SRD.spells.push([
      v[0],
      +v[1],
      v[2],
      ['druid'],
      v[3],
      v[4],
      v[5],
      v[6],
      +v[7],
      +v[8],
      v[9],
      v[10],
      v[11],
      v[12] + ' (see your book)',
    ]);
  }
  SRD.spells.push([
    "Maximilian's Earthen Grasp",
    2,
    'Transmutation',
    ['sorcerer', 'wizard'],
    'Action',
    '30 feet',
    'VSM',
    '1 minute',
    1,
    0,
    '2d6 Bludgeoning',
    'STR',
    '',
    'Earthen hand rises to grab and crush (see your book)',
  ]);
  // Older version of the class, from Tasha's Cauldron of Everything. Same approach: numbers and names, original notes.
  SRD.cs.artificer14 = {
    cantrips_known: SRD.cs.artificer.cantrips_known,
    infusions: st([2, 4], [6, 6], [10, 8], [14, 10], [18, 12]),
    infused: SRD.cs.artificer.made,
  };
  SRD.feat.artificer14 = [
    [
      1,
      'Magical Tinkering',
      'Give tiny objects a small lasting effect: light, a recording, a smell or sound, or an image.',
    ],
    [
      1,
      'Spellcasting',
      'Cast Artificer spells with a tool in hand. Prepare Intelligence modifier + half your level.',
    ],
    [2, 'Infuse Item', 'After a long rest, turn ordinary items into magic ones.'],
    [3, 'The Right Tool for the Job', 'Spend an hour to make any artisan’s tools.'],
    [6, 'Tool Expertise', 'Double proficiency on checks with tools.'],
    [7, 'Flash of Genius', 'Reaction: add Intelligence to a nearby check or save.'],
    [10, 'Magic Item Adept', 'Attune to 4 items; craft simpler ones faster and cheaper.'],
    [
      11,
      'Spell-Storing Item',
      'Store a level 1 or 2 spell in an item for anyone to use, twice your Intelligence modifier times.',
    ],
    [14, 'Magic Item Savant', 'Attune to 5 items and ignore most requirements for using them.'],
    [18, 'Magic Item Master', 'Attune to 6 items.'],
    [20, 'Soul of Artifice', '+1 to saves per attuned item; end an infusion to stay at 1 HP.'],
  ];
}
export const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'],
  ABN = {
    str: 'Strength',
    dex: 'Dexterity',
    con: 'Constitution',
    int: 'Intelligence',
    wis: 'Wisdom',
    cha: 'Charisma',
  };
export const SK = SRD.skills.map((s) => s[0]),
  SKA = Object.fromEntries(SRD.skills);
export const GEAR = Object.fromEntries(SRD.gear.map((g) => [g.n, g])),
  SPELL = Object.fromEntries(SRD.spells.map((s) => [s[0], s])),
  BEAST = Object.fromEntries(SRD.beasts.map((b) => [b.n, b]));
export const crT = (n) => ({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' })[n] || String(n),
  spT = (b) =>
    Object.entries(b.sp)
      .map(([k, v]) => (k == 'walk' ? '' : k + ' ') + v + ' ft.')
      .join(', ');
export const mod = (n) => Math.floor((n - 10) / 2),
  sg = (n) => (n < 0 ? '−' : '+') + Math.abs(n);
export const STD = [15, 14, 13, 12, 10, 8],
  COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const G = (s) =>
  s.split(',').map((x) => {
    const m = x.match(/^(\d+) (.*)/);
    return m ? [m[2], +m[1]] : [x, 1];
  });
// pri = order to spend the standard array; pk = starting packages [items, gold]
export const CL = {
  artificer: {
    n: 'Artificer',
    col: '#7b4f2a',
    hd: 8,
    sv: ['con', 'int'],
    pri: 'int,con,dex,wis,cha,str',
    sk: [2, 'Arcana,History,Investigation,Medicine,Nature,Perception,Sleight of Hand'],
    ar: 'light,medium,shield',
    we: 'simple',
    cast: 'int',
    half: 1,
    sub: '',
    subs: ['Alchemist', 'Armorer', 'Artillerist', 'Battle Smith', 'Cartographer'],
    d: 'Inventor who works magic through tools and devices. Details come from your own book.',
    tool: [1, 'art'],
    tools: ["Thieves' Tools", "Tinker's Tools"],
    pk: [
      ["Studded Leather Armor,Dagger,Thieves' Tools,Tinker's Tools,Dungeoneer's Pack", 16],
      ['', 150],
    ],
  },
  artificer14: {
    n: 'Artificer (Tasha’s)',
    col: '#2b5f66',
    hd: 8,
    sv: ['con', 'int'],
    pri: 'int,con,dex,wis,cha,str',
    sk: [2, 'Arcana,History,Investigation,Medicine,Nature,Perception,Sleight of Hand'],
    ar: 'light,medium,shield',
    we: 'simple',
    cast: 'int',
    half: 1,
    sub: '',
    subs: ['Alchemist', 'Armorer', 'Artillerist', 'Battle Smith'],
    d: 'The older Artificer: infuse items and build devices.',
    tool: [1, 'art'],
    tools: ["Thieves' Tools", "Tinker's Tools"],
    pk: [
      ["2 Dagger,Light Crossbow,20 Bolts,Studded Leather Armor,Thieves' Tools,Dungeoneer's Pack", 0],
      ["2 Dagger,Light Crossbow,20 Bolts,Scale Mail,Thieves' Tools,Dungeoneer's Pack", 0],
      ['', 125],
    ],
  },
  barbarian: {
    n: 'Barbarian',
    col: '#a8321f',
    hd: 12,
    sv: ['str', 'con'],
    pri: 'str,con,dex,wis,cha,int',
    sk: [2, 'Animal Handling,Athletics,Intimidation,Nature,Perception,Survival'],
    ar: 'light,medium,shield',
    we: 'all',
    sub: 'Path of the Berserker',
    subd: 'Rage-fuelled fury',
    d: 'Primal warrior who shrugs off blows and hits hard.',
    pk: [
      ["Greataxe,4 Handaxe,Explorer's Pack", 15],
      ['', 75],
    ],
  },
  bard: {
    n: 'Bard',
    col: '#8a2a6b',
    hd: 8,
    sv: ['dex', 'cha'],
    pri: 'cha,dex,con,wis,int,str',
    sk: [3, '*'],
    ar: 'light',
    we: 'simple',
    cast: 'cha',
    sub: 'College of Lore',
    subd: 'Secrets and cutting words',
    d: 'Performer whose art is magic; skilled at nearly anything.',
    tool: [3, 'music'],
    pk: [
      ["Leather Armor,2 Dagger,Lute,Entertainer's Pack", 19],
      ['', 90],
    ],
  },
  cleric: {
    n: 'Cleric',
    col: '#8a6200',
    hd: 8,
    sv: ['wis', 'cha'],
    pri: 'wis,con,str,cha,dex,int',
    sk: [2, 'History,Insight,Medicine,Persuasion,Religion'],
    ar: 'light,medium,shield',
    we: 'simple',
    cast: 'wis',
    sub: 'Life Domain',
    subd: 'Unmatched healing',
    d: 'Channels divine power to heal, protect and smite.',
    pk: [
      ["Chain Shirt,Shield,Mace,Emblem,Priest's Pack", 7],
      ['', 110],
    ],
  },
  druid: {
    n: 'Druid',
    col: '#3f6b1f',
    hd: 8,
    sv: ['int', 'wis'],
    pri: 'wis,con,dex,int,cha,str',
    sk: [2, 'Animal Handling,Arcana,Insight,Medicine,Nature,Perception,Religion,Survival'],
    ar: 'light,shield',
    we: 'simple',
    cast: 'wis',
    sub: 'Circle of the Land',
    subd: 'Magic of a chosen land',
    d: 'Nature’s caster, able to take the shape of beasts.',
    tools: ['Herbalism Kit'],
    pk: [
      ["Leather Armor,Shield,Sickle,Quarterstaff,Explorer's Pack,Herbalism Kit", 9],
      ['', 50],
    ],
  },
  fighter: {
    n: 'Fighter',
    col: '#3d4a5c',
    hd: 10,
    sv: ['str', 'con'],
    pri: 'str,con,dex,wis,cha,int',
    sk: [
      2,
      'Acrobatics,Animal Handling,Athletics,History,Insight,Intimidation,Perception,Persuasion,Survival',
    ],
    ar: 'light,medium,heavy,shield',
    we: 'all',
    sub: 'Champion',
    subd: 'Pure martial excellence',
    d: 'Master of every weapon and armour.',
    pk: [
      ["Chain Mail,Greatsword,Flail,8 Javelin,Dungeoneer's Pack", 4],
      ["Studded Leather Armor,Scimitar,Shortsword,Longbow,20 Arrows,Quiver,Dungeoneer's Pack", 11],
      ['', 155],
    ],
  },
  monk: {
    n: 'Monk',
    col: '#a84300',
    hd: 8,
    sv: ['str', 'dex'],
    pri: 'dex,wis,con,str,int,cha',
    sk: [2, 'Acrobatics,Athletics,History,Insight,Religion,Stealth'],
    ar: '',
    we: 'light',
    sub: 'Warrior of the Open Hand',
    subd: 'Unarmed technique perfected',
    d: 'Swift martial artist who fights with body and focus.',
    tool: [1, 'art,music'],
    pk: [
      ["Spear,5 Dagger,Explorer's Pack", 11],
      ['', 50],
    ],
  },
  paladin: {
    n: 'Paladin',
    col: '#1f5a9e',
    hd: 10,
    sv: ['wis', 'cha'],
    pri: 'str,cha,con,wis,dex,int',
    sk: [2, 'Athletics,Insight,Intimidation,Medicine,Persuasion,Religion'],
    ar: 'light,medium,heavy,shield',
    we: 'all',
    cast: 'cha',
    half: 1,
    sub: 'Oath of Devotion',
    subd: 'Justice and order',
    d: 'Oath-bound knight with smites, healing and auras.',
    pk: [
      ["Chain Mail,Shield,Longsword,6 Javelin,Emblem,Priest's Pack", 9],
      ['', 150],
    ],
  },
  ranger: {
    n: 'Ranger',
    col: '#17654a',
    hd: 10,
    sv: ['str', 'dex'],
    pri: 'dex,wis,con,str,int,cha',
    sk: [3, 'Animal Handling,Athletics,Insight,Investigation,Nature,Perception,Stealth,Survival'],
    ar: 'light,medium,shield',
    we: 'all',
    cast: 'wis',
    half: 1,
    sub: 'Hunter',
    subd: 'Bane of monsters',
    d: 'Tracker and hunter who blends weapons with nature magic.',
    pk: [
      [
        "Studded Leather Armor,Scimitar,Shortsword,Longbow,20 Arrows,Quiver,Sprig of Mistletoe,Explorer's Pack",
        7,
      ],
      ['', 150],
    ],
  },
  rogue: {
    n: 'Rogue',
    col: '#403a4d',
    hd: 8,
    sv: ['dex', 'int'],
    pri: 'dex,con,int,wis,cha,str',
    sk: [
      4,
      'Acrobatics,Athletics,Deception,Insight,Intimidation,Investigation,Perception,Persuasion,Sleight of Hand,Stealth',
    ],
    ar: 'light',
    we: 'fl',
    sub: 'Thief',
    subd: 'Fast hands, faster exits',
    d: 'Precise striker and expert in a wide range of skills.',
    tools: ["Thieves' Tools"],
    pk: [
      ["Leather Armor,2 Dagger,Shortsword,Shortbow,20 Arrows,Quiver,Thieves' Tools,Burglar's Pack", 8],
      ['', 100],
    ],
  },
  sorcerer: {
    n: 'Sorcerer',
    col: '#b0203f',
    hd: 6,
    sv: ['con', 'cha'],
    pri: 'cha,con,dex,wis,int,str',
    sk: [2, 'Arcana,Deception,Insight,Intimidation,Persuasion,Religion'],
    ar: '',
    we: 'simple',
    cast: 'cha',
    sub: 'Draconic Sorcery',
    subd: 'Dragon-touched magic',
    d: 'Born with magic, and able to bend spells at will.',
    pk: [
      ["Spear,2 Dagger,Crystal,Dungeoneer's Pack", 28],
      ['', 50],
    ],
  },
  warlock: {
    n: 'Warlock',
    col: '#5b2c8c',
    hd: 8,
    sv: ['wis', 'cha'],
    pri: 'cha,con,dex,wis,int,str',
    sk: [2, 'Arcana,Deception,History,Intimidation,Investigation,Nature,Religion'],
    ar: 'light',
    we: 'simple',
    cast: 'cha',
    pact: 1,
    sub: 'Fiend Patron',
    subd: 'A bargain with the lower planes',
    d: 'Bargained for occult power and customises it with invocations.',
    pk: [
      ["Leather Armor,Sickle,2 Dagger,Orb,Book,Scholar's Pack", 15],
      ['', 100],
    ],
  },
  wizard: {
    n: 'Wizard',
    col: '#234a9e',
    hd: 6,
    sv: ['int', 'wis'],
    pri: 'int,con,dex,wis,cha,str',
    sk: [2, 'Arcana,History,Insight,Investigation,Medicine,Nature,Religion'],
    ar: '',
    we: 'simple',
    cast: 'int',
    sub: 'Evoker',
    subd: 'Explosive elemental magic',
    d: 'Scholar with the broadest spell list of all.',
    pk: [
      ["2 Dagger,Quarterstaff,Robe,Spellbook,Scholar's Pack", 5],
      ['', 55],
    ],
  },
};
// Tasha's subclasses: tl tool, sp always-prepared spells, xs prepared spells that are not in the SRD, fe features.
export const SUBX = {
  Alchemist: {
    tl: "Alchemist's Supplies",
    sp: {
      3: 'Healing Word,Ray of Sickness',
      5: 'Flaming Sphere,Acid Arrow',
      9: 'Gaseous Form,Mass Healing Word',
      13: 'Blight,Death Ward',
      17: 'Cloudkill,Raise Dead',
    },
    fe: [
      [
        3,
        'Experimental Elixir',
        'Brew random elixirs each long rest, or spend a slot to choose one: healing, speed, AC, bonus d4s, slow flight or a changed body.',
      ],
      [
        5,
        'Alchemical Savant',
        'Add Intelligence to one healing, acid, fire, necrotic or poison roll of a spell.',
      ],
      [
        9,
        'Restorative Reagents',
        'Elixirs also give temporary HP; cast Lesser Restoration free a few times a day.',
      ],
      [
        15,
        'Chemical Mastery',
        'Resist acid and poison, can’t be poisoned; Greater Restoration and Heal free once a day each.',
      ],
    ],
  },
  Armorer: {
    tl: "Smith's Tools",
    ar: 'heavy',
    sp: {
      3: 'Magic Missile,Thunderwave',
      5: 'Mirror Image,Shatter',
      9: 'Hypnotic Pattern,Lightning Bolt',
      13: 'Fire Shield,Greater Invisibility',
      17: 'Passwall,Wall of Force',
    },
    fe: [
      [
        3,
        'Arcane Armor',
        'Your armour is a spell focus, ignores Strength requirements and goes on or off as an action.',
      ],
      [3, 'Armor Model', 'Guardian for the front line, Infiltrator for stealth. Swap after any rest.'],
      [5, 'Extra Attack', 'Attack twice with the Attack action.'],
      [
        9,
        'Armor Modifications',
        'Armour, boots, helmet and weapon each hold an infusion; two more infused items, on the armour only.',
      ],
      [
        15,
        'Perfected Armor',
        'Guardian drags enemies to you; Infiltrator’s target glows and struggles to hit you.',
      ],
    ],
  },
  Artillerist: {
    tl: "Woodcarver's Tools",
    sp: {
      3: 'Shield,Thunderwave',
      5: 'Scorching Ray,Shatter',
      9: 'Fireball,Wind Wall',
      13: 'Ice Storm,Wall of Fire',
      17: 'Cone of Cold,Wall of Force',
    },
    fe: [
      [
        3,
        'Eldritch Cannon',
        'Build a small cannon that fires as your bonus action. One free per long rest, then costs a slot.',
      ],
      [5, 'Arcane Firearm', 'A carved wand, staff or rod adds a d8 to one damage roll of a spell.'],
      [9, 'Explosive Cannon', 'Cannons deal an extra d8 and can be detonated.'],
      [15, 'Fortified Position', 'Half cover near your cannon, and two cannons at once.'],
    ],
  },
  'Battle Smith': {
    tl: "Smith's Tools",
    we: 'all',
    sp: { 3: 'Heroism,Shield', 5: 'Shining Smite,Warding Bond', 13: 'Fire Shield', 17: 'Mass Cure Wounds' },
    xs: { 9: 'Aura of Vitality, Conjure Barrage', 13: 'Aura of Purity', 17: 'Banishing Smite' },
    fe: [
      [3, 'Battle Ready', 'Martial weapons, and Intelligence for attacks with magic weapons.'],
      [3, 'Steel Defender', 'A loyal metal companion that acts on your bonus action.'],
      [5, 'Extra Attack', 'Attack twice with the Attack action.'],
      [9, 'Arcane Jolt', 'A magic weapon or defender hit deals 2d6 extra force or heals someone nearby.'],
      [
        15,
        'Improved Defender',
        'Arcane Jolt becomes 4d6; the defender is tougher and hurts those it deflects.',
      ],
    ],
  },
};
export const INF = [
  ['Armor of Magical Strength', 2, 'Charges add Intelligence to Strength rolls or stop a fall'],
  ['Enhanced Arcane Focus', 2, 'Bonus to spell attacks, ignores half cover'],
  ['Enhanced Defense', 2, '+1 AC armour or shield, +2 from level 10'],
  ['Enhanced Weapon', 2, '+1 weapon, +2 from level 10'],
  ['Homunculus Servant', 2, 'Small flying helper'],
  ['Mind Sharpener', 2, 'Rescue failed concentration saves'],
  ['Repeating Shot', 2, '+1 ranged weapon that makes its own ammunition'],
  ['Returning Weapon', 2, '+1 thrown weapon that flies back'],
  ...[
    'Bag of Holding',
    'Cap of Water Breathing',
    'Goggles of Night',
    'Rope of Climbing',
    'Sending Stones',
    'Wand of Magic Detection',
    'Wand of Secrets',
  ].map((x) => ['Replicate: ' + x, 2, 'Make this magic item']),
  ['Boots of the Winding Path', 6, 'Teleport back to where you just were'],
  ['Radiant Weapon', 6, '+1 weapon that glows and can blind'],
  ['Repulsion Shield', 6, '+1 shield that pushes attackers'],
  ['Resistant Armor', 6, 'Resist one damage type'],
  ['Spell-Refueling Ring', 6, 'Recover a low-level slot daily'],
  ['Helm of Awareness', 10, 'Advantage on initiative, never surprised'],
  ['Arcane Propulsion Armor', 14, 'Faster, with flying gauntlets'],
];
// What a second class grants: armour, martial weapons, skills, tools; and the scores (13+) needed to multiclass.
export const MC = {
  artificer14: ['light,medium,shield', 0, 0, ["Thieves' Tools", "Tinker's Tools"], ['int']],
  artificer: ['light,medium,shield', 0, 0, ["Tinker's Tools"], ['int']],
  barbarian: ['shield', 1, 0, [], ['str']],
  bard: ['light', 0, 1, [], ['cha'], 'music'],
  cleric: ['light,medium,shield', 0, 0, [], ['wis']],
  druid: ['light,shield', 0, 0, [], ['wis']],
  fighter: ['light,medium,shield', 1, 0, [], ['str|dex']],
  monk: ['', 0, 0, [], ['dex', 'wis']],
  paladin: ['light,medium,shield', 1, 0, [], ['str', 'cha']],
  ranger: ['light,medium,shield', 1, 1, [], ['dex', 'wis']],
  rogue: ['light', 0, 1, ["Thieves' Tools"], ['dex']],
  sorcerer: ['', 0, 0, [], ['cha']],
  warlock: ['light', 0, 0, [], ['cha']],
  wizard: ['', 0, 0, [], ['int']],
};
export const T = (n, d, l) => ({ n, d, l: l || 1 });
export const SPE = {
  Dragonborn: {
    d: 'Draconic heritage with a breath weapon.',
    sp: 30,
    sz: ['Medium'],
    dv: 60,
    tr: [
      T(
        'Breath Weapon',
        'Replace an attack with a cone or line of your ancestry’s damage; the dice grow with level.',
      ),
      T('Draconic Flight', 'Spectral wings for 10 minutes, once per long rest.', 5),
    ],
    ln: 'Draconic ancestor',
    l: Object.fromEntries(
      'Black:Acid,Blue:Lightning,Brass:Fire,Bronze:Lightning,Copper:Acid,Gold:Fire,Green:Poison,Red:Fire,Silver:Cold,White:Cold'
        .split(',')
        .map((x) => {
          const [a, b] = x.split(':');
          return [a, { d: b, rs: b }];
        }),
    ),
  },
  Dwarf: {
    d: 'Hardy, long-lived and at home in stone.',
    sp: 30,
    sz: ['Medium'],
    dv: 120,
    rs: 'Poison',
    tr: [
      T('Dwarven Resilience', 'Resist poison damage; advantage on saves against being poisoned.'),
      T('Dwarven Toughness', 'One extra hit point per level.'),
      T('Stonecunning', 'Sense vibrations through stone as a bonus action, a few times a day.'),
    ],
  },
  Elf: {
    d: 'Graceful, magical and slow to age.',
    sp: 30,
    sz: ['Medium'],
    dv: 60,
    tr: [
      T('Fey Ancestry', 'Advantage on saves against being charmed.'),
      T('Keen Senses', 'Proficiency in Insight, Perception or Survival.'),
      T('Trance', 'Finish a long rest in 4 hours; magic can’t put you to sleep.'),
    ],
    ln: 'Elven lineage',
    l: {
      Drow: { d: 'Darkvision 120 ft.', dv: 120, s: ['Dancing Lights', 'Faerie Fire', 'Darkness'] },
      'High Elf': {
        d: 'Swap your lineage cantrip after each long rest.',
        s: ['Prestidigitation', 'Detect Magic', 'Misty Step'],
      },
      'Wood Elf': { d: 'Speed 35 ft.', sp: 35, s: ['Druidcraft', 'Longstrider', 'Pass without Trace'] },
    },
  },
  Gnome: {
    d: 'Small, clever and hard to enchant.',
    sp: 30,
    sz: ['Small'],
    dv: 60,
    tr: [T('Gnomish Cunning', 'Advantage on Intelligence, Wisdom and Charisma saves.')],
    ln: 'Gnomish lineage',
    l: {
      'Forest Gnome': {
        d: 'Speak with Animals always prepared.',
        s: ['Minor Illusion'],
        ap: ['Speak with Animals'],
      },
      'Rock Gnome': { d: 'Build tiny clockwork devices.', s: ['Mending', 'Prestidigitation'], c0: 1 },
    },
  },
  Goliath: {
    d: 'Towering descendant of giants.',
    sp: 35,
    sz: ['Medium'],
    tr: [
      T('Powerful Build', 'Advantage to escape grapples; carry as if one size larger.'),
      T('Large Form', 'Grow to Large for 10 minutes, once per long rest.', 5),
    ],
    ln: 'Giant ancestry',
    l: {
      Cloud: { d: 'Teleport 30 ft. as a bonus action.' },
      Fire: { d: 'A hit deals an extra d10 fire.' },
      Frost: { d: 'A hit deals an extra d6 cold and slows.' },
      Hill: { d: 'A hit knocks a creature prone.' },
      Stone: { d: 'Reaction reduces damage by d12 + Con.' },
      Storm: { d: 'Reaction deals d8 thunder to an attacker.' },
    },
  },
  Halfling: {
    d: 'Lucky, brave and easily overlooked.',
    sp: 30,
    sz: ['Small'],
    tr: [
      T('Brave', 'Advantage on saves against being frightened.'),
      T('Halfling Nimbleness', 'Move through the space of larger creatures.'),
      T('Luck', 'Reroll a 1 on a d20 test.'),
      T('Naturally Stealthy', 'Hide behind a larger creature.'),
    ],
  },
  Human: {
    d: 'Adaptable, ambitious and everywhere.',
    sp: 30,
    sz: ['Medium', 'Small'],
    tr: [
      T('Resourceful', 'Gain Heroic Inspiration after each long rest.'),
      T('Skillful', 'Proficiency in one more skill.'),
      T('Versatile', 'One more origin feat.'),
    ],
  },
  Orc: {
    d: 'Relentless, strong and fast to close in.',
    sp: 30,
    sz: ['Medium'],
    dv: 120,
    tr: [
      T('Adrenaline Rush', 'Dash as a bonus action and gain temporary HP.'),
      T('Relentless Endurance', 'Drop to 1 HP instead of 0, once per long rest.'),
    ],
  },
  Tiefling: {
    d: 'Marked by the lower planes.',
    sp: 30,
    sz: ['Medium', 'Small'],
    dv: 60,
    tr: [T('Otherworldly Presence', 'You know the Thaumaturgy cantrip.')],
    c0: ['Thaumaturgy'],
    ln: 'Fiendish legacy',
    l: {
      Abyssal: { d: 'Resist poison.', rs: 'Poison', s: ['Poison Spray', 'Ray of Sickness', 'Hold Person'] },
      Chthonic: {
        d: 'Resist necrotic.',
        rs: 'Necrotic',
        s: ['Chill Touch', 'False Life', 'Ray of Enfeeblement'],
      },
      Infernal: { d: 'Resist fire.', rs: 'Fire', s: ['Fire Bolt', 'Hellish Rebuke', 'Darkness'] },
    },
  },
};
export const BG = {
  Acolyte: {
    d: 'You served in a temple.',
    ab: ['int', 'wis', 'cha'],
    sk: ['Insight', 'Religion'],
    ft: 'Magic Initiate',
    ml: 'cleric',
    tl: "Calligrapher's Supplies",
    pk: ["Calligrapher's Supplies,Book,Emblem,10 Parchment,Robe", 8],
  },
  Criminal: {
    d: 'You lived by breaking the law.',
    ab: ['dex', 'con', 'int'],
    sk: ['Sleight of Hand', 'Stealth'],
    ft: 'Alert',
    tl: "Thieves' Tools",
    pk: ["2 Dagger,Thieves' Tools,Crowbar,2 Pouch,Clothes, Traveler's", 16],
  },
  Sage: {
    d: 'You studied the lore of the world.',
    ab: ['con', 'int', 'wis'],
    sk: ['Arcana', 'History'],
    ft: 'Magic Initiate',
    ml: 'wizard',
    tl: "Calligrapher's Supplies",
    pk: ["Quarterstaff,Calligrapher's Supplies,Book,8 Parchment,Robe", 8],
  },
  Soldier: {
    d: 'You trained for war.',
    ab: ['str', 'dex', 'con'],
    sk: ['Athletics', 'Intimidation'],
    ft: 'Savage Attacker',
    tk: 'game',
    pk: ["Spear,Shortbow,20 Arrows,Healer's Kit,Quiver,Clothes, Traveler's", 14],
  },
  Custom: { d: 'Build your own, or enter one from a book you own.', ab: [], sk: [], ft: '', pk: ['', 50] },
};
export const FT = {
  Alert: ['o', 'Add proficiency to initiative, and swap initiative with an ally.'],
  'Magic Initiate': ['o', 'Two cantrips and a level 1 spell from the Cleric, Druid or Wizard list.'],
  'Savage Attacker': ['o', 'Once per turn, roll weapon damage twice and keep either.'],
  Skilled: ['o', 'Proficiency in three more skills.'],
  'Ability Score Improvement': ['g', '+2 to one ability, or +1 to two.'],
  Grappler: [
    'g',
    '+1 Strength or Dexterity; grab on a hit and gain advantage against creatures you hold.',
    ['str', 'dex'],
  ],
  Archery: ['f', '+2 to hit with ranged weapons.'],
  Defense: ['f', '+1 AC while wearing armour.'],
  'Great Weapon Fighting': ['f', 'Low damage dice count as 3 with two-handed melee weapons.'],
  'Two-Weapon Fighting': ['f', 'Add your modifier to off-hand damage.'],
  'Boon of Combat Prowess': ['b', '+1 ability; turn a miss into a hit once per turn.', AB],
  'Boon of Dimensional Travel': ['b', '+1 ability; teleport 30 ft. after attacking or casting.', AB],
  'Boon of Fate': ['b', '+1 ability; add or subtract 2d4 from a nearby roll.', AB],
  'Boon of Irresistible Offense': [
    'b',
    '+1 Str or Dex; ignore physical resistance, stronger crits.',
    ['str', 'dex'],
  ],
  'Boon of Spell Recall': [
    'b',
    '+1 Int, Wis or Cha; sometimes keep the slot you cast with.',
    ['int', 'wis', 'cha'],
  ],
  'Boon of the Night Spirit': ['b', '+1 ability; vanish and resist harm in dim light.', AB],
  'Boon of Truesight': ['b', '+1 ability; truesight 60 ft.', AB],
};
export const INV = [
  ['Agonizing Blast', 2, 'Add Charisma to one damage cantrip'],
  ['Armor of Shadows', 1, 'Mage Armor on yourself at will'],
  ['Ascendant Step', 5, 'Levitate on yourself at will'],
  ['Devil’s Sight', 2, 'See through any darkness to 120 ft.'],
  ['Devouring Blade', 12, 'Thirsting Blade grants a third attack', 'Thirsting Blade'],
  ['Eldritch Mind', 1, 'Advantage to keep concentration'],
  ['Eldritch Smite', 5, 'Spend a slot for force damage and knock prone', 'Pact of the Blade'],
  ['Eldritch Spear', 2, 'Much longer cantrip range'],
  ['Fiendish Vigor', 2, 'False Life at will, always at maximum'],
  ['Gaze of Two Minds', 5, 'Sense and cast through a willing creature'],
  ['Gift of the Depths', 5, 'Breathe and swim underwater'],
  ['Gift of the Protectors', 9, 'Names in your book drop to 1 HP, not 0', 'Pact of the Tome'],
  ['Investment of the Chain Master', 5, 'A far stronger familiar', 'Pact of the Chain'],
  ['Lessons of the First Ones', 2, 'Gain an origin feat'],
  ['Lifedrinker', 9, 'Pact weapon drains life', 'Pact of the Blade'],
  ['Mask of Many Faces', 2, 'Disguise Self at will'],
  ['Master of Myriad Forms', 5, 'Alter Self at will'],
  ['Misty Visions', 2, 'Silent Image at will'],
  ['One with Shadows', 5, 'Turn invisible in dim light'],
  ['Otherworldly Leap', 2, 'Jump on yourself at will'],
  ['Pact of the Blade', 1, 'Conjure or bond a weapon that uses Charisma'],
  ['Pact of the Chain', 1, 'Find Familiar with special forms'],
  ['Pact of the Tome', 1, 'Book with extra cantrips and rituals'],
  ['Repelling Blast', 2, 'Cantrip hits push 10 ft.'],
  ['Thirsting Blade', 5, 'Attack twice with your pact weapon', 'Pact of the Blade'],
  ['Visions of Distant Realms', 9, 'Arcane Eye at will'],
  ['Whispers of the Grave', 7, 'Speak with Dead at will'],
  ['Witch Sight', 15, 'Truesight 30 ft.'],
];
export const META = [
  ['Careful Spell', '1 point: allies succeed on the save'],
  ['Distant Spell', '1 point: longer range'],
  ['Empowered Spell', '1 point: reroll damage dice'],
  ['Extended Spell', '1 point: double duration'],
  ['Heightened Spell', '2 points: a target has disadvantage'],
  ['Quickened Spell', '2 points: cast as a bonus action'],
  ['Seeking Spell', '1 point: reroll a missed spell attack'],
  ['Subtle Spell', '1 point: no words or gestures'],
  ['Transmuted Spell', '1 point: change the damage type'],
  ['Twinned Spell', '1 point: raise the level to reach another target'],
];
export const LAND = {
  Arid: { 3: 'Blur,Burning Hands,Fire Bolt', 5: 'Fireball', 7: 'Blight', 9: 'Wall of Stone' },
  Polar: { 3: 'Fog Cloud,Hold Person,Ray of Frost', 5: 'Sleet Storm', 7: 'Ice Storm', 9: 'Cone of Cold' },
  Temperate: {
    3: 'Misty Step,Shocking Grasp,Sleep',
    5: 'Lightning Bolt',
    7: 'Freedom of Movement',
    9: 'Tree Stride',
  },
  Tropical: { 3: 'Acid Splash,Ray of Sickness,Web', 5: 'Stinking Cloud', 7: 'Polymorph', 9: 'Insect Plague' },
};
export const ALWAYS = {
  cleric: {
    3: 'Aid,Bless,Cure Wounds,Lesser Restoration',
    5: 'Mass Healing Word,Revivify',
    7: 'Aura of Life,Death Ward',
    9: 'Greater Restoration,Mass Cure Wounds',
  },
  paladin: {
    3: 'Protection from Evil and Good,Shield of Faith',
    5: 'Aid,Zone of Truth',
    9: 'Beacon of Hope,Dispel Magic',
    13: 'Freedom of Movement,Guardian of Faith',
    17: 'Commune,Flame Strike',
  },
  sorcerer: {
    3: "Alter Self,Chromatic Orb,Command,Dragon's Breath",
    5: 'Fear,Fly',
    7: 'Arcane Eye,Charm Monster',
    9: 'Legend Lore,Summon Dragon',
  },
  warlock: {
    3: 'Burning Hands,Command,Scorching Ray,Suggestion',
    5: 'Fireball,Stinking Cloud',
    7: 'Fire Shield,Wall of Fire',
    9: 'Geas,Insect Plague',
  },
};
export const CLASSAP = {
  druid: { 1: 'Speak with Animals' },
  paladin: { 2: 'Divine Smite', 5: 'Find Steed' },
  ranger: { 1: "Hunter's Mark" },
  warlock: { 9: 'Contact Other Plane' },
  bard: { 20: 'Power Word Heal,Power Word Kill' },
};
export const ASI = (k, l) =>
  [4, 8, 12, 16, ...(k == 'fighter' ? [6, 14] : []), ...(k == 'rogue' ? [10] : []), 19]
    .sort((a, b) => a - b)
    .filter((x) => x <= l);
export const ALIGN = [
  'Lawful Good',
  'Neutral Good',
  'Chaotic Good',
  'Lawful Neutral',
  'Neutral',
  'Chaotic Neutral',
  'Lawful Evil',
  'Neutral Evil',
  'Chaotic Evil',
];
export const pkg = (p) => {
  // "Clothes, Traveler's" holds a comma
  const t = p[0].replace(/Clothes, /g, 'Clothes; ');
  return t ? G(t).map(([n, q]) => [n.replace(';', ','), q]) : [];
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const blank = () => ({
  id: uid(),
  t: Date.now(),
  name: '',
  cls: 'fighter',
  lvl: 1,
  own: '',
  c2: '',
  l2: 1,
  own2: '',
  bg: '',
  sp: '',
  lin: '',
  size: '',
  met: 'std',
  base: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
  bm: '21',
  b2: '',
  b1: '',
  adv: {},
  p: {},
  pk: 0,
  bpk: 0,
  items: [],
  armor: '',
  shield: 0,
  gp: 0,
  acx: 0,
  magic: [],
  carried: [],
  cx: [],
  det: {},
  cs: {},
  cb: {},
  hp: null,
  tmp: 0,
  form: '',
  used: {},
  rolls: [],
});
export const opt = (v, note, x) => ({ v, note: note || '', ...x });
