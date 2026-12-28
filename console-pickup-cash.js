// «هل نقد الكابتن يكفي؟»: a captain's cash beside a pickup (admin_pickup_cash, 20261231084000_pickup_captain_cash.sql). The filter
// and the marks of the list, the notice in the record, and the choice of who hands the money over. It warns and never
// blocks. «معه» is what his account says he owes the company, not a count of what he holds, and only an account with the
// finance section gets the figures (figures); any other reads words. console-app.js reads the answer and saves.
import {escapeHTML as E,number as N,money,numeric,counted} from './console-model.js';
import {icon,button,badge} from './console-views.js';
import {sheetHead} from './console-forms.js';
import {numberTag} from './console-format.js';
import {calm} from './console-shell.js';

// The amount and its currency never part at the end of a line.
const M=value=>money(value).replace(/ /g,'\u00a0');
// The dot goes to the next line with what follows it.
const DOT=' ·\u00a0';
// What he can hand over: without what a transfer to another captain holds.
const cashOf=c=>numeric(c.custody)-numeric(c.reserved),needOf=(c,amount)=>amount-cashOf(c);

// ---- what is known ----
// has: whether the server has the function (null until it said so). result: the answer for the whole list; none after a
// failed read, because then the cash is unknown. reading: the read on its way. room: the list was drawn before the first
// answer, so its cards keep the line of the mark, filled or not, until the list is read again.
export const blankCash=()=>({has:null,result:null,error:'',reading:null,asked:false,room:false});
export const cashAnswer=a=>!!a&&Array.isArray(a.captains)&&Array.isArray(a.assigned);
/** The list says something about the cash. A server without the function leaves it as it was. */
export const cashShown=cash=>!!cash&&cash.has!==false&&(cash.has===true||!!cash.error);
/** It may say something: until the server is known to lack the function, the filter and the record have their places. */
export const cashAwaited=cash=>!!cash&&cash.has!==false;
/** The lists that the cash says nothing about are not kept waiting, nor is it read for them. */
export const cashMatters=status=>!['paid','rejected','cancelled'].includes(status);

// ---- the list and the record ----
const SHORT={short:'نقد الكابتن لا يكفي الآن',promised:'نقد الكابتن لا يكفي كل طلباته'};
/** 'short', 'promised', or '' when his cash is enough, unknown, or was read for the captain before this one. */
export function shortState(cash,request){
 if(request.status!=='pending'||!request.captain_id)return '';
 const x=cash?.result?.assigned.find(x=>x.id===request.id);
 return x&&x.captain_id===request.captain_id&&SHORT[x.state]?x.state:'';
}
export function shortMark(cash,request){
 const state=shortState(cash,request),room=cash?.room&&request.status==='pending'&&request.captain_id;
 return state?`<span class="record-card-flags pc-mark">${badge(SHORT[state],'amber')}</span>`:room?`<span class="record-card-flags pc-mark is-empty" aria-hidden="true">${badge('\u00a0','amber')}</span>`:'';
}
/**
 * How many are short under the filters. The answer does not say the province, so it is counted there from the loaded rows,
 * and only while they are all the pending ones of that province (whole). null: not known, which is never a zero.
 */
export function shortCount(cash,filters,rows,whole){
 if(!cash?.result)return null;
 const short=cash.result.assigned.filter(x=>SHORT[x.state]&&(!filters.captain||x.captain_id===filters.captain));
 if(!filters.province)return short.length;
 return whole?short.filter(x=>rows.some(r=>r.id===x.id&&r.province_id===filters.province)).length:null;
}
/** The line over the list while the cash is not known. */
export const cashLine=cash=>cash.error?`<div class="pc-fail" role="status"><span>${icon('warning-circle')}تعذّر عرض النقد</span>${button('إعادة المحاولة','pickup-cash-retry','','text','arrows-clockwise')}</div>`:'';
export function cashNote(cash,request){
 const state=shortState(cash,request);if(!state)return '';
 const c=cash.result.figures!==false&&cash.result.captains.find(x=>x.id===request.captain_id),has=c&&numeric(c.custody)>0,held=has&&numeric(c.reserved)>0;
 const why=c&&c.custody!=null?` ${has?`معه بحسب حسابه ${M(c.custody)}`:'لا نقد معه بحسب حسابه'}${held?`، ومنه ${M(c.reserved)} محجوز لتحويل`:''}${state==='promised'?`، وطلباته كلها ${M(c.promised)} ومنها هذا الطلب`:`${has&&!held?' ':'، '}والمبلغ ${M(request.amount)}`}.`:'';
 return `<p class="pc-note" role="status">${icon('wallet')}<span><b>${SHORT[state]}.</b>${E(why)}</span></p>`;
}

// ---- who hands it over ----
const ORDER=['enough','promised','short'],GRACE=300,COVERS='يكفي لهذا الطلب فقط';
const others=n=>n===1?'لطلب قبض آخر':n===2?'لطلبي قبض آخرين':'لطلبات قبض أخرى';
const earlier=n=>n===1?'للطلب السابق':n===2?'للطلبين السابقين':'للطلبات السابقة';
const near='<small class="pc-near">كابتن المنطقة</small>';
const pill=(c,amount,figures)=>c.state==='enough'?`${icon('check')}<span>يكفي</span>`
 :`<span>${c.state==='promised'?COVERS:figures?'ينقصه '+M(needOf(c,amount)):'عهدته لا تكفي'}</span>`;
const line=(c,figures)=>figures?[numeric(c.custody)>0?'معه '+M(c.custody):'لا نقد معه',numeric(c.reserved)>0&&'محجوز منه '+M(c.reserved),c.promised_count&&'وُعد منه '+M(c.promised)].filter(Boolean).map((x,i)=>`<span>${i?'·\u00a0':''}${E(x)}</span>`).join(' ')
 :c.promised_count?'وُعد منه '+others(c.promised_count):'لا طلبات أخرى معه';
const own=n=>n===1?'لطلبه السابق':n===2?'لطلبيه السابقين':'لطلباته السابقة';
/** What the choice comes to, over the buttons. A captain who covers this pickup is short for the ones he had, not for it. */
const summed=(c,amount,figures)=>!figures?c.state==='enough'?'يكفي':c.state==='promised'?COVERS:'عهدته لا تكفي'
 :c.state==='enough'?'يبقى معه '+M(numeric(c.free)-amount):c.state==='promised'?`ينقصه ${M(c.missing)} ${own(c.promised_count)}`:'ينقصه '+M(needOf(c,amount));
function warning(c,amount,figures){
 if(c.state==='enough')return '';
 if(c.state==='promised')return `يسلّم هذا الطلب الآن، ثم لا يكفي ما يبقى معه ${earlier(c.promised_count)}.`;
 return `الإسناد ممكن، ولا يسلّم المبلغ قبل أن يحصّل ${figures?M(needOf(c,amount))+' على الأقل':'ما يكفي'}.`;
}
function sum(c,amount,figures){
 const minus=v=>`<bdi dir="ltr">−</bdi>\u00a0${E(M(v))}`,row=(dt,dd,cls='')=>`<div${cls}><dt>${E(dt)}</dt><dd>${dd}</dd></div>`,enough=c.state==='enough',warn=warning(c,amount,figures);
 const all=c.state==='promised'?' '+earlier(c.promised_count):c.state==='short'&&c.promised_count?' لكل طلباته':'';
 return `${figures?`<dl class="pc-sum">${row('معه الآن',E(M(c.custody)))}${numeric(c.reserved)>0?row('محجوز لتحويل إلى كابتن آخر',minus(c.reserved)):''}${c.promised_count?row('وُعد منه '+(c.promised_count>2?'لـ'+counted(c.promised_count,'طلب','آخر',{after:true}):others(c.promised_count)),minus(c.promised)):''}${row('هذا الطلب',minus(amount))}${row(enough?'يبقى معه':'ينقصه'+all,E(M(enough?numeric(c.free)-amount:c.missing)),' class="pc-left"')}</dl>`:''}${warn?`<p class="pc-warn">${icon('warning-circle')}<span>${E(warn)}</span></p>`:''}`;
}
/** His cash for this pickup by the answer of the list, so that the wait already has the right order and heights. */
function guessed(last,w){
 if(!last||last.figures===false)return new Map();
 const amount=numeric(w.amount);
 return new Map(last.captains.filter(c=>c.custody!=null).map(c=>{
  const own=c.id===w.captain_id,promised=numeric(c.promised)-(own?amount:0),cash=cashOf(c),free=cash-promised;
  return [c.id,{...c,promised,free,promised_count:c.promised_count-(own?1:0),missing:Math.max(amount-free,0),state:free>=amount?'enough':cash>=amount?'promised':'short'}];
 }));
}
/** Whose area it is, and who works in another province only. Areas that the account does not read fold nobody away. */
function places(w,areas){
 const area=areas.find(a=>a.id===w.area_id),province=w.province_id||area?.province_id,of=list=>new Set(list.map(a=>a.captain_id).filter(Boolean));
 const here=of(areas.filter(a=>province&&a.province_id===province)),any=of(areas);
 return {own:area?.captain_id||null,away:id=>here.size>0&&any.has(id)&&!here.has(id)};
}

/**
 * The choice of a captain for one pickup. w: the request, with its province when known; names: who can be given a pickup;
 * last: the answer of the list; areas; changed: who has it changed while the window was open. html() is the window;
 * ready(form) starts it; then fill(answer) when the cash came, fail() when it did not, wait() when it is asked again.
 */
export function pickupChoice(w,{names,last=null,areas=[],changed=false}){
 const amount=numeric(w.amount),fee=numeric(w.fee),mine=w.captain_id||null,{own,away}=places(w,areas),opened=performance.now();
 let form,cash=guessed(last,w),figures=last?.figures!==false,state='wait',people=names.filter(c=>c.id!==mine),touched=false,sorted=cash.size>0,tops=new Map(),keys=false;
 const known=()=>state==='known',of=id=>cash.get(id);
 const lack=x=>!x||!figures?0:x.state==='short'?needOf(x,amount):numeric(x.missing);
 const rank=(a,b)=>{const x=of(a.id),y=of(b.id);return (x?ORDER.indexOf(x.state):9)-(y?ORDER.indexOf(y.state):9)||(b.id===own)-(a.id===own)||lack(x)-lack(y)||a.name.localeCompare(b.name,'ar');};
 const groups=()=>{const far=people.filter(c=>away(c.id)),here=people.filter(c=>!away(c.id));return here.length?[here,far]:[far,[]];};
 // While it is awaited the words hold their place, unread. After a failure there are none, as before this window knew the cash.
 const words=(id,build,blank)=>{const c=of(id);return state==='failed'?'':known()?c?build(c):'':c?build(c):blank;};
 const waits=()=>state==='wait'?' data-wait aria-hidden="true"':'';
 const stateOf=id=>`<span class="pc-state${of(id)?.state==='enough'?' ok':''}"${waits()}>${words(id,c=>pill(c,amount,figures),`<span>${COVERS}</span>`)}</span>`;
 const lineOf=id=>`<span class="pc-line"${waits()}>${words(id,c=>line(c,figures),'<span>\u00a0</span>')}</span>`;
 const more=id=>words(id,c=>sum(c,amount,figures),'');
 const row=c=>`<div class="pc-cap" data-captain="${E(c.id)}" data-state="${known()&&of(c.id)?.state||''}"><label><input type="radio" name="captain_id" value="${E(c.id)}"><span class="pc-name"><b>${E(c.name)}</b>${c.id===own?near:''}</span>${stateOf(c.id)}${lineOf(c.id)}</label><div class="pc-more"${waits()}>${more(c.id)}</div></div>`;
 const none=()=>{
  const here=groups()[0].map(c=>of(c.id));if(state==='failed'||!here.length||here.some(c=>!c||c.state==='enough'))return '';
  const alone=here.some(c=>c.state==='promised'),place=w.province&&areas.length&&people.some(c=>!away(c.id))?' في '+w.province:'';
  const first=[sorted&&alone&&'من يكفي نقده لهذا الطلب وحده',sorted&&groups()[0].some(c=>c.id===own)&&'كابتن المنطقة',figures&&sorted&&'الأقرب إلى المبلغ'].filter(Boolean);
  return `${icon('wallet')}<span><b>لا كابتن${mine?' آخر':''}${E(place)} يكفي نقده ${alone?'لهذا الطلب مع طلباته السابقة':'الآن'}.</b>${first.length?` ${first[0]} أولًا${first.length>1?'، ثم '+first.slice(1).join('، ثم '):''}.`:''}</span>`;
 };
 const told=()=>state==='wait'?'<span>جارٍ قراءة النقد…</span>':state==='failed'?`<span class="pc-lost">تعذّر عرض النقد</span>${button('إعادة المحاولة','pickup-cash-retry','','text')}`:sorted?'':button('ترتيب بحسب النقد','pickup-cash-sort','','text');
 const held=()=>{const c=of(mine),name=c?.name||names.find(x=>x.id===mine)?.name||w.captain||'—';
  return `<span class="pc-name"><b>${E(name)}</b>${mine===own?near:''}</span>${known()&&!c?'<span class="pc-state">غير متاح للإسناد</span>':stateOf(mine)}${lineOf(mine)}`;};
 const farRows=far=>far.length?`<details class="pc-away"><summary>${icon('map-pin')}<span>كباتن محافظات أخرى</span><b>${N(far.length)}</b>${icon('caret-down')}</summary><div class="pc-rows">${far.map(row).join('')}</div></details>`:'';
 const about=()=>state==='failed'?'':figures?'المبالغ من حساب الكابتن لدى الشركة، وليست عدًّا لما في يده.':'هذا بحسب حساب الكابتن لدى الشركة، وليس عدًّا لما في يده.';
 const go=mine?'إعادة الإسناد':'إسناد الطلب',ask=mine?'يلزم اختيار كابتن آخر':'يلزم اختيار كابتن';
 const html=()=>{
  people.sort(rank);const [here,far]=groups(),empty=none();
  return `${sheetHead(`${mine?'إعادة إسناد':'إسناد'} طلب القبض ${w.request_no?numberTag(w.request_no):''}`,[w.recipient_name||w.name,[w.area,w.province].filter(Boolean).join('، ')].filter(Boolean).join(DOT))}
 <form id="editor" class="pc-form" novalidate><div class="sheet-body">
  ${changed?`<p class="pc-note" role="status">${icon('info')}<span>${mine?`أُسند الطلب إلى ${E(w.captain)} قبل قليل.`:'أُلغي إسناد الطلب قبل قليل.'}</span></p>`:''}
  <div class="pc-need"><span>المبلغ الكامل</span><strong class="amount">${E(M(amount))}</strong><small><span>الصافي ${E(M(amount-fee))}</span> <span>·\u00a0أجرة القبض ${E(M(fee))}</span></small></div>
  ${mine?`<section class="pc-now"><h3>معه الطلب الآن</h3><div class="pc-held">${held()}</div></section>`:''}
  <fieldset class="pc-list" aria-busy="true"><legend class="sr-only">الكابتن</legend><div class="pc-ask"><h3 tabindex="-1">${mine?'إسناده إلى':'من يسلّم المبلغ؟'}</h3><div class="pc-told" role="status">${told()}</div></div>
   <p class="pc-about">${about()}</p>
   <p class="pc-none"${waits()}${empty?'':' hidden'}>${empty}</p>
   <div class="pc-rows">${here.map(row).join('')}</div>
   <div class="pc-cap"><label><input type="radio" name="captain_id" value=""><span class="pc-name"><b>بدون كابتن</b></span><span class="pc-line"><span>يُصرف من المكتب</span></span></label></div>
   ${farRows(far)}</fieldset>
  <p class="pc-about">يصل إشعار إلى الكابتن عند الإسناد.</p><div id="form-error" class="form-error" role="alert"></div></div>
  <footer class="sheet-footer pc-foot"><p data-pc-said role="status">${ask}</p>${button('رجوع','record-back','','secondary')}<button type="submit" class="button primary" disabled>${icon('check')}<span data-pc-go>${go}</span></button></footer></form>`;
 };
 // The line over the buttons says what is chosen, where it asked for it.
 const paint=()=>{
  const id=form.querySelector('[name=captain_id]:checked')?.value,c=id&&known()&&of(id),said=form.querySelector('[data-pc-said]'),word=form.querySelector('[data-pc-go]');
  if(!word)return;   // it is being saved
  const name=id&&people.find(p=>p.id===id)?.name;
  said.textContent=id===undefined?ask:!id?`بدون كابتن${DOT}يُصرف من المكتب`:name+(c?DOT+summed(c,amount,figures):'');
  said.classList.toggle('on',id!==undefined);word.closest('button').disabled=id===undefined;
  word.textContent=id===''?(mine?'إرجاع الطلب للمكتب':'إبقاء الطلب للمكتب'):c&&c.state!=='enough'?'إسناد رغم النقص':go;
 };
 const draw=()=>{
  for(const el of form.querySelectorAll('.pc-cap[data-captain]')){
   const id=el.dataset.captain;el.dataset.state=known()&&of(id)?.state||'';
   el.querySelector('.pc-state').outerHTML=stateOf(id);el.querySelector('.pc-line').outerHTML=lineOf(id);
   const box=el.querySelector('.pc-more');box.outerHTML=`<div class="pc-more"${waits()}>${more(id)}</div>`;
  }
  const now=form.querySelector('.pc-held');if(now)now.innerHTML=held();
  form.querySelector('.pc-told').innerHTML=told();form.querySelector('.pc-list .pc-about').textContent=about();
  const box=form.querySelector('.pc-none'),empty=none(),before=!box.hidden;
  // What was not expected goes under the rows, so that they stay where they are.
  if(empty&&!before)form.querySelector('.pc-list>.pc-rows').after(box);
  box.hidden=!empty;box.innerHTML=empty;box.toggleAttribute('data-wait',state==='wait');box.setAttribute('aria-hidden',String(state==='wait'));
  form.querySelector('.pc-list').setAttribute('aria-busy',String(state==='wait'));
  paint();
 };
 const rows=()=>[...form.querySelectorAll('.pc-cap[data-captain]')],scroller=()=>form.closest('dialog'),top=el=>el.getBoundingClientRect().top;
 const inOrder=()=>{const want=groups().flatMap(list=>[...list].sort(rank)).map(c=>c.id);return rows().every((el,i)=>el.dataset.captain===want[i]);};
 /** The captains take their order by the cash, with a short move from where they stood. */
 const arrange=move=>{
  const from=new Map(rows().map(el=>[el.dataset.captain,el])),was=new Map([...from].map(([id,el])=>[id,top(el)]));
  people.sort(rank);sorted=true;const [here,far]=groups(),of=c=>{if(!from.has(c.id)){const box=document.createElement('div');box.innerHTML=row(c);from.set(c.id,box.firstChild);}return from.get(c.id);};
  if(far.length&&!form.querySelector('.pc-away'))form.querySelector('.pc-list').insertAdjacentHTML('beforeend',farRows(far));
  form.querySelector('.pc-list>.pc-rows').append(...here.map(of));form.querySelector('.pc-away .pc-rows')?.replaceChildren(...far.map(of));
  draw();
  if(move&&!calm())for(const [id,y] of was){const el=from.get(id),by=y-top(el);if(Math.abs(by)>1&&el.getClientRects().length)el.animate([{transform:`translateY(${by}px)`},{transform:'none'}],{duration:220,easing:'cubic-bezier(.22,1,.36,1)'});}
 };
 /** The row that was pressed stays under the finger when the account over it closes; then its own comes whole into view. */
 const settle=el=>{
  const box=scroller(),was=tops.get(el);if(!box)return;
  if(was!=null)box.scrollTop+=top(el)-was;
  const r=el.getBoundingClientRect(),over=r.bottom+8-top(form.querySelector('.sheet-footer')),room=r.top-8-box.querySelector('.sheet-head').getBoundingClientRect().bottom,by=over>0?Math.min(over,Math.max(room,0)):room<0?room:0;
  if(by)box.scrollBy({top:by,behavior:calm()||keys?'instant':'smooth'});
 };
 return {html,
  ready(node){
   form=node;
   for(const used of ['pointerdown','focusin','change'])form.addEventListener(used,e=>{if(e.target.closest('.pc-cap,.pc-away'))touched=true;});
   for(const used of ['pointerdown','keydown','click'])form.addEventListener(used,e=>{if(used!=='click'||!e.target.matches('input')){keys=used==='keydown'||keys&&used==='click';for(const el of form.querySelectorAll('.pc-cap'))tops.set(el,top(el));}},true);
   form.addEventListener('change',e=>{paint();const el=e.target.closest('.pc-cap');if(el)settle(el);});
  },
  /** true when somebody else has it now: the window is drawn anew by the caller. */
  moved:answer=>(answer.request.captain_id||null)!==mine,
  name:id=>people.find(c=>c.id===id)?.name||'',
  chosen:()=>form.querySelector('[name=captain_id]:checked')?.value,
  /** The choice of the window before this one, not saved yet. */
  keep(id){const input=[...form.querySelectorAll('[name=captain_id]')].find(x=>x.value===id);if(!input)return;input.checked=touched=true;const away=input.closest('.pc-away');if(away)away.open=true;paint();},
  sort(moved=true){arrange(moved);form.querySelector('.pc-ask h3').focus({preventScroll:true});},
  wait(){state='wait';draw();form.querySelector('.pc-ask h3').focus({preventScroll:true});},
  fail(){state='failed';draw();},
  fill(answer){
   state='known';figures=answer.figures!==false;cash=new Map(answer.captains.map(c=>[c.id,c]));
   const more=answer.captains.filter(c=>c.id!==mine&&!people.some(p=>p.id===c.id)).map(({id,name})=>({id,name}));people.push(...more);
   // Untouched, the rows take their order; under a finger or once it was scrolled they stay, and the order is offered.
   if(!touched&&scroller()?.scrollTop<2)return arrange(performance.now()-opened>GRACE);
   form.querySelector('.pc-list>.pc-rows').insertAdjacentHTML('beforeend',more.map(row).join(''));
   sorted=inOrder();draw();
  }};
}
/** What is said once it is saved. */
export const assignedWords=(w,name)=>{const no=`طلب القبض${w.request_no?' '+numberTag(w.request_no):''}`;
 return name?`أُسند ${no} إلى ${name}.`:w.captain_id?`أُلغي إسناد ${no}، ويُصرف من المكتب.`:`بقي ${no} للصرف من المكتب.`;};
