// The bar at the foot of a record's window. It names the step that comes next; the others stand after it, and on a phone behind
// «إجراءات أخرى» (watchRecordBar below opens them from any window). «إغلاق» is a quiet way out: a green button never only closes.
// The order's page has it since it was drawn anew (orderActionButtons, console-forms.js), and every other record takes it from here.
import {button,icon} from './console-views.js';
import {escapeHTML as E} from './console-model.js';

const ROOM=2;
/**
 * next: the button of the step that comes next, '' when nothing waits. others: the buttons of what else may be done, in their
 * order, a step that takes something back last. More of them than `room` stand as a block in the page beside a list. tools: others
 * that stand in the bar whatever their number. close: the button of the way out, for a window with one of its own, '' for none. note: words under the block.
 * → {footer, block}: the bar, and the block for the end of the page.
 */
export function recordBar({next='',others=[],tools=[],close,room=ROOM,note='',id=''}={}){
 let rest=others.filter(Boolean),near=tools.filter(Boolean);
 // Nothing waits: the first of the others takes its place, in its own colour.
 const lead=next||rest.shift()||near.shift()||'';
 if(rest.length<=room){near=[...rest,...near];rest=[];}
 const out=close??button('إغلاق','close','',lead?'text':'secondary');
 const more=rest.length||near.length?button('إجراءات أخرى','order-more',id,'secondary','dots-three'):'';
 return {footer:`<footer class="sheet-footer order-manage" role="presentation">${lead}${more}${near.join('')}${out&&out.replace('class="button','class="button record-close')}</footer>`,
  block:rest.length?`<section class="detail-block order-actions"><h3>إجراءات أخرى</h3><div class="button-row wrap">${rest.join('')}</div>${note}</section>`:''};
}

// ---- «إجراءات أخرى» on a phone ----
// The page draws every action it offers, and a phone shows the next one alone (console-customer.css). The sheet names the rest and
// presses them where they stand, so each keeps its question, its lock and its permission. Every record's window has the same bar:
// `host` is the window whose button was pressed.
let menu,watch,drawn,host;
const others=()=>[...host.querySelectorAll('.order-actions .button,.order-manage>[data-action="order-more"]~.button:not(.record-close)')].filter(b=>!b.matches('.console-permission-hidden,:disabled'));
// What a button does is all it carries: some windows have names of their own for it (data-ex, data-tc, data-transfer-operation).
const deed=b=>JSON.stringify(Object.entries(b.dataset));
function choices(){
 const all=others(),last=all.filter(b=>b.classList.contains('danger')),choice=b=>`<button type="button" class="contact-choice${b.classList.contains('danger')?' danger':''}" data-order-way="${E(deed(b))}">${b.innerHTML}</button>`;
 return [...all.filter(b=>!last.includes(b)),...last].map(choice).join('');
}
function open(from){
 host=from.closest('dialog');
 if(!menu){
  menu=document.createElement('dialog');menu.id='order-more';menu.className='contact-menu order-more';menu.setAttribute('aria-labelledby','order-more-title');
  // Its keys are its own: the page's stay out, as for a phone number (console-contact.js).
  menu.addEventListener('keydown',e=>e.stopPropagation());
  menu.addEventListener('click',e=>{
   const way=e.target.closest('[data-order-way]');
   if(e.target===menu||way||e.target.closest('[data-order-more-close]'))menu.close();
   if(way)others().find(b=>deed(b)===way.dataset.orderWay)?.click();
  });
  menu.addEventListener('close',()=>watch?.disconnect());
  addEventListener('popstate',()=>menu.close());matchMedia('(max-width:760px)').addEventListener('change',()=>menu.close());
 }
 const title=document.getElementById(host.getAttribute('aria-labelledby'))?.textContent||'';
 menu.innerHTML=`<header class="contact-head"><div><b id="order-more-title">إجراءات أخرى</b><span class="order-more-of">${E(title)}</span></div><button type="button" class="button icon-button" data-order-more-close aria-label="إغلاق">${icon('x')}</button></header><div class="contact-choices">${drawn=choices()}</div>`;
 document.body.append(menu);menu.showModal();
 // The order may change while the sheet is open: it then offers what the order offers now.
 watch??=new MutationObserver(()=>{
  const now=choices();
  if(!now||!host.querySelector('[data-action="order-more"]'))return menu.close();
  if(now!==drawn)menu.querySelector('.contact-choices').innerHTML=drawn=now;
 });
 watch.observe(host,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-value']});
}
/** Once, by the page: with the first visit, since any window may have the bar. */
export function watchRecordBar(){
 document.addEventListener('click',e=>{const b=e.target.closest?.('[data-action="order-more"]');if(b)open(b);});
}
