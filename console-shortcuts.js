// The console's keyboard: which shortcut a key press asks for, the list of them («?»), and what each one does. Moving with
// the arrows, J and K, and Ctrl K with Escape in a window, are in console-app.js, where they were.
import {escapeHTML as E} from './console-model.js';
import {button} from './console-views.js';
import {pressed} from './console-shell.js';

const LETTERS=['j','k','x','a','z'];
/**
 * The letter of a shortcut, «/» or «?», or null. A letter counts by its place too, so the Arabic layout works as it is; one
 * with Ctrl, Alt or Cmd belongs to the browser. `letters`: those of the list's own actions beside the usual ones.
 */
export function shortcut(e,letters=[]){
 if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return null;
 if(e.key==='?'||e.key==='؟')return '?';
 if(e.key==='/')return '/';
 // «/» of an Arabic layout writes «ظ».
 if(e.code==='Slash'&&!/^[ -~]$/.test(e.key||''))return e.shiftKey?'?':'/';
 return [...LETTERS,...letters].find(letter=>pressed(e,letter))||null;
}
/** What works on this screen, for this account. list: the noun of its records; picks: whether they are ticked; actions of the list. */
export function shortcutRows({list='',picks=false,actions=[],search=false}){
 const the='ال'+list,rows=[];
 if(list)rows.push({keys:['J','K'],or:['↓','↑'],text:the+(/ة$/.test(list)?' التالية والسابقة':' التالي والسابق')},{keys:['Enter'],text:'فتح '+the});
 if(list&&picks)rows.push({keys:['X'],text:'تحديد '+the},...actions.filter(a=>a.key).map(a=>({keys:[a.key],text:a.label})));
 rows.push({keys:['Z'],text:'تراجع عن آخر إجراء'});
 if(search)rows.push({keys:['/'],text:'بحث في القائمة'});
 rows.push({keys:['Ctrl K'],text:'بحث وأوامر من أي مكان'},{keys:['?'],text:'هذه القائمة'},{keys:['Esc'],text:'إغلاق خطوة واحدة'});
 return rows;
}
const keys=list=>list.map(k=>`<kbd dir="ltr">${E(k)}</kbd>`).join(' ');
export const shortcutsHTML=rows=>`<header><h2 id="nc-keys-title">اختصارات لوحة المفاتيح</h2>${button('إغلاق','keys-close','','icon-button','x')}</header><dl>${rows.map(r=>`<div><dt>${keys(r.keys)}${r.or?` <span>أو</span> ${keys(r.or)}`:''}</dt><dd>${E(r.text)}</dd></div>`).join('')}</dl><p>تعمل الحروف بمكانها نفسه حين تكون لوحة المفاتيح عربية.</p>`;
export function openShortcuts(rows){
 if(document.querySelector('.nc-keys'))return;
 const dialog=document.createElement('dialog');dialog.className='nc-keys';dialog.setAttribute('aria-labelledby','nc-keys-title');dialog.innerHTML=shortcutsHTML(rows);
 // «?» again, Escape, a press beside it and its button close it; the focus goes back by itself.
 dialog.addEventListener('keydown',e=>{if(shortcut(e)==='?'){e.preventDefault();dialog.close();}e.stopPropagation();});
 dialog.addEventListener('click',e=>{if(e.target===dialog||e.target.closest('[data-action="keys-close"]'))dialog.close();});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);dialog.showModal();
}

/** The keys go to a field: a box to tick is none. */
export const typing=el=>!!el?.matches?.('input:not([type=checkbox],[type=radio],[type=button],[type=submit]),select,textarea,[contenteditable="true"]');
const OPEN='dialog:modal,details.popover[open],.workspace.menu-open';
/**
 * host: ready() (somebody is signed in), editing() (the open record is a form being filled), here() → the list for shortcutRows,
 * current(), toggle(record), run(action), open(record), first(), which stands on the first record, and close(), which closes one level of the list.
 */
export function wireShortcuts(host){
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||!host.ready()||typing(e.target)||document.querySelector(OPEN)||e.target.closest?.('[role=menu],[role=listbox]'))return;
  if(e.key==='Escape'){if(host.close())e.preventDefault();return;}
  const at=host.here(),loose=e.target===document.body||e.target===document.getElementById('main');
  // The row that is marked opens even when the page took the focus.
  if(e.key==='Enter'&&loose&&at.list&&!e.altKey&&!e.ctrlKey&&!e.metaKey){const now=host.current();if(now){e.preventDefault();host.open(now);}return;}
  const key=shortcut(e,at.actions.map(a=>a.key?.toLowerCase()).filter(Boolean));if(!key||key==='j'||key==='k')return;
  if(key==='?'){e.preventDefault();openShortcuts(shortcutRows(at));return;}
  if(key==='/'){const field=searchField();if(field){e.preventDefault();field.focus();field.select?.();}return;}
  if(key==='z'){const undo=document.querySelector('.nc-message[data-state=shown] .nc-message-action[aria-keyshortcuts="Z"]');if(undo){e.preventDefault();undo.click();}else host.nothing();return;}
  if(!at.picks||host.editing())return;
  e.preventDefault();
  if(key==='x'){const now=host.current();if(now)host.toggle(now);else host.first();return;}
  host.run(at.actions.find(a=>a.key?.toLowerCase()===key));
 });
}
/** The search of the list on screen. */
export const searchField=()=>[...document.querySelectorAll('#page :is(.page-search input,input[type=search])')].find(el=>el.getClientRects().length&&!el.closest('details:not([open])>:not(summary)'))||null;
