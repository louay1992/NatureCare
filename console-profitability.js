import {arabicError,createLeaveGuard,tellForm,withBusy} from './console-feedback.js';
import {escapeHTML as E, number as N, resultTone, amount, fitted, share, longDate, dayKey, dayRange, counted, waitRows} from './console-model.js';
import {button,empty,icon,panelHead,noRows,clearButton} from './console-views.js';
import {excelReport} from './console-excel.js';
import {onPhone,phoneSheet,phoneSearch,phoneTools,phoneCard,phoneCards} from './console-phone-lists.js';
import {resultOf} from './console-results.js';

const ROUTE='profitability', PAGE=40;
const TABS={overview:'نظرة عامة',products:'المنتجات',orders:'الطلبات',offers:'العروض',expenses:'المصاريف',investment:'الاستثمار',quality:'المطابقة والمصادر'};
const COSTS={packaging:'تغليف وتجهيز',marketing:'تسويق',operating:'تشغيل',inventory:'مخزون',other:'أخرى',captain_expense:'مصروف كابتن معتمد',incentive:'حافز توصيل',reward_delivery:'توصيل جائزة',reward_product:'منتج جائزة',financial_reward:'مكافأة مالية',ads_overrun:'تجاوز إعلان على الشركة',exchange_fee:'أجرة تبديل على الشركة',exchange_loss:'قطعة تبديل غير مستردة'};
export const profitabilityDefaults=()=>({from:dayKey().slice(0,7)+'-01',to:dayKey(),date_basis:'delivered',search:'',product:'',category:'',province:'',area:'',warehouse:'',captain:'',team:'',source:'',fulfillment:'',offer:'',returns:'',funding:'',quality:'',profit:'',sort:'profit_desc'});
const periodText=f=>f.from&&f.to?dayRange(f.from,f.to):`${f.from?longDate(f.from):'البداية'} – ${f.to?longDate(f.to):'اليوم'}`;
const option=(id,label,v)=>`<option value="${E(id)}"${String(id)===String(v)?' selected':''}>${E(label)}</option>`;
const cash=(v,c,as)=>v==null?'<span class="profit-unknown">غير مكتمل</span>':amount(v,c,as);
// A margin of a few pieces says nothing («-2,940.8%» of five of them): it waits for ten, and its title says why.
const MARGIN_PIECES=10;
const margin=v=>share(v.margin,{base:v.qty,least:MARGIN_PIECES,why:`المبيعات قليلة: ${counted(v.qty||0,'قطعة')} فقط. تُحسب النسبة من ${counted(MARGIN_PIECES,'قطعة')} فأكثر.`});
// A result (what is left of the money): a loss in red with its minus, a profit in green, zero as any other number.
const result=(v,c)=>cash(v,c,{kind:'money-result',tone:resultTone(v)});
const select=(key,label,values,current)=>`<label>${label}<select name="${key}">${option('','الكل',current)}${values.map(v=>option(v.id,v.name,current)).join('')}</select></label>`;
const pairs=values=>values.map(([id,name])=>({id,name}));
const metric=(label,value,note,c)=>`<article class="profit-metric"><small>${label}</small>${fitted(cash(value,c))}<span>${note}</span></article>`;
const resultMetric=(label,value,note,c,main='')=>`<article class="profit-metric${main}" data-tone="${resultTone(value)}"><small>${label}</small>${fitted(result(value,c))}<span>${note}</span></article>`;
const table=(heads,rows)=>`<div class="profit-table-scroll" tabindex="0" role="region" aria-label="جدول الربحية التفصيلي"><table><thead><tr>${heads.map(h=>`<th scope="col">${h||'<span class="sr-only">الإجراءات</span>'}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const cell=v=>`<td>${v}</td>`;
const row=values=>`<tr>${values.map(cell).join('')}</tr>`;
const FILTER_LABELS={from:'من',to:'إلى',date_basis:'أساس الفترة',search:'بحث',product:'المنتج',category:'الصنف',province:'المحافظة',area:'المنطقة',warehouse:'المستودع',captain:'الكابتن',team:'الفريق',source:'المصدر',fulfillment:'التنفيذ',offer:'العروض',returns:'المرتجعات',funding:'التمويل',quality:'التكلفة',profit:'النتيجة',sort:'الترتيب'};
const VALUE_LABELS={created:'تاريخ الإنشاء',delivered:'تاريخ التسليم',marketer_app:'طلب مسوّقة',operations:'طلب مباشر',captain_sale:'بيع كابتن',personal_wallet:'شراء من الرصيد',delivery:'توصيل',shipping:'شحن',with:'نعم',without:'لا',company:'دون استحقاق مسجل',investment:'استثمار',complete:'مكتملة',missing:'ناقصة',positive:'رابح',negative:'خاسر',zero:'متعادل',profit_desc:'الأعلى ربحًا',profit_asc:'الأقل ربحًا',revenue_desc:'الأعلى إيرادًا',margin_desc:'الأعلى هامشًا',name:'الاسم'};
function filterDescription(filters,options){
 const lists={product:'products',category:'categories',province:'provinces',area:'areas',warehouse:'warehouses',captain:'captains',team:'teams'};
 return Object.entries(filters).filter(([k,v])=>v&&k!=='compare').map(([k,v])=>`${FILTER_LABELS[k]||k}: ${lists[k]?(options[lists[k]]||[]).find(x=>x.id===v)?.name||v:VALUE_LABELS[v]||v}`).join(' · ');
}


function filters(m){
 const f=m.filters,o=m.options||{},active=Object.keys(f).filter(k=>!['from','to','date_basis','sort'].includes(k)&&f[k]);
 const dates=`<label>من تاريخ<input type="date" name="from" value="${E(f.from)}"></label><label>إلى تاريخ<input type="date" name="to" value="${E(f.to)}"></label><label>أساس الفترة<select name="date_basis">${option('delivered','تاريخ التسليم',f.date_basis)}${option('created','تاريخ الإنشاء',f.date_basis)}</select></label>`;
 const choices=`${[['product','المنتج','products'],['category','الصنف','categories'],['province','المحافظة','provinces'],['area','المنطقة','areas'],['warehouse','المستودع','warehouses'],['captain','الكابتن','captains'],['team','الفريق','teams']].map(([key,label,list])=>select(key,label,(o[list]||[]).filter(v=>key!=='area'||!f.province||v.province_id===f.province),f[key])).join('')}
 ${[['source','مصدر الطلب',[['marketer_app','طلب مسوّقة'],['operations','طلب مباشر'],['captain_sale','بيع كابتن'],['personal_wallet','شراء من الرصيد']]],['fulfillment','طريقة التنفيذ',[['delivery','توصيل'],['shipping','شحن']]],['offer','العروض',[['with','مع عرض أو دعم'],['without','دون عروض']]],['returns','المرتجعات',[['with','به مرتجع'],['without','دون مرتجع']]],['funding','التمويل',[['investment','مرتبط باستحقاق استثماري'],['company','دون استحقاق استثماري مسجل']]],['quality','اكتمال البيانات',[['complete','بيانات مكتملة'],['missing','بيانات ناقصة']]],['profit','النتيجة',[['positive','رابح'],['negative','خاسر'],['zero','متعادل']]]].map(([key,label,v])=>select(key,label,pairs(v),f[key])).join('')}`;
 const sort=`<label>ترتيب النتائج<select name="sort">${[['profit_desc','الأعلى ربحًا'],['profit_asc','الأقل ربحًا'],['revenue_desc','الأعلى إيرادًا'],['margin_desc','الأعلى هامشًا'],['name','اسم المنتج']].map(([v,l])=>option(v,l,f.sort)).join('')}</select></label>`;
 const context=`<div class="profit-context"><div><b>${E(periodText(f))}</b><small>بتوقيت دمشق · حسب ${f.date_basis==='created'?'إنشاء الطلب':'تسليم الطلب'} · ${E(o.currency||'ل.س')}</small></div><div class="button-row">${button('هذا الشهر','pf-period','month','secondary')}${button('آخر 30 يومًا','pf-period','30','secondary')}${button('كل الفترة','pf-period','all','secondary')}</div></div>`;
 const draftError=m.draftError?`<p class="form-error" role="alert">${E(m.draftError)}</p>`:'';
 // A phone keeps the period and the search on the page; every other filter waits in one sheet of the same form.
 if(onPhone()){
  const on=active.filter(k=>k!=='search').length+(f.date_basis==='created'?1:0);
  const sheet=`<div class="profit-fields">${dates}${choices}${sort}</div><div class="popover-foot">${on?button('مسح الفلاتر','pf-clear','','text','x'):''}${button('حفظ الفلاتر','pf-save-view','','text')}${m.saved?button('استعادة فلاتري','pf-restore','','text'):''}<button class="button primary popover-done" type="submit" data-action="pf-apply">تطبيق الفلاتر</button></div>`;
  const tools=`<div class="pl-more">${button('تحديث الربحية','pf-refresh','','plain','arrows-clockwise')}${button(m.compareEnabled?'إيقاف المقارنة':'مقارنة الفترة السابقة','pf-compare','','plain')}${button('Excel','pf-excel','','plain','download-simple')}${button('PDF / طباعة','pf-print','','plain','file-text')}</div>`;
  return `<section class="panel profit-filter-panel is-phone">${context.replace('</b>','</b> <span class="badge amber">نتيجة تحليلية مؤقتة</span>')}<form data-profit-filters>${phoneTools(phoneSearch('name="search" maxlength="120"',f.search,'بحث المنتج أو رقم الطلب','منتج أو رقم طلب'),phoneSheet('profit-filters','الفلاتر',`${icon('sliders-horizontal')}<span>فلاتر${on?' ('+N(on)+')':''}</span>`,sheet,'filters-panel'),phoneSheet('profit-tools','أدوات الربحية',`${icon('dots-three')}<span class="sr-only">أدوات الربحية</span>`,tools))}</form>${draftError}</section>`;
 }
 return `<section class="panel profit-filter-panel">${context}
 <form data-profit-filters><div class="profit-fields"><label class="profit-search">بحث المنتج أو رقم الطلب<input type="search" name="search" maxlength="120" value="${E(f.search)}" placeholder="كتابة اسم المنتج أو رقم الطلب…"></label>${dates}</div>
 <details class="profit-filter-details"${m.filtersOpen?' open':''}><summary>فلاتر متقدمة ${active.length?`<span class="badge green">${counted(active.length,'فلتر','مفعّل')}</span>`:''}</summary><div class="profit-fields">
 ${choices}
 </div></details><div class="profit-filter-actions"><button class="button primary" type="submit" data-action="pf-apply">${icon('sliders-horizontal')} تطبيق الفلاتر</button>${button('حفظ الفلاتر','pf-save-view','','secondary')}${m.saved?button('استعادة فلاتري','pf-restore','','secondary'):''}${sort}</div></form>
 ${draftError}</section>`;
}
function productTable(m){
 const r=m.result,c=r.currency;
 const plain=v=>v==null?'غير مكتمل':N(v);
 const cards=()=>phoneCards(r.rows.map(v=>phoneCard({cls:'profit-card',open:`data-pf="product" data-id="${E(v.id)}"`,title:v.name,tag:v.missing?'<small class="profit-warning">بيانات ناقصة</small>':'',
   lines:[{html:`صافي القطع ${N(v.qty)} · الهامش ${margin(v)}${v.returned_qty?' · مرتجع '+N(v.returned_qty):''}`},{html:`الإيراد ${plain(v.revenue)} · التكلفة ${plain(v.cost)}`}],amount:result(v.profit,c),side:'النتيجة'})),'ربحية المنتجات');
 if(onPhone()&&r.rows.length&&!m.showColumns)return `<section class="panel profit-products"${resultOf(r.total,'منتج')}><h2 class="sr-only">ربحية المنتجات</h2>${cards()}
 <p class="profit-note">${counted(r.total,'منتج')} · المجاميع تشمل جميع النتائج المطابقة</p>${button('عرض التفاصيل المالية','pf-columns','','text')}
 <nav class="profit-pager" aria-label="صفحات المنتجات">${button('السابقة','pf-prev','','secondary')}<span>صفحة ${N(m.offset/PAGE+1)}</span>${button('التالية','pf-next','','secondary')}</nav></section>`;
 return `<section class="panel profit-products${m.showColumns?' profit-all-columns':''}"${r.rows.length?resultOf(r.total,'منتج'):''}>${panelHead('ربحية المنتجات',`${counted(r.total,'منتج')} · المجاميع تشمل جميع النتائج المطابقة`)}${button(m.showColumns?'إخفاء التفاصيل المالية':'عرض التفاصيل المالية','pf-columns','','secondary')}${r.rows.length?table(['#','المنتج','النتيجة','الهامش','صافي القطع','مجاني','مرتجع','إيراد الشركة','تكلفة البضاعة','غير مستردة','حصص القيادة','دعم التوصيل','الاستثمار','مصاريف منسوبة'],r.rows.map((v,i)=>row([N(m.offset+i+1),`<button class="profit-product" type="button" data-pf="product" data-id="${E(v.id)}">${E(v.name)}</button>${v.missing?'<small class="profit-warning">بيانات تاريخية ناقصة</small>':''}`,result(v.profit,c),margin(v),N(v.qty),N(v.free_qty),N(v.returned_qty),cash(v.revenue,c),cash(v.cost,c),cash(v.unrecovered_cost,c),cash(v.leadership,c),cash(v.delivery_support,c),cash(v.investment,c),cash(v.expenses,c)]))):noRows({filtered:true,clear:clearButton('pf-clear'),hint:'تُحسب الربحية من الطلبات المسلّمة في الفترة.'})}
 <nav class="profit-pager" aria-label="صفحات المنتجات">${button('السابقة','pf-prev','','secondary')}<span>صفحة ${N(m.offset/PAGE+1)}</span>${button('التالية','pf-next','','secondary')}</nav></section>`;
}
function overview(m){
 const r=m.result,t=r.totals,c=r.currency;
 const steps=[['صافي حصة الشركة',t.revenue],['تكلفة البضاعة',t.missing?null:-t.cost],['تكلفة مرتجع غير مستردة',t.missing?null:-t.unrecovered_cost],['المديرة والنائبة',-t.leadership],['دعم التوصيل',-t.delivery_support],['حصة الاستثمار',t.missing?null:-t.investment],['مصاريف منسوبة',-t.expenses]];
 return `<div class="profit-metrics">${metric('صافي إيراد الشركة',t.revenue,'بعد خصم الطلب، دون أرباح المسوّقة والمشرفة',c)}${resultMetric('مجمل ربح البضاعة',t.missing?null:t.revenue-t.cost-t.unrecovered_cost,'قبل الحصص والتنفيذ والاستثمار',c)}${resultMetric('بعد التكاليف المرتبطة',t.profit,'يشمل الاستحقاق الاستثماري المسجل',c,' profit-main')}${metric('مصاريف غير موزعة',r.unallocated,'خارج نتائج المنتجات، ضمن النطاق المتاح',c)}</div>
 ${m.comparison?`<section class="panel profit-comparison">${panelHead('مقارنة بفترة مساوية سابقة',dayRange(m.comparison.from,m.comparison.to))}<div class="profit-stat-pair"><span>فرق الإيراد <b>${result(t.revenue-m.comparison.totals.revenue,c)}</b></span><span>فرق النتيجة <b>${result(t.profit==null||m.comparison.totals.profit==null?null:t.profit-m.comparison.totals.profit,c)}</b></span></div></section>`:''}<div class="profit-overview-grid"><section class="panel profit-bridge">${panelHead('كيف تكوّنت النتيجة؟','كل بند يخصم مرة واحدة فقط')}<dl>${steps.map(([l,v])=>`<div><dt>${l}</dt><dd>${cash(v,c)}</dd></div>`).join('')}<div class="profit-final"><dt>النتيجة بعد المصاريف غير الموزعة</dt><dd>${result(t.profit==null?null:t.profit-r.unallocated,c)}</dd></div></dl><p>نتيجة تحليلية مؤقتة؛ المصاريف غير المسجلة لا تفترض صفرًا.</p></section><section class="panel profit-explanation">${panelHead('قراءة صحيحة للربح')}<p>الربح يختلف عن النقد المقبوض. تسديد الكابتن أو صرف الرصيد أو إعادة رأس مال المستثمرات لا ينشئ بيعًا أو مصروفًا جديدًا.</p><div class="profit-stat-pair"><span>خصومات البنود <b>${cash(t.line_discount,c)}</b></span><span>خصم الفاتورة <b>${cash(t.order_discount,c)}</b></span></div><p>الخصومات ظاهرة للتفسير وهي داخلة في الإيراد الصافي؛ لا تُخصم مرة ثانية.</p>${button('مراجعة اكتمال المصادر','pf-tab','quality','secondary')}</section></div>${productTable(m)}`;
}
function detailsTab(m){
 const r=m.result,c=r.currency;
 if(m.tab==='orders')return `<section class="panel">${panelHead('الطلبات المؤثرة','حتى 100 طلب؛ يلزم تضييق الفترة للوصول إلى طلب محدد. المبالغ للبنود المطابقة للفلاتر.')} ${table(['الطلب','التسليم','الإيراد','التكلفة','الاستثمار','قبل المصاريف غير المنسوبة'],r.orders.map(v=>row([`<button class="profit-product" type="button" data-pf="order" data-id="${E(v.id)}">#${E(v.order_no)}</button>`,longDate(v.at),cash(v.revenue,c),cash(v.cost,c),cash(v.investment,c),result(v.profit,c)])))}</section>`;
 if(m.tab==='offers')return `<section class="panel">${panelHead('العروض وأثرها','قيمة الهدية التجارية تختلف عن تكلفتها. تكلفة المجاني داخلة في تكلفة البضاعة. حتى 100 عرض.')} ${table(['العرض','الطلبات','خصم المنتجات','خصم الفاتورة','دعم التوصيل','القطع المجانية','تكلفة المجاني','الإيراد','النتيجة قبل المصاريف المنسوبة'],r.offers.map(v=>row([E(v.name),N(v.orders),cash(v.line_discount,c),cash(v.order_discount,c),cash(v.delivery_support,c),N(v.free_qty),cash(v.free_cost,c),cash(v.revenue,c),result(v.profit,c)])))}</section>`;
 if(m.tab==='investment')return `<section class="panel">${panelHead('الاستثمار وربحية البيع','رأس المال خارج الخصم؛ يعرض الاستحقاق المسجل دون تغيير العقود. حتى 100 بند.')} ${table(['الطلب','المنتج','صافي القطع','مرتجع','قبل الاستحقاق','الاستحقاق المرتبط','موزع','رأس المال المرتبط','رأس المال المسترد','بعد الاستحقاق','المراجعة'],r.investments.map(v=>row(['#'+E(v.order_no),E(v.product_name),N(v.qty),N(v.returned_qty),result(v.before_investment,c),cash(v.investment,c),cash(v.investment_paid,c),cash(v.investment_principal,c),cash(v.recovered_principal,c),result(v.after_investment,c),v.disputes?'استحقاق متنازع عليه':v.investment_review?'مراجعة الهدية أو المرتجع مع التخصيص':'مسجل بالمحرك'])))}</section>`;
 if(m.tab==='expenses')return `<section class="panel"${r.costs_total?resultOf(r.costs_total,'حركة'):''}>${panelHead('المصاريف ومصادرها',`${counted(r.costs_total,'حركة','مطابق')} · آخر 200 حركة؛ يلزم تضييق الفترة لعرض الباقي`)}<p class="profit-note">مصروف الكابتن المعتمد يختلف عن تحويله للإدارة. الدفعات والصرف لا تُحتسب كمصاريف إضافية.</p>${m.options.can_write?expenseForm(m):''}${table(['التاريخ','المصدر','المنتج','المبلغ','المرجع','السبب',''],r.costs.map(v=>row([longDate(v.at),E(COSTS[v.kind]||v.kind),E(v.product_name||'غير موزع'),cash(v.amount,v.currency),E(v.reference),E(v.reason),v.manual_id&&m.options.can_write?`<details${m.reversal?.id===v.manual_id?' open':''}><summary>عكس التوثيق</summary><form data-profit-reverse data-id="${E(v.manual_id)}"><label>سبب العكس<input name="reason" minlength="3" maxlength="500" required value="${E(m.reversal?.id===v.manual_id?m.reversal.reason:'')}"></label><p class="form-error" role="alert">${E(m.reversal?.id===v.manual_id?m.reversal.error||'':'')}</p><button class="button secondary" type="submit"${m.reversing===v.manual_id?' disabled aria-busy="true">جارٍ العكس…':'>تأكيد العكس'}</button></form></details>`:'من سجل المصدر'])))}</section>`;
 return `<section class="panel profit-quality">${panelHead('المطابقة ومصادر الأرقام','نتيجة مؤقتة حتى اكتمال مصادر التكاليف والمراجعة')}<dl><div><dt>بنود ناقصة بيانات تاريخية أو استثمار</dt><dd>${N(r.totals.missing)}</dd></div><div><dt>قطع مرتجعة بتكلفة غير مستردة</dt><dd>${N(r.coverage.unrecovered_units)}</dd></div><div><dt>استحقاقات استثمار متنازع عليها</dt><dd>${N(r.totals.disputes)}</dd></div><div><dt>طلبات تاريخية دون تاريخ تسليم · كل النظام</dt><dd>${N(r.coverage.missing_dates)}</dd></div><div><dt>جوائز منتجات دون تكلفة موثقة · كل النظام</dt><dd>${N(r.coverage.unknown_reward_cost)}</dd></div><div><dt>استحقاقات استثمار بعملة أو توزيع غير مكتمل</dt><dd>${N(r.coverage.investment_incomplete||0)}</dd></div><div><dt>روابط استثمار تحتاج مراجعة الهدية أو المرتجع</dt><dd>${N(r.coverage.investment_review||0)}</dd></div><div><dt>مصاريف بعملة مختلفة · خارج المجموع</dt><dd>${N(r.coverage.foreign_costs||0)}</dd></div><div><dt>قاعدة التوزيع</dt><dd>نسبي على الفاتورة الأصلية · إصدار 1</dd></div></dl><ul>${r.coverage.warnings.map(x=>`<li>${E(x)}</li>`).join('')}</ul><details><summary>تعريف المقاييس</summary><p>النتيجة = إيراد الشركة الصافي − تكلفة البضاعة − تكلفة المرتجع غير المستردة − حصص القيادة − دعم التوصيل − حصة الاستثمار − المصاريف المنسوبة. النسبة من الإيراد الصافي نفسه. لا يجمع التقرير العملات؛ المصروف بعملة أخرى يحتاج تقرير عملته.</p><p>المصاريف الحكومية والتوريد والأصول وفروق الصرف غير المكتملة تبقى ضمن نقاط المطابقة. لا يوزع مصروف مجهول النطاق على منتج افتراضيًا.</p></details></section>`;
}
function expenseForm(m){
 const d=m.expenseDraft||{};
 return `<details class="profit-expense-form"${m.expenseOpen?' open':''}><summary>توثيق مصروف إضافي للربحية</summary><p>للمصروف غير الموجود في المصادر المستوردة فقط. يوثّق التكلفة هنا، ولا ينفّذ دفعًا أو يغيّر رصيدًا.</p><form data-profit-expense><div class="profit-fields"><label>تاريخ المصروف<input type="date" name="at" required max="${dayKey()}" value="${E(d.at||dayKey())}"></label><label>المبلغ · ${E(m.options.currency)}<input name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" required value="${E(d.amount||'')}"></label>${select('category','التصنيف',pairs(Object.entries(COSTS).slice(0,5)),d.category||'')}${select('product','المنتج · فارغ لغير الموزع',m.options.products,d.product||'')}<label>مرجع المستند<input name="reference" minlength="3" maxlength="120" required value="${E(d.reference||'')}"></label><label>السبب<textarea name="reason" minlength="3" maxlength="500" required>${E(d.reason||'')}</textarea></label></div><p class="form-error" role="alert">${E(m.expenseError||'')}</p><button class="button primary" type="submit"${m.saving?' disabled':''}>${m.saving?'جارٍ التوثيق…':'اعتماد توثيق المصروف'}</button></form></details>`;
}
export function profitabilityController({backend,openOrder=()=>{},canOpenOrder=()=>false,leaveGuard=createLeaveGuard()}){
 let host,request=0,model={filters:profitabilityDefaults(),offset:0,tab:'overview',options:null,result:null,loading:false,error:'',filtersOpen:false,saved:null,expenseDraft:null};
 let expenseRequestId=null,expensePayload=null;
 // What is being written stands in the model, whatever draws the page again: the draft of an expense, and the reason of a
 // reversal with its row.
 function hold(){
  const form=host.querySelector('[data-profit-expense]'),rows=[...host.querySelectorAll('[data-profit-reverse]')],undo=rows.find(f=>f.elements.reason.value.trim());
  if(form)model.expenseDraft=Object.fromEntries(new FormData(form));
  if(rows.length)model.reversal=undo?{id:undo.dataset.id,reason:undo.elements.reason.value,error:model.reversal?.id===undo.dataset.id?model.reversal.error:''}:null;
 }
 leaveGuard.add('profitability',{dirty(){if(!host?.isConnected)return false;hold();const d=model.expenseDraft;return Boolean(model.reversal||d&&(d.amount||d.reference||d.reason));},discard(){model.expenseDraft=model.reversal=null;host.replaceChildren();}});
 function paint(){
  if(!host?.isConnected)return;
  const focused=host.contains(document.activeElement)?document.activeElement:null;
  const field=focused?.name,action=focused?.dataset.action,selectedTab=focused?.dataset.value;
  hold();
  const status=`<div class="profit-status"><span class="badge amber">نتيجة تحليلية مؤقتة</span><span>${model.result?'حتى '+longDate(model.result.as_of):'بانتظار البيانات'}</span>${button('تحديث الربحية','pf-refresh','','secondary','arrows-clockwise')}${button(model.compareEnabled?'إيقاف المقارنة':'مقارنة الفترة السابقة','pf-compare','','secondary')}<div class="grow"></div>${button('Excel','pf-excel','','secondary','download-simple')}${button('PDF / طباعة','pf-print','','secondary','file-text')}</div>`;
  host.innerHTML=`<div class="profit-workspace">${filters(model)}${onPhone()?'':status}${model.error?`<p class="error-panel" role="alert">${E(model.error)} ${button('إعادة المحاولة','pf-refresh','','secondary')}</p>`:''}${model.loading?'<p role="status" class="sr-only">جارٍ احتساب الربحية من مصادرها…</p>':''}<nav class="profit-tabs" aria-label="أقسام الربحية">${Object.entries(TABS).map(([k,v])=>`<button class="button ${model.tab===k?'primary':'plain'}" type="button" data-action="pf-tab" data-value="${k}" aria-pressed="${model.tab===k}">${v}</button>`).join('')}</nav><div class="profit-content" aria-busy="${model.loading}">${model.result?(model.tab==='overview'?overview(model):model.tab==='products'?productTable(model):detailsTab(model)):model.loading?waitRows({row:92,head:0,card:92,rows:5}):model.error?'':empty('تقرير الربحية','تظهر النتائج بعد قراءة مصادرها.')}</div></div>`;
  if(model.pending)for(const [k,v]of Object.entries(model.pending)){const input=host.querySelector(`[data-profit-filters] [name="${k}"]`);if(input)input.value=v;}
  for(const a of ['pf-prev','pf-next'])host.querySelector(`[data-action="${a}"]`)?.toggleAttribute('disabled',model.loading||(a==='pf-prev'?model.offset===0:!model.result?.has_more));
  for(const a of ['pf-excel','pf-print'])host.querySelector(`[data-action="${a}"]`)?.toggleAttribute('disabled',model.loading||model.exporting||!model.result||!!model.error);
  if(field)host.querySelector(`[name="${field}"]`)?.focus({preventScroll:true});
  else if(action){const targets=[...host.querySelectorAll('[data-action]')];targets.find(e=>e.dataset.action===action&&e.dataset.value===selectedTab)?.focus({preventScroll:true});}
 }
 async function load(){
  const seq=++request;model.loading=true;model.error='';model.result=null;model.comparison=null;paint();
  try{
   const readOptions=async()=>{
    const options=await backend.rpc('admin_profitability_options');
    if(!Array.isArray(options?.products))throw Error('تعذّر قراءة خيارات الربحية');
    return options;
   };
   const options=await (backend.reference?backend.reference('profitability',readOptions,300000):readOptions());
   if(seq!==request)return;
   model.options=options;
   const f=model.filters;let prevFilters;
   if(model.compareEnabled&&f.from&&f.to){const start=new Date(f.from+'T12:00:00Z'),end=new Date(f.to+'T12:00:00Z'),days=Math.round((end-start)/86400000)+1;const a=new Date(start);a.setUTCDate(a.getUTCDate()-days);const b=new Date(start);b.setUTCDate(b.getUTCDate()-1);prevFilters={...f,from:a.toISOString().slice(0,10),to:b.toISOString().slice(0,10),offset:0,limit:1};}
   const [r,previous]=await Promise.all([backend.rpc('admin_profitability_report',{p:{...f,offset:model.offset,limit:PAGE}}),prevFilters?backend.rpc('admin_profitability_report',{p:prevFilters}):null]);
   if(seq!==request)return;
   if(r?.schema!==1||!Array.isArray(r.rows)||!r.totals||!Array.isArray(r.orders)||!Array.isArray(r.costs)||!Array.isArray(r.offers)||!Array.isArray(r.investments)||!Array.isArray(r.coverage?.warnings))throw Error('تعذّر التحقق من نتيجة الربحية');
   if(previous&&(!previous.totals||previous.schema!==1))throw Error('تعذّر التحقق من المقارنة');
   model.result=r;model.comparison=previous?{...prevFilters,totals:previous.totals}:null;
  }catch(e){if(seq===request)model.error=arabicError(e,'تعذّر احتساب الربحية');}finally{if(seq===request){model.loading=false;paint();}}
 }
 function apply(values){model.filters={...model.filters,...values};model.pending=null;model.offset=0;model.filtersOpen=false;model.draftError='';return load();}
 async function exportReport(print=false){
  if(model.exporting||!model.result)return;
  const seq=request,exportModel=model,filtersSnapshot=JSON.stringify(model.filters);let popup;
  if(print){popup=window.open('about:blank','_blank');if(!popup){model.error='يلزم السماح بفتح نافذة الطباعة ثم إعادة المحاولة.';paint();return;}popup.document.title='تجهيز تقرير الربحية';popup.document.body.textContent='جارٍ تجهيز التقرير…';}
  model.exporting=true;paint();
  try{
   const r=await backend.rpc('admin_profitability_report',{p:{...model.filters,offset:0,limit:5000}});
   if(seq!==request||filtersSnapshot!==JSON.stringify(model.filters)||!host?.isConnected){popup?.close();return;}
   if(r.schema!==1||!Array.isArray(r.rows)||r.has_more)throw Error('النتائج أكبر من 5000 منتج. يلزم تضييق الفترة أو الفلاتر للتصدير الكامل.');
   const headers=['المنتج','صافي القطع','المجاني','المرتجع','إيراد الشركة','التكلفة','تكلفة غير مستردة','حصص القيادة','دعم التوصيل','الاستثمار','مصاريف منسوبة','النتيجة','الهامش %'];
   const keys=['name','qty','free_qty','returned_qty','revenue','cost','unrecovered_cost','leadership','delivery_support','investment','expenses','profit','margin'];
   const meta=`ربحية المنتجات · ${r.currency} · ${periodText(model.filters)} · ${model.filters.date_basis==='created'?'تاريخ الإنشاء':'تاريخ التسليم'} · نتيجة مؤقتة`;
   if(print){popup.document.documentElement.lang='ar';popup.document.documentElement.dir='rtl';popup.document.title='NatureCare · ربحية المنتجات';popup.document.head.innerHTML='<meta charset="utf-8"><style>@font-face{font-family:NCArabic;src:url("'+location.origin+'/console-assets/arabic-regular.ttf")}body{font-family:NCArabic,Arial;line-height:1.6}table{border-collapse:collapse;width:100%;font-size:10px}th,td{border:1px solid #bbb;padding:5px;text-align:right}thead{display:table-header-group}@page{size:A4 landscape;margin:12mm}tr{break-inside:avoid}</style>';popup.document.body.innerHTML=`<h1>NatureCare · ربحية المنتجات</h1><p>${E(meta)}</p><p>${E(filterDescription(model.filters,model.options))}</p>${table(headers,r.rows.map(v=>row(keys.map(k=>k==='name'?E(v.name):k==='margin'?margin(v):v[k]==null?'غير مكتمل':E(N(v[k]))))))}<p>مصاريف غير موزعة: ${cash(r.unallocated,r.currency)}</p>`;await popup.document.fonts.ready;if(seq!==request||!host?.isConnected){popup.close();return;}popup.focus();popup.print();}
   else{
    const bytes=await excelReport('profit',r,headers,keys,meta,filterDescription(model.filters,model.options));
    if(filtersSnapshot!==JSON.stringify(model.filters))return;
    if(seq!==request||!host?.isConnected)return;const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));const a=document.createElement('a');a.href=url;a.download='NatureCare-Profitability-'+dayKey()+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
  }catch(e){popup?.close();if(seq===request)model.error=arabicError(e,'تعذّر تصدير التقرير');}finally{if(model===exportModel){model.exporting=false;if(seq===request)paint();}}
 }
 function refusedReversal(id,reason,error){
  model.reversal={id,reason,error};paint();
  tellForm(host.querySelector(`[data-profit-reverse][data-id="${CSS.escape(id)}"] [role=alert]`),error);
 }
 async function submit(e){
  if(!e.target.matches('[data-profit-filters],[data-profit-expense],[data-profit-reverse]'))return;e.preventDefault();e.stopPropagation();
  const values=Object.fromEntries(new FormData(e.target));
  if(e.target.matches('[data-profit-filters]')){
   if(values.from&&values.to&&values.from>values.to){model.draftError='بداية الفترة بعد نهايتها';paint();return;}
   return apply(values);
  }
  if(e.target.matches('[data-profit-reverse]')){
   // One request from the first press, also when the tab was drawn again under it.
   if(model.reversing)return;
   const seq=request,id=e.target.dataset.id,reversed=model;model.reversing=id;
   try{
    const r=await withBusy(e.target.querySelector('[type=submit]'),()=>backend.rpc('admin_profitability_expense',{p_id:id,p:{action:'reverse',reason:values.reason.trim()}}),'جارٍ العكس…');
    if(seq!==request)return;if(r?.id!==id||r.reversed!==true)throw Error('تعذّر تأكيد عكس المصروف');
    host.querySelector(`[data-profit-reverse][data-id="${CSS.escape(id)}"]`)?.remove();model.reversal=null;return load();
   }catch(err){reversed.reversing=null;if(seq===request)refusedReversal(id,values.reason,arabicError(err,'تعذّر عكس المصروف. يمكن إعادة المحاولة.',{write:true}));}
   finally{reversed.reversing=null;}
   return;
  }
  if(model.saving)return;
  const payload=JSON.stringify(values);if(payload!==expensePayload){expenseRequestId=crypto.randomUUID();expensePayload=payload;}
  model.saving=true;model.expenseOpen=true;model.error=model.expenseError='';const seq=request,expenseModel=model;paint();
  try{const r=await backend.rpc('admin_profitability_expense',{p_id:expenseRequestId,p:values});if(seq!==request)return;if(r?.id!==expenseRequestId)throw Error('تعذّر تأكيد حفظ المصروف');if(r.reversed)throw Error('المصروف معكوس سابقًا؛ يلزم استخدام مرجع جديد لمستند جديد فقط.');model.expenseDraft=null;model.expenseOpen=false;expenseRequestId=null;expensePayload=null;host.querySelector('[data-profit-expense]')?.remove();await load();}
  catch(err){if(seq===request)model.expenseError=arabicError(err,'تعذّر توثيق المصروف. يمكن إعادة المحاولة.',{write:true});}
  finally{if(model===expenseModel){model.saving=false;paint();if(model.expenseError)tellForm(host.querySelector('[data-profit-expense] [role=alert]'),model.expenseError);}}
 }
 async function click(e){
  const b=e.target.closest('button');if(!b||!host.contains(b)||b.disabled)return;
  const a=b.dataset.action;if(!a?.startsWith('pf-')&&!b.dataset.pf)return;e.stopPropagation();
  if(a==='pf-columns'){model.showColumns=!model.showColumns;paint();return;}
  if(a==='pf-compare'){model.compareEnabled=!model.compareEnabled;return load();}
  if(a==='pf-tab'){model.tab=b.dataset.value;paint();return;}
  if(a==='pf-refresh'){backend.clearReferences?.('profitability');return load();}if(a==='pf-clear'){model.pending=null;return apply(profitabilityDefaults());}
  if(a==='pf-period'){const n=b.dataset.value;const d=new Date(dayKey()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-29);return apply({from:n==='all'?'':n==='30'?d.toISOString().slice(0,10):dayKey().slice(0,7)+'-01',to:n==='all'?'':dayKey()});}
  if(a==='pf-prev'||a==='pf-next'){model.offset+=a==='pf-prev'?-PAGE:PAGE;return load();}
  if(a==='pf-save-view'){model.saved={...model.filters,search:''};try{localStorage.setItem('nc-profit-filters-v1',JSON.stringify(model.saved));}catch{/* optional preferences */}paint();return;}
  if(a==='pf-restore'&&model.saved)return apply(model.saved);
  if(a==='pf-excel'||a==='pf-print')return exportReport(a==='pf-print');
  if(b.dataset.pf==='product'){model.tab='products';return apply({product:b.dataset.id});}
  if(b.dataset.pf==='order'){if(canOpenOrder())return openOrder(b.dataset.id);model.error='عرض تفاصيل الطلب يحتاج صلاحية قراءة الطلبات.';paint();return;}

 }
 // The filters of its list, for the keeper of every list's filters (console-filters.js).
 const listFilters={name:()=>'report',get:()=>model.filters,show:()=>apply({}),first:profitabilityDefaults,put(next){
  const f=Object.assign(model.filters,next);
  // One end of the period taken off may leave it upside down: then both go.
  if(f.from&&f.to&&f.from>f.to){const {from,to}=profitabilityDefaults();Object.assign(f,{from,to});}
 }};
 // Its page, for the update of the console (console-version.js). Not while it reads, and only a page that was turned.
 const spot={at:()=>model.offset?{offset:model.offset}:null,go({offset}){if(model.loading||!model.result)return false;model.offset=offset;void load();return true;}};
 return {listFilters,spot,mount(slot){if(host===slot)return;host=slot;host.addEventListener('click',click);host.addEventListener('submit',submit);host.addEventListener('toggle',e=>{if(e.target.matches('.profit-filter-details'))model.filtersOpen=e.target.open;},true);host.addEventListener('input',e=>{if(e.target.closest('[data-profit-filters]'))model.pending=Object.fromEntries(new FormData(e.target.form));});host.addEventListener('change',e=>{if(e.target.name==='province'){const area=host.querySelector('[name=area]');if(area){area.innerHTML=option('','الكل','')+(model.options?.areas||[]).filter(a=>!e.target.value||a.province_id===e.target.value).map(a=>option(a.id,a.name,'')).join('');area.value='';}}if(e.target.closest('[data-profit-filters]'))model.pending=Object.fromEntries(new FormData(e.target.form));});if(!model.saved)try{const saved=JSON.parse(localStorage.getItem('nc-profit-filters-v1'));if(saved&&typeof saved==='object')model.saved=Object.fromEntries(Object.keys(profitabilityDefaults()).filter(k=>typeof saved[k]==='string'&&saved[k].length<=120).map(k=>[k,saved[k]]));}catch{/* preferences are optional */}paint();if(!model.loading&&!model.error&&(!model.result||backend.hasReference&&!backend.hasReference('profitability')))void load();},reload:load,
 reset(){++request;host=null;expenseRequestId=null;expensePayload=null;model={filters:profitabilityDefaults(),offset:0,tab:'overview',options:null,result:null,loading:false,error:'',saved:null};}};
}

export async function buildProfitWorkbook(Excel,r,headers,keys,meta,description){
    const book=new Excel.Workbook(),sheet=book.addWorksheet('ربحية المنتجات',{views:[{rightToLeft:true,state:'frozen',ySplit:3}]});
    sheet.addRow([meta]);sheet.addRow(['الفلاتر',description]);sheet.addRow(headers);r.rows.forEach(v=>sheet.addRow(keys.map(k=>v[k]==null?null:k==='margin'&&Number(v.qty)<MARGIN_PIECES?'—':typeof v[k]==='string'?v[k]:Number(v[k]))));
    sheet.autoFilter={from:{row:3,column:1},to:{row:3,column:headers.length}};sheet.columns.forEach((v,i)=>{v.width=i===0?36:20;});sheet.getRow(3).font={bold:true};
    const summary=book.addWorksheet('التعريفات والمجاميع',{views:[{rightToLeft:true}]});Object.entries(r.totals).forEach(([k,v])=>summary.addRow([({products:'عدد المنتجات',qty:'صافي القطع',free_qty:'قطع مجانية',returned_qty:'مرتجع',revenue:'صافي الإيراد',cost:'التكلفة',unrecovered_cost:'تكلفة غير مستردة',leadership:'حصص القيادة',delivery_support:'دعم التوصيل',investment:'استحقاق الاستثمار',investment_paid:'الموزع من الاستثمار',expenses:'مصاريف منسوبة',missing:'بنود ناقصة',disputes:'استحقاقات متنازع عليها',line_discount:'خصومات البنود',order_discount:'خصم الفاتورة',profit:'النتيجة'})[k]||k,v]));summary.addRow(['مصاريف غير موزعة',r.unallocated]);r.coverage.warnings.forEach(w=>summary.addRow([w]));
    return book.xlsx.writeBuffer();
}
