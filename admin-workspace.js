/* Mobile administration workspace. No synthetic metrics or client-side authorization. */
(() => {
  const compact=matchMedia('(max-width:719px)');
  const full=()=>compact.matches&&typeof ACC!=='undefined'&&ACC.role==='full';
  const mobile=()=>(compact.matches||!!document.querySelector('#aw-order-form'))&&typeof ACC!=='undefined'&&ACC.role!=='none';
  const state={stock:{q:'',wh:'',availability:'all',limit:30},people:{marketers:{q:'',status:'all',gov:'',limit:25},captains:{q:'',status:'all',wh:'',limit:25}},wh:{id:'',tab:'stock',q:'',recordQ:'',product:'',kind:'',from:'',to:'',source:'',rows:[],more:false,loading:false,error:'',seq:0},productLimit:30,newStep:0,dirty:false,leaveOnce:false,saving:false,uncertain:false};
  const icon=n=>`<span class="aw-icon" aria-hidden="true">${n==='search'?'<svg class="i" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>':n==='arrow'?'<svg class="i" viewBox="0 0 24 24"><path d="m14 6-6 6 6 6M8 12h13"/></svg>':ic(n)}</span>`;
  const btn=(label,action,value='',cls='',extra='')=>`<button type="button" class="aw-btn ${cls}" data-aw="${action}" data-value="${esc(value)}" ${extra}>${label}</button>`;
  const link=(label,action,value='')=>btn(label,action,value,'aw-link');
  const amt=v=>`<bdi dir="ltr">${money(v)}</bdi>`;
  const count=v=>`<bdi>${Number(v).toLocaleString('en-US')}</bdi>`;
  const header=(title,sub,action='')=>`<header class="aw-title"><div><span class="aw-eyebrow">إدارة العمل</span><h1 tabindex="-1">${esc(title)}</h1><p>${esc(sub)}</p></div>${action}</header>`;
  const empty=(title,hint,action='')=>`<div class="aw-empty">${icon('box')}<h2>${esc(title)}</h2><p>${esc(hint)}</p>${action}</div>`;
  const search=(id,placeholder,value)=>`<div class="aw-search">${icon('search')}<input id="${id}" type="search" placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(value)}" enterkeyhint="search" autocomplete="off"></div>`;
  const field=(id,label,type='text',value='',extra='')=>`<label class="aw-field" for="${id}"><span>${label}</span><input id="${id}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const select=(id,label,options,value='',extra='')=>`<label class="aw-field" for="${id}"><span>${label}</span><select id="${id}" ${extra}>${options.map(([k,l])=>`<option value="${esc(k)}" ${k===value?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
  const chips=(arr,value,action)=>`<div class="aw-rail" role="group">${arr.map(([k,l])=>`<button type="button" class="aw-chip" data-aw="${action}" data-value="${esc(k)}" aria-pressed="${value===k}">${l}</button>`).join('')}</div>`;
  const metric=(label,value,sub='',hero=false,action='',target='')=>`<${action?'button type="button"':'div'} class="aw-metric${hero?' hero':''}" ${action?`data-aw="${action}" data-value="${esc(target)}"`:''}><small>${label}</small><b>${value}</b>${sub?`<small>${sub}</small>`:''}</${action?'button':'div'}>`;
  const detail=(label,value)=>`<div class="aw-detail-row"><span>${label}</span><b>${value}</b></div>`;
  const loading=title=>`<div class="aw-loading" role="status"><p>${title}</p><div class="aw-skeleton" aria-hidden="true"></div><div class="aw-skeleton" aria-hidden="true"></div></div>`;
  function mount(key,html){const main=$('main'),same=main.querySelector('[data-aw-screen]')?.dataset.awScreen===key,previous=new Map();if(same)main.querySelectorAll('.aw-metric').forEach(n=>previous.set(n.querySelector('small')?.textContent,n.querySelector('b')?.textContent));main.innerHTML=`<div class="aw-page" data-aw-screen="${key}">${html}</div>`;if(key!=='new')AdminMotion.enter(key);if(same)main.querySelectorAll('.aw-metric').forEach(n=>{const label=n.querySelector('small')?.textContent,value=n.querySelector('b');if(previous.has(label)&&previous.get(label)!==value?.textContent)AdminMotion.play(value,[{opacity:.4,transform:'translateY(2px)'},{opacity:1,transform:'translateY(0)'}],140);});}
  function sheet(title,html,origin){$('modal').innerHTML=`<div class="sheet aw-sheet"><div class="sh-h"><b>${esc(title)}</b>${btn(icon('x'),'close','','aw-icon-btn','aria-label="إغلاق"')}</div>${html}</div>`;$('modal').style.display='flex';AdminMotion.sync(origin);}
  const threshold=()=>{const n=Number(D.settings.low_stock);return Number.isFinite(n)&&n>=0?n:3;};
  const qty=(wid,pid)=>Number(D.stock.find(s=>s.warehouse_id===wid&&s.product_id===pid)?.qty||0);
  const productQty=(pid,wid='')=>D.stock.filter(s=>s.product_id===pid&&(!wid||s.warehouse_id===wid)).reduce((n,s)=>n+Number(s.qty),0);
  const availability=q=>q<=0?'out':q<=threshold()?'low':'available';
  const stockLabel=q=>`<span class="aw-status ${availability(q)}">${icon(q<=0?'xc':q<=threshold()?'alert':'check')}${q<0?'رصيد سالب':q===0?'نفد المخزون':q<=threshold()?'مخزون منخفض':'متوفر'}</span>`;
  const phoneLink=p=>p?`<a class="aw-link" dir="ltr" href="tel:${esc(String(p).replace(/[^+0-9*#]/g,''))}">${esc(p)}</a>`:'<span class="aw-soft">لا يوجد رقم مسجّل</span>';
  function stockRows(){const f=state.stock;return D.products.filter(p=>p.active||productQty(p.id,f.wh)!==0).map(p=>({p,q:productQty(p.id,f.wh)})).filter(({p,q})=>(!f.q||nrm(p.name).includes(nrm(f.q)))&&(f.availability==='all'||(f.availability==='low'?q>0&&q<=threshold():availability(q)===f.availability))).sort((a,b)=>a.q-b.q||a.p.name.localeCompare(b.p.name,'ar'));}
  function productCard({p,q},wid=''){
    const distribution=D.warehouses.filter(w=>qty(w.id,p.id)!==0).length;
    return `<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('box')}</div><div class="aw-record-info"><h2>${esc(p.name)}</h2><p>${wid?esc(wname(wid)):distribution+' مستودع برصيد مسجّل'}${p.active?'':' · منتج موقوف'}</p></div><div class="aw-quantity"><b>${count(q)}</b><small>قطعة مسجّلة</small></div></div><div class="aw-status-row">${stockLabel(q)}${btn('التوزيع والتفاصيل','product',p.id,'aw-link')}</div>${wid?`<div class="aw-actions">${btn('تسوية الجرد','adjust',wid+':'+p.id,'secondary')}</div>`:''}</article>`;
  }
  function stock(){
    const f=state.stock,rows=stockRows(),available=rows.filter(x=>x.q>0).length;
    mount('stock',header('المخزون','اعثر على الصنف ثم راجع توزيعه على المستودعات',btn(icon('plus'),'invoice','','aw-icon-btn','aria-label="فاتورة إدخال بضاعة"'))+
      `<div class="aw-summary"><div><small>أصناف ضمن الفلتر</small><b>${rows.length}</b></div><div><small>أصناف لها رصيد</small><b>${available}</b></div><div class="warn"><small>أصناف منخفضة أو نافدة</small><b>${rows.filter(x=>x.q<=threshold()).length}</b></div></div>`+
      `<div class="aw-tools">${search('aw-stock-q','ابحث باسم المنتج',f.q)}${btn(icon('menu'),'stock-filters','','aw-icon-btn','aria-label="فلاتر المخزون"')}</div>`+
      chips([['all','كل المنتجات'],['available','متوفر'],['low','منخفض'],['out','نافد / سالب']],f.availability,'stock-status')+
      `<div class="aw-applied">${f.wh?'<span>'+esc(wname(f.wh))+'</span>':''}${f.q?'<span>بحث: '+esc(f.q)+'</span>':''}${f.wh||f.q||f.availability!=='all'?link('مسح الفلاتر','stock-reset'):''}</div><p class="aw-footnote">الكميات المسجّلة بالقطعة. حد التنبيه: ${threshold()} أو أقل ${f.wh?'في المستودع المحدد':'من إجمالي الصنف؛ افتح التوزيع للتحقق من كل مستودع'}. لا توجد حجوزات مخزون في النظام.</p><div id="aw-stock-list" class="aw-list"></div>`);
    drawStockList();
  }
  function drawStockList(){const rows=stockRows(),f=state.stock;$('aw-stock-list').innerHTML=rows.slice(0,f.limit).map(r=>productCard(r,f.wh)).join('')||empty('لا منتجات مطابقة','عدّل البحث أو الفلاتر للعثور على المنتج.',btn('مسح الفلاتر','stock-reset','','secondary'));if(rows.length>f.limit)$('aw-stock-list').insertAdjacentHTML('beforeend',btn('عرض منتجات إضافية','stock-more','','secondary full'));}
  function stockFilters(){sheet('فلاتر المخزون',select('aw-stock-wh','المستودع',[['','كل المستودعات'],...D.warehouses.map(w=>[w.id,w.name])],state.stock.wh)+`<div class="aw-note">الكمية في البطاقة تخص المستودع المحدد. عند اختيار الكل تُعرض كمية كل منتج عبر المستودعات.</div><div class="aw-sheet-actions">${btn('تطبيق','stock-apply')}${btn('إلغاء','close','','secondary')}</div>`);}
  function product(id){
    const p=D.products.find(x=>x.id===id);if(!p)return;
    sheet(p.name,`<div class="aw-summary"><div><small>الرصيد المسجّل</small><b>${productQty(id)}</b></div><div><small>الوحدة</small><b style="font-size:16px">قطعة</b></div><div><small>الحالة</small><b style="font-size:16px">${p.active?'نشط':'موقوف'}</b></div></div><h3 style="margin-top:22px">التوزيع على المستودعات</h3>`+D.warehouses.map(w=>`<div class="aw-detail-row"><div><b>${esc(w.name)}</b><div>${stockLabel(qty(w.id,id))}</div></div><div style="text-align:end"><b>${qty(w.id,id)} قطعة</b>${link('فتح المستودع','warehouse',w.id)}</div></div>`).join('')+`<div class="aw-note" style="margin-top:16px">${detail('رأس مال المسوّقة',amt(p.price))}${detail('تكلفة التاجر',amt(p.cost))}هذه الأرصدة المسجّلة حاليًا في المستودعات؛ لا تُحجز البضاعة بمجرد إنشاء الطلب.</div>`);
  }
  function warehouses(){
    mount('warehouses',header('المستودعات','المخزون والفواتير والحركة في مكان واحد',btn(icon('plus'),'warehouse-add','','aw-icon-btn','aria-label="إضافة مستودع"'))+`<div class="aw-list">${D.warehouses.map(w=>{
      const positive=D.stock.filter(s=>s.warehouse_id===w.id&&Number(s.qty)>0).length,low=D.stock.filter(s=>s.warehouse_id===w.id&&Number(s.qty)<=threshold()).length;
      return `<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('store')}</div><div class="aw-record-info"><h2>${esc(w.name)}</h2><p>${esc((w.governorates||[]).join('، ')||'لم تُحدد مناطق خدمة')}</p></div>${w.is_main?'<span class="aw-status">رئيسي</span>':''}</div><div class="aw-finance"><div><small>أصناف برصيد موجب</small><b>${positive}</b></div><div><small>أرصدة منخفضة أو نافدة مسجّلة</small><b>${low}</b></div></div><p class="aw-sub">${whCapNames(w)||'لا كباتن مرتبطون'}</p><div class="aw-actions">${btn('فتح المستودع','warehouse',w.id)}${btn('إدارة','warehouse-edit',w.id,'secondary')}</div></article>`;
    }).join('')||empty('لا مستودعات بعد','أضف المستودع واربطه بالكباتن.',btn('إضافة مستودع','warehouse-add'))}</div>`);
  }
  function openWarehouse(id){closeStatus();if(!D.warehouses.some(w=>w.id===id))return;if(tab!=='stock'){tab='stock';renderNav();}SV={v:'wh',wh:id};if(state.wh.id!==id){Object.assign(state.wh,{id,tab:'stock',q:'',recordQ:'',product:'',kind:'',from:'',to:'',source:'',rows:[],error:'',more:false});state.wh.seq++;}warehouse();scrollTo({top:0,behavior:'instant'});}
  function warehouse(){
    const f=state.wh,w=D.warehouses.find(w=>w.id===SV.wh);if(!w)return stock();
    if(f.id!==w.id){Object.assign(f,{id:w.id,tab:'stock',rows:[],error:'',more:false});}
    mount('warehouse:'+w.id,link('→ المستودعات','warehouses')+header(w.name,w.is_main?'المستودع الرئيسي · مصدر البضاعة':'مستودع ثانوي')+
      `<p class="aw-footnote">${esc((w.governorates||[]).join('، ')||'لا مناطق خدمة محددة')} · ${whCapNames(w)||'لا كباتن مرتبطون'}</p><div class="aw-actions" style="margin:0">${btn(icon('plus')+' فاتورة إدخال','invoice',w.id)}${btn('نقل بضاعة','transfer',w.id,'secondary')}</div><div class="aw-tabs" role="tablist" aria-label="بيانات المستودع">${[['stock','المخزون'],['invoices','الفواتير'],['movements','الحركة']].map(([k,l])=>`<button role="tab" type="button" aria-selected="${f.tab===k}" tabindex="${f.tab===k?0:-1}" data-aw="warehouse-tab" data-value="${k}">${l}</button>`).join('')}</div><div id="aw-wh-body" role="tabpanel"></div>`);
    if(f.tab==='stock')drawWarehouseStock();else drawWarehouseRecords();
  }
  function drawWarehouseStock(){
    const f=state.wh,rows=D.products.filter(p=>p.active||qty(f.id,p.id)!==0).map(p=>({p,q:qty(f.id,p.id)})).filter(({p})=>!f.q||nrm(p.name).includes(nrm(f.q))).sort((a,b)=>a.q-b.q);
    $('aw-wh-body').innerHTML=`${search('aw-wh-q','ابحث في مخزون المستودع',f.q)}<div class="aw-count" style="margin:14px 0"><span>${rows.length} صنف</span><span>الحد المنخفض ${threshold()} قطعة</span></div><div class="aw-list">${rows.slice(0,state.productLimit).map(r=>productCard(r,f.id)).join('')||empty('لا توجد منتجات مطابقة','غيّر عبارة البحث.')}${rows.length>state.productLimit?btn('عرض المزيد','warehouse-stock-more','','secondary full'):''}</div>`;
  }
  function recordQuery(reset){
    const f=state.wh,isInv=f.tab==='invoices';let q=sb.from(isInv?'stock_invoices':'stock_movements').select(isInv?'*, stock_invoice_items(qty, products(name))':'*, products(name)').eq('warehouse_id',f.id).order('created_at',{ascending:false}).order('id',{ascending:false});
    if(f.from)q=q.gte('created_at',new Date(f.from+'T00:00:00').toISOString());
    if(f.to)q=q.lt('created_at',new Date(new Date(f.to+'T00:00:00').getTime()+864e5).toISOString());
    if(!isInv&&f.kind)q=q.eq('kind',f.kind);
    if(!isInv&&f.product)q=q.eq('product_id',f.product);
    if(f.recordQ){if(/^[a-f0-9-]{36}$/i.test(f.recordQ))q=q.eq('id',f.recordQ);else q=q.ilike('note','%'+f.recordQ.replace(/[\\%_]/g,'\\$&')+'%');}
    if(isInv&&f.source)q=q.eq('deducted_from_main',f.source==='main');
    const offset=reset?0:f.rows.length;return q.range(offset,offset+30);
  }
  async function loadWarehouse(reset=true,keep=false){
    const f=state.wh;if(f.loading&&!reset)return;const seq=++f.seq,owner=ME,id=f.id,section=f.tab;f.loading=true;f.error='';if(reset&&!keep)f.rows=[];drawWarehouseRecords();
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
    try{let query=recordQuery(reset);if(query.abortSignal)query=query.abortSignal(abort.signal);const r=await query;if(r.error)throw r.error;
      if(seq!==f.seq||ME!==owner||authGate.blocked||f.id!==id||f.tab!==section)return false;
      const rows=r.data||[];f.more=rows.length>30;f.rows=reset?rows.slice(0,30):[...f.rows,...rows.slice(0,30)];return true;
    }catch(e){if(seq===f.seq&&ME===owner)f.error='تعذّر تحميل السجلات. تحقق من الاتصال ثم حاول مجددًا.';return false;}
    finally{clearTimeout(timer);if(seq===f.seq){f.loading=false;if(tab==='stock'&&SV.v==='wh'&&f.id===id&&f.tab===section&&ME===owner&&!authGate.blocked)drawWarehouseRecords();}}
  }
  async function refreshWarehouse(){if(state.wh.tab==='stock')return true;return loadWarehouse(true,true);}
  function drawWarehouseRecords(){
    if(!$('aw-wh-body'))return;const f=state.wh,isInv=f.tab==='invoices';
    const tags=[f.from&&'من '+f.from,f.to&&'إلى '+f.to,f.kind&&MK[f.kind],f.product&&pname(f.product),f.recordQ&&'بحث: '+f.recordQ,f.source&&(f.source==='main'?'من الرئيسي':'إدخال مباشر')].filter(Boolean);
    let body=`<div class="aw-tools" style="margin-bottom:14px">${search('aw-record-q','بحث بالملاحظة أو المرجع الكامل',f.recordQ)}${btn(icon('search'),'warehouse-search','','aw-icon-btn','aria-label="بحث السجلات"')}</div><div class="aw-count" style="margin-bottom:12px"><span>${f.rows.length} ${isInv?'فاتورة':'حركة'} محمّلة</span>${link('فلترة السجلات','warehouse-filters')}</div>${tags.length?`<div class="aw-applied" style="margin-bottom:14px">${tags.map(t=>'<span>'+esc(t)+'</span>').join('')}${link('مسح','warehouse-reset')}</div>`:''}`;
    if(f.error&&f.rows.length)body+=`<div class="aw-note error" role="alert">تعذّر التحديث؛ المعروض من القراءة السابقة.${btn('إعادة المحاولة','warehouse-retry','','secondary')}</div>`;
    if(isInv)body+=`<div class="aw-list">${f.rows.map(i=>`<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('box')}</div><div class="aw-record-info"><h3>فاتورة إدخال بضاعة</h3><p>${esc(dt(i.created_at))}</p></div><span class="aw-status muted">إدخال</span></div><p class="aw-sub">${esc(i.note||'دون ملاحظة')}</p><div class="aw-count" style="margin-top:12px"><span>${(i.stock_invoice_items||[]).length} بند · ${i.deducted_from_main?'من الرئيسي':'إدخال مباشر'}</span>${link('التفاصيل','invoice-detail',i.id)}</div></article>`).join('')}</div>`;
    else body+=`<div class="aw-timeline">${f.rows.map(m=>{const out=Number(m.qty)<0;return `<article class="aw-move ${out?'out':''}"><div class="aw-move-icon">${icon(out?'undo':'plus')}</div><div class="aw-move-title"><div><h3>${esc(MK[m.kind]||m.kind)} · ${esc(m.products?.name||pname(m.product_id))}</h3><time>${esc(dt(m.created_at))}</time></div><strong>${out?'': '+'}${Number(m.qty)} قطعة</strong></div>${m.note?'<p>'+esc(m.note)+'</p>':''}${m.created_by?'<p>المنفّذ: <bdi dir="ltr">'+esc(m.created_by)+'</bdi></p>':''}${m.order_id?`<button class="aw-move-reference" data-aw="open-order" data-value="${esc(m.order_id)}">فتح الطلب المرتبط ←</button>`:''}</article>`;}).join('')}</div>`;
    if(f.loading)body+=loading('جارٍ تحميل '+(isInv?'الفواتير':'الحركات')+'…');
    else if(f.error&&!f.rows.length)body+=empty('لم تكتمل القراءة',f.error,btn('إعادة المحاولة','warehouse-retry','','secondary'));
    else if(!f.rows.length)body+=empty('لا سجلات ضمن هذه الفترة','جرّب تغيير الفلاتر أو راجع المستودع المحدد.');
    else if(f.more&&!f.error)body+=btn('تحميل سجلات أقدم','warehouse-more','','secondary full');
    body+=`<p class="aw-footnote" style="margin-top:14px">${isInv?'فواتير الإدخال توثّق الكميات المضافة للجرد. مرجع الفاتورة متاح في التفاصيل.':'الكميات بالإشارة: + وارد، − صادر. اضغط مرجع الطلب لفتح العملية المرتبطة.'}</p>`;
    $('aw-wh-body').innerHTML=body;
  }
  function warehouseFilters(){const f=state.wh;sheet('فلترة '+(f.tab==='invoices'?'الفواتير':'سجل الحركة'),`<div class="aw-pair">${field('aw-w-from','من تاريخ','date',f.from)}${field('aw-w-to','إلى تاريخ','date',f.to)}</div>`+(f.tab==='invoices'?select('aw-w-source','مصدر الإدخال',[['','كل المصادر'],['main','خُصمت من الرئيسي'],['direct','إدخال مباشر']],f.source):select('aw-w-kind','نوع الحركة',[['','كل الحركات'],...Object.entries(MK)],f.kind)+select('aw-w-product','المنتج',[['','كل المنتجات'],...D.products.map(p=>[p.id,p.name])],f.product))+`<p id="aw-filter-error" class="aw-error" role="alert"></p><div class="aw-sheet-actions">${btn('تطبيق','warehouse-apply')}${btn('إلغاء','close','','secondary')}</div>`);}
  function invoiceDetail(id){const i=state.wh.rows.find(x=>x.id===id);if(!i)return;sheet('تفاصيل فاتورة الإدخال',detail('التاريخ',esc(dt(i.created_at)))+detail('المستودع',esc(wname(i.warehouse_id)))+detail('المصدر',i.deducted_from_main?'المستودع الرئيسي':'إدخال مباشر')+detail('المرجع الداخلي',`<bdi dir="ltr">${esc(i.id)}</bdi>`)+`<h3 style="margin-top:20px">بنود الفاتورة</h3>`+(i.stock_invoice_items||[]).map(x=>detail(esc(x.products?.name||'منتج'),count(x.qty)+' قطعة')).join('')+(i.note?`<div class="aw-note" style="margin-top:16px">${esc(i.note)}</div>`:'')+`<div class="aw-sheet-actions">${btn('العودة للفواتير','close','','secondary')}</div>`);}
  function people(type){
    const f=state.people[type],mk=type==='marketers',all=mk?D.marketers:D.captains,balances=mk?(D.mbal||[]):D.balances;
    const balance=id=>balances.find(b=>(mk?b.marketer_id:b.captain_id)===id)||{},rows=all.filter(p=>{
      const b=balance(p.id),q=nrm(f.q);return (!q||[p.name,p.phone,p.governorate].some(x=>nrm(x).includes(q)))&&(!f.gov||p.governorate===f.gov)&&(!f.wh||p.warehouse_id===f.wh)&&(f.status==='all'||(f.status==='active'?p.active:f.status==='inactive'?!p.active:f.status==='due'?Number(b.balance)>0.004:f.status==='settled'?Number(b.paid||b.paid_total)>0&&Math.abs(Number(b.balance))<.005:Number(b.pending)!==0));
    });
    const total=rows.reduce((n,p)=>n+Number(balance(p.id).balance||0),0),title=mk?'المسوّقات':'الكباتن والمستحقات';
    mount(type,header(title,mk?'حسابات الطلبات التشغيلية؛ حصص تطبيق المسوّقة لا تُسجل كمستحقات قبل اعتماد قواعدها':'متابعة الكباتن والتحصيل والحسابات',btn(icon('plus'),'person-add',type,'aw-icon-btn',`aria-label="${mk?'إضافة مسوّقة':'إضافة كابتن'}"`))+
      `<div class="aw-metrics">${metric(mk?'المتبقي للمسوّقات ضمن الفلتر':'المتبقي على الكباتن ضمن الفلتر',amt(total),rows.length+' '+(mk?'مسوّقة':'كابتن'),true)}${metric('نشطون ضمن الفلتر',count(rows.filter(p=>p.active).length))}${metric('لهم رصيد مستحق',count(rows.filter(p=>Number(balance(p.id).balance)>0.004).length))}</div>`+
      `<div class="aw-tools">${search('aw-person-q','ابحث بالاسم أو رقم الهاتف',f.q)}${btn(icon('menu'),'people-filters',type,'aw-icon-btn','aria-label="فلاتر القائمة"')}</div>`+
      chips([['all','الكل'],['due',mk?'لها رصيد':'عليه رصيد'],['active','نشط'],['inactive','موقوف'],['settled','مسدّد'],...(mk?[['pending','بانتظار التسليم']]:[])],f.status,'people-status')+
      `<div class="aw-applied">${f.gov?'<span>'+esc(f.gov)+'</span>':''}${f.wh?'<span>'+esc(wname(f.wh))+'</span>':''}${f.gov||f.wh||f.q||f.status!=='all'?link('مسح الفلاتر','people-reset',type):''}</div><div class="aw-count"><span>${rows.length} نتيجة</span><span>الأرقام من أرصدة الخادم</span></div><div class="aw-list">`+
      rows.slice(0,f.limit).map(p=>{const b=balance(p.id),w=D.warehouses.find(x=>x.id===p.warehouse_id);return `<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${esc(p.name?.trim()[0]||'؟')}</div><div class="aw-record-info"><h2>${esc(p.name)}</h2><p>${esc(mk?(p.governorate||'لم تُحدد المحافظة'):(w?.name||'غير مرتبط بمستودع'))}</p></div><span class="aw-status ${p.active?'':'muted'}">${p.active?'نشط':'موقوف'}</span></div>${phoneLink(p.phone)}<div class="aw-finance"><div><small>طلبات مسلّمة</small><b>${count(b.delivered_count||0)}</b></div><div class="remaining"><small>${mk?'المتبقي لها':'المتبقي عليه'}</small><b>${amt(b.balance||0)}</b></div></div><div class="aw-actions">${btn(mk?'تسديد دفعة':'استلام دفعة','person-pay',type+':'+p.id)}${btn('الملف والتفاصيل','person',type+':'+p.id,'secondary')}</div></article>`;}).join('')+
      `${!rows.length?empty('لا نتائج مطابقة','جرّب اسمًا آخر أو امسح الفلاتر.',btn('مسح الفلاتر','people-reset',type,'secondary')):''}${rows.length>f.limit?btn('عرض المزيد','people-more',type,'secondary full'):''}</div><p class="aw-footnote">${mk?'الربح = سعر البيع − رأس مال المسوّقة للطلبات المسلّمة. المتبقي = الأرباح − الدفعات.':D.settings.price_mode==='list'?'نمط الحساب المثبت: الكابتن يسلّم السعر المثبت؛ الزيادة له والنقص عليه.':'نمط الحساب الفعلي: الكابتن يسلّم ما قبضه فعليًا. أجور التوصيل تبقى معه.'}</p>`);
  }
  function peopleFilters(type){const f=state.people[type],mk=type==='marketers';sheet('فلاتر '+(mk?'المسوّقات':'الكباتن'),mk?select('aw-person-filter','المحافظة',[['','كل المحافظات'],...[...new Set(D.marketers.map(p=>p.governorate).filter(Boolean))].map(x=>[x,x])],f.gov):select('aw-person-filter','المستودع',[['','كل المستودعات'],...D.warehouses.map(w=>[w.id,w.name])],f.wh));$('modal').firstElementChild.insertAdjacentHTML('beforeend',`<div class="aw-sheet-actions">${btn('تطبيق','people-apply',type)}${btn('إلغاء','close','','secondary')}</div>`);}
  let profile={type:'',id:'',section:'overview',limit:25};
  function person(type,id,section='overview'){
    const mk=type==='marketers',p=(mk?D.marketers:D.captains).find(x=>x.id===id);if(!p)return;
    if(profile.id!==id||profile.section!==section)profile.limit=25;profile={...profile,type,id,section};
    const b=(mk?(D.mbal||[]):D.balances).find(x=>(mk?x.marketer_id:x.captain_id)===id)||{},orders=D.orders.filter(o=>(mk?o.marketer_id:o.captain_id)===id),pays=(mk?(D.mpay||[]):D.payments).filter(x=>(mk?x.marketer_id:x.captain_id)===id);
    let html=`<p class="aw-sub">${esc(p.governorate||(!mk?wname(p.warehouse_id):''))}</p>${phoneLink(p.phone)}<div class="aw-tabs" role="tablist" aria-label="ملف ${esc(p.name)}">${[['overview','الملخص'],['orders','الطلبات'],['payments','المستحقات']].map(([k,l])=>`<button role="tab" aria-selected="${section===k}" tabindex="${section===k?0:-1}" data-aw="person-section" data-value="${k}">${l}</button>`).join('')}</div><div style="margin-top:16px">`;
    if(section==='overview')html+=`<div class="aw-finance"><div><small>${mk?'الأرباح المحققة':'المطلوب منه'}</small><b>${amt(mk?b.earned:b.delivered_total)}</b></div><div><small>${mk?'المسدّد لها':'المستلم منه'}</small><b>${amt(mk?b.paid:b.paid_total)}</b></div><div class="remaining"><small>${mk?'المتبقي لها':'المتبقي عليه'}</small><b>${amt(b.balance)}</b></div><div><small>طلبات مسلّمة</small><b>${count(b.delivered_count||0)}</b></div></div>${mk&&Number(b.pending)?detail('أرباح بانتظار التسليم',amt(b.pending)):''}<div class="aw-actions">${btn(mk?'تسديد دفعة':'استلام دفعة','person-pay',type+':'+id)}</div><details class="aw-details" style="margin-top:16px"><summary>البيانات وإدارة الحساب</summary><div>${detail('الحالة',p.active?'نشط':'موقوف')}${!mk?detail('اسم الدخول',esc(captainUsername(p)||'لم يُحدد'))+detail('أجور التوصيل',amt(p.delivery_fee)):''}<div class="aw-actions">${btn('تعديل البيانات','person-edit',type+':'+id,'secondary')}${btn(p.active?'إيقاف':'تفعيل','person-toggle',type+':'+id,'secondary')}${!mk?btn('أجور التوصيل','captain-fee',id,'secondary')+btn('كلمة المرور','captain-password',id,'secondary'):''}</div></div></details>${!mk?`<div class="aw-actions">${btn('كشف الحساب','captain-statement',id,'secondary')}${btn('فروقات الأسعار','captain-differences',id,'secondary')}</div>`:''}`;
    else if(section==='orders')html+=`<p class="aw-footnote">آخر الطلبات المحمّلة في التطبيق؛ ليست إجمالي سجل الحساب.</p>`+orders.slice(0,profile.limit).map(o=>`<article class="aw-record" style="margin-top:10px"><div class="aw-panel-top"><b>#${esc(o.order_no)}</b><span class="aw-status muted">${esc(orderStatus(o))}</span></div><p class="aw-sub">${esc(o.customer_name)} · ${esc(dt(o.created_at))}</p>${detail('قيمة الطلب',amt(o.total))}${link('فتح الطلب','open-order',o.id)}</article>`).join('')+(orders.length>profile.limit?btn('عرض طلبات إضافية','profile-more','','secondary full'):'')+(!orders.length?empty('لا طلبات محمّلة لهذا الحساب','تظهر هنا الطلبات المتاحة ضمن أحدث البيانات.'):'' );
    else html+=detail(mk?'المتبقي لها':'المتبقي عليه',amt(b.balance))+btn(mk?'تسديد دفعة جديدة':'استلام دفعة جديدة','person-pay',type+':'+id,'full')+`<h3 style="margin-top:20px">آخر الدفعات المحمّلة</h3>`+pays.slice(0,profile.limit).map(p=>`<div class="aw-record" style="margin-top:10px"><div class="aw-panel-top"><b>${amt(p.amount)}</b><small>${esc(dt(p.created_at))}</small></div><p class="aw-sub">${esc(p.note||'دون ملاحظة')}</p>${btn('حذف الدفعة','payment-delete',type+':'+p.id,'aw-link danger')}</div>`).join('')+(pays.length>profile.limit?btn('عرض دفعات إضافية','profile-more','','secondary full'):'')+(!pays.length?empty('لا دفعات محمّلة','سجّل الدفعة بعد تأكيد استلامها أو تسديدها.'):'' );
    sheet(p.name,html+'</div>');
  }
  const finance={group:'product',limit:25,lossOnly:false,stats:{from:'',to:'',gov:'',mk:'',cap:''}};
  const profitDate=r=>dayK(r.status==='delivered'?(r.delivered_at||r.created_at):r.created_at);
  function returnedRows(){
    // Preserve the established returned-shipment loss formula; apply ALL visible filters.
    return (PDATA||[]).filter(r=>r.first_item&&r.fulfillment==='shipping'&&r.status==='returned'&&(!PF.ful||PF.ful==='shipping')&&(!PF.prod||r.product_id===PF.prod)&&(!PF.cap||r.captain_id===PF.cap)&&(!PF.mk||(PF.mk==='none'?!r.marketer_id:r.marketer_id===PF.mk))&&(!PF.gov||r.governorate===PF.gov)&&(!PF.from||dayK(r.created_at)>=PF.from)&&(!PF.to||dayK(r.created_at)<=PF.to));
  }
  function profitSummary(){const rows=pfRows(),totals=rows.reduce((a,r)=>{const v=pv(r);for(const k of ['rev','cst','adm','mkp'])a[k]+=v[k];return a;},{rev:0,cst:0,adm:0,mkp:0}),returns=returnedRows(),loss=PF.basis==='delivered'?returns.reduce((n,r)=>n+Number(r.shipping_cost||0),0):0;totals.adm-=loss;return {rows,totals,returns,loss};}
  function profit(){
    if(!PDATA)return;
    const {rows,totals:T,returns,loss}=profitSummary(),noCost=D.products.filter(p=>p.active&&Number(p.cost||0)===0),orders=new Set(rows.map(r=>r.order_id));
    const first=rows.filter(r=>r.first_item),fee=first.filter(r=>r.fulfillment!=='shipping').reduce((n,r)=>n+r.delivery_fee,0),shipping=first.filter(r=>r.fulfillment==='shipping').reduce((n,r)=>n+Number(r.shipping_cost||0),0);
    const groups={order:[r=>r.order_id,r=>'#'+esc(r.order_no)],product:[r=>r.product_id,r=>esc(r.product_name)],marketer:[r=>r.marketer_id||'-',r=>r.marketer_id?esc(mname(r.marketer_id)):'بدون مسوّقة'],captain:[r=>r.captain_id||'-',r=>r.captain_id?esc(cname(r.captain_id)):'بدون كابتن'],governorate:[r=>r.governorate||'-',r=>esc(r.governorate||'غير محددة')],month:[r=>profitDate(r).slice(0,7),r=>profitDate(r).slice(0,7)]};
    const group=groups[finance.group],agg=pfAgg(rows,...group).filter(x=>finance.group!=='order'||!finance.lossOnly||x.adm<=0),tags=[PF.prod&&pname(PF.prod),PF.mk&&(PF.mk==='none'?'بدون مسوّقة':mname(PF.mk)),PF.cap&&cname(PF.cap),PF.gov,PF.ful&&(PF.ful==='shipping'?'شحن فقط':'توصيل فقط')].filter(Boolean);
    mount('profit',header('الربحية','أرباح الطلبات التشغيلية؛ حصص طلبات تطبيق المسوّقة تنتظر اعتماد قواعد الاستحقاق',btn(icon('wallet'),'profit-export','','aw-icon-btn','aria-label="تصدير الربحية CSV"'))+
      `<div class="aw-period"><div><b>${PF.basis==='all'?'تقديري · يشمل الطلبات المفتوحة':'أرباح محقّقة · طلبات مسلّمة'}</b><small>${esc(PF.from||'بداية السجل')} ← ${esc(PF.to||'اليوم')} · ${esc(CUR||'لم تُحدد العملة')}</small></div>${btn('الفلاتر','profit-filters','','secondary')}</div>${tags.length?'<div class="aw-applied">'+tags.map(t=>'<span>'+esc(t)+'</span>').join('')+link('مسح','profit-reset')+'</div>':''}`+
      `${noCost.length?`<div class="aw-note warn">${icon('alert')} ${noCost.length} منتج نشط بلا تكلفة تاجر؛ قد يظهر الربح أعلى من الفعلي. ${link('مراجعة المنتجات','navigate','products')}</div>`:''}`+
      `<div class="aw-metrics">${metric(PF.basis==='all'?'ربح الإدارة المتوقع':'صافي ربح الإدارة',amt(T.adm),'هامش '+pct(T.adm,T.rev)+'% · '+orders.size+' طلب',true,'profit-details','all')}${metric('مبيعات المنتجات',amt(T.rev),'دون أجور التوصيل','', 'profit-details','all')}${metric('تكلفة البضاعة',amt(T.cst),'رأس مال التاجر')}${metric('أرباح المسوّقات',amt(T.mkp),'فروقات سعر البيع')}${metric('متوسط ربح الطلب',amt(orders.size?T.adm/orders.size:0),'للإدارة')}</div>`+
      `<details class="aw-panel aw-details"><summary>التوصيل والشحن ومعادلة الربح</summary><div>${detail('أجور التوصيل للكباتن',amt(fee))}${detail('تكلفة شحن الطلبات المحددة',amt(shipping))}${detail('خسارة مرتجعات الشحن',amt(loss))}<p class="aw-footnote">ربح الإدارة للبند = الكمية × (رأس مال المسوّقة − تكلفة التاجر)، مضافًا إليه فرق أجور الشحنة في بندها الأول، وتُخصم تكلفة المرتجعات في الوضع المحقّق. أجور الكباتن ليست من الربح.</p>${loss?link('تفاصيل المرتجعات ('+returns.length+')','profit-details','returns'):''}</div></details>`+
      `<section class="aw-panel"><div class="aw-panel-top"><h2>مصادر الربح</h2>${select('aw-profit-sort','الترتيب',[['adm','ربح الإدارة'],['rev','المبيعات'],['mkp','ربح المسوّقات'],['q','القطع']],PF.sort)}</div>${chips([['product','المنتج'],['order','الطلبات'],['marketer','المسوّقة'],['captain','الكابتن'],['governorate','المحافظة'],['month','الشهر']],finance.group,'profit-group')}${finance.group==='order'?chips([['all','كل الطلبات'],['loss','بلا ربح أو بخسارة']],finance.lossOnly?'loss':'all','profit-order-scope'):''}<div class="aw-list" style="margin-top:12px">${agg.slice(0,finance.limit).map(x=>`<article class="aw-record"><div class="aw-panel-top"><h3 style="margin:0">${x.l}</h3><b>${amt(x.adm)}</b></div><p class="aw-sub">${x.o.size} طلب · ${x.q} قطعة · هامش ${pct(x.adm,x.rev)}%</p>${detail('المبيعات',amt(x.rev))}${detail('تكلفة البضاعة',amt(x.cst))}${detail('ربح المسوّقات',amt(x.mkp))}${link('تفاصيل الطلبات','profit-details',x.k)}</article>`).join('')||empty('لا أرباح ضمن الفلاتر','قد تكون النتيجة صفرًا لعدم وجود طلبات مسلّمة في هذه الفترة.')}${agg.length>finance.limit?btn('عرض المزيد','profit-more','','secondary full'):''}</div></section><details class="aw-panel aw-details"><summary>القيم اليومية الدقيقة</summary><div class="aw-chart-values">${dailyProfit(rows)}</div></details><p class="aw-footnote">التجميع حسب البنود المحددة. خسارة مرتجعات الشحن تظهر منفصلة؛ لا تُوزّع على المنتجات. ${PF.basis==='all'?'الأرقام تقديرية حتى التسليم.':'التاريخ هو تاريخ التسليم؛ خسارة المرتجعات وفق تاريخ الإنشاء المعتمد.'}</p>`);
    // Retain this anchor for legacy async loader guards without rendering desktop controls.
    $('main').insertAdjacentHTML('beforeend','<div id="pbody" hidden></div>');
  }
  function dailyProfit(rows){const days=new Map();rows.forEach(r=>{const key=profitDate(r),v=pv(r);if(!days.has(key))days.set(key,{adm:0,mkp:0});days.get(key).adm+=v.adm;days.get(key).mkp+=v.mkp;});return [...days].sort(([a],[b])=>b.localeCompare(a)).map(([date,x])=>detail(esc(date),amt(x.adm)+'<br><small>للمسوّقات '+amt(x.mkp)+'</small>')).join('')||'<p class="aw-sub">لا بيانات يومية ضمن الفلاتر.</p>';}
  function profitFilters(){sheet('الفترة وفلاتر الربحية',`<div class="aw-rail">${PPRE.map(([k,l])=>btn(l,'profit-preset',k,'secondary')).join('')}</div><div class="aw-pair">${field('aw-p-from','من تاريخ','date',PF.from)}${field('aw-p-to','إلى تاريخ','date',PF.to)}</div>`+select('aw-p-product','المنتج',[['','كل المنتجات'],...D.products.map(p=>[p.id,p.name])],PF.prod)+select('aw-p-marketer','المسوّقة',[['','كل المسوّقات'],['none','بدون مسوّقة'],...D.marketers.map(m=>[m.id,m.name])],PF.mk)+select('aw-p-captain','الكابتن',[['','كل الكباتن'],...D.captains.map(c=>[c.id,c.name])],PF.cap)+select('aw-p-gov','المحافظة',[['','كل المحافظات'],...[...new Set(PDATA.map(r=>r.governorate).filter(Boolean))].map(g=>[g,g])],PF.gov)+select('aw-p-ful','نوع الطلب',[['','توصيل وشحن'],['delivery','توصيل فقط'],['shipping','شحن فقط']],PF.ful)+select('aw-p-basis','أساس الحساب',[['delivered','المسلّم فقط (محقّق)'],['all','يشمل المفتوح (تقديري)']],PF.basis)+`<p class="aw-error" id="aw-filter-error" role="alert"></p><div class="aw-sheet-actions">${btn('تطبيق على التقرير كله','profit-apply')}${btn('إلغاء','close','','secondary')}</div>`);}
  function profitDetails(key){const {rows,returns}=profitSummary();let records=rows;if(key==='returns')records=returns;else if(key!=='all'){const getters={order:r=>r.order_id,product:r=>r.product_id,marketer:r=>r.marketer_id||'-',captain:r=>r.captain_id||'-',governorate:r=>r.governorate||'-',month:r=>profitDate(r).slice(0,7)};records=rows.filter(r=>getters[finance.group](r)===key);}sheet('تفاصيل '+(key==='returns'?'المرتجعات':'الربحية'),`<p class="aw-sub">${records.length} بند ضمن الفلاتر نفسها</p>`+records.slice(0,100).map(r=>`<div class="aw-record" style="margin-top:10px"><b>#${esc(r.order_no)} · ${esc(r.product_name)}</b><p class="aw-sub">${esc(profitDate(r))} · ${esc(ST[r.status]||r.status)} · ${r.qty} قطعة</p>${detail(key==='returns'?'تكلفة الشحن':'ربح الإدارة',amt(key==='returns'?r.shipping_cost:pv(r).adm))}${link('فتح الطلب','open-order',r.order_id)}</div>`).join('')+`${records.length>100?'<p class="aw-note">تظهر أول 100 نتيجة. استخدم فلاتر أضيق أو صدّر التقرير الكامل.</p>':''}`);}
  function stats(){
    if(!SDATA)return;const f=finance.stats,now=new Date(),end=dayK(now),days=STP==='today'?0:STP==='7'?6:29;
    const from=f.from||(STP==='all'?'':STP==='month'?dayK(new Date(now.getFullYear(),now.getMonth(),1)):dayK(new Date(now.getFullYear(),now.getMonth(),now.getDate()-days))),to=f.to||end;
    const rows=SDATA.orders.filter(o=>(!from||dayK(o.created_at)>=from)&&dayK(o.created_at)<=to&&(!f.gov||o.governorate===f.gov)&&(!f.mk||o.marketer_id===f.mk)&&(!f.cap||o.captain_id===f.cap)),delivered=rows.filter(o=>o.status==='delivered');
    const sales=delivered.reduce((n,o)=>n+Number(o.items_total),0),mk=delivered.reduce((n,o)=>n+Number(SDATA.pf?.[o.id]?.profit||0),0),capital=delivered.reduce((n,o)=>n+Number(SDATA.pf?.[o.id]?.capital||o.list_total||0),0),fee=delivered.reduce((n,o)=>n+Number(o.delivery_fee),0);
    const statuses=new Map();rows.forEach(o=>statuses.set(o.status,(statuses.get(o.status)||0)+1));
    const byProduct=new Map();delivered.forEach(o=>(o.order_items||[]).forEach(i=>{const name=i.products?.name||'منتج';if(!byProduct.has(name))byProduct.set(name,{q:0,total:0});const v=byProduct.get(name);v.q+=Number(i.qty);v.total+=Number(i.qty)*Number(i.unit_price);}));
    const financial=SDATA.pfAvailable!==false,unavailable='<span>غير متاح</span>';
    mount('stats',header('إحصائيات عامة','مؤشرات الطلبات في فترة إنشاء محددة')+`<div class="aw-period"><div><b>${esc(from||'بداية السجل')} ← ${esc(to)}</b><small>حسب تاريخ إنشاء الطلب · ${esc(CUR||'العملة غير محددة')}</small></div>${btn('الفلاتر','stats-filters','','secondary')}</div>`+chips(SPER,STP,'stats-period')+
      `<div class="aw-applied">${[f.gov,f.mk&&mname(f.mk),f.cap&&cname(f.cap)].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')}${Object.values(f).some(Boolean)?link('مسح الفلاتر','stats-reset'):''}</div><div class="aw-metrics">${metric('مبيعات الطلبات المسلّمة',amt(sales),'دون أجور التوصيل · '+delivered.length+' طلب مسلّم',true,'stats-details','delivered')}${metric('إجمالي الطلبات',count(rows.length),'أُنشئت ضمن الفترة','', 'stats-details','all')}${metric('نسبة التسليم',pct(delivered.length,rows.length-rows.filter(o=>o.status==='cancelled').length)+'%','تستثني الملغى من المقام')}${metric('حصة الإدارة (رأس المال)',financial?amt(capital):unavailable,'ليست صافي الربح')}${metric('أرباح المسوّقات',financial?amt(mk):unavailable)}${metric('أجور التوصيل',amt(fee))}${metric('متوسط قيمة طلب مسلّم',amt(delivered.length?sales/delivered.length:0))}</div>`+
      `${!financial?'<div class="aw-note error" role="alert">تعذّرت قراءة أرباح الطلبات؛ أرقام الأرباح غير متاحة وليست صفرًا.</div>':''}`+
      `<section class="aw-panel"><h2>توزيع الحالات</h2>${[...statuses].map(([k,n])=>`<div class="aw-bar-row"><div><span>${esc(ST[k]||k)}</span><b>${n} · ${pct(n,rows.length)}%</b></div><div class="aw-bar-track"><span style="width:${pct(n,rows.length)}%"></span></div>${link('عرض الطلبات','stats-details',k)}</div>`).join('')||empty('لا طلبات في الفترة','غيّر الفترة أو الفلاتر.')}</section><section class="aw-panel"><h2>المنتجات الأكثر مبيعًا</h2>${[...byProduct].sort((a,b)=>b[1].q-a[1].q).slice(0,10).map(([name,v])=>detail(esc(name),v.q+' قطعة<br>'+amt(v.total))).join('')||'<p class="aw-sub">لا مبيعات مسلّمة ضمن الفلاتر.</p>'}</section>`+
      `<section class="aw-panel"><h2>لقطة حالية · المخزون والمستحقات</h2><p class="aw-footnote">هذه الأرصدة الحالية مستقلة عن فترة الطلبات أعلاه.</p>${detail('أرصدة مخزون مسجّلة منخفضة',SDATA.stockAvailable===false?'غير متاح':count(SDATA.stock.filter(s=>Number(s.qty)<=threshold()).length))}${detail('المتبقي على الكباتن',amt(D.balances.reduce((n,b)=>n+Number(b.balance||0),0)))}<div class="aw-actions">${btn('فتح المخزون','navigate','stock','secondary')}${btn('مراجعة الربحية','navigate','profit','secondary')}</div></section><p class="aw-footnote">تاريخ المبيعات هنا تاريخ إنشاء الطلب المسلّم. تقرير الربحية يعتمد تاريخ التسليم.</p>`);
    $('main').querySelector('.aw-page').insertAdjacentHTML('beforeend',statsMore(rows,delivered,from,to));
    $('main').insertAdjacentHTML('beforeend','<div id="sbody" hidden></div>');
  }
  function statsFilters(){const f=finance.stats;sheet('فلاتر الإحصائيات',`<div class="aw-pair">${field('aw-s-from','من تاريخ','date',f.from)}${field('aw-s-to','إلى تاريخ','date',f.to)}</div>`+select('aw-s-gov','المحافظة',[['','كل المحافظات'],...GOVS.map(g=>[g,g])],f.gov)+select('aw-s-mk','المسوّقة',[['','كل المسوّقات'],...D.marketers.map(m=>[m.id,m.name])],f.mk)+select('aw-s-cap','الكابتن',[['','كل الكباتن'],...D.captains.map(c=>[c.id,c.name])],f.cap)+`<p id="aw-filter-error" class="aw-error" role="alert"></p><div class="aw-sheet-actions">${btn('تطبيق على كل المؤشرات','stats-apply')}${btn('إلغاء','close','','secondary')}</div>`);}
  function statsMore(rows,delivered,from,to){
    const group=(list,key,label)=>{const map=new Map();list.forEach(o=>{const id=key(o);if(!id)return;if(!map.has(id))map.set(id,{label:label(id),n:0,done:0});const v=map.get(id);v.n++;if(o.status==='delivered')v.done++;});return [...map].sort((a,b)=>b[1].n-a[1].n).slice(0,10).map(([id,v])=>detail(esc(v.label),v.n+' طلب · '+v.done+' مسلّم')).join('')||'<p class="aw-sub">لا نشاط ضمن الفلاتر.</p>';};
    const days=new Map(),weekday=Array(7).fill(0);rows.forEach(o=>{const d=dayK(o.created_at);if(!days.has(d))days.set(d,{n:0,done:0});const x=days.get(d);x.n++;if(o.status==='delivered')x.done++;weekday[new Date(o.created_at).getDay()]++;});
    const first=new Map();[...SDATA.orders].reverse().forEach(o=>{const p=normPh(o.customer_phone);if(p&&!first.has(p))first.set(p,dayK(o.created_at));});const phones=new Set(rows.map(o=>normPh(o.customer_phone)).filter(Boolean)),fresh=[...phones].filter(p=>!from||first.get(p)>=from).length;
    let comparison='';
    if(from){const start=new Date(from+'T00:00:00'),end=new Date(to+'T00:00:00'),length=Math.max(1,Math.round((end-start)/864e5)+1),previous=new Date(start);previous.setDate(previous.getDate()-length);const previousFrom=dayK(previous),f=finance.stats,prev=SDATA.orders.filter(o=>dayK(o.created_at)>=previousFrom&&dayK(o.created_at)<from&&(!f.gov||o.governorate===f.gov)&&(!f.mk||o.marketer_id===f.mk)&&(!f.cap||o.captain_id===f.cap)),prevDelivered=prev.filter(o=>o.status==='delivered'),sale=arr=>arr.reduce((n,o)=>n+Number(o.items_total),0),change=(a,b)=>b?(a===b?'دون تغيير':(a>b?'زيادة ':'انخفاض ')+Math.abs(Math.round((a-b)/b*100))+'%'):'لا توجد قاعدة مقارنة غير صفرية';comparison=`<details class="aw-panel aw-details"><summary>مقارنة بالفترة السابقة المماثلة</summary><div><p class="aw-footnote">${esc(previousFrom)} حتى قبل ${esc(from)} · الفلاتر نفسها.</p>${detail('الطلبات',count(prev.length)+' سابقًا · '+change(rows.length,prev.length))}${detail('المسلّم',count(prevDelivered.length)+' سابقًا · '+change(delivered.length,prevDelivered.length))}${detail('مبيعات المنتجات',amt(sale(prevDelivered))+' سابقًا<br>'+change(sale(delivered),sale(prevDelivered)))}</div></details>`;}
    const repeats=new Map();rows.forEach(o=>{const key=normPh(o.customer_phone);if(!key)return;if(!repeats.has(key))repeats.set(key,{name:o.customer_name,n:0});repeats.get(key).n++;});
    const repeatHtml=[...repeats].filter(([,x])=>x.n>1).sort((a,b)=>b[1].n-a[1].n).slice(0,5).map(([phone,x])=>detail(esc(x.name),x.n+' طلب<br><bdi dir="ltr">'+esc(phone)+'</bdi>')).join('');
    return `${comparison}<details class="aw-panel aw-details"><summary>اتجاه الطلبات وأيام النشاط</summary><div><p class="aw-footnote">الفترة والفلاتر نفسها؛ عدد الطلبات حسب تاريخ الإنشاء.</p>${[...days].sort(([a],[b])=>b.localeCompare(a)).slice(0,60).map(([d,x])=>detail(esc(d),x.n+' طلب · '+x.done+' مسلّم')).join('')||'<p class="aw-sub">لا طلبات.</p>'}<h3 style="margin-top:18px">أيام الأسبوع</h3>${weekday.map((n,i)=>detail(WD[i],count(n))).join('')}</div></details><details class="aw-panel aw-details"><summary>أداء المسوّقات والكباتن والمناطق</summary><div><h3>المسوّقات</h3>${group(rows,o=>o.marketer_id,mname)}<h3 style="margin-top:20px">الكباتن</h3>${group(rows,o=>o.captain_id,cname)}<h3 style="margin-top:20px">المحافظات</h3>${group(rows,o=>o.governorate||'غير محددة',x=>x)}</div></details><details class="aw-panel aw-details"><summary>عملاء الفترة</summary><div>${detail('عملاء مختلفون',count(phones.size))}${detail('عملاء جدد',count(fresh))}${detail('عملاء عائدون',count(phones.size-fresh))}${repeatHtml?'<h3 style="margin-top:16px">الأكثر تكرارًا</h3>'+repeatHtml:''}<p class="aw-footnote">يُحسب العميل جديدًا إذا كان أول طلب مسجل له ضمن الفترة المعروضة.</p>${link('فتح أرشيف العملاء','navigate','customers')}</div></details>`;
  }
  function newOrder(){
    if(!mobile()||!can('create_orders'))return false;
    NOM='delivery';state.newStep=0;state.dirty=false;state.uncertain=false;
    mount('new',`<div class="aw-order-form" id="aw-order-form"><div class="aw-order-content">`+header('طلب جديد','أربع مراحل قصيرة؛ تبقى بياناتك أثناء التنقل')+
      `<div class="aw-steps" aria-label="مراحل إنشاء الطلب">${['العميل','المنتجات','التوصيل','المراجعة'].map((l,i)=>`<button type="button" class="aw-step" data-aw="new-step" data-value="${i}" ${i===0?'aria-current="step"':''}>${l}</button>`).join('')}</div>`+
      `<section class="aw-panel aw-order-section" data-step="0"><div class="aw-panel-top"><h2 tabindex="-1">العميل والعنوان</h2>${ACC.role==='full'||can('view_orders')?link('عميل سابق','customer-pick'):''}</div><div class="aw-fields">${field('on','اسم الزبون','text','','autocomplete="name" enterkeyhint="next"')}${field('op','رقم الموبايل','tel','','dir="ltr" inputmode="tel" autocomplete="tel" enterkeyhint="next"')}${select('og','المحافظة',[['','اختر المحافظة'],...GOVS.map(g=>[g,g])],'','onchange="autoCap()"')}${field('oa','عنوان التوصيل','text','','autocomplete="street-address" placeholder="المنطقة، الشارع وأقرب نقطة"')}${field('om','رابط الخريطة (اختياري)','url','','dir="ltr" inputmode="url"')}<label class="aw-field"><span>ملاحظة للطلب (اختياري)</span><textarea id="onote" rows="2"></textarea></label></div><details class="aw-details" style="margin-top:20px"><summary>تعبئة من رسالة واتساب</summary><div><label class="aw-field"><span>نص رسالة الطلب</span><textarea id="wapaste" rows="4" placeholder="الصق رسالة الواتساب"></textarea></label><div class="aw-actions">${btn('تعبئة النموذج','wa-fill','','secondary')}${btn('نسخ الصيغة','wa-copy','','secondary')}</div><div id="wares"></div><details><summary>عرض الصيغة</summary><textarea id="watpl" rows="7" readonly>${WA_TPL}</textarea></details></div></details></section>`+
      `<section class="aw-panel aw-order-section" data-step="1" hidden><h2 tabindex="-1">المنتجات والكميات</h2><p class="aw-sub">${ACC.role==='staff'?'أدخل سعر البيع لكل منتج.':'السعر الأولي هو رأس مال المسوّقة؛ عدّله إلى سعر البيع للزبون.'}</p>${itemRows('orows',true)}<p id="aw-items-error" class="aw-error" role="alert"></p><div id="aw-stock-hint" class="aw-stock-hint"></div></section>`+
      `<section class="aw-panel aw-order-section" data-step="2" hidden><h2 tabindex="-1">التوصيل والدفع</h2>${ACC.role!=='staff'?`<div class="seg"><button type="button" id="nm_d" class="on" data-aw="new-mode" data-value="delivery">${icon('truck')} توصيل بكابتن</button><button type="button" id="nm_s" data-aw="new-mode" data-value="shipping">${icon('box')} شحن بشركة</button></div>`:''}<div class="aw-fields">${can('pick_captain')?`<label class="aw-field" id="aw-cap-label"><span>الكابتن</span><select id="oc" onchange="upd()">${capOptions('','إسناد لاحقًا')}</select><small>تُضاف أجور الكابتن المحدد إلى قيمة الطلب.</small></label>`:''}${can('pick_marketer')?`<label class="aw-field"><span>المسوّقة (اختياري)</span><input type="hidden" id="omk" value=""><button type="button" id="omkb" class="pkbtn" onclick="pickMarketer()">اختر المسوّقة بالبحث</button></label>`:''}<div id="ohint" class="aw-sub"></div>${ACC.role!=='staff'?shipForm():''}</div><div class="aw-note" style="margin-top:18px">الدفع عند الاستلام. راجع قيمة المنتجات وأجور التوصيل في الملخص قبل التأكيد.</div></section>`+
      `<section class="aw-panel aw-order-section" data-step="3" hidden><h2 tabindex="-1">مراجعة قبل الإنشاء</h2><div id="aw-review"></div><div id="otot"></div><p id="aw-save-error" class="aw-error" role="alert"></p><div id="aw-uncertain" hidden class="aw-note warn">لم نتلقّ تأكيد الخادم. قد يكون الطلب وصل؛ راجع أحدث الطلبات قبل إعادة الإرسال.<div class="aw-actions">${btn('التحقق من أحدث الطلبات','check-created','','secondary')}</div></div></section></div><div class="aw-form-footer"><div class="aw-total"><span>الإجمالي</span><b id="aw-footer-total">${amt(0)}</b></div>${btn('التالي','new-next','','full')}${btn('رجوع','new-back','','secondary')}</div></div>`);
    decorateNew();return true;
  }
  function decorateNew(){
    if(!$('aw-order-form'))return;
    $('aw-order-form').querySelectorAll('#orows>.row').forEach((row,i)=>{
      const q=row.querySelector('.q'),p=row.querySelector('.pr'),del=row.querySelector('button');
      q.setAttribute('aria-label','كمية '+(row.querySelector('select').selectedOptions[0]?.textContent||'المنتج'));q.inputMode='numeric';
      if(p){p.setAttribute('aria-label','سعر بيع المنتج');p.inputMode='decimal';}if(del)del.setAttribute('aria-label','حذف المنتج من الطلب');
    });
    const form=$('aw-order-form'),sections=[...form.querySelectorAll('.aw-order-section')];sections.forEach(s=>s.hidden=Number(s.dataset.step)!==state.newStep);
    document.querySelectorAll('.aw-step').forEach((b,i)=>{b.classList.toggle('done',i<state.newStep);if(i===state.newStep)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
    const next=form.querySelector('[data-aw="new-next"]');next.innerHTML=state.saving?'جارٍ تأكيد الطلب…':state.newStep===3?'تأكيد وإنشاء الطلب':state.newStep===2?'مراجعة الطلب':'التالي';next.disabled=state.saving;
    form.querySelector('[data-aw="new-back"]').hidden=state.newStep===0;
    if($('aw-cap-label'))$('aw-cap-label').hidden=NOM==='shipping';
    const rows=readRows('orows');if(rows.length)state.dirty=true;const footer=$('aw-order-form').querySelector('.aw-form-footer');if(footer)$('aw-order-form').style.setProperty('--aw-footer-height',footer.getBoundingClientRect().height+'px');const fee=NOM==='shipping'?Number($('ofee')?.value||0):Number(D.captains.find(c=>c.id===$('oc')?.value)?.delivery_fee||0),total=rows.reduce((n,i)=>n+Number(i.qty)*Number(i.unit_price??D.products.find(p=>p.id===i.product_id)?.price??0),0)+fee;
    $('aw-footer-total').innerHTML=amt(total);
    const wh=NOM==='shipping'?$('owh')?.value:D.captains.find(c=>c.id===$('oc')?.value)?.warehouse_id;
    $('aw-stock-hint').hidden=ACC.role==='staff';$('aw-stock-hint').innerHTML=wh?`المستودع: ${esc(wname(wh))}<br>`+rows.map(i=>`${esc(pname(i.product_id))}: ${qty(wh,i.product_id)} قطعة مسجّلة${qty(wh,i.product_id)<i.qty?' — أقل من المطلوب':''}`).join('<br>'):'حدّد الكابتن أو مستودع الشحن لمراجعة الكمية المسجّلة. المخزون يُخصم وفق عملية التسليم الحالية، ولا يُحجز عند إنشاء الطلب.';
    if(state.newStep===3){$('aw-review').innerHTML=detail('الزبون',esc($('on').value))+detail('الموبايل',`<bdi dir="ltr">${esc($('op').value)}</bdi>`)+detail('العنوان',esc([$('og').value,$('oa').value].filter(Boolean).join('، ')||'لم يُدخل عنوان'))+detail('طريقة التوصيل',NOM==='shipping'?esc(carName($('ocar').value)):($('oc')?.value?esc(cname($('oc').value)):'إسناد لاحقًا'))+rows.map(i=>`<div class="aw-review-item"><span>${esc(pname(i.product_id))} × ${i.qty}</span><b>${amt(i.qty*Number(i.unit_price??D.products.find(p=>p.id===i.product_id)?.price??0))}</b></div>`).join('');}
  }
  function clearErrors(){document.querySelectorAll('.aw-inline-error').forEach(n=>n.remove());document.querySelectorAll('#aw-order-form [aria-invalid]').forEach(n=>{n.removeAttribute('aria-invalid');if((n.getAttribute('aria-describedby')||'').startsWith('aw-error-'))n.removeAttribute('aria-describedby');});if($('aw-items-error'))$('aw-items-error').textContent='';}
  function errorAt(el,msg){if(!el)return;el.setAttribute('aria-invalid','true');const error=document.createElement('span');error.className='aw-error aw-inline-error';error.textContent=msg;error.id='aw-error-'+(el.id||Math.random().toString(36).slice(2));error.setAttribute('role','alert');el.setAttribute('aria-describedby',error.id);el.insertAdjacentElement('afterend',error);}
  function validate(step){
    clearErrors();let invalid=null;const fail=(el,msg)=>{errorAt(el,msg);invalid=invalid||el;};
    if(step===0){if(!$('on').value.trim())fail($('on'),'أدخل اسم الزبون.');if(!$('op').value.trim())fail($('op'),'أدخل رقم موبايل للتواصل.');}
    if(step===1){const rows=[...$('orows').children];if(!rows.length){$('aw-items-error').textContent='أضف منتجًا واحدًا على الأقل.';invalid=$('orows').nextElementSibling;}
      rows.forEach(r=>{const q=r.querySelector('.q'),p=r.querySelector('.pr'),sel=r.querySelector('select');if(!sel.value)fail(sel,'اختر المنتج.');if(!Number.isInteger(Number(q.value))||Number(q.value)<=0)fail(q,'أدخل عدد قطع صحيحًا أكبر من صفر.');if(p&&((p.value===''&&ACC.role==='staff')||p.value!==''&&(!Number.isFinite(Number(p.value))||Number(p.value)<0)))fail(p,'أدخل سعر بيع صحيحًا لا يقل عن صفر.');});}
    if(step===2&&NOM==='shipping'){if(!$('ocar').value)fail($('ocar'),'اختر شركة الشحن.');if(!$('og').value){fail($('og'),'اختر المحافظة؛ هي مطلوبة للشحن.');state.newStep=0;decorateNew();}for(const id of ['ocost','ofee'])if(!Number.isFinite(Number($(id).value||0))||Number($(id).value||0)<0)fail($(id),'أدخل أجورًا صحيحة لا تقل عن صفر.');}
    if(invalid){const section=invalid.closest('.aw-order-section');if(section){state.newStep=Number(section.dataset.step);decorateNew();}invalid.focus({preventScroll:true});invalid.scrollIntoView({block:'center',behavior:'instant'});return false;}return true;
  }
  function newStep(next){
    if(state.saving)return;
    next=Math.min(3,Math.max(0,Number(next)));
    if(next>state.newStep){
      for(let i=0;i<next;i++)if(!validate(i))return;
    }
    state.newStep=next;
    decorateNew();
    const section=document.querySelector('.aw-order-section:not([hidden])');
    AdminMotion.blur(section);
    scrollTo({top:0,behavior:'instant'});
    section?.querySelector('h2')?.focus({preventScroll:true});
  }
  async function pickCustomer(){
    if(ACC.role!=='full'&&!can('view_orders'))return;
    const unique=new Map();D.orders.forEach(o=>{const key=normPh(o.customer_phone);if(key&&!unique.has(key))unique.set(key,o);});
    const rows=[...unique],chosen=await pickDlg('عميل من أحدث الطلبات',rows.map(([id,o])=>({id,label:o.customer_name+' · '+o.customer_phone,sub:[o.governorate,o.customer_address].filter(Boolean).join('، ')})));
    if(!chosen||!$('aw-order-form'))return;const o=unique.get(chosen[0]);if(!o)return;for(const [id,key] of [['on','customer_name'],['op','customer_phone'],['oa','customer_address'],['om','map_url'],['og','governorate']])$(id).value=o[key]||'';state.dirty=true;autoCap();decorateNew();
  }
  function orderPayload(){const payload={p_name:$('on').value.trim(),p_phone:$('op').value.trim(),p_note:$('onote').value.trim()||null,p_items:readRows('orows'),p_address:$('oa').value.trim()||null,p_map:$('om').value.trim()||null,p_marketer:$('omk')?.value||null,p_governorate:$('og').value||null};if(NOM==='shipping')Object.assign(payload,{p_carrier:$('ocar').value,p_waybill:$('owb').value.trim()||null,p_cost:Number($('ocost').value||0),p_fee:Number($('ofee').value||0),p_wh:$('owh').value||null});else payload.p_captain=$('oc')?.value||null;return payload;}
  async function saveNewOrder(){
    if(state.saving||!$('aw-order-form'))return;
    if(state.uncertain){toast('راجع أحدث الطلبات قبل إعادة الإرسال.','err');$('aw-uncertain').hidden=false;return;}
    for(let i=0;i<3;i++)if(!validate(i))return;
    if(navigator.onLine===false){$('aw-save-error').textContent='لا يوجد اتصال. بقيت بياناتك؛ أعد المحاولة بعد عودة الشبكة.';return;}
    const payload=orderPayload(),who=ME,kind=NOM,abort=new AbortController();let timedOut=false;
    const submission=Symbol('order');state.submission=submission;state.saving=true;busy++;lastSelf=Date.now();$('bar').classList.add('on');decorateNew();const controls=[...$('aw-order-form').querySelectorAll('input,select,textarea,button')];controls.forEach(n=>n.disabled=true);
    const timer=setTimeout(()=>{timedOut=true;abort.abort();},20000);
    try{
      let request=orderWrite(kind,payload);if(request.abortSignal)request=request.abortSignal(abort.signal);const result=await request;
      if(who!==ME||authGate.blocked)return;
      if(result.error){if(timedOut||!result.error.code)state.uncertain=true;throw result.error;}
      const id=typeof result.data==='string'?result.data:result.data?.id;
      state.dirty=false;state.uncertain=false;state.created={id,kind,name:payload.p_name,phone:payload.p_phone,at:Date.now()};appRefresh.dirty.clear();
      mount('order-success',`<section class="aw-panel aw-success"><div class="aw-success-symbol">${icon('check')}</div><h1>تم إنشاء ${kind==='shipping'?'الشحنة':'الطلب'}</h1><p class="aw-sub">أكّد الخادم الحفظ للزبون ${esc(payload.p_name)}.</p><div class="aw-actions">${ACC.role==='full'?(id?btn('فتح التفاصيل','created-open',id):btn('فتح الطلبات','created-list')):can('view_orders')?btn('عرض طلباتي','created-list'):''}${btn('إنشاء طلب آخر','new-another','','secondary')}</div></section>`);toast('تم إنشاء الطلب بنجاح','ok');
      void loadAll(false,{signal:AbortSignal.timeout(15000)}).catch(()=>{});
    }catch(e){if(who!==ME||authGate.blocked||!$('aw-order-form'))return;$('aw-save-error').textContent=state.uncertain?'تأخر تأكيد الخادم؛ لا تعِد الإرسال قبل التحقق.':'لم يُحفظ الطلب: '+(e.message||'تحقق من البيانات ثم حاول مجددًا.');$('aw-uncertain').hidden=!state.uncertain;}
    finally{clearTimeout(timer);if(state.submission===submission)state.saving=false;busy=Math.max(0,busy-1);if(!busy)$('bar').classList.remove('on');if(state.submission===submission&&$('aw-order-form')){controls.filter(n=>n.isConnected).forEach(n=>n.disabled=false);decorateNew();}}
  }
  async function checkCreated(){
    if(!state.uncertain||state.saving)return;
    const phone=$('op').value.trim(),who=ME;state.saving=true;
    try{const r=await timedRead(sb.from('orders').select('id,order_no,customer_name,customer_phone,created_at,status').eq('customer_phone',phone).order('created_at',{ascending:false}).limit(10),12000);if(r.error)throw r.error;if(ME!==who||authGate.blocked)return;
      sheet('تحقق قبل إعادة الإرسال',`<p class="aw-note warn">راجع أحدث الطلبات لهذا الرقم. غياب الطلب من القائمة لا يضمن أن العملية السابقة لم تصل متأخرة.</p>`+(r.data||[]).map(o=>detail('#'+esc(o.order_no)+' · '+esc(o.customer_name),esc(dt(o.created_at)))).join('')+`<div class="aw-sheet-actions">${btn('العودة دون إعادة الإرسال','close','','secondary')}${btn('راجعت؛ اسمح بمحاولة جديدة','allow-retry','','danger')}</div>`);
    }catch(e){toast('تعذّر التحقق من الطلبات؛ انتظر استقرار الاتصال.','err');}finally{state.saving=false;}
  }
  function hasDraft(){return mobile()&&state.dirty&&!!document.querySelector('#aw-order-form,#irows,#tf,.aw-legacy input:not([type=search])');}
  function needsGuard(){return !state.leaveOnce&&hasDraft();}
  let leaving=null;
  function confirmLeave(next){if(leaving)return leaving;if(state.saving){toast('انتظر تأكيد العملية قبل المغادرة.','err');return Promise.resolve(false);}leaving=askc('سيُحذف ما أدخلته في النموذج الحالي. هل تريد المغادرة؟',{title:'تغييرات غير محفوظة',ok:'مغادرة وحذف المسودة',cancel:'متابعة الإدخال',cls:'r'}).then(ok=>{if(ok){state.dirty=false;state.leaveOnce=true;try{return next();}finally{state.leaveOnce=false;}}return false;}).finally(()=>leaving=null);return leaving;}
  const catalogue={q:'',status:'all',limit:30},customer={limit:25},carrier={q:''};
  function products(){
    const rows=D.products.filter(p=>(!catalogue.q||nrm(p.name).includes(nrm(catalogue.q)))&&(catalogue.status==='all'||(catalogue.status==='active'?p.active:catalogue.status==='missing'?Number(p.cost||0)===0:!p.active)));
    mount('products',header('المنتجات والتسعير','أسعار المنتجات المرجعية للطلبات الجديدة',btn(icon('plus'),'product-add','','aw-icon-btn','aria-label="إضافة منتج"'))+search('aw-catalogue-q','ابحث باسم المنتج',catalogue.q)+chips([['all','الكل'],['active','نشط'],['inactive','موقوف'],['missing','بلا تكلفة تاجر']],catalogue.status,'product-status')+`<div class="aw-count">${rows.length} منتج</div><div class="aw-list">`+rows.slice(0,catalogue.limit).map(p=>`<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('tag')}</div><div class="aw-record-info"><h2>${esc(p.name)}</h2><p>${p.active?'نشط':'موقوف'}</p></div></div><div class="aw-finance"><div><small>رأس مال المسوّقة</small><b>${amt(p.price)}</b></div><div><small>تكلفة التاجر</small><b>${amt(p.cost)}</b></div></div>${p.price_usd==null?'':detail('سعر المنتج بالدولار',usdProductPrice(p.price_usd))}${detail('هامش الإدارة للقطعة',amt(Number(p.price)-Number(p.cost||0)))}${Number(p.cost||0)===0?'<p class="aw-note warn">تكلفة التاجر غير مدخلة؛ راجعها لدقة الربح.</p>':''}<div class="aw-actions">${btn('تعديل الأسعار','product-edit',p.id,'secondary')}${btn(p.active?'إيقاف':'تفعيل','product-toggle',p.id,'secondary')}</div></article>`).join('')+(!rows.length?empty('لا منتجات مطابقة','عدّل البحث أو الحالة.'): '')+(rows.length>catalogue.limit?btn('عرض المزيد','product-more','','secondary full'):'')+'</div>');
  }
  function customers(){
    if(!CUS.rows)return;const q=nrm(CUS.q),digits=normPh(CUS.q),rows=CUS.rows.filter(c=>!q||nrm(c.name).includes(q)||(digits&&c.phone.includes(digits))||Object.keys(c.mk).some(id=>nrm(mname(id)).includes(q)));
    mount('customers',header('العملاء','الأرشيف المتاح حسب رقم الموبايل')+search('aw-customer-q','الاسم أو الموبايل أو المسوّقة',CUS.q)+`<div class="aw-count">${rows.length} عميل من ${CUS.rows.length}</div><div class="aw-list">`+rows.slice(0,customer.limit).map(c=>`<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('users')}</div><div class="aw-record-info"><h2>${esc(c.name)}</h2><p>${esc(dt(c.last))} · آخر طلب</p></div><span class="aw-status muted">${c.orders.length} طلب</span></div>${phoneLink(c.phone)}<div class="aw-finance"><div><small>طلبات مسلّمة</small><b>${c.done.length}</b></div><div><small>قيمة المسلّم</small><b>${amt(c.done.reduce((n,o)=>n+Number(o.total),0))}</b></div></div>${link('سجل العميل','customer-detail',c.phone)}</article>`).join('')+(!rows.length?empty('لا عملاء مطابقون','غيّر البحث.'): '')+(rows.length>customer.limit?btn('عرض المزيد','customer-more','','secondary full'):'')+'</div>');
    $('main').insertAdjacentHTML('beforeend','<div id="clist" hidden></div>');
  }
  function customerDetail(phone){const c=CUS.rows?.find(c=>c.phone===phone);if(!c)return;sheet(c.name,phoneLink(c.phone)+c.orders.slice(0,60).map(o=>`<div class="aw-record" style="margin-top:12px"><div class="aw-panel-top"><b>#${esc(o.order_no)}</b><span class="aw-status muted">${esc(orderStatus(o))}</span></div><p class="aw-sub">${esc(dt(o.created_at))} · ${esc(mname(o.marketer_id))}</p>${detail('القيمة',amt(o.total))}${link('فتح الطلب','open-order',o.id)}</div>`).join('')+(c.orders.length>60?'<p class="aw-note">تظهر أحدث 60 عملية لهذا العميل.</p>':''));}
  function carriers(){
    const rows=D.carriers.filter(c=>!carrier.q||nrm(c.name).includes(nrm(carrier.q))),tot=rows.reduce((n,c)=>n+carBal(c.id).owed,0);
    mount('carriers',header('شركات الشحن','المتابعة والتحصيل وحسابات الشركات',btn(icon('plus'),'carrier-edit','','aw-icon-btn','aria-label="إضافة شركة شحن"'))+`<div class="aw-metrics">${metric('المبلغ لك عند الشركات المحددة',amt(tot),'التحصيل − الأجور − التحويلات',true)}</div>`+search('aw-carrier-q','ابحث باسم شركة الشحن',carrier.q)+`<div class="aw-list">`+rows.map(c=>{const b=carBal(c.id);return `<article class="aw-record"><div class="aw-record-header"><div class="aw-avatar">${icon('box')}</div><div class="aw-record-info"><h2>${esc(c.name)}</h2><p>${b.n} شحنة · ${b.fly} في الطريق</p></div><span class="aw-status ${c.active?'':'muted'}">${c.active?'نشطة':'موقوفة'}</span></div>${phoneLink(c.phone)}<div class="aw-finance"><div class="remaining"><small>ما لك عند الشركة</small><b>${amt(b.owed)}</b></div><div><small>تحصيل معلّق</small><b>${amt(b.pend)}</b></div></div><div class="aw-actions">${btn('تسجيل تحويل','carrier-pay',c.id)}${btn('شحناتها','carrier-shipments',c.id,'secondary')}</div><details class="aw-details"><summary>الحساب والإدارة</summary><div>${detail('تحصيل الشركة',amt(b.col))}${detail('أجور الشركة',amt(b.fees))}${detail('المحوّل لك',amt(b.paid))}<div class="aw-actions">${btn('التحويلات','carrier-payments',c.id,'secondary')}${btn('كشف الحساب','carrier-statement',c.id,'secondary')}${btn('تعديل','carrier-edit',c.id,'secondary')}</div></div></details></article>`;}).join('')+(!rows.length?empty('لا شركات مطابقة','أضف شركة أو غيّر البحث.'): '')+'</div><p class="aw-footnote">تُحسب الأرصدة من سجل الشحنات والتحويلات.</p>');
    $('main').insertAdjacentHTML('beforeend','<div id="shbody" hidden></div>');
  }
  function settings(){
    mount('settings',header('الإعدادات','النشاط والحسابات وتجربة جهازك')+`<div class="aw-list">${[['biz','بيانات النشاط','الاسم والعملة وحد المخزون','store'],['exchange','سعر صرف الدولار','تحديث أسعار المنتجات بالليرة السورية','tag'],['price','التسعير والحساب','نمط الحساب وصلاحيات تعديل السعر','tag'],['admins','الحسابات والصلاحيات','إدارة الوصول للنظام','users'],['pw','كلمة المرور','تحديث كلمة مرور حسابك','lock']].map(([k,l,s,i])=>`<button class="aw-record aw-record-header" style="text-align:start;font:inherit;color:inherit" data-aw="settings-section" data-value="${k}"><span class="aw-avatar">${icon(i)}</span><span class="aw-record-info"><h2>${l}</h2><p>${s}</p></span>${icon('arrow')}</button>`).join('')}</div><section class="aw-panel"><h2>تنبيهات داخل التطبيق</h2><label class="aw-preference"><span>صوت قصير للتنبيه أثناء الاستخدام</span><input id="aw-pref-sound" type="checkbox" ${feedback('sound')?'checked':''}></label><label class="aw-preference"><span>اهتزاز خفيف للتنبيه أثناء الاستخدام</span><input id="aw-pref-haptic" type="checkbox" ${feedback('haptic')?'checked':''}></label><p class="aw-footnote">اختيارات لهذا الجهاز. إشعارات Android والصوت الخاص بها تُدار من إعدادات النظام.</p></section>${settingsLogoutButton()}`);
  }
  function isMoreOpen(){
    const modal=$('modal');
    return modal?.style.display==='flex'&&modal.firstElementChild?.classList.contains('aw-more-sheet');
  }
  function syncMoreTrigger(){
    const trigger=$('admin-more-toggle');
    if(!trigger)return;
    if(AdminMobile.enabled()){AdminMobile.navigation();return;}
    const open=isMoreOpen();
    trigger.setAttribute('aria-expanded',String(Boolean(open)));
    trigger.classList.toggle('on',open||!MAIN_TABS.includes(tab));
  }
  function more(origin){
    if(isMoreOpen())return closeStatus();
    if(ACC.role==='none')return;
    const modal=$('modal'), trigger=$('admin-more-toggle');
    const destinations=new Map(visTabs().map(([key,label,glyph])=>[key,{label,glyph}]));
    const groups=[
      ['إدارة NatureCare',['foundation']],
      ['العمليات',['customers','carriers']],
      ['المخزون والمستودعات',['stock','warehouses','products']],
      ['الفريق والحسابات',['captains','marketers','stats','profit']],
      ['الإعدادات والاشتراك',['subscription','settings']]
    ];
    modal.innerHTML=`<div class="sheet aw-sheet aw-more-sheet" id="admin-more-panel">
      <div class="aw-more-heading">
        <div class="aw-grabber" aria-hidden="true"></div>
        <div class="aw-more-title">
          <span class="aw-more-symbol">${icon('menu')}</span><h2>المزيد</h2>
          <button type="button" class="x aw-more-close" aria-label="إغلاق المزيد" onclick="closeStatus()">${icon('x')}</button>
        </div>
      </div>
      <div class="aw-more-sections">${groups.map(([name,keys])=>{
        const tiles=keys.filter(key=>destinations.has(key)).map(key=>{
          const {label,glyph}=destinations.get(key);
          return `<button type="button" class="aw-more-tile" data-aw-more-destination="${key}">
            <span class="aw-more-tile-icon">${icon(glyph)}</span><span>${esc(label)}</span>${icon('arrow')}
          </button>`;
        }).join('');
        return tiles?`<section><h3>${name}</h3><div class="aw-more-grid">${tiles}</div></section>`:'';
      }).join('')}</div>
    </div>`;
    modal.querySelector('.aw-more-sections').addEventListener('click',event=>{
      const button=event.target.closest('[data-aw-more-destination]');
      if(button)void go(button.dataset.awMoreDestination,{fromMore:true});
    });
    const anchor=origin||(trigger&&AdminMotion.anchor(trigger));
    modal.style.display='flex';
    syncMoreTrigger();
    AdminMotion.sync(anchor);
  }
  const arrivals={owner:'',seen:new Set(),orders:new Map(),highlight:new Set(),changed:new Set(),queue:[],timer:null,hide:null};
  const feedback=key=>{try{return localStorage.getItem('admin-feedback-'+key)==='1';}catch(_){return false;}};
  function feedbackNow(){if(document.hidden)return;if(feedback('sound'))beep();if(feedback('haptic'))try{navigator.vibrate?.(12);}catch(_){}}
  function announce(items){
    if(!full()||!items.length||authGate.blocked)return false;
    if(arrivals.owner!==ME){arrivals.owner=ME;arrivals.seen.clear();}
    const fresh=items.filter(n=>!arrivals.seen.has(n.id));if(!fresh.length)return true;
    fresh.forEach(n=>{arrivals.seen.add(n.id);if(n.order_id&&['new_order','staff_order'].includes(n.kind))arrivals.highlight.add(n.order_id);});
    if(document.hidden||notificationCenter.isOpen)return true;arrivals.queue.push(...fresh);clearTimeout(arrivals.timer);arrivals.timer=setTimeout(showArrival,350);return true;
  }
  function showArrival(){
    const queue=arrivals.queue.splice(0),last=queue.at(-1);if(!last||!full()||!ME||authGate.blocked||document.hidden||notificationCenter.isOpen)return;
    document.getElementById('aw-arrival')?.remove();const box=document.createElement('div');box.id='aw-arrival';box.className='aw-arrival';box.setAttribute('role','status');box.setAttribute('aria-live','polite');
    box.innerHTML=`<button type="button" data-aw="arrival-open" data-value="${esc(queue.length===1?last.order_id||'':'')}">${icon('bell')}<span><b>${queue.length>1?queue.length+' تنبيهات جديدة':esc(last.title)}</b><small>${queue.length>1?'فتح مركز الإشعارات':esc(String(last.body||'').split('\n')[0])}</small></span></button><button class="aw-dismiss" data-aw="arrival-close" aria-label="إخفاء التنبيه">×</button>`;
    document.body.appendChild(box);AdminMotion.play(box,[{opacity:0,transform:'translateY(-12px)'},{opacity:1,transform:'translateY(0)'}]);feedbackNow();clearTimeout(arrivals.hide);arrivals.hide=setTimeout(()=>box.remove(),6500);
    const badge=$('bell')?.querySelector('.nbd');AdminMotion.play(badge,[{transform:'scale(.7)'},{transform:'scale(1)'}],180);
  }
  function realtimeNotification(n){
    if(!full()||!ME||authGate.blocked||!n?.id)return;
    if(!(D.notifs||[]).some(x=>x.id===n.id)){D.notifs=[n,...(D.notifs||[])].slice(0,150);announce([n]);initNotifUI();}
  }
  function observeOrders(previous,next){
    if(!full())return;if(arrivals.owner!==ME){arrivals.owner=ME;arrivals.orders.clear();}
    if(arrivals.orders.size){for(const o of next){const before=arrivals.orders.get(o.id);if(before&&before!==o.status)arrivals.changed.add(o.id);}}
    arrivals.orders=new Map(next.map(o=>[o.id,o.status]));
  }
  function decorateEvents(){
    if(!full())return;document.querySelectorAll('.am-order[data-order-id]').forEach(card=>{const id=card.dataset.orderId;if(arrivals.highlight.delete(id)){card.classList.add('aw-new-event');AdminMotion.play(card,[{opacity:.6,transform:'translateY(-8px)'},{opacity:1,transform:'translateY(0)'}],240);setTimeout(()=>card.isConnected&&card.classList.remove('aw-new-event'),1800);}if(arrivals.changed.delete(id)){const badge=card.querySelector('.am-status');badge?.classList.add('aw-status-changed');}});
  }
  async function openAnyOrder(id){
    if(ACC.role!=='full'){if(can('view_orders'))return go('orders');return;}
    if(needsGuard())return confirmLeave(()=>{go(ACC.role==='full'?'orders':visTabs()[0]?.[0]);return openAnyOrder(id);});
    let order=D.orders.find(o=>o.id===id),who=ME;
    if(!order){try{const r=await sb.from('orders').select('*, order_items(id,qty,unit_price,list_price,products(name))').eq('id',id).maybeSingle();if(r.error||!r.data)throw Error();if(ME!==who||authGate.blocked)return;order=r.data;D.orders.push(order);}catch(_){return toast('تعذّر تحميل تفاصيل الطلب أو أنه غير متاح لحسابك.','err');}}
    if(order.fulfillment==='shipping'&&ACC.role==='full')return openShip(id);return openOrder(id);
  }
  function loadError(title,retry){mount(tab,header(title,'')+empty('تعذّر تحميل البيانات','بقيت إعدادات الفلترة محفوظة. تحقق من الاتصال وحاول مجددًا.',btn('إعادة المحاولة','retry',retry,'secondary')));}
  function prepare(title,id){if(!full())return false;mount(tab,header(title,'جارٍ قراءة أحدث البيانات')+`<div id="${id}">${loading('جارٍ التحميل…')}</div>`);return true;}
  function dispatch(){
    $('main')?.classList.remove('aw-legacy');if(!full())return false;if(typeof INITIAL_LOAD_FAILED!=='undefined'&&INITIAL_LOAD_FAILED&&!D.products.length&&!D.warehouses.length){loadError('بيانات التطبيق','bootstrap');return true;}
    if(tab==='stock'){if(SV.v==='list'){stock();return true;}if(SV.v==='wh'){warehouse();return true;}}
    if(tab==='warehouses'&&CV==='list'){warehouses();return true;}
    if(tab==='captains'&&CV==='list'){people('captains');return true;}
    if(tab==='marketers'&&MSV==='list'){people('marketers');return true;}
    if(tab==='products'&&PSV==='list'){products();return true;}
    if(tab==='settings'&&!SSEC){settings();return true;}
    $('main')?.classList.add('aw-legacy');return false;
  }
  function captureAnchor(){const cards=[...document.querySelectorAll('#olist .am-order,#shlist .am-order')];const node=cards.find(n=>n.getBoundingClientRect().bottom>85);return node?{id:node.dataset.orderId,top:node.getBoundingClientRect().top}:null;}
  function restoreAnchor(anchor,y){const node=anchor&&document.querySelector(`[data-order-id="${CSS.escape(anchor.id)}"]`);scrollTo({top:node?scrollY+node.getBoundingClientRect().top-anchor.top:y,behavior:'instant'});}
  function dateValid(from,to){if(from&&to&&from>to){$('aw-filter-error').textContent='تاريخ البداية يجب أن يسبق تاريخ النهاية.';return false;}return true;}
  function preserveFocus(draw){const el=document.activeElement,id=el?.id,start=el?.selectionStart,end=el?.selectionEnd,y=scrollY;draw();if(id){const next=$(id);next?.focus({preventScroll:true});if(next&&typeof start==='number')try{next.setSelectionRange(start,end);}catch(_){}}scrollTo({top:y,behavior:'instant'});}
  function legacyForm(next){if(needsGuard())return confirmLeave(()=>legacyForm(next));state.dirty=false;return next();}
  const actions={
    close:()=>closeStatus(),navigate:k=>go(k),warehouses:()=>go('warehouses'),
    product, 'stock-filters':stockFilters,'stock-status':v=>{state.stock.availability=v;state.stock.limit=30;stock();},'stock-reset':()=>{Object.assign(state.stock,{q:'',wh:'',availability:'all',limit:30});stock();},'stock-more':()=>{state.stock.limit+=30;drawStockList();},'stock-apply':()=>{state.stock.wh=$('aw-stock-wh').value;closeStatus();stock();},
    warehouse:openWarehouse,'warehouse-add':()=>legacyForm(()=>{tab='warehouses';CV='addw';renderNav();render();}),'warehouse-edit':id=>legacyForm(()=>{tab='warehouses';EWID=id;CV='editw';renderNav();render();}),
    'warehouse-tab':v=>{if(!['stock','invoices','movements'].includes(v))return;state.wh.seq++;Object.assign(state.wh,{tab:v,rows:[],more:false,error:'',loading:false});state.productLimit=30;warehouse();if(v!=='stock')return loadWarehouse();},
    'warehouse-search':()=>{state.wh.recordQ=$('aw-record-q').value.trim();return loadWarehouse();},'warehouse-stock-more':()=>{state.productLimit+=30;drawWarehouseStock();},'warehouse-filters':warehouseFilters,'warehouse-more':()=>loadWarehouse(false),'warehouse-retry':()=>loadWarehouse(!state.wh.rows.length),'warehouse-reset':()=>{Object.assign(state.wh,{kind:'',from:'',to:'',source:'',product:'',recordQ:''});return loadWarehouse();},
    'warehouse-apply':()=>{const from=$('aw-w-from').value,to=$('aw-w-to').value;if(!dateValid(from,to))return;Object.assign(state.wh,{from,to,kind:$('aw-w-kind')?.value||'',product:$('aw-w-product')?.value||'',source:$('aw-w-source')?.value||''});closeStatus();return loadWarehouse();},'invoice-detail':invoiceDetail,
    invoice:wid=>legacyForm(()=>{closeStatus();tab='stock';SV={v:'invoice',wh:wid||null};renderNav();render();}),transfer:wid=>legacyForm(()=>{closeStatus();tab='stock';SV={v:'transfer',wh:wid||null};renderNav();render();}),adjust:v=>{const [wid,pid]=v.split(':');return adjustOne(wid,pid);},
    'person-add':type=>legacyForm(()=>{if(type==='marketers'){MSV='add';vMarketers();}else{CV='addc';vCaptains();}}),'person':v=>{const [type,id]=v.split(':');person(type,id);},'person-section':v=>person(profile.type,profile.id,v),'profile-more':()=>{profile.limit+=25;person(profile.type,profile.id,profile.section);},
    'person-pay':v=>{const [type,id]=v.split(':');closeStatus();return type==='marketers'?payMarketer(id):addPayment(id);},'person-edit':v=>{const [type,id]=v.split(':');closeStatus();return type==='marketers'?editMarketer(id):editCaptain(id);},'person-toggle':v=>{const [type,id]=v.split(':');const p=(type==='marketers'?D.marketers:D.captains).find(x=>x.id===id);if(!p)return;closeStatus();return type==='marketers'?toggleMarketer(id,!p.active):toggleCaptain(id,!p.active);},
    'payment-delete':v=>{const [type,id]=v.split(':');return type==='marketers'?delMPay(id,profile.id):delPaymentIn(id,profile.id);},'captain-fee':id=>{closeStatus();return setFee(id);},'captain-password':id=>{closeStatus();return setCapPw(id);},'captain-statement':id=>statement(id),'captain-differences':id=>{closeStatus();priceDiffs(id);},
    'people-filters':peopleFilters,'people-apply':type=>{state.people[type][type==='marketers'?'gov':'wh']=$('aw-person-filter').value;closeStatus();people(type);},'people-status':v=>{state.people[tab].status=v;state.people[tab].limit=25;people(tab);},'people-reset':type=>{Object.assign(state.people[type],{q:'',status:'all',gov:'',wh:'',limit:25});people(type);},'people-more':type=>{state.people[type].limit+=25;people(type);},
    'profit-order-scope':v=>{finance.lossOnly=v==='loss';profit();},'profit-filters':profitFilters,'profit-export':()=>pfCsv(),'profit-group':v=>{if(!['product','order','marketer','captain','governorate','month'].includes(v))return;finance.group=v;finance.limit=25;profit();},'profit-more':()=>{finance.limit+=25;profit();},'profit-details':profitDetails,
    'profit-preset':v=>{closeStatus();setPre(v);},'profit-reset':()=>{PF={ful:'',from:'',to:'',prod:'',mk:'',cap:'',gov:'',basis:'delivered',sort:'adm',preset:'30'};setPre('30');},
    'profit-apply':()=>{const from=$('aw-p-from').value,to=$('aw-p-to').value;if(!dateValid(from,to))return;Object.assign(PF,{from,to,prod:$('aw-p-product').value,mk:$('aw-p-marketer').value,cap:$('aw-p-captain').value,gov:$('aw-p-gov').value,ful:$('aw-p-ful').value,basis:$('aw-p-basis').value,preset:'custom'});closeStatus();profit();},
    'stats-filters':statsFilters,'stats-period':v=>{if(!SPER.some(([k])=>k===v))return;STP=v;finance.stats.from='';finance.stats.to='';stats();},'stats-reset':()=>{Object.assign(finance.stats,{from:'',to:'',gov:'',mk:'',cap:''});STP='30';stats();},'stats-apply':()=>{const from=$('aw-s-from').value,to=$('aw-s-to').value;if(!dateValid(from,to))return;Object.assign(finance.stats,{from,to,gov:$('aw-s-gov').value,mk:$('aw-s-mk').value,cap:$('aw-s-cap').value});if(from||to)STP='custom';closeStatus();stats();},
    'stats-details':v=>{const f=finance.stats;const now=new Date(),from=f.from||(STP==='all'?'':STP==='month'?dayK(new Date(now.getFullYear(),now.getMonth(),1)):dayK(new Date(now.getFullYear(),now.getMonth(),now.getDate()-(STP==='today'?0:STP==='7'?6:29)))),to=f.to||dayK(now);const rows=SDATA.orders.filter(o=>(v==='all'||o.status===v)&&(!from||dayK(o.created_at)>=from)&&dayK(o.created_at)<=to&&(!f.gov||o.governorate===f.gov)&&(!f.mk||o.marketer_id===f.mk)&&(!f.cap||o.captain_id===f.cap));sheet('طلبات المؤشر',rows.slice(0,100).map(o=>`<div class="aw-record" style="margin-top:12px"><b>#${esc(o.order_no)} · ${esc(o.customer_name)}</b><p class="aw-sub">${esc(orderStatus(o))} · ${esc(dt(o.created_at))}</p>${detail('قيمة المنتجات',amt(o.items_total))}${link('فتح الطلب','open-order',o.id)}</div>`).join('')||empty('لا طلبات مطابقة','النتيجة صفر ضمن الفلاتر الحالية.'));},
    'new-step':newStep,'new-next':()=>state.newStep===3?saveNewOrder():newStep(state.newStep+1),'new-back':()=>newStep(state.newStep-1),'new-mode':v=>{setNom(v);state.dirty=true;decorateNew();},'customer-pick':pickCustomer,'wa-fill':()=>{fillFromWa();state.dirty=true;decorateNew();},'wa-copy':()=>copyWaTpl(),'check-created':checkCreated,'allow-retry':()=>{state.uncertain=false;closeStatus();$('aw-uncertain').hidden=true;$('aw-save-error').textContent='يمكنك المحاولة مجددًا بعد مراجعتك. الخادم يؤكّد نجاح الإنشاء.';},
    'created-open':openAnyOrder,'created-list':()=>{const target=state.created?.kind==='shipping'?'ship':'orders';go(target);},'new-another':()=>newOrder(),
    'open-order':openAnyOrder,'arrival-open':id=>{document.getElementById('aw-arrival')?.remove();if(id)return openAnyOrder(id);notificationCenter.open();},'arrival-close':()=>document.getElementById('aw-arrival')?.remove(),
    'product-add':()=>legacyForm(()=>{PSV='add';vProducts();}),'product-edit':id=>editProduct(id),'product-toggle':id=>{const p=D.products.find(x=>x.id===id);if(p)return toggleProduct(id,!p.active);},'product-status':v=>{catalogue.status=v;products();},'product-more':()=>{catalogue.limit+=30;products();},
    'customer-detail':customerDetail,'customer-more':()=>{customer.limit+=25;customers();},'carrier-edit':id=>carEdit(id||undefined),'carrier-pay':id=>carPay(id),'carrier-payments':id=>carPays(id),'carrier-statement':id=>carStatement(id),'carrier-shipments':id=>{SHF.car=id;SHF.st='all';go('ship');},
    'settings-section':v=>{SSEC=v;vSettings();},retry:async k=>{if(k==='bootstrap'){await loadAll(true);return render();}return go(k);}
  };
  document.addEventListener('click',e=>{
    const target=e.target.closest?.('[data-aw]');if(!target||!mobile())return;
    const permitted=ACC.role==='full'||!!target.closest('#aw-order-form,.aw-steps,.aw-success')||['close','allow-retry'].includes(target.dataset.aw);if(!permitted)return;
    const fn=actions[target.dataset.aw];if(fn)try{Promise.resolve(fn(target.dataset.value||'')).catch(()=>toast('تعذّر تنفيذ الإجراء. حاول مجددًا.','err'));}catch(e){console.warn(e);toast('تعذّر تنفيذ الإجراء. حاول مجددًا.','err');}
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button[onclick]');if(!mobile()||!b||!needsGuard())return;
    if(/CV='list'|PSV='list'|MSV='list'|SSEC=null|sv\('(?:wh|list)'/.test(b.getAttribute('onclick'))){e.preventDefault();e.stopImmediatePropagation();void confirmLeave(()=>b.click());}
  },true);
  document.addEventListener('input',e=>{
    if(!mobile())return;const n=e.target;
    if(n.id==='aw-stock-q'){state.stock.q=n.value;state.stock.limit=30;return preserveFocus(stock);}
    if(n.id==='aw-wh-q'){state.wh.q=n.value;state.productLimit=30;return preserveFocus(drawWarehouseStock);}
    if(n.id==='aw-person-q'){state.people[tab].q=n.value;return preserveFocus(()=>people(tab));}
    if(n.id==='aw-catalogue-q'){catalogue.q=n.value;return preserveFocus(products);}
    if(n.id==='aw-customer-q'){CUS.q=n.value;return preserveFocus(customers);}
    if(n.id==='aw-carrier-q'){carrier.q=n.value;return preserveFocus(carriers);}
    if(n.closest('#main')&&n.type!=='search'&&(tab==='new'||(tab==='stock'&&['invoice','transfer'].includes(SV.v))||CV!=='list'||PSV!=='list'||MSV!=='list'||SSEC)){state.dirty=true;if($('aw-order-form'))decorateNew();}
  });
  document.addEventListener('change',e=>{
    if(e.target.id==='aw-profit-sort'){PF.sort=e.target.value;profit();}
    if(e.target.closest?.('#aw-order-form')){state.dirty=true;decorateNew();}
    if(/^aw-pref-(sound|haptic)$/.test(e.target.id)){try{localStorage.setItem('admin-feedback-'+e.target.id.replace('aw-pref-',''),e.target.checked?'1':'0');}catch(_){}if(e.target.checked)feedbackNow();}
  });
  document.addEventListener('keydown',e=>{
    if(!mobile())return;
    if(e.key==='Enter'&&e.target.id==='aw-record-q'){e.preventDefault();void actions['warehouse-search']();return;}
    const tabButton=e.target.closest?.('.aw-tabs [role="tab"]');
    if(tabButton&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
      e.preventDefault();const tabs=[...tabButton.parentElement.querySelectorAll('[role="tab"]')],index=tabs.indexOf(tabButton),next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowLeft'?1:-1)+tabs.length)%tabs.length,target=tabs[next],action=target.dataset.aw,value=target.dataset.value;
      target.click();requestAnimationFrame(()=>document.querySelector(`[role="tab"][data-aw="${CSS.escape(action)}"][data-value="${CSS.escape(value)}"]`)?.focus({preventScroll:true}));return;
    }
    if(e.key==='Enter'&&e.target.matches?.('#aw-order-form input:not([type=hidden])')){
      e.preventDefault();const fields=[...document.querySelectorAll('.aw-order-section:not([hidden]) input,.aw-order-section:not([hidden]) select,.aw-order-section:not([hidden]) textarea')].filter(n=>!n.disabled&&n.getClientRects().length),index=fields.indexOf(e.target);
      if(fields[index+1])fields[index+1].focus();else if(state.newStep<3)newStep(state.newStep+1);
    }
  });
  compact.addEventListener('change',()=>{if(typeof ACC==='undefined'||ACC.role==='none'||$('app')?.style.display==='none'||hasDraft()||$('modal')?.style.display==='flex')return;renderNav();render();});
  addEventListener('beforeunload',e=>{if(hasDraft()){e.preventDefault();e.returnValue='';}});
  function back(){if(!mobile()||$('modal').style.display==='flex'||document.querySelector('.dlg'))return false;if(state.saving){toast('انتظر تأكيد العملية.','err');return true;}if(tab==='new'&&$('aw-order-form')&&state.newStep>0){newStep(state.newStep-1);return true;}if(full()&&tab==='stock'&&SV.v==='wh'){go('warehouses');return true;}if(needsGuard()){confirmLeave(()=>go(ACC.role==='full'?'home':visTabs()[0]?.[0]));return true;}return false;}
  function reset(){state.wh.seq++;state.wh.rows=[];state.wh.id='';state.wh.recordQ='';state.wh.product='';state.submission=null;state.stock.q='';state.stock.wh='';state.stock.availability='all';Object.values(state.people).forEach(f=>Object.assign(f,{q:'',status:'all',gov:'',wh:'',limit:25}));catalogue.q='';carrier.q='';profile={type:'',id:'',section:'overview',limit:25};state.dirty=false;state.newStep=0;state.created=null;state.uncertain=false;state.saving=false;arrivals.seen.clear();arrivals.orders.clear();arrivals.highlight.clear();arrivals.changed.clear();arrivals.queue=[];arrivals.owner='';clearTimeout(arrivals.timer);clearTimeout(arrivals.hide);document.getElementById('aw-arrival')?.remove();AdminMotion.reset();}
  function viewState(){return {stock:{...state.stock},wh:{id:tab==='stock'&&SV.v==='wh'?state.wh.id:'',tab:state.wh.tab,q:state.wh.q,recordQ:state.wh.recordQ,product:state.wh.product,kind:state.wh.kind,from:state.wh.from,to:state.wh.to,source:state.wh.source},people:state.people,profit:{...PF},stats:{...finance.stats,period:STP},group:finance.group};}
  function restoreView(v){if(!v||!full())return;for(const [target,data] of [[state.stock,v.stock],[state.wh,v.wh],[state.people.marketers,v.people?.marketers],[state.people.captains,v.people?.captains],[finance.stats,v.stats]])if(data)for(const k of Object.keys(target))if(typeof data[k]==='string')target[k]=data[k].slice(0,200);if(v.profit)for(const k of Object.keys(PF))if(typeof v.profit[k]==='string')PF[k]=v.profit[k].slice(0,200);if(v.stats?.period)STP=v.stats.period;if(['product','order','marketer','captain','governorate','month'].includes(v.group))finance.group=v.group;if(state.wh.id&&D.warehouses.some(w=>w.id===state.wh.id)){SV={v:'wh',wh:state.wh.id};}}
  function afterNavigation(k,{origin,fromMore}={}){
    state.dirty=false;
    if(mobile()||fromMore)AdminMotion.enter($('main').querySelector(':scope > [data-aw-screen]')?.dataset.awScreen||k,origin,fromMore);
  }
  globalThis.AdminWorkspace={full,mobile,dispatch,newOrder,decorateNew,people,person,profit,stats,products,customers,carriers,settings,more,isMoreOpen,syncMoreTrigger,prepare,loadError,stock,warehouse,warehouses,loadWarehouse,refreshWarehouse,announce,realtimeNotification,observeOrders,decorateEvents,needsGuard,confirmLeave,hasDraft,back,reset,afterNavigation,viewState,restoreView,captureAnchor,restoreAnchor,openAnyOrder,saveNewOrder,profitSummary};
})();
