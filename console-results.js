// What a refresh, a search or a filter brought is said once to a screen reader, when it has come: «12 طلبًا».
//  · resultOf(n, noun): each list writes on itself what it holds, in the words of the counting rule;
//  · watchResults(): one watcher waits until typing has stopped and the list has been read, then says it politely. A refresh
//    and a search are always answered; another filter, tab or page only when the number changed.
//    A failed read says itself (role=alert), and no number follows it.
import {escapeHTML as E,counted} from './console-model.js';

export const resultOf=(n,noun)=>n==null||!Number.isFinite(Number(n))?'':` data-result="${E(counted(n,noun))}"`;

/** The same for a list whose box stays while its rows change: a mark among them, seen by nobody. */
export const resultMark=(n,noun)=>n?`<span class="sr-only"${resultOf(n,noun)}></span>`:'';

const QUIET=700,LOOK=250,GIVE_UP=20000;
const BUSY='[aria-busy=true],.is-loading,.is-refreshing,[role=status]';
const seen=n=>n.getClientRects().length>0;
/** Is something in `scope` still being read? A word of waiting counts, whatever draws it. */
const waits=scope=>[...scope.querySelectorAll(BUSY)].some(n=>seen(n)&&(n.getAttribute('role')!=='status'||n.getAttribute('aria-busy')==='true'||/^جارٍ/.test(n.textContent.trim())));
/** What `scope` shows now: the first list that says what it holds, or the title of an empty one. '' when neither does. */
export function resultText(scope){
 const list=[...scope.querySelectorAll('[data-result]')].find(n=>n.dataset.result&&seen(n));
 return list?.dataset.result||[...scope.querySelectorAll(':is(.empty,.club-empty) :is(h2,h3)')].find(seen)?.textContent.trim()||'';
}
const faults=scope=>[...scope.querySelectorAll('[role=alert]')].filter(seen).map(n=>n.textContent.trim()).filter(Boolean);
// The region stands beside the list before its words come, or a reader does not hear them. Over an open window only what is
// inside it is read, so the quick search has one of its own.
function region(host){
 let p=host.querySelector(':scope>[data-result-said]');
 if(!p){p=document.createElement('p');p.className='sr-only';p.dataset.resultSaid='';p.setAttribute('role','status');p.setAttribute('aria-live','polite');host.append(p);}
 return p;
}
export function watchResults(){
 let asked=null,timer=0;
 function ask(always,scope,host){
  const said=region(host);
  if(asked?.scope!==scope)asked={before:resultText(scope),faults:faults(scope),always:false};
  Object.assign(asked,{scope,said,at:performance.now(),always:asked.always||always,calm:0});
  if(always)said.textContent='';
  if(!timer)timer=setInterval(look,LOOK);
 }
 const stop=()=>{clearInterval(timer);timer=0;asked=null;};
 function look(){
  const {scope,said,at,always,before}=asked,past=performance.now()-at;
  if(!scope.isConnected||past>GIVE_UP)return stop();
  if(past<QUIET||waits(scope)||document.querySelector('.topbar [data-action=refresh][aria-busy=true]')){asked.calm=0;return;}
  if(!asked.calm++)return;
  // A failure that was there before is of another part of the page, or was already told.
  const text=resultText(scope),failed=faults(scope).some(f=>!asked.faults.includes(f));
  if(text&&!failed&&(always||text!==before))said.textContent=text;
  stop();
 }
 const page=()=>document.getElementById('page');
 function heard(e){
  const t=e.target;if(!t.closest)return;
  const command=t.closest('#command');
  if(command){if(e.type==='input')ask(true,command,command);return;}
  if(!t.closest('#page,.topbar'))return;
  const scope=page();if(!scope)return;
  if(e.type==='input'){if(t.matches('input[type=search]'))ask(true,scope,document.body);return;}
  if(e.type==='submit'){if(t.querySelector('input[type=search]'))ask(true,scope,document.body);return;}
  if(e.type==='change'){if(!t.matches('input[type=search],[data-pick],[data-select-product],[data-select-family],[data-select-all]'))ask(false,scope,document.body);return;}
  const button=t.closest('[data-action],[data-ex],[data-ap-act]');if(!button)return;
  const refresh=/(^|-)(refresh|reload)$/.test(button.dataset.action||'');
  if(refresh||t.closest('#page'))ask(refresh,scope,document.body);
 }
 for(const type of ['input','change','click','submit'])document.addEventListener(type,heard,true);
 addEventListener('hashchange',()=>{if(asked)stop();});
}
