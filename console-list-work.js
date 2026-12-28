// Working on several records of a list at once, the same way in every section (the orders list is the first): what is
// ticked, the bar of actions over the bottom of the list, one step on all of them with its answer for each, and «تراجع».
//  · createPicks(): what is ticked in one list. tick(), tickAll() and tickLine() draw the boxes from it, so a page drawn
//    again, another page, another search and a live change keep them; another filter or section clears them;
//  · readStep(), readUndo(): the answer of the server in one honest sentence, and what is left with its reason;
//  · createListWork(): the controller. console-app.js makes one and describes its lists to it.
// The database functions are in docs of the batches (20261231035000_order_batches.sql, 20261231035200_order_undo.sql).
import {escapeHTML as E,counted} from './console-model.js';
import {arabicError,missingFunction,noAnswer,unknownOutcome} from './console-errors.js';
import {icon} from './console-views.js';
import {calm,phone} from './console-shell.js';
import {appointmentMissed} from './console-postponed.js';

// What an order is called where it stands alone: beside its box, in the bar of what is ticked, in the message of a step.
// status, captain, source, area and agreed (the appointment her customer agreed to) say what a step on it needs (console-order-steps.js).
export const orderItem=o=>({id:o.id,title:'الطلب #'+o.order_no,who:o.customer_name||'',status:o.status,captain:o.captain_id||'',captainName:o.captain||'',source:o.order_source||'',area:o.area_id||'',
 agreed:o.postponed?.confirmed&&!appointmentMissed(o.postponed)?{deliver_from:o.postponed.deliver_from,deliver_to:o.postponed.deliver_to||o.postponed.deliver_from}:null});

/** What the server takes in one step. */
export const MOST=50;

// ---- what is ticked ---------------------------------------------------------------------------------------------------
/** A record is {id, title, who}: its words are kept with it, because another page may be on screen when they are needed. */
export function createPicks(most=MOST){
 const items=new Map();let key=null;
 return {
  // `ready`: the account may tick here and the server knows the steps. `choosing`: the phone shows the boxes.
  ready:false,choosing:false,most,
  get size(){return items.size;},
  get ids(){return [...items.keys()];},
  get list(){return [...items.values()];},
  has:id=>items.has(id),
  /** The list on screen is this one (its filters as text). Another one starts with nothing ticked → true. */
  keep(next){const other=key!==null&&next!==key&&items.size>0;if(next!==key)items.clear();key=next;return other;},
  /** → false when there is no room for one more. */
  set(item,on){
   if(!on)items.delete(item.id);
   else if(!items.has(item.id)){if(items.size>=most)return false;items.set(item.id,item);}
   return true;
  },
  /** → how many had no room. */
  setAll(rows,on){return rows.filter(row=>!this.set(row,on)).length;},
  page(rows){const n=rows.filter(row=>items.has(row.id)).length;return !n?'none':n===rows.length?'all':'some';},
  drop(ids){for(const id of ids)items.delete(id);},
  clear(){items.clear();}
 };
}

// ---- the boxes --------------------------------------------------------------------------------------------------------
/** The box of one record, for the first cell of its row (class nc-tick-cell). A row is one step of the Tab key, so there X
    ticks from the row; `alone`: a box that is a step of its own. */
export const tick=(picks,id,title,alone=false)=>picks?.ready?`<label class="nc-tick"><input type="checkbox" data-pick="${E(id)}" aria-label="تحديد ${E(title)}" aria-keyshortcuts="X"${alone?'':' tabindex="-1"'}${picks.has(id)?' checked':''}></label>`:'';
/** The attribute of the cell that has the box, on every row and in the heading; its place is kept while `ready` is not known. */
export const tickCell=picks=>picks?' class="nc-tick-cell"':'';
/** The box of the page, for the heading of that column. */
export const tickAll=picks=>picks?.ready?'<label class="nc-tick" title="تحديد الكل في الصفحة"><input type="checkbox" data-pick-all aria-label="تحديد الكل في الصفحة"></label>':'';
/** A phone's card: as it is, and with its box beside it while records are being chosen. */
export const tickLine=(picks,id,title,card)=>picks?.ready&&picks.choosing?`<div class="nc-tick-line" role="listitem" data-pick-row="${E(id)}"${picks.has(id)?' data-picked':''}>${tick(picks,id,title,true)}${card}</div>`:card;
/** What starts choosing on a phone, for the toolbar of the list. */
export const tickMode=picks=>picks?.ready?`<button type="button" class="button secondary nc-tick-mode" data-pick-mode aria-pressed="${picks.choosing}">${icon('check-circle')}<span>تحديد</span></button>`:'';

// ---- the answer of a step ---------------------------------------------------------------------------------------------
const few=n=>n%100>=3&&n%100<=10,agree=(n,[one,many])=>few(n)?many:one;
export const ended=text=>/[.؟!]$/.test(text)?text:text+'.';
const idOf=r=>r.order_id??r.id;
/** The answers of one press that went out in parts, as one. `undo`: the requests that can be taken back, the last first. */
export function joinSteps(answers){
 const sum=key=>answers.reduce((all,a)=>all+(Number(a[key])||0),0);
 return {done:sum('done'),already:sum('already'),refused:sum('refused'),results:answers.flatMap(a=>a.results||[]),undo:answers.filter(a=>a.undo_until).map(a=>a.request).reverse()};
}
const leftOf=(results,item)=>results.filter(r=>r.state==='refused'||r.state==='already'&&r.reason).map(r=>({...item(r),reason:r.reason||'',state:r.state,needs:!!r.needs_reason}));
/**
 * What to say after a step. words: did, the verb for one and for several («أُسند», «أُسندت»); not, its denial («لم يُسند»);
 * was, why a record had nothing to change; after: the verb ends in a preposition («سُجّل تأكيد …»). detail(result): what follows the name of a single one («إلى سامي»).
 * → text and kind of the message; left: what was refused, or left with a reason; over: what needs no box any more; undo.
 */
export function readStep(answer,{words,noun,item,detail=()=>''}){
 const {done=0,already=0,refused=0}=answer,results=answer.results||[],of=state=>results.filter(r=>r.state===state),n=x=>counted(x,noun);
 const title=r=>item(r)?.title||n(1),left=leftOf(results,item);
 const reasons=[...new Set(of('refused').map(r=>r.reason).filter(Boolean))];
 let text,kind='success';
 if(!done&&!already){
  kind='error';
  text=refused===1?`${words.not} ${title(of('refused')[0]||{})}${reasons[0]?': '+reasons[0]:''}`:`${words.not} أي ${noun}${reasons.length===1?': '+reasons[0]:'، ولكل '+noun+' سببه'}`;
 }else{
  const parts=[];
  if(done)parts.push(agree(done,words.did)+' '+(done===1&&!already&&!refused&&of('done')[0]?title(of('done')[0])+detail(of('done')[0]):counted(done,noun,'',{after:!!words.after})));
  if(already)parts.push((already===1&&!done&&!refused&&of('already')[0]?title(of('already')[0]):n(already))+' بلا تغيير'+(done||refused?'':': '+(of('already')[0]?.reason||words.was)));
  const lost=results.filter(r=>r.lost).length,no=refused-lost;
  if(no>0)parts.push(agree(no,['رُفض','رُفضت'])+' '+n(no));
  if(lost)parts.push(`بقي ${n(lost)} بلا جواب من الخادم`);
  text=parts.join('، و');
  if(!done||refused)kind='info';
 }
 return {text:ended(text),kind,left,over:results.filter(r=>r.state!=='refused').map(idOf),undo:Boolean(answer.undo_until||answer.undo?.length)};
}
/** The same for «تراجع»: what it did not take back is told until it is read. */
export function readUndo(answer,{noun,item}){
 const {done=0,refused=0}=answer,results=answer.results||[],gone=results.filter(r=>r.state==='refused'),n=x=>x===1?`${noun}ًا واحدًا`:counted(x,noun,'',{after:true});
 const first=results.find(r=>r.state!=='refused'),said=r=>(item(r)?.title||n(1))+(r.reason?': '+r.reason:'');
 const text=!done?(refused===1&&gone[0]?.reason?'لم يحدث التراجع: '+gone[0].reason:'لم يحدث التراجع عن أي '+noun)
  :refused?`شمل التراجع ${n(done)}، ولم يشمل ${refused===1&&gone[0]?said(gone[0]):n(refused)}`
  :done===1&&first&&item(first)?.title?`عاد ${item(first).title} كما كان`:'شمل التراجع '+n(done);
 return {text:ended(text),kind:refused||!done?'error':'success',left:leftOf(results,item)};
}

// ---- the bar ----------------------------------------------------------------------------------------------------------
/** What stands in the bar. room: how many actions it shows before «المزيد»; away: how many ticked records are not on this page. */
export function barHTML({count,noun,actions,room=3,page='none',away=0,choosing=false,open='',report=null}){
 const act=(a,cls)=>`<button type="button" class="${cls}" data-bar="${E(a.id)}"${a.key?` aria-keyshortcuts="${E(a.key)}" title="${E(a.label+' ('+a.key+')')}"`:''}${count?'':' disabled'}>${a.icon?icon(a.icon):''}<span>${E(a.label)}</span></button>`;
 const shown=actions.slice(0,room),rest=actions.slice(room);
 // One reason for several is written once, beside the way to each of them.
 const said=new Map();for(const r of report?.rows||[])said.set(r.reason,[...said.get(r.reason)||[],r]);
 const reasons=[...said].map(([reason,rows])=>`<li><div>${rows.filter(r=>r.title).map(r=>{
  const name=`<b>${E(r.title)}</b>${r.who&&rows.length===1?` <small>${E(r.who)}</small>`:''}`;
  return open?`<button type="button" class="nc-pickbar-open" data-action="${E(open)}" data-value="${E(r.id)}">${name}</button>`:`<span>${name}</span>`;}).join(' ')}</div><p>${E(reason)}</p></li>`).join('');
 return `<div class="nc-pickbar-line"><p class="nc-pickbar-count"><b>${counted(count,noun,'محدد')}</b>${away?` <small>منها ${counted(away,noun)} خارج هذه الصفحة</small>`:''}</p>${choosing?`<button type="button" class="button text" data-pick-page="${page==='all'?'off':'on'}">${page==='all'?'إلغاء تحديد الصفحة':'تحديد الكل في الصفحة'}</button>`:''}<div class="nc-pickbar-actions" style="--actions:${shown.length}">${shown.map((a,i)=>act(a,'button '+(i?'secondary':'primary'))).join('')}${rest.length?`<details class="popover nc-pickbar-more" data-popover="picks"><summary>${icon('dots-three')}<span>المزيد</span></summary><div class="popover-panel">${rest.map(a=>act(a,'menu-item')).join('')}</div></details>`:''}</div><button type="button" class="button text nc-pickbar-clear" data-bar-clear aria-keyshortcuts="Escape">${icon('x')}<span>إلغاء التحديد</span></button></div>${report?`<div class="nc-pickbar-report" role="group" aria-label="${E(report.title)}"><header><b>${E(report.title)}</b><button type="button" class="button text" data-report-close aria-label="إخفاء الأسباب">إخفاء</button></header><ul>${reasons}</ul></div>`:''}`;
}

// ---- the controller ---------------------------------------------------------------------------------------------------
const SLOW='استغرق الإجراء وقتًا طويلًا ولم يُنفَّذ؛ يمكن المحاولة بطلبات أقل.',GONE='هذا الإجراء غير متاح على الخادم حاليًا، ولم يتغيّر شيء.';
// The server holds the stock of a step until it ends: when too many of its orders wait for the same products it does nothing
// and says how many it takes.
const roomOf=e=>e?.code==='PT409'&&Number(/المرة الواحدة: (\d+)/.exec(String(e.message))?.[1])||0;
// Nothing came back, or nothing was done for the moment: the very same request may go out again, and is never done twice.
const again=e=>unknownOutcome(e)||noAnswer(e)||e?.code==='PT409'&&/إعادة المحاولة/.test(e.message);
// The answer alone is missing: whether it was done is not known, and the same request goes out again.
export const silent=e=>unknownOutcome(e)||noAnswer(e);
export const LOST=what=>`لم يصل جواب الخادم، وقد يكون ${what} حدث. إعادة المحاولة آمنة: لا يتكرر شيء.`;
const LEAVE=200,HOLD=450;
/**
 * host: notify, ask, working, leaveGuard of the console; here() → the name of the list on screen, or null; repaint(name),
 * which draws it again; held(), setBusy(), session(), verifyAccess(); record() → the open record {kind, id} beside the list;
 * open(name, id); after(name, ids), which reads again what a step changed; undo(request); and lists:
 *  {name: {noun, many (with «ال»), kind (of its record), row (the attribute of its rows), open (the action that opens one), ready() → true, false or null while it is
 *  not known, key() → its filters as text, rows() → the records of the page, item(record) → {id, title, who}, find(id), actions()}}.
 * An action of a list, or a step of its own (work.step):
 *  {id, list (where it also starts outside its list), label, icon, key, busy, words, detail(result, values) (readStep), send(ids, request, values) → the answer of the server,
 *   ask(records) → the values it needs, or null; reason(records) → the question ({title, description, label}) for the ones that the
 *   server refused only for want of a reason ({id, title, who, reason}); gone(ids, values): the server has no such step, in place of
 *   the message that says so}.
 */
export function createListWork(host){
 const {lists,notify}=host,kept=new Map(),missing=new Set();
 let running=false,report=null,hand=false,drawn='',leaving=0,swallow=0;
 const el=id=>document.getElementById(id),here=()=>{const name=host.here();return name&&lists[name]?name:null;};
 const actionsOf=name=>lists[name].actions().filter(a=>!missing.has(a.id));

 // What the page draws its boxes from; null where nothing is ticked. A null `ready` keeps their place while it is asked.
 function picks(name){
  const l=lists[name],ready=l?.ready();if(!l||ready===false)return null;
  if(!kept.has(name))kept.set(name,createPicks());
  const p=kept.get(name);p.ready=ready===true&&actionsOf(name).length>0;
  const had=p.size;if(p.keep(l.key())){report=null;notify(`أُلغي تحديد ${counted(had,l.noun,'',{after:true})}: القائمة تغيّرت بالفلتر.`,{kind:'info',key:'pick-limit'});}
  return p;
 }
 function leave(){for(const p of kept.values()){p.clear();p.choosing=false;}report=null;paint();}
 function reset(){leave();missing.clear();running=false;}

 /* ---------- on screen ---------- */
 const rowOf=(name,id)=>document.querySelector(`#page [${lists[name].row}="${CSS.escape(id)}"]`);
 const items=name=>lists[name].rows().map(lists[name].item);
 /** After every drawing of the page, and after every tick. */
 function paint(){
  const name=here(),p=name&&picks(name),rows=p?.ready?items(name):[];
  for(const box of document.querySelectorAll('#page [data-pick]')){
   const on=!!p?.has(box.dataset.pick);if(box.checked!==on)box.checked=on;
   box.closest('tr,[data-pick-row]')?.toggleAttribute('data-picked',on);
  }
  const all=document.querySelector('#page [data-pick-all]'),page=p?p.page(rows):'none';
  if(all){all.checked=page==='all';all.indeterminate=page==='some';}
  paintBar(name,p,rows,page);
 }
 // The bar lives outside #page, which is drawn again whole.
 function paintBar(name,p,rows,page){
  let slot=document.querySelector('#main>.nc-pickbar-slot');
  if(!p?.ready){slot?.remove();shelf(null);return;}
  if(!slot){el('page').insertAdjacentHTML('afterend','<div class="nc-pickbar-slot"><p class="sr-only" role="status"></p><section class="nc-pickbar" hidden></section></div>');slot=el('page').nextElementSibling;drawn='';}
  const bar=slot.querySelector('.nc-pickbar'),show=p.size>0||p.choosing||!!report,l=lists[name];
  if(!show){hide(slot,bar);return;}
  clearTimeout(leaving);leaving=0;slot.style.minHeight='';
  const on=new Set(rows.map(r=>r.id)),html=barHTML({count:p.size,noun:l.noun,actions:actionsOf(name),room:phone()?2:3,page,away:p.ids.filter(id=>!on.has(id)).length,choosing:p.choosing,open:l.open,report});
  bar.setAttribute('aria-label','إجراءات '+l.many+' المحددة');
  if(!running&&html!==drawn){
   const at=bar.contains(document.activeElement)?document.activeElement:null,was=at&&['data-bar','data-action','data-value','data-pick-page','data-bar-clear','data-report-close'].filter(a=>at.hasAttribute(a)).map(a=>a==='data-pick-page'?'['+a+']':`[${a}="${CSS.escape(at.getAttribute(a))}"]`).join('');
   bar.innerHTML=drawn=html;
   if(at)(was&&bar.querySelector(was+':enabled')||bar.querySelector('button:enabled'))?.focus({preventScroll:true});
  }
  if(bar.hidden||bar.dataset.state==='leaving'){
   // It rises from the edge when a finger or the pointer asked for it; the keyboard is not kept waiting.
   bar.toggleAttribute('data-still',!hand||calm());if(bar.hidden){bar.hidden=false;turn(bar,'entering');void bar.offsetHeight;}
   turn(bar,'shown');
  }
  const said=slot.querySelector('[role=status]'),text=counted(p.size,l.noun,'محدد');if(said.textContent!==text)said.textContent=text;
  shelf(slot);
 }
 // Entering, shown or leaving; on its way out it takes no press.
 const turn=(bar,state)=>{bar.dataset.state=state;bar.inert=state==='leaving';};
 function hide(slot,bar){
  if(bar.hidden||bar.dataset.state==='leaving'){if(bar.hidden)shelf(null);return;}
  const still=!hand||calm(),focused=bar.contains(document.activeElement);
  // The page keeps only what it needs to stay where it is.
  const doc=document.documentElement;slot.style.minHeight=Math.max(0,Math.ceil(slot.offsetHeight-(doc.scrollHeight-innerHeight-scrollY)))+'px';slot.querySelector('[role=status]').textContent='';
  bar.toggleAttribute('data-still',still);turn(bar,'leaving');drawn='';shelf(null);
  if(focused)standOnList();
  const end=()=>{leaving=0;bar.hidden=true;bar.innerHTML='';};
  if(still)end();else leaving=setTimeout(end,LEAVE);
 }
 // How much of the bottom it takes: a row that is stepped to stops above it (console-list-work.css).
 function shelf(slot){
  const root=document.documentElement;root.classList.toggle('nc-picking',!!slot);
  root.style.setProperty('--pick-bar',(slot?slot.querySelector('.nc-pickbar').offsetHeight:0)+'px');
 }
 function standOnList(){
  const name=here(),id=name&&current(name)?.id,row=id&&rowOf(name,id);
  (row&&(row.matches('button')?row:row.querySelector(`[data-action="${lists[name].open}"]`))||document.querySelector('#page [data-pick-mode]')||el('main'))?.focus({preventScroll:true});
 }
 // Drawn again in another shape (the phone's boxes): the record at the top of the screen stays where it is.
 function redraw(name){
  const top=document.querySelector('.topbar')?.getBoundingClientRect().bottom||0,seen=[...document.querySelectorAll(`#page [${lists[name].row}]`)].find(row=>row.getBoundingClientRect().bottom>top),id=seen?.getAttribute(lists[name].row),was=seen?.getBoundingClientRect().top;
  host.repaint(name);
  const now=id&&rowOf(name,id)?.getBoundingClientRect().top;if(now!=null&&Math.abs(now-was)>=1)scrollBy({top:now-was,behavior:'instant'});
 }

 /* ---------- ticking ---------- */
 const full=(p,noun,left=1)=>notify(`الحد في المرة الواحدة ${counted(p.most,noun)}${left>1?`، وبقي ${counted(left,noun)} بلا تحديد`:''}.`,{kind:'info',key:'pick-limit'});
 // While a step is on its way the ticks are what was sent.
 const open=p=>p?.ready&&!running;
 function set(name,item,on){const p=picks(name);if(open(p)&&item&&!p.set(item,on))full(p,lists[name].noun);paint();}
 function setPage(name,on){const p=picks(name),left=open(p)?p.setAll(items(name),on):0;if(left)full(p,lists[name].noun,left);paint();}
 function choose(name,on){const p=picks(name);if(!open(p)||p.choosing===on)return;p.choosing=on;if(!on){p.clear();report=null;}redraw(name);paint();}
 /** Closes one level: the reasons, then what is ticked. → whether there was one. */
 function close(){
  const name=here(),p=name&&picks(name);if(!open(p))return false;
  if(report){report=null;paint();return true;}
  if(!p.size&&!p.choosing)return false;
  if(p.choosing)choose(name,false);else{p.clear();paint();}
  return true;
 }
 /** The record the keyboard is on: its row has the focus, or it is open beside the list, or it was the last one stepped to. */
 function current(name=here()){
  if(!name)return null;
  const l=lists[name],at=document.activeElement?.closest?.(`#page [${l.row}],#page [data-pick-row]`),record=host.record();
  const id=at?.getAttribute(l.row)||at?.dataset.pickRow||(record?.kind===l.kind?record.id:'')||document.querySelector(`#page [${l.row}][data-wt-last]`)?.getAttribute(l.row);
  const found=id&&l.find(id);return found?{...l.item(found),kind:l.kind}:null;
 }

 /* ---------- a step ---------- */
 const itemOf=(spec,records)=>{const known=new Map(records.map(r=>[r.id,r]));return r=>known.get(idOf(r))||{id:idOf(r),title:spec.title?.(r)||''};};
 /**
  * One action on these records ({id, title, who}): asks for what it needs, sends it once, and tells the answer.
  * → what readStep read, or null when nothing was sent or no answer came. `button` says that it works meanwhile. `list` is theirs,
  * wherever the step starts or ends: an order is opened from other sections too, and a message stays when its section is left.
  */
 async function step(spec,records,{button=null,values=null,list=spec.list||here()}={}){
  if(running||!records.length||host.held())return null;
  const session=host.session();
  if(!values&&spec.ask){values=await spec.ask(records);if(!values||session!==host.session())return null;}
  return send(spec,records,values||{},button,{list,queue:[{ids:records.map(r=>r.id),request:crypto.randomUUID()}],answers:[]});
 }
 async function send(spec,records,values,target,{list:name,queue,answers}){
  if(running||host.held())return null;
  const session=host.session(),live=()=>session===host.session();let failure=null;
  running=true;host.setBusy(true);const words=spec.busy||'جارٍ التنفيذ…',free=host.working(target,words);
  // A step without a button of its own (a state pressed in its row) says in words that it is on its way, once it takes a while.
  let quiet=()=>{};const slow=target?0:setTimeout(()=>{if(live())quiet=notify(words,{kind:'info',key:'step',stay:Infinity});},400);
  try{
   if(!await host.verifyAccess()||!live()){clearTimeout(slow);quiet();return null;}
   while(queue.length){
    const {ids,request}=queue[0];
    try{const answer=await spec.send(ids,request,values);if(!live()){quiet();return null;}answers.push({...answer,request});queue.shift();}
    catch(e){
     const room=roomOf(e);if(!room||room>=ids.length)throw e;
     const parts=[];for(let i=0;i<ids.length;i+=room)parts.push({ids:ids.slice(i,i+room),request:crypto.randomUUID()});
     queue.splice(0,1,...parts);
    }
   }
  }catch(e){failure=e;}
  // An answer for a session that ended is nobody's: the next one has its own step on its way.
  finally{if(live()){running=false;host.setBusy(false);}free();clearTimeout(slow);}
  if(!live()){quiet();return null;}
  const retry=failure&&again(failure)?{label:'إعادة المحاولة',run:()=>send(spec,records,values,null,{list:name,queue,answers})}:null;
  if(failure&&missingFunction(failure))missing.add(spec.id);
  const why=!failure?'':missingFunction(failure)?GONE:failure.code==='57014'?SLOW:silent(failure)?LOST('الإجراء'):arabicError(failure,undefined,{write:true});
  if(!answers.length&&spec.gone&&missingFunction(failure)){quiet();paint();spec.gone(records.map(r=>r.id),values);return null;}
  if(!answers.length){notify(why,{kind:'error',key:'step',action:retry});paint();if(!missingFunction(failure))void host.after(name,records.map(r=>r.id));return null;}
  if(!failure&&spec.reason&&answers.some(a=>a.results?.some(r=>r.needs_reason)))quiet();
  if(!failure)await reasons(spec,values,answers,itemOf(spec,records));
  if(!live())return null;
  return tell({...spec,detail:spec.detail&&(r=>spec.detail(r,values))},records,name,joinSteps(answers),why&&{why,retry});
 }
 // Some orders need a reason to leave their captain: one for all of them, and only they are sent again.
 async function reasons(spec,values,answers,item){
  const needs=answers.flatMap(a=>a.results||[]).filter(r=>r.needs_reason);
  if(!spec.reason||!needs.length)return;
  let more=null,sent={};const ids=needs.map(idOf),session=host.session();
  await host.ask({label:'متابعة',busy:spec.busy,...spec.reason(needs.map(r=>({...item(r),reason:r.reason}))),fields:[{name:'reason',type:'textarea',label:'السبب',required:true,maxlength:300,check:text=>text.length<3?'السبب من 3 أحرف على الأقل.':''}],
   async run({reason}){
    if(sent.reason!==reason)sent={reason,request:crypto.randomUUID()};
    host.setBusy(true);try{more={...await spec.send(ids,sent.request,{...values,reason}),request:sent.request};}finally{if(session===host.session())host.setBusy(false);}
    return true;
   }});
  if(!more)return;
  const again=new Set(ids);
  for(const a of answers){a.results=a.results.filter(r=>!again.has(idOf(r)));a.refused=a.results.filter(r=>r.state==='refused').length;}
  answers.push(more);
 }
 function tell(spec,records,name,answer,stopped){
  const l=name&&lists[name],item=itemOf(spec,records),noun=spec.noun||l?.noun,read=readStep(answer,{words:spec.words,noun,item,detail:spec.detail});
  const p=name&&here()===name?picks(name):null,ticked=!!p&&records.some(r=>p.has(r.id));
  // Only what was refused stays ticked, with its reason in the bar.
  if(p)p.drop(read.over);
  const listed=ticked&&read.left.length>0,one=read.left.length===1?read.left[0]:null;
  report=listed?{title:read.left.every(x=>x.state==='already')?'بقي بلا تغيير':counted(answer.refused,noun,'مرفوض'),rows:read.left}:null;
  let {text,kind}=read;
  // Not in the bar, so it is told here: one with its reason, several by the first of them.
  if(!listed&&read.left.length&&(answer.done||answer.already>1||answer.refused>1&&/سببه/.test(text)))text+=` ${read.left[0].title}: ${read.left[0].reason}.`;
  // Done, but the server cannot take it back: why there is no «تراجع».
  const final=(answer.results||[]).filter(r=>r.state==='done'&&r.undo_reason);
  if(final.length)text+=answer.done===1?` لا تراجع عنه: ${final[0].undo_reason}.`:` ${counted(final.length,noun)} بلا تراجع: ${final[0].undo_reason}.`;
  if(stopped){text+=' '+stopped.why;kind='error';}
  const open=one?.title&&l&&host.record()?.id!==one.id?{label:'فتح '+one.title,run:()=>host.open(name,one.id)}:null;
  const undo=answer.undo.length&&!missing.has('undo')?{label:'تراجع',keys:'Z',run:()=>undoStep(answer.undo,{noun,item,name,offer})}:null;
  const offer=()=>notify(text,{kind,key:'step',action:stopped?.retry||undo||open,stay:undo&&(kind!=='error')?7000:undefined});
  offer();paint();
  void host.after(name,read.over);
  return read;
 }
 /** Takes a step back, each of its requests (the last first), and tells what could not be. */
 async function undoStep(requests,{noun,item,name,offer}){
  if(running||host.held()){offer();return;}
  const session=host.session(),answers=[],left=[...requests];let failure=null;
  running=true;host.setBusy(true);const quiet=notify('جارٍ التراجع…',{kind:'info',key:'step',stay:Infinity});
  try{while(left.length){const answer=await host.undo(left[0]);if(session!==host.session())return;answers.push(answer);left.shift();}}
  catch(e){failure=e;}
  finally{if(session===host.session()){running=false;host.setBusy(false);}}
  if(session!==host.session()){quiet();return;}
  if(failure&&missingFunction(failure)){missing.add('undo');notify('التراجع غير متاح على الخادم حاليًا، وبقي الإجراء كما هو.',{kind:'error',key:'step'});return;}
  const joined=joinSteps(answers);
  if(failure){
   const why=failure.code==='57014'?SLOW:silent(failure)?LOST('التراجع'):arabicError(failure,undefined,{write:true});
   notify((answers.length?readUndo(joined,{noun,item}).text+' ':silent(failure)?'':'لم يحدث التراجع: ')+why,{kind:'error',key:'step',action:again(failure)?{label:'إعادة المحاولة',run:()=>undoStep(left,{noun,item,name,offer})}:null});
  }else{
   const read=readUndo(joined,{noun,item}),one=read.left.length===1&&read.left[0].title&&name?read.left[0]:null;
   notify(read.text,{kind:read.kind,key:'step',action:one?{label:'فتح '+one.title,run:()=>host.open(name,one.id)}:null});
  }
  await host.after(name,joined.results.map(idOf));
 }
 /** An action of the list on what is ticked, or else on the current record. */
 function run(id,button=null){
  const name=here(),p=name&&picks(name),spec=p?.ready&&actionsOf(name).find(a=>a.id===id);if(!spec)return null;
  const one=!p.size&&current(name),records=p.size?p.list:one?[one]:[];
  if(!records.length){notify(`يلزم تحديد ${lists[name].noun} أو فتحه أولًا.`,{kind:'info',key:'step'});return null;}
  return step(spec,records,{button,list:name});
 }

 /* ---------- the finger and the pointer ---------- */
 document.addEventListener('pointerdown',()=>{hand=true;},true);
 document.addEventListener('keydown',()=>{hand=false;},true);
 document.addEventListener('change',e=>{
  const box=e.target,name=here();if(!name||!box.matches?.('#page :is([data-pick],[data-pick-all])'))return;
  if(box.matches('[data-pick-all]'))setPage(name,box.checked);
  else{const found=lists[name].find(box.dataset.pick);set(name,found?lists[name].item(found):{id:box.dataset.pick,title:''},box.checked);}
 });
 document.addEventListener('click',e=>{
  const b=e.target.closest?.('[data-bar],[data-bar-clear],[data-pick-page],[data-pick-mode],[data-report-close]'),name=here();if(!b||!name)return;
  if(b.dataset.bar){b.closest('details')?.removeAttribute('open');void run(b.dataset.bar,b.closest('details')?b.closest('details').querySelector('summary'):b);}
  else if(b.hasAttribute('data-pick-mode'))choose(name,b.getAttribute('aria-pressed')!=='true');
  else if(b.hasAttribute('data-pick-page'))setPage(name,b.dataset.pickPage==='on');
  else{if(b.hasAttribute('data-bar-clear'))report=null;close();}
 });
 // While records are chosen on a phone the whole card is its box, except a way out of it (a number to call).
 document.addEventListener('click',e=>{
  const name=phone()&&!swallow&&here(),p=name&&picks(name);if(!p?.ready||!p.choosing||e.target.closest?.('a,[data-pick],.nc-tick'))return;
  const id=e.target.closest?.('#page [data-pick-row]')?.dataset.pickRow,found=id&&lists[name].find(id);if(!found)return;
  e.preventDefault();e.stopImmediatePropagation();set(name,lists[name].item(found),!p.has(id));
 },true);
 // A long press on a card starts choosing with it, beside the button that says so. The press is not an opening as well.
 let held=0,from=null;
 const drop=()=>{clearTimeout(held);held=0;};
 document.addEventListener('pointerdown',e=>{
  drop();const name=phone()&&here(),p=name&&picks(name),card=p?.ready&&!p.choosing&&e.pointerType!=='mouse'&&e.isPrimary&&e.target.closest?.('#page button:is([data-action],.pl-card-hit)')?.closest(`button[${lists[name].row}],.pl-card-open[${lists[name].row}]`);if(!card||card.matches('.pl-card-open')&&!e.target.matches('.pl-card-hit'))return;
  from=[e.clientX,e.clientY];
  held=setTimeout(()=>{held=0;if(here()!==name)return;swallow=Date.now();const found=lists[name].find(card.getAttribute(lists[name].row));choose(name,true);if(found)set(name,lists[name].item(found),true);},HOLD);
 });
 document.addEventListener('pointermove',e=>{if(held&&Math.hypot(e.clientX-from[0],e.clientY-from[1])>10)drop();});
 for(const over of ['pointerup','pointercancel'])document.addEventListener(over,()=>{drop();if(swallow)swallow=Date.now();});
 addEventListener('scroll',drop,{passive:true,capture:true});
 document.addEventListener('contextmenu',e=>{if((held||swallow&&Date.now()-swallow<400)&&e.target.closest?.('#page'))e.preventDefault();});
 document.addEventListener('click',e=>{const mine=swallow&&Date.now()-swallow<400;swallow=0;if(mine&&e.target.closest?.('#page')){e.preventDefault();e.stopImmediatePropagation();}},true);

 return {picks,painted:paint,leave,reset,step,run,close,current,
  /** Rows are ticked in some list, or a step on them is under way. */
  get held(){return running||[...kept.values()].some(p=>p.size>0);},
  /** Whether the list on screen can be ticked now, and what its bar can do. */
  on(){const name=here();return !!(name&&picks(name)?.ready);},
  actions(){const name=here();return name?actionsOf(name):[];},
  toggle(item){const name=here(),p=name&&picks(name);if(!p?.ready||!item)return;set(name,item,!p.has(item.id));},
  /** What the search offers on the ticked records, or on the one that is open. */
  offers(){
   const name=here(),p=name&&picks(name);if(!p?.ready)return [];
   const l=lists[name],record=host.record(),one=!p.size&&record?.kind===l.kind&&l.find(record.id);
   if(!p.size&&!one)return [];
   return actionsOf(name).map(a=>({id:a.id,title:a.label,icon:a.icon,on:p.size?counted(p.size,l.noun,'محدد'):l.item(one).title}));
  }};
}
