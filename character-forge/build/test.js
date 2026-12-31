// node build/test.js [class ...] : builds every class x species x background x level and checks the numbers
const fs=require('fs'),m={exports:{}};new Function('module',fs.readFileSync(__dirname+'/../data.js','utf8')+fs.readFileSync(__dirname+'/../rules.js','utf8'))(m);
const {derive,fillRest,blank,CL,SPE,BG,SPELL,GEAR,pkg}=m.exports;let n=0,bad=[];
for(const k in CL)for(const p of CL[k].pk)for(const[x]of pkg(p))if(!GEAR[x])bad.push('gear '+x);
for(const k in BG)for(const[x]of pkg(BG[k].pk))if(!GEAR[x])bad.push('gear '+x);
const src=fs.readFileSync(__dirname+'/../rules.js','utf8');for(const b of src.matchAll(/(?:\d+|s|ap|c0):(\[?)(['"])([A-Z].*?)\2/g))0;
const only=process.argv.slice(2);for(const cls in CL)if(!only.length||only.includes(cls))for(const sp in SPE)for(const bg in BG)for(let lvl=1;lvl<=20;lvl++){const c=blank();Object.assign(c,{cls,sp,bg,lvl});fillRest(c);const r=derive(c);n++;
  if(r.left)bad.push([cls,sp,bg,lvl,JSON.stringify(r.todo)].join(' '));
  for(const v of[r.ac,r.hp,r.spd,r.init,r.gold,r.pp,...Object.values(r.sk),...r.at.map(a=>a.hit??0)])if(!Number.isFinite(v))bad.push('NaN '+cls+lvl);
  if(r.gold<0)bad.push('gold');for(const a in r.ab)if(r.ab[a]>30)bad.push('cap')}
console.log(n,'builds;',bad.length,'problems',bad.slice(0,6));
const t=(o,f)=>{const c=Object.assign(blank(),o);const r=derive(c);console.log(f(r,c))};
t({cls:'fighter',lvl:5,sp:'Dwarf',bg:'Soldier',base:{str:15,dex:13,con:14,int:8,wis:12,cha:10},b2:'str',b1:'con',p:{fs:['Defense']}},r=>['fighter5 dwarf: hp 49',r.hp,'ac 17',r.ac,'greatsword +6',r.at[0].hit]);
t({cls:'monk',lvl:3,sp:'Halfling',bg:'Criminal',base:{str:12,dex:15,con:13,int:10,wis:14,cha:8},b2:'dex',b1:'con'},r=>['monk3: ac 15',r.ac,'spd 40',r.spd,'hp 24',r.hp,'init +5',r.init]);
t({cls:'wizard',lvl:5,sp:'Elf',lin:'High Elf',bg:'Sage',base:{str:8,dex:13,con:14,int:15,wis:12,cha:10},b2:'int',b1:'con',adv:{4:{f:'Ability Score Improvement',a:'int',b:'int'}}},r=>['wizard5: int 19, dc 15',r.ab.int,r.dc,'hp 32',r.hp,'slots 432',r.slots.join('')]);

t({cls:'artificer',lvl:3,own:'Artillerist',c2:'wizard',l2:2,sp:'Gnome',lin:'Rock Gnome',bg:'Sage',base:{str:8,dex:13,con:14,int:15,wis:12,cha:10},b2:'int',b1:'con'},(r,c)=>['artificer3/wizard2: slots want 4,3 (caster level 4)',r.slots.join(''),r.cl,'hp want 8+2+2*7+2*6=36',r.hp,'dc 14',r.dc,'pb 3',r.pb,'saves con,int',[...r.ps].join(),'warnings',r.warn.length,'prep lvl',r.casts.map(x=>x.mx).join()]);
t({cls:'artificer',lvl:1,c2:'wizard',l2:1},r=>['artificer1/wizard1: slots 3, caster level 2',r.slots[0],r.cl]);
let p=0,pb=[];const ks=Object.keys(CL);for(const a of ks)if(!only.length||only.includes(a))for(const b of ks)if(a.slice(0,9)!=b.slice(0,9))for(const[x,y]of[[1,1],[3,2],[5,5],[11,9],[1,19],[19,1]]){const c=blank();Object.assign(c,{cls:a,c2:b,lvl:x,l2:y,sp:'Human',bg:'Custom'});fillRest(c);const r=derive(c);p++;if(r.left||r.L!=x+y||![r.ac,r.hp,r.spd,...r.at.map(q=>q.hit??0),...Object.values(r.sk)].every(Number.isFinite))pb.push([a,x,b,y,JSON.stringify(r.todo)].join(' '))}
console.log(p,'multiclass builds;',pb.length,'problems',pb.slice(0,4));

const A=(own,lvl,x)=>({cls:'artificer14',own,lvl,sp:'Gnome',lin:'Rock Gnome',bg:'Sage',base:{str:8,dex:13,con:14,int:15,wis:12,cha:10},b2:'int',b1:'con',...x}); // Int 17 (+3)
const eq=(n,a,b)=>console.log(JSON.stringify(a)==JSON.stringify(b)?'ok   ':'FAIL ',n,JSON.stringify(a)==JSON.stringify(b)?'':JSON.stringify(a)+' want '+JSON.stringify(b));
const D=o=>derive(Object.assign(blank(),o)),grp=(r,i)=>r.groups.find(g=>g.id==i)?.n;
{let r=D(A('Battle Smith',5,{items:[{n:'Longsword',q:1,b:1}]}));eq('prepared 3+2',grp(r,'pr'),5);eq('defender AC 15 HP 30',r.comp[0][1].slice(0,2).map(x=>x[1]),[15,30]);eq('magic longsword +7 uses Int',r.at.find(a=>a.n=='Longsword +1').hit,7);eq('spells',['Heroism','Shield','Warding Bond'].every(s=>r.known.has(s)),true);
r=D(A('Armorer',9,{items:[{n:'Plate Armor',q:1,free:1}],p:{am:['Guardian']}}));eq('plate AC 18, no speed loss',[r.ac,r.spd],[18,30]);eq('gauntlets +7',r.at.find(a=>a.n=='Thunder Gauntlets').hit,7);
r=D(A('Artillerist',9));eq('cannon HP 45, 3d8',[r.comp[0][1][1][1],r.at.find(a=>/Ballista/.test(a.n)).d],[45,'3d8']);
r=derive(fillRest(Object.assign(blank(),A('Alchemist',3,{c2:'wizard',l2:2}))));eq('with wizard 2: slots 4,3; prepared 4 and 5; infusions 4',[r.slots.slice(0,2),grp(r,'pr'),grp(r,'pr_2'),grp(r,'inf')],[[4,3],4,5,4])}
{const r=D(A('Artillerist',5,{p:{ct:['Thunderclap','Thorn Whip'],pr:['Catapult']}})),o=r.groups.find(g=>g.id=='pr').opts.map(o=>o.v);eq('book spells offered and scaled',[o.includes('Absorb Elements'),r.at.find(a=>a.n=='Thunderclap').d,r.known.has('Catapult')],[true,'2d6',true]);
eq('names unique',new Set(Object.keys(SPELL)).size,378);eq('wizard list unchanged',D({cls:'wizard',lvl:5,base:{int:15}}).groups.find(g=>g.id=='ct').opts.some(o=>o.v=='Booming Blade'),false)}
{const w=i=>D({cls:'warlock',lvl:5,sp:'Dwarf',bg:'Criminal',base:{str:8,dex:13,con:12,int:10,wis:14,cha:16},bm:'111',p:{ct:['Eldritch Blast'],inv:i}}).at.find(a=>a.n=='Eldritch Blast');eq('Agonizing Blast adds Charisma, only when chosen',[w(['Agonizing Blast']).b,w(['Eldritch Mind']).b],[3,0])}
