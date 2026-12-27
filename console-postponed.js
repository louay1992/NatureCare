// The appointment of a postponed order, in one text for the whole console: the `postponed` object that the server puts on an
// order (null when it is not postponed, absent until 20261231031000_console_order_appointment.sql is applied: both say nothing).
// It stands beside the status and never replaces it: postponing does not change the status.
import {escapeHTML as E,dayKey,clock,weekDate,dayWord,hourWord,hours,counted} from './console-model.js';
import {icon} from './console-views.js';

export const FOLLOWUP_REASONS={customer_request:'طلب الزبون',not_available:'الزبون غير متاح',no_answer:'لم يرد',unreachable:'تعذّر الوصول إليه',other:'سبب آخر'};
const time=v=>v?Date.parse(v):NaN;
// Its end is its start when the server gives none.
const ends=p=>Number.isFinite(time(p.deliver_to))?p.deliver_to:p.deliver_from;
const known=p=>!!p&&Number.isFinite(time(p.deliver_from));
/** The appointment has passed and the order is still open. */
export const appointmentMissed=(p,now=Date.now())=>known(p)&&time(ends(p))<now;
/** Its hours have come, and not passed. */
export const appointmentOpen=(p,now=Date.now())=>known(p)&&time(p.deliver_from)<=now&&!appointmentMissed(p,now);
// The day and the hours each stay on one line in a narrow place: «مؤجل إلى الغد،» over «من 2 إلى 5».
function parts(p,now){
 if(!known(p))return [];
 const from=p.deliver_from,to=ends(p),day=dayWord(from,now),oneDay=dayKey(from)===dayKey(to),until=`حتى ${dayWord(to,now)} ${hourWord(to)}`;
 if(appointmentMissed(p,now))return ['فات موعد التأجيل:',...oneDay?[day+' '+hours(from,to)]:[`${day} ${hourWord(from)}،`,until]];
 const [on,when]=oneDay?[day,hours(from,to)]:[day+' '+hourWord(from),until];
 return [`مؤجل إلى ${on}،`,...p.confirmed?[when]:[when+' ·','مقترح']];
}
const lines=(p,now)=>parts(p,now).map(x=>`<span>${E(x)}</span>`).join(' ');
/** «مؤجل إلى الغد، من 2 إلى 5 · مقترح», «فات موعد التأجيل: أمس من 2 إلى 5»; '' when the order is not postponed. */
export const postponedText=(p,now=Date.now())=>parts(p,now).join(' ');
/** Before a question about the order itself: «الطلب مؤجل إلى الغد، من 2 إلى 5. ». */
export const postponedSaid=(p,now=Date.now())=>known(p)?(appointmentMissed(p,now)?'':'الطلب ')+postponedText(p,now)+'. ':'';
// The words follow the day, so what is on the page keeps what they are made of (freshenPostponed).
const spoken=(p,now)=>`data-postponed="${E(JSON.stringify([p.deliver_from,ends(p),!!p.confirmed]))}">${lines(p,now)}`;
const mark=(p,now)=>appointmentMissed(p,now)?' data-missed':'';
/** The badge of a list: beside the status. */
export const postponedFlag=(p,now=Date.now())=>known(p)?`<span class="flag postponed"${mark(p,now)}>${icon('calendar-blank')}<span ${spoken(p,now)}</span></span>`:'';
/** The full order: the same text, then the date itself, whether the customer agreed, why, and how many times. */
export function postponedNote(p,now=Date.now()){
 if(!known(p))return '';
 const facts=[weekDate(p.deliver_from),p.confirmed?'مؤكد مع الزبون':'لم يؤكّده الزبون بعد',
  p.postpone_count>1?'أُجّل '+counted(p.postpone_count,'مرة','',{after:true,bare:true}):'',
  // Last, and as what it is: «مؤكد مع الزبون · السبب: لم يرد» would be the reason of the confirmation.
  FOLLOWUP_REASONS[p.reason]&&p.reason!=='other'?'سبب التأجيل: '+FOLLOWUP_REASONS[p.reason]:''];
 return `<p class="postponed postponed-note" data-testid="order-postponed"${mark(p,now)}>${icon('calendar-blank')}<span><strong ${spoken(p,now)}</strong> <small>${E(facts.filter(Boolean).join(' · '))}</small></span></p>`;
}
/** An exported file is read on another day: the date and the hours themselves, and «مؤكد» or «مقترح». */
export function postponedCells(p){
 if(!known(p))return ['',''];
 const from=p.deliver_from,to=ends(p),same=dayKey(from)===dayKey(to);
 return [`${dayKey(from)} ${clock(from)}`+(same&&clock(from)===clock(to)?'':` – ${same?'':dayKey(to)+' '}${clock(to)}`),p.confirmed?'مؤكد':'مقترح'];
}
/** «الغد» becomes «اليوم» at midnight and an appointment passes, on a page that nobody reloads. */
export function freshenPostponed(root=document,now=Date.now()){
 for(const el of root.querySelectorAll('[data-postponed]')){
  const [deliver_from,deliver_to,confirmed]=JSON.parse(el.dataset.postponed),p={deliver_from,deliver_to,confirmed};
  if(el.textContent===postponedText(p,now))continue;
  el.innerHTML=lines(p,now);el.closest('.postponed').toggleAttribute('data-missed',appointmentMissed(p,now));
 }
}
