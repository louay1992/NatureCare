'use strict'
if(!render){
 const el=s=>document.querySelector(s),audio=el('#audio'),play=el('#play'),rail=el('#rail'),sound=el('#sound'),clock=el('#clock'),still=el('#still'),notice=el('#info')
 const times=[0,1.6,2.5,5,6.5,9.3,11],keys=[],limit=14.5
 let now=0,running=false,handle=0,ok=false,standalone=false,epoch=0,token=0
 const paint=(t,fast=false)=>{
   now=clamp(t,0,limit)
   if(ok)seek(now,fast)
   else {still.hidden=false;still.src='stills/'+times.reduce((a,b)=>Math.abs(b-t)<Math.abs(a-t)?b:a,0)+'.webp'}
   rail.value=now
   rail.setAttribute('aria-valuetext',now.toFixed(2)+' ثانية')
   clock.textContent=now.toFixed(2)+' / 14.50'
   keys.forEach((key,i)=>key.setAttribute('aria-current',Math.abs(now-times[i])<.017?'true':'false'))
 }
 const control=()=>{
   play.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(running?'M5 4h5v16H5zM14 4h5v16h-5z':'M6 3v18l15-9Z')+'"/></svg>'+(running?'إيقاف':now>=limit?'إعادة':'تشغيل')
   sound.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3Z"/><path fill="none" stroke="currentColor" stroke-width="2" d="'+(audio.muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8m3-11q7 7 0 14')+'"/></svg>'
   sound.setAttribute('aria-pressed',String(audio.muted))
   sound.setAttribute('aria-label',audio.muted?'تفعيل الصوت':'كتم الصوت')
 }
 function stop(){
   token++;running=false;cancelAnimationFrame(handle);audio.pause();control()
 }
 function frame(){
   if(!running)return
   let t=standalone?(performance.now()-epoch)/1000:audio.currentTime
   if((!standalone&&audio.ended)||t>=limit-.002){paint(limit);stop();return}
   paint(t,true);handle=requestAnimationFrame(frame)
 }
 async function toggle(){
   if(!ok)return
   if(running){stop();paint(now);return}
   if(now>=limit)paint(0)
   const request=++token
   running=true;control();standalone=false
   try{audio.currentTime=now;await audio.play()}catch{
     if(token!==request)return
     standalone=true;notice.textContent='تعذّر تشغيل الصوت. تستمرّ الجولة بصمت.'
     epoch=performance.now()-now*1000
   }
   if(token===request)handle=requestAnimationFrame(frame)
 }
 times.forEach(t=>{
   const key=document.createElement('button');key.textContent=t+'s';key.setAttribute('aria-label','اللقطة عند '+t+' ثانية')
   key.onclick=()=>{stop();paint(t);control()};keys.push(key);el('nav').append(key)
 })
 play.onclick=toggle;sound.onclick=()=>{audio.muted=!audio.muted;control()}
 rail.oninput=()=>{stop();paint(+rail.value,true);control()};rail.onchange=()=>paint(+rail.value)
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop()})
 document.addEventListener('keydown',e=>{
   if(e.code==='Space'&&e.target===document.body){e.preventDefault();toggle()}
 })
 control()
 window.ready.then(()=>{
   ok=true;still.hidden=true;play.disabled=false;notice.textContent='';paint(now)
 }).catch(e=>{
   console.warn(e);stop();paint(0)
   play.hidden=rail.hidden=sound.hidden=true
   notice.textContent='الجولة الحيّة تحتاج دعم WebGL 2. فيك تستعرضي اللقطات السبع من الأزرار.'
 })
}
