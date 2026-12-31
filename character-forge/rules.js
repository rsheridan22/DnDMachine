// Rules engine: tables, choices and derived numbers. No DOM here, so it can be tested in Node.
// Artificer is NOT in the SRD. Only its numbers, feature names and spell tags are here, with brief original notes; players add details from their own book.
{const p=[2,3,4,5,6,6,7,7,9,9,10,10,11,11,12,12,14,14,15,15],st=(...a)=>Array.from({length:20},(_,i)=>a.reduce((v,[l,n])=>i+1>=l?n:v,0));
SRD.cs.artificer={cantrips_known:st([1,2],[10,3],[14,4]),prepared_spells:p,plans:st([2,4],[6,5],[10,6],[14,7],[18,8]),made:st([2,2],[6,3],[10,4],[14,5],[18,6])};
SRD.feat.artificer=[[1,'Spellcasting','Cast and prepare Artificer spells, using tools as your focus.'],[1,'Tinker’s Magic','Conjure simple mundane items.'],[2,'Replicate Magic Item','Learn plans and make temporary magic items from them.'],[6,'Magic Item Tinker','More ways to use the items you make.'],[7,'Flash of Genius','Use Intelligence to help a failed check or save.'],[10,'Magic Item Adept','Attune to more magic items.'],[11,'Spell-Storing Item','Put a spell in an item for others to use.'],[14,'Advanced Artifice','Better attunement, and Flash of Genius recovers faster.'],[18,'Magic Item Master','Attune to still more magic items.'],[20,'Soul of Artifice','Your items help keep you alive.']];
const l="Acid Splash|Dancing Lights|Elementalism|Fire Bolt|Guidance|Light|Mage Hand|Mending|Message|Poison Spray|Prestidigitation|Ray of Frost|Resistance|Shocking Grasp|Spare the Dying|True Strike|Alarm|Cure Wounds|Detect Magic|Disguise Self|Expeditious Retreat|Faerie Fire|False Life|Feather Fall|Grease|Identify|Jump|Longstrider|Purify Food and Drink|Sanctuary|Aid|Alter Self|Arcane Lock|Blur|Continual Flame|Darkvision|Dragon's Breath|Enhance Ability|Enlarge/Reduce|Heat Metal|Invisibility|Lesser Restoration|Levitate|Magic Mouth|Magic Weapon|Protection from Poison|Rope Trick|See Invisibility|Spider Climb|Web|Blink|Create Food and Water|Dispel Magic|Fly|Glyph of Warding|Haste|Protection from Energy|Revivify|Water Breathing|Water Walk|Arcane Eye|Fabricate|Freedom of Movement|Faithful Hound|Private Sanctum|Resilient Sphere|Secret Chest|Stone Shape|Stoneskin|Animate Objects|Arcane Hand|Creation|Greater Restoration|Wall of Stone".split('|');
for(const n of l){const x=SRD.spells.find(s=>s[0]==n);if(!x)throw Error('No spell '+n);x[3].push('artificer');if(!/^(Elementalism|True Strike|Dragon's Breath)$/.test(n))x[3].push('artificer14')}
// Artificer spells outside the SRD: casting facts with original notes. name|level|school|time|range|components|duration|conc|ritual|damage|save|attack|note
for(const q of `Booming Blade|0|Evocation|Action|Self|SM|1 round||||||Weapon hit that punishes the target for moving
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
Transmute Rock|5|Transmutation|Action|120 feet|VSM|Instantaneous||||||Turn rock to mud, or mud to rock`.split('\n')){const v=q.split('|');if(v.length!=13)throw Error(q);SRD.spells.push([v[0],+v[1],v[2],['artificer14'],v[3],v[4],v[5],v[6],+v[7],+v[8],v[9],v[10],v[11],v[12]+' (see your book)'])}
// Druid spells outside the SRD, as listed on a player's own sheet. Same columns as above.
for(const n of ['Magic Stone','Absorb Elements','Skywrite','Flame Arrows'])SRD.spells.find(s=>s[0]==n)[3].push('druid');
for(const q of `Gust|0|Transmutation|Action|30 feet|VS|Instantaneous||||STR||Shove a creature or object with wind
Beast Bond|1|Divination|Action|Touch|VSM|10 minutes|1|||||Share thoughts with a friendly beast
Earth Tremor|1|Evocation|Action|10 feet|VS|Instantaneous|||1d6 Bludgeoning|DEX||Shake the ground and topple those near you
Dust Devil|2|Conjuration|Action|60 feet|VSM|1 minute|1||1d8 Bludgeoning|STR||Small whirlwind that batters and pushes
Earthbind|2|Transmutation|Action|300 feet|V|1 minute|1|||STR||Drag a flying creature down
Warding Wind|2|Evocation|Action|Self|V|10 minutes|1|||||Gale around you hampers arrows and gas
Erupting Earth|3|Transmutation|Action|120 feet|VSM|Instantaneous|||3d12 Bludgeoning|DEX||Ground bursts open and stays rough
Tidal Wave|3|Conjuration|Action|120 feet|VSM|Instantaneous|||4d8 Bludgeoning|DEX||Crashing wave knocks creatures over
Wall of Water|3|Evocation|Action|60 feet|VSM|10 minutes|1|||||Water barrier that weakens shots and fire
Freedom of the Waves|3|Conjuration|Action|120 feet|VSM|Instantaneous||||STR||Surge of water around a point you choose`.split('\n')){const v=q.split('|');if(v.length!=13)throw Error(q);SRD.spells.push([v[0],+v[1],v[2],['druid'],v[3],v[4],v[5],v[6],+v[7],+v[8],v[9],v[10],v[11],v[12]+' (see your book)'])}
SRD.spells.push(["Maximilian's Earthen Grasp",2,'Transmutation',['sorcerer','wizard'],'Action','30 feet','VSM','1 minute',1,0,'2d6 Bludgeoning','STR','','Earthen hand rises to grab and crush (see your book)']);
// Older version of the class, from Tasha's Cauldron of Everything. Same approach: numbers and names, original notes.
SRD.cs.artificer14={cantrips_known:SRD.cs.artificer.cantrips_known,infusions:st([2,4],[6,6],[10,8],[14,10],[18,12]),infused:SRD.cs.artificer.made};
SRD.feat.artificer14=[[1,'Magical Tinkering','Give tiny objects a small lasting effect: light, a recording, a smell or sound, or an image.'],[1,'Spellcasting','Cast Artificer spells with a tool in hand. Prepare Intelligence modifier + half your level.'],[2,'Infuse Item','After a long rest, turn ordinary items into magic ones.'],[3,'The Right Tool for the Job','Spend an hour to make any artisan’s tools.'],[6,'Tool Expertise','Double proficiency on checks with tools.'],[7,'Flash of Genius','Reaction: add Intelligence to a nearby check or save.'],[10,'Magic Item Adept','Attune to 4 items; craft simpler ones faster and cheaper.'],[11,'Spell-Storing Item','Store a level 1 or 2 spell in an item for anyone to use, twice your Intelligence modifier times.'],[14,'Magic Item Savant','Attune to 5 items and ignore most requirements for using them.'],[18,'Magic Item Master','Attune to 6 items.'],[20,'Soul of Artifice','+1 to saves per attuned item; end an infusion to stay at 1 HP.']]}
const AB=['str','dex','con','int','wis','cha'],ABN={str:'Strength',dex:'Dexterity',con:'Constitution',int:'Intelligence',wis:'Wisdom',cha:'Charisma'};
const SK=SRD.skills.map(s=>s[0]),SKA=Object.fromEntries(SRD.skills);
const GEAR=Object.fromEntries(SRD.gear.map(g=>[g.n,g])),SPELL=Object.fromEntries(SRD.spells.map(s=>[s[0],s])),BEAST=Object.fromEntries(SRD.beasts.map(b=>[b.n,b]));
const crT=n=>({.125:'1/8',.25:'1/4',.5:'1/2'})[n]||String(n),spT=b=>Object.entries(b.sp).map(([k,v])=>(k=='walk'?'':k+' ')+v+' ft.').join(', ');
const mod=n=>Math.floor((n-10)/2),sg=n=>(n<0?'−':'+')+Math.abs(n);
const STD=[15,14,13,12,10,8],COST={8:0,9:1,10:2,11:3,12:4,13:5,14:7,15:9};
const G=s=>s.split(',').map(x=>{const m=x.match(/^(\d+) (.*)/);return m?[m[2],+m[1]]:[x,1]});
// pri = order to spend the standard array; pk = starting packages [items, gold]
const CL={
artificer:{n:'Artificer',col:'#7b4f2a',hd:8,sv:['con','int'],pri:'int,con,dex,wis,cha,str',sk:[2,'Arcana,History,Investigation,Medicine,Nature,Perception,Sleight of Hand'],ar:'light,medium,shield',we:'simple',cast:'int',half:1,sub:'',subs:['Alchemist','Armorer','Artillerist','Battle Smith','Cartographer'],d:'Inventor who works magic through tools and devices. Details come from your own book.',tool:[1,'art'],tools:["Thieves' Tools","Tinker's Tools"],pk:[["Studded Leather Armor,Dagger,Thieves' Tools,Tinker's Tools,Dungeoneer's Pack",16],['',150]]},
artificer14:{n:'Artificer (Tasha’s)',col:'#2b5f66',hd:8,sv:['con','int'],pri:'int,con,dex,wis,cha,str',sk:[2,'Arcana,History,Investigation,Medicine,Nature,Perception,Sleight of Hand'],ar:'light,medium,shield',we:'simple',cast:'int',half:1,sub:'',subs:['Alchemist','Armorer','Artillerist','Battle Smith'],d:'The older Artificer: infuse items and build devices.',tool:[1,'art'],tools:["Thieves' Tools","Tinker's Tools"],pk:[["2 Dagger,Light Crossbow,20 Bolts,Studded Leather Armor,Thieves' Tools,Dungeoneer's Pack",0],["2 Dagger,Light Crossbow,20 Bolts,Scale Mail,Thieves' Tools,Dungeoneer's Pack",0],['',125]]},
barbarian:{n:'Barbarian',col:'#a8321f',hd:12,sv:['str','con'],pri:'str,con,dex,wis,cha,int',sk:[2,'Animal Handling,Athletics,Intimidation,Nature,Perception,Survival'],ar:'light,medium,shield',we:'all',sub:'Path of the Berserker',subd:'Rage-fuelled fury',d:'Primal warrior who shrugs off blows and hits hard.',pk:[["Greataxe,4 Handaxe,Explorer's Pack",15],['',75]]},
bard:{n:'Bard',col:'#8a2a6b',hd:8,sv:['dex','cha'],pri:'cha,dex,con,wis,int,str',sk:[3,'*'],ar:'light',we:'simple',cast:'cha',sub:'College of Lore',subd:'Secrets and cutting words',d:'Performer whose art is magic; skilled at nearly anything.',tool:[3,'music'],pk:[["Leather Armor,2 Dagger,Lute,Entertainer's Pack",19],['',90]]},
cleric:{n:'Cleric',col:'#8a6200',hd:8,sv:['wis','cha'],pri:'wis,con,str,cha,dex,int',sk:[2,'History,Insight,Medicine,Persuasion,Religion'],ar:'light,medium,shield',we:'simple',cast:'wis',sub:'Life Domain',subd:'Unmatched healing',d:'Channels divine power to heal, protect and smite.',pk:[["Chain Shirt,Shield,Mace,Emblem,Priest's Pack",7],['',110]]},
druid:{n:'Druid',col:'#3f6b1f',hd:8,sv:['int','wis'],pri:'wis,con,dex,int,cha,str',sk:[2,'Animal Handling,Arcana,Insight,Medicine,Nature,Perception,Religion,Survival'],ar:'light,shield',we:'simple',cast:'wis',sub:'Circle of the Land',subd:'Magic of a chosen land',d:'Nature’s caster, able to take the shape of beasts.',tools:['Herbalism Kit'],pk:[["Leather Armor,Shield,Sickle,Quarterstaff,Explorer's Pack,Herbalism Kit",9],['',50]]},
fighter:{n:'Fighter',col:'#3d4a5c',hd:10,sv:['str','con'],pri:'str,con,dex,wis,cha,int',sk:[2,'Acrobatics,Animal Handling,Athletics,History,Insight,Intimidation,Perception,Persuasion,Survival'],ar:'light,medium,heavy,shield',we:'all',sub:'Champion',subd:'Pure martial excellence',d:'Master of every weapon and armour.',pk:[["Chain Mail,Greatsword,Flail,8 Javelin,Dungeoneer's Pack",4],["Studded Leather Armor,Scimitar,Shortsword,Longbow,20 Arrows,Quiver,Dungeoneer's Pack",11],['',155]]},
monk:{n:'Monk',col:'#a84300',hd:8,sv:['str','dex'],pri:'dex,wis,con,str,int,cha',sk:[2,'Acrobatics,Athletics,History,Insight,Religion,Stealth'],ar:'',we:'light',sub:'Warrior of the Open Hand',subd:'Unarmed technique perfected',d:'Swift martial artist who fights with body and focus.',tool:[1,'art,music'],pk:[["Spear,5 Dagger,Explorer's Pack",11],['',50]]},
paladin:{n:'Paladin',col:'#1f5a9e',hd:10,sv:['wis','cha'],pri:'str,cha,con,wis,dex,int',sk:[2,'Athletics,Insight,Intimidation,Medicine,Persuasion,Religion'],ar:'light,medium,heavy,shield',we:'all',cast:'cha',half:1,sub:'Oath of Devotion',subd:'Justice and order',d:'Oath-bound knight with smites, healing and auras.',pk:[["Chain Mail,Shield,Longsword,6 Javelin,Emblem,Priest's Pack",9],['',150]]},
ranger:{n:'Ranger',col:'#17654a',hd:10,sv:['str','dex'],pri:'dex,wis,con,str,int,cha',sk:[3,'Animal Handling,Athletics,Insight,Investigation,Nature,Perception,Stealth,Survival'],ar:'light,medium,shield',we:'all',cast:'wis',half:1,sub:'Hunter',subd:'Bane of monsters',d:'Tracker and hunter who blends weapons with nature magic.',pk:[["Studded Leather Armor,Scimitar,Shortsword,Longbow,20 Arrows,Quiver,Sprig of Mistletoe,Explorer's Pack",7],['',150]]},
rogue:{n:'Rogue',col:'#403a4d',hd:8,sv:['dex','int'],pri:'dex,con,int,wis,cha,str',sk:[4,'Acrobatics,Athletics,Deception,Insight,Intimidation,Investigation,Perception,Persuasion,Sleight of Hand,Stealth'],ar:'light',we:'fl',sub:'Thief',subd:'Fast hands, faster exits',d:'Precise striker and expert in a wide range of skills.',tools:["Thieves' Tools"],pk:[["Leather Armor,2 Dagger,Shortsword,Shortbow,20 Arrows,Quiver,Thieves' Tools,Burglar's Pack",8],['',100]]},
sorcerer:{n:'Sorcerer',col:'#b0203f',hd:6,sv:['con','cha'],pri:'cha,con,dex,wis,int,str',sk:[2,'Arcana,Deception,Insight,Intimidation,Persuasion,Religion'],ar:'',we:'simple',cast:'cha',sub:'Draconic Sorcery',subd:'Dragon-touched magic',d:'Born with magic, and able to bend spells at will.',pk:[["Spear,2 Dagger,Crystal,Dungeoneer's Pack",28],['',50]]},
warlock:{n:'Warlock',col:'#5b2c8c',hd:8,sv:['wis','cha'],pri:'cha,con,dex,wis,int,str',sk:[2,'Arcana,Deception,History,Intimidation,Investigation,Nature,Religion'],ar:'light',we:'simple',cast:'cha',pact:1,sub:'Fiend Patron',subd:'A bargain with the lower planes',d:'Bargained for occult power and customises it with invocations.',pk:[["Leather Armor,Sickle,2 Dagger,Orb,Book,Scholar's Pack",15],['',100]]},
wizard:{n:'Wizard',col:'#234a9e',hd:6,sv:['int','wis'],pri:'int,con,dex,wis,cha,str',sk:[2,'Arcana,History,Insight,Investigation,Medicine,Nature,Religion'],ar:'',we:'simple',cast:'int',sub:'Evoker',subd:'Explosive elemental magic',d:'Scholar with the broadest spell list of all.',pk:[["2 Dagger,Quarterstaff,Robe,Spellbook,Scholar's Pack",5],['',55]]}};
// Tasha's subclasses: tl tool, sp always-prepared spells, xs prepared spells that are not in the SRD, fe features.
const SUBX={
Alchemist:{tl:"Alchemist's Supplies",sp:{3:'Healing Word,Ray of Sickness',5:'Flaming Sphere,Acid Arrow',9:'Gaseous Form,Mass Healing Word',13:'Blight,Death Ward',17:'Cloudkill,Raise Dead'},fe:[[3,'Experimental Elixir','Brew random elixirs each long rest, or spend a slot to choose one: healing, speed, AC, bonus d4s, slow flight or a changed body.'],[5,'Alchemical Savant','Add Intelligence to one healing, acid, fire, necrotic or poison roll of a spell.'],[9,'Restorative Reagents','Elixirs also give temporary HP; cast Lesser Restoration free a few times a day.'],[15,'Chemical Mastery','Resist acid and poison, can’t be poisoned; Greater Restoration and Heal free once a day each.']]},
Armorer:{tl:"Smith's Tools",ar:'heavy',sp:{3:'Magic Missile,Thunderwave',5:'Mirror Image,Shatter',9:'Hypnotic Pattern,Lightning Bolt',13:'Fire Shield,Greater Invisibility',17:'Passwall,Wall of Force'},fe:[[3,'Arcane Armor','Your armour is a spell focus, ignores Strength requirements and goes on or off as an action.'],[3,'Armor Model','Guardian for the front line, Infiltrator for stealth. Swap after any rest.'],[5,'Extra Attack','Attack twice with the Attack action.'],[9,'Armor Modifications','Armour, boots, helmet and weapon each hold an infusion; two more infused items, on the armour only.'],[15,'Perfected Armor','Guardian drags enemies to you; Infiltrator’s target glows and struggles to hit you.']]},
Artillerist:{tl:"Woodcarver's Tools",sp:{3:'Shield,Thunderwave',5:'Scorching Ray,Shatter',9:'Fireball,Wind Wall',13:'Ice Storm,Wall of Fire',17:'Cone of Cold,Wall of Force'},fe:[[3,'Eldritch Cannon','Build a small cannon that fires as your bonus action. One free per long rest, then costs a slot.'],[5,'Arcane Firearm','A carved wand, staff or rod adds a d8 to one damage roll of a spell.'],[9,'Explosive Cannon','Cannons deal an extra d8 and can be detonated.'],[15,'Fortified Position','Half cover near your cannon, and two cannons at once.']]},
'Battle Smith':{tl:"Smith's Tools",we:'all',sp:{3:'Heroism,Shield',5:'Shining Smite,Warding Bond',13:'Fire Shield',17:'Mass Cure Wounds'},xs:{9:'Aura of Vitality, Conjure Barrage',13:'Aura of Purity',17:'Banishing Smite'},fe:[[3,'Battle Ready','Martial weapons, and Intelligence for attacks with magic weapons.'],[3,'Steel Defender','A loyal metal companion that acts on your bonus action.'],[5,'Extra Attack','Attack twice with the Attack action.'],[9,'Arcane Jolt','A magic weapon or defender hit deals 2d6 extra force or heals someone nearby.'],[15,'Improved Defender','Arcane Jolt becomes 4d6; the defender is tougher and hurts those it deflects.']]}};
const INF=[['Armor of Magical Strength',2,'Charges add Intelligence to Strength rolls or stop a fall'],['Enhanced Arcane Focus',2,'Bonus to spell attacks, ignores half cover'],['Enhanced Defense',2,'+1 AC armour or shield, +2 from level 10'],['Enhanced Weapon',2,'+1 weapon, +2 from level 10'],['Homunculus Servant',2,'Small flying helper'],['Mind Sharpener',2,'Rescue failed concentration saves'],['Repeating Shot',2,'+1 ranged weapon that makes its own ammunition'],['Returning Weapon',2,'+1 thrown weapon that flies back'],...['Bag of Holding','Cap of Water Breathing','Goggles of Night','Rope of Climbing','Sending Stones','Wand of Magic Detection','Wand of Secrets'].map(x=>['Replicate: '+x,2,'Make this magic item']),['Boots of the Winding Path',6,'Teleport back to where you just were'],['Radiant Weapon',6,'+1 weapon that glows and can blind'],['Repulsion Shield',6,'+1 shield that pushes attackers'],['Resistant Armor',6,'Resist one damage type'],['Spell-Refueling Ring',6,'Recover a low-level slot daily'],['Helm of Awareness',10,'Advantage on initiative, never surprised'],['Arcane Propulsion Armor',14,'Faster, with flying gauntlets']];
// What a second class grants: armour, martial weapons, skills, tools; and the scores (13+) needed to multiclass.
const MC={artificer14:['light,medium,shield',0,0,["Thieves' Tools","Tinker's Tools"],['int']],artificer:['light,medium,shield',0,0,["Tinker's Tools"],['int']],barbarian:['shield',1,0,[],['str']],bard:['light',0,1,[],['cha'],'music'],cleric:['light,medium,shield',0,0,[],['wis']],druid:['light,shield',0,0,[],['wis']],fighter:['light,medium,shield',1,0,[],['str|dex']],monk:['',0,0,[],['dex','wis']],paladin:['light,medium,shield',1,0,[],['str','cha']],ranger:['light,medium,shield',1,1,[],['dex','wis']],rogue:['light',0,1,["Thieves' Tools"],['dex']],sorcerer:['',0,0,[],['cha']],warlock:['light',0,0,[],['cha']],wizard:['',0,0,[],['int']]};
const T=(n,d,l)=>({n,d,l:l||1});
const SPE={
Dragonborn:{d:'Draconic heritage with a breath weapon.',sp:30,sz:['Medium'],dv:60,tr:[T('Breath Weapon','Replace an attack with a cone or line of your ancestry’s damage; the dice grow with level.'),T('Draconic Flight','Spectral wings for 10 minutes, once per long rest.',5)],ln:'Draconic ancestor',l:Object.fromEntries('Black:Acid,Blue:Lightning,Brass:Fire,Bronze:Lightning,Copper:Acid,Gold:Fire,Green:Poison,Red:Fire,Silver:Cold,White:Cold'.split(',').map(x=>{const[a,b]=x.split(':');return[a,{d:b,rs:b}]}))},
Dwarf:{d:'Hardy, long-lived and at home in stone.',sp:30,sz:['Medium'],dv:120,rs:'Poison',tr:[T('Dwarven Resilience','Resist poison damage; advantage on saves against being poisoned.'),T('Dwarven Toughness','One extra hit point per level.'),T('Stonecunning','Sense vibrations through stone as a bonus action, a few times a day.')]},
Elf:{d:'Graceful, magical and slow to age.',sp:30,sz:['Medium'],dv:60,tr:[T('Fey Ancestry','Advantage on saves against being charmed.'),T('Keen Senses','Proficiency in Insight, Perception or Survival.'),T('Trance','Finish a long rest in 4 hours; magic can’t put you to sleep.')],ln:'Elven lineage',l:{Drow:{d:'Darkvision 120 ft.',dv:120,s:['Dancing Lights','Faerie Fire','Darkness']},'High Elf':{d:'Swap your lineage cantrip after each long rest.',s:['Prestidigitation','Detect Magic','Misty Step']},'Wood Elf':{d:'Speed 35 ft.',sp:35,s:['Druidcraft','Longstrider','Pass without Trace']}}},
Gnome:{d:'Small, clever and hard to enchant.',sp:30,sz:['Small'],dv:60,tr:[T('Gnomish Cunning','Advantage on Intelligence, Wisdom and Charisma saves.')],ln:'Gnomish lineage',l:{'Forest Gnome':{d:'Speak with Animals always prepared.',s:['Minor Illusion'],ap:['Speak with Animals']},'Rock Gnome':{d:'Build tiny clockwork devices.',s:['Mending','Prestidigitation'],c0:1}}},
Goliath:{d:'Towering descendant of giants.',sp:35,sz:['Medium'],tr:[T('Powerful Build','Advantage to escape grapples; carry as if one size larger.'),T('Large Form','Grow to Large for 10 minutes, once per long rest.',5)],ln:'Giant ancestry',l:{Cloud:{d:'Teleport 30 ft. as a bonus action.'},Fire:{d:'A hit deals an extra d10 fire.'},Frost:{d:'A hit deals an extra d6 cold and slows.'},Hill:{d:'A hit knocks a creature prone.'},Stone:{d:'Reaction reduces damage by d12 + Con.'},Storm:{d:'Reaction deals d8 thunder to an attacker.'}}},
Halfling:{d:'Lucky, brave and easily overlooked.',sp:30,sz:['Small'],tr:[T('Brave','Advantage on saves against being frightened.'),T('Halfling Nimbleness','Move through the space of larger creatures.'),T('Luck','Reroll a 1 on a d20 test.'),T('Naturally Stealthy','Hide behind a larger creature.')]},
Human:{d:'Adaptable, ambitious and everywhere.',sp:30,sz:['Medium','Small'],tr:[T('Resourceful','Gain Heroic Inspiration after each long rest.'),T('Skillful','Proficiency in one more skill.'),T('Versatile','One more origin feat.')]},
Orc:{d:'Relentless, strong and fast to close in.',sp:30,sz:['Medium'],dv:120,tr:[T('Adrenaline Rush','Dash as a bonus action and gain temporary HP.'),T('Relentless Endurance','Drop to 1 HP instead of 0, once per long rest.')]},
Tiefling:{d:'Marked by the lower planes.',sp:30,sz:['Medium','Small'],dv:60,tr:[T('Otherworldly Presence','You know the Thaumaturgy cantrip.')],c0:['Thaumaturgy'],ln:'Fiendish legacy',l:{Abyssal:{d:'Resist poison.',rs:'Poison',s:['Poison Spray','Ray of Sickness','Hold Person']},Chthonic:{d:'Resist necrotic.',rs:'Necrotic',s:['Chill Touch','False Life','Ray of Enfeeblement']},Infernal:{d:'Resist fire.',rs:'Fire',s:['Fire Bolt','Hellish Rebuke','Darkness']}}}};
const BG={
Acolyte:{d:'You served in a temple.',ab:['int','wis','cha'],sk:['Insight','Religion'],ft:'Magic Initiate',ml:'cleric',tl:"Calligrapher's Supplies",pk:["Calligrapher's Supplies,Book,Emblem,10 Parchment,Robe",8]},
Criminal:{d:'You lived by breaking the law.',ab:['dex','con','int'],sk:['Sleight of Hand','Stealth'],ft:'Alert',tl:"Thieves' Tools",pk:["2 Dagger,Thieves' Tools,Crowbar,2 Pouch,Clothes, Traveler's",16]},
Sage:{d:'You studied the lore of the world.',ab:['con','int','wis'],sk:['Arcana','History'],ft:'Magic Initiate',ml:'wizard',tl:"Calligrapher's Supplies",pk:["Quarterstaff,Calligrapher's Supplies,Book,8 Parchment,Robe",8]},
Soldier:{d:'You trained for war.',ab:['str','dex','con'],sk:['Athletics','Intimidation'],ft:'Savage Attacker',tk:'game',pk:["Spear,Shortbow,20 Arrows,Healer's Kit,Quiver,Clothes, Traveler's",14]},
Custom:{d:'Build your own, or enter one from a book you own.',ab:[],sk:[],ft:'',pk:['',50]}};
const FT={
'Alert':['o','Add proficiency to initiative, and swap initiative with an ally.'],
'Magic Initiate':['o','Two cantrips and a level 1 spell from the Cleric, Druid or Wizard list.'],
'Savage Attacker':['o','Once per turn, roll weapon damage twice and keep either.'],
'Skilled':['o','Proficiency in three more skills.'],
'Ability Score Improvement':['g','+2 to one ability, or +1 to two.'],
'Grappler':['g','+1 Strength or Dexterity; grab on a hit and gain advantage against creatures you hold.',['str','dex']],
'Archery':['f','+2 to hit with ranged weapons.'],'Defense':['f','+1 AC while wearing armour.'],
'Great Weapon Fighting':['f','Low damage dice count as 3 with two-handed melee weapons.'],'Two-Weapon Fighting':['f','Add your modifier to off-hand damage.'],
'Boon of Combat Prowess':['b','+1 ability; turn a miss into a hit once per turn.',AB],
'Boon of Dimensional Travel':['b','+1 ability; teleport 30 ft. after attacking or casting.',AB],
'Boon of Fate':['b','+1 ability; add or subtract 2d4 from a nearby roll.',AB],
'Boon of Irresistible Offense':['b','+1 Str or Dex; ignore physical resistance, stronger crits.',['str','dex']],
'Boon of Spell Recall':['b','+1 Int, Wis or Cha; sometimes keep the slot you cast with.',['int','wis','cha']],
'Boon of the Night Spirit':['b','+1 ability; vanish and resist harm in dim light.',AB],
'Boon of Truesight':['b','+1 ability; truesight 60 ft.',AB]};
const INV=[['Agonizing Blast',2,'Add Charisma to one damage cantrip'],['Armor of Shadows',1,'Mage Armor on yourself at will'],['Ascendant Step',5,'Levitate on yourself at will'],['Devil’s Sight',2,'See through any darkness to 120 ft.'],['Devouring Blade',12,'Thirsting Blade grants a third attack','Thirsting Blade'],['Eldritch Mind',1,'Advantage to keep concentration'],['Eldritch Smite',5,'Spend a slot for force damage and knock prone','Pact of the Blade'],['Eldritch Spear',2,'Much longer cantrip range'],['Fiendish Vigor',2,'False Life at will, always at maximum'],['Gaze of Two Minds',5,'Sense and cast through a willing creature'],['Gift of the Depths',5,'Breathe and swim underwater'],['Gift of the Protectors',9,'Names in your book drop to 1 HP, not 0','Pact of the Tome'],['Investment of the Chain Master',5,'A far stronger familiar','Pact of the Chain'],['Lessons of the First Ones',2,'Gain an origin feat'],['Lifedrinker',9,'Pact weapon drains life','Pact of the Blade'],['Mask of Many Faces',2,'Disguise Self at will'],['Master of Myriad Forms',5,'Alter Self at will'],['Misty Visions',2,'Silent Image at will'],['One with Shadows',5,'Turn invisible in dim light'],['Otherworldly Leap',2,'Jump on yourself at will'],['Pact of the Blade',1,'Conjure or bond a weapon that uses Charisma'],['Pact of the Chain',1,'Find Familiar with special forms'],['Pact of the Tome',1,'Book with extra cantrips and rituals'],['Repelling Blast',2,'Cantrip hits push 10 ft.'],['Thirsting Blade',5,'Attack twice with your pact weapon','Pact of the Blade'],['Visions of Distant Realms',9,'Arcane Eye at will'],['Whispers of the Grave',7,'Speak with Dead at will'],['Witch Sight',15,'Truesight 30 ft.']];
const META=[['Careful Spell','1 point: allies succeed on the save'],['Distant Spell','1 point: longer range'],['Empowered Spell','1 point: reroll damage dice'],['Extended Spell','1 point: double duration'],['Heightened Spell','2 points: a target has disadvantage'],['Quickened Spell','2 points: cast as a bonus action'],['Seeking Spell','1 point: reroll a missed spell attack'],['Subtle Spell','1 point: no words or gestures'],['Transmuted Spell','1 point: change the damage type'],['Twinned Spell','1 point: raise the level to reach another target']];
const LAND={Arid:{3:'Blur,Burning Hands,Fire Bolt',5:'Fireball',7:'Blight',9:'Wall of Stone'},Polar:{3:'Fog Cloud,Hold Person,Ray of Frost',5:'Sleet Storm',7:'Ice Storm',9:'Cone of Cold'},Temperate:{3:'Misty Step,Shocking Grasp,Sleep',5:'Lightning Bolt',7:'Freedom of Movement',9:'Tree Stride'},Tropical:{3:'Acid Splash,Ray of Sickness,Web',5:'Stinking Cloud',7:'Polymorph',9:'Insect Plague'}};
const ALWAYS={cleric:{3:'Aid,Bless,Cure Wounds,Lesser Restoration',5:'Mass Healing Word,Revivify',7:'Aura of Life,Death Ward',9:'Greater Restoration,Mass Cure Wounds'},paladin:{3:'Protection from Evil and Good,Shield of Faith',5:'Aid,Zone of Truth',9:'Beacon of Hope,Dispel Magic',13:'Freedom of Movement,Guardian of Faith',17:'Commune,Flame Strike'},sorcerer:{3:"Alter Self,Chromatic Orb,Command,Dragon's Breath",5:'Fear,Fly',7:'Arcane Eye,Charm Monster',9:'Legend Lore,Summon Dragon'},warlock:{3:'Burning Hands,Command,Scorching Ray,Suggestion',5:'Fireball,Stinking Cloud',7:'Fire Shield,Wall of Fire',9:'Geas,Insect Plague'}};
const CLASSAP={druid:{1:'Speak with Animals'},paladin:{2:'Divine Smite',5:'Find Steed'},ranger:{1:"Hunter's Mark"},warlock:{9:'Contact Other Plane'},bard:{20:'Power Word Heal,Power Word Kill'}};
const ASI=(k,l)=>[4,8,12,16,...(k=='fighter'?[6,14]:[]),...(k=='rogue'?[10]:[]),19].sort((a,b)=>a-b).filter(x=>x<=l);
const ALIGN=['Lawful Good','Neutral Good','Chaotic Good','Lawful Neutral','Neutral','Chaotic Neutral','Lawful Evil','Neutral Evil','Chaotic Evil'];
const pkg=p=>{ // "Clothes, Traveler's" holds a comma
  const t=p[0].replace(/Clothes, /g,'Clothes; ');return t?G(t).map(([n,q])=>[n.replace(';',','),q]):[]};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const blank=()=>({id:uid(),t:Date.now(),name:'',cls:'fighter',lvl:1,own:'',c2:'',l2:1,own2:'',bg:'',sp:'',lin:'',size:'',met:'std',base:{str:0,dex:0,con:0,int:0,wis:0,cha:0},bm:'21',b2:'',b1:'',adv:{},p:{},pk:0,bpk:0,items:[],armor:'',shield:0,gp:0,acx:0,magic:[],cx:[],det:{},cs:{},cb:{},hp:null,tmp:0,form:'',used:{},rolls:[]});
const opt=(v,note,x)=>({v,note:note||'',...x});

// Work out everything about a character, and tidy picks that no longer apply.
function derive(c){
  if(!CL[c.c2]||c.c2.slice(0,9)==c.cls.slice(0,9)||c.lvl>19){c.c2='';c.own2=''}else c.l2=Math.max(1,Math.min(c.l2,20-c.lvl));
  const mk=(k,L,own,x)=>{const C=CL[k],cs=SRD.cs[k]||{};if(L<3)own='';return{k,L,C,own,x,at:(t,d=0)=>cs[t]?cs[t][L-1]:d,sub:L>=3&&!own&&!!C.sub,name:L>=3?own||C.sub:'',X:k=='artificer14'&&SUBX[own]||null}};
  const CS=[mk(c.cls,c.lvl,c.own,'')];if(c.c2)CS.push(mk(c.c2,c.l2,c.own2,'_2'));
  const k=c.cls,C=CL[k],TL=CS.reduce((a,z)=>a+z.L,0),L=TL,lv_=n=>CS.find(z=>z.k==n)?.L||0,subOf=n=>!!CS.find(z=>z.k==n)?.sub,groups=[],r={C,L,CS,groups};
  r.sub=CS.map(z=>z.name).filter(Boolean).join(' and ');
  const S=c.sp=='Custom'?{sp:+c.cs.speed||30,dv:+c.cs.dv||0,tr:[T('Your traits',c.cs.tr||'')],sz:['Medium','Small'],d:''}:SPE[c.sp]||null;
  const B=BG[c.bg]||null,lin=S&&S.l&&S.l[c.lin]||null;
  if(S&&S.l&&c.lin&&!lin)c.lin='';
  r.pb=2+Math.floor((L-1)/4);r.S=S;r.lin=lin;
  const pick=(id,step,label,n,opts,help)=>{
    if(n<=0){delete c.p[id];return[]}
    const ok=new Set(opts.filter(o=>!o.no).map(o=>o.v));
    const v=(c.p[id]||[]).filter((x,i,a)=>ok.has(x)&&a.indexOf(x)==i).slice(0,n);c.p[id]=v;
    groups.push({id,step,label,n:Math.min(n,ok.size),opts,help,v});return v};
  // origin
  let bab=B?B.ab:[],bft=B?B.ft:'',skills=new Map(),tools=new Map();
  const add=(x,w)=>{for(const s of x)if(!skills.has(s))skills.set(s,w)};
  const skO=(list,why)=>list.map(s=>opt(s,ABN[SKA[s]],skills.has(s)?{no:'Already proficient'}:{}));
  if(c.bg=='Custom'){bab=pick('cba','origin','Background abilities',3,AB.map(a=>opt(a,'',{l:ABN[a]})));
    add(pick('cbs','origin','Background skills',2,skO(SK)),'Background');
    bft=pick('cbf','origin','Background feat',1,Object.keys(FT).filter(f=>FT[f][0]=='o').map(f=>opt(f,FT[f][1])))[0]||''}
  else if(B)add(B.sk,'Background');
  if(B&&B.tl)tools.set(B.tl,'Background');if(c.bg=='Custom'&&c.cb.tool)tools.set(c.cb.tool,'Background');
  if(B&&B.tk)for(const t of pick('bgt','origin','Gaming set',1,SRD.gear.filter(g=>g.k==B.tk).map(g=>opt(g.n))))tools.set(t,'Background');
  let hft='';
  if(c.sp=='Human'){add(pick('hs','origin','Skillful: extra skill',1,skO(SK)),'Human');hft=pick('hf','origin','Versatile: origin feat',1,Object.keys(FT).filter(f=>FT[f][0]=='o').map(f=>opt(f,FT[f][1],f==bft&&!/Magic|Skilled/.test(f)?{no:'Already have it'}:{})))[0]||''}
  if(c.sp=='Elf')add(pick('es','origin','Keen Senses',1,skO(['Insight','Perception','Survival'])),'Elf');
  // boosts
  if(!bab.includes(c.b2))c.b2='';if(!bab.includes(c.b1)||c.b1==c.b2)c.b1='';
  r.bab=bab;const boost={};if(c.bm=='111')for(const a of bab)boost[a]=1;else if(bab.length==3){{if(c.b2)boost[c.b2]=2;if(c.b1)boost[c.b1]=1}}
  const ab={};for(const a of AB)ab[a]=Math.min(20,(+c.base[a]||0)+(boost[a]||0));r.boost=boost;
  // advancement
  const lv=CS.flatMap(z=>ASI(z.k,z.L).map(l=>(z.x?'b':'')+l));r.epic=x=>/19/.test(x)&&CS[x[0]=='b'?1:0].k!='artificer14';r.advn=x=>x[0]=='b'?CS[1].C.n+' level '+x.slice(1):(CS[1]?C.n+' level ':'Level ')+x;for(const x in c.adv)if(!lv.includes(x))delete c.adv[x];
  r.fsOK=CS.some(z=>z.k=='fighter'||/paladin|ranger/.test(z.k)&&z.L>=2);r.adv=lv;const feats=[];if(bft)feats.push([bft,'Background']);if(hft)feats.push([hft,'Human']);
  for(const x of lv){const v=c.adv[x]||(c.adv[x]={f:'',a:'',b:''});if(!v.f)continue;const f=FT[v.f];if(!f||f[0]=='f'&&!r.fsOK||!/^(Ability|Magic|Skilled)/.test(v.f)&&feats.some(g=>g[0]==v.f)){v.f='';continue}
    if(f[0]=='b'&&!r.epic(x)){v.f='';continue}const cap=r.epic(x)?30:20,up=(a,n)=>{if(a&&ab[a]<cap)ab[a]=Math.min(cap,ab[a]+n)};
    if(v.f=='Ability Score Improvement'){up(v.a,1);up(v.b,1)}else if(f[2]){if(!f[2].includes(v.a))v.a='';up(v.a,1)}
    feats.push([v.f,r.advn(x)])}
  if(lv_('barbarian')==20)for(const a of['str','con'])ab[a]=Math.min(25,Math.max(ab[a],ab[a]+4));
  if(lv_('monk')==20)for(const a of['dex','wis'])ab[a]=Math.min(25,Math.max(ab[a],ab[a]+4));
  r.ab=ab;const m=r.m={};for(const a of AB)m[a]=c.base[a]?mod(ab[a]):0;
  // skills & class choices
  r.exp=new Set();r.mas=[];r.opts=[];const arm=new Set(),wes=new Set(),orders=[],styles=[];
  for(const z of CS){const{k,L,C,at,sub,x:sx}=z;
  const cl=C.sk[1]=='*'?SK:C.sk[1].split(',');
  add(pick('sk'+sx,'skills',C.n+' skills',sx?MC[k][2]:C.sk[0],skO(cl)),C.n);
  if(k=='barbarian'&&L>=3)add(pick('pk'+sx,'skills','Primal Knowledge',1,skO(cl)),C.n);
  if(k=='bard'&&sub)add(pick('lore'+sx,'skills','Lore: bonus proficiencies',3,skO(SK)),'Lore');
  const ex=k=='bard'?(L>=9?4:L>=2?2:0):k=='rogue'?(L>=6?4:2):k=='ranger'?(L>=9?3:L>=2?1:0):0;
  let exp=pick('ex'+sx,'skills','Expertise',ex,[...skills.keys()].filter(s=>!r.exp.has(s)).map(s=>opt(s,skills.get(s))),'Doubles your proficiency bonus.');
  if(k=='wizard'&&L>=2)exp=pick('sch'+sx,'skills','Scholar expertise',1,['Arcana','History','Investigation','Medicine','Nature','Religion'].filter(s=>skills.has(s)&&!r.exp.has(s)).map(s=>opt(s)));
  exp.forEach(e=>r.exp.add(e));
  for(const t of(sx?MC[k][3]:C.tools||[]))tools.set(t,C.n);
  if(sx?MC[k][5]:C.tool){const ks=(sx?MC[k][5]:C.tool[1]).split(',');for(const t of pick('tl'+sx,'skills','Tools and instruments',sx?1:C.tool[0],SRD.gear.filter(g=>ks.includes(g.k)).map(g=>opt(g.n))))tools.set(t,C.n)}
  const order=k=='cleric'?pick('or'+sx,'skills','Divine Order',1,[opt('Protector','Martial weapons and heavy armour'),opt('Thaumaturge','Extra cantrip; Wisdom boosts Arcana and Religion')])[0]:k=='druid'?pick('or'+sx,'skills','Primal Order',1,[opt('Magician','Extra cantrip; Wisdom boosts Arcana and Nature'),opt('Warden','Martial weapons and medium armour')])[0]:'';
  for(const t of(sx?MC[k][0]:C.ar).split(','))if(t)arm.add(t);let w=sx?(MC[k][1]?'all':''):C.we;
  if(order=='Protector'){arm.add('heavy');w='all'}if(order=='Warden'){arm.add('medium');w='all'}if(w)wes.add(w);z.order=order;if(order)orders.push(order);
  const FS=Object.keys(FT).filter(f=>FT[f][0]=='f').map(f=>opt(f,FT[f][1]));
  let sty=[];if(k=='fighter'||(k=='paladin'||k=='ranger')&&L>=2)sty=pick('fs'+sx,'skills','Fighting Style',k=='fighter'&&sub&&L>=7?2:1,[...FS,...(k=='paladin'?[opt('Blessed Warrior','Two Cleric cantrips')]:k=='ranger'?[opt('Druidic Warrior','Two Druid cantrips')]:[])]);
  for(const s of sty)if(FT[s])feats.push([s,'Fighting Style']);styles.push(...sty);z.sty=sty;
  if(at('weapon_mastery'))r.mas.push(...pick('wm'+sx,'skills','Weapon mastery',at('weapon_mastery'),SRD.gear.filter(g=>g.c=='Weapon'&&(w=='all'||!g.m||w=='fl'&&/Light|Finesse/.test(g.p))&&!(k=='barbarian'&&g.r)).map(g=>opt(g.n,g.x+' · '+g.d)),'Each weapon you pick unlocks its mastery property.'));
  if(order)r.opts.push([order,groups.find(g=>g.id=='or'+sx).opts.find(o=>o.v==order).note]);
  if(k=='warlock'){const had=c.p['inv'+sx]||[];for(const v of pick('inv'+sx,'skills','Eldritch Invocations',at('eldritch_invocations'),INV.map(i=>opt(i[0],i[2],L<i[1]?{no:'Level '+i[1]}:i[3]&&!had.includes(i[3])?{no:'Needs '+i[3]}:{}))))r.opts.push([v,INV.find(i=>i[0]==v)[2]])}
  if(k=='sorcerer'&&L>=2)for(const v of pick('mm'+sx,'skills','Metamagic',L>=17?6:L>=10?4:2,META.map(x=>opt(...x))))r.opts.push([v,META.find(i=>i[0]==v)[1]]);
  if(k=='ranger'&&sub)pick('hp'+sx,'skills','Hunter’s Prey',1,[opt('Colossus Slayer','Extra d8 against wounded foes'),opt('Horde Breaker','Extra attack on a neighbour')]).forEach(v=>r.opts.push([v,'Hunter’s Prey']));
  if(k=='druid'&&L>=7||k=='cleric'&&L>=7)pick('bs'+sx,'skills',k=='druid'?'Elemental Fury':'Blessed Strikes',1,k=='druid'?[opt('Potent Spellcasting','Add Wisdom to cantrip damage'),opt('Primal Strike','Extra elemental damage on a hit')]:[opt('Divine Strike','Extra damage on a weapon hit'),opt('Potent Spellcasting','Add Wisdom to cantrip damage')]).forEach(v=>r.opts.push([v,k=='druid'?'Elemental Fury':'Blessed Strikes']));
  z.land=k=='druid'&&sub?pick('land'+sx,'skills','Circle land',1,Object.keys(LAND).map(l=>opt(l,Object.values(LAND[l]).join(', '))))[0]:'';
  if(k=='druid'&&L>=2){const mx=L>=8?1:L>=4?.5:.25,fly=L>=8;r.wsMax=[crT(mx),fly];
    r.ws=pick('ws'+sx,'skills','Wild Shape forms',L>=8?8:L>=4?6:4,SRD.beasts.filter(b=>b.cr<=mx&&(fly||!b.sp.fly)).sort((a,b)=>b.cr-a.cr||a.n.localeCompare(b.n)).map(b=>opt(b.n,'AC '+b.ac+' · '+spT(b)+(b.at[0]?' · '+b.at.map(a=>a.n+' '+(a.hit==null?a.dc:sg(a.hit))+', '+(a.d?a.d+(a.b?sg(a.b):''):a.b)+(a.x2?' + '+a.x2[0]+' '+a.x2[1].toLowerCase():'')).join('; '):''),{b})),
      'Beasts up to challenge rating '+crT(mx)+(fly?', flying ones included.':', without a flying speed until Druid level 8.')+' You can swap one form after each long rest.')}
  if(k=='artificer14'&&L>=2)for(const v of pick('inf'+sx,'skills','Infusions known',at('infusions'),INF.map(i=>opt(i[0],i[2],L<i[1]?{no:'Level '+i[1]}:{})),'You can have '+at('infused')+' items infused at once. This list is from memory and leaves out some replicated items, so check it against your book.'))r.opts.push([v,INF.find(i=>i[0]==v)[2]]);
  if(z.X){const X=z.X;if(X.ar)arm.add(X.ar);if(X.we)wes.add(X.we);
    if(tools.has(X.tl)){for(const t of pick('st'+sx,'skills',z.own+' tools',1,SRD.gear.filter(g=>g.k=='art').map(g=>opt(g.n,'',tools.has(g.n)?{no:'Already have it'}:{})),'You already have '+X.tl+', so choose another.'))tools.set(t,z.own)}else tools.set(X.tl,z.own);
    if(z.own=='Armorer')z.model=pick('am'+sx,'skills','Armor model',1,[opt('Guardian','Thunder gauntlets and temporary HP'),opt('Infiltrator','Lightning launcher, faster and quieter')])[0]}
  if(k=='artificer'&&L>=2)for(const v of pick('plan'+sx,'skills','Magic item plans',at('plans'),SRD.magic.filter(m=>/^(Common|Uncommon)/.test(m[2])||L>=14&&m[2]=='Rare').map(m=>opt(m[0],m[1]+' · '+m[2])),'Pick the plans your book allows at your level; this list is every low-rarity item in the free rules.'))r.opts.push(['Plan: '+v,'You can make this item.']);
  }
  const nsk=feats.filter(f=>f[0]=='Skilled').length*3;add(pick('skl','skills','Skilled feat',nsk,skO(SK)),'Skilled');
  r.skills=skills;r.tools=tools;r.arm=arm;r.feats=feats;const prof=g=>[...wes].some(we=>we=='all'||!g.m||(we=='light'&&g.p.includes('Light')&&!g.r)||(we=='fl'&&(g.p.includes('Light')||g.p.includes('Finesse'))));r.prof=prof;
  r.weText={all:'Simple and martial weapons',simple:'Simple weapons',light:'Simple weapons, light martial melee weapons',fl:'Simple weapons, martial weapons with Finesse or Light'}[['all','fl','light','simple'].find(w=>wes.has(w))];
  const nl=2+(lv_('rogue')?1:0)+(lv_('ranger')>=2?2:0);
  r.langs=['Common',...pick('lg','skills','Languages',nl,SRD.langs.filter(l=>l[0]!='Common'&&!/Druidic|Cant/.test(l[0])).map(l=>opt(l[0],l[1]?'Rare: ask your DM':''))),...(lv_('druid')?['Druidic']:[]),...(lv_('rogue')?['Thieves’ Cant']:[])];
  // spells
  const known=r.known=new Map(),ks=(n,src,x)=>{if(SPELL[n]&&!known.has(n))known.set(n,{src,...x})};
  const sO=f=>SRD.spells.filter(f).map(s=>opt(s[0],s[13],{s}));
  const kind=z=>z.C.pact?'pact':z.C.half?'half':'full',cast=CS.filter(z=>z.C.cast),nc=cast.filter(z=>!z.C.pact);
  for(const z of cast){z.tab=SRD.slots[kind(z)][z.L-1];z.mx=z.tab.reduce((a,n,i)=>n?i+1:a,0)}
  const cl_=nc.reduce((a,z)=>a+(z.C.half?Math.ceil(z.L/2):z.L),0); // shared caster level
  r.slots=nc.length>1?SRD.slots.full[cl_-1]:nc[0]?.tab||null;r.cl=nc.length>1?cl_:0;r.pact=cast.find(z=>z.C.pact)?.tab||null;
  r.casts=cast.map(z=>({n:z.C.n,a:z.C.cast,mx:z.mx,dc:8+r.pb+m[z.C.cast],atk:r.pb+m[z.C.cast]}));
  const tbl=(t,src,L,ca)=>{for(const l in t||{})if(L>=l)for(const s of t[l].split(','))ks(s,src,{al:1,ca})};
  for(const z of CS){tbl(CLASSAP[z.k],z.C.n,z.L,z.C.cast);if(z.X)tbl(z.X.sp,z.own,z.L,'int');if(z.sub)tbl(ALWAYS[z.k],z.C.sub,z.L,z.C.cast);if(z.land)tbl(LAND[z.land],z.land+' land',z.L,z.C.cast)}
  if(S&&S.c0)S.c0.forEach(s=>ks(s,c.sp,{al:1}));
  const la=lin&&lin.s?pick('la','origin',c.lin+' spellcasting ability',1,['int','wis','cha'].map(a=>opt(a,sg(m[a]),{l:ABN[a]})),'Used for the spells your '+S.ln.toLowerCase()+' gives you.')[0]:'';r.lc=la?{n:c.lin,a:la,dc:8+r.pb+m[la],atk:r.pb+m[la]}:null;
  if(lin){(lin.s||[]).forEach((s,i)=>{if(lin.c0||L>=[1,3,5][i])ks(s,c.lin,{al:1,ca:la})});(lin.ap||[]).forEach(s=>ks(s,c.lin,{al:1}))}
  const sp=(id,label,n,f,src,help,ca)=>pick(id,'spells',label,n,sO(s=>f(s)).map(o=>known.has(o.v)?{...o,no:'Already have it'}:o),help).forEach(s=>ks(s,src,{ca}));
  for(const z of CS){const{k,L,C,at,sub,mx,x:sx}=z,two=C.n+' ',sp_=(id,l,n,f,src,help)=>sp(id+sx,l,n,f,src,help,C.cast);
  if(C.cast){
    const inl=l=>s=>s[3].includes(l),base=inl(k);
    sp_('ct',two+'cantrips',at('cantrips_known')+(/Thaum|Magician/.test(z.order)?1:0),s=>!s[1]&&base(s),C.n);
    if(k=='wizard'){const n=4+2*L,book=pick('sb'+sx,'spells','Spellbook',n,sO(s=>s[1]&&s[1]<=mx&&base(s)),'You start with six spells and add two per level.');
      sp_('pr',two+'spells prepared today',at('prepared_spells'),s=>book.includes(s[0]),C.n,'Chosen from your spellbook. You can change these after a long rest.')}
    else sp_('pr',two+'prepared spells',k=='artificer14'?Math.max(1,m.int+Math.floor(L/2)):at('prepared_spells'),s=>s[1]&&s[1]<=mx&&(base(s)||k=='bard'&&L>=10&&['cleric','druid','wizard'].some(l=>s[3].includes(l))),C.n);
    if(k=='bard'&&sub&&L>=6)sp_('md','Magical Discoveries',2,s=>s[1]<=mx&&['cleric','druid','wizard'].some(l=>s[3].includes(l)),'Lore');
    if(k=='warlock')for(const[l,x]of[[11,6],[13,7],[15,8],[17,9]])if(L>=l)sp_('ar'+x,'Mystic Arcanum, level '+x,1,s=>s[1]==x&&base(s),'Arcanum');
  }
  if(z.sty.includes('Blessed Warrior'))sp_('fc','Blessed Warrior cantrips',2,s=>!s[1]&&s[3].includes('cleric'),'Fighting Style');
  if(z.sty.includes('Druidic Warrior'))sp_('fc','Druidic Warrior cantrips',2,s=>!s[1]&&s[3].includes('druid'),'Fighting Style');
  }
  for(const[f,w]of[[bft,'b'],[hft,'h']])if(f=='Magic Initiate'){
    let l=w=='b'&&B.ml;if(!l)l=(pick('ml'+w,'spells','Magic Initiate list',1,['cleric','druid','wizard'].map(x=>opt(x,'',{l:CL[x].n})))[0]);
    if(l){sp('m0'+w,'Magic Initiate cantrips ('+CL[l].n+')',2,s=>!s[1]&&s[3].includes(l),'Magic Initiate');sp('m1'+w,'Magic Initiate spell ('+CL[l].n+')',1,s=>s[1]==1&&s[3].includes(l),'Magic Initiate','One free casting per long rest.')}}
  const live=new Set(groups.map(g=>g.id));for(const id in c.p)if(!live.has(id))delete c.p[id];
  const top=r.casts.slice().sort((a,b)=>b.dc-a.dc)[0];if(top||r.lc){r.dc=(top||r.lc).dc;r.atk=(top||r.lc).atk}
  // gear
  const inv=r.inv=[];const put=(n,q,x)=>{const e=inv.find(i=>i.n==n&&!i.own&&!x);e?e.q+=q:inv.push({n,q,...x})};
  if(c.pk>=C.pk.length)c.pk=0;const P=C.pk[c.pk];for(const[n,q]of pkg(P))put(n,q);
  let gold=P[1];if(B){if(c.bg=='Custom')c.bpk=1;const bp=c.bpk?['',50]:B.pk;for(const[n,q]of pkg(bp))put(n,q);gold+=bp[1]}
  c.items.forEach((i,ix)=>{put(i.n,i.q,{own:1,ix,b:i.b||0,free:i.free});if(!i.free)gold-=(GEAR[i.n]?.gp||0)*i.q});
  r.gold=Math.round((gold+(+c.gp||0))*100)/100;
  r.wt=Math.round(inv.reduce((a,i)=>a+(GEAR[i.n]?.w||0)*i.q,0)*10)/10;r.cap=ab.str*15;
  const has=n=>inv.find(i=>i.n==n),best=n=>Math.max(0,...inv.filter(i=>i.n==n).map(i=>i.b||0));
  r.armors=[...new Set(inv.map(i=>i.n).filter(n=>GEAR[n]?.a&&GEAR[n].a!='shield'))];r.hasShield=!!has('Shield');
  if(c.armor!='none'&&!r.armors.includes(c.armor))c.armor='';
  const auto=r.armors.filter(n=>arm.has(GEAR[n].a)).sort((x,y)=>acOf(y)-acOf(x))[0]||'';
  function acOf(n){const g=GEAR[n];return g.ac+best(n)+(g.a=='heavy'?0:g.a=='medium'?Math.min(2,m.dex):m.dex)}
  const wear=c.armor=='none'?'':c.armor||auto,A=GEAR[wear],sh=r.hasShield&&c.shield!=2;r.wear=wear;r.sh=sh;r.warn=[];
  let ac=10+m.dex,how='10 + Dex';
  if(A){ac=acOf(wear);how=wear;if(feats.some(f=>f[0]=='Defense')){ac++;how+=' + Defense'}
    if(!arm.has(A.a))r.warn.push('Not trained in '+A.a+' armour: disadvantage on Strength and Dexterity rolls, and no spellcasting.')}
  else{const t=(v,h)=>{if(v>ac){ac=v;how=h}};if(lv_('barbarian')&&c.c2!='barbarian'||c.c2=='barbarian'&&k!='monk')t(10+m.dex+m.con,'10 + Dex + Con');if(lv_('monk')&&!sh&&!(c.c2=='monk'&&k=='barbarian'))t(10+m.dex+m.wis,'10 + Dex + Wis');if(subOf('sorcerer'))t(10+m.dex+m.cha,'10 + Dex + Cha')}
  if(sh){if(arm.has('shield')){ac+=2+best('Shield');how+=' + shield'}else r.warn.push('Not trained with shields: no AC bonus.')}
  if(+c.acx){ac+=+c.acx;how+=' '+sg(+c.acx)}r.ac=ac;r.how=how;
  let spd=(lin&&lin.sp)||(S?S.sp:30);const hv=A&&A.a=='heavy';
  if(lv_('barbarian')>=5&&!hv)spd+=10;if(lv_('ranger')>=6&&!hv)spd+=10;const mz=CS.find(z=>z.k=='monk');if(mz&&!A&&!sh)spd+=mz.at('unarmored_movement_bonus');
  if(CS.some(z=>z.model=='Infiltrator')&&A)spd+=5;if(hv&&ab.str<A.st&&!CS.some(z=>z.X&&z.own=='Armorer')){spd-=10;r.warn.push(wear+' needs Strength '+A.st+': speed reduced by 10 ft.')}r.spd=spd;
  if(r.gold<0)r.warn.push('You have spent more gold than you have.');if(r.wt>r.cap&&c.base.str)r.warn.push('You are carrying more than '+r.cap+' lb.');
  r.dv=(lin&&lin.dv)||(S&&S.dv)||0;r.rs=[(S&&S.rs),(lin&&lin.rs)].filter(Boolean);
  // numbers
  r.hp=Math.max(L,C.hd+m.con+CS.reduce((a,z,i)=>a+(z.L-(i?0:1))*Math.max(1,z.C.hd/2+1+m.con),0)+(c.sp=='Dwarf'?L:0)+(subOf('sorcerer')?lv_('sorcerer'):0));r.hdt=CS.map(z=>z.L+'d'+z.C.hd).join(' + ');
  const jack=lv_('bard')>=2?Math.floor(r.pb/2):0,alert=feats.some(f=>f[0]=='Alert');r.init=m.dex+(alert?r.pb:0);
  r.sk={};for(const s of SK)r.sk[s]=m[SKA[s]]+(r.exp.has(s)?2*r.pb:skills.has(s)?r.pb:jack);
  if(orders.includes('Thaumaturge'))for(const s of['Arcana','Religion'])r.sk[s]+=Math.max(1,m.wis);if(orders.includes('Magician'))for(const s of['Arcana','Nature'])r.sk[s]+=Math.max(1,m.wis);
  const aura=lv_('paladin')>=6?Math.max(1,m.cha):0,ps=new Set(C.sv);if(lv_('monk')>=14)AB.forEach(a=>ps.add(a));if(lv_('rogue')>=15){ps.add('wis');ps.add('cha')}
  r.ps=ps;r.sv={};for(const a of AB)r.sv[a]=m[a]+(ps.has(a)?r.pb:0)+aura;
  r.pp=10+r.sk.Perception;
  // attacks
  const md=mz?mz.at('martial_arts_die'):0,ma=md&&!A&&!sh;r.at=[];
  const seen=new Set();for(const i of inv){const g=GEAR[i.n];if(!g||g.c!='Weapon'||seen.has(i.n+i.b))continue;seen.add(i.n+i.b);
    const mk=ma&&!g.r&&(!g.m||g.p.includes('Light')),fin=g.p.includes('Finesse')||mk,b=i.b||0,a0=g.r?m.dex:fin?Math.max(m.str,m.dex):m.str,a=b&&CS.some(z=>z.X&&z.own=='Battle Smith')?Math.max(a0,m.int):a0;
    let d=g.d;if(mk&&md>+(d.split('d')[1]||0))d='1d'+md;
    r.at.push({n:i.n+(b?' +'+b:''),hit:a+(prof(g)?r.pb:0)+b+(g.r&&feats.some(f=>f[0]=='Archery')?2:0),d,b:a+b,v:g.v&&!sh?g.v:'',t:g.t,rg:g.rg||(g.p.includes('Reach')?'reach 10':'melee'),p:g.p.filter(x=>x!='Range'&&x!='Ammunition').join(', '),x:r.mas.includes(i.n)?g.x:''})}
  const ua=ma?Math.max(m.dex,m.str):m.str;r.at.push({n:'Unarmed strike',hit:ua+r.pb,d:ma?'1d'+md:'',b:ma?ua:1+ua,t:'Bludgeoning',rg:'melee',p:'',v:'',x:''});
  for(const[s,kx]of known){const q=SPELL[s],ka=kx.ca?r.pb+m[kx.ca]:r.atk;if(q[1]==0&&(top||kx.ca)&&(q[12]||q[11])&&q[10]){const x=q[10].match(/^(\d*)d(\d+)(.*)/);if(!x)continue;const n=s=='Eldritch Blast'?1:L>=17?4:L>=11?3:L>=5?2:1;r.at.push({n:s,hit:q[12]?ka:null,dc:q[12]?'':q[11]+' '+(8+ka),d:(+x[1]||1)*n+'d'+x[2],b:s=='Eldritch Blast'&&r.opts.some(o=>o[0]=='Agonizing Blast')?m.cha:0,t:x[3].trim(),rg:q[5],p:s=='Eldritch Blast'?(L>=17?4:L>=11?3:L>=5?2:1)+' beam(s)':'Cantrip',v:'',x:''})}}
  // Tasha's subclass gear and companions
  r.comp=[];for(const z of CS)if(z.X){const hit=r.pb+m.int,dc=8+hit,n=z.L>=9?3:2,A=(n,o)=>r.at.push({n,hit:null,b:0,p:'',v:'',x:'',rg:'melee',...o});
    if(z.model=='Guardian')A('Thunder Gauntlets',{hit,d:'1d8',b:m.int,t:'Thunder',p:'Target is worse at hitting others'});
    if(z.model=='Infiltrator')A('Lightning Launcher',{hit,d:'1d6',b:m.int,t:'Lightning',rg:'90/300',p:'Extra 1d6 once per turn'});
    if(z.own=='Artillerist'){A('Cannon: Force Ballista',{hit,d:n+'d8',t:'Force',rg:'120 feet',p:'Pushes 5 ft.'});A('Cannon: Flamethrower',{dc:'DEX '+dc,d:n+'d8',t:'Fire',rg:'15-foot cone',p:'Half on a save'});
      r.comp.push(['Eldritch Cannon',[['Armour class','18'],['Hit points',5*z.L],['Moves','15 ft., if it has legs'],['Lasts','1 hour'],['Immune','Poison, psychic'],['Protector','Allies within 10 ft. gain 1d8'+sg(Math.max(1,m.int))+' temporary HP'],...(z.L>=9?[['Detonate','DEX '+dc+', 3d8 force within 20 ft., half on a save']]:[])]])}
    if(z.own=='Battle Smith'){A('Defender: Rend',{hit,d:'1d8',b:r.pb,t:'Force',p:'Needs your bonus action'});
      r.comp.push(['Steel Defender',[['Armour class',z.L>=15?17:15],['Hit points',2+m.int+5*z.L],['Saves','Dex '+sg(1+r.pb)+', Con '+sg(2+r.pb)],['Skills','Athletics '+sg(2+r.pb)+', Perception '+sg(2*r.pb)],['Passive Perception',10+2*r.pb],['Darkvision','60 ft.'],['Immune','Poison; charmed, exhaustion, poisoned'],['Repair, 3 a day','2d8+'+r.pb+' to itself or a device within 5 ft.'],['Reaction','Hamper an attack on someone else within 5 ft.'+(z.L>=15?' and deal 1d4'+sg(m.int)+' force':'')]]])}
    for(const l in z.X.xs||{})if(z.L>=l)r.opts.push(['Also prepared: '+z.X.xs[l],'Not in the free rules; look these up in your book.'])}
  // class resources
  const R=r.res=[],res=(n,v)=>{const e=R.find(x=>x[0]==n);if(v)e?e[1]=Math.max(e[1],v):R.push([n,v])};
  for(const{k,L,at}of CS){
  if(k=='barbarian'){res('Rages',at('rage_count'));R.push(['Rage damage','+'+at('rage_damage_bonus')])}
  if(k=='bard'){res('Inspiration',Math.max(1,m.cha));R.push(['Inspiration die','d'+at('bardic_inspiration_die')])}
  res('Channel Divinity',at('channel_divinity_charges'));res('Wild Shape',at('wild_shape_uses'));res('Second Wind',at('second_wind_uses'));
  if(k=='fighter'){res('Action Surge',L>=17?2:L>=2?1:0);res('Indomitable',L>=17?3:L>=13?2:L>=9?1:0)}
  res('Focus points',at('focus_points'));if(k=='monk')R.push(['Martial arts die','d'+at('martial_arts_die')]);if(k=='paladin')R.push(['Lay On Hands pool',String(5*L)]);res('Free Hunter’s Mark',at('favored_enemies'));
  if(k=='rogue')R.push(['Sneak Attack',at('sneak_attack')+'d6']);res('Sorcery points',at('sorcery_points'));if(k=='sorcerer')res('Innate Sorcery',2);
  if(k=='artificer14'){const im=Math.max(1,m.int),z=CS.find(z=>z.k==k);R.push(['Tinkered objects at once',String(im)]);if(L>=2)R.push(['Infused items at once',at('infused')+(z.own=='Armorer'&&L>=9?' + 2 on your armour':'')]);if(L>=7)res('Flash of Genius',im);
    if(z.X){if(z.own=='Alchemist'){res('Free elixirs',L>=15?3:L>=6?2:1);if(L>=9)res('Free Lesser Restoration',im)}if(z.own=='Artillerist')res('Free cannon',1);if(z.own=='Battle Smith'){res('Defender repairs',3);if(L>=9)res('Arcane Jolt',im)}if(z.model=='Guardian')res('Defensive Field',r.pb)}}
  if(k=='artificer'){res('Items you can have made',at('made')&&String(at('made')));res('Flash of Genius',L>=7?Math.max(1,m.int):0)}
  }
  // features
  r.fe=CS.flatMap(({k,L,C,sub,own,X})=>{const cn=CS[1]?C.n:'',f=[...SRD.feat[k].map(f=>[f[0],f[1],f[2],'',cn]),...(sub?SRD.subfeat[k].map(f=>[...f,C.sub,cn]):[])].filter(f=>f[0]<=L);if(X)f.push(...X.fe.filter(x=>x[0]<=L).map(x=>[...x,own,cn]));else if(own)f.push([3,own,'Add this subclass’s features from your book under Story.',own,cn]);return f.sort((a,b)=>a[0]-b[0])});
  // Wild Shape: the beast's block, with your mind, hit points and proficiencies kept
  r.forms=(r.ws||[]).map(n=>{const b=BEAST[n],F={n,b,ab:{},m:{},sv:{},sk:{},ps:new Set(ps),pk:new Set(skills.keys())};
    AB.forEach((a,i)=>{F.ab[a]=i<3?b.ab[i]:ab[a];F.m[a]=i<3?mod(b.ab[i]):m[a]});
    for(const a of AB){const has=a in b.sv;if(has)F.ps.add(a);F.sv[a]=Math.max(F.m[a]+(F.ps.has(a)?r.pb:0)+aura,has?b.sv[a]:-99)}
    for(const s of SK){const a=SKA[s],has=s in b.sk;let x=r.sk[s]-m[a];if(has&&!skills.has(s)){x+=r.pb-jack;F.pk.add(s)}F.sk[s]=Math.max(F.m[a]+x,has?b.sk[s]:-99)}
    F.ac=Math.max(b.ac,lv_('barbarian')?10+F.m.dex+F.m.con:0,lv_('monk')?10+F.m.dex+F.m.wis:0);F.spd=b.sp.walk;F.init=F.m.dex+(alert?r.pb:0);F.pp=10+F.sk.Perception;F.at=b.at.map(a=>({p:'',v:'',...a}));return F});
  r.form=r.forms.find(f=>f.n==c.form)||null;if(!r.form)c.form='';r.wsTmp=lv_('druid');r.wsHrs=Math.floor(lv_('druid')/2);
  // multiclass requirements
  if(CS[1]&&AB.every(a=>c.base[a]))for(const z of CS)for(const q of MC[z.k][4])if(!q.split('|').some(a=>ab[a]>=13))r.warn.push('Multiclassing with '+z.C.n+' needs '+q.split('|').map(a=>ABN[a]).join(' or ')+' 13.');
  // what is left to do
  const td=r.todo={class:[],origin:[],abilities:[],skills:[],spells:[],gear:[],story:[]};
  for(const z of CS)if(z.L>=3&&!z.name)td.class.push('Choose a '+z.C.n+' subclass');
  if(!c.bg)td.origin.push('Choose a background');if(!c.sp)td.origin.push('Choose a species');if(S&&S.l&&!c.lin)td.origin.push('Choose a '+S.ln.toLowerCase());
  if(AB.some(a=>!c.base[a]))td.abilities.push('Assign all six scores');else if(c.met=='buy'&&spent(c)>27)td.abilities.push('Point buy is over 27');
  if(bab.length==3&&c.bm!='111'&&!(c.b2&&c.b1))td.abilities.push('Place your background bonuses');
  for(const x of lv){const v=c.adv[x];if(!v.f||v.f=='Ability Score Improvement'&&!(v.a&&v.b)||FT[v.f][2]&&!v.a)td.abilities.push('Finish '+r.advn(x).replace(/^L/,'l')+' improvement')}
  for(const g of groups)if(g.v.length<g.n)td[g.step].push(g.label+': '+(g.n-g.v.length)+' left');
  if(!c.name)td.story.push('Name your character');
  r.left=Object.values(td).reduce((a,x)=>a+x.length,0);return r}
const spent=c=>AB.reduce((a,x)=>a+(COST[c.base[x]]??0),0);
const rnd=a=>a[Math.floor(Math.random()*a.length)];
const NA=['Bram','Cael','Dessa','Eira','Fenn','Gorra','Hale','Isolde','Jorun','Kesh','Liora','Mave','Nerys','Orin','Perrin','Quill','Rook','Sable','Tamsin','Ulric','Vesper','Wren','Yara','Zeph'],NB=['Ashdown','Briarwick','Coldwater','Dunmarrow','Emberly','Fallowmere','Greywether','Hollin','Ironbark','Kestrelle','Larkspur','Mossgate','Nightingale','Oakhurst','Pellam','Ravenscar','Stormcrow','Thornfield','Underhill','Wyndham'];
const randName=()=>rnd(NA)+' '+rnd(NB);
const BEST={artificer14:'Sage',artificer:'Sage',fighter:'Soldier',barbarian:'Soldier',paladin:'Soldier',ranger:'Criminal',rogue:'Criminal',monk:'Criminal',cleric:'Acolyte',druid:'Sage',wizard:'Sage',bard:'Acolyte',sorcerer:'Acolyte',warlock:'Acolyte'};
const FAV=['Wolf','Riding Horse','Spider','Rat','Black Bear','Ape','Panther','Dire Wolf','Brown Bear','Giant Spider','Fire Bolt','Eldritch Blast','Sacred Flame','Vicious Mockery','Guidance','Mage Hand','Light','Minor Illusion','Shield','Mage Armor','Magic Missile','Healing Word','Cure Wounds','Guiding Bolt','Hex','Faerie Fire','Bless','Sleep','Misty Step','Invisibility','Hold Person','Web','Fireball','Counterspell','Haste','Fly','Dispel Magic','Spirit Guardians','Banishment','Polymorph','Greater Invisibility','Wall of Force','Hold Monster','Agonizing Blast','Repelling Blast','Pact of the Tome','Perception','Stealth','Persuasion','Defense','Insight','Athletics'];
// Fill every unfinished choice with something sensible, keeping what is already picked.
function fillRest(c){
  if(!c.bg)c.bg=BEST[c.cls];if(!c.sp)c.sp=rnd(Object.keys(SPE));if(SPE[c.sp]?.l&&!c.lin)c.lin=rnd(Object.keys(SPE[c.sp].l));if(!c.name)c.name=randName();
  for(const[k,l,o]of[[c.cls,c.lvl,'own'],[c.c2,c.l2,'own2']])if(k&&l>=3&&CL[k].subs&&!c[o])c[o]=rnd(CL[k].subs);
  const pri=CL[c.cls].pri.split(',');
  if(AB.some(a=>!c.base[a])){if(c.met=='std'||c.met=='roll'&&c.pool){const pool=(c.met=='std'?STD:c.pool).slice();for(const a of AB)if(c.base[a]){const i=pool.indexOf(c.base[a]);if(i>=0)pool.splice(i,1)}pool.sort((a,b)=>b-a);for(const a of pri)if(!c.base[a])c.base[a]=pool.shift()}else if(c.met!='buy'){c.met='std';pri.forEach((a,i)=>c.base[a]=STD[i])}}
  for(let i=0;i<30;i++){const r=derive(c);
    if(r.bab.length==3&&c.bm!='111'){const o=pri.filter(a=>r.bab.includes(a));if(!c.b2)c.b2=o.find(a=>a!=c.b1);if(!c.b1)c.b1=o.find(a=>a!=c.b2)}
    for(const x of r.adv){const v=c.adv[x];if(!v.f)v.f=r.epic(x)?'Boon of Fate':'Ability Score Improvement';const f=FT[v.f],s=derive(c).ab,cap=r.epic(x)?30:20,o=(f[2]||pri).slice().sort((a,b)=>pri.indexOf(a)-pri.indexOf(b)),p=o.find(a=>s[a]<cap)||o[0];if(!v.a)v.a=p;if(v.f=='Ability Score Improvement'&&!v.b){const s2=derive(c).ab;v.b=o.find(a=>s2[a]<cap)||o[1]}}
    const g=derive(c).groups.find(g=>g.v.length<g.n);if(!g){if(!derive(c).left)break;continue}
    const free=g.opts.filter(o=>!o.no&&!g.v.includes(o.v)),sc=o=>(FAV.includes(o.v)?50:0)+(o.s?o.s[1]*4:0)+(o.b?o.b.cr*30:0)+(g.id=='la'?derive(c).m[o.v]*60:0)+(/Rare/.test(o.note)&&g.id=='lg'?-90:0)+(/^wm/.test(g.id)&&derive(c).inv.some(i=>i.n==o.v)?80:0)+Math.random()*20;
    c.p[g.id]=[...g.v,...free.map(o=>[sc(o),o.v]).sort((a,b)=>b[0]-a[0]).slice(0,g.n-g.v.length).map(x=>x[1])]}
  return c}
if(typeof module!='undefined')module.exports={MC,derive,fillRest,blank,CL,SPE,BG,SPELL,GEAR,BEAST,pkg};
