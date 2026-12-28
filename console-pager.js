// The console's shared pager for long server-side lists (orders and inventory; docs/console-pagination.ar.md).
// Numbered pages in softly rounded pills with «السابق» and «التالي», the results range («26–50 من 128 طلبًا»), a page-size
// choice, and a shorter window of numbers on narrow screens. The window keeps one length wherever the current page is,
// so a number never slides away from under the pointer. The markup reads the confirmed page (the one whose rows are on
// screen); a requested page that is still loading is only marked busy, and a page that failed offers its own retry.
// Stateless HTML: console-app keeps the offsets, fetches the pages and moves the current pill (settlePagers below).
import {escapeHTML as E,number as N,counted} from './console-model.js';
import {icon} from './console-views.js';
import {resultOf} from './console-results.js';

export const PAGE_SIZES=[25,50,100];
export const pageCount=(total,size)=>Math.max(1,Math.ceil(Math.max(0,Number(total)||0)/size));
export const pageOf=(offset,size)=>Math.floor(Math.max(0,Number(offset)||0)/size)+1;
// The first row of the last page: where a list lands when its results shrink below the page it showed.
export const lastOffset=(total,size)=>(pageCount(total,size)-1)*size;

// Page numbers around the current one, with 'gap' for an ellipsis. `siblings` numbers stay on each side of the current
// page (1 on a wide screen, 0 on a phone); the first and the last page are always there.
export function pageWindow(page,pages,siblings=1){
 const slots=siblings*2+5,range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
 if(pages<=slots)return range(1,pages);
 if(page<=siblings+3)return [...range(1,siblings*2+3),'gap',pages];
 if(page>=pages-siblings-2)return [1,'gap',...range(pages-siblings*2-2,pages)];
 return [1,'gap',...range(page-siblings,page+siblings),'gap',pages];
}

// The offset a pager button asks for: «prev», «next» or a page number. Null when it would leave the results or
// fetch the page already on screen.
export function pageTarget(value,offset,size,total){
 const pages=pageCount(total,size),current=pageOf(offset,size);
 const page=value==='next'?current+1:value==='prev'?current-1:/^\d+$/.test(String(value))?Number(value):NaN;
 if(!Number.isInteger(page)||page<1||page>pages||page===current)return null;
 return (page-1)*size;
}

// reload: the action that refetches the page on screen, for a failure that was not a page change (a filter, a refresh).
export function pager({total,offset,size,action,noun='',extra='',pending=null,error='',failed=null,reload=action,sizes=null,compact=false,label='الصفحات'}){
 total=Math.max(0,Number(total)||0);
 const pages=pageCount(total,size),page=pageOf(offset,size);
 const from=total?offset+1:0,to=Math.min(offset+size,total);
 const range=`<p class="pager-range">${noun&&total<3?counted(total,noun):`${total?`<bdi>${N(from)}–${N(to)}</bdi> من `:''}${noun?counted(total,noun,'',{after:true,mark:v=>`<bdi>${v}</bdi>`}):`<bdi>${N(total)}</bdi>`}`}${extra}</p>`;
 const retry=error?`<p class="pager-error" role="alert">${icon('warning-circle')}<span>${failed?`تعذّر تحميل الصفحة ${N(failed)}. `:''}${E(error)}</span><button type="button" class="button text" data-action="${E(failed?action:reload)}" data-value="${failed||page}">إعادة المحاولة</button></p>`:'';
 const choose=sizes&&total>Math.min(...sizes)?`<label class="pager-size"><span>لكل صفحة</span><select data-page-size="${E(action)}" aria-label="عدد الصفوف في الصفحة">${sizes.map(n=>`<option value="${n}"${n===size?' selected':''}>${n}</option>`).join('')}</select>${icon('caret-down')}</label>`:'';
 if(pages<=1)return `<nav class="pager pages-nav" data-pager="${E(action)}"${noun?resultOf(total,noun):''} aria-label="${E(label)}">${range}${retry}${choose}</nav>`;
 const step=(value,text,glyph,off)=>`<button type="button" class="pager-step" data-action="${E(action)}" data-value="${value}"${off?' aria-disabled="true" tabindex="-1"':''}${pending===(value==='prev'?page-1:page+1)?' aria-busy="true"':''}>${value==='prev'?icon(glyph):''}<span>${text}</span>${value==='next'?icon(glyph):''}</button>`;
 const numbers=pageWindow(page,pages,compact?0:1).map(n=>n==='gap'?'<li class="pager-gap" aria-hidden="true">…</li>':
  `<li><button type="button" class="pager-page${n===page?' current':''}" data-action="${E(action)}" data-value="${n}"${n===page?' aria-current="page"':''}${pending===n?' aria-busy="true"':''} aria-label="الصفحة ${n} من ${pages}${n===page?'، الحالية':pending===n?'، جارٍ التحميل':''}"><bdi>${N(n)}</bdi></button></li>`).join('');
 return `<nav class="pager pages-nav" data-pager="${E(action)}" data-page="${page}"${noun?resultOf(total,noun):''} aria-label="${E(label)}"${pending?' aria-busy="true"':''}>${range}
  <div class="pager-pages">${step('prev','السابق','caret-left',page<=1)}<ol class="pager-list">${numbers}</ol>${step('next','التالي','caret-left',page>=pages)}</div>${choose}${retry}</nav>`;
}

// After a render, slide each pager's current pill in from where the previous page's pill stood (transform only; none
// under reduced motion). `before` is what pagerSpots() read before the render.
export function pagerSpots(root=document){
 const spots=new Map();
 for(const nav of root.querySelectorAll('[data-pager]')){const pill=nav.querySelector('.pager-page.current');if(pill)spots.set(nav.dataset.pager,{page:nav.dataset.page,x:pill.getBoundingClientRect().left});}
 return spots;
}
export function settlePagers(before,root=document){
 if(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(const nav of root.querySelectorAll('[data-pager]')){
  const was=before.get(nav.dataset.pager),pill=nav.querySelector('.pager-page.current');
  if(!was||!pill||was.page===nav.dataset.page)continue;
  const dx=Math.round(was.x-pill.getBoundingClientRect().left);
  if(!dx||Math.abs(dx)>480)continue;
  pill.style.setProperty('--pill-from',dx+'px');
  pill.classList.remove('moved');void pill.offsetWidth;pill.classList.add('moved');
 }
}

// Keyboard: the button she pressed is drawn again by the render; focus goes back to it, or to the current page when it
// has turned into the edge (a disabled «التالي» on the last page).
export function pagerFocus(active=document.activeElement){
 const nav=active?.closest?.('[data-pager]');
 return nav?{pager:nav.dataset.pager,value:active.dataset.value||'',size:active.matches('select')}:null;
}
export function restorePagerFocus(f,root=document){
 if(!f)return;
 const nav=root.querySelector(`[data-pager="${CSS.escape(f.pager)}"]`);if(!nav)return;
 const same=f.size?nav.querySelector('select'):nav.querySelector(`[data-value="${CSS.escape(f.value)}"]:not([aria-disabled="true"])`);
 (same||nav.querySelector('.pager-page.current'))?.focus({preventScroll:true});
}
// After a page change the list's first row comes into view when the pager was pressed below the fold.
export function revealPaged(box){
 if(!box||box.getBoundingClientRect().top>=0)return;
 const calm=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 box.scrollIntoView({block:'start',behavior:calm?'auto':'smooth'});
}
