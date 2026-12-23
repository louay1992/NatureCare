/* A single sample item. Scroll or drag is the clock, including on the way back. */
(() => {
 'use strict'
 window.NCStory42=({show,device,stories})=>{
  const {icon,logo,shot}=NC
  const get=selector=>show.querySelector(selector)
  const root=document.documentElement
  const still=()=>root.hasAttribute('data-still')
  const copy=get('.tour-copy'),chip=get('.tour-float'),main=get('.tour-app')
  const clamp=n=>Math.max(0,Math.min(1,n))
  const smooth=n=>clamp(n)**2*(3-2*clamp(n))
  const {cost,cap,suggested}=NC.storyProduct||{cost:473,cap:236,suggested:57}
  const money=v=>'<bdi>'+v+'</bdi> ل.س'
  const storageKey='nc4.story42'
  let gain=suggested,undo=[],index=-1,settle=0
  const valid=v=>Number.isInteger(v)&&v>=0&&v<=cap
  try{
   const s=JSON.parse(sessionStorage.getItem(storageKey))
   if(!still()&&valid(s?.gain)&&Array.isArray(s.undo)){
    gain=s.gain;undo=s.undo.filter(valid).slice(-32)
   }
  }catch{}
  const remember=()=>{try{sessionStorage.setItem(storageKey,JSON.stringify({gain,undo}))}catch{}}
  const buddy=document.createElement('img')
  buddy.alt='';buddy.src=shot('catalog');buddy.className='s42-neighbor';buddy.hidden=true
  main.after(buddy)
  device.insertAdjacentHTML('beforeend','<span class="s42-art" aria-hidden="true">'+
   '<span class="s42-ring"></span><span class="s42-card"><span dir="ltr">'+logo(18)+'NatureCare</span><b>ماسك الأفوكادو</b><strong dir="rtl"></strong></span>'+
   '<span class="s42-jar"><img alt="" draggable="false" src="order/avocado.webp" loading="lazy"></span>'+
   '<span class="s42-tag" dir="rtl"></span>'+
   '<span class="s42-box"><span></span><i></i><b dir="ltr">'+logo(32)+'</b></span>'+
   '<span class="s42-lane"><svg viewBox="0 0 160 69"><path d="M8 48 Q44 -4 70 28 T151 15" stroke="#10412c" stroke-width="7"/><path pathLength="1" d="M8 48 Q44 -4 70 28 T151 15" stroke="#ffd787" stroke-width="4"/><circle cx="8" cy="48" r="5"/><circle cx="151" cy="15" r="7"/></svg><i>'+icon('truck')+'</i></span>'+
   '<span class="s42-coins">'+[0,1,2,3].map(i=>'<i></i>').join('')+'<b>'+logo(46)+'</b></span>'+
   '<span class="s42-team">'+icon('team')+'<span>'+[34,58,52,68,100].map((h,i)=>'<b style="height:'+h+'%"></b>').join('')+'</span></span></span>')
  const art=get('.s42-art'),lane=get('.s42-lane')
  const all=selector=>[...art.querySelectorAll(selector)]
  const road=get('.s42-lane path+path'),truck=get('.s42-lane i'),flaps=[get('.s42-box>span'),get('.s42-box i')]
  const coins=all('.s42-coins>i'),stamp=get('.s42-coins>b'),bars=all('.s42-team b')
  const nodes=['ring','card','jar','tag','box','lane','coins','team'].map(c=>get('.s42-'+c))
  const bar='<div class="s42-price"><label for="s42-slider">ربحك <output></output></label>'+
   '<input type="range" min="0" max="'+cap+'" step="1" id="s42-slider" aria-label="ربح القطعة بالليرة السورية">'+
   '<button type="button" class="s42-undo" aria-label="تراجعي عن آخر تعديل للربح">'+icon('right')+'تراجع</button></div>'
  const values=()=>[cost,cost+gain,cost+gain,cost+gain+50,gain,cost+gain]
  const labels=['سعر الماسك','بيع الماسك','إعلان الماسك','مع التوصيل','ربح الماسك','مبيعات الفريق']
  // The moving parts are written one by one. A variable on their parent would restyle all of them every frame.
  let earned=1
  function stack(part){
   earned=part
   coins.forEach((coin,i)=>{coin.style.transform='translateY('+(-i*(6+6*gain/cap)*part).toFixed(2)+'cqi)'})
   stamp.style.transform='translateY('+(-12*part).toFixed(2)+'cqi) rotate(-16deg)'
   bars.forEach((b,i)=>{b.style.transform='scaleY('+Math.max(.14,Math.min(1,part*1.46-i*.11)).toFixed(4)+')'})
  }
  function recalc(){
   const retail=cost+gain
   const label=money(values()[index])
   chip.innerHTML='<small>'+labels[index]+'</small><b>'+label+'</b>'
   get('.s42-card strong').innerHTML=money(retail)
   get('.s42-tag').innerHTML='<small>الأساس</small>'+money(cost)
   art.style.setProperty('--sold',100*retail/(cap+cost)+'%')
   stack(earned)
   art.toggleAttribute('data-zero',gain===0)
   if(index===1){
    const slider=get('#s42-slider')
    slider.value=gain
    slider.style.setProperty('--part',(gain/cap*100)+'%')
    slider.setAttribute('aria-valuetext',gain+' ليرة سورية ربح، سعر البيع '+retail+' ليرة سورية')
    get('.s42-price output').innerHTML=money(gain)
    get('.s42-undo').disabled=!undo.length
   }else{
    get('.tour-copy p').innerHTML=[
     'تتبّعي ماسك الأفوكادو من المعرض لحدّ التسليم. سعره '+money(cost)+' قبل ربحك.',
     '',
     'صار سعر الماسك '+money(retail)+'. جرّبي مشهد جديد واحفظي إعلانك.',
     'حقّ الماسك '+money(retail)+' والتوصيل '+money(50)+'. هيك بتدفع الزبونة '+money(retail+50)+'.',
     'بعد التسليم، من أصل '+money(retail)+' للماسك، بيبقى إلك '+money(gain)+' كربح تجريبي.',
     'المشرفة بتشوف طلب إضافي ومبيعات بقيمة '+money(retail)+' من دون التوصيل.'
    ][index]
   }
  }
  function applyPrice(v){
    if(!valid(v)||gain===v)return
    undo.push(gain);if(undo.length>32)undo.shift()
    gain=v;remember();recalc()
  }
  let base=null
  function release(){
    if(base===null)return
    if(base!==gain){
      undo.push(base);if(undo.length>32)undo.shift()
      remember();recalc()
    }
    base=null
  }
  function present(next,title,audible){
    if(base!==null)release()
    index=next
    copy.innerHTML='<h2>'+title+'</h2>'+(index===1?bar:'<p></p>')
    if(index===1){
      const slider=get('#s42-slider')
      slider.oninput=()=>{
        if(base===null)base=gain
        gain=Number(slider.value);recalc()
      }
      slider.onchange=slider.onblur=release
      slider.onpointercancel=()=>{
        if(base!==null){gain=base;base=null;recalc()}
      }
      get('.s42-undo').onclick=()=>{
        if(!undo.length)return
        gain=undo.pop();remember();recalc()
        if(!undo.length)slider.focus({preventScroll:true})
      }
    }
    recalc()
    clearTimeout(settle)
    if(audible&&!still())settle=setTimeout(()=>{
      if(document.hidden||document.querySelector('dialog[open]'))return
      const r=device.getBoundingClientRect()
      if(r.top>innerHeight*.85||r.bottom<innerHeight*.15)return
      NC.track('story_step',{section:'showroom'})
    },190)
  }
  let last='',shown=0,phase=.5
  // Scrolling eases from scene to scene. In a hand (`held`) the screen is the finger: position is where it stands,
  // 1:1, and the art keeps the beat it had when it was picked up (`offset`) until the scene is left behind.
  function paint(position,manual=false,held=null){
    const lite=root.dataset.lite==='true'||root.dataset.pace==='light'
    const frozen=still()||manual||NC.reduced()
    const d=frozen&&!held?0:position-index
    const sign=Math.sign(d)
    const distance=Math.abs(d)
    const amount=held?distance:distance<.5?.5*smooth((distance-.22)/.28):1-.5*smooth((.78-distance)/.28)
    const blend=sign*amount
    const adjacent=index+sign
    const scene=held?Math.round(position):index
    const q=frozen?.52:held?clamp(position-scene+.5+held.offset*clamp(1-2*Math.abs(position-held.from))):clamp(d+.5)
    shown=index+blend;phase=q
    const key=[index,q,lite,frozen,blend].join('/')
    if(last===key)return
    last=key
    const beside=amount>.0001&&stories[adjacent]
    if(beside){
      const src=shot(beside[0])
      if(buddy.getAttribute('src')!==src)buddy.src=src
      buddy.style.transform='translate3d('+(100*blend-100*sign)+'%,0,0)'
    }
    buddy.hidden=!beside
    // Past the first or the last scene there is no neighbour, and the screen gives way a little on its own.
    main.style.transform=beside||held&&amount>.0001?'translate3d('+(100*blend)+'%,0,0)':''
    const depth=lite||frozen?0:Math.sin(blend*Math.PI*2)
    device.style.transform=depth?'rotateY('+(-4*depth)+'deg) scale('+(1-.016*Math.abs(depth))+')':''
    chip.style.translate=depth?(8*Math.abs(depth))+'px '+(-2*depth)+'px':''
    const t=index+blend
    const delta=lite||frozen?0:Math.sin((q-.5)*Math.PI*2)
    const part=(i,v)=>{const n=nodes[i];n.hidden=v<=0;if(v>0)n.style.opacity=clamp(v)}
    const promote=smooth(t-1),packed=smooth(t-2),paid=smooth(t-3),reported=smooth(t-4)
    const journey=lite||frozen?.84:smooth((q-.19)/.6)
    const lift=lite||frozen?0:Math.sin(q*Math.PI)
    art.style.transform='translate3d('+(-5*lift)+'%,'+(delta*7+5*packed-9*paid)+'%,0) rotate('+(-7+9*promote-6*packed+4*paid)+'deg)'
    part(0,1-promote);part(1,promote-packed)
    part(2,1-packed*.55-.45*smooth((t-2.7)*3.34))
    nodes[2].style.transform='translateY('+(-7-2*lift+20*packed)+'%) scale('+(1.22-.46*promote-.22*packed)+')'
    part(3,1-Math.abs(1-t));part(4,packed-paid);part(5,packed-paid)
    part(6,paid-reported);part(7,reported)
    if(t>2&&t<4){
      const prog=(scene<3?0:scene>3?1:journey)
      road.style.strokeDashoffset=(1-prog).toFixed(4)
      truck.style.transform='translate('+(88*prog).toFixed(2)+'cqi,'+(-18.92*prog).toFixed(2)+'cqi)'
      flaps.forEach((flap,i)=>{flap.style.transform='rotateY('+((i?-73:73)*(1-prog)).toFixed(2)+'deg)'})
    }
    if(t>3)stack(frozen||lite?1:smooth((t-3.23)/.77))
  }
  // Pick up what is on screen: where the picture stands, and how far the art's own beat is from it.
  const lift=()=>({from:shown,offset:NC.reduced()?0:phase-.5-(shown-Math.round(shown))})
  return {present,paint,lift,open:()=>NC.fromTour(index,gain,applyPrice),profit:()=>gain}
 }
})()
