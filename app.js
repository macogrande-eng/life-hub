// Screens
const TABS=[['home','Home'],['money','Money'],['calendar','Calendar'],['health','Health'],['lists','Lists']];
let tab='home',chatOpen=false;
const card=(title,body,action)=>h`<section class="card"><div class="row"><h2>${title}</h2>${action?h`<button class="link" data-f="${action[1]}">${action[0]}</button>`:''}</div>${body}</section>`;
const empty=t=>h`<p class="muted">${t}</p>`;
const bar=(pct,cls,label)=>h`<div class="bar" role="img" aria-label="${label}"><div class="${cls}" style="width:${Math.max(2,Math.min(100,pct||0))}%"></div></div>`;
const item=(main,sub,right,f,cls)=>h`<button class="item ${cls||''}" ${f?new Raw('data-f="'+esc(f)+'"'):new Raw('disabled')}><span>${main}<small>${sub}</small></span><b>${right}</b></button>`;
const call=(...a)=>JSON.stringify(a);

function asOfText(t){if(!t)return'';const d=new Date(t*1000),h=(Date.now()-d.getTime())/36e5;return(h<1?'bank updated '+Math.max(1,Math.round(h*60))+' min ago':h<48?'bank updated '+Math.round(h)+' h ago':'bank updated '+d.toLocaleDateString('en-US',{month:'short',day:'numeric'}))+(h>=30?' (old)':'')}
function bankAge(f){const t=f&&f.accounts?Math.max(0,...f.accounts.filter(a=>a.place&&a.asOf).map(a=>a.asOf)):0;if(!t)return null;const d=new Date(t*1000);return{text:d.toLocaleDateString('en-US',{month:'short',day:'numeric'})+', '+d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}),stale:Date.now()-d.getTime()>2*864e5}}
function banners(){const s=S.snap,m=s.money||{},ba=bankAge(s.feed);const warn=(m.on?m.warnings:[]).concat((s.warnings||[]).filter(w=>/daily job/i.test(w)));return h`
 ${S.error?h`<div class="warn">${S.error}</div>`:''}
 ${S.queue.length?h`<div class="info">${S.queue.length} pending: ${S.queue.map(q=>q.label).join(', ')}. Totals below don't include ${S.queue.length>1?'them':'it'} yet. <button class="link" data-f="${call('send')}">Send now</button></div>`:''}
 ${S.failed.map((f,i)=>h`<div class="warn"><b>${f.label} did not save cleanly.</b> ${f.why}<br><button class="link" data-f="${call('retry',i)}">Resend</button> <button class="link" data-f="${call('discard',i)}">Dismiss</button></div>`)}
 ${tab==='home'&&ba&&ba.stale?h`<div class="warn">The bank has not updated since ${ba.text}, so balances here may be behind. Check your bank app, and tap Money, then Check bank balances.</div>`:''}
 ${tab==='home'?warn.map(w=>h`<div class="warn">${w}</div>`):''}
 ${tab==='home'?expiryWarn():''}`}
// Reminders 14 days before a GitHub token stops working
function expiryWarn(){const out=[],me=daysLeft(S.exp),b=daysLeft(s_bexp());
 if(me!==null&&me<=14)out.push(h`<div class="warn">${me<0?'Your GitHub token has expired.':'Your GitHub token expires in '+me+' day'+(me===1?'':'s')+'.'} Make a new one, then Settings, Keys on this device. <button class="link" data-f="${call('keys')}">Update now</button></div>`);
 if(b!==null&&b<=14)out.push(h`<div class="warn">${b<0?"Brittany's health link has expired.":"Brittany's health link expires in "+b+' day'+(b===1?'':'s')+'.'} Make her a new token and link. <button class="link" data-f="${call('shareLink')}">Make link</button></div>`);
 return out}
const s_bexp=()=>S.snap&&S.snap.links?S.snap.links.brittanyExp:'';

function startCard(m){return m?card('Set your starting balances',h`<p class="muted">Enter what each account holds today. After that, every move updates them.</p><button class="primary" data-f="${call('setup')}">Start</button>`):card('Update needed',empty('The sheet script needs the new version before money screens work.'))}
const billRows=m=>m.bills.length?m.bills.map(b=>item((b.paid?'✓ ':'')+b.name,b.paid?(b.paidAmount?'Paid '+money(b.paidAmount):'Paid'):('Not paid'+(b.dueDay?' · due day '+b.dueDay:'')),money(b.amount),b.paid?'':call('payBill',b.name),b.paid?'paid':(b.daysUntil!==''&&b.daysUntil<=2?'due':''))):empty('No bills yet.');
const moveRows=(m,n)=>m.moves.length?m.moves.slice(0,n).map(x=>item(x.to==='buy'?x.toLabel:x.fromLabel+' → '+x.toLabel,day(x.date)+(x.to==='buy'?' · from '+x.fromLabel:'')+(x.category?' · '+x.category:''),money(x.amount),call('undoMove',x.id))):empty('Nothing recorded yet.');

const due=(s,n)=>(s.debtDue||[]).find(x=>x.name===n);
const dueText=x=>money(x.amount)+(x.days<0?' was due ':' due ')+day(x.next);
const apptRow=x=>item(x.item,[x.date?day(x.date):'No date',x.time,x.category==='Reminder'?'':x.category,x.date&&!x.onCalendar?'NOT on calendar':''].filter(Boolean).join(' · '),'›',call('appt',x.row),x.date&&x.date<iso()?'due':'');
const TX={items:null,busy:false,errors:[]};
function txCard(s){const f=s.feed;if(!f||!f.simplefinReady)return'';const m=s.money;
 const label=p=>p==='buy'?'Purchase':p.startsWith('in:')?(p==='in:Paycheck'?'Paycheck':'Money in'):p.startsWith('bill:')?'Bill: '+p.slice(5):placeName(p);
 return card('New from your bank',h`${TX.items?(TX.items.length?TX.items.map(x=>item(x.desc,day(x.date)+' · '+label(x.from)+' → '+label(x.to)+(x.logged?' · may already be recorded':''),money(x.amount),call('txOpen',x.k))):empty('Nothing waiting.')):empty('Check what posted in the last 14 days. Recording here never changes a balance.')}
 ${TX.errors.map(e=>h`<div class="warn">${e}</div>`)}
 <button class="secondary" ${TX.busy?'disabled':''} data-f="${call('txCheck')}">${TX.busy?'Checking…':'Check for new transactions'}</button>`)}
const V={
chat(){const s=S.snap;if(!s.money||!s.money.on)return startCard(s.money);
 if(!s.chat||!s.chat.ready)return card('Chat is off',empty('Add your Gemini key in Settings, Keys on this device.'));
 return h`<section class="card"><div class="row"><h2>Chat</h2>${C.log.length?h`<button class="link" data-f="${call('chatClear')}">Clear</button>`:''}</div>
 ${C.log.length?C.log.map((x,i)=>h`<div class="msg ${x.role}">${x.text}</div>${(x.proposals||[]).map((p,j)=>h`<div class="prop"><b>${p.text}</b>${p.effect.map(e=>h`<small>${e}</small>`)}${p.state?h`<small>${p.state}</small>`:h`<div class="two"><button class="primary" data-f="${call('chatSave',i,j)}">Save</button><button class="secondary" data-f="${call('chatDrop',i,j)}">Cancel</button></div>`}</div>`)}`):empty('Try: "20 at Fry\'s", "what bills are unpaid?", "checking is 150", or "Cash App Borrow is now due Jan 15".')}
 ${C.busy?empty('Thinking…'):''}</section>
 <form id="chatf" class="chatbar"><input id="chatin" aria-label="Message" autocomplete="off" maxlength="500" placeholder="Tell or ask" value="${C.draft}"><button class="primary" ${C.busy?'disabled':''}>Send</button></form>
 ${empty('Your balances, bills and recent entries are sent to Google Gemini to answer.')}`},
home(){const s=S.snap,m=s.money,hb=s.habits,on=m&&m.on;return h`
 ${on?h`<button class="card hero" data-f="${call('setBal','acct:Checking')}"><span class="muted">Left to spend (checking)</span><span class="amount ${m.checking.balance<0?'bill':'money'}">${money(m.checking.balance)}</span><span class="link">Tap to correct</span></button>
 <div class="two"><button class="card" data-f="${call('setBal','acct:Savings')}"><span class="muted">Bill money (savings)</span><span class="amount small">${money(m.savings.balance)}</span></button><button class="card" data-f="${call('setBal','acct:Cash App')}"><span class="muted">Cash App balance</span><span class="amount small">${money(m.cash.balance)}</span></button></div>
 <button class="primary" data-f="${call('move')}">Move money</button>
 <div class="two"><button class="secondary" data-f="${call('spend')}">+ Purchase</button><button class="secondary" data-f="${call('scan')}">Scan receipt</button></div>
 <div class="two"><button class="secondary" data-f="${call('add')}">+ Add other</button><button class="secondary" data-f="${call('upload')}">Upload doc or screenshot</button></div>
 ${card('Bills',h`<p class="muted">${m.unpaidTotal?money(m.unpaidTotal)+' not paid yet':'All paid'}</p>${billRows(m)}`)}
 ${(s.debtDue||[]).some(x=>x.days<=14)?card('Debt payments coming',s.debtDue.filter(x=>x.days<=14).map(x=>item(x.name,dueText(x),money(x.amount),call('debt',x.name),x.days<=2?'due':''))):''}
 ${card('What I owe',h`<p><span class="amount small debt">${money(m.owedTotal)}</span></p>`,['See all',call('go','money')])}`:h`${startCard(m)}<div class="two"><button class="secondary" data-f="${call('add')}">+ Add other</button><button class="secondary" data-f="${call('upload')}">Upload doc or screenshot</button></div>`}
 ${card("Today's habits",hb.list.length?h`<div class="chips">${hb.list.map(x=>h`<button class="pill ${x.days.includes(hb.today)?'on':''}" aria-pressed="${x.days.includes(hb.today)}" data-f="${call('habit',x.name)}">${x.name} · ${x.count} this week</button>`)}</div>`:empty('No habits set. Add them in Settings.'))}`},
money(){const s=S.snap,m=s.money;if(!m||!m.on)return startCard(m);return h`
 <button class="primary" data-f="${call('move')}">Move money</button>
 ${txCard(s)}
 ${card('Recent moves',moveRows(m,30))}
 ${card('What I owe · '+money(m.owedTotal),m.owes.map(d=>item(d.name,due(s,d.name)?dueText(due(s,d.name)):'Tap to pay or correct',money(d.balance),call('debt',d.name))),['Add',call('addDebt')])}
 ${card('Bills this round',billRows(m))}
 ${card('Bill list · '+money(s.monthlyBills)+' a month',s.bills.map(b=>item(b.name,'Day '+b.dueDay+' · '+b.paidWith+(b.autopay?' · autopay':''),money(b.amount),call('editBill',b.name))),['Add',call('editBill','')])}
 ${card('Incoming expenses',s.comingCosts.length?s.comingCosts.map(c=>item(c.name,'Due '+day(c.due),money(c.amount),call('comingItem',c.name))):empty('None.'),['Add',call('coming')])}
 ${feedCard(s)}`},
calendar(){const a=S.snap.appointments.filter(x=>x.date);return h`
 <div class="two"><button class="primary" data-f="${call('appt',0)}">+ Appointment</button><button class="secondary" data-f="${call('upload')}">From a screenshot</button></div>
 ${card('Scheduled',a.length?a.map(apptRow):empty('Nothing scheduled.'))}`},
lists(){const r=S.snap.appointments.filter(x=>x.category==='Reminder'||!x.date),n=S.snap.needs;return h`
 <div class="two"><button class="primary" data-f="${call('reminder')}">+ Reminder</button><button class="secondary" data-f="${call('note')}">+ Note</button></div>
 ${card('Reminders',r.length?r.map(apptRow):empty('No reminders.'))}
 ${card('Notes',n.length?n.map(x=>item(x.item,'','›',call('noteItem',x.row))):empty('No notes.'))}`},
health(){const d=S.healthData;if(!d&&!S.healthLoading&&!S.healthError)loadHealth();return h`
 <div class="two"><button class="primary" data-f="${call('health')}">+ Log entry</button><button class="secondary" data-f="${call('profile')}">Edit profile</button></div>
 ${d?healthView(d):card('History',empty(S.healthError||'Loading…'),S.healthError?['Try again',call('go','health')]:undefined)}
 ${hhCard()}`},
settings(){const s=S.snap.settings,m=S.snap.money,t=(l,sub,f)=>item(l,sub,'›',f);return h`
 <button class="link back" data-f="${call('go','home')}">‹ Home</button>
 ${m?card('Money',[t('Reset starting balances','Re-enter every balance',call('setup'))]):''}
 ${card('Lists',[t('Spending categories',s.categories.join(', '),call('list','categories','Categories')),t('Habits',s.habits.join(', '),call('list','habits','Habits'))])}
 ${card('Sharing',[t("Brittany's health link",s_bexp()?'Her token expires '+s_bexp():'Make her read-only link',call('shareLink'))])}
 ${card('This device',[t('Keys on this device','GitHub token'+(S.exp?' (expires '+S.exp+')':'')+', Gemini, calendar',call('keys')),t('Add my phone','Shows a code to scan',call('addPhone')),t('Refresh now','Data as of '+S.snap.asOf.replace('T',' '),call('reload')),t('Disconnect this device','Removes the token and saved data',call('logout'))])}`}
};
function feedCard(s){const f=s.feed;if(!f)return'';const ready=f.plaidReady||f.simplefinReady;
 if(!ready)return card('Bank check (optional)',empty('Off. Everything works by hand. To turn it on, add the SimpleFIN secret to the life-hub-data repo (see README).'));
 return card('Bank check (optional)',h`
 ${f.accounts.map(a=>item(a.name+(a.mask?' ·'+a.mask:''),a.source+' · '+(a.place?'matched to '+a.place.slice(a.place.indexOf(':')+1):'tap to match')+(a.asOf?' · '+asOfText(a.asOf):''),money(a.balance),call('feedAccount',a.key)))}
 ${f.errors.map(e=>h`<div class="warn">${e}</div>`)}
 ${f.at?empty('Read '+f.at+'. Matched accounts update about every 4 hours (5 and 9 AM, 1, 5 and 9 PM). Each bank sends new data on its own schedule, often once a day.'+(bankAge(f)?' Bank data as of '+bankAge(f).text+'.':'')):''}
 <button class="secondary" data-f="${call('feedRefresh')}">Check bank balances</button>
 ${f.plaidReady?h`<button class="secondary" data-f="${call('feedConnect')}">Connect a bank with Plaid (${f.plaidConnections} of 10 used)</button>`:''}
 ${f.pending?h`<button class="primary" data-f="${call('feedFinish')}">Finish Plaid connection</button>`:''}`)}
function healthView(d){return h`
 ${card('Profile',d.profile.length?d.profile.map(p=>h`<div class="line col"><small>${p.field}</small><span>${p.value}</span>${p.notes?h`<small>${p.notes}</small>`:''}</div>`):empty('Empty.'))}
 ${card('Medical appointments',d.appointments.length?d.appointments.map(a=>h`<div class="line col"><span>${a.item}</span><small>${day(a.date)} ${a.time}</small></div>`):empty('None.'))}
 ${card('Last 30 days',d.log.length?d.log.map(l=>h`<div class="line col"><span>${l.item}${l.value!==''?': '+l.value:''}</span><small>${day(l.date)} · ${l.type}${l.notes?' · '+l.notes:''}</small></div>`):empty('Nothing logged.'))}`}
// Health Hub's labs, weight, BP and weekly summary, from the copy it writes for Brittany's page (this token can read that repo).
function hhCard(){const x=S.hh;if(!x)return'';if(x.error)return card('From Health Hub',empty(x.error));
 const log=(x.log||[]).slice(0,25);
 return card('From Health Hub',h`${log.length?log.map(l=>h`<div class="line col"><span>${l.item}${l.value!==''?': '+l.value:''}</span><small>${day(l.date)}${l.notes?' · '+l.notes:''}</small></div>`):empty('Nothing in the last 30 days.')}
 ${empty('Labs, weight and BP from Health Hub, last 30 days. Updated '+String(x.asOf||'').replace('T',' ')+'. Add or fix them in Health Hub.')}`)}
async function loadHH(){try{const r=await fetch('https://api.github.com/repos/'+CFG_OWNER+'/'+SHARE_REPO+'/contents/health-assistant.json',{cache:'no-store',headers:{Authorization:'Bearer '+S.token,Accept:'application/vnd.github.raw+json'}});
 S.hh=r.ok?await r.json():r.status===404?null:{error:'Couldn\'t load Health Hub data (HTTP '+r.status+').'}}catch(e){S.hh=S.hh||null}if(tab==='health')render()}
async function loadHealth(){S.healthLoading=true;S.healthError='';loadHH();try{S.healthData=await ask('healthView',{})}catch(e){S.healthError=navigator.onLine?e.message:"Couldn't load. Try again when online."}S.healthLoading=false;if(tab==='health')render()}
const C={log:[],draft:'',busy:false};
async function chatSend(){const text=C.draft.trim();if(!text||C.busy)return;if(!navigator.onLine)return toast('Chat needs a connection',true);
 if(S.queue.length)return toast('Wait for pending updates to send first',true);
 const history=C.log.map(x=>({role:x.role,text:x.text+(x.proposals||[]).map(p=>' ['+p.text+(p.state?': '+p.state:'')+']').join('')}));
 C.log.push({role:'user',text});C.draft='';C.busy=true;render();
 try{const r=await ask('chat',{text,history});C.log.push({role:'bot',text:r.reply,proposals:r.proposals})}catch(e){C.log.push({role:'bot',text:e.message||'No connection. Try again.'});C.draft=text}
 C.busy=false;render();chatBottom()}
document.addEventListener('input',e=>{if(e.target.id==='chatin')C.draft=e.target.value});
document.addEventListener('submit',e=>{if(e.target.id==='chatf'){e.preventDefault();chatSend()}});
const chatBottom=()=>{const w=$('#chatwin');w.scrollTop=w.scrollHeight};
const nav={
chatShow(){chatOpen=true;render();chatBottom()},
chatHide(){chatOpen=false;render()},
chatSave(i,j){const p=C.log[i].proposals[j];if(p.state)return;p.state='Sent to save';
 // older cards were worked out from older balances
 C.log.forEach(x=>(x.proposals||[]).forEach(q=>{if(!q.state&&q.action==='setBalance'&&p.action==='move')q.state='Expired: ask again'}));
 act(p.action,p.data,p.text)},
chatDrop(i,j){C.log[i].proposals[j].state='Cancelled';render()},
chatClear(){C.log=[];render()},
upload(){docPick()},
go(t){tab=t;if(t==='health'){S.healthData=null;S.healthError=''}render();scrollTo(0,0)},
add(){openSheet('Add',h`<div class="stack">${[['income','Money in'],['appt','Appointment'],['reminder','Reminder'],['note','Note'],['health','Health entry'],['coming','Incoming expense'],['scan','Scan receipt'],['upload','Upload doc or screenshot']].map(x=>h`<button class="secondary" data-f="${x[0]==='appt'?call('appt',0):call(x[0])}">${x[1]}</button>`)}</div>`)},
habit(name){if(S.queue.some(q=>q.action==='checkHabit'&&q.data.habit===name))return;act('checkHabit',{habit:name,date:iso()},name)},
send(){flush()},
retry(i){const f=S.failed.splice(i,1)[0];act(f.action,f.data,f.label)},
discard(i){S.failed.splice(i,1);save();render()},
reload(){refresh(true)},
async addPhone(){if(typeof qrcode==='undefined'){try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='qr.js';s.onload=ok;s.onerror=no;document.head.appendChild(s)})}catch(e){return toast("Couldn't load the code maker",true)}}
 const q=qrcode(0,'M');q.addData(setupLink());q.make();
 openSheet('Add my phone',h`<p class="muted">Point your phone camera at this code. It signs the phone in to your Life Hub, so don't screenshot or share it.</p><div class="qr">${new Raw(q.createSvgTag({cellSize:4,margin:16,scalable:true}))}</div><button class="secondary" data-f="${call('copyLink')}">Copy setup link</button><p class="muted">iPhone: after adding the app to your home screen, paste this link into it if it asks.</p>`)},
copyLink(){navigator.clipboard.writeText(setupLink()).then(()=>toast('Link copied'),()=>toast("Couldn't copy the link",true))},
logout(){confirmDo('Disconnect','Unsent updates on this device are lost.','Disconnect',()=>{['token','exp','gem','calk','health','snap','queue','failed'].forEach(k=>store.set(k,null));resetWorker();location.reload()})},
keys(){form({title:'Keys on this device',note:'Stored on this device only. Leave a box as it is to keep it.',fields:[{n:'token',l:'GitHub token (life-hub-data + brittany-share)',t:'password',v:S.token||''},{n:'exp',l:'Token expires on',t:'date',v:S.exp||''},{n:'gem',l:'Gemini API key (chat and receipts)',t:'password',v:S.gem||''},{n:'calk',l:'Calendar key',t:'password',v:S.calk||''}],
 submit:d=>{if(!d.token)throw new Error('GitHub token is required');setKeys(d);toast('Keys saved');refresh(true)}})},
shareLink(){form({title:"Brittany's health link",note:'Make a fine-grained token for her first: read-only, brittany-share only (see README). Paste it here. It is not saved anywhere; only its expiry date is kept for the reminder.',fields:[{n:'tk',l:'Her token',t:'password',req:1},{n:'exp',l:'Token expires on',t:'date',req:1}],ok:'Make link',
 submit:async d=>{const link=location.origin+location.pathname.replace(/[^/]*$/,'')+'health.html#t='+encodeURIComponent(d.tk)+'&e='+d.exp;act('setShareExpiry',{exp:d.exp},"Brittany's link expiry");
  if(typeof qrcode==='undefined')await new Promise((ok,no)=>{const s=document.createElement('script');s.src='qr.js';s.onload=ok;s.onerror=no;document.head.appendChild(s)});
  const q=qrcode(0,'M');q.addData(link);q.make();S.lastShare=link;
  setTimeout(()=>openSheet("Brittany's link",h`<p class="muted">Send her this link privately, or let her scan the code. It shows only her health page.</p><div class="qr">${new Raw(q.createSvgTag({cellSize:4,margin:16,scalable:true}))}</div><button class="secondary" data-f="${call('copyShare')}">Copy her link</button>`),50);}})},
copyShare(){navigator.clipboard.writeText(S.lastShare||'').then(()=>toast('Link copied'),()=>toast("Couldn't copy the link",true))}
};
document.addEventListener('click',e=>{if(e.target.closest('[data-close]')||e.target.id==='sheet')return closeSheet();
 const b=e.target.closest('[data-f]');if(!b)return;const[fn,...a]=JSON.parse(b.dataset.f);
 if(b.closest('#sheet'))closeSheet();(nav[fn]||F[fn]).apply(F,a)});

function setupScreen(){return h`<section class="card"><h2>Connect this device</h2><p class="muted">Open your setup link, or paste it (or your GitHub token) here. It is stored on this device only.</p>
 <form id="setup"><label for="tk">Setup link or token<input id="tk" type="password" autocomplete="off" required></label><button class="primary">Connect</button></form></section>`}
function render(){const m=$('#main');if(!m)return;
 $('#date').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})+(S.loading?' · updating…':'');
 $('#nav').hidden=$('#gear').hidden=!S.token;
 if(!S.token||!S.snap)chatOpen=false;
 $('#fab').hidden=!S.token||!S.snap||chatOpen;
 const w=$('#chatwin');w.hidden=!chatOpen;
 w.innerHTML=chatOpen?h`<button class="link back" data-f="${call('chatHide')}">‹ Close chat</button>${banners()}${V.chat()}`:'';
 if(!S.token){m.innerHTML=setupScreen();$('#setup').onsubmit=e=>{e.preventDefault();connect($('#tk').value)};return}
 if(!S.snap){m.innerHTML=h`${S.error?h`<div class="warn">${S.error}</div><button class="primary" data-f="${call('reload')}">Try again</button><button class="secondary" data-f="${call('logout')}">Use a different token</button>`:h`<p class="muted">Loading your Life Hub…</p>`}`;return}
 m.innerHTML=h`${banners()}${V[tab]()}`;
 $('#nav').innerHTML=TABS.map(t=>h`<button class="${tab===t[0]?'on':''}" data-f="${call('go',t[0])}">${t[1]}</button>`).join('')}
// Setup link: #t=<GitHub token>&e=<expiry YYYY-MM-DD>&g=<Gemini key>&k=<calendar key>. Treat it like a password.
const setupLink=()=>location.origin+location.pathname+'#t='+encodeURIComponent(S.token)+(S.exp?'&e='+S.exp:'')+(S.gem?'&g='+encodeURIComponent(S.gem):'')+(S.calk?'&k='+encodeURIComponent(S.calk):'');
function setKeys(d){['token','exp','gem','calk'].forEach(k=>{if(d[k]!==undefined){S[k]=d[k]||null;store.set(k,S[k])}});resetWorker()}
function connect(text){const m=String(text).trim(),p=k=>{const x=(m.match(new RegExp('[#&]'+k+'=([^&]+)'))||[])[1];return x?decodeURIComponent(x):''},t=p('t')||(/[#&=]/.test(m)?'':m);
 if(!t)return;setKeys({token:t,exp:p('e')||S.exp||'',gem:p('g')||S.gem||'',calk:p('k')||S.calk||''});S.error='';render();refresh(true)}

// Setup link (#t=…) and home-screen shortcuts (#spend, #income, #bank)
function route(){const x=location.hash.slice(1);if(!x)return;history.replaceState(null,'',location.pathname);
 if(x.startsWith('t='))return connect('#'+x);
 if(S.token&&S.snap){if(x==='bank')return nav.go('money');if(x==='upload')return openSheet('Upload a document',h`<p class="muted">A PDF, a screenshot or photos (up to 6). Nothing is saved until you check it.</p><button class="primary" data-f="${call('upload')}">Pick a file</button>`);if(x==='shared')return docShared();if(x.startsWith('appt='))return docApptLink(x.slice(5));if(x==='settings')return nav.go('settings');const o={keys:'keys',phone:'addPhone',brittany:'shareLink'}[x];if(o){nav.go('settings');return nav[o]()}const f={spend:'spend',income:'income'}[x];if(f&&S.snap.money&&S.snap.money.on)F[f]()}}
addEventListener('hashchange',route);
addEventListener('online',()=>{flush().then(()=>refresh())});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){flush().then(()=>refresh());}});
render();route();flush().then(()=>refresh());
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
