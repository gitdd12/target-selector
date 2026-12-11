const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+process.argv[2]);await p.click('#begin');
for(let i=0;i<52;i++){await p.keyboard.press(String(1+(i%7)));await p.waitForTimeout(190);}
await p.click('#done');await p.waitForTimeout(500);
console.log('page2: wrap visible',await p.isVisible('#wrap'),'tbar',await p.isVisible('#tbar'),'scrollY',await p.evaluate(()=>scrollY));
await p.click('#popts .dotb[data-p="6"]');await p.waitForTimeout(11000);
console.log('after 11s still intro',await p.isVisible('#ointro'));
await p.screenshot({path:'p2.png',fullPage:true});
await p.click('#ostart');await p.waitForTimeout(300);console.log('tbar now',await p.isVisible('#tbar'));
const sc=[4,5,6,7,3,2,1,4,5,6,7,1,2,3,4,5,6,7,1];
for(const s of sc){await p.keyboard.press(String(s));await p.waitForTimeout(220);}
await p.waitForTimeout(400);console.log('elim visible',await p.isVisible('#elim'),'wrap',await p.isVisible('#wrap'));
await p.screenshot({path:'p3.png'});
let n=await p.$$eval('#echips .chip',x=>x.length);while(n>4){await p.click('#echips .chip');n=await p.$$eval('#echips .chip',x=>x.length);}
await p.click('#enext');await p.waitForTimeout(400);
console.log('res visible',await p.isVisible('#res'),'objc',await p.isVisible('#objc'),'elim',await p.isVisible('#elim'),'scrollY',await p.evaluate(()=>scrollY));
const out=await p.$eval('#out',e=>e.value);console.log(out.split('\n')[0]);console.log(out.split('\n').slice(-2).join('\n').slice(0,200));
await p.screenshot({path:'p4.png'});
console.log('errors',errs);await b.close();})();
