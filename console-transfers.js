import {arabicError} from './console-errors.js';
import {working} from './console-feedback.js';
import {escapeHTML as E, number as N, date, counted} from './console-model.js';
import {badge, button, panelHead, listHead, noRows, clearButton} from './console-views.js';
import {recordBar} from './console-record-bar.js';
import {sheetHead} from './console-forms.js';
import {stockPager,paged} from './console-stock.js';
import {tellForm} from './console-feedback.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneCard,phoneCards} from './console-phone-lists.js';
import {heads,sortField} from './console-sort.js';

export const blankTransfers = () => ({warehouse:'',status:'all',offset:0,page:null,loading:false,error:''});
const states = {
  draft:['مسودة','gray'], ready:['جاهزة للشحن','amber'], in_transit:['في الطريق','blue'],
  partial:['استلام جزئي أو به فرق','amber'], completed:['مكتملة','green'], cancelled:['ملغاة','gray']
};
const actions = {
  create:'إنشاء المسودة',edit:'تعديل المسودة',prepare:'تجهيز وحجز الكميات',reopen:'إعادة فتح المسودة',
  dispatch:'تأكيد الشحن',receive:'تأكيد الاستلام',settle:'حفظ التسوية',cancel:'إلغاء المناقلة'
};
const buckets = {remaining:'في الطريق',damaged:'تالف',missing:'ناقص',excess:'زائد',received:'سليم سبق تسجيله'};
const outcomes = {receive:'إضافة القطع السليمة إلى الوجهة',return:'إرجاع قطع سليمة إلى المصدر',
  write_off:'شطب الكمية من الشحنة',close_excess:'إقفال الزائد خارج هذه المناقلة',
  reverse_receipt:'تصحيح الاستلام وإعادة الكمية إلى في الطريق'};
const settlementActions = {remaining:['return'],damaged:['receive','return','write_off'],
  missing:['receive','return','write_off'],excess:['close_excess'],received:['reverse_receipt']};
const receiptFields = [['received','سليم'],['damaged','تالف'],['missing','ناقص'],['excess','زائد']];
export const transferStatus = key => states[key]?.[0] || key;
const status = key => badge(...(states[key] || ['—','gray']));
const option = (value,label,selected) => `<option value="${E(value)}"${value===selected?' selected':''}>${E(label)}</option>`;
const picker = (label,key,options) => `<label class="field compact"><span>${label}</span><select aria-label="${E(label)}" data-transfer-field="${key}">${options}</select></label>`;
const quantity = (label,name,value,min,max=2147483647,required=true) => `<label class="field compact"><span>${E(label)}</span>
  <input type="number" name="${name}" value="${E(value)}" min="${min}" max="${max}" step="1" inputmode="numeric" ${required?'required':''}></label>`;
const note = (label,required=false,value='') => `<label class="field wide"><span>${label}</span><textarea name="note" rows="2" maxlength="500" ${required?'required':''}>${E(value)}</textarea></label>`;

export function transferWorkspace(s,inside=false) {
  const t = s.transfers;
  const warehouse = inside ? s.stock.warehouse : t.warehouse;
  const phone = onPhone(), th = heads(s,'transfers');
  const body = t.error ? `<div class="inventory-status" role="alert"><p>${E(t.error)}</p>${button('إعادة المحاولة','transfer-retry')}</div>` :
    !t.page ? '<p class="padded" role="status">جارٍ تحميل المناقلات…</p>' : !t.page.rows.length ?
      noRows({filtered:!!(!inside&&t.warehouse||t.status&&t.status!=='all'),clear:clearButton('list-clear','transfers'),title:'لا مناقلات بعد',
        text:'المناقلة تنقل كمية من مستودع إلى آخر، وتظهر هنا حتى استلامها.',icon:'truck'}) : phone ? `${paged(t,phoneCards(t.page.rows.map(r=>phoneCard({action:'transfer-view',value:r.id,attrs:`data-transfer-row="${E(r.id)}"`,title:`${r.source_name} ← ${r.destination_name}`,tag:status(r.status),
          lines:[{html:`مناقلة ${N(r.transfer_no)}${r.shipping_reference?` · <bdi>${E(r.shipping_reference)}</bdi>`:''} · ${E(r.captain_name||'بلا كابتن')}`},
            `في الطريق ${N(r.remaining)}${Number(r.differences)?' · فروقات مفتوحة '+N(r.differences):' · بلا فروقات'}`]})),'مناقلات المستودعات'))}
        ${stockPager(t.page,'transfer-page',t,{noun:'مناقلة'})}` : `${paged(t,`<div class="table-scroll stock-data"><table>
        <thead><tr>${th('number','المناقلة')}${th('source','المصدر والوجهة')}${th('captain','الكابتن المسند')}${th('status','الحالة')}${th('remaining','في الطريق')}${th('differences','الفروقات المفتوحة')}<th>أرسَل / استلم</th></tr></thead>
        <tbody>${t.page.rows.map(r=>`<tr data-transfer-row="${E(r.id)}"><td>${button('مناقلة '+N(r.transfer_no),'transfer-view',r.id,'text')}
          <small class="inventory-code"><bdi>${E(r.shipping_reference||'')}</bdi></small></td>
          <td><strong>${E(r.source_name)}</strong><small class="inventory-note">إلى ${E(r.destination_name)}</small></td>
          <td>${E(r.captain_name)}</td><td>${status(r.status)}</td><td>${N(r.remaining)}</td><td>${N(r.differences)}</td>
          <td>${E(r.dispatched_by||'—')}<small class="inventory-note">${E(r.last_received_by||'—')}</small></td></tr>`).join('')}</tbody></table></div>`)}
        ${stockPager(t.page,'transfer-page',t,{noun:'مناقلة'})}`;
  const add = button('مناقلة جديدة','transfer-new',warehouse,phone?'primary icon-button':'primary','plus');
  const choices = `${inside?'':picker('المستودع','warehouse',option('','كل المستودعات',t.warehouse)+
      s.data.warehouses.map(w=>option(w.id,w.name,t.warehouse)).join(''))}
      ${picker('الحالة','status',option('all','كل الحالات',t.status)+Object.entries(states).map(([key,[label]])=>option(key,label,t.status)).join(''))}${phone?sortField(s,'transfers'):''}`;
  if (phone) return `<section class="panel">${listHead('مناقلات المستودعات')}${phoneTools(
      phoneFilters('transfer-filters',choices,{active:[!inside&&t.warehouse,t.status&&t.status!=='all'].filter(Boolean).length,clear:clearFilters('list-clear','transfers'),count:t.page?counted(t.page.total,'مناقلة'):''}),add)}
    ${body}</section>`;
  return `<section class="panel">${(inside?panelHead:listHead)('مناقلات المستودعات','',add)}
    <div class="inventory-toolbar">${choices}</div>
    ${body}</section>`;
}

function linesTable(transfer,operations=false) {
  return `<div class="table-scroll stock-data"><table><thead><tr><th>المنتج</th><th>مطلوب</th><th>مجهّز</th><th>مشحون</th><th>سليم</th>
    <th>في الطريق</th><th>تالف</th><th>ناقص</th><th>زائد</th><th>معاد</th><th>مشطوب</th>${operations?'<th></th>':''}</tr></thead>
    <tbody>${transfer.items.map(i=>`<tr><td><strong>${E(i.name)}</strong></td>${['requested','prepared','shipped','received','remaining','damaged','missing','excess','returned','written_off'].map(k=>`<td>${N(i[k])}</td>`).join('')}
      ${operations?`<td>${Object.keys(buckets).some(k=>i[k]>0)?`<button type="button" class="button text" data-transfer-operation="settle" data-product="${E(i.product_id)}">تسوية</button>`:''}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
}

function eventDetails(event,items) {
  const p = event.payload;
  const product = id => items.find(i=>i.product_id===id)?.name || '';
  if(event.action==='receive')return p.items.map(i=>`${product(i.product_id)} · ${receiptFields.filter(([key])=>i[key]>0)
    .map(([key,label])=>`${label} ${N(i[key])}`).join('، ')}`).join(' / ');
  if(event.action==='settle')return `${product(p.product_id)} · ${buckets[p.bucket]} ${N(p.qty)} · ${outcomes[p.outcome]}`;
  if(event.action==='dispatch')return p.reference;
  return '';
}

function dispatchSummary(t) {
  return `<dl class="transfer-facts"><div><dt>المصدر</dt><dd>${E(t.source_name)}</dd></div><div><dt>الوجهة</dt><dd>${E(t.destination_name)}</dd></div>
    <div><dt>الكابتن المسند</dt><dd>${E(t.captain_name)}</dd></div>${t.shipping_reference?
    `<div><dt>مرجع الشحن</dt><dd><bdi>${E(t.shipping_reference)}</bdi></dd></div><div><dt>المرسل</dt><dd>${E(t.dispatched_by)}</dd></div>
    <div><dt>وقت الشحن</dt><dd>${E(date(t.dispatched_at))}</dd></div>`:''}</dl>`;
}

function printDispatch(t) {
  // The delivery slip contains only the quantities that physically left the source.
  const frame = document.createElement('iframe');
  frame.title = 'مستند شحن المناقلة';
  frame.className = 'transfer-print-frame';
  frame.addEventListener('load',()=>{
    const page=frame.contentWindow;
    page.addEventListener('afterprint',()=>frame.remove(),{once:true});
    page.focus();
    page.print();
  },{once:true});
  frame.srcdoc=`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>مستند شحن NatureCare</title>
    <style>body{font:16px sans-serif;padding:24px}th,td{padding:8px;border-bottom:1px solid #aaa;text-align:right}table{width:100%;border-collapse:collapse}dd{margin:0 0 10px}</style>
    </head><body><h1>مستند شحن NatureCare · ${N(t.transfer_no)}</h1>${dispatchSummary(t)}
    <table><thead><tr><th>المنتج</th><th>الكمية المشحونة</th></tr></thead><tbody>${t.items.filter(i=>i.shipped>0)
      .map(i=>`<tr><td>${E(i.name)}</td><td>${N(i.shipped)}</td></tr>`).join('')}</tbody></table></body></html>`;
  document.body.append(frame);
}

// prefill (a new draft only): {source_id, note, threshold, items:[{product_id,name,qty,available,source_available}]},
// e.g. the low products of a captain warehouse. Every line stays editable and nothing is saved until "حفظ المسودة".
const transferHeading = transfer => transfer ? 'مناقلة '+N(transfer.transfer_no) : 'مناقلة جديدة';
/** The open transfer as its sheet shows it. */
export function transferDetails(transfer) {
  const open = ['in_transit','partial'].includes(transfer.status);
  const operation = (key,style=key==='cancel'?'danger':'secondary') => `<button type="button" class="button ${style}" data-transfer-operation="${key}"><span>${actions[key]}</span></button>`;
  // The step it waits for, and what else its state allows.
  const [step,...more] = transfer.status==='draft' ? ['prepare','edit','cancel'] : transfer.status==='ready' ?
    ['dispatch','reopen','cancel'] : open ? ['receive'] : [];
  const bar = recordBar({next:step?operation(step,'primary'):'',
    others:[transfer.shipping_reference?'<button type="button" class="button secondary" data-print-transfer><span>طباعة مستند الشحن</span></button>':'',...more.map(key=>operation(key))]});
  const events = transfer.events.map(event=>{
    const summary=eventDetails(event,transfer.items);
    return `<li><strong>${E(actions[event.action]||event.action)}</strong><small>${E(event.actor)} · ${E(date(event.date))}</small>
      ${summary?`<p>${E(summary)}</p>`:''}${event.payload.note?`<p>${E(event.payload.note)}</p>`:''}</li>`;
  }).join('');
  return sheetHead(transferHeading(transfer))+`<div class="sheet-body"><div class="detail-status">${status(transfer.status)}</div>${dispatchSummary(transfer)}
    ${transfer.note?`<p>${E(transfer.note)}</p>`:''}
    ${linesTable(transfer,Boolean(transfer.shipping_reference))}<h3>سجل المناقلة</h3><ul class="transfer-events">${events}</ul>${bar.block}</div>${bar.footer}`;
}
/** Answers with what the open transfer needs while it changes by itself: follow(next), the copy its buttons act on. */
export function drawTransfer({sheet,show,rpc,data,lock,dirty,verify,onSaved,openDetails,onForm=()=>{},leave=async()=>true,isCurrent},transfer=null,warehouse='',prefill=null) {
  const id = transfer?.id || crypto.randomUUID();
  let lastPayload, lastRequest;

  function details() {
    dirty(false);
    show(transferDetails(transfer));
    // On the sheet itself, so a button that came with a later copy, and the ones of the bar, answer too.
    const drawn=sheet.querySelector('.sheet-body');
    sheet.onclick=event=>{
      if(!drawn.isConnected||!isCurrent())return;
      const control=event.target.closest('[data-transfer-operation]');
      if(control)operation(control.dataset.transferOperation,control.dataset.product);
      else if(event.target.closest('[data-print-transfer]'))printDispatch(transfer);
    };
  }

  function operation(action,productId) {
    const isDraft = ['create','edit'].includes(action), revision = transfer?.revision || 0, heading = transferHeading(transfer);
    const line = transfer?.items.find(i=>i.product_id===productId);
    const formParts = {
      prepare:()=>`<p>احجز الكمية التي جرى تجهيزها فعليًا من المستودع المصدر.</p>${transfer.items.map(i=>`<div class="invoice-line">
        <strong>${E(i.name)} · المطلوب ${N(i.requested)}</strong>${quantity('جاهز للشحن',i.product_id,i.requested,0,i.requested)}</div>`).join('')}`,
      dispatch:()=>`<p>يُخصم المجهز من مخزون ${E(transfer.source_name)} ويصبح في الطريق إلى ${E(transfer.destination_name)}.</p>
        <label class="field"><span>مرجع مستند الشحن</span><input name="reference" required maxlength="60"></label>`,
      receive:()=>`<p>يلزم إدخال ما عدَدته لهذه الدفعة. يبقى باقي المشحون في الطريق.</p>${transfer.items.filter(i=>i.shipped>0).map(i=>`
        <fieldset class="transfer-count"><legend>${E(i.name)} · في الطريق ${N(i.remaining)}</legend>
        ${receiptFields.map(([key,label])=>quantity(label,`${key}:${i.product_id}`,'',0,key==='excess'?2147483647:i.remaining,false)).join('')}
        </fieldset>`).join('')}${note('سبب الفرق أو ملاحظة الاستلام')}`,
      settle:()=>`<h3>${E(line.name)}</h3><div class="form-grid"><label class="field"><span>الفرق المسجّل</span><select name="bucket" aria-label="الفرق المسجّل">
        ${Object.entries(buckets).filter(([key])=>line[key]>0).map(([key,label])=>option(key,`${label} · ${N(line[key])}`)).join('')}</select></label>
        <label class="field"><span>الإجراء</span><select name="outcome" aria-label="الإجراء" required></select></label>
        ${quantity('الكمية','qty',1,1)}${note('سبب التسوية',true)}</div>`,
      reopen:()=>'<p>يُفك حجز الكميات وتعود المناقلة إلى المسودة لتعديلها.</p>',
      cancel:()=>'<p>تُلغى المناقلة ويُفك حجز أي كمية مجهّزة.</p>'+note('سبب الإلغاء',true)
    };
    if(action==='settle'&&!line)return;
    show(sheetHead(actions[action],transfer?heading:'')+`<form data-transfer-form><div class="sheet-body">
      ${isDraft?draftFields(data,transfer,warehouse,action==='create'?prefill:null):formParts[action]()}
      <p class="form-error" data-transfer-error role="alert"></p></div><footer class="sheet-footer">
      ${transfer?'<button type="button" class="button secondary" data-transfer-back>رجوع للتفاصيل</button>':button('رجوع','close','','secondary')}
      <button type="submit" class="button ${action==='cancel'?'danger':'primary'}">${isDraft?'حفظ المسودة':actions[action]}</button></footer></form>`);
    const form = sheet.querySelector('[data-transfer-form]');
    const error = form.querySelector('[data-transfer-error]');
    const submit = form.querySelector('[type=submit]');
    const readDraft = isDraft ? wireDraft(form,transfer,rpc,dirty,action==='create'?prefill:null) : null;
    if(action==='settle')setupSettlement(form,line);
    form.querySelector('[data-transfer-back]')?.addEventListener('click',async()=>{if(await leave())openDetails(id);});
    if(transfer)onForm(id);
    form.addEventListener('input',()=>dirty(true));
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      error.textContent='';
      let payload;
      try{payload=readDraft?readDraft():readOperation(form,action,transfer,line);}catch(e){tellForm(error,arabicError(e));return;}
      const key=JSON.stringify({action,payload});
      if(key!==lastPayload){lastPayload=key;lastRequest=crypto.randomUUID();}
      const free=working(form.querySelector('[type=submit]'),action==='cancel'?'جارٍ الإلغاء…':'جارٍ الحفظ…'),inputs=[...form.elements].filter(control=>!control.disabled);
      inputs.forEach(control=>{control.disabled=true;});
      lock(true);
      try{
        if(!await verify()||!isCurrent()||!form.isConnected)return;
        await rpc('stock_transfer_action',{p_id:id,p_request:lastRequest,p_revision:revision,p_action:action,p_payload:payload});
        if(!isCurrent()||!form.isConnected)return;
        dirty(false);
        await onSaved(id);
      }catch(e){if(isCurrent()&&form.isConnected)tellForm(error,arabicError(e,'تعذّر حفظ المناقلة.'));}
      finally{free();lock(false);if(form.isConnected)inputs.forEach(control=>{control.disabled=false;});}
    });
  }

  if(transfer)details();else operation('create');
  return {follow:next=>{transfer=next;}};
}

function draftFields(data,t,warehouse,prefill=null) {
  const sources=data.warehouses.filter(w=>w.is_main);
  const destinations=data.captains.filter(c=>c.active&&data.warehouses.some(w=>w.id===c.warehouse_id&&!w.is_main));
  const suggested=destinations.filter(c=>c.warehouse_id===warehouse);
  const chosen=t?.captain_id||(suggested.length===1?suggested[0].id:'');
  const intro=prefill?.orderNumber?`<div class="draft-intro" role="note"><b>مناقلة مقترحة لنقص الطلب <bdi dir="ltr">#${E(prefill.orderNumber)}</bdi></b>
    <p>يلزم مراجعة المنتجات والكميات قبل حفظ المسودة. تُفحص الكمية المتاحة عند تجهيز المناقلة.</p></div>`:prefill?`<div class="draft-intro" role="note"><b>مسودة مقترحة من المخزون المنخفض · ${counted(prefill.items.length,'منتج')}</b>
    <p>الكمية المقترحة لكل منتج ترفع المتاح في مستودع الوجهة فوق حد المنخفض (${counted(prefill.threshold,'قطعة')}). يلزم تعديل الكميات أو إزالة ما لن يُشحن، ثم حفظ المسودة؛ لا يُحجز شيء قبل التجهيز.</p>
    ${prefill.total>prefill.items.length?`<p>أُدرج أكثر ${counted(prefill.items.length,'منتج','',{after:true})} نقصًا من ${N(prefill.total)}؛ المناقلة تتسع لـ150 منتجًا.</p>`:''}</div>`:'';
  return `${intro}<div class="form-grid"><label class="field"><span>المستودع المصدر</span><select name="source_id" required>
    ${option('','اختيار المستودع الرئيسي')}${sources.map(w=>option(w.id,w.name,t?.source_id||prefill?.source_id||sources[0]?.id)).join('')}</select></label>
    <label class="field"><span>الكابتن ومستودع الوجهة</span><select name="captain_id" required>${option('','اختيار الكابتن')}
    ${destinations.map(c=>option(c.id,`${c.name} · ${data.warehouses.find(w=>w.id===c.warehouse_id).name}`,chosen)).join('')}</select></label>
    ${note('ملاحظة (اختيارية)',false,t?.note??prefill?.note)}</div><h3>المنتجات المطلوبة</h3><div data-transfer-lines></div>
    <label class="field"><span>البحث عن منتج</span><input name="product_search" type="search" placeholder="حرفان من الاسم أو الرمز" maxlength="120"></label>
    <div data-transfer-products class="invoice-products" aria-live="polite"></div>`;
}

/** The search that adds a product to a transfer, from what the main warehouse has. add(row) → false when it cannot be added now. */
export function productSearch({input,products,source,rpc,alive,taken,add}) {
  let searchRevision=0, timer;
  function search() {
    const q=input.value.trim(),warehouse=source(),revision=++searchRevision;
    clearTimeout(timer);
    products.textContent='';
    if(!warehouse||q.length<2)return;
    timer=setTimeout(async()=>{
      if(!alive())return;
      products.textContent='جارٍ البحث…';
      try{
        const result=await rpc('admin_inventory_page',{p_warehouse:warehouse,p_search:q,p_limit:8});
        if(!alive()||searchRevision!==revision)return;
        const found=result.rows.filter(i=>!i.archived&&!taken(i.product_id));
        products.innerHTML=found.map(i=>`<button type="button" class="invoice-product-option" data-transfer-add="${E(i.product_id)}">
          <span>${E(i.name)}</span><small>المتاح ${N(i.available)}</small><b>إضافة</b></button>`).join('')||'<p>لا توجد منتجات أخرى تطابق البحث.</p>';
        products.querySelectorAll('[data-transfer-add]').forEach(control=>control.addEventListener('click',()=>{
          if(add(found.find(i=>i.product_id===control.dataset.transferAdd))===false)return;
          input.value='';search();
        }));
      }catch(e){if(alive()&&searchRevision===revision)products.textContent=arabicError(e);}
    },240);
  }
  input.addEventListener('input',search);
  return search;
}

function wireDraft(form,transfer,rpc,dirty,prefill=null) {
  const selected = new Map(prefill?prefill.items.map(i=>[i.product_id,{name:i.name,qty:i.qty,available:i.available,source:i.source_available}])
    :(transfer?.items||[]).map(i=>[i.product_id,{name:i.name,qty:i.requested}]));
  const lines=form.querySelector('[data-transfer-lines]'), products=form.querySelector('[data-transfer-products]');
  const input=form.elements.product_search, source=form.elements.source_id;
  function draw() {
    lines.innerHTML=[...selected].map(([id,entry])=>`<div class="invoice-line" data-transfer-line="${E(id)}">
      <strong>${E(entry.name)}${entry.available==null?'':`<small class="line-stock">في الوجهة ${N(entry.available)} · في المصدر ${N(entry.source)}${entry.source<Number(entry.qty)?` · <span class="short">المصدر لا يكفي الكمية المقترحة</span>`:''}</small>`}</strong>${quantity('كمية '+entry.name,id,entry.qty,1)}
      <button type="button" class="button plain" data-transfer-remove="${E(id)}">إزالة</button></div>`).join('');
  }
  const search=productSearch({input,products,source:()=>source.value,rpc,alive:()=>form.isConnected,taken:id=>selected.has(id),
    add(item) {
      if(form.querySelector('[type=submit]').disabled)return false;
      if(selected.size>=150){form.querySelector('[data-transfer-error]').textContent='يمكن إضافة 150 منتجًا في المناقلة.';return false;}
      selected.set(item.product_id,{name:item.name,qty:1});
      dirty(true);draw();lines.lastElementChild.querySelector('input').focus();
    }});
  source.addEventListener('change',search);
  lines.addEventListener('input',event=>{
    const id=event.target.closest('[data-transfer-line]')?.dataset.transferLine;
    if(id)selected.get(id).qty=event.target.value;
  });
  lines.addEventListener('click',event=>{
    const control=event.target.closest('[data-transfer-remove]');
    if(!control)return;
    selected.delete(control.dataset.transferRemove);
    dirty(true);draw();input.focus();search();
  });
  draw();
  if(prefill)dirty(true);
  return ()=>{
    if(!selected.size)throw Error('يلزم إضافة منتج واحد على الأقل.');
    return {source_id:source.value,captain_id:form.elements.captain_id.value,note:form.elements.note.value.trim(),
      items:[...selected].map(([product_id,i])=>({product_id,qty:Number(i.qty)}))};
  };
}

function setupSettlement(form,item) {
  const {bucket,outcome,qty}=form.elements;
  function change() {
    const choices=settlementActions[bucket.value];
    outcome.innerHTML=choices.map(key=>option(key,outcomes[key])).join('');
    qty.max=item[bucket.value];
    qty.value=Math.min(Number(qty.value)||1,Number(qty.max));
  }
  bucket.addEventListener('change',change);
  change();
}

function readOperation(form,action,transfer,line) {
  const values=new FormData(form);
  const detailsNote=String(values.get('note')||'').trim();
  if(action==='prepare')return {items:transfer.items.map(i=>({product_id:i.product_id,qty:Number(values.get(i.product_id))}))};
  if(action==='dispatch')return {reference:String(values.get('reference')).trim()};
  if(action==='settle')return {note:detailsNote,product_id:line.product_id,bucket:values.get('bucket'),outcome:values.get('outcome'),qty:Number(values.get('qty'))};
  if(action==='receive'){
    const items=transfer.items.filter(i=>i.shipped>0).map(i=>({product_id:i.product_id,...Object.fromEntries(receiptFields
      .map(([key])=>[key,Number(values.get(`${key}:${i.product_id}`))]))}))
      .filter(i=>receiptFields.some(([key])=>i[key]>0));
    if(!items.length)throw Error('يلزم إدخال كمية واحدة على الأقل.');
    return {note:detailsNote,items};
  }
  return detailsNote ? {note:detailsNote} : {};
}
