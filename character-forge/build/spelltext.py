"""Builds ../spelltext.js: full SRD 5.2.1 spell rules, plus our own wording for the rest (spell-rules.txt).
usage: python3 spelltext.py <5e-bits checkout> <open5e srd-2024 Spell.json>
The two copies are compared word for word; the one with intact paragraphs, tables and headings is used."""
import json,re,sys,os
H=os.path.dirname(os.path.abspath(__file__))
A={x['name']:x for x in json.load(open(sys.argv[1]+'/src/2024/en/5e-SRD-Spells.json'))}
B={x['fields']['name'].replace('’',"'"):x['fields'] for x in json.load(open(sys.argv[2]))}
w=lambda t:re.findall(r"[a-z0-9+]+",t.lower().replace('’',"'").replace("'",'').replace('-',' '))
def tables(t):
    # some tables arrive squeezed on to one line: put each row back on its own line
    t=re.sub(r' ?Table: ([^|]+?) \| ',lambda m:'\n\n**'+m[1]+'.**\n| ',t)
    out=[]
    for l in t.split('\n'):
        if l.startswith('|') and re.search(r'\| \|',l):
            n=len(re.search(r'\|(?:-+\|)+',l)[0].strip('|').split('|'));cells=[c.strip() for c in l.split('|')]
            rows=[];cur=cells[1:]
            i=0
            while i+n<=len(cur) and any(cur[i:i+n]):
                rows.append(cur[i:i+n]);i+=n+1 # skip the empty cell between rows
            tail=' '.join(c for c in cur[i-1 if i and i-1<len(cur) else i:] if c)
            out+=['| '+' | '.join(r)+' |' for r in rows if not re.match('^-+$',r[0])]
            if tail:out+=['',tail]
        elif not re.match(r'^[|\s-]+$',l) or not l.strip():out.append(l)
    return '\n'.join(out)
SB={}
for b in open(H+'/spell-statblocks.txt').read().split('\n# ')[1:]:n,_,t=b.partition('\n');SB[n]=t.strip()
R={}
for k,a in A.items():
    b=B[k];d,hi=b['desc'],b['higher_level'] or ''
    if w(a['description'])==w(d) and not re.search(r'\*\*|\||_|^- ',d,re.M):d=a['description']
    d=tables(re.sub(r' ?### U-Z Spells','',d)).replace('its survival its head, for instance—','its survival—its head, for instance—')
    d=re.sub(r'\n\s*','\n',d.replace('_','')).strip().replace(' GM',' DM').replace('(GM','(DM')
    hi=re.sub(r'\n\s*','\n',hi).strip().replace(' GM',' DM')
    if k in SB:d+='\n'+SB[k]
    m=(b['material_specified'] or '').strip();r=(b['reaction_condition'] or '').strip()
    R[k]=[d,hi,m,r]
for l in open(H+'/spell-rules.txt'):
    if l[0]=='#' or '=' not in l:continue
    k,v=l.rstrip('\n').split('=',1);assert k not in R,k;d,_,hi=v.partition('||');R[k]=[d.replace('\\n','\n'),hi,'','']
with open(H+'/../spelltext.js','w') as o:
    o.write('// Spell rules. From the System Reference Document 5.2.1 by Wizards of the Coast LLC (CC-BY-4.0), except the last '+str(len(R)-len(A))+', which are in our own words. Built by build/spelltext.py.\n// name: [rules, at higher levels, materials, reaction trigger]\nconst RULES={\n'+',\n'.join(json.dumps(k)+':'+json.dumps(v,ensure_ascii=False) for k,v in R.items())+'\n};\n')
print(len(R),'spells',os.path.getsize(H+'/../spelltext.js'))
