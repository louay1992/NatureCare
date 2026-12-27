// What a call to a customer ends with, recorded on the follow-up of her postponed order (admin_followup_result,
// 20261231033000_followup_result.sql): the appointment is confirmed, a new one is agreed, or she did not answer, with a note
// that the captain reads. One form stands in the record of the follow-up and beside the appointment on the order's page:
// this file draws it and reads it, console-captain-ops.js sends it and says what became of it.
import {escapeHTML as E,dayKey,dayWord,hourWord,hours,weekDay,weekDate,fieldStamp,counted} from './console-model.js';
import {icon} from './console-views.js';
import {appointmentMissed} from './console-postponed.js';

const HOUR=36e5,DAY=24*HOUR;
// Damascus is three hours ahead, all year.
const moment=(day,time)=>new Date(`${day}T${time}:00+03:00`);
const nextDay=(now,n)=>dayKey(now+n*DAY);
const soon=n=>['اليوم','غدًا'][n];

// ---- the new appointment ----
const WINDOWS=[['10:00','13:00'],['16:00','19:00']];
const choice=(day,from,to,said)=>({day,from,to,label:said+' '+hours(moment(day,from),moment(day,to)),chosen:false});
/** The next four that can still be agreed: {label, day, from, to, chosen}. What the customer asked for herself comes first. */
export function readyAppointments(now=Date.now(),{suits_from,suits_to}={}){
 const list=[],asked=Date.parse(suits_from);
 if(asked>now&&dayKey(suits_from)===dayKey(suits_to)){
  const [day,from]=fieldStamp(suits_from).split('T'),n=[0,1].find(k=>nextDay(now,k)===day);
  list.push({...choice(day,from,fieldStamp(suits_to).split('T')[1],'كما طلب الزبون: '+(soon(n)||dayWord(suits_from,now))),asked:true});
 }
 for(const n of [0,1,2])for(const [from,to] of WINDOWS){
  const day=nextDay(now,n);
  if(moment(day,from)-now>HOUR/4)list.push(choice(day,from,to,soon(n)||weekDay(day)));
 }
 const four=list.slice(0,4);
 (four.find(c=>c.asked||c.day!==dayKey(now))||four[0]).chosen=true;
 return four;
}

// ---- the next call after no answer ----
const FAR=30;
const later=minutes=>'بعد '+counted(minutes/60,'ساعة','',{after:true,bare:true});
const lastCall=(f,now)=>f.kind==='call'?now+FAR*DAY:Date.parse(f.deliver_from);
const TIMES={60:now=>now+HOUR,120:now=>now+2*HOUR,180:now=>now+3*HOUR,morning:now=>moment(nextDay(now,1),'10:00').getTime()};
/**
 * [[key, label], …]; the first is what the server does by itself: in an hour, never earlier than the reminder that is still
 * ahead and never after the window opens. Empty once that leaves nothing to choose.
 */
export function nextCalls(f,now=Date.now()){
 const last=lastCall(f,now),due=Date.parse(f.due_at);
 if(!(last>=now+HOUR))return [];
 const own=due>now+HOUR;
 return [['',own?`كما هو: ${dayWord(due,now)} ${hourWord(due)}`:later(60)],...[['60',later(60)],['120',later(120)],['180',later(180)],['morning','غدًا الساعة 10']].filter(([key])=>(own||key!=='60')&&TIMES[key](now)<=last),['at','وقت آخر']];
}

// ---- what is sent ----
const PAST='مضى هذا الوقت. يلزم ';
const farthest=days=>`أبعد موعد مسموح بعد ${counted(days,'يوم')}.`;
/** The arguments of the server from what the form holds, or `wrong`: {field: what is wrong}, in the server's own rules. */
export function resultArgs(kind,values,f,now=Date.now()){
 const args={p_note:(values.note||'').trim()||null},wrong={};
 if(kind==='rescheduled'){
  const {day,from,to}=values;
  if(!day)wrong.day='المطلوب تاريخ كامل.';
  if(!from)wrong.from='المطلوب وقت كامل.';
  if(!to)wrong.to='المطلوب وقت كامل.';
  if(!Object.keys(wrong).length){
   const start=moment(day,from),end=moment(day,to);
   if(day<dayKey(now))wrong.day='مضى هذا اليوم. يلزم موعد لاحق.';
   else if(start<=now)wrong.from=PAST+'موعد لاحق.';
   else if(start>now+60*DAY)wrong.day=farthest(60);
   else if(end<start)wrong.to='نهاية الفترة قبل بدايتها.';
   args.p_deliver_from=start.toISOString();args.p_deliver_to=end.toISOString();
  }
 }
 if(kind==='no_answer'&&values.next){
  const [day,time]=(values.at||'').split('T'),at=values.next==='at'?day&&time?moment(day,time.slice(0,5)).getTime():NaN:TIMES[values.next](now);
  if(Number.isNaN(at))wrong.at='المطلوب تاريخ ووقت كاملان.';
  else if(at<=now)wrong.at=PAST+'وقت لاحق.';
  else if(at>lastCall(f,now))wrong.at=f.kind==='call'?farthest(FAR):'يلزم أن يسبق بداية فترة التوصيل.';
  else args.p_remind_at=new Date(at).toISOString();
 }
 return Object.keys(wrong).length?{wrong}:{args};
}

// ---- the form ----
const press=(kind,label,symbol,style,more='')=>`<button type="button" class="button ${style}" data-action="ops-result" data-value="${kind}"${more}>${icon(symbol)}<span>${label}</span></button>`;
const time=(name,label)=>`<label class="field"><span>${label}</span><input type="time" name="${name}" dir="ltr"></label>`;
/**
 * f: a row of admin_followups, or what an order says of its postponement. place 'order': beside the appointment there.
 * over: the server says that the window has passed, and begun that it is open, whatever the clock of this device says.
 * closed: nothing can be recorded any more, so what was typed stays to be read and copied, without the results.
 * The ready appointments and the dates come when they are asked for (openNew), so the form changes only with the follow-up.
 */
export function resultForm(f,{place='list',over=f.kind!=='call'&&appointmentMissed(f),begun=false,closed=false}={}){
 const next=over||begun||closed?[]:nextCalls(f);
 return `<form class="call-result" data-call-result="${E(f.id)}" data-version="${E(f.version)}" data-call-place="${place}" data-unsaved novalidate aria-labelledby="call-title">
  <h3 id="call-title">نتيجة الاتصال بالزبون</h3>
  <label class="field"><span>ملاحظة للكابتن <small>(اختياري)</small></span><textarea name="note" rows="1" maxlength="500"${closed?' readonly></textarea></label>':` aria-describedby="call-reads"></textarea><small class="field-hint" id="call-reads">يقرؤها الكابتن مع النتيجة.</small></label>
  <div class="call-answers">${over?'':press('confirmed','تأكد الموعد','check','primary')}${press('rescheduled','موعد جديد','calendar-blank',over?'primary':'secondary',' aria-expanded="false" aria-controls="call-new"')}${press('no_answer','لم يرد','clock-counter-clockwise','secondary')}</div>
  <fieldset class="call-new" id="call-new" hidden><legend class="sr-only">الموعد الجديد</legend>
   <div class="creq-reasons call-ready" role="group" aria-label="مواعيد جاهزة"></div>
   <div class="call-when"><label class="field"><span>يوم التوصيل</span><input type="date" name="day" dir="ltr"></label>${time('from','من الساعة')}${time('to','إلى الساعة')}</div>
   <p class="call-said" aria-live="polite"></p>
   <button type="submit" class="button primary">${icon('check')}<span>حفظ الموعد الجديد</span></button>
  </fieldset>`}
  ${next.length?`<div class="call-next"><label class="field"><span>الاتصال التالي إن لم يرد</span><select name="next">${next.map(([key,label])=>`<option value="${key}">${E(label)}</option>`).join('')}</select></label>
   <label class="field" hidden><span>وقت الاتصال التالي (بتوقيت دمشق)</span><input type="datetime-local" name="at" dir="ltr"></label></div>`:''}
  <p class="form-error" role="alert"></p>
 </form>`;
}

const NAMES=['note','day','from','to','next','at'];
export const typedIn=form=>({...Object.fromEntries(NAMES.map(name=>[name,form.elements[name]?.value||''])),open:form.querySelector('.call-new')?.hidden===false});
/** What was typed goes into the form that took its place, with the new appointment open if it was. */
export function typeInto(form,typed,f){
 if(!form.querySelector('.call-new')){form.elements.note.value=typed.note;return;}
 if(typed.open)openNew(form,true,f);
 for(const name of typed.open?NAMES:['note','next','at']){const field=form.elements[name];if(field&&typed[name])field.value=typed[name];}
 if(form.elements.next&&form.elements.next.selectedIndex<0)form.elements.next.selectedIndex=0;
 follow(form);
}
/** Opens and closes the new appointment. What it opens on is its own, not something typed. */
export function openNew(form,open,f){
 const box=form.querySelector('.call-new'),toggle=form.querySelector('[data-value=rescheduled]'),ready=box.querySelector('.call-ready');
 if(open&&!ready.firstChild){
  const now=Date.now(),choices=readyAppointments(now,f),first=choices.find(c=>c.chosen);
  ready.innerHTML=choices.map(c=>`<button type="button" class="chip" data-action="ops-appointment" data-value="${c.day} ${c.from} ${c.to}" aria-pressed="false">${E(c.label)}</button>`).join('');
  for(const name of ['day','from','to'])form.elements[name].value=form.elements[name].defaultValue=first[name];
  form.elements.day.min=dayKey(now);form.elements.day.max=nextDay(now,60);
 }
 box.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
 // One leading button at a time: with the new appointment open it is the one that saves it.
 const lead=form.querySelector('[data-value=confirmed]')||toggle;
 lead.classList.toggle('primary',!open);lead.classList.toggle('secondary',open);
 follow(form);
}
export function choose(form,value){
 ['day','from','to'].forEach((name,n)=>{form.elements[name].value=value.split(' ')[n];form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));});
}
/** What stands around the fields follows them: the choice that is lit, the appointment in words, the time of «وقت آخر». */
export function follow(form){
 const {day,from,to,next}=typedIn(form),at=form.elements.at;
 for(const chip of form.querySelectorAll('.call-ready .chip'))chip.setAttribute('aria-pressed',String(chip.dataset.value===[day,from,to].join(' ')));
 const words=day&&from&&to&&moment(day,to)>=moment(day,from)?`التوصيل ${weekDate(day)}، ${hours(moment(day,from),moment(day,to))}. يصل تذكير إلى الكابتن قبله بساعة.`:'',said=form.querySelector('.call-said');
 if(said.textContent!==words)said.textContent=words;
 if(at)at.closest('.field').hidden=next!=='at';
}
/** The appointment as a person says it: «الغد من 2 إلى 5». */
export const windowWords=f=>dayWord(f.deliver_from)+' '+(dayKey(f.deliver_from)===dayKey(f.deliver_to)?hours(f.deliver_from,f.deliver_to):hourWord(f.deliver_from)+' حتى '+dayWord(f.deliver_to)+' '+hourWord(f.deliver_to));
/** A call reminder has no appointment yet: when the call is due, and what the customer asked for. */
export function callNote(f){
 const suits=f.requested_by==='customer'&&f.suits_from?'يناسبه '+windowWords({deliver_from:f.suits_from,deliver_to:f.suits_to}):'';
 return `<p class="postponed postponed-note">${icon('phone')}<span><strong>${f.requested_by==='customer'?'طلب الزبون الاتصال به':'تذكير باتصال'}</strong> <small>${E([suits,`موعد الاتصال ${dayWord(f.due_at)} ${hourWord(f.due_at)}`].filter(Boolean).join(' · '))}</small></span></p>`;
}

// ---- what became of it ----
/** What a refusal of the server asks for: 'changed' (someone else was first), 'closed' (nothing can be recorded any more),
    'over' (the window has passed), 'begun' (it is open, so there is no next call to choose), '' for the rest. */
export function refusal(error){
 const said=String(error?.message||'');
 return /^تغيّرت المتابعة/.test(said)?'changed':/^(?:أُغلقت هذه المتابعة|حالة الطلب لا تسمح|المتابعة غير موجودة)/.test(said)?'closed':/^انتهت فترة التوصيل/.test(said)?'over':/^بدأت فترة التوصيل/.test(said)?'begun':'';
}
/** was: the follow-up before the call. now: as the server answered. */
export function resultSaid(kind,was,now,at=Date.now()){
 const order='للطلب #'+was.order_no;
 if(kind==='rescheduled')return `موعد الطلب #${was.order_no} الجديد: ${windowWords(now)}.`;
 if(kind==='confirmed')return was.kind==='call'?`تأكد الموعد وأُغلق تذكير الاتصال ${order}.`:`تأكد موعد الطلب #${was.order_no}: ${windowWords(now)}.`;
 return `سُجّل «لم يرد» ${order}.`+(Date.parse(now.due_at)>at?` الاتصال التالي: ${dayWord(now.due_at,at)} ${hourWord(now.due_at)}.`:'');
}
