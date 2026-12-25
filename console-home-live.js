// The home page while it changes by itself (docs/console-realtime.ar.md): the parts whose numbers moved are brought up to
// date where they stand. The page is drawn from its state, so the same drawing before and after a change says what to
// touch. In «يحتاج تدخلك» no row moves: one that no longer waits stays in its place and says so, a new one comes last, and
// the order by urgency returns with the next draw of the page.
import {homePage,todaySlot} from './console-home.js';
import {patch,tint} from './console-live-view.js';
import {paintTrends,trendsPanel} from './console-charts.js';

const parse=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content;};
const copy=node=>document.importNode(node,true);
// What the page shows from its state, wherever the staff member's layout put it (console-daily-home.js).
const NUMBERS=['.today-kpi[data-today="created"]','.today-kpi[data-today="delivered"]','.today-kpi[data-today="open"]','.today-kpi[data-today="collected"]','.journey-panel','.work-daily'];
const PARTS=['.today-panel>.panel-head p',...NUMBERS,'.nc-open-orders','.nc-home-line','.split-panel','[data-trends-slot]'];
// Where one that was not there yet goes.
const PLACE={
 '.nc-open-orders':(root,node)=>root.querySelector('[data-work-graphs]')?.after(node),
 '.nc-home-line':(root,node)=>root.querySelector('[data-work-graphs]')?.prepend(node),
 '.split-panel':(root,node)=>root.querySelector('[data-work-graphs]')?.append(node)};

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
const unlit=node=>{const clone=node.cloneNode(true);clone.classList.remove('live-changed');return clone;};
const emptied=node=>{const clone=unlit(node);clone.querySelector(KEEP)?.replaceChildren();return clone;};
// A row that no longer waits: read as before, on a quiet ground, with its words in place of its buttons, so nothing that
// was about to be pressed is pressed on another record.
function over(node,text){
 if(node.classList.contains('live-gone'))return;
 const sub=[...node.querySelectorAll(KEEP+'>*')],held=node.contains(document.activeElement);
 node.style.minHeight=node.offsetHeight+'px';node.classList.add('live-gone');node.classList.remove('is-link','live-changed');
 if(sub.length){sub.forEach(row=>over(row,SUB_OVER));node.querySelector('.inventory-pager')?.remove();if(held)document.getElementById('attention-title')?.focus({preventScroll:true});return;}
 const buttons=[...node.querySelectorAll('button')],note=document.createElement('span');
 note.className='live-over';note.tabIndex=-1;note.textContent=text;
 const at=buttons[0];
 if(at){note.style.minHeight=at.offsetHeight+'px';at.before(note);for(const button of buttons)button.remove();}else node.append(note);
 if(held)note.focus({preventScroll:true});
}
const ROW_OVER='لم يعد يحتاج تدخلًا',SUB_OVER='لم يعد معلّقًا';
// Rows matched by their key. new rows are answered, in the order they were drawn.
function rows(live,now,{key,text,update,add}){
 const there=new Map(live.map(row=>[row.dataset[key],row])),wanted=new Set(now.map(row=>row.dataset[key])),fresh=[];
 for(const row of now){
  const old=there.get(row.dataset[key]);
  if(!old){const node=copy(row);add(node,row);fresh.push(node);}
  else if(old.classList.contains('live-gone')){const node=copy(row);old.replaceWith(node);fresh.push(node);}
  else update(old,row);
 }
 for(const row of live)if(!wanted.has(row.dataset[key]))over(row,text);
 return fresh;
}
const heading=row=>row.querySelector('h3')?.textContent;
function subRows(live,now){
 const list=live.querySelector(KEEP),next=now.querySelector(KEEP);
 if(!list||!next)return;
 tint(rows([...list.children],[...next.children],{key:'subRow',text:SUB_OVER,add:node=>list.append(node),
  update:(old,row)=>patch(old,unlit(old),row)}));
}
function attention(root,after){
 const list=root.querySelector('[data-attention-list]'),next=after.querySelector('[data-attention-list]');
 if(!list||list.dataset.loaded!=='true')return [];
 const all=scope=>[...scope.querySelectorAll('.attention-group>.attention-row')],end=list.querySelector('.attention-empty');
 return rows(all(list),all(next),{key:'attentionKey',text:ROW_OVER,
  update(old,row){
   const said=heading(old);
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
 const fresh=attention(root,after);
 tint(fresh);
 return fresh.length?(fresh.length>1?fresh.length+' بنود جديدة تحتاج تدخلك':'بند جديد يحتاج تدخلك: '+heading(fresh[0])):'';
}
