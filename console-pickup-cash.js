// «هل نقد الكابتن يكفي؟»: a captain's cash beside a pickup (admin_pickup_cash, 20261231084000_pickup_captain_cash.sql). The filter
// and the marks of the list, and the notice in the record; the choice of who hands the money over is in
// console-pickup-choice.js, which comes with the forms. It warns and never blocks. «معه» is what his account says he owes the company, not a count of what he holds, and only an account with the
// finance section gets the figures (figures); any other reads words. console-app.js reads the answer and saves.
import {escapeHTML as E,money,numeric} from './console-model.js';
import {icon,button,badge} from './console-views.js';

// The amount and its currency never part at the end of a line.
export const M=value=>money(value).replace(/ /g,'\u00a0');
// What he can hand over: without what a transfer to another captain holds.
export const cashOf=c=>numeric(c.custody)-numeric(c.reserved);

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
