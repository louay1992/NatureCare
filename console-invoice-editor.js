import { escapeHTML as E, number as N, dayKey, longDate, change } from './console-model.js';
import {dropZone} from './console-ui.js';
import { button, badge } from './console-views.js';
import { sheetHead } from './console-forms.js';
import { invoiceStates, invoiceOrigin, invoiceSource } from './console-stock.js';
import { arabicError, arabicFailure, rawText } from './console-errors.js';
import { tellForm, working } from './console-feedback.js';

const bucket = 'inventory-invoices';
const docTypes = new Set(['application/pdf','image/jpeg','image/png','image/webp']);
const count = value => value==null?'—':N(value);

export function editStockInvoice({sheet, show, client, backend, verify, dirty, lock, onSaved, warehouses, captains, owner, warehouse, corrects, product}) {
  const id = crypto.randomUUID();
  // A line that was asked for from a list: its quantity is left to be typed.
  const selected = new Map(product?[[product.id,{...product,qty:''}]]:[]);
  const imported = new Map();
  let searchTimer, searchVersion=0, uploadedFile, saving=false;
  const correcting = Boolean(corrects);
  show(sheetHead(correcting?'تصحيح فاتورة '+corrects.reference:'فاتورة منتجات جديدة',
    correcting?'يلزم إدخال فرق الكمية، وكتابة سبب التصحيح.':'يلزم إدخال بيانات الاستلام والبنود، ثم مراجعة أثرها قبل الاعتماد.')+
    `<form id="inventory-invoice-form"><div class="sheet-body">
      <div class="form-grid">
        <label class="field"><span>المستودع</span><select name="warehouse" required ${correcting?'disabled':''}>
          <option value="">اختيار المستودع</option>${warehouses.map(w=>`<option value="${E(w.id)}"${w.id===warehouse?' selected':''}>${E(w.name)}</option>`).join('')}</select></label>
        <div class="invoice-captain"><span>الكابتن</span><strong data-invoice-captain>—</strong></div>
        <label class="field"><span>مرجع الفاتورة</span><input name="reference" maxlength="60" required placeholder="رقم الفاتورة أو مستند الاستلام"></label>
        <label class="field"><span>مصدر البضاعة</span><input name="source" maxlength="100" value="${correcting?'تصحيح فاتورة':''}" required placeholder="المورد أو مصدر الإدخال"></label>
        <label class="field"><span>تاريخ الاستلام</span><input name="received_on" type="date" value="${dayKey()}" max="${dayKey()}" required></label>
        <div class="field"><span>مرفق اختياري</span>${dropZone({name:'attachment',label:'مرفق اختياري',accept:'application/pdf,image/jpeg,image/png,image/webp',title:'سحب صورة الفاتورة أو ملف PDF',hint:'PDF أو JPG أو PNG أو WebP',compact:true,icon:'file-text'})}</div>
        <label class="field full"><span>${correcting?'سبب التصحيح':'الملاحظة'}</span><textarea name="note" maxlength="500" ${correcting?'required':''}></textarea></label>
      </div>
      <h3>بنود الفاتورة</h3><div class="invoice-lines" data-invoice-lines></div>
      <label class="field"><span>إضافة منتج</span><input type="search" name="productSearch" placeholder="حرفان على الأقل من الاسم أو الرمز" maxlength="120"></label>
      <div data-invoice-products class="invoice-products" aria-live="polite"></div>
      <p class="form-error" data-invoice-error role="alert"></p>
    </div><footer class="sheet-footer">${button('رجوع','close')}<button type="submit" class="button primary">مراجعة الفاتورة</button></footer></form>`);
  const form = sheet.querySelector('#inventory-invoice-form'), error=form.querySelector('[data-invoice-error]');
  const results = form.querySelector('[data-invoice-products]'), lines=form.querySelector('[data-invoice-lines]');
  const sourceFile = form.elements.namedItem('attachment');
  const captainSummary = () => {
    const names = captains.filter(c=>c.active&&c.warehouse_id===form.elements.warehouse.value).map(c=>c.name);
    form.querySelector('[data-invoice-captain]').textContent = names.join('، ')||'—';
  };
  captainSummary();

  function drawLines() {
    lines.innerHTML = selected.size ? [...selected.values()].map(item=>`<div class="invoice-line" data-line="${E(item.id)}">
      <strong>${E(item.name)}</strong><label class="field compact"><span>${correcting?'فرق الكمية':'الكمية'}</span>
      <input type="number" inputmode="numeric" aria-label="كمية ${E(item.name)}" min="${correcting?-2147483647:1}"
        max="2147483647" step="1" value="${E(item.qty)}" required></label>
      <button class="button plain" type="button" data-line-remove="${E(item.id)}">إزالة</button></div>`).join('') :
      '<p class="caption">يمكن البحث عن أول منتج لإضافته.</p>';
  }

  async function loadProducts(search, revision) {
    results.textContent = 'جارٍ البحث…';
    try {
      const rows = await backend.rpc('inventory_invoice_products',{p_search:search});
      if (!form.isConnected||searchVersion!==revision) return;
      imported.clear();
      const available=rows.filter(row=>!selected.has(row.id));
      for (const row of available) imported.set(row.id,row);
      results.innerHTML = available.length ? available.map(row=>`<button class="invoice-product-option" type="button" data-add-product="${E(row.id)}">
        <span>${E(row.name)}</span><small dir="ltr">${E(row.code)}</small><b>إضافة</b></button>`).join('') : '<p class="caption">لا يوجد منتج مطابق ضمن البنود المتاحة.</p>';
    } catch (e) {
      if (form.isConnected&&searchVersion===revision) results.textContent = arabicError(e);
    }
  }
  function searchProducts() {
    const query=form.elements.productSearch.value.trim(),revision=++searchVersion;
    clearTimeout(searchTimer);
    imported.clear();
    results.textContent='';
    if(query.length>=2)searchTimer=setTimeout(()=>{if(form.isConnected)void loadProducts(query,revision);},240);
  }
  drawLines();
  form.addEventListener('input',e=>{
    if(e.target===form.elements.productSearch){
      searchProducts();
      return;
    }
    const row=e.target.closest('[data-line]');
    if(row) selected.get(row.dataset.line).qty=e.target.value;
    dirty(true);
  });
  form.elements.warehouse.addEventListener('change',captainSummary);
  form.addEventListener('click',e=>{
    if(saving)return;
    const add=e.target.closest('[data-add-product]'),remove=e.target.closest('[data-line-remove]');
    if(add&&!add.disabled&&imported.has(add.dataset.addProduct)){
      if(selected.size>=200){error.textContent='يمكن إضافة 200 منتج كحد أقصى للفاتورة الواحدة';return;}
      const row=imported.get(add.dataset.addProduct);
      selected.set(row.id,{...row,qty:'1'});
      form.elements.productSearch.value='';
      searchProducts();
      drawLines();
      lines.lastElementChild.querySelector('input').focus({preventScroll:true});
      dirty(true);
    }
    if(remove){
      selected.delete(remove.dataset.lineRemove);
      drawLines();
      form.elements.productSearch.focus({preventScroll:true});
      searchProducts();
      dirty(true);
    }
  });

  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(saving)return;
    error.textContent='';
    const values=new FormData(form);
    const items=[...selected.values()].map(row=>({product_id:row.id,qty:Number(row.qty)}));
    if(!items.length||items.some(item=>!Number.isSafeInteger(item.qty)||item.qty===0||(!correcting&&item.qty<0))){
      tellForm(error,'يلزم اختيار المنتجات وإدخال كمية صحيحة لكل بند.');return;
    }
    const file=sourceFile.files?.[0];
    if(file&&(!docTypes.has(file.type)||!file.size||file.size>10485760||file.name.length>180)){
      tellForm(error,'يلزم اختيار مرفق PDF أو صورة بحجم لا يتجاوز 10 ميغابايت.');return;
    }
    if(uploadedFile&&file!==uploadedFile){tellForm(error,'يلزم فتح فاتورة جديدة لتغيير المرفق المرفوع.');return;}
    const payload={
      p_id:id,p_warehouse:form.elements.warehouse.value,p_reference:values.get('reference'),
      p_source:values.get('source'),p_received_on:values.get('received_on'),p_note:values.get('note'),
      p_items:items,p_corrects:corrects?.id||null,p_attachment:file?.name||null
    };
    saving=true;
    lock(true);
    const free=working(form.querySelector('[type="submit"]'),'جارٍ التسجيل…');
    try {
      if(!await verify()||!form.isConnected)return;
      if(file&&!uploadedFile){
        const upload=await client.storage.from(bucket).upload(owner+'/'+id+'/document',file,{contentType:file.type,upsert:false});
        if(upload.error&&!/already exists|duplicate/i.test(rawText(upload.error)))throw arabicFailure(upload.error,'تعذّر رفع المستند. يمكن إعادة المحاولة.');
        uploadedFile=file;
      }
      if(!form.isConnected)return;
      await backend.rpc('inventory_submit_invoice',payload);
      if(form.isConnected){dirty(false);await onSaved(id);}
    } catch (e) {
      if(form.isConnected)tellForm(error,arabicError(e,'تعذّر تسجيل الفاتورة.'));
    } finally {saving=false;lock(false);free();}
  });
}

export function invoiceDetails(invoice) {
  const pending=invoice.status==='pending';
  const canCorrect=invoice.status==='approved'&&!invoice.legacy&&!invoice.corrects_id;
  const warning=pending&&invoice.items.some(item=>item.qty_after<item.reserved||item.qty_after>2147483647);
  const invoiceHeading = 'فاتورة '+(invoice.invoice_no?'#'+invoice.invoice_no:invoice.reference);
  const invoiceSubtitle = invoice.invoice_no?invoice.warehouse_name+' · المرجع '+invoice.reference:invoice.warehouse_name;
  return sheetHead(invoiceHeading,invoiceSubtitle)+`<div class="sheet-body">
    <div class="invoice-detail-head" data-invoice-open="${E(invoice.id)}">${badge(...invoiceStates[invoice.status])}
      ${invoiceOrigin(invoice)}<span>${E([invoiceSource(invoice),invoice.submitter_name].filter(Boolean).join(' · '))}</span><b>${longDate(invoice.received_on)}</b></div>
    ${invoice.corrects_reference?`<p>تصحيح الفاتورة ${E(invoice.corrects_reference)}</p>`:''}
    ${invoice.note?`<p class="invoice-memo">${E(invoice.note)}</p>`:''}
    ${invoice.decision_note?`<p class="invoice-memo">سبب الرفض: ${E(invoice.decision_note)}</p>`:''}
    ${invoice.attachment_path?`<button class="button secondary" type="button" data-invoice-download>تنزيل ${E(invoice.attachment_name)}</button>`:''}
    <div class="table-scroll stock-data"><table><thead><tr><th>المنتج</th><th>فرق الكمية</th><th>قبل</th><th>${pending?'بعد الاعتماد':'بعد'}</th>${pending?'<th>المحجوز</th>':''}</tr></thead>
    <tbody>${invoice.items.map(item=>`<tr><td>${E(item.name)}</td><td><b>${change(item.qty)}</b></td>
      <td>${count(item.qty_before)}</td><td>${count(item.qty_after)}</td>${pending?`<td>${count(item.reserved)}</td>`:''}</tr>`).join('')}</tbody></table></div>
    ${pending?`<p class="caption">${warning?'يوجد بند لا يمكن اعتماده بالكميات المعروضة. يلزم مراجعة المحجوز والموجود.':'راجعت الأرقام؟ الاعتماد يضيف الحركة إلى المخزون.'}</p>
    <details class="invoice-reject"><summary>رفض الفاتورة</summary><form data-invoice-reject data-unsaved>
      <label class="field"><span>سبب الرفض</span><textarea name="reason" maxlength="500" required></textarea></label>
      <button type="submit" class="button danger">تأكيد الرفض</button></form></details>`:''}
    <p class="form-error" data-invoice-error role="alert"></p>
  </div><footer class="sheet-footer">${button('إغلاق','close')}
    ${pending?`<button class="button secondary" type="button" data-invoice-refresh>تحديث الأرقام</button>
      <button class="button primary" type="button" data-invoice-approve${warning?' disabled':''}>اعتماد المخزون</button>`:''}
    ${canCorrect?button('إضافة تصحيح','invoice-correct',invoice.id,'primary'):''}</footer>`;
}
export function drawInvoiceDetails({sheet, invoice, client, backend, verify, lock, onDecision, onRefresh}) {
  sheet.innerHTML=invoiceDetails(invoice);
  const error=sheet.querySelector('[data-invoice-error]');
  let deciding=false;
  async function decide(approve,reason='',control=null){
    if(deciding)return;
    deciding=true;
    const free=working(control,approve?'جارٍ الاعتماد…':'جارٍ الرفض…');
    lock(true);
    error.textContent='';
    try {
      if(!await verify()||!error.isConnected)return;
      await backend.rpc('admin_decide_inventory_invoice',{p_id:invoice.id,p_approve:approve,p_reason:reason,
        p_expected:approve?Object.fromEntries(invoice.items.map(item=>[item.product_id,item.qty_before])):null});
      if(error.isConnected)await onDecision(invoice.id,approve);
    } catch(e) {
      if(error.isConnected)error.textContent=arabicError(e,'تعذّر حفظ القرار.');
    } finally {deciding=false;lock(false);free();}
  }
  const reject=sheet.querySelector('[data-invoice-reject]');
  if(reject)reject.onsubmit=e=>{e.preventDefault();void decide(false,new FormData(reject).get('reason'),reject.querySelector('[type=submit]'));};
  const approve=sheet.querySelector('[data-invoice-approve]');
  if(approve)approve.onclick=()=>void decide(true,'',approve);
  const refresh=sheet.querySelector('[data-invoice-refresh]');
  if(refresh)refresh.onclick=()=>{if(!deciding)void onRefresh(invoice.id);};
  const download=sheet.querySelector('[data-invoice-download]');
  if(download)download.onclick=async()=>{
    download.disabled=true;
    try {
      const {data,error:failure}=await client.storage.from(bucket).download(invoice.attachment_path);
      if(failure||!data)throw arabicFailure(failure,'تعذّر تنزيل المستند. يمكن إعادة المحاولة.');
      if(!download.isConnected)return;
      const url=URL.createObjectURL(data),link=document.createElement('a');
      link.href=url;link.download=invoice.attachment_name;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    } catch(e) {if(error.isConnected)error.textContent=arabicError(e);}
    finally {download.disabled=false;}
  };
  sheet.querySelector('button')?.focus({preventScroll:true});
}
