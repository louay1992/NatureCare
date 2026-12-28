// A person's phone number, in one shape for the whole console: the number itself, read left to right, then a call, WhatsApp and
// a copy that name the person. contactLine() stands in a record, contact() in a row or a card of a list, where the number is a
// button that opens the same three. watchContacts() (console-app.js) answers their presses.
import {escapeHTML as E} from './console-model.js';
import {icon} from './console-views.js';
import {normalizeSyrianMobileInput,validateSyrianMobile} from './syrian-mobile.js';

// shown: as it is dialled here. full: the international form, '' for a landline. dial is '' for what is not a number, such as
// one the server masks: it stays text.
function read(value){
 const typed=normalizeSyrianMobileInput(value),mobile=validateSyrianMobile(value,{allowLegacyFormat:true,allowLegacyPrefix:true});
 if(mobile.valid)return {shown:mobile.local,full:mobile.canonical.slice(1),dial:mobile.canonical};
 const full=/^(?:\+|00)([1-9]\d{7,14})$/.exec(typed)?.[1]||'';
 return {shown:String(value??'').trim(),full,dial:full?'+'+full:/^\d{5,15}$/.test(typed)?typed:''};
}
const digits=shown=>`<bdi class="contact-number" dir="ltr">${E(shown)}</bdi>`;
// «اتصال بالكابتن سامي»; a name written in Latin letters stands apart from its ب.
const by=who=>/^\p{Script=Arabic}/u.test(who)?'ب'+who:'بـ '+who;
const call=({shown,dial},who,cls,word=()=>'')=>`<a class="${cls}" href="tel:${E(dial)}" data-contact-way="call" aria-label="${E('اتصال '+by(who||'الرقم '+shown))}">${icon('phone')}${word('اتصال')}</a>`;
function ways(number,who,cls,word=()=>''){
 const {shown,full}=number,whom=who||'الرقم '+shown;
 return call(number,who,cls,word)
  +(full?`<a class="${cls}" href="https://wa.me/${E(full)}" target="_blank" rel="noopener noreferrer" data-contact-way="whatsapp" aria-label="${E('مراسلة '+whom+' على واتساب')}">${icon('whatsapp-logo')}${word('واتساب')}</a>`:'')
  +`<button type="button" class="${cls}" data-contact-way="copy" data-contact-number="${E(shown)}" data-contact-who="${E(who)}" aria-label="${E(who?'نسخ رقم '+who:'نسخ '+whom)}">${icon('copy')}${word('نسخ الرقم')}</button>`;
}
/** In a record: the number and its three ways beside it. who: «الكابتن سامي», «الزبون هبة». '' without a number. */
export function contactLine(phone,who=''){
 const number=read(phone);
 return !number.shown?'':!number.dial?digits(number.shown):`<span class="contact">${digits(number.shown)}<span class="contact-ways">${ways(number,who.trim(),'contact-way')}</span></span>`;
}
/** In a row or a card of a list: the number is the button of the three. Never inside another button or a choice. tab:false
    where a row is one step of the keyboard: the record it opens has the three. */
export function contact(phone,who='',{tab=true}={}){
 const number=read(phone),whom=who.trim();
 return !number.shown?'':!number.dial?digits(number.shown):`<button type="button" class="contact-open"${tab?'':' tabindex="-1"'} data-contact="${E(phone)}" data-contact-who="${E(whom)}" aria-haspopup="dialog" aria-label="${E(number.shown+'، التواصل'+(whom?' مع '+whom:''))}" title="اتصال، واتساب، نسخ">${digits(number.shown)}</button>`;
}
/** The call alone, beside a line that is itself one button (a result of the quick search). '' without a number to dial. */
export function callLink(phone,who='',cls='contact-way',word){const number=read(phone);return number.dial?call(number,who.trim(),cls,word):'';}
/** The number as text, for a place that is already a button. */
export const numberText=phone=>{const {shown}=read(phone);return shown?digits(shown):'';};
/** «سامي» and his number beside it, in a record. role: «الكابتن». '' when there is neither. */
export const person=(role,name,phone)=>name||phone?`<span class="contact-person">${name?`<span>${E(name)}</span>`:''}${name&&phone?'<span class="sr-only"> · </span>':''}${contactLine(phone,[role,name].filter(Boolean).join(' '))}</span>`:'';

let menu;
function open(from){
 const number=read(from.dataset.contact),who=from.dataset.contactWho;
 if(!menu){
  menu=document.createElement('dialog');menu.id='contact-menu';menu.className='contact-menu';menu.setAttribute('aria-labelledby','contact-title');
  // Its keys are its own: the page's (arrows between records, Escape on the record beside the list) stay out.
  menu.addEventListener('keydown',e=>e.stopPropagation());
  // A press on what is around it, or on one of the ways, is the end of it.
  menu.addEventListener('click',e=>{if(e.target===menu||e.target.closest('[data-contact-way],[data-contact-close]'))menu.close();});
  addEventListener('popstate',()=>menu.close());addEventListener('resize',()=>menu.close());
  // A name and a number do not stay in the page behind it, for whoever signs in next: they go once it has left the screen.
  menu.addEventListener('close',async()=>{await Promise.allSettled(menu.getAnimations().map(motion=>motion.finished));if(!menu.open)menu.replaceChildren();});
 }
 menu.innerHTML=`<header class="contact-head"><div><b id="contact-title">${E(who||'رقم الموبايل')}</b>${digits(number.shown)}</div><button type="button" class="button icon-button" data-contact-close aria-label="إغلاق">${icon('x')}</button></header>
  <div class="contact-choices">${ways(number,who,'contact-choice',word=>`<span>${word}</span>`)}</div>`;
 document.body.append(menu);menu.showModal();placeMenu(menu,from);
}
/** Under what opened it, or above it at the foot of the page. On a phone it is a sheet (console-customer.css). */
export function placeMenu(menu,from){
 const at=from.getBoundingClientRect(),box=menu.getBoundingClientRect(),below=at.bottom+6;
 menu.style.setProperty('--x',Math.min(Math.max(8,at.right-box.width),innerWidth-box.width-8)+'px');
 menu.style.setProperty('--y',Math.max(8,below+box.height+8>innerHeight?at.top-box.height-6:below)+'px');
}
/** The session ended: the menu goes with what it was opened from. */
export const closeContacts=()=>menu?.close();
async function copy(from,notify){
 const number=from.dataset.contactNumber,who=from.dataset.contactWho;
 try{await navigator.clipboard.writeText(number);}
 catch{notify('تعذّر النسخ. الرقم: '+number,{kind:'error',key:'contact'});return;}
 notify(`نُسخ رقم ${who||number}.`,{key:'contact'});
}
/** Once, by the page: notify is its one place for messages (console-feedback.js). */
export function watchContacts(notify){
 document.addEventListener('click',e=>{
  const from=e.target.closest?.('[data-contact],[data-contact-way=copy]');if(!from)return;
  if('contact' in from.dataset)open(from);else void copy(from,notify);
 });
}
