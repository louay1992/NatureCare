// What is done to orders from their list and from the page of one, each with its answer per order and «تراجع»
// (console-list-work.js): giving them to the captain of their area or to a chosen one, postponing them, and the state pressed in
// its row. After an order found its captain, «التالي بانتظار الإسناد» opens the oldest one that still waits.
//  · postponeForm(), statusChoices(), waitingWalk(): what they ask, offer and remember, without the page;
//  · createOrderSteps(): console-app.js makes it once and gives it what it needs of the page.
// The functions: 20261231035000_order_batches.sql, 20261231035200_order_undo.sql, 20261231035400_order_captains.sql.
import {escapeHTML as E,ORDER_STATES,orderActions,counted,weekDate,hours,dayKey} from './console-model.js';
import {icon} from './console-views.js';
import {STATUS_META,statusKey,orderItem} from './console-orders.js';
import {FOLLOWUP_REASONS} from './console-postponed.js';
import {readyAppointments,resultArgs,windowWords} from './console-followup-result.js';
import {arabicError,missingFunction} from './console-errors.js';
import {showFieldErrors} from './console-feedback.js';
import {placeMenu} from './console-contact.js';
import {stepWindow,closeSteps} from './console-step-window.js';
import {chooseCaptain,finished,finishedNote} from './console-captain-choice.js';

const of=n=>counted(n,'طلب','',{after:true});
const ASSIGNED={did:['أُسند','أُسندت'],not:'لم يُسند'};

// ---- «تأجيل» ----
// What the agreement does stands with each answer, and neither is chosen beforehand (contract of admin_orders_postpone).
const AGREED=[['yes','نعم، وافق','يُحسب وقت التسليم للكابتن من هذا الموعد.'],['no','لا، موعد مقترح','يظهر «مقترح» حتى يؤكده الزبون، ويبقى وقت الكابتن محسوبًا كما هو.']];
/** The orders that can be postponed: on their way to a customer, with a captain. */
const open=orders=>orders.filter(o=>o.captain&&!finished(o));
/** What is known before it is sent: the orders that are over, the appointments that this one replaces, and the orders that nobody has yet. HTML. */
export function postponeNotes(orders){
 const agreed=orders.filter(o=>o.agreed&&!finished(o)),bare=orders.filter(o=>!o.captain&&!finished(o)),one=orders.length===1,lines=[];
 if(agreed.length)lines.push(one?`اتُّفق مع الزبون على موعد من قبل: ${E(windowWords(agreed[0].agreed))}. الموعد الجديد يحل محله.`
  :`${agreed.length===1?E(agreed[0].title)+' له موعد':counted(agreed.length,'طلب')+' لها موعد'} متفق عليه مع الزبون. الموعد الجديد يحل محله.`);
 if(bare.length)lines.push(one?'الطلب بلا كابتن، ويلزم إسناده قبل التأجيل.':`${counted(bare.length,'طلب')} بلا كابتن، ولا تأجيل قبل الإسناد.`);
 return finishedNote(orders,'ولا تأجيل')+lines.map(text=>`<p class="step-note">${icon('warning-circle')}<span>${text}</span></p>`).join('');
}
const postponeBody=(orders,now)=>{
 const ready=readyAppointments(now),first=ready.find(c=>c.chosen),time=(name,label)=>`<label class="field"><span>${label}</span><input type="time" name="${name}" dir="ltr" value="${first[name]}"></label>`;
 return `${postponeNotes(orders)}<section><h3>الموعد الجديد</h3><div class="creq-reasons call-ready" role="group" aria-label="مواعيد جاهزة">${ready.map(c=>`<button type="button" class="chip" data-window="${c.day} ${c.from} ${c.to}" aria-pressed="false">${E(c.label)}</button>`).join('')}</div>
  <div class="call-when"><label class="field"><span>اليوم</span><input type="date" name="day" dir="ltr" min="${dayKey(now)}" max="${dayKey(now+60*864e5)}" value="${first.day}"></label>${time('from','من الساعة')}${time('to','إلى الساعة')}</div><p class="call-said" aria-live="polite"></p></section>
  <fieldset class="step-agreed"><legend>هل وافق الزبون على هذا الموعد؟</legend>${orders.length>1?'<p class="step-hint">يشمل الجواب كل الطلبات المحددة.</p>':''}${AGREED.map(([value,said,does])=>`<label class="step-answer"><input type="radio" name="agreed" value="${value}"><span><b>${said}</b><small>${does}</small></span></label>`).join('')}<p class="form-error" role="alert"></p></fieldset>
  <fieldset><legend>السبب <small>(اختياري)</small></legend><div class="creq-reasons call-ready" role="group" aria-label="السبب">${Object.entries(FOLLOWUP_REASONS).map(([value,said])=>`<button type="button" class="chip" data-cause="${value}" aria-pressed="false">${E(said)}</button>`).join('')}</div></fieldset>
  <label class="field"><span>ملاحظة للكابتن <small>(اختياري)</small></span><textarea name="note" rows="1" maxlength="500"></textarea></label>`;
};
/** Asks for the new appointment of these orders → {from, to, confirmed, reason, note} or null. */
export function askPostpone(orders,{still=false}={}){
 let cause='';const one=orders.length===1,count=open(orders).length,when=form=>Object.fromEntries(['day','from','to'].map(name=>[name,form.elements[name].value]));
 return stepWindow({name:'nc-postpone',still,title:one?`تأجيل ${orders[0].title}`:`تأجيل ${of(count||orders.length)}`,sub:one?orders[0].who:'',label:one?'تأجيل الطلب':'تأجيل '+of(count||orders.length),body:postponeBody(orders,Date.now()),
  ready(form,{can}){
   can(count>0);
   const follow=()=>{
    const now=when(form),{args}=resultArgs('rescheduled',now,{}),said=form.querySelector('.call-said');
    for(const chip of form.querySelectorAll('[data-window]'))chip.setAttribute('aria-pressed',String(chip.dataset.window===[now.day,now.from,now.to].join(' ')));
    const words=args?`التوصيل ${weekDate(args.p_deliver_from)}، ${hours(args.p_deliver_from,args.p_deliver_to)}. يصل تذكير إلى الكابتن قبله بساعة.`:'';if(said.textContent!==words)said.textContent=words;
   };
   form.addEventListener('input',e=>{follow();if(e.target.name==='agreed')form.querySelector('.step-agreed>.form-error').textContent='';});
   form.addEventListener('click',e=>{
    const chip=e.target.closest('[data-window],[data-cause]');if(!chip)return;
    if(chip.dataset.window)['day','from','to'].forEach((name,n)=>{form.elements[name].value=chip.dataset.window.split(' ')[n];form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));});
    else{cause=cause===chip.dataset.cause?'':chip.dataset.cause;for(const c of form.querySelectorAll('[data-cause]'))c.setAttribute('aria-pressed',String(c.dataset.cause===cause));}
   });
   follow();
  },
  check(form){
   const {args,wrong}=resultArgs('rescheduled',when(form),{}),agreed=form.querySelector('[name=agreed]:checked')?.value;
   if(wrong){showFieldErrors(form,Object.entries(wrong).map(([name,text])=>[form.elements[name],text]));return {};}
   if(!agreed){form.querySelector('.step-agreed>.form-error').textContent='يلزم اختيار جواب.';form.querySelector('[name=agreed]').focus();return {};}
   return {values:{from:args.p_deliver_from,to:args.p_deliver_to,confirmed:agreed==='yes',reason:cause||'other',note:form.elements.note.value.trim()||null}};
  }});
}

// ---- the state in the row ----
/** Whether this order can be given a later appointment: a captain has it, and it has not come to its end. */
export const canPostpone=o=>statusKey(o)!=='waiting'&&!!o.captain_id&&!!ORDER_STATES[o.status]&&!['new','delivered','cancelled','returned','rejected'].includes(o.status);
/**
 * What the state of this order can become: [{act, label, tone, icon, asks, last}, …]. asks: it opens its question first, because it
 * moves money or stock for good, or needs words; the others are done at once and can be taken back.
 * area: the captain of its area, when he can take it now.
 */
export function statusChoices(o,area=''){
 const waiting=statusKey(o)==='waiting',list=[];
 if(waiting&&area)list.push({act:'assign',label:'إسناد إلى '+area,icon:'truck'});
 if(waiting)list.push({act:'choose',label:'إسناد لكابتن…',icon:'users-three'});
 for(const a of orderActions(o).run){
  if(a.kind==='status'){
   // A personal order takes its stock when it leaves, and that is not given back (order_step_block).
   const asks=a.param==='other'||a.param==='in_delivery'&&o.order_source==='personal_wallet';
   list.push({act:'status:'+a.param,label:STATUS_META[a.param][0]+(asks?'…':''),tone:STATUS_META[a.param][1],asks});
  }else if(a.kind!=='note')list.push({act:a.kind+':',label:{deliver:STATUS_META.delivered[0],cancel:'إلغاء الطلب',restore:'استرجاع الطلب',return:'تسجيل مرتجع'}[a.kind]+'…',tone:a.kind==='deliver'?'delivered':'',icon:a.icon,asks:true,last:a.kind==='cancel'});
 }
 if(canPostpone(o)){
  const at=list.findIndex(c=>c.act==='deliver:');list.splice(at<0?0:at,0,{act:'postpone',label:'تأجيل إلى موعد…',icon:'calendar-blank',asks:true});
 }
 return list;
}
const choiceHTML=c=>`<button type="button" class="contact-choice${c.last?' danger':''}" data-status-act="${E(c.act)}">${c.tone?`<span class="status-dot s-${c.tone}" aria-hidden="true"><i></i></span>`:icon(c.icon)}<span>${E(c.label)}</span></button>`;

// ---- «التالي بانتظار الإسناد» ----
const PAGE=50,FAR=20;
/**
 * The orders that wait for a captain, one after the other, the oldest first. read(offset) → {rows, total}. The one she leaves
 * without a captain is not brought again until the walk comes to its end.
 */
export function waitingWalk(read){
 const passed=new Set(),given=new Set();
 return {
  /** This order is being given to a captain from here: its page offers the next one. */
  give:id=>given.add(id),given:id=>given.has(id),
  reset(){passed.clear();given.clear();},
  /** → {id} of the next one, or {left}: none is left but those she passed by. */
  async next(from=''){
   if(from)passed.add(from);
   let left=0;
   for(let offset=0,turn=0;turn<FAR;offset+=PAGE,turn++){
    const {rows=[],total=0}=await read(offset)||{},next=rows.find(o=>!passed.has(o.id));
    if(next)return {id:next.id,order:next};
    left+=rows.filter(o=>o.id!==from).length;
    if(!rows.length||offset+rows.length>=total)break;
   }
   passed.clear();return {id:null,left};
  }
 };
}

/**
 * host: backend, work (console-list-work.js), notify, promptAction; on() → the account may do it and the server knows the steps;
 * find(id) → an order the page has read; areaCaptain(area) → {id, name, ready} or null; act(value): the question of one order as
 * it stands on its page; refresh(id): after a step of its own, reads the lists and the open order again; restore(id, captain,
 * reason); shown(id): opens an order in place of the one on screen; record() → {kind, id} on screen; free() → nothing is in the way, neither a step nor an open form; busy() → a step is on its way; verifyAccess(), session().
 */
export function createOrderSteps(host){
 const {backend,notify}=host;let hand=false,menu=null,gone=false;
 document.addEventListener('pointerdown',()=>{hand=true;},true);document.addEventListener('keydown',()=>{hand=false;},true);
 const walk=waitingWalk(offset=>backend.orders({statuses:['waiting'],sort:'oldest'},offset,PAGE));
 const bare=id=>{const o=host.find(id);return !!o&&statusKey(o)==='waiting';};
 const give=ids=>{for(const id of ids)if(bare(id))walk.give(id);};

 /* ---------- the steps ---------- */
 const moved=orders=>({title:orders.length===1?`نقل ${orders[0].title} إلى كابتن المنطقة`:`نقل ${of(orders.length)} إلى كابتن المنطقة`,description:orders.length===1?orders[0].reason+'.':'هذه الطلبات مع كباتن آخرين، ونقلها يحتاج إلى سبب واحد لها كلها.',label:'نقل'});
 const ASSIGN={id:'assign',list:'orders',label:'إسناد لكابتن المنطقة',icon:'truck',key:'A',noun:'طلب',busy:'جارٍ الإسناد…',words:{...ASSIGNED,was:'الإسناد لكابتن المنطقة قائم من قبل'},
  detail:r=>r.captain?' إلى '+r.captain:'',send(ids,request,{reason=null}={}){give(ids);return backend.assignOrders(ids.map(id=>({order_id:id})),request,reason);},reason:moved};
 const CHOOSE={id:'choose',list:'orders',label:'إسناد لكابتن…',icon:'users-three',key:'C',noun:'طلب',busy:'جارٍ الإسناد…',words:{...ASSIGNED,was:'الطلب مع هذا الكابتن من قبل'},
  detail:r=>r.captain?' إلى '+r.captain:'',ask:orders=>choose(orders),send(ids,request,{captain,reason=null}){give(ids);return backend.assignOrders(ids.map(id=>({order_id:id,captain_id:captain})),request,reason);},
  // The list knew less than the server: the order went to somebody meanwhile.
  reason:orders=>({title:'سبب الإسناد',description:orders.length===1?orders[0].reason+'.':`يلزم سبب واحد لإسناد ${of(orders.length)}.`,label:'إسناد'})};
 const POSTPONE={id:'postpone',list:'orders',label:'تأجيل…',icon:'calendar-blank',key:'P',noun:'طلب',busy:'جارٍ التأجيل…',words:{did:['أُجّل','أُجّلت'],not:'لم يُؤجَّل',was:'الموعد نفسه قائم من قبل'},
  detail:(r,v)=>' إلى '+windowWords({deliver_from:v.from,deliver_to:v.to}),ask:orders=>askPostpone(orders,{still:!hand}),send:(ids,request,v)=>backend.postponeOrders(ids,v,request)};
 const STATUS={id:'status',list:'orders',noun:'طلب',busy:'جارٍ تغيير الحالة…',words:{did:['سُجّل','سُجّلت'],not:'لم تتغيّر حالة',was:'هذه الحالة مسجلة من قبل'},
  detail:(r,v)=>` «${ORDER_STATES[v.status][0]}»`,send:(ids,request,{status,note=null})=>backend.statusOrders(ids,status,request,note),
  // A server without the function alone (20261231035200): the state keeps its question, as on the page of the order.
  gone(ids,v){gone=true;void host.act(`${ids[0]}:status:${v.status}`);}};
 const captainOf=area=>host.areaCaptain(area)?.id||'';
 function choose(orders,more={}){
  const one=orders.length===1?orders[0]:null,held=one?.captain;
  return chooseCaptain(orders,{title:one?held?`نقل ${one.title} إلى كابتن آخر`:`إسناد ${one.title}`:`إسناد ${of(orders.filter(o=>!finished(o)).length||orders.length)}`,label:held?'نقل':'إسناد',current:one?.captainName||'',
   read:ids=>backend.orderCaptains(ids),areaCaptain:captainOf,still:!hand,...more});
 }

 /* ---------- one order, from its page ---------- */
 const itemOf=id=>{const o=host.find(id);return o&&orderItem(o);};
 const assign=(id,button)=>{const o=itemOf(id);return o&&host.work.step(ASSIGN,[o],{button});};
 const move=(id,button)=>{const o=itemOf(id);return o&&host.work.step(CHOOSE,[o],{button});};
 const postpone=(id,button)=>{const o=itemOf(id);return o&&host.work.step(POSTPONE,[o],{button});};
 /** A cancelled order comes back with another captain: its own function, without «تراجع», so it is told in the window. */
 async function restore(id){
  const o=itemOf(id);if(!o)return;
  const session=host.session(),got=await choose([{...o,captain:o.captain||'none'}],{title:`استرجاع ${o.title}`,label:'استرجاع وإسناد',always:true,busy:'جارٍ الاسترجاع…',
   run:async v=>{if(!await host.verifyAccess())throw Error('تغيّرت صلاحية الحساب. يلزم تحديث الصفحة.');await host.restore(id,v.captain,v.reason);}});
  if(!got||session!==host.session())return;
  notify(`استُرجع ${o.title} وأُسند إلى ${got.name}.`,{key:'step'});await host.refresh(id);
 }

 /* ---------- the state in its row ---------- */
 function openStatus(id,from){
  const o=host.find(id);if(!o||!host.on()||host.busy())return;
  if(!host.free()){notify('يلزم حفظ النموذج المفتوح أو إغلاقه قبل تغيير حالة طلب من هنا.',{kind:'info',key:'step'});return;}
  const area=host.areaCaptain(o.area_id),list=statusChoices(o,area?.ready?area.name:'');if(!list.length)return;
  if(!menu){
   menu=document.createElement('dialog');menu.id='status-menu';menu.className='contact-menu status-menu';menu.setAttribute('aria-labelledby','status-menu-title');
   menu.addEventListener('keydown',e=>{
    e.stopPropagation();const way={ArrowDown:1,ArrowUp:-1}[e.key];if(!way)return;
    const all=[...menu.querySelectorAll('[data-status-act]')],at=all.indexOf(document.activeElement);e.preventDefault();all[(at+way+all.length)%all.length]?.focus();
   });
   menu.addEventListener('click',e=>{const b=e.target.closest('[data-status-act]');if(e.target===menu||b||e.target.closest('[data-status-close]'))menu.close();if(b)void pick(menu.dataset.order,b.dataset.statusAct);});
   addEventListener('popstate',()=>menu.close());addEventListener('resize',()=>menu.close());
  }
  menu.dataset.order=id;
  menu.innerHTML=`<header class="contact-head"><div><b id="status-menu-title">حالة ${E(orderItem(o).title)}</b><span class="order-more-of">${E([STATUS_META[statusKey(o)]?.[0],o.customer_name].filter(Boolean).join(' · '))}</span></div><button type="button" class="button icon-button" data-status-close data-contact-close aria-label="إغلاق">${icon('x')}</button></header><div class="contact-choices">${list.map(choiceHTML).join('')}</div>`;
  menu.toggleAttribute('data-still',!hand);document.body.append(menu);menu.showModal();placeMenu(menu,from);
 }
 async function pick(id,act){
  const o=host.find(id),area=o&&host.areaCaptain(o.area_id),choice=o&&statusChoices(o,area?.ready?area.name:'').find(c=>c.act===act);
  // It changed while the menu was open.
  if(!choice){notify('تغيّرت حالة الطلب، ولم يحدث شيء. يمكن فتح الحالة من جديد.',{kind:'info',key:'step'});return;}
  const one=orderItem(o);
  if(act==='assign')return host.work.step(ASSIGN,[one]);
  if(act==='choose')return host.work.step(CHOOSE,[one]);
  if(act==='postpone')return host.work.step(POSTPONE,[one]);
  const status=act.startsWith('status:')&&act.slice(7);
  if(!status||gone||choice.asks&&status!=='other')return host.act(`${id}:${act}`);
  if(status!=='other')return host.work.step(STATUS,[one],{values:{status}});
  const said=await host.promptAction({title:'تغيير حالة '+one.title,description:'ستُسجَّل الحالة «ملاحظة أخرى» في سجل الطلب.',label:'حفظ الحالة',note:'required'});
  if(said)return host.work.step(STATUS,[one],{values:{status,note:said.note}});
 }
 document.addEventListener('click',e=>{
  // On a phone the whole card is one button: a press on its state is the press on the state.
  const from=e.target.closest?.('[data-status-menu]');if(!from)return;
  e.preventDefault();e.stopPropagation();openStatus(from.dataset.statusMenu,from);
 },true);

 /* ---------- the next one that waits ---------- */
 async function next(from,button){
  if(!host.free())return;
  const session=host.session(),free=host.working(button,'جارٍ البحث…');let found;
  try{found=await walk.next(from);}
  catch(e){if(session===host.session())notify(arabicError(e,'تعذّرت قراءة الطلبات المنتظرة. يمكن إعادة المحاولة.'),{kind:'error',key:'next',action:{label:'إعادة المحاولة',run:()=>next(from,button)}});return;}
  finally{free();}
  if(session!==host.session()||!host.free()||host.record()?.id!==from)return;
  if(found.id)return host.shown(found.order);
  notify(found.left?`لا طلب بعد هذا بانتظار الإسناد. بقي ${counted(found.left,'طلب')} بلا كابتن من قبله.`:'لا طلبات أخرى بانتظار الإسناد.',{kind:found.left?'info':'success',key:'next'});
 }
 return {
  actions:[ASSIGN,CHOOSE,POSTPONE],assign,move,postpone,restore,next,openStatus,give:id=>give([id]),
  /** Where the page of this order puts «التالي بانتظار الإسناد»: 'lead' once it has its captain, 'more' while it waits, ''. */
  place:o=>statusKey(o)==='waiting'?'more':walk.given(o.id)&&o.captain_id&&!['delivered','cancelled','returned','rejected'].includes(o.status)?'lead':'',
  reset(){walk.reset();gone=false;menu?.close();closeSteps();}
 };
}
