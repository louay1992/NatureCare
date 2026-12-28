// Lists on a phone: the search and one filters button on a row, every filter in a bottom sheet, and one compact card per
// record with the facts of the decision. A desktop keeps its own tables and toolbars: a section asks onPhone() while it
// draws, and console-app.js draws it again when the width crosses 760 px.
import {escapeHTML as E, number as N} from './console-model.js';
import {icon,button,panelHead} from './console-views.js';

export const onPhone=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;

// A button of the row above a list with its sheet. The sheet stays open and in place while the section behind it is drawn
// again: the page on screen says so. `title` names the sheet, `summary` is the button.
export function phoneSheet(name,title,summary,inside,cls=''){
 const at=`details.popover[open][data-popover="${name}"]`,old=globalThis.document?.querySelector(at),top=old?.querySelector('.popover-panel')?.scrollTop;
 if(top)queueMicrotask(()=>{const panel=document.querySelector(at+' .popover-panel');if(panel)panel.scrollTop=top;});
 return `<details class="popover wide pl-sheet" data-popover="${name}"${old?' open data-kept':''}><summary>${summary}</summary>
  <div class="popover-panel ${cls}"><div class="popover-sheet-head"><b>${E(title)}</b><button type="button" class="button text" data-action="popover-close">إغلاق</button></div>${inside}</div></details>`;
}
// A menu that stays open while its bar is drawn again was seen to come already: it stands in its place and does not rise again.
export const openAgain=name=>globalThis.document?.querySelector(`details.popover[open][data-popover="${name}"]`)?'open data-kept':'open';
// The filters of a list. `active` counts the ones that narrow it, `clear` is the button that takes them away, `count` says
// what the list holds now. A form (`form`: its attributes) applies on «عرض النتائج»; other filters apply as they change.
export function phoneFilters(name,fields,{active=0,clear='',count='',form='',submit=''}={}){
 const label=count?'عرض '+E(count):'عرض النتائج';
 const done=form?`<button type="submit" class="button primary popover-done"${submit?` data-action="${submit}"`:''}>${label}</button>`:`<button type="button" class="button primary popover-done" data-action="popover-close">${label}</button>`;
 const inside=`${fields}<div class="popover-foot">${active?clear:''}${done}</div>`;
 return phoneSheet(name,'الفلاتر',`${icon('sliders-horizontal')}<span>فلاتر${active?' ('+N(active)+')':''}</span>`,form?`<form ${form}>${inside}</form>`:inside,'filters-panel');
}
// The button of that sheet, in the words of a toolbar: «مسح البحث والفلاتر» belongs to an empty list (clearButton).
export const clearFilters=(action,value='')=>button('مسح الفلاتر',action,value,'text','x');
// The search of that row: two words fit the narrowest phone, and a reader hears everything it looks in.
export const phoneSearch=(attrs,value,label,hint='اسم أو رقم')=>`<label class="page-search">${icon('magnifying-glass')}<input type="search" ${attrs} value="${E(value??'')}" placeholder="${E(hint)}" aria-label="${E(label)}" autocomplete="off"></label>`;
// The row above a list: the search takes the width that the filters button and the section's own actions leave.
export const phoneTools=(...parts)=>`<div class="pl-tools">${parts.join('')}</div>`;

// One record. The whole card opens it (`action`), or unfolds the rest of it (`more`), or only says it; `foot` holds the
// buttons it keeps beside that (`true` when they stand in `flags`, on the last line). `title` and `lines` are plain text, and a line may be {html} or {short}, which stays on
// one line; `tag`, `amount`, `side` and `flags` are HTML of the section. A section that answers its own clicks gives the
// card's attributes in `open` in place of `action`.
export function phoneCard({open='',cls='',action='',value='',attrs='',label='',title='',tag='',lines=[],amount='',side='',flags='',more='',foot=''}){
 const inside=`<span class="record-card-top"><span class="record-card-title">${E(title)}</span>${tag}</span>
  ${lines.filter(Boolean).map(line=>`<span class="record-card-meta${line.short?' is-short':''}">${line.html??E(line.short??line)}</span>`).join('')}
  ${amount||side||flags||more?`<span class="record-card-foot">${amount?`<b class="amount">${amount}</b>`:''}${side?`<small>${side}</small>`:''}${flags}${more?`<span class="pl-card-more">التفاصيل${icon('caret-down')}</span>`:''}</span>`:''}`;
 if(open)return `<button type="button" class="record-card pl-card ${cls}" ${open}>${inside}</button>`;
 if(more)return `<details class="record-card pl-card ${cls}" ${attrs}><summary>${inside}</summary><div class="pl-card-body">${more}</div></details>`;
 const actions=foot&&foot!==true?`<span class="pl-card-actions">${foot}</span>`:'';
 if(action&&foot)return `<article class="record-card pl-card pl-card-open ${cls}" ${attrs}><button type="button" class="pl-card-hit" data-action="${E(action)}" data-value="${E(value)}" aria-label="${E(label||title)}"></button>${inside}${actions}</article>`;
 if(action)return `<button type="button" class="record-card pl-card ${cls}" data-action="${E(action)}" data-value="${E(value)}"${label?` aria-label="${E(label)}"`:''} ${attrs}>${inside}</button>`;
 return `<article class="record-card pl-card ${cls}" ${attrs}>${inside}${actions}</article>`;
}
// A caution that stands above a list: one line that unfolds.
export const foldNote=text=>`<details class="page-about pl-note"><summary><span>${E(text)}</span>${icon('caret-down')}</summary></details>`;
// The figures above a list, as one row that slides: [label, value, detail].
export const phoneStrip=items=>`<section class="pl-strip">${items.map(([label,value,detail=''])=>`<article class="panel"><small>${E(label)}</small><strong>${E(value)}</strong>${detail?`<small>${E(detail)}</small>`:''}</article>`).join('')}</section>`;
// The head of a list whose section already carries its name: on a phone a reader hears it, and the space goes to records.
// On a desk it stays inside the card; the head of a page's only list rises to the page's heading there (listHead in
// console-views.js).
export const quietHead=(title,caption='',action='')=>onPhone()?`<h2 class="sr-only">${E(title)}</h2>${action?`<div class="pl-tools">${action}</div>`:''}`:panelHead(title,caption,action);
// The head of a second list on the page: its title stays, and its explanation is one line that unfolds.
export const foldHead=(title,caption='',action='')=>onPhone()&&caption?`<div class="panel-head pl-head"><div><h2>${E(title)}</h2><details class="page-about"><summary><span>${E(caption)}</span>${icon('caret-down')}</summary></details></div>${action}</div>`:panelHead(title,caption,action);
// A panel that matters now and then: on a phone its name and its state are one line above the list, and it opens in place.
// What was opened or closed stays so while the section is drawn again.
export const foldPanel=(name,title,state,inside,open=false)=>{const was=globalThis.document?.querySelector(`details[data-fold="${name}"]`);
 return `<details class="pl-fold" data-fold="${name}"${(was?was.open:open)?' open':''}><summary><h2>${E(title)}</h2>${state}${icon('caret-down')}</summary>${inside}</details>`;};
// Facts that unfold in a card: [label, HTML] pairs, without the empty ones.
export const cardFacts=pairs=>`<dl class="pl-facts">${pairs.filter(([,html])=>html!==''&&html!=null).map(([label,html])=>`<div><dt>${E(label)}</dt><dd>${html}</dd></div>`).join('')}</dl>`;
// picks: the boxes of the list (console-list-work.js); while they are shown each card stands in a line of its own, tickLine().
export const phoneCards=(cards,label='',picks=null)=>`<div class="record-cards pl-cards"${label?` role="${picks?.ready&&picks.choosing?'list':'group'}" aria-label="${E(label)}"`:''}>${cards.join('')}</div>`;

// Filters in a form close with their answer: the sheet goes down before the section draws the results.
export function watchPhoneSheets(){
 document.addEventListener('submit',e=>{const d=e.target.closest?.('details.pl-sheet[open]')||e.target.querySelector?.('details.pl-sheet[open]');if(!d)return;d.open=false;d.querySelector('summary').focus({preventScroll:true});},true);
}
