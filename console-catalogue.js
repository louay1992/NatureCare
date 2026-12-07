// Catalogue centre: a products workspace (table or cards, status counts, filters, bulk actions), marketing
// collections and categories, and the product studio (basics, content, media, pricing, publishing with readiness,
// relations, history) with a live phone preview of what the marketer will see.
// Automatic rankings (docs/offers-variants-plan.ar.md, phase 1; admin_catalogue since 20261207010000): «وصل حديثاً» and
// «الأكثر طلباً» as tags, a filter (visible on desktop, in the filters sheet on phones) and a settings sheet whose live
// preview reads the products already loaded. The server stays the only judge of the ranks it sends.
import {escapeHTML as E,number as N,money as M,date,lookup} from './console-model.js';
import {dropZone} from './console-ui.js';
import {icon,button,badge,empty} from './console-views.js';
import {investStudioPanel} from './console-invest-product.js';

export const PRODUCT_STATUS={published:['منشور','delivered'],published_issues:['منشور مع نواقص','noanswer'],draft:['مسودة','closed'],stopped:['موقوف البيع','cancelled'],archived:['مؤرشف','returned']};
export const COLLECTION_STATUS={draft:['مسودة','closed'],scheduled:['مجدولة','assigned'],active:['نشطة','delivered'],ended:['منتهية','cancelled']};
export const ISSUES={archived:['المنتج مؤرشف','publish','archived'],name:['اسم المنتج','basics','name'],category:['صنف فعال','basics','category_id'],price:['سعر البيع','pricing','price'],
 cost:['تكلفة الشركة','pricing','cost'],limit:['الحد الأعلى للقطع في الطلب','pricing','max_order_qty'],profit_cap:['سقف إضافة المسوّقة','pricing','profit_cap'],
 cover:['صورة غلاف','media',''],media:['وسائط سليمة','media',''],content:['ملخص أو وصف','content','summary']};
const ROLES=[['','—'],['card','غلاف البطاقة'],['detail','صورة تفصيلية'],['video_cover','غلاف فيديو']];
const KINDS=[['image','صورة'],['video','فيديو'],['spin360','360° بإطارات'],['panorama','بانوراما']];
export const blankCatalogue=()=>({data:null,loading:false,error:'',programme:false,view:'table',tab:'products',filters:{search:'',status:'',category:'',collection:'',issue:'',tag:'',rank:''},selected:[],popover:null,rankPulse:false});
const pill=(meta,key)=>{const [label,tone]=meta[key]||[key,'closed'];return `<span class="status-pill s-${tone}"><i></i>${E(label)}</span>`;};
const thumbOf=p=>{const m=(p.media||[]).find(x=>x.role==='card'&&x.kind==='image')||(p.media||[]).find(x=>x.kind==='image')||(p.media||[]).find(x=>x.kind==='spin360');return m?(m.thumb_url||m.url||m.frames?.[0]):'';};
const available=p=>Number(p.stock?.on_hand||0)-Number(p.stock?.reserved||0);

// «وصل حديثاً» lists the newest first publication first; «الأكثر طلباً» lists by rank (both sorts keep ties in order).
export function filteredProducts(c,f){
 const q=(f.search||'').trim().toLowerCase();
 const rows=(c?.products||[]).filter(p=>(!q||(p.name+' '+(p.tags||[]).join(' ')+' '+(p.category||'')+' '+(p.barcode||'')).toLowerCase().includes(q))
  &&(!f.status||p.status===f.status)&&(!f.category||p.category_id===f.category)&&(!f.collection||(p.collections||[]).includes(f.collection))
  &&(!f.issue||(f.issue==='any'?p.issues.length>0:p.issues.includes(f.issue)))&&(!f.tag||(p.tags||[]).includes(f.tag))
  &&(!f.rank||(f.rank==='fresh'?p.fresh===true:rankOf(p)!=null)));
 if(f.rank==='popular')rows.sort((a,b)=>rankOf(a)-rankOf(b));
 if(f.rank==='fresh')rows.sort((a,b)=>(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0));
 return rows;
}

// ---- Automatic rankings ----
// Whether any filter other than the ranking narrows the list.
const q=f=>!!((f.search||'').trim()||f.status||f.category||f.collection||f.issue||f.tag);
const rankOf=p=>Number.isSafeInteger(p?.popular_rank)&&p.popular_rank>0?p.popular_rank:null;
const onSale=p=>p.active!==false&&!!p.app_published&&!p.archived_at;
const DAY_FORMAT=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',day:'numeric',month:'long',year:'numeric'});
const day=v=>{const t=typeof v==='number'?v:Date.parse(v);return Number.isFinite(t)?DAY_FORMAT.format(new Date(t)):'';};
const DAY_MS=864e5;
// Arabic counting: «منتج واحد»، «منتجان» (or «منتجين» after a word that governs it)، «5 منتجات»، «12 منتجاً».
const productCount=(n,dual='منتجان')=>{const r=n%100;return n===1?'منتج واحد':n===2?dual:r>=3&&r<=10?N(n)+' منتجات':r>=11?N(n)+' منتجاً':N(n)+' منتج';};
const lastDays=n=>{const r=n%100;return n===1?'آخر يوم':n===2?'آخر يومين':r>=3&&r<=10?`آخر ${N(n)} أيام`:r>=11?`آخر ${N(n)} يوماً`:`آخر ${N(n)} يوم`;};
const names=(list,max=4)=>list.slice(0,max).map(p=>p.name).join('، ')+(list.length>max?` و${productCount(list.length-max)} غيرها`:'');
// The tags a row or card carries: the best seller in gold first, then «جديد», as the marketer app orders them.
function rankTags(p,pulse=false){
 const rank=rankOf(p),tags=[];
 if(rank!=null)tags.push(`<span class="rank-tag popular" title="${E('المرتبة '+rank+' بين الأكثر طلباً من المنتجات المعروضة للبيع')}">${icon('chart-line-up')}<span>الأكثر طلباً</span> <b class="rank-no"><span class="sr-only">المرتبة </span>${N(rank)}</b></span>`);
 if(p.fresh===true)tags.push(`<span class="rank-tag fresh" title="${E('أول نشر '+day(p.published_at))}">${icon('plant')}<span>جديد</span></span>`);
 return tags.length?`<span class="rank-tags${pulse?' pulse':''}">${tags.join('')}</span>`:'';
}
export const RANK_LIMITS={new_days:[1,365,'أيام «وصل حديثاً» بين 1 و365'],popular_days:[1,365,'أيام «الأكثر طلباً» بين 1 و365'],popular_count:[2,50,'عدد منتجات «الأكثر طلباً» بين 2 و50']};
// The first field out of range, with the server's own message for it, or null.
export function rankingsProblem(values){
 for(const [name,[min,max,message]] of Object.entries(RANK_LIMITS)){const v=values[name];if(!Number.isInteger(v)||v<min||v>max)return {field:name,message};}
 return null;
}
// The field a server message is about (the messages of admin_save_catalogue_rankings), or '' for the whole form.
export const rankingsField=message=>/عدد منتجات/.test(message)?'popular_count':/أيام «وصل حديثاً»/.test(message)?'new_days':/أيام «الأكثر طلباً»/.test(message)?'popular_days':'';
// What the windows being typed would show now, from the products already loaded: «وصل حديثاً» from the first publication
// of the products on sale; «الأكثر طلباً» from their net 30-day sales when the window is 30 days (otherwise the server
// counts it on save).
export function rankingsPreview(c,values,now=Date.now()){
 const products=(c?.products||[]).filter(onSale),out={};
 const nd=values.new_days,pd=values.popular_days,pc=values.popular_count;
 if(rankingsProblem({...values,popular_days:1,popular_count:2})?.field==='new_days')out.fresh='<b>يظهر الأثر هنا مع عدد أيام صالح.</b><small>من 1 إلى 365 يوماً.</small>';
 else{
  const cutoff=now-nd*DAY_MS,list=products.filter(p=>Date.parse(p.published_at)>cutoff).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at));
  out.fresh=`<b>${list.length?`سيظهر الآن: ${productCount(list.length)} في «وصل حديثاً»`:'لن يظهر الآن أي منتج في «وصل حديثاً»'}</b><small>المنشورة أول مرة منذ ${E(day(cutoff))}${list.length?' · '+E(names(list)):''}</small>`;
 }
 const bad=rankingsProblem({new_days:1,popular_days:pd,popular_count:pc});
 if(bad)out.popular=`<b>يظهر الأثر هنا مع قيم صالحة.</b><small>${bad.field==='popular_count'?'من 2 إلى 50 منتجاً.':'من 1 إلى 365 يوماً.'}</small>`;
 else if(pd===30){
  const list=products.filter(p=>Number(p.sold_30d)>0).sort((a,b)=>Number(b.sold_30d)-Number(a.sold_30d)).slice(0,pc);
  out.popular=`<b>أعلى ${productCount(pc,'منتجين')} في «الأكثر طلباً»</b><small>${list.length?`يظهر الآن ${productCount(list.length)}: ${E(names(list))}`:'لا قطع مسلّمة في آخر 30 يوماً بعد؛ تمتلئ القائمة مع أول تسليم.'}</small>`;
 }
 else out.popular=`<b>أعلى ${productCount(pc,'منتجين')} في «الأكثر طلباً»</b><small>بالقطع المسلّمة في ${lastDays(pd)} بعد خصم المرتجع، ويُعاد الترتيب على الخادم فور الحفظ.</small>`;
 return out;
}
// The settings sheet: three numbers, each with its rule and the live effect beside it; Enter saves on desktop.
export function rankingsSheet(c,canSave){
 const r=c.rankings,lock=canSave?'':'readonly';
 const num=(name,label,help)=>{const [min,max]=RANK_LIMITS[name];return `<label class="field rank-field"><span>${label}</span><input name="${name}" type="number" inputmode="numeric" enterkeyhint="done" min="${min}" max="${max}" step="1" required value="${E(r[name])}" aria-describedby="rk-${name}-help rk-${name}-error" ${lock}><small class="field-help" id="rk-${name}-help">${help}</small><small class="field-error" id="rk-${name}-error" role="alert"></small></label>`;};
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · الكتالوج</span><h2 id="sheet-title">إعداد التصنيفات</h2><p>صفّان يملؤهما النظام تلقائياً في رئيسية المنتجات بتطبيق المسوّقة.</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="rankings-form" class="rankings-form" novalidate aria-busy="false"><div class="sheet-body">
  <fieldset class="rank-group fresh"><legend>${icon('plant')}<span>«وصل حديثاً»</span></legend>
   <p class="rank-group-note">تاريخ أول نشر ثابت: لا يتغير بالإخفاء وإعادة النشر.</p>
   <div class="rank-fields">${num('new_days','مدة شارة «جديد» بالأيام','من 1 إلى 365 يوماً.')}</div>
   <output class="rank-preview" data-rank-preview="fresh" for="new_days"></output></fieldset>
  <fieldset class="rank-group popular"><legend>${icon('chart-line-up')}<span>«الأكثر طلباً»</span></legend>
   <p class="rank-group-note">من المنتجات المعروضة للبيع، بالقطع المسلّمة بعد خصم المرتجع؛ الملغى وغير المسلّم لا يُحسب.</p>
   <div class="rank-fields">${num('popular_days','فترة الاحتساب بالأيام','من 1 إلى 365 يوماً.')}
   ${num('popular_count','عدد المنتجات','من 2 إلى 50 منتجاً.')}</div>
   <output class="rank-preview" data-rank-preview="popular" for="popular_days popular_count"></output></fieldset>
  <p class="info-note">${icon('shield-check')} ترى المسوّقة المرتبة وشارة «جديد» فقط، ولا ترى أرقام المبيعات ولا التواريخ.</p>
  ${canSave?'':`<p class="info-note">${icon('eye')} للاطلاع فقط: حسابك يقرأ الكتالوج ولا يعدّله.</p>`}
  <p class="form-error" data-rankings-error role="alert"></p>
 </div>
 <footer class="sheet-footer">${button('إلغاء','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ الإعداد</span></button></footer></form>`;
}
// The ranking facts in the studio's publish tab: the first publication and the place among the best sellers.
function rankFacts(p,r,id){
 if(!r||!id)return '';
 const at=Date.parse(p.published_at),until=at+r.new_days*DAY_MS,rank=rankOf(p);
 const published=Number.isFinite(at)?`${E(day(at))}<small>${until>Date.now()?'تحمل شارة «جديد» حتى '+E(day(until)):'خرج من «وصل حديثاً» في '+E(day(until))}</small>`
  :'لم يُنشر بعد<small>يُسجَّل التاريخ عند أول نشر، ويبقى ثابتاً بعد الإخفاء وإعادة النشر.</small>';
 const place=rank!=null?`المرتبة ${N(rank)} من ${N(r.popular_count)}`:onSale(p)?'خارج القائمة الآن':'لا يدخل الترتيب ما دام غير معروض للبيع';
 return `<section class="wide rank-facts" data-rank-facts aria-label="التصنيف التلقائي"><h3>التصنيف التلقائي</h3><dl>
  <div><dt>${icon('plant')} أول نشر</dt><dd>${published}</dd></div>
  <div><dt>${icon('chart-line-up')} «الأكثر طلباً»</dt><dd>${place}<small title="القطع المسلّمة في آخر 30 يوماً بعد خصم المرتجع">صافي بيع 30 يوماً: ${N(p.sold_30d||0)}</small></dd></div></dl></section>`;
}
const select=(key,label,options,value)=>`<label class="field compact"><span>${E(label)}</span><select data-cat-filter="${key}">${options.map(([v,l])=>`<option value="${E(v)}" ${String(v)===String(value??'')?'selected':''}>${E(l)}</option>`).join('')}</select></label>`;
const popover=(name,st,summary,panel,cls='',title='')=>`<details class="popover ${cls}" data-popover="${name}" ${st.popover===name?'open':''}><summary${title?` title="${E(title)}"`:''}>${summary}</summary><div class="popover-panel ${name}-panel">${panel}</div></details>`;

function productRow(p,d,selected,pulse){
 const thumb=thumbOf(p),avail=available(p),cols=(p.collections||[]).length;
 return `<tr class="product-row" data-row-product="${E(p.id)}">
  <td class="select-cell"><input type="checkbox" data-select-product="${E(p.id)}" ${selected?'checked':''} aria-label="تحديد ${E(p.name)}"></td>
  <td class="thumb-cell">${thumb?`<img src="${E(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="thumb-empty">${icon('image')}</span>`}</td>
  <td><button type="button" class="record-link" data-action="edit" data-value="product:${E(p.id)}"><b class="clip">${E(p.name)}</b></button><small class="clip">${E(p.sales_unit||'قطعة')}${(p.tags||[]).length?' · '+E(p.tags.slice(0,3).join('، ')):''}</small>${rankTags(p,pulse)}</td>
  <td><span class="clip">${E(p.category||'بلا صنف')}</span>${cols?`<small>${N(cols)} مجموعة</small>`:''}</td>
  <td><b class="amount">${M(p.price)}</b>${p.price_usd!=null?`<small dir="ltr">$${E(p.price_usd)}${p.manual_prices?'':' · آلي'}</small>`:''}</td>
  <td><span class="amount">${M(p.cost)}</span><small>${p.marketer_profit_cap!=null?'سقف '+E(p.marketer_profit_cap)+'%':'بلا سقف'}</small></td>
  <td>${p.max_order_qty?N(p.max_order_qty):'—'}</td>
  <td><b class="${avail<=0?'stock-out':avail<5?'stock-low':''}">${N(avail)}</b><small title="القطع المسلّمة في آخر 30 يوماً بعد خصم المرتجع">صافي بيع 30 يوماً: ${N(p.sold_30d||0)}</small></td>
  <td>${p.issues.length?`<span class="readiness bad" title="${E(p.issues.map(i=>(ISSUES[i]||[i])[0]).join('، '))}">${N(p.issues.length)} ناقص</span>`:'<span class="readiness ok">جاهز</span>'}</td>
  <td>${pill(PRODUCT_STATUS,p.status)}</td>
  <td class="row-actions">${button('تعديل','edit','product:'+p.id,'text')}</td></tr>`;
}
function productCard(p,index,pulse){
 const thumb=thumbOf(p);
 return `<article class="product-card" style="--index:${Math.min(index,6)}"><button type="button" class="product-image" data-action="edit" data-value="product:${E(p.id)}" aria-label="تعديل ${E(p.name)}">${thumb?`<img src="${E(thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="product-placeholder">${icon('leaf')}</span>`}<span class="card-status">${pill(PRODUCT_STATUS,p.status)}</span></button>
  <div class="product-content"><small>${E(p.category||'بلا صنف')}</small><h2>${E(p.name)}</h2>${rankTags(p,pulse)}<div class="product-pricing"><strong>${M(p.price)}</strong><small>${p.issues.length?N(p.issues.length)+' ناقص':'جاهز للنشر'}</small></div></div></article>`;
}

export function cataloguePage(s){
 const d=s.data,st=s.catalogue||blankCatalogue(),c=st.data,f=st.filters;
 const products=c?.products||[],collections=c?.collections||[];
 const counts=Object.fromEntries(Object.keys(PRODUCT_STATUS).map(k=>[k,products.filter(p=>p.status===k).length]));
 const tabs=`<div class="segmented compact-tabs" role="tablist" aria-label="أقسام الكتالوج">${[['products','المنتجات',products.length],['collections','المجموعات التسويقية',collections.length],['categories','الأصناف',d.categories.length]].map(([k,l,n])=>
  `<button type="button" role="tab" aria-selected="${st.tab===k}" class="button ${st.tab===k?'selected':'plain'}" data-action="cat-tab" data-value="${k}"><span>${E(l)}</span> <b class="count-label">${N(n)}</b></button>`).join('')}</div>`;
 let body='',tools='',action='',rankBar='';
 if(!c&&st.error)body=`<p class="form-error padded" role="alert">${E(st.error)} ${button('إعادة المحاولة','cat-reload','','text')}</p>`;
 else if(!c)body='<p class="padded" role="status">جارٍ تحميل الكتالوج…</p>';
 else if(st.tab==='products'){
  const rows=filteredProducts(c,f),selected=new Set(st.selected);
  const statusPanel=`<div class="popover-sheet-head"><b>حالة المنتج</b>${button('تم','popover-close','','text')}</div><div class="order-facets" role="group" aria-label="حالة المنتج"><button type="button" class="facet-row ${f.status?'':'selected'}" data-action="cat-status" data-value=""><span>كل المنتجات</span><b>${N(products.length)}</b></button>${Object.entries(PRODUCT_STATUS).map(([k,[l]])=>`<button type="button" class="facet-row ${f.status===k?'selected':''}" data-action="cat-status" data-value="${k}"><span>${E(l)}</span><b>${N(counts[k])}</b></button>`).join('')}</div>`;
  // «تصنيف تلقائي»: one choice drawn twice, a segmented row under the bar on desktop and rows in the filters sheet on
  // phones (CSS shows one); each is its own radio group, so the visible one keeps the arrow keys.
  const r=c.rankings,pulse=st.rankPulse&&!st.loading;
  const rankChoice=where=>`<fieldset class="rank-switch"><legend class="sr-only">تصنيف تلقائي</legend><span class="rank-label" aria-hidden="true">تصنيف تلقائي</span><div class="rank-options">${[['','الكل',products.length,'squares-four'],['fresh','وصل حديثاً',products.filter(p=>p.fresh===true).length,'plant'],['popular','الأكثر طلباً',products.filter(p=>rankOf(p)!=null).length,'chart-line-up']]
   .map(([v,l,n,i])=>`<label class="rank-option ${v||'all'}"><input type="radio" name="cat-rank-${where}" value="${v}" data-cat-filter="rank" ${(f.rank||'')===v?'checked':''}>${icon(i)}<span>${E(l)}</span><b>${N(n)}</b></label>`).join('')}</div></fieldset>`;
  const rankNote=r?`<p class="rank-note">«وصل حديثاً»: أول نشر في ${E(lastDays(r.new_days))} · «الأكثر طلباً»: أعلى ${N(r.popular_count)} بالقطع المسلّمة في ${E(lastDays(r.popular_days))} بعد المرتجع</p>`:'';
  const rankSettings=r?button('إعداد التصنيفات','cat-rankings','','text','faders'):'';
  rankBar=r?`<div class="rank-bar">${rankChoice('bar')}${rankNote}${rankSettings}</div>`:'';
  const filtersPanel=`<div class="popover-sheet-head"><b>تصفية المنتجات</b>${button('تم','popover-close','','text')}</div>
   ${r?`<section class="rank-in-sheet">${rankChoice('sheet')}<div class="rank-sheet-foot">${rankNote}${rankSettings}</div></section>`:''}
   ${select('category','الصنف',[['','كل الأصناف'],...d.categories.map(x=>[x.id,x.name])],f.category)}${select('collection','المجموعة التسويقية',[['','كل المجموعات'],...collections.map(x=>[x.id,x.name])],f.collection)}
   ${select('issue','الجاهزية',[['','الكل'],['any','فيها نواقص'],...Object.entries(ISSUES).map(([k,[l]])=>[k,'ينقصها: '+l])],f.issue)}${select('tag','الوسم',[['','كل الوسوم'],...(c.tags||[]).map(t=>[t,t])],f.tag)}
   <div class="popover-foot">${button('مسح الفلاتر','cat-filters-reset','','text')}<button type="button" class="button primary popover-done" data-action="popover-close">عرض النتائج (${N(rows.length)})</button></div>`;
  // The count on the filters button: on phones the ranking choice is one of the sheet's filters.
  const active=['category','collection','issue','tag'].filter(k=>f[k]).length,inSheet=active+(r&&f.rank?1:0);
  tools=`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-cat-filter="search" aria-label="ابحث باسم المنتج أو وسمه" placeholder="اسم، وسم، صنف…" value="${E(f.search)}"></label>
   ${popover('cat-status',st,`${icon('stack')}<span>${E(f.status?PRODUCT_STATUS[f.status][0]:'كل الحالات')}</span>${counts.published_issues?`<b class="attn" title="منشور مع نواقص">${N(counts.published_issues)}</b>`:''}${icon('caret-down')}`,statusPanel)}
   ${popover('cat-filters',st,`${icon('sliders-horizontal')}<span>فلاتر<span class="count-wide">${active?' ('+N(active)+')':''}</span><span class="count-narrow">${inSheet?' ('+N(inSheet)+')':''}</span></span>`,filtersPanel)}
   <span class="view-toggle" role="group" aria-label="طريقة العرض">${button('جدول','cat-view','table',st.view==='table'?'selected':'plain','list')}${button('بطاقات','cat-view','cards',st.view==='cards'?'selected':'plain','squares-four')}</span>`;
  action=button('منتج جديد','edit','new-product','primary','plus');
  const bulk=selected.size?`<div class="bulk-bar" role="region" aria-label="إجراءات جماعية"><b>${N(selected.size)} محدد</b>
   ${button('نشر','cat-bulk','publish','secondary')}${button('إخفاء من التطبيق','cat-bulk','unpublish','secondary')}${button('إيقاف البيع','cat-bulk','stop','secondary')}${button('استئناف البيع','cat-bulk','resume','secondary')}${button('أرشفة','cat-bulk','archive','secondary')}${button('إلغاء الأرشفة','cat-bulk','unarchive','secondary')}
   <label class="filter-control"><span class="sr-only">نقل إلى صنف</span><select data-cat-bulk="set_category"><option value="">نقل إلى صنف…</option>${d.categories.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>
   <label class="filter-control"><span class="sr-only">إضافة إلى مجموعة</span><select data-cat-bulk="add_collection"><option value="">إضافة إلى مجموعة…</option>${collections.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>
   <label class="filter-control"><span class="sr-only">إزالة من مجموعة</span><select data-cat-bulk="remove_collection"><option value="">إزالة من مجموعة…</option>${collections.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>
   ${button('إلغاء التحديد','cat-select-none','','text')}</div>`:'';
  const all=rows.length&&rows.every(p=>selected.has(p.id));
  // An empty ranking says what fills it, so an empty list never reads as a fault.
  const rankEmpty=r&&f.rank&&!rows.length&&!q(f)?(f.rank==='fresh'?empty('لا منتجات في «وصل حديثاً» الآن','يظهر هنا كل منتج معروض للبيع نُشر أول مرة في '+lastDays(r.new_days)+'.','','','plant')
   :empty('لا منتجات في «الأكثر طلباً» الآن','تمتلئ القائمة بالقطع المسلّمة في '+lastDays(r.popular_days)+' بعد خصم المرتجع.','','','chart-line-up')):'';
  body=bulk+(!rows.length?rankEmpty||empty('لا توجد منتجات مطابقة',products.length?'غيّر البحث أو الفلاتر.':'أضف أول منتج.',products.length?'':'edit','منتج جديد','leaf')
   :st.view==='cards'?`<section class="product-grid padded-grid">${rows.map((p,i)=>productCard(p,i,pulse)).join('')}</section>`
   :`<div class="table-scroll"><table class="catalogue-table"><thead><tr><th class="select-cell"><input type="checkbox" data-select-all ${all?'checked':''} aria-label="تحديد كل المنتجات المعروضة"></th><th><span class="sr-only">الصورة</span></th><th>المنتج</th><th>الصنف</th><th>السعر</th><th>التكلفة والسقف</th><th>حد الطلب</th><th>المتاح</th><th>الجاهزية</th><th>الحالة</th><th></th></tr></thead><tbody>${rows.map(p=>productRow(p,d,selected.has(p.id),pulse)).join('')}</tbody></table></div>
   <div class="table-caption">${N(rows.length)} من ${N(products.length)} منتج · ${N(counts.published)} منشور · ${N(counts.published_issues)} منشور مع نواقص · ${N(counts.draft)} مسودة</div>`);
 }else if(st.tab==='collections'){
  action=button('مجموعة جديدة','edit','collection','primary','plus');
  body=collections.length?`<div class="table-scroll"><table class="catalogue-table"><thead><tr><th>المجموعة</th><th>النوع</th><th>الحالة</th><th>الفترة</th><th>المنتجات</th><th>الترتيب</th><th></th></tr></thead><tbody>${collections.map(x=>`<tr>
   <td><button type="button" class="record-link" data-action="edit" data-value="collection:${E(x.id)}"><b>${E(x.name)}</b></button><small class="clip">${E(x.description||'')}</small></td>
   <td>${x.kind==='campaign'?badge('حملة','amber'):badge('اختيارات الإدارة','blue')}</td><td>${pill(COLLECTION_STATUS,x.status)}</td>
   <td><small>${x.starts_at?'من '+date(x.starts_at):'بلا بداية'}</small><small>${x.ends_at?'حتى '+date(x.ends_at):'بلا نهاية'}</small></td>
   <td>${N((x.product_ids||[]).length)}</td><td>${N(x.position)}</td><td class="row-actions">${button('تعديل','edit','collection:'+x.id,'text')}${button('حذف','collection-delete',x.id,'text')}</td></tr>`).join('')}</tbody></table></div>`
   :empty('لا توجد مجموعات تسويقية','المجموعة تعرض منتجات معاً لسبب: اختيارات الإدارة أو حملة بفترة محددة. المنتج يبقى بهوية ومخزون واحد.','edit','مجموعة جديدة','star-four');
  body=`<p class="info-note padded-note">${icon('shield-check')} الصنف يجيب «ما نوع المنتج؟» والمجموعة تجيب «لماذا نعرض هذه المنتجات معاً؟». تظهر المجموعة النشطة في تطبيق المسوّقة بمنتجاتها المنشورة فقط وبالترتيب المحدد.</p>`+body;
 }else{
  action=button('صنف جديد','edit','category','primary','plus');
  body=d.categories.length?`<div class="table-scroll"><table class="catalogue-table"><thead><tr><th>الصنف</th><th>المنتجات</th><th>المنشور</th><th>الترتيب</th><th>الحالة</th><th></th></tr></thead><tbody>${d.categories.map(x=>{const ps=products.filter(p=>p.category_id===x.id);return `<tr>
   <td><button type="button" class="record-link" data-action="edit" data-value="category:${E(x.id)}"><b>${E(x.name)}</b></button><small class="clip">${E(x.description||'')}</small></td><td>${N(ps.length)}</td><td>${N(ps.filter(p=>p.status==='published'||p.status==='published_issues').length)}</td><td>${N(x.position)}</td>
   <td>${x.active?badge('فعال','green'):badge('متوقف','gray')}</td><td class="row-actions">${button('تعديل','edit','category:'+x.id,'text')}</td></tr>`;}).join('')}</tbody></table></div>`
   :empty('لا توجد أصناف','الصنف نوع المنتج الدائم، مثل العناية بالبشرة أو الشعر.','edit','صنف جديد','leaf');
 }
 const programme=st.programme?button('NatureCare Plus','sales-programme','','plain','gift'):'';
 const bar=`<div class="orders-bar"><h1 class="orders-title">الكتالوج</h1>${tabs}${tools}<span class="orders-bar-end">${st.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}${popover('cat-apps',st,`${icon('image')}<span>واجهة التطبيقات</span>${icon('caret-down')}`,`<div style="display:grid;gap:4px">${programme}${button('إعلانات التطبيقات','marketer-home-cards','','plain','image')}${button('شعارات التطبيقات','app-logos','','plain','star-four')}${button('الأجواء الموسمية','ambience','','plain','sun')}</div>`,'end')}${action}</span></div>`;
 return `<section class="panel orders-panel catalogue-panel">${bar}${rankBar}${body}</section>`;
}

// ---- Product studio ----
const field=(name,label,value='',type='text',attrs='',help='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${E(value??'')}" ${attrs}>${help?`<small class="field-help">${E(help)}</small>`:''}</label>`;
const area=(name,label,value='',rows=3,attrs='',help='')=>`<label class="field wide"><span>${label}</span><textarea name="${name}" rows="${rows}" ${attrs}>${E(value??'')}</textarea>${help?`<small class="field-help">${E(help)}</small>`:''}</label>`;
const check=(name,label,on,help='')=>`<label class="check-field"><input type="checkbox" name="${name}" ${on?'checked':''}><span>${label}${help?`<small>${E(help)}</small>`:''}</span></label>`;
export function studioMediaRow(m={}){
 const preview=m.kind==='video'?`<span class="media-thumb">${icon('video')}</span>`:(m.thumb_url||m.url||m.frames?.[0])?`<img class="media-thumb" src="${E(m.thumb_url||m.url||m.frames?.[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="media-thumb">${icon('image')}</span>`;
 const meta=[m.width&&m.height?`${m.width}×${m.height}`:'',m.bytes?Math.round(m.bytes/1024)+' ك.ب':'',m.mime||''].filter(Boolean).join(' · ');
 return `<fieldset class="media-editor-row studio-media" data-thumb="${E(m.thumb_url||'')}" data-width="${E(m.width||'')}" data-height="${E(m.height||'')}" data-bytes="${E(m.bytes||'')}" data-mime="${E(m.mime||'')}"><legend>وسيط</legend>
  <div class="media-preview">${preview}<small>${E(meta)}${m.shared?` · مستخدم في ${N(m.shared)} منتج آخر`:''}</small></div>
  <label class="field compact"><span>النوع</span><select name="media_kind">${KINDS.map(([k,l])=>`<option value="${k}" ${m.kind===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field compact"><span>الدور</span><select name="media_role">${ROLES.map(([k,l])=>`<option value="${k}" ${(m.role||'')===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field wide"><span>رابط الملف، أو روابط إطارات 360° (8 إلى 120) كل رابط بسطر</span><textarea name="media_source" dir="ltr" rows="2" placeholder="https://…">${E(m.kind==='spin360'?(m.frames||[]).join('\n'):m.url||'')}</textarea></label>
  <div class="field"><span>ملف من الجهاز</span>${dropZone({name:'media_file',label:'ملف الوسيط من الجهاز',accept:'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm',title:'اسحب صورة أو فيديو',hint:'JPG أو PNG أو WebP أو AVIF أو MP4 أو WebM حتى 50 ميغابايت',compact:true})}</div>
  <label class="field"><span>نص بديل للصورة</span><input name="media_alt" value="${E(m.alt||'')}" maxlength="200"></label>
  <div class="media-row-actions">${button('تقديم','media-up','','icon-button','arrow-up-right')}${button('تأخير','media-down','','icon-button','arrow-left')}${button('إزالة الوسيط','media-remove','','text','x')}</div></fieldset>`;
}
export const STUDIO_TABS=[['basics','الأساسيات'],['content','المحتوى'],['media','الوسائط'],['pricing','التسعير والحدود'],['publish','العرض والنشر'],['relations','العلاقات'],['invest','الاستثمار'],['history','السجل']];
export function productStudio(kind,id,d,c){
 const p=(c?.products||[]).find(x=>x.id===id)||d.products.find(x=>x.id===id)||{};
 const media=p.media||d.media.filter(m=>m.product_id===id);
 const amount='required min="0" step="0.01" max="9999999999.99"',points='required min="0" step="1" max="2147483647"';
 const others=(c?.products||d.products).filter(x=>x.id!==id&&!x.archived_at);
 const multi=(name,label,ids)=>`<label class="field wide"><span>${label}</span><select name="${name}" multiple size="6">${others.map(x=>`<option value="${E(x.id)}" ${(ids||[]).includes(x.id)?'selected':''}>${E(x.name)}</option>`).join('')}</select><small class="field-help">اضغط مع Ctrl أو ⌘ لاختيار أكثر من منتج. تظهر للمسوّقة فقط إن كانت منشورة.</small></label>`;
 const panels={
  basics:field('name','اسم المنتج',p.name,'text','required maxlength="240"')
   +field('barcode','الباركود',p.barcode||'','text','maxlength="64" dir="ltr" autocomplete="off" spellcheck="false" inputmode="text"','اختياري. الرقم المطبوع تحت خطوط الباركود على العبوة (4 إلى 64 رقماً أو حرفاً لاتينياً)؛ يمسحه الكابتن ليجد المنتج. لكل منتج باركود واحد لا يتكرر.')
   +`<label class="field"><span>الصنف</span><select name="category_id"><option value="">اختر الصنف</option>${d.categories.map(x=>`<option value="${E(x.id)}" ${x.id===p.category_id?'selected':''}>${E(x.name)}${x.active?'':' · متوقف'}</option>`).join('')}</select><small class="field-help">نوع المنتج الدائم. للعرض المؤقت استخدم المجموعات التسويقية.</small></label>`
   +field('sales_unit','وحدة البيع',p.sales_unit||'قطعة','text','required maxlength="60"')
   +field('tags','الوسوم',(p.tags||[]).join('، '),'text','maxlength="600" list="tag-options"','افصل بين الوسوم بفاصلة. تساعد البحث والتصفية دون إنشاء أصناف مكررة.')
   +`<datalist id="tag-options">${(c?.tags||[]).map(t=>`<option value="${E(t)}">`).join('')}</datalist>`
   +`<fieldset class="wide collections-pick"><legend>المجموعات التسويقية</legend>${(c?.collections||[]).map(x=>`<label class="check-field"><input type="checkbox" name="collection_ids" value="${E(x.id)}" ${(p.collections||[]).includes(x.id)?'checked':''}><span>${E(x.name)} ${pill(COLLECTION_STATUS,x.status)}</span></label>`).join('')||'<p class="muted">لا توجد مجموعات بعد.</p>'}</fieldset>`,
  content:area('summary','الملخص (يظهر في البطاقة)',p.summary,2,'maxlength="300"','جملة أو جملتان صادقتان عن المنتج.')
   +area('description','الوصف التفصيلي',p.description,4,'maxlength="5000"')
   +area('usage','طريقة الاستخدام',p.usage,3,'maxlength="3000"')
   +area('ingredients','المكونات',p.ingredients,3,'maxlength="3000"')
   +area('warnings','التنبيهات المعتمدة',p.warnings,2,'maxlength="2000"','اكتب ما هو معتمد فقط. لا ادعاءات صحية أو نتائج أو تقييمات غير موثقة.'),
  media:`<section class="wide media-editor"><div class="panel-head"><div><h3>مكتبة وسائط المنتج</h3><p>اختر غلاف البطاقة، ورتّب الوسائط كما تظهر في التطبيق. تُنشأ صورة مصغرة لكل صورة تلقائياً.</p></div><span class="button-row">${button('إضافة وسيط','media-add','','secondary','plus')}</span></div>${dropZone({id:'media-multi',multiple:true,label:'رفع عدة صور أو فيديوهات',accept:'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm',title:'اسحب عدة صور أو فيديوهات إلى هنا',hint:'يُنشأ لكل ملف وسيط جديد بترتيب الإفلات، مع صورة مصغرة.',icon:'image'})}<div id="media-rows">${media.map(studioMediaRow).join('')}</div><div id="media-progress" role="status"></div></section>`,
  pricing:field('price','سعر البيع للإدارة (ل.س)',p.price,'number',amount,'سعر المنتج قبل أي إضافات. تُضاف عليه نسبة المشرفة ثم ربح المسوّقة.')
   +field('price_usd','سعر البيع ($)',p.price_usd,'number',id&&p.price_usd==null?amount.replace('required ',''):amount)
   +field('cost','تكلفة الشركة (ل.س)',p.cost,'number',amount,'لا تظهر للمسوّقة. تُستخدم في الربحية.')
   +field('cost_usd','تكلفة الشركة ($)',p.cost_usd,'number',id&&p.cost_usd==null?amount.replace('required ',''):amount)
   +field('profit_cap','سقف إضافة المسوّقة (%)',p.marketer_profit_cap,'number','min="0" max="1000" step="0.01"','أعلى ربح تضيفه المسوّقة على سعرها، كنسبة منه.')
   +field('max_order_qty','الحد الأعلى للقطع في الطلب الواحد',p.max_order_qty,'number',(id&&p.max_order_qty==null?'':'required ')+'min="1" max="10000" step="1"')
   +field('marketer_points','نقاط المسوّقة لكل قطعة',p.marketer_points??0,'number',points)
   +field('supervisor_points','نقاط المشرفة لكل قطعة',p.supervisor_points??0,'number',points)
   +(id&&p.price_usd!=null&&!p.manual_prices?check('fx','تحديث سعر الليرة تلقائياً بحسب سعر الصرف',true,'يعاد احتساب السعر بالليرة عند تغيير سعر الصرف من الإعدادات.'):'')
   +`<p class="info-note wide">${icon('shield-check')} تغيير السعر يسري على الطلبات الجديدة فقط؛ الطلبات الحالية تحتفظ بأسعارها وحصصها المحفوظة.</p>`,
  publish:`<div class="wide readiness-box" id="readiness"></div>`+rankFacts(p,c?.rankings,id)
   +check('published','نشر المنتج في تطبيق المسوّقة',p.app_published,'يمكن الحفظ كمسودة مع نواقص. المنتج المنشور مع نواقص يظهر هنا بحالة «منشور مع نواقص».')
   +check('archived','أرشفة المنتج',!!p.archived_at,'يبقى المنتج في سجل الطلبات ولا يُنشر. الأرشفة تلغي النشر.')
   +(id?`<p class="wide">الحالة الحالية: ${pill(PRODUCT_STATUS,p.status||'draft')} ${p.active===false?'· موقوف البيع':''}</p><div class="button-row wrap">${p.active===false?button('استئناف البيع','cat-one','resume:'+id,'secondary'):button('إيقاف البيع مؤقتاً','cat-one','stop:'+id,'secondary')}</div>`:''),
  relations:multi('complement_ids','منتجات مكملة (تُقترح مع هذا المنتج)',p.complements)+multi('alternative_ids','منتجات بديلة (عند عدم توفره)',p.alternatives),
  // «الاستثمار بهذا المنتج»: read and saved on its own calls (console-invest-product.js); none of its fields has a name.
  invest:investStudioPanel(id),
  history:`<div class="wide" id="product-history">${id?'<p class="muted">افتح هذا التبويب لعرض سجل التغييرات.</p>':'<p class="muted">يظهر السجل بعد أول حفظ.</p>'}</div>`
 };
 const title=id?'ملف المنتج · '+(p.name||''):'منتج جديد';
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · الكتالوج</span><h2 id="sheet-title">${E(title)}</h2><p>${id?pill(PRODUCT_STATUS,p.status||'draft'):''} ${id?'آخر تحديث '+date(p.updated_at||p.created_at):''}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="editor" class="product-studio" data-kind="${kind}" data-id="${E(id||'')}"${c?.rankings?` data-new-days="${E(c.rankings.new_days)}" data-published-at="${E(p.published_at||'')}" data-popular-rank="${E(rankOf(p)??'')}" data-sale-stopped="${p.active===false}"`:''}><div class="studio-layout"><div class="studio-main">
  <div class="studio-tabs" role="tablist" aria-label="أقسام ملف المنتج">${STUDIO_TABS.map(([k,l],i)=>`<button type="button" role="tab" class="studio-tab ${i===0?'active':''}" data-action="studio-tab" data-value="${k}" aria-selected="${i===0}"><span>${E(l)}</span>${k==='publish'?'<b class="attn" id="readiness-count" hidden></b>':''}</button>`).join('')}</div>
  ${STUDIO_TABS.map(([k],i)=>`<section class="studio-panel form-grid" data-panel="${k}" ${i===0?'':'hidden'}>${panels[k]}</section>`).join('')}
  <div id="form-error" class="form-error" role="alert"></div></div>
  <aside class="studio-preview" aria-label="معاينة الهاتف"><div class="preview-switch">${button('البطاقة','preview-mode','card','selected')}${button('التفاصيل','preview-mode','detail','plain')}</div><div id="phone-preview" class="phone-frame" data-mode="card"></div><p class="muted">معاينة تقريبية لما تراه المسوّقة. السعر يتبع نسبة فريقها.</p></aside></div>
  <footer class="sheet-footer">${button('إلغاء','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>${id?'حفظ التغييرات':'إنشاء المنتج'}</span></button></footer></form>`;
}
// What the form currently says is missing (same codes as the server).
export function studioIssues(form,d){
 const v=n=>form.elements[n]?.value?.trim()??'',issues=[];
 if(form.elements.archived?.checked)issues.push('archived');
 if(!v('name'))issues.push('name');
 const cat=d.categories.find(x=>x.id===v('category_id'));if(!cat||!cat.active)issues.push('category');
 if(!(Number(v('price'))>0))issues.push('price');
 if(v('cost')==='')issues.push('cost');
 if(v('max_order_qty')==='')issues.push('limit');
 if(v('profit_cap')==='')issues.push('profit_cap');
 const rows=[...form.querySelectorAll('.studio-media')];
 if(!rows.some(r=>{const k=r.querySelector('[name=media_kind]').value;return (k==='image'||k==='spin360')&&(r.querySelector('[name=media_source]').value.trim()||r.querySelector('[name=media_file]').files.length||r.dataset.pending);}))issues.push('cover');
 if(!v('summary')&&!v('description'))issues.push('content');
 return issues;
}
export function readinessView(issues){
 return issues.length?`<h3>${N(issues.length)} نقاط قبل النشر الكامل</h3><ul class="issue-list">${issues.map(i=>{const [label,tab,fieldName]=ISSUES[i]||[i,'basics',''];return `<li><span>${icon('warning-circle')} ${E(label)}</span>${button('إصلاح','studio-fix',tab+':'+fieldName,'text')}</li>`;}).join('')}</ul>`
  :`<h3>${icon('check-circle')} المنتج جاهز للنشر</h3><p class="muted">كل الحقول المطلوبة مكتملة.</p>`;
}
// The tags the marketer will see on the product (apps/marketer rankingTags): the best seller in gold, with its place for
// the first three only, then «جديد». Published from this form: a product never published becomes new on first publish.
function previewRankTags(form){
 const ds=form.dataset;
 if(!ds.newDays||!form.elements.published?.checked||form.elements.archived?.checked||ds.saleStopped==='true')return '<div class="phone-rank"></div>';
 const rank=Number(ds.popularRank)||0,at=Date.parse(ds.publishedAt),fresh=!Number.isFinite(at)||at>Date.now()-Number(ds.newDays)*DAY_MS,tags=[];
 if(rank)tags.push(`<span class="popular">الأكثر طلباً${rank<=3?` <b class="rank-no"><span class="sr-only">المرتبة </span>${N(rank)}</b>`:''}</span>`);
 if(fresh)tags.push('<span class="fresh">جديد</span>');
 return `<div class="phone-rank">${tags.join('')}</div>`;
}
// A phone-sized preview from the current form values.
export function phonePreview(form,d,mode,pendingUrl){
 const v=n=>form.elements[n]?.value?.trim()??'';
 const rankTagsHtml=previewRankTags(form);
 const rows=[...form.querySelectorAll('.studio-media')];
 const pick=rows.find(r=>r.querySelector('[name=media_role]').value==='card')||rows.find(r=>r.querySelector('[name=media_kind]').value==='image');
 const cover=pick?(pendingUrl(pick)||pick.dataset.thumb||pick.querySelector('[name=media_source]').value.trim().split(/\n/)[0]):'';
 const price=Number(v('price'))||0,min=Number(d.settings?.supervisor_min||0),max=Number(d.settings?.supervisor_max||0),cap=Number(v('profit_cap'))||0;
 const low=price*(1+min/100),high=price*(1+max/100);
 const tags=v('tags').split(/[,،]/).map(t=>t.trim()).filter(Boolean).slice(0,4);
 const img=cover?`<img src="${E(cover)}" alt="" referrerpolicy="no-referrer">`:`<span class="phone-placeholder">${icon('image')}<small>بلا غلاف</small></span>`;
 const cardOf=tags=>`<div class="phone-card">${img}<div>${tags}<b>${E(v('name')||'اسم المنتج')}</b><small>${E(v('summary')||'')}</small><strong>${price?M(low)+(max>min?' – '+M(high):''):'—'}</strong><small>ربحك حتى ${cap?E(cap)+'%':'—'} · ${E(v('sales_unit')||'قطعة')}</small></div></div>`;
 const card=cardOf(rankTagsHtml);
 const section=(t,x)=>x?`<h4>${E(t)}</h4><p>${E(x)}</p>`:'';
 const detail=`<div class="phone-detail">${img}${rankTagsHtml}<b>${E(v('name')||'اسم المنتج')}</b>${tags.length?`<div class="phone-tags">${tags.map(t=>`<span>${E(t)}</span>`).join('')}</div>`:''}<strong>${price?M(low)+(max>min?' – '+M(high):''):'—'}</strong>${section('',v('summary'))}${section('التفاصيل',v('description'))}${section('طريقة الاستخدام',v('usage'))}${section('المكونات',v('ingredients'))}${section('تنبيهات',v('warnings'))}<small>الحد في الطلب: ${E(v('max_order_qty')||'—')}</small></div>`;
 return `<div class="phone-screen"><div class="phone-bar"><span>NatureCare</span><small>${mode==='detail'?'تفاصيل المنتج':'الكتالوج'}</small></div>${mode==='detail'?detail:card+cardOf('').replace('phone-card','phone-card ghost')}</div>`;
}
const ACTION={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'حذف'},KIND={products:'المنتج',product_media:'وسيط',product_collection_items:'مجموعة',product_relations:'منتج مرتبط'};
const FIELDS={name:'الاسم',price:'السعر',price_usd:'السعر بالدولار',cost:'التكلفة',cost_usd:'التكلفة بالدولار',category_id:'الصنف',description:'الوصف',summary:'الملخص',usage:'طريقة الاستخدام',ingredients:'المكونات',
 warnings:'التنبيهات',tags:'الوسوم',app_published:'النشر',archived_at:'الأرشفة',active:'البيع',max_order_qty:'حد الطلب',marketer_profit_cap:'سقف الإضافة',sales_unit:'الوحدة',barcode:'الباركود',manual_prices:'التسعير الآلي',marketer_points:'نقاط المسوّقة',supervisor_points:'نقاط المشرفة'};
export function historyView(rows){
 if(!rows?.length)return '<p class="muted">لا توجد تغييرات مسجلة.</p>';
 return `<div class="table-scroll"><table class="catalogue-table"><thead><tr><th>الوقت</th><th>بواسطة</th><th>التغيير</th></tr></thead><tbody>${rows.map(r=>`<tr><td><small>${date(r.at)}</small></td><td>${E(r.actor||'—')}</td><td>${E((ACTION[r.action]||r.action)+' '+(KIND[r.kind]||r.kind))}${r.collection?' · '+E(r.collection):''}${r.fields?.length?`<small>${E(r.fields.map(f=>FIELDS[f]||f).join('، '))}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- Collection editor ----
export function collectionForm(id,d,c){
 const x=(c?.collections||[]).find(y=>y.id===id)||{kind:'curated',active:false,position:0,product_ids:[]};
 const products=c?.products||[],chosen=(x.product_ids||[]).map(pid=>products.find(p=>p.id===pid)).filter(Boolean);
 const local=v=>v?new Date(new Date(v).getTime()-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
 const item=p=>`<li class="col-item" data-product="${E(p.id)}"><span>${E(p.name)} ${pill(PRODUCT_STATUS,p.status)}</span><span class="button-row">${button('أعلى','col-up','','icon-button','arrow-up-right')}${button('أسفل','col-down','','icon-button','arrow-left')}${button('إزالة','col-remove','','text','x')}</span></li>`;
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · الكتالوج</span><h2 id="sheet-title">${id?'تعديل المجموعة':'مجموعة تسويقية جديدة'}</h2></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="editor" data-kind="collection" data-id="${E(id||'')}"><div class="sheet-body"><div class="form-grid">
  ${field('name','اسم المجموعة',x.name,'text','required maxlength="120"')}
  <label class="field"><span>النوع</span><select name="kind"><option value="curated" ${x.kind==='curated'?'selected':''}>اختيارات الإدارة</option><option value="campaign" ${x.kind==='campaign'?'selected':''}>حملة بفترة</option></select></label>
  ${area('description','وصف قصير',x.description,2,'maxlength="500"')}
  ${field('starts_at','تبدأ',local(x.starts_at),'datetime-local','','فارغ: تبدأ عند التفعيل.')}${field('ends_at','تنتهي',local(x.ends_at),'datetime-local','','فارغ: بلا نهاية.')}
  ${field('position','ترتيب الظهور',x.position??0,'number','min="0" step="1"')}
  <div class="field"><span>صورة الغلاف</span>${dropZone({name:'cover_file',label:'صورة الغلاف',accept:'image/jpeg,image/png,image/webp,image/avif',title:'اسحب صورة الغلاف',hint:'JPG أو PNG أو WebP أو AVIF',compact:true,icon:'image'})}<input type="hidden" name="cover_url" value="${E(x.cover_url||'')}">${x.cover_url?`<img class="media-thumb" src="${E(x.cover_url)}" alt="" referrerpolicy="no-referrer">`:''}</div>
  ${check('active','تفعيل المجموعة',x.active,'المجموعة المفعّلة تظهر للمسوّقة خلال فترتها فقط، وبمنتجاتها المنشورة فقط.')}
  <fieldset class="wide"><legend>منتجات المجموعة بترتيب العرض</legend><ol id="col-items" class="col-items">${chosen.map(item).join('')}</ol>
   <label class="field"><span>إضافة منتج</span><select id="col-add"><option value="">اختر منتجاً لإضافته…</option>${products.filter(p=>!p.archived_at).map(p=>`<option value="${E(p.id)}" data-status="${E(p.status)}">${E(p.name)}</option>`).join('')}</select></label></fieldset>
 </div><p class="info-note">${icon('shield-check')} لا عدّادات ندرة وهمية ولا شارات «الأكثر مبيعاً» دون بيانات. الحملة تعرض منتجاتها بأسعارها المحفوظة على الخادم.</p><div id="form-error" class="form-error" role="alert"></div></div>
 <footer class="sheet-footer">${button('إلغاء','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ المجموعة</span></button></footer></form>`;
}
export function collectionItem(p){return `<li class="col-item" data-product="${E(p.id)}"><span>${E(p.name)} ${pill(PRODUCT_STATUS,p.status)}</span><span class="button-row">${button('أعلى','col-up','','icon-button','arrow-up-right')}${button('أسفل','col-down','','icon-button','arrow-left')}${button('إزالة','col-remove','','text','x')}</span></li>`;}

// ---- Media checks: the real type from the first bytes, size, dimensions, and a small WebP thumbnail ----
const SIGNATURES=[['image/jpeg',b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff],['image/png',b=>b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47],
 ['image/webp',b=>b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50],
 ['image/avif',b=>String.fromCharCode(...b.slice(4,12))==='ftypavif'||String.fromCharCode(...b.slice(4,12))==='ftypavis'],
 ['video/mp4',b=>String.fromCharCode(...b.slice(4,8))==='ftyp'],['video/webm',b=>b[0]===0x1a&&b[1]===0x45&&b[2]===0xdf&&b[3]===0xa3]];
export async function inspectMedia(file){
 if(!file.size||file.size>50*1024*1024)throw Error('حجم الملف '+file.name+' أكبر من 50 ميغابايت أو فارغ.');
 const head=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const real=(SIGNATURES.find(([,test])=>test(head))||[])[0];
 if(!real)throw Error('الملف '+file.name+' ليس صورة أو فيديو مدعوماً (JPEG، PNG، WebP، AVIF، MP4، WebM).');
 const info={mime:real,bytes:file.size,kind:real.startsWith('video/')?'video':'image'};
 if(info.kind==='image'){
  const bitmap=await createImageBitmap(file).catch(()=>null);
  if(!bitmap)throw Error('تعذر قراءة الصورة '+file.name+'.');
  info.width=bitmap.width;info.height=bitmap.height;
  if(Math.max(info.width,info.height)<300)info.warning='الصورة صغيرة ('+info.width+'×'+info.height+')؛ يُفضّل 800 بكسل على الأقل.';
  const scale=Math.min(1,480/Math.max(info.width,info.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(info.width*scale));canvas.height=Math.max(1,Math.round(info.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const blob=await new Promise(r=>canvas.toBlob(r,'image/webp',0.82));
  if(blob)info.thumb=new File([blob],'thumb.webp',{type:'image/webp'});
 }
 return info;
}
