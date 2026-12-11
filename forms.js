// Every action the app can send
const cats=()=>S.snap.settings.categories, cardNames=()=>S.snap.debts.map(d=>d.name);
const clean=d=>Object.fromEntries(Object.entries(d).filter(([k,v])=>v!==''));
// Places money can come from or go to
const acctPlaces=[['acct:Checking','Checking (left to spend)'],['acct:Savings','Savings (bill money)'],['acct:Cash App','Cash App balance']];
const fromPlaces=m=>[...acctPlaces,...m.owes.filter(d=>d.canFrom).map(d=>['debt:'+d.name,d.name+' (owe more)']),['in:Paycheck','Paycheck'],['in:Other','Other money in']];
const toPlaces=m=>[['buy','A purchase'],...m.bills.filter(b=>b.to.startsWith('bill:')).map(b=>[b.to,'Bill: '+b.name]),...acctPlaces,...m.owes.map(d=>['debt:'+d.name,'Pay '+d.name])];
const placeName=p=>p==='acct:Savings'?'Savings':p==='acct:Cash App'?'Cash App balance':p==='acct:Checking'?'Checking':p.slice(p.indexOf(':')+1);
// Writes go through the queue, so reload the health screen once they have been sent
const reloadHealth=async()=>{while(S.busy)await new Promise(r=>setTimeout(r,500));if(!S.queue.length){S.healthData=null;S.healthError='';render()}};
const needMoney=()=>{const m=S.snap.money;if(m&&m.on)return m;toast('Set your starting balances first',true);return null};

const F={
move(pre={}){const m=needMoney();if(!m)return;const st=S.snap.stores||[];
 form({title:'Move money',ok:'Save',note:'From loses it. To gets it.',fields:[
  {n:'amount',l:'How much?',t:'money',req:1,big:1,v:pre.amount},
  {n:'from',l:'From where?',t:'select',o:[['','Pick one'],...fromPlaces(m)],v:pre.from||''},
  {n:'to',l:'To where?',t:'select',o:[['','Pick one'],...toPlaces(m)],v:pre.to||''},
  {n:'note',l:'Store or note',list:st.map(x=>x.store),v:pre.note},{n:'category',l:'Category',t:'select',o:[['','—'],...cats()],v:pre.category||''},
  {n:'date',l:'Date',t:'date',v:pre.date||iso()}],
 after(el){const e=el.elements,show=()=>{e.category.closest('label').hidden=e.to.value!=='buy'};
  e.to.addEventListener('change',()=>{const b=m.bills.find(x=>x.to===e.to.value);if(b){if(!e.from.value)e.from.value='acct:Savings';if(!e.amount.value)e.amount.value=b.amount}
   else if(e.to.value==='buy'&&!e.from.value)e.from.value='acct:Checking';show()});
  e.note.addEventListener('change',()=>{const s=st.find(x=>x.store.toLowerCase()===e.note.value.trim().toLowerCase());if(s&&!e.category.value)e.category.value=s.category});show()},
 submit(d){if(!(+d.amount>0))throw new Error('Enter an amount above zero');if(!d.from)throw new Error('Pick where it came from');if(!d.to)throw new Error('Pick where it went');if(d.from===d.to)throw new Error('From and To are the same');
  if(d.from.startsWith('in:')&&(d.to==='buy'||d.to.startsWith('bill:')))throw new Error('Log money in to an account or card first');
  if(d.to==='buy'&&!d.note)throw new Error('Add the store or a note');if(d.to!=='buy')d.category='';
  act('move',clean(d),money(d.amount)+' '+placeName(d.from)+' to '+(d.to==='buy'?d.note:placeName(d.to)))}})},
spend(){F.move({from:'acct:Checking',to:'buy'})},
income(){F.move({from:'in:Paycheck',to:'acct:Checking'})},
payBill(name){const m=needMoney();if(!m)return;const b=m.bills.find(x=>x.name===name);F.move({amount:b.amount,from:'acct:Savings',to:b.to})},
undoMove(id){const x=S.snap.money.moves.find(v=>v.id===id),bank=id.startsWith('bk-');confirmDo('Delete entry',money(x.amount)+', '+x.fromLabel+' to '+x.toLabel+(bank?'. It came from the bank list, so balances stay as they are.':'. Balances are put back. To fix a mistake, delete it and enter it again.'),'Delete',()=>act('deleteMove',{id},'Delete '+money(x.amount)))},
setBal(place){const m=needMoney();if(!m)return;const debt=place.startsWith('debt:'),name=placeName(place);
 const cur=debt?m.owes.find(d=>'debt:'+d.name===place).balance:{'acct:Checking':m.checking,'acct:Savings':m.savings,'acct:Cash App':m.cash}[place].balance;
 form({title:'Correct '+name,note:(debt?'What you owe now.':'What the bank shows now (use the available amount).')+' The app has '+money(cur)+'.',fields:[{n:'balance',l:debt?'Amount owed':'Balance',t:'money',req:1,big:1}],submit:d=>act('setBalance',{place,balance:d.balance},name+' balance')})},
setup(){const s=S.snap,m=s.money;if(!m)return;const owes=[...m.owes];if(!owes.some(d=>d.name==='Concora'))owes.push({name:'Concora',balance:''});
 const have=k=>m.on?m[k].balance:'';
 form({title:'Starting balances',ok:'Save balances',note:'Enter today\'s numbers. For savings use the available amount.',fields:[
  {n:'checking',l:'Checking',t:'money',req:1,v:have('checking')},{n:'savings',l:'Savings (bill money)',t:'money',req:1,v:have('savings')},{n:'cash',l:'Cash App balance',t:'money',req:1,v:have('cash')},
  ...owes.map((d,i)=>({n:'o'+i,l:'You owe: '+d.name,t:'money',req:1,v:d.balance})),
  ...m.bills.filter(b=>!b.paid).map((b,i)=>({n:'p'+i,l:b.name+': already paid, or not due until after the next month-end check',t:'check',v:false}))],
 submit(d){const o={};owes.forEach((x,i)=>o[x.name]=d['o'+i]);const paid=m.bills.filter(b=>!b.paid).filter((b,i)=>d['p'+i]).map(b=>b.name);
  act('moneySetup',{checking:d.checking,savings:d.savings,cash:d.cash,owes:o,paid},'Starting balances')}})},
feedRefresh(){F.feedCall('feedRefresh')},
feedFinish(){F.feedCall('feedFinish')},
feedConnect(){F.feedCall('feedConnect')},
async feedCall(action,data={}){if(!navigator.onLine)return toast('This needs a connection',true);toast('Working…');
 try{const r=await ask(action,data);render();if(r&&r.url){if(!/^https:\/\/([a-z0-9-]+\.)*plaid\.com\//i.test(r.url))throw new Error('Unexpected link');
   openSheet('Plaid sign-in',h`<p class="muted">${r.message}</p><a class="primary linkbtn" href="${r.url}" target="_blank" rel="noopener noreferrer">Open Plaid</a>`)}else toast(typeof r==='string'?r:r.message)}catch(e){toast(e.message,true)}},
feedAccount(key){const m=needMoney();if(!m)return;const a=S.snap.feed.accounts.find(x=>x.key===key);
 form({title:a.name,note:'Bank says '+money(a.balance)+'.',ok:'Save match',fields:[{n:'place',l:'This account is',t:'select',o:[['','Not matched'],...acctPlaces,...m.owes.map(d=>['debt:'+d.name,d.name])],v:a.place}],
 extra:a.place?[['Use '+money(a.balance)+' in the app',()=>{act('feedUse',{key},'Use bank balance');closeSheet()}]]:[],
 submit:d=>act('feedMap',{key,place:d.place},'Match account')})},
regularPay(){form({title:'Regular take-home pay',note:"Changes the expected amount on every check.",fields:[{n:'amount',l:'Amount per check',t:'money',req:1,big:1}],submit:d=>act('setRegularPay',d,'Regular pay')})},
editBill(name){const b=S.snap.bills.find(x=>x.name===name)||{paidWith:'Bills card',category:''},isNew=!name;
 form({title:isNew?'Add bill':'Change '+name,fields:[{n:'name',l:'Name',req:1,v:b.name},{n:'amount',l:'Monthly amount',t:'money',req:1,v:b.amount},{n:'dueDay',l:'Due day of month',t:'number',req:1,v:b.dueDay},
  {n:'paidWith',l:'Paid with',t:'chips',o:['Direct','Bills card'],v:b.paidWith},{n:'category',l:'Category',v:b.category},{n:'autopay',l:'Autopay',t:'check',v:b.autopay},
  {n:'reminder',l:'Calendar reminder',t:'select',o:[['',isNew?'Automatic (on unless autopay)':'Leave as is'],['true','On'],['false','Off']]},{n:'notes',l:isNew?'Notes':'New notes (blank keeps current)'}],
 extra:isNew?[]:[['Remove bill',()=>confirmDo('Remove '+name,'Deletes the bill and its calendar reminders. Past payments stay.','Remove',()=>act('removeBill',{name},'Remove '+name)),1]],
 submit(d){const out=clean(d);if(d.reminder)out.reminder=d.reminder==='true';if(isNew)act('addBill',out,'Add '+d.name);else{const nn=out.name;out.name=name;if(nn!==name)out.newName=nn;act('changeBill',out,'Change '+name)}}})},
addDebt(){form({title:'Add debt',fields:[{n:'name',l:'Name',req:1},{n:'balance',l:'Balance',t:'money',req:1},{n:'minimum',l:'Minimum payment',t:'money'},{n:'dueDay',l:'Due day',t:'number'},{n:'apr',l:'APR %',t:'money'},{n:'notes',l:'Notes'}],submit:d=>act('addDebt',clean(d),'Add debt '+d.name)})},
debt(name){const m=needMoney();if(!m)return;const d=m.owes.find(x=>x.name===name);
 openSheet(name,h`<p class="amount debt">${money(d.balance)}</p><div class="stack"><button class="primary" id="dpay">Pay it</button><button class="secondary" id="dset">Correct amount owed</button><button class="secondary" id="dterms">Minimum, due day, interest rate</button></div>`);
 $('#dpay').onclick=()=>{closeSheet();F.move({to:'debt:'+name,from:'acct:Savings'})};$('#dset').onclick=()=>{closeSheet();F.setBal('debt:'+name)};
 $('#dterms').onclick=()=>{closeSheet();F.terms(name)}},
terms(name){form({title:name+' terms',note:'Leave a box blank to keep what is saved.',fields:[{n:'minimum',l:'Minimum payment',t:'money'},{n:'dueDay',l:'Due day of month',t:'number'},{n:'apr',l:'Interest rate (APR %)',t:'money'}],
 submit(d){if(!d.minimum&&!d.dueDay&&!d.apr)throw new Error('Enter at least one value');act('setDebtTerms',clean({name,...d}),name+' terms')}})},
async txCheck(){if(!needMoney()||TX.busy)return;if(!navigator.onLine)return toast('This needs a connection',true);TX.busy=true;render();
 try{const r=await ask('txList',{});TX.items=r.items;TX.errors=r.errors}catch(e){toast(e.message,true)}TX.busy=false;render()},
txOpen(k){const m=needMoney(),x=TX.items&&TX.items.find(v=>v.k===k);if(!m||!x)return;
 const done=()=>{const used=k.split('_');TX.items=TX.items.filter(v=>!v.k.split('_').some(p=>used.includes(p)));render()};
 const opts=(list,v)=>list.some(o=>o[0]===v)?list:[[v,placeName(v)],...list];
 form({title:'Record from bank',ok:'Record',note:x.desc+', '+money(x.amount)+' on '+day(x.date)+'. Balances do not change.'+(x.logged?' You may have recorded this already.':''),fields:[
  {n:'from',l:'From',t:'select',o:opts(fromPlaces(m),x.from),v:x.from},{n:'to',l:'To',t:'select',o:opts(toPlaces(m),x.to),v:x.to},
  {n:'note',l:'Store or note',v:x.note||x.desc},{n:'category',l:'Category (purchases)',t:'select',o:[['','—'],...cats()],v:x.category||''}],
 extra:[['Skip this one',()=>{act('txSkip',{k},'Skip bank entry');done();closeSheet()}]],
 submit(d){if(d.from===d.to)throw new Error('From and To are the same');if(d.to==='buy'&&!d.note)throw new Error('Add the store or a note');
  act('txRecord',clean({k,amount:x.amount,date:x.date,...d,category:d.to==='buy'?d.category:''}),'Record '+money(x.amount));done()}})},
scan(){if(!needMoney())return;if(!navigator.onLine)return toast('This needs a connection',true);
 const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=()=>i.files[0]&&F.readReceipt(i.files[0]);i.click()},
async readReceipt(file){toast('Reading receipt…');
 try{const bm=await createImageBitmap(file),k=Math.min(1,1600/Math.max(bm.width,bm.height)),c=document.createElement('canvas');c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);
  c.getContext('2d').drawImage(bm,0,0,c.width,c.height);const r=await ask('receipt',{image:c.toDataURL('image/jpeg',0.8).split(',')[1]});
  F.move({amount:r.amount,from:'acct:Checking',to:'buy',note:r.note,category:r.category,date:r.date});toast('Check the numbers and the card, then Save')}
 catch(e){toast(e.message||'Could not read that photo',true)}},
coming(pre={}){form({title:'Add incoming expense',fields:[{n:'name',l:'Name',req:1,v:pre.name},{n:'amount',l:'Total amount',t:'money',req:1,v:pre.amount},{n:'dueDate',l:'Due date',t:'date',req:1}],submit:d=>act('addComingCost',d,'Incoming expense '+d.name)})},
comingItem(name){const c=S.snap.comingCosts.find(x=>x.name===name);
 form({title:name,note:money(c.amount)+', due '+day(c.due),ok:'Remove it',fields:[],submit:()=>act('removeComingCost',{name},'Remove '+name)})},
appt(row){const a=row?S.snap.appointments.find(x=>x.row===row):null,ref=a&&{row:a.row,key:a.key,item:a.item};
 let time=a&&a.time||'';
 form({title:a?'Edit':'Add appointment',note:'With a date it goes on your Gmail calendar. Without one it shows under Lists.',fields:[{n:'item',l:'What',req:1,v:a&&a.item},{n:'date',l:'Date (optional)',t:'date',v:a&&a.date},{n:'time',l:'Time, like 10:20 AM (optional)',v:time},{n:'category',l:'Category',v:a?a.category:'',list:['Reminder','Medical','Dental','Vision','Kids','Car','Home','Other']},{n:'notes',l:a?'New notes (blank keeps current)':'Notes'}],
 extra:a?[['Mark done',()=>{act('markAppointmentDone',ref,'Done: '+a.item);closeSheet()}],['Cancel appointment',()=>confirmDo('Cancel '+a.item,'Deletes it and its calendar event.','Delete',()=>act('removeAppointment',ref,'Remove '+a.item)),1]]:[],
 submit(d){if(!a)return act('addAppointment',clean(d),'Add '+d.item);const out={...ref,newItem:d.item,date:d.date,time:d.date?d.time:'',category:d.category};if(d.notes)out.notes=d.notes;act('updateAppointment',out,'Update '+d.item)}})},
reminder(){form({title:'Add reminder',note:'With a date it goes on your Gmail calendar.',fields:[{n:'item',l:'Remind me to',req:1},{n:'date',l:'Date (optional)',t:'date'},{n:'time',l:'Time, like 10:20 AM (optional)'}],submit:d=>act('addAppointment',clean({...d,category:'Reminder'}),'Reminder: '+d.item)})},
note(){form({title:'Add note',fields:[{n:'item',l:'Note',req:1}],submit:d=>act('addNeed',{item:d.item,kind:'Need'},'Note added')})},
noteItem(row){const n=S.snap.needs.find(x=>x.row===row);
 form({title:'Note',note:n.item,ok:'Delete note',fields:[],submit:()=>act('updateNeed',{row:n.row,key:n.key,status:'Dropped'},'Delete note')})},
health(){form({title:'Health log',fields:[{n:'type',l:'Type',t:'chips',o:['Medication','Symptom','Reading','Note'],v:'Note'},{n:'item',l:'What',req:1},{n:'value',l:'Value (dose, number, severity)'},{n:'date',l:'Date',t:'date',v:iso()},{n:'notes',l:'Notes'}],submit:d=>{act('logHealth',clean(d),'Health: '+d.item);reloadHealth()}})},
profile(){form({title:'Health profile',note:'Brittany sees this on her read-only page.',fields:[{n:'field',l:'Field',t:'select',o:['Conditions','Medications','Allergies','Doctors','Pharmacy','Insurance','Emergency contacts','Blood type','Other notes']},{n:'value',l:'Value (replaces what is there)',req:1},{n:'notes',l:'Notes'}],submit:d=>{act('setHealthProfile',clean(d),'Profile '+d.field);reloadHealth()}})},
list(key,label){form({title:label,note:'Separate with commas.'+(key==='habits'?' Up to 5.':''),fields:[{n:'value',l:label,req:1,v:S.snap.settings[key].join(', ')}],submit:d=>act('setSetting',{key,value:d.value.split(',').map(x=>x.trim()).filter(Boolean)},label)})}
};
