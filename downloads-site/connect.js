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
   window.NCPage=Object.freeze({content,asset:key=>asset(key,assets),preview,count,get releases(){return releases()}})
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
   delete root.dataset.connecting
   document.getElementById('nc-wait')?.remove()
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
