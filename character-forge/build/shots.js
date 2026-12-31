// usage: node shots.js <page dir> <out dir>
const {chromium}=require('playwright'),[,,D,O]=process.argv;
(async()=>{const b=await chromium.launch();const run=async(w,h,dark,steps)=>{const p=await b.newPage({viewport:{width:w,height:h},colorScheme:dark?'dark':'light'});const er=[];p.setDefaultTimeout(5000);p.on('pageerror',e=>er.push(e.message));p.on('dialog',d=>d.dismiss());
 await p.goto('file://'+D+'/index.html',{waitUntil:'load'});
 for(const s of['class','origin','abilities','skills','spells','gear','story','sheet']){await p.click('#s-'+s);const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)er.push(s+' overflows '+o);if(steps.includes(s)){await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:`${O}/${w}-${s}.png`})}}
 return[p,er]};
 const [[p,e1],[m,e2]]=await Promise.all([run(1100,1000,0,['class','abilities','gear']),run(380,800,1,['class','spells'])]);
 // walk the real flow
 const ok=[],t=(n,v)=>ok.push((v?'ok   ':'FAIL ')+n);
 await p.click('#b-fill');t('fill finishes everything',await p.isDisabled('#b-fill'));
 await p.click('#s-sheet');await p.click('text=Roll initiative');t('dice show',await p.isVisible('#roll'));const hp0=+await p.innerText('.hpb b');await p.fill('#hpn','5');await p.click('[data-a=hp][data-v="-1"]');t('damage applied',+await p.innerText('.hpb b')==hp0-5);
 await p.evaluate(()=>scrollTo(0,430));await p.screenshot({path:O+'/1100-sheet.png'});
 await p.click('#s-class');await p.click('[data-a=cls][data-v=paladin]');await p.locator('#lvl').fill('20');t('level 20',(await p.innerText('#line')).includes('Level 20'));await p.click('#b-fill');t('fill again',await p.isDisabled('#b-fill'));
 await p.click('#s-story');await p.fill('#name-i','<img src=x onerror=alert(1)> Bo');t('no markup in name',await p.evaluate(()=>!document.querySelector('header img')));await p.fill('#xn','Moon Step');await p.fill('#xd','Homebrew leap');await p.click('[data-a=xadd]');
 await p.click('#s-gear');await p.fill('#q-gear','rope');await p.click('[data-a=buy][data-v=Rope]');t('bought',(await p.innerText('main table')).includes('Rope'));
 await p.click('#s-sheet');t('homebrew on sheet',(await p.innerText('main')).includes('Moon Step'));
 await p.reload();t('survives reload',(await p.innerText('#name')).includes('Bo'));
 await p.click('#b-new');t('new is blank',(await p.innerText('#name')).startsWith('Unnamed'));await p.click('#b-undo');t('undo restores',(await p.innerText('#name')).includes('Bo'));
 await p.click('#b-roster');t('roster lists two',await p.locator('.ch').count()==2);await p.screenshot({path:O+'/roster.png'});
 await p.click('[data-a=close]');await p.click('#b-new');await p.click('[data-a=cls][data-v=artificer]');await p.locator('#lvl').fill('3');await p.selectOption('#c2','wizard');await p.locator('#l2').fill('2');t('artificer/wizard line',/Artificer 3 \/ Wizard 2/.test(await p.innerText('#line')));await p.click('text=Artillerist');await p.click('#b-fill');t('multiclass filled',await p.isDisabled('#b-fill'));t('subclass kept',(await p.innerText('#line')).includes('Artillerist'));await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:O+'/mc.png',fullPage:true});await p.click('#s-sheet');t('shared slots',(await p.innerText('main')).includes('Level 2 slots'));await p.screenshot({path:O+'/mcs.png',fullPage:true});await p.click('#b-new');await p.click('[data-a=cls][data-v=artificer14]');await p.locator('#lvl').fill('5');await p.selectOption('#c2','wizard');await p.click('text=Battle Smith');await p.click('#b-fill');t('tasha filled',await p.isDisabled('#b-fill'));await p.click('#s-sheet');t('defender on sheet',(await p.innerText('main')).includes('Steel Defender'));await p.screenshot({path:O+'/t.png',fullPage:true});await p.click('#s-skills');t('infusions',(await p.innerText('main')).includes('Infusions known'));await p.click('#b-roster');await p.click('.ch [data-a=open] >> nth=1');await p.reload();t('multiclass saved',/Wizard/.test(await p.innerText('#line')));
 await m.click('#s-sheet');await m.click('#b-rand');t('mobile sheet fits',await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await m.evaluate(()=>scrollTo(0,300));await m.screenshot({path:O+'/380-sheet.png'});
 console.log(ok.join('\n'),'\nerrors',e1,e2);await b.close()})();
