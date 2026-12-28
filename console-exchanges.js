import {number as N} from './console-model.js';
import {icon} from './console-views.js';
import * as view from './console-exchange-views.js';
import {createLeaveGuard,missingFunction,working} from './console-feedback.js';

const bucket='exchange-evidence',PAGE=100;
const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const blankFilters=()=>({search:'',mode:'',transport:'',reason:'',status:''});
const message=e=>e?.message||'تعذّر الاتصال. يمكن إعادة المحاولة.';
const uuid=()=>crypto.randomUUID();
const text=(fd,name)=>String(fd.get(name)||'').trim();
const num=(fd,name)=>text(fd,name)===''?null:Number(text(fd,name));
const formNote=fd=>{
 const note=text(fd,'note');
 if(!note)throw Error('يلزم كتابة الملاحظة المطلوبة.');
 return {note,internal:text(fd,'internal')||null};
};
function selection(f,x,offer) {
 const fd=new FormData(f), qty=offer?x.qty:num(fd,'qty');
 const reason=offer?x.reason:text(fd,'reason'), solution=text(fd,'solution');
 if(!view.reasonOptions(x.shipping).some(([v])=>v===reason))throw Error('يلزم اختيار السبب المطابق لطريقة التنفيذ.');
 const p={order_id:x.order_id,item_id:x.item_id,parent_id:x.parent_id||null,qty,reason,solution};
 if(offer)p.id=x.id;
 if(reason==='wrong'){
  p.actual_id=text(fd,'actual_id')||null;
  if(p.actual_id===x.product_id)throw Error('يلزم اختيار الصنف المختلف الذي استلمه الزبون.');
  if(offer&&!p.actual_id)throw Error('يلزم تحديد المنتج الذي وصل فعليًا قبل اعتماد الحل.');
  p.verified=fd.has('verified');
 }
 if(solution==='other'){
  p.replacement_id=text(fd,'replacement_id');
  if(!p.replacement_id)throw Error('يلزم اختيار منتج من نتائج البحث.');
  if(reason==='entry')p.agreed=num(fd,'agreed');
  else if(num(fd,'profit')!=null)p.profit=num(fd,'profit');
 }
 if(offer){
  p.fee=num(fd,'fee')||0;
  p.marketer_fee=num(fd,'marketer_fee')||0;
  if(p.marketer_fee>p.fee)throw Error('حصة المسوّقة تتجاوز الأجرة.');
 }else if(reason==='defect')p.lot=text(fd,'lot')||null;
 return {...p,...formNote(fd)};
}
function operation(fd,a,x){
 const p=formNote(fd);
 if(['inspect','assign','retry'].includes(a)){
  if(x.shipping){
   p.warehouse_id=text(fd,'warehouse_id');
   p.tracking=text(fd,'tracking');
   p.carrier_name=text(fd,'carrier_name');
   if(!p.carrier_name||!p.tracking)throw Error('يلزم إدخال شركة الشحن ورقم التتبع.');
  }else p.captain_id=text(fd,'captain_id');
  p.funded=fd.has('funded');
  if(a==='inspect'&&x.reason==='wrong'){
   p.actual_id=text(fd,'actual_id');
   p.verified=fd.has('verified');
   if(!p.actual_id||p.actual_id===x.product_id)throw Error('يلزم تحديد المنتج المختلف الذي وصل فعليًا.');
  }
 }
 if(a==='close')p.disposition=text(fd,'disposition');
 if(a==='complete'){
  const cash=x.leg==='giveback'?0:Number(x.customer_delta);
  if(cash!==0&&num(fd,'amount')!==Math.abs(cash))throw Error('المبلغ لا يطابق التسوية المعتمدة.');
  p.amount=cash;
  p.delivered=fd.has('delivered');
 }
 return p;
}
function updateFields(form,x){
 const reason=form.elements.reason?.value??x.reason;
 const el=form.elements.solution;
 if(el){
  for(const option of el.options){
   option.disabled=reason==='entry'&&option.value==='same';
  }
  if(el.selectedOptions[0]?.disabled)el.value='other';
 }
 const other=el?.value==='other';
 const show={wrong:reason==='wrong',defect:reason==='defect',photo:view.requiresPhoto(reason),preference:reason==='preference',
  other,agreed:other&&reason==='entry',profit:other&&reason!=='entry'};
 for(const part of form.querySelectorAll('[data-when]')){
  part.hidden=!show[part.dataset.when];
  for(const control of part.querySelectorAll('input,select,button'))control.disabled=part.hidden;
 }
}
function fileList(f){
 const files=[...(f.elements.photos?.files||[])];
 if(files.length>5)throw Error('يسمح بخمس صور كحد أقصى.');
 for(const file of files)if(!extensions[file.type]||!file.size||file.size>6*1024*1024)
  throw Error('يلزم اختيار صورة JPEG أو PNG أو WebP لا يتجاوز حجمها 6 ميغابايت.');
 return files;
}

// One dialog owns its form, pending mutation and storage URLs. Nothing persists across staff sessions.
// `open`: the case it opens on; `mode`: what the list of all cases starts from.
export function exchangeDesk({backend,order,open='',mode:startMode='',actor,active,writable,leaveGuard=createLeaveGuard(),kept=()=>({}),drawn=()=>{}}) {
 return new Promise(resolve=>{
  const d=document.createElement('dialog');
  d.id='exchange-desk';
  d.dir='rtl';
  d.setAttribute('aria-labelledby','ex-title');
  d.innerHTML='<div class="ex-frame"><header class="ex-header"><span class="ex-medallion">'+icon('arrows-clockwise')+'</span><div><small>خدمة ما بعد البيع</small><h2 id="ex-title" tabindex="-1"></h2></div><div class="ex-actions" data-nav></div>'+view.btn('إغلاق','exit','','x','text')+'</header>'+
   '<div class="ex-alert" role="alert" hidden tabindex="-1"></div><div class="ex-progress" role="status" aria-live="polite"></div><div class="ex-main"></div></div>';
  document.body.appendChild(d);
  const $=sel=>d.querySelector(sel);
  const main=$('.ex-main'),heading=$('#ex-title'),alert=$('.ex-alert'),progress=$('.ex-progress');
  let rows=[],options={captains:[],warehouses:[]},ctx,caseFile,sourceOrder=order||null;
  let mode='list',filters=keptOf(order),more=false,changed=false,invoice,locked=false,dirty=false;
  let form,preview,command,request,pending,proofRead=0,offset=0,notice='';
  // `queue`: the answer of admin_exchange_queue, which narrows every case on the server: {total, counts}. Null for the cases of one
  // order, and on a server without it (`served`), where the desk narrows the hundred it has loaded, as before.
  let served=true,queue=null,listRead=0,typing=0,stale=false,listTop=0,origin=null;
  const urls=new Set();
  // The cases of one order are looked at without the filters of the whole list.
  function keptOf(id){return {...blankFilters(),...!id&&(startMode?{mode:startMode}:kept())};}
  // The filters of its list, for the keeper of every list's filters (console-filters.js).
  const listFilters={name:()=>mode==='list'&&!sourceOrder?'list':'',get:()=>filters,put:next=>Object.assign(filters,next),show:()=>queue?(resetList(),narrow()):resetList()};
  const valid=()=>active()&&d.open;
  // The form goes out of the page while its summary is read, so what is typed is kept as a flag, not as a marked form.
  const unguard=leaveGuard.add('exchange',{scope:'exchange',dirty:()=>dirty,discard(){dirty=false;},
   about:()=>caseFile?.request_no?`طلب التبديل \u2068EX-${caseFile.request_no}\u2069`:caseFile?.product_name&&`طلب تبديل «${caseFile.product_name}»`});
  const rpc=(p_action,p_data={})=>backend.rpc('exchange_api',{p_action,p_data:{...p_data,role:'admin'}});
  const revoke=()=>{for(const url of urls)URL.revokeObjectURL(url);urls.clear();};
  const blobUrl=file=>{const url=URL.createObjectURL(file);urls.add(url);return url;};
  const clear=()=>{alert.hidden=true;alert.textContent='';};
  const fail=err=>{
   if(!valid())return;
   alert.textContent=message(err);alert.hidden=false;alert.focus();
  };
  async function run(task,label='جارٍ التحميل…',control=null){
   if(locked||!valid())return;
   const free=working(control,label);
   clear();locked=true;notice='';main.inert=true;d.setAttribute('aria-busy','true');progress.textContent=label;
   try{await task();}
   catch(e){fail(e);}
   finally{
    free();locked=false;main.inert=false;d.removeAttribute('aria-busy');progress.textContent=notice;
    if(valid()&&alert.hidden)heading.focus({preventScroll:true});
   }
  }
  function render(next,title,html,nav=''){
   if(mode==='list'&&next!=='list')listTop=main.scrollTop;
   ++proofRead;mode=next;clear();heading.textContent=title;
   $('[data-nav]').innerHTML=nav;
   main.innerHTML='<div class="ex-page">'+html+'</div>';main.scrollTop=0;
   // The bar of a case (console-record-bar.js) stands under what scrolls.
   $('.ex-frame>.sheet-footer')?.remove();const bar=main.querySelector('.sheet-footer');if(bar)main.after(bar);
   if(!locked)heading.focus({preventScroll:true});
  }
  const backButton=()=>view.btn('رجوع','back','','arrow-right','text');
  function resetForm(){
   form=null;preview=null;command=null;request=null;pending=null;dirty=false;
   revoke();
  }
  function resetList(){
   resetForm();caseFile=null;
   render('list','طلبات التبديل',(ctx?view.context(ctx,writable()):'')+
    view.filters(rows,filters,queue)+'<div class="ex-results"></div>',(sourceOrder?view.btn('كل الحالات','all','','stack'):
     writable()?view.btn('شكوى جديدة','new','','plus','primary'):'')+view.btn('تحديث','reload','','arrows-clockwise','text'));
   displayResults();
  }
  const press=()=>{for(const el of d.querySelectorAll('[data-ex="mode"]'))el.setAttribute('aria-pressed',String(el.dataset.id===filters.mode));};
  // The counts of the four buttons are of every case, so they change only when the cases do.
  function displayResults(){
   press();
   $('.ex-results').innerHTML=view.results(rows,filters,more,queue);
   const sheet=$('.pl-sheet');if(sheet)view.filterCount(sheet,rows,filters,queue);
   drawn(listFilters);
  }
  async function cases(from,f=filters){
   if(served)try{
    const answer=await backend.rpc('admin_exchange_queue',{p_mode:f.mode||'all',p_search:f.search.trim(),p_offset:from,p_limit:PAGE,p_status:f.status||null,p_transport:f.transport||null,p_reason:f.reason||null});
    if(!Array.isArray(answer?.rows)||!answer.counts)throw Error('تعذّرت قراءة طلبات التبديل.');
    return answer;
   }catch(e){if(!missingFunction(e))throw e;served=false;}
   return rpc('list',{offset:from});
  }
  // Another filter, or another word of the search: the list is read again under its fields, which stay as they are.
  function narrow(wait=0){
   clearTimeout(typing);const read=++listRead;
   typing=setTimeout(async()=>{
    const box=$('.ex-results');if(!valid()||mode!=='list'||!box)return;
    box.setAttribute('aria-busy','true');
    try{
     const answer=await cases(0);
     if(read!==listRead||!valid()||mode!=='list')return;
     take(answer);displayResults();
     for(const el of d.querySelectorAll('.ex-metrics [data-ex=mode]'))el.querySelector('b').textContent=N(queue.counts[el.dataset.id||'all']);
    }catch(e){if(read===listRead&&valid()&&mode==='list')$('.ex-results').innerHTML='<div class="read-error"><p class="form-error" role="alert">'+view.safe(message(e))+'</p>'+view.btn('إعادة المحاولة','reload','','arrows-clockwise')+'</div>';}
    finally{if(read===listRead)$('.ex-results')?.removeAttribute('aria-busy');}
   },wait);
  }
  function take(answer,append=false){
   const batch=Array.isArray(answer)?answer:answer.rows;
   queue=Array.isArray(answer)?null:{total:Number(answer.total)||0,counts:answer.counts};
   rows=append?[...new Map([...rows,...batch].map(x=>[x.id,x])).values()]:batch;
   offset=(append?offset:0)+batch.length;more=queue?batch.length>0&&offset<queue.total:batch.length===PAGE;
  }
  async function load(id=sourceOrder,append=false){
   clearTimeout(typing);const read=++listRead,narrowed=id===sourceOrder?filters:keptOf(id);
   const [list,opt]=await Promise.all([
    id?rpc('context',{order_id:id}):cases(append?offset:0,narrowed),
    !append?rpc('options'):options,
   ]);
   if(!valid()||read!==listRead)return;
   if(id?!Array.isArray(list.cases):!Array.isArray(list)&&!Array.isArray(list?.rows))throw Error('تعذّرت قراءة طلبات التبديل.');
   filters=narrowed;sourceOrder=id;
   options=opt||options;ctx=id?list:null;stale=false;
   take(id?list.cases:list,append);if(id)more=false;
   if(append){const top=main.scrollTop;resetList();main.scrollTop=top;}
   else resetList();
  }
  function detail(x){
   resetForm();caseFile=x;
   render('detail','طلب تبديل EX-'+x.request_no,view.details(x,writable(),options),backButton());
  }
  function start(a,x){
   if(!writable())return;
   resetForm();command=a;caseFile=x;
   render('action',view.actions[a],view.decision(a,x,options),backButton());
   form=$('form.ex-form');
   updateFields(form,x);
  }
  // What was typed is dropped only on a yes; the desk may have closed while the question stood.
  const mayLeave=async()=>await leaveGuard.ask('exchange')&&d.open;
  async function back(){
   if(mode==='confirm'){
    preview=null;
    render('action',view.actions[command],'',backButton());
    $('.ex-page').appendChild(form);return;
   }
   if(!await mayLeave())return;
   if(mode==='action'&&command!=='submit')detail(caseFile);
   else if(mode==='action'&&caseFile.parent_id)detail(origin||rows.find(x=>x.id===caseFile.parent_id));
   else{
    const top=listTop;
    // What was saved moved the case to another list, and the counts with it.
    if(stale&&queue)await run(()=>load());else resetList();
    if(mode==='list')main.scrollTop=top;
   }
  }
  async function send(a,p){
   if(!valid()||!writable())return;
   // Retrying a lost response always reuses the immutable request packet and evidence paths.
   if(!pending)pending={a,p:{...p,request_id:request?.id||uuid(),...(a==='submit'?{}:{id:caseFile.id,revision:caseFile.revision})}};
   const x=await rpc(pending.a,pending.p);
   if(!valid())return;
   if(!x?.id||!x.status)throw Error('تعذّر تأكيد النتيجة. يمكن إعادة المحاولة بالطلب نفسه.');
   changed=stale=true;notice='تم الحفظ · EX-'+x.request_no;
   const at=rows.findIndex(row=>row.id===x.id);
   if(at<0)rows.unshift(x);else rows[at]=x;
   detail(x);
   if(ctx){
    // Recheck remaining quantities before making another complaint from this invoice.
    try{const updated=await rpc('context',{order_id:ctx.order_id});if(valid())ctx=updated;}
    catch{ctx=null;notice+=' · يلزم تحديث الفاتورة للتحقق من الكمية المتبقية.';}
   }
  }
  async function confirm(fd){
   if(!preview||!writable())return;
   const {q,p,files}=preview;
   const packet={...p,customer_delta:q.customer_delta,profit_delta:q.profit_delta};
   if(command==='submit'){
    for(const [i,file] of files.entries()){
     if(request.paths[i])continue;
     if(!valid())return;
     const path=actor+'/'+request.id+'/'+uuid()+'.'+extensions[file.type];
     progress.textContent='رفع الصورة '+N(i+1)+' من '+N(files.length);
     const {error}=await backend.client.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
     if(error)throw Error('لم يكتمل رفع الصورة. يمكن إعادة المحاولة أو الرجوع لاختيار صورة منتج لإتمام طلب التبديل.');
     request.paths[i]=path;
    }
    packet.photos=request.paths;
   }else{
    packet.customer_confirmed=fd.has('customer_confirmed');
    packet.marketer_confirmed=fd.has('marketer_confirmed');
    if(packet.marketer_confirmed){
     const record=text(fd,'approval_record');
     if(record.length<3)throw Error('وثّق طريقة وتاريخ موافقة المسوّقة.');
     packet.marketer_evidence=record;
    }
    if(!packet.customer_confirmed)throw Error('يلزم تأكيد موافقة الزبون على التسوية.');
   }
   await send(command,packet);
  }
  async function submit(f){
   const fd=new FormData(f);
   if(f.dataset.command==='find'){
    const search=text(fd,'search');
    if(!search)throw Error('يلزم كتابة رقم الطلب أو اسم الزبون.');
    const found=await backend.orders({search,statuses:['delivered'],source:'marketer_app'},0,50);
    if(valid())$('[data-invoices]').innerHTML=view.orderMatches(found);
    return;
   }
   if(!writable())return;
   if(f.dataset.command==='confirm')return confirm(fd);
   if(command!=='offer'&&command!=='submit')return send(command,operation(fd,command,caseFile));
   const p=selection(f,caseFile,command==='offer');
   const files=command==='submit'&&view.requiresPhoto(p.reason)?fileList(f):[];
   if(command==='submit'&&view.requiresPhoto(p.reason)&&!files.length)throw Error('يلزم إرفاق صورة المنتج لإتمام طلب التبديل.');
   if(files.length){
    const images=f.querySelectorAll('.ex-previews img');
    try{
     if(files.length!==images.length)throw Error();
     for(const image of images)await image.decode();
    }catch{throw Error('تعذّر فتح إحدى الصور. يلزم اختيار صورة منتج صالحة لإتمام الطلب.');}
   }
   if(!valid())return;
   const q=await rpc('preview',p);
   if(!valid())return;
   if(q?.customer_delta==null||q.profit_delta==null)throw Error('تعذّر التحقق من فرق السعر والربح.');
   const x={...caseFile};
   for(const name of ['actual','replacement'])x[name+'_name']=f.querySelector('[data-picker="'+name+'_id"] [data-chosen]').textContent;
   pending=null;preview={p,q,files};request={id:uuid(),paths:[]};
   render('confirm','مراجعة التسوية',view.confirmQuote(x,p,q,command==='offer'),backButton());
   if(files.length)$('[data-command="confirm"] .ex-block').appendChild(f.querySelector('.ex-previews').cloneNode(true));
   $('[data-command="confirm"] [data-ex="clear-photos"]')?.remove();
  }
  async function productSearch(picker,skip=0){
   const key=picker.dataset.picker;
   const q=picker.querySelector('input[type=search]').value.trim(),node=picker.querySelector('.ex-products');
   const seq=picker.seq=(picker.seq||0)+1;
   node.textContent='جارٍ البحث…';
   try{
    const all=key==='actual_id';
    const list=await rpc('products',{order_id:caseFile.order_id,q,offset:skip,all});
    if(!valid()||!picker.isConnected||picker.seq!==seq)return;
    picker.list=list;node.innerHTML=view.products(list,skip,all);
   }catch(e){if(valid()&&picker.seq===seq)node.textContent=message(e);}
  }
  async function photo(i){
   const read=++proofRead,slot=$('[data-proof]'),path=caseFile.photos[i];
   slot.textContent='جارٍ تحميل الصورة…';
   try{
    const result=await backend.client.storage.from(bucket).download(path);
    if(!valid()||read!==proofRead)return;
    if(result.error||!result.data)throw Error('تعذّر تحميل الصورة. يلزم مراجعة صلاحية الوصول أو إعادة المحاولة.');
    revoke();slot.innerHTML=view.btn('إخفاء الصورة','hide','','x','text')+'<img alt="صورة المنتج المرفقة '+N(i+1)+'">';
    const image=slot.querySelector('img');
    image.src=blobUrl(result.data);
    try{await image.decode();}catch{throw Error('تعذّر فتح الصورة المرفقة. يلزم طلب صورة جديدة من المسوّقة.');}
   }catch(e){if(valid()&&read===proofRead)slot.textContent=message(e);}
  }
  async function exit(){
   if(!locked&&await mayLeave())d.close();
  }
  d.addEventListener('click',e=>{
   const b=e.target.closest('[data-ex]');
   if(!b||locked)return;
   const op=b.dataset.ex,id=b.dataset.id;
   if(op==='exit')void exit();
   if(op==='back')void back();
   if(op==='all')void run(()=>load(null));
   if(op==='reload')void run(()=>load());
   if(op==='more')void run(()=>load(null,true));
   if(op==='new')render('search','شكوى جديدة','<form class="ex-actions" data-command="find">'+
    view.field('الطلب المسلّم','search','','type="search" required placeholder="رقم أو اسم أو موبايل" maxlength="80"')+
    '<button type="submit" class="button primary">بحث</button></form><div data-invoices></div>',backButton());
   if(op==='context')void run(()=>load(id));
   if(op==='reset'){filters=blankFilters();resetList();if(queue)narrow();}
   if(op==='mode'){filters.mode=id;filters.status='';$('.ex-filters').elements.status.value='';press();if(queue)narrow();else displayResults();}
   if(op==='report')render('report','تقرير التبديلات',view.report(queue?rows:view.filtered(rows,filters),more,options),backButton());
   if(op==='invoice'){invoice=id;d.close();}
   if(op==='view')detail(rows.find(x=>x.id===id));
   if(op==='clear-photos'){
    const input=form.elements.photos;
    input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));
   }
   if(op==='photo')void photo(Number(id));
   if(op==='hide'){++proofRead;revoke();$('[data-proof]').replaceChildren();}
   if(op==='action')start(id,caseFile);
   if(op==='submit'){
    const item=ctx.items.find(i=>i.item_id===id);
    start('submit',{...item,product_name:item.name,order_id:ctx.order_id,shipping:ctx.shipping});
   }
   if(op==='follow'){origin=caseFile;start('submit',{order_id:caseFile.order_id,item_id:caseFile.item_id,parent_id:id,product_id:caseFile.replacement_id||caseFile.product_id,
    product_name:caseFile.replacement_name||caseFile.product_name,remaining:caseFile.qty,shipping:caseFile.shipping});}
   if(op==='products')void productSearch(b.closest('[data-picker]'),Number(id));
   if(op==='choose'){
    const picker=b.closest('[data-picker]'),item=picker.list.find(p=>p.id===id);
    picker.querySelector('input[type=hidden]').value=item.id;
    picker.querySelector('[data-chosen]').textContent=item.name;
    picker.querySelector('.ex-products').replaceChildren();
    picker.querySelector('input[type=search]').value='';
    ++picker.seq;dirty=true;pending=null;
    if(picker.dataset.picker==='replacement_id')form.elements.profit.value='';
    if(picker.dataset.picker==='actual_id'&&form.elements.verified)form.elements.verified.checked=false;
   }
  });
  d.addEventListener('submit',e=>{
   e.preventDefault();e.stopPropagation();
   if(e.target.matches('[data-command]'))void run(()=>submit(e.target),'جارٍ التحقق…',e.submitter);
  });
  d.addEventListener('input',e=>{
   const t=e.target;
   if(t.closest('.ex-filters')){
    filters[t.name]=t.value;if(t.name==='status')filters.mode='';press();if(queue)narrow(t.name==='search'?300:0);else displayResults();return;
   }
   if(!t.closest('.ex-form'))return;
   dirty=true;clear();pending=null;
   if(t.matches('input[type="search"]')){
    const picker=t.closest('[data-picker]');
    clearTimeout(picker.timer);picker.seq=(picker.seq||0)+1;
    picker.querySelector('input[type=hidden]').value='';
    if(picker.dataset.picker==='actual_id'&&form.elements.verified)form.elements.verified.checked=false;
    picker.querySelector('[data-chosen]').textContent='لم يحدّد منتج';
    picker.querySelector('.ex-products').replaceChildren();
    if(t.value.trim())picker.timer=setTimeout(()=>{if(valid()&&picker.isConnected)void productSearch(picker);},240);
   }
  });
  d.addEventListener('change',e=>{
   if(e.target.name==='marketer_confirmed'){
    $('[data-approval]').hidden=!e.target.checked;
    $('[name="approval_record"]').disabled=!e.target.checked;
   }
   if(!form||!form.contains(e.target))return;
   updateFields(form,caseFile);
   if(e.target.name==='photos'){
    const container=$('.ex-previews');revoke();container.replaceChildren();
    try{
     const files=fileList(form);
     if(!files.length){fail(Error('يلزم إرفاق صورة المنتج لإتمام طلب التبديل.'));return;}
     for(const file of files){
      const image=new Image();image.alt='معاينة '+file.name;image.src=blobUrl(file);container.appendChild(image);
     }
     container.insertAdjacentHTML('beforeend',view.btn('إزالة الصور','clear-photos','','x','text'));
    }catch(err){e.target.value='';fail(err);}
   }
  });
  d.addEventListener('keydown',e=>e.stopPropagation());
  leaveGuard.window(d,{scope:'exchange',busy:()=>locked,away:()=>mode==='list'?exit():back()});
  d.addEventListener('close',()=>{unguard();drawn(null);resetForm();d.remove();resolve({changed,order:invoice});},{once:true});
  d.showModal();
  render('list','طلبات التبديل','',view.btn('تحديث','reload','','arrows-clockwise'));
  void run(async()=>{
   await load();if(!open||!valid())return;
   const found=rows.find(x=>x.id===open);if(found)detail(found);else throw Error('طلب التبديل ليس في هذه القائمة. يمكن البحث عنه برقمه.');
  });
 });
}
