/* NatureCare 4.2 · Dialog ownership, in-memory edit guards and direct manipulation.
   Native dialog focus trapping and Escape are retained. No drafts leave this dialog. */
;(function(){
'use strict'
const N=window.NC,controllers=new WeakMap()
const buttons='button, a, input, select, label, textarea, summary, [contenteditable], [role=button], [role=slider]'
const watch='textarea:not([readonly]), input:not([type]), input[type=text], input[type=number], input[type=email], input[type=tel], input[type=url], [data-confirm-edit]'
const normalize=input=>{
 const val=input.value??input.textContent
 return input.matches('.ngd-guide input')?val.replace(/[,٬]/g,'').trim():val
}
const limit=(n,a,b)=>Math.max(a,Math.min(b,n))
let opener=null
// A tap need not focus its button (notably on mobile Safari).
document.addEventListener('click',e=>{
 const from=e.target.closest?.(buttons)
 opener=from
 setTimeout(()=>{if(from===opener)opener=null},0)
},true)
function attach(d,finish){
 const heading=d.querySelector('.nc-head'), body=d.querySelector('.nc-body'), foot=d.querySelector('.nc-foot')
 const handle=document.createElement('span')
 handle.className='s42-grip';handle.setAttribute('aria-hidden','true')
 heading.prepend(handle)
 let question=null,pull=null,settling=0,latch=false,exiting=false,dragExit=false
 let reportEdited=false,retain=null,lastField
 const baseline=new WeakMap(),changed=new Set(),ctrl=new AbortController()
 const at={x:scrollX,y:scrollY}
 const restoreFocus=node=>{if(node?.isConnected)node.focus?.({preventScroll:true})}
 const forms=()=>d.querySelectorAll(watch)
 function seed(){
  for(const el of forms())if(!baseline.has(el))baseline.set(el,normalize(el))
  for(const el of changed)if(!d.contains(el))changed.delete(el)
  if(!['report','review-ticket'].includes(d.dataset.view))reportEdited=false
 }
 // Several screens replace the body without replacing the native dialog.
 const intake=new MutationObserver(list=>{
  if(list.some(x=>x.target===body||x.target===foot||[...x.addedNodes].some(el=>el.nodeType===1&&(el.matches(watch)||el.querySelector(watch)))))seed()
 })
 intake.observe(body,{childList:true,subtree:true})
 intake.observe(foot,{childList:true,subtree:true})
 queueMicrotask(seed)
 d.addEventListener('focusin',e=>{if(e.target.matches(watch)){
  lastField=e.target
  if(!baseline.has(e.target))baseline.set(e.target,normalize(e.target))
 }})
 d.addEventListener('input',e=>{
  const el=e.target
  if(!el.matches(watch)||el.readOnly||el.matches('#dl-version,[data-autosave],#ncj-profit'))return
  if(!baseline.has(el))baseline.set(el,el.defaultValue??'')
  if(normalize(el)!==baseline.get(el))changed.add(el)
  else changed.delete(el)
  if(el.matches('.cr-write textarea'))reportEdited=changed.has(el)
 },true)
 function pending(){
  // Order has its own saved snapshot and rollback model. Audio, search, delivery lookups,
  // photo zoom and the practice challenges commit immediately or don't create a draft.
  for(const el of changed)if(d.contains(el)&&normalize(el)!==baseline.get(el))return true
  return !!(d._ncPending?.()||reportEdited||d.querySelector('[data-care=undo]:enabled')||
   d.querySelector('.cr-compose input')?.value.trim())
 }
 function ask(discard){
  if(question)return
  const origin=lastField?.isConnected?lastField:document.activeElement
  const siblings=[...d.children].filter(el=>!el.inert)
  const panel=document.createElement('section')
  const id=d.getAttribute('aria-labelledby')+'-discard'
  panel.className='s42-guard';panel.role='alertdialog'
  panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby',id)
  panel.setAttribute('aria-describedby',id+'-body')
  panel.innerHTML='<div class="s42-question"><div class="s42-caption"><span>'+N.icon('edit')+'</span><h3 id="'+id+'">في تعديلات ما انحفظت</h3></div>'+
    '<p id="'+id+'-body">إذا تركتي التعديل هلّق، بتخسري التغييرات الأخيرة.</p>'+
    '<div class="s42-actions"><button type="button" class="s42-keep">'+N.icon('right')+'كمّلي التعديل</button><button type="button" class="s42-leave">اتركي التعديل</button></div></div>'
  const card=panel.firstElementChild,keep=panel.querySelector('.s42-keep'),leave=panel.querySelector('.s42-leave')
  d.classList.add('s42-asking')
  siblings.forEach(el=>el.inert=true)
  d.append(panel);keep.focus({preventScroll:true})
  N.play(card,[{opacity:.6,transform:'translateY(12px) scale(.975)'},{opacity:1,transform:'none'}],230)
  function answer(drop){
   if(!question)return
   question=null;panel.remove();d.classList.remove('s42-asking')
   siblings.forEach(el=>el.inert=false)
   if(drop){changed.clear();reportEdited=false;discard()}
   else restoreFocus(origin)
  }
  question=()=>answer(false)
  keep.onclick=question
  leave.onclick=()=>answer(true)
  panel.onclick=e=>{if(e.target===panel)question?.()}
 }
 function request(){
  if(exiting||!d.open)return
  if(question){question();return}
  const close=()=>{
   exiting=true;d.classList.add('s42-exit')
   finish(dragExit?Math.max(56,innerHeight-d.getBoundingClientRect().top+14):22)
  }
  if(pending()){resetPull();dragExit=false;ask(close)}
  else close()
 }
 // A dragged cover goes through the same cancellation path as Escape, including
 // the product viewer's own "back to basket" cancellation handler.
 function cancel(){
  dragExit=true
  d.dispatchEvent(new Event('cancel',{cancelable:true}))
  if(!exiting){dragExit=false;resetPull()}
 }
 function resetPull(){
  if(!d.classList.contains('s42-moving'))return
  clearTimeout(settling)
  d.classList.remove('s42-moving','s42-ready')
  d.classList.add('s42-return')
  for(const prop of ['--s42-dy','--s42-shrink','--s42-radius','--s42-veil','--s42-grip'])d.style.removeProperty(prop)
  settling=setTimeout(()=>d.classList.remove('s42-return'),N.reduced()?0:330)
 }
 function abandon(){
  const old=pull;pull=null
  if(old&&d.hasPointerCapture(old.id))d.releasePointerCapture(old.id)
  resetPull()
 }
 function start(e){
  if(pull&&e.pointerId!==pull.id){abandon();return}
  const header=heading.contains(e.target)
  if(!e.isPrimary||e.button!==0||question||exiting||e.target.closest(buttons)||(!header&&e.target!==body))return
  if(body.scrollTop>1||window.visualViewport?.scale>1.02)return
  if(document.activeElement?.matches('input,textarea,[contenteditable]')&&innerHeight-(window.visualViewport?.height||innerHeight)>90)return
  // Gesture starts only on the grip/head or actual body padding, never a form, gallery or canvas.
  const bounds=d.getBoundingClientRect()
  pull={id:e.pointerId,header,x:e.clientX,y:e.clientY,last:0,peak:0,start:e.timeStamp,threshold:limit(bounds.height*.22,74,138),quiet:N.reduced()}
 }
 function move(e){
  if(e.pointerId!==pull?.id)return
  const s=pull,dx=e.clientX-s.x,dy=e.clientY-s.y
  if(!s.moving){
   if(Math.abs(dx)<6&&Math.abs(dy)<6)return
   if(dy<=0||dy<Math.abs(dx)*1.35||body.scrollTop>1){abandon();return}
   s.moving=true
   clearTimeout(settling)
   d.classList.remove('s42-return')
   d.classList.add('s42-moving')
   if(e.pointerType!=='touch'){try{d.setPointerCapture(s.id)}catch{}}
  }
  if(body.scrollTop>1||Math.abs(dx)>Math.max(55,dy*.88)){abandon();return}
  s.last=Math.max(0,dy);s.peak=Math.max(s.peak,s.last)
  const amount=limit(s.last/s.threshold,0,1)
  const step=Math.min(s.last,s.threshold)+(Math.max(0,s.last-s.threshold)**.8)
  d.style.setProperty('--s42-grip',(1+amount*.46).toFixed(3))
  d.classList.toggle('s42-ready',amount===1)
  if(s.quiet)return
  d.style.setProperty('--s42-dy',step.toFixed(2)+'px')
  d.style.setProperty('--s42-shrink',(1-.018*amount).toFixed(4))
  d.style.setProperty('--s42-radius',(26+amount*16).toFixed(1)+'px')
  d.style.setProperty('--s42-veil',(1-amount*.67).toFixed(3))
 }
 function release(e){
  if(e.pointerId!==pull?.id)return
  const s=pull;pull=null
  if(!s.moving)return
  if(d.hasPointerCapture(s.id))d.releasePointerCapture(s.id)
  const speed=s.last/Math.max(16,e.timeStamp-s.start)
  if(body.scrollTop<=1&&s.peak-s.last<26&&(s.last>=s.threshold||s.last>=49&&speed>.82)){
   N.fx('swipe')
   cancel()
  }else resetPull()
 }
 d.addEventListener('pointerdown',start)
 d.addEventListener('pointermove',move)
 d.addEventListener('pointerup',release)
 for(const type of ['pointercancel','lostpointercapture'])d.addEventListener(type,e=>{if(e.pointerId===pull?.id)abandon()})
 // Keep native upward scrolling and pinch zoom. Suppress overscroll only when a
 // touch began on bare padding at the top and clearly travels down.
 body.addEventListener('touchmove',e=>{
  if(!pull||pull.header||body.scrollTop>1)return
  if(e.touches.length!==1){abandon();return}
  const p=e.touches[0],dx=p.clientX-pull.x,dy=p.clientY-pull.y
  if(dy>0&&dy>Math.abs(dx)*1.35&&e.cancelable)e.preventDefault()
 },{passive:false})
 d.addEventListener('click',e=>{
  if(latch||question||!pending())return
  // Explicit back actions that would otherwise replace a still-edited draft.
  const btn=e.target.closest('[data-care="return-help"],[data-care="cases"],[data-care="new"],[data-care="cancel-image"],[data-back]')
  if(!btn)return
  e.preventDefault();e.stopImmediatePropagation()
  ask(()=>{latch=true;try{btn.click()}finally{latch=false}})
 },true)
 window.addEventListener('blur',abandon,{signal:ctrl.signal})
 window.addEventListener('resize',abandon,{signal:ctrl.signal})
 document.addEventListener('visibilitychange',abandon,{signal:ctrl.signal})
 const api={
  request,pending,
  remember(fn){retain=fn},
  // A help dialog may replace a half-edited calculator. Preserve the actual
  // instance in memory, including its validation handlers. Never copy inputs to storage.
  suspend(){
   const pos=body.scrollTop,field=document.activeElement
   d.addEventListener('close',e=>e.stopImmediatePropagation(),{once:true,capture:true})
   d.close();d.remove()
   return ()=>{
    document.body.append(d)
    d.showModal();body.scrollTop=pos
    restoreFocus(field)
    N.play(d,[{opacity:.6,transform:'translateX(-14px)'},{opacity:1,transform:'none'}],240)
   }
  },
  transfer(){const x=retain;retain=null;return x},
  done(){
   ctrl.abort();intake.disconnect();clearTimeout(settling)
   changed.clear();controllers.delete(d)
   if(document.querySelector('dialog[open]'))return
   if(retain){retain();return}
   if(exiting&&(Math.abs(scrollY-at.y)>.5||Math.abs(scrollX-at.x)>.5))scrollTo({top:at.y,left:at.x,behavior:'instant'})
  }
 }
 controllers.set(d,api)
 return api
}
window.NCSheet42={
 attach,
 origin:()=>opener,
 replace(prev,nextClass){
  const old=controllers.get(prev)
  if(nextClass==='care-modal'&&old?.pending()&&prev.querySelector('.ngd-guide'))return old.suspend()
  const reveal=old?.transfer()
  prev.close()
  return reveal
 }
}
})()
