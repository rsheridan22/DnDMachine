"""Builds data.js: mechanical facts from the SRD 5.2.1 dataset plus our own short notes.
usage: python3 build.py <path to 5e-database checkout>"""
import json,sys,re,os
H=os.path.dirname(os.path.abspath(__file__))
D=sys.argv[1]+'/src/2024/en/5e-SRD-'
L=lambda n:json.load(open(D+n+'.json'))
sn=dict(l.strip().split('=',1) for l in open(H+'/spell-notes.txt') if '=' in l)
fn={};cur=None
for l in open(H+'/feature-notes.txt'):
    l=l.strip()
    if l.startswith('#'):cur=l[1:];fn[cur]={}
    elif '=' in l:
        a,b=l.split('=',1);fn[cur][a]=b
AB='Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma'
def save(d):
    m=re.search(r'(?:makes?|succeeds? on|must[^.]{0,60}?) an? ('+AB+') saving throw|('+AB+') saving throw or',d)
    return (m.group(1) or m.group(2))[:3].upper() if m else ''
sp=[]
for s in L('Spells'):
    assert s['name'] in sn,s['name']
    dm=s.get('damage') or {};lv=next((v for k,v in dm.items() if k.startswith('damage_at') and v),{})
    dt=(dm.get('damage_type') or {}).get('name','')
    dmg=(str(next(iter(lv.values())))+' '+dt).strip() if lv else ''
    sp.append([s['name'],s['level'],s['school']['name'],[c['index'] for c in s['classes']],s['casting_time'].split(',')[0].split(' (')[0],s['range'].split(' Component:')[0],''.join(s['components']) or re.sub('[^VSM]','',s['range'].partition('Component:')[2]),re.sub('^(Concentration, )?(up to )?','',s['duration'],flags=re.I),int(s['concentration']),int(s['ritual']),dmg,save(s['description']),{'ranged':'Ranged attack','melee':'Melee attack'}.get(s.get('attack_type'),''),sn[s['name']]])
# facts the dataset leaves out, checked against the spell text (index 8 concentration, 10 damage or healing, 11 save)
FX={'Protection from Evil and Good':{7:'10 minutes',8:1},'Faerie Fire':{11:'DEX'},'Contact Other Plane':{11:'INT'}}
for n,d in {'Chromatic Orb':'3d8','Delayed Blast Fireball':'12d6 Fire','Disintegrate':'10d6+40 Force','Finger of Death':'7d8+30 Necrotic','Flame Blade':'3d6 Fire','Magic Missile':'3 × 1d4+1 Force','Spiritual Weapon':'1d8 Force',"Dragon's Breath":'3d6','Sorcerous Burst':'1d8','Cure Wounds':'2d8 healing','Healing Word':'2d4 healing','Mass Cure Wounds':'5d8 healing','Mass Healing Word':'2d4 healing','Prayer of Healing':'2d8 healing','Regenerate':'4d8+15 healing','False Life':'2d4+4 temporary HP'}.items():FX.setdefault(n,{})[10]=d
for x in sp:
    for i,v in FX.pop(x[0],{}).items():x[i]=v
assert not FX,FX
print('unused spell notes',set(sn)-{s[0] for s in sp})
gear=[]
for e in L('Equipment'):
    c=[x['index'] for x in e['equipment_categories']];q=e.get('cost') or {'quantity':0,'unit':'gp'}
    g={'n':e['name'],'gp':round(q['quantity']*{'cp':.01,'sp':.1,'ep':.5,'gp':1,'pp':10}[q['unit']],2),'w':e.get('weight',0) or 0}
    if 'armor' in c:
        a=e['armor_class'];g.update(c='Armor',a=next((k for k in('light','medium','heavy') if k+'-armor' in c),'shield'),ac=a['base'],st=e.get('str_minimum',0),sd=int(bool(e.get('stealth_disadvantage'))))
    elif 'weapons' in c:
        v=e.get('two_handed_damage');r=e.get('range') or {};t=e.get('throw_range') or {}
        g.update(c='Weapon',m=int('martial-weapons' in c),r=int('ranged-weapons' in c),d=e['damage']['damage_dice'],t=e['damage']['damage_type']['name'],p=[p['name'] for p in e.get('properties',[])],x=(e.get('mastery') or {}).get('name',''))
        if v:g['v']=v['damage_dice']
        z=t if t.get('long') else r
        if z.get('long'):g['rg']=f"{z['normal']}/{z['long']}"
    else:
        g['c']='Tool' if 'tools' in c else 'Pack' if e['name'].endswith(' Pack') else 'Gear'
        for k,n in(('artisans-tools','art'),('musical-instruments','music'),('gaming-sets','game')):
            if k in c:g['k']=n
    gear.append(g)
    if g['n']=='Hide Armor':g['a']='medium'  # dataset tags it light
mg=[]
for m in L('Magic-Items'):
    if m['variants']:continue
    mg.append([m['name'],m['equipment_category']['name'].replace('Staffs','Staff').replace('Rings','Ring').replace('Potions','Potion').replace('Wands','Wand').replace('Weapons','Weapon').replace('Wondrous Items','Wondrous'),re.sub(r' \(\+\d\)$','',m['rarity']['name']) ,int(bool(m['attunement']))])
F={};S={};miss=[]
for f in L('Features'):
    c=f['class']['index'];n=f['name']
    if n.startswith('Circle of the Land Spells'):n='Circle of the Land Spells'
    n=re.sub(r'\s+',' ',n)
    if n.endswith(' Subclass') or n in('Ability Score Improvement','Epic Boon'):continue
    note=fn[c].get(n)
    if not note:miss.append((c,n))
    (S if f.get('subclass') else F).setdefault(c,[]).append([int(f['level']['name'].split()[-1]),n,note or ''])
print('features without notes',miss)
CS={};SL={}
for l in L('Levels'):
    if l.get('subclass'):continue
    c=l['class']['index'];x=dict(l.get('class_specific') or {});s=l.get('spellcasting') or {}
    for k in('cantrips_known','prepared_spells'):
        if k in s:x[k]=s[k]
    if 'sneak_attack' in x:x['sneak_attack']=x['sneak_attack']['dice_count']
    for k,v in x.items():CS.setdefault(c,{}).setdefault(k,[]).append(v)
    if s:SL.setdefault(c,[]).append([s.get(f'spell_slots_level_{i}',0) for i in range(1,10)])
# corrections: the dataset disagrees with the SRD 5.2.1 class tables here
CS['druid']['cantrips_known']=[2]*3+[3]*6+[4]*11
CS['wizard']['prepared_spells']=[4,5,6,7,9,10,11,12,14,15,16,16,17,18,19,21,22,23,24,25]
CS['rogue']['weapon_mastery']=CS['paladin']['weapon_mastery']=CS['ranger']['weapon_mastery']=[2]*20
for c in('bard','cleric','druid','sorcerer'):assert SL[c]==SL['wizard'],c
assert SL['paladin']==SL['ranger']
# Wild Shape forms: beasts of CR 1 or lower, text quoted from the SRD. The dataset's Mule holds the Octopus's rules, so both are set here.
OC=dict(name='Octopus',size='Small',type='beast',armor_class=[{'value':12}],hit_points=3,speed={'walk':'5 ft.','swim':'30 ft.'},strength=4,dexterity=15,constitution=10,intelligence=3,wisdom=10,charisma=4,senses={'darkvision':'30 ft.'},challenge_rating=0,proficiencies=[{'value':2,'proficiency':{'index':'skill-perception'}},{'value':6,'proficiency':{'index':'skill-stealth'}}])
bs=[];RX=r'(Melee|Ranged) Attack Roll: \+(\d+)( \(with [^)]*\))?, (?:reach|range) ([\d/]+) (?:ft|feet)\.? Hit: (\d+)(?: \((\d+d\d+)(?: ([+−–-]) (\d+))?\))? (\w+) damage(.*)$'
for m in L('Monsters')+[OC]:
    if m['type'].lower()!='beast' or m['challenge_rating']>1:continue
    if m['name']=='Mule':
        for k in('special_abilities','actions','reactions'):OC[k]=m[k]
        m={**m,'special_abilities':[{'name':'Beast of Burden','desc':'The mule counts as one size larger for the purpose of determining its carrying capacity.'}],'actions':[{'name':'Hooves','desc':'Melee Attack Roll: +4, reach 5 ft. Hit: 4 (1d4 + 2) Bludgeoning damage.'}],'reactions':[]}
    P={p['proficiency']['index']:p['value'] for p in m['proficiencies']}
    b={'n':m['name'],'cr':m['challenge_rating'],'sz':m['size'],'ac':m['armor_class'][0]['value'],'hp':m['hit_points'],'sp':{k:int(v.split()[0]) for k,v in m['speed'].items()},'ab':[m[a.lower()] for a in AB.split('|')],
       'sv':{k[13:]:v for k,v in P.items() if k.startswith('saving')},'sk':{k[6:].replace('-',' ').title():v for k,v in P.items() if k.startswith('skill')},'se':', '.join(k.capitalize()+' '+v for k,v in m['senses'].items() if k!='passive_perception'),'tr':[],'at':[]}
    for k,l in(('special_abilities',''),('actions','Action'),('bonus_actions','Bonus action'),('reactions','Reaction')):
        for x in m.get(k) or []:
            d=x['desc'];g=re.match(RX,d);u=x.get('usage') or {};n=x['name']+({'per day':' (%s/day)'%u.get('times'),'recharge on roll':' (recharge %s)'%('6' if u.get('min_value')==6 else '%s–6'%u.get('min_value'))}.get(u.get('type'),''))
            if g:
                r=g[10].strip(' .,') ;r=(g[3].strip(' ()')[0].upper()+g[3].strip(' ()')[1:]+'. ' if g[3] else '')+(r[0].upper()+r[1:]+'.' if r else '');e=re.match(r'Plus \d+ \((\d+d\d+)\) (\w+) damage\.? ?',r)
                b['at'].append({'n':n,'hit':int(g[2]),'rg':'reach '+g[4]+' ft.' if g[1]=='Melee' else g[4]+' ft.','d':g[6] or '','b':(-1 if g[7] and g[7]!='+' else 1)*int(g[8] or 0) if g[6] else int(g[5]),'t':g[9],**({'x2':[e[1],e[2]]} if e else {}),'x':r[e.end():] if e else r})
                continue
            g=re.match(r'(\w+) Saving Throw: DC (\d+), (.*?)\. Failure: \d+ \((\d+d\d+)\) (\w+) damage(.*)$',d)
            if g:b['at'].append({'n':n,'hit':None,'dc':g[1][:3].upper()+' '+g[2],'rg':g[3],'d':g[4],'b':0,'t':g[5],'x':g[6].strip(' ,.')[0].upper()+g[6].strip(' ,.')[1:]+'.'})
            else:
                assert 'Attack Roll' not in d,(m['name'],d)
                b['tr'].append([n,d,l])
    bs.append(b)
bs.sort(key=lambda b:b['n']);assert len(bs)==64,len(bs)
out={'beasts':bs,'spells':sp,'gear':gear,'magic':mg,'feat':F,'subfeat':S,'cs':CS,'slots':{'full':SL['wizard'],'half':SL['paladin'],'pact':SL['warlock']},'skills':[[s['name'],s['ability_score']['index']] for s in L('Skills')],'langs':[[l['name'],int(l['is_rare'])] for l in L('Languages')]}
with open(H+'/../data.js','w') as o:
    o.write('// Facts and names from the System Reference Document 5.2.1 (CC-BY-4.0). Short notes are original. Built by build/build.py.\nconst SRD={\n')
    for k,v in out.items():
        if isinstance(v,list):o.write(json.dumps(k)+':[\n'+',\n'.join(json.dumps(x,ensure_ascii=False) for x in v)+'\n],\n')
        else:o.write(json.dumps(k)+':{\n'+',\n'.join(json.dumps(a)+':'+json.dumps(b,ensure_ascii=False) for a,b in v.items())+'\n},\n')
    o.write('};\n')
for c in SL:
  if c in('wizard','paladin','warlock'):print(c,[''.join(map(str,r)) for r in SL[c]])
print({k:list(v) for k,v in CS.items()})
print([g for g in gear if g['n'] in('Longsword','Dagger','Hand Crossbow','Shield','Plate Armor','Spear')])
print([(s[0],s[10],s[11],s[12]) for s in sp if s[1]<2][:50])
