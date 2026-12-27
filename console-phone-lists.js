// Lists on a phone: the search and one filters button on a row, every filter in a bottom sheet, and one compact card per
// record with the facts of the decision. A desktop keeps its own tables and toolbars: a section asks onPhone() while it
// draws, and console-app.js draws it again when the width crosses 760 px.
import {escapeHTML as E, number as N} from './console-model.js';
import {icon} from './console-views.js';

export const onPhone=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;

// A button of the row above a list with its sheet. The sheet stays open and in place while the section behind it is drawn
// again: the page on screen says so. `title` names the sheet, `summary` is the button.
export function phoneSheet(name,title,summary,inside,cls=''){
 const at=`details.popover[open][data-popover="${name}"]`,old=globalThis.document?.querySelector(at),top=old?.querySelector('.popover-panel')?.scrollTop;
 if(top)queueMicrotask(()=>{const panel=document.querySelector(at+' .popover-panel');if(panel)panel.scrollTop=top;});
 return `<details class="popover wide pl-sheet" data-popover="${name}"${old?' open data-kept':''}><summary>${summary}</summary>
  <div class="popover-panel ${cls}"><div class="popover-sheet-head"><b>${E(title)}</b><button type="button" class="button text" data-action="popover-close">إغلاق</button></div>${inside}</div></details>`;
}
// The filters of a list. `active` counts the ones that narrow it, `clear` is the button that takes them away, `count` says
// what the list holds now. A form (`form`: its attributes) applies on «عرض النتائج»; other filters apply as they change.
export function phoneFilters(name,fields,{active=0,clear='',count='',form='',submit=''}={}){
 const label=count?'عرض '+E(count):'عرض النتائج';
 const done=form?`<button type="submit" class="button primary popover-done"${submit?` data-action="${submit}"`:''}>${label}</button>`:`<button type="button" class="button primary popover-done" data-action="popover-close">${label}</button>`;
 const inside=`${fields}<div class="popover-foot">${active?clear:''}${done}</div>`;
 return phoneSheet(name,'الفلاتر',`${icon('sliders-horizontal')}<span>الفلاتر${active?' ('+N(active)+')':''}</span>`,form?`<form ${form}>${inside}</form>`:inside,'filters-panel');
}
// The row above a list: the search takes the width that the filters button and the section's own actions leave.
export const phoneTools=(...parts)=>`<div class="pl-tools">${parts.join('')}</div>`;

// One record. The whole card opens it (`action`), or unfolds the rest of it (`more`), or only says it. `title` and `lines`
// are plain text; `tag`, `amount`, `side` and `flags` are HTML of the section.
export function phoneCard({action='',value='',attrs='',label='',title='',tag='',lines=[],amount='',side='',flags='',more='',foot=''}){
 const inside=`<span class="record-card-top"><span class="record-card-title">${E(title)}</span>${tag}</span>
  ${lines.filter(Boolean).map(line=>`<span class="record-card-meta">${line.html??E(line)}</span>`).join('')}
  ${amount||side||flags||more?`<span class="record-card-foot">${amount?`<b class="amount">${amount}</b>`:''}${side?`<small>${side}</small>`:''}${flags}${more?`<span class="pl-card-more">التفاصيل${icon('caret-down')}</span>`:''}</span>`:''}`;
 if(more)return `<details class="record-card pl-card" ${attrs}><summary>${inside}</summary><div class="pl-card-body">${more}</div></details>`;
 if(action)return `<button type="button" class="record-card pl-card" data-action="${E(action)}" data-value="${E(value)}"${label?` aria-label="${E(label)}"`:''} ${attrs}>${inside}</button>`;
 return `<article class="record-card pl-card" ${attrs}>${inside}${foot?`<span class="pl-card-actions">${foot}</span>`:''}</article>`;
}
export const phoneCards=(cards,label='')=>`<div class="record-cards pl-cards"${label?` role="group" aria-label="${E(label)}"`:''}>${cards.join('')}</div>`;

// Filters in a form close with their answer: the sheet goes down before the section draws the results.
export function watchPhoneSheets(){
 document.addEventListener('submit',e=>{const d=e.target.closest?.('details.pl-sheet[open]');if(!d)return;d.open=false;d.querySelector('summary').focus({preventScroll:true});},true);
}
