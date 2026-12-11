const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const errs=[];
let p=await b.newPage({viewport:{width:390,height:844}});p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+process.argv[2]);await p.click('#begin');
for(let i=0;i<50;i++){await p.keyboard.press(String(1+(i%7)));await p.waitForTimeout(230);}
await p.waitForTimeout(900);
console.log('A auto: ointro',await p.isVisible('#ointro'),'wrap',await p.isVisible('#wrap'));
await p.screenshot({path:'auto2.png'});
await p.close();
const ctx=await b.newContext({viewport:{width:390,height:844}});p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+process.argv[2]);
await p.click('#tab2');await p.waitForTimeout(300);
console.log('B tab2 from start: ointro',await p.isVisible('#ointro'),'intro',await p.isVisible('#intro'));
await p.click('#ostart');for(let i=0;i<19;i++){await p.keyboard.press(i<3?'7':'2');await p.waitForTimeout(230);}
await p.waitForTimeout(600);
console.log('B after objects: wrap',await p.isVisible('#wrap'),'res',await p.isVisible('#res'),'msg',await p.$eval('#msg',e=>e.textContent));
await p.click('#tab2');await p.waitForTimeout(300);console.log('B tab2 again: res',await p.isVisible('#res'),'wrap',await p.isVisible('#wrap'));
await p.click('#tab1');await p.waitForTimeout(300);console.log('B tab1: wrap',await p.isVisible('#wrap'));
console.log('errors',errs);await b.close();})();
