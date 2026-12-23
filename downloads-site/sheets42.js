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
 let question=null,pull=null,latch=false,exiting=false,dragExit=false
 // The sheet's own offset (px), its speed (px/s), the way out of the screen, and the running spring.
 let y=0,speed=0,room=0,spring=0,leaving=false
 let reportEdited=false,retain=null,under,lastField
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
   exiting=true
   if(dragExit){leave();return}
   // Back to the window beneath: the veil and the sheet stay, only the contents step back.
   if(retain){under=d.getBoundingClientRect();finish(true);return}
   d.classList.add('s42-exit');finish()
  }
  if(pending()){settle();dragExit=false;ask(close)}
  else close()
 }
 // A dragged cover goes through the same cancellation path as Escape, including
 // the product viewer's own "back to basket" cancellation handler.
 function cancel(){
  dragExit=true
  d.dispatchEvent(new Event('cancel',{cancelable:true}))
  if(!exiting)settle()
  dragExit=false
 }
 // While the finger is down the sheet is the finger: 1:1, no easing. On release a spring takes over
 // at the finger's own speed, and a new touch catches it wherever it is on screen.
 function place(next){
  y=next
  d.style.translate='0 '+y.toFixed(2)+'px'
  d.style.setProperty('--s42-veil',(1-limit(y/room,0,1)).toFixed(3))
 }
 function hold(){
  if(d.classList.contains('s42-moving'))return
  room=Math.max(1,innerHeight-d.getBoundingClientRect().top)
  d.classList.add('s42-moving')
 }
 function rest(){
  cancelAnimationFrame(spring);spring=0;y=speed=0
  d.classList.remove('s42-moving','s42-ready')
  d.style.removeProperty('translate');d.style.removeProperty('--s42-veil');handle.style.removeProperty('--s42-grip')
 }
 // Damping ratio and response (seconds), stepped from the live offset and speed.
 function glide(to,damping,response,done){
  cancelAnimationFrame(spring)
  const w=2*Math.PI/response
  let then=performance.now()
  spring=requestAnimationFrame(function step(now){
   const h=limit((now-then)/1000,0,.034)/4
   let at=y
   then=now
   for(let i=0;i<4;i++){speed-=(w*w*(at-to)+2*damping*w*speed)*h;at+=speed*h}
   place(at)
   if(done()){spring=0;return}
   spring=requestAnimationFrame(step)
  })
 }
 function settle(){
  if(!d.classList.contains('s42-moving'))return
  d.classList.remove('s42-ready');handle.style.removeProperty('--s42-grip')
  const quiet=N.reduced()
  if(quiet)speed=0
  glide(0,quiet?1:.86,quiet?.2:.32,()=>{
   if(Math.abs(y)>.4||Math.abs(speed)>12)return false
   rest();return true
  })
 }
 function leave(){
  leaving=true
  room=Math.max(1,innerHeight-d.getBoundingClientRect().top+y)
  if(N.reduced()){finish(true);return}
  // The target lies past the edge so the sheet crosses it still moving.
  glide(room+90,1,.3,()=>{
   if(y<room)return false
   finish(true);return true
  })
 }
 function abandon(){
  const old=pull;pull=null
  if(old&&d.hasPointerCapture(old.id))d.releasePointerCapture(old.id)
  if(leaving){if(document.hidden)finish(true);return}
  if(document.hidden)rest()
  else if(old?.moving){speed=0;settle()}
 }
 // Where the finger's speed would carry the sheet: the scroll-deceleration projection.
 const project=v=>v/1000*.998/(1-.998)
 const line=()=>limit(room*.45,90,240)
 // Past the top the sheet follows less and less instead of stopping dead.
 const band=over=>over*90*.55/(90+.55*over)
 function start(e){
  if(pull){if(e.pointerId!==pull.id)abandon();return}
  // A sheet in flight can be caught anywhere on it. At rest the gesture starts only on the grip/head
  // or actual body padding, never a form, gallery or canvas.
  const header=heading.contains(e.target),caught=!!spring
  if(!e.isPrimary||e.button!==0||question||e.target===d||e.target.closest(buttons)||(!caught&&!header&&e.target!==body))return
  if(exiting&&!leaving)return
  if(!caught){
   if(!header&&body.scrollTop>1||window.visualViewport?.scale>1.02)return
   if(document.activeElement?.matches('input,textarea,[contenteditable]')&&innerHeight-(window.visualViewport?.height||innerHeight)>90)return
  }
  pull={id:e.pointerId,header,x:e.clientX,y:e.clientY,from:y,trail:[[e.timeStamp,e.clientY]]}
  if(!caught)return
  cancelAnimationFrame(spring);spring=0;speed=0
  leaving=exiting=false
  grab(e)
 }
 function grab(e){
  pull.moving=true;pull.y=e.clientY
  hold()
  if(e.pointerType!=='touch'){try{d.setPointerCapture(e.pointerId)}catch{}}
 }
 function move(e){
  if(e.pointerId!==pull?.id)return
  const s=pull
  if(!s.moving){
   const dx=Math.abs(e.clientX-s.x),dy=e.clientY-s.y
   if(dx<6&&Math.abs(dy)<6)return
   if(Math.abs(dy)<dx*1.35||!s.header&&(dy<0||body.scrollTop>1)){pull=null;return}
   grab(e)
  }
  s.trail.push([e.timeStamp,e.clientY])
  while(s.trail.length>1&&e.timeStamp-s.trail[0][0]>100)s.trail.shift()
  const at=s.from+e.clientY-s.y
  place(at<0?-band(-at):at)
  const amount=limit(y/line(),0,1)
  handle.style.setProperty('--s42-grip',(1+amount*.46).toFixed(3))
  d.classList.toggle('s42-ready',amount===1)
 }
 function release(e){
  if(e.pointerId!==pull?.id)return
  const s=pull;pull=null
  if(!s.moving)return
  if(d.hasPointerCapture(s.id))d.releasePointerCapture(s.id)
  // Speed at release, not the average of the whole drag. A finger that paused has none.
  const first=s.trail[0],last=s.trail.at(-1)
  speed=e.timeStamp-last[0]<70?limit((last[1]-first[1])/Math.max(8,last[0]-first[0])*1000,-3200,3200):0
  if(speed>-120&&y+project(speed)>=line()){
   N.fx('swipe')
   cancel()
  }else settle()
 }
 d.addEventListener('pointerdown',start)
 d.addEventListener('pointermove',move)
 d.addEventListener('pointerup',release)
 for(const type of ['pointercancel','lostpointercapture'])d.addEventListener(type,e=>{if(e.pointerId===pull?.id)abandon()})
 // Keep native upward scrolling and pinch zoom. Suppress overscroll only when a
 // touch began on bare padding at the top and clearly travels down.
 body.addEventListener('touchmove',e=>{
  if(!pull||pull.header)return
  if(e.touches.length!==1){abandon();return}
  if(pull.moving){if(e.cancelable)e.preventDefault();return}
  if(body.scrollTop>1)return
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
   return from=>{
    document.body.append(d)
    d.showModal();body.scrollTop=pos
    restoreFocus(field)
    N.arrive(d,from,true)
   }
  },
  transfer(){const x=retain;retain=null;return x},
  done(){
   ctrl.abort();intake.disconnect();cancelAnimationFrame(spring)
   changed.clear();controllers.delete(d)
   if(document.querySelector('dialog[open]'))return
   if(retain){retain(under);return}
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
