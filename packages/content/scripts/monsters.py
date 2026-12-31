"""Build src/data/monsters.json from two copies of the SRD 5.2.1.

python3 monsters.py <5e-bits/5e-database checkout> <folder with open5e srd-2024 Creature.json, CreatureAction.json and CreatureTrait.json>

Stat blocks come from 5e-bits; initiative, saves and languages come from open5e. Where both have a number they are
compared, and a value that is wrong by its own arithmetic (hit points against hit dice, for example) loses.
"""
import json, re, sys, collections
A = json.load(open(sys.argv[1] + '/src/2024/en/5e-SRD-Monsters.json'))
key = lambda n: re.sub(r'\W', '', n.lower())
B = {key(x['fields']['name']): x['fields'] | {'pk': x['pk']} for x in json.load(open(sys.argv[2] + '/Creature.json'))}
BA = collections.defaultdict(list)
for x in json.load(open(sys.argv[2] + '/CreatureAction.json')): BA[x['fields']['parent']].append(x['fields'])
BT = collections.defaultdict(list)
for x in json.load(open(sys.argv[2] + '/CreatureTrait.json')): BT[x['fields']['parent']].append(x['fields'])
AB = [('str', 'strength'), ('dex', 'dexterity'), ('con', 'constitution'), ('int', 'intelligence'), ('wis', 'wisdom'), ('cha', 'charisma')]
report = []
def tidy(s):
    s = s.replace('\u00ad', '').replace('\u2011', '-').replace('\u2212', '−')
    s = re.sub(r'(?<=[a-z])- (?=[a-z])(?!and |or |to )', '', re.sub(r'[ \t]*\n[ \t]*', '\n', s)).replace('GM', 'DM')
    return re.sub(r'(?<=[.!])(?=(?:Failure|Success|Hit|Trigger|Response)\b)', ' ', re.sub(r'[ \t]+', ' ', s)).strip()
def avg(d):
    m = re.match(r'(\d+)d(\d+)\s*(?:([+\-−])\s*(\d+))?$', d.strip())
    if not m: return None
    v = int(m[1]) * (int(m[2]) + 1) / 2
    return int(v + (int(m[4]) * (1 if m[3] == '+' else -1) if m[3] else 0))
NUM = {'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7}
TYPES = 'Acid|Bludgeoning|Cold|Fire|Force|Lightning|Necrotic|Piercing|Poison|Psychic|Radiant|Slashing|Thunder'
def options(t): return [y.strip() for y in re.split(r',? (?:or|and) |, ', t) if y.strip()]
# The other copy gives this one to the wrong monster.
WRONG = {('Black Pudding', 'Parry')}
def action(x, who):
    t = tidy(x.get('desc') or ''); n = x['name']; o = {'name': n, 'text': t, 'damage': []}
    m = re.search(r'\((?:Recharge (\d)(?:[–-]6)?|(\d)/Day[^)]*)\)', n)
    u = x.get('usage') or {}
    if m and m[1] or u.get('type') == 'recharge on roll': o['recharge'] = int(m[1]) if m and m[1] else u.get('min_value')
    elif m and m[2] or u.get('type') == 'per day': o['perDay'] = int(m[2]) if m and m[2] else u.get('times')
    m = re.search(r'(Melee or Ranged|Melee|Ranged) Attack Roll:?\s*([+−-]?\d+)', t)
    if m:
        a = o['attack'] = {'kind': {'Melee': 'melee', 'Ranged': 'ranged'}.get(m[1], 'either'), 'bonus': int(m[2].replace('−', '-'))}
        q = re.search(r'reach (\d+)', t); g = re.search(r'range (\d+)(?:/\d+)?', t)
        if q: a['reach'] = int(q[1])
        if g: a['range'] = int(g[1])
    m = re.search(r'(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) Saving Throw:?\s*DC (\d+)', t)
    if m: o['save'] = {'ability': m[1][:3].lower(), 'dc': int(m[2]), 'half': bool(re.search(r'Success: Half', t))}
    # Damage of the hit or failed save itself: the first sentence after "Hit:" or "Failure:".
    m = re.search(r'(?:Hit|Failure|First Failure):\s*(.*?)(?:\.(?=\s|$)|$)', t, re.S)
    if m:
        for q in re.finditer(r'(\d+)(?: \((\d+d\d+(?:\s*[+\-−]\s*\d+)?)\))? (' + TYPES + r') damage(, or)?( if [^,.—]*)?', m[1]):
            d = re.sub(r'\s', '', q[2] or q[1]).replace('−', '-')
            if q[2] and avg(q[2]) != int(q[1]): report.append(f'{who}, {n}: {q[1]} is not the average of {q[2]}')
            o['damage'].append({'dice': d, 'type': q[3]} | ({'when': q[5].strip()} if q[5] else {}) | ({'instead': True} if q[5] and re.search(r'\bor $', m[1][:q.start()]) else {}))
            if q[4]: break
    if n.startswith('Multiattack'):
        o['multi'] = [{'actions': options(b), 'count': NUM[a.lower()]} for a, b in re.findall(r'\b(one|two|three|four|five|six|seven) ([A-Z][\w\'’ -]*?) attacks?\b', t)]
        m = re.search(r'makes (\w+) attacks?, using ([^.]*?) in any combination', t)
        if m and m[1] in NUM: o['multi'] = [{'actions': options(m[2]), 'count': NUM[m[1]]}]
    return {k: v for k, v in o.items() if v not in (None,)}
SENSE = {'blindsight': 'Blindsight', 'darkvision': 'Darkvision', 'tremorsense': 'Tremorsense', 'truesight': 'Truesight'}
out = []; only = []
# The first copy gives the mule an octopus's traits and actions.
MULE = {'Tentacles', 'Ink Cloud', 'Compression', 'Water Breathing'}
for x in A:
    if x['name'] == 'Mule':
        for k in ('actions', 'bonus_actions', 'reactions', 'special_abilities'): x[k] = [y for y in x.get(k) or [] if y['name'].split(' (')[0] not in MULE]
    n = x['name']; b = B.pop(key(n), None)
    if not b: only.append(n)
    sc = {k: x[l] for k, l in AB}; mod = {k: (v - 10) // 2 for k, v in sc.items()}; pb = x['proficiency_bonus']
    con = mod['con'] * int(x['hit_dice'].split('d')[0]); hd = x['hit_dice'] + (f'{con:+d}' if con else '')
    hp, ac = x['hit_points'], x['armor_class'][0]['value']
    if avg(hd) != hp: report.append(f'{n}: {hp} HP is not the average of {hd}' + (f' (other copy: {b["hit_points"]}, {b["hit_dice"]})' if b else ''))
    prof = {p['proficiency']['name']: p['value'] for p in x['proficiencies']}
    sv = dict(mod); sk = {}
    for k, v in prof.items():
        if k.startswith('Saving Throw'): sv[k.split(': ')[1].lower()] = v
        elif k.startswith('Skill'): sk[k.split(': ')[1]] = v
    init = b['initiative_bonus'] if b and b['initiative_bonus'] is not None else mod['dex']
    if b:
        for k, l in AB:
            if b['ability_score_' + l] != sc[k]: report.append(f'{n}: {k} {sc[k]} or {b["ability_score_" + l]}')
            v = b['saving_throw_' + l]
            if v is not None and v != sv[k]:
                report.append(f'{n}: {k} save {sv[k]} or {v} (modifier {mod[k]}, proficiency {pb})')
                if sv[k] not in (mod[k], mod[k] + pb) or (v == mod[k] + pb and sv[k] == mod[k]): sv[k] = v
        if b['armor_class'] != ac: report.append(f'{n}: AC {ac} or {b["armor_class"]}')
        if b['hit_points'] != hp:
            report.append(f'{n}: HP {hp} or {b["hit_points"]}')
            if avg(hd) == b['hit_points']: hp = b['hit_points']
        if float(b['challenge_rating']) != float(x['challenge_rating']): report.append(f'{n}: CR {x["challenge_rating"]} or {b["challenge_rating"]}')
        if init - mod['dex'] not in (0, pb, 2 * pb): report.append(f'{n}: initiative {init} (Dex {mod["dex"]}, proficiency {pb})')
    sp = {k: int(re.match(r'\d+', str(v))[0]) for k, v in x['speed'].items() if k != 'hover' and re.match(r'\d+', str(v))}
    nm = lambda l: [y if isinstance(y, str) else y.get('name', '') for y in l or []]
    se = x['senses']
    o = {'id': 'srd-' + x['index'], 'v': 1, 'source': 'srd', 'name': n, 'size': x['size'], 'type': x['type'], 'alignment': x['alignment'], 'ac': ac, 'hp': hp, 'hitDice': hd, 'speed': sp}
    if x['speed'].get('hover'): o['hover'] = True
    o |= {'scores': sc, 'saves': sv, 'skills': sk, 'initiative': init, 'resist': nm(x['damage_resistances']), 'immune': nm(x['damage_immunities']), 'vulnerable': nm(x['damage_vulnerabilities']), 'conditionImmune': nm(x['condition_immunities']),
          'senses': ', '.join(f'{SENSE[k]} {v}' for k, v in se.items() if k in SENSE), 'passivePerception': se['passive_perception'], 'languages': x['languages'], 'cr': x['challenge_rating'], 'xp': x['xp'], 'pb': pb,
          'gear': x.get('gear') or ''}
    for k, l in (('traits', 'special_abilities'), ('actions', 'actions'), ('bonusActions', 'bonus_actions'), ('reactions', 'reactions'), ('legendary', 'legendary_actions')):
        o[k] = [action(y, n) for y in x.get(l) or []]
    if b:
        for y in BT[b['pk']]:
            t = next((z for z in o['traits'] if z['name'].split(' (')[0] == y['name'].split(' (')[0]), None)
            if t: t['name'] = y['name']  # keeps "(3/Day, or 4/Day in Lair)"
            else: o['traits'].append(action(y, n)); report.append(f'{n}: trait {y["name"]} added from the other copy')
            if t and (m := re.search(r'\((\d)/Day', y['name'])): t['perDay'] = int(m[1])
        have = {re.sub(r'\W|\(.*', '', y['name'].lower()) for k in ('actions', 'bonusActions', 'reactions', 'legendary') for y in o[k]}
        for y in BA[b['pk']]:
            if re.sub(r'\W|\(.*', '', y['name'].lower()) in have or (n, y['name']) in WRONG: continue
            o[{'ACTION': 'actions', 'BONUS_ACTION': 'bonusActions', 'REACTION': 'reactions', 'LEGENDARY_ACTION': 'legendary'}[y['action_type']]].append(action(y, n))
            report.append(f'{n}: {y["name"]} ({y["action_type"].lower()}) added from the other copy')
    out.append(o)
# As many bites as heads, and it has five.
next(a for o in out if o['name'] == 'Hydra' for a in o['actions'] if a['name'] == 'Multiattack')['multi'] = [{'actions': ['Bite'], 'count': 5}]
out.sort(key=lambda o: o['name'])
import os
open(os.path.dirname(os.path.abspath(__file__)) + '/../src/data/monsters.json', 'w').write('[\n' + ',\n'.join(json.dumps(o, ensure_ascii=False) for o in out) + '\n]\n')
print(len(out), 'monsters;', len(report), 'things to check'); print('\n'.join(report))
print('only in the first copy:', only); print('only in the second copy:', list(B))
