import {escapeHTML as E, number as N, money, date, matches, counted} from './console-model.js';
import {icon, badge, noRows} from './console-views.js';
import {recordBar} from './console-record-bar.js';
import {contactLine} from './console-contact.js';
import {onPhone, phoneTools, phoneFilters, phoneSearch, phoneCard} from './console-phone-lists.js';
import {resultOf} from './console-results.js';

export const reasons = {
 defect:'عيب مصنعي', shipping_damage:'تلف أثناء الشحن', delivery_damage:'المنتج وصل تالف',
 wrong:'وصول منتج خاطئ', entry:'خطأ المسوّقة في تسجيل المنتج', preference:'تغيير رغبة الزبون',
};
export const requiresPhoto = reason => ['defect','wrong','shipping_damage','delivery_damage'].includes(reason);
export const reasonOptions = shipping => Object.entries(reasons).filter(([id]) =>
 id!=='shipping_damage' && id!=='delivery_damage' || shipping===true&&id==='shipping_damage' || shipping===false&&id==='delivery_damage');
const statuses = {
 review:['قيد المراجعة','amber'], info:['بانتظار معلومات','blue'], offered:['بانتظار موافقة المسوّقة','blue'],
 ready:['جاهز للإسناد','green'], assigned:['قيد التنفيذ','blue'], failed:['تعذّر التنفيذ','red'],
 completed:['بانتظار مطابقة المستودع','amber'], closed:['مغلق','green'], rejected:['مرفوض','red'],
 cancelled:['ملغى','gray'], returning:['بانتظار إعادة القطعة','amber'],
};
const solutions = {same:'نفس المنتج', other:'منتج مختلف', wait:'بانتظار بديل', refund:'استرجاع مالي'};
const dispositions = {hold:'استمرار الفحص', restock:'سليم · إعادة إلى الجرد', damaged:'تالف · خارج البيع', supplier:'إعادة إلى المورّد'};
const roleName = {marketer:'المسوّقة', admin:'الإدارة', captain:'الكابتن'};
export const actions = {
 contact:'تسجيل التواصل', info:'طلب معلومات', reject:'رفض الطلب', inspect:'استلام للفحص',
 offer:'تقديم الحل', assign:'إسناد المهمة', retry:'إعادة الإسناد', close:'مطابقة المستودع',
 pickup:'إثبات الاستلام', complete:'تأكيد التنفيذ', fail:'تسجيل التعذّر',
 submit:'تسجيل شكوى', reply:'استكمال المعلومات', accept:'تأكيد المسوّقة', cancel:'إلغاء',
};
const names = (map) => Object.keys(map).map(k=>[k,map[k]]);
const amount = v => v==null?'—':money(v);
const ref = x => '<bdi dir="ltr">EX-'+E(x.request_no)+'</bdi>';
const orderRef = x => '<bdi dir="ltr">#'+E(x.order_no)+'</bdi>';
const transport = x => x.shipping===true?'شحن':x.shipping===false?'توصيل':'طريقة التنفيذ غير محددة';
const stateLabel = x => x.status==='assigned' && x.leg==='inspection'?'استلام للفحص':x.status==='assigned' && x.leg==='giveback'?'إعادة لصاحبها':statuses[x.status]?.[0]||x.status;
const stateBadge = x => badge(stateLabel(x),statuses[x.status]?.[1]);
const reviewing = x => ['review','info'].includes(x.status);
const executed = x => ['completed','closed'].includes(x.status);
const adjustment = n=>n==null?'—':n<0?'خصم '+money(-n):n>0?'إضافة '+money(n):'دون تغيير';
const delta = x => x==null?'غير محدد':!Number(x)?'دون فرق':(x>0?'تحصيل ':'ردّ ')+money(Math.abs(x));
const due = x => !reviewing(x)||!x.due_at?'':Date.parse(x.due_at)<Date.now()?'متأخر':Date.parse(x.due_at)-Date.now()<86400000?'أقل من يوم':'';
const dueText = x => reviewing(x)?'<span class="'+(due(x)?'ex-warn':'')+'">'+(due(x)?due(x)+' · ':'')+'المهلة '+date(x.due_at)+'</span>':'آخر إجراء '+date(x.updated_at);
const line = (label,value) => '<div><dt>'+E(label)+'</dt><dd>'+E(value??'—')+'</dd></div>';
const reach = x => '<div><dt>الموبايل</dt><dd>'+(contactLine(x.customer_phone,'الزبون '+(x.customer_name||''))||'—')+'</dd></div>';
const title = (glyph,label) => '<h3>'+icon(glyph)+E(label)+'</h3>';
export const btn = (label,op,value='',glyph='',variant='secondary',extra='') =>
 '<button type="button" class="button '+variant+'" data-ex="'+E(op)+'" data-id="'+E(value)+'" '+extra+'>'+(glyph?icon(glyph):'')+'<span>'+E(label)+'</span></button>';
export const safe = E;
export const field = (label,name,value='',extra='') =>
 '<label class="ex-field"><span>'+E(label)+'</span><input name="'+name+'" value="'+E(value)+'" '+extra+'></label>';
const select = (label,name,rows,selected='',extra='') =>
 '<label class="ex-field"><span>'+E(label)+'</span><select name="'+name+'" '+extra+'>'+rows.map(([id,l])=>
 '<option value="'+E(id)+'"'+(id===selected?' selected':'')+'>'+E(l)+'</option>').join('')+'</select></label>';
const check = (name,label,required=true) => '<label class="ex-check"><input type="checkbox" name="'+name+'" '+(required?'required':'')+'>'+E(label)+'</label>';
const note = (label,name='note',required=true) => '<label class="ex-field"><span>'+E(label)+'</span><textarea name="'+name+'" rows="2" maxlength="500" '+(required?'required':'')+'></textarea></label>';
const submit = (label,danger) => '<button class="button '+(danger?'danger':'primary')+'" type="submit">'+icon('check')+E(label)+'</button>';
const foot = (label,danger) => '<footer>'+btn('رجوع','back','','arrow-right','text')+submit(label,danger)+'</footer>';
const pill = (label,count,mode='') => '<button type="button" data-ex="mode" data-id="'+mode+'"><b>'+N(count)+'</b><span>'+label+'</span></button>';

const clearFilters = () => btn('مسح الفلاتر','reset','','x','text');
export const activeFilters = f => ['status','transport','reason'].filter(k=>f[k]).length;
// `queue`: the answer of the server over every case (admin_exchange_queue); without it the rows here are all there is to count.
export function filters(rows, f, queue=null) {
 const n=(key,among)=>queue?queue.counts[key]:rows.filter(among).length;
 const choices=select('حالة الملف','status',[['','كل الحالات'],...Object.entries(statuses).map(([k,[v]])=>[k,v])],f.status)+
  select('طريقة التنفيذ','transport',[['','الكل'],['shipping','شحن'],['delivery','توصيل']],f.transport)+
  select('سبب التبديل','reason',[['','كل الأسباب'],...names(reasons)],f.reason);
 return '<div class="ex-metrics">'+pill('كل الحالات',n('all',()=>true))+pill('قيد المراجعة',n('pending',reviewing),'pending')+
  pill('المهلة قريبة أو منتهية',n('urgent',due),'urgent')+pill('تحتاج إجراء',n('action',needsAction),'action')+'</div>'+
  // The sheet stays as it is while the list under it follows each choice, so its count and its clear button are refreshed
  // in place (filterCount).
  (onPhone()?'<form class="ex-filters is-phone">'+phoneTools(phoneSearch('name="search"',f.search,'البحث برقم الطلب أو الاسم أو الموبايل'),
    phoneFilters('exchange-filters',choices,{active:1,clear:clearFilters()}),
    btn('تقرير الحالات','report','','chart-line-up','icon-button').replace('>تقرير','><span class="sr-only">تقرير').replace('</button>','</span></button>'))+'</form>'
   :'<form class="ex-grid ex-filters">'+field('البحث','search',f.search,'type="search" placeholder="رقم الطلب أو الاسم أو الموبايل"')+choices+'</form>');
}
// What the closed button and the open sheet of a phone say after a choice.
export function filterCount(sheet, rows, f, queue=null) {
 const active=activeFilters(f);
 sheet.querySelector('summary span').textContent='فلاتر'+(active?' ('+N(active)+')':'');
 sheet.querySelector('.popover-done').textContent='عرض '+counted(queue?queue.total:filtered(rows,f).length,'حالة');
 sheet.querySelector('[data-ex="reset"]').hidden=!active;
}
function needsAction(x){
 return ['ready','failed','returning','completed'].includes(x.status)||x.status==='assigned'&&x.shipping;
}
export function filtered(rows,f) {
 return rows.filter(x=> (!f.status||x.status===f.status)&&(!f.transport||x.shipping===(f.transport==='shipping'))&&
  (!f.reason||x.reason===f.reason)&&(!f.mode||({pending:reviewing,urgent:due,action:needsAction})[f.mode](x))&&
  matches(f.search,'EX-'+x.request_no,'#'+x.order_no,x.customer_name,x.customer_phone,x.marketer_name,x.owner_name,x.product_name,x.lot,x.carrier_name,x.tracking));
}
export function results(rows, f, more, queue=null) {
 const matching=queue?rows:filtered(rows,f);
 if(!queue&&f.mode==='urgent')matching.sort((a,b)=>Date.parse(a.due_at)-Date.parse(b.due_at));
 const phone=onPhone();
 const cards=phone?matching.map(x=>phoneCard({cls:'ex-case',open:'data-ex="view" data-id="'+E(x.id)+'"',title:x.customer_name,tag:stateBadge(x),
  lines:[{html:ref(x)+' · '+orderRef(x)+' · '+transport(x)+' · '+E(reasons[x.reason])},{short:x.product_name+' × '+N(x.qty)}],
  side:dueText(x),flags:'<small>المتابعة '+E(x.owner_name||'لم تُسند')+'</small>'})).join(''):matching.map(x=>'<button class="ex-case" data-ex="view" data-id="'+E(x.id)+'" type="button">'+
  '<span>'+ref(x)+'<small>الطلب '+orderRef(x)+' · '+transport(x)+'</small></span>'+
  '<span><b>'+E(x.customer_name)+'</b><small>المسوّقة '+E(x.marketer_name||'—')+'</small><small>المتابعة '+E(x.owner_name||'لم تُسند')+'</small></span>'+
  '<span><b>'+E(x.product_name)+' × '+N(x.qty)+'</b><small>'+E(reasons[x.reason])+'</small></span>'+
  '<span>'+stateBadge(x)+'<small>'+dueText(x)+'</small></span>'+icon('caret-left')+'</button>').join('');
 return '<div class="ex-actions"><span'+(matching.length?resultOf(matching.length,'حالة'):'')+'>'+(queue?counted(queue.total,'حالة')+(more?' · المعروض '+N(rows.length):''):counted(matching.length,'حالة')+(more?' من السجلات المحمّلة':''))+'</span>'+
  (phone?'':btn('تقرير الحالات','report','','chart-line-up'))+'</div>'+
  (cards||noRows({filtered:Object.values(f).some(Boolean),clear:btn('مسح البحث والفلاتر','reset','','x'),title:'لا طلبات تبديل بعد',text:'تظهر هنا طلبات التبديل حين يرسلها فريق المبيعات أو تُسجَّل من اللوحة.',icon:'package'}))+
  (more?btn('عرض المزيد','more','','caret-down'):'');
}
export function report(rows,more,options){
 const done=rows.filter(executed);
 const total=(key)=>done.reduce((sum,r)=>sum+Number(r[key]||0),0);
 const duration=done.map(x=>(Date.parse(x.completed_at||x.history?.find(e=>e.action==='complete')?.at)-Date.parse(x.created_at))/36e5).filter(h=>Number.isFinite(h)&&h>=0);
 const group=(key,label,fn=x=>x[key])=>{
  const tally=new Map();
  for(const x of rows){
   const v=fn(x)||'غير مسجّل';
   tally.set(v,(tally.get(v)||0)+1);
  }
  return '<section class="ex-block">'+title('stack',label)+'<dl>'+[...tally].sort((a,b)=>b[1]-a[1]).map(([k,n])=>line(k,N(n))).join('')+'</dl></section>';
 };
 return '<p class="ex-tip">يشمل التقرير '+counted(rows.length,'حالة','مطابق',{after:true})+' للفلاتر ضمن السجلات المحمّلة. تُجمع الأجور للحالات المنفّذة فقط.'+
  (more?' يلزم تحميل بقية السجلات من القائمة لاكتمال التقرير.':'')+'</p><div class="ex-grid"><section class="ex-block">'+title('wallet','تكلفة الزيارات')+
  '<dl>'+line('عدد العمليات المنفّذة',N(done.length))+line('إجمالي الأجور',money(total('fee')))+line('حصة المسوّقات',money(total('marketer_fee')))+
  line('حصة الشركة',money(total('fee')-total('marketer_fee')))+
  line('فروق محصّلة من الزبائن',money(done.reduce((n,x)=>n+Math.max(0,x.customer_delta),0)))+
  line('فروق مردودة للزبائن',money(done.reduce((n,x)=>n+Math.max(0,-x.customer_delta),0)))+
  line('متوسط الوقت حتى التنفيذ',duration.length?counted(duration.reduce((a,b)=>a+b,0)/duration.length,'ساعة'):'—')+'</dl></section>'+
  group('reason','الأسباب',x=>reasons[x.reason])+group('product_name','المنتجات')+group('lot','التشغيلات')+
  group('warehouse_id','المستودعات',x=>options.warehouses.find(w=>w.id===x.warehouse_id)?.name)+group('carrier_name','شركات الشحن')+'</div>';
}
export function orderMatches(list) {
 return list.rows.map(o=>'<button type="button" class="ex-case" data-ex="context" data-id="'+E(o.id)+'">'+orderRef(o)+'<b>'+E(o.customer_name)+'</b><bdi>'+E(o.customer_phone)+'</bdi>'+date(o.delivered_at)+'</button>').join('')||'<p class="ex-empty">لا يوجد طلب مسلّم مطابق.</p>';
}
export function context(ctx,write){
 return '<section class="ex-block">'+title('package','الطلب #'+ctx.order_no+' · '+ctx.customer_name+' · '+transport(ctx))+
 (typeof ctx.shipping!=='boolean'?'<p class="ex-tip">يلزم التحقق من طريقة تنفيذ الفاتورة قبل تحديد سبب تلف المنتج.</p>':'')+
 '<div class="ex-lines">'+ctx.items.map(i=>'<div><span><b>'+E(i.name)+'</b><small>سُلّم '+N(i.qty)+' · أُعيد '+N(i.returned)+' · محجوز أو مستبدل '+N(i.held)+' · متاح '+N(i.remaining)+'</small>'+
 (i.paid!=null?'<small>صافي القطعة نحو '+amount(i.paid)+' · الربح '+amount(i.profit)+'</small>':'')+'</span>'+
 (write&&i.remaining>0?btn('تسجيل شكوى','submit',i.item_id,'plus'):'')+'</div>').join('')+
 (ctx.items.length?'':'<p class="ex-tip">تحتاج الفاتورة القديمة مطابقة بنودها المالية قبل تسجيل شكوى.</p>')+'</div></section>';
}
function available(x) {
 const out=[];
 if(!['closed','rejected','cancelled','completed'].includes(x.status))out.push('contact');
 if(['review','offered','info'].includes(x.status))out.push('info');
 if(x.reason!=='preference'){
  if(['review','offered','ready','failed'].includes(x.status)&&x.leg!=='giveback')out.push('offer');
  if(x.status==='review'&&!x.picked)out.push('inspect');
 }
 if(['review','info','offered','ready','failed'].includes(x.status)&&x.leg!=='giveback')out.push('reject');
 if(x.status==='ready'||x.status==='returning')out.push('assign');
 if(x.status==='failed')out.push('retry');
 if(x.status==='assigned'&&x.shipping)out.push(x.picked?'complete':'pickup','fail');
 if(x.status==='completed')out.push('close');
 return out;
}
export function summary(x) {
 return '<div class="ex-summary"><div>'+stateBadge(x)+' <b>'+E(x.customer_name)+'</b> · '+transport(x)+' '+orderRef(x)+'</div><small>'+dueText(x)+'</small></div>';
}
// What it waits for from the administration: a solution, a task, the outcome, the warehouse. One that waits for the marketer has none.
const NEXT={review:'offer',ready:'assign',returning:'assign',failed:'retry',completed:'close'};
function decisions(x){
 const can=available(x),step=x.status==='assigned'?can.find(a=>a==='pickup'||a==='complete'):can.find(a=>a===NEXT[x.status]),end=a=>a==='reject'||a==='fail';
 const act=(a,style)=>btn(actions[a],'action',a,'',style);
 return {next:step?act(step,'primary'):'',others:[...can.filter(a=>a!==step&&!end(a)).map(a=>act(a)),
  executed(x)&&x.solution!=='refund'?btn('شكوى على البديل','follow',x.id,'plus'):'',...can.filter(end).map(a=>act(a,'danger'))]};
}
export function details(x, write, options) {
 const bar=recordBar({...(write&&decisions(x)),close:btn('رجوع','back')});
 const evidence=(x.photos||[]).map((_,i)=>btn('صورة '+N(i+1),'photo',i,'image')).join('');
 const events=(x.history||[]).map(ev=>'<li><b>'+E(actions[ev.action]||ev.action)+' · '+E(roleName[ev.role]||ev.role)+(ev.actor?' · '+E(ev.actor):'')+'</b><time>'+date(ev.at)+'</time>'+
  (ev.note?'<p>'+E(ev.note)+'</p>':'')+(ev.internal?'<p class="ex-tip">للإدارة فقط · '+E(ev.internal)+'</p>':'')+'</li>').join('');
 const receipt=options.warehouses.find(w=>w.id===x.receipt_warehouse_id)||
  (x.receipt_warehouse_name?{id:x.receipt_warehouse_id,name:x.receipt_warehouse_name}:null);
 const assign=(options.captains||[]).find(c=>c.id===x.captain_id),warehouse=(options.warehouses||[]).find(w=>w.id===x.warehouse_id);
 return summary(x)+'<div class="ex-grid"><div class="ex-col"><section class="ex-block">'+title('package',reasons[x.reason]||'التبديل')+
  '<dl>'+line('المسوّقة',x.marketer_name)+line('الزبون',x.customer_name)+reach(x)+line('العنوان',x.customer_address)+
  line('الصنف بالفاتورة',x.product_name+' × '+N(x.qty))+line('الصنف المستلم فعليًا',x.actual_name||(x.reason==='wrong'?'بحاجة إلى تحقق':x.product_name))+
  (x.lot?line('رقم التشغيلة',x.lot):'')+line('الحل',solutions[x.solution])+line('البديل',x.replacement_name||(x.solution==='same'?x.product_name:'—'))+
  (x.agreed!=null?line('السعر المتفق عليه',amount(x.agreed)):'')+'</dl><p class="ex-tip">'+E(x.note)+'</p>'+
  '<div class="ex-actions">'+evidence+btn('عرض الفاتورة','invoice',x.order_id,'file-text','text')+'</div><div data-proof></div></section>'+
  '<section class="ex-block">'+title('truck','متابعة التنفيذ')+'<dl>'+line('المسؤول',x.owner_name||'لم يعيّن')+
  line('التواصل الأول',date(x.contacted_at))+line('مستودع التنفيذ',warehouse?.name||x.warehouse_name)+
  (receipt?line('مستودع المرتجع',receipt.name):'')+
  (x.shipping?line('الناقل',x.carrier_name)+line('التتبع',x.tracking):line('الكابتن',assign?.name||x.captain_name))+
  line('استلام القطعة',x.picked?'تم الاستلام':'لم يتم')+line('تصنيف المرتجع',dispositions[x.disposition])+
  (x.task_note?line('تعليمات المهمة',x.task_note):'')+'</dl></section></div><div class="ex-col">'+
  (x.leg==='giveback'?'<p class="ex-tip">إعادة '+E(x.actual_name||x.product_name)+' لصاحبها دون تحصيل أو دفع.</p>':
   x.leg==='inspection'&&!x.picked?'<p class="ex-tip">استلام للفحص دون تسوية.</p>':x.quote?quoteCard(x.quote,x):'')+'<section class="ex-block">'+title('clock-counter-clockwise','سجل الحالة')+
  '<ol class="ex-timeline">'+(events||'<li>تقديم الطلب · '+date(x.created_at)+'</li>')+'</ol></section></div></div>'+
  (x.reason==='preference'?'<p class="ex-tip">تغيير الرغبة وحده لا يحقق شرط التبديل وفق السياسة.</p>':'')+
  (write?'':'<p class="ex-tip">صلاحية قراءة فقط</p>')+bar.block+bar.footer;
}
export function quoteCard(q,x) {
 const profit=q.profit_delta==null?null:Number(q.profit_delta)-Number(x.marketer_fee||0);
 const terms=q.terms;
 const notice=x.solution==='wait'?'بانتظار اختيار حل':x.leg==='inspection'&&x.status==='assigned'?'استلام للفحص دون تسوية':
  ['cancelled','rejected'].includes(x.status)?'لم تُنفّذ التسوية':executed(x)?'نُفّذت التسوية':
  ['ready','assigned','failed'].includes(x.status)?'تُثبَت التسوية عند التنفيذ':'تقديري حتى الاعتماد والتنفيذ';
 const shortage=q.available!=null&&q.available<x.qty&&['same','other'].includes(x.solution)&&!['assigned','completed','closed','cancelled','rejected'].includes(x.status);
 return '<section class="ex-block ex-quote">'+title('wallet','تسوية القطع المحددة')+
  '<strong>'+E(x.solution==='wait'?'لم يُحدَّد الفرق':delta(q.customer_delta))+'</strong><small>فرق الزبون دون أجرة الزيارة · '+notice+'</small><dl>'+
  line('صافي المدفوع',amount(q.paid))+(x.solution==='wait'?'':line('قيمة البديل',amount(q.total)))+line('الربح السابق',amount(q.old_profit))+
  (x.solution==='other'?line('سعر القطعة قبل الربح',amount(q.price))+line('سقف الربح للقطعة',amount(q.cap))+line('الربح الجديد للقطعة',amount(q.profit)):'')+
  line('تسوية الربح',adjustment(q.profit_delta))+line('أجرة الزيارة',amount(x.fee||0))+line('حصة المسوّقة من الأجرة',amount(x.marketer_fee||0))+
  line('التغيير في رصيد المسوّقة',adjustment(profit))+(q.available!=null&&x.solution!=='refund'?line('المتاح وقت المعاينة',N(q.available)):'')+'</dl>'+
  (shortage?'<p class="ex-tip">بانتظار التوفّر في المستودع. يلزم مراجعة الكمية عند الإسناد أو اقتراح بديل آخر.</p>':'')+
  (terms?'<details><summary>تغيّر حصص الفريق والنقاط</summary><dl>'+line('المشرفة',adjustment(terms.supervisor_delta))+
   line('المديرة',adjustment(terms.manager_delta))+line('النائبة',adjustment(terms.deputy_delta))+
   line('نقاط المسوّقة',N(terms.points_delta))+'</dl></details>':'')+'</section>';
}

const moneyField='type="number" min="0" step="0.01" inputmode="decimal"';
function picker(name,label,initial,initialName) {
 return '<div class="ex-picker" data-picker="'+name+'">'+field(label,name+'_search','','type="search" autocomplete="off" placeholder="البحث عن المنتج ثم اختياره"')+
 '<input type="hidden" name="'+name+'" value="'+E(initial)+'"><p data-chosen>'+E(initialName||'لم يحدّد منتج')+'</p>'+
 '<div class="ex-products" aria-live="polite"></div></div>';
}
export function products(items,offset,all) {
 return items.map(i=>'<button type="button" data-ex="choose" data-id="'+E(i.id)+'"><b>'+E(i.name)+'</b>'+
  (all?'':'<small>قبل الربح '+amount(i.price)+' · سقف الربح '+amount(i.cap)+' · متاح '+N(i.available)+'</small>')+'</button>').join('')+
  (offset?btn('السابق','products',offset-40,'caret-left','text'):'')+(items.length===40?btn('التالي','products',offset+40,'caret-left','text'):'')+
  (items.length?'':'<small>لا توجد منتجات مطابقة.</small>');
}
function actual(x,verified) {
 return '<div data-when="wrong">'+picker('actual_id','الذي وصل فعلًا'+(verified?'':' (يُترك فارغًا إن كان مجهولًا)'),x.actual_id,x.actual_name)+
 (verified?check('verified','طابقت الصنف المستلم مع حركة المخزون والفاتورة'):'')+'</div>';
}
export function decision(a,x,options) {
 const creating=a==='submit',review=a==='offer',noteLabel={
  contact:'نتيجة التواصل مع الزبون',info:'المعلومات المطلوبة من المسوّقة',reject:'سبب الرفض الذي سيظهر للمسوّقة',
  fail:'سبب التعذّر',close:'إثبات استلام المستودع ونتيجة الفحص',offer:'تفاصيل الحل للمسوّقة',submit:'شرح سبب التبديل',
  inspect:'تعليمات الاستلام للفحص',assign:'الموعد وتعليمات التسليم',retry:'الموعد وتعليمات إعادة الإسناد',
  pickup:'مرجع استلام الشحنة المرتجعة',complete:'إثبات التسليم والتسوية مع شركة الشحن',
 };
 const receipt=options.warehouses.find(w=>w.id===x.receipt_warehouse_id)||
  (x.receipt_warehouse_name?{id:x.receipt_warehouse_id,name:x.receipt_warehouse_name}:null);
 let body=receipt&&['assign','retry','close'].includes(a)?'<p class="ex-tip">مستودع المرتجع · '+E(receipt.name)+'</p>':'';
 if(creating||review){
  if(creating)body+=
   '<div class="ex-grid">'+select('سبب التبديل','reason',[['','اختيار السبب'],...reasonOptions(x.shipping)],'','required')+
   field('الكمية (المتاح '+N(x.remaining)+')','qty',1,'type="number" step="1" min="1" max="'+Number(x.remaining)+'" required')+'</div>'+
   '<div data-when="photo"><label class="ex-field"><span>صورة المنتج * · حتى 5 صور، 6 ميغابايت لكل صورة</span>'+
   '<input type="file" multiple accept="image/jpeg,image/png,image/webp" name="photos" required></label><div class="ex-previews"></div></div>'+
   '<div data-when="defect">'+field('رقم التشغيلة (اختياري)','lot','','maxlength="80"')+'</div>'+
   '<p class="ex-tip" data-when="preference">تغيير الرغبة وحده لا يحقق شروط قبول التبديل.</p>';
  body+=actual(x,review)+select('الحل المقترح','solution',names(solutions).filter(([id])=>creating?id!=='refund':id!=='wait'),x.solution)+
   '<div data-when="other">'+picker('replacement_id','المنتج الصحيح أو البديل',x.solution==='other'?x.replacement_id:null,x.solution==='other'?x.replacement_name:null)+
   '<div data-when="agreed">'+field('السعر المتفق عليه لكامل الكمية','agreed',x.agreed,moneyField+' required')+'</div>'+
   '<div data-when="profit">'+field('ربح المسوّقة للقطعة (يُترك فارغًا لحفظ الربح ضمن السقف)','profit',x.solution==='other'?x.quote?.profit:'',moneyField)+'</div></div>';
  if(review)body+='<div class="ex-grid">'+field('أجرة الزيارة أو الشحن','fee',x.fee??0,moneyField+' required')+
   (x.reason==='entry'?field('حصة المسوّقة من الأجرة','marketer_fee',x.marketer_fee??0,moneyField+' required'):'<p class="ex-tip">تتحمّل الشركة أجرة المعالجة.</p>')+'</div>';
  else body+=check('verified_customer','تحققت من بيانات الطلب وهوية صاحب الشكوى');
 }
 if(['inspect','assign','retry'].includes(a)){
  body+='<dl>'+line('الزبون',x.customer_name)+reach(x)+line('العنوان',x.customer_address)+
   line('القطعة المرتجعة', (x.actual_name||(x.reason==='wrong'?'تحديد الصنف':x.product_name))+' × '+N(x.qty))+
   (x.picked?line('الاستلام','تم استلام القطعة مسبقًا'):'')+'</dl>';
  if(a==='inspect'||a==='retry'&&x.leg==='inspection'){
   body+='<p class="ex-tip">استلام للفحص فقط، دون تسوية أو قبول طلب التبديل. عند الرفض يجب إعادة القطعة إلى الزبون.</p>'+(a==='inspect'?actual(x,true):'');
  }else if(x.leg==='giveback'||x.status==='returning'){
   body+='<p class="ex-tip">إعادة القطعة المفحوصة لصاحبها دون تحصيل.</p>';
  }else {
   body+='<p class="ex-tip">'+(x.solution==='refund'?'استرجاع مالي':E(x.replacement_name||x.product_name)+' × '+N(x.qty))+' · '+E(delta(x.customer_delta))+' · أجرة الزيارة '+amount(x.fee)+'</p>';
   if(Number(x.customer_delta)<0)body+=check('funded','وُفّر مبلغ الرد مسبقًا من الشركة');
  }
  body+=x.shipping?select('مستودع التنفيذ','warehouse_id',[['','اختيار المستودع'],...options.warehouses.map(w=>[w.id,w.name])],x.leg==='giveback'&&receipt?receipt.id:x.warehouse_id,'required')+
   '<div class="ex-grid">'+field('شركة الشحن','carrier_name',x.carrier_name,'maxlength="100" required')+field('رقم التتبع','tracking','','maxlength="100" required')+'</div>':
   select('كابتن التوصيل','captain_id',[['','اختيار الكابتن'],...options.captains.map(c=>[c.id,c.name])],x.captain_id,'required');
 }
 if(a==='close')body+=select('مصير '+(x.actual_name||x.product_name)+' × '+N(x.qty),'disposition',names(dispositions),'hold')+
  check('warehouse_received','استلم المستودع القطعة وطابق الصنف والكمية');
 if(a==='complete'){
  const cash=x.leg==='giveback'?0:x.customer_delta;
  body+='<p class="ex-tip">'+E(delta(cash))+' · '+E(x.carrier_name)+' · '+E(x.tracking)+'</p>'+
   (Number(cash)?field(cash>0?'المبلغ المحصّل':'المبلغ المعاد','amount','',moneyField+' required'):'')+
   check('delivered',x.leg==='giveback'?'تأكدت من إعادة القطعة للزبون':x.solution==='refund'?'تأكدت من رد المبلغ للزبون':'تأكدت من وصول البديل وتسوية المبلغ');
 }
 if(a==='reject')body+=check('confirmed',x.picked?'أؤكد الرفض وسأرتّب إعادة القطعة المستلمة':'أؤكد إبلاغ الزبون بالرفض');
 if(a==='pickup')body+=check('pickup_received','تأكدت من استلام الصنف والكمية بالشحنة العائدة');
 if(a==='contact')body+='<dl>'+line('الزبون',x.customer_name)+reach(x)+'</dl><p class="ex-tip">يلزم تسجيل وقت التواصل الأول ومتابعة القرار خلال خمسة أيام عمل من تقديم الشكوى.</p>';
 return '<form class="ex-block ex-form" data-command="'+a+'"><h3>'+E(x.product_name)+' · '+E(reasons[x.reason]||transport(x))+'</h3>'+body+
  note(noteLabel[a]+(creating?'':' · تظهر للمسوّقة'))+(creating?'':note('ملاحظة داخلية للإدارة فقط (اختياري)','internal',false))+
  foot(creating||review?'معاينة التسوية':actions[a],a==='reject'||a==='fail')+'</form>';
}
export function confirmQuote(x,p,q,offer) {
 const alt=p.solution==='other'?x.replacement_name:p.solution==='same'?x.product_name:solutions[p.solution];
 return '<form class="ex-form" data-command="confirm"><div class="ex-grid"><section class="ex-block">'+title('package','تفاصيل الطلب')+
  '<dl>'+line('الفاتورة',x.product_name+' × '+N(p.qty))+line('السبب',reasons[p.reason])+line('الحل',solutions[p.solution])+line('البديل',alt)+
  (p.actual_id?line('المستلم',x.actual_name):'')+line('الملاحظة',p.note)+'</dl></section>'+quoteCard(q,p)+'</div>'+
  (offer?check('customer_confirmed','أكّد الزبون قبول الحل ومبلغ التسوية المعروضين')+
  check('marketer_confirmed','وثّقت موافقة المسوّقة خارج التطبيق (عند تعذّر استخدام حسابها)',false)+
  '<div data-approval hidden>'+field('وسيلة التواصل وتاريخ موافقة المسوّقة على التسوية والأجرة','approval_record','','minlength="3" maxlength="300" required disabled')+'</div>'+
  '<p class="ex-tip">إذا لم تسجّل موافقة خارجية، ينتظر الملف تأكيد المسوّقة من التطبيق قبل الإسناد.</p>':'')+
  foot(offer?'اعتماد الحل':'إرسال الشكوى')+'</form>';
}
