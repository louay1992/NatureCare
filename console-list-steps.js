// What is done to several follow-ups of «المؤجلة» and to several teams from their lists, with the boxes, the bar and the results
// of console-list-work.js:
//  · follow-ups: «تأكد الموعد» and «لم يرد», as in the record of one (admin_followup_result), and «تأجيل», the step of the orders;
//  · teams: «إيقاف» and «تفعيل», what the form of a team saves (save_sales_team).
// The server has the results and the switch for one record only, so each goes by itself: oneByOne(). console-app.js makes
// createListSteps() once and gives it what it needs of the page.
import {escapeHTML as E,counted} from './console-model.js';
import {icon} from './console-views.js';
import {arabicError,missingFunction,noAnswer,unknownOutcome} from './console-errors.js';
import {appointmentMissed} from './console-postponed.js';
import {nextCalls,refusal,resultArgs,windowWords} from './console-followup-result.js';
import {stepWindow} from './console-step-window.js';

const AT_ONCE=4,LOST='لم يصل جواب الخادم، ويمكن تكرار الإجراء نفسه',lost=e=>unknownOutcome(e)||noAnswer(e);
const short=text=>text.replace(/\.$/,'');
// The save of a team refuses one whose sales manager stopped, in the words of its form.
const teamWhy=e=>/مديرة مبيعات/.test(e?.message||'')?'مديرة مبيعات الفريق غير فعّالة، ويلزم تعيين غيرها أولًا':short(arabicError(e,undefined,{write:true}));
/**
 * run(record, request, values) → {state: 'done' | 'already', reason} for one record, or it throws; record(id) → what run() is given.
 * → {send(ids, request, values), as console-list-work.js calls it, and clear()}. A few are on their way at a time. A record whose
 * answer was lost keeps its request and what it was sent with, so the same press writes it once; when no answer came at all send()
 * throws, and the message offers to try again.
 */
export function oneByOne(run,{record,why=e=>short(arabicError(e,undefined,{write:true}))}){
 const open=new Map();
 async function send(ids,_,values={}){
  const sign=JSON.stringify(values),queue=[...ids.entries()],results=[];let gone=null,last=null;
  const work=async()=>{for(let next;!gone&&(next=queue.shift());){
   const [i,id]=next;let mine=open.get(id);
   if(mine?.sign!==sign)open.set(id,mine={sign,request:crypto.randomUUID(),record:record(id)});
   try{results[i]={state:'done',...await run(mine.record,mine.request,values),id};open.delete(id);}
   catch(e){
    if(missingFunction(e))gone=e;
    if(lost(e)){last=e;results[i]={id,state:'refused',reason:LOST,lost:true};}else{open.delete(id);results[i]={id,state:'refused',reason:why(e)};}
   }
  }};
  await Promise.all(Array.from({length:Math.min(AT_ONCE,ids.length)},work));
  if(gone)throw gone;
  if(last&&results.every(r=>r.lost))throw last;
  return tally(results);
 }
 return {send,clear:()=>open.clear()};
}
/** The answer of a step, from what became of each record. */
const tally=results=>{const of=state=>results.filter(r=>r.state===state).length;return {done:of('done'),already:of('already'),refused:of('refused'),results};};

// ---- the follow-ups ----
const REFUSED={changed:'تغيّرت المتابعة على جهاز آخر',closed:'أُغلقت هذه المتابعة',over:'انتهت فترة التوصيل، ويلزم موعد جديد',begun:'بدأت فترة التوصيل'};
const missed=f=>f.kind==='postpone'&&appointmentMissed(f);
export const followupItem=f=>({id:f.id,title:'الطلب #'+f.order_no,who:f.customer||'',f});
const NOTE='<label class="field"><span>ملاحظة للكابتن <small>(اختياري)</small></span><textarea name="note" rows="1" maxlength="500" aria-describedby="step-reads"></textarea><small class="field-hint" id="step-reads">';
const note=many=>NOTE+(many?'تصل مع كل طلب إلى كابتنه.':'يقرؤها الكابتن مع النتيجة.')+'</small></label>';
const line=({title,who,f})=>`<li><b>${E(title)}</b><span>${E(who||'—')}</span><small>${E(f.kind==='postpone'?windowWords(f):'تذكير اتصال')}</small></li>`;
const caution=text=>`<p class="step-note">${icon('warning-circle')}<span>${E(text)}</span></p>`;
/** Asks before several appointments are told to be agreed: each with its window, as the captain will read it → {note} or null. */
function askConfirmed(items,still){
 const one=items.length===1,over=items.filter(x=>missed(x.f)),n=counted(items.length,'طلب','',{after:true});
 return stepWindow({name:'nc-postpone',still,title:one?'تأكيد موعد '+items[0].title:'تأكيد مواعيد '+n,sub:one?items[0].who:'',label:one?'تأكيد الموعد':'تأكيد مواعيد '+n,
  body:`${over.length?caution(one?'انتهت فترة التوصيل: يلزم موعد جديد بدل التأكيد.':over.length===1?`انتهت فترة التوصيل في ${over[0].title}، ويلزمه موعد جديد بدل التأكيد.`:`انتهت فترة التوصيل في ${counted(over.length,'طلب','',{after:true})}، ويلزمها موعد جديد بدل التأكيد.`):''}
   <ul class="step-records">${items.map(line).join('')}</ul>${note(!one)}`,
  check:form=>({values:{note:form.elements.note.value.trim()}})});
}
/** The next call and the note → {next, note} or null. The times are those of the form of one (nextCalls). */
function askNoAnswer(items,still){
 const one=items.length===1,n=counted(items.length,'طلب','',{after:true}),times=nextCalls(one?items[0].f:{kind:'call'}).filter(([key])=>key!=='at');
 return stepWindow({name:'nc-postpone',still,title:one?`لم يرد زبون ${items[0].title}`:`لم يرد زبائن ${n}`,sub:one?items[0].who:'',label:one?'تسجيل «لم يرد»':'تسجيل «لم يرد» على '+n,
  body:`${times.length?`<label class="field"><span>الاتصال التالي</span><select name="next">${times.map(([key,label])=>`<option value="${key}">${E(label)}</option>`).join('')}</select>${one?'':'<small class="field-hint">حيث تبدأ فترة التوصيل قبل هذا الوقت يبقى التذكير قبل بدايتها.</small>'}</label>`:''}${note(!one)}`,
  check:form=>({values:{next:form.elements.next?.value||'',note:form.elements.note.value.trim()}})});
}

// ---- the teams ----
const teamTitle=name=>/^فريق(\s|$)/.test(name)?name:'فريق '+name;
export const teamItem=t=>({id:t.id,title:teamTitle(t.name||''),who:'',active:t.active!==false,marketers:Number(t.marketers)||0});
/** What the save of a team is given to change this one thing: the rest of it as the server has it now, without its margin. */
export const teamSwitch=(d,active)=>({name:d.name,join_code:d.code,supervisor_id:d.supervisor?.id||null,manager_id:d.manager?.id||null,deputy_id:d.deputy?.id||null,active});

/**
 * host: backend, ask; postpone, the step of console-order-steps.js; canPostpone(), canCall() and canSwitch(), for this account and on
 * this server: true, false, or null while that is asked.
 */
export function createListSteps(host){
 const {backend}=host,seen=new Map(),back=new Map();let hand=false;
 document.addEventListener('pointerdown',()=>{hand=true;},true);document.addEventListener('keydown',()=>{hand=false;},true);
 // The last of every row that was drawn: a ticked one may be on another page.
 const item=f=>{seen.set(f.id,f);return followupItem(f);};
 const result=kind=>oneByOne(async(f,request,values)=>{
  // Confirmed already, as the list says: the captain is not told a second time, unless there is a note to read.
  if(kind==='confirmed'&&f.kind==='postpone'&&f.confirmed&&!missed(f)&&!values.note)return {state:'already'};
  const read=resultArgs(kind,values,f);
  return void await backend.followupResult(f,kind,request,read.args||{p_note:values.note||null});
 },{record:id=>({...seen.get(id)}),why:e=>REFUSED[refusal(e)]||short(arabicError(e,undefined,{write:true}))});
 const confirm=result('confirmed'),noReply=result('no_answer');
 const CONFIRM={id:'followup-confirmed',label:'تأكد الموعد…',icon:'check',key:'C',noun:'طلب',busy:'جارٍ التأكيد…',words:{did:['سُجّل تأكيد','سُجّل تأكيد'],not:'لم يُسجَّل تأكيد',was:'الموعد مؤكد من قبل',after:true},
  ask:items=>askConfirmed(items,!hand),send:confirm.send};
 const NO_ANSWER={id:'followup-no-answer',label:'لم يرد…',icon:'clock-counter-clockwise',key:'N',noun:'طلب',busy:'جارٍ التسجيل…',words:{did:['سُجّل «لم يرد» على','سُجّل «لم يرد» على'],not:'لم يُسجَّل «لم يرد» على',was:'',after:true},
  ask:items=>askNoAnswer(items,!hand),send:noReply.send};
 // The postponement is of the order: asked, sent and taken back as in the orders, and told of the follow-ups that stand for it here.
 const told=(answer,rows)=>({...answer,...tally(rows.flatMap(({id,order_id,order_no})=>(answer.results||[]).filter(r=>r.order_id===order_id).map(({order_id:_,...r})=>({...r,id,order_no}))))});
 const POSTPONE={...host.postpone,title:r=>'الطلب #'+r.order_no,
  ask:items=>host.postpone.ask(items.map(({id,title,who,f})=>({id,title,who,captain:f.captain,agreed:f.kind==='postpone'&&f.confirmed&&!missed(f)?{deliver_from:f.deliver_from,deliver_to:f.deliver_to}:null}))),
  async send(ids,request,values){
   const rows=ids.map(id=>seen.get(id)),answer=await host.postpone.send([...new Set(rows.map(f=>f.order_id))],request,values);
   back.set(request,async()=>told(await backend.undoOrders(request),rows));
   return told(answer,rows);
  }};

 const switched=active=>oneByOne(async(id,_,{})=>{
  const d=await backend.teamDetails(id);if(!!d.active===active)return {state:'already'};
  await backend.rpc('save_sales_team',{p_id:id,p_data:teamSwitch(d,active)});return {state:'done'};
 },{record:id=>id,why:teamWhy});
 const on=switched(true),off=switched(false);
 // The way back is the other switch, for the ones that were changed; it stays with this page.
 const both=(there,again)=>async(ids,request,values)=>{
  const answer=await there.send(ids,request,values),done=answer.results.filter(r=>r.state==='done').map(r=>r.id);
  if(done.length)back.set(request,async()=>{const undone=await again.send(done);return {...undone,done:undone.done+undone.already};});
  return {...answer,undo_until:done.length?true:null};
 };
 function askStop(items){
  const live=items.filter(x=>x.active);if(!live.length)return {};
  const one=live.length===1,sellers=live.reduce((n,x)=>n+x.marketers,0);
  return host.ask({title:one?`إيقاف ${live[0].title}؟`:`إيقاف ${counted(live.length,'فريق','',{after:true})}؟`,label:one?'إيقاف الفريق':'إيقاف '+counted(live.length,'فريق','',{after:true}),
   description:`${sellers?`يتوقف بيع ${counted(sellers,'مسوّقة','مفعّل',{after:true})} حتى التفعيل من جديد.`:'يتوقف الانضمام حتى التفعيل من جديد.'} تُلغى متابعات ${one?'المشرفة':'المشرفات'} المفتوحة، ولا تعود بالتراجع.`});
 }
 const START={id:'team-start',label:'تفعيل',icon:'check-circle',key:'E',noun:'فريق',busy:'جارٍ التفعيل…',words:{did:['فُعّل','فُعّلت'],not:'لم يُفعَّل',was:'الفريق فعّال من قبل'},send:both(on,off)};
 const STOP={id:'team-stop',label:'إيقاف…',icon:'pause',key:'S',noun:'فريق',busy:'جارٍ الإيقاف…',words:{did:['أُوقف','أُوقفت'],not:'لم يُوقَف',was:'الفريق موقوف من قبل'},ask:askStop,send:both(off,on)};

 return {
  followups:{item,actions:()=>[...host.canCall()===true?[CONFIRM,NO_ANSWER]:[],...host.canPostpone()===true?[POSTPONE]:[]],
   /** true once something can be done here, null while the server is asked, false when nothing can. */
   ready(){const can=[host.canCall(),host.canPostpone()];return can.includes(true)||(can.includes(null)?null:false);},order:id=>seen.get(id)?.order_id},
  teams:{item:teamItem,actions:()=>[STOP,START],ready:()=>host.canSwitch()},
  /** Takes back a step of this file; undefined for one of the orders. */
  undo:request=>back.get(request)?.(),
  reset(){seen.clear();back.clear();for(const step of [confirm,noReply,on,off])step.clear();}
 };
}
