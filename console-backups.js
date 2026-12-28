// Owner-only lazy route. Catalog, job responses and recovery credentials live in memory only.
import { escapeHTML as E,number,clock,longDate,longDateTime,span,waiting } from './console-model.js'
import { askAsTyped } from './console-search.js'
import { noRows } from './console-views.js'
import { arabicError, createLeaveGuard, tellForm, working } from './console-feedback.js'

const states = {
  verified:'موثّقة', unverified:'غير موثّقة', missing:'غائبة عن الحاوية',
  queued:'في الانتظار', running:'قيد التنفيذ', succeeded:'نجحت',
  failed:'فشلت', recovery_required:'تحتاج استردادًا', cancelled:'ملغاة',
}
const origins = {owner:'طلب المالك',schedule:'مجدولة',safety:'نسخة أمان',workflow:'تشغيل خارجي',deployment:'فحص النشر',historical:'سجل سابق'}
const actions = {create:'إنشاء نسخة',verify:'فحص البصمة',catalog:'مزامنة الفهرس',schedule:'تعديل الجدول',download:'تجهيز التنزيل',restore:'استعادة',cleanup:'تنظيف مؤقت'}
const stages = {
  starting:'البدء', validating:'فحص النسخة والمفتاح', verifying:'مقارنة البصمة',
  maintenance:'الصيانة', safety_backup:'حفظ نسخة أمان', restoring_database:'استعادة البيانات',
  restoring_storage:'استعادة الملفات', recovering_storage:'إصلاح الملفات', recovery_queued:'بانتظار الإصلاح',
  recovery_waiting:'بانتظار مفتاح الاسترداد', exporting:'تصدير البيانات وتشفيرها', cleaning:'تنظيف الملفات المؤقتة',
}
const reasons = {
  VERSION_LIST_FAILED:'تعذّر جرد الإصدارات السابقة. يلزم التحقق من صلاحية قراءة الإصدارات.', VERSION_UNAVAILABLE:'لا يوجد إصدار سابق بالحجم المسجّل.',
  BACKUP_CHECKSUM:'البصمة لا تطابق الأرشيف. يلزم مراجعة سلامة النسخة قبل استخدامها.',
  OWNER_REVOKED:'تغيّرت صلاحية مقدّم الطلب.', BACKUP_UNVERIFIED:'النسخة غير موثّقة.',
  SCHEMA_INCOMPATIBLE:'بنية النسخة غير متوافقة.', RECOVERY_KEY_INVALID:'مفتاح الاستعادة غير صحيح.',
  RESTORE_ROLLED_BACK:'أُعيدت ملفات نسخة الأمان.', WORKER_INTERRUPTED:'انقطع عمل المنفّذ.',
  EXPORT_FAILED:'تعذّر إكمال النسخة. يلزم مراجعة المنفّذ وإنشاء نسخة يدوية.',
}
const format = t=>t&&Number.isFinite(Date.parse(t))?longDateTime(t):''
const time = t=>format(t)||'غير متاح'
const planned = m=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':')
const known = n=>n==null?'غير مسجّل':number(n)
function size(n) {
  if(n==null)return 'غير متاح'
  const unit=Math.min(4,Math.floor(Math.log10(Math.max(1,Number(n)))/3))
  return `<bdi dir="ltr">${Number((n/1000**unit).toFixed(2))} ${['B','KB','MB','GB','TB'][unit]}</bdi>`
}
const duration = row=>{
  if(!row.started_at||!row.finished_at)return '—'
  const s=Math.max(0,Math.round((Date.parse(row.finished_at)-Date.parse(row.started_at))/1000))
  return s<60?s+' ث':Math.floor(s/60)+' د '+(s%60)+' ث'
}
const badge = state=>`<span class="bc-badge ${E(state)}">${E(states[state]||state)}</span>`
const list = (items,selected)=>Object.entries(items).map(([v,label])=>
  `<option value="${E(v)}" ${selected===v?'selected':''}>${E(label)}</option>`).join('')
const planText = plan=>plan.every_hours===24?'يوميًا عند '+planned(plan.at_minute):
  'كل '+span(plan.every_hours,'ساعة')+' · '+Array.from({length:24/plan.every_hours},(_,i)=>planned(plan.at_minute%(plan.every_hours*60)+i*plan.every_hours*60)).join('، ')
const fileName = key=>`<code dir="ltr">${E(key||'—')}</code>`
const line = (title,html)=>`<div><dt>${title}</dt><dd>${html}</dd></div>`

function downloadLink(job) {
  if(job.action!=='download'||job.status!=='succeeded'||!job.download)return ''
  try {
    const u=new URL(job.download.url)
    if(u.protocol!=='https:'||u.username||u.password||u.port||!/^s3\.[a-z0-9-]+\.backblazeb2\.com$/.test(u.hostname)
      || !(Date.parse(job.download.expires_at)>Date.now()))return ''
    return `<a class="button secondary" href="${E(u.href)}" data-expires="${Date.parse(job.download.expires_at)}" rel="noreferrer" download>تنزيل مشفّر</a>`
  } catch {return ''}
}
async function recoveryEnvelope(file, transport) {
  if(!file?.size||file.size>65536)throw Error('key')
  const matches=(await file.text()).match(/AGE-SECRET-KEY-1[023456789ACDEFGHJKLMNPQRSTUVWXYZ]{58}/g)
  if(matches?.length!==1)throw Error('key')
  const key=await crypto.subtle.importKey('jwk',transport.jwk,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt'])
  const bytes=new TextEncoder().encode(matches[0])
  matches[0]=''
  try {
    const cipher=await crypto.subtle.encrypt({name:'RSA-OAEP'},key,bytes)
    return btoa(String.fromCharCode(...new Uint8Array(cipher)))
  } finally {bytes.fill(0)}
}

export function createBackupCenter({backend,icon,verifyAccess,verifyOwner,leaveGuard=createLeaveGuard()}) {
  const root=document.createElement('section')
  root.className='bc'
  root.setAttribute('aria-labelledby','backup-heading')
  const find=s=>root.querySelector(s)
  const button=(action,label,glyph='',style='secondary',extra='')=>
    `<button type="button" class="button ${style}" data-bc="${action}" ${extra}>${glyph?icon(glyph):''}${label}</button>`
  let data, alive=true, writing=false, reading=false, ticket=0, timer, expiry, delay, selected, opener
  let tab='files',query='',filter='',page=0,file=null
  root.innerHTML=`<div class="page-heading">
    <div><div class="eyebrow" dir="ltr">BACKBLAZE B2</div><h1 id="backup-heading">النسخ الاحتياطي</h1>
    <p>قاعدة البيانات وملفات التخزين · التوقيت في دمشق</p></div>
    <div class="bc-tools"><a class="button secondary" href="/owner#owner-health" target="_blank" rel="noopener">صحة النظام والأداء</a>${button('catalog','مزامنة الفهرس','arrows-clockwise')}${button('create','نسخة الآن','plus','primary')}</div>
  </div>
  <div class="bc-message" role="status" tabindex="-1"></div>
  <div class="bc-status"></div>
  <section class="panel bc-panel">
    <div class="bc-bar"><div class="bc-tabs">${button('files','الأرشيف','archive')}${button('jobs','سجل العمليات','clock-counter-clockwise')}</div>
      ${button('reload','تحديث','arrows-clockwise')}</div>
    <div class="bc-filters"><input type="search" dir="rtl" maxlength="100" aria-label="البحث في السجل أو الأرشيف" placeholder="اسم الملف أو تاريخ النسخة ‎2026-12-18‎">
      <select aria-label="فلتر النتائج"></select>${button('clear','مسح')}</div>
    <div class="bc-scope"></div>
    <div class="bc-results" aria-live="polite"></div><div class="bc-pager"></div>
  </section>
  <dialog aria-labelledby="bc-title"></dialog>`
  const dialog=find('dialog'), search=find('input[type=search]'), choice=find('select')
  function tell(message,bad=false) {
    const el=find('.bc-message')
    el.classList.toggle('bad',bad)
    el.textContent=message
  }
  function controls() {
    for(const node of root.querySelectorAll('button[data-bc]')){
      const key=node.dataset.bc
      node.disabled=writing||node.hasAttribute('data-block')||(reading&&['reload','next','prev','detail','plan','catalog','create'].includes(key))
        ||(!data&&['catalog','create','plan'].includes(key))
    }
    search.disabled=choice.disabled=writing
    if(dialog.open)for(const node of dialog.querySelectorAll('input,select,button'))node.disabled=writing||node.hasAttribute('data-block')
  }
  function tabs() {
    for(const node of root.querySelectorAll('.bc-tabs button'))node.setAttribute('aria-pressed',String(tab===node.dataset.bc))
    const filters=tab==='files'?{verified:states.verified,unverified:states.unverified,missing:states.missing,...origins}:
      {queued:states.queued,running:states.running,failed:states.failed,recovery_required:states.recovery_required,
       succeeded:states.succeeded,cancelled:states.cancelled,...actions}
    choice.innerHTML=list({'':'كل الحالات والأنواع',...filters},filter)
    search.value=query
    find('.bc-scope').innerHTML=file?`سجل النسخة ${fileName(file)} ${button('files','العودة للأرشيف')}`:''
  }
  const metric=(title,value,note,glyph)=>`<article class="panel"><div>${icon(glyph)}${title}</div><strong>${value}</strong><small>${note}</small></article>`
  // The place of the figures and of the schedule, before the first answer.
  function awaiting() {
    find('.bc-status').innerHTML=`<div class="bc-stats">${[['آخر نسخة موثّقة','calendar-blank'],['النسخ الموثّقة','shield-check'],['حجم النسخ الموثّقة','stack'],['طلبات نشطة','clock-counter-clockwise']]
      .map(([title,glyph])=>metric(title,'…',title==='طلبات نشطة'?button('jobs','عرض السجل'):'&nbsp;',glyph)).join('')}</div>
    <div class="panel bc-info"><div><b>…</b><span>&nbsp;</span></div>${button('plan','ضبط الجدول','gear-six','secondary',`data-block`)}<div class="bc-worker"><span>&nbsp;</span><span>&nbsp;</span></div></div>`
    find('.bc-results').innerHTML=waiting('جارٍ قراءة فهرس النسخ',{row:66,head:46,card:222})
  }
  function overview() {
    const {summary:s,plan,worker:w,checked_at:now}=data
    const age=t=>t?(Date.parse(now)-Date.parse(t))/3600000:Infinity
    const paused=Date.parse(plan.paused_until)>Date.parse(now)
    const alerts=[]
    if(plan.worker_ready===false)alerts.push('بانتظار أول اتصال للمنفّذ المحدّث قبل ضبط الجدول وفحص الإصدارات.')
    if(w.maintenance)alerts.push('النظام في وضع الصيانة.')
    if(age(w.last_seen_at)>0.5||w.error_code)alerts.push(w.error_code?'أبلغ المنفّذ عن خطأ.':'تأخّر اتصال المنفّذ. قد تتأخر الطلبات والنسخ المجدولة.')
    if(!s.latest||age(s.latest)>plan.every_hours+2)alerts.push(s.latest?'تجاوز عمر آخر نسخة الفترة المحددة بأكثر من ساعتين.':'لا توجد نسخة موثّقة في الفهرس.')
    if(data.attention)alerts.push(button('attention','متابعة الاسترداد'))
    if(s.missing)alerts.push(button('missing','غائبة عن الحاوية · '+known(s.missing)))
    if(s.unverified)alerts.push(button('unverified','غير موثّقة · '+known(s.unverified)))
    find('.bc-status').innerHTML=`<div class="bc-stats">
      ${metric('آخر نسخة موثّقة',s.latest?longDate(s.latest):'—',s.latest?'الساعة '+clock(s.latest):'بانتظار نسخة','calendar-blank')}
      ${metric('النسخ الموثّقة',known(s.verified),'حسب آخر جرد للحاوية','shield-check')}
      ${metric('حجم النسخ الموثّقة',size(s.bytes),s.previous_bytes!=null?'إصدارات سابقة إضافية · '+size(s.previous_bytes):'دون الإصدارات السابقة','stack')}
      ${metric('طلبات نشطة',known(data.pending),button('jobs','عرض السجل'),'clock-counter-clockwise')}
    </div>
    <div class="panel bc-info">
      <div><b>${paused?'الجدول متوقف مؤقتًا':planText(plan)}</b>
        <span>${paused?'الاستئناف '+time(plan.paused_until)+' · ':''}الموعد التالي ${time(plan.next_due)}</span></div>
      ${button('plan','ضبط الجدول','gear-six','secondary',plan.worker_ready===false?'data-block':'')}
      <div class="bc-worker"><span>آخر اتصال بالمنفّذ ${time(w.last_seen_at)}</span><span>آخر دورة ناجحة ${time(w.last_success_at)}</span></div>
    </div>${alerts.length?`<div class="bc-alert" role="status">${icon('warning-circle')}${alerts.join(' ')}</div>`:''}`
  }
  function results() {
    const files=tab==='files'
    const headings=files?['تاريخ النسخة','المصدر','الحجم','ملفات التخزين','الحالة']:['تاريخ الطلب','العملية','المصدر','المدة','الحالة']
    const cells=r=>files?[time(r.created_at),E(origins[r.origin]||'غير مسجّل'),size(r.size_bytes),known(r.files),badge(r.state)]:
      [time(r.created_at),E(r.previous?'تنزيل إصدار سابق':actions[r.action]||r.action),E(origins[r.origin]||'غير مسجّل'),duration(r),badge(r.status)]
    const rows=data.rows.map((r,i)=>`<tr>${cells(r).map((value,k)=>`<td data-label="${headings[k]}">${value}</td>`).join('')}
      <td><div class="bc-tools">${files?'':downloadLink(r)}${button('detail',files?'معاينة':'التفاصيل','','secondary',`data-index="${i}"`)}</div></td></tr>`).join('')
    find('.bc-results').innerHTML=rows?`<table><thead><tr>${[...headings,'الإجراء'].map(label=>`<th>${label}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`:
      noRows({level:2,filtered:!!(query||filter),clear:button('clear','مسح البحث والفلاتر','x'),title:files?'لا نسخ مفهرسة بعد':file?'لا طلب لهذه النسخة':'لا عمليات بعد',icon:'archive',
        text:files?'يلزم طلب مزامنة الفهرس.':file?'قد تكون أقدم من بدء تسجيل العمليات.':'تظهر هنا كل عملية نسخ أو تنزيل.'})
    const n=data.page_size
    find('.bc-pager').innerHTML=`<span>${data.total?`${page*n+1} – ${page*n+data.rows.length} من ${known(data.total)} · `:''}قراءة اللوحة ${time(data.checked_at)}</span>
      <div class="bc-tools">${button('prev','السابق','','secondary',page?'':'data-block')}${button('next','التالي','','secondary',(page+1)*n<data.total?'':'data-block')}</div>`
    clearTimeout(expiry)
    const links=[...root.querySelectorAll('a[data-expires]')]
    if(links.length)expiry=setTimeout(()=>{if(alive){results();controls()}},Math.max(1,Math.min(...links.map(a=>Number(a.dataset.expires)))-Date.now()+10))
  }
  function scheduleRead() {
    clearTimeout(timer)
    if(alive)timer=setTimeout(()=>{
      if(!document.hidden&&!dialog.open&&!writing&&!reading&&!document.activeElement?.matches('.bc :is(input,select,button:focus-visible,a)'))void reload()
      else scheduleRead()
    },data?.pending?15000:60000)
  }
  // `behind` an open window: the page is read again under it, and a failure leaves what is there.
  async function reload(behind=false) {
    if(!alive||writing||dialog.open&&!behind)return
    clearTimeout(expiry)
    clearTimeout(timer);clearTimeout(delay)
    const id=++ticket
    reading=true; if(!data)awaiting()
    controls()
    find('.bc-results').setAttribute('aria-busy','true')
    try {
      const next=await askAsTyped(query,text=>backend.rpc('owner_backup_dashboard',{p_tab:tab,p_page:page,p_filter:filter,p_query:text,p_file:file}))
      if(!alive||id!==ticket)return
      if(!next?.summary||!Array.isArray(next.rows)||!next.plan||!next.worker)throw Error()
      data=next
      if(page>0&&!next.rows.length){page=0;return reload(behind)}
      overview();results()
    } catch {
      if(!alive||id!==ticket||behind)return
      data=null
      for(const el of ['.bc-status','.bc-pager'])find(el).replaceChildren()
      find('.bc-results').innerHTML='<div class="empty" role="alert">تعذّرت قراءة فهرس النسخ. يلزم التحقق من الاتصال وصلاحية المالك وتجهيز الخدمة، ثم الضغط على تحديث.</div>'
    } finally {
      if(alive&&id===ticket){reading=false;find('.bc-results').removeAttribute('aria-busy');controls();scheduleRead()}
    }
  }
  function switchTab(next, status='', key=null) {
    tab=next; page=0; query=''; filter=status; file=key; tabs();void reload()
  }
  function show(title,html) {
    if(!dialog.open)opener=document.activeElement
    dialog.innerHTML=`<div class="bc-bar"><h2 id="bc-title">${title}</h2>${button('close','إغلاق','x')}</div>
      ${html}<p class="bc-error" role="alert"></p>`
    if(!dialog.open)dialog.showModal()
    dialog.scrollTop=0;find('#bc-title').tabIndex=-1;find('#bc-title').focus()
  }
  function detail(row) {
    selected=row
    if(tab==='files') {
      const ok=row.state==='verified' && row.verified
      const ready=data.plan.worker_ready!==false
      const prior=row.state==='missing'
      show('معاينة النسخة',`<p>${badge(row.state)} · ${E(origins[row.origin]||'غير مسجّل')}</p>
        <dl>${line('إنشاء النسخة',time(row.created_at))}${line('آخر ظهور في الحاوية',time(row.last_seen_at))}
        ${line('الحجم المشفّر',size(row.size_bytes)+' · '+known(row.size_bytes)+' بايت')}${line('إعادة فحص البصمة',time(row.checked_at))}
        ${line('ملفات التخزين',known(row.files))}${line('حاويات التخزين',known(row.buckets))}
        ${prior?line('الإصدارات السابقة',known(row.previous_count))+line('حجم الإصدارات السابقة',size(row.previous_bytes))+line('آخر جرد للإصدارات',time(row.versions_at)):''}</dl>
        ${prior?'<p>غابت عن آخر جرد للملفات الحالية. يلزم استخدام مزامنة الفهرس لتحديث الإصدارات السابقة المتاحة.</p>':''}
        <p>اسم الأرشيف</p>${fileName(row.object_key)}<p>بصمة SHA-256</p>${fileName(row.sha256)}
        <p>الأرشيف مشفّر بمفتاح age. تشمل النسخة قاعدة البيانات وملفات التخزين. تعرض المعاينة بيانات الفهرس فقط.</p>
        <div class="bc-tools">${button('history','سجل هذه النسخة','clock-counter-clockwise')}
          ${ready&&prior&&row.previous_count>0&&row.sha256?button('previous','فحص وتنزيل إصدار سابق','download-simple'):''}
          ${ok?button('verify','فحص البصمة','shield-check','secondary',ready?'':'data-block')+button('download','تجهيز التنزيل','download-simple')+
           button('restore','استعادة','','danger',data.transport_key&&!data.worker.maintenance?'':'data-block'):''}</div>
        ${ok&&!data.transport_key?'<p>تتطلب الاستعادة اتصال المنفّذ لتجهيز مفتاح النقل.</p>':''}`)
    } else {
      show('تفاصيل العملية',`<p>${E(row.previous?'تنزيل إصدار سابق':actions[row.action]||row.action)} · ${badge(row.status)}</p>
        <dl>${line('وقت الطلب',time(row.created_at))}${line('المرحلة',E(stages[row.stage]||states[row.status]||'—'))}
        ${line('بدء التنفيذ',time(row.started_at))}${line('انتهاء التنفيذ',time(row.finished_at))}
        ${line('مدة التنفيذ',duration(row))}${line('آخر إشارة',time(row.heartbeat_at))}</dl>
        ${fileName(row.id)}${row.object_key?'<p>الأرشيف</p>'+fileName(row.object_key):''}
        ${row.safety_backup_key?'<p>نسخة الأمان</p>'+fileName(row.safety_backup_key):''}
        ${row.error_code?`<p class="bad">${E(reasons[row.error_code]||'يلزم مراجعة حالة المنفّذ والنسخة قبل إعادة المحاولة.')} ${fileName(row.error_code)}</p>`:''}
        ${row.plan?`<p>الجدول السابق · ${planText(row.previous_plan)}</p><p>الجدول الجديد · ${planText(row.plan)}</p>
            <p>موعد التنفيذ ${time(row.plan.next_due)} ${row.plan.paused_until?' · استئناف '+time(row.plan.paused_until):''}</p>`:''}
        ${row.count!=null?`<p>عدد الأرشيفات في الحاوية · ${known(row.count)}</p>`:''}
        ${row.download?`<p>ينتهي رابط التنزيل ${time(row.download.expires_at)}</p>${downloadLink(row)}`:''}
        ${row.recoverable?button('resume','الرجوع إلى نسخة الأمان','','danger'):''}
        ${row.cancellable?button('cancel','إلغاء الطلب','','danger'):''}`)
    }
  }
  function planEditor() {
    const plan=data.plan
    show('جدول النسخ بتوقيت دمشق',`<form data-do="schedule" data-unsaved>
      <label>التكرار<select name="hours">${list({24:'يوميًا',12:'كل 12 ساعة',6:'كل 6 ساعات'},String(plan.every_hours))}</select></label>
      <label>وقت النسخ ضمن اليوم · بفاصل 5 دقائق<input type="time" name="at" dir="ltr" step="300" required value="${clock(plan.at_minute)}"></label>
      <p data-preview></p><label>حالة النسخ التلقائي<select name="pause">
       ${list({0:Date.parse(plan.paused_until)>Date.parse(data.checked_at)?'استئناف الآن':'مفعّل',1:'توقيف ساعة',6:'توقيف 6 ساعات',24:'توقيف 24 ساعة'},'0')}</select></label>
      <p>تُنفّذ النسخة في أول دورة متاحة بعد الموعد. قد تتأخر دورة GitHub. يستمر النسخ اليدوي ونسخ الأمان أثناء التوقيف.</p>
      <button class="button primary">حفظ الجدول</button></form>`)
    const form=find('[data-do=schedule]')
    form.oninput=()=>{
      const [h,m]=form.elements.at.value.split(':').map(Number)
      find('[data-preview]').textContent=Number.isFinite(m)?planText({every_hours:Number(form.elements.hours.value),at_minute:h*60+m}):''
    }
    form.oninput()
  }
  function confirm(action) {
    const recovery=['restore','resume'].includes(action)
    const info={
      create:['إنشاء نسخة الآن','تُصدّر البيانات والملفات وتُشفّر وتُرفع إلى Backblaze، ثم يُعاد تنزيلها للتحقّق من بصمتها.'],
      catalog:['مزامنة الفهرس','سيجرد المنفّذ الأرشيفات وملفات التحقق والإصدارات السابقة للملفات الغائبة. تبقى السجلات السابقة محفوظة.'],
      cancel:['إلغاء الطلب','سيُلغى الطلب فقط إذا كان لا يزال في الانتظار.'],
      verify:['فحص البصمة','سيقرأ المنفّذ الأرشيف المشفّر كاملًا لمقارنة بصمته. قد تترتب كلفة نقل. لا تتغير بيانات النظام.'],
      previous:['فحص وتنزيل إصدار سابق','سيُقرأ أحدث إصدار سابق يطابق الحجم المسجّل. لن يظهر رابط التنزيل المؤقت إلا بعد مطابقة البصمة الأصلية. قد تترتب كلفة نقل.'],
      download:['تجهيز التنزيل','سيظهر رابط خاص في سجل العمليات لمدة عشر دقائق من اكتمال التجهيز. تحتاج مفتاح age لفتح الملف.'],
      restore:['استعادة النسخة','سيُستبدل محتوى التشغيل والملفات بعد إنشاء نسخة أمان. يتوقف النظام مؤقتًا وتلزم إعادة الدخول. تبقى حسابات الدخول وصلاحيات الإدارة الحالية.'],
      resume:['إصلاح الاستعادة','سيستعيد المنفّذ الملفات من نسخة الأمان ويتحقّق منها قبل إعادة فتح التطبيق.'],
    }[action]
    show(info[0],`<p>${info[1]}</p>
      ${selected?fileName(action==='resume'?selected.safety_backup_key:action==='cancel'?selected.id:selected.object_key):''}
      ${selected?.size_bytes!=null?`<p>${time(selected.created_at)} · ${size(selected.size_bytes)}</p>`:''}
      <form data-do="${action}" autocomplete="off" data-unsaved>
        ${recovery?`<label>ملف مفتاح الاستعادة<input type="file" name="identity" required></label>
          <label>كتابة «استعادة» للتأكيد<input name="word" required pattern="استعادة" autocomplete="off"></label>`:''}
        <button class="button ${recovery||action==='cancel'?'danger':'primary'}">تأكيد · ${info[0]}</button>
      </form>`)
  }
  async function submit(form) {
    if(writing||!alive||!dialog.open||!data)return
    const action=form.dataset.do, values=new FormData(form), row=selected
    const report=msg=>{if(alive&&dialog.open)tellForm(find('.bc-error'),msg)}
    const free=working(form.querySelector('button'),action==='schedule'?'جارٍ الحفظ…':'جارٍ التسجيل…')
    writing=true;controls();report('')
    try {
      if(!await verifyAccess() || !alive || !await verifyOwner(report) || !alive || !dialog.open)return
      let rpc='owner_request_backup', args={p_action:action,p_object_key:row?.object_key??null}
      if(action==='schedule'){
        const [h,m]=values.get('at').split(':').map(Number)
        rpc='owner_backup_control'
        args={p_action:action,p_revision:data.plan.revision,p_hours:Number(values.get('hours')),p_minute:h*60+m,p_pause:Number(values.get('pause'))}
      } else if(action==='verify'||action==='previous'||action==='cancel'){
        rpc='owner_backup_control'
        args={p_action:action,p_key:action==='cancel'?row.id:row.object_key}
      } else if(action==='restore'||action==='resume'){
        if(values.get('word')!=='استعادة'||!data.transport_key)return
        if(action==='resume'){rpc='owner_resume_backup_restore';args={p_job_id:row.id}}
        const input=form.elements.identity
        try {
          args.p_encrypted_identity=await recoveryEnvelope(values.get('identity'),data.transport_key)
        } catch {report('يلزم التحقق من ملف مفتاح age ومن اتصال المنفّذ. الحد الأقصى 64 كيلوبايت.');return}
        finally {input.value='';values.delete('identity')}
        args.p_confirmation=values.get('word');args.p_transport_key=data.transport_key.id
      }
      if(!alive || !dialog.open)return
      const result=await backend.rpc(rpc,args)
      if(!alive)return
      if(!result?.id)throw Error()
      dialog.close()
      tell(result.existing?'الطلب موجود مسبقًا. يلزم متابعة حالته في السجل.':action==='schedule'?'حُفظ جدول النسخ.':
        action==='cancel'?'أُلغي الطلب.':'سُجّل الطلب. يمكنك إغلاق اللوحة ومتابعة النتيجة من السجل.')
      writing=false
      switchTab(action==='schedule'?'files':'jobs')
    } catch (error) {
      // What was typed stays, with the reason in it. An answer that was lost may have been saved: the page is read again
      // behind the window, so the next press goes over the schedule the server has now.
      if(alive){
        writing=false;controls()
        report(arabicError(error,'تعذّر تأكيد العملية. يلزم مراجعة الجدول وسجل العمليات قبل إعادة المحاولة.',{write:true}))
        void reload(true)
      }
    } finally {writing=false;free();if(alive)controls()}
  }
  const leave=leaveGuard.window(dialog,{busy:()=>writing})
  dialog.onclose=()=>{dialog.replaceChildren();selected=null;if(opener?.isConnected)opener.focus({preventScroll:true});opener=null}
  dialog.onsubmit=e=>{e.preventDefault();void submit(e.target)}
  root.onclick=e=>{
    const a=e.target.closest('a[data-expires]')
    if(a&&Date.now()>=Number(a.dataset.expires)){e.preventDefault();a.remove();tell('انتهت صلاحية الرابط. يمكن إعادة تجهيز التنزيل.',true);return}
    const target=e.target.closest('button[data-bc]')
    if(!target||target.disabled||writing||!alive)return
    const action=target.dataset.bc
    tell('')
    if(action==='close')void leave()
    else if(action==='detail')detail(data.rows[Number(target.dataset.index)])
    else if(action==='plan')planEditor()
    else if(action==='history'){const key=selected.object_key;dialog.close();switchTab('jobs','',key)}
    else if(action==='files'||action==='jobs'){dialog.close();switchTab(action)}
    else if(action==='unverified'||action==='missing')switchTab('files',action)
    else if(action==='attention')switchTab('jobs','recovery_required')
    else if(action==='clear')switchTab(tab)
    else if(action==='reload')void reload()
    else if(action==='prev'||action==='next'){page+=action==='next'?1:-1;void reload()}
    else {if(!dialog.open)selected=null;confirm(action)}
  }
  search.oninput=()=>{
    query=search.value;page=0;clearTimeout(delay);++ticket;reading=true;controls()
    delay=setTimeout(reload,300)
  }
  choice.onchange=()=>{filter=choice.value;page=0;void reload()}
  tabs();controls()
  return {root,reload,destroy(){
    alive=false;++ticket;clearTimeout(delay);clearTimeout(timer);clearTimeout(expiry)
    selected=data=opener=null;dialog.close();root.replaceChildren();root.remove()
  }}
}
