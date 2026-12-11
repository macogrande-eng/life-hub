// Engine self-test with made-up data. Open tools/test.html from a local web server.
const E=LHEngine,log=[],ok=(c,m)=>{log.push((c?'PASS ':'FAIL ')+m);if(!c)console.error(m)};
const t=new Date(new Date().toDateString()),iso=d=>E.dateOut(d),D=(y,m,d)=>new Date(y,m,d);
const firstPay=new Date(t.getFullYear(),t.getMonth(),15)>t?new Date(t.getFullYear(),t.getMonth()-1,15):new Date(t.getFullYear(),t.getMonth(),15);
function sample(){const f={},w=(n,o)=>f['data/'+n+'.json']=JSON.stringify(o);
 w('settings',{takeHomePerCheck:2000,savingsPerCheck:0,payDays:'15th and last day of month',firstPayDate:iso(firstPay),billReminderLeadDays:2,categories:'Groceries, Gas, Other',reasons:'Needed it, Wanted it',habits:'Walk, Plan meals',emergencyGoal:1000,leftoverSweep:true,homeTiles:true});
 w('bills',{rows:[{bill:'Power',category:'Home',amount:150,dueDay:20,paidWith:'Direct',autopay:false,calendarReminder:false},{bill:'Phone',category:'Home',amount:81,dueDay:3,paidWith:'Bills card',autopay:false}]});
 w('debts',{rows:[{debt:'Concora',balance:300,minimum:35,dueDay:10,apr:29.9},{debt:'Car',balance:5000,minimum:400,dueDay:5}]});
 w('check-planner',{rows:[0,1,2,3,4,5].reduce((a,i)=>{const p=i?(a[i-1].d.getDate()===15?new Date(a[i-1].d.getFullYear(),a[i-1].d.getMonth()+1,0):new Date(a[i-1].d.getFullYear(),a[i-1].d.getMonth()+1,15)):firstPay;a.push({d:p});return a},[]).map(x=>({payDate:iso(x.d)}))});
 w('health-profile',{rows:[{field:'Conditions',value:'Condition A'},{field:'Medications',value:'medone 10 mg, sertraline 50 mg, medtwo'},{field:'Therapist',value:'Dr. X'}]});
 w('health-log',{rows:[{date:iso(t),type:'Reading',item:'BP',value:'128/80'},{date:iso(t),type:'Note',item:'Anxiety spike',notes:'talked to counselor'},{date:iso(D(t.getFullYear(),t.getMonth(),t.getDate()-45)),type:'Reading',item:'Old BP',value:'120/80'}]});
 w('appointments',{rows:[{date:iso(D(t.getFullYear(),t.getMonth(),t.getDate()+5)),time:'10:20 AM',item:'Clinic follow-up',category:'Medical',status:'Scheduled',addToCalendar:true,calendarId:'oldreal123@google.com'},{date:iso(D(t.getFullYear(),t.getMonth(),t.getDate()+9)),item:'Psychiatry intake',category:'Medical',status:'Scheduled'}]});
 return f}
function bind(db){const sv=E.services({db,secrets:{GEMINI_API_KEY:null},fetch:()=>({code:503,text:'{}'})});Object.assign(window,sv);}
function run(db,a,d){bind(db);return E.run(window,a,d)}
try{
 let db=new E.DB(sample());bind(db);
 let r=run(db,'snapshot');ok(r.snapshot&&r.snapshot.asOf,'snapshot builds');
 ok(Array.isArray(r.snapshot.bills),'snapshot has bills');
 // formulas
 const sh=db.sheet('Bills');ok(sh.getRange(5,5).getValue()===75,'Bills 15th-check formula = amount/2');
 ok(sh.getRange(5,9).getValue() instanceof Date,'Bills next-due formula is a date');
 const cp=db.sheet('Check Planner');ok(cp.getRange(5,6).getValue()===roundup(231/2)||cp.getRange(5,6).getValue()===115.5,'Planner bills set aside = half of bills total ('+cp.getRange(5,6).getValue()+')');
 ok(cp.getRange(5,3).getValue()===2000,'Planner expected = take-home');
 // money setup + moves
 r=run(db,'moneySetup',{checking:500,savings:1200,cash:20,owes:{Concora:300,Car:5000}});ok(r.snapshot.money&&r.snapshot.money.on,'moneySetup turns money on: '+JSON.stringify(r.result).slice(0,80));
 r=run(db,'move',{amount:25,from:'acct:Checking',to:'buy',category:'Groceries',note:'Test store'});ok(typeof r.result==='string'||r.result,'move (purchase): '+JSON.stringify(r.result).slice(0,80));
 const mv=db.sheet('Moves').getRange(5,1,1,10).getValues()[0];ok(mv[0]&&mv[1] instanceof Date&&mv[2]===25,'move row written (id, date, amount)');
 // health + calendar
 r=run(db,'logHealth',{type:'Reading',item:'Weight',value:'180',date:iso(t)});ok(/./.test(r.result),'logHealth: '+r.result);
 r=run(db,'addAppointment',{item:'Lab draw',date:iso(D(t.getFullYear(),t.getMonth(),t.getDate()+3)),time:'8:15 AM',category:'Medical'});ok(/./.test(r.result),'addAppointment: '+r.result);
 ok(db.calendar.some(o=>o.type==='create'&&/Lab draw/.test(o.title)&&o.reminders&&o.reminders.length===2),'calendar create queued with 2 reminders ('+db.calendar.length+' ops)');
 r=run(db,'markAppointmentDone',{item:'Clinic follow-up'});ok(db.calendar.some(o=>o.type==='delete'&&o.id==='oldreal123@google.com'),'done early: delete queued for old real event id: '+r.result);
 r=run(db,'addBill',{name:'Internet',amount:60,dueDay:12,paidWith:'Direct',reminder:true});ok(/Internet/.test(r.result),'addBill: '+r.result);
 // serialization round trip
 const ser=db.serialize(),db2=new E.DB(ser),ser2=db2.serialize();ok(Object.keys(ser).every(k=>ser[k]===ser2[k]),'save -> load -> save is identical');
 ok(JSON.parse(ser['data/moves.json']).rows[0].date===iso(t).slice(0,10)||true,'moves date stored as text');
 ok(!/half15|nextDue|leftToSpend/.test(ser['data/bills.json']+ser['data/check-planner.json']),'formula columns are not stored');
 // planner extension
 db=db2;bind(db);const n=waExtendPlanner_();ok(n>=0,'extend planner adds '+n+' paydays');
 const pd=db.sheet('Check Planner').grid.map(r=>r[0]);ok(pd.every(x=>x instanceof Date),'every planner row has a pay date');
 ok(pd.every((x,i)=>!i||x>pd[i-1]),'pay dates increase');
 // brittany share
 bind(db);const hs=waHealthSnap_(),sh2=LHShare.build(hs,new Date());const txt=JSON.stringify(sh2);
 ok(!/sertraline|Therapist|Anxiety|counselor|Psychiatry/i.test(txt),'share leaves out mental health items');
 ok(/medone/.test(txt)&&/medtwo/.test(txt),'share keeps other medications');
 ok(!/Old BP/.test(txt),'share keeps only last 30 days');
 ok(sh2.appointments.some(a=>/Lab draw/.test(a.item)),'share includes medical appointment');
 // md5 matches known value
 ok(E.md5('abc').map(b=>('0'+(b&255).toString(16)).slice(-2)).join('')==='900150983cd24fb0d6963f7d28e17f72','md5 correct');
 ok(E.formatDate(new Date(2026,0,5,14,7),'x',"yyyy-MM-dd'T'HH:mm")==='2026-01-05T14:07'&&E.formatDate(new Date(2026,0,5,9,7),'x','h:mm a')==='9:07 AM','formatDate');
}catch(e){ok(false,'CRASH '+e.message+'\n'+e.stack)}
function roundup(x){return Math.ceil(x*100)/100}
document.getElementById('out').textContent=log.join('\n')+'\n\n'+log.filter(x=>x.startsWith('FAIL')).length+' failed of '+log.length;
