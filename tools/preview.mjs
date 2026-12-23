// Baut vorschau.html: vier simulierte Handys in einer Datei, ohne Firebase.
import { readFileSync as r, writeFileSync } from 'node:fs';
const f = (n) => `data:font/woff2;base64,${r(`fonts/${n}.woff2`).toString('base64')}`;
const css = r('css/app.css', 'utf8').replace('../fonts/condensed.woff2', f('condensed')).replace('../fonts/sans.woff2', f('sans'));
const js = ['lists', 'game', 'net', 'app'].map((n) => r(`js/${n}.js`, 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')).join('\n');
writeFileSync(process.argv[2] || 'vorschau.html', `<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><title>Wortkarg Vorschau</title>
<meta name="claude:search" content="Spielbare Vorschau von Wortkarg, einem Partyspiel zum Begriffe raten in drei Runden: erklären, ein Wort, Pantomime. Vier simulierte Handys in zwei Teams, zwischen denen man per Tipp wechselt. Kräftige Teamfarben, Sprechblasen, ablaufende Uhr.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${css}
body{display:flex;flex-direction:column;font:500 16px/1.35 "Sofia",system-ui,sans-serif}
#tabs{display:flex;gap:6px;padding:8px 10px;background:#221433;color:#fff;align-items:center}
#tabs button{flex:1;min-height:44px;border:0;border-radius:16px;background:#ffffff26;color:#fff;font:700 16px "Sofia",sans-serif;cursor:pointer;padding:0 4px}
#tabs button[aria-selected=true]{background:#fff;color:#221433}
#tabs button.due::after{content:"";display:inline-block;width:9px;height:9px;border-radius:9px;background:#ffc928;margin-left:6px}
#hint{margin:0;padding:0 12px 9px;background:#221433;color:#fff;font-size:15px}
#phones{flex:1;min-height:0;display:flex}#phones .app{flex:1;display:none}#phones .app.on{display:block}
@media(min-width:1200px){#phones{gap:14px;padding:14px;background:#221433}#phones .app{display:block;border-radius:30px}#tabs{display:none}#hint{padding-top:10px}}
</style></head><body>
<div id="tabs" role="tablist" aria-label="Handy wählen"></div>
<p id="hint">Vorschau mit vier simulierten Handys. Oben wechselst du das Handy, der Punkt zeigt, wer am Zug ist.</p>
<div id="phones"></div>
<script type="module">{
${js}
const names=['Anna','Ben','Clara','David'],code='DEMO';
const start=(saved)=>{
  const at=Date.now();
  const hub=memoryHub(saved.rooms||{[code]:{at,host:'u0',set:{...DEFAULTS,count:20},players:Object.fromEntries(names.map((name,i)=>['u'+i,{name,team:i%2,at:at+i,on:true}]))}});
  const phones=document.getElementById('phones'),tabs=document.getElementById('tabs');
  const show=i=>{[...phones.children].forEach((p,k)=>p.classList.toggle('on',k===i));[...tabs.children].forEach((b,k)=>b.setAttribute('aria-selected',k===i))};
  names.forEach((n,i)=>{
    const el=document.createElement('div');el.className='app';phones.append(el);
    const b=document.createElement('button');b.textContent=n;b.role='tab';b.onclick=()=>show(i);tabs.append(b);
    createApp(el,hub.net('u'+i),{store:memoryStore({name:n,room:code}),preview:true});
  });
  hub.net('x').watch(code,'x',r=>{const g=r?.game,on=g&&['ready','turn','review','round'].includes(g.phase)?g.by:(r?.host);[...tabs.children].forEach((b,k)=>b.classList.toggle('due',g?.phase==='draft'?!(g.out||{})['u'+k]:'u'+k===on))},()=>{});
  show(0);
  window.claude?.hot?.snapshot?.(()=>({rooms:hub.rooms}));
};
window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??{});
}</script></body></html>`);
