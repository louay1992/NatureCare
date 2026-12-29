// «ما بقي قبل نهاية اليوم»: what the home page needs of it, its one line in «يحتاج تدخلك», and the rules of the working day.
// The page itself (console-evening-page.js, console-evening.css) is loaded when it is first opened.
import {escapeHTML as E,counted} from './console-model.js';
import {clock,dayKey,weekDate} from './console-format.js';
import {icon,button} from './console-views.js';
import {OPS_PAGE} from './console-state.js';

export const EVENING_ROUTE='evening',EVENING_TITLE='ما بقي قبل نهاية اليوم';
// The working day runs from 04:00 to 04:00 in Damascus, as the nightly check of the custody does: a round closed after midnight
// belongs to the evening before.
const START=4,cash=b=>Number(b.balance)||0;
export const dayStart=(now=Date.now())=>new Date(new Date(now).getTime()-START*36e5);
export const workDay=at=>dayKey(dayStart(at));
/** Every round since the working day began, newest first, with the older ones that came on the last page read. whole: there are no
    others. */
export async function roundsOfDay(read,now=Date.now()){
 const today=workDay(now),rows=new Map();
 for(let offset=0;;offset+=OPS_PAGE){
  const page=await read(offset);if(!Array.isArray(page?.rows))throw Error('تعذّر قراءة الجولات. يمكن إعادة المحاولة.');
  // One that arrives meanwhile pushes the rest down: the same round may be on two pages.
  for(const r of page.rows)if(!rows.has(r.id))rows.set(r.id,r);
  const whole=page.rows.length<OPS_PAGE;
  if(whole||workDay(page.rows.at(-1).created_at)<today)return {whole,rows:[...rows.values()]};
 }
}
/** Who holds cash now, the largest amount first. */
export const holding=balances=>balances.filter(b=>cash(b)>0).sort((a,b)=>cash(b)-cash(a));
// The balances come with the page's own reads and with its live ones (captainSummary in console-home-work.js).
function saidOf(s){
 if(!s.loaded||s.captainOps?.cashFailed===s.data)return 'الدفعات والقرارات ونقد الكباتن';
 const n=holding(s.data.balances||[]).length;
 return n?counted(n,'كابتن')+(n===1?' معه':n===2?' معهما':' معهم')+' نقد الآن':'لا كابتن معه نقد الآن';
}
/** The way in, under the head of «يحتاج تدخلك», with who holds cash now. It is no part of the number there: a captain closes his
    round by himself, and the payments and the decisions that wait have their own rows. */
export const eveningLine=s=>`<button type="button" class="evening-line" data-action="evening-open"><span class="round-icon">${icon('wallet')}</span><span class="evening-line-copy"><b>${EVENING_TITLE}</b><small>${E(saidOf(s))}</small></span>${icon('caret-left')}</button>`;
/** Brought up to date where it stands. */
export function paintEveningLine(s){
 const at=document.querySelector('.evening-line small'),said=saidOf(s);if(at&&at.textContent!==said)at.textContent=said;
}
export const eveningHead=(at='')=>`<header class="evening-head"><div>${button('الرئيسية','evening-back','','text','arrow-right')}<h1>${EVENING_TITLE}</h1>
  <p>${E(weekDate(dayStart()))}${at?` · آخر تحديث ${E(clock(at))}`:''}</p></div>${button('تحديث','evening-refresh','','secondary','arrows-clockwise')}</header>`;
/** The page before its own file or its first answers are here: the title stands, and the places of what comes. */
export const eveningFrame=(body='',at='')=>`<div class="evening-page" aria-busy="${!body}">${eveningHead(at)}${body||`<div class="evening-wait" aria-hidden="true">${'<span></span>'.repeat(5)}</div><p class="sr-only" role="status">جارٍ التحميل…</p>`}</div>`;
