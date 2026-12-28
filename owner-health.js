// Private, on-demand dashboard. Retain readings only while this section is open.
(function (global) {
  'use strict';
  const byId = id => document.getElementById(id);
  const root = byId('owner-health'), content = byId('oh-content'), button = byId('oh-refresh'), status = byId('oh-status');
  const labels = {
    database:'قاعدة البيانات', accounts:'تسجيل الدخول', files:'تخزين الملفات', functions:'دوال الخادم', jobs:'المجدول',
    site:'لوحة الإدارة', owner:'لوحة المالك', web:'الويب الموحّد', shop:'متجر الزبون', downloads:'صفحة التحميل',
    telecom:'محطة بلس', tsa:'وارد شام كاش · TSA', otp:'رموز التحقق', push:'إشعارات الزبائن', ai:'مختبر الذكاء الاصطناعي',
    captain:'الكابتن', marketer:'المسوّقة', supervisor:'المشرفة', console:'لوحة الإدارة', customer:'متجر الزبون',
    staff:'فريق العمل', diagnostics:'التشخيص', server:'الخادم', open:'فتح مساحة العمل', catalogue:'الكتالوج', submit:'إرسال طلب بيع',
  };
  const signals = {
    telecom:'آخر فحص لأموال المزوّد وعمليات الشحن المنتظرة',
    tsa:'آخر تواصل ناجح وطلبات الدفع بانتظار المطابقة',
    otp:'آخر تحقق ناجح خلال يوم والرموز النشطة غير المستخدمة',
    push:'نتيجة الإرسال خلال يوم والإشعارات المستحقة',
    ai:'عمليات المختبر خلال يوم والطلبات غير المحسومة',
  };
  const jobNames = new Map(Object.entries({
    followups:'متابعة الطلبات', 'shipping-stages':'تحديث مراحل الشحن', 'team-challenges':'تحديات الفرق',
    'ads-meta-expired-attempts':'إغلاق محاولات إعلانات ميتا المنتهية', invest:'تحديث الاستثمارات', 'daily-deals':'العروض اليومية',
    'custody-audit':'تدقيق العهد', 'wheel-reminders':'تذكيرات العجلة', 'supervisor-vouchers':'قسائم المشرفات',
    'deputy-effect':'تحديث أثر النائبة', 'supervisor-follow-ups':'متابعات المشرفات',
    'telecom-catalog-v1':'تحديث باقات الاتصالات', 'telecom-v1':'متابعة طلبات الشحن', 'telecom-funds-v1':'فحص رصيد مزوّد الشحن',
    'catalogue-nightly':'صيانة الكتالوج الليليّة · الجزء الأول', 'catalogue-nightly-0-late':'استكمال صيانة الكتالوج · الجزء الأول',
    'catalogue-nightly-1':'صيانة الكتالوج الليليّة · الجزء الثاني', 'catalogue-nightly-1-late':'استكمال صيانة الكتالوج · الجزء الثاني',
    'catalogue-nightly-2':'صيانة الكتالوج الليليّة · الجزء الثالث', 'catalogue-nightly-2-late':'استكمال صيانة الكتالوج · الجزء الثالث',
    'catalogue-prune':'تنظيف سجل الكتالوج', 'job-log-cleanup':'تنظيف سجل المهام', 'tsa-incoming':'التحقق من حوالات شام كاش',
    'seller-auto-pricing':'التسعير التلقائي', 'customer-push':'إرسال إشعارات الزبائن', 'plus-draw':'قرعة بلاس',
  }));
  const states = new Map(Object.entries({
    ok:'سليم', unknown:'غير محسوم', down:'تعذّر الوصول', late:'متأخر', high:'اتصالات مرتفعة', warn:'يحتاج مراجعة',
    disabled:'متوقفة', running:'قيد التشغيل', failed:'فشلت', succeeded:'نجحت', open:'مفتوح', resolved:'تعافى',
  }));
  const reasons = {timeout:'انتهت المهلة', deadlock:'تعارض أقفال', permission:'صلاحيات غير كافية', connection:'تعذر الاتصال', failed:'فشل التنفيذ'};
  const sections = {overview:'نظرة عامة', services:'الخدمات', jobs:'المهام المجدولة', apps:'التطبيقات', incidents:'سجل الحوادث'};
  const format = new Intl.NumberFormat('ar-SY', {maximumFractionDigits:1});
  const clock = new Intl.DateTimeFormat('ar-SY', {timeZone:'Asia/Damascus',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name = key => Object.hasOwn(labels,key) ? labels[key] : 'غير مصنّف';
  const arr = v => Array.isArray(v) ? v : [];
  const num = n => Number.isFinite(n) ? format.format(n) : '—';
  const time = ts => Number.isFinite(Date.parse(ts)) ? clock.format(new Date(ts)) : '—';
  function duration(ms) {
    if (!Number.isFinite(ms) || ms<0) return '—';
    if (ms<1000) return num(ms)+' مللي ثانية';
    if (ms<60000) return num(ms/1000)+' ث';
    if (ms<3600000) return num(ms/60000)+' د';
    return num(ms/3600000)+' س';
  }
  function bytes(value) {
    if (!Number.isFinite(value)||value<0) return '—';
    const i = Math.min(4,Math.floor(Math.log(Math.max(value,1))/Math.log(1024)));
    return num(value/1024**i)+' '+['بايت','ك.ب','م.ب','غ.ب','ت.ب'][i];
  }
  const note = text => `<p class="oh-note">${text}</p>`;
  const empty = text => `<p class="oh-empty">${text}</p>`;
  const grid = cards => `<div class="oh-grid">${cards.join('')}</div>`;
  const pair = (title,value) => `<div class="oh-pair"><span>${title}</span><b>${value}</b></div>`;
  const card = (title,value,caption,ratio) => `<article class="oh-card"><span>${title}</span><strong>${value}</strong>
    ${Number.isFinite(ratio)?`<progress aria-label="${title}" value="${Math.min(1,Math.max(0,ratio))}" max="1"></progress>`:''}<small>${caption}</small></article>`;
  function badge(key) {
    if (!states.has(key)) key='unknown';
    return `<span class="oh-state oh-${key}">${states.get(key)}</span>`;
  }
  function jobState(j) {
    if (!j.enabled) return 'disabled';
    if (j.lastStatus==='failed') return 'failed';
    if (['running','starting','connecting','sending'].includes(j.lastStatus)) return 'running';
    if (j.late) return 'late';
    return j.lastStatus==='succeeded'?'succeeded':'unknown';
  }
  const issue = key => ['down','late','high','warn','failed'].includes(key);
  const heading = (title,subtitle) => `<h3>${title}</h3>${subtitle?note(subtitle):''}`;
  const fresh = watch => watch?.state==='ready' && Math.abs(Date.now()-Date.parse(watch.checkedAt))<=15*60000;
  const source = data => data?.state==='disabled'?'غير مهيّأ':data?.state==='ready'?'آخر قراءة · '+time(data.checkedAt):'تعذّرت القراءة';
  const provider = (p,more='') => `<article class="oh-box"><header><b>${name(p.name)}</b>${badge(p.state)}</header><small>${duration(p.ms)}${more}</small></article>`;
  let expiry;
  let session, request, model, previous, rates, active='overview';
  let query='', filter='all', appFilter='all';

  // Never infer CPU from uptime, subtract a reset counter, or divide by a cached timestamp.
  function updateRates(m) {
    if (m?.state!=='ready') { rates=null; return; }
    if (previous?.checkedAt===m.checkedAt) return;
    const seconds=(Date.parse(m.checkedAt)-Date.parse(previous?.checkedAt))/1000;
    const total=m.cpu?.total-previous?.cpu?.total, idle=m.cpu?.idle-previous?.cpu?.idle;
    rates={};
    if (seconds>0) {
      if (total>0 && idle>=0 && idle<=total) rates.cpu=1-idle/total;
      if (Number.isFinite(m.transmitted)&&Number.isFinite(previous?.transmitted)&&m.transmitted>=previous.transmitted)
        rates.egress=(m.transmitted-previous.transmitted)/seconds;
    }
    previous=m;
  }
  function resource(title,stat) {
    if (!stat?.size || !Number.isFinite(stat.available)) return card(title,'—','القياس غير متاح');
    const used = stat.size-stat.available;
    return card(title,bytes(used),bytes(stat.available)+' متاح من '+bytes(stat.size),used/stat.size);
  }
  function overview() {
    const {snapshot:s, live, metrics:m, watch:w, timings}=model;
    const db=s?.database, jobs=arr(s?.jobs), parts=arr(live?.parts);
    const warnings=[...parts,...arr(s?.services).map(p=>({name:p.id,state:p.state}))].filter(p=>issue(p.state));
    const late=jobs.filter(j=>issue(jobState(j))).length;
    const open=arr(w?.incidents).filter(i=>i.state==='open').length;
    const notices=[
      ...(live?.maintenance?['وضع الصيانة مفعّل']:[]),
      ...warnings.map(p=>name(p.name)+' · '+states.get(p.state)),
      ...(late?['مهام تحتاج مراجعة · '+num(late)]:[]),
      ...(open?['حوادث مفتوحة في آخر رصد · '+num(open)]:[]),
      ...(fresh(w)?[]:[w?.state==='ready'?'لم تصل قراءة خارجية حديثة':'المراقبة الخارجية · '+source(w)]),
    ];
    const missing=[!db&&'القاعدة', !Array.isArray(s?.jobs)&&'المهام', !timings&&'أزمنة التطبيقات', parts.length<5&&'فحص الوصول',
      !db?.slowQueries&&'الاستعلامات',m?.state!=='ready'&&'موارد الخادم'].filter(Boolean);
    const wait='تحتاج قراءتين بفاصل دقيقة على الأقل';
    const ratio = db?.maxConnections ? db.connections/db.maxConnections : null;
    return (notices.length?`<div class="oh-notices">${notices.map(t=>`<span>${t}</span>`).join('')}</div>`:'')+
      (missing.length?note('قياسات غير متاحة · '+missing.join('، ')):'')+
      heading('قاعدة البيانات',s?'لقطة من القاعدة · '+time(s.checkedAt):'تعذّر الحصول على لقطة من القاعدة')+
      grid([card('الاتصالات',num(db?.connections)+' من '+num(db?.maxConnections),'النشطة · '+num(db?.active),ratio),
        card('بانتظار مورد',num(db?.waiting),'منها بانتظار قفل · '+num(db?.blocked)),
        card('حجم القاعدة',bytes(db?.sizeBytes),'بيانات وفهارس'),
        card('مهام تحتاج مراجعة',Array.isArray(s?.jobs)?num(late):'—','من أصل '+num(s?.jobs?.length)+' مهمة')])+
      heading('موارد الخادم',source(m))+
      grid([card('استخدام المعالج',Number.isFinite(rates?.cpu)?num(rates.cpu*100)+'٪':'—',m?.cpu?Number.isFinite(rates?.cpu)?'متوسط بين قراءتين':wait:'القياس غير متاح',rates?.cpu),
        resource('الذاكرة المستخدمة',m?.ram),resource('مساحة القرص المستخدمة',m?.disk),
        card('الصادر من خادم القاعدة',Number.isFinite(rates?.egress)?bytes(rates.egress)+' / ث':'—',Number.isFinite(rates?.egress)?'معدل نقل الشبكة دون احتساب الفوترة':Number.isFinite(m?.transmitted)?wait:'القياس غير متاح')])+
      note('لقياس اتصالات Realtime، راجع تقرير «العملاء المتصلون» ضمن تقارير المشروع في Supabase. عدّاد القاعدة أعلاه يقيس اتصالات PostgreSQL فقط.')+
      heading('أبطأ الاستعلامات','بحسب متوسط التنفيذ منذ آخر تصفير للإحصاءات · المعرّف فقط لحماية البيانات')+
      (arr(db?.slowQueries).map(q=>`<div class="oh-line"><bdi dir="ltr">#${esc(q.id)}</bdi>${pair('المرات',num(q.calls))}${pair('المتوسط',duration(q.meanMs))}${pair('الأطول',duration(q.maxMs))}</div>`).join('')||
        empty(db?.slowQueries?'لا توجد عينات بعد':'إحصاءات الاستعلامات غير متاحة'));
  }
  function services() {
    const {snapshot:s,live,watch:w}=model;
    const parts=arr(live?.parts), observed=arr(s?.services);
    return heading('الوصول إلى خدمات Supabase','فحص عند الطلب. زمن المجدول يخصّ فحص القاعدة المشترك.')+
      (parts.length?grid(parts.map(p=>provider(p))):empty('تعذّر فحص الوصول'))+
      heading('التكاملات الخارجية','من سجل النظام. بقاء عملية معلّقة لا يعني فشلها، ولا يُرسل هذا الفحص أي طلب للمزوّد.')+
      (observed.length?grid(observed.map(p=>`<article class="oh-box"><header><b>${name(p.id)}</b>${badge(p.state)}</header>
        <small>${esc(Object.hasOwn(signals,p.id)?signals[p.id]:'')}</small>
        ${pair('آخر نجاح',time(p.lastOk))}${pair('آخر فشل',time(p.lastError))}
        ${pair('بانتظار النتيجة',num(p.pending))}${pair('عمر الأقدم',duration(Date.parse(s.checkedAt)-Date.parse(p.oldestPendingAt)))}
        ${pair('إخفاقات خلال يوم',num(p.failures))}</article>`)):empty('لا تتوفر قراءات المزوّدين'))+
      heading('المواقع المستضافة · Netlify',source(w))+
      (fresh(w)?grid(arr(w.components).filter(c=>['site','owner','web','shop','downloads'].includes(c.name)).map(p=>provider(p))):
        empty('لا توجد قراءة خارجية حديثة للمواقع'));
  }
  function jobList() {
    const jobs=arr(model.snapshot?.jobs).map(j=>({
      ...j, title:jobNames.get(String(j.name).replace(/^naturecare-/,''))||j.name, state:jobState(j),
    })).filter(j=>(filter==='all'||(filter==='issue'?issue(j.state):filter===j.state))&&
      (j.title+' '+j.name).toLowerCase().includes(query.trim().toLowerCase()))
      .sort((a,b)=>Number(issue(b.state))-Number(issue(a.state)));
    return jobs.map(j=>`<details class="oh-job"><summary>
      <span>${esc(j.title)}</span>${badge(j.state)}<small>آخر تشغيل · ${time(j.lastRun)}</small></summary>
      <div class="oh-details">
        ${pair('الاسم',`<bdi dir="ltr">${esc(j.name)}</bdi>`)}
        ${pair('جدول الخادم',`<bdi dir="ltr">${esc(j.schedule||'—')}</bdi>`)}
        ${pair('مدة التشغيل',duration(j.durationMs))}${pair('آخر نجاح',time(j.lastSuccess))}
        ${pair('آخر فشل',time(j.lastFailure))}${pair('سبب آخر فشل',Object.hasOwn(reasons,j.errorCode)?reasons[j.errorCode]:'—')}
        ${pair('إخفاقات متتالية',num(j.consecutiveFailures))}${pair('الموعد المتوقع',j.enabled?time(j.nextRun):'متوقفة')}
      </div></details>`).join('')||empty('لا توجد مهام مطابقة');
  }
  function jobs() {
    const s=model.snapshot;
    if (!Array.isArray(s?.jobs)) return empty('لم تتوفر بيانات المجدول لهذه القراءة');
    return heading('المهام المجدولة · '+num(s.jobs.length),'تظهر المهام المتأخرة والإخفاقات أولاً. افتح أي مهمة لرؤية سجلّها وموعدها المتوقع.')+
      (s.jobsTruncated?note('السجل مقتصر على أحدث ٢٥ ألف تشغيل، وقد تغيب نتائج أقدم.'): '')+
      `<div class="oh-tools"><input id="oh-query" type="search" placeholder="ابحث باسم المهمة" aria-label="اسم المهمة" value="${esc(query)}">
      <select id="oh-filter" aria-label="حالة المهمة">${Object.entries({all:'كل الحالات',issue:'تحتاج مراجعة',running:'قيد التشغيل',disabled:'متوقفة',unknown:'غير محسومة',succeeded:'ناجحة'})
        .map(([k,t])=>`<option value="${k}" ${filter===k?'selected':''}>${t}</option>`).join('')}</select></div>
      <div id="oh-list">${jobList()}</div>`;
  }
  const sellerWeb = row => row.platform==='web'&&['marketer','supervisor'].includes(row.app);
  const identification = row => `<b>${name(row.app)}</b><small>${sellerWeb(row)?'الويب الموحّد · ':''}<bdi>${esc(row.platform)} · ${esc(row.version)}</bdi></small>`;
  function apps() {
    const {timings:t,snapshot:s}=model;
    const rows=arr(t?.rows).filter(r=>appFilter==='all'||(appFilter==='web'?sellerWeb(r):r.app===appFilter));
    return heading('أداء التطبيقات · آخر ٢٤ ساعة','عينة من الجلسات المسجّلة. الفتح يقيس تحميل البيانات بعد تسجيل الدخول. المئين ٩٥ هو الزمن الذي انتهت ضمنه ٩٥٪ من المحاولات المقاسة.')+
      `<div class="oh-tools"><select id="oh-app" aria-label="التطبيق المقاس">${['all','marketer','supervisor','captain','customer','console','web'].map(k=>
        `<option value="${k}" ${appFilter===k?'selected':''}>${k==='all'?'كل التطبيقات':name(k)}</option>`).join('')}</select></div>`+
      (rows.map(r=>`<article class="oh-line"><div>${identification(r)}</div><div>${name(r.operation)}<small>${time(r.lastAt)}</small></div>
        ${pair('المتوسط',duration(r.avgMs))}${pair('المئين ٩٥',duration(r.p95Ms))}
        ${pair('الإخفاقات من العينات',num(r.failures)+' من '+num(r.samples)+(r.samples?' · '+num(100*r.failures/r.samples)+'٪':''))}</article>`).join('')||
        empty(t?'لم تصل عينات مطابقة بعد':'قراءة أزمنة التطبيقات غير متاحة'))+
      (t?.rows?.length>=120?note('تظهر أحدث ١٢٠ مجموعة من القياسات.'): '')+
      heading('أخطاء التطبيقات · آخر ٢٤ ساعة','سجل التشخيص للإنتاج، لكل التطبيقات والإصدارات. قد يختلف عدد الأحداث عن عدد المحاولات الفاشلة.')+
      (s?.diagnosticsTruncated?note('عينة محدودة من أحدث الأحداث ومجموعات الإصدارات.'): '')+
      (arr(s?.diagnostics).map(d=>`<article class="oh-line"><div>${identification(d)}</div>
        ${pair('الأخطاء',num(d.errors))}${pair('الحرجة',num(d.fatal))}${pair('آخر ظهور',time(d.lastAt))}</article>`).join('')||
        empty(s?.diagnostics?'لا توجد أحداث في العينة':'بيانات التشخيص غير متاحة'));
  }
  function incidents() {
    const w=model.watch;
    if (w?.state!=='ready') return empty('المراقب الخارجي · '+source(w)+'، وسجل الحوادث غير متاح.');
    return heading('سجل الحوادث',source(w)+' · المدة حتى التعافي أو آخر رصد. المراقب الخارجي يتابع الوصول إلى المواقع والخدمات الأساسية.')+
      (!fresh(w)?note('لم تصل قراءة خارجية حديثة. قد تكون الحالة تغيّرت.'): '')+
      (arr(w.incidents).slice().sort((a,b)=>Number(b.state==='open')-Number(a.state==='open')||Date.parse(b.startedAt)-Date.parse(a.startedAt))
        .map(i=>`<article class="oh-line"><div><b>${name(i.component)}</b> ${badge(i.state)}</div>
          ${pair('البداية',time(i.startedAt))}${pair('التعافي',time(i.endedAt))}
          ${pair('المدة',duration(Date.parse(i.endedAt||w.checkedAt)-Date.parse(i.startedAt)))}
          ${pair('مرات الرصد',num(i.observations))}</article>`).join('')||empty('لا توجد حوادث مسجّلة'));
  }
  function switchPanel() {
    content.querySelectorAll('[data-oh]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.oh===active)));
    byId('oh-panel').innerHTML=({overview,services,jobs,apps,incidents})[active]();
  }
  content.addEventListener('click',event=>{
    const target=event.target.closest('[data-oh]');
    if (target && Object.hasOwn(sections,target.dataset.oh)) { active=target.dataset.oh; switchPanel(); }
  });
  content.addEventListener('input',event=>{
    if (event.target.id==='oh-query') { query=event.target.value; byId('oh-list').innerHTML=jobList(); }
  });
  content.addEventListener('change',event=>{
    if (event.target.id==='oh-filter') { filter=event.target.value; byId('oh-list').innerHTML=jobList(); }
    if (event.target.id==='oh-app') { appFilter=event.target.value; switchPanel(); byId('oh-app').focus({preventScroll:true}); }
  });

  function clear() {
    clearTimeout(expiry);
    request?.abort(); request=null;
    model=null; previous=null; rates=null; active='overview'; filter=appFilter='all'; query='';
    content.replaceChildren(); content.hidden=true; button.disabled=!session;
    status.textContent='متابعة الخدمات والمهام وأداء التطبيقات · للمالك فقط';
    button.textContent='عرض المؤشرات';
    root.removeAttribute('aria-busy');
  }
  function reset() { session=null; clear(); }
  async function refresh(interactive) {
    if (!session?.valid() || request) return;
    const {client,who,valid}=session;
    const task=request=new AbortController();
    clearTimeout(expiry);
    const current=()=>task===request&&valid();
    button.disabled=true;
    root.setAttribute('aria-busy','true');
    content.hidden=true; content.replaceChildren(); model=null;
    status.textContent='جارٍ التحقق من صلاحية الجلسة…';
    try {
      const allowed=interactive?await OwnerMfa.ensure():await OwnerMfa.confirmed();
      if (!current()) return;
      if (!allowed) { status.textContent='يلزم التحقق بخطوتين لعرض المؤشرات.'; return; }
      const {data,error}=await client.auth.getSession();
      if (!current()) return;
      if (error || data.session?.user?.id!==who || !data.session.access_token) throw Error();
      const expires=data.session.expires_at;
      if (Number.isFinite(expires)) {
        clearTimeout(expiry);
        const remaining=expires*1000-Date.now();
        if (remaining<=0) throw Error();
        expiry=setTimeout(()=>{
          clear(); status.textContent='انتهت صلاحية القراءة. تحقق من الجلسة لعرض المؤشرات مجدداً.';
        },Math.min(remaining,2147483647));
      }
      const signal=AbortSignal.any([task.signal,AbortSignal.timeout(12000)]);
      let denied=false;
      async function rpc(name) {
        try {
          let op=client.rpc(name);
          if (op.abortSignal) op=op.abortSignal(signal);
          const result=await op;
          if ([401,403].includes(result.status)||['42501','P0001'].includes(result.error?.code)) denied=true;
          return result.error?null:result.data;
        } catch { return null; }
      }
      async function get(path,privateRead) {
        try {
          const headers=privateRead?{Authorization:'Bearer '+data.session.access_token}:{};
          const r=await fetch(path,{headers,signal,cache:'no-store',redirect:'error',credentials:'omit'});
          if (privateRead && [401,403].includes(r.status)) denied=true;
          if (r.ok || (!privateRead && r.status===503)) return await r.json();
        } catch { /* Render only observations with a valid response. */ }
        return null;
      }
      status.textContent='جارٍ جمع القراءات…';
      const [snapshot,timings,live,external]=await Promise.all([
        rpc('owner_system_health'),rpc('owner_app_timings'),get('/api/health',false),get('/api/owner-health',true),
      ]);
      if (!current()) return;
      if (denied) throw Error();
      if (!snapshot && !timings && !external && !live?.parts) {
        status.textContent='تعذّر الحصول على القراءات. حاول مجدداً.'; return;
      }
      model={snapshot,timings,live,metrics:external?.metrics,watch:external?.watch};
      updateRates(model.metrics);
      content.innerHTML=`<div class="oh-tabs" role="group" aria-label="تفاصيل الصحة والأداء">${Object.entries(sections).map(([key,title])=>
        `<button type="button" data-oh="${key}" aria-controls="oh-panel">${title}</button>`).join('')}</div>
        <div id="oh-panel"></div>${note('كل الأوقات بتوقيت دمشق · الرمز — يعني أن القراءة غير متاحة.') }`;
      switchPanel();
      content.hidden=false; button.textContent='تحديث المؤشرات';
      status.textContent='آخر تحديث · '+time(new Date().toISOString())+' بتوقيت دمشق';
    } catch {
      if (current()) { clear(); status.textContent='تعذّر التحقق من الجلسة أو تحميل المؤشرات. أعد المحاولة.'; }
    } finally {
      if (task===request) { request=null; button.disabled=false; root.removeAttribute('aria-busy'); }
    }
  }
  const selected=()=>location.hash==='#owner-health';
  button.onclick=()=>{
    if (!selected()) history.replaceState(history.state,'','#owner-health');
    void refresh(true);
  };
  global.addEventListener('hashchange',()=>{ if (selected()) void refresh(false); else clear(); });
  global.addEventListener('pagehide',clear);
  global.addEventListener('pageshow',event=>{ if (event.persisted && selected()) void refresh(false); });
  global.OwnerHealth={
    activate(client,who,valid) {
      if (session?.who===who && session.client===client) return;
      reset(); session={client,who,valid}; button.disabled=false;
      if (selected()) { root.scrollIntoView({block:'start'}); void refresh(false); }
    },
    reset,
  };
})(globalThis);
