/* Public delivery and the full console share published content only. A preview
 * stays in memory in the tab that the editor opened, with no visitor events. */
;(() => {
 'use strict'
 const service='https://dashboard.nature-care.net/api/download-page'
 const dashboard='https://dashboard.nature-care.net'
 const site='https://downloads.nature-care.net'
 const publicView=location.origin===site
 const query=new URLSearchParams(location.search)
 const preview=query.get('preview')==='1'
 const from=query.get('from')||dashboard
 const reviewOrigin=/^https:\/\/deploy-preview-\d+--naturecare-operations\.netlify\.app$/
 const trusted=[dashboard,'https://naturecare-operations.netlify.app'].includes(from)||reviewOrigin.test(from)
 const ready=new Promise(resolve=>{
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',resolve,{once:true})
   else resolve()
 })
 const root=document.documentElement
 root.dataset.connecting=''
 // Pictures below the first screen stay unasked for until NC.later lets them in.
 root.dataset.far=''
 // Dress the waiting screen before the first paint: her own choice, then the device.
 let look=''
 if(!preview)try{look=localStorage.getItem('nc4.theme')||''}catch{}
 if(!/^(light|dark)$/.test(look))look=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'
 root.dataset.theme=look
 document.querySelector('meta[name="theme-color"]').content=look==='dark'?'#071e16':'#f8f8f1'
 function receive(){
   return new Promise((resolve,reject)=>{
     if(!opener||!trusted)return reject(Error('preview'))
     const source=opener
     const timeout=setTimeout(()=>{removeEventListener('message',read);reject(Error('timeout'))},19000)
     function read(e){
       if(e.source!==source||e.origin!==from||e.data?.type!=='nc-download-preview')return
       clearTimeout(timeout)
       removeEventListener('message',read)
       if(!e.data.content||typeof e.data.content!=='object'||!e.data.assets)return reject(Error('data'))
       resolve({content:e.data.content,assets:e.data.assets})
     }
     addEventListener('message',read)
     source.postMessage({type:'nc-download-ready'},from)
   })
 }
 async function live(){
   // The preview origin of a hosted build must never write real statistics.
   const controller=new AbortController()
   const timeout=setTimeout(()=>controller.abort(),8000)
   try{
     const r=await fetch(service+'?live=1',{
       method:'GET',credentials:'omit',mode:'cors',redirect:'error',cache:'no-store',signal:controller.signal
     })
     if(!r.ok)throw Error('service')
     const value=await r.json()
     if(!value||typeof value!=='object'||Array.isArray(value))throw Error('data')
     return {content:value}
   }catch{return {content:{},offline:true}}
   finally{clearTimeout(timeout)}
 }
 function status(text,action){
   const note=document.createElement('aside')
   note.className='nc-status'
   note.setAttribute('role','status')
   note.append(text)
   if(action){
     const a=document.createElement('a')
     a.href=site+'/'
     a.textContent='فتح النسخة المنشورة'
     note.append(a)
   }else{
     const button=document.createElement('button')
     button.type='button';button.textContent='إغلاق'
     button.onclick=()=>note.remove()
     note.append(button)
   }
   document.body.append(note)
 }
 const seen=new Set()
 const id=globalThis.crypto?.randomUUID?.()
 const device=/Android/i.test(navigator.userAgent)?'android':/iPhone|iPod|iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'ios':'web'
 function count(event){
   if(!id||preview||!publicView||!['visit','access'].includes(event)||seen.has(event)||root.hasAttribute('data-still'))return
   seen.add(event)
   fetch(service,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',keepalive:true,
     headers:{'content-type':'application/json'},body:JSON.stringify({event,id,device})
   }).catch(()=>{})
 }
 const media=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|jpg|webp|mp4)$/
 function asset(name,links){
   if(typeof name!=='string'||!media.test(name))return null
   if(!preview)return service+'?media='+name
   try{
     const u=new URL(links[name])
     const p=u.searchParams
     if(u.origin!==from||u.pathname!=='/api/download-page'||u.username||u.password
       ||p.get('media')!==name||!p.get('ticket')||!p.get('until'))return null
     return u.href
   }catch{return null}
 }
 function load(urls){
   return Promise.all(urls.map(url=>new Promise((resolve,reject)=>{
     const script=document.createElement('script')
     script.async=false
     script.src=url
     script.onload=resolve;script.onerror=reject
     document.head.append(script)
   })))
 }
 // The opening needs one large picture. It is asked for once the page's own files are in, while the content is still on its
 // way, and only on a connection that can bring it in time: under 2.4 Mbps the page opens at once, without an opening that
 // would play before its flower arrives.
 const weak=Number(navigator.deviceMemory||8)<=2||Number(navigator.hardwareConcurrency||8)<=2
 const stored=(area,key)=>{try{return window[area].getItem('nc4.'+key)}catch{return null}}
 const opened=!preview&&!!stored('sessionStorage','intro')
 let asked=false,quick=true,leaf=null,watch=0,unwanted=false
 function forecast(){
   // Only the time in which something was arriving counts, so a distant server does not pass for a slow connection.
   let size=0,busy=0,until=0
   for(const e of performance.getEntriesByType('resource').filter(e=>e.transferSize&&e.responseStart).sort((a,b)=>a.responseStart-b.responseStart)){
     size+=e.transferSize
     busy+=Math.max(0,e.responseEnd-Math.max(until,e.responseStart))
     until=Math.max(until,e.responseEnd)
   }
   return size<6e4||size/busy>=300
 }
 function ask(){
   if(asked)return
   asked=true;clearInterval(watch)
   quick=forecast()
   if(!quick||weak||opened||unwanted||location.hash&&location.hash!=='#home'||navigator.connection?.saveData||matchMedia('(prefers-reduced-motion: reduce)').matches
     ||!preview&&(stored('localStorage','lite')==='true'||stored('localStorage','calm')==='on'))return
   leaf=new Image();leaf.fetchPriority='low';leaf.src='assets/leaf-atlas.webp'
 }
 ready.then(()=>{
   const files=Array.from(document.querySelectorAll('link[data-page-script]'),el=>el.href)
   if(!asked)watch=setInterval(()=>{if(files.every(url=>performance.getEntriesByName(url).length))ask()},60)
 })
 const releases=()=>import('./releases.js?v=account-6').then(m=>m.downloadReleases()).catch(()=>null)
 const initial=preview?receive():live()
 const delayed=preview?null:setTimeout(async()=>{
   await ready
   const wait=document.getElementById('nc-wait')
   if(!wait||!root.hasAttribute('data-connecting'))return
   const hint=document.createElement('p')
   hint.textContent='عم نحمّل آخر تحديث للصفحة. فيك تفتحي تطبيقك مباشرة.'
   const account=document.createElement('a')
   account.href='https://web.nature-care.net/?download=account'
   account.textContent='افتحي تطبيقك'
   wait.append(hint,account)
 },2600)
 Promise.all([ready,initial]).then(async([,{content,assets={},offline}])=>{
   if(content.intro===false||content.flower==='static'){unwanted=true;if(leaf)leaf.src='';leaf=null}
   window.NCPage=Object.freeze({weak,opened,get quick(){ask();return quick},get leaf(){ask();return leaf},content,asset:key=>asset(key,assets),preview,count,get releases(){return releases()}})
   if(preview){
     root.dataset.preview=''
     document.title='معاينة المسوّدة · NatureCare'
     status('معاينة خاصة · لم تُنشر هذه التعديلات',false)
   }
   if(content.motion==='reduced')root.dataset.motion='reduced'
   if(content.sound===false)root.dataset.silent=''
   if(content.flower==='static')root.dataset.fixedFlower=''
   const files=Array.from(document.querySelectorAll('link[data-page-script]'),el=>el.href)
   await load(files)
   if(!window.NC||!window.NCConfig||!window.NC.access)throw Error('init')
   clearTimeout(delayed)
   const wait=document.getElementById('nc-wait')
   root.dataset.parting=''
   delete root.dataset.connecting
   try{if(wait)await window.NC.part(wait)}catch{}
   wait?.remove()
   delete root.dataset.parting
   if(offline)status('الاتصال ضعيف. عم نعرض النسخة الأساسية، ومنتأكّد من توفر التطبيق عند الدخول.',false)
 }).catch(async()=>{
   clearTimeout(delayed)
   await ready
   delete root.dataset.connecting
   root.dataset.unavailable=''
   const wait=document.getElementById('nc-wait')
   if(!wait)return
   wait.replaceChildren()
   const h=document.createElement('h1')
   h.textContent=preview?'تعذّر استلام المسوّدة':'ما اكتمل تحميل الصفحة'
   const p=document.createElement('p')
   p.textContent=preview?'ارجع للوحة الإدارة وافتح المعاينة منها من جديد.':'جرّبي تحديث الصفحة أو تابعي إلى حسابك.'
   const a=document.createElement('a')
   a.href=preview?site+'/':'https://web.nature-care.net/?download=account'
   a.textContent=preview?'فتح النسخة المنشورة':'افتحي تطبيقك'
   wait.append(h,p,a)
 })
})()
