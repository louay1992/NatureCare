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
// offers: the list of time-limited discounts (admin_offers), read on its own call beside the catalogue; `saved` marks the
// offer just saved or changed, so its row lights up briefly wherever the list is drawn next; `enter` lets the list
// arrive with a short movement once (opening the tab, or the first answer after loading), never on every repaint.
export const blankOffers=()=>({list:null,loading:false,error:'',saved:null,enter:false});
export const blankCatalogue=()=>({data:null,loading:false,error:'',programme:false,view:'table',tab:'products',filters:{search:'',status:'',category:'',collection:'',issue:'',tag:'',rank:'',offerStatus:'',offerSearch:''},selected:[],popover:null,rankPulse:false,offers:blankOffers()});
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
 // The live offer first: the one solid gold tag, as the marketer app draws it.
 if(p.offer)tags.push(offerTag(p.offer));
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
  <td>${p.offer?`<b class="amount offer-now">${M(p.offer.admin_price)}</b><small class="offer-was"><s>${M(p.price)}</s><span class="sr-only"> قبل العرض</span></small>`:`<b class="amount">${M(p.price)}</b>${p.price_usd!=null?`<small dir="ltr">$${E(p.price_usd)}${p.manual_prices?'':' · آلي'}</small>`:''}`}</td>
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
  <div class="product-content"><small>${E(p.category||'بلا صنف')}</small><h2>${E(p.name)}</h2>${rankTags(p,pulse)}<div class="product-pricing"><strong${p.offer?' class="offer-now"':''}>${M(p.offer?p.offer.admin_price:p.price)}${p.offer?`<s class="offer-was">${M(p.price)}</s>`:''}</strong><small>${p.issues.length?N(p.issues.length)+' ناقص':'جاهز للنشر'}</small></div></div></article>`;
}

export function cataloguePage(s){
 const d=s.data,st=s.catalogue||blankCatalogue(),c=st.data,f=st.filters;
 const products=c?.products||[],collections=c?.collections||[];
 const counts=Object.fromEntries(Object.keys(PRODUCT_STATUS).map(k=>[k,products.filter(p=>p.status===k).length]));
 const offerList=st.offers?.list;
 const tabs=`<div class="segmented compact-tabs" role="tablist" aria-label="أقسام الكتالوج">${[['products','المنتجات',products.length],['collections','المجموعات التسويقية',collections.length],['categories','الأصناف',d.categories.length],['offers','العروض',offerList?offerList.length:st.offers?.error?'—':null]].map(([k,l,n])=>
  `<button type="button" role="tab" aria-selected="${st.tab===k}" class="button ${st.tab===k?'selected':'plain'}" data-action="cat-tab" data-value="${k}">${k==='offers'?icon('ticket'):''}<span>${E(l)}</span> <b class="count-label">${n==null?'…':typeof n==='string'?n:N(n)}</b></button>`).join('')}</div>`;
 let body='',tools='',action='',rankBar='';
 // The offers read their own list, so they draw (and fail) on their own, whatever the catalogue's own read did.
 if(st.tab==='offers')({body,tools,action,bar:rankBar}=offersWorkspace(s,st,c,d));
 else if(!c&&st.error)body=`<p class="form-error padded" role="alert">${E(st.error)} ${button('إعادة المحاولة','cat-reload','','text')}</p>`;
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
 const busy=st.tab==='offers'?st.offers?.loading&&st.offers.list:st.loading;
 const bar=`<div class="orders-bar"><h1 class="orders-title">الكتالوج</h1>${tabs}${tools}<span class="orders-bar-end">${busy?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}${popover('cat-apps',st,`${icon('image')}<span>واجهة التطبيقات</span>${icon('caret-down')}`,`<div style="display:grid;gap:4px">${programme}${button('إعلانات التطبيقات','marketer-home-cards','','plain','image')}${button('شعارات التطبيقات','app-logos','','plain','star-four')}${button('الأجواء الموسمية','ambience','','plain','sun')}</div>`,'end')}${action}</span></div>`;
 return `<section class="panel orders-panel catalogue-panel">${bar}${rankBar}${body}</section>`;
}

// ---- Offers: time-limited discounts (docs/offers-engine.ar.md; migration 20261207020000, section 12) ----
// The server prices every offer, derives its status and usage and checks each field with an Arabic message; the console
// draws the list, the editor and the preview the server returns, and never prices an offer itself. A discount reads as
// the marketer app says it (packages/naturecare-ui/src/offer.ts): «−15%» in one left-to-right run, or «خصم 5,000».
// Gold is the 10%: the solid offer tag and the discount seal carry it; status keeps the console's pills.
export const OFFER_STATUS={active:['فعّال','delivered'],scheduled:['مجدول','assigned'],draft:['مسودة','closed'],ended:['منتهٍ','returned']};
const OFFER_ICON={'':'squares-four',active:'check-circle',scheduled:'calendar-blank',draft:'note-pencil',ended:'clock-counter-clockwise'};
export const OFFER_SCOPES=[['products','منتجات محددة','leaf'],['category','صنف','stack'],['collection','مجموعة','star-four'],['all','كل المنتجات','squares-four']];
const SCOPE_ICON=Object.fromEntries(OFFER_SCOPES.map(([k,,i])=>[k,i]));
// Lists read in the business's time zone like the rest of the console; the form reads the browser's own clock, as its
// datetime-local fields do, so what it echoes under them is what was typed.
const STAMP_DAY=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',day:'numeric',month:'long'}),STAMP_TIME=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',hour:'numeric',minute:'2-digit'});
const LOCAL_STAMP=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'});
const stamp=v=>{const t=Date.parse(v);return Number.isFinite(t)?`${STAMP_DAY.format(new Date(t))}، ${STAMP_TIME.format(new Date(t))}`:'';};
const localStamp=t=>Number.isFinite(t)?LOCAL_STAMP.format(new Date(t)):'';
// Arabic counting with Latin digits: [one, two, 3–10, 11–99, hundreds].
const count=(n,[one,two,few,many,unit])=>{const r=n%100;return n===1?one:n===2?two:r>=3&&r<=10?`${N(n)} ${few}`:r>=11?`${N(n)} ${many}`:`${N(n)} ${unit}`;};
const DAYS=['يوم','يومين','أيام','يوماً','يوم'],HOURS=['ساعة','ساعتين','ساعات','ساعة','ساعة'];
const ORDERS=['طلب واحد','طلبان','طلبات','طلباً','طلب'],PIECES=['قطعة واحدة','قطعتان','قطع','قطعة','قطعة'];
const PRODUCTS=['منتج واحد','منتجان','منتجات','منتجاً','منتج'];
const span=ms=>{const h=ms/36e5;return h<1?'أقل من ساعة':h<24?count(Math.round(h),HOURS):count(Math.max(1,Math.round(ms/DAY_MS)),DAYS);};
// «−15%» or «خصم 5,000»: as text (titles, toasts, the screen reader) and as markup that keeps the minus in front.
// A free-piece offer (1+1, a gift: a later phase) reads as what it gives, never as an empty discount.
const freePieces=o=>!!o?.kind&&o.kind!=='discount';
export const discountText=o=>freePieces(o)?(o.kind==='bundle'?`${N(o.buy_qty)}+${N(o.get_qty)}`:'هدية'):o?.discount_type==='percent'?`−${N(o.discount_value)}%`:`خصم ${N(o?.discount_value)}`;
const discountHtml=o=>freePieces(o)?(o.kind==='bundle'?`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi>`:'<span>هدية</span>'):o?.discount_type==='percent'?`<bdi dir="ltr">−${N(o.discount_value)}%</bdi>`:`<span>خصم <bdi dir="ltr">${N(o?.discount_value)}</bdi></span>`;
const discountSpoken=o=>freePieces(o)?`اشترِ ${N(o.buy_qty)} واحصل على ${N(o.get_qty)} ${o.kind==='bundle'?'مجاناً':'هدية'}`:o?.discount_type==='percent'?`خصم ${N(o.discount_value)} بالمئة`:`خصم ${N(o?.discount_value)} ليرة`;
// The live offer on a product (admin_catalogue): a solid gold tag with the discount; its title, end and both prices for
// the administration in the tooltip.
function offerTag(o){
 const tip=`عرض «${o.title}»${o.ends_at?' حتى '+stamp(o.ends_at):' بلا نهاية'} · سعر الإدارة ${M(o.admin_price)} بدل ${M(o.regular_admin_price)}`;
 return `<span class="offer-tag" title="${E(tip)}">${icon('ticket')}<span>عرض</span> ${discountHtml(o)}<span class="sr-only"> (${E(discountSpoken(o))}) ${E(o.title)}</span></span>`;
}
// When an offer starts or ends, as one short line.
function offerWhen(o,now){
 const start=Date.parse(o.starts_at),end=Date.parse(o.ends_at);
 if(o.status==='active')return Number.isFinite(end)?'ينتهي بعد '+span(end-now):'مستمر بلا نهاية';
 if(o.status==='scheduled')return 'يبدأ بعد '+span(start-now);
 if(o.status==='ended')return Number.isFinite(end)?'انتهى قبل '+span(now-end):'منتهٍ';
 return Number.isFinite(end)&&end>start?'مسودة · مدته '+span(end-start):'مسودة · لم يُفعّل بعد';
}
const offerPeriod=o=>[`من ${stamp(o.starts_at)}`,o.ends_at?`حتى ${stamp(o.ends_at)}`:'بلا نهاية'];
function offerScope(o,c,d){
 if(o.scope==='products'){
  const ids=o.product_ids||[],list=o.products?.length?o.products:ids.map(id=>(c?.products||[]).find(p=>p.id===id)).filter(Boolean);
  return `${productCount(ids.length||list.length)}: ${names(list,3)}`;
 }
 if(o.scope==='category'){const k=(d?.categories||[]).find(x=>x.id===o.category_id);return k?`صنف «${k.name}»`:'صنف واحد';}
 if(o.scope==='collection')return `مجموعة «${(c?.collections||[]).find(x=>x.id===o.collection_id)?.name||'تسويقية'}»`;
 return 'كل المنتجات المعروضة للبيع';
}
const limitList=o=>[o.max_per_order?`حتى ${count(o.max_per_order,PIECES)} للطلب`:'',o.total_limit?`${count(o.total_limit,PIECES)} للعرض كله`:''].filter(Boolean);
const offerLimits=o=>limitList(o).join(' · ');
function offerUsage(o,short=false){
 const u=o.usage||{},units=Number(u.units)||0,orders=Number(u.orders)||0,cut=Number(u.discount_total)||0;
 const fill=o.total_limit?Math.min(100,units/o.total_limit*100):0;
 const meter=o.total_limit?`<span class="offer-meter" role="img" aria-label="${E(`بيع ${N(units)} من ${N(o.total_limit)} قطعة`)}"><i style="--fill:${fill.toFixed(1)}%"></i></span>`:'';
 if(!orders&&!units)return `<span class="offer-unused">لم يُستخدم بعد</span>${meter}`;
 if(short)return `<b>${count(orders,ORDERS)}</b> · ${count(units,PIECES)}${o.total_limit?' من '+N(o.total_limit):''} · خصم ${M(cut)}${meter}`;
 return `<b>${count(orders,ORDERS)}</b><small>${count(units,PIECES)}${o.total_limit?' من '+N(o.total_limit):''} · خصم ${M(cut)}</small>${meter}`;
}
// What can be done to an offer, in its menu (write access only). A used offer is ended, never deleted: its menu says so.
function offerActions(o){
 const id=o.id,list=[];
 if(o.status==='draft')list.push(['offer-toggle',id+':activate','تفعيل','check-circle','يبدأ في موعده ويظهر السعر المشطوب.']);
 if(o.status==='active'||o.status==='scheduled')list.push(['offer-toggle',id+':pause','إيقاف مؤقت','circle','يعود مسودة وتعود الأسعار العادية.']);
 if(o.status!=='ended')list.push(['offer-end',id,'إنهاء الآن','clock-counter-clockwise','ينتهي فوراً ويبقى أثره في الطلبات.']);
 list.push(['offer-duplicate',id,'نسخ','copy','مسودة جديدة بالإعدادات نفسها.']);
 if(!o.used)list.push(['offer-delete',id,'حذف','archive','لم يُستخدم في أي طلب، فيُحذف نهائياً.']);
 return list;
}
const offerQuick=o=>o.status==='draft'?['offer-toggle',o.id+':activate','تفعيل','check-circle']:o.status==='ended'?['offer-duplicate',o.id,'نسخ','copy']:['offer-toggle',o.id+':pause','إيقاف','circle'];
function offerMenu(o,st,where){
 const items=offerActions(o).map(([a,v,l,i,hint])=>`<button type="button" class="offer-menu-item${a==='offer-delete'?' danger':''}" data-action="${a}" data-value="${E(v)}">${icon(i)}<span><b>${E(l)}</b><small>${E(hint)}</small></span></button>`).join('')
  +(o.used?`<p class="offer-menu-item off" id="offer-used-${where}-${E(o.id)}">${icon('archive')}<span><b>لا يُحذف</b><small>استُخدم في طلبات؛ أنهِه بدل حذفه ليبقى أثره في الطلبات والتقارير.</small></span></p>`:'');
 const panel=`<div class="popover-sheet-head"><b class="clip">${E(o.title)}</b>${button('تم','popover-close','','text')}</div><div class="offer-menu-list">${button('تعديل العرض','offer-open',o.id,'plain','pencil-simple')}${items}</div>`;
 return popover(`offer-menu-${where}-${o.id}`,st,`${icon('dots-three')}<span class="sr-only">إجراءات العرض «${E(o.title)}»</span>`,panel,'end offer-menu','إجراءات العرض');
}
const savedMark=(st,o,clock)=>{const s=st.offers?.saved,ago=s&&s.id===o.id?clock-s.at:Infinity;return ago<1800?` data-saved style="--since:-${Math.round(ago)}ms"`:'';};
function offerRow(o,i,ctx){
 const {st,c,d,write,now,clock}=ctx,[from,to]=offerPeriod(o),quick=offerQuick(o),limits=limitList(o);
 return `<tr class="offer-row" data-offer-row="${E(o.id)}" style="--index:${Math.min(i,8)}"${savedMark(st,o,clock)}>
  <td class="offer-title-cell"><button type="button" class="record-link" data-action="offer-open" data-value="${E(o.id)}"><b>${E(o.title)}</b></button><small title="${E(offerScope(o,c,d))}">${icon(SCOPE_ICON[o.scope]||'leaf')}<span class="clip">${E(offerScope(o,c,d))}</span></small></td>
  <td><span class="offer-cut">${discountHtml(o)}</span>${(limits.length?limits:['بلا حدود']).map(l=>`<small>${E(l)}</small>`).join('')}</td>
  <td><span class="offer-date">${E(from)}</span><small>${E(to)}</small><small class="offer-when s-${OFFER_STATUS[o.status]?.[1]||'closed'}">${E(offerWhen(o,now))}</small></td>
  <td>${pill(OFFER_STATUS,o.status)}</td>
  <td class="offer-usage">${offerUsage(o)}</td>
  <td class="row-actions">${write?`<button type="button" class="button text offer-act" data-action="${quick[0]}" data-value="${E(quick[1])}">${icon(quick[3])}<span>${quick[2]}</span></button>${offerMenu(o,st,'t')}`:button('عرض','offer-open',o.id,'text','eye')}</td></tr>`;
}
function offerCard(o,i,ctx){
 const {st,c,d,write,now,clock}=ctx,[from,to]=offerPeriod(o);
 return `<article class="offer-card" data-offer-row="${E(o.id)}" style="--index:${Math.min(i,6)}"${savedMark(st,o,clock)}>
  <div class="offer-card-top">${pill(OFFER_STATUS,o.status)}<span class="offer-cut">${discountHtml(o)}</span></div>
  <h3 class="offer-card-title"><button type="button" class="offer-card-link" data-action="offer-open" data-value="${E(o.id)}">${E(o.title)}</button></h3>
  <p class="offer-card-line">${icon(SCOPE_ICON[o.scope]||'leaf')}<span>${E(offerScope(o,c,d))}</span></p>
  <p class="offer-card-line">${icon('calendar-blank')}<span>${E(offerWhen(o,now))}<small><span>${E(from)}</span> · <span>${E(to)}</span></small></span></p>
  <div class="offer-card-foot"><span class="offer-card-usage">${offerUsage(o,true)}</span>${write?offerMenu(o,st,'c'):''}</div></article>`;
}
const STATUS_ORDER=['active','scheduled','draft','ended'];
export const sortOffers=list=>[...list].sort((a,b)=>(STATUS_ORDER.indexOf(a.status)-STATUS_ORDER.indexOf(b.status))||((a.position||0)-(b.position||0))||String(b.created_at||'').localeCompare(String(a.created_at||''))||String(a.id).localeCompare(String(b.id)));
export const offerMatches=(o,f)=>(!f.offerStatus||o.status===f.offerStatus)&&(!(f.offerSearch||'').trim()||(o.title+' '+(o.description||'')).toLowerCase().includes(f.offerSearch.trim().toLowerCase()));
// The «العروض» tab: its tools in the catalogue's bar, a status row under it on desktop (a sheet on phones), then the
// table (desktop) and the cards (phones) with every state: loading, failure, none yet, none matching.
function offersWorkspace(s,st,c,d){
 const o=st.offers||blankOffers(),f=st.filters,list=o.list,write=!s.scoped||s.permissions?.get?.('catalogue')==='write';
 const counts=Object.fromEntries(Object.keys(OFFER_STATUS).map(k=>[k,(list||[]).filter(x=>x.status===k).length])),all=(list||[]).length;
 const options=[['','الكل',all],...Object.entries(OFFER_STATUS).map(([k,[l]])=>[k,l,counts[k]])];
 const choice=`<fieldset class="rank-switch offer-status-switch"><legend class="sr-only">حالة العرض</legend><span class="rank-label" aria-hidden="true">الحالة</span><div class="rank-options">${options.map(([v,l,n])=>
  `<label class="rank-option offer-opt ${v||'all'}"><input type="radio" name="offer-status-bar" value="${v}" data-cat-filter="offerStatus" ${(f.offerStatus||'')===v?'checked':''}>${icon(OFFER_ICON[v])}<span>${E(l)}</span><b>${N(n)}</b></label>`).join('')}</div></fieldset>`;
 const statusPanel=`<div class="popover-sheet-head"><b>حالة العرض</b>${button('تم','popover-close','','text')}</div><div class="order-facets" role="group" aria-label="حالة العرض">${options.map(([v,l,n])=>
  `<button type="button" class="facet-row ${(f.offerStatus||'')===v?'selected':''}" data-action="offer-status" data-value="${v}" aria-pressed="${(f.offerStatus||'')===v}"><span>${E(v?l:'كل العروض')}</span><b>${N(n)}</b></button>`).join('')}</div>`;
 const tools=`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-cat-filter="offerSearch" aria-label="ابحث في العروض بالعنوان" placeholder="ابحث بعنوان العرض…" value="${E(f.offerSearch||'')}"></label>
  ${popover('offer-status',st,`${icon('stack')}<span>${E(f.offerStatus?OFFER_STATUS[f.offerStatus][0]:'كل الحالات')}</span>${icon('caret-down')}`,statusPanel,'offer-status-pop')}`;
 const action=write?button('عرض جديد','offer-new','','primary','plus'):'';
 const bar=list?.length?`<div class="rank-bar offer-bar">${choice}<p class="rank-note">${counts.active?`${count(counts.active,['عرض واحد فعّال','عرضان فعّالان','عروض فعّالة','عرضاً فعّالاً','عرض فعّال'])} الآن`:'لا عرض فعّال الآن'}${counts.scheduled?` · ${count(counts.scheduled,['عرض مجدول','عرضان مجدولان','عروض مجدولة','عرضاً مجدولاً','عرض مجدول'])}`:''} · الخصم تتحمّله الإدارة، ولا نقاط ولا أهداف على منتجاته.</p></div>`:'';
 let body;
 if(!list&&o.error)body=`<div class="offer-problem" role="alert"><span class="round-icon amber">${icon('warning-circle')}</span><div><b>تعذّر تحميل العروض</b><p>${E(o.error)}</p></div>${button('إعادة المحاولة','offer-reload','','secondary','arrows-clockwise')}</div>`;
 else if(!list)body=`<div class="offer-skeleton" role="status" aria-busy="true"><span class="sr-only">جارٍ تحميل العروض…</span>${'<div><i></i><i></i><i></i><i></i></div>'.repeat(4)}</div>`;
 else if(!list.length)body=`<div class="offer-empty${o.enter?' entering':''}"><span class="offer-empty-art" aria-hidden="true">${icon('ticket')}<b>%</b></span><h3>لا عروض بعد</h3><p>العرض يخفض سعر منتجات محددة أو صنف أو مجموعة لفترة محددة. يرى فريق المبيعات السعر المشطوب في كل طرق البيع، والخصم تتحمّله الإدارة.</p>${write?button('أنشئ أول عرض','offer-new','','primary','plus'):'<p class="muted">حسابك يقرأ العروض ولا يعدّلها.</p>'}</div>`;
 else{
  const rows=list.filter(x=>offerMatches(x,f)),ctx={st,c,d,write,now:Date.now(),clock:performance.now()};
  body=!rows.length?`<div class="offer-empty compact"><span class="empty-icon">${icon('magnifying-glass')}</span><h3>لا عروض مطابقة</h3><p>${f.offerStatus?'لا عرض بحالة «'+E(OFFER_STATUS[f.offerStatus][0])+'»'+((f.offerSearch||'').trim()?' يطابق البحث':''):'لا عرض يطابق البحث'}.</p>${button('عرض كل العروض','offer-filters-reset','','secondary')}</div>`
   :`<div class="offer-list${o.enter?' entering':''}"><div class="table-scroll offer-table-wrap"><table class="catalogue-table offer-table"><thead><tr><th>العرض</th><th>الخصم</th><th>الفترة</th><th>الحالة</th><th>الاستخدام</th><th><span class="sr-only">إجراءات</span></th></tr></thead><tbody>${rows.map((x,i)=>offerRow(x,i,ctx)).join('')}</tbody></table></div>
    <div class="offer-cards">${rows.map((x,i)=>offerCard(x,i,ctx)).join('')}</div>
    <div class="table-caption">${N(rows.length)} من ${count(all,['عرض واحد','عرضين','عروض','عرضاً','عرض'])} · الاستخدام بالقطع الصافية بعد الملغى والمرتجع، والخصم كلفة على الإدارة</div></div>`;
 }
 return {body:(write?'':`<p class="info-note padded-note">${icon('eye')} للاطلاع فقط: ترى العروض ومعاينتها، والإنشاء والتعديل لحسابات التعديل.</p>`)+body,tools,action,bar};
}

// ---- The offer editor: a side sheet on desktop, full screen on phones, with the server's live preview beside it ----
const localInput=v=>{const t=typeof v==='number'?v:Date.parse(v);if(!Number.isFinite(t))return '';const z=new Date(t).getTimezoneOffset()*6e4;return new Date(t-z).toISOString().slice(0,16);};
const fromInput=v=>{if(!v)return null;const t=new Date(v).getTime();return Number.isFinite(t)?new Date(t).toISOString():null;};
// Latin digits whatever the keyboard typed (Arabic-Indic, Persian, the Arabic decimal and thousands marks).
export const latinDigits=s=>String(s??'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-0x6f0).replace(/٫/g,'.').replace(/[٬،]/g,',');
const QUICK_PERCENT=[10,15,20,25,30],SPANS=[['7','أسبوع'],['14','أسبوعان'],['30','شهر'],['none','بلا نهاية']];
const fieldErr=(id)=>`<small class="field-error" id="of-${id}-error" role="alert"></small>`;
export function offerForm(o,c,d,canSave,now=Date.now()){
 const x=o||{title:'',description:'',scope:'products',product_ids:[],category_id:'',collection_id:'',discount_type:'percent',discount_value:'',starts_at:now,ends_at:null,active:false,max_per_order:null,total_limit:null,position:0};
 // This editor writes discounts only; a free-piece offer opens to read, and its menu still switches it on, off or ends it.
 const foreign=freePieces(o);if(foreign)canSave=false;
 const chosen=new Set(x.product_ids||[]),catalogue=c?.products||[];
 // Archived products cannot join an offer; one already chosen stays listed (marked) so it can be removed.
 const listed=[...catalogue.filter(p=>!p.archived_at||chosen.has(p.id)),...(o?.products||[]).filter(p=>!catalogue.some(q=>q.id===p.id)).map(p=>({...p,missing:true}))];
 const ordered=[...listed.filter(p=>chosen.has(p.id)),...listed.filter(p=>!chosen.has(p.id))];
 const pick=p=>`<label class="offer-pick" data-pick-name="${E(String(p.name||'').toLowerCase())}"><input type="checkbox" name="product_ids" value="${E(p.id)}" ${chosen.has(p.id)?'checked':''}><span class="offer-pick-text"><b>${E(p.name)}</b><small>${M(p.price)}${p.archived_at||p.missing?' · لم يعد متاحاً؛ أزله لتحفظ':p.active===false?' · موقوف البيع':p.app_published===false?' · غير منشور':''}</small></span><span class="offer-pick-mark" aria-hidden="true">${icon('check')}</span></label>`;
 const seg=(name,label,options,value)=>`<div class="offer-seg" role="radiogroup" aria-label="${E(label)}">${options.map(([v,l,i])=>`<label class="offer-seg-opt"><input type="radio" name="${name}" value="${v}" ${value===v?'checked':''}>${i?icon(i):''}<span>${E(l)}</span></label>`).join('')}</div>`;
 const percent=x.discount_type!=='amount',used=o?.used,u=o?.usage||{};
 const head=o?`${pill(OFFER_STATUS,o.status)} <span>${used?`${count(Number(u.orders)||0,ORDERS)} · ${count(Number(u.units)||0,PIECES)} · خصم ${M(u.discount_total||0)}`:'لم يُستخدم بعد'}</span>`:'يخفض سعر الإدارة لفترة محددة، ويُحسب منه سعر المسوّقة وحصص الفريق.';
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · العروض</span><h2 id="sheet-title" tabindex="-1">${o?'تعديل العرض':'عرض جديد'}</h2><p class="offer-head-note">${head}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="offer-form" class="offer-form" data-id="${E(o?.id||'')}" data-position="${E(x.position??0)}" data-new="${o?'':'1'}"${foreign?' data-foreign="1"':''} novalidate aria-busy="false">
 <div class="offer-layout"><fieldset class="offer-fields"${canSave?'':' disabled'}><legend class="sr-only">حقول العرض</legend>
  ${foreign?`<p class="info-note">${icon('eye')} عرض قطع مجانية (${E(discountText(o))}): تعديله من هنا غير متاح بعد، ويمكن تفعيله أو إيقافه أو إنهاؤه من إجراءاته في القائمة.</p>`:canSave?'':`<p class="info-note">${icon('eye')} للاطلاع فقط: حسابك يقرأ العروض ولا يعدّلها.</p>`}
  ${used?`<p class="info-note">${icon('shield-check')} استُخدم العرض في طلبات؛ تعديله يسري على الطلبات الجديدة فقط، والبنود المبيعة تحتفظ بما بيعت به.</p>`:''}
  <section class="offer-section" aria-labelledby="of-h-basics"><h3 id="of-h-basics">${icon('note-pencil')}<span>العرض</span></h3>
   <label class="field"><span>العنوان</span><input name="title" maxlength="80" required autocomplete="off" enterkeyhint="next" value="${E(x.title)}" placeholder="مثل: خصم الشتاء على ماء الورد" aria-describedby="of-title-help of-title-error"><small class="field-help" id="of-title-help">يراه فريق المبيعات على المنتج. حتى 80 حرفاً <span data-offer-count>${N(String(x.title||'').length)}/80</span></small>${fieldErr('title')}</label>
   <label class="field"><span>الوصف <small>(اختياري)</small></span><textarea name="description" rows="2" maxlength="500" aria-describedby="of-description-error">${E(x.description||'')}</textarea>${fieldErr('description')}</label>
  </section>
  <section class="offer-section" aria-labelledby="of-h-scope"><h3 id="of-h-scope">${icon('stack')}<span>على ماذا؟</span></h3>
   ${seg('scope','نطاق العرض',OFFER_SCOPES,x.scope)}
   <div class="offer-scope" data-scope-panel="products"${x.scope==='products'?'':' hidden'}>
    <div class="offer-chips" data-picked aria-label="المنتجات المختارة" role="list"></div>
    <label class="page-search offer-pick-search">${icon('magnifying-glass')}<input type="search" data-offer-pick-search placeholder="ابحث عن منتج لإضافته…" aria-label="ابحث عن منتج لإضافته" aria-controls="of-pick-list" aria-describedby="of-products-help of-products-error" enterkeyhint="search"></label>
    <div class="offer-pick-list" id="of-pick-list" role="group" aria-label="المنتجات">${ordered.map(pick).join('')||'<p class="muted">لا منتجات في الكتالوج بعد.</p>'}<p class="offer-pick-none" hidden>لا منتج بهذا الاسم.</p></div>
    <small class="field-help" id="of-products-help" data-picked-count></small>${fieldErr('products')}
   </div>
   <label class="field offer-scope" data-scope-panel="category"${x.scope==='category'?'':' hidden'}><span>الصنف</span><select name="category_id" aria-describedby="of-category_id-error"><option value="">اختر الصنف</option>${x.category_id&&!(d?.categories||[]).some(k=>k.id===x.category_id)?`<option value="${E(x.category_id)}" selected>الصنف الحالي</option>`:''}${(d?.categories||[]).map(k=>`<option value="${E(k.id)}" ${k.id===x.category_id?'selected':''}>${E(k.name)}${k.active===false?' · متوقف':''}</option>`).join('')}</select><small class="field-help">يشمل كل منتج متاح للبيع في الصنف، ومنه ما يُضاف إليه لاحقاً.</small>${fieldErr('category_id')}</label>
   <label class="field offer-scope" data-scope-panel="collection"${x.scope==='collection'?'':' hidden'}><span>المجموعة التسويقية</span><select name="collection_id" aria-describedby="of-collection_id-error"><option value="">اختر المجموعة</option>${(c?.collections||[]).map(k=>`<option value="${E(k.id)}" ${k.id===x.collection_id?'selected':''}>${E(k.name)}</option>`).join('')}</select><small class="field-help">يتبع منتجات المجموعة كما هي عند البيع.</small>${fieldErr('collection_id')}</label>
   <p class="info-note offer-scope" data-scope-panel="all"${x.scope==='all'?'':' hidden'}>${icon('squares-four')} يشمل كل منتج متاح للبيع الآن، وكل منتج يُضاف لاحقاً ما دام العرض قائماً.</p>
   ${fieldErr('scope')}
  </section>
  <section class="offer-section" aria-labelledby="of-h-cut"><h3 id="of-h-cut">${icon('ticket')}<span>الخصم</span></h3>
   ${seg('discount_type','نوع الخصم',[['percent','نسبة'],['amount','مبلغ ثابت']],percent?'percent':'amount')}
   <div class="offer-value-row">
    <label class="field offer-value"><span>قيمة الخصم</span><span class="offer-input"><input name="discount_value" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" required value="${E(x.discount_value??'')}" aria-describedby="of-value-help of-discount_value-error"><b class="offer-unit" data-offer-unit aria-hidden="true">${percent?'%':'ل.س'}</b></span><small class="field-help" id="of-value-help" data-offer-value-help>${percent?'بين 1 و90 بالمئة.':'أقل من سعر كل منتج في العرض.'}</small>${fieldErr('discount_value')}</label>
    <div class="offer-quick" data-offer-quick role="group" aria-label="نسب سريعة"${percent?'':' hidden'}>${QUICK_PERCENT.map(v=>`<button type="button" class="offer-chip-btn" data-action="offer-quick-value" data-value="${v}" aria-pressed="${String(Number(x.discount_value)===v&&percent)}"><bdi dir="ltr">${v}%</bdi></button>`).join('')}</div>
   </div>
  </section>
  <section class="offer-section" aria-labelledby="of-h-when"><h3 id="of-h-when">${icon('calendar-blank')}<span>المدة</span></h3>
   <div class="offer-dates">
    <label class="field"><span>يبدأ</span><input name="starts_at" type="datetime-local" value="${E(localInput(x.starts_at))}" aria-describedby="of-starts_at-error">${fieldErr('starts_at')}</label>
    <label class="field"><span>ينتهي <small>(اختياري)</small></span><input name="ends_at" type="datetime-local" value="${E(localInput(x.ends_at))}" aria-describedby="of-end-help of-ends_at-error"><small class="field-help" id="of-end-help">فارغ: يستمر حتى تنهيه.</small>${fieldErr('ends_at')}</label>
   </div>
   <div class="offer-spans" role="group" aria-label="نهاية سريعة">${SPANS.map(([v,l])=>`<button type="button" class="offer-chip-btn" data-action="offer-span" data-value="${v}" aria-pressed="false">${l}</button>`).join('')}</div>
   <p class="offer-duration" data-offer-duration></p>
  </section>
  <details class="offer-more"${x.max_per_order||x.total_limit?' open':''}><summary>${icon('sliders-horizontal')}<span>حدود اختيارية</span><small data-offer-limits></small>${icon('caret-down')}</summary>
   <div class="offer-limits">
    <label class="field"><span>الحد لكل طلب (قطعة)</span><input name="max_per_order" type="text" inputmode="numeric" dir="ltr" autocomplete="off" placeholder="بلا حد" value="${E(x.max_per_order??'')}" aria-describedby="of-max_per_order-error">${fieldErr('max_per_order')}</label>
    <label class="field"><span>الحد الكلي للعرض (قطعة)</span><input name="total_limit" type="text" inputmode="numeric" dir="ltr" autocomplete="off" placeholder="بلا حد" value="${E(x.total_limit??'')}" aria-describedby="of-total_limit-error">${fieldErr('total_limit')}</label>
   </div>
   <p class="field-help">يحرس الخادم الحدّين في كل طرق البيع. الطلب الملغى أو المرتجع يعيد قطعه إلى العرض.</p>
  </details>
  <label class="offer-toggle"><input type="checkbox" role="switch" name="active" ${x.active?'checked':''}><span class="offer-toggle-track" aria-hidden="true"><i></i></span><span class="offer-toggle-text"><b>تفعيل عند الحفظ</b><small data-offer-active-help></small></span></label>
  <p class="form-error" data-offer-error role="alert"></p>
 </fieldset>
 <aside class="offer-preview" data-offer-preview aria-label="أثر العرض"></aside></div>
 <footer class="sheet-footer offer-footer"><output class="offer-impact" data-offer-impact aria-live="polite"></output>${button(canSave?'إلغاء':'إغلاق','close','','secondary')}${canSave?`<button type="submit" class="button primary">${icon('check')}<span data-offer-submit>${o?'حفظ التغييرات':'حفظ كمسودة'}</span></button>`:''}</footer></form>`;
}
// The form's values as admin_save_offer and admin_offer_preview read them.
export function offerValues(form){
 const el=form.elements,v=n=>(el[n]?.value??'').trim(),num=n=>{const s=latinDigits(v(n)).replace(/,/g,'');return s===''?null:Number(s);};
 const scope=form.querySelector('[name=scope]:checked')?.value||'products';
 return {title:v('title'),description:v('description'),kind:'discount',scope,
  product_ids:scope==='products'?[...form.querySelectorAll('[name=product_ids]:checked')].map(i=>i.value):[],
  category_id:scope==='category'?v('category_id')||null:null,collection_id:scope==='collection'?v('collection_id')||null:null,
  discount_type:form.querySelector('[name=discount_type]:checked')?.value==='amount'?'amount':'percent',discount_value:num('discount_value'),
  starts_at:fromInput(v('starts_at')),ends_at:fromInput(v('ends_at')),active:!!el.active?.checked,
  max_per_order:num('max_per_order'),total_limit:num('total_limit'),position:Number(form.dataset.position)||0};
}
// What the preview still waits for before it can ask the server (not a fault: nothing chosen yet).
export function offerPending(v){
 if(v.scope==='products'&&!v.product_ids.length)return 'اختر منتجاً واحداً على الأقل لترى أثر العرض عليه.';
 if(v.scope==='category'&&!v.category_id)return 'اختر الصنف لترى أثر العرض على منتجاته.';
 if(v.scope==='collection'&&!v.collection_id)return 'اختر المجموعة لترى أثر العرض على منتجاتها.';
 if(v.discount_value==null)return v.discount_type==='percent'?'اكتب نسبة الخصم لترى السعر الجديد لكل منتج.':'اكتب مبلغ الخصم لترى السعر الجديد لكل منتج.';
 return '';
}
// The first field the server would refuse, with the server's own message (offer_parse); the server checks again on save.
export function offerProblem(v,{preview=false}={}){
 if(!preview&&(!v.title||v.title.length>80))return {field:'title',message:'العنوان مطلوب ولا يتجاوز 80 حرفاً'};
 if(v.description.length>500)return {field:'description',message:'الوصف لا يتجاوز 500 حرف'};
 if(v.scope==='products'&&!v.product_ids.length)return {field:'products',message:'اختر منتجاً واحداً على الأقل من المنتجات المتاحة'};
 if(v.scope==='category'&&!v.category_id)return {field:'category_id',message:'اختر صنف العرض'};
 if(v.scope==='collection'&&!v.collection_id)return {field:'collection_id',message:'اختر مجموعة العرض'};
 const cut=v.discount_value;
 if(cut==null||!Number.isFinite(cut)||cut<=0||Math.abs(cut*100-Math.round(cut*100))>1e-6)return {field:'discount_value',message:'راجع قيمة الخصم'};
 if(v.discount_type==='percent'&&(cut<1||cut>90))return {field:'discount_value',message:'النسبة بين 1 و90'};
 const start=v.starts_at?Date.parse(v.starts_at):Date.now();
 if(v.ends_at&&Date.parse(v.ends_at)<=start)return {field:'ends_at',message:'تاريخ النهاية يجب أن يكون بعد البداية'};
 const whole=(n,max)=>n==null||(Number.isInteger(n)&&n>=1&&n<=max);
 if(!whole(v.max_per_order,10000))return {field:'max_per_order',message:'الحد لكل طلب بين 1 و10000 قطعة'};
 if(!whole(v.total_limit,1000000))return {field:'total_limit',message:'الحد الكلي للعرض بين 1 و1000000 قطعة'};
 return null;
}
// The field a server message is about, or '' for the whole form.
export const offerField=m=>/العنوان/.test(m)?'title':/الوصف/.test(m)?'description':/اختر منتجاً|500 منتج/.test(m)?'products':/صنف العرض/.test(m)?'category_id'
 :/مجموعة العرض/.test(m)?'collection_id':/نطاق العرض|لا منتجات متاحة في نطاق/.test(m)?'scope':/النسبة|مبلغ الخصم|قيمة الخصم|نوع الخصم/.test(m)?'discount_value'
 :/تاريخ النهاية|انتهى موعد العرض/.test(m)?'ends_at':/الحد لكل طلب/.test(m)?'max_per_order':/الحد الكلي/.test(m)?'total_limit':'';
const FIELD_INPUT={title:'[name=title]',description:'[name=description]',products:'[data-offer-pick-search]',category_id:'[name=category_id]',collection_id:'[name=collection_id]',
 scope:'[name=scope]:checked',discount_value:'[name=discount_value]',starts_at:'[name=starts_at]',ends_at:'[name=ends_at]',max_per_order:'[name=max_per_order]',total_limit:'[name=total_limit]'};
// One message beside its field (announced, tied to it by aria-describedby), or one for the whole form.
export function showOfferProblem(form,field,message){
 for(const el of form.querySelectorAll('[aria-invalid]'))el.removeAttribute('aria-invalid');
 for(const box of form.querySelectorAll('.field-error,[data-offer-error]'))box.textContent='';
 if(!message)return;
 const box=field&&form.querySelector(`#of-${field}-error`),input=field&&form.querySelector(FIELD_INPUT[field]);
 if(!box){form.querySelector('[data-offer-error]').textContent=message;return;}
 box.textContent=message;
 const details=box.closest('details');if(details)details.open=true;
 if(input){input.setAttribute('aria-invalid','true');input.focus({preventScroll:true});input.scrollIntoView({block:'center'});}
}
const spanDays=(start,end)=>{if(!Number.isFinite(start)||!Number.isFinite(end))return null;const days=(end-start)/DAY_MS;return Math.abs(days-Math.round(days))<1/1440?Math.round(days):null;};
// Keeps what depends on the form's own values in step: the scope's panel, the unit, the chosen products as chips, the
// period in words, the limits summary, the switch's meaning and the save button's words.
export function offerSync(form,changed){
 const v=offerValues(form),el=form.elements;
 for(const panel of form.querySelectorAll('[data-scope-panel]')){
  const on=panel.dataset.scopePanel===v.scope;
  if(panel.hidden===on){panel.hidden=!on;if(on&&changed?.name==='scope'){panel.classList.remove('swap');void panel.offsetWidth;panel.classList.add('swap');}}
 }
 const percent=v.discount_type==='percent';
 form.querySelector('[data-offer-unit]').textContent=percent?'%':'ل.س';
 form.querySelector('[data-offer-value-help]').textContent=percent?'بين 1 و90 بالمئة.':'أقل من سعر كل منتج في العرض.';
 const quick=form.querySelector('[data-offer-quick]');quick.hidden=!percent;
 for(const b of quick.querySelectorAll('button'))b.setAttribute('aria-pressed',String(percent&&Number(b.dataset.value)===v.discount_value));
 const counter=form.querySelector('[data-offer-count]');if(counter)counter.textContent=`${N(el.title.value.length)}/80`;
 // Chips mirror the ticked boxes; the one just ticked arrives with a short pop.
 const box=form.querySelector('[data-picked]'),ticked=[...form.querySelectorAll('[name=product_ids]:checked')];
 const fresh=changed?.name==='product_ids'&&changed.checked?changed.value:'';
 const html=ticked.map(i=>{const name=i.closest('.offer-pick').querySelector('b').textContent;return `<span class="offer-chip${i.value===fresh?' pop':''}" role="listitem" data-chip="${E(i.value)}"><span class="clip">${E(name)}</span><button type="button" class="offer-chip-x" data-action="offer-pick-remove" data-value="${E(i.value)}" aria-label="${E('إزالة '+name)}">${icon('x')}</button></span>`;}).join('');
 if(box.dataset.drawn!==ticked.map(i=>i.value).join(',')||fresh){box.innerHTML=html;box.dataset.drawn=ticked.map(i=>i.value).join(',');}
 box.hidden=!ticked.length;
 form.querySelector('[data-picked-count]').textContent=ticked.length?`${count(ticked.length,PRODUCTS)} في العرض. المؤرشفة لا تظهر هنا.`:'لم تختر منتجاً بعد. المؤرشفة لا تظهر هنا.';
 // The period in words, and which quick end it matches.
 const start=v.starts_at?Date.parse(v.starts_at):Date.now(),end=v.ends_at?Date.parse(v.ends_at):NaN,days=spanDays(Math.max(start,Date.now()),end)??spanDays(start,end);
 form.querySelector('[data-offer-duration]').innerHTML=Number.isFinite(end)?(end>start?`${icon('clock-counter-clockwise')}<span>من ${E(localStamp(start))} إلى ${E(localStamp(end))} <b>· ${E(span(end-start))}</b></span>`:`${icon('warning-circle')}<span>النهاية قبل البداية.</span>`)
  :`${icon('clock-counter-clockwise')}<span>من ${E(localStamp(start))} <b>· بلا نهاية</b></span>`;
 for(const b of form.querySelectorAll('[data-action="offer-span"]'))b.setAttribute('aria-pressed',String(b.dataset.value==='none'?!Number.isFinite(end):days!=null&&String(days)===b.dataset.value));
 form.querySelector('[data-offer-limits]').textContent=offerLimits({max_per_order:Number.isInteger(v.max_per_order)?v.max_per_order:null,total_limit:Number.isInteger(v.total_limit)?v.total_limit:null})||'بلا حدود';
 form.querySelector('[data-offer-active-help]').textContent=v.active?'يبدأ في موعده، ويظهر السعر المشطوب في كل طرق البيع.':'يُحفظ مسودة لا يراها أحد حتى تفعّله.';
 const submit=form.querySelector('[data-offer-submit]');
 if(submit&&form.dataset.new)submit.textContent=v.active?'حفظ وتفعيل':'حفظ كمسودة';
 return v;
}
// Narrows the product picker to names containing what is typed; ticked products stay ticked while hidden.
export function filterOfferPicker(form,q){
 const term=String(q||'').trim().toLowerCase();let shown=0;
 for(const row of form.querySelectorAll('.offer-pick')){const on=!term||row.dataset.pickName.includes(term);row.hidden=!on;if(on)shown++;}
 const none=form.querySelector('.offer-pick-none');if(none)none.hidden=shown>0;
}
// Sets the end from the quick choices: counted from the start, or from now for an offer that already began.
export function offerSpan(form,value){
 const el=form.elements;
 if(value==='none'){el.ends_at.value='';return;}
 const start=el.starts_at.value?new Date(el.starts_at.value).getTime():Date.now();
 el.ends_at.value=localInput(Math.max(start,Date.now())+Number(value)*DAY_MS);
}
// The live preview (admin_offer_preview): every product the offer reaches with its regular price struck and the new
// one, the company's margin over cost (red under it), other live or scheduled offers on the same product, the status
// the offer will have on save, and the summary that also rides in the footer, within sight on phones.
const PREVIEW_LIMIT=40;
const STATUS_LINE={active:'يبدأ فور الحفظ: يظهر السعر الجديد الآن في كل طرق البيع.',draft:'مسودة: لا يراه أحد حتى تفعّله.',ended:'موعد نهايته مضى، فلن يظهر لأحد.'};
export function offerPreviewView(p,v){
 if(p.kind==='idle')return {html:`<div class="offer-preview-empty">${icon('ticket')}<b>أثر العرض يظهر هنا</b><p>${E(p.hint)}</p></div>`,impact:`<span class="muted">${E(p.hint)}</span>`};
 if(p.kind==='error')return {html:`<div class="offer-preview-problem" role="alert">${icon('warning-circle')}<b>${E(p.message)}</b><small>تظهر المعاينة حين يصحّ الحقل.</small></div>`,impact:`<span class="bad">${icon('warning-circle')} ${E(p.message)}</span>`};
 if(!p.result)return {html:`<div class="offer-preview-wait" aria-busy="true"><span class="sr-only">جارٍ حساب الأثر…</span>${'<i></i>'.repeat(4)}</div>`,impact:'<span class="muted">جارٍ حساب الأثر…</span>'};
 const r=p.result,rows=[...r.products].sort((a,b)=>(b.below_cost||b.invalid)-(a.below_cost||a.invalid)),n=rows.length;
 const margins=rows.filter(x=>x.margin!=null),low=margins.reduce((m,x)=>!m||Number(x.margin)<Number(m.margin)?x:m,null),below=rows.filter(x=>x.below_cost||x.invalid).length;
 const start=v?.starts_at?Date.parse(v.starts_at):Date.now();
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:STATUS_LINE[r.status]||'';
 const row=x=>{
  const reg=Number(x.regular_price),now=Number(x.price),pct=now>0&&x.margin!=null?Math.round(Number(x.margin)/now*100):null;
  const margin=x.invalid?`<small class="opr-margin bad">${icon('warning-circle')} السعر ينزل إلى الصفر أو أقل</small>`:x.margin==null?'<small class="opr-margin">لا تكلفة مسجلة لحساب الهامش</small>'
   :x.below_cost?`<small class="opr-margin bad">${icon('warning-circle')} تحت التكلفة بـ ${M(Number(x.cost)-now)}</small>`:`<small class="opr-margin">هامش الشركة ${M(x.margin)}${pct!=null?` <bdi dir="ltr">(${N(pct)}%)</bdi>`:''}</small>`;
  const others=(x.other_offers||[]).map(y=>`<small class="opr-other">${icon('info')}<span>يصل إليه أيضاً «${E(y.title)}» (${E(OFFER_STATUS[y.status]?.[0]||y.status)} · ${M(y.price)}) · يطبّق السعر الأقل${Number(y.price)<now?'، فيبقى سعر ذلك العرض':''}</span></small>`).join('');
  return `<li class="opr${x.below_cost||x.invalid?' below':''}"><div class="opr-head"><b class="opr-name">${E(x.name)}</b><span class="opr-price"><s>${M(reg)}</s>${icon('arrow-left')}<b>${M(now)}</b></span></div>${margin}${others}</li>`;
 };
 const html=`<header class="offer-preview-head"><h3>${icon('ticket')} أثر العرض</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  ${n?`<dl class="offer-preview-sum"><div><dt>المنتجات</dt><dd>${N(n)}</dd></div><div><dt>أقل هامش</dt><dd>${low?M(low.margin):'—'}</dd></div><div class="${below?'bad':''}"><dt>تحت التكلفة</dt><dd>${N(below)}</dd></div></dl>
  <ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${rows.slice(0,PREVIEW_LIMIT).map(row).join('')}</ul>${n>PREVIEW_LIMIT?`<p class="muted">و${count(n-PREVIEW_LIMIT,PRODUCTS)} غيرها في النطاق نفسه.</p>`:''}`
   :`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا منتج متاح للبيع في هذا النطاق الآن.</b></p>`}
  <p class="offer-preview-note">${icon('shield-check')} الخصم تتحمّله الإدارة. سعر المسوّقة وسقف ربحها وحصص المشرفة والمديرات تُحسب من السعر الجديد، ولا نقاط ولا أهداف على منتجات العرض.</p>`;
 const impact=n?`<span><b>${count(n,PRODUCTS)}</b>${low?` · أقل هامش ${M(low.margin)}`:''}</span>${below?`<span class="bad">${icon('warning-circle')} ${count(below,PRODUCTS)} تحت التكلفة</span>`:''}`:'<span class="bad">لا منتج متاح في النطاق</span>';
 return {html,impact};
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
// The pricing tab says when an offer reaches the product now: the price after it, until when, and that the offer is
// counted from the price typed here.
function studioOfferNote(p){
 const o=p?.offer;if(!o)return '';
 return `<div class="wide studio-offer" data-studio-offer>${offerTag(o)}<div><b>يسري عليه الآن عرض «${E(o.title)}»</b><p>سعر الإدارة بعد الخصم ${M(o.admin_price)} بدل ${M(o.regular_admin_price)}${o.ends_at?'، حتى '+E(stamp(o.ends_at)):'، بلا نهاية'}. السعر هنا هو السعر قبل الخصم، ويُحسب العرض منه في كل طرق البيع.</p></div></div>`;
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
  pricing:studioOfferNote(p)+field('price','سعر البيع للإدارة (ل.س)',p.price,'number',amount,'سعر المنتج قبل أي إضافات. تُضاف عليه نسبة المشرفة ثم ربح المسوّقة.')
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
 <form id="editor" class="product-studio" data-kind="${kind}" data-id="${E(id||'')}"${c?.rankings?` data-new-days="${E(c.rankings.new_days)}" data-published-at="${E(p.published_at||'')}" data-popular-rank="${E(rankOf(p)??'')}" data-sale-stopped="${p.active===false}"`:''}${p.offer?` data-offer-type="${E(p.offer.discount_type)}" data-offer-value="${E(p.offer.discount_value)}"`:''}><div class="studio-layout"><div class="studio-main">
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
 const regular=Number(v('price'))||0,min=Number(d.settings?.supervisor_min||0),max=Number(d.settings?.supervisor_max||0),cap=Number(v('profit_cap'))||0;
 // A live offer lowers the administration price; the marketer sees her price from it with the regular one struck.
 const ds=form.dataset,cut=ds.offerType?(ds.offerType==='percent'?Math.round(regular*(1-Number(ds.offerValue)/100)*100)/100:regular-Number(ds.offerValue)):null;
 const price=cut!=null&&cut>0&&cut<regular?cut:regular,struck=price<regular;
 const low=price*(1+min/100),high=price*(1+max/100);
 const was=struck?`<s class="phone-was">${M(regular*(1+min/100))}${max>min?' – '+M(regular*(1+max/100)):''}</s>`:'';
 const deal=struck?`<span class="phone-deal">${discountHtml({discount_type:ds.offerType,discount_value:Number(ds.offerValue)})}</span>`:'';
 const tags=v('tags').split(/[,،]/).map(t=>t.trim()).filter(Boolean).slice(0,4);
 const img=cover?`<img src="${E(cover)}" alt="" referrerpolicy="no-referrer">`:`<span class="phone-placeholder">${icon('image')}<small>بلا غلاف</small></span>`;
 const cardOf=tags=>`<div class="phone-card">${img}<div>${tags}<b>${E(v('name')||'اسم المنتج')}</b><small>${E(v('summary')||'')}</small><strong>${price?M(low)+(max>min?' – '+M(high):''):'—'}</strong>${was}${deal}<small>ربحك حتى ${cap?E(cap)+'%':'—'} · ${E(v('sales_unit')||'قطعة')}</small></div></div>`;
 const card=cardOf(rankTagsHtml);
 const section=(t,x)=>x?`<h4>${E(t)}</h4><p>${E(x)}</p>`:'';
 const detail=`<div class="phone-detail">${img}${rankTagsHtml}<b>${E(v('name')||'اسم المنتج')}</b>${tags.length?`<div class="phone-tags">${tags.map(t=>`<span>${E(t)}</span>`).join('')}</div>`:''}<strong>${price?M(low)+(max>min?' – '+M(high):''):'—'}</strong>${was}${deal}${section('',v('summary'))}${section('التفاصيل',v('description'))}${section('طريقة الاستخدام',v('usage'))}${section('المكونات',v('ingredients'))}${section('تنبيهات',v('warnings'))}<small>الحد في الطلب: ${E(v('max_order_qty')||'—')}</small></div>`;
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
