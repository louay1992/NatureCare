// The proposed transfer of a captain's warehouse: how many pieces of each product keep it for a week, two weeks or a month at the
// pace it really sells, and what must be bought instead. Loaded when such a warehouse is opened. The facts are the server's
// (admin_low_stock_draft, 20261231085000_transfer_draft_days.sql); the quantities are counted here, so another cover asks it nothing.
import {escapeHTML as E, number as N, counted} from './console-model.js';
import {button,icon,empty} from './console-views.js';
import {sheetHead} from './console-forms.js';
import {arabicError} from './console-errors.js';
import {working,tellForm} from './console-feedback.js';
import {perDay} from './console-stock.js';
import {daysOf as days} from './console-runout.js';
import {productSearch} from './console-transfers.js';

/* ---------- the quantities ---------- */
export const COVERS=[[7,'أسبوع'],[14,'أسبوعان'],[30,'شهر']],FIRST_COVER=7,MOST_LINES=150;
const COVER_WORDS={7:'لأسبوع',14:'لأسبوعين',30:'لشهر'};
/** The contract's formula. A box opened here for its sachets is no longer there to be sold: it is counted once. The 1e-9 undoes
    the last digit of a division (0.7 a day for 10 days is 7 pieces, not 8). */
export function proposal(draft,cover){
 const lines=[...draft.items,...draft.more,...draft.boxes],opened=new Map();
 const target=i=>i.daily==null?draft.threshold+1:Math.ceil(i.daily*cover-1e-9),loose=i=>i.available+i.incoming+i.preparing;
 for(const i of lines)if(i.openable)opened.set(i.pack_of,Math.min(i.openable/i.pack_size,Math.ceil(Math.max(0,target(i)-loose(i))/i.pack_size)));
 return lines.map(i=>{
  const opens=i.openable?opened.get(i.pack_of)||0:0,gives=opened.get(i.product_id)||0,have=loose(i)+opens*(i.pack_size||0)-gives;
  const wanted=Math.max(0,target(i)-have),qty=Math.min(wanted,Math.max(0,i.source_available));
  return {...i,opens,gives,have,wanted,qty,short:wanted-qty};
 });
}
/** The days a line lasts with `qty` more, or null where they are not known. */
export const after=(line,qty)=>line.daily==null?null:Math.max(0,Math.floor((line.have+qty)/line.daily+1e-9));
const typed=v=>/^\d{1,9}$/.test(v)?Number(v):NaN;
/**
 * What the transfer holds for this cover: `lines` in the order of the server, what was typed (`hand`: product → text) and what was
 * added with them; `open`, whose pieces are in unopened boxes of the main warehouse; `buy`, that it has none of; `left`, how many did
 * not fit in one transfer.
 */
export function plan(draft,cover,{hand=new Map(),added=[]}={}){
 const known=proposal(draft,cover),ids=new Set(known.map(i=>i.product_id));
 const all=[...known,...added.filter(i=>!ids.has(i.product_id))].map(i=>{const edited=hand.has(i.product_id);return {...i,edited,q:edited?typed(hand.get(i.product_id)):i.qty};});
 const shown=all.filter(i=>i.edited||i.qty>0),out=all.filter(i=>!i.edited&&!i.qty&&i.wanted>0),sent=new Map(shown.map(i=>[i.product_id,i.q||0]));
 // Boxes that this transfer sends cannot be opened there.
 const inBoxes=i=>Math.max(0,(i.source_openable||0)-(sent.get(i.pack_of)||0)*(i.pack_size||0));
 let room=MOST_LINES-shown.filter(i=>i.edited).length;
 const lines=shown.filter(i=>i.edited||room-->0);
 return {lines:lines.map(i=>({...i,inBoxes:inBoxes(i)})),left:shown.length-lines.length,open:out.filter(i=>inBoxes(i)>0).map(i=>({...i,inBoxes:inBoxes(i)})),buy:out.filter(i=>!inBoxes(i)),
  total:lines.reduce((n,i)=>n+(i.q||0),0)};
}

/* ---------- the words ---------- */
const pieces=n=>counted(n,'قطعة');
const products=n=>counted(n,'منتج');
const forProducts=n=>(n<3?'ل':'لـ')+counted(n,'منتج','',{after:true});
const needs=n=>n===2?'يحتاجان':n>2&&n<11?'تحتاج':'يحتاج';
const FEW={no_sales:'لا مبيعات كافية للحساب',few_orders:'مبيعاته قليلة ولا تكفي للحساب',new:'منتج جديد، ومبيعاته لا تكفي للحساب'};
const clip=name=>name.length>60?name.slice(0,59).trimEnd()+'…':name;
/** The note of the draft: how its quantities were counted, and which ones were not or are less than needed. Names while they fit. */
export function draftNote({lines,left},cover,own=''){
 const odd=lines.filter(i=>i.q>0).flatMap(i=>{const why=i.added?'أُضيف باليد':i.edited?'معدّل باليد':i.daily==null?'مبيعات قليلة':i.short?'ينقصه '+N(i.short):'';return why?[`${clip(i.name)} (${why})`]:[];});
 const counts=lines.some(i=>i.q>0&&!i.edited&&i.daily!=null),head=own?own+' · ':'';
 const text=n=>[(counts?`كميات محسوبة ${COVER_WORDS[cover]} حسب البيع`:'كميات لم تُحسب حسب البيع')+(odd.length?(counts?'، عدا: ':': ')+odd.slice(0,n).join('، ')+(odd.length>n?`${n?' و':''}${products(odd.length-n)}`:''):''),
  left?`بقي ${products(left)} لمناقلة تالية`:''].filter(Boolean).join('. ');
 for(let n=3;n>=0;n--)if((head+text(n)).length<=500)return head+text(n);
 return (own||text(0)).slice(0,500);
}

/* ---------- the way in ---------- */
/** On the page of the warehouse and on «ينفد قريبًا»: how many products a week needs, what must be bought, and a transfer that waits. */
export function entry(draft,warehouse,{style='primary'}={}){
 const {lines,open,buy}=plan(draft,FIRST_COVER),wait=draft.waiting||[],n=lines.length;
 const rest=[buy.length?`${products(buy.length)} ${needs(buy.length)} شراء`:'',open.length?`${products(open.length)} في علب لم تُفتح`:''].filter(Boolean);
 const waiting=wait.length?`<span class="rs-entry-wait">${wait.slice(0,2).map(t=>button(`مناقلة ${N(t.transfer_no)} لم تُشحن بعد`,'transfer-view',t.id,'text')).join('')}${wait.length>2?`<small>و${N(wait.length-2)} غيرها</small>`:''}</span>`:'';
 if(!n&&!rest.length&&!waiting)return '';
 return `<div class="rs-entry" data-restock>${n?button('مناقلة مقترحة '+forProducts(n),'transfer-low',warehouse,style,'truck'):''}${rest.length?`<small class="rs-entry-note">${n?'و':''}${rest.join('، و')}</small>`:''}${waiting}</div>`;
}

/* ---------- the proposal ---------- */
const fact=(label,value)=>`<span class="rs-cell"><span class="sr-only">${label} </span>${value}</span>`;
const free=v=>v==null?'—':`<bdi>${N(v)}</bdi>`;
const step=(by,name)=>`<button type="button" class="pack-step" data-rs-step="${by}" aria-label="${E((by<0?'كمية أقل من ':'كمية أكثر من ')+name)}">${icon(by<0?'minus':'plus')}</button>`;
// What stays as long as the line does; the rest is painted.
function lineOf(i){
 const li=document.createElement('li');li.className='rs-line';li.dataset.rsLine=i.product_id;
 const why=[i.daily==null?'':perDay(i.daily),i.available==null?'':`المتاح <b>${free(i.available)}</b>`,i.incoming?`في الطريق <b>${N(i.incoming)}</b>`:''].filter(Boolean);
 li.innerHTML=`<span class="rs-name"><b>${E(i.name)}</b><small class="rs-why">${why.map(t=>`<span>${t}</span>`).join('')}</small></span>
  ${fact('يُباع يوميًا',i.daily==null?'—':`<bdi>${N(i.daily,{max:i.daily<.1?2:1})}</bdi>`)}${fact('المتاح',free(i.available))}${fact('في الطريق',i.incoming?N(i.incoming):'—')}${fact('في الرئيسي',free(i.source_available))}
  <span class="rs-qty">${step(-1,i.name)}<input type="number" inputmode="numeric" min="0" step="1" name="qty" aria-describedby="rs-why-${E(i.product_id)}">${step(1,i.name)}</span>
  <span class="rs-days"><span class="rs-meter" role="img"><i class="rs-add"></i><i class="rs-now"></i></span><span class="rs-span" aria-hidden="true"></span></span><div class="rs-foot" id="rs-why-${E(i.product_id)}"></div>`;
 return li;
}
const say=(mark,text,tone='')=>`<p class="rs-note${tone&&' '+tone}">${icon(mark)}<span>${E(text)}</span></p>`;
function notes(i,draft){
 const out=[],main=draft.source;
 if(Number.isNaN(i.q))out.push(say('warning-circle','المطلوب عدد صحيح، أو صفر لإخراجه من المناقلة.','is-short'));
 else if(i.q>i.source_available&&i.q>0)out.push(say('warning-circle',i.source_available>0?`في الرئيسي ${pieces(i.source_available)} فقط: ينقص ${N(i.q-i.source_available)}.`:`لا قطعة جاهزة منه في ${main}.`,'is-short'));
 else if(!i.edited&&i.short)out.push(say('warning-circle',`في الرئيسي ${pieces(i.source_available)} فقط: ينقص ${N(i.short)}.${i.inBoxes?` وفي علب لم تُفتح هناك ${pieces(i.inBoxes)}.`:''}`,'is-short'));
 if(i.daily==null&&!i.added)out.push(say('info',(FEW[i.days_reason]||FEW.no_sales)+(i.edited?'.':'، فالكمية ترفعه فوق حد المنخفض فقط.')));
 if(i.preparing)out.push(say('info',`في مناقلة لم تُشحن بعد ${pieces(i.preparing)}، وهي محسوبة هنا.`));
 if(i.opens)out.push(say('info',`محسوب معه فتح ${counted(i.opens,'علبة','',{after:true})} في ${draft.warehouse}: ${pieces(i.opens*i.pack_size)}.`));
 if(i.gives)out.push(say('info',`يُفتح منه ${counted(i.gives,'علبة')} لظروفه، والكمية تعوّضها.`));
 return out.join('');
}
const set=(el,key,value)=>{if(el[key]!==value)el[key]=value;},put=(el,html)=>{if(el.drawnAs!==html){el.drawnAs=html;el.innerHTML=html;}},grow=(el,part)=>set(el.style,'transform',`scaleX(${Math.min(1,Math.max(0,part)).toFixed(4)})`);
function paintLine(li,i,draft,cover){
 const q=i.q||0,input=li.querySelector('input'),now=i.available>0?i.days_left??after({...i,have:i.available},0):0,then=after(i,q),name='كمية '+i.name;
 if(!i.edited||document.activeElement!==input)set(input,'value',i.edited?li.typed??String(i.q):String(i.qty));
 input.setAttribute('aria-label',i.edited&&!i.added?`${name}، معدّلة باليد، المقترح ${N(i.qty)}`:name);input.toggleAttribute('aria-invalid',Number.isNaN(i.q));if(Number.isNaN(i.q))input.setAttribute('aria-invalid','true');
 li.querySelector('[data-rs-step="-1"]').disabled=!(q>0);li.querySelector('[data-rs-step="1"]').disabled=q>=Math.max(0,i.source_available);
 li.classList.toggle('is-edited',i.edited);
 const meter=li.querySelector('.rs-meter'),words=li.querySelector('.rs-span');meter.hidden=then==null;
 if(then==null)put(words,'<span class="rs-none">لا يُحسب</span>');
 else{
  const at=i.available>0?`يكفي الآن ${days(now)}`:'نفد الآن';
  meter.setAttribute('aria-label',`${at}، وبعد المناقلة ${days(then)}، والمدة المطلوبة ${days(cover)}`);
  grow(meter.querySelector('.rs-now'),now/cover);grow(meter.querySelector('.rs-add'),then/cover);
  put(words,`<span>${i.available>0?`يكفي الآن <b>${days(now)}</b>`:'<b>نفد الآن</b>'}</span><span>وبعدها <b>${days(then)}</b></span>`);
 }
 words.setAttribute('aria-hidden',String(then!=null));
 const back=i.qty>0?`إرجاع المقترح: ${N(i.qty)}`:'إزالة';
 put(li.querySelector('.rs-foot'),(i.edited?`<span class="rs-hand"><span>${icon(i.added?'plus':'pencil-simple')} ${i.added?'أُضيف باليد':'معدّلة باليد'}</span><button type="button" class="button text" data-rs-back aria-label="${E(back+'، '+i.name)}">${icon(i.qty>0?'arrows-clockwise':'x')}<span>${back}</span></button></span>`:'')+notes(i,draft));
}
const restBox=(key,mark,title,text,rows)=>rows.length?`<section class="rs-buy" data-rs-rest="${key}"><h3>${icon(mark)} ${title}</h3><p>${E(text)}</p><ul>${rows.map(([name,need])=>`<li><b>${E(name)}</b><span>${E(need)}</span></li>`).join('')}</ul></section>`:'';

/** host: sheet, show(html) opens it, rpc(name,args), verify(), lock(on), dirty(on), isCurrent(), saved(id). */
export function openProposal(draft,host){
 const {sheet}=host,title='مناقلة مقترحة',id=crypto.randomUUID(),[only]=draft.captains.length===1?draft.captains:[];
 let cover=FIRST_COVER,failed=false,last='',request='',captainPicked=false;const hand=new Map(),added=[];
 const problem=!draft.captains.length?['لا كابتن مرتبط بـ'+draft.warehouse,'المناقلة تُسند إلى كابتن مستودع الوجهة. يلزم ربط كابتن فعّال بالمستودع ثم إعادة المحاولة.']:!draft.source_id?['لا مستودع رئيسي','يلزم تحديد المستودع الرئيسي قبل إنشاء المناقلات.']:null;
 if(problem){host.show(sheetHead(title)+`<div class="sheet-body">${empty(problem[0],problem[1],'','','warehouse')}</div>`);return;}
 const preparing=[...draft.items,...draft.more,...draft.boxes].reduce((n,i)=>n+(i.preparing||0),0);
 host.show(sheetHead(title)+`<form id="restock-form" class="restock" data-restock novalidate><div class="sheet-body">
  <div class="rs-top"><p class="rs-route">${icon('truck')}<span><b>${E(draft.source)}</b> إلى <b>${E(draft.warehouse)}</b>${only?`<small>يستلمها الكابتن ${E(only.name)}</small>`:''}</span></p>
   ${only?'':`<div class="rs-captain"><label class="field compact"><span>الكابتن المستلم</span><select name="captain_id" required aria-describedby="rs-captain"><option value="">اختيار الكابتن</option>${draft.captains.map(c=>`<option value="${E(c.id)}">${E(c.name)}</option>`).join('')}</select></label><p class="form-error" id="rs-captain" data-rs-captain role="alert"></p></div>`}
   <fieldset class="rs-cover"><legend>المدة المطلوبة</legend><div class="offer-seg">${COVERS.filter(([n])=>n<=draft.max_cover).map(([n,l])=>`<label class="offer-seg-opt"><input type="radio" name="cover" value="${n}"${n===cover?' checked':''}><span>${l}</span></label>`).join('')}</div></fieldset></div>
  ${preparing?`<p class="rs-note rs-waiting">${icon('info')}<span>${pieces(preparing)} في مناقلات إلى هذا المستودع لم تُشحن بعد. حُسبت مع المتاح، فلا تُطلب مرتين.</span></p>`:''}
  <div class="rs-list"><div class="rs-head" aria-hidden="true"><span>المنتج</span><span>يُباع يوميًا</span><span>المتاح</span><span>في الطريق</span><span>في الرئيسي</span><span>الكمية المقترحة</span><span>كم يكفي</span></div><ul class="rs-lines" aria-label="المنتجات المقترحة"></ul></div>
  <div class="rs-rest"></div>
  <div class="rs-more"><button type="button" class="button text" data-rs-open="add" aria-expanded="false" aria-controls="rs-add">${icon('plus')}<span>إضافة منتج</span></button><button type="button" class="button text" data-rs-open="note" aria-expanded="false" aria-controls="rs-note">${icon('note-pencil')}<span>ملاحظة للكابتن</span></button></div>
  <div id="rs-add" hidden><label class="field"><span>البحث عن منتج</span><input name="product_search" type="search" placeholder="حرفان من الاسم أو الرمز" maxlength="120"></label><div class="invoice-products" data-rs-found aria-live="polite"></div></div>
  <div id="rs-note" hidden><label class="field wide"><span>ملاحظة للكابتن</span><textarea name="note" rows="2" maxlength="250"></textarea></label><p class="rs-auto">يُضاف بعدها: <span></span></p></div>
  <p class="rs-draft">تُحفظ مسودة: لا يُحجز شيء من ${E(draft.source)} قبل التجهيز.</p>
  </div><footer class="sheet-footer"><p class="form-error" data-rs-error role="alert"></p><span class="sr-only" role="status" data-rs-said></span>${button('رجوع','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span data-rs-submit></span></button></footer></form>`);
 const form=sheet.querySelector('#restock-form'),list=form.querySelector('.rs-lines'),rest=form.querySelector('.rs-rest'),submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-rs-error]'),input=form.elements.product_search;
 let shown=plan(draft,cover),told=0;
 const own=()=>form.elements.note.value.trim(),captain=()=>only?.id||form.elements.captain_id.value;
 function draw({quiet=false}={}){
  shown=plan(draft,cover,{hand,added});
  const kept=new Map([...list.children].map(li=>[li.dataset.rsLine,li])),wanted=shown.lines.map(i=>kept.get(i.product_id)||lineOf(i));
  for(const li of [...list.children])if(!wanted.includes(li))li.remove();
  wanted.forEach((li,at)=>{if(list.children[at]!==li)list.insertBefore(li,list.children[at]||null);li.typed=hand.get(shown.lines[at].product_id);paintLine(li,shown.lines[at],draft,cover);});
  form.querySelector('.rs-list').hidden=!shown.lines.length;
  put(rest,(shown.lines.length?'':`<p class="rs-enough">${icon('check-circle')}<span>${shown.open.length||shown.buy.length?'لا قطعة جاهزة في المستودع الرئيسي لما ينقص.':`المخزون وما في طريقه يكفي ${days(cover)} لكل المنتجات.`}</span></p>`)
   +(shown.left?say('info',`المناقلة تتسع ${forProducts(MOST_LINES)}: دخل فيها الأقرب نفادًا، وبقي ${products(shown.left)} لمناقلة تالية.`):'')
   +restBox('open','package','يلزم فتح علب أولًا',`لا ظرف جاهزًا منه في ${draft.source}، وفي علبه هناك ما يكفي أو بعضه. يدخل في المناقلة بعد فتحها.`,shown.open.map(i=>[i.name,`يلزم ${pieces(i.wanted)} · في العلب ${N(i.inBoxes)}`]))
   +restBox('buy','basket','يحتاج شراء',`لا شيء منه في ${draft.source}، فلم يدخل في المناقلة.`,shown.buy.map(i=>[i.name,'يلزم '+pieces(i.wanted)])));
  put(form.querySelector('[data-rs-submit]'),`${failed?'إعادة المحاولة':'حفظ المسودة'} · <b>${pieces(shown.total)}</b>`);
  submit.disabled=!shown.total;
  form.querySelector('.rs-auto span').textContent=draftNote(shown,cover);
  if(!quiet){clearTimeout(told);told=setTimeout(()=>{if(form.isConnected)form.querySelector('[data-rs-said]').textContent=`المجموع ${pieces(shown.total)} من ${counted(shown.lines.filter(i=>i.q>0).length,'منتج','',{after:true})}`;},500);}
 }
 // A change of what is asked for: the last failure is no longer about it.
 function changed(){failed=false;error.textContent='';host.dirty(!!(hand.size||own()||captainPicked));draw();}
 const line=el=>shown.lines.find(i=>i.product_id===el.closest('[data-rs-line]')?.dataset.rsLine);
 function write(i,value){if(!i.added&&i.qty>0&&typed(value)===i.qty)hand.delete(i.product_id);else hand.set(i.product_id,value);changed();}
 form.addEventListener('input',e=>{
  if(e.target.name==='qty'){const i=line(e.target);if(i)write(i,e.target.value);}
  else if(e.target.name==='cover'){cover=Number(e.target.value);failed=false;error.textContent='';draw();}
  else if(e.target.name==='captain_id'){captainPicked=!!e.target.value;form.querySelector('[data-rs-captain]').textContent='';e.target.removeAttribute('aria-invalid');changed();}
  else if(e.target.name==='note')changed();
 });
 form.addEventListener('click',e=>{
  const by=e.target.closest('[data-rs-step]'),back=e.target.closest('[data-rs-back]'),open=e.target.closest('[data-rs-open]');
  if(by){const i=line(by);if(i)write(i,String(Math.max(0,(i.q||0)+Number(by.dataset.rsStep))));if(by.disabled)by.parentNode.querySelector('input').focus({preventScroll:true});}
  else if(back){
   const i=line(back);if(!i)return;
   hand.delete(i.product_id);const at=added.findIndex(x=>x.product_id===i.product_id);if(at>=0)added.splice(at,1);
   changed();(list.querySelector(`[data-rs-line="${CSS.escape(i.product_id)}"] input`)||form.querySelector('[data-rs-open=add]')).focus({preventScroll:true});
  }else if(open){
   const part=form.querySelector('#rs-'+open.dataset.rsOpen),on=part.hidden;part.hidden=!on;open.setAttribute('aria-expanded',String(on));
   if(on){part.scrollIntoView({block:'nearest'});part.querySelector('input,textarea').focus({preventScroll:true});}
  }
 });
 // Numbers follow the keyboard at once; the bar moves only for a finger or a mouse.
 form.addEventListener('keydown',()=>{form.dataset.still='';},true);form.addEventListener('pointerdown',()=>{delete form.dataset.still;},true);
 productSearch({input,products:form.querySelector('[data-rs-found]'),source:()=>draft.source_id,rpc:host.rpc,alive:()=>form.isConnected,
  taken:p=>shown.lines.some(i=>i.product_id===p)||shown.buy.some(i=>i.product_id===p),
  add(item){
   if(shown.lines.length>=MOST_LINES&&shown.lines.every(i=>i.edited)){tellForm(error,'يمكن إضافة 150 منتجًا في المناقلة.');return false;}
   if(![...draft.items,...draft.more,...draft.boxes].some(i=>i.product_id===item.product_id))added.push({product_id:item.product_id,name:item.name,available:null,incoming:0,preparing:0,daily:null,days_left:null,have:0,wanted:0,qty:0,short:0,source_available:item.available,added:true});
   hand.set(item.product_id,'1');changed();
   const field=list.querySelector(`[data-rs-line="${CSS.escape(item.product_id)}"] input`);field.focus();field.select();
  }});
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(submit.disabled||!host.isCurrent())return;
  const wrong=shown.lines.find(i=>Number.isNaN(i.q));
  if(wrong){list.querySelector(`[data-rs-line="${CSS.escape(wrong.product_id)}"] input`).focus();return;}
  if(!captain()){const field=form.elements.captain_id;form.querySelector('[data-rs-captain]').textContent='يلزم اختيار الكابتن الذي يستلمها.';field.setAttribute('aria-invalid','true');field.focus();return;}
  const payload={source_id:draft.source_id,captain_id:captain(),note:draftNote(shown,cover,own()),items:shown.lines.filter(i=>i.q>0).map(i=>({product_id:i.product_id,qty:i.q}))},key=JSON.stringify(payload);
  // The same press again is the same request: the server answers it with what it saved the first time.
  if(key!==last){last=key;request=crypto.randomUUID();}
  error.textContent='';const release=working(submit,'جارٍ الحفظ…'),body=form.querySelector('.sheet-body');body.inert=true;host.lock(true);
  try{
   if(!await host.verify()||!host.isCurrent()||!form.isConnected)return;
   await host.rpc('stock_transfer_action',{p_id:id,p_request:request,p_revision:0,p_action:'create',p_payload:payload});
   if(!host.isCurrent()||!form.isConnected)return;
   host.dirty(false);await host.saved(id);
  }catch(e){if(host.isCurrent()&&form.isConnected){failed=true;error.textContent=arabicError(e,'تعذّر حفظ المناقلة.');}}
  finally{release();host.lock(false);if(form.isConnected){body.inert=false;draw({quiet:true});}}
 });
 draw({quiet:true});
}
