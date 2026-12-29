// «ما بقي قبل نهاية اليوم»: what the home page needs of it, its one line in «يحتاج تدخلك», and the rules of the working day.
// The page itself (console-evening-page.js, console-evening.css) is loaded when it is first opened.
import {escapeHTML as E,counted} from './console-model.js';
import {clock,dayKey,weekDate} from './console-format.js';
import {icon,button} from './console-views.js';

export const EVENING_ROUTE='evening',EVENING_TITLE='ما بقي قبل نهاية اليوم',ROUNDS_PAGE=50;
// The working day runs from 04:00 to 04:00 in Damascus, as the nightly check of the custody does: a round sent after midnight
// closes the evening before. A round that did not arrive is followed from 18:00 (owner's decision, 27 December 2026).
const START=4,FOLLOWED=18,cash=b=>Number(b.balance)||0;
export const FOLLOWED_FROM=FOLLOWED+':00';
export const dayStart=(now=Date.now())=>new Date(new Date(now).getTime()-START*36e5);
export const workDay=at=>dayKey(dayStart(at));
const minutes=now=>{const [h,m]=clock(now).split(':').map(Number);return h*60+m;};
export const followed=(now=Date.now())=>{const h=minutes(now)/60;return h>=FOLLOWED||h<START;};
/** How long until the day turns, or its evening begins. */
export function untilTurn(now=Date.now()){
 const at=minutes(now),next=[START*60,FOLLOWED*60,(24+START)*60].find(x=>x>at);
 return (next-at)*6e4-new Date(now).getTime()%6e4;
}
/** Every round since the working day began, newest first, with the older ones that came on the last page read. The server gives
    fifty at a time. open: how many wait for a review, whatever their day. whole: there are no others. */
export async function roundsOfDay(read,now=Date.now()){
 const today=workDay(now),rows=new Map();let open=0;
 for(let offset=0;;offset+=ROUNDS_PAGE){
  const page=await read(offset);if(!Array.isArray(page?.rows))throw Error('تعذّر قراءة الجولات. يمكن إعادة المحاولة.');
  // One that arrives meanwhile pushes the rest down: the same round may be on two pages.
  for(const r of page.rows)if(!rows.has(r.id))rows.set(r.id,r);
  open=Number(page.open)||0;
  const whole=page.rows.length<ROUNDS_PAGE;
  if(whole||workDay(page.rows.at(-1).created_at)<today)return {open,whole,rows:[...rows.values()]};
 }
}
export const sentToday=(rows,now=Date.now())=>rows.filter(r=>workDay(r.created_at)===workDay(now));
export const holding=balances=>balances.filter(b=>cash(b)>0);
/** Who holds cash and sent no round today, the largest amount first. sent: the captains of today's rounds. */
export const missingRounds=(balances,sent)=>{const came=new Set(sent);return holding(balances).filter(b=>!came.has(b.captain_id)).sort((a,b)=>cash(b)-cash(a));};
const notArrived=n=>counted(n,'كابتن')+(n===1?' لم تصل جولته':n===2?' لم تصل جولتهما':' لم تصل جولتهم');
/** What the home knows by its own reads: how many did not send, or null before they are followed or while it is not known.
    captainOps.day: who sent a round today, as last read; summary.today: who of those still wait for a review, which is read with the
    counts; cashFailed: the data whose balances could not be read again. */
export function eveningCount(s){
 const key=workDay(Date.now()),{day,summary,cashFailed}=s.captainOps||{};
 if(!s.loaded||!followed()||day?.key!==key||cashFailed===s.data)return null;
 return missingRounds(s.data.balances||[],[...day.sent,...(summary?.today?.key===key?summary.today.sent:[])]).length;
}
/** The way in, under the head of «يحتاج تدخلك». From 18:00 the captains whose round did not arrive make it one item of the number
    there (attentionCount). The rounds, the payments and the decisions that wait stay counted by their own rows. */
export function eveningLine(s){
 const n=eveningCount(s);
 const said=!followed()?`تُتابع جولات الكباتن من ${FOLLOWED_FROM}`:n===null?'الكباتن والجولات والدفعات والقرارات':n?notArrived(n):holding(s.data.balances||[]).length?'كل من معه نقد أرسل جولته':'لا كابتن معه نقد';
 return `<button type="button" class="evening-line" data-action="evening-open"${n?` data-missing="${n}"`:''}><span class="round-icon ${n?'amber':'green'}">${icon('check-circle')}</span><span class="evening-line-copy"><b>${EVENING_TITLE}</b><small>${E(said)}</small></span>${icon('caret-left')}</button>`;
}
/** Brought up to date where it stands: by a new answer, and by the clock. */
export function paintEveningLine(s){
 const line=document.querySelector('.evening-line');if(!line)return;
 const now=document.createElement('template');now.innerHTML=eveningLine(s);const next=now.content.firstElementChild;
 if(line.isEqualNode(next))return;
 line.querySelector('small').textContent=next.querySelector('small').textContent;line.toggleAttribute('data-missing',false);
 if(next.dataset.missing)line.dataset.missing=next.dataset.missing;
 line.querySelector('.round-icon').className=next.querySelector('.round-icon').className;
}
export const eveningHead=(at='')=>`<header class="evening-head"><div>${button('الرئيسية','evening-back','','text','arrow-right')}<h1>${EVENING_TITLE}</h1>
  <p>${E(weekDate(dayStart()))}${at?` · آخر تحديث ${E(clock(at))}`:''}</p></div>${button('تحديث','evening-refresh','','secondary','arrows-clockwise')}</header>`;
/** The page before its own file or its first answers are here: the title stands, and the places of what comes. */
export const eveningFrame=(body='',at='')=>`<div class="evening-page" aria-busy="${!body}">${eveningHead(at)}${body||`<div class="evening-wait" aria-hidden="true">${'<span></span>'.repeat(5)}</div><p class="sr-only" role="status">جارٍ التحميل…</p>`}</div>`;
