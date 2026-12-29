// The notification centre (admin_notifications): the bell with what this account has not read, and the window under it. What still
// waits for a decision comes first, then the rest by day. A notice opens its record over the window, or its section, and she comes
// back to the same line. The list is never re-ordered under her: what changed meanwhile is said in its line, and what is new waits
// behind a button.
import {escapeHTML as E,number as N,counted,date} from './console-model.js';
import {clock,dayKey,dayWord,longDate} from './console-format.js';
import {button,empty,icon,readError,sheetHead} from './console-views.js';
import {missingFunction,working} from './console-feedback.js';
import {wayTo} from './console-way.js';

const PAGE=30,MOST=100,AGAIN=10*60000;
const FILTERS=[['all','الكل'],['unread','غير المقروء'],['action','يحتاج إجراء']];
const EMPTY={all:['لا إشعارات بعد','تظهر تحديثات العمل هنا بعد وصولها.','bell'],unread:['كل الإشعارات مقروءة','يظهر الجديد هنا عند وصوله.','check-circle'],action:['لا إشعار يحتاج إجراء الآن','تظهر هنا الإشعارات التي ينتظر أصحابها قرارًا.','check-circle']};
// The mark of a notice: its shape says the level before its colour does. A word this console does not know is news.
const LEVELS={info:['info','blue'],success:['check-circle','green'],warn:['warning-circle','amber'],warning:['warning-circle','amber'],danger:['warning-circle','red']};
const SAFE='إعادة المحاولة آمنة: لا يتكرر شيء.';
const blank=()=>({filter:'all',rows:[],action:[],total:0,offset:0,newest:'',loading:false,error:'',more:false,moreError:'',fresh:0,at:0,last:'',top:0,away:null,settled:new Set()});

/** The number on the bell. Nothing until it is known, and nothing at zero. */
export const bellCount=n=>!n?'':n>99?'99+':String(n);

/**
 * read(filter, offset, limit) · mark(args) · canRead(section) · open(target, {kind}): openTarget of console-app.js · openSheet(html) ·
 * old(): the window of a server without the function · session() · notify(text, options) · route() · shown(): the window, or one over
 * it, is on the screen now (console-push.js).
 */
export function createNotices({read,mark,canRead,open,openSheet,old,session,notify,route,failure,allowed,shown:onScreen=()=>{},sheet=document.getElementById('sheet')}){
 // `served`: whether this server has the centre (null until it said so). A limited account has a bell only then.
 let served=null,unread=0,waiting=0,m=blank(),turn=0,bellTurn=0,queued=0,bellAt=0;
 // The filters stay under the head of the window, whatever its height.
 const head=typeof ResizeObserver==='function'?new ResizeObserver(([e])=>sheet.style.setProperty('--notice-head',Math.floor(e.target.getBoundingClientRect().height)+'px')):null;
 const measure=()=>{head?.disconnect();const bar=live()&&sheet.querySelector(':scope>.sheet-head');if(bar)head?.observe(bar);};
 const live=()=>sheet.open?sheet.querySelector('.notice-centre'):null;
 const shown=()=>[...m.action,...m.rows];

 /* ---------- the bell ---------- */
 function paintBell(){
  const bell=document.querySelector('.topbar [data-action="notifications"]');if(!bell)return;
  bell.hidden=!allowed()&&served!==true;
  const words=served&&unread?`الإشعارات: ${N(unread)} غير مقروء`:'الإشعارات',count=served?bellCount(unread):'',now=bell.querySelector('b');
  bell.setAttribute('aria-label',words);bell.title=words;
  if(!count)now?.remove();
  else if(!now)bell.insertAdjacentHTML('beforeend',`<b class="bell-count" aria-hidden="true">${count}</b>`);
  else if(now.textContent!==count)now.textContent=count;
 }
 const numbers=a=>{unread=Number(a.unread)||0;waiting=Number(a.action_count)||0;served=true;};
 // The number alone; while the window is open, or she is at a record it opened, what became of its lines too.
 async function bell(){
  clearTimeout(queued);if(served===false)return;
  const mine=++bellTurn,opened=session();bellAt=Date.now();const whole=live()||m.away||m.last;
  try{
   const answer=await read('all',0,whole?PAGE:0);if(mine!==bellTurn||opened!==session())return;
   if(!answer||!Array.isArray(answer.rows))return;
   numbers(answer);if(whole&&m.at)settle(answer);
  }catch(e){if(mine!==bellTurn||opened!==session())return;if(missingFunction(e))served=false;}
  paintBell();
 }
 // What the lines on the screen became. None leaves its place and none comes in: a record that was handled says so.
 function settle(answer){
  const news=[...(answer.action||[]),...answer.rows],now=new Map(news.map(x=>[x.id,x])),all=(answer.action||[]).length>=waiting;
  for(const x of shown()){
   const is=now.get(x.id);if(is){x.read=x.read||is.read;}
   if(x.needs_action&&(is?!is.needs_action:all&&!(answer.action||[]).some(y=>y.id===x.id)&&m.action.includes(x))){x.needs_action=false;m.settled.add(x.id);}
  }
  m.fresh=m.newest?answer.rows.filter(x=>Date.parse(x.created_at)>Date.parse(m.newest)).length:0;
  if(live())paint();
 }

 /* ---------- the window ---------- */
 const day=x=>dayKey(x.created_at);
 function line(x,{own=false}={}){
  const [mark,tone]=LEVELS[x.level]||LEVELS.info,way=wayTo(x.target,{kind:x.kind,canRead}),title=E(x.title||'إشعار');
  const state=x.needs_action&&!own?'<span class="badge amber">يحتاج إجراء</span>':m.settled.has(x.id)?'<span class="badge green">انتهى الإجراء</span>':'';
  return `<li class="notice${x.read?'':' unread'}" data-notice="${E(x.id)}"><span class="round-icon ${tone}">${icon(mark)}</span><div class="notice-copy">
   <h4>${way?`<button type="button" class="notice-open" data-action="notice-open" data-value="${E(x.id)}">${title}</button>`:title}</h4>${x.body?`<p>${E(x.body)}</p>`:''}
   <small>${x.read?'':'<b class="notice-new">غير مقروء</b>'}<time datetime="${E(x.created_at)}">${E(own?date(x.created_at):clock(x.created_at))}</time>${state}</small></div>
   ${x.read?'':`<button type="button" class="icon-button notice-read" data-action="notice-read" data-value="${E(x.id)}" aria-label="تعليم كمقروء: ${title}" title="تعليم كمقروء">${icon('check')}</button>`}${way?`<span class="notice-way">${icon('caret-left')}</span>`:''}</li>`;
 }
 function days(rows){
  const groups=[];for(const x of rows){const key=day(x);if(groups.at(-1)?.key!==key)groups.push({key,rows:[]});groups.at(-1).rows.push(x);}
  return groups.map(g=>{const word=dayWord(g.rows[0].created_at),full=longDate(g.rows[0].created_at);
   return `<section class="notice-day"><h3>${E(word)}${full.startsWith(word)?'':` <small>${E(full)}</small>`}</h3><ul>${g.rows.map(x=>line(x)).join('')}</ul></section>`;}).join('');
 }
 function tools(){
  const count=k=>k==='unread'?unread:k==='action'?waiting:0;
  return `<div class="notice-filters" role="group" aria-label="تصفية الإشعارات">${FILTERS.map(([k,l])=>`<button type="button" class="notice-filter" data-action="notices-filter" data-value="${k}" aria-pressed="${m.filter===k}"><span>${l}</span>${count(k)?`<b>${N(count(k))}</b>`:''}</button>`).join('')}</div>
   ${unread?button('تعليم الكل كمقروء','notices-all','','secondary notice-all','check'):''}`;
 }
 function list(){
  if(m.loading&&!m.at)return `<div class="notice-wait" aria-hidden="true">${'<span></span>'.repeat(5)}</div><p class="sr-only" role="status">جارٍ تحميل الإشعارات…</p>`;
  if(m.error)return readError(m.error,'notices-retry');
  const own=m.filter==='all'?m.action:[],ids=new Set(own.map(x=>x.id)),rest=m.rows.filter(x=>!ids.has(x.id));
  if(!own.length&&!rest.length){const [title,text,mark]=EMPTY[m.filter];return empty(title,text,m.filter==='all'?'':'notices-every',m.filter==='all'?'':'عرض كل الإشعارات',mark);}
  const left=m.total-m.offset;
  return `${m.fresh?`<button type="button" class="live-new notice-fresh" data-action="notices-refresh">${icon('arrows-clockwise')}<span>${m.fresh>=PAGE?'وصلت إشعارات جديدة':counted(m.fresh,'إشعار','جديد')}</span></button>`:''}
   ${own.length?`<section class="notice-day notice-first"><h3>يحتاج إجراء${waiting>own.length?` <small>أحدث ${N(own.length)} من ${N(waiting)}</small>`:''}</h3><ul>${own.map(x=>line(x,{own:true})).join('')}</ul></section>`:''}
   ${days(rest)}
   ${left>0?`<div class="notice-more">${m.moreError?`<p class="form-error" role="alert">${E(m.moreError)}</p>`:''}${button(m.moreError?'إعادة المحاولة':'عرض إشعارات أقدم','notices-more','','secondary','caret-down')}<small>المعروض ${N(m.offset)} من ${N(m.total)}</small></div>`
    :`<p class="notice-end">${m.filter==='all'?'تُحفظ الإشعارات 90 يومًا.':'لا مزيد.'}</p>`}`;
 }
 // The words of the window are written again and nothing in it moves; the focus stays on the same control.
 function paint(){
  const box=live();if(!box)return;
  const at=document.activeElement,held=box.contains(at)?[at.dataset.action,at.dataset.value]:null,top=sheet.scrollTop;
  box.querySelector('.notice-tools').innerHTML=tools();box.querySelector('.notice-list').innerHTML=list();
  box.setAttribute('aria-busy',String(m.loading));
  sheet.scrollTop=top;
  if(held&&!box.contains(document.activeElement))focusOn(held,box);
 }
 // A button that did its work is gone: the focus goes to its line, or to the filter that is on.
 function focusOn([action,value],box){
  const same=[...box.querySelectorAll('[data-action]')].find(b=>b.dataset.action===action&&b.dataset.value===value);
  const to=same||lineOf(value)?.querySelector('.notice-open')||box.querySelector('.notice-filter[aria-pressed=true]');to?.focus({preventScroll:true});
 }
 const lineOf=id=>id?live()?.querySelector(`[data-notice="${CSS.escape(id)}"]`):null;
 const screen=()=>`${sheetHead('مركز الإشعارات','ما يخص أقسام الحساب، الأحدث أولًا.')}<div class="sheet-body notice-centre" aria-busy="${m.loading}"><div class="notice-tools">${tools()}</div><div class="notice-list">${list()}</div></div>`;

 async function load(){
  const mine=++turn,opened=session();
  Object.assign(m,{loading:true,error:'',moreError:'',more:false});if(!m.at)paint();else live()?.setAttribute('aria-busy','true');
  let answer=null,error=null;
  try{answer=await read(m.filter,0,PAGE);if(!answer||!Array.isArray(answer.rows))throw Error('تعذّرت قراءة الإشعارات.');}catch(e){error=e;}
  if(mine!==turn||opened!==session())return;
  m.loading=false;
  if(error){
   if(missingFunction(error)){served=false;paintBell();if(live()){if(allowed())old();else sheet.close();}return;}
   Object.assign(m,{at:0,error:failure(error,'تعذّر تحميل الإشعارات. يمكن إعادة المحاولة.')});paint();return;
  }
  ++bellTurn;bellAt=Date.now();numbers(answer);
  const action=m.filter==='all'&&Array.isArray(answer.action)?answer.action:[];
  Object.assign(m,{rows:answer.rows,action,total:Number(answer.total)||0,offset:answer.rows.length,at:Date.now(),fresh:0,settled:new Set()});
  m.newest=[m.newest,...shown().map(x=>x.created_at)].filter(Boolean).reduce((a,b)=>!a||Date.parse(b)>Date.parse(a)?b:a,'');
  paint();paintBell();
 }
 async function more(control){
  if(m.more)return;
  const mine=turn,opened=session(),free=working(control,'جارٍ التحميل…');m.more=true;m.moreError='';
  try{
   const answer=await read(m.filter,m.offset,PAGE);if(mine!==turn||opened!==session())return;
   if(!answer||!Array.isArray(answer.rows))throw Error('تعذّرت قراءة الإشعارات.');
   // What arrived meanwhile pushed the pages down by as many: those already here are not drawn twice.
   const here=new Set(m.rows.map(x=>x.id)),next=answer.rows.filter(x=>!here.has(x.id));
   Object.assign(m,{rows:[...m.rows,...next],offset:answer.rows.length?m.offset+answer.rows.length:Number(answer.total)||0,total:Number(answer.total)||0});
   m.more=false;free();paint();
   const hidden=new Set(m.filter==='all'?m.action.map(x=>x.id):[]),first=next.find(x=>!hidden.has(x.id));
   lineOf(first?.id)?.querySelector('button')?.focus({preventScroll:true});
  }catch(e){
   if(mine!==turn||opened!==session())return;
   m.more=false;m.moreError=failure(e,'تعذّر تحميل بقية الإشعارات.');free();paint();
  }finally{free();}
 }

 /* ---------- read and unread ---------- */
 // One notice: read as soon as she opens it or says so. A failure puts it back.
 async function markOne(id){
  const same=shown().filter(x=>x.id===id&&!x.read);if(!same.length)return true;
  const opened=session();same.forEach(x=>{x.read=true;});++bellTurn;unread=Math.max(0,unread-1);paint();paintBell();
  try{
   const done=await mark({p_ids:[id]});if(opened!==session())return true;
   if(Number.isFinite(done?.unread)){++bellTurn;unread=done.unread;paint();paintBell();}
   return true;
  }catch(e){
   if(opened!==session())return true;
   same.forEach(x=>{x.read=false;});++unread;paint();paintBell();throw e;
  }
 }
 async function markAll(control){
  const opened=session(),until=m.newest;if(!until)return;
  const free=working(control,'جارٍ التعليم…');
  try{
   const done=await mark({p_until:until});if(opened!==session())return;
   ++bellTurn;unread=Number(done?.unread)||0;
   for(const x of shown())if(Date.parse(x.created_at)<=Date.parse(until))x.read=true;
   free();paint();paintBell();
   notify(unread?`عُلّمت الإشعارات كمقروءة. وصل بعدها ${counted(unread,'إشعار','جديد')}.`:'عُلّمت كل الإشعارات كمقروءة.');
  }catch(e){if(opened===session())notify(failure(e,'تعذّر تعليم الإشعارات كمقروءة.')+' '+SAFE,{kind:'error',key:'notices'});}
  finally{free();}
 }

 /* ---------- the way to a record and back ---------- */
 async function follow(id){
  const x=shown().find(x=>x.id===id);if(!x)return;
  m.last=id;m.top=sheet.scrollTop;
  void markOne(id).catch(()=>{});
  await led(()=>open(x.target,{kind:x.kind}));
 }
 // It opened in its section: a step back from there finds the window again, at this line.
 async function led(go){const from=route();if(await go()&&route()!==from)m.away={from,to:route()};}
 function toLine(){
  const row=lineOf(m.last);if(!row)return;
  sheet.scrollTop=m.top;
  const box=row.getBoundingClientRect(),view=sheet.getBoundingClientRect();
  if(box.top<view.top+110||box.bottom>view.bottom)row.scrollIntoView({block:'center',behavior:'instant'});
  row.classList.add('notice-here');row.querySelector('button')?.focus({preventScroll:true});
 }
 function show({resume=false}={}){
  // Opened again soon after a notice led to its section: the same list, at the same line.
  const back=m.at&&(resume||m.last&&Date.now()-m.at<AGAIN);m.away=null;
  if(served===false){old();return;}
  if(!back){m=blank();m.loading=true;}
  openSheet(screen());measure();onScreen();
  if(back){toLine();m.last='';void bell();}else void load();
 }
 async function press(action,value,control){
  if(action==='notice-open')return void follow(value);
  if(action==='notice-read')return void markOne(value).catch(e=>notify(failure(e,'تعذّر تعليم الإشعار كمقروء.')+' '+SAFE,{kind:'error',key:'notices'}));
  if(action==='notices-all')return void markAll(control);
  if(action==='notices-more')return void more(control);
  if(action==='notices-filter'||action==='notices-every'){
   const next=action==='notices-every'?'all':value;if(next===m.filter&&m.at)return;
   Object.assign(m,{filter:next,at:0,rows:[],action:[],last:''});sheet.scrollTop=0;void load();return;
  }
  if(action==='notices-retry'||action==='notices-refresh'){m.last='';if(action==='notices-refresh')sheet.scrollTop=0;void load();}
 }
 return {
  show,press,bell,paintBell,led,
  /** The bell on return to the tab; not more than once in ten seconds. */
  again(after=10000){if(served===false&&after<10000)served=null;if(Date.now()-bellAt>after)void bell();},
  /** The account changed something. */
  soon(){clearTimeout(queued);queued=setTimeout(()=>void bell(),1200);},
  /** Back inside the window drew the centre as it was left: its lines as they are now, at the one she had opened. */
  restored(){onScreen();if(!live())return;measure();paint();toLine();m.last='';},
  /** The console went to another section: a step back to where the notice was followed brings the window again. */
  moved(from,to,back){const away=m.away;if(from===to||!away)return;m.away=null;if(back&&away.from===to&&away.to===from)setTimeout(()=>{if(route()===to&&!sheet.open)show({resume:true});});},
  served:()=>served===true,
  reset(){served=null;unread=waiting=0;m=blank();++turn;++bellTurn;bellAt=0;clearTimeout(queued);},
 };
}
