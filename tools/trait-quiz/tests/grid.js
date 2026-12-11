const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:390,height:844}});
await p.goto('file://'+process.argv[2]);
await p.evaluate(()=>{const ic=k=>(ICONS[k]||[]).map(s=>s.startsWith('<svg')?s.replace('<svg ','<svg width="34" height="34" style="color:#d8343f" '):`<svg viewBox="0 0 256 256" width="34" height="34" fill="#d8343f">${s}</svg>`).join(' ');
document.body.innerHTML='<div id="g" style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:10px"></div>';
const g=document.getElementById('g');for(const o of [[0,'연습: 커피'],...OBJECTS]){const d=document.createElement('div');d.style.cssText='border:1px solid #ddd;padding:6px;font:13px sans-serif';d.innerHTML='<div style="display:flex;gap:8px">'+ic(String(o[0]))+'</div>'+o[0]+' '+o[1];g.appendChild(d)}});
await p.screenshot({path:'grid.png',fullPage:true});await b.close();})();
