import {recordBar} from './console-record-bar.js';
import {arabicError} from './console-errors.js';
import {noRows} from './console-views.js';
import {onPhone,phoneCard,phoneCards} from './console-phone-lists.js';
import {autoPrice,priceRule,previewPrice} from './console-telecom-pricing.js';
export {previewPrice};
// Presentation-only. The masked number is the only phone data allowed in a row or workbook.
import {escapeHTML as E, money, number, longDate, dateTime, longDateTime, sheetStamp, counted} from './console-model.js';

export const services = {syriatel:'رصيد سيريتل',mtn:'رصيد MTN',syriatel_bill:'فاتورة سيرياتيل',mtn_bill:'فاتورة MTN',syriatel_cash:'سيريتل كاش',mtn_cash:'MTN Cash'};
export const statuses = {wait:'معلّقة',accept:'ناجحة',reject:'مرفوضة',refunded:'مستردّة'};
export const waits = {review:'بانتظار التحقق',credit:'بانتظار ردّ الكلفة'};
export const kinds = {charge:'كلفة تحويل',credit:'ردّ الكلفة',payment:'دفعة',payment_reversal:'عكس دفعة'};
const membership = {active:'نشط',invited:'بانتظار التفعيل',sending:'قيد الإرسال',disabled:'موقوف',failed:'تعذّر الإرسال',expired:'منتهية'};
const svg = name => '<svg class="icon" aria-hidden="true"><use href="/console-assets/icons.svg#'+name+'"></use></svg>';
const label = (map,key) => Object.hasOwn(map,key)?map[key]:'—';
export const btn = (act,text,icon='',style='',i='') =>
 `<button type="button" class="tc-btn ${style}" data-tc="${act}" data-i="${i}">${icon?svg(icon):''}${E(text)}</button>`;
const tag=(k,t)=>`<span class="tc-tag tc-${E(k)}">${E(t)}</span>`;
const options=(pairs,value)=>Object.entries(pairs).map(([k,l])=>`<option value="${E(k)}" ${String(value)===k?'selected':''}>${E(l)}</option>`).join('');
const sel=(label,name,pairs,value)=>`<label>${label}<select name="${name}">${options(pairs,value)}</select></label>`;
const inp=(label,name,value='',attr='')=>`<label>${label}<input name="${name}" value="${E(value)}" ${attr}></label>`;
const toggle=(name,title,on)=>`<label class="tc-toggle"><input role="switch" type="checkbox" name="${name}" ${on?'checked':''}>${title}</label>`;
const line=(k,v)=>`<div class="tc-line"><span>${k}</span><b>${v}</b></div>`;
const service=s=>`<span class="tc-service"><img width="28" height="28" alt="" src="/console-assets/telecom/${String(s).startsWith('mtn')?'mtn.webp':'syriatel.png'}">${label(services,s)}</span>`;
const providers=d=>Object.fromEntries(d.providers.map(p=>[p.id,p.name]));
const profit=r=>r.status==='refunded'&&!r.vendor_refunded?-r.cost:r.profit;
const phone=r=>{const suffix=String(r.phone??'').match(/\d{4}$/);return suffix?'••••••'+suffix[0]:'—';};
export const reference=r=>r.transfer_ref?String(r.transfer_ref):r.provider_order_id?'طلب المزوّد '+r.provider_order_id:'بانتظار المرجع';
const orderRef=r=>`<bdi>${E(reference(r))}</bdi>`;
const amt=v=>v==null?'—':number(v);
const balance=v=>Number(v)<0?'رصيد لدى الوسيط':'مستحق للوسيط';
const signed=v=>money(Math.abs(v))+' · '+balance(v);
export const tabs={orders:['التحويلات','device-mobile'],entries:['كشف الوسيط','wallet'],tariffs:['التسعير','percent'],members:['المستخدمون','users-three'],audit:['التدقيق','shield-check']};
export const spinner=(msg='جارٍ مطابقة الحساب…')=>`<div class="tc-loading" role="status">${svg('wallet')}${msg}</div>`;
export function frame(d,tab,f,broker,waiting=false) {
 const id=d.provider_id,p=d.providers.find(x=>x.id===id);
 const select=broker?`<b>${E(p?.name)}</b>`:sel('الوسيط','provider',providers(d),id);
 const pay=p&&(!broker||d.allow_payments)?btn('payment',p.mode==='prepaid'?'تسجيل تغذية':'تسجيل دفعة','credit-card','tc-primary'):'';
 const parts=p?`<div class="tc-tabs" role="group" aria-label="أقسام خدمات الاتصالات">${Object.entries(tabs).filter(([k])=>!broker||['orders','entries'].includes(k)).map(([k,[l,i]])=>btn('tab',l,i,'',k).replace('<button','<button aria-pressed="'+(k===tab)+'"')).join('')}</div>`:'';
 // On a phone the page's own bar says the title: the account and its refresh share one row, and the filters open a sheet.
 if(onPhone())return `<section class="tc-head is-phone"><h1${broker?'':' class="sr-only"'}>خدمات الاتصالات</h1>${p?select:btn('provider','وسيط جديد','plus','tc-primary')}
  ${btn('reload','تحديث','arrows-clockwise','tc-icon')}</section><div data-summary></div>
  ${p?`${parts}<div class="tc-tools">${['members','tariffs'].includes(tab)?'':btn('filters','فلاتر'+(Object.keys(f).length?' ('+number(Object.keys(f).length)+')':''),'sliders-horizontal').replace('<button','<button aria-haspopup="dialog"')}${pay}</div>`:''}<section class="tc-results"></section>`;
 return `<section class="tc-head"><div><h1>خدمات الاتصالات</h1><small>الليرة السورية · توقيت دمشق${broker&&!d.allow_payments?' · قراءة فقط':''}</small></div>
 ${p?select:''}<div class="tc-actions">${btn('reload','تحديث','arrows-clockwise')}
 ${!broker?btn('provider','وسيط جديد','plus'):''}
 ${pay}</div></section>
 <div data-summary></div>
 ${p?`${parts}
 ${filters(f,tab,broker,waiting)}`:''}<section class="tc-results"></section>`;
}
// On a phone the balance and its state are one line; the limits, the alerts and the account's settings unfold.
function fundsFold(f,p){
 const [k,t]=f?fundsState(f):[],kept=globalThis.document?.querySelector('.tc-funds[open]');
 return `<details class="tc-funds"${kept?' open':''}><summary>${svg('wallet')}<span>${f?'رصيد المزوّد <b>'+(f.balance==null?'—':money(f.balance))+'</b>':'حساب الوسيط'}</span>${f?tag(k,t):''}${svg('caret-down')}</summary>
 ${f?fundsRows(f):''}<div class="tc-actions">${btn('editProvider',p.enabled?'إعدادات الوسيط':'الشحن متوقف · الإعدادات','gear-six')}${btn('provider','وسيط جديد','plus')}</div></details>`;
}
const fundsState=f=>!f.valid?['wait','تعذّر تأكيد الرصيد']:f.balance<=f.reserve?['reject','بلغ حدّ الإيقاف']:
 f.low?['wait','الرصيد منخفض']:['accept','فوق حدّ التنبيه'];
const fundsRows=f=>`<div class="tc-line"><span>التنبيه عند ${money(f.warn)} · الاحتياطي ${money(f.reserve)}<small>آخر قراءة مؤكدة · ${longDateTime(f.checked_at)}</small></span>
 <div class="tc-actions">${btn('readFunds','تحديث الرصيد','arrows-clockwise')}${btn('limits','ضبط الحدود','gear-six')}</div></div>
 <div class="tc-line"><small>${f.devices?'الأجهزة المسجّلة للتنبيه · '+E(f.devices):'لم تُفعّل إشعارات المالك على أي جهاز.'}</small>
 ${btn('subscribeFunds','تفعيل التنبيه على هذا الجهاز','bell')}</div>`;
function fundsCard(f){
 if(!f)return '';
 const state=fundsState(f);
 return `<section class="tc-funds" aria-label="رصيد خدمات الاتصالات">
 <div class="tc-line"><div><strong>رصيد المزوّد · ${f.balance==null?'—':money(f.balance)}</strong>
 <small>آخر قراءة مؤكدة · ${longDateTime(f.checked_at)}</small></div>
 <span role="status">${tag(...state)}</span></div>
 <div class="tc-line"><span>التنبيه عند ${money(f.warn)} · الاحتياطي ${money(f.reserve)}</span>
 <div class="tc-actions">${btn('readFunds','تحديث الرصيد','arrows-clockwise')}${btn('limits','ضبط الحدود','gear-six')}</div></div>
 <div class="tc-line"><small>${f.devices?'الأجهزة المسجّلة للتنبيه · '+E(f.devices):'لم تُفعّل إشعارات المالك على أي جهاز.'}</small>
 ${btn('subscribeFunds','تفعيل التنبيه على هذا الجهاز','bell')}</div></section>`;
}
export function summary(d,broker){
 const p=d.providers.find(x=>x.id===d.provider_id);
 if(!p)return '';
 const {due,charges,credits,payments,pending_credit}=d.summary;
 const metric=(title,v,desc)=>`<article><span>${title}</span><strong>${money(v)}</strong><small>${desc}</small></article>`;
 const small=onPhone();
 return `${broker?"":small?fundsFold(d.pricing?.funds,p):fundsCard(d.pricing?.funds)}<div class="tc-summary">${metric(balance(due),Math.abs(due),p.mode==='credit'?'حساب آجل':'دفع مسبق')}
 ${metric('صافي المسحوبات',charges-credits,'ردود مؤكدة '+money(credits))}
 ${metric('الدفعات',payments,'صافي الدفعات المثبتة')}${metric('بانتظار المطابقة',pending_credit,'ردود كلفة الوسيط')}</div>${small?'':`
 <div class="tc-line"><small>إجماليات الحساب لكل الفترات · ${longDateTime(new Date())}</small>${broker?'':btn('editProvider',p.enabled?'إعدادات الوسيط':'الشحن متوقف · الإعدادات','gear-six')}</div>`}`;
}
// The same fields stand above the table on a wide screen and in the window that a phone opens. `w`: the server knows what waits.
export function filterForm(f,t,b,w=false){
 return `<form class="tc-filters">${t==='orders'?inp(b?'مرجع المزوّد أو آخر 4 أرقام':'الاسم أو الرقم أو المرجع','q',f.q,'type="search" maxlength="100"')+sel('الخدمة','service',{'':'كل الخدمات',...services},f.service)+sel('الحالة','status',{'':'كل الحالات',...statuses},f.status)+(!b&&(w||f.waiting)?sel('بحاجة لإجراء','waiting',{'':'الكل',...waits},f.waiting):''):t==='entries'?sel('الحركة','kind',{'':'كل الحركات',...kinds},f.kind):''}
 ${inp('من','from',f.from,'type="date"')}${inp('إلى','to',f.to,'type="date"')}<div class="tc-actions"><button class="tc-btn tc-primary">بحث</button>${btn('clear','مسح')}${!b&&t!=='audit'?btn('export','Excel','download-simple'):''}</div></form>`;
}
function filters(f,t,b,w){
 if(t==='members'||t==='tariffs')return '';
 return btn('filters',Object.keys(f).length?'تعديل الفلاتر المطبّقة':'البحث والفلترة','sliders-horizontal','tc-expand').replace('<button','<button aria-expanded="false"')+filterForm(f,t,b,w);
}
const nothing=t=>`<p class="tc-empty">${svg('info')}${t}</p>`;
export function columns(tab,broker){
 return tab==='orders'?[...broker?[]:['رقم العملية','اسم المستخدم الكامل'],'مرجع المزوّد','الخدمة','رقم الموبايل','الباقة','الحالة','كلفة الوسيط',...broker?[]:['المقتطع','قبل الحجز','بعد الحجز','الفرق'],'آخر تحديث']:['الحركة','المرجع','المبلغ','المستحق قبل','المستحق بعد','التوقيت',...broker?[]:['الملاحظة']];
}
function problem(r){
 if(r.status==='wait'&&r.issue==='verification')return 'قيد التحقق من بيانات المزوّد. يلزم مراجعة الطلب دون إعادة إرساله.';
 if(r.status!=='reject')return '';
 if(r.issue==='amount')return 'مبلغ غير متاح';
 if(r.issue==='unavailable')return 'الخدمة غير متاحة';
 if(r.issue==='unsent')return 'لم يُرسل الطلب';
 if(r.issue==='line')return 'نوع الخط لا يطابق الخدمة';
 if(r.service.endsWith('_cash'))return 'تعذّرت تعبئة المحفظة';
 return r.service.endsWith('_bill')?'تعذّر تسديد الفاتورة. يلزم التحقق من أن الخط لاحق الدفع.':'تعذّر شحن الرصيد. يلزم التحقق من أن الخط مسبق الدفع.';
}
// The cells of the exported sheet, whose times sort as text; on the screen table() writes them as everywhere else.
export function cells(r,t,b){
 if(t==='entries')return [label(kinds,r.kind),r.kind.startsWith('payment')?(b?'—':r.id):reference(r),r.amount,r.balance_before,r.balance_after,sheetStamp(r.created_at),...b?[]:[r.note||'']];
 return [...b?[]:[r.transfer_no,r.role==='captain'?'كابتن · '+r.full_name:r.full_name],reference(r),label(services,r.service),phone(r),r.amount,!b&&problem(r)?label(statuses,r.status)+' · '+problem(r):label(statuses,r.status),r.status==='reject'?0:r.cost,...b?[]:[r.status==='accept'?r.price:0,r.balance_before,r.balance_after,profit(r)],sheetStamp(r.updated_at)];
}
function orderWarnings(d,t,b){
 return !b&&t==='orders'?d.orders.filter(r=>r.cost_changed).length:0;
}
// One movement on a phone: whose it is and its state, the service or the reference, the amount and what it cost.
function movementCard(d,t,b,r,i){
 const time=dateTime(t==='orders'?r.updated_at:r.created_at);
 if(t==='entries')return phoneCard({title:label(kinds,r.kind),tag:`<b class="amount">${amt(r.amount)}</b>`,
  lines:[{html:`${r.kind.startsWith('payment')?(b?'':`<bdi dir="ltr">${E(r.id)}</bdi> · `):orderRef(r)+' · '}${time}`},!b&&r.note&&{short:r.note}],
  side:'المستحق بعدها '+amt(r.balance_after),flags:!b&&r.kind==='payment'&&!r.reversed&&!d.entries.some(x=>x.reverses===r.id)?btn('reverse_payment','عكس الدفعة','','tc-link',i):''});
 const why=!b&&problem(r);
 return phoneCard({open:`data-tc="view" data-i="${i}"`,title:b?label(services,r.service):(r.role==='captain'?'كابتن · ':'')+(r.full_name||'—'),tag:tag(r.status,label(statuses,r.status)),
  lines:[{html:`${b?'':E(label(services,r.service))+' · '}<bdi dir="ltr">${E(phone(r))}</bdi> · ${orderRef(r)}`},why?{short:why}:{html:time}],
  amount:amt(r.amount),side:`${r.status==='reject'?'بلا كلفة':'الكلفة '+amt(r.cost)}${b||r.status==='reject'?'':' · الفرق '+amt(profit(r))}`,flags:!b&&r.cost_changed?tag('variance','اختلاف الكلفة'):''});
}
function table(d,t,b,f={}){
 const labels=columns(t,b);
 const rows=d[t].map((r,i)=>{
  const order=t==='orders';
  const cols=cells(r,t,b).map((v,j)=>{
   const title=labels[j];
   let val=typeof v==='number'?amt(v):E(v??'—');
   if(title==='الحالة')val=tag(r.status,v)+(!b&&r.cost_changed?tag('variance','اختلاف الكلفة'):'');
   if(title==='الخدمة')val=service(r.service);
   if(title==='مرجع المزوّد')val=orderRef(r);
   if(title==='رقم الموبايل')val='<bdi dir="ltr">'+val+'</bdi>';
   if(['آخر تحديث','التوقيت'].includes(title))val='<span class="nowrap">'+dateTime(order?r.updated_at:r.created_at)+'</span>';
   if(order&&j===0)val=btn('view',String(v),'eye','tc-link',i);
   if(!order&&j===1&&!b&&r.kind==='payment'&&!r.reversed&&!d.entries.some(x=>x.reverses===r.id))val+=btn('reverse_payment','عكس الدفعة','','tc-link',i);
   return `<td data-label="${title}">${val}</td>`;
  });
  return '<tr>'+cols.join('')+'</tr>';
 });
 const count=orderWarnings(d,t,b);
 const notice=count?'<p role="status">'+tag('variance','اختلاف الكلفة')+' تغيّرت كلفة المزوّد في '+number(count)+' من عمليات هذه الصفحة. الفرق في تفاصيل كل عملية.</p>':'';
 if(rows.length&&onPhone())return (count?`<p role="status">${tag('variance','اختلاف الكلفة')} في ${number(count)} من عمليات هذه الصفحة.</p>`:'')+phoneCards(d[t].map((r,i)=>movementCard(d,t,b,r,i)),tabs[t][0]);
 return rows.length?notice+`<div class="tc-scroll" tabindex="0"><table><thead><tr>${labels.map(l=>'<th scope="col">'+l+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:noRows({filtered:!!Object.values(f).some(Boolean),clear:btn('clear','مسح البحث والفلاتر','x'),title:'لا حركات بعد',text:'يظهر هنا كل طلب ودفعة لهذا الوسيط.',icon:'device-mobile'});
}
const unitValue=({product,currency})=>'<bdi dir="ltr">'+E(product.price)+(currency==='SYP'?' SYP':currency==='USD'?' USD':'')+'</bdi>';
const verified=r=>['USD','SYP'].includes(r.currency)&&r.face>0;
const fresh=p=>Date.parse(p.checked_at)>Date.now()-240000;
// A service sells once its unit is proven and its pricing approved against that proof.
const sellable=(d,key)=>{const r=priceRule(d,key);return Boolean(r.rule?.enabled&&r.rule.approved&&verified(r));};
export function readiness(d){
 const p=d.pricing,account=d.providers.find(x=>x.id===d.provider_id);
 const count=Object.keys(services).filter(k=>sellable(d,k)).length;
 return [
  {ok:Boolean(account?.enabled),label:account?.enabled?'الوسيط مفعّل':'تفعيل الوسيط من «إعدادات الوسيط»'},
  {ok:fresh(p),label:fresh(p)?'أسعار المزوّد حديثة':'جلب أسعار المزوّد'},
  {ok:count>0,label:count?'خدمات جاهزة للبيع: '+number(count)+' من '+number(Object.keys(services).length):'إثبات وحدة خدمة واحدة على الأقل واعتماد تسعيرها'},
  {ok:p.dispatch===true,label:p.dispatch?'منفّذ الطلبات مجدول':'منفّذ الطلبات غير مجدول بعد'}];
}
function charging(d){
 const p=d.pricing,checks=readiness(d),done=checks.filter(c=>c.ok).length;
 const note=p.live?'تظهر الباقات المعتمدة في تطبيقات المسوّقات، ويُرسل كل طلب إلى المزوّد.':
  done===checks.length?'كل شيء جاهز. شغّل الشحن متى أردت.':'اكتمل '+number(done)+' من '+number(checks.length)+' · '+E(checks.find(c=>!c.ok).label);
 return '<div class="tc-switch'+(p.live?' tc-on':'')+'"><div><div class="tc-line"><h2>الشحن</h2>'+tag(p.live?'active':'wait',p.live?'يعمل':'متوقف')+'</div><small>'+note+'</small></div>'+
  btn('live',p.live?'إيقاف الشحن':'تشغيل الشحن',p.live?'pause':'check-circle',p.live?'':'tc-primary')+'</div>';
}
function unitLine(r){
 const u=r.unit;
 if(verified(r))return line('كل وحدة تشحن',money(r.face))+'<small>الخصم '+(r.currency==='SYP'?'بالليرة':'بالدولار')+(u?' · الإثبات يسري حتى '+longDate(u.valid_until):'')+'</small>';
 return u?'<small class="tc-warn">'+svg('warning-circle')+'انتهى الإثبات أو تغيّر اسم المنتج لدى المزوّد. يلزم إثبات الوحدة من جديد.</small>':'';
}
function pricing(d){
 const p=d.pricing;
 if(!p?.alias)return '';
 const cards=Object.keys(services).map(key=>{
  const r=priceRule(d,key),{rule,product,currency}=r;
  const active=rule?.enabled,ready=active&&d.tariffs.some(t=>t.auto&&t.provider_id===d.provider_id&&t.service===key&&t.ready&&t.enabled);
  const proven=verified(r),confirm=active&&proven&&!rule.approved;
  const status=!product?'غير متاحة':rule&&!active?'متوقفة':!proven?'بانتظار إثبات الوحدة':!rule?'غير مسعّرة':confirm?'بانتظار اعتمادك':ready?'متاحة للبيع':'الشحن متوقف';
  const details=rule?'<small>'+(currency==='SYP'?'بالليرة مباشرة':'الصرف <bdi>'+E(rule.fx)+'</bdi>')+' · الربح <bdi>'+number(rule.bps/100)+'%</bdi> · التقريب '+money(rule.step)+'</small>':'';
  const prove=product?btn('units',r.unit?'تعديل الإثبات':'إثبات الوحدة','file-text',proven?'tc-link':'',key):'';
  const price=product?btn('pricing',confirm?'مراجعة واعتماد':rule?'تعديل التسعير':'ضبط التسعير','sliders-horizontal','',key):'';
  return '<article><div class="tc-line">'+service(key)+tag(ready?'active':product?'wait':'disabled',status)+'</div>'+
   (product?line('سعر الوحدة',unitValue(r))+'<small>الكمية المتاحة من '+number(product.min)+' إلى '+number(product.max)+'</small>'+unitLine(r):'<small>يلزم تحديث الأسعار للتحقق من توفر الخدمة.</small>')+
   details+'<div class="tc-actions">'+(proven?price+prove:prove+price)+
   (active?btn('pausePricing','إيقاف','pause','tc-link',key):'')+(r.unit?btn('revokeUnits','سحب الإثبات','x','tc-link',key):'')+'</div></article>';
 }).join('');
 return charging(d)+'<div class="tc-line"><div><h2>التسعير التلقائي</h2><small>'+(p.checked_at?'آخر تحديث من المزوّد '+longDateTime(p.checked_at):'يلزم جلب أسعار الوحدات وحدود الكمية من المزوّد.')+'</small></div>'+
  btn('catalog','جلب أسعار المزوّد','arrows-clockwise')+'</div>'+
  '<div class="tc-pricing">'+cards+'</div><h2>باقات جميع الوسطاء</h2>';
}
const isoDay=ms=>new Date(ms+10800000).toISOString().slice(0,10);
function unitsForm(r,p){
 const u=r.unit,now=Date.now();
 return ['إثبات وحدة '+services[r.service],line(E(p.name)+' · <bdi>'+E(r.product.name)+'</bdi>',unitValue(r))+
  '<p>تسجيل ما ثبت من كشف المزوّد أو من تجربة تحويل: بأي عملة يُخصم من رصيدك، وكم ليرة تُشحن مقابل كل وحدة كمية.</p>'+
  sel('عملة الخصم من رصيد المزوّد','currency',{USD:'الدولار',SYP:'الليرة السورية'},u?.currency||'USD')+
  inp('قيمة الشحن بالليرة لكل وحدة','face',u?.face_per_unit??'','required inputmode="numeric" dir="ltr" maxlength="7" autocomplete="off"')+
  inp('مرجع الإثبات','evidence',u?.evidence??'','required minlength="8" maxlength="500" autocomplete="off" placeholder="رقم كشف المزوّد أو تجربة التحويل"')+
  inp('يسري الإثبات حتى','until',u?isoDay(Date.parse(u.valid_until)):isoDay(now+90*86400000),'type="date" required min="'+isoDay(now+86400000)+'" max="'+isoDay(now+365*86400000)+'"')+
  '<output aria-live="polite"></output><small>حفظ إثبات جديد يوقف باقات هذه الخدمة حتى تراجع تسعيرها وتعتمده.</small>','حفظ الإثبات'];
}
function unitsPreview(fields,r){
 const face=String(fields.face??'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
 if(!/^[1-9]\d{0,6}$/.test(face))return 'يلزم إدخال قيمة الشحن لكل وحدة لمعاينة الباقات.';
 const qs=(r.rule?.quantities??[r.product.min,1000].filter(q=>q>=r.product.min&&q<=r.product.max)).slice(0,4);
 return '<b>كل طلب يشحن</b>'+qs.map(q=>line(counted(q,'وحدة'),money(q*face))).join('');
}
function liveForm(d,p){
 const on=d.pricing.live;
 if(on)return ['إيقاف الشحن',line('الوسيط',E(p.name))+
  '<p>تختفي الباقات من تطبيقات المسوّقات فورًا. الطلبات التي لم تُرسل بعد تعود لأصحابها، والمرسلة تتابع مطابقتها مع المزوّد.</p>','إيقاف الشحن'];
 return ['تشغيل الشحن',line('الوسيط',E(p.name))+'<ul class="tc-checks">'+readiness(d).map(c=>
  '<li class="tc-'+(c.ok?'active':'disabled')+'">'+svg(c.ok?'check-circle':'warning-circle')+E(c.label)+'</li>').join('')+'</ul>'+
  '<p>تظهر الباقات المعتمدة للمسوّقات فورًا، ويُرسل كل طلب إلى المزوّد ويُخصم من رصيدك لديه.</p>','تشغيل الشحن'];
}
function pricingForm(r,p){
 const {product,rule,currency}=r;
 const decimal='required inputmode="decimal" dir="ltr" autocomplete="off"';
 const note=verified(r)?'كل وحدة تعادل '+money(r.face)+' من قيمة الشحن.':'المعاينة تفترض الدولار مؤقتًا. يلزم إثبات الوحدة من بطاقة الخدمة، ثم مراجعة التسعير واعتماده.';
 const samples=[...new Set([product.min,100,500,1000,product.max])].filter(q=>q>=product.min&&q<=product.max);
 return ['تسعير '+services[r.service],line(E(p.name)+' · سعر الوحدة',unitValue(r))+
  '<div class="tc-caution">'+svg('info')+note+'</div>'+
  (currency==='SYP'?'<small>السعر بالليرة السورية. لا يُطبق سعر صرف.</small>':inp('ليرات سورية لكل دولار','fx',rule?.fx,decimal+' maxlength="15"'))+
  '<div class="tc-fx-pair">'+inp('الربح على الكلفة %','rate',rule?rule.bps/100:'',decimal+' maxlength="7"')+
  inp(r.service.endsWith('_bill')?'التقريب للأعلى بالليرة أو مضاعفاتها':'التقريب لأقرب ليرة أو مضاعفاتها','step',rule?.step??1,'required inputmode="numeric" maxlength="6" dir="ltr"')+'</div>'+
  inp('كميات الطلب لدى المزوّد · من '+number(product.min)+' إلى '+number(product.max),'quantities',(rule?.quantities??samples).join(', '),'required maxlength="200" dir="ltr" aria-describedby="tc-qty"')+
  '<small id="tc-qty">يلزم فصل الكميات بفاصلة أو مسافة. لكل خدمة حتى 30 كمية مختلفة.</small>'+
  '<output aria-live="polite"></output><small>'+(verified(r)?'يسري التسعير على الطلبات الجديدة فقط عند تفعيل الشحن.':'يبقى الشحن متوقفًا. لن تُنشر أسعار المعاينة في التطبيقات.')+'</small>',verified(r)?'اعتماد التسعير التلقائي':'حفظ الإعدادات للمعاينة'];
}
function pricingPreview(fields,r){
 if(r.currency!=='SYP'&&!fields.fx||!fields.rate)return 'يلزم إكمال الحقول لمعاينة الكلفة والسعر والربح.';
 try{
  const {rows}=autoPrice(fields,r);
  return '<b>معاينة بالليرة السورية</b><div class="tc-prices">'+
   '<small>الكمية</small><small>الكلفة</small><small>سعر البيع</small><small>الفرق</small>'+
   rows.map(v=>'<span>'+number(v.quantity)+(verified(r)?'<small>شحن '+number(v.amount)+'</small>':'')+'</span><span>'+number(v.cost)+'</span><strong>'+number(v.price)+'</strong><span>'+number(v.profit)+'</span>').join('')+'</div>';
 }catch(e){return '<span class="tc-failed">'+E(arabicError(e))+'</span>';}
}
export function results(d,t,b,offset,limit,f={}){
 if(b&&!['orders','entries'].includes(t))return '';
 if(!d.provider_id)return nothing('يلزم البدء بإضافة وسيط وتحديد أسلوب السداد.');
 if(t==='members')return btn('invite','دعوة مستخدم','user-plus','tc-primary')+d.members.map((r,i)=>
 `<div class="tc-line"><div><strong>${E(r.name)}</strong> ${tag(r.status,label(membership,r.status))}<small><bdi>${E(r.email)}</bdi> · قراءة${r.allow_payments?' · تسجيل دفعات':''}${r.allow_phone?' · كشف الرقم':''}</small></div><div class="tc-actions">
 ${['active','invited'].includes(r.status)?btn('permissions','الصلاحيات','shield-check','',i):''}
 ${['disabled','failed','expired'].includes(r.status)?btn('invite','إعادة الدعوة','envelope','',i):btn('disable','إيقاف الوصول','pause','',i)}</div></div>`).join('');
 if(t==='tariffs')return pricing(d)+btn('tariff','إضافة باقة يدوية','plus')+'<p>جميع الوسطاء · ينطبق تغيير المزوّد على الطلبات الجديدة فقط.</p>'+d.tariffs.map((r,i)=>
 `<div class="tc-line"><div>${service(r.service)} · ${money(r.amount)} · ${E(providers(d)[r.provider_id])}<small>الكلفة ${money(r.cost)} · ${number(r.bps/100)}% · السعر ${money(r.price)} · حتى ${longDateTime(r.expires_at)}</small></div>
 <div class="tc-actions">${tag(r.ready&&r.enabled&&Date.parse(r.expires_at)>Date.now()?'active':'disabled',!r.enabled?'موقوفة':Date.parse(r.expires_at)<=Date.now()?'منتهية':r.ready?'مفعّلة':'غير مربوطة بالخادم')}${r.auto?tag('refunded','تلقائية'):btn('tariff','تعديل','pencil-simple','',i)}</div></div>`).join('');
 const total=d[t+'_total']||0;
 const auditNames={funds:'حدود رصيد المزوّد',pricing:'التسعير التلقائي',payment:'تسجيل دفعة',permissions:'تعديل الصلاحيات',disable:'إيقاف الوصول',refund:'ردّ للمستخدم',match_credit:'مطابقة الكلفة',reverse_payment:'عكس دفعة',provider:'إعداد الوسيط',tariff:'تسعير',units:'إثبات الوحدة',live:'تشغيل الشحن أو إيقافه',reveal:'كشف الرقم',invite:'دعوة',invited:'إرسال دعوة',failed:'تعذّر إرسال الدعوة',activated:'تفعيل الحساب'};
 const content=t==='audit'?d.audit.map(r=>line(label(auditNames,r.event)==='—'?E(r.event):label(auditNames,r.event),longDateTime(r.created_at)+'<small>المنفّذ '+E(r.actor_id)+' · السجل '+E(r.target_id)+'</small>')).join('')||nothing('لا توجد أحداث في الفترة.'):table(d,t,b,f);
 return content+`<div class="tc-line"><small>${counted(total,'سجل')} · صفحة ${Math.floor(offset/limit)+1}</small><div class="tc-actions">${offset?btn('prev','السابق','arrow-right'):''}${offset+limit<total?btn('next','التالي','arrow-left'):''}</div></div>`;
}

const reasons={refund:'استرداد كامل للمستخدمة',match_credit:'مطابقة ردّ كلفة الوسيط',reverse_payment:'عكس الدفعة',disable:'إيقاف الوصول'};
const numeric='type="number" required min="1" step="1" max="9999999999" inputmode="numeric"';
function receipt(r){
 const value=v=>'<bdi dir="ltr">'+E(String(v))+' '+E(r.vendor_currency)+'</bdi>';
 return (r.cost_changed?'<p role="status">'+tag('variance','اختلاف الكلفة')+' حُسب الربح على الكلفة الفعلية وبقي سعر المستخدمة ثابتًا.</p>':'')+
  line('تقدير المزوّد عند الحجز',value(r.vendor_quote))+line('إجمالي المزوّد الفعلي',value(r.vendor_total))+
  line('مصدر العملة',r.currency_from_reply?'ردّ المزوّد':'شروط الحجز')+
  (r.vendor_currency==='USD'?line('سعر الصرف عند الحجز',E(String(r.cost_fx))+' ل.س'):'')+
  line('الكلفة المقدّرة',money(r.quoted_cost))+line('تغيّر الكلفة',money(r.cost-r.quoted_cost));
}
export function detail(r,d,broker){
 const state=tag(r.status,label(statuses,r.status));
 return [service(r.service)+state,line('مرجع المزوّد',orderRef(r)),
 line('رقم الموبايل','<bdi dir="ltr" data-phone>'+phone(r)+'</bdi>'),
 !broker||d.allow_phone?btn('reveal','كشف الرقم وتسجيل الاطّلاع','eye'):'',
 !broker&&problem(r)?line('تفاصيل الحالة',problem(r)):'',
 !broker&&r.status==='reject'?line('أُعيد إلى الرصيد',money(r.price)):'',
 line(r.service.endsWith('_bill')?'مبلغ التسديد':'قيمة الباقة',money(r.amount)),line(r.status==='wait'?'الكلفة المقدّرة':'كلفة الوسيط',money(r.status==='reject'?0:r.cost)),line('وقت الطلب',longDateTime(r.created_at)),
 !broker&&r.vendor_total!=null?receipt(r):'',
 line('آخر تحديث',longDateTime(r.updated_at)),
 broker?'':line('الحساب',E(r.full_name))+line('رقم العملية',E(r.transfer_no))+line('المبلغ عند الحجز',money(r.price))+line(r.role==='captain'?'العهدة قبل العملية':'المتاح قبل الحجز',money(r.balance_before))+line(r.role==='captain'?'العهدة بعد الإضافة':'المتاح بعد الحجز',money(r.balance_after))+line('الفرق',profit(r)==null?'—':money(profit(r))),
 r.status==='refunded'?tag(r.vendor_refunded?'active':'wait',r.vendor_refunded?'طُوبقت الكلفة':'بانتظار ردّ الكلفة'):''].join('');
}
// A refund waits for the provider's credit; one that went through can only be taken back.
export function detailBar(r,broker){
 const act=(name,text,style='secondary')=>`<button type="button" class="button ${style}" data-tc="${name}"><span>${E(text)}</span></button>`;
 return recordBar({next:!broker&&r.status==='refunded'&&!r.vendor_refunded?act('match_credit',reasons.match_credit,'primary'):'',
  others:[!broker&&r.status==='accept'?act('refund',reasons.refund):''],close:act('close','إغلاق')}).footer;
}
export function formBody(a,d,r){
 const p=d.providers.find(x=>x.id===d.provider_id);
 if(a==='limits')return ['حدود رصيد المزوّد',
  inp('حدّ التنبيه بالليرة السورية','warn',r.warn,'required inputmode="decimal" maxlength="15"')+
  inp('احتياطي الإيقاف بالليرة السورية','reserve',r.reserve,'required inputmode="decimal" maxlength="15"')+
  '<small>يصلك تنبيه عند بلوغ الحدّ. يبقى الاحتياطي محفوظًا وتُعرض فقط المبالغ التي يمكن تنفيذها فوقه.</small>','حفظ الحدود'];
 if(a==='pricing')return pricingForm(r,p);
 if(a==='units')return unitsForm(r,p);
 if(a==='revokeUnits')return ['سحب إثبات الوحدة',line(service(r.service),E(p.name))+
  '<p>تتوقف باقات هذه الخدمة التلقائية فورًا. يبقى تسعيرك محفوظًا حتى تثبت الوحدة من جديد وتعتمده.</p>','سحب الإثبات'];
 if(a==='live')return liveForm(d,p);
 if(a==='pausePricing')return ['إيقاف التسعير التلقائي',line(service(r.service),E(p.name))+
  '<p>ستُزال باقات هذه الخدمة التلقائية من الطلبات الجديدة. تبقى إعداداتك محفوظة لإعادة اعتمادها لاحقًا.</p>','تأكيد الإيقاف'];
 if(a==='payment')return ['تسجيل دفعة · '+p.name,
 line('قبل الدفعة',signed(d.summary.due))+inp('المبلغ بالليرة السورية','amount','','type="number" required min="0.01" step="0.01" max="999999999999" inputmode="decimal"')+inp('ملاحظة اختيارية','note','','maxlength="300"')+
 '<output></output><small>يُسجّل الوقت تلقائيًا بتوقيت دمشق. تثبيت الدفعة يغيّر الكشف فقط، ولا يحوّل أموالًا.</small>','تثبيت الدفعة'];
 if(a==='provider')return [r?'إعدادات الوسيط':'وسيط جديد',inp('اسم الوسيط','name',r?.name,'maxlength="120" required')+
 (r?line('طريقة التسوية',r.mode==='credit'?'آجل':'مسبق'):sel('طريقة التسوية','mode',{credit:'آجل',prepaid:'دفع مسبق'})+inp('الرصيد الافتتاحي بالليرة','opening',0,'type="number" min="0" max="999999999999" required'))+
 toggle('enabled','السماح بالشحن عبر هذا الوسيط',r?.enabled)+'<small>لا يمكن تعديل الافتتاحي وطريقة التسوية بعد الحفظ. إيقاف الشحن يبقي الكشف متاحًا.</small>','حفظ الوسيط'];
 if(a==='tariff'){
  const expires=r?new Date(Date.parse(r.expires_at)+10800000).toISOString().slice(0,16):'';
  return [r?'تعديل تسعيرة الباقة':'تسعير باقة جديدة',
   (r?line(service(r.service),money(r.amount)):sel('الخدمة','service',services)+inp('قيمة الباقة بالليرة','amount','',numeric))+
   sel('الوسيط المنفّذ','provider_id',providers(d),r?.provider_id||p.id)+inp('تكلفة الوسيط بالليرة','cost',r?.cost,numeric)+
   inp('نسبة الربح على الكلفة %','rate',r?r.bps/100:'','type="number" step="0.01" min="0" max="1000" required inputmode="decimal"')+
   inp('وحدة التقريب بالليرة · للأعلى للفواتير','step',r?.step??1,'type="number" min="1" max="100000" required')+
   '<output></output>'+inp('انتهاء الاتفاق بتوقيت دمشق','expires',expires,'type="datetime-local" required')+
   toggle('enabled','تفعيل الباقة',r?.enabled)+'<small>يتطلب التفعيل اتفاقًا بالليرة السورية وربط حساب المزوّد في الخادم. لا تتغير الطلبات السابقة.</small>','حفظ التسعيرة'];
 }
 if(a==='permissions'||a==='invite')return [a==='permissions'?'تعديل الصلاحيات':'دعوة مستخدم للوسيط',
  line('الوسيط',E(p.name))+(r?line(E(r.name),'<bdi>'+E(r.email)+'</bdi>'):inp('اسم المستخدم الكامل','name','','required maxlength="100"')+inp('البريد الإلكتروني','email','','type="email" required dir="ltr" maxlength="254"'))+
  '<small>قراءة عمليات هذا الوسيط وكشفه فقط. تبقى هوية المستخدمة وأرصدتها والربح محجوبة.</small>'+
  toggle('allow_payments','تسجيل دفعات',r?.allow_payments)+toggle('allow_phone','كشف رقم الموبايل عند الطلب',r?.allow_phone)+
  (a==='invite'?'<small>يتلقى صاحب البريد رابط التفعيل لتعيين كلمة المرور بنفسه.</small>':''),a==='invite'?'إرسال الدعوة':'حفظ الصلاحيات'];
 if(a==='disable')return [reasons.disable,line(E(r.name),E(r.email))+'سيُمنع الدخول بهذا الحساب وتُلغى دعوته الحالية.','تأكيد الإيقاف'];
 return [reasons[a],a==='reverse_payment'?line('مرجع الدفعة',E(r.id))+line('المبلغ',money(r.amount))+inp('سبب العكس','note','','required maxlength="300"'):
 line('مرجع العملية',E(r.transfer_no))+line('المبلغ',money(a==='refund'?r.price:r.cost))+
 '<p>'+(a==='refund'?'سيعاد المبلغ كاملًا إلى حساب المستخدمة. تبقى كلفة الوسيط حتى مطابقة ردّه.':'التأكيد فقط بعد مطابقة ردّ الكلفة في حساب المزوّد.')+'</p>'+inp('السبب أو مرجع الإثبات','note','','required maxlength="300"'),'تأكيد'];
}
export function preview(a,fields,d,r){
 if(a==='pricing')return pricingPreview(fields,r);
 if(a==='units')return unitsPreview(fields,r);
 if(a==='payment'){
  const v=Number(fields.amount);
  if(!v)return '';
  const p=d.providers.find(x=>x.id===d.provider_id);
  return p.mode==='credit'&&v>d.summary.due?'الدفعة تتجاوز المستحق':line('بعد الدفعة',signed(d.summary.due-v));
 }
 if(a!=='tariff'||!fields.cost||!fields.rate)return '';
 const q=previewPrice(+fields.cost,Math.round(100*fields.rate),+fields.step,r?.service||fields.service);
 return q?line('قبل التقريب',money(q.raw))+line('بعد التقريب',money(q.price))+line('الربح الفعلي',money(q.profit)):'التحقق من الكلفة والتقريب';
}
// The filtered statement workbook, built by the Excel worker from plain rows (see console-excel.js).
export function buildTelecomWorkbook(Excel,{title,headers,rows}){
 const book=new Excel.Workbook();
 const sheet=book.addWorksheet(title,{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
 sheet.columns=headers.map(header=>({header,width:24}));
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
 sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF216349'}};
 sheet.addRows(rows);
 return book.xlsx.writeBuffer();
}
