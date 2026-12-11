// Brittany's read-only page. Reads only the private brittany-share repo with her read-only token.
// The token stays in the link fragment (never sent to a server by the browser) so a home-screen shortcut keeps working.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const m=document.getElementById('main');
const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}}};
const hp=k=>{const x=(location.hash.match(new RegExp('[#&]'+k+'=([^&]+)'))||[])[1];return x?decodeURIComponent(x):''};
if(hp('t')){ls.set('lh_view',hp('t'));ls.set('lh_view_exp',hp('e')||null);history.replaceState(null,'',location.pathname)}
const key=ls.get('lh_view'),exp=ls.get('lh_view_exp');
const card=(t,rows)=>`<section class="card"><h2>${t}</h2>${rows.length?rows.join(''):'<p class="muted">Nothing here.</p>'}</section>`;
const line=(a,b)=>`<div class="line col"><span>${esc(a)}</span><small>${esc(b)}</small></div>`;
function expNote(){if(!/^\d{4}-\d\d-\d\d$/.test(exp||''))return'';const[y,mo,d]=exp.split('-').map(Number),n=Math.round((new Date(y,mo-1,d)-new Date(new Date().toDateString()))/864e5);
 return n<=14?`<div class="warn">${n<0?'This link has expired.':'This link stops working in '+n+' day'+(n===1?'':'s')+'.'} Ask Anthony for a new one.</div>`:''}
function show(d,note){m.innerHTML=(note?`<div class="warn">${esc(note)}</div>`:'')+expNote()+
 card('Profile',d.profile.map(p=>line(p.field+': '+p.value,p.notes)))+
 card('Medical appointments',d.appointments.map(a=>line(a.item,[a.date,a.time,a.notes].filter(Boolean).join(' · '))))+
 card('Last 30 days',d.log.map(l=>line(l.item+(l.value!==''?': '+l.value:''),[l.date,l.type,l.notes].filter(Boolean).join(' · '))));
 document.getElementById('date').textContent=d.asOf?'As of '+d.asOf.replace('T',' '):''}
// Merge every source file (life-hub.json, health-assistant.json); each is re-checked by the share filter
function merge(list){const now=new Date(),c=list.map(o=>LHShare.clean(o,now)),seen=new Set(),uniq=a=>a.filter(x=>{const k=JSON.stringify(x);if(seen.has(k))return false;seen.add(k);return true});
 const prof={};c.forEach(o=>o.profile.forEach(p=>{if(!prof[p.field]||o.source==='health-assistant')prof[p.field]=p}));
 return{asOf:c.map(o=>o.asOf).sort().pop()||'',profile:Object.values(prof),
  appointments:uniq([].concat(...c.map(o=>o.appointments))).sort((a,b)=>(a.date||'9').localeCompare(b.date||'9')),
  log:uniq([].concat(...c.map(o=>o.log))).sort((a,b)=>b.date.localeCompare(a.date))}}
async function get(path){const r=await fetch('https://api.github.com/repos/'+CFG_OWNER+'/'+SHARE_REPO+'/contents/'+path,{cache:'no-store',headers:{Authorization:'Bearer '+key,Accept:'application/vnd.github.raw+json'}});
 if(r.status===404)return null;if(r.status===401)throw new Error('This link no longer works. Ask Anthony for a new one.');if(!r.ok)throw new Error('Could not load ('+r.status+'). Try again later.');return r.json()}
let saved=null;try{saved=JSON.parse(ls.get('lh_view_data'))}catch(e){}
if(!key)m.innerHTML='<div class="warn">Open this page from the link Anthony sent you.</div>';
else{if(saved)show(saved);else m.innerHTML='<p class="muted">Loading…</p>';
 Promise.all(['life-hub.json','health-assistant.json'].map(get)).then(list=>{list=list.filter(Boolean);if(!list.length)throw new Error('Nothing shared yet.');
  const d=merge(list);ls.set('lh_view_data',JSON.stringify(d));show(d)})
 .catch(e=>{if(/no longer works/.test(e.message)){ls.set('lh_view_data',null);m.innerHTML=`<div class="warn">${esc(e.message)}</div>`;return}
  if(saved)show(saved,e instanceof TypeError?'Offline. Showing the last copy saved on this phone.':e.message);else m.innerHTML=`<div class="warn">${esc(e instanceof TypeError?'No connection. Try again.':e.message)}</div>`})}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
