// Separate production owner settings and preview lab. No credentials, free-form prompts or account identifiers enter this view.
import {escapeHTML as E,number as figure,longDate,longDateTime,counted} from './console-model.js'
import {working} from './console-feedback.js'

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
  checkpoint_required:'يلزم اعتماد نسخة مستقرة قبل اختبار الإيقاف.', comparison_required:'يلزم مقارنة الحالات بنجاح قبل الاعتماد.',
  stale_revision:'تغيّرت النسخة. يمكن إعادة تحميل الإعدادات.', rollback_required:'يلزم استعادة النسخة المستقرة أولًا.',
  conflict:'تغيّرت النسخة. يلزم تحديث اللوحة قبل أي تعديل.', revision_conflict:'تغيّرت النسخة. يلزم تحديث اللوحة قبل أي تعديل.',
  provider_ready:'نجح فحص المزوّد.', provider_denied:'رفض المزوّد طلب الفحص.',
  provider_unavailable:'الاتصال غير متاح. يلزم التحقق من الأهلية والإعدادات.', provider_timeout:'انتهت مهلة الاتصال.',
  provider_unconfigured:'إعداد المزوّد على الخادم غير مكتمل.', market_blocked:'الاتصال غير متاح لهذا السوق.',
  model_unavailable:'النموذج غير متاح.', provider_limited:'بلغ المزوّد حدّ الاستخدام.',
  fact_found:'قراءة موثّقة من المعرفة المعتمدة.', fact_missing:'لا يوجد مصدر معتمد وساري المفعول.',
  reserved:'حُجز الرصيد والمهمة قيد التنفيذ.', dispatched:'الفحص قيد التنفيذ.', succeeded:'اكتملت المهمة.',
  released:'أُلغي الحجز.', expired:'انتهت مهلة الحجز.', unknown:'لم تتأكد النتيجة بعد.',
  not_found:'لم يظهر إيصال بعد. يلزم التحقق مجددًا قبل بدء مهمة أخرى.',
}
const pick = (labels,id,otherwise) => Object.hasOwn(labels,id) ? labels[id] : otherwise
const number = n => Number.isFinite(n) ? figure(n,{max:6}) : '—'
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
  return `<form class="panel" autocomplete="off" data-unsaved>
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
        <p>${live?'معتمدة حتى '+longDate(f.validUntil):f.approved?'انتهى الاعتماد':'بانتظار الاعتماد'}</p>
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
    <p>الدقة ${Number.isFinite(m.accuracy)?number(Math.round(1000*m.accuracy)/10)+'%':'—'} · وسيط المعالجة ${Number.isFinite(m.medianMs)?number(m.medianMs)+' ملّي ثانية':'غير متاح'}</p>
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
    ${deskEntry(c.enabled)}
    <div class="nal-grid">
      ${setup(c)}
      <div class="nal-stack">
        <section class="panel"><h2>اختبار الإعداد المحفوظ</h2>
          <p>30 حالة اصطناعية، دون طلبات أو أرصدة حقيقية. ${c.enabled?'':'يلزم تفعيل المختبر والمهارات المطلوبة أولًا.'}</p>
          <div class="nal-row">
            <label>رقم الحالة<select data-case>${Array.from({length:30},(_,i)=>`<option value="${i+1}"${i+1===caseId?' selected':''}>${number(i+1)}</option>`).join('')}</select></label>
            ${button('simulate','تشغيل الحالة','primary',!allowed('lab.simulate'))}
            ${button('check',simulated?'فحص المحاكاة':'فحص الاتصال','secondary',!allowed('provider.check')||!c.providerEnabled)}
          </div>
        </section>
        <section class="panel"><h2>الأداء والمقارنة</h2>
          <p>آخر 500 محاولة خلال 7 أيام. زمن المعالجة يخص الخادم فقط.</p>
          ${metrics.map(performanceCard).join('')||'<p>لا توجد قياسات بعد.</p>'}
          <div class="nal-row">${button('compare','مقارنة 30 حالة')}${button('checkpoint','اعتماد نسخة مستقرة','secondary',comparison?.passed!==true||paused.length>0)}${button('fault','محاكاة خطأ في الإجمالي','secondary',!previous||paused.length>0)}</div>
          ${comparison?`<p>المحاكاة الصحيحة · ${number(comparison.correct)} من ${number(comparison.attempts)}${comparison.missed?.length?' · مراجعة الحالات '+comparison.missed.map(number).join('، '):''}</p>`:''}
          ${comparison?.baseline?'<div class="nal-row">'+[comparison.baseline,comparison].map((r,i)=>`<article><h3>${i?'المرشّح':'المرجع'} · محاكاة</h3><p>الدقة ${number(r.accuracy*100)}% · وسيط الزمن ${number(r.medianMs)} مللي ثانية</p><p>الكلفة ${r.costMicros==null?'غير مقاسة':number(r.costMicros)+' ميكرو'}</p></article>`).join('')+'</div>':''}
          <p>${comparison?'آخر توصية · '+pick(decisions,comparison.decision,'بانتظار المراجعة'):'لم تُجرَ مقارنة بعد.'}</p>
          ${!previous?'<p>يلزم حفظ الإعداد ثم مقارنة الحالات واعتماد نسخة سليمة قبل اختبار الإيقاف.</p>':''}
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
  fault:['اختبار الإيقاف التلقائي؟','ستحاكي المقارنة إجماليًا خاطئًا لإيقاف المهارة في المختبر.','اختبار الإيقاف','danger'],
  check:['فحص الاتصال الخارجي؟','يتحقق الخادم من إتاحة النموذج دون إرسال أي محادثة.','فحص'],
}

const taskNames = {sales:'اختيار المنتجات وحساب العرض',orders:'الأولويات والمتابعة',account:'مكافآت الحساب',practice:'التدريب والردود','provider.check':'فحص اتصال المزوّد'}
const topicNames = {'sales.pricing':'البيع · حدود الربح','sales.delivery':'البيع · أجرة التوصيل','orders.followup':'الطلبات · تأكيد التواصل','products.usage':'المنتجات · الاستخدام','products.warnings':'المنتجات · التحذيرات'}
const ops={trial:'تجربة',adopt:'اعتماد المسار',undo:'استرجاع',publish:'اعتماد النص',draft:'فتح مسوّدة',withdrawTopic:'سحب الاعتماد'}
const stamp=t=>t&&Number.isFinite(Date.parse(t))?longDateTime(t):'غير متاح'
const opButton=(action,title,disabled=false,index=0)=>`<button type="button" class="button secondary" data-desk="${E(action)}" data-index="${index}" ${disabled?'disabled':''}>${E(title)}</button>`
const routeText=p=>`${pick({local:'محلي',manual:'يدوي',inherit:'إعداد المختبر',openai:'OpenAI'},p.provider,'غير متاح')} · <bdi>${E(p.model)}</bdi> · حد النتائج ${number(p.limit)} · ${number(p.timeout)} ث`
export function editorView(data){
 const {topics,routes,changes,templates,model}=data
 return `<section class="panel"><h2>المزوّد حسب المهمة</h2>
 <p>التكلفة صفر في المختبر. المحتوى محلي، والعودة يدوية. الاتصال الخارجي لفحص الجاهزية فقط بعد نجاح فحص نموذج مخوّل خلال آخر 30 دقيقة بنفس الإعداد.</p>
 <div class="nal-grid">${routes.map((r,i)=>{
   const health=r.task==='provider.check'
   const options=health?(model?['openai','manual']:['manual']):['local','manual']
   return `<article><h3>${pick(taskNames,r.task,'مهمة')} · نسخة ${number(r.version)}</h3>
   <p>${routeText(r.policy)}</p><form class="nal-stack" data-route="${i}" data-unsaved>
    <label>المسار<select name="provider">${options.map(v=>`<option value="${v}" ${r.policy.provider===v?'selected':''}>${v==='openai'?'OpenAI · '+E(model):v==='manual'?'يدوي فقط':'محلي · rules-v1'}</option>`).join('')}</select></label>
    <div class="nal-row"><label>حد النتائج<input name="limit" type="number" min="1" max="${health?1:3}" required value="${numberValue(r.policy.limit)}"></label>
    <label>المهلة بالثواني<input name="timeout" required type="number" min="2" max="${health?5:30}" value="${numberValue(r.policy.timeout)}"></label></div>
    <button class="button secondary" type="submit">التجربة قبل الاعتماد</button>
   </form>
   ${r.trial?`<p class="nal-state">تجربة معزولة · ${routeText(r.trial)}<br>${r.trial.provider==='manual'?'المهمة تعود للشاشة الأصلية.':health?'تم التحقق من إيصال الجاهزية.':'من 3 خيارات سيظهر '+number(r.trial.limit)+' كحد أقصى.'}</p>${opButton('adopt','اعتماد التجربة',false,i)}`:''}
   ${r.previous?`<p>النسخة السابقة · ${routeText(r.previous)}</p>${opButton('undo','استرجاع السابقة',false,i)}`:''}
   </article>`
 }).join('')}</div></section>
 <section class="panel"><h2>المعرفة والتصحيح</h2><p>يلزم مراجعة نص الحقل وإصدار المصدر قبل الاعتماد. فتح مسوّدة يوقف النسخة المعروضة لحين اعتمادها. صلاحية الاعتماد يوم واحد. بلاغات بلا هوية أو نص حر.</p>
 <div class="nal-grid">${topics.map((t,i)=>{
   if(!Object.hasOwn(topicNames,t.topic)||!Object.hasOwn(templates,t.topic))return ''
   const [source,text]=templates[t.topic]
   const live=t.stage==='approved'&&source===t.source&&Date.parse(t.live_until)>Date.now()
   return `<article><h3>${topicNames[t.topic]}</h3><span>${live?'معتمد حتى '+stamp(t.live_until):t.stage==='draft'?'مسوّدة بحاجة مراجعة':'غير منشور'} · نسخة ${number(t.version)}</span>
    <strong>${E(text)}</strong><bdi>${E(source)}</bdi>
    <p>أسئلة ناقصة ${number(t.missing)} · أجوبة غير دقيقة ${number(t.inaccurate)}</p>
    <div class="nal-row">${opButton('draft','فتح مسوّدة',false,i)}${opButton('publish','اعتماد الحقل',t.stage!=='draft'||source!==t.source,i)}${opButton('withdrawTopic','سحب',!live,i)}</div></article>`
 }).join('')}</div></section>
 <details class="panel"><summary>آخر التغييرات</summary>${changes.map(c=>`<p>${stamp(c.at)} · ${pick(ops,c.operation,'مراجعة')} · ${pick(taskNames,c.target,pick(topicNames,c.target,'حقل'))} · نسخة ${number(c.version)}</p>`).join('')||'لا توجد تغييرات'}</details>`
}
const numberValue=n=>Number.isSafeInteger(n)?n:1
export function morningView(attention,stock,trends){
 const rows=[],missing=[]
 const check=(v,name,impact,why,source,kind)=>{
   if(!Number.isSafeInteger(v)||v<0){missing.push(name);return}
   if(v)rows.push({v,name,impact,why,source,kind})
 }
 const count=id=>attention?.items?.find(x=>x.id===id)?.count
 check(count('stale'),'مراجعة الطلبات المتأخرة','التأخير يعرّض التسليم للتعثّر','ما تغيّرت الحالة من أكثر من يوم','متابعة الطلبات','orders-stale')
 check(stock?.counts?.held_orders,'عالِج نقص المخزون','تعذّر تجهيز الطلبات','الكميات المتاحة لا تكفي','انتباه المخزون','stock-holds')
 check(count('waiting'),'مراجعة توزيع الطلبات','انتظار بدء التوصيل','لا يوجد إسناد بعد','متابعة الطلبات','orders-waiting')
 check(count('pricing'),'مراجعة تعديلات السعر','تأخّر تثبيت التعديل','قرار التسعير مفتوح','متابعة الطلبات','orders-pricing')
 check(stock?.counts?.open_requests,'متابعة التوريد','تأخّر تغذية المستودعات','طلبات توريد مفتوحة','انتباه المخزون','stock-requests')
 const today=trends?.series?.find(r=>r.day===trends.to), yesterday=trends?.yesterday
 const compare=['created','delivered'].map((key,i)=>{
   if(!Number.isSafeInteger(today?.[key])||!Number.isSafeInteger(yesterday?.[key])){missing.push(i?'التسليم':'الطلبات الجديدة');return ''}
   return `<p>${i?'التسليم':'الطلبات الجديدة'} · اليوم ${number(today[key])} مقابل ${number(yesterday[key])} أمس</p>`
 }).join('')
 return `<section class="panel"><h2>صباح المالك</h2><p>اتجاهات اللوحة حتى الساعة نفسها بتوقيت دمشق · ${stamp(new Date().toISOString())}</p>${compare}
 <div class="nal-grid">${rows.slice(0,3).map((r,i)=>`<article><strong>${number(i+1)} · ${r.name} (${number(r.v)})</strong><p>${r.why} · ${r.impact}</p>${opButton(r.kind,r.source)}</article>`).join('')||'<p>لا أولويات ظاهرة من السجلات المتاحة.</p>'}</div>
 ${missing.length?`<p class="nal-paused">مصادر لم تكتمل · ${missing.join('، ')}</p>`:''}</section>`
}
const statuses={new:'جديد',assigned:'مُسند',no_answer:'لم يرد',in_delivery:'قيد التوصيل',postponed:'مؤجّل',closed:'مغلق',cancelled:'ملغى',returned:'مرتجع',delivered:'مسلّم',other:'ملاحظة'}
export function caseView(order,revisions,renderChanges){
 const f=order.followup, pay=order.payment
 const paid=pick({paid:'مؤكّد',due:'مستحق',awaiting:'بانتظار التأكيد',pending:'معلّق',held:'محجوز',collected:'مقبوض',settled:'مسوّى',refunded:'مسترد'},pay?.status,'مراجعة سجل الدفع')
 const closed=['delivered','returned','cancelled'].includes(order.status)
 return `<section class="panel"><h2>تحقيق الطلب ${E(order.number)}</h2>
 <p>${pick(statuses,order.status,'حالة غير محددة')} · ${stamp(order.status_at)} · ${order.assigned?'مُسند لكابتن':'دون إسناد'}</p>
 <p>${f?(f.confirmed?'موعد مؤكد':'موعد مقترح')+' · '+stamp(f.deliver_from||f.due_at):'لا توجد متابعة مفتوحة'} · ${order.decision?'بانتظار قرار · '+E(order.decision.reason||'سبب غير متاح'):'لا يوجد قرار مفتوح'}</p>
 <p>الدفع · ${paid} · المخزون المحجوز ${counted(order.reserved?.units,'قطعة')}</p>
 ${Array.isArray(order.holds)?order.holds.slice(0,10).map(h=>`<p>${E(h.product)} · نقص ${number(h.short)} · في الطريق ${number(h.incoming)}</p>`).join(''):'مصدر النواقص غير متاح'}
 ${revisions?.revisions?renderChanges(revisions.revisions.slice(0,10))||'<p>لا فروقات مسجّلة.</p>':'<p>سجل التعديلات غير متاح.</p>'}
 ${!closed&&order.assigned?`<label>مسوّدة للكابتن · للمراجعة فقط<textarea maxlength="480" rows="3">يرجى مراجعة حالة الطلب ${E(order.number)}${f?' وتأكيد الموعد المناسب':''}${order.holds?.length?' وتوضيح النقص المسجل':''} وإبلاغنا بآخر مستجدات التوصيل.</textarea></label>`:''}
 <div class="nal-row">${opButton('open-order','فتح سجل الطلب') }${order.decision?.id?opButton('open-decision','مراجعة القرار'):''}</div></section>`
}
// The lab is restricted to the verified owner. Every source still needs its console route.
const sections = {
 shift:["تسليم النوبة","orders","أول خمسة مراجع لكل مسؤول. يلزم مراجعة الإسناد والنوبة والمهلة بالسجل قبل التحويل."],
 supply:["النواقص والمناقلة","stock","النقص المسجّل محسوب بعد الحجز. الوارد معروض وحده، ولا نضيفه للمخزون المتاح."],
 custody:["الشحن والعهدة","custody-reconciliation","وجود تقرير لاحق لا يثبت تسوية الحركة. يلزم مطابقة رقم التقرير وإيصال التحصيل في المصدر."],
 returns:["القبض والمرتجعات","financial-statements","التزامن مع حجز القبض للمراجعة فقط. أي تصحيح يحتاج مستندًا وموافقة مستقلة."],
 coverage:["جاهزية المنطقة","ad-funding","يلزم مراجعة الصنف ووردية التوصيل وقدرة المتابعة وتفويض الصفحة المحدّدة قبل التمويل."],
 partner:["تسوية الوسيط","ad-funding","مطابقة دفعات عملة البيان وحدها. لا تحويل بسعر اليوم."],
 margin:["كيف حُسب ربح المنتج؟","profitability","حسب تاريخ التسليم وآخر 30 يومًا. نطرح تكلفة القطع وخسارتها والحصص ودعم التوصيل من إيراد البنود بعد المرتجع، قبل المصاريف العامة."],
 catalogue:["جاهزية المنتجات والأصناف","catalogue","التشابه إشارة للمراجعة. اعتماد أي وصف أو صورة يتم في قسم المنتجات والأصناف."],
 questions:["من سؤال إلى تدريب","catalogue","مواضيع عليها خمسة بلاغات أو أكثر، دون نصوص. المراجع هو مالك المختبر. يلزم فتح مسودة ومراجعة المصدر، ثم اعتماد نسخة محددة المهلة."],
 system:["الإصدارات والبلاغات","diagnostics","بلاغات موثوقة فقط. يلزم مطابقة أول ظهور مع سجل الإصدار، والتحقق من النسخ في صفحة المالك."],
 impact:["من المسودة إلى التسليم","orders","إسناد صريح من عيّنة المختبر. نقارن المسلّم بعد المرتجع فقط عند وجود خمس حالات لكل مجموعة في الفترة نفسها. التزامن لا يثبت السببية."],
 testAccounts:["إيصالات المحاكاة","nature-ai","أرصدة افتراضية لأغراض اختبار الاسترداد والتكرار، خارج إيرادات الشركة."],
}
const moneyText=n=>n==null?'غير موثّق':number(Number(n))
export function settlement(due,paid,refund){
 if(![due,paid,refund].every(n=>Number.isFinite(n)&&n>=0))return null
 return (Math.round(due*100)-Math.round(paid*100)+Math.round(refund*100))/100
}
const reference=x=>(x.refs||[]).join('، ')
function rowText(tool,x){
 const m=moneyText
 switch(tool){
 case 'shift':return [x.captain,`مفتوح ${x.open_count} · بلا إسناد ${x.unassigned} · مؤجّل ${x.deferred} · متكرر ${x.repeated} · متأخر ${x.late}`,`أقرب مهلة ${stamp(x.next_at)} · طلبات ${reference(x)}`]
 case 'supply':return [x.product+' · '+x.destination,`${counted(x.waiting,'طلب')} · النقص ${x.missing} · أصغر نقص ${x.minimum}`,`بالمستودع ${x.on_hand} · محجوز ${x.reserved} · بالطريق ${x.incoming} · فروق استلام ${x.differences}`,x.available>=x.minimum?`المراجعة ${x.origin} · متاح تقديريًا بعد احتياجاته ${x.available}`:'لا يوجد مصدر كافٍ مؤكّد']
 case 'custody':return ['طلب '+x.ref,`${x.stage||'الشحن'} · ${x.collection||'بانتظار التحقق'} · مطلوب ${m(x.due)}`,x.confirmed_at&&x.documents?`مثبت ${m(x.confirmed)} · ${stamp(x.confirmed_at)} · إيصالات ${x.documents}`:'التحصيل بانتظار مستند مؤكّد',`تقرير لاحق ${x.archive??'غير متاح'}`]
 case 'returns':return ['طلب '+x.ref+' · '+stamp(x.at),`مرتجع ${m(x.amount)} · رد الحصة ${m(x.reversal)} · قيود مطابقة ${x.documents}`,x.pickup?`طلب قبض ${x.pickup} · ${x.state} · المطلوب ${m(x.requested)} · صافي الحجز ${m(x.held)}`:'لا طلب قبض متزامن مثبت',x.documents===1?'مراجعة القيد قبل التصحيح':'يلزم تدقيق المستند قبل أي تصحيح']
 case 'coverage':return [x.region,x.covered?'توجد تغطية مسجّلة':'يلزم تأكيد التغطية',`نواقص مفتوحة ${x.missing} · متابعات متأخرة ${x.late} · حملات بصفحة موثّقة ${x.verified}`,'لا توصية بالصرف من هذه القراءة وحدها']
 case 'partner':return [`بيان ${x.ref} · ${x.currency}`,`العرض ${m(x.total)} · العمولة ${m(x.fee)} · الضريبة ${m(x.tax)} · التحويل المثبّت ${m(x.fx_rate)}`,`المستحق ${m(x.due)} − دفعات ${m(x.paid)} + مردود ${m(x.refunded)} = ${m(settlement(x.due,x.paid,x.refunded))}`,x.invoiced?'مرجع فاتورة موجود':'مرجع فاتورة مفقود']
 case 'margin':{
  const ok=!x.missing&&[x.revenue,x.cost,x.loss,x.shares,x.support].every(Number.isFinite)
  return [x.product,`صافي القطع ${x.units} · مرتجع ${x.returned} · طلبات ${reference(x)}`,`الإيراد ${m(x.revenue)} − التكلفة ${m(x.cost)} − فاقد ${m(x.loss)} − حصص ${m(x.shares)} − دعم ${m(x.support)}`,ok?'مساهمة المنتج '+m(x.revenue-x.cost-x.loss-x.shares-x.support):'لا نتيجة نهائية · تكلفة أو بيانات ناقصة']
 }
 case 'catalogue':return [x.product,[x.no_image&&'صورة ناقصة',x.incomplete&&'وصف ناقص',x.shared&&'صورة مشتركة',x.ambiguous&&'اسم مكرر'].filter(Boolean).join(' · '),stamp(x.at)]
 case 'questions':return [pick(topicNames,x.topic,'محتوى'),`طلبات شرح ${x.missing} · يحتاج تصحيحًا ${x.inaccurate}`,`نسخة ${x.version} · حتى ${stamp(x.live_until)}`]
 case 'system':return [x.app+' · إصدار '+(x.version||'غير محدد')+' · بناء '+(x.build||'غير محدد'),`أول ظهور ${stamp(x.first_at)} · آخر ظهور ${stamp(x.last_at)}`,`التكرار ${x.occurrences} · ${x.severity} · ${x.state}`]
 case 'impact':return [x.arm==='assistant'?'بمساعدة':'يدوي',`عيّنة ${x.samples} · مسلّم ${x.delivered} · صافي القيمة ${m(x.net)}`]
 case 'testAccounts':return ['دفتر التدريب',`اشتراكات ${x.months} · استردادات ${x.reversals} · صافي الخصم التجريبي ${m(x.credits)}`]
 default:throw Error('forbidden')
 }
}
export function reviewRows(tool,data){
 const [title,route,hint]=sections[tool]
 const rows=data.rows.slice(0,20)
 const cards=rows.map(x=>rowText(tool,x))
 let note=''
 if(tool==='shift'&&cards.length)note='مسوّدة تسليم النوبة\n'+cards.map(c=>c.join(' · ')).join('\n')
 if(tool==='partner'&&cards.length)note='هل يمكن مطابقة الفاتورة والدفعات والمردودات للبيان '+rows[0].ref+' مع سعر التحويل المثبّت؟'
 if(tool==='returns'&&cards.length)note='أرجو تدقيق حجز القبض وقيد المرتجع للطلب '+rows[0].ref+' قبل اقتراح التصحيح.'
 const a=rows.find(x=>x.arm==='assistant'),b=rows.find(x=>x.arm==='manual')
 const impact=tool==='impact'?(a&&b&&a.net!=null&&b.net!=null?'فرق صافي القيمة لكل طلب مسجّل · '+moneyText(a.net/a.samples-b.net/b.samples):'لا توجد عينتان كافيتان لقياس الفرق.'):''
 return `<section class="panel"><h2>${title}</h2><p>${hint}</p><p>قراءة ${stamp(data.at)} · حتى 20 نتيجة</p>
 <div class="nal-row">${opButton('inspect','تحديث ومطابقة المصدر',false,Object.keys(sections).indexOf(tool))}<a class="button secondary" href="#${route}">فتح السجل الأصلي</a>
 ${tool==='system'?'<a class="button secondary" href="#backups">حالة النسخ</a>':''}
 ${tool==='questions'?opButton('editor','مراجعة المواد واعتمادها'):''}</div>
 ${impact?`<p>${E(impact)}</p>`:''}
 ${cards.map(([name,...body])=>`<article><h3>${E(String(name))}</h3>${body.map(x=>`<p>${E(String(x))}</p>`).join('')}</article>`).join('')||'<p>لا نتائج ظاهرة ضمن الصلاحيات وحدود العيّنة.</p>'}
 ${note?`<label>مسوّدة داخلية للمراجعة دون إرسال<textarea rows="5">${E(note)}</textarea></label>`:''}</section>`
}
function referencePanel(){
 return `<section class="panel"><h2>سؤال عن المشروع</h2><p>اختيار سؤال يفتح الدليل الداخلي، بلا أي إرسال إلى محرك بحث.</p>
 <details><summary>كيف تتم مراجعة سبب تأخر الطلب؟</summary><p>يلزم البدء بآخر إسناد ومهلة المتابعة في محقّق الطلب، ثم مطابقة النقص والحجز في <a href="#stock">المستودع</a>.</p></details>
 <details><summary>لماذا اختلف الربح؟</summary><p>مراجعة قيود المرتجع والتكلفة المفقودة قبل المقارنة في <a href="#profitability">تقرير الربحية</a>.</p></details>
 <details><summary>ما الذي يحمي بيانات المختبر؟</summary><p>تُراجع الصلاحيات مع كل عملية، وتجارب المقارنة اصطناعية. <a target="_blank" rel="noreferrer noopener" href="https://github.com/louay1992/NatureCare/blob/chatgpt/naturecare-ai-expansion/docs/nature-ai-lab.ar.md">دليل المختبر</a></p></details>
 <h3>بحث عام منفصل</h3><p>يفتح سؤالًا ثابتًا بصفحة مستقلة. لا تنتقل سجلات أو كلمات من اللوحة.</p>
 ${['قياس أثر تدريب المبيعات','دليل Meta لتصميم الإعلانات','إدارة مخزون المتجر'].map(q=>`<p><a target="_blank" rel="noreferrer noopener" href="https://www.google.com/search?q=${encodeURIComponent(q)}">${E(q)}</a></p>`).join('')}</section>`
}

function deskEntry(enabled){
 return `<section class="panel nal-desk"><div class="nal-row">${opButton('morning','صباح المالك',!enabled)}${opButton('editor','المهام والمعرفة والتصحيح')}</div>
  <form data-lookup class="nal-row"><label>محقّق الطلب<input type="text" inputmode="numeric" name="reference" maxlength="19" required placeholder="رقم الطلب"></label><button type="submit" class="button primary" ${enabled?'':'disabled'}>التحقق من السجل</button></form>
  <details><summary>مراجعة التشغيل والمالية والأداء</summary><div class="nal-row">${Object.values(sections).map(([label],i)=>opButton('inspect',label,!enabled,i)).join('')}${opButton('references','أسئلة المشروع والويب',!enabled)}</div></details>
  <div data-desk-output tabindex="-1" class="nal-stack" aria-live="polite"></div></section>`
}

export function webSettings({config:c,units,paused}){
  const active=c.enabled&&!paused.length
  const on=role=>active&&c.roles.includes(role)
  return `<header><div><h1>إعدادات زَهرة ووَردة</h1>
    <p>مساعدتا البيع والمتابعة على الويب · نسخة ${number(c.revision)}</p></div>
    <strong class="nal-state">${active?'المساعدة مفعّلة':'المساعدة متوقّفة'}</strong></header>
    <form class="panel" data-web-settings data-unsaved>
    <fieldset><legend>مين فيهن يستخدمن المساعدة؟</legend>
      ${toggle('marketer','زَهرة للمسوّقات · '+counted(units.marketer,'وحدة')+' يوميًا',on('marketer'))}
      ${toggle('supervisor','وَردة للمشرفات · '+counted(units.supervisor,'وحدة')+' شهريًا',on('supervisor'))}
    </fieldset>
    <p>الاختيار يشمل كل الحسابات المؤهّلة بالدور المحدّد. كل مستخدمة بتوافق على المساعدة عند فتحها، وبتقدر تسحب موافقتها من السجل.</p>
    <p>تجهيز المسودّة يستهلك وحدتين مرة واحدة. المعالجة محلية، بدون خصم من المحفظة أو إرسال المحادثات لمزوّد خارجي.</p>
    ${paused.length?'<p role="alert">أُوقفت المساعدة تلقائيًا. يلزم مراجعة السبب قبل استئنافها.</p>':''}
    <div class="nal-row">
      <button type="submit" class="button primary" ${paused.length?'disabled':''}>حفظ الإتاحة</button>
      ${button('stop','إيقاف للجميع','danger',!c.enabled)}
    </div></form>`
}

export function createNatureLab({client,bloom,verifyAccess,verifyOwner,confirm,canRead,openSource,revisionsBlock}) {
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
  let editor=null,record=null
  const deskTask=async(action,index,form,control)=>{
    if(!live||busy||!overview||unresolved)return
    const output=panel.querySelector('[data-desk-output]')
    if(!output)return
    const current=()=>live&&output.isConnected
    const authorized=async()=>current()&&await verifyAccess()&&current()&&await verifyOwner()&&current()
    const read=async(name,args,permission)=>{
      if(!current()||!canRead(permission))throw Error('forbidden')
      const {data,error}=await client.rpc(name,args).abortSignal(controller.signal)
      if(error||!current()||!canRead(permission))throw Error('forbidden')
      return data
    }
    const lookup=reference=>read('admin_ai_order_snapshot',{p_ref:reference,p_supply:canRead('stock')},'orders')
    busy=true
    const free=working(control,'جارٍ التنفيذ…')
    panel.inert=true
    root.setAttribute('aria-busy','true')
    try{
      const payload={action}
      if(Object.hasOwn(ops,action)){
        const route=['trial','adopt','undo'].includes(action)
        const row=(route?editor.routes:editor.topics)[index]
        payload.version=row.version
        payload.target=route?row.task:row.topic
        if(action==='trial'){
          const provider=form.get('provider')
          payload.policy={provider,model:provider==='local'?'rules-v1':provider==='manual'?'none':editor.model,
            limit:Number(form.get('limit')),timeout:Number(form.get('timeout'))}
        }else if(route)payload.policy=action==='undo'?row.previous:row.trial
        const review=route?taskNames[row.task]+' · '+payload.policy.model+' · '+counted(payload.policy.limit,'نتيجة')+' · '+number(payload.policy.timeout)+' ث':editor.templates[row.topic][1]
        if(action!=='trial'&&!await confirm(ops[action]+'؟',review,'تأكيد'))return
      }
      tell('جارٍ التحقّق من المصدر…')
      if(!await authorized())throw Error('forbidden')
      if(action==='editor'||Object.hasOwn(ops,action)){
        record=null
        const response=await invoke(payload)
        if(!current())return
        editor=response
        output.innerHTML=editorView(editor)
        tell(action==='trial'?'يلزم مراجعة التجربة قبل الاعتماد. الإعداد الحالي لم يتبدّل.':'تم تحديث سجل المراجعة.')
        return
      }
      const gate=await invoke({action:'overview'})
      if(!current()||!gate.config?.enabled||gate.config.revision!==overview.config.revision)throw Error('stale_revision')
      if(action==='inspect'||action==='references'){
        record=editor=null
        if(action==='references'){output.innerHTML=referencePanel();tell('');return}
        const tool=Object.keys(sections)[index]
        const allowed=()=>tool&&canRead(sections[tool][1])&&
          (!['partner','returns','custody'].includes(tool)||canRead('financial-statements'))&&
          (tool!=='coverage'||canRead('stock'))
        if(!allowed())throw Error('forbidden')
        const data=await invoke({action:'expand',tool,params:{}})
        if(!await authorized()||!allowed())throw Error('forbidden')
        output.innerHTML=reviewRows(tool,data)
        tell('')
        return
      }
      if(action==='morning'){
        record=null
        const results=await Promise.allSettled([read('admin_attention',{},'orders'),read('admin_stock_attention',{},'stock'),read('admin_home_trends',{p_days:7},'orders')])
        if(!await authorized())throw Error('forbidden')
        output.innerHTML=morningView(...results.map(row=>row.value))
      }else if(action==='lookup'){
        record=null
        const ref=String(form.get('reference')||'').trim().replace(/[٠-٩۰-۹]/g,x=>x.charCodeAt(0)%16)
        if(!/^[1-9]\d{0,18}$/.test(ref))throw Error('invalid_reference')
        const order=await lookup(ref)
        if(!order?.id||String(order.number)!==ref||!current())throw Error('not_found')
        const changes=await read('admin_order_revisions',{p_order:order.id},'orders').catch(()=>null)
        if(!await authorized()||!canRead('orders'))throw Error('forbidden')
        record={id:order.id,decision:order.decision?.id}
        output.innerHTML=caseView(order,changes,revisionsBlock)
      }else{
        const link={kind:action}
        const route=action.startsWith('stock-')?'stock':action==='open-decision'?'decisions':'orders'
        if(!canRead(route))throw Error('forbidden')
        if(action==='open-order'||action==='open-decision'){
          const fresh=await lookup(record.id)
          if(fresh?.id!==record.id||action==='open-decision'&&(!record.decision||fresh.decision?.id!==record.decision))throw Error('stale_revision')
          link.id=action==='open-order'?fresh.id:fresh.decision.id
        }else if(!['orders-stale','orders-waiting','orders-pricing','stock-holds','stock-requests'].includes(action))return
        if(!current()||!canRead(route))throw Error('forbidden')
        await openSource(link,()=>current()&&canRead(route))
      }
      if(current())tell('')
    }catch(error){
      if(current()){
        output.replaceChildren()
        record=editor=null
        tell(pick(messages,error.message,'تعذّر تأكيد السجل أو تغيّرت صلاحيته. يمكن إعادة فتح المصدر.'),true)
      }
    }finally{
      busy=false
      if(live){
        panel.inert=false
        root.removeAttribute('aria-busy')
        if(current())(note.textContent?note:output).focus()
      }
    }
  }

  function draw(caseId) {
    record=editor=null
    panel.innerHTML=(unresolved?button('status','التحقق من إيصال المهمة'):'')+
      (overview?.webRelease?webSettings(overview):overview?labView(overview,bloom,caseId):button('overview','إعادة تحميل الإعدادات'))
    if(unresolved)for(const b of panel.querySelectorAll('[data-lab=read],[data-lab=simulate],[data-lab=check]'))b.disabled=true
  }
  // A change that was refused, or got no answer, leaves the form with its choices, unless the server has another version by now.
  async function keeps(revision){
    try{
      const now=await invoke({action:'overview'})
      if(!live)return true
      if(now.config?.revision!==revision&&Array.isArray(now.facts)&&Array.isArray(now.metrics)){overview=now;return false}
    }catch{}
    return true
  }
  async function send(action,factId,patch,control){
    if(!live||busy||(!overview&&action!=='overview'&&action!=='status'))return
    busy=true
    const revision=overview?.config.revision
    const caseId=Number(panel.querySelector('[data-case]')?.value||1)
    const task=pick({simulate:{skill:'lab.simulate',input:{caseId}},check:{skill:'provider.check',input:{}},
      read:{skill:'knowledge.read',input:{factId}}},action,null)
    let confirmed=false,free=()=>{}
    try{
      let prompt=pick(confirmations,action,null)
      if(overview?.webRelease&&action==='configure'){
        const names=patch.roles.map(r=>r==='marketer'?'زَهرة للمسوّقات':'وَردة للمشرفات')
        prompt=['حفظ الإتاحة على الويب؟','تعمل المساعدة بعد الحفظ للفئات التالية فقط. '+names.join(' و'),'حفظ']
      }
      if(overview?.webRelease&&action==='stop')prompt=['إيقاف المساعدة للجميع؟','تتوقّف المهام الجديدة للمسوّقات والمشرفات على الويب.','إيقاف','danger']
      if(action==='check'&&overview.config.provider==='simulation')prompt=null
      if(action==='approve'||action==='withdraw'){
        if(!Object.hasOwn(sources,factId))return
        prompt=[action==='approve'?'اعتماد النص للمختبر؟':'سحب اعتماد النص؟',sources[factId][1],'تأكيد']
      }
      if(prompt&&(!await confirm(...prompt)||!live))return
      free=working(control,'جارٍ التنفيذ…')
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
        result=overview.webRelease?'تم حفظ إعدادات المساعدة.':'حُدّث المختبر.'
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
      if(!task&&!confirmed&&overview&&action!=='status'){
        const stays=await keeps(revision)
        if(!live)return
        if(!stays)draw(caseId)
        tell(pick(messages,error.message,'تعذّر تأكيد التغيير.')+(stays?' بقيت اختياراتك هنا.':''),true)
        return
      }
      overview=null
      if(task&&error.rejected)unresolved=null
      draw(caseId)
      tell(confirmed?'اكتمل الأمر وتعذّر تحديث العرض. يمكن إعادة تحميل الإعدادات.':
        pick(messages,error.message,unresolved?'انقطع الرد. يلزم التحقق من الإيصال أولًا.':'تعذّر تحميل الإعدادات أو تأكيد التغيير. يلزم تحديث العرض.'),true)
    }finally{
      free()
      busy=false
      if(live){
        root.removeAttribute('aria-busy')
        panel.inert=false
        if(note.textContent)note.focus()
      }
    }
  }
  root.addEventListener('change',event=>{
    if(event.target.name==='provider'&&!event.target.closest('[data-route]'))panel.querySelector('[name=model]').parentElement.hidden=event.target.value!=='openai'
  })
  root.addEventListener('submit',event=>{
    event.preventDefault()
    if(event.target.hasAttribute('data-lookup')){void deskTask('lookup',0,new FormData(event.target),event.submitter);return}
    if(event.target.hasAttribute('data-route')){void deskTask('trial',Number(event.target.dataset.route),new FormData(event.target),event.submitter);return}
    if(event.target.hasAttribute('data-web-settings')){
      const form=new FormData(event.target)
      const roles=['marketer','supervisor'].filter(role=>form.has(role))
      if(!roles.length){
        tell('يلزم اختيار دور واحد على الأقل أو استخدام «إيقاف للجميع».',true)
        note.focus()
        return
      }
      void send('configure',null,{roles},event.submitter)
      return
    }
    const patch=labPatch(new FormData(event.target))
    if(!patch){
      tell('يلزم إدخال اسم النموذج فقط، بحروف إنجليزية وأرقام ونقطة أو شرطة أو شرطة سفلية.',true)
      panel.querySelector('[name=model]').focus()
      return
    }
    void send('configure',null,patch,event.submitter)
  })
  root.addEventListener('click',event=>{
    const b=event.target.closest('button[data-lab]')
    if(b&&!b.disabled){void send(b.dataset.lab,b.dataset.fact,undefined,b);return}
    const desk=event.target.closest('button[data-desk]')
    if(desk&&!desk.disabled)void deskTask(desk.dataset.desk,Number(desk.dataset.index),undefined,desk)
  })
  return {root,reload:()=>send('overview'),destroy(){live=false;controller.abort();overview=null;unresolved=null;root.replaceChildren()}}
}
