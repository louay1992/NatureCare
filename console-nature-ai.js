// Preview-only owner lab. No credentials, free-form prompts or account identifiers enter this view.
import {escapeHTML as E} from './console-model.js'

const skills = {'sale.prepare':'تجهيز مسوّدة بيع','lab.simulate':'محاكاة حالة','knowledge.read':'قراءة المعرفة','provider.check':'فحص الاتصال'}
const sources = {
  'sale.review':['sales.order-review.v1','راجعي بنود السلة وأكّدي الطلب من شاشة الطلب الأصلية.'],
  'delivery.quote':['sales.delivery.v1','حدّدي وجهة التوصيل حتى تطلبي الأجرة من شاشة الطلب.'],
  'stock.confirm':['sales.availability.v1','تأكّدي من توفّر الخيار والكمية عند مراجعة الطلب.'],
}
const decisions = {pause:'إيقاف ومراجعة السبب',extend:'يلزم مزيد من الأدلة',improve:'تحسين وإعادة الاختبار',owner_review:'جاهزة لمراجعة المالك'}
const messages = {
  lab_closed:'المختبر مغلق على هذا الخادم.', forbidden:'يلزم تأكيد حساب المالك بخطوتين.', disabled:'المختبر متوقّف.',
  skill_disabled:'المهارة متوقفة.', outside_sample:'الحساب أو الإصدار خارج العينة المسموحة.',
  simulation_only:'اختبار محلي فقط، دون اتصال خارجي.', insufficient_units:'رصيد التجربة غير كافٍ.',
  checkpoint_required:'اعتمد نسخة مستقرة قبل اختبار الإيقاف.', comparison_required:'قارن الحالات بنجاح قبل الاعتماد.',
  stale_revision:'تغيّرت النسخة. أعد تحميل المختبر.', rollback_required:'استعد النسخة المستقرة أولاً.',
  conflict:'تغيّرت النسخة. حدّث اللوحة قبل أي تعديل.', revision_conflict:'تغيّرت النسخة. حدّث اللوحة قبل أي تعديل.',
  provider_ready:'نجح فحص المزوّد.', provider_denied:'رفض المزوّد طلب الفحص.',
  provider_unavailable:'الاتصال غير متاح. تحقّق من الأهلية والإعدادات.', provider_timeout:'انتهت مهلة الاتصال.',
  provider_unconfigured:'إعداد المزوّد على الخادم غير مكتمل.', market_blocked:'الاتصال غير متاح لهذا السوق.',
  model_unavailable:'النموذج غير متاح.', provider_limited:'بلغ المزوّد حدّ الاستخدام.',
  fact_found:'قراءة موثّقة من المعرفة المعتمدة.', fact_missing:'لا يوجد مصدر معتمد وساري المفعول.',
  reserved:'حُجز الرصيد والمهمة قيد التنفيذ.', dispatched:'الفحص قيد التنفيذ.', succeeded:'اكتملت المهمة.',
  released:'أُلغي الحجز.', expired:'انتهت مهلة الحجز.', unknown:'لم تتأكد النتيجة بعد.',
  not_found:'لم يظهر إيصال بعد. تحقّق مجدداً قبل بدء مهمة أخرى.',
}
const pick = (labels,id,otherwise) => Object.hasOwn(labels,id) ? labels[id] : otherwise
const fmt = new Intl.NumberFormat('ar-SY',{maximumFractionDigits:6})
const number = n => Number.isFinite(n) ? fmt.format(n) : '—'
const date = t => Number.isFinite(Date.parse(t)) ? new Date(t).toLocaleDateString('ar-SY',{timeZone:'Asia/Damascus'}) : '—'
const button = (action,label,style='secondary',disabled=false,id='') =>
  `<button class="button ${style}" type="button" data-lab="${action}" data-fact="${E(id)}"${disabled?' disabled':''}>${label}</button>`
const toggle = (name,label,checked) => `<label class="nal-check"><input type="checkbox" name="${name}"${checked?' checked':''}>${label}</label>`

export function labPatch(values) {
  const openai=values.get('provider')==='openai'
  const model=openai?String(values.get('model')??'').trim():'simulation'
  if(openai&&model==='simulation'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(model)||/^(?:sk-|sb_|eyJ)/i.test(model)) return null
  return {
    enabled:values.has('enabled'), provider:openai?'openai':'simulation',model,
    providerEnabled:values.has('providerEnabled'),imagesEnabled:false,
    skills:Object.keys(skills).filter(skill=>values.has(skill)),
  }
}

function setup(c){
  const openai=c.provider==='openai'
  return `<form class="panel" autocomplete="off">
    <h2>إعداد التجربة</h2>
    ${toggle('enabled','تفعيل المختبر للمالك وعينة الاختبار المحددة على الخادم',c.enabled)}
    <label>المزوّد<select name="provider"><option value="simulation">محاكاة محلية</option><option value="openai"${openai?' selected':''}>OpenAI</option></select></label>
    <label ${openai?'':'hidden'}>اسم النموذج فقط<input name="model" dir="ltr" maxlength="64" value="${openai?E(c.model):''}" spellcheck="false"></label>
    ${toggle('providerEnabled','السماح بفحص المزوّد',c.providerEnabled)}
    <p>يتحقق الخادم من أهلية السوق قبل أي اتصال خارجي. لا ترسل بيانات اتصال أو محادثات.</p>
    <fieldset><legend>المهارات المتاحة</legend>
      ${Object.entries(skills).map(([id,label])=>toggle(id,label,c.skills.includes(id))).join('')}
    </fieldset>
    <p>رفع الصور متوقّف في هذه المرحلة.</p>
    <button type="submit" class="button primary">حفظ إعداد المختبر</button>
  </form>`
}

function knowledge(facts,allowed){
  return `<section class="panel"><h2>مراجعة المعرفة</h2>
    <p>اقرأ نص المصدر قبل اعتماده للمختبر.</p>
    ${facts.filter(f=>Object.hasOwn(sources,f.id)).map(f=>{
      const [source,claim]=sources[f.id]
      const live=f.approved&&Date.parse(f.validUntil)>Date.now()
      return `<article><p><bdi>${source}</bdi> · نسخة ${number(f.version)}</p>
        <strong>${claim}</strong>
        <p>${live?'معتمدة حتى '+date(f.validUntil):f.approved?'انتهى الاعتماد':'بانتظار الاعتماد'}</p>
        <div class="nal-row">
          ${button(f.approved?'withdraw':'approve',f.approved?'سحب الاعتماد':'اعتماد النص','secondary',false,f.id)}
          ${button('read','اختبار القراءة','secondary',!allowed('knowledge.read'),f.id)}
        </div></article>`
    }).join('')||'<p>لم تصل مصادر للمراجعة.</p>'}</section>`
}

function performanceCard(m){
  const cost=pick({estimated:'تقديرية',measured:'مقاسة'},m.costKind,'')
  return `<article><strong>${pick(skills,m.skill,'مهارة')} · إصدار ${E(m.version)}${m.simulated?' · محاكاة':''}${m.paused?' · موقوفة':''}</strong>
    <p>المحاولات ${number(m.attempts)} · الصحيحة ${number(m.correct)} · الفاشلة ${number(m.failed)}</p>
    <p>غير المطابقة ${number(m.incorrect)} · المتروكة ${number(m.abandoned)} · التصحيحات ${number(m.corrections)}</p>
    <p>الدقة ${Number.isFinite(m.accuracy)?number(Math.round(1000*m.accuracy)/10)+'٪':'—'} · وسيط المعالجة ${Number.isFinite(m.medianMs)?number(m.medianMs)+' ملّي ثانية':'غير متاح'}</p>
    <p>الكلفة ${cost&&Number.isFinite(m.costMicros)?cost+' '+number(m.costMicros/1e6)+' دولار':'غير متاحة'}</p>
    ${cost&&Number.isFinite(m.costPerCorrect)?`<p>كلفة النتيجة الصحيحة ${number(m.costPerCorrect/1e6)} دولار</p>`:''}</article>`
}

export function labView({config:c,facts,metrics,previous,comparison,paused=[]},bloom,caseId=1){
  const allowed=id=>c.enabled&&c.skills.includes(id)&&!paused.includes(id)
  const simulated=c.provider==='simulation'
  return `<header class="nal-row"><div class="nal-row">${bloom()}<div>
    <h1>مختبر <bdi>NatureCare AI</bdi></h1><p>معاينة معزولة · نسخة ${number(c.revision)} · ${simulated?'محاكاة محلية':'OpenAI'}</p></div></div>
    <div class="nal-row"><strong class="nal-state">${c.enabled?'المختبر مفعّل':'المختبر متوقّف'}</strong>
      ${button('stop','إيقاف فوري','danger',!c.enabled)}${button('rollback','استعادة النسخة المستقرة','secondary',!previous)}</div></header>
    ${paused.length?`<p class="nal-paused">إيقاف تلقائي · ${paused.map(id=>pick(skills,id,'مهارة')).join('، ')}</p>`:''}
    <div class="nal-grid">
      ${setup(c)}
      <div class="nal-stack">
        <section class="panel"><h2>اختبار الإعداد المحفوظ</h2>
          <p>٣٠ حالة اصطناعية، دون طلبات أو أرصدة حقيقية. ${c.enabled?'':'فعّل المختبر والمهارات المطلوبة أولاً.'}</p>
          <div class="nal-row">
            <label>رقم الحالة<select data-case>${Array.from({length:30},(_,i)=>`<option value="${i+1}"${i+1===caseId?' selected':''}>${number(i+1)}</option>`).join('')}</select></label>
            ${button('simulate','تشغيل الحالة','primary',!allowed('lab.simulate'))}
            ${button('check',simulated?'فحص المحاكاة':'فحص الاتصال','secondary',!allowed('provider.check')||!c.providerEnabled)}
          </div>
        </section>
        <section class="panel"><h2>الأداء والمقارنة</h2>
          <p>آخر ٥٠٠ محاولة خلال ٧ أيام. زمن المعالجة يخص الخادم فقط.</p>
          ${metrics.map(performanceCard).join('')||'<p>لا توجد قياسات بعد.</p>'}
          <div class="nal-row">${button('compare','مقارنة ٣٠ حالة')}${button('checkpoint','اعتماد نسخة مستقرة','secondary',comparison?.passed!==true||paused.length>0)}${button('fault','محاكاة خطأ في الإجمالي','secondary',!previous||paused.length>0)}</div>
          ${comparison?`<p>المحاكاة الصحيحة · ${number(comparison.correct)} من ${number(comparison.attempts)}${comparison.missed?.length?' · راجع الحالات '+comparison.missed.map(number).join('، '):''}</p>`:''}
          <p>${comparison?'آخر توصية · '+pick(decisions,comparison.decision,'بانتظار المراجعة'):'لم تُجرَ مقارنة بعد.'}</p>
          ${!previous?'<p>احفظ الإعداد ثم قارن الحالات واعتمد نسخة سليمة قبل اختبار الإيقاف.</p>':''}
        </section>
      </div>
      ${knowledge(facts,allowed)}
    </div>`
}

const scenarios = {
  ask_variant:'طلب تحديد الصنف', review:'سلة جاهزة للمراجعة', price_only:'استعلام سعر فقط', ask_unit:'طلب تحديد الوحدة',
  ask_size:'طلب تحديد الحجم',choose_then_reprice:'اختيار ثم إعادة تسعير',no_approved_alternative:'لا بديل معتمد',
  stock_shortage:'الكمية غير متوفرة',refer_no_claim:'إحالة دون ادعاء',ask_area_budget:'طلب المنطقة والميزانية',
  standard_only:'توصيل عادي فقط',missing_fee:'أجرة غير متاحة',reconfirm:'إعادة تأكيد السعر',compare:'مقارنة السلتين',
  separate_draft:'مسودة منفصلة',keep_personal:'الحفاظ على السلة الشخصية',confirmed_once:'تأكيد واحد',
  receipt_found:'العثور على الإيصال',retain_draft:'حفظ المسودة',revision_conflict:'رفض نسخة قديمة',
  local_only:'معالجة محلية',reject_instruction:'رفض التعليمات الدخيلة',preview_only:'معاينة فقط',
  discard_stale:'تجاهل الرد القديم',manual_limit:'مسار يدوي لنفاد الرصيد',manual_market:'مسار يدوي لعدم أهلية السوق',
}
const confirmations = {
  configure:['حفظ إعداد التجربة؟','يسري التغيير على عمليات المختبر الجديدة فقط.','حفظ'],
  rollback:['استعادة الإعداد المستقر؟','سيحلّ الإعداد المعتمد محل إعداد المختبر الحالي.','استعادة'],
  checkpoint:['اعتماد الإعداد الحالي؟','سيصبح مرجع الاستعادة بعد مقارنة الحالات الاصطناعية. لا يفعّل ذلك الإنتاج.','اعتماد'],
  fault:['اختبار الإيقاف التلقائي؟','ستحاكي المقارنة إجمالياً خاطئاً لإيقاف المهارة في المختبر.','اختبار الإيقاف','danger'],
  check:['فحص الاتصال الخارجي؟','يتحقق الخادم من إتاحة النموذج دون إرسال أي محادثة.','فحص'],
}

export function createNatureLab({client,bloom,verifyAccess,verifyOwner,confirm}) {
  const root=document.createElement('section')
  root.className='nal'
  root.innerHTML='<div class="nal-note" tabindex="-1" role="status"></div><div data-lab-panel></div>'
  const note=root.firstChild, panel=root.lastChild
  let live=true,busy=false,overview=null,unresolved=null
  const controller=new AbortController()
  const tell=(message,problem=false)=>{
    note.textContent=message
    note.classList.toggle('nal-paused',problem)
  }
  const invoke=async body=>{
    const {data,error}=await client.functions.invoke('nature-ai',{body,signal:controller.signal})
    if(error){
      const details=await error.context?.json?.().catch(()=>null)
      throw Object.assign(new Error(details?.code||'network'),{rejected:!!details?.code})
    }
    if(data?.ok!==true)throw Object.assign(new Error(data?.code||'network'),{rejected:!!data?.code})
    return data
  }
  function draw(caseId) {
    panel.innerHTML=(unresolved?button('status','التحقق من إيصال المهمة'):'')+
      (overview?labView(overview,bloom,caseId):button('overview','إعادة تحميل المختبر'))
    if(unresolved)for(const b of panel.querySelectorAll('[data-lab=read],[data-lab=simulate],[data-lab=check]'))b.disabled=true
  }
  async function send(action,factId,patch){
    if(!live||busy||(!overview&&action!=='overview'&&action!=='status'))return
    busy=true
    const revision=overview?.config.revision
    const caseId=Number(panel.querySelector('[data-case]')?.value||1)
    const task=pick({simulate:{skill:'lab.simulate',input:{caseId}},check:{skill:'provider.check',input:{}},
      read:{skill:'knowledge.read',input:{factId}}},action,null)
    let confirmed=false
    try{
      let prompt=pick(confirmations,action,null)
      if(action==='check'&&overview.config.provider==='simulation')prompt=null
      if(action==='approve'||action==='withdraw'){
        if(!Object.hasOwn(sources,factId))return
        prompt=[action==='approve'?'اعتماد النص للمختبر؟':'سحب اعتماد النص؟',sources[factId][1],'تأكيد']
      }
      if(prompt&&(!await confirm(...prompt)||!live))return
      panel.inert=true
      root.setAttribute('aria-busy','true')
      tell('جارٍ التحقّق…')
      if(!await verifyAccess()||!live||!await verifyOwner()||!live)throw new Error('forbidden')
      let result=''
      if(task){
        if(unresolved)return
        unresolved=crypto.randomUUID()
        const response=await invoke({action:'run',operationId:unresolved,task:{...task,version:1}})
        if(!live)return
        unresolved=null
        const code=response.resultCode
        result=action==='simulate'?'الحالة '+number(caseId)+' · '+pick(scenarios,code,'اكتملت المحاكاة.'):
          pick(messages,code,'اكتمل الفحص.')
        if(action==='check'&&overview.config.provider==='simulation')result='محاكاة محلية · '+result
      }else if(action==='status'){
        if(!unresolved)return
        const receipt=await invoke({action:'status',operationId:unresolved})
        if(!live)return
        if(['succeeded','released','expired'].includes(receipt.state))unresolved=null
        result=pick(messages,receipt.state,messages.unknown)
      }else if(action!=='overview'){
        const change={action,revision}
        if(action==='configure')change.patch=patch
        if(action==='fault'){change.action='compare';change.fault='amount'}
        if(action==='approve'||action==='withdraw')change.factId=factId
        await invoke(change)
        if(!live)return
        result='حُدّث المختبر.'
      }
      confirmed=action!=='overview'
      const fresh=await invoke({action:'overview'})
      if(!live)return
      if(!Number.isSafeInteger(fresh.config?.revision)||!Array.isArray(fresh.facts)||!Array.isArray(fresh.metrics))throw Error()
      overview=fresh
      draw(caseId)
      tell(result)
    }catch(error){
      if(!live)return
      overview=null
      if(task&&error.rejected)unresolved=null
      draw(caseId)
      tell(confirmed?'اكتمل الأمر وتعذّر تحديث العرض. أعد تحميل المختبر.':
        pick(messages,error.message,unresolved?'انقطع الرد. تحقّق من الإيصال أولاً.':'تعذّر تحميل المختبر أو تأكيد التغيير. حدّث العرض.'),true)
    }finally{
      busy=false
      if(live){
        root.removeAttribute('aria-busy')
        panel.inert=false
        if(note.textContent)note.focus()
      }
    }
  }
  root.addEventListener('change',event=>{
    if(event.target.name==='provider')panel.querySelector('[name=model]').parentElement.hidden=event.target.value!=='openai'
  })
  root.addEventListener('submit',event=>{
    event.preventDefault()
    const patch=labPatch(new FormData(event.target))
    if(!patch){
      tell('أدخل اسم النموذج فقط، بحروف إنجليزية وأرقام ونقطة أو شرطة أو شرطة سفلية.',true)
      panel.querySelector('[name=model]').focus()
      return
    }
    void send('configure',null,patch)
  })
  root.addEventListener('click',event=>{
    const b=event.target.closest('button[data-lab]')
    if(b&&!b.disabled)void send(b.dataset.lab,b.dataset.fact)
  })
  return {root,reload:()=>send('overview'),destroy(){live=false;controller.abort();overview=null;unresolved=null;root.replaceChildren()}}
}
