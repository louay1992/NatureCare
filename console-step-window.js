// The window that asks for what a step on one or several orders needs before it is sent: a captain (console-captain-choice.js),
// an appointment (console-order-steps.js). A card in the middle on a wide screen, the whole screen of a phone with its button at
// the thumb. The questions of one or two fields stay in ask() (console-feedback.js).
import {escapeHTML as E} from './console-model.js';
import {icon} from './console-views.js';
import {withBusy} from './console-feedback.js';
import {arabicError} from './console-errors.js';

const LEAVE=220,open=new Set();
/**
 * → what check() read, or null when the window was closed without it.
 * name: its class; sub: a line under the title; body: its fields, as HTML; label: of the button that sends;
 * ready(form, {lead, can}): once drawn, lead(text) names that button again and can(false) closes it while nothing can be sent; check(form) → {values}, {said, at}: what is missing and
 * the field to stand on, {wait: true} while there is nothing to send yet, or {} when it wrote the problem itself;
 * run(values): the work, done before the window closes, with a failure told in it; still: no motion.
 */
export function stepWindow({name='',title,sub='',body,label,ready,check,run=null,busy='جارٍ الحفظ…',still=false}){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');let given=null,working=false,touched=false;
  dialog.className='nc-step '+name;dialog.setAttribute('aria-labelledby','nc-step-title');dialog.toggleAttribute('data-still',still);
  dialog.innerHTML=`<form method="dialog" novalidate><header class="nc-step-head"><div><h2 id="nc-step-title" tabindex="-1">${E(title)}</h2>${sub?`<p>${E(sub)}</p>`:''}</div><button type="button" class="button text icon-button" data-step-close aria-label="إغلاق">${icon('x')}</button></header><div class="nc-step-body">${body}</div><footer class="nc-step-foot"><p class="form-error" role="alert"></p><div class="button-row"><button type="button" class="button secondary" data-step-close>رجوع</button><button type="submit" class="button primary"><span>${E(label)}</span></button></div></footer></form>`;
  const form=dialog.querySelector('form'),send=form.querySelector('[type=submit]'),said=form.querySelector('.nc-step-foot>.form-error');
  const close=()=>{if(!working&&dialog.open)dialog.close();};
  const lead=text=>{const span=send.querySelector('span');if(span&&span.textContent!==text)span.textContent=text;};
  const can=on=>{send.disabled=!on;};
  const entry={drop(){working=false;close();}};
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(working)return;
   said.textContent='';const read=check(form);if(read.wait)return;
   if(read.said){said.textContent=read.said;read.at?.focus();return;}
   if(!read.values)return;
   if(run){
    working=true;const locked=[...dialog.querySelectorAll('button,input,textarea')].filter(el=>!el.disabled&&el!==send);for(const el of locked)el.disabled=true;
    let failed=null;
    try{given={...read.values,result:await withBusy(send,()=>run(read.values),busy)};}catch(error){failed=error||Error();given=null;}
    for(const el of locked)el.disabled=false;
    if(!working)return;
    working=false;
    if(failed){said.textContent=arabicError(failed,undefined,{write:true});send.focus({preventScroll:true});said.scrollIntoView({block:'nearest'});return;}
   }else given=read.values;
   close();
  });
  form.addEventListener('input',()=>{said.textContent='';touched=true;});
  // Its keys are its own: the page's (J and K, a letter of the list) stay out.
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  // A press beside it closes it while nothing is chosen or typed yet.
  dialog.addEventListener('click',e=>{if(e.target.closest('[data-step-close]')||e.target===dialog&&!touched)close();});
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
  dialog.addEventListener('close',()=>{
   if(working){dialog.showModal();return;}
   open.delete(entry);removeEventListener('popstate',close);
   setTimeout(()=>dialog.remove(),still?0:LEAVE);resolve(given);
  });
  addEventListener('popstate',close);open.add(entry);
  document.body.append(dialog);ready?.(form,{lead,can});dialog.showModal();
  form.querySelector('h2').focus({preventScroll:true});
 });
}
/** One is on screen, or the menu of a state: Back closes it alone (popstate in console-app.js). */
export const stepOpen=()=>open.size>0||!!document.querySelector('#status-menu[open]');
/** The session ended: what is asked goes with it. */
export function closeSteps(){for(const entry of [...open])entry.drop();}
