// Read-only page. The key stays in the link fragment so a home-screen shortcut keeps working.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const m=document.getElementById('main');
const key=(location.hash.match(/t=([^&]+)/)||[])[1]||(()=>{try{return localStorage.getItem('lh_view')}catch(e){return null}})();
const card=(t,rows)=>`<section class="card"><h2>${t}</h2>${rows.length?rows.join(''):'<p class="muted">Nothing here.</p>'}</section>`;
const line=(a,b)=>`<div class="line col"><span>${esc(a)}</span><small>${esc(b)}</small></div>`;
function show(d,note){m.innerHTML=(note?`<div class="warn">${note}</div>`:'')+
 card('Profile',d.profile.map(p=>line(p.field+': '+p.value,p.notes)))+
 card('Medical appointments',d.appointments.map(a=>line(a.item,[a.date,a.time,a.notes].filter(Boolean).join(' · '))))+
 card('Last 30 days',d.log.map(l=>line(l.item+(l.value!==''?': '+l.value:''),[l.date,l.type,l.notes].filter(Boolean).join(' · '))));
 document.getElementById('date').textContent='As of '+d.asOf.replace('T',' ')}
let saved=null;try{saved=JSON.parse(localStorage.getItem('lh_view_data'))}catch(e){}
if(!key)m.innerHTML='<div class="warn">Open this page from the link Anthony sent you.</div>';
else{if(saved)show(saved);else m.innerHTML='<p class="muted">Loading…</p>';
 fetch(API+'?health='+key).then(r=>r.json()).then(j=>{
  if(!j.ok){try{localStorage.removeItem('lh_view_data');localStorage.removeItem('lh_view')}catch(e){}m.innerHTML=`<div class="warn">${esc(j.error)}</div>`;return}
  try{localStorage.setItem('lh_view',key);localStorage.setItem('lh_view_data',JSON.stringify(j.data))}catch(e){}show(j.data)})
 .catch(()=>{if(saved)show(saved,'Offline. Showing the last copy saved on this phone.');else m.innerHTML='<div class="warn">No connection. Try again.</div>'})}
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
