// The work that waits outside the orders list (admin_waiting_work): exchanges, fast delivery, incentives, shipping, telecom,
// Sham Cash and the deposits of the investors. They are rows of «يحتاج تدخلك» like the others. Each says how many, how late and who acts, and opens its own list
// with exactly the filter it was counted by. The list of the home page never waits for them (console-home.js).
import {number as N,money as M,date,counted,ago} from './console-model.js';

const amount=x=>x.amount==null?'':M(x.amount,x.currency||undefined);
// «الاسم: العدد», for a number that would need its verb to agree with it.
const said=(...parts)=>parts.filter(Boolean).join(' · ');
const late=(words,x)=>Number(x.late)>0?`${words}: ${N(x.late)}`:'';
const PARTS=[['risk','مهلة تكاد تنتهي'],['issue','اعتراض أو مراجعة'],['receipt','بلاغ استلام'],['call','طلب اتصال']];
const requests=(x,of)=>counted(x.count,'طلب','',{of}),NAMES=3;
// Three captains say who; the rest are counted, and the row opens the whole list. One person may stand behind several orders, so
// it is the names that are counted, not the orders.
const people=x=>{const all=String(x.names||'').split('، ').filter(Boolean);return all.length>NAMES+1?all.slice(0,NAMES).join('، ')+` و${N(all.length-NAMES)} غيرهم`:all.join('، ');};
export const WAITING={
 exchanges_due:{icon:'arrows-clockwise',owner:'التشغيل',action:'عرض التبديلات العاجلة',title:x=>requests(x,'تبديل')+' بمهلة قريبة أو منتهية',text:x=>said(late('انتهت مهلتها',x),x.due?'أقرب مهلة '+date(x.due):'')},
 exchanges_action:{icon:'arrows-clockwise',owner:'التشغيل',action:'عرض ما يحتاج إجراء',title:x=>requests(x,'تبديل')+' بانتظار إجراء',text:()=>'إسناد أو إعادة إسناد أو مطابقة في المستودع.'},
 exchanges_review:{icon:'arrows-clockwise',owner:'التشغيل',action:'عرض قيد المراجعة',title:x=>requests(x,'تبديل')+' قيد المراجعة',text:()=>'بانتظار قرار الإدارة أو معلومات من المسوّقة.'},
 express:{icon:'clock-counter-clockwise',owner:'التشغيل',action:'متابعة التوصيل السريع',title:x=>requests(x,'توصيل سريع')+' بحاجة لمتابعة',text:x=>said(...PARTS.map(([key,words])=>Number(x.parts?.[key])>0&&`${words}: ${N(x.parts[key])}`))},
 incentives_ready:{icon:'percent',owner:'المالية',action:'إعداد الكشوف',title:x=>counted(x.count,'دورة','',{of:'حوافز'})+' بانتظار الكشف',names:people},
 incentives_review:{icon:'percent',owner:'المالية',action:'مراجعة الكشوف',title:x=>counted(x.count,'كشف','',{of:'حوافز'})+' بانتظار الاعتماد',names:people},
 incentives_approved:{icon:'percent',owner:'المالية',action:'صرف الحوافز',title:x=>counted(x.count,'كشف','',{of:'حوافز'})+' بانتظار الصرف',text:x=>amount(x)&&'بقيمة '+amount(x),names:people},
 incentives_objections:{icon:'percent',owner:'المالية',action:'عرض الاعتراضات',title:x=>counted(x.count,'دورة','',{of:'حوافز'})+' باعتراض مفتوح',names:people},
 shipping_due:{icon:'truck',owner:'الشحن',action:'عرض الشحنات',title:x=>requests(x,'شحن')+' عند الشركة بعد المهلة',text:x=>late('حان استردادها',x)||'بانتظار استلام الزبون لها.'},
 shipping_payments:{icon:'wallet',owner:'المالية',action:'عرض الطلبات',title:x=>requests(x,'شحن')+' بانتظار تأكيد الدفع المسبق',text:x=>amount(x)&&'بقيمة '+amount(x)},
 shipping_fees:{icon:'wallet',owner:'المالية',action:'عرض الأجور',title:x=>requests(x,'شحن')+' بأجرة مستحقة للكابتن',text:x=>amount(x)&&'بقيمة '+amount(x),names:people},
 shipping_losses:{icon:'wallet',owner:'المالية',action:'عرض التعويضات',title:x=>counted(x.count,'مرتجع','',{of:'شحن'})+' بتعويض مستحق للكابتن',text:x=>amount(x)&&'بقيمة '+amount(x),names:people},
 invest_deposits:{icon:'wallet',owner:'المالية',action:'مراجعة الإيداعات',title:x=>counted(x.count,'إيداع','',{of:'شام كاش'})+' بانتظار التحقق',text:x=>amount(x)&&'بقيمة '+amount(x)},
 telecom_review:{icon:'device-mobile',owner:'المالك',action:'مراجعة العمليات',title:x=>counted(x.count,'عملية','',{of:'اتصالات'})+' بانتظار التحقق',text:x=>said(x.names,amount(x)&&'بكلفة '+amount(x))},
 telecom_credit:{icon:'device-mobile',owner:'المالك',action:'عرض ردود الكلفة',title:x=>counted(x.count,'عملية','',{of:'اتصالات'})+' بانتظار ردّ الكلفة',text:x=>said(x.names,amount(x)&&'بكلفة '+amount(x))},
 tsa_review:{icon:'wallet',owner:'المالك',action:'مراجعة الحوالات',title:x=>counted(x.count,'عملية','',{of:'شام كاش'})+' للمراجعة',text:x=>amount(x)&&'بقيمة '+amount(x)},
 tsa_links:{icon:'link-simple',owner:'المالك',action:'مراجعة طلبات الربط',title:x=>counted(x.count,'طلب','',{of:'ربط محفظة'})+' بانتظار الموافقة',names:people},
};
/** What names an item among the others: a provider of telecom has a line of its own. */
export const waitingKey=x=>x.id+(x.filter?.provider?':'+x.filter.provider:'');
/** The items this console can speak of, each one with something waiting. One it does not know is left out, not drawn empty. */
export const waitingItems=s=>(s.waitingWork?.items||[]).filter(x=>Object.hasOwn(WAITING,x.id)&&Number(x.count)>0);
/** The item as a row of the list (attentionRow of console-views.js). */
export function waitingRow(x){
 const m=WAITING[x.id];
 return {key:'waiting-open:'+waitingKey(x),tone:x.tone,icon:m.icon,title:m.title(x),text:m.text?.(x)||'',names:m.names?.(x)||'',meta:['المسؤول: '+m.owner,x.oldest?'الأقدم '+ago(x.oldest):''].filter(Boolean).join(' · '),
  action:'waiting-open',value:waitingKey(x),label:m.action};
}

/* ---------- the reading ---------- */
// How many rows came last time, for the account on this device: that much room is kept for them while they are on the way.
const ROOM='naturecare-console-waiting:',USUAL=2,MOST=12,MINUTE=60000;
const roomOf=account=>{try{const n=localStorage.getItem(ROOM+account);return n===null?USUAL:Math.min(MOST,Math.max(0,Number(n)||0));}catch{return USUAL;}};
/** items: null until they are known · known: whether this server has the function (null until it said so) · late: they came after
    the list was drawn, so they stay last until it is drawn anew. */
export const blankWaitingWork=()=>({items:null,known:null,error:'',late:false,loading:false,room:0});
/**
 * read(): the answer of the server. drawn(): the list is on the screen without them. paint(put): puts the answer in the state and on the page.
 */
export function waitingReader({state,read,missing,failure,session,drawn,paint}){
 let turn=0,queued=0,at=0;
 async function load(){
  clearTimeout(queued);
  const s=state.waitingWork,mine=++turn,opened=session(),account=state.user?.id;if(!account)return;
  s.loading=true;if(s.items===null)s.room=s.known===false?0:roomOf(account);
  let answer=null,error=null;
  try{answer=await read();if(!Array.isArray(answer?.items))throw Error('تعذّرت قراءة بقية بنود المتابعة.');}catch(e){error=e;}
  if(mine!==turn||opened!==session())return;
  at=Date.now();
  paint(()=>{
   s.loading=false;
   if(error){
    if(missing(error)){Object.assign(s,{items:null,known:false,error:'',room:0});keep(account,0);}
    else s.error=failure(error);
    return;
   }
   if(s.items===null&&drawn())s.late=true;
   Object.assign(s,{items:answer.items,known:true,error:''});keep(account,waitingItems(state).length);
  });
 }
 const keep=(account,n)=>{try{localStorage.setItem(ROOM+account,String(n));}catch{}};
 return {load,
  /** The account changed something: read them again, once for a row of changes. */
  soon(){clearTimeout(queued);queued=setTimeout(()=>void load(),1200);},
  /** The home page is opened again: they are read again when the last answer is old. Their rows stay meanwhile. */
  fresh(){const s=state.waitingWork;if(at&&!s.loading&&s.known!==false&&Date.now()-at>MINUTE)void load();},
  /** Whether this server knows the filters that came with the function (`known`), for an account that has no home page: once. */
  ask(){if(state.waitingWork.known===null&&!state.waitingWork.loading)void load();},
  reset(){++turn;at=0;clearTimeout(queued);}};
}
