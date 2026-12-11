// Bottom-sheet forms
function closeSheet(){$('#sheet').className='';$('#sheet').innerHTML=''}
function openSheet(title,body){const s=$('#sheet');s.innerHTML=h`<div class="panel" role="dialog" aria-label="${title}"><div class="row"><h2>${title}</h2><button class="link" data-close>Close</button></div>${body}</div>`;s.className='open'}
function field(f){const id='f_'+f.n,v=f.v??'';
 if(f.t==='chips')return h`<fieldset><legend>${f.l}</legend><div class="chips">${f.o.map(o=>h`<label class="chip"><input type="radio" name="${f.n}" value="${o}" ${o===v?'checked':''}><span>${o}</span></label>`)}</div></fieldset>`;
 if(f.t==='select')return h`<label for="${id}">${f.l}<select id="${id}" name="${f.n}">${f.o.map(o=>{const[val,txt]=Array.isArray(o)?o:[o,o];return h`<option value="${val}" ${String(val)===String(v)?'selected':''}>${txt}</option>`})}</select></label>`;
 if(f.t==='check')return h`<label class="check"><input type="checkbox" name="${f.n}" ${v?'checked':''}> ${f.l}</label>`;
 const t=f.t==='money'?'text':f.t||'text';
 return h`<label for="${id}">${f.l}<input id="${id}" name="${f.n}" type="${t}" value="${v}" ${f.t==='money'?new Raw('inputmode="decimal" autocomplete="off"'):''} ${f.req?'required':''} ${f.list?new Raw('list="'+f.n+'_l"'):''} ${f.big?new Raw('class="big"'):''}></label>${f.list?h`<datalist id="${f.n}_l">${f.list.map(x=>h`<option value="${x}">`)}</datalist>`:''}`}
// o: {title, fields, ok, submit(data), note, extra:[[label,fn,danger]]}
function form(o){
 openSheet(o.title,h`${o.note?h`<p class="muted">${o.note}</p>`:''}<form id="frm" novalidate>${o.fields.map(field)}<p class="err" id="ferr"></p><button class="primary" type="submit">${o.ok||'Save'}</button>${(o.extra||[]).map((e,i)=>h`<button type="button" class="${e[2]?'danger':'secondary'}" data-extra="${i}">${e[0]}</button>`)}</form>`);
 const el=$('#frm');
 el.onsubmit=async ev=>{ev.preventDefault();const d={};
  for(const f of o.fields){const x=el.elements.namedItem(f.n);let v=f.t==='check'?x.checked:(x.value||'').trim();
   if(f.t==='money')v=v.replace(/[$,]/g,'');
   if(f.req&&v===''){$('#ferr').textContent=f.l+' is required';return}
   if(f.t==='money'&&v!==''&&!/^-?\d*\.?\d+$/.test(v)){$('#ferr').textContent=f.l+' must be a number';return}
   d[f.n]=v}
  const b=el.querySelector('.primary');b.disabled=true;
  try{const keep=await o.submit(d,el);if(!keep)closeSheet()}catch(e){$('#ferr').textContent=e.message;b.disabled=false}};
 el.querySelectorAll('[data-extra]').forEach(b=>b.onclick=()=>o.extra[+b.dataset.extra][1]());
 if(o.after)o.after(el);
 const first=el.querySelector('input.big');if(first)first.focus();
}
function confirmDo(title,note,label,fn){form({title,note,fields:[],ok:label,submit:()=>fn()})}
