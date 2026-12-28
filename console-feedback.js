// What the console says and asks, in one place for every section:
//  · notify(): messages that sit above whatever is open, keep an error until it is closed, and may carry one action;
//  · arabicError() and arabicFetch(): every failure in Arabic (console-errors.js);
//  · withBusy(): a button that says it is working and cannot be pressed twice;
//  · ask(), confirmAction(), promptAction(): the one confirmation window (#confirm);
//  · the leave guard, and the strip that says the connection is down.
// console-app.js makes one of each and hands them to the sections, as it always handed them notify and confirm.
import {arabicError,ARABIC} from './console-errors.js';
import {escapeHTML as E,number as N,counted,latinDigits} from './console-model.js';
import {icon,button} from './console-views.js';
import {calm,phone} from './console-shell.js';
export * from './console-errors.js';

// ---- a button at work -----------------------------------------------------------------------------------------------
/**
 * Locks the pressed button from now on and writes `label` on it, at the width it had. Returns the way back, which gives it
 * back as it was; calling it twice is harmless. For the places that lock their form by hand: call it before they do.
 */
export function working(target,label='جارٍ الحفظ…'){
 if(!target?.replaceChildren||target.getAttribute('aria-busy')==='true')return ()=>{};
 const kept=[...target.childNodes],was=target.disabled,width=target.style.width,focused=target===document.activeElement;
 const text=document.createElement('span');text.className='nc-busy-text';text.textContent=label;
 target.style.width=target.getBoundingClientRect().width+'px';
 target.classList.add('is-working');if(target.textContent.trim())target.replaceChildren(text);target.setAttribute('aria-busy','true');target.disabled=true;
 // A short button («حفظ») keeps its width: the longer words are written smaller instead.
 const room=target.clientWidth-8,need=text.getBoundingClientRect().width;
 if(need>room&&room>0)text.style.fontSize=Math.max(.68,room/need)+'em';
 let given=false;
 return ()=>{
  if(given)return;given=true;
  target.replaceChildren(...kept);target.style.width=width;target.classList.remove('is-working');target.removeAttribute('aria-busy');target.disabled=was;
  // Locking a focused button drops the focus: it returns if nothing else took it.
  if(focused&&target.isConnected&&(!document.activeElement||document.activeElement===document.body||document.activeElement.contains(target)&&document.activeElement!==target))target.focus({preventScroll:true});
 };
}
/**
 * Runs `work` with the button at work (`working`) until it ends. A failure of the work is thrown to the caller. A press
 * while it works does nothing (undefined).
 */
export async function withBusy(target,work,label='جارٍ الحفظ…'){
 if(target?.getAttribute('aria-busy')==='true')return undefined;
 const free=working(target,label);
 try{return await work();}finally{free();}
}

// ---- messages and the connection strip ------------------------------------------------------------------------------
// Its times are of console-feedback.css: a message with a button («تراجع») goes back as slowly as it came, a plain one faster.
const STAY=4500,STAY_ACTION=7000,STEP=250,MOST=3,LEAVE=200,LEAVE_ACTION=240;
// Drawn in front of the person: a tick, a triangle with its mark, an i. The shape tells the kind before the colour does.
const MARKS={
 success:'<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.7L16 9.6"/>',
 error:'<path d="M12 3.6l9 16H3z"/><path d="M12 10v4M12 16.9v.1"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.9v.1"/>',
};
const mark=kind=>`<svg viewBox="0 0 24 24" aria-hidden="true">${MARKS[kind].replaceAll('/>',' pathLength="1"/>')}</svg>`;
const NO_WIFI='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M5 12.5a10 10 0 0 1 4.2-2.5M2.5 9a14 14 0 0 1 4-2.7M10.8 6A14 14 0 0 1 21.5 9M14.6 10.6a10 10 0 0 1 4.4 1.9M8.5 16a5 5 0 0 1 5.6-1M12 19.5v.1"/></svg>';

export function createMessages({host=document.getElementById('toast')}={}){
 const list=[],waiting=[],opened=[];let ticking=0,back=null,strip=null,reached=true;
 host.setAttribute('popover','manual');host.dataset.live='';host.setAttribute('role','status');host.setAttribute('aria-live','polite');host.setAttribute('aria-atomic','false');host.classList.add('nc-messages');

 // Everything outside an open modal window is dead to the pointer and the keyboard, so the messages live inside the
 // topmost one, in the browser's top layer, and move when a window opens, closes or draws itself again.
 function home(records=[]){
  for(const r of records)if(r.type==='attributes'&&r.oldValue===null&&r.target.open){const at=opened.indexOf(r.target);if(at>=0)opened.splice(at,1);}
  for(const d of document.querySelectorAll('dialog[open]'))if(!opened.includes(d)&&d.matches(':modal'))opened.push(d);
  for(let i=opened.length-1;i>=0;i--)if(!opened[i].isConnected||!opened[i].matches(':modal'))opened.splice(i,1);
  return opened.at(-1)||document.body;
 }
 function place(records){
  const to=home(records),focus=host.contains(document.activeElement)?document.activeElement:null;
  // A record kept as text and put back (a nested record) may carry a copy.
  for(const copy of document.querySelectorAll('#'+host.id))if(copy!==host)copy.remove();
  const moved=host.parentNode!==to;
  if(moved)to.append(host);
  if(!host.matches(':popover-open')){host.showPopover();if(focus?.isConnected)focus.focus({preventScroll:true});}
  if(moved||records){aim();setTimeout(aim,360);}
 }
 // Under the header of the page (phone) or of the window it would cover, and in the middle of the free column: beside a
 // record on a wide screen, so that nothing of it is covered. Over a window that fills a phone it stands at the bottom, above
 // the window's own bar and the keyboard: the title, the steps to the next record, the tabs and a search field stay free.
 const beside=typeof ResizeObserver==='function'?new ResizeObserver(()=>aim()):null;let watched=null;
 function aim(){
  const page=document.querySelector('.topbar'),wide=document.documentElement.clientWidth;
  if(page!==watched){beside?.disconnect();watched=page;if(page)beside?.observe(page);}
  if(strip){const over=!phone()&&page?.getBoundingClientRect();strip.style.left=over?.width?over.left+'px':'';strip.style.right=over?.width?wide-over.right+'px':'';}
  if(!list.length)return;
  const inside=host.parentNode!==document.body,tall=stack.offsetHeight||64;
  const bar=inside?null:page?.getBoundingClientRect();
  let column=!phone()&&bar?.width>=360?bar:{left:0,width:wide},top=phone()&&bar?.bottom>0?bar.bottom+8:0,floor=0;
  if(inside){
   // A window that is still sliding in is measured where it comes to rest.
   const by=new DOMMatrixReadOnly(getComputedStyle(host.parentNode).transform),rest=el=>{const r=el?.getBoundingClientRect();return r&&{left:r.left-by.m41,right:r.right-by.m41,top:r.top-by.m42,bottom:r.bottom-by.m42,height:r.height};};
   const box=rest(host.parentNode),head=rest(host.parentNode.querySelector('.sheet-head,.command-header,header')),before=box.left,after=wide-box.right;
   if(box.top<tall+16&&Math.max(before,after)>=360)column=before>after?{left:0,width:before}:{left:box.right,width:after};
   else if(phone()&&box.top<tall+16){
    const view=window.visualViewport;floor=view?view.offsetTop+view.height:innerHeight;
    if(floor-box.bottom>=tall+16)floor-=10;
    else{
     floor=Math.min(floor,box.bottom);const edge=floor;
     for(const el of [...host.parentNode.querySelectorAll(':scope>footer,:scope>form>footer,.sheet-footer,.confirm-body>.button-row,.live-notice')].reverse()){const r=rest(el);if(r.height&&r.top<floor&&r.bottom>floor/2)floor=r.top;}
     floor-=floor<edge?8:10;
    }
   }
   else if(head?.height&&head.top<tall+16&&head.bottom<innerHeight/2){
    // The tabs that stick under the head stay free as well.
    const tabs=rest(host.parentNode.querySelector('[role=tablist]'));
    top=(tabs?.height&&tabs.top<head.bottom+tall&&tabs.bottom<innerHeight/2?Math.max(tabs.bottom,head.bottom):head.bottom)+8;
   }
  }
  const width=Math.min(420,column.width-24),left=column.left+(column.width-width)/2;
  stack.style.width=width+'px';stack.style.left=left+'px';stack.style.setProperty('--nc-messages-top',Math.round(top)+'px');
  stack.dataset.edge=floor?'bottom':'top';stack.style.setProperty('--nc-messages-floor',Math.round(floor)+'px');
 }
 const stack=document.createElement('div');stack.className='nc-messages-stack';host.replaceChildren(stack);

 // The messages that stay glide to their new place instead of jumping, from wherever they are at that moment.
 function reflow(change){
  const from=new Map(list.map(m=>[m.el,m.el.getBoundingClientRect().top]));
  change();
  if(calm())return;
  for(const [el,y] of from){
   const by=el.isConnected&&el.dataset.state!=='leaving'?y-el.getBoundingClientRect().top:0;if(!by)continue;
   el.style.transition='none';el.style.transform=`translateY(${by}px)`;void el.offsetHeight;el.style.transition='';el.style.transform='';
  }
 }
 // Read with the pointer: it moved over the messages. One that rests where the last press was only finds them under it.
 let over=false;
 host.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&(e.movementX||e.movementY))over=true;});
 host.addEventListener('pointerleave',()=>{over=false;});
 const held=()=>document.hidden||host.contains(document.activeElement)||over&&host.matches(':hover');
 function tick(){
  if(!held())for(const m of [...list])if(m.left!==Infinity&&(m.left-=STEP)<=0)dismiss(m);
  if(!list.some(m=>m.left!==Infinity)){clearInterval(ticking);ticking=0;}
 }
 // Three show at most. A failure that has no room waits, is counted under the others, and comes back once there is room.
 const more=document.createElement('p');more.className='nc-messages-more';
 function wait(m){waiting.push(m);reflow(()=>{list.splice(list.indexOf(m),1);m.el.remove();});}
 function refill(){
  if(waiting.length&&list.length<MOST){const m=waiting.pop();list.push(m);stack.append(m.el);}
  if(!waiting.length){more.remove();return;}
  more.textContent=(waiting.length===1?'رسالة أخرى':counted(waiting.length,'رسالة','آخر'))+' بعدها';stack.append(more);
 }
 function dismiss(m,{room=false}={}){
  const at=list.indexOf(m);if(at<0)return;
  if(m.el.contains(document.activeElement)){
   const next=back?.isConnected&&back.getClientRects().length?back:host.parentNode===document.body?document.getElementById('main'):host.parentNode.querySelector('h2[tabindex],button,input');
   next?.focus({preventScroll:true});
  }
  // It leaves from where it stands while the others close up, whichever edge they are held to.
  const top=m.el.offsetTop,below=stack.offsetHeight-top-m.el.offsetHeight,low=stack.dataset.edge==='bottom';
  reflow(()=>{list.splice(at,1);m.el.style[low?'bottom':'top']=(low?below:top)+'px';m.el.dataset.state='leaving';m.el.inert=true;if(!room)refill();});
  host.classList.toggle('visible',list.length>0);
  setTimeout(()=>m.el.remove(),calm()?0:m.action?LEAVE_ACTION:LEAVE);
 }
 /**
  * notify(message, {kind:'success'|'error'|'info', action:{label, run, keys}, key, stay}) → a function that takes it away.
  * `message` is plain text. `key`: a later message with the same key takes the place of the earlier one.
  * keys: the shortcut that presses its button (console-shortcuts.js).
  */
 function notify(message,{kind='success',action=null,key='',stay}={}){
  let text=String(message??'').trim();if(!text)return ()=>{};
  // The last net: a failure is never shown in the words of the browser or the database.
  if(kind==='error'&&!ARABIC.test(text))text=arabicError(text);
  if(!MARKS[kind])kind='info';
  place();
  const time=stay??(kind==='error'?Infinity:action?STAY_ACTION:STAY);
  const same=x=>x.text===text||key&&x.key===key,waits=waiting.findIndex(same);if(waits>=0)waiting.splice(waits,1);
  let m=list.find(same);
  const fresh=!m;
  if(fresh){m={el:document.createElement('div')};m.el.className='nc-message';m.el.dataset.state='entering';}
  Object.assign(m,{text,kind,key,left:time,action});
  m.el.dataset.kind=kind;m.el.toggleAttribute('data-asks',!!action);if(kind==='error')m.el.setAttribute('role','alert');else m.el.removeAttribute('role');
  m.el.innerHTML=`<span class="nc-message-mark">${mark(kind)}</span><p>${E(text)}</p>${action?`<button type="button" class="nc-message-action"${action.keys?` aria-keyshortcuts="${E(action.keys)}"`:''}>${E(action.label)}</button>`:''}${kind==='error'?`<button type="button" class="nc-message-close" aria-label="إغلاق الرسالة">${icon('x')}</button>`:''}`;
  m.el.querySelector('.nc-message-action')?.addEventListener('click',()=>{
   const run=m.action?.run;dismiss(m);
   void Promise.resolve().then(run).catch(error=>notify(arabicError(error,undefined,{write:true}),{kind:'error'}));
  });
  m.el.querySelector('.nc-message-close')?.addEventListener('click',()=>dismiss(m));
  // It covers what lies under it: a press on a plain message takes it away. A failure and an action wait for their button.
  m.el.onclick=kind==='error'||action?null:()=>dismiss(m);
  if(fresh){
   while(list.length>=MOST){const plain=list.findLast(x=>x.kind!=='error');if(plain)dismiss(plain,{room:true});else wait(list.at(-1));}
   reflow(()=>{stack.prepend(m.el);});list.unshift(m);
  }else{m.el.dataset.state='again';}
  refill();
  host.classList.add('visible');aim();
  void m.el.offsetHeight;m.el.dataset.state='shown';
  if(time!==Infinity&&!ticking)ticking=setInterval(tick,STEP);
  return ()=>dismiss(m);
 }
 host.addEventListener('focusin',e=>{if(e.relatedTarget&&!host.contains(e.relatedTarget))back=e.relatedTarget;});
 host.addEventListener('keydown',e=>{const m=e.key==='Escape'&&list.find(x=>x.el.contains(e.target));if(m){e.preventDefault();e.stopPropagation();dismiss(m);}});
 // A press on a message is not a press beside the window it lies over.
 host.addEventListener('click',e=>e.stopPropagation());
 addEventListener('resize',aim);window.visualViewport?.addEventListener('resize',aim);
 new MutationObserver(records=>{if(!host.isConnected||records.some(r=>r.type==='attributes'?r.target.nodeName==='DIALOG':opened.some(d=>!d.isConnected)||[...r.addedNodes].some(n=>n.nodeType===1&&(n.id===host.id||n.querySelector?.('#'+host.id)&&!n.contains(host)))))place(records);})
  .observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['open'],attributeOldValue:true});
 place();

 // The strip stays while the browser is offline or the last access check could not reach the server, and leaves by itself.
 function paintStrip(){
  const down=!reached||navigator.onLine===false,root=document.documentElement;
  if(down===Boolean(strip))return;
  root.toggleAttribute('data-nc-offline',down);
  if(down){
   strip=document.createElement('p');strip.className='nc-offline';strip.dataset.state='entering';
   strip.innerHTML=NO_WIFI+'<span>لا يوجد اتصال. تعود اللوحة وحدها عند رجوعه</span>';
   place();host.prepend(strip);void strip.offsetHeight;strip.dataset.state='shown';
  }else{const gone=strip;strip=null;gone.dataset.state='leaving';setTimeout(()=>gone.remove(),calm()?0:LEAVE);}
  aim();
 }
 /** false when the server could not be reached; true once it answers again. The browser's own state is watched here. */
 function setOnline(value){reached=Boolean(value);paintStrip();}
 for(const type of ['online','offline'])addEventListener(type,paintStrip);
 paintStrip();
 return {notify,setOnline,clear(){waiting.length=0;for(const m of [...list])dismiss(m);}};
}

// ---- the confirmation window ----------------------------------------------------------------------------------------
/**
 * One window for every question. ask(options) → null when the person went back, otherwise the values of its fields, with
 * the answer of `run` in `result`.
 *  title, description, label, tone:'primary'|'danger'
 *  fields: [{name, label, type:'text'|'textarea'|'number'|'check', value, required, min, max, decimals, maxlength, hint,
 *            problem, check:(value, values) => text}]; a problem is written under its field.
 *  run(values): the work itself. The window stays open while it runs; a failure is written inside and what was typed
 *            stays; it closes only when the work is done. failure: the words for a failure that has none in Arabic.
 */
export function createDialogs({dialog=document.getElementById('confirm')}={}){
 // `working` is the question whose work runs: its own `done`, so that an answer that comes after reset() is told from the next one's.
 let settle=null,working=null;
 const problem=(f,value,values)=>{
  if(f.type==='check')return '';
  if(value===''||value===null)return f.required?f.problem||(f.type==='number'?'المطلوب رقم.':'هذا الحقل مطلوب.'):'';
  if(f.type==='number'){
   if(!Number.isFinite(value))return 'المطلوب رقم صحيح.';
   if(!f.decimals&&!Number.isInteger(value))return 'المطلوب رقم بلا كسور.';
   if(f.min!==undefined&&value<f.min)return `أقل رقم مسموح ${N(f.min)}.`;
   if(f.max!==undefined&&value>f.max)return `أعلى رقم مسموح ${N(f.max)}.`;
  }
  return f.check?.(value,values)||'';
 };
 const field=f=>{
  if(f.type==='check')return `<label class="prompt-check"><input type="checkbox" id="${E(f.id)}" name="${E(f.name)}"${f.value===false?'':' checked'}><span>${E(f.label)}</span></label>`;
  const shared=`id="${E(f.id)}" name="${E(f.name)}" maxlength="${Number(f.maxlength)||500}" aria-describedby="${E(f.problemId)}${f.hint?' '+E(f.id)+'-hint':''}"${f.required?' aria-required="true"':''}`;
  return `<div class="prompt-field"><label for="${E(f.id)}">${E(f.label)}</label>${f.type==='textarea'?`<textarea ${shared} rows="3">${E(f.value??'')}</textarea>`
   :`<input ${shared} type="text" autocomplete="off"${f.type==='number'?` dir="ltr" inputmode="${f.decimals?'decimal':'numeric'}"`:''} value="${E(f.value??'')}">`}${f.hint?`<small id="${E(f.id)}-hint" class="field-hint">${E(f.hint)}</small>`:''}<div id="${E(f.problemId)}" class="form-error" role="alert"></div></div>`;
 };
 function ask({title,description='',label='متابعة',back='رجوع',tone='primary',fields=[],run=null,failure,busy='جارٍ الحفظ…',icon:sign='warning-circle'}={}){
  // While one question works, another cannot take its window.
  if(working)return Promise.resolve(null);
  settle?.(null);
  const asked=fields.map(f=>({...f,id:f.id||'ask-'+f.name,problemId:f.problemId||(f.id||'ask-'+f.name)+'-problem'}));
  return new Promise(resolve=>{
   dialog.innerHTML=`<form class="confirm-body" method="dialog" novalidate><span class="round-icon ${tone==='danger'?'red':'amber'}">${icon(sign)}</span><h2 id="confirm-title">${E(title)}</h2>${description?`<p id="confirm-text">${E(description)}</p>`:''}${asked.map(field).join('')}<div id="confirm-problem" class="form-error" role="alert"></div><div class="button-row">${button(back,'confirm-no')}${button(label,'confirm-yes','',tone==='danger'?'danger':'primary')}</div></form>`;
   const form=dialog.querySelector('form'),yes=form.querySelector('[data-action="confirm-yes"]'),no=form.querySelector('[data-action="confirm-no"]'),said=form.querySelector('#confirm-problem');
   const at=f=>form.querySelector('#'+CSS.escape(f.id)),controls=()=>asked.map(at);
   const read=f=>{const el=at(f);if(f.type==='check')return el.checked;const text=el.value.trim();return f.type!=='number'?text:text===''?null:Number(latinDigits(text).replace(/[\s,]/g,'')||NaN);};
   const show=(f,text)=>{if(f.type==='check')return;form.querySelector('#'+CSS.escape(f.problemId)).textContent=text;text?at(f).setAttribute('aria-invalid','true'):at(f).removeAttribute('aria-invalid');};
   const done=value=>{if(settle!==done)return;settle=null;dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',closed);dialog.removeEventListener('keydown',keys);if(dialog.open)dialog.close();resolve(value);};
   const cancel=e=>{e.preventDefault();if(!working)done(null);};
   // The browser may still close a window by force (Back on a phone): the answer is then «no», or the window comes back
   // while its work runs.
   const closed=()=>{if(dialog.open)return;working?dialog.showModal():done(null);};
   const keys=e=>{if(e.key==='Escape'&&working)e.preventDefault();};
   async function submit(e){
    e?.preventDefault();if(working)return;
    const values={};for(const f of asked)values[f.name]=read(f);
    let first=null;said.textContent='';
    for(const f of asked){const text=problem(f,values[f.name],values);show(f,text);if(text&&!first)first=f;}
    if(first){at(first).focus();return;}
    if(!run)return done(values);
    working=done;no.disabled=true;for(const el of controls())el.disabled=true;
    let failed=null,result;
    try{result=await withBusy(yes,()=>run(values),busy);}catch(error){failed=error||Error();}
    if(working!==done)return;
    working=null;
    if(!failed)return done({...values,result});
    no.disabled=false;for(const el of controls())el.disabled=false;
    said.textContent=arabicError(failed,failure,{write:true});yes.focus({preventScroll:true});said.scrollIntoView({block:'nearest'});
   }
   form.addEventListener('submit',submit);
   form.addEventListener('input',e=>{const f=asked.find(x=>x.id===e.target.id);if(f&&f.type!=='check'&&e.target.hasAttribute('aria-invalid')){const values={};for(const x of asked)values[x.name]=read(x);show(f,problem(f,values[f.name],values));}});
   yes.addEventListener('click',submit);no.addEventListener('click',()=>{if(!working)done(null);});
   settle=done;
   dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',closed);dialog.addEventListener('keydown',keys);
   description?dialog.setAttribute('aria-describedby','confirm-text'):dialog.removeAttribute('aria-describedby');
   dialog.showModal();form.querySelector('textarea,input:not([type=checkbox])')?.focus();
  });
 }
 /** → true or false. With `run` it stays open until the work is done, and true means done. */
 const confirmAction=async(title,description,label='متابعة',tone='primary',options={})=>Boolean(await ask({title,description,label,tone,...options}));
 /** The note of an order action → {note, restock} or null; with `run` also its `result`. */
 const promptAction=({title,description,label,note='optional',initial='',restock=false,...rest})=>ask({title,description,label,...rest,fields:[
  ...(note==='none'?[]:[{name:'note',id:'prompt-note',problemId:'prompt-error',type:'textarea',value:initial,label:note==='required'?'الملاحظة (مطلوبة)':'الملاحظة (اختيارية)',required:note==='required',problem:'يلزم كتابة الملاحظة أولًا.'}]),
  ...(restock?[{name:'restock',id:'prompt-restock',type:'check',label:'إعادة البضاعة إلى المستودع'}]:[]),...(rest.fields||[]),
 ]}).then(v=>v&&{note:'',restock:true,...v});
 /** The session ended: what is asked is answered «no», even while it works, and none of its words stay on the page. */
 function reset(){working=null;settle?.(null);if(dialog.open)dialog.close();dialog.replaceChildren();}
 return {ask,confirmAction,promptAction,reset};
}

// ---- what is wrong in a form ----------------------------------------------------------------------------------------
const wrong=new WeakMap();let wrongs=0;
// Brings a field in view of the person: its closed details open, and whoever keeps it behind a tab opens that tab on
// `field-hidden` (the file of a product) → false when it cannot be shown.
function reveal(el){
 for(let d=el.closest('details:not([open])');d;d=d.parentElement?.closest('details:not([open])'))d.open=true;
 if(!el.getClientRects().length)el.dispatchEvent(new CustomEvent('field-hidden',{bubbles:true}));
 return el.getClientRects().length>0;
}
/** What is said now: [[field, message], …]. A form that is drawn again gives it to showFieldErrors with `go:false`, for the same fields. */
export const fieldErrors=form=>[...form.querySelectorAll('[data-wrong]')].map(el=>[el,(el.getAttribute('aria-describedby')||'').split(' ').map(id=>document.getElementById(id)).find(x=>x?.matches('.form-error,.field-error'))?.textContent||'']);
export function clearFieldErrors(form){for(const el of form.querySelectorAll('[data-wrong]'))wrong.get(el)?.();}
/**
 * problems: [[field, message], …] in the order of the form. Each message is written under its own field and leaves when the
 * field changes; the first one comes clear of whatever sticks over the form and takes the focus → false when none is drawn,
 * so the caller says it for the whole form (tellForm).
 */
export function showFieldErrors(form,problems,{go=true}={}){
 clearFieldErrors(form);
 const drawn=problems.filter(([el])=>el?.isConnected&&form.contains(el)&&!wrong.get(el));
 for(const [el,message] of drawn){
  // A field that already has a place for its problem keeps it (the phone of a new order).
  const ids=(el.getAttribute('aria-describedby')||'').split(' ').filter(Boolean),own=ids.map(id=>document.getElementById(id)).find(x=>x?.matches('.form-error,.field-error'));
  const box=own||Object.assign(document.createElement('small'),{className:'field-error',id:'wrong-'+(++wrongs)});
  box.textContent=message;
  if(!own){
   // One box says it after itself; a list of them, at its head.
   const alone=el.matches('[type=checkbox],[type=radio]')&&el.closest('label'),head=alone&&!(el.type==='checkbox'&&el.required)&&el.closest('fieldset')?.querySelector(':scope>legend');
   if(alone)(head||alone).after(box);else (el.closest('.field')||el.parentElement).append(box);
   el.setAttribute('aria-describedby',[...ids,box.id].join(' '));
  }
  el.setAttribute('aria-invalid','true');el.dataset.wrong='';
  const over=()=>{
   wrong.delete(el);el.removeEventListener('input',over);el.removeEventListener('change',over);
   delete el.dataset.wrong;el.removeAttribute('aria-invalid');
   if(own)own.textContent='';else{box.remove();ids.length?el.setAttribute('aria-describedby',ids.join(' ')):el.removeAttribute('aria-describedby');}
  };
  wrong.set(el,over);el.addEventListener('input',over);el.addEventListener('change',over);
 }
 const first=drawn[0]?.[0];if(!first)return false;
 if(!go)return true;
 reveal(first);
 first.focus({preventScroll:true});first.scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});
 return true;
}
/** A problem of the whole form, in its own line: brought clear of the bar with the buttons. */
export function tellForm(box,message=''){if(!box)return;box.textContent=message;if(message)box.scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});}

const LETTERS=n=>counted(n,'حرف');
function refused(el){
 const v=el.validity,time=/^(date|month|week|time|datetime-local)$/.test(el.type);
 if(v.customError)return el.validationMessage;
 if(v.badInput)return time?'المطلوب تاريخ كامل.':'المطلوب رقم.';
 if(v.valueMissing)return el.matches('select')?'المطلوب اختيار من القائمة.':el.type==='file'?'المطلوب ملف.':/^(checkbox|radio)$/.test(el.type)?'هذا الاختيار مطلوب.':'هذا الحقل مطلوب.';
 if(v.typeMismatch)return el.type==='email'?'المطلوب بريد إلكتروني صحيح.':'المطلوب رابط كامل يبدأ بـ https://';
 if(v.rangeUnderflow)return time?'المطلوب وقت أحدث.':`أقل رقم مسموح ${N(el.min)}.`;
 if(v.rangeOverflow)return time?'المطلوب وقت أقدم.':`أعلى رقم مسموح ${N(el.max)}.`;
 if(v.stepMismatch)return Number(el.step||1)===1?'المطلوب رقم بلا كسور.':`المطلوب رقم بخطوات ${N(el.step)}.`;
 if(v.tooShort)return `أقل طول مسموح ${LETTERS(el.minLength)}.`;
 if(v.tooLong)return `أكثر طول مسموح ${LETTERS(el.maxLength)}.`;
 return el.title||'الصيغة غير صحيحة.';
}
/** The check of a form marked novalidate, by the rules its fields carry: says what is wrong under each → true when nothing is. */
export function checkForm(form){
 const fields=[...form.elements].filter(el=>el.willValidate&&!el.validity.valid);
 if(!fields.length)return true;
 if(!showFieldErrors(form,fields.map(el=>[el,refused(el)])))form.reportValidity();
 return false;
}
/**
 * The browser says what it refuses in a bubble of its own, in its own language, one field at a time and often under the bar.
 * Every form that leaves the check to the browser says it here instead; a form marked novalidate has its own words.
 */
export function watchInvalid(){
 document.addEventListener('invalid',e=>{
  const form=e.target.form;if(!form||form.noValidate)return;
  const fields=[...form.elements].filter(el=>el.willValidate&&!el.validity.valid);
  // One that cannot be shown stays the browser's.
  const first=fields.findIndex(reveal);if(first<0)return;
  e.preventDefault();
  if(e.target===fields[0])showFieldErrors(form,fields.slice(first).map(el=>[el,refused(el)]));
 },true);
}

/**
 * A failure is often written in a line the window already has, at the end of its text: under the bar with the buttons, or far
 * below the button that was pressed. Written there, it is brought in view; one that can be read already moves nothing. What
 * is said under a field is showFieldErrors' own, and a page moves for nobody: only an open window does.
 */
export function watchProblems(){
 new MutationObserver(records=>{
  for(const {target:box} of records){
   if(!box.matches?.('.form-error,[role=alert]')||!box.textContent.trim()||box.closest('.field,#toast')||!box.closest('dialog[open]')||!box.getClientRects().length)continue;
   const r=box.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(!at||!box.contains(at)){box.scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});return;}
  }
 }).observe(document.body,{subtree:true,childList:true});
}
/**
 * A double press counts once. The first press may draw the next step under the same finger («اعتماد», then «تأكيد خصم …»), and
 * the second would confirm what nobody has read. The same button pressed again («التالي») is not held back.
 */
export function watchDoublePress(){
 let last=null;
 document.addEventListener('click',e=>{
  if(!e.detail)return;
  const button=e.target.closest?.('button,a,summary,label'),now=performance.now(),was=last,own=b=>b?.dataset.action||b;
  const again=was&&(e.detail>1||e.pointerType!=='mouse'&&now-was.at<350&&Math.hypot(e.clientX-was.x,e.clientY-was.y)<24);
  if(again&&button&&was.button&&own(button)!==own(was.button)){e.preventDefault();e.stopImmediatePropagation();return;}
  last={button,at:now,x:e.clientX,y:e.clientY};
 },true);
}

// ---- leaving with unsaved work --------------------------------------------------------------------------------------
/**
 * add(name, {dirty, discard, scope, about}) registers whoever may hold unsaved work, and returns its remover; `about` says
 * whose work it is («منطقة «المزة»»), when the window behind the question does not. ask() asks the one
 * question when any of them is dirty, and on a yes lets each drop its work → true to go on. `scope:'sheet'` belongs to the
 * record window: ask('sheet'), as it closes, leaves the section behind it alone.
 *
 * A form with data-unsaved needs no more than that: what is typed in it (a search aside) is unsaved while it stands on the
 * page. A save that closes its window or draws it again takes the mark away; one that keeps it calls saved(form). dirty()
 * and ask() also take an element, for what is typed inside it only. The console has one guard, with its own question; a
 * section opened without it (a test of its own) has one that asks nothing.
 *
 * window(dialog, {close, busy, scope}) → leave(): closes a window with a form of its own, after the question when something
 * is typed; Escape does the same. `away` is the window's own way out, when Escape is more than closing.
 */
export function createLeaveGuard(confirm=async()=>true){
 const parts=new Map(),typed=new WeakSet();let asking=null;
 const mark=e=>{const form=e.target.closest?.('form[data-unsaved]');if(form&&e.target.type!=='search')typed.add(form);};
 for(const type of ['input','change'])globalThis.document?.addEventListener?.(type,mark,true);
 const forms=root=>[root,...root?.querySelectorAll?.('form[data-unsaved]')||[]].filter(f=>typed.has(f)).map(f=>({discard:()=>typed.delete(f)}));
 const held=scope=>[...parts.values()].filter(p=>{if(scope&&p.scope!==scope)return false;try{return Boolean(p.dirty());}catch{return false;}});
 const open=scope=>scope&&typeof scope!=='string'?forms(scope):[...held(scope),...scope&&scope!=='page'?[]:forms(globalThis.document)];
 const guard={
  add(name,{dirty,discard,scope='page',about,saving}){const part={dirty,discard,scope,about,saving};parts.set(name,part);return ()=>{if(parts.get(name)===part)parts.delete(name);};},
  dirty:scope=>open(scope).length>0,
  /** A part is being saved: nothing to ask about, and a reload would cut it. */
  saving:()=>[...parts.values()].some(p=>p.saving?.()),
  saved(form){typed.delete(form);},
  /** A form drawn again with the text that was typed in it. */
  typed(form){typed.add(form);},
  ask(scope){
   const work=open(scope),about=[...new Set(work.map(p=>p.about?.()).filter(Boolean))].join('، ');
   if(!work.length)return Promise.resolve(true);
   // Two that ask at the same moment share one question, and each lets go of its own.
   asking??=confirm('مغادرة التعديل؟',`لديك تعديلات لم تُحفظ${about&&' في '+about}. يمكنك إكمالها أو المغادرة دون حفظ.`,'مغادرة دون حفظ','danger',{back:'متابعة التعديل'}).finally(()=>{asking=null;});
   return asking.then(yes=>{if(yes)for(const p of open(scope))p.discard?.();return yes;});
  },
  window(dialog,{close=()=>dialog.close(),busy=()=>false,scope=dialog,away}={}){
   const shut=dialog.close;let own=false;
   dialog.close=value=>{own=dialog.open;shut.call(dialog,value);};
   const leave=away||(async()=>{if(busy()||!await guard.ask(scope))return false;close();return true;});
   dialog.addEventListener('cancel',e=>{
    if(e.target!==dialog)return;e.preventDefault();
    // One that cannot be refused closes the window now: with typed text it comes back (below), and a question would open behind it.
    if(!busy()&&(e.cancelable||!guard.dirty(scope)))void leave();
   });
   // The browser lets a page refuse Escape (or Back on a phone) only once between two presses, then closes the window
   // whatever the page says. With typed text, or while it saves, the window comes back as it was.
   dialog.addEventListener('close',e=>{
    const mine=own;own=false;if(e.target!==dialog||mine||dialog.open||!busy()&&!guard.dirty(scope))return;
    e.stopImmediatePropagation();dialog.showModal();
    // A question that was open over it is answered «no», so it is not left behind the window.
    document.querySelector('#confirm[open]')?.close();
   });
   return leave;
  },
 };
 return guard;
}
