// Screens
const TABS=[['home','Home'],['money','Money'],['calendar','Calendar'],['health','Health'],['lists','Lists']];
let tab='home';
const card=(title,body,action)=>h`<section class="card"><div class="row"><h2>${title}</h2>${action?h`<button class="link" data-f="${action[1]}">${action[0]}</button>`:''}</div>${body}</section>`;
const empty=t=>h`<p class="muted">${t}</p>`;
const bar=(pct,cls,label)=>h`<div class="bar" role="img" aria-label="${label}"><div class="${cls}" style="width:${Math.max(2,Math.min(100,pct||0))}%"></div></div>`;
const item=(main,sub,right,f,cls)=>h`<button class="item ${cls||''}" ${f?new Raw('data-f="'+esc(f)+'"'):new Raw('disabled')}><span>${main}<small>${sub}</small></span><b>${right}</b></button>`;
const call=(...a)=>JSON.stringify(a);

function banners(){const s=S.snap;return h`
 ${S.error?h`<div class="warn">${S.error}</div>`:''}
 ${S.queue.length?h`<div class="info">${S.queue.length} pending: ${S.queue.map(q=>q.label).join(', ')}. Totals below don't include ${S.queue.length>1?'them':'it'} yet. <button class="link" data-f="${call('send')}">Send now</button></div>`:''}
 ${S.failed.map((f,i)=>h`<div class="warn"><b>${f.label} did not save cleanly.</b> ${f.why}<br><button class="link" data-f="${call('retry',i)}">Resend</button> <button class="link" data-f="${call('discard',i)}">Dismiss</button></div>`)}
 ${tab==='home'?s.warnings.map(w=>h`<div class="warn">${w}</div>`):''}`}
function prompts(){const s=S.snap,queued=new Set(S.queue.map(q=>q.data.name||q.action));return s.prompts.map((p,i)=>queued.has(p.kind==='payday'?'payday':p.name)?'':h`<section class="card prompt"><p>${p.message}</p><div class="two">${p.kind==='payday'?h`<button class="primary" data-f="${call('payday',p.data.date,p.amount)}">Enter paycheck</button>`:h`<button class="primary" data-f="${call('yes',i)}">Yes</button><button class="secondary" data-f="${call('no',i)}">Not now</button>`}</div></section>`)}

function payButtons(s){const p=s.paycheck,np=s.nextPayday,early=np&&np.daysAway<=4,unpaid=!p.hold&&(p.direct.some(b=>b.amount&&!b.paid)||(p.billsCard.amount&&!p.billsCard.paid));
 return h`${p.actual===null?h`<button class="primary" data-f="${call('payday',p.payDate,p.expected)}">Payday</button>`:h`${early?h`<button class="primary" data-f="${call('payday',np.date,np.expected)}">Next paycheck landed</button>`:''}${unpaid?h`<button class="${early?'secondary':'primary'}" data-f="${call('allPaid')}">Mark all bills paid</button>`:''}<button class="secondary" data-f="${call('fixPay')}">Fix paycheck amount</button>`}`}

function billRow(p,b,name,sub){const note=p.hold&&!b.paid?(b.covered?'Paid from the last check · ':'Held · '):'';
 return item((b.paid?'✓ ':'')+name,note+sub,money(b.amount),call('bill',name),b.paid?'paid':'')}

const V={
home(){const s=S.snap,p=s.paycheck,ef=s.emergencyFund,df=s.debtFree,hb=s.habits;return h`
 ${prompts()}
 <button class="card hero" data-f="${call('go','paycheck')}"><span class="muted">Left to spend until payday</span><span class="amount ${p.actuallyLeft<0?'bill':'money'}">${money(p.actuallyLeft)}</span>
 <span class="chips">${s.nextPayday?h`<span class="tag green">Payday in ${s.nextPayday.daysAway} days</span><span class="tag">About ${money(s.perDay)} a day</span>`:''}</span><span class="link">See this paycheck's bill split</span></button>
 <div class="two"><button class="primary" data-f="${call('spend')}">+ Spending</button><button class="secondary" data-f="${call('add')}">+ Add other</button></div>
 ${s.sweep.due?card('Day before payday',h`<p>${money(s.sweep.amount)} is left. Move it to your emergency fund?</p><button class="primary" data-f="${call('savings')}">Move leftover</button>`):''}
 ${card('Bills due soon',s.billsDue14.length?s.billsDue14.slice(0,5).map(b=>item(b.name,day(b.nextDue)+' · '+b.paidWith,money(b.amount),'',b.daysUntil<=2?'due':'')):empty('Nothing due in the next 14 days.'),['All',call('go','money')])}
 ${card("Today's habits",hb.list.length?h`<div class="chips">${hb.list.map(x=>h`<button class="pill ${x.days.includes(hb.today)?'on':''}" aria-pressed="${x.days.includes(hb.today)}" data-f="${call('habit',x.name)}">${x.name} · ${x.count} this week</button>`)}</div>`:empty('No habits set. Add them in Settings.'))}
 ${card('Emergency fund',h`<p><span class="amount small">${money(ef.saved)}</span> <span class="muted">of ${money(ef.goal)}</span></p>${bar(ef.goal?ef.saved/ef.goal*100:0,'g','Emergency fund progress')}`,['Add',call('savings')])}
 ${card('Coming costs',s.comingCosts.length?s.comingCosts.map(c=>item(c.name,'Due '+day(c.due)+(c.perCheck?' · '+money(c.perCheck)+' per check':''),money(c.needed)+' to go',call('comingItem',c.name))):empty('Nothing coming up.'),['Add',call('coming')])}
 ${card('Debt',h`<p><span class="amount small debt">${money(s.debtTotal)}</span></p><p class="muted">${df.date?'Debt-free by '+df.date+' at '+money(df.perMonth)+' a month':df.note}</p>`)}`},
paycheck(){const s=S.snap,p=s.paycheck,np=s.nextPayday;const rows=[['Expected pay',p.expected],['Actual pay',p.actual],['Bills set aside',-p.billsSetAside],['Extra debt',-p.extraDebt],['Savings planned',-p.savingsPlanned],['Money in (not pay)',p.moneyIn],['Spent',-p.spent],['To savings',-p.toSavings]].filter(r=>r[1]!==null&&(r[1]!==0||r[0]==='Spent'));return h`
 <button class="link back" data-f="${call('go','home')}">‹ Home</button>
 ${prompts()}
 ${card('Check of '+day(p.payDate),h`<p class="amount ${p.actuallyLeft<0?'bill':'money'}">${money(p.actuallyLeft)}</p><p class="muted">left to spend${p.started!==p.payDate?' · landed early '+day(p.started):''}</p>${rows.map(r=>h`<div class="line"><span>${r[0]}</span><span>${money(r[1])}</span></div>`)}${p.notes?empty(p.notes):''}${payButtons(s)}`)}
 ${card(p.hold?'Held for bills · '+money(p.held):'Pay these',h`${p.hold?h`<p class="muted">This stays in your account. Bills are paid from the next check.</p>`:''}${p.direct.map(b=>b.amount||b.paid||b.covered?billRow(p,b,b.name,(b.autopay?'Autopay · ':'')+'next '+day(b.nextDue)):item(b.name,'Nothing from this check',money(0),''))}${billRow(p,p.billsCard,'Bills card',p.billsCard.bills.join(', '))}`)}
 ${np?card('Next payday',h`<p>${day(np.date)} · expected ${money(np.expected)}</p>`):''}`},
money(){const s=S.snap,r=s.recent;return h`
 <div class="two"><button class="primary" data-f="${call('bankCheck')}">Bank balance check</button><button class="secondary" data-f="${call('income')}">+ Money in</button></div>
 ${s.accounts.length?card('Accounts',s.accounts.map(a=>item(a.name,'Checked '+day(a.checkedAt),'about '+money(a.estimatedNow),call('bankCheck')))):''}
 ${card('Recent spending',r.spending.length?r.spending.map((e,i)=>item(e.values[2],day(e.values[0])+' · '+e.values[3]+' · '+e.values[5],money(e.values[1]),call('undo','spending',i))):empty('Nothing logged yet.'),['Add',call('spend')])}
 ${s.targets.length?card('This check by category',s.targets.map(t=>h`<div class="line"><span>${t.category}</span><span class="${t.target&&t.left<0?'bill':''}">${money(t.spent)}${t.target?' of '+money(t.target):''}</span></div>${t.target?bar(t.spent/t.target*100,t.left<0?'p':'g',t.category):''}`),['Targets',call('targets')]):card('Spending targets',empty('None yet.'),['Set',call('targets')])}
 ${r.moneyIn.length?card('Recent money in',r.moneyIn.map((e,i)=>item(e.values[2],day(e.values[0]),money(e.values[1]),call('undo','moneyIn',i)))):''}
 ${card('Recent payments',r.payments.length?r.payments.map((e,i)=>item(e.values[2],day(e.values[0])+' · '+e.values[1],money(e.values[3]),call('undo','payments',i))):empty('No payments yet.'))}
 ${card('Debts · '+money(s.debtTotal),s.debts.map(d=>{const q=s.debtPayments.find(x=>x.name===d.name);return item(d.name,q?money(q.amount)+' '+q.every+', next '+day(q.next):'No schedule',money(d.balance),call('debt',d.name))}),['Add',call('addDebt')])}
 ${card('Bills · '+money(s.monthlyBills)+' a month',s.bills.map(b=>item(b.name,'Day '+b.dueDay+' · '+b.paidWith+(b.autopay?' · autopay':''),money(b.amount),call('editBill',b.name))),['Add',call('editBill','')])}
 ${card('Coming costs',s.comingCosts.length?s.comingCosts.map(c=>item(c.name,'Due '+day(c.due),money(c.saved)+' / '+money(c.amount),call('comingItem',c.name))):empty('None.'),['Add',call('coming')])}`},
calendar(){const a=S.snap.appointments,row=x=>item(x.item,[x.date?day(x.date):'',x.time,x.category,x.date&&!x.onCalendar?'NOT on calendar':''].filter(Boolean).join(' · '),'›',call('appt',x.row),x.date&&x.date<iso()?'due':'');return h`
 <button class="primary" data-f="${call('appt',0)}">+ Appointment or to-do</button>
 ${card('Scheduled',a.some(x=>x.date)?a.filter(x=>x.date).map(row):empty('Nothing scheduled.'))}
 ${card('To-do',a.some(x=>!x.date)?a.filter(x=>!x.date).map(row):empty('Nothing waiting.'))}`},
lists(){const n=S.snap.needs,row=x=>item(x.item,[x.for,x.status==='Planned'?'Saving for it':''].filter(Boolean).join(' · '),x.cost==null?'›':money(x.cost),call('needItem',x.row));return h`
 <button class="primary" data-f="${call('need')}">+ Add to list</button>
 ${['Need','Want'].map(k=>card(k+'s',n.some(x=>x.kind===k)?n.filter(x=>x.kind===k).map(row):empty('Nothing here.')))}`},
health(){const d=S.healthData;if(S.health&&!d&&!S.healthLoading)loadHealth();return h`
 <div class="two"><button class="primary" data-f="${call('health')}">+ Log entry</button><button class="secondary" data-f="${call('profile')}">Edit profile</button></div>
 ${S.health?(d?healthView(d):card('History',empty(S.healthError||'Loading…'),['Change key',call('healthKey')])):card('History',empty('New entries save to your sheet. To read them here, add your health link once.'),['Add link',call('healthKey')])}`},
settings(){const s=S.snap.settings,t=(l,sub,f)=>item(l,sub,'›',f);return h`
 <button class="link back" data-f="${call('go','home')}">‹ Home</button>
 ${card('Money',[t('Regular pay','Expected amount on each check',call('regularPay')),t('Spending targets','Per check',call('targets')),t('Emergency fund goal',money(S.snap.emergencyFund.goal),call('goal')),
  t('Ask to move leftover money',s.leftoverSweep?'On':'Off',call('toggle','leftoverSweep')),t('Savings leave checking',s.savingsLeaveBank?'On':'Off',call('toggle','savingsLeaveBank'))])}
 ${card('Lists',[t('Spending categories',s.categories.join(', '),call('list','categories','Categories')),t('Reasons',s.reasons.join(', '),call('list','reasons','Reasons')),t('Habits',s.habits.join(', '),call('list','habits','Habits'))])}
 ${card('This device',[t('Refresh now','Data as of '+S.snap.asOf.replace('T',' '),call('reload')),t('Health history key',S.health?'Saved':'Not set',call('healthKey')),t('Disconnect this device','Removes the token and saved data',call('logout'))])}`}
};
function healthView(d){return h`
 ${card('Profile',d.profile.length?d.profile.map(p=>h`<div class="line col"><small>${p.field}</small><span>${p.value}</span>${p.notes?h`<small>${p.notes}</small>`:''}</div>`):empty('Empty.'))}
 ${card('Medical appointments',d.appointments.length?d.appointments.map(a=>h`<div class="line col"><span>${a.item}</span><small>${day(a.date)} ${a.time}</small></div>`):empty('None.'))}
 ${card('Last 30 days',d.log.length?d.log.map(l=>h`<div class="line col"><span>${l.item}${l.value!==''?': '+l.value:''}</span><small>${day(l.date)} · ${l.type}${l.notes?' · '+l.notes:''}</small></div>`):empty('Nothing logged.'))}`}
async function loadHealth(){S.healthLoading=true;S.healthError='';try{const j=await http(API+'?health='+encodeURIComponent(S.health));if(j.ok)S.healthData=j.data;else S.healthError=j.error}catch(e){S.healthError="Couldn't load. Try again when online."}S.healthLoading=false;if(S.healthData||S.healthError){if(tab==='health')$('#main').innerHTML=banners()+(S.healthData?V.health():card('History',empty(S.healthError),['Change key',call('healthKey')]))}}

const nav={
go(t){tab=t;if(t==='health'){S.healthData=null;S.healthError=''}render();scrollTo(0,0)},
add(){openSheet('Add',h`<div class="stack">${[['income','Money in'],['appt','Appointment or to-do'],['need','Need or want'],['health','Health entry'],['coming','Coming cost'],['bankCheck','Bank balance check']].map(x=>h`<button class="secondary" data-f="${x[0]==='appt'?call('appt',0):call(x[0])}">${x[1]}</button>`)}</div>`)},
habit(name){if(S.queue.some(q=>q.action==='checkHabit'&&q.data.habit===name))return;act('checkHabit',{habit:name,date:iso()},name)},
yes(i){const p=S.snap.prompts[i];act(p.action,p.data||{name:p.name,amount:p.amount,forCheck:S.snap.paycheck.payDate},p.name)},
no(i){const p=S.snap.prompts[i];act('dismissPrompt',{name:p.name},'Not now: '+p.name)},
toggle(k){act('setSetting',{key:k,value:!S.snap.settings[k]},'Setting')},
send(){flush()},
retry(i){const f=S.failed.splice(i,1)[0];act(f.action,f.data,f.label)},
discard(i){S.failed.splice(i,1);save();render()},
reload(){refresh(true)},
logout(){confirmDo('Disconnect','Unsent updates on this device are lost.','Disconnect',()=>{['token','health','snap','queue','failed'].forEach(k=>store.set(k,null));location.reload()})}
};
document.addEventListener('click',e=>{if(e.target.closest('[data-close]')||e.target.id==='sheet')return closeSheet();
 const b=e.target.closest('[data-f]');if(!b)return;const[fn,...a]=JSON.parse(b.dataset.f);
 if(b.closest('#sheet'))closeSheet();(nav[fn]||F[fn]).apply(F,a)});

function setupScreen(){return h`<section class="card"><h2>Connect this device</h2><p class="muted">Open your setup link, or paste it (or your app token) here. It is stored on this device only.</p>
 <form id="setup"><label for="tk">Setup link or token<input id="tk" type="password" autocomplete="off" required></label><button class="primary">Connect</button></form></section>`}
function render(){const m=$('#main');if(!m)return;
 $('#date').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'})+(S.loading?' · updating…':'');
 $('#nav').hidden=$('#gear').hidden=!S.token;
 if(!S.token){m.innerHTML=setupScreen();$('#setup').onsubmit=e=>{e.preventDefault();connect($('#tk').value)};return}
 if(!S.snap){m.innerHTML=h`${S.error?h`<div class="warn">${S.error}</div><button class="primary" data-f="${call('reload')}">Try again</button><button class="secondary" data-f="${call('logout')}">Use a different token</button>`:h`<p class="muted">Loading your Life Hub…</p>`}`;return}
 m.innerHTML=h`${banners()}${V[tab]()}`;
 $('#nav').innerHTML=TABS.map(t=>h`<button class="${tab===t[0]?'on':''}" data-f="${call('go',t[0])}">${t[1]}</button>`).join('')}
function connect(text){const m=String(text).trim(),t=(m.match(/[#&]t=([^&]+)/)||[])[1]||m,hk=(m.match(/[#&]h=([^&]+)/)||[])[1];
 if(!t)return;S.token=decodeURIComponent(t);store.set('token',S.token);if(hk){S.health=decodeURIComponent(hk);store.set('health',S.health)}S.error='';render();refresh(true)}

// Setup link (#t=…) and home-screen shortcuts (#spend, #income, #bank)
function route(){const x=location.hash.slice(1);if(!x)return;history.replaceState(null,'',location.pathname);
 if(x.startsWith('t='))return connect('#'+x);
 if(S.token&&S.snap){const f={spend:'spend',income:'income',bank:'bankCheck'}[x];if(f)F[f]()}}
addEventListener('hashchange',route);
addEventListener('online',()=>{flush().then(()=>refresh())});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){flush().then(()=>refresh());}});
render();route();flush().then(()=>refresh());
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
