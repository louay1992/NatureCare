/* NatureCare · first order journey. No API, account, commerce, invite or messaging calls. */
(() => {
  'use strict'
  const host = document.getElementById('order'), nc = window.NC
  if (!host || !nc) return
  const $ = (selector, root=host) => root.querySelector(selector)
  const all = (selector, root=host) => [...root.querySelectorAll(selector)]
  const money = value => '<bdi class="ncj-money"><span dir="ltr">'+value.toLocaleString('en-US')+'</span> ل.س</bdi>'
  const sizes = ['مربّع','طولي','ستوري']
  const {offers,plans,bands}=/*catalogue*/{"offers":[{"img":"avocado","name":"ستيك ماسك تنظيف البشرة بالأفوكادو من GEGEMOON","tag":"تنظيف","line":"لمسة خضرا لبشرتك","plate":0,"cost":473,"cap":236,"box":[79,72,322,348]},{"img":"sun","name":"واقي الشمس vichy للبشرة الحساسة ٥٠ مل","tag":"شمس","line":"لنهارك تحت الشمس","plate":1,"cost":1103,"cap":450,"box":[106,60,268,360]},{"img":"retinol","name":"سيروم الريتنول من COSRX الكورية","tag":"سيروم","line":"قطرة من روتينك","plate":4,"cost":1512,"cap":553,"box":[48,88,384,332]},{"img":"rosemary","name":"شامبو اكليل الجبل و النعنع - M.E","tag":"شعر","line":"وقت العناية بشعرك","plate":0,"cost":945,"cap":405,"box":[164,36,152,384]},{"img":"toner","name":"تونر بيتا بانثينول سام باي مي 150مل","tag":"تنظيف","line":"خطوة لبشرتك","plate":3,"cost":1701,"cap":600,"box":[184,29,112,391]},{"img":"routine","name":"مجموعة العناية المتكاملة للبشرة سام باي مي ( 4 قطع )","tag":"مجموعات","line":"مجموعة لروتينك","plate":5,"cost":1796,"cap":624,"box":[47,89,386,331]},{"img":"moisture","name":"كريم الريتينول بتركيز 0.3 من COSRX","tag":"كريمات","line":"لحظة عناية إلك","plate":2,"cost":945,"cap":405,"box":[95,65,290,355]},{"img":"anthelios","name":"واقي الشمس ANTHELIOS للبشرة الدهنية من لاروشيه","tag":"شمس","line":"قبل ما تطلعي","plate":7,"cost":1260,"cap":490,"box":[167,35,146,385]}],"plans":{"amount":[{"name":"ربح خفيف","limits":[1000,2000,3000,4000,5000],"values":[60,100,130,160,190,230]},{"name":"ربح متوسط","limits":[1000,2000,3000,4000,5000],"values":[100,180,250,320,390,480]},{"name":"ربح أعلى","limits":[1000,2000,3000,4000,5000],"values":[140,230,320,410,500,600]}],"percent":[{"name":"بيع أسرع","limits":[1000,2000,3000,4000,5000],"values":[8,7,6,5,4,3]},{"name":"توازن","limits":[1000,2000,3000,4000,5000],"values":[12,11,10,9,8,7]},{"name":"ربح أعلى","limits":[1000,2000,3000,4000,5000],"values":[18,16,14,12,10,9]}]},"bands":[[500,50,100],[1000,35,60],[2000,25,45],[3000,20,35],[5000,15,25],[10000,12,20],[null,10,15]]}/*end-catalogue*/
  function results(item,mode){
    return plans[mode].map(plan=>{
      const i=plan.limits.findIndex(limit=>item.cost<=limit)
      const rate=plan.values[i<0?plan.limits.length:i]
      const raw=mode==='percent'?Math.round(item.cost*rate/100):rate
      return {name:plan.name,rate,gain:Math.min(item.cap,raw)}
    })
  }
  function guidance(item,g){
    const [,soft,strong]=bands.find(([lim])=>lim==null||item.cost<=lim)
    return g*100>item.cost*strong?2:g*100>item.cost*soft?1:0
  }
  offers.forEach(item=>item.suggested=results(item,'percent')[1].gain)
  const icons = {
    search:'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm6-2 6 6',
    expand:'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm6-2 6 6M10 6v8m-4-4h8',
    trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 9v8m4-8v8',
    saved:'M5 3h14v18l-7-5-7 5z',
    bag:'M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3',
    order:'M4 6.5 12 2l8 4.5v11L12 22l-8-4.5zm0 0 8 4.5 8-4.5M12 11v11M8 4.5l8 4.5v3',
    person:'M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm-8 8a8 7 0 0 1 16 0',
    truck:'M2 17V5h12v12H8m6-9h4l4 5v4h-2M6 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 9h5m-5 3h3',
    checked:'M9 12l2 2.5 5-6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z',
    send:'M3 12 21 3l-6 18-4-7zM11 14 21 3',
    download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
    edit:'m5 15 12-12 4 4L9 19l-5 1Zm9-9 4 4M12 21h9',
    left:'M21 12H4m7-7-7 7 7 7',right:'M3 12h17m-7-7 7 7-7 7',
    play:'M7 4v16l13-8z',pause:'M8 5v14M16 5v14',
    wallet:'M20 7V4a1.5 1.5 0 0 0-1.8-1.5L5 5a2.5 2.5 0 0 0 .4 5H21v11H5a2 2 0 0 1-2-2V8m18 5h-5a2.5 2.5 0 0 0 0 5h5m-4.5-2.5h.5',
    leaf:'M4 20c1-4 6-8 10-11M7 15C1 3 17 6 20 3c0 9-3 18-13 12Z',
    cycle:'M4 11a8 8 0 1 1 2 6M4 4v7h7',close:'M6 6l12 12M18 6 6 18',
    arrow:'M6 9l6 6 6-6',done:'M5 12l4 4L19 6',
    star:'M11 3q0 8-8 8 8 0 8 8 0-8 8-8-8 0-8-8ZM19 15v6m-3-3h6',
    plus:'M12 5v14M5 12h14', minus:'M5 12h14',
    marker:'M20 9c0 6-8 13-8 13S4 15 4 9a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'
  }
  const icon = key => '<svg viewBox="0 0 24 24" class="ncj-i ncj-i-'+key+'" aria-hidden="true"><path d="'+icons[key]+'"/></svg>'
  const productImg = v => '<img src="order/'+v.img+'.webp" alt="" draggable="false" width="244" height="244">'
  const roles = ['المسوّقة','مشرفة الفريق']
  const moments = [
    {name:'التجهيز',icon:'bag',frames:['browse','newgoal'],captions:['بعرض المنتج وبحدّد سعره.','بحدّد هدف فريقي لعدد الطلبات.']},
    {name:'التوصيل',icon:'truck',frames:['orders','team'],captions:['بشوف وين صار الطلب.','بتابع عدد طلبات فريقي.']},
    {name:'التسليم',icon:'checked',frames:['wallet','finance'],captions:['براجع أرباحي بالمحفظة.','بشوف تفاصيل أرباح فريقي.']}
  ]
  const paths = [
    'M 497 225 C348 250 381 126 253 126',
    'M 747 310 C610 357 682 215 492 223'
  ]
  function device(r,i){
    const frame = moments[0].frames[i]
    return '<div class="ncj-actor" data-actor="'+i+'"><div class="ncj-frame"><img loading="lazy" width="780" height="1600" src="'+nc.esc(nc.shot(frame))+'" draggable="false" alt="واجهة '+r+' في مرحلة التجهيز"></div><div class="ncj-actor-copy"><strong>'+r+'</strong><span>'+moments[0].captions[i]+'</span></div></div>'
  }
  const journeySteps = ['رسالة الزبونة','معرض المنتجات','ساعدني في التسعير','تصاميمي','مراجعة الطلب','التوصيل','الاستلام']
  const storageKey='nc4.order.v1', galleryKey='nc4.designs.v1'
  const blank=()=>({page:0,item:0,profit:offers[0].suggested,qty:1,style:0,size:0,delivery:0,paused:false,progress:0,reply:0,items:[],bundle:false,copy:0})
  const inRange=(value,max,min=0)=>Number.isInteger(value)&&value>=min&&value<=max
  function validate(v){
    if(!v||!inRange(v.page,6)||!inRange(v.item,offers.length-1)||!inRange(v.profit,offers[v.item].cap)||!inRange(v.qty,9,1)||
       !inRange(v.style,7)||!inRange(v.copy,2)||!inRange(v.size,2)||!inRange(v.progress,100)||!inRange(v.reply,2)||!inRange(v.delivery,1)||
       !Array.isArray(v.items)||v.items.length>4||v.items.some(r=>!r||!inRange(r.i,offers.length-1)||!inRange(r.g,offers[r.i].cap)||!inRange(r.n,9,1))||
       new Set(v.items.map(r=>r.i)).size!==v.items.length)return null
    if(v.page>2&&v.items.length===4&&!v.items.some(r=>r.i===v.item))return null
    if(v.page>=4&&!v.items.some(r=>r.i===v.item&&r.n===v.qty&&r.g===v.profit))return null
    const clean=blank()
    for(const key of ['page','item','profit','qty','style','size','delivery','progress','reply','copy'])clean[key]=v[key]
    clean.items=v.items.map(({i,n,g})=>({i,n,g}));clean.bundle=v.bundle===true;clean.paused=clean.page===5&&clean.progress<100
    return clean
  }
  const snapshot=v=>JSON.parse(JSON.stringify(v))
  let storyEntry=null
  let draft=blank(),started=false,saved=true,beforeAd=null,library=[],savedLibrary=true,trash=null
  let query='',tag='الكل',view='',mode='percent',priceMode='profit',warningAck=false,zoom=1,designIndex=-1
  try{
    const prior=validate(JSON.parse(localStorage.getItem(storageKey)))
    if(prior){draft=prior;started=true}
  }catch{}
  try{
    const values=JSON.parse(localStorage.getItem(galleryKey))
    if(Array.isArray(values))library=values.slice(0,8).map(validate).filter(Boolean)
  }catch{}
  const current=()=>offers[draft.item]
  const price=()=>current().cost+draft.profit
  const fee=()=>draft.delivery?100:50
  const checkpoint=()=>draft.page===6?2:draft.page===5?1:0
  const row=()=>({i:draft.item,n:draft.qty,g:draft.profit})
  const basket=()=>[...draft.items.filter(r=>r.i!==draft.item),row()]
  const gains=(list=basket())=>list.reduce((s,r)=>s+r.n*r.g,0)
  const subtotal=(list=basket())=>list.reduce((s,r)=>s+r.n*(offers[r.i].cost+r.g),0)
  const pieces=list=>list.reduce((s,r)=>s+r.n,0)
  const pieceLabel=n=>n===1?'قطعة واحدة':n===2?'قطعتان':n<=10?n+' قطع':n+' قطعة'
  const full=()=>draft.items.length>=4&&!draft.items.some(r=>r.i===draft.item)
  const selectItem=i=>{
    const item=draft.items.find(r=>r.i===i)
    draft.item=i;draft.qty=item?.n??1;draft.profit=item?.g??(storyEntry&&i===0?storyEntry.gain:current().suggested)
    draft.style=current().plate;draft.copy=0
    warningAck=false;priceMode='profit'
  }
  function commit(){
    if(full()){nc.toast('فيك تجمعي ٤ منتجات. احذفي واحد قبل الإضافة.','error');return false}
    draft.items=basket();return true
  }
  const restoreEntry=()=>{
    if(beforeAd){draft=beforeAd;beforeAd=null;summary()}
  }
  function stashLibrary(){
    try{localStorage.setItem(galleryKey,JSON.stringify(library));savedLibrary=true}catch{savedLibrary=false}
  }
  const adjustQty=(num)=>Math.max(1,Math.min(9,num))
  let moment=0, actor=0, clock=0, visible=false, playing=!nc.reduced(), modal=null, flight=0, editReturn=null, mediaVersion=0, chapterActive=false
  const allowMotion=()=>!nc.reduced()&&!document.hidden
  const motion=(element,frames,duration=380,delay=0)=>allowMotion() && element?.animate?.(frames,{duration,delay,easing:'cubic-bezier(.2,.86,.25,1)',fill:'backwards'})
  host.setAttribute('aria-labelledby','ncj-heading')
  host.innerHTML=`<div class="nc-wrap ncj-wrap">
    <div class="ncj-intro">
      <div><h2 id="ncj-heading">طلب واحد، <em>من شاشتين</em></h2>
      <p>تابعي رحلة الطلب من أول رسالة لحدّ ما يوصل الربح للمحفظة.</p></div>
      <div class="ncj-resume"><button class="nc-primary" data-j="begin"></button><span class="ncj-reminder"></span></div>
    </div>
    <div class="ncj-hero" role="group" aria-label="متابعة الطلب على أجهزة الفريق">
     <div class="ncj-moments">
      ${moments.map((m,i)=>'<button type="button" data-stage="'+i+'" aria-pressed="'+(i===0)+'">'+icon(m.icon)+'<span>'+m.name+'</span></button>').join('')}
      <button type="button" class="ncj-replay" data-j="play"></button>
     </div>
     <div class="ncj-devices">
       <svg class="ncj-line" aria-hidden="true" viewBox="0 0 1000 450" preserveAspectRatio="none">${paths.map(path=>'<path d="'+path+'"/>').join('')}</svg>
       <span class="ncj-route ncj-r1" aria-hidden="true">${icon('order')}</span><span class="ncj-route ncj-r2" aria-hidden="true">${icon('checked')}</span>
       <aside class="ncj-shared" aria-hidden="true"><div class="ncj-shelf">${productImg(current()).replace('<img','<img loading="lazy"')}</div><b></b><span></span></aside>
       ${roles.map(device).join('')}
     </div>
     <div class="ncj-arrows"><button aria-label="الجهاز السابق" data-person="-1">${icon('right')}</button><button aria-label="الجهاز التالي" data-person="1">${icon('left')}</button></div>
     <div class="ncj-dots" aria-label="واجهة الجهاز">${roles.map((role,i)=>'<button aria-label="عرض جهاز '+role+'" data-focus="'+i+'"><i></i></button>').join('')}</div>
     <span class="ncj-sr" aria-live="polite"></span>
    </div>
    <span class="ncj-caption">لقطات من التطبيقات ببيانات تجريبية. كل حساب بيشوف أدواته حسب صلاحياته.</span>
  </div>`
  const narrow=matchMedia('(max-width: 720px)')
  const cross=()=>{
    all('.ncj-actor').forEach((node,i)=>{
      const distance=(i-actor+2)%2
      node.dataset.distance=distance
      node.setAttribute('aria-hidden',String(narrow.matches&&distance!==0))
      $('.ncj-dots [data-focus="'+i+'"]').setAttribute('aria-pressed',String(i===actor))
    })
  }
  narrow.addEventListener?.('change',cross)
  function summary(){
    const btn = $('[data-j="begin"]')
    const complete = started && draft.page===6
    btn.innerHTML = icon(complete?'wallet':started?'play':'bag')+'<span>'+(complete?'شوفي النتيجة':started?'كمّلي طلبك':'جرّبي أول طلب إلك')+'</span>'+icon('left')
    const desc = $('.ncj-reminder')
    const tip=complete?'ربح تجريبي '+money(gains()):started?journeySteps[draft.page]+' · '+(saved?'محفوظ بهالجهاز':'متاح بهالجلسة'):'تجربة مجانية بلا طلب حقيقي'
    desc.innerHTML=tip
    const pic=$('.ncj-shelf img')
    if(pic.getAttribute('src')!=='order/'+current().img+'.webp')pic.src='order/'+current().img+'.webp'
    $('.ncj-shared b').textContent=basket().length>1?'اختيارات نور':current().name
    drawProduct()
  }
  function save(){
    // Sync the gain for one product, never the training basket or an existing order.
    if(storyEntry){
      const gain=draft.item===0?draft.profit:draft.items.find(x=>x.i===0)?.g
      if(inRange(gain,offers[0].cap))storyEntry.gain=gain
      return
    }
    // A standalone design can be abandoned without replacing an earlier order.
    if(beforeAd)return
    started=true
    try{localStorage.setItem(storageKey,JSON.stringify(draft));saved=true}catch{saved=false}
    summary()
  }
  function drawProduct(){
    const phases=['قبل التوصيل','مع التوصيل','ربح المسوّقة']
    const costs=[subtotal(),subtotal()+fee(),gains()]
    $('.ncj-shared>span').innerHTML=phases[moment]+' · '+money(costs[moment])
  }
  function cycle(){
    clearTimeout(clock)
    const paused=modal?.open||!visible||document.hidden
    const play=$('[data-j="play"]')
    play.innerHTML=icon(playing?'pause':'play')
    play.setAttribute('aria-label',playing?'إيقاف عرض المراحل':'تشغيل عرض المراحل')
    if(playing&&!paused)clock=setTimeout(()=>{
      if(nc.reduced()){playing=false;cycle();return}
      advanceMoment((moment+1)%3)
    },5900)
    host.classList.toggle('ncj-run',!!(!paused&&playing&&allowMotion()))
  }
  function advanceMoment(i,announce=false){
    moment=i
    drawProduct()
    motion($('.ncj-shelf img'),[{rotate:'-5deg',translate:'0 9px',scale:.93},{rotate:'0deg',translate:'0 0',scale:1}],600)
    const m=moments[i]
    all('[data-stage]').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)))
    all('.ncj-actor').forEach((a,n)=>{
      const next=nc.shot(m.frames[n]), shot=$('.ncj-frame img',a),label=$('.ncj-actor-copy span',a)
      if(shot.getAttribute('src')!==next)shot.src=next
      shot.alt='واجهة '+roles[n]+' في مرحلة '+m.name
      label.textContent=m.captions[n]
      motion(shot,[{transform:'translateY(4%) scale(.96)',opacity:.62},{transform:'none',opacity:1}],530,80*n)
      motion(label,[{opacity:.35,transform:'translateY(6px)'},{opacity:1,transform:'none'}],420,100*n)
    })
    all('.ncj-route').forEach((r,n)=>{
      r.innerHTML=icon(n===0?m.icon:'checked')
      motion(r,[{translate:'22px -8px',scale:.77},{translate:'0 0',scale:1}],490,80+180*n)
    })
    if(announce)$('.ncj-sr').textContent=m.name+'، '+roles[actor]+'، '+m.captions[actor]
    cycle()
  }
  function focusPhone(index,silent=false){
    actor=(index+2)%2
    playing=false
    cross();cycle()
    $('.ncj-sr').textContent=roles[actor]+'، '+moments[moment].captions[actor]
    if(!silent)nc.fx('swipe')
  }
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting
      if(visible&&!chapterActive){
        chapterActive=true
        all('.ncj-frame img').forEach((node,i)=>motion(node,[{opacity:.5,transform:'translateY(10%)'},{opacity:1,transform:'none'}],700,i*90))
      }
      cycle()
    },{rootMargin:'0px 0px -10% 0px'})
    observer.observe($('.ncj-hero'))
  }else visible=true
  host.addEventListener('click',e=>{
    const btn=e.target.closest('button')
    if(!btn)return
    const d=btn.dataset
    if('stage' in d){playing=false;advanceMoment(+d.stage,true);nc.fx(['parcel','send','courier'][+d.stage]||'tab')}
    if('focus' in d)focusPhone(+d.focus)
    if('person' in d)focusPhone(actor+Number(d.person))
    if(d.j==='play'){
      if(nc.reduced()){
        advanceMoment((moment+1)%3,true)
        nc.toast('التنقّل يدوي مع تقليل الحركة')
      }else{
        playing=!playing
        if(playing)advanceMoment((moment+1)%3)
        else cycle()
      }
    }
    if(d.j==='begin')nc.startOrder()
  })
  let swipe=null
  const deck=$('.ncj-devices')
  deck.addEventListener('pointerdown',e=>{
    if(!narrow.matches||!e.isPrimary)return
    swipe=[e.clientX,e.clientY]
    deck.setPointerCapture?.(e.pointerId)
  })
  deck.addEventListener('pointercancel',()=>swipe=null)
  deck.addEventListener('pointerup',e=>{
    if(!swipe)return
    const x=e.clientX-swipe[0],y=e.clientY-swipe[1]
    swipe=null
    if(Math.abs(x)>25&&Math.abs(x)>Math.abs(y))focusPhone(actor+(x>0?1:-1))
  })
  summary();cross();cycle();if(started)advanceMoment(checkpoint())
  function option(name,value,selected,label,hint=''){
    return '<button type="button" data-choice="'+name+'" data-value="'+value+'" aria-pressed="'+(value===selected)+'"><span>'+label+'</span>'+(hint?'<small>'+hint+'</small>':'')+'</button>'
  }
  const replies=[
    ['عرض الخيارات','أهلين نور! في ماسك وسيروم وواقي شمس. ببعتلك صورة مع السعر؟','إي يا ريت، رح أطلب قطعة إذا عجبني العرض.'],
    ['سؤال عن الميزانية','أهلين نور! شو الميزانية اللي ببالك للقطعة؟','بحدود ٥٥٠ ليرة قبل التوصيل. شو رأيك بالماسك؟'],
    ['سؤال عن التوصيل','أهلين نور! بدّك الطلب مستعجل؟ في توصيل إكسبريس.','إي يا ريت، خلّيه إكسبريس وفرجيني شو عندك.']
  ]
  function chat(){
    const selected=replies[draft.reply]
    return `<div class="ncj-chat">
      <div class="ncj-chat-head"><i>${icon('person')}</i><div><b>نور</b><span>زبونة افتراضية</span></div><span>محادثة تدريبية</span></div>
      <div class="ncj-thread">
        <span>اليوم</span>
        <div class="ncj-msg">مرحبا، بدي منتج للعناية بالبشرة. شو عندك؟<time>١١:٠٥</time></div>
        <div class="ncj-msg ncj-out"><span>${selected[1]}</span><time>١١:٠٦ ${icon('done')}</time></div>
        <div class="ncj-msg ncj-in"><span aria-live="polite">${selected[2]}</span><time>١١:٠٧</time></div>
      </div>
    </div>
    <div class="ncj-quick" role="group" aria-label="غيّري ردّك على نور">
      ${replies.map(([name],i)=>option('reply',i,draft.reply,name)).join('')}
    </div>
    <div class="ncj-help">${icon('leaf')}<span>جرّبي ردّ مختلف. ما رح نراسل حدا ولا نخصم أي مبلغ.</span></div>`
  }
  function reply(index){
    const [,sent,answer]=replies[index]
    const message=$('.ncj-out',modal), response=$('.ncj-in',modal)
    $('span',message).textContent=sent
    $('span',response).textContent=answer
    ;[message,response].forEach((node,n)=>{
      node.getAnimations().forEach(a=>a.cancel())
      motion(node,[{opacity:0,translate:(n?12:-12)+'px 0',scale:.95},{opacity:1,translate:'0 0',scale:1}],330,260*n)
    })
    if(index===1)selectItem(0)
    draft.delivery=index===2?1:0
  }
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[\u064B-\u065Fـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه')
  const categories=['الكل',...new Set(offers.map(x=>x.tag))]
  function shelf(){
    const terms=normalize(query).trim().split(/\s+/)
    return offers.map((o,i)=>{
      if((tag!=='الكل'&&o.tag!==tag)||!terms.every(t=>normalize(o.name+' '+o.tag).includes(t)))return ''
      const line=draft.items.find(r=>r.i===i)
      return `<article class="ns-product" data-product="${i}">
        <button data-choice="item" data-value="${i}" aria-pressed="${draft.item===i}">
          <span class="ns-shot" style="--scene:url(order/plate-${o.plate}.webp)">${productImg(o)}
            <i>${icon('done')}</i>${line?'<small>'+icon('bag')+' '+line.n+'</small>':''}
          </span>
          <b dir="auto">${nc.esc(o.name)}</b><strong>${money(o.cost)}</strong>
        </button>
        <button data-zoom="${i}" aria-label="تكبير صورة ${nc.esc(o.name)}">${icon('expand')}</button>
      </article>`
    }).join('')||`<div class="ns-empty">${icon('search')}<b>ما لقينا منتج مطابق.</b><button class="ncj-link" data-clear>اعرضي الكل</button></div>`
  }
  function picker(){
    return `<div class="ns-tools"><label>${icon('search')}<input type="search" autocomplete="off" id="ns-search" aria-label="بحث في المعرض" placeholder="ابحثي باسم المنتج" value="${nc.esc(query)}"></label>
      <button data-basket>${icon('bag')} سلّتي <b>${pieces(draft.items)}</b></button></div>
      <div class="ns-tabs" role="group" aria-label="تصفية التصنيفات">${categories.map((x,i)=>'<button data-tag="'+i+'" aria-pressed="'+(x===tag)+'">'+x+'</button>').join('')}</div>
      <div class="ns-sub"><span>${draft.reply===1?'ميزانية نور ٥٥٠ ل.س للقطعة':'قبل ربحك والتوصيل'}</span><span>٨ منتجات من المعرض</span></div>
      <div class="ns-grid">${shelf()}</div>
      <div class="ncj-help">${icon('leaf')}<span>الصور من المعرض. نحسب سعر التجربة بهامش فريق ٥٪ من لقطة ١٩ كانون الأول ٢٠٢٦. الأسعار والتوفّر بيتحدّدوا بالتطبيق.</span></div>`
  }
  function refreshShelf(){
    const grid=$('.ns-grid',modal);grid.innerHTML=shelf()
    all('[data-tag]',modal).forEach(b=>b.setAttribute('aria-pressed',String(categories[b.dataset.tag]===tag)))
    const empty=!$('.ns-product',grid)
    $('[data-go]',modal).disabled=empty
    const pick=$('[data-choice="item"]',grid)
    if(pick&&!$('[data-choice="item"][aria-pressed=true]',grid)){
      selectItem(+pick.dataset.value);pick.setAttribute('aria-pressed','true')
    }
    refreshPick()
    motion(grid,[{opacity:.3,translate:'0 7px'},{opacity:1,translate:'none'}],260)
  }
  function refreshPick(){
    const b=$('[data-go]',modal)
    const canSelect=!!$('.ns-product',modal)
    b.disabled=!canSelect||full()
    b.innerHTML=!canSelect?'اختاري منتجًا':full()?'السلة مكتملة':productImg(current())+'<span>حدّدي الربح</span>'+icon('left')
    if(editReturn===null)save()
  }
  function quantity(n,idx=''){
    return `<div class="ns-qty"><button data-qty="1" data-line="${idx}" aria-label="زيادة الكمية" ${n>=9?'disabled':''}>${icon('plus')}</button><b>${n}</b><button data-qty="-1" data-line="${idx}" aria-label="تخفيض الكمية" ${n===1?'disabled':''}>${icon('minus')}</button></div>`
  }
  function lineList(list){
    return list.map(r=>`<div class="ns-line">
      ${productImg(offers[r.i])}
      <div><b>${nc.esc(offers[r.i].name)}</b>
        <span>${money(offers[r.i].cost+r.g)} × ${r.n} · ربحك ${money(r.g*r.n)}</span>
        <div>${quantity(r.n,r.i)}
          <button data-price="${r.i}" class="ncj-link">تعديل</button><button data-remove="${r.i}" aria-label="حذف ${nc.esc(offers[r.i].name)}">${icon('trash')}</button>
        </div>
      </div></div>`).join('')
  }
  function bagView(){
    const lines=draft.items
    return `<div class="ncj-split"><b>حتى ٤ منتجات مختلفة</b><small>٩ قطع لكل منتج</small></div>
      ${trash?.line?'<button class="ncj-link" data-undo-line>'+icon('cycle')+' تراجعي عن الحذف</button>':''}
      ${lines.length?lineList(lines)+`<div class="ncj-total"><span>قبل التوصيل</span><strong>${money(subtotal(lines))}</strong></div><div class="ncj-row"><span>ربحك من السلة</span>${money(gains(lines))}</div>`:'<div class="ns-empty">'+icon('bag')+'<b>سلّتك فاضية</b><p>اختاري منتج وحدّدي الربح لتضيفيه.</p></div>'}`
  }
  function viewPhoto(){
    const p=offers[photo]
    return `<div class="ns-photo"><figure><img draggable="false" src="order/${p.img}-hd.webp" alt="${nc.esc(p.name)}"></figure>
      <div class="ns-sub"><b>${nc.esc(p.name)}</b>${money(p.cost)}</div>
      <div class="ns-scale"><button aria-label="تكبير" data-scale="1">${icon('plus')}</button><input id="ns-scale" type="range" min="1" max="3" step=".25" value="1" aria-label="تكبير صورة المصدر"><button aria-label="تصغير" data-scale="-1">${icon('minus')}</button></div>
      <small>كبّري الصورة ومرّري داخلها لمشاهدة تفاصيل العبوة.</small></div>`
  }
  function scalePhoto(v){
    const figure=$('.ns-photo figure',modal),img=$('img',figure)
    zoom=Math.max(1,Math.min(3,v));$('#ns-scale',modal).value=zoom
    img.style.width=img.style.height=100*zoom+'%'
    figure.scrollLeft=(figure.scrollWidth-figure.clientWidth)/2;figure.scrollTop=(figure.scrollHeight-figure.clientHeight)/2
  }
  function selected(change,small=false){
    const item=current()
    return `<div class="ncj-selected"><button data-zoom="${draft.item}" aria-label="تكبير صورة المنتج">${productImg(item)}</button><div><b>${nc.esc(item.name)}</b><small>${small?'سعر القطعة ':'سعر الشركة '}${money(small?price():item.cost)}</small></div><button data-edit="1" class="ncj-link" aria-label="تغيير المنتج">${icon('edit')}${change}</button></div>`
  }
  function planButtons(){
    return results(current(),mode).map((r,k)=>`<button data-plan="${k}" aria-pressed="${draft.profit===r.gain}">
      <b>${r.name}</b><small>ربح ${r.gain}${mode==='percent'?' · '+r.rate+'٪':''}</small><strong>${money(current().cost+r.gain)}</strong></button>`).join('')
  }
  function pricing(){
    const item=current()
    return `${selected('تغيير')}
      <div class="ns-compare">
       <div class="ncj-split"><b>${icon('star')} ساعدني</b>
       <div class="ns-choice">${['percent','amount'].map((v,i)=>'<button data-mode="'+v+'" aria-pressed="'+(v===mode)+'">'+['نسبة','مبلغ'][i]+'</button>').join('')}</div></div>
       <div class="ns-plans">${planButtons()}</div>
       <small id="ns-near"></small>
      </div>
      <div class="ncj-price-box">
        <div class="ns-choice"><button data-field="profit" aria-pressed="${priceMode==='profit'}">ربح القطعة</button><button data-field="price" aria-pressed="${priceMode==='price'}">سعر البيع</button></div>
        <div class="ncj-value">
        <button aria-label="زيادة عشر ليرات" data-amount="10">${icon('plus')}</button>
        <div dir="rtl"><input id="ncj-profit" aria-label="${priceMode==='price'?'سعر البيع':'ربح القطعة'}" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="10" value="${priceMode==='price'?price():draft.profit}" aria-describedby="ncj-limits ncj-problem"><span>ل.س</span></div>
        <button aria-label="تخفيض عشر ليرات" data-amount="-10">${icon('minus')}</button>
        </div>
        <input type="range" min="0" max="${item.cap}" step="1" id="ncj-slider" aria-label="حرّكي لتحديد الربح" value="${draft.profit}">
        <div id="ncj-limits"><span>ربح صفر</span><span>سقف الربح ${money(item.cap)}</span></div>
        <div class="ncj-problem" id="ncj-problem" role="status"></div>
        <label class="ns-warning" hidden><input type="checkbox" id="ns-check">راجعتُ السعر وبدي إبقاء الربح.</label>
      </div>
      <div class="ns-purchase"><div class="ns-units">${quantity(draft.qty)}</div><span id="ns-maths"></span></div>
      <div class="ncj-total"><span>قبل التوصيل</span><strong></strong></div>
      <button class="ncj-link ns-more" data-again>${icon('bag')} ضيفي للسلّة وكمّلي تسوّق</button>`
  }
  function syncPrice(){
    const d=modal,field=$('#ncj-profit',d),raw=field.value.trim(),p=current(),base=priceMode==='price'?p.cost:0
    const value=Number(raw.replace(/[٠-٩۰-۹]/g,a=>String(a.charCodeAt(0)%16)))-base
    const invalid=!raw||!/^[0-9٠-٩۰-۹]+$/.test(raw)||value<0||value>p.cap
    const problem=$('#ncj-problem',d),level=guidance(p,value)
    const warning=!invalid&&level===2
    const stop=invalid||full()||(warning&&!warningAck)
    field.setAttribute('aria-invalid',String(invalid))
    problem.classList.toggle('ncj-above',!invalid)
    problem.textContent=invalid?'اكتبي عددًا صحيحًا بين '+base+' و'+(base+p.cap)+' بلا فواصل.':full()?'وصلتي لأربع منتجات. احذفي منتج قبل الإضافة.':''
    $('.ns-warning',d).hidden=!warning
    $('#ns-check',d).checked=warningAck&&warning
    $('[data-go]',d).disabled=stop
    $('[data-again]',d).disabled=stop
    const near=$('#ns-near',d);near.textContent=''
    if(!invalid){
      draft.profit=value
      const closest=results(p,mode).sort((a,b)=>Math.abs(a.gain-value)-Math.abs(b.gain-value))[0]
      near.textContent=(closest.gain===value?'خطّتك ':'الأقرب ')+closest.name+' · '+
        (closest.gain===value?'السعر للقطعة قبل التوصيل':'فرق الربح '+Math.abs(closest.gain-value)+' ل.س للقطعة')
      const messages=[]
      if(draft.reply===1&&price()>550)messages.push('فوق ميزانية نور بـ '+(price()-550)+' ل.س للقطعة.')
      if(level){
        const soft=bands.find(([limit])=>limit==null||p.cost<=limit)[1]
        messages.push((level===2?'راجعي الربح':'ربحك فوق المؤشّر')+' · '+Math.round(value*1000/p.cost)/10+'٪. لو اخترتِ '+soft+'٪، سعر القطعة '+(p.cost+Math.floor(p.cost*soft/100))+' ل.س.')
      }
      problem.textContent=messages.join(' ')
      $('#ncj-slider',d).value=String(value)
      $('#ncj-slider',d).setAttribute('aria-valuetext',value+' ليرة سورية')
      if(editReturn===null&&!stop)save()
    }
    all('[data-plan]',d).forEach((b,i)=>b.setAttribute('aria-pressed',String(!invalid&&results(p,mode)[i].gain===value)))
    $('[data-amount="10"]',d).disabled=!invalid&&value>=p.cap
    $('[data-amount="-10"]',d).disabled=!invalid&&value===0
    $('#ns-maths',d).innerHTML=invalid?'':`ربحك ${money(value*draft.qty)} · للقطعة ${money(price())}`
    $('.ncj-total strong',d).innerHTML=invalid?'—':money(price()*draft.qty)
  }
  function valueField(gain){
    warningAck=false
    $('#ncj-profit',modal).value=String(gain+(priceMode==='price'?current().cost:0));syncPrice()
  }
  const scene=[
    ['ورق الزيتون','#163c29','#f7f7ed',.757,559],
    ['شمس الصيف','#532709','#fffaee',.754,508],
    ['بتلات الورد','#5b1f32','#fff7f7',.742,607],
    ['صفاء الماء','#073944','#f1fbfb',.745,540],
    ['حرير الليلك','#392545','#faf5ff',.778,535],
    ['زمرّد','#07362c','#fff5db',.769,540],
    ['شريط الهدية','#70192c','#fff9f1',.72,540],
    ['ضوء المساء','#482713','#fff7ed',.726,540]
  ]
  const slogan=(r=draft)=>[r.bundle?'مع بعض أحلى':offers[r.item].line,'اختيار اليوم','لحظة عناية إلك'][r.copy]
  const adItems=()=>draft.bundle?basket():[{i:draft.item,n:1,g:draft.profit}]
  function composer(){
    if(basket().length<2)draft.bundle=false
    return `<div class="ncj-ad-head">${selected('تغيير',true)}
       <button class="ncj-link" data-edit="2">${icon('edit')} السعر</button></div>
     <div class="ncj-composer">
       <div class="ncj-art" aria-busy="true"><div class="ncj-rendered"></div><div class="ncj-media-wait" role="status"></div></div>
       <div class="ncj-format">
         ${basket().length>1?`<div class="ns-choice"><button data-bundle="0" aria-pressed="${!draft.bundle}">القطعة</button><button data-bundle="1" aria-pressed="${draft.bundle}">الباقة</button></div>`:''}
         <b>المشهد</b>
         <div class="ncj-colors">${scene.map(([s],i)=>'<button aria-label="'+s+'" title="'+s+'" data-choice="style" data-value="'+i+'" aria-pressed="'+(draft.style===i)+'"><span style="background-image:url(order/plate-'+i+'.webp)">'+icon('done')+'</span></button>').join('')}</div>
         <div class="ns-headline"><button data-title>${icon('cycle')} بدّلي العبارة</button></div>
         <b>المقاس</b>
         <div class="ncj-sizes">${sizes.map((s,i)=>option('size',i,draft.size,s,'<bdi>1080 × '+[1080,1350,1920][i]+'</bdi>')).join('')}</div>
       </div>
     </div>
     <div class="ncj-file"><button data-download class="ncj-link" disabled>${icon('download')} <span>صورة PNG</span></button>
       <button data-store class="ncj-link" disabled>${icon('saved')} ${designIndex===-1?'حفظ التصميم':'تحديث التصميم'}</button>
       <button data-library class="ncj-link">مكتبتي (${library.length})</button>
     </div>
     <small class="ncj-export-note" role="status">تجربة محليّة. ما رح ننشر شي.</small>
     ${beforeAd?'<small class="ns-resume">طلبك السابق محفوظ. إذا تابعتي بالإرسال التجريبي بيحلّ هالطلب محلّه.</small>':''}`
  }
  function designs(){
    return `<div class="ncj-split"><b>${library.length} من ٨</b><small>${savedLibrary?'التصاميم محفوظة على هالجهاز':'الحفظ لهالجلسة فقط'}</small></div>
      ${trash?.design?'<button class="ncj-link" data-undo-design>'+icon('cycle')+' تراجعي عن الحذف</button>':''}
      ${library.length?library.map((r,i)=>{
        const p=offers[r.item]
        return `<div class="ns-saved">
         <button data-load="${i}"><span class="ns-thumb" style="background-image:url(order/plate-${r.style}.webp)">${productImg(p)}</span>
          <span><b>${nc.esc(r.bundle?'باقة من '+r.items.length+' منتجات':p.name)}</b>
          <small>${sizes[r.size]} · ${scene[r.style][0]} · ${money(r.bundle?subtotal(r.items):p.cost+r.profit)}</small></span>${icon('edit')}</button>
          <button data-delete="${i}" aria-label="حذف التصميم ${i+1}">${icon('trash')}</button>
        </div>`
      }).join(''):'<div class="ns-empty">'+icon('saved')+'<b>لسّا ما حفظتي تصميم</b>اختاري المشهد والمقاس، وبعدها اضغطي «حفظ التصميم».</div>'}
      <small>فتح تصميم بيسترجع إعداداته وسلّته التجريبية.</small>`
  }
  function storeDesign(){
    if(designIndex===-1&&library.length>=8){nc.toast('وصلتي لـ٨ تصاميم. احذفي تصميم من المكتبة.','error');return}
    const data=validate({...draft,items:basket()})
    if(!data)return
    if(designIndex===-1){library.unshift(data);designIndex=0}else library[designIndex]=data
    stashLibrary()
    $('[data-library]',modal).textContent='مكتبتي ('+library.length+')'
    $('[data-store]',modal).innerHTML=icon('done')+' تحديث التصميم'
    nc.toast(savedLibrary?'حفظنا التصميم بمكتبتك على هالجهاز':'ما قدرنا نحفظ على الجهاز. متاح بهالجلسة بس.',savedLibrary?'success':'error')
    nc.fx(savedLibrary?'ok':'error')
  }
  // File origins can taint canvases. Decode the same verified pictures as in-memory assets.
  let pack=null
  function assets(){
    if(nc.orderMedia)return Promise.resolve(nc.orderMedia)
    if(!pack)pack=new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='order/ink.js'
      script.onload=()=>{script.remove();if(nc.orderMedia)resolve(nc.orderMedia);else{pack=null;reject(Error('missing pack'))}}
      script.onerror=()=>{script.remove();pack=null;reject(Error('missing pack'))}
      document.head.appendChild(script)
    })
    return pack
  }
  const fileCache=new Map()
  async function getMedia(key){
    if(fileCache.has(key))return fileCache.get(key)
    const files=await assets()
    if(!files[key])throw Error('asset')
    const asset=new Image()
    asset.src=files[key]
    await asset.decode();fileCache.set(key,asset);return asset
  }
  function paint(canvas,pics,plate,logo){
    const c=canvas.getContext('2d'),h=canvas.height,story=h===1920,square=h===1080
    const [,ink,paper,foot,cx]=scene[draft.style],dark=draft.style===5
    const top=dark?paper:ink
    const footer=h-(story?415:square?181:226),side=story?1710:square?1080:1335
    const y0=Math.round(footer-(story?143:80)-side*foot),ground=Math.round(y0+side*foot)
    c.fillStyle=paper;c.fillRect(0,0,1080,h)
    if(y0>0)c.drawImage(plate,0,0,plate.width,1,(1080-side)/2,0,side,y0)
    c.drawImage(plate,(1080-side)/2,y0,side,side)
    const fade=c.createLinearGradient(0,0,0,ground*.64)
    fade.addColorStop(0,(dark?ink:paper)+'df');fade.addColorStop(.65,(dark?ink:paper)+'6c');fade.addColorStop(1,(dark?ink:paper)+'00')
    c.fillStyle=fade;c.fillRect(0,0,1080,ground)
    function text(s,x,y,size,color=top,width=960,font='NC',weight=700){
      c.fillStyle=color;c.font=weight+' '+size+'px '+font;c.direction=font==='PF'?'ltr':'rtl'
      c.textAlign='center';c.textBaseline='middle';c.fillText(s,x,y,width)
    }
    const logoY=story?185:square?61:83
    c.drawImage(logo,389,logoY-28,56,56);text('NatureCare',579,logoY,40,top,244,'PF')
    const headline=logoY+(square?86:120)
    text(slogan(),540,headline,square?74:87)
    const detail=draft.bundle?'باقة عناية · '+pieceLabel(pieces(adItems())):current().name
    const lines=[],parts=detail.split(' ')
    let line=''
    const fontSize=square?36:40;c.font='400 '+fontSize+'px NC'
    for(const w of parts){
      if(line&&c.measureText(line+' '+w).width>898){lines.push(line);line=w}
      else line+=(line?' ':'')+w
    }
    lines.push(line)
    const base=headline+(square?79:99)
    lines.forEach((l,i)=>text(l,540,base+i*54,fontSize,top,930,'NC',400))
    const area=ground-base-lines.length*54-(story?42:22),n=pics.length
    const gap=n===2?362:n===3?263:194
    const batch=adItems()
    pics.forEach((pic,i)=>{
      const [sx,sy,w,ph]=offers[batch[i].i].box
      const scale=Math.min(area/ph,(n===1?700:gap*.96)/w,story?2.28:1.75)
      const x=n===1?540+(cx-540)*side/1080:540+(i-(n-1)/2)*gap
      const pw=w*scale,pheight=ph*scale
      c.save()
      const shadow=c.createRadialGradient(0,0,0,0,0,1)
      shadow.addColorStop(0,'rgba(39,21,3,.32)');shadow.addColorStop(1,'rgba(39,21,3,0)')
      c.translate(x,ground+3);c.scale(pw*.65,16);c.fillStyle=shadow;c.fillRect(-1,-1,2,2);c.restore()
      c.save()
      c.shadowColor='#30191228';c.shadowBlur=17;c.shadowOffsetY=13;c.shadowOffsetX=8
      c.drawImage(pic,x-(sx+w/2)*scale,ground-(sy+ph)*scale,pic.width*scale,pic.height*scale)
      c.restore()
    })
    c.fillStyle=paper;c.fillRect(0,footer,1080,h-footer)
    const y=footer+(square?64:90)
    c.beginPath();c.roundRect(55,y-43,394,86,43);c.fillStyle=ink;c.fill()
    text('راسليني للطلب',252,y,41,paper,362)
    text(subtotal(batch).toLocaleString('en-US')+' ل.س',760,y,69,ink,526)
    text('تصميم تجريبي · السعر لا يشمل التوصيل',540,y+(square?73:85),34,ink,946,'NC',400)
  }
  async function paintAd(){
    const d=modal,version=++mediaVersion
    const art=$('.ncj-art',d),output=$('.ncj-rendered',d),status=$('.ncj-media-wait',d)
    const dl=$('[data-download]',d),share=$('[data-go]',d),store=$('[data-store]',d)
    art.setAttribute('aria-busy','true');dl.disabled=true;share.disabled=true;store.disabled=true
    $('.ncj-export-note',d).textContent='تجربة محليّة. ما رح ننشر شي.'
    status.innerHTML=nc.logo(40,'loading')+'<span>عم نجهّز الصورة</span>'
    try{
      const [pics,logo,bg]=await Promise.all([
        Promise.all(adItems().map(r=>getMedia(offers[r.i].img))),
        getMedia('flower'),getMedia('plate-'+draft.style),
        document.fonts.load('700 42px NC','سعر'),document.fonts.load('700 42px PF','NatureCare'),document.fonts.load('400 42px NC','تجريبي')
      ])
      if(version!==mediaVersion||d!==modal||!d.open)return
      const canvas=document.createElement('canvas')
      canvas.width=1080;canvas.height=[1080,1350,1920][draft.size]
      canvas.setAttribute('role','img')
      canvas.setAttribute('aria-label','تصميم '+scene[draft.style][0]+'، '+adItems().map(r=>offers[r.i].name).join('، ')+' بسعر '+subtotal(adItems())+' ليرة سورية، نموذج تجريبي')
      paint(canvas,pics,bg,logo)
      output.replaceChildren(canvas)
      motion(canvas,[{opacity:.5,transform:'translateY(7px) scale(.96)'},{opacity:1,transform:'none'}],330)
      dl.disabled=false;share.disabled=false;store.disabled=false;status.textContent=''
    }catch{
      if(version!==mediaVersion||!d.open)return
      output.replaceChildren()
      status.innerHTML='<span>تعذّر تجهيز الصورة</span><button class="ncj-link" data-retry>'+icon('cycle')+' أعيدي المحاولة</button>'
      nc.fx('error');share.disabled=false;share.innerHTML='متابعة بدون صورة '+icon('left')
    }finally{
      if(version===mediaVersion){art.setAttribute('aria-busy','false');if(!dl.disabled)share.innerHTML='جرّبي الإرسال '+icon('send')}
    }
  }
  async function exportAd(){
    const d=modal, canvas=$('.ncj-rendered canvas',d), version=mediaVersion
    const btn=$('[data-download]',d),note=$('.ncj-export-note',d)
    if(!canvas||btn.disabled)return
    btn.disabled=true
    btn.innerHTML=nc.logo(24,'loading')+'<span>تجهيز الملف</span>'
    try{
      const image=await new Promise((ok,no)=>canvas.toBlob(data=>data?ok(data):no(Error()),'image/png'))
      if(version!==mediaVersion||!modal?.open||d!==modal)return
      const url=URL.createObjectURL(image)
      const link=document.createElement('a')
      link.href=url;link.download='NatureCare-sample-'+current().img+'-'+canvas.width+'x'+canvas.height+'.png'
      d.append(link)
      link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
      note.textContent='طلبنا التنزيل. راجعي ملفّاتك.'
      nc.fx('ok')
    }catch{
      if(version!==mediaVersion||!d.open)return
      note.textContent='تعذّر حفظ الصورة. جرّبي من المتصفّح.'
      nc.fx('error')
    }finally{
      if(btn.isConnected){
        btn.innerHTML=icon('download')+' صورة PNG'
        if(version===mediaVersion)btn.disabled=false
      }
    }
  }
  function review(){
    return `<div class="ncj-response">${icon('person')}<div><b>نور · محادثة تجريبية</b><span>عجبني العرض! قديش بصير المجموع مع التوصيل؟</span></div></div>
    ${trash?.line?'<button class="ncj-link" data-undo-line>'+icon('cycle')+' تراجعي عن الحذف</button>':''}
    ${lineList(draft.items)}
    <div class="ncj-bill">
      <div class="ncj-split"><strong>طريقة التوصيل</strong><button data-products class="ncj-link">${icon('plus')} منتج آخر</button></div>
      <div class="ncj-delivery">${option('delivery',0,draft.delivery,'عادي',money(50))}${option('delivery',1,draft.delivery,'إكسبريس',money(100))}</div>
      <small class="ncj-time"></small>
      <div class="ncj-row"><span>قيمة المنتجات</span>${money(subtotal())}</div>
      <div class="ncj-row"><span>أجرة التوصيل على الزبونة</span><span data-fee></span></div>
      <div class="ncj-total"><span>الإجمالي على نور</span><strong data-total></strong></div>
      <small>ربحك ${money(gains())} · التسعير والتوصيل ضمن التجربة فقط.</small>
    </div>`
  }
  function syncDelivery(){
    $('[data-fee]',modal).innerHTML=money(fee())
    $('[data-total]',modal).innerHTML=money(subtotal()+fee())
    $('.ncj-time',modal).textContent=draft.delivery?'خلال ساعتين إلى ٣ ساعات في هالمثال. الإكسبريس ضعف الأجرة.':'حسب جولة التوصيل العادية في هالمثال.'
    motion($('[data-total]',modal),[{opacity:.32,translate:'0 5px'},{opacity:1,translate:'0 0'}],235)
  }
  const route='M65 179 L113 149 Q123 142 133 150 L169 185 Q181 196 192 186 L317 81 Q327 70 340 78 L386 111 Q395 118 405 110 L445 68'
  function map(){
    return `<div class="ncj-del-track">
      <div class="ncj-split"><b>${draft.delivery?'توصيل إكسبريس':'توصيل عادي'}</b><small>مسار توضيحي</small></div>
      <svg viewBox="0 0 508 264" class="ncj-map" role="img" aria-label="مسار توضيحي من المستودع إلى الزبونة">
        <defs>
          <pattern id="ncj-town" width="86" height="67" patternUnits="userSpaceOnUse" patternTransform="rotate(-33)">
            <rect width="86" height="67" fill="#fcfaf1"/>
            <rect width="47" height="60" rx="6" fill="#e0e8d5"/><rect x="56" width="24" height="25" rx="5" fill="#eae6cf"/><rect x="56" y="30" width="24" height="30" rx="6" fill="#eeeada"/>
          </pattern>
          <filter id="ncj-float" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#173423" flood-opacity=".20"/></filter>
        </defs>
        <rect width="508" height="264" fill="url(#ncj-town)"/>
        <path d="M0 0h100Q167 100 54 119L0 75ZM400 264l30-75q-4-28 78-36v111Z" fill="#bcdba5"/>
        <path d="M171 -20C155 65 234 39 306 179Q362 269 453 266" fill="none" stroke="#b5dcd5" stroke-width="28"/>
        <path d="M161 -20C145 65 224 39 296 179Q352 269 443 266" fill="none" stroke="#fff" stroke-width="3"/>
        <path d="M-50 165L263 -30M280 285 525 69M28 12 300 264" stroke="#fffef4" stroke-width="14" fill="none"/>
        <path d="${route}" fill="none" stroke="#fffdf8" stroke-linejoin="round" stroke-linecap="round" stroke-width="17"/>
        <path d="${route}" fill="none" stroke="#87ac91" stroke-dasharray="5 9" stroke-linecap="round" stroke-width="5"/>
        <path class="ncj-drawn" d="${route}" fill="none" stroke="#0a6337" stroke-linecap="round" stroke-width="7" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100-draft.progress}"/>
        <g fill="#0c442a" stroke="white" stroke-width="4"><circle cx="65" cy="179" r="9"/><circle cx="445" cy="68" r="9"/></g>
        <g filter="url(#ncj-float)"><rect x="9" y="214" width="116" height="37" rx="18" fill="#fff"/><rect x="389" y="3" width="106" height="36" rx="18" fill="#fff"/></g>
        <g text-anchor="middle" fill="#0f412b" font-size="17px" font-weight="bold"><text x="68" y="238">المستودع</text><text x="442" y="26">نور</text></g>
        <g class="ncj-rider" filter="url(#ncj-float)"><circle r="23" stroke="#fff" stroke-width="3.5" fill="#f9ce78"/><path d="${icons.truck}" transform="translate(-13,-13) scale(1.08)" fill="none" stroke="#103922" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>
      </svg>
      <div class="ncj-travel-dots"><span>الاستلام</span><span>بالطريق</span><span>الوصول</span></div>
      <div class="ncj-split"><b aria-live="polite" class="ncj-travel-status"></b><button class="ncj-link" data-drive></button></div>
      <small>إجمالي طلب نور ${money(subtotal()+fee())} ببيانات تجريبية.</small>
    </div>`
  }
  let travelTime=0,routeLength=0
  function drawPosition(){
    const stage=$('.ncj-drawn',modal)
    const pos=stage.getPointAtLength(routeLength*draft.progress/100)
    stage.setAttribute('stroke-dashoffset',100-draft.progress)
    $('.ncj-rider',modal).setAttribute('transform','translate('+pos.x+' '+pos.y+')')
  }
  function updateMap(){
    const done=draft.progress===100, section=done?2:draft.progress<16?0:1
    const status=done?'وصل الطلب لعند نور':draft.paused?'المحاكاة متوقّفة مؤقتًا':section?'الكابتن بالطريق':'الكابتن استلم الطلب'
    const line=$('.ncj-travel-status',modal)
    if(line.textContent!==status){
      line.textContent=status
      const control=$('[data-drive]',modal)
      if(done)control.innerHTML=icon('cycle')+' إعادة'
      else control.innerHTML=draft.paused?icon('play')+' متابعة':icon('pause')+' إيقاف'
      $('[data-go]',modal).innerHTML=done?'أكّدي التسليم '+icon('checked'):'تخطّي الطريق '+icon('left')
      all('.ncj-travel-dots span',modal).forEach((e,i)=>e.classList.toggle('is-reached',i<=section))
    }
    drawPosition()
  }
  function drive(now){
    cancelAnimationFrame(flight)
    if(!modal?.open||draft.page!==5)return
    if(nc.reduced())draft.progress=100
    if(!draft.paused&&!document.hidden){
      const elapsed=Math.max(0,Math.min(100,now-travelTime))
      draft.progress=Math.min(100,draft.progress+elapsed/(draft.delivery?42:69))
    }
    travelTime=now
    updateMap()
    if(draft.progress<100&&!draft.paused&&!document.hidden)flight=requestAnimationFrame(drive)
    else{draft.progress=Math.round(draft.progress);save()}
  }
  function travel(){
    travelTime=performance.now()
    routeLength=$('.ncj-drawn',modal).getTotalLength()
    drive(travelTime)
  }
  function stop(){
    cancelAnimationFrame(flight)
    if(draft.page===5&&started){
      draft.progress=Math.round(draft.progress)
      save()
    }
  }
  document.addEventListener('visibilitychange',()=>{
    cycle()
    if(document.hidden)stop()
    else if(modal?.open&&draft.page===5)travel()
  })
  window.addEventListener('pagehide',stop)
  function success(){
    return `<div class="ncj-success">
      <div class="ncj-stamp">${nc.logo(70,'success')}<i>${icon('done')}</i><div class="ncj-petals" aria-hidden="true">${Array.from({length:12},(_,i)=>'<span style="--n:'+i+'"></span>').join('')}</div></div>
      <h3>تمّ تسليم أول طلب!</h3><p>هيك ممكن تبلّش أول قصة نجاح إلك معنا.</p>
      <div class="ncj-receipt">
        <div class="ncj-row"><span>المنتجات · ${pieceLabel(pieces(draft.items))}</span>${money(subtotal())}</div>
        <div class="ncj-row"><span>التوصيل</span>${money(fee())}</div>
        <div class="ncj-row"><span>المبلغ المستلم من نور</span>${money(fee()+subtotal())}</div>
        <div class="ncj-total"><span>${icon('wallet')} ربحك التجريبي</span><strong>${money(gains())}</strong></div>
      </div>
      <small>محاكاة فقط. ما انفتح طلب حقيقي ولا تغيّر رصيدك.</small>
      <button class="ncj-link" data-edit="4">${icon('edit')} عدّلي التجربة</button>
    </div>`
  }

  // Full-page role presentation remains in sync when the demo is paused or closed.
  const pages=[chat,picker,pricing,composer,review,map,success]
  const actions=['افتحي المعرض','حدّدي الربح','صمّمي الإعلان','جرّبي الإرسال','أرسلي الطلب التجريبي','تخطّي الطريق','افتحي تطبيق حسابك']
  const actionIcons=['bag','left','star','send','truck','left','checked']
  let previousDraft=null
  function restoreDraft(){
    if(editReturn!==null&&previousDraft){
      draft=previousDraft
      editReturn=null;previousDraft=null
      save()
    }
  }
  function buttons(i){
    const action=editReturn!==null&&i===2?'اعتمدي التعديل':actions[i]
    const back=i===6?'<button class="ncj-back" data-restart>'+icon('cycle')+'<span>إعادة</span></button>':i>0?'<button class="ncj-back" data-back>'+icon('right')+'<span>'+(editReturn===null?'رجوع':'إلغاء')+'</span></button>':''
    return '<div class="ncj-actions">'+back+'<button data-go="'+i+'" class="nc-primary">'+action+' '+icon(actionIcons[i])+'</button></div>'
  }
  function markup(from=draft.page){
    const p=draft.page,fresh=i=>i>from&&allowMotion()?' is-new':''
    return '<div class="ncj-stepbar"><div role="progressbar" aria-label="خطوات أول طلب" aria-valuemin="1" aria-valuemax="7" aria-valuenow="'+(p+1)+'">'+journeySteps.map((s,i)=>'<i'+(i<=p?' class="is-past'+fresh(i)+'"':'')+'></i>').join('')+'</div><span>'+(storyEntry?'تجربة الجولة · ':'')+'خطوة '+(p+1)+' من 7</span></div><div class="ncj-step ncj-step-'+p+'">'+pages[p]()+'</div>'
  }
  function put(i,initial=false,still=false){
    stop();mediaVersion++
    const from=draft.page
    if(i===5&&from!==5){draft.progress=0;draft.paused=false}
    draft.page=i
    if(editReturn===null)save()
    if(initial){
      let self
      self=nc.modal({
        width:760,
        title:journeySteps[i],
        body:markup(),
        footer:buttons(i),
        className:'ncj-dialog',
        onClose:()=>{
          if(self!==modal)return
          stop();mediaVersion++
          restoreDraft()
          restoreEntry();view=''
          if(storyEntry){
            const prior=storyEntry
            storyEntry=null
            ;({draft,started,saved,beforeAd,priceMode,mode,warningAck,trash,designIndex}=prior)
            summary()
            prior.update(prior.gain)
          }
          modal=null
          playing=false
          advanceMoment(checkpoint())
          if(draft.page===6)focusPhone(0,true)
        }
      })
      modal=self
      modal._ncPending=()=>{
        if(self!==modal)return false
        if($('#ncj-profit[aria-invalid=true],.ns-warning:not([hidden]) input:not(:checked)',self))return true
        if(!previousDraft||editReturn===null)return false
        const prev=previousDraft.items.find(x=>x.i===draft.item)
        return prev?draft.profit!==prev.g||draft.qty!==prev.n:
          draft.item!==previousDraft.item||draft.profit!==previousDraft.profit||draft.qty!==previousDraft.qty
      }
      modal.addEventListener('click',handleDialog)
      modal.addEventListener('input',onInput)
      // Mobile keyboards shrink the visual viewport after the field receives focus.
      const revealField=()=>requestAnimationFrame(()=>{
        const target=document.activeElement
        if(!self.open||!self.contains(target)||!target.matches('#ncj-profit,#ns-search'))return
        const body=$('.nc-body',self),r=body.getBoundingClientRect(),t=target.getBoundingClientRect()
        if(t.y<r.y+8||t.bottom>r.bottom-8)body.scrollTop+=t.y-r.y-(r.height-t.height)/2
      })
      const viewport=window.visualViewport||window
      self.addEventListener('focusin',revealField)
      viewport.addEventListener('resize',revealField)
      self.addEventListener('close',()=>viewport.removeEventListener('resize',revealField),{once:true})
      modal.addEventListener('cancel',e=>{if(view){e.preventDefault();e.stopImmediatePropagation();leavePane()}},{capture:true})
    }else{
      if(!modal?.open)return
      const head=$('.nc-title',modal),body=$('.nc-body',modal),foot=$('.nc-foot',modal)
      head.textContent=journeySteps[i];head.setAttribute('tabindex','-1')
      body.innerHTML=markup(from)
      foot.innerHTML=buttons(i)
      head.focus({preventScroll:true})
      body.scrollTop=0
      const dir=i<from?1:-1
      if(!still)motion($('.ncj-step',body),[{opacity:.3,translate:(20*dir)+'px 0'},{opacity:1,translate:'0 0'}],300)
      if(!still)motion($('.ncj-actions [data-go]',foot),[{scale:.96},{scale:1}],260)
    }
    modal.dataset.step=i
    modal.style.setProperty('--dialog-w',([565,780,608,780,560,554,545][i])+'px')
    switch(i){
      case 1:refreshPick();break
      case 0:
        all('.ncj-msg',modal).forEach((node,n)=>motion(node,[{opacity:.15,translate:'0 9px',scale:.97},{opacity:1,translate:'none',scale:1}],390,n*250))
        break
      case 2:syncPrice();break
      case 3:paintAd();if(from!==3||initial)nc.track('ad');break
      case 4:syncDelivery();break
      case 5:travel();break
      case 6:
        if(!initial){nc.track('order_done');nc.fx('done')}
        motion($('.ncj-receipt',modal),[{translate:'0 18px',opacity:0},{translate:'0 0',opacity:1}],525,100)
        motion($('.ncj-receipt .ncj-total strong',modal),[{translate:'13px -5px',opacity:.05,scale:.75},{translate:'0 0',opacity:1,scale:1}],660,330)
        break
    }
    if(checkpoint()!==moment)advanceMoment(checkpoint())
    if(!saved&&initial)nc.toast('الحفظ على الجهاز غير متاح. بتقدري تكمّلي بهالصفحة.', 'error')
    cycle()
  }
  let photo=0,returnScroll=0
  const paneName={photo:'صورة المنتج',library:'مكتبة تصاميمي',basket:'سلّتي'}
  function pane(v,still=false){
    const d=modal,body=$('.nc-body',d),footer=$('.nc-foot',d),heading=$('.nc-title',d)
    if(!view)returnScroll=body.scrollTop
    view=v;mediaVersion++
    heading.textContent=paneName[v]
    heading.setAttribute('tabindex','-1')
    body.innerHTML=({photo:viewPhoto,basket:bagView,library:designs})[v]()
    body.scrollTop=0
    const action=v==='basket'&&draft.items.length?'<button class="nc-primary" data-checkout>'+icon('star')+' صمّمي الإعلان</button>':v==='photo'?'<button class="nc-primary" data-use>اختاري المنتج '+icon('done')+'</button>':''
    footer.innerHTML='<div class="ncj-actions"><button class="ncj-back" data-return>'+icon('right')+' رجوع</button>'+action+'</div>'
    heading.focus({preventScroll:true})
    if(!still)motion(body,[{opacity:.42,translate:'-10px 0'},{opacity:1,translate:'0 0'}],330)
    if(v==='photo'){
      const img=$('img',body)
      img.onerror=()=>{img.onerror=null;img.src='order/'+offers[photo].img+'.webp';$('.ns-photo small',d).textContent='تعذّر تحميل الصورة الكبيرة. عم نعرض الغلاف المتاح.'}
      img.onclick=()=>scalePhoto(zoom>1?1:2)
      zoom=1
    }
  }
  function leavePane(){
    view='';put(draft.page)
    $('.nc-body',modal).scrollTop=returnScroll
  }
  function fly(src,target){
    if(!src||!allowMotion()||!modal?.open)return
    const dest=$(target,modal)
    if(!dest)return
    const d=modal.getBoundingClientRect(),t=dest.getBoundingClientRect()
    const clone=document.createElement('img')
    clone.src=src.img;clone.className='ns-fly';clone.alt=''
    const x0=src.x-d.left-37,y0=src.y-d.top-37
    const dx=t.left+t.width/2-src.x,dy=t.top+t.height/2-src.y
    clone.style.left=x0+'px';clone.style.top=y0+'px'
    modal.append(clone)
    const animation=motion(clone,[{opacity:.05,transform:'scale(.69)'},{opacity:1,offset:.23,transform:'translate(0,-23px) scale(1.16) rotate(9deg)'},{opacity:.95,offset:.56,transform:`translate(${dx*.5}px,${dy*.5-47}px) rotate(-11deg)`},{opacity:0,transform:`translate(${dx}px,${dy}px) scale(.39)`}],680)
    if(animation)animation.finished.then(()=>clone.remove(),()=>clone.remove());else clone.remove()
    motion(dest,[{scale:1},{scale:1.055},{scale:1}],300,480)
  }
  function point(el){
    if(!el)return null
    const rect=el.getBoundingClientRect(),d=modal.getBoundingClientRect()
    if(rect.top>d.bottom||rect.bottom<d.top)return {x:d.left+d.width/2,y:d.bottom-60,img:'order/'+current().img+'.webp'}
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2,img:'order/'+current().img+'.webp'}
  }
  function removeLine(i){
    const rec=draft.items.find(x=>x.i===i);if(!rec)return
    const gone=draft.items.indexOf(rec)
    trash={line:rec}
    draft.items=draft.items.filter(r=>r.i!==i)
    if(i===draft.item)selectItem(draft.items[0]?.i??0)
    if(editReturn===null)save()
    if(!view&&draft.items.length===0){put(1);pane('basket')}
    else nc.relist(lineBox,'.ns-line',{gone},relined)
    nc.fx('swipe')
  }
  const lineBox=()=>view==='basket'?$('.nc-body',modal):$('.ncj-step',modal)
  function relined(){if(view==='basket')pane('basket',true);else put(4,false,true)}
  function reloadPrice(){
    const body=$('.nc-body',modal),y=body.scrollTop
    $('.ncj-step',body).innerHTML=pricing();syncPrice();body.scrollTop=y
  }
  function onInput(e){
    const field=e.target
    if(field.id==='ns-search'){query=field.value;refreshShelf();return}
    if(field.id==='ns-scale'){scalePhoto(+field.value);return}
    if(view||draft.page!==2)return
    if(field.id==='ns-check'){warningAck=field.checked;syncPrice();return}
    if(field.id==='ncj-slider')valueField(+field.value)
    if(field.id==='ncj-profit'){warningAck=false;syncPrice()}
  }
  function handleDialog(event){
    const b=event.target.closest('button')
    if(!b||b.disabled)return
    const data=b.dataset,d=modal,i=draft.page
    if('return'in data){leavePane();return}
    if('zoom'in data){photo=+data.zoom;pane('photo');return}
    if('scale'in data){scalePhoto(zoom+.5*Number(data.scale));return}
    if('use'in data){
      if(draft.items.length===4&&!draft.items.some(r=>r.i===photo)){nc.toast('سلّتك فيها أربع منتجات. احذفي واحد بالأول.','error');return}
      if(photo!==draft.item)selectItem(photo)
      view='';put(i===1?2:i);return
    }
    if('checkout'in data){
      if(!draft.items.length)return
      if(!draft.items.some(x=>x.i===draft.item))selectItem(draft.items[0].i)
      view='';draft.bundle=draft.items.length>1;put(3);nc.fx('send');return
    }
    if('library'in data){trash=null;pane('library');return}
    if('store'in data){storeDesign();return}
    if('load'in data){
      designIndex=+data.load;view=''
      draft=snapshot(library[designIndex]);put(3);nc.fx('ok');return
    }
    if('delete'in data){
      const idx=+data.delete
      trash={design:library.splice(idx,1)[0],index:idx,previous:designIndex}
      if(idx===designIndex)designIndex=-1;else if(idx<designIndex)designIndex--
      stashLibrary();pane('library');return
    }
    if('undoDesign'in data&&trash?.design){
      library.splice(trash.index,0,trash.design);designIndex=trash.previous;trash=null;stashLibrary();pane('library');return
    }
    if('title'in data){draft.copy=(draft.copy+1)%3;paintAd();save();return}
    if('bundle'in data){
      draft.bundle=data.bundle==='1'
      all('[data-bundle]',d).forEach(el=>el.setAttribute('aria-pressed',String(el===b)))
      paintAd();save();return
    }
    if('products'in data){tag='الكل';query='';put(1);return}
    if('basket'in data){pane('basket');return}
    if('remove'in data){removeLine(+data.remove);return}
    if('undoLine'in data&&trash?.line){
      if(draft.items.length>=4||draft.items.some(r=>r.i===trash.line.i))return
      draft.items.push(trash.line);trash=null
      if(editReturn===null)save()
      nc.relist(lineBox,'.ns-line',{added:draft.items.length-1},relined);return
    }
    if('price'in data){
      previousDraft=snapshot(draft);editReturn=view==='basket'?'basket':i
      selectItem(+data.price);view='';put(2);return
    }
    if('qty'in data){
      if(data.line===''){
        draft.qty=adjustQty(draft.qty+Number(data.qty))
        $('.ns-units',d).innerHTML=quantity(draft.qty);syncPrice()
      }else{
        const item=draft.items.find(r=>r.i===+data.line)
        if(!item)return
        item.n=adjustQty(item.n+Number(data.qty))
        if(item.i===draft.item)draft.qty=item.n
        const y=$('.nc-body',d).scrollTop
        if(editReturn===null)save()
        if(view==='basket')pane('basket');else put(4)
        $('.nc-body',d).scrollTop=y
      }
      nc.fx('tick');return
    }
    if('tag'in data||'clear'in data){
      tag=categories[Number(data.tag)]||'الكل'
      if('clear'in data){query='';$('#ns-search',d).value=''}
      refreshShelf();nc.fx('tab');return
    }
    if('mode'in data){
      mode=data.mode
      all('[data-mode]',d).forEach(el=>el.setAttribute('aria-pressed',String(b===el)))
      $('.ns-plans',d).innerHTML=planButtons();syncPrice();nc.fx('tab');return
    }
    if('field'in data){priceMode=data.field;reloadPrice();nc.fx('tab');return}
    if('plan'in data){
      valueField(results(current(),mode)[+data.plan].gain)
      nc.track('plan');nc.fx('coin')
      motion($('.ncj-total strong',d),[{scale:.82,opacity:.6},{scale:1}],400);return
    }
    if('amount'in data){
      valueField(Math.max(0,Math.min(current().cap,draft.profit+Number(data.amount))))
      nc.fx('tick');return
    }
    if('again'in data){
      const src=point($('.ncj-selected img',d))
      if(!commit())return
      query='';tag='الكل';trash=null
      editReturn=null;previousDraft=null
      put(1);fly(src,'[data-basket]');nc.fx('add');return
    }
    if('go' in data){
      if(i!==+data.go)return
      if(i===6){d.close();nc.access();return}
      if(i===5&&draft.progress<100){
        draft.progress=100;draft.paused=false
        travel();nc.fx('ok');return
      }
      if(i<5)nc.fx(i===3||i===4?'send':i===1?'add':'swipe')
      if(i===2){
        const src=point($('.ncj-selected img',d))
        if(!commit())return
        trash=null
        const target=editReturn;editReturn=null;previousDraft=null
        if(target==='basket'){put(1);pane('basket')}
        else{draft.bundle=draft.items.length>1;put(target||3);fly(src,target===4?'.ns-line':'.ncj-art')}
        return
      }
      if(i===3){if(!commit())return;beforeAd=null;trash=null}
      put(i+1);return
    }
    if('edit' in data){
      if(editReturn===null&&i>2&&i!==6){
        previousDraft=snapshot(draft);editReturn=i
      }
      if(+data.edit===1){
        query='';tag='الكل'
        if(i===3)draft.items=draft.items.filter(r=>r.i!==draft.item)
      }
      put(+data.edit);return
    }
    if('back' in data){
      if(editReturn!==null){const at=editReturn;restoreDraft();put(draft.page);if(at==='basket')pane('basket')}
      else if(i>0)put(i-1)
      return
    }
    if('restart' in data){
      draft=blank();editReturn=null;previousDraft=null;designIndex=-1
      tag='الكل';query='';trash=null;mode='percent';priceMode='profit';warningAck=false
      put(0);nc.track('order_started');return
    }
    if(data.choice){
      const index=Number(data.value)
      const bound={item:offers.length,size:3,style:8,delivery:2,reply:3}[data.choice]
      if(!bound||!inRange(index,bound-1))return
      if(data.choice==='item'){
        if(index!==draft.item)selectItem(index)
        refreshPick();fly(point($('img',b)),'[data-go]');nc.fx('add')
      }else draft[data.choice]=index
      all('[data-choice="'+data.choice+'"]',d).forEach(el=>el.setAttribute('aria-pressed',String(el===b)))
      if(data.choice==='style'||data.choice==='size')paintAd()
      if(data.choice==='delivery')syncDelivery()
      if(data.choice==='reply')reply(index)
      if(data.choice!=='item')nc.fx(data.choice==='reply'?'send':'tab')
      if(editReturn===null)save()
      return
    }
    if('drive'in data){
      if(draft.progress===100){draft.paused=false;draft.progress=0}
      else draft.paused=!draft.paused
      travel();return
    }
    if('download'in data)exportAd()
    if('retry'in data)paintAd()
  }
  function launch(index){
    if(modal?.open)return
    view='';tag='الكل';query='';designIndex=-1;trash=null;warningAck=false;returnScroll=0
    if(!started)nc.track('order_started')
    if(started&&index!=null&&draft.page!==index){
      beforeAd=snapshot(draft)
      if(draft.page>3)draft=blank()
    }
    if(index===3&&full())selectItem(draft.items[0].i)
    put(index??draft.page,true)
  }
  nc.storyProduct=Object.freeze({cost:offers[0].cost,cap:offers[0].cap,suggested:offers[0].suggested})
  nc.fromTour=(stage,gain,update)=>{
    if(modal?.open||storyEntry||!inRange(stage,3)||!inRange(gain,offers[0].cap)||typeof update!=='function')return
    storyEntry={draft,started,saved,beforeAd,priceMode,mode,warningAck,trash,designIndex,update,gain}
    draft=blank();draft.profit=gain
    if(stage>=2)draft.items=[row()]
    started=false;saved=true;beforeAd=null;priceMode='profit';mode='percent'
    if(stage===0)nc.track('shop')
    launch(stage+1)
  }
  nc.startOrder=()=>launch(null)
  nc.shop=()=>{nc.track('shop');launch(1)}
  nc.createAd=()=>launch(3)
})()
