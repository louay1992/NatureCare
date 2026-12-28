// The sheets of a phone under the finger (plans/038): «المزيد», the filters, a form or a menu that stands on the bottom edge.
// The head of a sheet with its small bar is the grip: the sheet follows it one to one, resists upwards, and once let go a
// spring takes it on from where it is with the speed it had, home or out. It closes by pressing its own way out, so that
// every guard, the focus and the history are those of the button. What is under the head scrolls and never closes it.
import {phone,calm,backCloses} from './console-shell.js';

// ---- the movement, without a page ----
const LASTS=.35,SLOP=8,WINDOW=90;
/** One frame of the spring: s is {y, v}, to where it goes, seconds since the last frame. True once it rests. */
export function springStep(s,to,seconds){
 const w=2*Math.PI/LASTS,damp=s.v>600&&to?1:.95;
 // A busy phone draws few frames: the spring still takes its time and no more, in small steps.
 const time=Math.min(.1,seconds),n=Math.max(4,Math.ceil(time/.008)),dt=time/n;
 for(let i=0;i<n;i++){s.v+=(-w*w*(s.y-to)-2*damp*w*s.v)*dt;s.y+=s.v*dt;}
 if(to?s.y>=to-2:Math.abs(s.y)<.4&&Math.abs(s.v)<8){s.y=to;s.v=0;return true;}
 return false;
}
/** Pulled above its place, or while it may not go: it gives way less and less. */
export const resist=(by,height)=>{const n=Math.abs(by);return Math.sign(by)*(n*height*.55)/(height+.55*n)*.35;};
/** Pixels a second, of the last points [time, y] before the finger left; a finger that rested first has none. */
export function speed(points,now){
 const last=points.at(-1),first=points.find(p=>last[0]-p[0]<WINDOW);
 return last[0]>first[0]&&now-last[0]<WINDOW?(last[1]-first[1])/(last[0]-first[0])*1000:0;
}
/** Let go at y with v: where it would come to rest decides, so a short quick pull closes and a long slow one may not. */
export const leaves=(y,v,height)=>y+v*.099>height*.45;

// ---- which sheets, by what and with which way out ----
// stays: a window that keeps its element and its words when it is closed, so it can be closed first and then seen to go.
const SHEETS=[
 {sheet:'.workspace.menu-open>.sidebar',grip:'.sheet-grip,.brand',out:()=>document.querySelector('.mobile-shade'),shade:()=>document.querySelector('.mobile-shade')},
 {sheet:'details.popover[open]>.popover-panel',grip:'.popover-sheet-head',shade:s=>s.closest('details').querySelector(':scope>summary')},
 {sheet:'#sheet[open]:not(.record)',grip:'.sheet-head,.mk-invite-head',stays:true},
 {sheet:'#confirm.order-return-dialog[open]',grip:'.or-head'},
 {sheet:'.contact-menu[open]',grip:'.contact-head',stays:true},
 {sheet:'.club-drawer[open]',grip:'.club-drawer-head'},
 {sheet:'.ap-sheet[open]',grip:'.ads-dialog-head'},
 {sheet:'.tc-portal dialog[open]:has(>.tc-filters)',grip:'.tc-modal-title'},
];
const OUT='[data-action="popover-close"],[data-action="close"],[data-action="or-close"],[data-contact-close],[data-order-more-close],[data-club-close],[data-ap-close],[data-tc="close"]';
const CONTROL='button,input,select,textarea,label,summary';

/** Once, by the page. held(sheet) → a press on its way out would first ask, or do nothing (text typed, a save on its way). */
export function watchSheets({held=()=>false}={}){
 let at=null,finger=null;
 // One sheet moves at a time. at: {sheet, kind, y, v, height, to, frame}
 const put=()=>{
  at.sheet.style.transform=`translateY(${at.y}px)`;
  // Pulled up it stays on the edge: its own colour goes on under it.
  at.sheet.style.boxShadow=at.y<0?at.under:'';
  at.shade.style.setProperty('--sheet-shade',Math.max(0,Math.min(1,1-at.y/at.height)).toFixed(3));
 };
 const alive=()=>at.sheet.isConnected&&(at.shut?!at.sheet.open:at.sheet.matches(at.kind.sheet));
 // From the hand of the style sheet into this one: its place at this moment, whatever was moving it.
 function take({sheet,kind,grip}){
  if(at?.sheet===sheet){cancelAnimationFrame(at.frame);at.frame=0;at.to=null;return;}
  if(at)drop();
  const now=sheet.getBoundingClientRect().top,own=sheet.style;
  own.transition='none';own.animation='none';own.translate='none';own.transform='none';
  const rest=sheet.getBoundingClientRect().top;
  const {boxShadow,backgroundColor}=getComputedStyle(sheet);
  at={sheet,kind,grip,under:`0 ${Math.round(innerHeight/2)}px 0 ${backgroundColor}`+(boxShadow==='none'?'':', '+boxShadow),y:now-rest,v:0,height:innerHeight-rest,to:null,frame:0,shade:kind.shade?.(sheet)||sheet};
  // A sheet that was drawn anew each time forgets this with its element; a window that stays (#sheet) forgets it as it closes.
  sheet.addEventListener('close',()=>{own.animation='';},{once:true});
  at.shade.style.transition='none';put();
 }
 // Back to the style sheet, in the same place: open at rest, or gone.
 function drop(){
  if(!at)return;
  const {sheet,shade,kind,to,shut}=at,own=sheet.style,open=!shut&&alive();cancelAnimationFrame(at.frame);at=null;
  if(shut){own.display=own.zIndex='';sheet.inert=false;}
  // Closed by something else on its way: it goes on from here by the style sheet.
  if(!open&&!to){own.transition=shade.style.transition='';void sheet.offsetHeight;}
  own.transform='';own.translate='';own.boxShadow='';own.userSelect='';shade.style.removeProperty('--sheet-shade');shade.style.pointerEvents='';void sheet.offsetHeight;
  own.transition='';shade.style.transition='';
  if(!open)own.animation='';
  if(!own.length)sheet.removeAttribute('style');
 }
 const way=()=>at.kind.out?.()||at.grip.querySelector(OUT)||at.sheet.querySelector(OUT);
 async function arrived(){
  if(!at.to||at.shut)return drop();
  const mine=at;way()?.click();
  // The way out may take a moment of its own, or refuse: then the sheet comes back.
  for(let i=0;i<20&&at===mine&&alive();i++)await new Promise(r=>setTimeout(r,16));
  if(at!==mine)return;
  if(alive())go(0,0);else drop();
 }
 // Its way out is pressed as the finger lets go, and the closed window is held on the screen until it is out: what is behind it
 // answers the next press. One that asks first, or takes a moment, stays open and is closed when it is out (arrived).
 function shut(){
  const {sheet}=at,own=sheet.style,shown=getComputedStyle(sheet).display;
  own.transition='overlay .6s allow-discrete';way()?.click();
  if(at?.sheet!==sheet)return;
  if(sheet.open||!sheet.isConnected){own.transition='none';return;}
  own.display=shown;own.zIndex=60;at.shut=!sheet.open;sheet.inert=at.shut;
 }
 function go(to,v){
  if(to&&at.kind.stays&&!at.shut)shut();
  if(!at)return;
  at.to=to;at.v=v;cancelAnimationFrame(at.frame);
  // What is behind answers again as soon as it leaves; a window (its own shade) must first be closed for that.
  if(at.shade!==at.sheet)at.shade.style.pointerEvents=to?'none':'';
  if(calm()){at.y=to;at.v=0;put();return void arrived();}
  let last=performance.now();
  const step=now=>{
   if(!at)return;
   if(!alive())return drop();
   // A window that is closed only when it is out does not hold the page for its last few pixels.
   const done=springStep(at,to,Math.max(.001,(now-last)/1000))||to&&at.shade===at.sheet&&!at.shut&&at.y>at.height*.92;last=now;put();
   if(done)void arrived();else at.frame=requestAnimationFrame(step);
  };
  at.frame=requestAnimationFrame(step);
 }
 document.addEventListener('pointerdown',e=>{
  if(finger||!phone()||e.button||!e.isPrimary||e.target.closest(CONTROL))return;
  for(const kind of SHEETS){
   const grip=e.target.closest(kind.grip),sheet=grip?.closest(kind.sheet);if(!sheet)continue;
   const moving=at?.sheet===sheet||sheet.getAnimations().some(a=>a.playState==='running');
   // A window that fills the screen is no sheet.
   if(!moving&&sheet.getBoundingClientRect().top<2)return;
   finger={id:e.pointerId,kind,grip,sheet,from:e.clientY,x:e.clientX,points:[[e.timeStamp,e.clientY]],off:null};
   // One that is on its way is caught where it is.
   if(moving)hold(e.clientY);
   return;
  }
 });
 function hold(y){
  take(finger);finger.off=y-at.y;finger.sheet.style.userSelect='none';at.shade.style.pointerEvents='';
  try{finger.sheet.setPointerCapture(finger.id);}catch{/* the finger has already left */}
 }
 document.addEventListener('pointermove',e=>{
  if(e.pointerId!==finger?.id)return;
  if(finger.off===null){
   const down=e.clientY-finger.from;if(Math.abs(down)<SLOP&&Math.abs(e.clientX-finger.x)<SLOP)return;
   // A finger that goes sideways is not pulling the sheet.
   if(Math.abs(e.clientX-finger.x)>Math.abs(down)){finger=null;return;}
   hold(e.clientY);
  }
  if(!at||at.sheet!==finger.sheet){finger=null;return;}
  finger.points.push([e.timeStamp,e.clientY]);if(finger.points.length>12)finger.points.shift();
  const y=e.clientY-finger.off;at.y=y<0?resist(y,at.height):y;put();
 });
 function release(e){
  if(e.pointerId!==finger?.id)return;
  const {off,points,sheet}=finger;finger=null;if(off===null||at?.sheet!==sheet)return;
  // The press that ends a pull presses nothing.
  const quiet=c=>{if(c.isTrusted){c.preventDefault();c.stopPropagation();}};addEventListener('click',quiet,true);setTimeout(()=>removeEventListener('click',quiet,true),50);
  if(!alive())return drop();
  const v=e.type==='pointercancel'?0:speed(points,e.timeStamp),out=leaves(at.y,v,at.height);
  // With typed text it stays, and its way out asks. While it saves, the way out does nothing.
  if(out&&held(sheet)){const button=way();go(0,0);button?.click();}
  else go(out?at.height:0,v);
 }
 document.addEventListener('toggle',e=>{const d=e.target;if(!d.matches?.('details.popover'))return;
  // Closed once, it rises again the next time.
  if(!d.open)d.removeAttribute('data-kept');
  if((d.open||!document.querySelector('details.popover[open]')))backCloses('popover',d.open,()=>{d.open=false;d.querySelector('summary')?.focus({preventScroll:true});});
 },true);
 document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);
}
