// A captain's question and its answer, with one button (admin_decision_resolve, 20261231090000_decision_resolve.sql): the reply also
// corrects the address, sets the amount, postpones the order or cancels it. The server does all of it or nothing. What he will read
// is written here before the press as the server writes it, and what was done is read from its answer. A server without the function
// keeps the reply of before (decisionSheet in console-captain-ops.js).
import {escapeHTML as E,number as N,money as M,ago,span,date,clock,dayKey,weekDate,counted,latinDigits,waitRows} from './console-model.js';
import {icon,button,readError} from './console-views.js';
import {arabicError,missingFunction,unknownOutcome} from './console-errors.js';
import {working,withBusy,showFieldErrors,clearFieldErrors} from './console-feedback.js';
import {resultArgs} from './console-followup-result.js';

export const DECISION_REASONS={price:'السعر',address:'العنوان',products:'المنتجات',refused:'رفض الزبون',damaged:'تلف في البضاعة',other:'سبب آخر'};
const DAY=864e5,HOURS=['10:00','18:00'];
// The name of the choice, its mark, and the button that does it.
const ACTS={
 address:['تصحيح العنوان','map-pin','تصحيح العنوان وإرسال الرد'],price:['تعديل المبلغ','tag','تعديل المبلغ وإرسال الرد'],keep_price:['إبقاء المبلغ','check','إبقاء المبلغ وإرسال الرد'],
 postpone:['تأجيل','calendar-blank','تأجيل الطلب وإرسال الرد'],cancel:['إلغاء الطلب','x','إلغاء الطلب وإرسال الرد'],reply:['رد فقط','note-pencil','إرسال الرد'],
};
const CHANGES=new Set(['address','price','postpone','cancel']);

/* ---------- the words of the server ---------- */
const trim=v=>String(v??'').replace(/^[ \t\r\n\u00a0]+|[ \t\r\n\u00a0]+$/g,'');
const cents=v=>Math.round(Number(v)*100);
const amount=v=>N(cents(v)/100,{min:cents(v)%100?2:0,max:2})+' ل.س';
const WEEK=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
const MONTHS=['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'];
const dayWords=v=>{const [y,m,d]=dayKey(v).split('-').map(Number);return `${WEEK[new Date(Date.UTC(y,m-1,d)).getUTCDay()]} ${d} ${MONTHS[m-1]}`;};
/** An appointment as the server writes it to the captain: «الثلاثاء 29 كانون الأول من 10:00 إلى 18:00». */
export const whenWords=(from,to)=>`${dayWords(from)} من ${clock(from)} إلى ${dayKey(from)===dayKey(to)?'':dayWords(to)+' '}${clock(to)}`;
const moment=(day,time)=>new Date(`${day}T${time}:00+03:00`);

/* ---------- what may be done ---------- */
/** {list, why}: the choices for this question, the first one chosen, and what keeps the order as it is. */
export function choicesOf(d){
 const o=d.order,ask=d.reason;
 if(!['address','price','refused'].includes(ask))return {list:['reply'],why:null};
 if(!o)return {list:ask==='price'?['keep_price','reply']:['reply'],why:null};
 if(ask==='price'){
  if(o.can_change&&o.price?.can_change)return {list:['price','keep_price'],why:null};
  // The amount stays by a reply alone, while the order goes on: a waiting request of the captain needs the right to the orders.
  const may=o.can_change||/^لا صلاحية/.test(o.why||'')&&o.price?.asked==null;
  return {list:may?['keep_price','reply']:['reply'],why:(o.can_change?o.price?.why:o.why)||null};
 }
 if(!o.can_change)return {list:['reply'],why:o.why||null};
 return {list:ask==='address'?['address','reply']:['postpone','cancel','reply'],why:null};
}
/** What an amount as it was typed means: {total, state: empty, same, low, high or ok, takes, all}. takes: what comes out of the
    marketer's profit; null when it is not known to the cent, undefined when the order is not a marketer's. */
export function priceOf(d,text){
 const p=d.order?.price||{},said=latinDigits(text).replace(/[\s\u00a0,]/g,'');
 if(!/^\d+(\.\d+)?$/.test(said))return {total:null,state:'empty'};
 const total=cents(said)/100,exact=p.profit!=null&&cents(p.total)-cents(p.lowest)===cents(p.profit);
 const state=cents(total)===cents(p.total)?'same':cents(total)<cents(p.lowest)?'low':p.only_down&&total>p.total?'high':'ok';
 return {total,state,takes:p.profit==null?undefined:exact?(cents(p.total)-cents(total))/100:null,all:exact&&state==='ok'&&cents(total)===cents(p.lowest)};
}
const booked=(d,v)=>{const a=d.order?.appointment;return !!a&&Date.parse(a.deliver_from)===moment(v.day,v.from).getTime()&&Date.parse(a.deliver_to)===moment(v.day,v.to).getTime();};
const sameAddress=(d,v)=>trim(v.address)===trim(d.order?.address);
/** The line the captain reads first; '' while there is none to write. */
export function lineOf(d,act,v){
 if(act==='keep_price')return `يبقى المبلغ ${amount(d.order?.price?.total??d.total)}.`;
 if(act==='price'){const p=priceOf(d,v.total);return p.state==='ok'?`المبلغ الجديد ${amount(p.total)}.`:'';}
 if(act==='cancel'){const why=trim(v.reason);return why?'أُلغي الطلب. السبب: '+why:'';}
 if(act==='address'){
  const place=trim(v.address),same=sameAddress(d,v),o=d.order;if(!place||same&&!(o.map_url&&v.map==='drop'))return '';
  return (same?'العنوان كما هو: ':'العنوان الجديد: ')+place+(o.map_url&&v.map?v.map==='drop'?'\nحُذف رابط الموقع القديم.':'\nرابط الموقع القديم باقٍ.':'')+(!same&&o.door?`\nعنوان باب المنزل القديم باقٍ: ${o.door}.`:'');
 }
 if(act==='postpone'){
  const same=v.day&&v.from&&v.to&&booked(d,v);
  if(!v.day||!v.from||!v.to||moment(v.day,v.to)<moment(v.day,v.from)||same&&!v.agreed)return '';
  return (same?'تأكد موعد التوصيل: ':'أُجّل التوصيل إلى ')+whenWords(moment(v.day,v.from),moment(v.day,v.to))+'.'+(v.agreed?'\nوافق الزبون على الموعد.':'');
 }
 return '';
}
/** What the press sends: {data, note}, or `wrong`: {field: what is wrong}, in the rules of the server. */
export function replyArgs(d,act,v,now=Date.now()){
 const wrong={},note=trim(v.note)||null,most=act==='reply'?1000:400;let data={};
 if(act==='reply'&&!note)wrong.note='المطلوب نص الرد.';
 else if(note?.length>most)wrong.note=`أطول من ${counted(most,'حرف','',{after:true})}.`;
 if(act==='price'){
  const p=priceOf(d,v.total);
  if(p.state==='empty')wrong.total='المطلوب المبلغ الجديد.';else if(p.state!=='ok')wrong.total=priceProblem(d,p);
  data={total:p.total};
 }
 if(act==='address'){
  data={address:trim(v.address),...d.order.map_url&&{map:v.map}};
  if(!data.address)wrong.address='المطلوب العنوان الصحيح.';else if(data.address.length>500)wrong.address='أطول من 500 حرف.';
  else if(!lineOf(d,act,v))wrong.address='هذا هو العنوان المسجّل. يلزم تصحيحه، أو اختيار «رد فقط».';
 }
 if(act==='postpone'){
  const sent=resultArgs('rescheduled',{day:v.day,from:v.from,to:v.to},{},now);
  if(sent.wrong)Object.assign(wrong,sent.wrong);
  // Only a question about a customer who refused is postponed here, so it is what she asked for: the marketer reads the reason.
  else data={deliver_from:sent.args.p_deliver_from,deliver_to:sent.args.p_deliver_to,reason:'customer_request',...v.agreed&&{confirmed:true}};
  if(!sent.wrong&&booked(d,v)&&!v.agreed)wrong.day='الطلب مؤجل إلى هذا الموعد. يلزم موعد آخر، أو تأكيد موافقة الزبون عليه.';
 }
 if(act==='cancel'){data={reason:trim(v.reason)};if(!data.reason)wrong.reason='المطلوب سبب الإلغاء.';else if(data.reason.length>500)wrong.reason='أطول من 500 حرف.';}
 return Object.keys(wrong).length?{wrong}:{data,note};
}
const priceProblem=(d,p)=>{
 const o=d.order.price;
 if(p.state==='low')return p.takes==null||o.profit==null?`أقل من الممكن. أقل مبلغ ممكن ${amount(o.lowest)}.`:`أقل من الممكن. الخصم ${amount(p.takes)} وربح المسوّقة ${amount(o.profit)}.`;
 return p.state==='high'?`لا يُرفع مبلغ طلب المسوّقة. المبلغ المسجّل ${amount(o.total)}.`:'هذا هو المبلغ المسجّل.';
};

/* ---------- what came of it ---------- */
/** The title and the facts of the answer: [[label, value, 'wide'?], …]. */
export function doneOf(a){
 const c=a.change||{},said=' وأُرسل الرد إلى الكابتن';
 if(a.action==='address'){
  const same=c.address===c.address_before;
  return {title:(same?'حُذف رابط الموقع':'صُحّح العنوان')+said,rows:[...c.map?[['رابط الموقع القديم',c.map==='drop'?'حُذف':'باقٍ']]:[],[same?'العنوان كما هو':'العنوان الجديد',c.address,'wide'],...c.door?[['عنوان باب المنزل القديم باقٍ',c.door,'wide']]:[]]};
 }
 if(a.action==='price')return {title:'عُدّل المبلغ'+said,rows:[['المبلغ قبل التعديل',amount(c.total_before)],['المبلغ الجديد',amount(c.total)]]};
 if(a.action==='keep_price')return {title:'بقي المبلغ كما هو'+said,rows:[['المبلغ',amount(c.total)]]};
 if(a.action==='postpone')return {title:(/^تأكد/.test(a.line||'')?'تأكد الموعد':'أُجّل الطلب')+said,rows:[['موعد التوصيل',whenWords(c.deliver_from,c.deliver_to),'wide'],['موافقة الزبون',c.confirmed?'وافق على الموعد':'لم تُؤكَّد بعد']]};
 if(a.action==='cancel')return {title:'أُلغي الطلب'+said,rows:[['سبب الإلغاء',c.reason,'wide']]};
 return {title:'أُرسل الرد إلى الكابتن',rows:[]};
}
/** Who answered before this press, from the only refusal that is news and no error; null for the others. */
export function answeredBefore(e){
 if(e?.code!=='PT409'||!e.details)return null;
 try{const was=typeof e.details==='string'?JSON.parse(e.details):e.details;return was?.status&&was.status!=='open'?was:null;}catch{return null;}
}

/* ---------- drawing ---------- */
const no=d=>`<bdi dir="ltr">#${E(d.order_no)}</bdi>`;
const head=d=>`<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">طلب قرار · ${E(DECISION_REASONS[d.reason]||d.reason||'')}</h2><p>الطلب ${no(d)} · الكابتن ${E(d.captain||'—')}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
const fact=([label,value,wide])=>`<div${wide?' class="wide"':''}><dt>${E(label)}</dt><dd>${E(value??'—')}</dd></div>`;
const facts=rows=>rows.length?`<dl class="transfer-facts dr-done-facts">${rows.map(fact).join('')}</dl>`:'';
const field=(label,html,help='',attrs='')=>`<label class="field wide"${attrs}><span>${label}</span>${html}${help&&`<small class="field-help">${help}</small>`}</label>`;
/** «ينتظر منذ 3 ساعات», and never a bare date: what matters is how long. */
export function waited(d,now=Date.now()){
 const days=Math.floor((now-Date.parse(d.created_at))/DAY),word=days>30?'منذ '+span(days,'يوم'):ago(d.created_at,now);
 return 'ينتظر '+(word==='الآن'||!word?'منذ أقل من دقيقة':word);
}
const ask=(d,at)=>`<section class="detail-block dr-ask"><h3 class="sr-only">ما يحتاجه الكابتن</h3><p>${E(d.note||'—')}</p><small${d.status==='open'?'':' class="is-past"'}>${icon('clock-counter-clockwise')}${E(d.status==='open'?waited(d,at):'أُرسل '+date(d.created_at))}</small></section>
 <dl class="dr-facts"><div><dt>الزبون</dt><dd>${E(d.customer||'—')}</dd></div><div><dt>المبلغ</dt><dd><bdi>${d.total==null?'—':E(M(d.total))}</bdi></dd></div></dl>`;
// An account that does not read the orders has no way to one.
const orderButton=(d,style='secondary')=>d.order===null?'':button('عرض الطلب','order',d.order_id,style,'package');
const choice=(name,legend,rows,picked,cls='')=>`<fieldset class="dr-choice${cls}"><legend>${legend}</legend>${rows.map(([value,label,mark,hidden])=>`<label${hidden?' hidden':''}><input type="radio" name="${name}" value="${value}"${value===picked?' checked':''}><span>${mark?icon(mark):''}<b>${label}</b></span></label>`).join('')}</fieldset>`;

/** What the form opens on: the amount he asked for, the hours of the appointment there is, his own words as the reason. */
export function startValues(d,at=Date.now()){
 const o=d.order||{},a=o.appointment,same=a&&dayKey(a.deliver_from)===dayKey(a.deliver_to),[from,to]=same?[clock(a.deliver_from),clock(a.deliver_to)]:HOURS;
 let day=dayKey(at+DAY);if(a&&booked(d,{day,from,to}))day=dayKey(at+2*DAY);
 return {act:choicesOf(d).list[0],address:o.address||'',map:o.map_url?'keep':'',total:o.price?.asked==null?'':amount(o.price.asked).replace(' ل.س',''),day,from,to,agreed:false,reason:trim(d.note).slice(0,500),note:''};
}
const costHTML=(d,p,told)=>{
 const o=d.order.price;
 if(told&&!['ok','empty'].includes(p.state))return `<div class="dr-cap" role="alert"><p>${icon('warning-circle')}<span>${E(priceProblem(d,p))}</span></p>${p.state==='low'?button('استخدام '+amount(o.lowest).replace(' ل.س',''),'ops-lowest','','secondary'):''}</div>`;
 const takes=p.state!=='ok'||p.takes===undefined?[]:[p.takes===null?['الفرق','يُخصم من ربح المسوّقة']:['يُخصم من ربح المسوّقة',amount(p.takes)+(p.all?'، كامل ربحها':'')]];
 return `<dl class="dr-facts dr-cost">${[...takes,...o.lowest>0?[['أقل مبلغ ممكن',amount(o.lowest)]]:[]].map(fact).join('')}</dl>`;
};
// An amount that is there and cannot be is corrected, not written.
const emptyLine=v=>v.act==='price'&&v.total?'يظهر المبلغ الجديد هنا بعد تصحيحه.':EMPTY[v.act]||'';
const EMPTY={address:'يظهر العنوان الجديد هنا بعد تصحيحه.',price:'يظهر المبلغ الجديد هنا بعد كتابته.',postpone:'يظهر الموعد الجديد هنا بعد اختياره.',cancel:'يظهر سبب الإلغاء هنا بعد كتابته.'};
const goWords=(d,v)=>v.act==='address'&&d.order?.map_url&&v.map==='drop'&&sameAddress(d,v)?'حذف الرابط وإرسال الرد':v.act==='postpone'&&v.agreed&&v.day&&v.from&&v.to&&booked(d,v)?'تأكيد الموعد وإرسال الرد':ACTS[v.act][2];
const noteWords=act=>act==='reply'?'نص الرد (مطلوب)':'ملاحظة للكابتن (اختياري)';
const agreedHelp=yes=>yes?'يظهر الموعد أيضًا في متابعة الزبون لطلبه.':'يظهر للزبون في متابعة طلبه موعدًا مقترحًا.';
const goMark=act=>act==='cancel'?'x':'check';
const DAYS=at=>[[dayKey(at+DAY),'غدًا'],[dayKey(at+2*DAY),'بعد غد'],['other','يوم آخر']];
// Each choice has its own fields under it; only those of the chosen one are seen.
const panel=(act,chosen,html)=>`<div class="dr-panel" data-dr-for="${act}"${act===chosen?'':' hidden'}>${html}</div>`;
const PANELS={
 address:(d,v)=>field('العنوان الصحيح',`<textarea name="address" rows="2" maxlength="500">${E(v.address)}</textarea>`,'المسجّل الآن: '+E(d.order.address||'—'))
  +(d.order.map_url?choice('map','رابط الموقع القديم',[['keep','إبقاء'],['drop','حذف']],v.map,' dr-inline'):'')+(d.order.door?`<p class="field-help dr-door">عنوان باب المنزل القديم باقٍ: ${E(d.order.door)}</p>`:''),
 price:(d,v)=>field('المبلغ الجديد',`<input name="total" inputmode="decimal" autocomplete="off" dir="ltr" value="${E(v.total)}"${wrongAmount(d,v)?' aria-invalid="true"':''} aria-describedby="dr-cost">`)+`<div id="dr-cost">${costHTML(d,priceOf(d,v.total),!!v.total)}</div>`,
 postpone:(d,v,at)=>{
  const days=DAYS(at),known=days.some(([key])=>key===v.day);
  return `<div class="dr-days" role="group" aria-label="يوم التوصيل">${days.map(([key,label])=>`<button type="button" class="chip" data-action="ops-day" data-value="${key}" aria-pressed="${known?key===v.day:key==='other'}">${label}</button>`).join('')}</div>
   ${field('يوم التوصيل',`<input type="date" name="day" dir="ltr" value="${v.day}" min="${dayKey(at)}" max="${dayKey(at+60*DAY)}">`,'',` data-dr-day${known?' hidden':''}`)}
   <div class="dr-when">${icon('calendar-blank')}<p><b data-dr-date>${E(weekDate(v.day))}</b><span data-dr-hours>${E(hoursWords(v))}</span></p><button type="button" class="button text" data-action="ops-hours" aria-expanded="false" aria-controls="dr-hours"><span>تغيير الساعات</span></button></div>
   <div class="dr-hours" id="dr-hours" hidden>${field('من الساعة',`<input type="time" name="from" dir="ltr" value="${v.from}">`)}${field('إلى الساعة',`<input type="time" name="to" dir="ltr" value="${v.to}">`)}</div>
   ${choice('agreed','هل وافق الزبون على هذا الموعد؟',[['no','لا، موعد مقترح'],['yes','نعم، وافق']],'no')}<p class="field-help dr-agreed" data-dr-agreed>${agreedHelp(false)}</p>`;
 },
 cancel:(d,v)=>field('سبب الإلغاء (مطلوب)',`<textarea name="reason" rows="1" maxlength="500">${E(v.reason)}</textarea>`,'من كلام الكابتن، ويمكن تعديله. يُحفظ في سجل الطلب.'),
};
const hoursWords=v=>v.from&&v.to?`من ${v.from} إلى ${v.to}`:'—';
// One that was asked for already may be too low: the form opens saying so.
const wrongAmount=(d,v)=>['low','high','same'].includes(priceOf(d,v.total).state);
const go=(d,v)=>`<button type="submit" class="button ${v.act==='cancel'?'danger':'primary'}" value="send"${v.act==='price'&&wrongAmount(d,v)?' disabled':''}>${icon(goMark(v.act))}<span>${goWords(d,v)}</span></button>`;
/** An open question with its reply. at: the moment it was opened, so that it reads the same until something changes. */
export function replyHTML(d,at){
 const {list,why}=choicesOf(d),v=startValues(d,at),line=lineOf(d,v.act,v),all=list.includes('reply')?list:[...list,'reply'];
 return head(d)+`<form id="decision-reply" class="dr" data-id="${E(d.id)}" data-unsaved novalidate><div class="sheet-body" data-decision="${E(d.id)}"><div class="dr-said"></div>
  ${ask(d,at)}${why?`<p class="info-note dr-why">${icon('info')}<span>${E(why)}</span></p>`:''}
  ${all.length>1?choice('act','القرار',all.map(act=>[act,ACTS[act][0],ACTS[act][1],!list.includes(act)]),v.act):'<input type="hidden" name="act" value="reply">'}
  ${all.filter(act=>PANELS[act]).map(act=>panel(act,v.act,PANELS[act](d,v,at))).join('')}
  <section class="dr-sends"><h3>${icon('truck')}يصل إلى الكابتن</h3><p class="dr-line${line?'':' is-empty'}"${v.act==='reply'?' hidden':''}>${E(line||emptyLine(v))}</p>
   <label class="field wide"><span data-dr-note>${noteWords(v.act)}</span><textarea name="note" rows="1" maxlength="1000"></textarea></label></section>
  <div id="ops-form-error" class="form-error" role="alert"></div></div>
  <footer class="sheet-footer" role="presentation">${orderButton(d)}${go(d,v)}</footer></form>`;
}
/** The words of the captain while the order behind them is read, or when it could not be. */
const waitHTML=(d,at,error='')=>head(d)+`<div class="sheet-body" data-decision="${E(d.id)}" aria-busy="${!error}">${ask(d,at)}${error?readError(error,'ops-read',d.id):`<p class="sr-only" role="status">جارٍ تحميل الطلب…</p>${waitRows({row:52,head:0,card:52,flat:0,rows:3})}`}</div>
 <footer class="sheet-footer" role="presentation">${orderButton(d)}</footer>`;
const reached=d=>{
 const r=d.resolution,line=r?.line||'',note=r?r.reply_note:d.answer;
 return `<section class="detail-block dr-reached"><h3>الرد الذي وصل إلى الكابتن</h3>${line?`<p class="ops-note"><b>${E(line)}</b></p>`:''}${note?`<p class="ops-note">${E(note)}</p>`:''}<small>${E([d.answered_by,d.answered_at&&date(d.answered_at)].filter(Boolean).join(' · '))}</small></section>`;
};
const card=(title,text,mark='info',tone='')=>`<div class="creq-done ${tone}" role="status" tabindex="-1"><span class="creq-done-mark">${icon(mark)}</span><div><b>${E(title)}</b>${text?`<small>${E(text)}</small>`:''}</div></div>`;
const nextButton='<button type="button" class="button primary" data-action="ops-next"><span>التالي</span>'+icon('arrow-left')+'</button>';
/** An answered or closed question. again: a new reply may be written over it; before {kept}: somebody answered before this press. */
export function answeredHTML(d,at,{again=false,before=null,next=false}={}){
 return head(d)+`<form id="decision-again" class="dr" data-id="${E(d.id)}" data-unsaved novalidate><div class="sheet-body" data-decision="${E(d.id)}">
  ${before?card(d.answered_by?'سبق الرد من '+d.answered_by:'سبق الرد على هذا الطلب',before.changed?'هذا الإجراء لم يُنفَّذ، ولم يُرسل رد آخر.':'لم يُرسل رد آخر.'):''}${ask(d,at)}${reached(d)}
  ${before?.kept?`<section class="detail-block ops-kept"><label class="field wide"><span>ما كُتب ولم يُرسل</span><textarea rows="3" readonly>${E(before.kept)}</textarea></label>${button('نسخ','ops-copy','','secondary','copy')}</section>`:''}
  ${again?`<div class="dr-panel" data-dr-again hidden>${field('رد جديد يحل محل السابق',`<textarea name="answer" rows="3" maxlength="1000" aria-describedby="ops-form-error"></textarea>`,'يصل إلى الكابتن إشعارًا. لا يغيّر الطلب.')}</div>`:''}
  <div id="ops-form-error" class="form-error" role="alert"></div></div>
  <footer class="sheet-footer" role="presentation">${orderButton(d,next||again?'secondary':'primary')}${next?nextButton:again?button('رد جديد','ops-again','','secondary','note-pencil')+`<button type="submit" class="button primary" value="again" hidden>${icon('check')}<span>إرسال الرد الجديد</span></button>`:''}</footer></form>`;
}
/** What the press did, from the answer of the server. next: the way on stands in the footer. */
export function doneHTML(d,{next=true}={}){
 const {title,rows}=doneOf(d);
 return head(d)+`<div class="sheet-body" data-decision="${E(d.id)}">${card(title,'أُغلق طلب القرار.','check-circle','approved')}
  ${facts([['الزبون',d.customer],...rows,...d.reply_note?[[d.action==='reply'?'الرد':'ملاحظة للكابتن',d.reply_note,'wide']]:[]])}${next?'<div data-dr-next></div>':''}</div>
  <footer class="sheet-footer" role="presentation">${orderButton(d)}${next?nextButton:''}</footer>`;
}
const nextHTML=({row,left},now)=>row?`<section class="dr-next"><small>التالي</small><b>${E(DECISION_REASONS[row.reason]||row.reason)} · الطلب ${no(row)}</b><p>${E(row.captain||'—')} · ${E(waited(row,now))}</p></section>`:'<section class="dr-next"><b>لا طلبات أخرى بانتظار الرد</b></section>';

/* ---------- the form ---------- */
const valuesOf=form=>{const f=form.elements,at=name=>f[name]?.value||'';return {act:at('act'),address:at('address'),map:at('map'),total:at('total'),day:at('day'),from:at('from'),to:at('to'),agreed:at('agreed')==='yes',reason:at('reason'),note:at('note')};};

/**
 * ctx: that of captainOps (console-captain-ops.js). old(d, options): the reply of a server without the function. written(d, answer):
 * the lists, the numbers and the order are read again. The controller owns the one open question.
 */
export function decisionReply({ctx,old,written}){
 const {state,backend,sheet}=ctx,ops=()=>state.captainOps;
 // open {d, at, ended, next}: the question on the screen. attempt: a press whose answer never came; the same press is the same
 // request, so the server does it once. held: what was refused, until something in it changes.
 let open=null,attempt=null,held='',turn=0,timer=0;
 const form=()=>sheet.open?sheet.querySelector('#decision-reply'):null;
 const here=id=>sheet.open&&open?.d.id===id&&!!sheet.querySelector(`[data-decision="${CSS.escape(id)}"]`);
 const signOf=(d,act,args)=>JSON.stringify([d.id,act,args.data,args.note]);
 async function read(id){
  const d=await backend.decisionDetail(id);if(d?.id!==id)return null;
  ops().resolve=d.order!==undefined;return d;
 }
 const may=()=>!!ctx.canEdit?.('decisions'),inPass=id=>!!ctx.pass?.holds('decision',id);
 const draw=({d,at,ended})=>{
  if(d.status==='open'&&!ended)return may()?replyHTML(d,at):answerless(d,at);
  return answeredHTML(d,at,{again:may()&&!ended,before:ended?.before||null,next:!!ended?.before&&!inPass(d.id)});
 };
 const answerless=(d,at)=>head(d)+`<div class="sheet-body" data-decision="${E(d.id)}">${ask(d,at)}<p class="info-note">${icon('info')}<span>يرد عليه من يملك صلاحية تعديل طلبات القرار.</span></p></div><footer class="sheet-footer" role="presentation">${orderButton(d,'primary')}</footer>`;
 // In the window that is open for this question only what is under its head changes, and what others put there stays.
 function put(html,next=false){
  const {id}=open.d;
  if(!here(id)){(next?ctx.replaceRecord:ctx.openRecord)(html,{kind:'decision',id});return;}
  const parts=document.createElement('template');parts.innerHTML=html;parts.content.querySelector('.sheet-head').remove();
  const was=[...sheet.querySelectorAll(':scope>form,:scope>.sheet-body,:scope>.sheet-footer,:scope>.live-notice')];
  was[0].before(parts.content);was.forEach(node=>node.remove());
 }
 // The question follows what others do to it, unless the pass holds it: that one reads its items itself.
 function follow(){
  const {d}=open,html=draw(open),mine=open;
  if(!ctx.live||inPass(d.id)||open.ended)return html;
  open.entry={section:'decisions',listed:false,data:d,html,async read(){
   const now=await read(d.id);if(!now)return {gone:true};if(open!==mine)return {data:d,html};
   return {data:now,html:draw({...mine,d:now}),painted(){mine.d=now;},...now.status!=='open'&&d.status==='open'&&{settled:{title:now.answered_by?'سبق الرد من '+now.answered_by:'سبق الرد على هذا الطلب',why:'لا يُرسل رد من هنا. ما كُتب باقٍ للقراءة.',keep:'حسنًا',closes:'#decision-reply [type=submit]'}}};
  }};
  return html;
 }
 const followed=()=>{if(open.entry)ctx.live().record('decision',open.d.id,open.entry);};
 /** d: a row of a list, or the detail. ended: it waits no more, and there is nothing to send. next: it takes the place of the record
     that is open. The order behind a row is read under its words. */
 function show(d,{ended=null,next=false}={}){
  // A detail that says nothing of the order is that of a server without the function.
  if(d.order===undefined&&('can_draft' in d||ops().resolve===false)){open=null;return ended?old(d,{ended}):old(d);}
  ++turn;clearTimeout(timer);attempt=null;held='';open={d,at:Date.now(),ended,next:null};
  if(d.order!==undefined){put(follow(),next);followed();return;}
  put(waitHTML(d,open.at),next);void fill();
 }
 async function fill(){
  const mine=open,my=++turn,session=ctx.session(),{d}=mine,still=()=>my===turn&&open===mine&&session===ctx.session()&&here(d.id);
  let now=null,failed=null;
  try{now=await read(d.id);}catch(e){if(missingFunction(e))now=d;else failed=e;}
  if(!still())return;
  // Nothing says yet that this server has the function: its lists have the row, and its reply is the one of before.
  if(!failed&&!now&&!ops().resolve)now=d;
  if(failed||!now){put(waitHTML(d,mine.at,failed?arabicError(failed,'تعذّر تحميل الطلب. يمكن إعادة المحاولة.'):'طلب القرار غير موجود. يلزم تحديث القائمة.'));return;}
  if(now.order===undefined){ops().resolve=false;open=null;return mine.ended?old({...d,...now},{ended:mine.ended}):old({...d,...now});}
  mine.d=now;const focused=sheet.contains(document.activeElement);put(follow());followed();
  if(focused&&!sheet.contains(document.activeElement))sheet.querySelector('#sheet-title')?.focus({preventScroll:true});
 }
 /** By its id alone, from an address or when its row left the list → false when there is none. */
 async function byId(id){const session=ctx.session(),d=await read(id);if(session!==ctx.session())return true;if(!d)return false;show(d);return true;}

 // What stands around the fields follows them. told: a wrong amount is said (not while it is being typed).
 function sync(f=form(),{told=true}={}){
  if(!f||!open)return;
  const {d}=open,v=valuesOf(f),line=lineOf(d,v.act,v),main=f.querySelector('[type=submit]'),at=f.querySelector('.dr-line');
  for(const part of f.querySelectorAll('[data-dr-for]'))part.hidden=part.dataset.drFor!==v.act;
  at.hidden=v.act==='reply';at.classList.toggle('is-empty',!line);if(at.textContent!==(line||emptyLine(v)))at.textContent=line||emptyLine(v);
  f.querySelector('[data-dr-note]').textContent=noteWords(v.act);
  let bad=false;
  if(v.act==='price'){
   const p=priceOf(d,v.total);bad=told&&wrongAmount(d,v);
   const cost=f.querySelector('#dr-cost'),html=costHTML(d,p,told);if(cost.drawn!==html){cost.drawn=html;cost.innerHTML=html;}
   const total=f.elements.total;if(!('wrong' in total.dataset))bad?total.setAttribute('aria-invalid','true'):total.removeAttribute('aria-invalid');
  }
  if(v.act==='postpone'){
   const other=!f.querySelector('[data-dr-day]').hidden;
   for(const chip of f.querySelectorAll('.dr-days .chip'))chip.setAttribute('aria-pressed',String(chip.dataset.value==='other'?other:!other&&chip.dataset.value===v.day));
   f.querySelector('[data-dr-date]').textContent=v.day?weekDate(v.day):'—';f.querySelector('[data-dr-hours]').textContent=hoursWords(v);f.querySelector('[data-dr-agreed]').textContent=agreedHelp(v.agreed);
  }
  main.classList.toggle('danger',v.act==='cancel');main.classList.toggle('primary',v.act!=='cancel');
  const words=goWords(d,v),span=main.querySelector('span');if(span&&span.textContent!==words)main.innerHTML=icon(goMark(v.act))+`<span>${words}</span>`;
  const args=held?replyArgs(d,v.act,v):null;main.disabled=bad||!!args&&!args.wrong&&signOf(d,v.act,args)===held;
 }
 const pick=(f,act)=>{const radio=f.querySelector(`[name=act][value=${act}]`);if(!radio)return;radio.closest('label').hidden=false;radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));};
 const place=(input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
 for(const type of ['input','change'])sheet.addEventListener(type,e=>{
  const f=e.target.closest?.('#decision-reply');if(!f)return;
  clearTimeout(timer);
  if(e.target.name==='act')clearFieldErrors(f);
  // An amount is read once the typing rests: the first digits of a right one are too low.
  const typing=type==='input'&&e.target.name==='total'&&priceOf(open?.d||{},e.target.value).state!=='ok';
  sync(f,{told:!typing});if(typing)timer=setTimeout(()=>sync(f),900);
 });
 // «مغادرة دون حفظ»: the form is as it opened, also when Back brings it again.
 ctx.leaveGuard?.add('decision-reply',{scope:'sheet',dirty:()=>{const f=form();return !!f&&ctx.leaveGuard.dirty(f);},discard(){const f=form();if(!f)return;f.reset();held='';f.querySelector('.dr-said').replaceChildren();clearFieldErrors(f);sync(f);}});

 /* ---------- the press ---------- */
 const shown=(f,wrong)=>{
  if(wrong.day){f.querySelector('[data-dr-day]').hidden=false;}
  if(wrong.from||wrong.to)hoursOpen(f,true);
  sync(f);showFieldErrors(f,Object.entries(wrong).map(([name,message])=>[f.querySelector(`[name=${name}]`),message]));
 };
 const hoursOpen=(f,on)=>{f.querySelector('.dr-hours').hidden=!on;f.querySelector('[data-action=ops-hours]').setAttribute('aria-expanded',String(on));};
 async function send(f){
  if(ctx.isBusy()||!open||open.d.id!==f.dataset.id)return;
  const {d}=open,mine=open,v=valuesOf(f),args=replyArgs(d,v.act,v),error=f.querySelector('#ops-form-error');error.textContent='';
  clearTimeout(timer);clearFieldErrors(f);
  if(args.wrong)return shown(f,args.wrong);
  const sign=signOf(d,v.act,args),session=ctx.session();
  if(v.act==='cancel'&&attempt?.sign!==sign&&!await ctx.ask({title:`إلغاء الطلب #${d.order_no}؟`,description:`السبب: ${args.data.reason.replace(/[.\s]+$/,'')}. يُلغى الطلب ويُحرَّر مخزونه المحجوز.${d.order?.price?.only_down?' طلب المسوّقة الملغى لا يُسترجع من هنا.':''}`,label:ACTS.cancel[2],tone:'danger'}))return;
  if(session!==ctx.session()||open!==mine||!f.isConnected||ctx.isBusy())return;
  if(attempt?.sign!==sign)attempt={sign,request:crypto.randomUUID()};
  const sent=attempt,free=working(f.querySelector('[type=submit]'),'جارٍ الإرسال…'),controls=[...f.querySelectorAll('button,textarea,input')].filter(c=>!c.disabled);
  ctx.setBusy(true);f.setAttribute('aria-busy','true');controls.forEach(c=>c.disabled=true);
  let answer,failed,gone=false;
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session()){gone=true;return;}
   answer=await backend.resolveDecision(d.id,v.act,args.data,args.note,sent.request);
  }catch(e){failed=e;}
  finally{ctx.setBusy(false);controls.forEach(c=>c.disabled=false);f.removeAttribute('aria-busy');free();if(gone&&attempt===sent)attempt=null;}
  if(session!==ctx.session())return;
  const again=failed&&(unknownOutcome(failed)||/قيد التعديل الآن/.test(failed.message));
  if(attempt===sent&&!again)attempt=null;
  if(failed)return refused(f,mine,v,sign,failed);
  ctx.leaveGuard?.saved(f);
  const now={...d,...answer,order:d.order};
  written(now,CHANGES.has(answer.action));
  if(open!==mine||!here(d.id))return;
  mine.d=now;mine.entry=null;ctx.live?.().record('decision',d.id,null);
  const pass=inPass(d.id);put(doneHTML(now,{next:!pass}));sheet.scrollTop=0;
  if(pass)return ctx.pass.decided('decision',d.id,'answer');
  sheet.querySelector('.creq-done')?.focus({preventScroll:true});void lookOn(mine);
 }
 function refused(f,mine,v,sign,e){
  const {d}=mine,before=answeredBefore(e);
  if(open!==mine||!f.isConnected){ctx.notify(`طلب القرار للطلب #${d.order_no}: ${unknownOutcome(e)?'لم يصل جواب الخادم. يلزم فتحه للتأكد من إرسال الرد.':arabicError(e,'لم يُرسل الرد.',{write:true})}`,{kind:'error'});return;}
  if(before){
   // An answer of somebody else: what was typed can still be copied.
   const kept=v.note.trim();ctx.leaveGuard?.saved(f);ctx.live?.().record('decision',d.id,null);
   mine.d={...d,...before,resolution:null};mine.ended={before:{kept,changed:v.act!=='reply'}};mine.entry=null;put(draw(mine));sheet.scrollTop=0;
   written(mine.d,false);
   if(inPass(d.id))return ctx.pass.settled('decision',mine.d);
   sheet.querySelector('.creq-done')?.focus({preventScroll:true});void lookOn(mine);return;
  }
  const box=f.querySelector('.dr-said'),error=f.querySelector('#ops-form-error');box.replaceChildren();
  // The right to answer at all is gone, or no answer came: said beside the button, and the pass knows what to do with either.
  const denied=e.code==='42501'||e.code==='PT403'&&!/الرد فقط/.test(e.message),said=/^PT4/.test(e.code||'')&&!denied;
  if(!said){
   error.textContent=unknownOutcome(e)?'لم يصل جواب الخادم. الضغط على الزر نفسه من جديد لا ينفّذ مرتين.':arabicError(e,'لم يُرسل الرد. يمكن إعادة المحاولة.',{write:true});
   ctx.pass?.failed('decision',d.id,e);return;
  }
  const soon=/قيد التعديل الآن/.test(e.message);if(!soon)held=sign;
  box.innerHTML=`<section class="dr-refused" role="alert" tabindex="-1">${icon('warning-circle')}<p><b>${v.act==='reply'?'لم يُرسل الرد':'لم يتغيّر الطلب ولم يُرسل الرد'}</b><span>${E(String(e.message).replace(/[.\s]+$/,''))}. ما كُتب محفوظ هنا.</span></p>${soon||v.act==='reply'?'':button('رد فقط','ops-only','','secondary','note-pencil')}</section>`;
  sync(f);sheet.scrollTop=0;box.firstChild.focus({preventScroll:true});
 }
 async function sendAgain(f){
  if(ctx.isBusy()||!open||open.d.id!==f.dataset.id)return;
  const {d}=open,mine=open,text=f.elements.answer.value.trim(),error=f.querySelector('#ops-form-error');error.textContent='';
  if(!text){showFieldErrors(f,[[f.elements.answer,'المطلوب نص الرد.']]);return;}
  const session=ctx.session(),free=working(f.querySelector('[type=submit]'),'جارٍ الإرسال…');let now,moved=false,failed;
  ctx.setBusy(true);f.setAttribute('aria-busy','true');f.elements.answer.disabled=true;
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   // One that came meanwhile is read first; the server refuses a reply over one it does not name.
   now=await read(d.id);moved=!now||now.answer!==d.answer||now.answered_at!==d.answered_at;
   if(!moved)try{now={...now,...await backend.answerDecision(d.id,text,true,d.answered_at),order:now.order,resolution:null,answer:text};}
   // Another one came between the reading and the sending: it is shown as one that was read.
   catch(e){if(e.code!=='PT409')throw e;now=await read(d.id);moved=true;}
  }catch(e){failed=e;}
  finally{ctx.setBusy(false);f.removeAttribute('aria-busy');f.elements.answer.disabled=false;free();}
  if(session!==ctx.session()||open!==mine||!f.isConnected)return;
  if(failed){error.textContent=arabicError(failed,'لم يُرسل الرد. يمكن إعادة المحاولة.',{write:true});return;}
  if(now){mine.d=now;}
  put(follow());followed();const next=sheet.querySelector('#decision-again');
  if(moved){
   again(next);next.elements.answer.value=text;ctx.leaveGuard?.typed(next);
   next.querySelector('#ops-form-error').textContent='وصل إلى الكابتن رد آخر قبل هذا، وهو الظاهر الآن. ما كُتب باقٍ ولم يُرسل.';return;
  }
  ctx.leaveGuard?.saved(f);next.querySelector('.sheet-body').insertAdjacentHTML('afterbegin',card('أُرسل الرد الجديد إلى الكابتن','','check-circle','approved'));
  sheet.scrollTop=0;next.querySelector('.creq-done').focus({preventScroll:true});written(now,false);
 }
 function again(f){
  f.querySelector('[data-dr-again]').hidden=false;f.querySelector('[data-action=ops-again]').hidden=true;f.querySelector('[type=submit]').hidden=false;f.elements.answer.focus();
 }

 /* ---------- the next one ---------- */
 // The one that waits after it, else the first that waits, and how many are left.
 async function after(id){
  let page=await backend.decisionList('open',id,1),row=page?.rows?.find(x=>x.id!==id);
  if(!row){page=await backend.decisionList('open',null,2);row=page?.rows?.find(x=>x.id!==id);}
  return {row:row||null,left:row?Number(page.counts?.open)||1:0};
 }
 async function lookOn(mine){
  try{mine.next=await after(mine.d.id);}catch{return;/* «التالي» reads it again */}
  if(open!==mine||!here(mine.d.id))return;
  const {row,left}=mine.next,b=sheet.querySelector('[data-action=ops-next]');
  const box=sheet.querySelector('[data-dr-next]');if(box)box.innerHTML=nextHTML(mine.next,Date.now());
  if(!b||b.getAttribute('aria-busy'))return;
  if(row)b.querySelector('span').textContent=`التالي · بقي ${N(left)}`;else{b.dataset.action='close';b.innerHTML='<span>العودة إلى القائمة</span>';}
 }
 async function goNext(){
  const mine=open,session=ctx.session();if(!mine)return;
  let from=mine.d.id,next=mine.next,now=null;
  try{
   for(let n=0;n<8;n++){
    next??=await after(from);if(!next.row)break;
    now=await read(next.row.id);if(now?.status==='open')break;
    // Answered by somebody else since: the one after it.
    from=next.row.id;next=null;now=null;
   }
  }catch(e){if(session===ctx.session())ctx.notify(arabicError(e,'تعذّرت قراءة الطلب التالي. يمكن إعادة المحاولة.'),{kind:'error'});return;}
  if(session!==ctx.session()||open!==mine||!here(mine.d.id))return;
  if(now)return show(now,{next:true});
  await ctx.closeSheet();ctx.notify('لا طلبات أخرى بانتظار الرد.',{kind:'info'});
 }
 async function click(a,v,b){
  if(a==='ops-next'){await withBusy(b,goNext,'جارٍ التحميل…');return true;}
  if(a==='ops-read'){if(open)await withBusy(b,fill,'جارٍ التحميل…');return true;}
  if(a==='ops-again'){again(b.closest('form'));return true;}
  const f=b?.closest?.('#decision-reply');if(!f||!open)return false;
  if(a==='ops-lowest'){place(f.elements.total,amount(open.d.order.price.lowest).replace(' ل.س',''));f.elements.total.focus();return true;}
  if(a==='ops-only'){f.querySelector('.dr-said').replaceChildren();pick(f,'reply');f.elements.note.focus();return true;}
  if(a==='ops-hours'){const on=f.querySelector('.dr-hours').hidden;hoursOpen(f,on);if(on)f.elements.from.focus();return true;}
  if(a==='ops-day'){
   const other=v==='other',box=f.querySelector('[data-dr-day]');box.hidden=!other;
   if(other){sync(f);f.elements.day.focus();}else place(f.elements.day,v);
   return true;
  }
  return false;
 }
 return {show,byId,read,click,submit:f=>f.id==='decision-reply'?send(f):sendAgain(f),reset(){open=attempt=null;held='';++turn;clearTimeout(timer);}};
}
