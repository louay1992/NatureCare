// A choice made by typing, for a list too long for a select: the products and the marketer of a new order.
// The list is drawn from the rows in memory at every letter, thirty at most, so its length never slows the form. The focus
// stays in the field: the arrows move over the rows, Enter takes one, Escape closes the list alone (the combobox of WAI-ARIA).
import {escapeHTML as E,number as N,counted} from './console-model.js';
import {icon} from './console-views.js';
import {fold,searchable,searcher} from './console-search.js';

const MOST=30;
// What each row answers to, in its one form: written once for each record the server sent, not at every letter.
const KEYS=new WeakMap();
const keysOf=(item,words)=>{let keys=KEYS.get(item);if(!keys)KEYS.set(item,keys=searchable(...words(item)));return keys;};
/** The rows that answer what was typed: the one whose own name or code it is, then those that begin with it, then the others. */
export function pickRows(items,words,typed){
 const ask=searcher(typed);if(ask.all)return items;
 const q=fold(typed),near=[[],[],[]];
 for(const item of items){const keys=keysOf(item,words);if(ask(keys))near[keys.includes(q)?0:keys.some(k=>k.startsWith(q))?1:2].push(item);}
 return near.flat();
}

// source: {items, words(item), row(item) → HTML, noun, none}
function drawn(kind,source,typed=''){
 const found=pickRows(source.items,source.words,typed),n=found.length;
 return {
  rows:found.slice(0,MOST).map((item,i)=>`<div class="pick-row" role="option" id="pick-${kind}-${i}" data-id="${E(item.id)}" aria-selected="false">${source.row(item)}</div>`).join(''),
  note:!n?(source.items.length?source.none:'القائمة فارغة.'):n>MOST?`يظهر أول ${N(MOST)} من ${N(n)}. كتابة حرف آخر تضيّق القائمة.`:counted(n,source.noun)
 };
}
export function pickerField({kind,label,placeholder,source}){
 const id='pick-'+kind,first=drawn(kind,source);
 return `<div class="pick" data-pick="${kind}"><label class="field"><span>${E(label)}</span><span class="pick-box">${icon('magnifying-glass')}<input id="${id}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" placeholder="${E(placeholder)}"></span></label>`
  +`<div class="pick-pop" hidden><div class="pick-list" id="${id}-list" role="listbox" aria-label="${E(label)}">${first.rows}</div><p class="pick-note" role="status">${E(first.note)}</p></div></div>`;
}

/**
 * One listener for every picker inside `root`, whichever way its form is drawn again. For each kind: source() gives its rows,
 * choose(item) takes one, next() goes on when Enter finds nothing written.
 */
export function watchPickers(root,kinds){
 const at=el=>{const box=el?.closest?.('[data-pick]'),kind=kinds[box?.dataset.pick];return kind?{kind,name:box.dataset.pick,box,input:box.querySelector('input'),pop:box.querySelector('.pick-pop'),list:box.querySelector('.pick-list'),note:box.querySelector('.pick-note')}:null;};
 const active=p=>p.list.querySelector('[aria-selected=true]');
 function mark(p,row){
  active(p)?.setAttribute('aria-selected','false');
  if(row){row.setAttribute('aria-selected','true');p.input.setAttribute('aria-activedescendant',row.id);row.scrollIntoView({block:'nearest'});}
  else p.input.removeAttribute('aria-activedescendant');
 }
 function draw(p){
  const was=active(p)?.dataset.id,typed=p.input.value.trim(),{rows,note}=drawn(p.name,p.kind.source(),typed);
  p.list.innerHTML=rows;p.note.textContent=note;
  // The first answer is ready for Enter; before anything is typed no row is, so that Enter goes on with the form.
  mark(p,typed?(was&&p.list.querySelector(`[data-id="${CSS.escape(was)}"]`))||p.list.firstElementChild:null);
 }
 function show(p){
  draw(p);p.pop.hidden=false;
  // The whole list, then at least its field: a phone's keyboard may have come up since the last letter.
  for(const el of [p.pop,p.input])el.scrollIntoView({block:'nearest',behavior:'instant'});
  p.input.setAttribute('aria-expanded','true');
 }
 function hide(p){if(p.pop.hidden)return;p.pop.hidden=true;p.input.setAttribute('aria-expanded','false');mark(p,null);}
 function take(p,row){
  const item=p.kind.source().items.find(x=>String(x.id)===row?.dataset.id);if(!item)return;
  hide(p);p.input.value='';
  // What was wrong with the field is settled (showFieldErrors listens for it).
  p.input.dispatchEvent(new Event('change'));p.kind.choose(item);
 }
 root.addEventListener('input',e=>{const p=at(e.target);if(!p)return;p.list.scrollTop=0;active(p)?.setAttribute('aria-selected','false');show(p);});
 root.addEventListener('keydown',e=>{
  const p=at(e.target);if(!p||e.target!==p.input||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();const down=e.key==='ArrowDown',shut=p.pop.hidden;if(shut)show(p);
   const now=active(p),step=now&&!shut?(down?now.nextElementSibling:now.previousElementSibling):null;
   mark(p,step||(now&&shut?now:down?p.list.firstElementChild:p.list.lastElementChild));
  }else if(e.key==='Enter'){
   e.preventDefault();const row=!p.pop.hidden&&active(p);
   if(row)take(p,row);else if(p.input.value.trim())show(p);else{hide(p);p.kind.next();}
  }else if(e.key==='Escape'&&!p.pop.hidden){e.preventDefault();e.stopPropagation();hide(p);}
 });
 // A press on the list leaves the focus, and the keyboard of the phone, in the field.
 root.addEventListener('mousedown',e=>{if(e.target.closest?.('.pick-pop'))e.preventDefault();});
 root.addEventListener('click',e=>{const p=at(e.target);if(!p)return;const row=e.target.closest('.pick-row');if(row)take(p,row);else if(e.target===p.input&&p.pop.hidden)show(p);});
 root.addEventListener('focusout',e=>{const p=at(e.target);if(p&&!p.box.contains(e.relatedTarget))hide(p);});
 return {
  /** Something in the rows changed (what is on the shelf): an open list says it, and keeps its place. */
  refresh(name){const p=at(root.querySelector(`[data-pick="${name}"] input`));if(p&&!p.pop.hidden)draw(p);}
 };
}
