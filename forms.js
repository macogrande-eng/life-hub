// Every action the app can send
const cats=()=>S.snap.settings.categories, cardNames=()=>S.snap.debts.map(d=>d.name);
const clean=d=>Object.fromEntries(Object.entries(d).filter(([k,v])=>v!==''));
// The 15th check holds bill money; the second check of the month pays bills in full
const holdsBills=date=>date===S.snap.paycheck.payDate?!!S.snap.paycheck.hold:+date.slice(8,10)<=20;
function cardField(date){const p=S.snap.paycheck,full=date===p.payDate?p.billsCard.amount:Math.round(S.snap.bills.filter(b=>b.paidWith==='Bills card').reduce((t,b)=>t+b.amount,0)*100)/100;
 return {n:'cardAmount',l:'Bills card statement you are paying',t:'money',v:full}}

const F={
spend(pre={}){const st=S.snap.stores||[];
 form({title:'Log spending',ok:'Log it',fields:[
  {n:'amount',l:'Amount',t:'money',req:1,big:1,v:pre.amount},{n:'store',l:'Store',req:1,list:st.map(x=>x.store),v:pre.store},
  {n:'category',l:'Category',t:'chips',o:cats(),v:pre.category},{n:'paidWith',l:'Paid with',t:'chips',o:['Bank','Credit card','Cash'],v:'Bank'},
  {n:'card',l:'Which card (credit only)',t:'select',o:[['','—'],...cardNames()]},{n:'why',l:'Why',t:'select',o:[['','—'],...S.snap.settings.reasons]},
  {n:'date',l:'Date',t:'date',v:iso()},{n:'notes',l:'Notes'}],
 after(el){el.elements.store.addEventListener('change',()=>{const m=st.find(x=>x.store.toLowerCase()===el.elements.store.value.trim().toLowerCase());if(!m)return;
   el.querySelectorAll('[name=category]').forEach(r=>r.checked=r.value===m.category);
   el.querySelectorAll('[name=paidWith]').forEach(r=>r.checked=r.value===(m.paidWith||'Bank'))})},
 submit(d){if(!d.category)throw new Error('Pick a category');if(d.paidWith==='Credit card'){if(!d.card)throw new Error('Pick which card')}else d.card='';
  act('logSpending',clean(d),money(d.amount)+' at '+d.store)}})},
income(){form({title:'Money in (not pay)',fields:[{n:'amount',l:'Amount',t:'money',req:1,big:1},{n:'from',l:'From',req:1,list:['Brittany','Refund','Side income']},{n:'for',l:'What for'},{n:'date',l:'Date',t:'date',v:iso()}],
 submit:d=>act('logIncome',clean(d),'Money in '+money(d.amount))})},
payday(date,expected){const hold=holdsBills(date),p=S.snap.paycheck,paidAlready=date===p.payDate&&p.billsCard.paid;
 form({title:'Payday',ok:hold?'Log pay':'Log pay and mark bills paid',note:hold?'Logs your paycheck. Bill money from this check stays in your account until the next one, so nothing is marked paid.':'Logs your paycheck and marks every unpaid direct bill (full amount) and the bills card paid.',
 fields:[{n:'amount',l:'Amount that landed (expected '+money(expected)+')',t:'money',req:1,big:1},...(hold||paidAlready?[]:[cardField(date)]),{n:'arrived',l:'Day it landed',t:'date',v:iso()}],
 extra:hold?[]:[['Only log the paycheck',()=>{const v=$('#frm').elements.amount.value.replace(/[$,]/g,''),a=$('#frm').elements.arrived.value;if(!(+v>0)){$('#ferr').textContent='Enter the amount first';return}act('logPaycheck',{amount:v,date,arrived:a},'Paycheck');closeSheet()}]],
 submit:d=>act('payday',clean({...d,date}),'Payday')})},
allPaid(){const p=S.snap.paycheck;form({title:'Mark all bills paid',ok:'Mark paid',note:'Marks every unpaid direct bill (full amount) and the bills card paid from this check.',fields:p.billsCard.paid?[]:[cardField(p.payDate)],submit:d=>act('payday',clean({...d,date:p.payDate}),'Bills paid')})},
fixPay(){const p=S.snap.paycheck;form({title:'Fix paycheck amount',note:'Replaces '+money(p.actual)+' for the '+day(p.payDate)+' check.',fields:[{n:'amount',l:'Amount that landed',t:'money',req:1,big:1,v:p.actual}],submit:d=>act('logPaycheck',{amount:d.amount,date:p.payDate,...(p.started!==p.payDate?{arrived:p.started}:{})},'Paycheck')})},
regularPay(){form({title:'Regular take-home pay',note:"Changes the expected amount on every check.",fields:[{n:'amount',l:'Amount per check',t:'money',req:1,big:1}],submit:d=>act('setRegularPay',d,'Regular pay')})},
bill(name){const s=S.snap,p=s.paycheck,d=p.direct.find(x=>x.name===name),amt=name==='Bills card'?p.billsCard.amount:d.amount,paid=name==='Bills card'?p.billsCard.paid:d.paid;
 if(paid)return confirmDo('Undo '+name,'Mark it unpaid for this check? Any balance change is reversed.','Mark unpaid',()=>act('unmarkPaid',{name,forCheck:p.payDate},'Unpay '+name));
 const covered=name==='Bills card'?p.billsCard.covered:d.covered;
 form({title:p.hold?name+': paying early?':'Mark '+name+' paid',ok:'Mark paid',note:p.hold?(covered?'Already paid from the last check. ':money(amt)+' is held from this check and paid from the next one. ')+'Only record a payment here if money really left your account.':'',fields:[{n:'amount',l:p.hold?'Amount you paid':'Amount',t:'money',v:p.hold?'':amt,req:1}],submit:v=>act('markPaid',{name,forCheck:p.payDate,amount:v.amount},name+' paid')})},
editBill(name){const b=S.snap.bills.find(x=>x.name===name)||{paidWith:'Bills card',category:''},isNew=!name;
 form({title:isNew?'Add bill':'Change '+name,fields:[{n:'name',l:'Name',req:1,v:b.name},{n:'amount',l:'Monthly amount',t:'money',req:1,v:b.amount},{n:'dueDay',l:'Due day of month',t:'number',req:1,v:b.dueDay},
  {n:'paidWith',l:'Paid with',t:'chips',o:['Direct','Bills card'],v:b.paidWith},{n:'category',l:'Category',v:b.category},{n:'autopay',l:'Autopay',t:'check',v:b.autopay},
  {n:'reminder',l:'Calendar reminder',t:'select',o:[['',isNew?'Automatic (on unless autopay)':'Leave as is'],['true','On'],['false','Off']]},{n:'notes',l:isNew?'Notes':'New notes (blank keeps current)'}],
 extra:isNew?[]:[['Remove bill',()=>confirmDo('Remove '+name,'Deletes the bill and its calendar reminders. Past payments stay.','Remove',()=>act('removeBill',{name},'Remove '+name)),1]],
 submit(d){const out=clean(d);if(d.reminder)out.reminder=d.reminder==='true';if(isNew)act('addBill',out,'Add '+d.name);else{const nn=out.name;out.name=name;if(nn!==name)out.newName=nn;act('changeBill',out,'Change '+name)}}})},
addDebt(){form({title:'Add debt',fields:[{n:'name',l:'Name',req:1},{n:'balance',l:'Balance',t:'money',req:1},{n:'minimum',l:'Minimum payment',t:'money'},{n:'dueDay',l:'Due day',t:'number'},{n:'apr',l:'APR %',t:'money'},{n:'notes',l:'Notes'}],submit:d=>act('addDebt',clean(d),'Add debt '+d.name)})},
debt(name){const d=S.snap.debts.find(x=>x.name===name);
 openSheet(name,h`<p class="amount debt">${money(d.balance)}</p><div class="stack"><button class="primary" data-do="payDebt">Log extra payment</button><button class="secondary" data-do="cardCheck">Balance check</button><button class="secondary" data-do="setBal">Set balance</button><button class="secondary" data-do="schedule">Payment schedule</button></div>`);
 $('#sheet').querySelectorAll('[data-do]').forEach(b=>b.onclick=()=>F[b.dataset.do](name))},
payDebt(name){form({title:'Pay '+name,note:'Money leaving this check. Lowers the balance.',fields:[{n:'amount',l:'Amount',t:'money',req:1,big:1},{n:'date',l:'Date',t:'date',v:iso()},{n:'notes',l:'Notes'}],submit:d=>act('logPayment',clean({type:'Extra debt',name,forCheck:S.snap.paycheck.payDate,...d}),'Pay '+name)})},
setBal(name){form({title:'Set '+name+' balance',fields:[{n:'balance',l:'Balance',t:'money',req:1,big:1}],submit:d=>act('updateDebtBalance',{name,...d},name+' balance')})},
schedule(name){const c=(S.snap.debtPayments||[]).find(x=>x.name===name)||{};
 form({title:name+' schedule',fields:[{n:'every',l:'How often',t:'select',o:['once','weekly','2 weeks','monthly','none'],v:c.every||'once'},{n:'amount',l:'Amount',t:'money',v:c.amount},{n:'nextDate',l:'Next payment date',t:'date',v:c.next}],
 submit(d){if(d.every!=='none'&&(!d.amount||!d.nextDate))throw new Error('Amount and date are required');act('setDebtSchedule',clean({name,...d}),name+' schedule')}})},
bankCheck(){const a=(S.snap.accounts||[])[0];balance('checkBank',{account:a?a.name:'Checking'},'Bank balance check','Current balance (not "available")')},
cardCheck(name){balance('checkCard',{name},name+' balance check','Current card balance')},
coming(pre={}){form({title:'Add coming cost',fields:[{n:'name',l:'Name',req:1,v:pre.name},{n:'amount',l:'Total amount',t:'money',req:1,v:pre.amount},{n:'dueDate',l:'Due date',t:'date',req:1}],submit:d=>act('addComingCost',d,'Coming cost '+d.name)})},
comingItem(name){const c=S.snap.comingCosts.find(x=>x.name===name);
 form({title:name,note:money(c.saved)+' saved of '+money(c.amount)+', due '+day(c.due),ok:'Put money toward it',fields:[{n:'amount',l:'Amount',t:'money',req:1,v:c.perCheck||''}],
 extra:[['Remove',()=>confirmDo('Remove '+name,'Deletes it and its calendar reminder.','Remove',()=>act('removeComingCost',{name},'Remove '+name)),1]],
 submit:d=>act('logPayment',{type:'Coming cost',name,amount:d.amount,forCheck:S.snap.paycheck.payDate,date:iso()},'Toward '+name)})},
savings(){form({title:'Add to emergency fund',fields:[{n:'amount',l:'Amount',t:'money',req:1,big:1,v:S.snap.sweep.due?S.snap.sweep.amount:''}],submit:d=>act('logPayment',{type:'Savings',name:'Emergency fund',amount:d.amount,forCheck:S.snap.paycheck.payDate,date:iso()},'Savings')})},
appt(row){const a=row?S.snap.appointments.find(x=>x.row===row):null,ref=a&&{row:a.row,key:a.key,item:a.item};
 let time=a&&a.time||'';
 form({title:a?'Edit':'Add appointment or to-do',note:'With a date it goes on your Gmail calendar. Without one it is a to-do.',fields:[{n:'item',l:'What',req:1,v:a&&a.item},{n:'date',l:'Date (optional)',t:'date',v:a&&a.date},{n:'time',l:'Time, like 10:20 AM (optional)',v:time},{n:'category',l:'Category',v:a?a.category:'',list:['Medical','Dental','Vision','Kids','Car','Home','Other']},{n:'notes',l:a?'New notes (blank keeps current)':'Notes'}],
 extra:a?[['Mark done',()=>{act('markAppointmentDone',ref,'Done: '+a.item);closeSheet()}],['Cancel appointment',()=>confirmDo('Cancel '+a.item,'Deletes it and its calendar event.','Delete',()=>act('removeAppointment',ref,'Remove '+a.item)),1]]:[],
 submit(d){if(!a)return act('addAppointment',clean(d),'Add '+d.item);const out={...ref,newItem:d.item,date:d.date,time:d.date?d.time:'',category:d.category};if(d.notes)out.notes=d.notes;act('updateAppointment',out,'Update '+d.item)}})},
need(){form({title:'Add to list',fields:[{n:'item',l:'Item',req:1},{n:'kind',l:'Kind',t:'chips',o:['Need','Want'],v:'Need'},{n:'for',l:'For'},{n:'cost',l:'Estimated cost',t:'money'}],submit:d=>act('addNeed',clean(d),'Add '+d.item)})},
needItem(row){const n=S.snap.needs.find(x=>x.row===row),ref={row:n.row,key:n.key};
 form({title:n.item,ok:'Mark bought',fields:[{n:'amount',l:'Paid',t:'money',v:n.cost},{n:'store',l:'Store'},{n:'category',l:'Category',t:'select',o:cats(),v:'Other'},{n:'paidWith',l:'Paid with',t:'select',o:['Bank','Cash']}],
 note:'Enter store and amount to log the spending too. For a credit card, mark bought without them, then use Log spending.',
 extra:[['Save toward it (coming cost)',()=>form({title:'Save toward '+n.item,fields:[{n:'amount',l:'Amount',t:'money',req:1,v:n.cost},{n:'dueDate',l:'Need it by',t:'date',req:1}],submit:d=>act('needToComingCost',{...ref,...d},'Save for '+n.item)})],['Drop from list',()=>{act('updateNeed',{...ref,status:'Dropped'},'Drop '+n.item);closeSheet()},1]],
 submit(d){if(!!d.store!==!!d.amount&&d.store)throw new Error('Enter the amount too');act('updateNeed',{...ref,status:'Bought',...(d.store&&d.amount?d:{})},'Bought '+n.item)}})},
health(){form({title:'Health log',fields:[{n:'type',l:'Type',t:'chips',o:['Medication','Symptom','Reading','Note'],v:'Note'},{n:'item',l:'What',req:1},{n:'value',l:'Value (dose, number, severity)'},{n:'date',l:'Date',t:'date',v:iso()},{n:'notes',l:'Notes'}],submit:d=>act('logHealth',clean(d),'Health: '+d.item)})},
profile(){form({title:'Health profile',note:'Brittany sees this on her read-only page.',fields:[{n:'field',l:'Field',t:'select',o:['Conditions','Medications','Allergies','Doctors','Pharmacy','Insurance','Emergency contacts','Blood type','Other notes']},{n:'value',l:'Value (replaces what is there)',req:1},{n:'notes',l:'Notes'}],submit:d=>{act('setHealthProfile',clean(d),'Profile '+d.field);S.healthData=null}})},
healthKey(){form({title:'Show my health history here',note:"Paste Brittany's health link or the health token. It stays on this device.",fields:[{n:'k',l:'Link or token',req:1}],submit:d=>{S.health=d.k.replace(/^.*#t=/,'');store.set('health',S.health);S.healthData=null;render()}})},
undo(tab,i){const e=S.snap.recent[tab][i],v=e.values,names={spending:'Spending',payments:'Payments',moneyIn:'Money In'};
 const what=tab==='spending'?money(v[1])+' at '+v[2]:tab==='payments'?v[1]+' '+v[2]+' '+money(v[3]):money(v[1])+' from '+v[2];
 confirmDo('Delete entry',what+'. To fix a mistake, delete it and log it again.','Delete',()=>act('deleteEntry',{tab:names[tab],row:e.row,key:e.key},'Delete '+what))},
list(key,label){form({title:label,note:'Separate with commas.'+(key==='habits'?' Up to 5.':''),fields:[{n:'value',l:label,req:1,v:S.snap.settings[key].join(', ')}],submit:d=>act('setSetting',{key,value:d.value.split(',').map(x=>x.trim()).filter(Boolean)},label)})},
goal(){form({title:'Emergency fund goal',fields:[{n:'value',l:'Goal',t:'money',req:1,v:S.snap.emergencyFund.goal}],submit:d=>act('setSetting',{key:'emergencyGoal',value:d.value},'Goal')})},
targets(){const t=Object.fromEntries(S.snap.targets.map(x=>[x.category,x]));
 form({title:'Spending targets per check',note:'Blank means no target. Suggestions appear after 2 checks of logging.',fields:cats().map((c,i)=>({n:'c'+i,l:c+(t[c]&&t[c].suggested?' (suggested '+money(t[c].suggested)+')':''),t:'money',v:t[c]&&t[c].target||''})),
 submit(d){const v={};cats().forEach((c,i)=>{if(d['c'+i])v[c]=d['c'+i]});
  // an all-blank set is refused by the server, so send a zero entry to clear
  act('setSetting',{key:'spendingTargets',value:Object.keys(v).length?v:{[cats()[0]]:0}},'Targets')}})}
};
// Preview first, then the user decides what to save
function balance(action,base,title,label){
 form({title,ok:'Compare',fields:[{n:'balance',l:label,t:'money',req:1,big:1}],async submit(d){
  if(!navigator.onLine)throw new Error('Balance checks need a connection');
  if(S.queue.length)throw new Error('Wait for pending updates to send first');
  const show=async posted=>{const data={...base,balance:d.balance,...(posted===undefined?{}:{todayPosted:posted})};
   const r=await ask(action,{...data,apply:false});
   if(r.askTodayPosted&&posted===undefined){openSheet(title,h`<p>Has this posted to your account yet?</p><ul>${r.todayEvents.map(x=>h`<li>${x}</li>`)}</ul><div class="stack"><button class="primary" id="yes">Yes, posted</button><button class="secondary" id="no">Not yet</button></div>`);
    $('#yes').onclick=()=>show(true).catch(e=>toast(e.message,true));$('#no').onclick=()=>show(false).catch(e=>toast(e.message,true));return}
   form({title,note:r.message+(r.expected!==undefined?' Expected '+money(r.expected)+'.':''),ok:'Save balance',
    fields:r.suggestedGap>0?[{n:'log',l:'Log '+money(r.suggestedGap)+' as unlogged purchases',t:'check',v:false}]:[],
    submit:x=>act(action,{...data,apply:true,...(x.log?{logGap:r.suggestedGap}:{})},title)})};
  await show();return true}})}
