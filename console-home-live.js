// The home page while it changes by itself (docs/console-realtime.ar.md): the parts whose numbers moved are brought up to
// date where they stand. The page is drawn from its state, so the same drawing before and after a change says what to
// touch. In «يحتاج تدخلك» no row moves: one that no longer waits stays in its place and says so, a new one comes last, and
// the order by urgency returns with the next draw of the page.
import {homePage,todaySlot,foldAttention} from './console-home.js';
import {icon} from './console-views.js';
import {needLabel} from './console-live.js';
import {patch,tint} from './console-live-view.js';
import {paintTrends,trendsPanel} from './console-charts.js';

const parse=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content;};
const copy=node=>document.importNode(node,true);
// What the page shows from its state, wherever the staff member's layout put it (console-daily-home.js).
const NUMBERS=['.today-kpi[data-today="created"]','.today-kpi[data-today="delivered"]','.today-kpi[data-today="open"]','.today-kpi[data-today="collected"]','.journey-panel','.work-daily'];
const PARTS=['.today-panel>.panel-head p',...NUMBERS,'.nc-open-orders','.nc-home-line','.split-panel','[data-trends-slot]'];
// Where one that was not there yet goes.
const PLACE={
 '.nc-open-orders':(root,node)=>root.querySelector('.home-main>.journey-panel')?.before(node),
 '.nc-home-line':(root,node)=>root.querySelector('[data-work-graphs]')?.prepend(node),
 '.split-panel':(root,node)=>root.querySelector('[data-work-split]')?.append(node)};

function part(root,before,after,selector){
 const live=root.querySelector(selector),was=before.querySelector(selector),now=after.querySelector(selector);
 if(!now){if(was)live?.remove();return;}
 if(!live){PLACE[selector]?.(root,copy(now));return;}
 if(!was||was.isEqualNode(now))return;
 patch(live,was,now);
 // The numbers that moved, not the whole panel they stand in.
 if(selector.startsWith('.today-kpi'))tint([live]);
 if(selector==='.journey-panel'){
  const old=was.querySelectorAll('.journey-step>b'),steps=live.querySelectorAll('.journey-step');
  tint([...now.querySelectorAll('.journey-step>b')].flatMap((n,i)=>n.textContent===old[i]?.textContent?[]:[steps[i]]));
 }
 if(selector==='.nc-open-orders'){
  const old=new Map([...was.querySelectorAll('[data-home-order]')].map(row=>[row.dataset.homeOrder,row]));
  tint([...now.querySelectorAll('[data-home-order]')].filter(row=>old.has(row.dataset.homeOrder)&&!old.get(row.dataset.homeOrder).isEqualNode(row))
   .flatMap(row=>[...live.querySelectorAll(`[data-home-order="${CSS.escape(row.dataset.homeOrder)}"]`)]));
 }
 // The reading of a day under the finger is spoken from the day itself.
 if(selector==='.nc-home-line')for(const plot of live.querySelectorAll('[data-overview-days]')){
  const input=plot.querySelector('input'),day=plot.querySelectorAll('.nc-line-day')[Number(input?.value)];
  if(day)input.setAttribute('aria-valuetext',day.dataset.dayLabel);
 }
}

/* ---------- «يحتاج تدخلك» ---------- */
const KEEP='.attention-subrows';
// Its height, to the part of a pixel: a rounded one moves what is under it.
const hold=node=>{if(node)node.style.minHeight=node.getBoundingClientRect().height+'px';};
// As it was drawn: without the tint and the height that are put on it here.
const unlit=node=>{const clone=node.cloneNode(true);clone.classList.remove('live-changed');clone.removeAttribute('data-rest');for(const n of [clone,...clone.querySelectorAll('.attention-copy')])n.removeAttribute('style');return clone;};
// What is being read, in the middle of the screen, stays where it is while a list above it grows: a row of it, or the
// chart and the orders under it.
function still(work){
 const at=document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('[data-sub-row],[data-attention-key],.home-workspace .panel'),top=at?.getBoundingClientRect().top,answer=work();
 const moved=at?.isConnected?at.getBoundingClientRect().top-top:0;
 if(Math.abs(moved)>=1)scrollBy({top:moved,behavior:'instant'});
 return answer;
}
const emptied=node=>{const clone=unlit(node);clone.querySelector(KEEP)?.replaceChildren();return clone;};
// A row that no longer waits: read as before, on a quiet ground, and it says so. Its buttons leave their place empty and as
// large, so no other row moves and nothing that was about to be pressed is pressed on another record. The words stand on
// the row's last line, or where the button stood in a row of a list inside it.
function over(node,text,sub=false){
 if(node.classList.contains('live-gone'))return;
 const list=[...node.querySelectorAll(KEEP+'>*')],held=node.contains(document.activeElement);
 hold(node);node.goneAt=Date.now();node.classList.add('live-gone');node.classList.remove('is-link','live-changed');
 if(list.length){list.forEach(row=>over(row,subOver(node),true));node.querySelector('.inventory-pager')?.style.setProperty('visibility','hidden');if(held)document.getElementById('attention-title')?.focus({preventScroll:true});return;}
 const buttons=[...node.querySelectorAll('button')],note=document.createElement('span'),line=node.querySelector('.attention-copy>small,.attention-copy>p:last-child');
 note.className='live-over';note.tabIndex=-1;note.append(text);
 const wide=sub&&buttons.reduce((a,b)=>b.offsetWidth>(a?.offsetWidth||0)?b:a,null);
 for(const button of buttons){button.disabled=true;button.style.visibility='hidden';}
 if(wide){
  // The words over the button's own label, which keeps its size at any width of the page.
  const box=document.createElement('span'),label=document.createElement('span');
  box.className=wide.className+' live-over-box';label.setAttribute('aria-hidden','true');label.append(...wide.childNodes);box.append(label,note);wide.replaceWith(box);
 }else{
  note.insertAdjacentHTML('afterbegin',icon('check-circle'));
  if(line)line.replaceChildren(note);else node.append(note);
 }
 if(held)note.focus({preventScroll:true});
}
const ROW_OVER='لم يعد يحتاج تدخلًا',subOver=row=>row.dataset.attentionKey==='pending-invoices'?'لم تعد معلّقة':'لم يعد معلّقًا';
// Rows matched by their key. New rows are answered, in the order they were drawn; add says no to one that has no place yet.
function rows(live,now,{key,gone,update,add}){
 const there=new Map(live.map(row=>[row.dataset[key],row])),wanted=new Set(now.map(row=>row.dataset[key])),fresh=[];
 for(const row of now){
  const old=there.get(row.dataset[key]);
  if(!old){const node=copy(row);if(add(node,row)!==false)fresh.push(node);}
  else if(old.classList.contains('live-gone')){const node=copy(row);old.replaceWith(node);fresh.push(node);}
  else update(old,row);
 }
 for(const row of live)if(!wanted.has(row.dataset[key]))gone(row);
 return fresh;
}
const heading=row=>row.querySelector('h3')?.textContent;
const GONE_MS=10000;
function subRows(live,now){
 const list=live.querySelector(KEEP),next=now.querySelector(KEEP);
 if(!list||!next)return;
 // One page of a longer list: the row that takes the place of one that left waits for a change some time later, so the
 // button under the finger never becomes another record's. Only a list that grew gets a row more.
 const free=[...list.children].filter(row=>row.classList.contains('live-gone')&&Date.now()-row.goneAt>GONE_MS&&![...next.children].some(n=>n.dataset.subRow===row.dataset.subRow));
 let room=next.children.length-list.children.length;
 tint(rows([...list.children],[...next.children],{key:'subRow',gone:row=>over(row,subOver(live),true),
  add(node){if(room-->0)list.append(node);else if(free.length)free.shift().replaceWith(node);else return false;},
  update:(old,row)=>patch(old,unlit(old),row)}));
}
function attention(root,after){
 const list=root.querySelector('[data-attention-list]'),next=after.querySelector('[data-attention-list]');
 if(!list||list.dataset.loaded!=='true')return [];
 const all=scope=>[...scope.querySelectorAll('.attention-group>.attention-row')],end=list.querySelector('.attention-empty');
 // The places kept for the work outside the orders list, or the word that it could not be read: the rows take them over.
 const slot=list.querySelector('[data-waiting-slot]'),besides=[...next.querySelectorAll('[data-waiting-slot]>:not(.attention-row)')],now=slot?[...slot.children].filter(n=>!n.matches('.attention-row')):[];
 if(slot&&(now.length!==besides.length||now.some((n,i)=>!n.isEqualNode(besides[i])))){
  const at=document.activeElement,held=now.some(n=>n.contains(at)||(!at||at===document.body)&&n.querySelector('[aria-busy=true]'));now.forEach(n=>n.remove());slot.append(...besides.map(copy));
  if(held)(slot.querySelector('.waiting-fault button')||document.getElementById('attention-title'))?.focus({preventScroll:true});
 }
 return rows(all(list),all(next),{key:'attentionKey',gone:row=>over(row,ROW_OVER),
  update(old,row){
   const said=heading(old);
   // It may grow, never shrink: what is under it would come up under the finger. Its words hold the height, at their top,
   // so they do not move in it either.
   hold(old.querySelector('.attention-copy'));
   patch(old,emptied(old),emptied(row));subRows(old,row);
   // A row that holds others is large: only its own words are lit.
   if(heading(old)!==said)tint([old.querySelector(KEEP)?old.querySelector('h3'):old]);
  },
  // A source with its own slot keeps its rows in it; an empty slot goes last with them, so nothing above moves.
  add(node,row){
   const own=[...row.parentElement.attributes].find(a=>/^data-.*-slot$/.test(a.name))?.name,slot=own&&list.querySelector(`[${own}]`);
   if(slot){if(!slot.querySelector('.attention-row'))list.insertBefore(slot,end);slot.append(node);return;}
   const group=document.createElement('div');group.className='attention-group';group.dataset.order=row.parentElement.dataset.order;
   group.append(node);list.insertBefore(group,end);
  }});
}

/** The home page after `put` changed its state; its counts are the caller's (homeChanged in console-app.js). Answers with
    what to say of a new row that waits for the administration. */
export function paintHomeLive(state,put){
 const root=document.querySelector('.home-workspace');
 if(!root||!state.loaded){put();return '';}
 const before=parse(homePage(state)),series=state.trends.result?.series;
 put();
 const after=parse(homePage(state));
 for(const selector of PARTS)part(root,before,after,selector);
 const slot=root.querySelector('[data-trends-slot]'),today=root.querySelector('[data-today-slot]');
 if(slot&&state.trends.result?.series!==series){
  for(const plot of slot.querySelectorAll('[data-chart-plot]'))delete plot.dataset.width;
  paintTrends(slot,state.trends);
 }
 // What each slot was last drawn from (paintTrendsSlot in console-app.js).
 if(slot)slot.dataset.drawn=trendsPanel(state.trends);
 if(today)today.dataset.drawn=todaySlot(state);
 const fresh=still(()=>{const rows=attention(root,after);foldAttention(root.querySelector('[data-attention-list]'));return rows;});
 tint(fresh);
 // Their count lights up too: it stands beside the title, where the row itself may be out of sight.
 if(fresh.length)tint([...root.querySelectorAll('[data-attention-count]')]);
 return fresh.length?needLabel(fresh.length,heading(fresh[0])):'';
}
