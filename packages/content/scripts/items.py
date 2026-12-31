"""Build src/data/magic-items.json: every magic item of the SRD 5.2.1 with its effects.

python3 items.py <5e-bits/5e-database checkout> <folder with open5e srd-2024 MagicItem.json>

The list, rarity and attunement come from 5e-bits. Its tables are scrambled, so texts come from open5e where it has the item. The effects in FX were written by hand from each text; charges and the
spells an item casts are read from it. An item whose text mentions a number that FX doesn't cover stops the build.
"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
A = json.load(open(sys.argv[1] + '/src/2024/en/5e-SRD-Magic-Items.json'))
B = {}
for x in json.load(open(sys.argv[2] + '/MagicItem.json')):
    f = x['fields']; B.setdefault(f['name'], f); B.setdefault(re.sub(r' \([^)]*\)$', '', f['name']), f)
C = json.load(open(HERE + '/../src/data/characters.json'))
SPELLS = sorted((s[0] for s in C['spells']), key=len, reverse=True)
GEAR = {g['n']: g for g in C['gear']}
ARMOR = [n for n, g in GEAR.items() if g.get('a') and g['a'] != 'shield']
WEAPON = [n for n, g in GEAR.items() if g.get('c') == 'Weapon']
MELEE = [n for n in WEAPON if not GEAR[n].get('r')]
TYPES = 'Acid Cold Fire Force Lightning Necrotic Poison Psychic Radiant Thunder'.split()

# Short form of an effect list: "ac+1; saves+1; res Fire; adv saves against spells; note text"
FX = {
 'Amulet of Health': 'con=19', 'Gauntlets of Ogre Power': 'str=19', 'Headband of Intellect': 'int=19',
 'Animated Shield': 'note Bonus action: it floats beside you for 1 minute and leaves your hands free.',
 'Adamantine Armor': 'note Any critical hit against you becomes a normal hit.',
 'Mithral Armor': 'note No Strength requirement and no disadvantage on Stealth.',
 'Armor of Invulnerability': 'res Bludgeoning; res Piercing; res Slashing; note Magic action, once until dawn: immune to those three for 10 minutes.',
 'Armor of Vulnerability': 'note Resistance to one of bludgeoning, piercing or slashing, and (cursed) vulnerability to the other two.',
 'Arrow-Catching Shield': 'note +2 AC against ranged attack rolls.',
 'Belt of Dwarvenkind': 'con+2<20; adv Persuasion with dwarves and duergar; note If you are not a dwarf or duergar: darkvision 60 ft., resistance to poison and advantage on saves against being poisoned.',
 'Berserker Axe': 'hit+1; hp+level; note Cursed: disadvantage with other weapons, and a DC 15 Wisdom save or go berserk when hurt.',
 'Boots of Elvenkind': 'adv Stealth', 'Cloak of Elvenkind': 'adv Stealth; note Perception checks to see you have disadvantage.',
 'Boots of Speed': 'note Bonus action: double your speed, up to 10 minutes per long rest.',
 'Boots of Striding and Springing': 'speed>30; note Once per turn, jump up to 30 ft. for 10 ft. of movement.',
 'Boots of the Winterlands': 'res Cold; note Ignore difficult terrain made of ice or snow.',
 'Bracers of Archery': 'damage+2@Longbow,Shortbow; note You are proficient with longbows and shortbows.',
 'Bracers of Defense': 'ac+2 when unarmored-no-shield',
 'Brooch of Shielding': 'res Force; note No damage from Magic Missile.',
 'Broom of Flying': 'note You ride it: fly speed 50 ft. (30 ft. over 200 lb.).', 'Carpet of Flying': 'note You ride it; the fly speed depends on its size.',
 'Candle of Invocation': 'note Advantage on all d20 rolls in its light.', 'Cloak of Arachnida': 'res Poison; climb walk; note You cannot be caught in webs.',
 'Cloak of Displacement': 'note Attacks against you have disadvantage until you take damage; it returns at the start of your next turn.',
 'Cloak of Protection': 'ac+1; saves+1', 'Ring of Protection': 'ac+1; saves+1',
 'Cloak of the Bat': 'adv Stealth; note In dim light or darkness you can fly 40 ft. while gripping the cloak.', 'Cloak of the Manta Ray': 'swim 60; note You can breathe underwater.',
 'Dagger of Venom': 'hit+1; note Once until dawn: coat it with poison for 1 minute; DC 15 Constitution save or 2d10 poison and poisoned.',
 'Dancing Sword': 'note Bonus action: it fights on its own for up to 4 attacks.',
 'Defender': 'hit+3; note You can move some or all of the bonus to your AC each turn.',
 'Demon Armor': 'ac+1; hit+1@Unarmed strike; note Unarmed strikes deal 1d8 slashing. Cursed: disadvantage against demons.',
 'Dragon Scale Mail': 'ac+1; adv saves against dragon breath', 'Dragon Slayer': 'hit+1; dmg 3d6 weapon if the target is a dragon',
 'Dwarven Plate': 'ac+2; note Reaction: move 10 ft. less when pushed along the ground.', 'Dwarven Thrower': 'hit+3; dmg 1d8 Force when thrown (2d8 against giants); note Thrown range 20/60 ft., and it flies back.',
 'Elven Chain': 'ac+1; note You count as trained with it.', 'Eyes of Minute Seeing': 'adv Investigation within 1 foot; note Darkvision within 1 foot.', 'Eyes of the Eagle': 'adv Perception that relies on sight',
 'Flame Tongue': 'dmg 2d6 Fire while it is ablaze (bonus action)', 'Frost Brand': 'dmg 1d6 Cold; res Fire',
 'Giant Slayer': 'hit+1; dmg 2d6 weapon if the target is a giant', 'Glamoured Studded Leather': 'ac+1; note Bonus action: change how it looks.',
 'Gloves of Swimming and Climbing': 'climb walk; swim walk; note +5 to Athletics checks to climb or swim.', 'Goggles of Night': 'dv 60+60',
 'Hammer of Thunderbolts': 'hit+1; note Stronger still if you also wear a Belt of Giant Strength and Gauntlets of Ogre Power.',
 'Helm of Brilliance': 'note Resistance to fire while it holds a ruby; other gems have their own powers.',
 'Holy Avenger': 'hit+3; dmg 2d10 Radiant if the target is a fiend or undead; adv saves against spells and magical effects',
 'Horseshoes of Speed': 'note For a horse: +30 ft. speed.', 'Luck Blade': 'hit+1; saves+1; note Once until dawn: reroll one failed d20 roll.',
 'Mace of Disruption': 'dmg 2d6 Radiant if the target is a fiend or undead', 'Mace of Smiting': 'hit+1; note +3 instead against constructs; extra damage on a 20.',
 'Mantle of Spell Resistance': 'adv saves against spells', 'Necklace of Adaptation': 'adv saves against being poisoned',
 'Nine Lives Stealer': 'hit+2', 'Oathbow': 'dmg 3d6 Piercing against your sworn enemy', 'Periapt of Health': 'adv saves against being poisoned',
 'Periapt of Proof against Poison': 'imm Poison', 'Potion of Climbing': 'note For 1 hour: climb speed equal to your speed, advantage on Athletics checks to climb.',
 'Potion of Flying': 'note For 1 hour: fly speed equal to your speed, and you can hover.', 'Potion of Resistance': 'note Resistance to one damage type for 1 hour.',
 'Potion of Giant Strength': 'note For 1 hour your Strength becomes 21 to 29, by type of giant.',
 'Ring of Free Action': 'note Difficult terrain costs nothing extra, and magic cannot slow, paralyse or restrain you.', 'Ring of Spell Turning': 'adv saves against spells',
 'Ring of Swimming': 'swim 40', 'Robe of Eyes': 'adv Perception that relies on sight; dv 120; note Truesight 120 ft.', 'Robe of Stars': 'saves+1',
 'Robe of the Archmagi': 'acbase 15; adv saves against spells and magical effects; spdc+2; spatk+2', 'Rod of Alertness': 'adv Perception; adv initiative',
 'Rod of Lordly Might': 'hit+3; note Buttons turn it into other weapons and tools.', 'Scarab of Protection': 'ac+1; adv saves against spells',
 'Scimitar of Speed': 'hit+2; note One extra attack with it as a bonus action.', 'Shield of Missile Attraction': 'note Resistance to damage from ranged weapons. Cursed: they are drawn to you.',
 'Slippers of Spider Climbing': 'climb walk', 'Spellguard Shield': 'adv saves against spells and magical effects; note Spell attacks against you have disadvantage.',
 'Staff of Fire': 'res Fire', 'Staff of Frost': 'res Cold', 'Staff of Power': 'hit+2; ac+2; saves+2; spatk+2', 'Staff of Striking': 'hit+3; note Spend up to 3 charges on a hit: 1d6 force each.',
 'Staff of the Magi': 'hit+2; spatk+2; adv saves against spells', 'Staff of the Woodlands': 'hit+2; spatk+2',
 'Staff of Thunder and Lightning': 'hit+2; note Five powers, each once until dawn.', 'Staff of Withering': 'note 1 charge on a hit: 2d10 necrotic and a DC 15 Constitution save.',
 'Stone of Good Luck (Luckstone)': 'checks+1; saves+1', 'Sun Blade': 'hit+2; weapon Radiant finesse; dmg 1d8 Radiant if the target is undead',
 'Sword of Wounding': 'dmg 2d6 Necrotic', 'Talisman of Pure Good': 'spatk+2', 'Talisman of Ultimate Evil': 'spatk+2', 'Talisman of the Sphere': 'adv Arcana to control a Sphere of Annihilation',
 'Vicious Weapon': 'dmg 2d6 weapon', 'Vorpal Sword': 'hit+3; note Ignores resistance to slashing; a 20 can cut off a head.', 'Weapon of Warning': 'adv initiative',
 'Winged Boots': 'note 1 charge: fly 30 ft. for 1 hour.', 'Wings of Flying': 'note Magic action: fly speed 60 ft. for up to 1 hour.',
 'Ring of Warmth': 'note Damage from cold is reduced by 2d8.', 'Feather Token': '', 'Apparatus of the Crab': '', 'Figurine of Wondrous Power': '', 'Silver Horn of Valhalla': '', 'Brass Horn of Valhalla': '', 'Bronze Horn of Valhalla': '', 'Iron Horn of Valhalla': '', 'Mysterious Deck': '', 'Ring of the Ram': '', 'Trident of Fish Command': '', 'Manual of Bodily Health': 'read con', 'Manual of Gainful Exercise': 'read str', 'Manual of Quickness of Action': 'read dex', 'Tome of Clear Thought': 'read int', 'Tome of Leadership and Influence': 'read cha', 'Tome of Understanding': 'read wis', 'Ring of Mind Shielding': '', 'Ammunition of Slaying': 'note Extra 6d10 force against one kind of creature (DC 17 Constitution save for half).',
}
for n in (1, 2, 3): FX |= {f'Armor +{n}': f'ac+{n}', f'Shield +{n}': f'ac+{n}', f'Weapon +{n}': f'hit+{n}', f'Wand of the War Mage +{n}': f'spatk+{n}', f'Ammunition, +{n}': f'note +{n} to attack and damage rolls with this ammunition.'}
# Entries that are really several items: name: (rarity, effects).
IO = {'Absorption': ('Very Rare', ''), 'Agility': ('Very Rare', 'dex+2<20'), 'Awareness': ('Rare', 'adv initiative; adv Perception'), 'Fortitude': ('Very Rare', 'con+2<20'), 'Greater Absorption': ('Legendary', ''),
      'Insight': ('Very Rare', 'wis+2<20'), 'Intellect': ('Very Rare', 'int+2<20'), 'Leadership': ('Very Rare', 'cha+2<20'), 'Mastery': ('Legendary', 'pb+1'), 'Protection': ('Rare', 'ac+1'),
      'Regeneration': ('Legendary', 'note Regain 15 HP at the end of each hour if you have at least 1 HP.'), 'Reserve': ('Rare', ''), 'Strength': ('Very Rare', 'str+2<20'), 'Sustenance': ('Rare', '')}
SPLIT = {
 'Ioun Stone': {f'Ioun Stone ({k})': v for k, v in IO.items()},
 'Belt of Giant Strength': {f'Belt of Giant Strength ({k})': (r, f'str={v}') for k, v, r in (('hill', 21, 'Rare'), ('frost', 23, 'Very Rare'), ('stone', 23, 'Very Rare'), ('fire', 25, 'Very Rare'), ('cloud', 27, 'Legendary'), ('storm', 29, 'Legendary'))},
 'Armor of Resistance': {f'Armor of Resistance ({t})': (None, f'res {t}') for t in TYPES}, 'Ring of Resistance': {f'Ring of Resistance ({t})': (None, f'res {t}') for t in TYPES},
 'Dragon Scale Mail': {f'Dragon Scale Mail ({d})': (None, FX['Dragon Scale Mail'] + f'; res {t}') for d, t in dict(Black='Acid', Blue='Lightning', Brass='Fire', Bronze='Lightning', Copper='Acid', Gold='Fire', Green='Poison', Red='Fire', Silver='Cold', White='Cold').items()},
 'Ring of Elemental Command': {f'Ring of Elemental Command ({k})': (None, 'adv attacks against elementals; ' + v) for k, v in {'air': 'res Lightning; fly walk', 'earth': 'res Acid', 'fire': 'imm Fire', 'water': 'swim 60'}.items()},
}
SKIP = {'Ammunition', 'Armor', 'Shield', 'Weapon', 'Wand of the War Mage', 'Horn of Valhalla'}  # their +1, +2 and +3 or metal versions are separate entries
STAFF = {'Rod of Lordly Might': ['Mace']}
# Texts that name a spell the wearer can't cast from the item at will.
# Lists in running text, which the reader below would only half catch.
SP = {
 'Ring of Shooting Stars': 'Dancing Lights|Light|Faerie Fire=1 charge', 'Eyes of Charming': 'Charm Person=1 or more charges',
 'Staff of Charming': 'Charm Person=1 charge|Command=1 charge|Comprehend Languages=1 charge', 'Rod of Alertness': 'Detect Evil and Good|Detect Magic|Detect Poison and Disease|See Invisibility',
 'Helm of Brilliance': 'Daylight=one opal|Fireball=one fire opal|Prismatic Spray=one diamond|Wall of Fire=one ruby', 'Ring of Animal Influence': 'Animal Friendship=1 charge|Fear=1 charge, Beasts only|Speak with Animals=1 charge',
}
NOCAST = {'Wand of Wonder', 'Efreeti Bottle', 'Mysterious Deck', 'Figurine of Wondrous Power', 'Candle of Invocation', 'Robe of Eyes', 'Armor of Vulnerability'}
def effects(t):
    out = []
    for e in filter(None, (x.strip() for x in re.split(r'; (?=(?:read|note|adv|res|imm|dmg|dv|fly|swim|climb|weapon|acbase) |\w+[+=>]\w)', t))):
        if m := re.match(r'(str|dex|con|int|wis|cha)=(\d+)$', e): out.append({'kind': 'scoreAtLeast', 'ability': m[1], 'value': int(m[2])})
        elif m := re.match(r'(str|dex|con|int|wis|cha)\+(\d+)<(\d+)$', e): out.append({'kind': 'scoreBonus', 'ability': m[1], 'value': int(m[2]), 'max': int(m[3])})
        elif m := re.match(r'(ac|saves|checks|hp|pb|hit|damage|spatk|spdc)\+(\d+|level)(?:@(.+?))?(?: when (.+))?$', e):
            for to in {'hit': ['attack', 'damage'], 'spatk': ['spellAttack'], 'spdc': ['spellDc']}.get(m[1], [m[1]]):
                out.append({'kind': 'bonus', 'to': to, 'value': 'level' if m[2] == 'level' else int(m[2])} | ({'weapons': m[3].split(',')} if m[3] else {}) | ({'when': m[4]} if m[4] else {}))
        elif m := re.match(r'(res|imm) (\w+)$', e): out.append({'kind': {'res': 'resist', 'imm': 'immune'}[m[1]], 'damage': m[2]})
        elif m := re.match(r'(fly|swim|climb) (walk|\d+)$', e): out.append({'kind': 'speed', 'mode': m[1], 'feet': 'walk' if m[2] == 'walk' else int(m[2])})
        elif m := re.match(r'speed>(\d+)$', e): out.append({'kind': 'speedAtLeast', 'feet': int(m[1])})
        elif m := re.match(r'dv (\d+)(?:\+(\d+))?$', e): out.append({'kind': 'darkvision', 'feet': int(m[1])} | ({'extend': int(m[2])} if m[2] else {}))
        elif m := re.match(r'adv (.+)$', e): out.append({'kind': 'advantage', 'on': m[1]})
        elif m := re.match(r'dmg (\d+d\d+) (\w+)(?: (.+))?$', e): out.append({'kind': 'extraDamage', 'dice': m[1], 'damage': m[2]} | ({'when': m[3]} if m[3] else {}))
        elif m := re.match(r'acbase (\d+)$', e): out.append({'kind': 'acBase', 'value': int(m[1])})
        elif m := re.match(r'weapon (\w+)( finesse)?$', e): out.append({'kind': 'weapon', 'damage': m[1]} | ({'finesse': True} if m[2] else {}))
        elif m := re.match(r'read (\w+)$', e): out += [{'kind': 'scoreBonus', 'ability': m[1], 'value': 2, 'max': 30}, {'kind': 'text', 'text': 'Switch this on once you have finished reading it (48 hours over 6 days or fewer).'}]
        elif m := re.match(r'note (.+)$', e): out.append({'kind': 'text', 'text': m[1]})
        else: sys.exit('Not understood: ' + e)
    return out
def tidy(d):
    d = d.replace('\u00ad', '').replace('GM', 'DM'); d = re.sub(r'[ \t]+', ' ', d)
    return re.sub(r'(?<=[a-z][.])(?=[A-Z])', ' ', re.sub(r'\s*\n\s*', '\n', d)).strip()
def clean(d):
    d = d.replace('GM', 'DM').replace('\r', ''); d = re.sub(r'\*{1,3}_?|_?\*{1,3}|(?<!\w)_|_(?!\w)', '', d)
    rows = []
    for l in d.split('\n'):
        l = re.sub(r'\s+', ' ', l).strip()
        if re.match(r'^[|:\- ]*-[|:\- ]*$', l): continue
        if l: rows.append(re.sub(r' ?\| ?', ' | ', l.strip('| ')) if l.startswith('|') else l)
    return '\n'.join(rows)
def bases(cat, head, name):
    if cat not in ('Weapon', 'Armor', 'Staff') and name not in STAFF: return []
    if name in STAFF: return STAFF[name]
    if cat == 'Staff': return ['Quarterstaff']
    h = (head or '').replace('Half Plate', 'Half-Plate')
    if 'Shield' in h: return ['Shield']
    if 'Any Melee' in h: return MELEE
    if 'Any' in h and cat == 'Weapon': return WEAPON
    if 'Ammunition' in h: return []
    if 'Any' in h: return [n for n in ARMOR if not ('except Hide' in h and 'Hide' in n) and (GEAR[n]['a'] in h.lower())]
    L = [n for n in WEAPON + ARMOR if re.search(r'\b' + re.escape(n.replace(' Armor', '')) + r'\b', h)]
    return [n for n in L if not any(n != o and n.replace(' Armor', '') in o and o.replace(' Armor', '') in h and len(re.findall(re.escape(n.replace(' Armor', '')), h)) < 2 for o in L)]
out = []; stop = []; seen = set()
CAT = {'Armor': 'Armor', 'Potions': 'Potion', 'Rings': 'Ring', 'Staffs': 'Staff', 'Wands': 'Wand', 'Weapons': 'Weapon', 'Wondrous Items': 'Wondrous'}
PAT = r'\+\d bonus|bonus of \+|You have Resistance|you have Resistance|have Immunity to|score is|(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) (is|increases)|Darkvision|(Fly|Swim|Climb) Speed|extra \d+d|have Advantage on|Speed (increases|becomes)'
for x in A:
    n = x['name']; seen.add(n)
    if n in SKIP: continue
    raw = x['desc'] if isinstance(x['desc'], str) else '\n'.join(x['desc']); text = tidy(raw)
    m = re.match(r'(Wondrous Item|Weapon|Armor|Ring|Rod|Staff|Wand|Potion|Scroll)\b\s*(\([^)]*\))?\s*', text)
    kind = m[1] if m else ''; text = text[m.end():] if m else text
    text = re.sub(r'^(Uncommon|Rare|Very Rare|Legendary) \([^)]*\)\s*', '', text)
    cat = CAT[x['equipment_category']['name']]
    if n in B and n not in ('Ioun Stone', 'Potion of Resistance'): text = clean(B[n]['desc'])
    if kind == 'Rod' or n.startswith('Rod of') or n == 'Immovable Rod': cat = 'Rod'
    if n == 'Spell Scroll': cat = 'Scroll'
    if n.startswith('Ammunition'): cat = 'Ammunition'
    b = bases(cat, m and m[2], n)
    if b == ['Shield']: cat = 'Shield'
    rar = re.sub(r' \(.*', '', x['rarity']['name']); rar = 'Varies' if 'aries' in rar or ',' in x['rarity']['name'] else rar
    auto = []
    if c := re.search(r'(?:has|have) (\d+(?:d\d+)?|three|\d+d\d+ \+ \d+) charges', text):
        q = {'three': '3'}.get(c[1], c[1]); back = re.search(r'regains?\s+((?:\d+d\d+(?: \+ \d+)?|all|\d+)) (?:of its )?(?:expended )?charges? ?(?:daily )?(?:at (?:dawn|dusk))?', text)
        auto.append({'kind': 'charges', 'max': int(q) if q.isdigit() else 1, 'back': (back[1] + ' at dawn') if back else 'never'})
        if not q.isdigit(): auto.append({'kind': 'text', 'text': f'It has {q} charges when found.'})
    tx = text; table = False
    for l in text.split('\n'):
        cells = l.split(' | ')
        if len(cells) < 2: table = False; continue
        if 'Spell' in cells: table = cells.index('Spell'); continue
        if table is False: continue
        s = next((s for s in SPELLS if cells[table].startswith(s)), None)
        if not s: stop.append(f'{n}: unknown spell in table: {l}'); continue
        cost = re.sub(r'^1$', '1 charge', re.sub(r'^([02-9])$', r'\1 charges', cells[-1])) if table == 0 else 'one bead'
        extra = cells[table][len(s):].strip(' ()'); auto.append({'kind': 'spell', 'spell': s, 'cost': cost + (', ' + extra if extra else '')})
        tx = tx.replace(l, '')
    for s in SPELLS:
        k = re.escape(s).replace("'", "['’]")
        z = re.search(r'\b' + k + r'(?: \([^)]*version\))? ?\((\d+|1[–-]\d+)(?: charges?| per spell level)?[^)]*\)', tx) if any(a['kind'] == 'charges' for a in auto) else None
        y = z or re.search(r'(?:cast(?:ing)? (?:the )?(?:level \d version of )?(?:the )?|(?:cast [^.|]*?(?:or|and|,) )(?:the )?)' + k + r'\b', tx) if n not in NOCAST and n not in SP else None
        if y:
            tx = tx.replace(y[0], ' ')
            cost = (z[1] + (' charge' if z[1] == '1' else ' charges')) if z else ('1 or more charges' if re.search(r'expend (?:no more than|1 to|up to)[^.]*?(?:cast )?(?:the )?' + k, text) else '1 charge' if re.search(r'expend (?:1|one)(?: of its)? charges?[^.]*?' + k, text) else '')
            auto.append({'kind': 'spell', 'spell': s} | ({'cost': cost} if cost else {}))
    for q in filter(None, SP.get(n, '').split('|')):
        q, _, cost = q.partition('='); assert q in SPELLS and q in text, (n, q); auto.append({'kind': 'spell', 'spell': q} | ({'cost': cost} if cost else {}))
    if n in SPLIT: rows = [(k, r or rar, f) for k, (r, f) in SPLIT[n].items()]
    else: rows = [(n, rar, FX.get(n, ''))]
    if n not in FX and n not in SPLIT and (q := re.search(PAT, text)) : stop.append(f'{n}: …{text[max(0, q.start() - 60):q.end() + 80]!r}')
    for name, r, f in rows:
        t = text; a2 = auto
        if n == 'Ioun Stone':
            q = re.search(re.escape(name[12:-1]) + r' \([^)]*\)\. (.*?)(?= (?:' + '|'.join(IO) + r') \([^)]*\)\. |$)', re.sub(r'\s+', ' ', text)); t = q[1]; a2 = []
        if n == 'Ring of Elemental Command':
            own = {'air': 'Chain Lightning|Feather Fall|Gust of Wind|Wind Wall', 'earth': 'Earthquake|Stone Shape|Stoneskin|Wall of Stone', 'fire': 'Burning Hands|Fireball|Fire Storm|Wall of Fire', 'water': 'Create or Destroy Water|Ice Storm|Tsunami|Wall of Ice|Water Walk'}[name[27:-1]].split('|')
            a2 = [e for e in auto if e['kind'] != 'spell' or e['spell'] in own]
        e = effects(f) + a2
        out.append({'id': 'srd-' + re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-'), 'v': 1, 'source': 'srd', 'name': name, 'type': cat, 'rarity': r, 'attunement': x['attunement'], 'bases': b, 'text': t, 'effects': e})
un = set(FX) - seen
if un: sys.exit(f'FX names that do not exist: {un}')
assert len({o['id'] for o in out}) == len(out)
if stop: print(len(stop), 'texts with numbers but no FX entry:\n' + '\n'.join(stop)); 
open(HERE + '/../src/data/magic-items.json', 'w').write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False) for o in out) + '\n]\n')
print(len(out), 'items,', sum(any(e['kind'] != 'text' for e in o['effects']) for o in out), 'with effects the sheet can use')
if '-v' in sys.argv:
    for o in out:
        z = [e for e in o['effects'] if e['kind'] in ('charges', 'spell')]
        if z: print(o['name'], '|', '; '.join(f"{e['max']} back {e['back']}" if e['kind'] == 'charges' else e['spell'] + (f" [{e['cost']}]" if 'cost' in e else '') for e in z))
    for o in out:
        if o['type'] in ('Weapon', 'Armor', 'Shield', 'Staff') or o['bases']: print(o['name'], '|', o['type'], '|', len(o['bases']), ', '.join(o['bases'][:9]))
if stop: sys.exit(1)
