// One queue for decisions, as «تأكيد الدفعات» goes through its requests: the facts and the buttons of one decision on one
// screen, «التالي» after it, where she is («2 من 7») and the end. The section says what is decided and how; here is the way
// through the list, what an item that was settled elsewhere becomes, and what is said when an answer was lost.
import {escapeHTML as E,number as N,counted} from './console-model.js';
import {icon,button} from './console-views.js';
import {recordBar} from './console-record-bar.js';
import {arabicError,rawText} from './console-errors.js';
import {silent,LOST} from './console-list-work.js';

// What the server answers for a record that waits no more.
const SETTLED=/تم البت|سبق البت|سبق اتخاذ قرار|تمت معالجة|بُتّ في|لم يعد (?:الطلب )?بانتظار|عولج/;
const plain=text=>String(text).replace(/[\u064B-\u0652\u0640]/g,'');
export const settled=e=>SETTLED.test(plain(rawText(e)||e?.message||''));

/**
 * ctx: sheet; openRecord(html,record) and replaceRecord(html,record) of the console (the second in place of what is open);
 * notify, working, isBusy(), setBusy(), setDirty(), session(), verifyAccess(); showing() → whether the queue is still what is open;
 * valuesOf(form) → its values.
 *
 * open(def, items, id): from the first, or from the item `id`. Items stand in the order they are decided in: {id, …}. def:
 *  name        what the list is called; noun: of its records, for counting («طلب»)
 *  title(x), subtitle(x), facts(x, taken)   the words and the HTML of an item; facts() holds everything the decision needs, and once it
 *              is taken ({id, values}) what came of it, without a word of what waited
 *  record(x)   {kind, id} of the record, when it has a window and an address of its own
 *  read(x)     optional: the item as the server has it now; null once it waits no more
 *  list()      optional: the items that wait now, read again at the end
 *  aside()     optional: a word about the list, over its first item and at its end: what is not in it, and why
 *  decisions(x) → [{id, label, tone, icon, done(x, values), refuses, …}], the first being the next step. One that asks first (a reason, a
 *              captain, money that goes out) adds `step` (what will happen, or a function of the item), `confirm` (its button),
 *              `note` ('required' or 'optional', at most `max` letters), `fields(x)`, HTML of its own fields, and `check(values, x)`, what is wrong with them
 *  run(x, decision, values, request)  sends it. `request` is the same id when an answer was lost and the decision goes again
 *  after(x)    optional: reads again what the decision changed
 *  pass        optional: the item is one of a pass over several lists (console-pass-page.js), which stands here alone and knows what is
 *              next: decided(x, decision, words), settled(x, whether it may have been her own press), failed(x, error)
 */
export function createQueue(ctx){
 const {sheet}=ctx,values=form=>ctx.valuesOf?ctx.valuesOf(form):form?Object.fromEntries(new FormData(form)):{};
 let q=null,turn=0;
 const item=()=>q.items[q.at],decision=()=>q.def.decisions(q.x).find(d=>d.id===q.step);
 const alive=mine=>mine===turn&&ctx.session()===q.session&&sheet.open&&(ctx.showing?.()??true);
 const many=(n,after)=>counted(n,q.def.noun||'طلب','',after?{after:true}:{});

 function draw(html,record,first){
  (first?ctx.openRecord:ctx.replaceRecord)(html,record);
  if(!q.error&&!q.step)return;
  // What was chosen in the fields of its own stays after a refusal, as the note does.
  const form=sheet.querySelector('#queue-form');for(const [name,value] of Object.entries(form&&q.values||{}))if(form.elements[name])form.elements[name].value=value;
  // What was just asked or refused is what she reads next. Only a field that must be filled opens the keyboard of a phone: the
  // words of any other step come into sight, and its button is next.
  sheet.querySelector('#queue-form')?.scrollIntoView({block:'nearest',behavior:'instant'});
  (sheet.querySelector('#queue-form :is(textarea,select,input)[required]')||sheet.querySelector(q.error?'#queue-error':'[data-action=queue-sure]'))?.focus?.({preventScroll:!q.error});
 }
 const head=(title,sub,at='')=>`<header class="sheet-head" role="presentation" data-queue><div>${at||sub?`<span class="eyebrow">${E(q.def.name)}</span>`:''}<h2 id="sheet-title" tabindex="-1">${E(title)}</h2><p>${[at&&`<b class="queue-at">${at}</b>`,E(sub||'')].filter(Boolean).join(' · ')||E(q.def.name)}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const passed=()=>q.passed.length?`<div class="queue-passed" role="status">${q.passed.map(p=>`<p class="info-note">${icon('info')} ${E(p)}</p>`).join('')}</div>`:'';
 const said=()=>q.done?`<div class="creq-done${q.refused?' rejected':''}" role="status"><span class="creq-done-mark">${icon(q.refused?'x':'check-circle')}</span><div><b>${E(q.done)}</b></div></div>`:'';
 const aside=()=>{const words=q.def.aside?.();return words?`<p class="queue-aside">${E(words)}</p>`:'';};
 function stepForm(d){
  const words=typeof d.step==='function'?d.step(q.x):d.step,must=d.note==='required';
  return `<form id="queue-form" class="queue-step" novalidate>${words?`<p id="queue-words">${E(words)}</p>`:''}${d.fields?.(q.x)||''}${d.note?`<label class="field wide"><span>${E(d.noteLabel||(must?'السبب (مطلوب)':'ملاحظة (اختيارية)'))}</span><textarea name="note" rows="3" maxlength="${d.max||500}"${must?' required':''} aria-describedby="queue-error">${E(q.values?.note||'')}</textarea></label>`:''}</form>`;
 }
 function paint(first=false){
  const {def,x}=q,at=def.pass?'':`${N(q.at+1)} من ${N(q.items.length)}`,open=item(),record=def.record?.(open)||{kind:'queue',id:open.id};
  const skip=q.items.length>1&&!q.done?button('التالي دون قرار','queue-skip','','secondary'):'',d=q.step&&decision();
  let next='',others=[],close,body='';
  if(q.loading)body='<p class="padded" role="status">جارٍ التحميل…</p>';
  else if(!x){next=button('إعادة المحاولة','queue-read','','primary','arrows-clockwise');}
  else{
   body=def.facts(x,q.done?q.taken:null);
   if(q.done)next=button('التالي','queue-next','','primary','arrow-left');
   else if(q.lost)next=button('إعادة المحاولة','queue-again','','primary','arrows-clockwise');
   else if(d){body+=stepForm(d);next=button(d.confirm||d.label,'queue-sure','',d.tone==='danger'?'danger':'primary').replace('<button ',d.step?'<button aria-describedby="queue-words" ':'<button ');close=button('رجوع','queue-back','','secondary');}
   else [next='',...others]=def.decisions(x).map((c,i)=>button(c.label,'queue-do',c.id,i?c.tone||'secondary':c.tone||'primary',c.icon||''));
  }
  const bar=recordBar({next,others,tools:d?[]:[skip],...close&&{close}});
  draw(head(def.title(x||open),def.subtitle?.(x||open),at)+`<div class="sheet-body queue-body">${passed()}${said()}${q.at||q.done||d?'':aside()}${body}<p id="queue-error" class="form-error" role="alert" tabindex="-1">${E(q.error)}</p>${bar.block}</div>`+bar.footer,record,first);
 }
 // The item at `q.at`, or the next one that still waits; past the last one, the end.
 async function show(first=false){
  const mine=++turn;
  for(;;){
   Object.assign(q,{x:null,step:'',error:'',lost:null,done:'',values:null,loading:false});
   if(q.at>=q.items.length)return finish();
   if(!q.def.read){q.x=item();return paint(first);}
   q.loading=true;paint(first);first=false;
   try{
    const x=await q.def.read(item());if(!alive(mine))return;
    q.loading=false;
    if(x){q.x=x;return paint();}
    pass('بُتّ فيه من حساب آخر، أو لم يعد بانتظار القرار.');q.elsewhere++;q.at++;
   }catch(e){if(!alive(mine))return;q.loading=false;q.error=arabicError(e,'تعذّر التحميل. يمكن إعادة المحاولة.');return paint();}
  }
 }
 const pass=words=>q.passed.push(`${q.def.title(q.x||item())}: ${words}`);
 const go=()=>{q.at++;return show();};
 async function finish(){
  const mine=turn,left=q.items.filter(x=>!q.gone.has(x.id));let rest=left;
  const end=()=>{
   const words=[q.decided&&`بُتّ في ${many(q.decided,true)}`,q.elsewhere&&`بتّ حساب آخر في ${many(q.elsewhere,true)}`,rest.length&&`بقي ${many(rest.length)} دون قرار`].filter(Boolean).join('، و');
   draw(head('انتهت القائمة','')+`<div class="sheet-body queue-body">${passed()}<div class="queue-end"><span class="round-icon green">${icon('check-circle')}</span>${q.last?`<p role="status">${E(q.last)}</p>`:''}<b>${E(words||'لا شيء بانتظار القرار.')}${words?'.':''}</b>${aside()}</div></div>`
    +recordBar({next:rest.length?button('عرض الباقي','queue-rest','','primary','arrow-left'):''}).footer,{kind:'queue',id:'end'});
  };
  q.rest=rest;end();
  if(!q.def.list)return;
  // Something may have arrived, or been settled elsewhere, while she went through it.
  try{const now=await q.def.list();if(!alive(mine))return;q.rest=rest=now.filter(x=>!q.gone.has(x.id));end();}catch{/* what is known stays */}
 }
 async function send(id,given,request,control){
  if(ctx.isBusy())return;
  const mine=turn,d=q.def.decisions(q.x).find(c=>c.id===id),x=q.x,retry=!!q.lost,free=ctx.working(control,d.busy||'جارٍ الحفظ…');
  ctx.setBusy(true);let failed=null;
  try{if(!await ctx.verifyAccess()||ctx.session()!==q.session)return;await q.def.run(x,id,given,request);}
  catch(e){failed=e;}
  finally{ctx.setBusy(false);free();}
  if(mine!==turn||ctx.session()!==q.session)return;
  if(failed&&!settled(failed)){
   if(silent(failed)){q.lost={id,given,request};q.step='';q.error=LOST('القرار');void q.def.after?.(x,id);}
   else{q.values=given;q.error=arabicError(failed,'تعذّر الحفظ. يمكن إعادة المحاولة.');}
   paint();q.def.pass?.failed(x,failed);return;
  }
  ctx.setDirty(false);q.gone.add(x.id);void q.def.after?.(x,id);
  if(failed&&q.def.pass)return q.def.pass.settled(x,retry);
  if(failed){
   // Settled already. After a lost answer that may have been her own press: only what is known is said.
   pass(retry?'القرار مسجّل على الخادم.':'بُتّ فيه من حساب آخر.');q[retry?'decided':'elsewhere']++;return go();
  }
  q.decided++;Object.assign(q,{lost:null,step:'',error:'',passed:[],last:d.done?.(x,given)||'سُجّل القرار.',refused:!!d.refuses});
  if(q.at+1>=q.items.length&&!q.def.pass)return go();
  q.done=q.last;q.taken={id,values:given};q.x=x;paint();q.def.pass?.decided(x,id,q.last);
 }
 const click={
  do(id){const d=q.def.decisions(q.x).find(c=>c.id===id);if(!d)return;q.error='';
   if(d.step||d.note||d.fields){q.step=id;q.values=null;return paint();}return send(id,{},crypto.randomUUID(),press('do'));},
  sure(){const d=decision(),form=sheet.querySelector('#queue-form'),given=values(form),note=(given.note||'').trim();
   if(d.note==='required'&&!note){q.values=given;q.error='يلزم كتابة السبب أولًا.';return paint();}
   const wrong=d.check?.(given,q.x);if(wrong){const at=sheet.querySelector('#queue-error');if(at)at.textContent=wrong;return;}
   return send(d.id,{...given,...d.note&&{note}},crypto.randomUUID(),press('sure'));},
  again(){const {id,given,request}=q.lost;return send(id,given,request,press('again'));},
  back(){q.step='';q.error='';ctx.setDirty(false);return paint();},
  next(){q.last='';q.passed=[];return go();},skip(){q.last='';q.passed=[];return go();},read(){return show();},
  rest(){return open(q.def,q.rest,'',true);},
 };
 const press=a=>sheet.querySelector(`[data-action="queue-${a}"]`);
 async function open(def,items,id='',within=false){
  if(!items?.length){ctx.notify('لا شيء بانتظار القرار.',{kind:'info'});return false;}
  q={def,items:[...items],at:Math.max(0,items.findIndex(x=>x.id===id)),session:ctx.session(),gone:new Set(),decided:0,elsewhere:0,passed:[],last:'',rest:[]};
  await show(!within);return true;
 }
 globalThis.document?.addEventListener('input',e=>{if(e.target.closest?.('#queue-form'))ctx.setDirty(true);});
 // Enter held down opens a step; it does not take it too.
 globalThis.document?.addEventListener('keydown',e=>{if(e.repeat&&e.key==='Enter'&&e.target.closest?.('[data-action^=queue-]'))e.preventDefault();});
 globalThis.document?.addEventListener('submit',e=>{if(e.target.id==='queue-form'){e.preventDefault();e.stopPropagation();void click.sure();}},true);
 return {open,reset(){turn++;q=null;},
  async click(a,v=''){if(q&&!ctx.isBusy())await click[a.replace('queue-','')]?.(v);}};
}
