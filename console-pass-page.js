// «مرور سريع على ما ينتظر»: the decisions of six lists, one after the other, the oldest first. Each opens in its own window, as its
// section draws and sends it; the pass adds where she is («3 من 7»), «لاحقًا», what came of it with «التالي», and the end. Nothing
// comes on its own, and nothing is stored: what is left for later waits in the next pass. The line of the home page is console-pass.js.
import {escapeHTML as E,number as N,counted,ORDER_STATES} from './console-model.js';
import {icon,button,readError} from './console-views.js';
import {arabicError} from './console-errors.js';
import {waitingItems,waitingKey} from './console-waiting.js';
import {bloom} from './console-presentation.js';
import {PASS_KINDS,byHand,leftWords,passKinds,passMark,passSource} from './console-pass.js';

// The most of one list that a pass reads, always the oldest of it; it says so when there are more.
export const MOST=300;
// A press that comes this soon after the window changed was meant for what stood there before.
const HOLD=450;
const STAMP={decision:'created_at',creq:'created_at',price:'created_at',pickup:'requested_at',order:'created_at',membership:'requested_at'};
const QUEUED=new Set(['price','pickup','membership']);

/* ---------- reading ---------- */
const listOf=page=>{if(!Array.isArray(page?.rows))throw Error('تعذّر قراءة القائمة.');return page.rows;};
const unique=rows=>[...new Map(rows.map(r=>[r.id,r])).values()];
/** The open requests of the captains: the server lists the newest first, so the oldest are on the last pages. → {rows, more} */
export async function oldestDecisions(read){
 const page=await read(0),rows=listOf(page),total=Number(page.counts?.open)||rows.length,size=rows.length;
 if(!size||total<=size)return {rows,more:false};
 const rest=[];for(let at=size;at<total;at+=size)rest.push(at);
 const room=Math.floor(MOST/size),more=rest.length+1>room,last=rest.slice(-(more?room:rest.length)),pages=await Promise.all(last.map(read));
 return {rows:unique([...more?[]:rows,...pages.flatMap(listOf)]),more};
}
/** A list that is the oldest first already. total(page): how many it has. → {rows, more} */
export async function oldestOf(read,size,total){
 const rows=[];
 for(let at=0;;at+=size){
  const page=await read(at),got=listOf(page);rows.push(...got);
  const all=Number(total(page))||0;
  if(got.length<size||rows.length>=all)return {rows:unique(rows),more:false};
  if(rows.length>=MOST)return {rows:unique(rows),more:true};
 }
}
/** What several readings of the same lists make of the items: what is new stands last, what waits no more is told, and what was
    decided before a reading that still has it waits again. at: the item on the screen, which never changes by itself. → how many came */
export function mergeItems(items,got,at=-1){
 const open=items[at];let came=[];
 for(const {kind,rows,more,began} of got){
  const now=new Map(rows.map(r=>[r.id,r]));
  for(const x of items){
   if(x.kind!==kind||x===open)continue;
   const row=now.get(x.id);
   if(row){if(['done','gone'].includes(x.state)&&began>x.since){Object.assign(x,{state:'again',row});came.push(x);}else x.row=row;}
   else if(!more&&['wait','later'].includes(x.state)&&began>=(x.since||0))Object.assign(x,{state:'gone',since:began});
  }
  for(const row of rows)if(!items.some(x=>x.kind===kind&&x.id===row.id))came.push(itemOf(kind,row));
 }
 came=came.sort(byAge);
 for(const x of came){const was=items.indexOf(x);if(was>=0)items.splice(was,1);Object.assign(x,{state:'wait',how:''});items.push(x);}
 return came.length;
}
const byAge=(a,b)=>a.at-b.at;
export const itemOf=(kind,row)=>({kind,id:row.id,at:Date.parse(row[STAMP[kind]])||Infinity,row,state:'wait',how:'',since:0});

/* ---------- words ---------- */
// What was done, one and several.
const DONE={
 'decision:answer':['رد على كابتن','ردود على الكباتن'],
 'creq:approve':['دفعة أو مصروف اعتُمد','دفعات ومصاريف اعتُمدت'],'creq:reject':['دفعة أو مصروف رُفض','دفعات ومصاريف رُفضت'],
 'price:approve':['تعديل سعر اعتُمد','تعديلات سعر اعتُمدت'],'price:reject':['تعديل سعر رُفض','تعديلات سعر رُفضت'],
 'pickup:assign':['طلب قبض أُسند إلى كابتن','طلبات قبض أُسندت إلى كابتن'],'pickup:paid':['طلب قبض صُرف من المكتب','طلبات قبض صُرفت من المكتب'],'pickup:reject':['طلب قبض رُفض','طلبات قبض رُفضت'],
 'order:assign':['طلب أُسند إلى كابتن','طلبات أُسندت إلى كابتن'],'order:other':['طلب تغيّرت حالته','طلبات تغيّرت حالتها'],
 'membership:approve':['عضوية فُعّلت','عضويات فُعّلت'],
 gone:['بُتّ فيه من حساب آخر','بُتّ فيها من حساب آخر'],
};
/** [[words, how many], …] of what was done in this pass, by kind. */
export function doneRows(items){
 const rows=[];
 for(const key of Object.keys(DONE)){const n=items.filter(x=>key==='gone'?x.state==='gone':x.state==='done'&&x.kind+':'+x.how===key).length;if(n)rows.push([DONE[key][n>1?1:0],n]);}
 return rows;
}
const backTo=n=>'العودة '+(n===1?'إليه':n===2?'إليهما':'إليها');
const by=name=>name?' · '+name:'';
// What the server says of a record that waits no more; '' when it says nothing of it.
const WHAT={
 decision:d=>d.status==='open'?'':(d.status==='closed'?'أُغلق الطلب':'رُدّ على الكابتن')+by(d.answered_by),
 creq:r=>({approved:'اعتُمد',rejected:'رُفض',cancelled:'ألغاه الكابتن'})[r.status]?({approved:'اعتُمد',rejected:'رُفض',cancelled:'ألغاه الكابتن'})[r.status]+by(r.decided_by_name):'',
 price:x=>({approved:'اعتُمد تعديل السعر',rejected:'رُفض تعديل السعر'})[x.status]||'',
 pickup:w=>({paid:'سُجّل صرف المبلغ',rejected:'رُفض الطلب',cancelled:'أُلغي الطلب'})[w.status]||(w.captain?'مع الكابتن '+w.captain:''),
 order:o=>o.captain?'أُسند إلى الكابتن '+o.captain:o.status&&o.status!=='new'?'حالة الطلب الآن: '+(ORDER_STATES[o.status]?.[0]||o.status):'',
 membership:m=>m.status==='approved'?'فُعّلت العضوية':'',
};
const head=(title,sub)=>`<header class="sheet-head"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title" tabindex="-1">${title}</h2>${sub?`<p>${E(sub)}</p>`:''}</div>${button('إغلاق','close','','icon-button','x')}</header>`;
const LINES=14;
/** One mark for each: decided, left for later, the one on the screen, waiting. Their shapes differ, not only their colours. */
export function stripHTML(items,at){
 const mark=(x,i)=>['done','gone'].includes(x.state)?'done':i===at?'now':x.state==='later'?'later':'',marks=items.map(mark),{left,later}=leftOf(items);
 const many=k=>marks.filter(m=>m===k).length,line=items.length<=LINES?marks.map(m=>`<li${m?` class="${m}"`:''}></li>`):[['done',many('done')],['now',many('now')],['later',many('later')],['',many('')]].filter(([,n])=>n).map(([m,n])=>`<li class="${m} many" style="flex-grow:${n}"></li>`);
 return `<b>${N(at+1)} من ${N(items.length)}</b><ol aria-hidden="true">${line.join('')}</ol>${left?`<span class="pass-left">${E(leftWords(left,later))}</span>`:''}<span class="pass-order">الأقدم أولًا</span>`;
}
export const leftOf=items=>{const left=items.filter(x=>x.state==='wait'||x.state==='later');return {left:left.length,later:left.filter(x=>x.state==='later').length};};

/* ---------- the pass ---------- */
/**
 * ctx, from console-app.js: state, backend, sheet; the work of the sections: queue, decisions, ops, requests, showOrder(id, {from}), readPickup(id);
 * openRecord(html, record), record() and depth() of the open window, forward(): the next window takes the place of the open one;
 * move(kind) its movement ('' for none); docked(), closeSheet(), say(words), notify, working, isBusy(), typed(): whether something typed would be lost, session(), route(), drawing(),
 * canRead(route), openOrders(): the open orders of the home page, homeChanged(), left(): the pass is over,
 * follow(value): to a list from the end.
 */
export function createPass(ctx){
 const {state,backend,sheet}=ctx;
 let p=null,turn=0,starting=false,telling=false;
 const account=()=>state.pass.account(),item=()=>p?.items[p.at]||null;
 const READ={
  decision:()=>oldestDecisions(at=>backend.decisions('open',at)),
  async creq(){
   let may=true;const got=await oldestOf(async at=>{const page=await backend.rpc('admin_captain_payment_requests',{p_filter:{status:'pending'},p_limit:100,p_offset:at});may=page?.can_decide!==false;return page;},100,page=>page.counts?.pending);
   return {...got,rows:may?got.rows.filter(byHand):[]};
  },
  order:()=>oldestOf(at=>backend.orders({statuses:['waiting'],sort:'oldest'},at,100),100,page=>page.total),
 };
 for(const kind of QUEUED)READ[kind]=async()=>{const def=ctx.decisions.def(kind),rows=await def.waiting();return {rows:rows.slice(0,MOST),more:rows.length>MOST||!!def.cut?.()};};
 // → [{kind, rows, more, began}], and the kinds that could not be read.
 async function load(kinds){
  const began=performance.now(),got=await Promise.allSettled(kinds.map(kind=>READ[kind]()));
  return {read:got.flatMap((x,i)=>x.status==='fulfilled'?[{kind:kinds[i],began,...x.value}]:[]),failed:kinds.filter((_,i)=>got[i].status==='rejected'),error:got.find(x=>x.status==='rejected')?.reason};
 }
 function take(got){
  const kinds=[...got.read.map(x=>x.kind),...got.failed];
  p.failed=[...p.failed.filter(k=>!kinds.includes(k)),...got.failed];
  p.more=[...p.more.filter(k=>!kinds.includes(k)),...got.read.filter(x=>x.more).map(x=>x.kind)];
  const came=mergeItems(p.items,got.read,p.at);tell();return came;
 }
 // The home page says the same number while the pass is open, and after it until it reads that list again.
 const open=()=>state.scoped?null:ctx.openOrders();
 function tell(){
  if(p){
   state.pass.open={...leftOf(p.items),beside:ctx.docked()};
   for(const kind of p.kinds){
    if(p.failed.includes(kind)||p.more.includes(kind)){delete state.pass.kept[kind];continue;}
    const rows=p.items.filter(x=>x.kind===kind&&['wait','later'].includes(x.state)),at=Math.min(...rows.map(x=>x.at));
    state.pass.kept[kind]={n:rows.length,oldest:Number.isFinite(at)?new Date(at).toISOString():null,from:passSource(state,kind,open())};
   }
  }else state.pass.open=null;
  telling=true;try{ctx.homeChanged();}finally{telling=false;}
 }

 /* ---------- the way ---------- */
 async function start({still=false}={}){
  if(p||starting)return false;
  const kinds=passKinds(account()),session=ctx.session(),drawn=ctx.drawing();if(!kinds.length)return false;
  starting=true;const seen=Object.fromEntries(kinds.map(kind=>[kind,passMark(state,kind,open())?.said]));
  try{
   const got=await load(kinds);
   // What was opened, or left, meanwhile is what she wants to see.
   if(session!==ctx.session()||ctx.route()!=='home'||drawn!==ctx.drawing())return false;
   const items=got.read.flatMap(x=>x.rows.map(row=>itemOf(x.kind,row))).sort(byAge);
   if(!items.length&&got.failed.length===kinds.length)throw got.error;
   p={session,kinds,items,failed:got.failed,more:got.read.filter(x=>x.more).map(x=>x.kind),at:-1,result:null,wrong:null,acted:0,changed:0,seen,ended:false};
   if(!items.length){
    const {failed}=p;tell();p=null;tell();
    ctx.notify('لا قرارات تنتظر الآن.'+(failed.length?` لم تُحمَّل: ${failed.map(k=>PASS_KINDS[k].of).join('، ')}.`:''),{kind:'info',key:'pass'});return false;
   }
   sheet.toggleAttribute('data-still',still);await show(0,{first:true});return !!p;
  }finally{starting=false;}
 }
 /** The item `at`, as the server has it now, in the place of the one before it. */
 async function show(at,{first=false,still=false}={}){
  const mine=p,my=++turn,x=p.items[at],here=()=>p===mine&&my===turn&&ctx.session()===mine.session;
  let now=null,failed=null;
  try{now=await fresh(x);}catch(e){failed=e;}
  if(!here()||!first&&!sheet.open)return;
  Object.assign(p,{at,result:null,wrong:null,acted:0,ended:false,pressed:null});
  if(now?.row&&!now.gone)x.row=now.row;
  ctx.forward();
  const drawn=ctx.drawing();
  if(failed)opened(x,`<div class="sheet-body">${readError(arabicError(failed,'تعذّر التحميل. يمكن إعادة المحاولة.'),'pass-read')}</div><footer class="sheet-footer"></footer>`);
  else if(now.gone){Object.assign(x,{state:'gone',since:performance.now()});p.result={gone:true,words:now.words};drawGone(x,now.row);}
  else await OPEN[x.kind](x);
  if(!here())return;
  // An order that could not be drawn is told as the others are.
  if(drawn===ctx.drawing())opened(x,`<div class="sheet-body">${readError('تعذّر التحميل. يمكن إعادة المحاولة.','pass-read')}</div><footer class="sheet-footer"></footer>`);
  if(!first)ctx.move(still?'':'pass');
  settle();sheet.scrollTop=0;sheet.querySelector('#sheet-title')?.focus({preventScroll:true});
  ctx.say(`${N(at+1)} من ${N(p.items.length)}${p.result?.gone?'. لم يعد يحتاج قرارًا.':''}`);
 }
 const recordOf=x=>x.kind==='price'||x.kind==='membership'?{kind:'queue',id:x.id}:{kind:x.kind,id:x.id};
 const titled=x=>{
  if(QUEUED.has(x.kind)){const def=ctx.decisions.def(x.kind);return head(E(def.title(x.row)),def.subtitle(x.row));}
  const no=`<bdi dir="ltr">#${E(x.kind==='creq'?x.row.request_no:x.row.order_no)}</bdi>`;
  return head(x.kind==='decision'?'طلب قرار · الطلب '+no:x.kind==='creq'?'طلب '+no:'الطلب '+no,x.row.captain||x.row.customer_name||'');
 };
 const opened=(x,html)=>ctx.openRecord(titled(x)+html,recordOf(x));
 function drawGone(x,row){
  if(x.kind==='decision'&&row)return ctx.ops.showDecision(row,{ended:{}});
  if(x.kind==='creq'&&row)return ctx.requests.openRead(row);
  if(x.kind==='order'&&row){void ctx.showOrder(x.id,{from:row});return;}
  const order=x.kind==='price'&&ctx.canRead('orders')?`<div class="button-row wrap">${button('فتح الطلب','order',x.row.order_id,'secondary','package')}</div>`:'';
  opened(x,`<div class="sheet-body">${order}</div><footer class="sheet-footer"></footer>`);
 }
 const waits=o=>o.status==='new'&&!o.captain_id;
 // {row} while it waits; {gone, words, row} once it does not.
 async function fresh(x){
  const over=(kind,row)=>({gone:true,row,words:row&&WHAT[kind](row)||'بُتّ فيه من حساب آخر، أو لم يعد بانتظار القرار.'});
  if(x.kind==='decision'){const d=await ctx.ops.readDecision(x.row);return d?.status==='open'?{row:d}:over('decision',d);}
  if(x.kind==='creq'){const r=await backend.rpc('admin_captain_payment_request',{p_id:x.id});return r&&byHand(r)?{row:r}:over('creq',r);}
  if(x.kind==='order'){const o=await backend.orderFull(x.id);return o?.id&&waits(o)?{row:o}:over('order',o?.id?o:null);}
  const row=await ctx.decisions.def(x.kind).read(x.row);if(row)return {row};
  let now=null;
  try{
   if(x.kind==='pickup')now=await ctx.readPickup(x.id);
   else if(x.kind==='membership')now=await backend.userDetails('marketer',x.id);
   else now=(await backend.orderFull(x.row.order_id))?.price_requests?.find(r=>r.status!=='pending'&&Date.parse(r.created_at)===x.at);
  }catch{/* it is known that it waits no more, and not why */}
  return over(x.kind,now);
 }
 const OPEN={
  decision:x=>ctx.ops.showDecision(x.row),
  creq:x=>ctx.requests.openRead(x.row),
  order:x=>ctx.showOrder(x.id,{from:x.row}),
 };
 for(const kind of QUEUED)OPEN[kind]=x=>{
  const def=ctx.decisions.def(kind);let ready=x.row;
  return ctx.queue.open({...def,aside:null,list:null,read(i){const row=ready;ready=null;return row||def.read(i);},
   pass:{decided:(_,id)=>hooks.decided(kind,x.id,id),failed:(_,e)=>hooks.failed(kind,x.id,e),
    settled(_,again){if(again)return hooks.decided(kind,x.id,'approve','القرار مسجّل على الخادم.',true);return over(x);}}},[x.row]);
 };
 // It ended elsewhere between its reading and her press: it is drawn as it is now.
 async function over(x){
  const mine=p,my=++turn;let now={gone:true,words:'بُتّ فيه من حساب آخر.'};
  try{now=await fresh(x);}catch{/* the server has said already that it ended */}
  if(p!==mine||my!==turn||item()!==x||!sheet.open)return;
  if(!now.gone)now={gone:true,words:'بُتّ فيه من حساب آخر.'};
  // The list may be read again before the window of an order she has just given: it is hers, and its drawing says so (hooks.order).
  if(x.kind==='order'&&p.acted&&now.row){ctx.forward();return drawGone(x,now.row);}
  Object.assign(x,{state:'gone',since:performance.now()});p.result={gone:true,words:now.words};ctx.forward();drawGone(x,now.row);ended();
 }
 // What the window became takes no press that was meant for what stood there.
 function settle(){if(!p)return;p.changed=performance.now();dress();tell();}
 function ended(){
  settle();const next=sheet.querySelector('[data-action=pass-next]');next?.focus({preventScroll:true});sheet.scrollTop=0;
  // The page of an order stands again where it was read, once it is drawn: the result is above it.
  if(p.result.card)requestAnimationFrame(()=>{if(p?.result?.card)sheet.scrollTop=0;});
  ctx.say(p.result.gone?`لم يعد يحتاج قرارًا. ${p.result.words}`:p.result.words);
 }

 async function next(control,still){
  if(!p||p.moving||ctx.isBusy())return;
  const mine=p;p.moving=true;const free=ctx.working(control,'جارٍ التحميل…');
  try{
   let at=p.items.findIndex((x,i)=>i>p.at&&x.state==='wait');
   if(at<0){
    // The end is what the server says, not what this pass read when it began.
    const got=await load(p.kinds);if(p!==mine||!sheet.open)return;
    take(got);at=p.items.findIndex(x=>x.state==='wait');
   }
   if(at<0)end(still);else await show(at,{still});
  }finally{mine.moving=false;free();}
 }
 async function later(control,still){const x=item();if(!x||p.moving||ctx.isBusy()||x.state!=='wait')return;x.state='later';await next(control,still);}
 /** «العودة إليهما»: what was left for later, from its first. */
 async function again(control,still){for(const x of p.items)if(x.state==='later')x.state='wait';p.at=-1;await next(control,still);}
 function end(still){
  const {left:n}=leftOf(p.items),done=doneRows(p.items),count=p.items.filter(x=>x.state==='done').length,clear=!n&&!p.failed.length&&!p.more.length;
  Object.assign(p,{at:-1,ended:true,result:null,wrong:null});ctx.forward();
  const follow=followRows(state);
  ctx.openRecord(head('انتهى المرور',count?counted(count,'قرار')+' في هذا المرور':'لا قرار في هذا المرور')+`<div class="sheet-body pass-end"><div class="pass-end-top">${clear?bloom():`<span class="round-icon ${n?'amber':'green'}">${icon(n?'clock-counter-clockwise':'check-circle')}</span>`}
   <h3>${n?'بقي '+counted(n,'عمل')+' لوقت لاحق':clear?'لا قرار ينتظر الآن':'انتهى ما حُمّل من القرارات'}</h3><p>${n?'لا يؤجَّل العمل عند مدير آخر، ويعود في المرور القادم.':clear?'يظهر العمل الجديد في الرئيسية فور وصوله.':'قد تنتظر قرارات أخرى لم تدخل هذا المرور.'}</p></div>
   ${done.length?`<section class="detail-block"><h3>ما أُنجز</h3><dl class="pass-done">${done.map(([words,k])=>`<div><dt>${E(words)}</dt><dd>${N(k)}</dd></div>`).join('')}</dl></section>`:''}
   ${follow.length?`<section class="detail-block pass-follow"><h3>يحتاج متابعة لا قرارًا</h3>${follow.map(([value,words,k,mark])=>`<button type="button" data-action="pass-follow" data-value="${E(value)}">${icon(mark)}<span>${E(words)}</span><b>${N(k)}</b>${icon('caret-left')}</button>`).join('')}</section>`:''}</div>
   <footer class="sheet-footer">${n?button('العودة إلى الرئيسية','close','','secondary')+button(backTo(n),'pass-again-all','','primary','arrow-left'):button('العودة إلى الرئيسية','close','','primary')}</footer>`,{kind:'pass',id:'end'});
  ctx.move(still?'':'pass');settle();
  sheet.querySelector('#sheet-title')?.focus({preventScroll:true});ctx.say(n?`بقي ${counted(n,'عمل')} لوقت لاحق.`:clear?'لا قرار ينتظر الآن.':'انتهى المرور.');
 }
 function leave(){
  if(!p)return false;
  turn++;tell();p=null;tell();sheet.removeAttribute('data-still');ctx.left();return true;
 }

 /* ---------- what the sections tell ---------- */
 const find=(kind,id)=>p?.items.find(x=>x.kind===kind&&x.id===id);
 const current=x=>!!x&&x===item()&&!p.ended;
 const hooks={
  /** A record of this pass: its result stands in its window. */
  holds:(kind,id)=>!!find(kind,id)&&sheet.open,
  decided(kind,id,how,words='',card=false){
   const x=find(kind,id);if(!x)return;
   Object.assign(x,{state:'done',how,since:performance.now()});
   if(!current(x)||!onTop())return tell();
   p.result={words:words||sheet.querySelector('.creq-done b')?.textContent||'سُجّل القرار.',card};p.wrong=null;ended();
  },
  /** A colleague ended it before her press: nothing was sent, and the window shows what is known. */
  settled(kind,row){
   const x=find(kind,row.id);if(!x)return;
   Object.assign(x,{state:'gone',since:performance.now()});if(!current(x))return tell();
   p.result={gone:true,words:WHAT[kind](row)||'بُتّ فيه من حساب آخر.'};ended();
  },
  /** The decision was refused, or no answer came: the item stays, with the reason and the way to try again. */
  failed(kind,id,error){
   const x=find(kind,id);if(!current(x))return;
   if(['PT403','42501'].includes(error?.code))return lost(kind);
   p.wrong={kind};p.changed=performance.now();dress();sheet.querySelector('[data-pass=wrong]')?.scrollIntoView({block:'nearest',behavior:'instant'});
   ctx.say(sheet.querySelector(ERRORS)?.textContent||'');
   if(kind!=='creq')return;
   // Whether it was refused because it is over already, by a colleague or by a press whose answer was lost.
   const mine=p,my=turn;void backend.rpc('admin_captain_payment_request',{p_id:id}).then(r=>{if(p!==mine||my!==turn||item()!==x||x.state!=='wait'||!r||byHand(r)||ctx.isBusy())return;ctx.forward();ctx.requests.openRead(r);hooks.settled('creq',r);},()=>{});
  },
  /** An order was drawn: whether it still waits, and whether what took it out was done here. */
  order(o){
   const x=find('order',o.id);if(!x||!o.status)return;
   if(waits(o)){
    if(['done','gone'].includes(x.state)&&current(x)&&p.result){Object.assign(x,{state:'wait',how:''});p.result=null;p.acted=0;settle();}
    // The first drawing after a write may still be the order as it was.
    else if(performance.now()-p.acted>5000)p.acted=0;
    return;
   }
   if(!current(x)||x.state==='gone')return;
   const named=o.captain||state.data.captains?.find(c=>c.id===o.captain_id)?.name||'',said=o.captain_id&&!['cancelled','returned'].includes(o.status)?'أُسند الطلب إلى الكابتن '+named:o.status==='cancelled'?'أُلغي الطلب':'تغيّرت حالة الطلب';
   if(x.state==='done'){p.result.words=said;return;}
   if(p.acted)hooks.decided('order',o.id,o.captain_id&&o.status!=='cancelled'?'assign':'other',said,true);
   else hooks.settled('order',{...o,captain:named});
  },
  /** A write went through: the order on the screen may leave the list by it. */
  wrote(name){if(p&&item()?.kind==='order'&&/order/.test(name))p.acted=performance.now();},
  /** The home page read something: a list whose number moved is read again, and what came stands last. */
  changed(){
   if(!p||telling||p.reading)return;
   const due=p.kinds.filter(kind=>{
    const now=passMark(state,kind,open());if(!now||p.seen[kind]===now.said)return false;
    // Its own decisions bring the number to what is left here: nothing else moved.
    p.seen[kind]=now.said;return now.n!==p.items.filter(x=>x.kind===kind&&['wait','later'].includes(x.state)).length;
   });
   if(!due.length)return;
   const mine=p;p.reading=true;
   void load(due).then(got=>{
    if(p!==mine)return;const came=take(got);
    if(p.ended){if(came&&onTop())end(true);return;}
    // A colleague ended the one on the screen. What was typed for it stays until she sends it: her section then shows both.
    const x=item(),ours=got.read.find(k=>k.kind===x.kind);
    if(x.state==='wait'&&!p.result&&ours&&!ours.more&&!ours.rows.some(row=>row.id===x.id)&&onTop()&&!ctx.isBusy()&&!ctx.typed()&&!p.moving)void over(x);
    dress();if(came)ctx.say(`${counted(came,'قرار','جديد')} في آخر المرور. ${N(p.at+1)} من ${N(p.items.length)}.`);
   }).finally(()=>{mine.reading=false;});
  },
 };
 // This account lost the right to it: all of its kind leave the pass, and what remains goes on.
 function lost(kind){
  const x=item();p.kinds=p.kinds.filter(k=>k!==kind);p.items=p.items.filter(i=>i===x||i.kind!==kind||!['wait','later'].includes(i.state));p.at=p.items.indexOf(x);
  Object.assign(x,{state:'gone',since:performance.now()});p.result={gone:true,denied:true,words:'هذا القرار لم يعد من صلاحيات الحساب.'};delete state.pass.kept[kind];ended();
 }

 /* ---------- what the pass adds to the window ---------- */
 const ERRORS='#creq-error:not(:empty),#ops-form-error:not(:empty),#queue-error:not(:empty)';
 const onTop=()=>{const r=ctx.record(),x=item();if(!p||!sheet.open||ctx.depth()!==1||!r)return false;if(p.ended)return r.kind==='pass';const mine=x&&recordOf(x);return !!mine&&(r.kind===mine.kind||r.kind==='queue')&&r.id===mine.id;};
 const put=(name,html,place)=>{const was=sheet.querySelector(`[data-pass="${name}"]`);if(!html){was?.remove();return;}
  const t=document.createElement('template');t.innerHTML=html;const el=t.content.firstElementChild;el.dataset.pass=name;
  if(was){if(!was.isEqualNode(el))was.replaceWith(el);}else place(el);};
 const off=(el,on)=>{if(el&&el.hasAttribute('data-pass-off')!==on)el.toggleAttribute('data-pass-off',on);};
 function dress(){
  if(!onTop()||p.at<0&&!p.ended)return;
  if(p.ended){put('note',noteHTML(),el=>sheet.querySelector('.pass-end-top').after(el));return;}
  const body=sheet.querySelector('.sheet-body'),foot=sheet.querySelector('.sheet-footer'),r=p.result;if(!body)return;
  put('strip',`<div class="pass-strip">${stripHTML(p.items,p.at)}</div>`,el=>sheet.querySelector('.sheet-head').after(el));
  put('note',noteHTML(),el=>sheet.querySelector('[data-pass=strip]').after(el));
  // The sections with a result of their own have said it; the others have it from here.
  const card=r&&(r.gone||r.card);
  put('result',card?`<div class="creq-done pass-result" role="status"><span class="creq-done-mark">${icon(r.gone?'info':'check-circle')}</span><div><b>${E(r.denied?r.words:r.gone?'لم يعد يحتاج قرارًا':r.words)}</b>${r.gone&&!r.denied?`<small>${E(r.words)}</small>`:''}</div></div>`:'',el=>body.prepend(el));
  put('wrong',p.wrong&&!r&&sheet.querySelector(ERRORS)&&!sheet.querySelector('[data-action=queue-again],[data-action=queue-read]')?`<p class="pass-wrong">${button('إعادة المحاولة','pass-again','','secondary','arrows-clockwise')}</p>`:'',el=>sheet.querySelector(ERRORS).after(el));
  if(!foot)return;
  const children=[...foot.children].filter(x=>!x.dataset.pass);
  // «التالي بانتظار الإسناد» leads out of the pass, and an account that does not open the orders has no way to one.
  for(const el of sheet.querySelectorAll('[data-action=next-waiting]'))off(el,true);
  if(!ctx.canRead('orders'))for(const el of sheet.querySelectorAll('[data-action=order]'))off(el,true);
  const step=foot.querySelector('[data-action=creq-cancel-step],[data-action=queue-back]');
  for(const el of children)off(el,el.matches('[data-action=next-waiting]')||!!r||el.matches('[data-action=close]'));
  // Beside three buttons of its own, the way to the order stands with the facts.
  if(p.items[p.at].kind==='decision'&&!r&&ctx.canRead('orders')){off(foot.querySelector('[data-action=order]'),true);put('order',`<div class="button-row wrap">${button('عرض الطلب','order',p.items[p.at].row.order_id,'secondary','package')}</div>`,el=>body.querySelector('.detail-block')?.after(el));}else put('order','');
  put('later',!r&&!step?button('لاحقًا','pass-later','','text pass-later'):'',el=>foot.prepend(el));
  put('next',r?button('التالي','pass-next','','primary','arrow-left'):'',el=>foot.prepend(el));
  put('leave',r?button('إنهاء المرور','close','','secondary'):'',el=>foot.prepend(el));
 }
 function noteHTML(){
  const words=[p.failed.length?`لم تُحمَّل: ${p.failed.map(k=>PASS_KINDS[k].of).join('، ')}.`:'',p.more.length?`يضم المرور أقدم ${N(MOST)} من: ${p.more.map(k=>PASS_KINDS[k].of).join('، ')}.`:''].filter(Boolean).join(' ');
  return words?`<div class="pass-note">${icon('warning-circle')}<p>${E(words)}</p>${p.failed.length?button('إعادة المحاولة','pass-reload','','text'):''}</div>`:'';
 }
 const watch=new MutationObserver(()=>{
  if(!p)return;
  // Another record took the place of the window: the pass is over, and what waits is where it was.
  if(sheet.open&&ctx.depth()===1&&ctx.record()&&p.at>=0&&!p.ended&&!onTop()&&!starting&&!p.moving){leave();return;}
  dress();watch.takeRecords();
 });
 watch.observe(sheet,{childList:true,subtree:true});

 /* ---------- a press that comes twice ---------- */
 // The second press of a double press lands where «التالي», or the decision of the next item, stands by now. It decides nothing.
 let pressed=0;
 sheet.addEventListener('click',e=>{
  if(!p)return;
  const now=performance.now();if(e.detail<=1)pressed=now;
  const b=e.target.closest?.('.sheet-footer button,[data-pass] button');if(!b)return;
  if(!b.matches('[data-action=close]')&&(now-p.changed<HOLD||e.detail>1&&pressed<p.changed)){e.preventDefault();e.stopImmediatePropagation();return;}
  if(!b.closest('[data-pass]'))p.pressed={action:b.dataset.action||'',form:b.getAttribute('form')||'',value:b.dataset.value??b.value};
 },true);
 sheet.addEventListener('keydown',e=>{if(p&&e.repeat&&(e.key==='Enter'||e.key===' ')&&e.target.closest?.('button'))e.preventDefault();},true);
 function retry(){
  const {action='',form='',value=''}=p.pressed||{},all=[...sheet.querySelectorAll('.sheet-footer button:not(:disabled)')].filter(b=>!b.closest('[data-pass]'));
  const b=all.find(b=>action?b.dataset.action===action&&(b.dataset.value||'')===value:form?b.getAttribute('form')===form:b.type==='submit'&&b.value===value);
  p.wrong=null;p.changed=0;put('wrong','');b?.click();
 }

 return {start,hooks,leave,
  /** Whether this is the window of the pass, or something in it: its rights are those of its item, whatever section it stands over. */
  holds:el=>onTop()&&(el===sheet||sheet.contains(el)),
  may:()=>p.ended||PASS_KINDS[item().kind].may(account()),
  open:()=>!!p,
  async click(a,v,b,still){
   if(!p)return;
   if(a==='pass-next')return next(b,still);
   if(a==='pass-later')return later(b,still);
   if(a==='pass-again-all')return again(b,still);
   if(a==='pass-again')return retry();
   if(a==='pass-read'){const free=ctx.working(b,'جارٍ التحميل…');try{await show(p.at,{still:true});}finally{free();}return;}
   if(a==='pass-reload'){const mine=p,free=ctx.working(b,'جارٍ التحميل…');try{const got=await load(p.failed);if(p!==mine)return;const came=take(got);if(p.ended&&!got.failed.length)return came?await show(p.items.findIndex(x=>x.state==='wait')):end(true);dress();ctx.say(got.failed.length?'تعذّر التحميل.':came?`${counted(came,'قرار','جديد')} في آخر المرور.`:'');}finally{free();}return;}
   if(a==='pass-follow'){await ctx.closeSheet();if(!sheet.open)ctx.follow(v);}
  }};
}
// What the home page knows and that no single decision ends: its way there is the row of the home page itself.
const EXCHANGES={exchanges_due:'تبديلات بمهلة قريبة أو منتهية',exchanges_action:'تبديلات بانتظار إجراء',exchanges_review:'تبديلات قيد المراجعة'};
export function followRows(s){
 if(s.scoped)return [];
 const at=id=>Number(s.attention?.items?.find(x=>x.id===id)?.count)||0;
 return [['attention-open:low_stock','منتجات منخفضة المخزون',at('low_stock'),'leaf'],['attention-open:captain_due','كباتن عليهم مستحقات',at('captain_due'),'wallet'],
  ...waitingItems(s).filter(x=>EXCHANGES[x.id]).map(x=>['waiting-open:'+waitingKey(x),EXCHANGES[x.id],Number(x.count),'arrows-clockwise'])].filter(x=>x[2]>0);
}
