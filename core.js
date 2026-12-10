// Shared helpers, storage, API client and offline queue
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
class Raw{constructor(s){this.s=s}toString(){return this.s}}
const fmtv=v=>v instanceof Raw?v.s:Array.isArray(v)?v.map(fmtv).join(''):v===false||v==null?'':esc(v);
const h=(s,...v)=>new Raw(s.reduce((o,p,i)=>o+p+(i<v.length?fmtv(v[i]):''),''));
const money=n=>(n<0?'-$':'$')+Math.abs(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const iso=(d=new Date())=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const day=s=>{if(!/^\d{4}-\d\d-\d\d/.test(s||''))return s||'';if(s.slice(0,10)===iso())return'Today';const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})};
const store={get(k,d=null){try{const v=localStorage.getItem('lh_'+k);return v?JSON.parse(v):d}catch(e){return d}},
 set(k,v){try{v==null?localStorage.removeItem('lh_'+k):localStorage.setItem('lh_'+k,JSON.stringify(v))}catch(e){}}};
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);

const S={token:store.get('token'),health:store.get('health'),snap:store.get('snap'),queue:store.get('queue',[]),failed:store.get('failed',[]),busy:false,loading:false,error:'',ver:0};
const save=()=>{store.set('queue',S.queue);store.set('failed',S.failed);store.set('snap',S.snap)};
// The server ignores a repeated id for only 10 minutes
const SAFE_RETRY_MS=9*60*1000;

async function http(url,opt,ms=30000){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
 try{const r=await fetch(url,{...opt,signal:c.signal,redirect:'follow'});return await r.json()}finally{clearTimeout(t)}}
async function refresh(fresh){if(!S.token||S.loading)return;S.loading=true;render();
 const ver=S.ver;
 try{const j=await http(API+'?token='+encodeURIComponent(S.token)+(fresh?'&fresh=1':''));
  if(!j.ok)S.error=j.error;else if(ver===S.ver){S.snap=j.data;S.error='';save()}}
 catch(e){S.error=navigator.onLine?"Couldn't reach Life Hub. Showing your last saved data.":'Offline. Showing your last saved data.'}
 S.loading=false;render()}
const post=item=>http(API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:S.token,action:item.action,data:item.data,id:item.id,more:!!item.more})},100000);

// Every write goes through the queue, in order
function act(action,data,label){S.queue.push({id:uid(),action,data,label:label||action,at:Date.now(),sentAt:null});save();render();flush()}
function fail(item,why){S.queue.shift();S.failed.push({...item,why});save()}
async function flush(){
 if(S.busy||!S.token)return;S.busy=true;let stale=false;
 while(S.queue.length){const it=S.queue[0];it.more=S.queue.length>1;
  if(it.sentAt&&Date.now()-it.sentAt>SAFE_RETRY_MS){fail(it,'It may or may not have saved. Check your recent entries before resending.');toast('Check a pending update',true);continue}
  if(!navigator.onLine){toast('Offline: saved on this phone, will send later');break}
  it.sentAt=it.sentAt||Date.now();save();render();
  let j;try{j=await post(it)}catch(e){toast('No connection. Kept as pending.');break}
  if(!j.ok){if(/^Busy/.test(j.error)){it.sentAt=null;save();setTimeout(flush,5000);break}
   fail(it,j.error);toast(it.label+': '+j.error,true);continue}
  S.queue.shift();S.ver++;if(j.data.snapshot){S.snap=j.data.snapshot;stale=false}save();
  const r=j.data.result;toast(typeof r==='string'?r:r&&r.message||'Saved');
  if(!j.data.snapshot)stale=true;
 }
 S.busy=false;render();if(stale)refresh(true);
}
// Read-style call with an immediate answer (balance previews)
async function ask(action,data){const j=await post({action,data,id:uid()});if(!j.ok)throw new Error(j.error);if(j.data.snapshot){S.snap=j.data.snapshot;save()}return j.data.result}

let toastTimer;
function toast(msg,bad){const t=$('#toast');if(!t)return;t.textContent=msg;t.className='show'+(bad?' bad':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className='',bad?9000:5000)}
