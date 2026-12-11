// Shared helpers, storage, GitHub-backed worker client and offline queue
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

// Device keys (from the setup link). Stored on this device only; never in the repo.
const S={token:store.get('token'),exp:store.get('exp'),gem:store.get('gem'),calk:store.get('calk'),snap:store.get('snap'),queue:store.get('queue',[]),failed:store.get('failed',[]),busy:false,loading:false,error:'',ver:0};
// Devices that had the old Google version kept its app password under the same name ('token') and its last screen ('snap').
// Drop both once, so the old password is never sent to GitHub and the old screen (with old warnings) is not shown.
if(store.get('v')!==2){if(S.token&&!/^(github_pat_|gh[pousr]_)/.test(S.token)){S.token=null;store.set('token',null)}S.snap=null;store.set('snap',null);store.set('v',2)}
const save=()=>{store.set('queue',S.queue);store.set('failed',S.failed);store.set('snap',S.snap)};
// Each update has an id the data repo remembers (last 150), so a resend never saves twice
const SAFE_RETRY_MS=7*24*3600*1000;

// The backend logic runs in a worker and saves straight to the private GitHub data repo
let W=null,wn=0;const wq={};
function worker(){if(W)return W;W=new Worker('worker.js');W.onmessage=e=>{const p=wq[e.data.n];if(p){delete wq[e.data.n];p(e.data)}};
 W.onerror=e=>{Object.keys(wq).forEach(k=>{wq[k]({ok:false,error:'App error: '+(e.message||'worker failed')});delete wq[k]});W=null};
 wcall({type:'init',cfg:{token:S.token,owner:CFG_OWNER,dataRepo:DATA_REPO,shareRepo:SHARE_REPO,calApi:CAL_API,calKey:S.calk,gemini:S.gem}});return W}
function wcall(m){return new Promise(ok=>{m.n=++wn;wq[m.n]=ok;(W||worker()).postMessage(m)})}
const resetWorker=()=>{if(W){W.terminate();W=null}};
let lastHouse=0;
async function refresh(fresh){if(!S.token||S.loading)return;S.loading=true;render();
 const ver=S.ver,house=Date.now()-lastHouse>10*60*1000;
 const j=await wcall({type:'refresh',housekeeping:house});
 if(j.ok){if(house)lastHouse=Date.now();if(ver===S.ver){S.snap=j.data;S.error='';save()}(j.notes||[]).forEach(n=>toast(n,true))}
 else S.error=j.net?(navigator.onLine?"Couldn't reach GitHub. Showing your last saved data.":'Offline. Showing your last saved data.'):j.error;
 S.loading=false;render()}
const post=item=>wcall({type:'run',item:{id:item.id,action:item.action,data:item.data,label:item.label}});

// Every write goes through the queue, in order
function act(action,data,label){S.queue.push({id:uid(),action,data,label:label||action,at:Date.now(),sentAt:null});save();render();flush()}
function fail(item,why){S.queue.shift();S.failed.push({...item,why});save()}
async function flush(){
 if(S.busy||!S.token)return;S.busy=true;
 while(S.queue.length){const it=S.queue[0];
  if(it.sentAt&&Date.now()-it.sentAt>SAFE_RETRY_MS){fail(it,'It may or may not have saved. Check your recent entries before resending.');toast('Check a pending update',true);continue}
  if(!navigator.onLine){toast('Offline: saved on this phone, will send later');break}
  it.sentAt=it.sentAt||Date.now();save();render();
  const j=await post(it);
  if(!j.ok){if(j.net){toast('No connection. Kept as pending.');break}
   if(/^Busy/.test(j.error)){setTimeout(flush,5000);break}
   fail(it,j.error);toast(it.label+': '+j.error,true);continue}
  S.queue.shift();S.ver++;if(j.data.snapshot)S.snap=j.data.snapshot;save();
  const r=j.data.result;toast(typeof r==='string'?r:r&&r.message||'Saved');
  (j.data.after||[]).forEach(n=>setTimeout(()=>toast(n,true),2500));
 }
 S.busy=false;render();
}
// Read-style call with an immediate answer (chat, receipt, bank list, health view)
async function ask(action,data){const j=await post({action,data,id:uid()});if(!j.ok)throw new Error(j.net?'No connection. Try again.':j.error);if(j.data.snapshot){S.snap=j.data.snapshot;save()}return j.data.result}
// Token expiry reminder: days left, or null if unknown
const daysLeft=exp=>{if(!/^\d{4}-\d\d-\d\d$/.test(exp||''))return null;const[y,m,d]=exp.split('-').map(Number);return Math.round((new Date(y,m-1,d)-new Date(new Date().toDateString()))/864e5)};

let toastTimer;
function toast(msg,bad){const t=$('#toast');if(!t)return;t.textContent=msg;t.className='show'+(bad?' bad':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.className='',bad?9000:5000)}
