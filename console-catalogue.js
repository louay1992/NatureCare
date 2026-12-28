import {arabicError} from './console-errors.js';
import {working} from './console-feedback.js';
import {galleryPanel,galleryPreview} from './console-gallery.js';
// Catalogue centre: a products workspace (table or cards, status counts, filters, bulk actions), marketing
// collections and categories, and the product studio (basics, content, media, pricing, publishing with readiness,
// relations, history) with a live phone preview of what the marketer will see.
// Automatic rankings (docs/offers-variants-plan.ar.md, phase 1; admin_catalogue since 20261207010000): «وصل حديثاً» and
// «الأكثر طلباً» as tags, a filter (visible on desktop, in the filters sheet on phones) and a settings sheet whose live
// preview reads the products already loaded. The server stays the only judge of the ranks it sends.
import {escapeHTML as E,number as N,money as M,date,lookup,amount,percent,longDate,dateTime,monthName,dayRange,counted,span,localStamp,matches} from './console-model.js';
import {searchable,searcher} from './console-search.js';
import {teamPriceSpan,wholeTeamPrice,marketerCeiling} from './console-supervisor-pricing.js';
import {dropZone} from './console-ui.js';
import {pager,lastOffset} from './console-pager.js';
import {webpCopy} from './console-webp.js';
import {icon,button,badge,empty,noRows,clearButton,columnsButton} from './console-views.js';
import {openAgain,onPhone,phoneSheet,phoneCard,phoneCards,foldNote} from './console-phone-lists.js';
import {heads,sortField} from './console-sort.js';
import {investStudioPanel} from './console-invest-product.js';
import {blankThresholds,thresholdsWorkspace} from './console-customer-thresholds.js';
import {availabilityBadge,availabilityMatches,AVAIL_FILTERS,availabilityStudioEntry,inquiriesWorkspace,inquiryGroups,blankInquiries} from './console-availability.js';
import {resultOf} from './console-results.js';

// The console's one ease-out curve (console.css :root --ease-out), read from the page so the rows that move here keep the
// CSS's clock; the literal is the fallback while no style sheet is there. Read lazily: this module also loads in Node tests.
let easeOutCurve='';
const easeOut=()=>easeOutCurve||(easeOutCurve=getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim())||'cubic-bezier(.16,1,.3,1)';

export const PRODUCT_STATUS={published:['منشور','delivered'],published_issues:['منشور مع نواقص','noanswer'],draft:['مسودة','closed'],stopped:['موقوف البيع','cancelled'],archived:['مؤرشف','returned']};
/** Whether the product is on sale and the button that changes it: drawn again in the open editor after a press. */
export const saleState=p=>`<p>الحالة الحالية: ${pill(PRODUCT_STATUS,p.status||'draft')} ${p.active===false&&p.status!=='stopped'?'· موقوف البيع':''}</p><div class="button-row wrap">${p.active===false?button('استئناف البيع','cat-one','resume:'+p.id,'secondary'):button('إيقاف البيع مؤقتًا','cat-one','stop:'+p.id,'secondary')}</div>`;
// Two numbers of the home page that are no status of their own: what the marketers see, complete or not, and what is on
// sale with three pieces or fewer left in all stores (the same rule as admin_attention).
const HOME_SETS={app:['في التطبيق',p=>p.status==='published'||p.status==='published_issues'],low:['مخزون منخفض',p=>onSale(p)&&available(p)<=3]};
export const COLLECTION_STATUS={draft:['مسودة','closed'],scheduled:['مجدولة','assigned'],active:['نشطة','delivered'],ended:['منتهية','cancelled']};
export const ISSUES={archived:['المنتج مؤرشف','publish','archived'],name:['اسم المنتج','basics','name'],category:['صنف فعّال','basics','category_id'],price:['سعر البيع','pricing','price'],
 cost:['تكلفة الشركة','pricing','cost'],limit:['الحد الأعلى للقطع في الطلب','pricing','max_order_qty'],profit_cap:['سقف إضافة المسوّقة','pricing','profit_cap'],
 cover:['صورة غلاف','media',''],media:['وسائط سليمة','media',''],content:['ملخص أو وصف','content','summary']};
const ROLES=[['','—'],['card','غلاف البطاقة'],['detail','صورة تفصيلية'],['video_cover','غلاف فيديو']];
const KINDS=[['image','صورة'],['video','فيديو'],['spin360','360° بإطارات'],['panorama','بانوراما']];
// offers: the list of time-limited discounts (admin_offers), read on its own call beside the catalogue; `saved` marks the
// offer just saved or changed, so its row lights up briefly wherever the list is drawn next; `enter` lets the list
// arrive with a short movement once (opening the tab, or the first answer after loading), never on every repaint.
export const blankOffers=()=>({list:null,loading:false,error:'',saved:null,enter:false});
// The offers tab shows the list or the cost report (offerView); offerSwap times the crossfade between them, so a repaint
// in the middle of it continues where it was instead of starting again.
export const blankCatalogue=()=>({data:null,loading:false,error:'',programme:false,view:'table',tab:'products',filters:{search:'',status:'',category:'',collection:'',issue:'',tag:'',rank:'',offerStatus:'',offerSearch:'',availability:''},selected:[],folded:[],popover:null,rankPulse:false,offers:blankOffers(),offerView:'list',offerSwap:null,report:blankOfferReport(),thresholds:blankThresholds()});
const pill=(meta,key)=>{const [label,tone]=meta[key]||[key,'closed'];return `<span class="status-pill s-${tone}"><i></i>${E(label)}</span>`;};
export const thumbOf=p=>{const gallery=p.media?.find(x=>x.kind==='image'&&x.gallery_cover);if(gallery)return gallery.gallery_cover.url||gallery.thumb_url||gallery.url;const m=(p.media||[]).find(x=>x.role==='card'&&x.kind==='image')||(p.media||[]).find(x=>x.kind==='image')||(p.media||[]).find(x=>x.kind==='spin360');return m?(m.thumb_url||m.url||m.frames?.[0]):'';};
const available=p=>Number(p.stock?.on_hand||0)-Number(p.stock?.reserved||0);

// «وصل حديثاً» lists the newest first publication first; «الأكثر طلباً» lists by rank (both sorts keep ties in order).
// The «التوفّر» filter reads the overview (admin_availability_overview) the catalogue carries as c.availability.
// The index of one catalogue the server sent: built once per products array (a new read, a save that reads the catalogue
// again), never per keystroke. Search keys are the rows in the one form of console-search.js; families are listed
// once and sorted once; counts serve the tabs, the status sheet and the ranking switch.
const INDEXES=new WeakMap();
export function catalogueIndex(c){
 const products=c?.products||[];
 let index=INDEXES.get(products);
 if(index)return index;
 const keys=new Array(products.length),byId=new Map(),families=new Map(),status={};
 let fresh=0,popular=0;
 products.forEach((p,i)=>{
  keys[i]=searchable(p.name,...(p.tags||[]),p.category,p.barcode);
  if(!byId.has(p.id))byId.set(p.id,p);
  const fam=famOf(p);
  if(fam){if(!families.has(fam))families.set(fam,[]);families.get(fam).push(p);}
  status[p.status]=(status[p.status]||0)+1;
  if(p.fresh===true)fresh++;
  if(rankOf(p)!=null)popular++;
 });
 for(const members of families.values())members.sort(byOption);
 index={keys,byId,families,status,fresh,popular};
 INDEXES.set(products,index);
 return index;
}
export function filteredProducts(c,f,overview=c?.availability){
 const asked=searcher(f.search),keys=asked.all?null:catalogueIndex(c).keys;
 const rows=(c?.products||[]).filter((p,i)=>(!keys||asked(keys[i]))
  &&(!f.status||(HOME_SETS[f.status]?HOME_SETS[f.status][1](p):p.status===f.status))&&(!f.category||p.category_id===f.category)&&(!f.collection||(p.collections||[]).includes(f.collection))
  &&(!f.issue||(f.issue==='any'?p.issues.length>0:p.issues.includes(f.issue)))&&(!f.tag||(p.tags||[]).includes(f.tag))
  &&(!f.rank||(f.rank==='fresh'?p.fresh===true:rankOf(p)!=null))
  &&(!f.availability||availabilityMatches(overview?.[p.id],f.availability)));
 if(f.rank==='popular')rows.sort((a,b)=>rankOf(a)-rankOf(b));
 if(f.rank==='fresh')rows.sort((a,b)=>(Date.parse(b.published_at)||0)-(Date.parse(a.published_at)||0));
 return rows;
}

// ---- Automatic rankings ----
// Whether any filter other than the ranking narrows the list.
const q=f=>!!((f.search||'').trim()||f.status||f.category||f.collection||f.issue||f.tag||f.availability);
const rankOf=p=>Number.isSafeInteger(p?.popular_rank)&&p.popular_rank>0?p.popular_rank:null;
const onSale=p=>p.active!==false&&!!p.app_published&&!p.archived_at;
const DAY_MS=864e5;
const lastDays=n=>'آخر '+span(n,'يوم');
const names=(list,max=4)=>list.slice(0,max).map(p=>p.name).join('، ')+(list.length>max?` و${counted(list.length-max,'منتج')} غيرها`:'');
// The tags a row or card carries: the best seller in gold first, then «جديد», as the marketer app orders them.
function rankTags(p,pulse=false){
 const rank=rankOf(p),tags=[];
 // The live offer first: the one solid gold tag, as the marketer app draws it.
 if(p.offer)tags.push(offerTag(p.offer));
 if(rank!=null)tags.push(`<span class="rank-tag popular" title="${E('المرتبة '+rank+' بين الأكثر طلبًا من المنتجات المعروضة للبيع')}">${icon('chart-line-up')}<span>الأكثر طلبًا</span> <b class="rank-no"><span class="sr-only">المرتبة </span>${N(rank)}</b></span>`);
 if(p.fresh===true)tags.push(`<span class="rank-tag fresh" title="${E('أول نشر '+longDate(p.published_at))}">${icon('plant')}<span>جديد</span></span>`);
 return tags.length?`<span class="rank-tags${pulse?' pulse':''}">${tags.join('')}</span>`:'';
}
export const RANK_LIMITS={new_count:[1,100,'عدد المنتجات الجديدة بين 1 و100'],new_days:[1,365,'أيام «وصل حديثًا» بين 1 و365'],popular_days:[1,365,'أيام «الأكثر طلبًا» بين 1 و365'],popular_count:[2,50,'عدد منتجات «الأكثر طلبًا» بين 2 و50']};
// The first field out of range, with the server's own message for it, or null.
export function rankingsProblem(values){
 for(const [name,[min,max,message]] of Object.entries(RANK_LIMITS)){const v=values[name];if(!Number.isInteger(v)||v<min||v>max)return {field:name,message};}
 return null;
}
// The field a server message is about (the messages of admin_save_catalogue_rankings), or '' for the whole form.
export const rankingsField=message=>/عدد المنتجات الجديدة/.test(message)?'new_count':/عدد منتجات/.test(message)?'popular_count':/أيام «وصل حديثاً»/.test(message)?'new_days':/أيام «الأكثر طلباً»/.test(message)?'popular_days':'';
// What the windows being typed would show now, from the products already loaded: «وصل حديثاً» from the first publication
// of the products on sale; «الأكثر طلباً» from their net 30-day sales when the window is 30 days (otherwise the server
// counts it on save).
export function rankingsPreview(c,values,now=Date.now()){
 const products=(c?.products||[]).filter(onSale),out={};
 const nd=values.new_days,nc=values.new_count,pd=values.popular_days,pc=values.popular_count;
 if(!Number.isInteger(nc)||nc<1||nc>100)out.fresh='<b>يلزم إدخال عدد بين 1 و100.</b>';
 else if(rankingsProblem({...values,popular_days:1,popular_count:2})?.field==='new_days')out.fresh='<b>يظهر الأثر هنا مع عدد أيام صالح.</b><small>من 1 إلى 365 يومًا.</small>';
 else{
  const roots=new Map((c?.products||[]).map(p=>[p.id,p]));
  const families=new Set(products.map(p=>p.family_id||p.id));
  const cutoff=now-nd*DAY_MS,list=[...families].map(id=>roots.get(id)).filter(p=>p&&!p.arrival_excluded&&Date.parse(p.published_at)>cutoff).sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)||String(a.id).localeCompare(String(b.id))).slice(0,nc);
  out.fresh=`<b>${list.length?`سيظهر الآن: ${counted(list.length,'منتج')} في «وصل حديثًا»`:'لن يظهر الآن أي منتج في «وصل حديثًا»'}</b><small>المنشورة أول مرة منذ ${E(longDate(cutoff))}${list.length?' · '+E(names(list)):''}</small>`;
 }
 const bad=rankingsProblem({new_days:1,new_count:1,popular_days:pd,popular_count:pc});
 if(bad)out.popular=`<b>يظهر الأثر هنا مع قيم صالحة.</b><small>${bad.field==='popular_count'?'من 2 إلى 50 منتجًا.':'من 1 إلى 365 يومًا.'}</small>`;
 else if(pd===30){
  const list=products.filter(p=>Number(p.sold_30d)>0).sort((a,b)=>Number(b.sold_30d)-Number(a.sold_30d)).slice(0,pc);
  out.popular=`<b>أعلى ${counted(pc,'منتج','',{after:true})} في «الأكثر طلبًا»</b><small>${list.length?`يظهر الآن ${counted(list.length,'منتج')}: ${E(names(list))}`:'لا قطع مسلّمة في آخر 30 يومًا بعد؛ تمتلئ القائمة مع أول تسليم.'}</small>`;
 }
 else out.popular=`<b>أعلى ${counted(pc,'منتج','',{after:true})} في «الأكثر طلبًا»</b><small>بالقطع المسلّمة في ${lastDays(pd)} بعد خصم المرتجع، ويُعاد الترتيب على الخادم فور الحفظ.</small>`;
 return out;
}
// The settings sheet: four numbers, each with its rule and the live effect beside it; Enter saves on desktop.
export function rankingsSheet(c,canSave){
 const r={new_count:20,...c.rankings},lock=canSave?'':'readonly';
 const num=(name,label,help)=>{const [min,max]=RANK_LIMITS[name];return `<label class="field rank-field"><span>${label}</span><input name="${name}" type="number" inputmode="numeric" enterkeyhint="done" min="${min}" max="${max}" step="1" required value="${E(r[name])}" aria-describedby="rk-${name}-help rk-${name}-error" ${lock}><small class="field-help" id="rk-${name}-help">${help}</small><small class="field-error" id="rk-${name}-error" role="alert"></small></label>`;};
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · المنتجات والأصناف</span><h2 id="sheet-title">إعداد التصنيفات</h2><p>صفّان يملؤهما النظام تلقائيًا في رئيسية المنتجات بتطبيق المسوّقة.</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="rankings-form" class="rankings-form" novalidate aria-busy="false"><div class="sheet-body">
  <fieldset class="rank-group fresh"><legend>${icon('plant')}<span>«وصل حديثًا»</span></legend>
   <p class="rank-group-note">تظهر أحدث المنتجات ضمن المدة والعدد المحدّدين. تبقى المنتجات السابقة والمنقولة خارج هذا القسم حتى عند إعادة النشر.</p>
   <div class="rank-fields">${num('new_days','مدة شارة «جديد» بالأيام','من 1 إلى 365 يومًا.')}
   ${num('new_count','أقصى عدد للمنتجات الجديدة','من 1 إلى 100 منتج. تُحسب الخيارات منتجًا واحدًا.')}</div>
   <output class="rank-preview" data-rank-preview="fresh" for="new_days new_count" ></output></fieldset>
  <fieldset class="rank-group popular"><legend>${icon('chart-line-up')}<span>«الأكثر طلبًا»</span></legend>
   <p class="rank-group-note">من المنتجات المعروضة للبيع، بالقطع المسلّمة بعد خصم المرتجع؛ الملغى وغير المسلّم لا يُحسب.</p>
   <div class="rank-fields">${num('popular_days','فترة الاحتساب بالأيام','من 1 إلى 365 يومًا.')}
   ${num('popular_count','عدد المنتجات','من 2 إلى 50 منتجًا.')}</div>
   <output class="rank-preview" data-rank-preview="popular" for="popular_days popular_count"></output></fieldset>
  <p class="info-note">${icon('shield-check')} ترى المسوّقة المرتبة وشارة «جديد» فقط، ولا ترى أرقام المبيعات ولا التواريخ.</p>
  ${canSave?'':`<p class="info-note">${icon('eye')} للاطلاع فقط: لا يملك الحساب صلاحية تعديل المنتجات.</p>`}
  <p class="form-error" data-rankings-error role="alert"></p>
 </div>
 <footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ الإعداد</span></button></footer></form>`;
}
// The ranking facts in the studio's publish tab: the first publication and the place among the best sellers.
function rankFacts(p,r,id){
 if(!r||!id)return '';
 const at=Date.parse(p.published_at),until=at+r.new_days*DAY_MS,rank=rankOf(p);
 const published=Number.isFinite(at)?`${E(longDate(at))}<small>${p.arrival_excluded?'من منتجات سابقة أو منقولة':until>Date.now()?(p.fresh?'مؤهّل لشارة «جديد» حتى '+E(longDate(until)):'خارج عدد المنتجات الجديدة'):'خرج من «وصل حديثًا» في '+E(longDate(until))}</small>`
  :'لم يُنشر بعد<small>يُسجَّل التاريخ عند أول نشر، ويبقى ثابتًا بعد الإخفاء وإعادة النشر.</small>';
 const place=rank!=null?`المرتبة ${N(rank)} من ${N(r.popular_count)}`:onSale(p)?'خارج القائمة الآن':'لا يدخل الترتيب ما دام غير معروض للبيع';
 return `<section class="wide rank-facts" data-rank-facts aria-label="التصنيف التلقائي"><h3>التصنيف التلقائي</h3><dl>
  <div><dt>${icon('plant')} أول نشر</dt><dd>${published}</dd></div>
  <div><dt>${icon('chart-line-up')} «الأكثر طلبًا»</dt><dd>${place}<small title="القطع المسلّمة في آخر 30 يومًا بعد خصم المرتجع">صافي بيع 30 يومًا: ${N(p.sold_30d||0)}</small></dd></div></dl></section>`;
}
const select=(key,label,options,value)=>`<label class="field compact"><span>${E(label)}</span><select data-cat-filter="${key}">${options.map(([v,l])=>`<option value="${E(v)}" ${String(v)===String(value??'')?'selected':''}>${E(l)}</option>`).join('')}</select></label>`;
const popover=(name,st,summary,panel,cls='',title='')=>`<details class="popover ${cls}" data-popover="${name}" ${st.popover===name?openAgain(name):''}><summary${title?` title="${E(title)}"`:''}>${summary}</summary><div class="popover-panel ${name}-panel">${panel}</div></details>`;

const availCell=(p,av)=>`<td class="avail-cell">${availabilityBadge(p.id,av?.[p.id],{loading:!av,compact:true})}</td>`;
// Rows reserve the same space as the empty tile. Cards keep their responsive aspect ratio.
export const productThumb=(url,card=false)=>`<img src="${E(url)}" alt="" loading="lazy" decoding="async"${card?'':' width="40" height="40"'} referrerpolicy="no-referrer">`;
function productRow(p,d,selected,pulse,av,tiered){
 const thumb=thumbOf(p),avail=available(p),cols=(p.collections||[]).length;
 return `<tr class="product-row" data-row-product="${E(p.id)}">
  <td class="select-cell"><input type="checkbox" data-select-product="${E(p.id)}" ${selected?'checked':''} aria-label="تحديد ${E(p.name)}"></td>
  <td class="thumb-cell">${thumb?productThumb(thumb):`<span class="thumb-empty">${icon('image')}</span>`}</td>
  <td><span class="cell-pair"><button type="button" class="record-link" data-action="edit" data-value="product:${E(p.id)}"><b class="clip">${E(p.name)}</b></button><small class="clip">${E(p.sales_unit||'قطعة')}${(p.tags||[]).length?' · '+E(p.tags.slice(0,3).join('، ')):''}</small>${rankTags(p,pulse)}</span></td>
  <td><span class="cell-pair"><span class="clip">${E(p.category||'بلا صنف')}</span>${cols?`<small>${counted(cols,'مجموعة')}</small>`:''}</span></td>
  <td><span class="cell-pair">${p.offer?`<b class="amount offer-now">${M(p.offer.admin_price)}</b><small class="offer-was"><s>${M(p.price)}</s><span class="sr-only"> قبل العرض</span></small>`:`<b class="amount">${M(p.price)}</b>${p.price_usd!=null?`<small dir="ltr">$${E(p.price_usd)}${p.manual_prices?'':' · آلي'}</small>`:''}`}</span></td>
  <td><span class="cell-pair"><span class="amount">${M(p.cost)}</span><small>${p.openMargin?'ربح مفتوح · دون سقف نسبي':p.marketer_profit_cap!=null?(tiered?'شرائح حتى ':'سقف ')+E(p.marketer_profit_cap)+'%':'بلا سقف'}</small></span></td>
  <td>${p.max_order_qty?N(p.max_order_qty):'—'}</td>
  <td><span class="cell-pair"><b class="${avail<=0?'stock-out':avail<5?'stock-low':''}">${N(avail)}</b><small title="القطع المسلّمة في آخر 30 يومًا بعد خصم المرتجع">صافي بيع 30 يومًا: ${N(p.sold_30d||0)}</small></span></td>
  ${availCell(p,av)}
  <td>${p.issues.length?`<span class="readiness bad" title="${E(p.issues.map(i=>(ISSUES[i]||[i])[0]).join('، '))}">${counted(p.issues.length,'بيان','ناقص')}</span>`:'<span class="readiness ok">جاهز</span>'}</td>
  <td>${pill(PRODUCT_STATUS,p.status)}</td>
  <td class="row-actions">${button('تعديل','edit','product:'+p.id,'text')}</td></tr>`;
}
// ---- Product options in the list (docs/product-options.ar.md) ----
// A family is its first product (the root, whose id the options carry in family_id) and its options; each option is a
// product with its own stock, media and barcode, sharing the family's price. The table draws the family as a header row
// with its options under it (folded on request); the cards draw one card per family with a chip per option.
export const famOf=p=>p?.option_value!=null?(p.family_id||p.id):null;
export const swatchOk=s=>/^#[0-9a-f]{6}$/i.test(s||'')?s:'';
const byOption=(a,b)=>(a.option_position??0)-(b.option_position??0)||String(a.option_value).localeCompare(String(b.option_value),'ar');
// A family's members in option order, from the catalogue's index when this is the catalogue's own products array.
const productById=(products,id)=>INDEXES.get(products)?.byId.get(id)||products.find(x=>x.id===id);
export const familyOf=(products,fam)=>INDEXES.get(products)?.families.get(fam)?.slice()||products.filter(x=>famOf(x)===fam).sort(byOption);
const dot=p=>{const s=swatchOk(p.option_swatch);return s?`<i class="fam-dot" style="--sw:${s}" aria-hidden="true"></i>`:'';};
const outOf=p=>available(p)<=0;
function familyRow(root,all,shown,selected,pulse,open,av,tiered){
 const thumb=thumbOf(root)||all.map(thumbOf).find(Boolean)||'',name=root.family_name||root.name,avail=all.reduce((s,m)=>s+Math.max(0,available(m)),0);
 const out=all.filter(outOf).length,picked=all.filter(m=>selected.has(m.id)).length,cols=(root.collections||[]).length;
 const partial=shown.length<all.length?` · المطابق ${N(shown.length)}`:'';
 return `<tr class="family-row${open?' open':''}" data-family-row="${E(root.id)}" data-row-product="${E(root.id)}">
  <td class="select-cell"><input type="checkbox" data-select-family="${E(root.id)}" ${picked&&picked===all.length?'checked':''} ${picked&&picked<all.length?'data-partial':''} aria-label="تحديد خيارات ${E(name)} كلها"></td>
  <td class="thumb-cell">${thumb?productThumb(thumb):`<span class="thumb-empty">${icon('swatches')}</span>`}</td>
  <td><span class="fam-head-cell"><button type="button" class="fam-toggle" data-action="cat-family" data-value="${E(root.id)}" aria-expanded="${open}" aria-label="${open?'طيّ':'إظهار'} خيارات ${E(name)}">${icon('caret-down')}</button><span class="fam-head-text"><button type="button" class="record-link" data-action="edit" data-value="product:${E(root.id)}"><b class="clip">${E(name)}</b></button>
   <small class="fam-sub">${icon('swatches')}<span>${E(counted(all.length,'خيار'))} · ${E(root.option_name||'الخيار')}${partial}</span></small>
   <span class="fam-values" aria-hidden="true">${all.slice(0,4).map(m=>`<span class="fam-value-chip${outOf(m)?' out':''}">${dot(m)}${E(m.option_value)}</span>`).join('')}${all.length>4?`<span class="fam-value-chip more">+${N(all.length-4)}</span>`:''}</span>${rankTags(root,pulse)}</span></span></td>
  <td><span class="cell-pair"><span class="clip">${E(root.category||'بلا صنف')}</span>${cols?`<small>${counted(cols,'مجموعة')}</small>`:''}</span></td>
  <td><span class="cell-pair">${root.offer?`<b class="amount offer-now">${M(root.offer.admin_price)}</b><small class="offer-was"><s>${M(root.price)}</s><span class="sr-only"> قبل العرض</span></small>`:`<b class="amount">${M(root.price)}</b>`}<small>سعر واحد للخيارات</small></span></td>
  <td><span class="cell-pair"><span class="amount">${M(root.cost)}</span><small>${root.openMargin?'ربح مفتوح · دون سقف نسبي':root.marketer_profit_cap!=null?(tiered?'شرائح حتى ':'سقف ')+E(root.marketer_profit_cap)+'%':'بلا سقف'}</small></span></td>
  <td>${root.max_order_qty?N(root.max_order_qty):'—'}</td>
  <td><span class="cell-pair"><b class="${avail<=0?'stock-out':''}">${N(avail)}</b><small>${out?`النافد ${N(out)} من ${N(all.length)}`:'كل الخيارات متوفرة'}</small></span></td>
  ${availCell(root,av)}
  <td>${root.issues.length?`<span class="readiness bad" title="${E(root.issues.map(i=>(ISSUES[i]||[i])[0]).join('، '))}">${counted(root.issues.length,'بيان','ناقص')}</span>`:'<span class="readiness ok">جاهز</span>'}</td>
  <td>${pill(PRODUCT_STATUS,root.status)}</td>
  <td class="row-actions">${button('تعديل','edit','product:'+root.id,'text')}</td></tr>`;
}
// An option under its family: its value, colour, own stock, readiness (its media) and state; the family's terms stay on
// the header row above it.
function optionRow(p,root,selected,last,av){
 const thumb=thumbOf(p),avail=available(p),out=avail<=0;
 return `<tr class="product-row option-row${out?' is-out':''}${last?' last':''}" data-row-product="${E(p.id)}">
  <td class="select-cell"><input type="checkbox" data-select-product="${E(p.id)}" ${selected?'checked':''} aria-label="تحديد ${E(p.name)}"></td>
  <td class="thumb-cell">${thumb?productThumb(thumb):`<span class="thumb-empty">${icon('image')}</span>`}</td>
  <td><span class="fam-branch" aria-hidden="true"></span><button type="button" class="record-link fam-option" data-action="edit" data-value="product:${E(p.id)}">${dot(p)}<b class="clip">${E(p.option_value)}</b><span class="sr-only"> · ${E(root.family_name||root.name)}</span></button>${p.id===root.id?'<span class="fam-root-tag">الرئيسي</span>':''}<small class="clip"${p.barcode?' dir="ltr"':''}>${p.barcode?E(p.barcode):'بلا باركود'}</small></td>
  <td colspan="4" class="fam-same"><small>${E(root.option_name||'الخيار')}: ${E(p.option_value)} · السعر والتكلفة والحدود من العائلة</small></td>
  <td><span class="cell-pair"><b class="${out?'stock-out':avail<5?'stock-low':''}">${out?'نافد':N(avail)}</b><small title="القطع المسلّمة في آخر 30 يومًا بعد خصم المرتجع">صافي بيع 30 يومًا: ${N(p.sold_30d||0)}</small></span></td>
  ${availCell(p,av)}
  <td>${p.issues.length?`<span class="readiness bad" title="${E(p.issues.map(i=>(ISSUES[i]||[i])[0]).join('، '))}">${counted(p.issues.length,'بيان','ناقص')}</span>`:'<span class="readiness ok">جاهز</span>'}</td>
  <td>${pill(PRODUCT_STATUS,p.status)}</td>
  <td class="row-actions">${button('تعديل','edit','product:'+p.id,'text')}</td></tr>`;
}
// The table body: products as before, and each family once, where its first matching option falls.
function productRows(rows,products,d,selected,pulse,folded,av,tiered){
 const seen=new Set(),shownIds=new Set(rows.map(p=>p.id));let html='';
 for(const p of rows){
  const fam=famOf(p);
  if(!fam){html+=productRow(p,d,selected.has(p.id),pulse,av,tiered.has(p.id));continue;}
  if(seen.has(fam))continue;seen.add(fam);
  const all=familyOf(products,fam),root=productById(products,fam)||all[0],shown=all.filter(m=>shownIds.has(m.id)),open=!folded.includes(fam);
  html+=familyRow(root,all,shown,selected,pulse,open,av,tiered.has(root.id))+(open?shown.map((m,i)=>optionRow(m,root,selected.has(m.id),i===shown.length-1,av)).join(''):'');
 }
 return html;
}
function familyCard(root,all,shown,index,pulse,av){
 const thumb=thumbOf(root)||all.map(thumbOf).find(Boolean)||'',name=root.family_name||root.name,ids=new Set(shown.map(m=>m.id)),max=6;
 const chip=m=>`<button type="button" class="fam-chip${outOf(m)?' out':''}${ids.has(m.id)?'':' dim'}" data-action="edit" data-value="product:${E(m.id)}" aria-label="${E(`تعديل خيار ${m.option_value}${outOf(m)?' (نافد)':''}`)}">${dot(m)}<span>${E(m.option_value)}</span></button>`;
 return `<article class="product-card family-card" style="--index:${Math.min(index,6)}"><button type="button" class="product-image" data-action="edit" data-value="product:${E(root.id)}" aria-label="تعديل ${E(name)}">${thumb?productThumb(thumb,true):`<span class="product-placeholder">${icon('swatches')}</span>`}<span class="card-status">${pill(PRODUCT_STATUS,root.status)}</span><span class="fam-count">${icon('swatches')}${E(counted(all.length,'خيار'))}</span></button>
  <div class="product-content"><small>${E(root.category||'بلا صنف')} · ${E(root.option_name||'الخيار')}</small><h2>${E(name)}</h2>${rankTags(root,pulse)}<div class="avail-card">${availabilityBadge(root.id,av?.[root.id],{loading:!av,compact:true})}</div><div class="fam-chips" role="group" aria-label="${E('خيارات '+name)}">${all.slice(0,max).map(chip).join('')}${all.length>max?`<button type="button" class="fam-chip more" data-action="edit" data-value="product:${E(root.id)}" aria-label="${E(`كل خيارات ${name}`)}">+${N(all.length-max)}</button>`:''}</div><div class="product-pricing"><strong${root.offer?' class="offer-now"':''}>${M(root.offer?root.offer.admin_price:root.price)}${root.offer?`<s class="offer-was">${M(root.price)}</s>`:''}</strong><small>${root.issues.length?counted(root.issues.length,'بيان','ناقص'):'سعر واحد للخيارات'}</small></div></div></article>`;
}
function productCards(rows,products,pulse,av){
 const seen=new Set(),shownIds=new Set(rows.map(p=>p.id)),out=[];
 for(const p of rows){
  const fam=famOf(p);
  if(!fam){out.push(i=>productCard(p,i,pulse,av));continue;}
  if(seen.has(fam))continue;seen.add(fam);
  const all=familyOf(products,fam),root=productById(products,fam)||all[0];
  out.push(i=>familyCard(root,all,all.filter(m=>shownIds.has(m.id)),i,pulse,av));
 }
 return out.map((draw,i)=>draw(i)).join('');
}
function productCard(p,index,pulse,av){
 const thumb=thumbOf(p);
 return `<article class="product-card" style="--index:${Math.min(index,6)}"><button type="button" class="product-image" data-action="edit" data-value="product:${E(p.id)}" aria-label="تعديل ${E(p.name)}">${thumb?productThumb(thumb,true):`<span class="product-placeholder">${icon('leaf')}</span>`}<span class="card-status">${pill(PRODUCT_STATUS,p.status)}</span></button>
  <div class="product-content"><small>${E(p.category||'بلا صنف')}</small><h2>${E(p.name)}</h2>${rankTags(p,pulse)}<div class="avail-card">${availabilityBadge(p.id,av?.[p.id],{loading:!av,compact:true})}</div><div class="product-pricing"><strong${p.offer?' class="offer-now"':''}>${M(p.offer?p.offer.admin_price:p.price)}${p.offer?`<s class="offer-was">${M(p.price)}</s>`:''}</strong><small>${p.issues.length?counted(p.issues.length,'بيان','ناقص'):'جاهز للنشر'}</small></div></div></article>`;
}
// Phones list the products as short rows: picture, name, price and what is available; a press on the row edits, its box
// selects. The view chosen here (st.phoneView) is the phone's own, so the desktop finds its table or cards as it left them.
const lineThumb=(url,i)=>`<span class="cat-line-thumb">${url?productThumb(url):icon(i)}</span>`;
const linePrice=p=>p.offer?`<b class="amount offer-now">${M(p.offer.admin_price)}</b><s class="offer-was">${M(p.price)}</s><span class="sr-only"> قبل العرض</span>`:`<b class="amount">${M(p.price)}</b>`;
const lineState=p=>`${['published','published_issues'].includes(p.status)?'':pill(PRODUCT_STATUS,p.status)}${p.issues.length?`<span class="readiness bad">${counted(p.issues.length,'بيان','ناقص')}</span>`:''}`;
const lineStock=(n,out='نافد')=>`<span class="cat-line-stock ${n<=0?'stock-out':n<5?'stock-low':''}">${n<=0?out:'المتاح '+N(n)}</span>`;
const lineOpen=(id,name,thumb,note,facts)=>`<button type="button" class="cat-line-open" data-action="edit" data-value="product:${E(id)}">${thumb}<span class="cat-line-text"><b><span class="sr-only">تعديل </span>${E(name)}</b><small>${note}</small><span class="cat-line-facts">${facts}</span></span>${icon('pencil-simple')}</button>`;
function productLine(p,picked){
 return `<article class="cat-line" data-row-product="${E(p.id)}"><label class="cat-line-pick"><input type="checkbox" data-select-product="${E(p.id)}" ${picked?'checked':''} aria-label="تحديد ${E(p.name)}"></label>
  ${lineOpen(p.id,p.name,lineThumb(thumbOf(p),'image'),E([p.category||'بلا صنف',p.sales_unit||'قطعة'].join(' · ')),linePrice(p)+lineStock(available(p))+lineState(p))}</article>`;
}
// A family is one row with its options folded under it; `open:<id>` in st.folded unfolds them here (the table folds by the id).
function familyLines(root,all,shown,selected,open){
 const name=root.family_name||root.name,avail=all.reduce((s,m)=>s+Math.max(0,available(m)),0),out=all.filter(outOf).length,marks=familyMarks(all,root.id,selected);
 return `<article class="cat-line cat-line-family" data-row-product="${E(root.id)}"><label class="cat-line-pick"><input type="checkbox" data-select-family="${E(root.id)}" ${marks.checked?'checked':''} ${marks.partial?'data-partial':''} aria-label="تحديد خيارات ${E(name)} كلها"></label>
  ${lineOpen(root.id,name,lineThumb(thumbOf(root)||all.map(thumbOf).find(Boolean),'swatches'),E(root.category||'بلا صنف'),linePrice(root)+lineStock(avail)+lineState(root))}
  <button type="button" class="cat-line-more" data-action="cat-family" data-value="open:${E(root.id)}" aria-expanded="${open}"><span>${E(counted(all.length,'خيار'))}${shown.length<all.length?' · المطابق '+N(shown.length):''}${out?' · النافد '+N(out):''}</span>${icon('caret-down')}</button>
  ${open?`<div class="cat-line-options">${shown.map(m=>`<div class="cat-line" data-row-product="${E(m.id)}"><label class="cat-line-pick"><input type="checkbox" data-select-product="${E(m.id)}" ${selected.has(m.id)?'checked':''} aria-label="تحديد ${E(m.name)}"></label>
   ${lineOpen(m.id,m.option_value,lineThumb(thumbOf(m),'image'),dot(m)+E(root.option_name||'الخيار')+(m.id===root.id?' · الرئيسي':''),lineStock(available(m))+lineState(m))}</div>`).join('')}</div>`:''}</article>`;
}
function productLines(rows,products,selected,folded){
 const seen=new Set(),shownIds=new Set(rows.map(p=>p.id));let html='';
 for(const p of rows){
  const fam=famOf(p);
  if(!fam){html+=productLine(p,selected.has(p.id));continue;}
  if(seen.has(fam))continue;seen.add(fam);
  const all=familyOf(products,fam);
  html+=familyLines(productById(products,fam)||all[0],all,all.filter(m=>shownIds.has(m.id)),selected,folded.includes('open:'+fam));
 }
 return html;
}

// Keep a family and its visible options on one page. Search and bulk selection
// still use every filtered SKU; only the expensive table/card markup is paged.
// Another filter, or another order (sort), begins at the first page.
export function catalogueSlice(st,rows,sort=''){
 const size=50,query=JSON.stringify(st.filters)+(sort?' '+sort:'');
 const groups=new Map();
 for(const product of rows){
  const key=famOf(product)||product.id;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(product);
 }
 const total=groups.size;
 const offset=st.page?.query===query?Math.min(st.page.offset,lastOffset(total,size)):0;
 return {query,offset,total,size,visible:[...groups.values()].slice(offset,offset+size).flat()};
}

// The filters button's counts: on phones the ranking and the status are among the sheet's filters.
export function filterCounts(f,r){
 const active=['category','collection','issue','tag','availability'].filter(k=>f[k]).length,inSheet=active+(r&&f.rank?1:0)+(f.status?1:0);
 return {wide:active?' ('+N(active)+')':'',narrow:inSheet?' ('+N(inSheet)+')':''};
}
// The rows the products tab lists: the filtered products, with the open-margin mark of the pricing alerts.
export function catalogueRows(c,f,sorts=null){
 const opened=new Set(c?.price_guidance?.open||[]);
 return arranged(filteredProducts(c,f).map(p=>opened.has(p.id)?{...p,openMargin:true}:p),c,sorts);
}
// In the order of a heading (console-sort.js). It is taken over every product at the press, so a filter, a saved price or a new
// reading moves nothing. The options of a family stand together, at the place of its own numbers.
function arranged(rows,c,sorts){
 if(!sorts||!sorts.param('products'))return rows;
 const products=c?.products||[],{byId}=catalogueIndex(c),states=Object.keys(PRODUCT_STATUS),places=AVAIL_FILTERS.map(([state])=>state);
 const root=p=>famOf(p)&&byId.get(famOf(p))||p,all=p=>famOf(p)?familyOf(products,famOf(p)):[p],place=(list,key)=>{const at=list.indexOf(key);return at<0?null:at;};
 const order=new Map(sorts.arrange('products',products,{name:p=>root(p).family_name||root(p).name,category:p=>root(p).category,price:p=>Number(root(p).offer?.admin_price??root(p).price),cost:p=>Number(root(p).cost),
  limit:p=>Number(root(p).max_order_qty)||null,stock:p=>all(p).reduce((sum,m)=>sum+Math.max(0,available(m)),0),availability:p=>place(places,c.availability?.[root(p).id]?.state),
  issues:p=>root(p).issues.length,status:p=>place(states,root(p).status)}).map((p,i)=>[p.id,i]));
 return [...rows].sort((a,b)=>order.get(a.id)-order.get(b.id));
}
// The lines of that list in its order, an option by its product: what «السابق» and «التالي» of a product walk through.
export const catalogueLines=s=>[...new Set(catalogueRows(s.catalogue.data,s.catalogue.filters,s.sorts).map(p=>famOf(p)||p.id))];
// Whether every listed product is ticked: the header box of the table.
export const allSelected=(rows,selected)=>!!rows.length&&rows.every(p=>selected.has(p.id));
// A family's box: ticked when all its options are, half-ticked when some are (the header row of the table).
export function familyMarks(products,fam,selected){
 const all=familyOf(products,fam),picked=all.filter(m=>selected.has(m.id)).length;
 return {checked:!!picked&&picked===all.length,partial:!!picked&&picked<all.length};
}
// The bulk bar over the ticked products (empty when none is ticked).
export function catalogueBulk(s,selected=new Set(s.catalogue.selected)){
 if(!selected.size)return '';
 const d=s.data,st=s.catalogue,collections=st.data?.collections||[],rows=catalogueRows(st.data,st.filters),{total,size}=catalogueSlice(st,rows,s.sorts?.of('products'));
 const scope=total>size?`<small>تحديد الكل يشمل النتائج المطابقة في كل الصفحات (${N(rows.length)} مع الخيارات).</small>`:'';
 const actions=`${button('نشر','cat-bulk','publish','secondary')}${button('إخفاء من التطبيق','cat-bulk','unpublish','secondary')}${button('إيقاف البيع','cat-bulk','stop','secondary')}${button('استئناف البيع','cat-bulk','resume','secondary')}${button('أرشفة','cat-bulk','archive','secondary')}${button('إلغاء الأرشفة','cat-bulk','unarchive','secondary')}
  <label class="filter-control"><span class="sr-only">نقل إلى صنف</span><select data-cat-bulk="set_category"><option value="">نقل إلى صنف…</option>${d.categories.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>
  <label class="filter-control"><span class="sr-only">إضافة إلى مجموعة</span><select data-cat-bulk="add_collection"><option value="">إضافة إلى مجموعة…</option>${collections.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>
  <label class="filter-control"><span class="sr-only">إزالة من مجموعة</span><select data-cat-bulk="remove_collection"><option value="">إزالة من مجموعة…</option>${collections.map(x=>`<option value="${E(x.id)}">${E(x.name)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
 // Not shown before the server said that it has the price table (console-product-prices.js).
 const prices=s.canPrice?.()?button('تعديل الأسعار','prices-open','','secondary','tag'):'';
 return `<div class="bulk-bar" role="region" aria-label="إجراءات جماعية"><b>${counted(selected.size,'منتج','محدد')}</b>${onPhone()?'':scope}
  ${prices}${onPhone()?phoneSheet('cat-bulk','إجراءات '+counted(selected.size,'منتج','محدد'),`${icon('stack')}<span>الإجراءات</span>`,`<div class="cat-bulk-actions">${scope}${actions}</div>`):actions}${button('إلغاء التحديد','cat-select-none','','text')}</div>`;
}
// The cards arrive once, when the list first opens. A redraw during it goes on from where they are; later ones change at once.
const ARRIVAL=800;
const arriving=st=>{const past=st.cardsAt?Math.round(performance.now()-st.cardsAt):0;return past>ARRIVAL?' data-still':past?` style="--past:-${past}ms"`:'';};
// The part of the products tab that follows the filters, the page and the selection: the warning, the bulk bar, the
// list (table or cards) with its caption and pager. cataloguePage draws it inside the page; the console draws it alone.
// The filters sheet's button; the list's partial repaint (paintCatalogueResults) writes it again.
export const showResults=n=>'عرض النتائج ('+N(n)+')';
export function catalogueResults(s){
 const d=s.data,st=s.catalogue,c=st.data,f=st.filters,products=c?.products||[];
 const index=catalogueIndex(c),counts=Object.fromEntries(Object.keys(PRODUCT_STATUS).map(k=>[k,index.status[k]||0]));
 const rows=catalogueRows(c,f,s.sorts),th=heads(s,'products'),selected=new Set(st.selected),r=c.rankings,pulse=st.rankPulse&&!st.loading;
 const {visible,total,size,offset}=catalogueSlice(st,rows,s.sorts?.of('products'));
 const pages=total>size?pager({total,size,offset,action:'cat-products-page',noun:'منتج',label:'صفحات المنتجات'}):'';
 const warning=st.availabilityError?`<p class="form-error padded" role="alert">تعذّر تحديث التوفّر. ${st.availabilityAt?'آخر قراءة '+E(date(st.availabilityAt))+'.':'يلزم التحقق من التوفّر قبل الاعتماد عليه.'} ${button('إعادة المحاولة','cat-retry-availability','','text')}</p>`:'';
 const phone=onPhone(),view=phone?st.phoneView||'rows':st.view;
 const caption=`<div class="table-caption"${resultOf(rows.length,'منتج')}>${N(rows.length)} من ${counted(products.length,'منتج','',{after:true})} · المنشور ${N(counts.published)} · منه بنواقص ${N(counts.published_issues)} · المسودات ${N(counts.draft)}</div>`;
 // An empty ranking says what fills it, so an empty list never reads as a fault.
 const rankEmpty=r&&f.rank&&!rows.length&&!q(f)?(f.rank==='fresh'?noRows({level:2,title:'لا منتجات في «وصل حديثًا» الآن',text:'يظهر هنا كل منتج معروض للبيع نُشر أول مرة في '+lastDays(r.new_days)+'.',add:clearButton('list-clear','products'),icon:'plant'})
  :noRows({level:2,title:'لا منتجات في «الأكثر طلبًا» الآن',text:'تمتلئ القائمة بالقطع المسلّمة في '+lastDays(r.popular_days)+' بعد خصم المرتجع.',add:clearButton('list-clear','products'),icon:'chart-line-up'})):'';
 let body=warning+(!rows.length?rankEmpty||noRows({level:2,filtered:!!products.length,clear:clearButton('list-clear','products'),title:'لا منتجات بعد',text:'لكل منتج ملف واحد: صوره وسعره ومخزونه.'})
  :phone&&view==='rows'?`<label class="cat-lines-all"><input type="checkbox" data-select-all ${allSelected(rows,selected)?'checked':''}><span>تحديد الكل</span></label><div class="cat-lines">${productLines(visible,products,selected,st.folded||[])}</div>${caption}`
  :view==='cards'?`<section class="product-grid padded-grid"${arriving(st)}>${productCards(visible,products,pulse,c.availability)}</section>`
  :`<div class="table-scroll"><table class="catalogue-table"><thead><tr><th class="select-cell"><input type="checkbox" data-select-all ${allSelected(rows,selected)?'checked':''} aria-label="${pages?'تحديد كل المنتجات المطابقة في جميع الصفحات':'تحديد كل المنتجات المعروضة'}"></th><th><span class="sr-only">الصورة</span></th>${th('name','المنتج')}${th('category','الصنف')}${th('price','السعر')}${th('cost','التكلفة والسقف')}${th('limit','حد الطلب')}${th('stock','المتاح')}${th('availability','التوفّر')}${th('issues','الجاهزية')}${th('status','الحالة')}<th><span class="sr-only">الإجراءات</span></th></tr></thead><tbody>${productRows(visible,products,d,selected,pulse,st.folded||[],c.availability,new Set(c.marketer_tiers?.enabled?c.marketer_tiers.product_ids:[]))}</tbody></table></div>
  ${caption}`);
 // Last, over the bottom of the list: it covers what comes there and never moves a row (moveBulk in console-app.js).
 body+=pages+`<div class="cat-bulk-slot" data-cat-bulk-slot>${catalogueBulk(s,selected)}</div>`;
 return {html:body,shown:rows.length};
}

export function cataloguePage(s){
 const d=s.data,st=s.catalogue||blankCatalogue(),c=st.data,f=st.filters;
 const products=c?.products||[],collections=c?.collections||[];
 const index=catalogueIndex(c),counts=Object.fromEntries(Object.keys(PRODUCT_STATUS).map(k=>[k,index.status[k]||0]));
 const offerList=st.offers?.list;
 const tabs=`<div class="segmented compact-tabs" role="tablist" aria-label="أقسام المنتجات">${[['products','المنتجات',products.length],['collections','المجموعات التسويقية',collections.length],['categories','الأصناف',d.categories.length],['offers','العروض',offerList?offerList.length:st.offers?.error?'—':null],['inquiries','استعلامات التوفّر',s.inquiries?.list?inquiryGroups(s.inquiries.list).length:s.inquiries?.error?'—':null]].map(([k,l,n])=>
  `<button type="button" role="tab" aria-selected="${st.tab===k}" class="button ${st.tab===k?'selected':'plain'}" data-action="cat-tab" data-value="${k}">${k==='offers'?icon('ticket'):k==='inquiries'?icon('chat-circle'):''}<span>${E(l)}</span> <b class="count-label">${n==null?'…':typeof n==='string'?n:N(n)}</b></button>`).join('')}</div>`;
 let body='',tools='',action='',rankBar='',viewSwitch='';
 // The offers read their own list, so they draw (and fail) on their own, whatever the catalogue's own read did.
 if(st.tab==='offers')({body,tools,action,bar:rankBar}=offersWorkspace(s,st,c,d));
 else if(st.tab==='inquiries')body=`<p class="info-note padded-note">${icon('chat-circle')} حين لا يتوفر منتج في محافظتها، تضغط المسوّقة «نبّهيني عند التوفّر» فيصل استعلامها هنا. ردّي مرة واحدة على كل من سأل عن المنتج نفسه في المحافظة نفسها.</p>`+inquiriesWorkspace(s.inquiries||blankInquiries(),!s.scoped||s.permissions?.get('catalogue')==='write');
 else if(!c&&st.error)body=`<p class="form-error padded" role="alert">${E(st.error)} ${button('إعادة المحاولة','cat-reload','','text')}</p>`;
 else if(!c)body='<p class="padded" role="status">جارٍ تحميل المنتجات والأصناف…</p>';
 else if(st.tab==='products'){
  // The list, its pager and caption and the bulk bar sit in their own slot: a keystroke, a filter, a page or a ticked box
  // redraws that slot alone (paintCatalogueResults in console-app.js), never the bar, the tabs or the search field.
  const res=catalogueResults(s);
  const statusPanel=`<div class="popover-sheet-head"><b>حالة المنتج</b>${button('تم','popover-close','','text')}</div><div class="order-facets" role="group" aria-label="حالة المنتج"><button type="button" class="facet-row ${f.status?'':'selected'}" data-action="cat-status" data-value=""><span>كل المنتجات</span><b>${N(products.length)}</b></button>${[...Object.entries(HOME_SETS),...Object.entries(PRODUCT_STATUS)].map(([k,[l]])=>`<button type="button" class="facet-row ${f.status===k?'selected':''}" data-action="cat-status" data-value="${k}"><span>${E(l)}</span><b>${N(HOME_SETS[k]?products.filter(HOME_SETS[k][1]).length:counts[k])}</b></button>`).join('')}</div>`;
  // «تصنيف تلقائي»: one choice drawn twice, a segmented row under the bar on desktop and rows in the filters sheet on
  // phones (CSS shows one); each is its own radio group, so the visible one keeps the arrow keys.
  const r=c.rankings;
  const rule={fresh:r&&`حتى ${N(r.new_count??20)} من الإضافات الجديدة في ${lastDays(r.new_days)}`,popular:r&&`أعلى ${N(r.popular_count)} بالقطع المسلّمة في ${lastDays(r.popular_days)} بعد المرتجع`};
  const rankChoice=where=>`<fieldset class="rank-switch"${where==='bar'?' aria-describedby="cat-rank-note"':''}><legend class="sr-only">تصنيف تلقائي</legend><span class="rank-label" aria-hidden="true">تصنيف تلقائي</span><div class="rank-options">${[['','الكل',products.length,'squares-four'],['fresh','وصل حديثًا',index.fresh,'plant'],['popular','الأكثر طلبًا',index.popular,'chart-line-up']]
   .map(([v,l,n,i])=>`<label class="rank-option ${v||'all'}"${where==='bar'&&rule[v]?` title="${E(rule[v])}"`:''}><input type="radio" name="cat-rank-${where}" value="${v}" data-cat-filter="rank" ${(f.rank||'')===v?'checked':''}>${icon(i)}<span>${E(l)}</span><b>${N(n)}</b></label>`).join('')}</div></fieldset>`;
  const rankNote=id=>r?`<p class="rank-note"${id?` id="${id}"`:''}>«وصل حديثًا»: ${E(rule.fresh)} · «الأكثر طلبًا»: ${E(rule.popular)}</p>`:'';
  const rankSettings=(r?button('إعداد التصنيفات','cat-rankings','','text','faders'):'')
    +button('خطط ساعدني','cat-gallery-plans','','secondary','faders')
    +(c.price_guidance?button('تنبيهات التسعير','cat-price-guidance','','secondary','faders'):'')
    +(c.marketer_tiers?button(c.marketer_tiers.enabled?'شرائح الربح · '+N(c.marketer_tiers.product_ids.length):'سقف ربح المسوّقة','cat-marketer-tiers','','secondary','percent'):'');
  // The quiet row of a desk: the ranking choice, then every tool that is not used at each visit, one press away. A phone
  // has the same tools in the filters sheet and above the list.
  if(!onPhone())rankBar=`<div class="rank-bar cat-tools">${r?rankChoice('bar')+rankNote('cat-rank-note'):''}<div class="quiet-tools" role="group" aria-label="أدوات القائمة" data-view-tools>${rankSettings}${button('جاهزية الإطلاق','cat-launch','','text','shield-check')}${st.view==='table'?columnsButton():''}</div></div>`;
  const statusFilter=onPhone()?select('status','حالة المنتج',[['','كل المنتجات ('+N(products.length)+')'],...[...Object.entries(HOME_SETS),...Object.entries(PRODUCT_STATUS)].map(([k,[l]])=>[k,l+' ('+N(HOME_SETS[k]?products.filter(HOME_SETS[k][1]).length:counts[k])+')'])],f.status):'';
  // The count on the filters button: on phones the ranking choice is one of the sheet's filters.
  const {wide,narrow}=filterCounts(f,r);
  const filtersPanel=`<div class="popover-sheet-head"><b>فلاتر المنتجات</b>${button('تم','popover-close','','text')}</div>
   ${r?`<section class="rank-in-sheet">${rankChoice('sheet')}<div class="rank-sheet-foot">${rankNote()}${rankSettings}</div></section>`:''}
   ${statusFilter}${select('category','الصنف',[['','كل الأصناف'],...d.categories.map(x=>[x.id,x.name])],f.category)}${select('collection','المجموعة التسويقية',[['','كل المجموعات'],...collections.map(x=>[x.id,x.name])],f.collection)}
   ${select('issue','الجاهزية',[['','الكل'],['any','فيها نواقص'],...Object.entries(ISSUES).map(([k,[l]])=>[k,'ينقصها: '+l])],f.issue)}${select('tag','الوسم',[['','كل الوسوم'],...(c.tags||[]).map(t=>[t,t])],f.tag)}${select('availability','التوفّر',AVAIL_FILTERS,f.availability)}${sortField(s,'products')}
   <div class="popover-foot">${button('مسح الفلاتر','cat-filters-reset','','text').replace('<button ',`<button data-cat-clear ${(onPhone()?narrow:wide)?'':'hidden '}`)}<button type="button" class="button primary popover-done" data-action="popover-close" data-cat-shown>${showResults(res.shown)}</button></div>`;
  const views=onPhone()?[['قائمة','rows',st.phoneView!=='cards','list'],['بطاقات','cards',st.phoneView==='cards','squares-four']]:[['جدول','table',st.view==='table','list'],['بطاقات','cards',st.view==='cards','squares-four']];
  viewSwitch=`<span class="view-toggle" role="group" aria-label="طريقة العرض">${views.map(([label,value,on,image])=>button(label,'cat-view',value,on?'selected':'plain',image)).join('')}</span>`;
  tools=`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-cat-filter="search" aria-label="البحث باسم المنتج أو وسمه" placeholder="اسم، وسم، صنف…" value="${E(f.search)}"></label>
   ${onPhone()?'':popover('cat-status',st,`${icon('stack')}<span>${E(f.status?(HOME_SETS[f.status]||PRODUCT_STATUS[f.status])[0]:'كل الحالات')}</span>${counts.published_issues&&(!f.status||f.status==='published_issues')?`<b class="attn" title="منشور مع نواقص">${N(counts.published_issues)}</b>`:''}${icon('caret-down')}`,statusPanel)}
   ${popover('cat-filters',st,`${icon('sliders-horizontal')}<span>فلاتر<span class="count-wide" data-cat-count="wide">${wide}</span><span class="count-narrow" data-cat-count="narrow">${narrow}</span></span>`,filtersPanel)}
   ${onPhone()?'':viewSwitch}`;
  action=button('منتج جديد','edit','new-product','primary','plus');
  body=`<div class="cat-results" data-cat-results data-wt-slot>${res.html}</div>`;
 }else if(st.tab==='collections'){
  action=button('مجموعة جديدة','edit','collection','primary','plus');
  const th=heads(s,'collections'),sorted=list=>s.sorts?.arrange('collections',list,{name:x=>x.name,kind:x=>x.kind==='campaign'?'حملة':'اختيارات الإدارة',status:x=>Object.keys(COLLECTION_STATUS).indexOf(x.status),starts:x=>Date.parse(x.starts_at),
   products:x=>(x.product_ids||[]).length,position:x=>Number(x.position)})||list;
  body=collections.length&&onPhone()?phoneCards(collections.map(x=>phoneCard({action:'edit',value:'collection:'+x.id,attrs:`data-collection-row="${E(x.id)}"`,label:'تعديل مجموعة '+x.name,title:x.name,tag:pill(COLLECTION_STATUS,x.status),
    lines:[(x.kind==='campaign'?'حملة':'اختيارات الإدارة')+' · '+counted((x.product_ids||[]).length,'منتج'),!!(x.starts_at||x.ends_at)&&{short:[x.starts_at&&'من '+date(x.starts_at),x.ends_at&&'حتى '+date(x.ends_at)].filter(Boolean).join(' ')}],
    side:'الترتيب '+N(x.position),flags:button('حذف','collection-delete',x.id,'text'),foot:true})),'المجموعات التسويقية')
   :collections.length?`<div class="table-scroll"><table class="catalogue-table"><thead><tr>${th('name','المجموعة')}${th('kind','النوع')}${th('status','الحالة')}${th('starts','الفترة')}${th('products','المنتجات')}${th('position','الترتيب')}<th><span class="sr-only">الإجراءات</span></th></tr></thead><tbody>${sorted(collections).map(x=>`<tr>
   <td><button type="button" class="record-link" data-action="edit" data-value="collection:${E(x.id)}"><b>${E(x.name)}</b></button><small class="clip">${E(x.description||'')}</small></td>
   <td>${x.kind==='campaign'?badge('حملة','amber'):badge('اختيارات الإدارة','blue')}</td><td>${pill(COLLECTION_STATUS,x.status)}</td>
   <td><small>${x.starts_at?'من '+date(x.starts_at):'بلا بداية'}</small><small>${x.ends_at?'حتى '+date(x.ends_at):'بلا نهاية'}</small></td>
   <td>${N((x.product_ids||[]).length)}</td><td>${N(x.position)}</td><td class="row-actions">${button('تعديل','edit','collection:'+x.id,'text')}${button('حذف','collection-delete',x.id,'text')}</td></tr>`).join('')}</tbody></table></div>`
   :empty('لا مجموعات بعد','المجموعة تعرض منتجات معًا لسبب: اختيارات الإدارة أو حملة بفترة محددة. المنتج يبقى بهوية ومخزون واحد.','edit','مجموعة جديدة','star-four',2);
  const about='الصنف يجيب «ما نوع المنتج؟» والمجموعة تجيب «لماذا نعرض هذه المنتجات معًا؟». تظهر المجموعة النشطة في تطبيق المسوّقة بمنتجاتها المنشورة فقط وبالترتيب المحدد.';
  body=(onPhone()?foldNote(about):`<p class="info-note padded-note">${icon('shield-check')} ${about}</p>`)+body;
 }else{
  action=button('صنف جديد','edit','category','primary','plus');
  const th=heads(s,'categories'),of=x=>products.filter(p=>p.category_id===x.id),sorted=list=>s.sorts?.arrange('categories',list,{name:x=>x.name,products:x=>of(x).length,published:x=>of(x).filter(p=>p.status==='published'||p.status==='published_issues').length,
   position:x=>Number(x.position),status:x=>x.active?0:1})||list;
  body=d.categories.length&&onPhone()?phoneCards(d.categories.map(x=>{const ps=products.filter(p=>p.category_id===x.id);return phoneCard({action:'edit',value:'category:'+x.id,attrs:`data-category-row="${E(x.id)}"`,label:'تعديل صنف '+x.name,foot:true,title:x.name,tag:x.active?badge('فعّال','green'):badge('متوقف','gray'),
    lines:[`${counted(ps.length,'منتج')} · المنشور ${N(ps.filter(p=>p.status==='published'||p.status==='published_issues').length)} · الترتيب ${N(x.position)}`,x.description&&{short:x.description}]});}),'الأصناف')
   :d.categories.length?`<div class="table-scroll"><table class="catalogue-table"><thead><tr>${th('name','الصنف')}${th('products','المنتجات')}${th('published','المنشور')}${th('position','الترتيب')}${th('status','الحالة')}<th><span class="sr-only">الإجراءات</span></th></tr></thead><tbody>${sorted(d.categories).map(x=>{const ps=products.filter(p=>p.category_id===x.id);return `<tr>
   <td><button type="button" class="record-link" data-action="edit" data-value="category:${E(x.id)}"><b>${E(x.name)}</b></button><small class="clip">${E(x.description||'')}</small></td><td>${N(ps.length)}</td><td>${N(ps.filter(p=>p.status==='published'||p.status==='published_issues').length)}</td><td>${N(x.position)}</td>
   <td>${x.active?badge('فعّال','green'):badge('متوقف','gray')}</td><td class="row-actions">${ps.length&&s.canPrice?.()?button('تعديل الأسعار','prices-open',x.id,'text').replace('<button ',`<button aria-label="تعديل أسعار صنف ${E(x.name)}" `):''}${button('تعديل','edit','category:'+x.id,'text')}</td></tr>`;}).join('')}</tbody></table></div>`
   :empty('لا أصناف بعد','الصنف نوع المنتج الدائم، مثل العناية بالبشرة أو الشعر.','edit','صنف جديد','leaf',2);
 }
 const programme=st.programme?button('NatureCare Plus','sales-programme','','plain','gift'):'';
 // The cost report says it is loading in its own head line, next to the period it reads.
 const busy=st.tab==='offers'?st.offerView!=='report'&&st.offers?.loading&&st.offers.list:st.loading;
 // On a phone the bar is the tabs, then the search with its filters; the other tools wait in one sheet (saving a view joins
 // them there, console-daily-views.js), and the new record floats within reach of the thumb.
 if(onPhone()){
  const extra=`${button('جاهزية الإطلاق','cat-launch','','plain','shield-check')}${programme}${button('إعلانات التطبيقات','marketer-home-cards','','plain','image')}${button('شعارات التطبيقات','app-logos','','plain','star-four')}${button('الأجواء الموسمية','ambience','','plain','sun')}`;
  const more=popover('cat-apps',st,`${icon('dots-three')}<span class="sr-only">أدوات المنتجات</span>`,`<div class="popover-sheet-head"><b>أدوات المنتجات</b>${button('إغلاق','popover-close','','text')}</div>${viewSwitch}<div class="pl-more"><div class="heading-actions"></div>${extra}</div>`,'end','أدوات المنتجات');
  return `<section class="panel orders-panel catalogue-panel is-phone"><div class="orders-bar"><h1 class="orders-title">المنتجات والأصناف</h1>${tabs}${tools}<span class="orders-bar-end">${busy?'<span class="count-label sr-only" role="status">جارٍ التحديث…</span>':''}${more}${action}</span></div>${rankBar}${body}</section>`;
 }
 const bar=`<div class="orders-bar"><h1 class="orders-title">المنتجات والأصناف</h1>${tabs}${tools}<span class="orders-bar-end">${busy?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}${popover('cat-apps',st,`${icon('image')}<span>واجهة التطبيقات</span>${icon('caret-down')}`,`<div style="display:grid;gap:4px">${programme}${button('إعلانات التطبيقات','marketer-home-cards','','plain','image')}${button('شعارات التطبيقات','app-logos','','plain','star-four')}${button('الأجواء الموسمية','ambience','','plain','sun')}</div>`,'end')}${action}</span></div>`;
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
const stamp=v=>Number.isFinite(Date.parse(v))?dateTime(v):'';
const lasting=ms=>{const h=ms/36e5;return h<1?'أقل من ساعة':h<24?span(Math.round(h),'ساعة'):span(Math.max(1,Math.round(ms/DAY_MS)),'يوم');};
// «−15%» or «خصم 5,000»: as text (titles, toasts, the screen reader) and as markup that keeps the minus in front.
// The free-piece offers (docs/offers-free-pieces.ar.md) read as what they give: «2+1» in one run, or «هدية». A kind this
// console does not write yet (a later phase) reads as an offer and opens to read only.
// A formula such as 2+1 sits in a left-to-right isolate: after Arabic letters its digits would otherwise read as 1+2.
const ltr=s=>`\u2066${s}\u2069`;
// The kinds added on 8 December 2026 take a row in the cost report only in a period that used them.
const LATER_KINDS=new Set(['multibuy','combo','delivery']);
export const OFFER_KINDS=[['discount','خصم','percent'],['multibuy','قطعة بنصف السعر','tag'],['bundle',`${ltr('1+1')} و${ltr('2+1')}`,'copy'],['gift','هدية مع منتج','gift'],['combo','باقة بسعر واحد','package'],['delivery','توصيل مجاني','truck'],['basket','حد السلة','basket']];
const KIND_NAME={discount:'خصم',multibuy:'قطعة بسعر مخفض مع الشراء',bundle:'قطع مجانية من المنتج نفسه',gift:'منتج مجاني مع منتج',combo:'باقة منتجات بسعر واحد',delivery:'توصيل مجاني مع منتج',basket:'هدية أو خصم عند بلوغ قيمة السلة'};
// The kinds of 8 December 2026 (20261208120000) are for customer orders alone: their channel is held there.
const CUSTOMER_ONLY=['multibuy','combo','delivery'];
// A discount's style (20261208110000): a regular discount, the 24-hour offer the queue runs one a day from Damascus
// midnight, or a clearance of a limited number of pieces with its counter and, optionally, the governorates it names.
const OFFER_STYLES=[['regular','خصم عادي','percent'],['daily','عرض اليوم','clock-counter-clockwise'],['clearance','تصفية بكمية محدودة','archive']];
const STYLE_NAME={regular:'خصم عادي',daily:'عرض اليوم (24 ساعة)',clearance:'تصفية بكمية محدودة'};
const STYLE_HELP={regular:'يخفض السعر للفترة التي تحددها.',daily:'على منتج واحد: يدخل طابور عرض اليوم ويعمل يومًا كاملًا في دوره.',clearance:'على منتج واحد: سعر التصفية لعدد محدود من القطع، مع عداد «باقي 12 قطعة».'};
// «بنصف السعر» for 50%, else «بخصم 30%».
const halfWords=o=>Number(o?.discount_value)===50?'بنصف السعر':`بخصم ${N(o?.discount_value)}%`;
const comboParts=o=>Array.isArray(o?.parts)?o.parts:[];
// Where an offer applies (20261207140000): customer orders, the team's purchases from its balance, or both. A basket tier's
// order discount and free delivery, and a discount from a quantity, are for the balance purchase alone for now.
export const OFFER_CHANNELS=[['both','الاثنتان','squares-four'],['customer','طلبات الزبائن','users-three'],['personal','الشراء من الرصيد','wallet']];
export const channelOf=o=>{const c=Array.isArray(o?.channels)?o.channels:['customer','personal'];return c.includes('customer')&&c.includes('personal')?'both':c.includes('personal')?'personal':'customer';};
const CHANNEL_ONLY={customer:'طلبات الزبائن فقط',personal:'الشراء من الرصيد فقط'};
// «في كل طرق البيع» for both, else the one channel.
const whereText=ch=>ch==='customer'?'في طلبات الزبائن':ch==='personal'?'في الشراء من الرصيد':'في كل طرق البيع';
const channelLine=o=>{const ch=channelOf(o);return ch==='both'?'':CHANNEL_ONLY[ch];};
const channelIcon=o=>(OFFER_CHANNELS.find(([k])=>k===channelOf(o))||[])[2]||'squares-four';
const freePieces=o=>o?.kind==='bundle'||o?.kind==='gift';
// A basket tier (docs/offers-basket.ar.md): the whole basket, one gift per order once the counted lines reach min_total.
const basketKind=o=>o?.kind==='basket';
// Every kind that gives pieces away (they count free pieces in their limits and usage).
const givesPieces=o=>freePieces(o)||basketKind(o);
const foreignKind=o=>!!o?.kind&&!OFFER_KINDS.some(([k])=>k===o.kind);
export const discountText=o=>o?.kind==='multibuy'?`${N(o.buy_qty)}+${N(o.get_qty)} ${halfWords(o)}`:o?.kind==='combo'?`باقة ${M(o.bundle_price)}`:o?.kind==='delivery'?'توصيل مجاني':o?.kind==='bundle'?`${N(o.buy_qty)}+${N(o.get_qty)}`:o?.kind==='gift'?'هدية':basketKind(o)?basketCut(o):foreignKind(o)?'عرض':o?.discount_type==='percent'?percent(-o.discount_value):`خصم ${M(o?.discount_value)}`;
const discountHtml=o=>o?.kind==='multibuy'?`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi> <span>${halfWords(o)}</span>`:o?.kind==='combo'?`<span>${icon('package')}باقة <bdi>${M(o.bundle_price)}</bdi></span>`:o?.kind==='delivery'?`<span>${icon('truck')}توصيل مجاني</span>`:o?.kind==='bundle'?`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi>`:o?.kind==='gift'?`<span>${icon('gift')}هدية</span>`:basketKind(o)?`<span>${icon('basket')}${basketCutHtml(o)}</span>`:foreignKind(o)?'<span>عرض</span>':o?.discount_type==='percent'?`<bdi>${percent(-o.discount_value)}</bdi>`:`<span>خصم ${amount(o?.discount_value??0)}</span>`;
const discountSpoken=o=>o?.kind==='multibuy'?`اشترِ ${N(o.buy_qty)} وخذ ${N(o.get_qty)} ${halfWords(o)}`:o?.kind==='combo'?`باقة بسعر ${M(o.bundle_price)}`:o?.kind==='delivery'?'توصيل مجاني':freePieces(o)?`اشترِ ${N(o.buy_qty)} واحصل على ${N(o.get_qty)} ${o.kind==='bundle'?'مجانًا':'هدية'}`:basketKind(o)?`${basketPerkNames(o).join(' و')} عند سلة ${M(o.min_total)}`:foreignKind(o)?'عرض':o?.discount_type==='percent'?`خصم ${N(o.discount_value)} بالمئة`:`خصم ${M(o?.discount_value)}`;
const giftName=(o,c)=>(c?.products||[]).find(p=>p.id===o?.gift_product_id)?.name||o?.gift?.name||o?.gift_name||(basketKind(o)?'منتج الهدية':'المنتج المجاني');
// A basket tier's gifts in order (owner, 7 December 2026: several per tier, the marketer picks one); an older read has one.
const basketGifts=o=>Array.isArray(o?.gifts)&&o.gifts.length?o.gifts:o?.gift_product_id?[{id:o.gift_product_id,name:o?.gift?.name||o?.gift_name}]:[];
// «من «زيت الأرغان»» for one gift, «من هدية تختارها المسوّقة من 3 هدايا» for several.
const giftsWords=(o,c)=>{const n=basketGifts(o).length;return n>1?`من هدية تختارها المسوّقة من ${counted(n,'هدية','',{after:true})}`:`من «${giftName(o,c)}»`;};
// What a basket tier gives (20261207140000): a gift, an order discount, free delivery, or several of them.
const basketHasGift=o=>basketGifts(o).length>0&&Number(o?.get_qty)>0;
const basketHasCut=o=>!!o?.discount_type&&Number(o?.discount_value)>0;
const cutWords=o=>o.discount_type==='percent'?`خصم ${ltr(N(o.discount_value)+'%')}`:`خصم ${M(o.discount_value)}`;
const basketPerkNames=o=>[basketHasGift(o)?'هدية':'',basketHasCut(o)?(o.discount_type==='percent'?`خصم ${N(o.discount_value)} بالمئة`:`خصم ${M(o.discount_value)}`):'',o?.free_delivery?'توصيل مجاني':''].filter(Boolean);
// The tag in the list: «هدية السلة» for a gift alone, else what it gives, «−10% + توصيل مجاني».
const basketCut=o=>{const cut=basketHasCut(o)?(o.discount_type==='percent'?percent(-o.discount_value):`خصم ${M(o.discount_value)}`):'';
 const parts=[basketHasGift(o)?(cut||o.free_delivery?'هدية':'هدية السلة'):'',cut,o?.free_delivery?'توصيل مجاني':''].filter(Boolean);return parts.join(' + ')||'حد السلة';};
// The same tag as HTML: the number in its own left-to-right run (isolate marks do not hold inside the tag's flex box).
const basketCutHtml=o=>{const cut=basketHasCut(o)?(o.discount_type==='percent'?`<bdi>${percent(-o.discount_value)}</bdi>`:`خصم ${amount(o.discount_value)}`):'';
 return [basketHasGift(o)?(cut||o.free_delivery?'هدية':'هدية السلة'):'',cut,o?.free_delivery?'توصيل مجاني':''].filter(Boolean).join(' + ')||'حد السلة';};
// The tier's terms in words: «قطعة واحدة من «X» وخصم 10% وتوصيل مجاني».
const basketPerks=(o,c)=>[basketHasGift(o)?`${counted(Number(o.get_qty),'قطعة')} ${giftsWords(o,c)}`:'',basketHasCut(o)?cutWords(o):'',o?.free_delivery?'توصيل مجاني':''].filter(Boolean);
// What a free-piece offer gives, in words: «اشترِ 2 وخذ 1 مجاناً» or «قطعة واحدة من «X» مع كل قطعتين».
function freeTerms(o,c){
 const buy=Number(o?.buy_qty),get=Number(o?.get_qty);
 if(basketKind(o)){const perks=basketPerks(o,c);return perks.length&&Number(o.min_total)>0?`${perks.join(' و')} لكل طلب تبلغ سلته ${M(o.min_total)}`:'';}
 if(!(buy>0&&get>0))return '';
 return o.kind==='bundle'?`اشترِ ${N(buy)} وخذ ${N(get)} مجانًا من المنتج نفسه`:`${counted(get,'قطعة')} من «${giftName(o,c)}» مع كل ${span(buy,'قطعة')}`;
}
// The save and action notices: what a live offer does now, where, and what stops with it.
export const offerWhere=o=>whereText(channelOf(o));
export const offerEffect=o=>o?.kind==='multibuy'?'تُحسب القطع المخفضة تلقائيًا':o?.kind==='combo'?'تُطبَّق الباقة على كل مجموعة كاملة':o?.kind==='delivery'?'يُعفى الطلب الذي يضم منتجًا منه من أجرة التوصيل':o?.style==='daily'?'يعمل في دوره من طابور عرض اليوم':freePieces(o)?'تُضاف القطع المجانية تلقائيًا':basketKind(o)?(basketHasCut(o)||o.free_delivery?'تسري مزايا الدرجة على كل طلب يبلغ الحد':'تُقترح الهدية على كل طلب يبلغ الحد'):Number(o?.min_qty)>1?`يسري الخصم من ${span(Number(o.min_qty),'قطعة')}`:'يظهر السعر المشطوب';
export const offerGiven=o=>basketKind(o)?(basketHasCut(o)||o.free_delivery?'مزايا الدرجة':'هدية السلة'):'القطع المجانية';
// The terms line in the list: what a free kind or a tier gives, or where a quantity discount starts.
const offerTerms=(o,c)=>givesPieces(o)?freeTerms(o,c):o?.kind==='multibuy'?multiTerms(o):o?.kind==='combo'?comboTerms(o,c):o?.kind==='delivery'?'لا أجرة توصيل على طلب زبون يضم منتجًا منه':o?.style==='clearance'?clearanceTerms(o):o?.style==='daily'?dailyTerms(o):o?.kind==='discount'&&Number(o.min_qty)>1?`من ${span(Number(o.min_qty),'قطعة')} فأكثر من المنتج في الطلب`:'';
// «كل 3 قطع: قطعتان بسعرهما وقطعة بنصف السعر».
function multiTerms(o){const b=Number(o?.buy_qty),g=Number(o?.get_qty);return b>0&&g>0?`كل ${span(b+g,'قطعة')}: ${counted(b,'قطعة')} بسعرها و${counted(g,'قطعة')} ${halfWords(o)}`:'';}
// «ماء الورد ×1 + زيت الأرغان ×2 بدل 200 ل.س».
function comboTerms(o,c){const parts=comboParts(o);if(!parts.length)return '';const regular=parts.reduce((t,x)=>t+Number(x.price||0)*Number(x.qty||1),0);
 return `${parts.map(x=>`${x.name||(c?.products||[]).find(p=>p.id===x.product_id)?.name||'منتج'} ×${N(x.qty)}`).join(' + ')}${regular>0?` بدل ${M(regular)}`:''}`;}
// «باقي 9 من 12 قطعة · دمشق وحلب».
function clearanceTerms(o){const total=Number(o?.total_limit)||0,left=Math.max(0,total-(Number(o?.usage?.units)||0)),where=(o?.provinces||[]).map(x=>x.name).filter(Boolean);
 return [total?`باقي ${N(left)} من ${counted(total,'قطعة')}`:'',where.length?`متوفر في ${where.join(' و')}`:''].filter(Boolean).join(' · ');}
// The day of a 24-hour offer: today, its turn in the queue, or waiting for one.
function dailyTerms(o){if(o?.status==='active')return 'عرض اليوم الآن، حتى منتصف الليل بتوقيت دمشق';if(o?.status==='scheduled')return 'عرض الغد في الطابور';if(o?.waiting)return 'في طابور عرض اليوم، ينتظر دوره';return 'عرض اليوم · مسودة خارج الطابور';}
// The live offer on a product (admin_catalogue): a solid gold tag with the discount; its title, end and both prices for
// the administration in the tooltip.
function offerTag(o){
 const tip=`عرض «${o.title}»${o.ends_at?' حتى '+stamp(o.ends_at):' بلا نهاية'} · سعر الإدارة ${M(o.admin_price)} بدل ${M(o.regular_admin_price)}`;
 return `<span class="offer-tag" title="${E(tip)}">${icon('ticket')}<span>عرض</span> ${discountHtml(o)}<span class="sr-only"> (${E(discountSpoken(o))}) ${E(o.title)}</span></span>`;
}
// When an offer starts or ends, as one short line.
function offerWhen(o,now){
 const start=Date.parse(o.starts_at),end=Date.parse(o.ends_at);
 if(o.status==='active')return Number.isFinite(end)?'ينتهي بعد '+lasting(end-now):'مستمر بلا نهاية';
 if(o.status==='scheduled')return 'يبدأ بعد '+lasting(start-now);
 if(o.status==='ended')return Number.isFinite(end)?'انتهى قبل '+lasting(now-end):'منتهٍ';
 return Number.isFinite(end)&&end>start?'مسودة · مدته '+lasting(end-start):'مسودة · لم يُفعّل بعد';
}
const offerPeriod=o=>[`من ${stamp(o.starts_at)}`,o.ends_at?`حتى ${stamp(o.ends_at)}`:'بلا نهاية'];
function offerScope(o,c,d){
 if(o.scope==='products'){
  const ids=o.product_ids||[],list=o.products?.length?o.products:ids.map(id=>(c?.products||[]).find(p=>p.id===id)).filter(Boolean);
  return `${counted(ids.length||list.length,'منتج')}: ${names(list,3)}`;
 }
 if(o.scope==='category'){const k=(d?.categories||[]).find(x=>x.id===o.category_id);return k?`صنف «${k.name}»`:'صنف واحد';}
 if(o.scope==='collection')return `مجموعة «${(c?.collections||[]).find(x=>x.id===o.collection_id)?.name||'تسويقية'}»`;
 if(basketKind(o))return 'السلة كلها: كل بند ليس عليه عرض آخر';
 return 'كل المنتجات المعروضة للبيع';
}
const limitList=o=>{if(o?.kind==='delivery'||o?.style==='clearance')return [];if(o?.kind==='combo')return [o.max_per_order?`حتى ${counted(o.max_per_order,'باقة','',{after:true})} للطلب`:'',o.total_limit?`${counted(o.total_limit,'باقة')} للعرض كله`:''].filter(Boolean);if(o?.kind==='multibuy')return [o.max_per_order?`حتى ${counted(o.max_per_order,'قطعة','',{after:true})} مخفضة للطلب`:'',o.total_limit?`${counted(o.total_limit,'قطعة')} مخفضة للعرض كله`:''].filter(Boolean);if(basketKind(o))return o.total_limit?[`${counted(o.total_limit,'قطعة')} هدية للدرجة كلها`]:[];const f=freePieces(o)?' مجانًا':'';return [o.max_per_order?`حتى ${counted(o.max_per_order,'قطعة','',{after:true})}${f} للطلب`:'',o.total_limit?`${counted(o.total_limit,'قطعة')}${f} للعرض كله`:''].filter(Boolean);};
const offerLimits=o=>limitList(o).join(' · ');
// A free-piece offer counts its free pieces and what they are worth at the console price; a discount, its sold pieces
// and the discount given.
function offerUsage(o,short=false){
 const u=o.usage||{},units=Number(u.units)||0,orders=Number(u.orders)||0,cut=Number(u.discount_total)||0,free=givesPieces(o);
 const fill=o.total_limit?Math.min(100,units/o.total_limit*100):0;
 const meter=o.total_limit?`<span class="offer-meter" role="img" aria-label="${E(`${free?'أُعطي':'بيع'} ${N(units)} من ${counted(o.total_limit,'قطعة','',{after:true})}`)}"><i style="--fill:${fill.toFixed(1)}%"></i></span>`:'';
 if(!orders&&!units)return `<span class="offer-unused">لم يُستخدم بعد</span>${meter}`;
 // A tier without a gift gives a discount or free delivery only: what it gave is money, not pieces.
 const pieces=basketKind(o)&&!basketHasGift(o)?`قيمة ما أعطاه ${M(cut)}`:`${counted(units,'قطعة')}${basketKind(o)?' هدية':free?' مجانًا':''}${o.total_limit?' من '+N(o.total_limit):''} · ${free?'قيمتها':'خصم'} ${M(cut)}`;
 if(short)return `<b>${counted(orders,'طلب')}</b> · ${pieces}${meter}`;
 return `<b>${counted(orders,'طلب')}</b><small>${pieces}</small>${meter}`;
}
// What can be done to an offer, in its menu (write access only). A used offer is ended, never deleted: its menu says so.
// The 24-hour offers waiting their day, in the order they will run.
export const offerQueueOf=list=>list.filter(x=>x.style==='daily'&&(x.status==='scheduled'||x.waiting)).sort((a,b)=>((a.queue_position||0)-(b.queue_position||0))||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
function offerActions(o,queue=[]){
 const id=o.id,list=[],free=givesPieces(o),what=basketKind(o)?(basketHasCut(o)||o.free_delivery?'مزايا الحد':'هدية السلة'):'القطع المجانية';
 if(o.status==='draft')list.push(['offer-toggle',id+':activate','تفعيل','check-circle',free?`يبدأ في موعده وتُضاف ${what}.`:'يبدأ في موعده ويظهر السعر المشطوب.']);
 if(o.status==='active'||o.status==='scheduled')list.push(['offer-toggle',id+':pause','إيقاف مؤقت','circle',free?`يعود مسودة وتتوقف ${what}.`:'يعود مسودة وتعود الأسعار العادية.']);
 if(o.status!=='ended')list.push(['offer-end',id,'إنهاء الآن','clock-counter-clockwise','ينتهي فورًا ويبقى أثره في الطلبات.']);
 const place=queue.findIndex(x=>x.id===id);
 if(place>0)list.push(['offer-queue',id+':up','قبل «'+queue[place-1].title+'»','caret-up','يتقدّم يومًا في طابور عرض اليوم.']);
 if(place>=0&&place<queue.length-1)list.push(['offer-queue',id+':down','بعد «'+queue[place+1].title+'»','caret-down','يتأخر يومًا في طابور عرض اليوم.']);
 list.push(['offer-duplicate',id,'نسخ','copy','مسودة جديدة بالإعدادات نفسها.']);
 if(!o.used)list.push(['offer-delete',id,'حذف','archive','لم يُستخدم في أي طلب، فيُحذف نهائيًا.']);
 return list;
}
const offerQuick=o=>o.status==='draft'?['offer-toggle',o.id+':activate','تفعيل','check-circle']:o.status==='ended'?['offer-duplicate',o.id,'نسخ','copy']:['offer-toggle',o.id+':pause','إيقاف','circle'];
function offerMenu(o,st,where){
 const items=offerActions(o,st.offers?.list?offerQueueOf(st.offers.list):[]).map(([a,v,l,i,hint])=>`<button type="button" class="offer-menu-item${a==='offer-delete'?' danger':''}" data-action="${a}" data-value="${E(v)}">${icon(i)}<span><b>${E(l)}</b><small>${E(hint)}</small></span></button>`).join('')
  +(o.used?`<p class="offer-menu-item off" id="offer-used-${where}-${E(o.id)}">${icon('archive')}<span><b>لا يُحذف</b><small>استُخدم في طلبات؛ يلزم إنهاؤه بدل حذفه ليبقى أثره في الطلبات والتقارير.</small></span></p>`:'');
 const panel=`<div class="popover-sheet-head"><b class="clip">${E(o.title)}</b>${button('تم','popover-close','','text')}</div><div class="offer-menu-list">${button('تعديل العرض','offer-open',o.id,'plain','pencil-simple')}${items}</div>`;
 return popover(`offer-menu-${where}-${o.id}`,st,`${icon('dots-three')}<span class="sr-only">إجراءات العرض «${E(o.title)}»</span>`,panel,'end offer-menu','إجراءات العرض');
}
// The style of a discount, beside its title: «عرض اليوم» or «تصفية».
const styleTag=o=>o?.style==='daily'?`<span class="offer-style-tag daily">${icon('clock-counter-clockwise')}<span>عرض اليوم</span></span>`:o?.style==='clearance'?`<span class="offer-style-tag clearance">${icon('archive')}<span>تصفية</span></span>`:'';
const savedMark=(st,o,clock)=>{const s=st.offers?.saved,ago=s&&s.id===o.id?clock-s.at:Infinity;return ago<1800?` data-saved style="--since:-${Math.round(ago)}ms"`:'';};
function offerRow(o,i,ctx){
 const {st,c,d,write,now,clock}=ctx,[from,to]=offerPeriod(o),quick=offerQuick(o),limits=limitList(o);
 return `<tr class="offer-row" data-offer-row="${E(o.id)}" style="--index:${Math.min(i,8)}"${savedMark(st,o,clock)}>
  <td class="offer-title-cell"><button type="button" class="record-link" data-action="offer-open" data-value="${E(o.id)}"><b>${E(o.title)}</b></button>${styleTag(o)}<small title="${E(offerScope(o,c,d))}">${icon(basketKind(o)?'basket':SCOPE_ICON[o.scope]||'leaf')}<span class="clip">${E(offerScope(o,c,d))}</span></small>${channelLine(o)?`<small class="offer-channel">${icon(channelIcon(o))}<span>${E(channelLine(o))}</span></small>`:''}</td>
  <td><span class="offer-cut">${discountHtml(o)}</span>${offerTerms(o,c)?`<small class="offer-free-terms">${E(offerTerms(o,c))}</small>`:''}${(limits.length?limits:['بلا حدود']).map(l=>`<small>${E(l)}</small>`).join('')}</td>
  <td><span class="offer-date">${E(from)}</span><small>${E(to)}</small><small class="offer-when s-${OFFER_STATUS[o.status]?.[1]||'closed'}">${E(offerWhen(o,now))}</small></td>
  <td>${pill(OFFER_STATUS,o.status)}</td>
  <td class="offer-usage">${offerUsage(o)}</td>
  <td class="row-actions">${write?`<button type="button" class="button text offer-act" data-action="${quick[0]}" data-value="${E(quick[1])}">${icon(quick[3])}<span>${quick[2]}</span></button>${offerMenu(o,st,'t')}`:button('عرض','offer-open',o.id,'text','eye')}</td></tr>`;
}
function offerCard(o,i,ctx){
 const {st,c,d,write,now,clock}=ctx,[from,to]=offerPeriod(o);
 return `<article class="offer-card" data-offer-row="${E(o.id)}" style="--index:${Math.min(i,6)}"${savedMark(st,o,clock)}>
  <div class="offer-card-top">${pill(OFFER_STATUS,o.status)}${styleTag(o)}<span class="offer-cut">${discountHtml(o)}</span></div>
  <h3 class="offer-card-title"><button type="button" class="offer-card-link" data-action="offer-open" data-value="${E(o.id)}">${E(o.title)}</button></h3>
  ${offerTerms(o,c)?`<p class="offer-card-line">${icon(o.kind==='bundle'?'copy':o.kind==='multibuy'?'tag':o.kind==='combo'?'package':o.kind==='delivery'?'truck':o.style==='daily'?'clock-counter-clockwise':o.style==='clearance'?'archive':o.kind==='discount'?'stack':basketKind(o)&&!basketHasGift(o)?(basketHasCut(o)?'percent':'truck'):'gift')}<span>${E(offerTerms(o,c))}</span></p>`:''}<p class="offer-card-line">${icon(basketKind(o)?'basket':SCOPE_ICON[o.scope]||'leaf')}<span>${E(offerScope(o,c,d))}</span></p>
  ${channelLine(o)?`<p class="offer-card-line offer-channel">${icon(channelIcon(o))}<span>${E(channelLine(o))}</span></p>`:''}
  <p class="offer-card-line">${icon('calendar-blank')}<span>${E(offerWhen(o,now))}<small><span>${E(from)}</span> · <span>${E(to)}</span></small></span></p>
  <div class="offer-card-foot"><span class="offer-card-usage">${offerUsage(o,true)}</span>${write?offerMenu(o,st,'c'):''}</div></article>`;
}
const STATUS_ORDER=['active','scheduled','draft','ended'];
export const sortOffers=list=>[...list].sort((a,b)=>(STATUS_ORDER.indexOf(a.status)-STATUS_ORDER.indexOf(b.status))||((b.style==='daily')-(a.style==='daily'))||((a.queue_position||0)-(b.queue_position||0))||((a.position||0)-(b.position||0))||String(b.created_at||'').localeCompare(String(a.created_at||''))||String(a.id).localeCompare(String(b.id)));
export const offerMatches=(o,f)=>(!f.offerStatus||o.status===f.offerStatus)&&matches(f.offerSearch,o.title,o.description);
// The «العروض» tab: its tools in the catalogue's bar, a status row under it on desktop (a sheet on phones), then the
// table (desktop) and the cards (phones) with every state: loading, failure, none yet, none matching.
// A switch at the head of the tools chooses between the list and the cost report («تكلفة العروض», below).
function offersWorkspace(s,st,c,d){
 const o=st.offers||blankOffers(),f=st.filters,list=o.list,write=!s.scoped||s.permissions?.get?.('catalogue')==='write';
 const view=st.offerView==='report'?'report':st.offerView==='customer'?'customer':'list',swap=st.offerSwap,since=swap?performance.now()-swap.at:Infinity;
 // The view arriving after the switch (the list, the report or the customer's thresholds); a repaint continues it (--since).
 const swapping=since<SWAP_MS?` data-swap="${swap.dir}" style="--since:-${Math.round(since)}ms"`:'';
 // «عتبات الزبون» (20261217130000): the customer app's own thresholds, a list of their own beside the offers, arriving
 // with the same swap as the other two views.
 if(view==='customer'){const w=thresholdsWorkspace(st.thresholds||blankThresholds(),write,Date.now(),swapping);return {body:w.body,tools:offerViewSwitch(view),action:w.action,bar:''};}
 const readNote=write?'':`<p class="info-note padded-note">${icon('eye')} للاطلاع فقط: ترى العروض ومعاينتها، والإنشاء والتعديل لحسابات التعديل.</p>`;
 const panel=html=>`<div class="offer-view" id="offer-view-panel" data-view="${view}"${swapping}>${html}</div>`;
 if(view==='report'){const r=reportWorkspace(st);return {body:readNote+panel(r.body),tools:offerViewSwitch(view)+r.tools,action:write?button('عرض جديد','offer-new','','primary','plus'):'',bar:r.bar};}
 const counts=Object.fromEntries(Object.keys(OFFER_STATUS).map(k=>[k,(list||[]).filter(x=>x.status===k).length])),all=(list||[]).length;
 const options=[['','الكل',all],...Object.entries(OFFER_STATUS).map(([k,[l]])=>[k,l,counts[k]])];
 const choice=`<fieldset class="rank-switch offer-status-switch"><legend class="sr-only">حالة العرض</legend><span class="rank-label" aria-hidden="true">الحالة</span><div class="rank-options">${options.map(([v,l,n])=>
  `<label class="rank-option offer-opt ${v||'all'}"><input type="radio" name="offer-status-bar" value="${v}" data-cat-filter="offerStatus" ${(f.offerStatus||'')===v?'checked':''}>${icon(OFFER_ICON[v])}<span>${E(l)}</span><b>${N(n)}</b></label>`).join('')}</div></fieldset>`;
 const statusPanel=`<div class="popover-sheet-head"><b>حالة العرض</b>${button('تم','popover-close','','text')}</div><div class="order-facets" role="group" aria-label="حالة العرض">${options.map(([v,l,n])=>
  `<button type="button" class="facet-row ${(f.offerStatus||'')===v?'selected':''}" data-action="offer-status" data-value="${v}" aria-pressed="${(f.offerStatus||'')===v}"><span>${E(v?l:'كل العروض')}</span><b>${N(n)}</b></button>`).join('')}</div>`;
 const tools=`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-cat-filter="offerSearch" aria-label="البحث في العروض بالعنوان" placeholder="البحث بعنوان العرض…" value="${E(f.offerSearch||'')}"></label>
  ${popover('offer-status',st,`${icon('stack')}<span>${E(f.offerStatus?OFFER_STATUS[f.offerStatus][0]:'كل الحالات')}</span>${icon('caret-down')}`,statusPanel,'offer-status-pop')}`;
 const action=write?button('عرض جديد','offer-new','','primary','plus'):'';
 const bar=list?.length?`<div class="rank-bar offer-bar">${choice}<p class="rank-note">${counts.active?`${counted(counts.active,'عرض','فعّال')} الآن`:'لا عرض فعّال الآن'}${counts.scheduled?` · ${counted(counts.scheduled,'عرض','مجدول',{bare:true})}`:''} · الخصم تتحمّله الإدارة، ولا نقاط ولا أهداف على منتجاته.</p></div>`:'';
 let body;
 if(!list&&o.error)body=`<div class="offer-problem" role="alert"><span class="round-icon amber">${icon('warning-circle')}</span><div><b>تعذّر تحميل العروض</b><p>${E(o.error)}</p></div>${button('إعادة المحاولة','offer-reload','','secondary','arrows-clockwise')}</div>`;
 else if(!list)body=`<div class="offer-skeleton" role="status" aria-busy="true"><span class="sr-only">جارٍ تحميل العروض…</span>${'<div><i></i><i></i><i></i><i></i></div>'.repeat(4)}</div>`;
 else if(!list.length)body=`<div class="offer-empty${o.enter?' entering':''}"><span class="offer-empty-art" aria-hidden="true">${icon('ticket')}<b>%</b></span><h2>لا عروض بعد</h2><p>العرض يخفض سعر منتجات محددة أو صنف أو مجموعة لفترة محددة، أو يعطي قطعًا مجانية مع الشراء (1+1 أو هدية من منتج آخر). يراه فريق المبيعات في كل طرق البيع، والإدارة تتحمّل الخصم والقطع المجانية.</p>${write?button('إنشاء أول عرض','offer-new','','primary','plus'):'<p class="muted">حسابك يقرأ العروض ولا يعدّلها.</p>'}</div>`;
 else{
  const rows=list.filter(x=>offerMatches(x,f)),ctx={st,c,d,write,now:Date.now(),clock:performance.now()};
  body=!rows.length?noRows({level:2,filtered:true,clear:clearButton('offer-filters-reset')})
   :`<div class="offer-list${o.enter?' entering':''}"><div class="table-scroll offer-table-wrap"><table class="catalogue-table offer-table"><thead><tr><th>العرض</th><th>الخصم</th><th>الفترة</th><th>الحالة</th><th>الاستخدام</th><th><span class="sr-only">إجراءات</span></th></tr></thead><tbody>${rows.map((x,i)=>offerRow(x,i,ctx)).join('')}</tbody></table></div>
    <div class="offer-cards">${rows.map((x,i)=>offerCard(x,i,ctx)).join('')}</div>
    <div class="table-caption"${resultOf(rows.length,'عرض')}>${N(rows.length)} من ${counted(all,'عرض','',{after:true})} · الاستخدام بالقطع الصافية بعد الملغى والمرتجع، والخصم كلفة على الإدارة</div></div>`;
 }
 return {body:readNote+panel(body),tools:offerViewSwitch(view)+tools,action,bar};
}

// ---- «تكلفة العروض»: the cost of offers and gifts (docs/offers-variants-plan.ar.md, phase 7; admin_offer_report) ----
// The server counts everything (net of returns, never a cancelled or returned order, at the administration's price); the
// console chooses the period, draws what it returns and divides nothing but the shares. The administration bears the
// discount and the free pieces, so the headline is discount + free_value; free_cost is what the free goods really cost.
// Gold stays the 10%: the share bars and the headline's seal carry it.
// `shown` describes the answer on screen (its period may differ from the one being read); `enterAt` times the arrival
// movement of a new answer, so it plays once and a repaint in the middle of it carries on instead of restarting.
export const blankOfferReport=()=>({period:'month',from:'',to:'',delivered:false,data:null,shown:null,loading:false,error:'',problem:'',enterAt:0});
export const REPORT_PERIODS=[['month','هذا الشهر'],['30d','آخر 30 يومًا'],['last','الشهر الماضي'],['all','كل الفترة'],['custom','فترة مخصصة']];
const SWAP_MS=360,ENTER_MS=900;
// Days are Damascus days: a period starts at a Damascus midnight, whatever the browser's own zone. The zone's offset is
// read for the day itself, so a future change of the clocks still lands on midnight.
const ZONE_PARTS=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Damascus',hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
const zoneParts=t=>Object.fromEntries(ZONE_PARTS.formatToParts(new Date(t)).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
const zoneOffset=t=>{const p=zoneParts(t);return Date.UTC(p.year,p.month-1,p.day,p.hour%24,p.minute,p.second)-Math.floor(t/1000)*1000;};
// A calendar day {y,m,d}; months and days overflow as Date.UTC lets them (month 0 is the December before).
const civil=(y,m,d)=>{const t=new Date(Date.UTC(y,m-1,d));return {y:t.getUTCFullYear(),m:t.getUTCMonth()+1,d:t.getUTCDate()};};
export const damascusMidnight=({y,m,d})=>{const wall=Date.UTC(y,m-1,d);let t=wall-zoneOffset(wall);t=wall-zoneOffset(t);return new Date(t).toISOString();};
export const damascusToday=(now=Date.now())=>{const p=zoneParts(now);return {y:p.year,m:p.month,d:p.day};};
export const dateKey=({y,m,d})=>`${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
export const parseDay=s=>{const x=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!x)return null;const v={y:+x[1],m:+x[2],d:+x[3]},c=civil(v.y,v.m,v.d);return c.y===v.y&&c.m===v.m&&c.d===v.d&&v.y>=2000?v:null;};
const dayText=v=>longDate(dateKey(v)),daysText=(a,b)=>dayRange(dateKey(a),dateKey(b));
// What the chosen period sends to admin_offer_report, its name, its days in words, and the reason it cannot be read yet
// (a custom period without a day, or one that ends before it starts: the server's own words).
export function reportRange(r,now=Date.now()){
 const today=damascusToday(now),name=(REPORT_PERIODS.find(([k])=>k===r.period)||REPORT_PERIODS[0])[1],delivered_only=!!r.delivered;
 const out=(from,to,range,label=name)=>({params:{...(from?{from:damascusMidnight(from)}:{}),...(to?{to:damascusMidnight(to)}:{}),delivered_only},label,range,problem:''});
 if(r.period==='30d'){const a=civil(today.y,today.m,today.d-29);return out(a,null,`من ${dayText(a)} حتى الآن`);}
 if(r.period==='last'){const a=civil(today.y,today.m-1,1);return out(a,civil(today.y,today.m,1),monthName(dateKey(a)));}
 if(r.period==='all')return out(null,null,'كل الطلبات منذ البداية');
 if(r.period==='custom'){
  const a=parseDay(r.from),b=parseDay(r.to);
  if(!a&&!b)return {params:null,label:name,range:'',problem:'اختيار يوم البداية أو يوم النهاية'};
  if(a&&b&&dateKey(a)>dateKey(b))return {params:null,label:name,range:'',problem:'بداية الفترة بعد نهايتها'};
  const range=a&&b?(dateKey(a)===dateKey(b)?dayText(a):daysText(a,b)):a?`من ${dayText(a)}`:`حتى ${dayText(b)}`;
  return out(a,b&&civil(b.y,b.m,b.d+1),range,range);
 }
 const a={y:today.y,m:today.m,d:1};return out(a,null,`من ${dayText(a)} حتى الآن`);
}
// The server's Arabic message as it is; a browser's own (English) network message reads as one plain Arabic sentence.
export const reportMessage=m=>m&&/[؀-ۿ]/.test(m)?m:'تعذّر الوصول إلى الخادم. يلزم التحقق من الاتصال ثم إعادة المحاولة.';
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const bore=x=>num(x?.discount)+num(x?.free_value);
// A share in Latin digits, one decimal; «—» when there is nothing to divide by.
const share=(part,whole)=>{if(!(whole>0))return '—';const p=part/whole*100;return p>0&&p<0.1?'<0.1%':percent(p);};
const offerViewSwitch=view=>`<fieldset class="offer-view-switch"><legend class="sr-only">عرض العروض</legend>${[['list','القائمة','list'],['report','التكلفة','chart-line-up'],['customer','عتبات الزبون','basket']].map(([v,l,i])=>
 `<label class="offer-view-opt"><input type="radio" name="offer-view" value="${v}" data-ofr="view" aria-controls="offer-view-panel" ${view===v?'checked':''}>${icon(i)}<span>${l}</span></label>`).join('')}</fieldset>`;
// The period, drawn twice like the catalogue's ranking choice: a row under the bar on desktop and a sheet on phones
// (CSS shows one); each copy is its own radio group, so the visible one keeps the arrow keys.
const periodChoice=(r,where)=>`<fieldset class="rank-switch ofr-periods"><legend class="sr-only">فترة التقرير</legend><span class="rank-label" aria-hidden="true">الفترة</span><div class="rank-options">${REPORT_PERIODS.map(([v,l])=>
 `<label class="rank-option ofr-period"><input type="radio" name="ofr-period-${where}" value="${v}" data-ofr="period" ${r.period===v?'checked':''}><span>${E(l)}</span></label>`).join('')}</div></fieldset>`;
function customDays(r,where,today){
 if(r.period!=='custom')return '';
 const max=dateKey(today),bad=r.problem?' aria-invalid="true"':'';
 return `<div class="ofr-days" role="group" aria-label="أيام الفترة المخصصة"><label class="field compact ofr-day"><span>من يوم</span><input type="date" name="ofr-from-${where}" data-ofr="from" value="${E(r.from)}" max="${max}" aria-describedby="ofr-problem-${where}"${bad}></label>
  <label class="field compact ofr-day"><span>حتى يوم</span><input type="date" name="ofr-to-${where}" data-ofr="to" value="${E(r.to)}" max="${max}" aria-describedby="ofr-problem-${where}"${bad}></label>
  <small class="field-error" id="ofr-problem-${where}" data-ofr-problem role="alert">${E(r.problem)}</small></div>`;
}
const deliveredSwitch=(r,where)=>`<label class="ofr-switch"><input type="checkbox" role="switch" name="ofr-delivered-${where}" data-ofr="delivered" ${r.delivered?'checked':''}><span class="ofr-switch-track" aria-hidden="true"><i></i></span><span>المسلَّمة فقط</span></label>`;
// The report's tools: the period row under the bar (desktop) and the period sheet with its button (phones).
function reportWorkspace(st){
 const r=st.report||blankOfferReport(),now=Date.now(),today=damascusToday(now),range=reportRange(r,now);
 const bar=`<div class="rank-bar ofr-bar">${periodChoice(r,'bar')}${customDays(r,'bar',today)}${deliveredSwitch(r,'bar')}</div>`;
 const panel=`<div class="popover-sheet-head"><b>فترة التقرير</b>${button('تم','popover-close','','text')}</div><div class="ofr-sheet">${periodChoice(r,'sheet')}${customDays(r,'sheet',today)}${deliveredSwitch(r,'sheet')}</div>
  <div class="popover-foot"><button type="button" class="button primary popover-done" data-action="popover-close">عرض التقرير</button></div>`;
 const tools=popover('ofr-period',st,`${icon('calendar-blank')}<span class="ofr-pop-label" data-ofr-label>${E(range.label)}</span>${r.delivered?'<b class="attn">المسلَّمة</b>':''}${icon('caret-down')}`,panel,'ofr-period-pop','فترة التقرير');
 return {tools,bar,body:`<div class="ofr" data-ofr-slot>${reportBody(st,now)}</div>`};
}
// A sum keeps its number and «ل.س» on one line wherever the line wraps.
const RM=v=>`${N(v)}\u00a0ل.س`;
// The four headline numbers. The administration bore the discount and the free pieces at its own price.
function reportKpis(t){
 const cut=num(t.discount),given=num(t.free_value),cost=num(t.free_cost),sales=num(t.sales),free=num(t.free_units),sold=num(t.sold_units),orders=num(t.orders),total=cut+given;
 const money=v=>`<b class="ofr-kpi-value"><bdi>${N(v)}</bdi> <small>ل.س</small></b>`;
 const tile=(key,i,label,ic,value,sub,tip,cls='')=>`<div class="ofr-kpi${cls}" data-kpi="${key}" role="group" aria-labelledby="ofr-k-${key}" style="--i:${i}" title="${E(tip)}"><span class="ofr-kpi-label" id="ofr-k-${key}">${icon(ic)}<span>${label}</span></span>${value}<small class="ofr-kpi-sub">${sub}</small></div>`;
 return `<div class="ofr-kpis">${tile('bore',0,'ما تحمّلته الإدارة','wallet',money(total),`الخصم <bdi>${RM(cut)}</bdi> · القطع المجانية <bdi>${RM(given)}</bdi>`,'الخصم من سعر الإدارة، والقطع المجانية بسعر الإدارة',' lead')}
  ${tile('free-cost',1,'تكلفة القطع المجانية','gift',money(cost),free?counted(free,'قطعة'):'لا قطع مجانية','تكلفة البضاعة التي أُعطيت مجانًا، بتكلفتها يوم الطلب')}
  ${tile('sales',2,'مبيعات العروض','package',money(sales),`${counted(sold,'قطعة')} في ${counted(orders,'طلب','',{after:true})}`,'القطع المباعة في العروض بسعر الزبون، بعد المرتجع')}
  ${tile('share',3,'النسبة من المبيعات','percent',`<b class="ofr-kpi-value"><bdi dir="ltr">${share(total,sales)}</bdi></b>`,sales>0?'ما تحمّلته الإدارة من مبيعات العروض':'لا مبيعات في الفترة','ما تحمّلته الإدارة مقسومًا على مبيعات العروض')}</div>`;
}
// One row per kind, always the four the tab offers, so the breakdown keeps its shape; a kind unused in the period stays
// as a quiet row. The bar is the kind's share of what the administration bore.
const shareBar=(part,total)=>`<span class="ofr-share" aria-hidden="true"><i style="transform:scaleX(${(total>0?Math.min(1,part/total):0).toFixed(4)})"></i></span>`;
function reportKinds(kinds,total){
 const by=Object.fromEntries(kinds.map(k=>[k.kind,k])),rows=[...OFFER_KINDS.filter(([k])=>by[k]||!LATER_KINDS.has(k)).map(([k,l,i])=>[k,l,i,by[k]]),...kinds.filter(k=>!OFFER_KINDS.some(([v])=>v===k.kind)).map(k=>[k.kind,'عرض','tag',k])];
 return `<section class="ofr-kinds" aria-labelledby="ofr-kinds-h"><h3 id="ofr-kinds-h">حسب نوع العرض</h3><ul class="ofr-kind-list">${rows.map(([k,l,ic,x],i)=>{
  if(!x)return `<li class="ofr-kind idle" data-kind="${E(k)}"><span class="ofr-kind-icon">${icon(ic)}</span><span class="ofr-kind-main"><b>${E(l)}</b><small>لم يُستخدم في الفترة</small></span><span class="ofr-kind-amount"><b>—</b></span></li>`;
  const b=bore(x),free=num(x.free_units),facts=[counted(num(x.offers),'عرض'),counted(num(x.orders),'طلب'),free?`${counted(free,'قطعة')} مجانًا`:'',num(x.free_cost)?`تكلفتها ${RM(x.free_cost)}`:''].filter(Boolean).join(' · ');
  return `<li class="ofr-kind" data-kind="${E(k)}" style="--i:${i}"><span class="ofr-kind-icon">${icon(ic)}</span><span class="ofr-kind-main"><b>${E(l)}</b><small>${E(facts)}</small></span>
   <span class="ofr-kind-amount"><b><bdi>${RM(b)}</bdi></b><small><bdi dir="ltr">${share(b,total)}</bdi><span class="sr-only"> مما تحمّلته الإدارة</span></small></span>${shareBar(b,total)}</li>`;}).join('')}</ul></section>`;
}
// The offer's figure as the list draws it («−20%»، «2+1»، «هدية») when the list knows the offer; its kind otherwise.
function reportCut(x,list){
 const o=(list||[]).find(y=>y.id===x.id),k=OFFER_KINDS.find(([v])=>v===x.kind);
 if(o&&o.kind===x.kind)return `<span class="offer-cut">${discountHtml(o)}</span>`;
 return `<span class="ofr-kind-chip">${icon(k?k[2]:'tag')}<span>${E(k?k[1]:'عرض')}</span></span>`;
}
const cell=v=>{const x=num(v);return x?`<bdi>${N(x)}</bdi>`:'<span class="nil">0</span>';};
const COLS=[['orders','الطلبات'],['sold_units','القطع المباعة'],['free_units','المجانية'],['discount','الخصم'],['free_value','قيمة المجاني'],['free_cost','تكلفة المجاني'],['sales','المبيعات']];
// Every offer used in the period, the costliest first (the server's order): a table on desktop, cards on narrower
// screens; the title opens the offer's editor.
function reportOffers(rows,t,list,total){
 const title=x=>E(x.title||'عرض بلا عنوان');
 const table=`<div class="table-scroll ofr-table-wrap"><table class="catalogue-table ofr-table"><caption class="sr-only">العروض المستخدمة في الفترة، الأعلى كلفة أولًا؛ المبالغ بالليرة السورية</caption>
  <thead><tr><th scope="col">العرض</th>${COLS.map(([,l])=>`<th scope="col" class="num">${l}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((x,i)=>`<tr class="ofr-row" data-report-offer="${E(x.id)}" style="--i:${Math.min(i,8)}"><td class="ofr-title-cell"><button type="button" class="record-link" data-action="offer-open" data-value="${E(x.id)}"><b>${title(x)}</b></button><span class="ofr-tags">${reportCut(x,list)}${pill(OFFER_STATUS,x.status)}</span>${shareBar(bore(x),total)}</td>${COLS.map(([k])=>`<td class="num">${cell(x[k])}</td>`).join('')}</tr>`).join('')}</tbody>
  <tfoot><tr><td>المجموع</td>${COLS.map(([k])=>`<td class="num"${k==='orders'?' title="الطلب الواحد قد يحمل أكثر من عرض، فيُعدّ مرة واحدة"':''}>${cell(t[k])}</td>`).join('')}</tr></tfoot></table></div>`;
 const card=(x,i)=>{const split=[num(x.discount)?`الخصم ${RM(x.discount)}`:'',num(x.free_value)?`قيمة المجاني ${RM(x.free_value)}`:'',num(x.free_cost)?`تكلفته ${RM(x.free_cost)}`:''].filter(Boolean).join(' · ');
  return `<article class="ofr-card" data-report-offer="${E(x.id)}" style="--i:${Math.min(i,6)}"><div class="ofr-card-top">${reportCut(x,list)}${pill(OFFER_STATUS,x.status)}</div>
   <h4 class="ofr-card-title"><button type="button" class="offer-card-link" data-action="offer-open" data-value="${E(x.id)}">${title(x)}</button></h4>
   <p class="ofr-card-bore"><span>ما تحمّلته الإدارة</span><b><bdi>${RM(bore(x))}</bdi></b><small><bdi dir="ltr">${share(bore(x),total)}</bdi></small></p>${shareBar(bore(x),total)}
   <dl class="ofr-facts">${[['orders','الطلبات'],['sold_units','المباعة'],['free_units','المجانية'],['sales','المبيعات']].map(([k,l])=>`<div><dt>${l}</dt><dd>${cell(x[k])}</dd></div>`).join('')}</dl>
   ${split?`<p class="ofr-card-split">${E(split)}</p>`:''}</article>`;};
 return `<section class="ofr-offers" aria-labelledby="ofr-offers-h"><h3 id="ofr-offers-h">حسب العرض <b class="count-label">${N(rows.length)}</b></h3>${table}<div class="ofr-cards">${rows.map(card).join('')}</div>
  <p class="table-caption ofr-caption">المبالغ بالليرة السورية وبسعر الإدارة، والمبيعات بسعر الزبون</p></section>`;
}
// The report's own area: every state (first load, failure, nothing in the period, the numbers, a newer period loading
// over them, a refresh that failed over them), redrawn on its own while the period controls stay in place.
export function reportBody(st,now=Date.now()){
 const r=st.report||blankOfferReport(),x=r.data,shown=r.shown,wanted=reportRange(r,now);
 if(!x&&r.error)return `<div class="offer-problem ofr-problem" role="alert"><span class="round-icon amber">${icon('warning-circle')}</span><div><b>تعذّر تحميل تقرير التكلفة</b><p>${E(r.error)}</p></div>${button('إعادة المحاولة','offer-report-reload','','secondary','arrows-clockwise')}</div>`;
 if(!x&&wanted.problem)return `<div class="offer-empty compact ofr-wait"><span class="empty-icon">${icon('calendar-blank')}</span><h3>اختيار أيام الفترة</h3><p>${E(wanted.problem)}.</p></div>`;
 if(!x)return `<div class="ofr-skeleton" role="status" aria-busy="true"><span class="sr-only">جارٍ تحميل تقرير التكلفة…</span><div class="ofr-sk-kpis">${'<div><i></i><i></i><i></i></div>'.repeat(4)}</div><div class="ofr-sk-rows">${'<div><i></i><i></i></div>'.repeat(4)}</div><div class="ofr-sk-rows">${'<div><i></i><i></i></div>'.repeat(3)}</div></div>`;
 const t=x.totals||{},offers=x.offers||[],total=bore(t),since=r.enterAt?performance.now()-r.enterAt:Infinity,enter=since<ENTER_MS;
 // The reload stays in place while a period loads (the keyboard stays on it); the status beside it says what is read.
 const busy=`<span class="ofr-busy" role="status">${r.loading?`${icon('arrows-clockwise')}<span>جارٍ تحميل ${E(wanted.label)}…</span>`:''}</span>${button('تحديث','offer-report-reload','','text','arrows-clockwise')}`;
 const head=`<div class="ofr-head"><h2 class="sr-only">تكلفة العروض</h2><p class="ofr-range">${icon('calendar-blank')}<span>${shown.label!==shown.range?`<b>${E(shown.label)}</b> · `:''}${E(shown.range)}</span>${shown.delivered?'<span class="ofr-chip">المسلَّمة فقط</span>':''}</p>${busy}</div>`;
 // A failed read over numbers already on screen: one note, the numbers stay, and it says which period they belong to.
 const failed=r.error&&!r.loading?`<div class="ofr-alert" role="alert">${icon('warning-circle')}<p><b>${shown.key===JSON.stringify(wanted.params)?'تعذّر تحديث التقرير':`تعذّر تحميل «${E(wanted.label)}»`}</b> <span>${E(r.error)}</span> <span>المعروض: ${E(shown.label)}${shown.label!==shown.range?' ('+E(shown.range)+')':''}.</span></p>${button('إعادة المحاولة','offer-report-reload','','text','arrows-clockwise')}</div>`:'';
 const cls=`ofr-body${r.loading?' is-stale':''}${enter?' entering':''}`,style=enter?` style="--since:-${Math.round(since)}ms"`:'';
 if(!offers.length){
  const hint=shown.delivered?'لا طلب مسلَّمًا حمل عرضًا في هذه الفترة. يلزم إيقاف «المسلَّمة فقط» أو اختيار فترة أخرى.':r.period==='all'?'لم يُستخدم أي عرض في طلب بعد؛ يظهر هنا ما يعطيه كل عرض من خصم وقطع مجانية.':'يلزم اختيار فترة أخرى لمعرفة ما أعطته العروض من خصم وقطع مجانية.';
  return `${head}${failed}<div class="${cls}" aria-busy="${r.loading}"${style}><div class="offer-empty ofr-empty"><span class="offer-empty-art" aria-hidden="true">${icon('ticket')}<b>%</b></span><h3>لا عروض استُخدمت في هذه الفترة</h3><p>${E(hint)}</p>${r.period!=='all'?button('عرض كل الفترة','offer-report-period','all','secondary','calendar-blank'):''}</div></div>`;
 }
 return `${head}${failed}<div class="${cls}" aria-busy="${r.loading}"${style}><div class="ofr-top">${reportKpis(t)}${reportKinds(x.kinds||[],total)}</div>${reportOffers(offers,t,st.offers?.list,total)}
  <p class="ofr-note">${icon('info')}<span>المبالغ صافية بعد المرتجع، ولا تدخل الطلبات الملغاة ولا المرتجعة، والقيم بسعر الإدارة؛ وتُقرأ الفترة بتاريخ الطلب.</span></p></div>`;
}

// ---- The offer editor: a side sheet on desktop, full screen on phones, with the server's live preview beside it ----
const localInput=v=>{const t=typeof v==='number'?v:Date.parse(v);if(!Number.isFinite(t))return '';const z=new Date(t).getTimezoneOffset()*6e4;return new Date(t-z).toISOString().slice(0,16);};
const fromInput=v=>{if(!v)return null;const t=new Date(v).getTime();return Number.isFinite(t)?new Date(t).toISOString():null;};
// Latin digits whatever the keyboard typed (Arabic-Indic, Persian, the Arabic decimal and thousands marks).
export const latinDigits=s=>String(s??'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-0x6f0).replace(/٫/g,'.').replace(/[٬،]/g,',');
const QUICK_PERCENT=[10,15,20,25,30],SPANS=[['7','أسبوع'],['14','أسبوعان'],['30','شهر'],['none','بلا نهاية']];
const fieldErr=(id)=>`<small class="field-error" id="of-${id}-error" role="alert"></small>`;
const getHelp=kind=>kind==='basket'?'من 1 إلى 100، تُضاف حين تختار المسوّقة الهدية.':'من 1 إلى 100، تُضاف إلى الطلب تلقائيًا.';
const GIFTS_LABEL='هدايا السلة',GIFTS_HELP='اختياري: من هدية إلى 12 هدية. تختار المسوّقة واحدة منها حين تبلغ السلة الحد، ولا تُضاف الهدية إلا إن اختارتها.';
// What a basket tier counts toward its threshold, by channel (the balance purchase counts at the buyer's own price).
const BASKET_COUNT={customer:'كل بند ليس عليه عرض آخر يُحسب في الحد بسعره في اللوحة، بلا إضافة المسوّقة ولا التوصيل.',
 personal:'كل بند ليس عليه عرض آخر يُحسب في الحد بسعر شرائه من الرصيد: سعر المشرفة للمسوّقة وسعر الإدارة لغيرها، بلا التوصيل.',
 both:'كل بند ليس عليه عرض آخر يُحسب في الحد بلا التوصيل: بسعره في اللوحة في طلبات الزبائن، وبسعر شرائه في الشراء من الرصيد.'};
const TOTAL_PRICE={customer:'بأسعار اللوحة',personal:'بسعر الشراء من الرصيد',both:'بسعر قناته'};
// The tier's line under its fields, as HTML: «يُعرض عليه قطعة واحدة من «X» مجاناً، ويأخذ خصماً 10% وتوصيلاً مجانياً».
const tierWords=(v,what)=>{
 const parts=[],cut=v.discount_type&&Number(v.discount_value)>0;
 if(what&&Number.isInteger(v.get_qty)&&v.get_qty>0)parts.push(`يُعرض عليه <b>${E(counted(v.get_qty,'قطعة','',{after:true}))}</b> ${what} مجانًا`);
 const take=[cut?(v.discount_type==='percent'?`خصمًا <b><bdi dir="ltr">${E(N(v.discount_value))}%</bdi></b>`:`خصمًا <b>${E(M(v.discount_value))}</b>`):'',v.free_delivery?'<b>توصيلًا مجانيًا</b>':''].filter(Boolean);
 if(take.length)parts.push(`يأخذ ${take.join(' و')}`);
 return parts.join('، و');
};
const TOTAL_HELP={customer:'بأسعار اللوحة، مبلغ موجب.',personal:'بسعر الشراء من الرصيد، مبلغ موجب.',both:'مبلغ موجب، يُحسب بسعر كل قناة.'};
const CHANNEL_HELP={both:'في طلبات الزبائن، وفي شراء فريق المبيعات من رصيده.',customer:'في طلبات الزبائن فقط، ولا يظهر في الشراء من الرصيد.',personal:'في شراء المسوّقات والمشرفات والمديرات من رصيدهن فقط.'};
// A benefit the balance purchase alone takes for now: the channel follows it, and the others wait (20261207140000). Since
// stage C2 (20261207150000) a basket tier's discount and free delivery reach customer orders too; a quantity discount stays.
const balanceOnly=v=>v.kind==='discount'&&Number(v.min_qty)>1;
const onlyPersonal=v=>(v.channels||[]).length===1&&v.channels[0]==='personal';
// The rules a free kind follows, under its fields.
const freeRules=kind=>kind==='basket'?'هدية السلة لا تُجمع مع أي عرض: حين تختارها المسوّقة تُلغى عروض الطلب الأخرى ويُباع كل بند بسعره العادي، ويرى فريق المبيعات ذلك قبل الاختيار. الهدية واحدة لكل طلب تختارها المسوّقة من هدايا كل درجة يبلغها، سطر بسعر صفر من المخزون نفسه، بلا ربح ولا حصص ولا نقاط. الخصم والتوصيل المجاني تتحملهما الشركة. البند الذي عليه عرض آخر لا يُحسب في الحد، وتُسترجع الهدية مع المنتجات المحسوبة كاملة.'
 :'القطع المجانية من المخزون نفسه وتُضاف تلقائيًا، بلا ربح ولا حصص ولا نقاط. القطع المدفوعة بيع عادي بربح المسوّقة وحصص المشرفة والمديرات ونقاطها، والعروض المجانية لا تُجمع على المنتج الواحد.';
export function offerForm(o,c,d,canSave,now=Date.now()){
 const x=o||{title:'',description:'',kind:'discount',scope:'products',product_ids:[],category_id:'',collection_id:'',discount_type:'percent',discount_value:'',buy_qty:null,get_qty:null,gift_product_id:'',min_total:null,starts_at:now,ends_at:null,active:false,max_per_order:null,total_limit:null,position:0,channels:['customer','personal'],min_qty:null,free_delivery:false,style:'regular',province_ids:[],parts:[],bundle_price:null};
 const style=x.style||'regular',multi=x.kind==='multibuy';
 // A kind this editor does not write yet opens to read; its menu still switches it on, off or ends it.
 const foreign=foreignKind(o);if(foreign)canSave=false;
 const kind=x.kind||'discount',free=kind==='bundle'||kind==='gift',basket=kind==='basket',gives=free||basket;
 const chosen=new Set(x.product_ids||[]),catalogue=c?.products||[];
 // Archived products cannot join an offer; one already chosen stays listed (marked) so it can be removed.
 const listed=[...catalogue.filter(p=>!p.archived_at||chosen.has(p.id)),...(o?.products||[]).filter(p=>!catalogue.some(q=>q.id===p.id)).map(p=>({...p,missing:true}))];
 const ordered=[...listed.filter(p=>chosen.has(p.id)),...listed.filter(p=>!chosen.has(p.id))];
 const pick=p=>`<label class="offer-pick" data-pick-name="${E(p.name||'')}"><input type="checkbox" name="product_ids" value="${E(p.id)}" ${chosen.has(p.id)?'checked':''}><span class="offer-pick-text"><b>${E(p.name)}</b><small>${M(p.price)}${p.archived_at||p.missing?' · لم يعد متاحًا؛ يلزم إزالته قبل الحفظ':p.active===false?' · موقوف البيع':p.app_published===false?' · غير منشور':''}</small></span><span class="offer-pick-mark" aria-hidden="true">${icon('check')}</span></label>`;
 const seg=(name,label,options,value)=>`<div class="offer-seg" role="radiogroup" aria-label="${E(label)}">${options.map(([v,l,i])=>`<label class="offer-seg-opt"><input type="radio" name="${name}" value="${v}" ${value===v?'checked':''}>${i?icon(i):''}<span>${E(l)}</span></label>`).join('')}</div>`;
 // A gift offer gives one product (radio); a basket tier offers up to 12, the marketer picks one (boxes, saved in order).
 const giftIds=basket?basketGifts(x).map(g=>g.id):x.gift_product_id?[x.gift_product_id]:[],giftSet=new Set(giftIds);
 const giftAll=catalogue.filter(p=>(p.active!==false&&!p.archived_at)||giftSet.has(p.id));
 const giftChoices=[...giftIds.map(id=>giftAll.find(p=>p.id===id)).filter(Boolean),...giftAll.filter(p=>!giftSet.has(p.id))];
 const giftPick=p=>`<label class="offer-gift-pick" data-pick-name="${E(p.name||'')}"><input type="${basket?'checkbox':'radio'}" name="gift_product_id" value="${E(p.id)}" ${giftSet.has(p.id)?'checked':''}><span class="offer-pick-text"><b>${E(p.name)}</b><small>${M(p.price)}${p.cost!=null?' · التكلفة '+M(p.cost):' · بلا تكلفة مسجلة'}${p.active===false||p.archived_at?' · لم يعد متاحًا؛ يلزم اختيار غيره':''}</small></span><span class="offer-pick-mark${basket?'':' round'}" aria-hidden="true">${icon('check')}</span></label>`;
 const percent=x.discount_type!=='amount',used=o?.used,u=o?.usage||{},channel=channelOf(x);
 // A tier's order discount (none, a percent or an amount) has its own fields beside the discount kind's.
 const bk=basket&&x.discount_type?x.discount_type:'none',hasGifts=giftIds.length>0;
 const lockTo=balanceOnly({kind,discount_type:basket?x.discount_type:null,free_delivery:x.free_delivery,min_qty:x.min_qty})?'personal':CUSTOMER_ONLY.includes(kind)?'customer':'';
 // A bundle's parts: every product it has, then the rest of the catalogue on sale, each with its quantity in one set.
 const partQty=new Map(comboParts(x).map(k=>[k.product_id,Number(k.qty)||1]));
 const partChoices=[...comboParts(x).map(k=>catalogue.find(p=>p.id===k.product_id)||{id:k.product_id,name:k.name,price:k.price,missing:true}),...catalogue.filter(p=>p.active!==false&&!p.archived_at&&!partQty.has(p.id))];
 const partRow=p=>{const on=partQty.has(p.id);return `<div class="offer-combo-row" data-pick-name="${E(p.name||'')}"><label class="offer-part"><input type="checkbox" name="part" value="${E(p.id)}" data-price="${E(p.price??'')}" ${on?'checked':''}><span class="offer-pick-text"><b>${E(p.name)}</b><small>${M(p.price)}${p.missing?' · لم يعد متاحًا؛ يلزم إزالته قبل الحفظ':''}</small></span><span class="offer-pick-mark" aria-hidden="true">${icon('check')}</span></label><label class="offer-combo-qty"${on?'':' hidden'}><span>الكمية</span><input name="part_qty_${E(p.id)}" type="text" inputmode="numeric" dir="ltr" autocomplete="off" value="${E(partQty.get(p.id)||1)}" aria-label="${E('كمية '+p.name+' في الباقة')}"></label></div>`;};
 const provinces=c?.provinces||[],provinceSet=new Set(x.province_ids||[]);
 const head=o?`${pill(OFFER_STATUS,o.status)} <span>${used?(gives?`${counted(Number(u.orders)||0,'طلب')} · ${counted(Number(u.units)||0,'قطعة')} ${basket?'هدية':'مجانًا'} · قيمتها ${M(u.discount_total||0)}`:`${counted(Number(u.orders)||0,'طلب')} · ${counted(Number(u.units)||0,'قطعة')} · خصم ${M(u.discount_total||0)}`):'لم يُستخدم بعد'}</span>`:'خصم لفترة محددة أو من كمية، أو قطع مجانية مع الشراء (1+1 أو هدية من منتج آخر)، أو هدية أو خصم عند بلوغ قيمة السلة.';
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · العروض</span><h2 id="sheet-title" tabindex="-1">${o?'تعديل العرض':'عرض جديد'}</h2><p class="offer-head-note">${head}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="offer-form" class="offer-form" data-id="${E(o?.id||'')}" data-position="${E(x.position??0)}" data-new="${o?'':'1'}" data-kind="${E(kind)}" data-style="${E(style)}"${foreign?' data-foreign="1"':''} novalidate aria-busy="false">
 <div class="offer-layout"><fieldset class="offer-fields"${canSave?'':' disabled'}><legend class="sr-only">حقول العرض</legend>
  ${foreign?`<p class="info-note">${icon('eye')} هذا النوع من العروض لا يُعدّل من هنا بعد، ويمكن تفعيله أو إيقافه أو إنهاؤه من إجراءاته في القائمة.</p>`:canSave?'':`<p class="info-note">${icon('eye')} للاطلاع فقط: حسابك يقرأ العروض ولا يعدّلها.</p>`}
  ${o?'':`<section class="offer-section offer-kind-section" aria-labelledby="of-h-kind"><h3 id="of-h-kind">${icon('tag')}<span>نوع العرض</span></h3>${seg('kind','نوع العرض',OFFER_KINDS,kind)}<p class="field-help" data-offer-kind-help></p>${fieldErr('kind')}</section>`}
  ${used?`<p class="info-note">${icon('shield-check')} استُخدم العرض في طلبات؛ تعديله يسري على الطلبات الجديدة فقط، والبنود المبيعة تحتفظ بما بيعت به.</p>`:''}
  <section class="offer-section" aria-labelledby="of-h-basics"><h3 id="of-h-basics">${icon('note-pencil')}<span>العرض</span></h3>
   ${o&&!foreign?`<p class="offer-kind-fixed">${icon((OFFER_KINDS.find(([k])=>k===kind)||[])[2]||'tag')}<span><b>${E(KIND_NAME[kind]||'عرض')}</b><small>نوع العرض لا يتغير بعد إنشائه؛ لنوع آخر يلزم إنشاء عرض جديد.</small></span></p>`:''}
   <label class="field"><span>العنوان</span><input name="title" maxlength="80" required autocomplete="off" enterkeyhint="next" value="${E(x.title)}" placeholder="مثل: خصم الشتاء على ماء الورد" aria-describedby="of-title-help of-title-error"><small class="field-help" id="of-title-help">يراه فريق المبيعات على المنتج. حتى 80 حرفًا <span data-offer-count>${N(String(x.title||'').length)}/80</span></small>${fieldErr('title')}</label>
   <label class="field"><span>الوصف <small>(اختياري)</small></span><textarea name="description" rows="2" maxlength="500" aria-describedby="of-description-error">${E(x.description||'')}</textarea>${fieldErr('description')}</label>
  </section>
  <section class="offer-section offer-channel-section" aria-labelledby="of-h-channel"><h3 id="of-h-channel">${icon('squares-four')}<span>أين يسري؟</span></h3>
   <div class="offer-seg" role="radiogroup" aria-label="قناة العرض" aria-describedby="of-channel-help">${OFFER_CHANNELS.map(([v,l,i])=>`<label class="offer-seg-opt"><input type="radio" name="channel" value="${v}" ${(lockTo?lockTo===v:channel===v)?'checked':''} ${lockTo&&v!==lockTo?'disabled':''}>${icon(i)}<span>${E(l)}</span></label>`).join('')}</div>
   <p class="field-help offer-channel-help" id="of-channel-help" data-offer-channel-help aria-live="polite">${E(CHANNEL_HELP[channel])}</p>${fieldErr('channel')}
  </section>
  <section class="offer-section" aria-labelledby="of-h-scope" data-kind-hide="basket combo"${basket||kind==='combo'?' hidden':''}><h3 id="of-h-scope">${icon('stack')}<span>على ماذا؟</span></h3>
   ${seg('scope','نطاق العرض',OFFER_SCOPES,x.scope)}
   <div class="offer-scope" data-scope-panel="products"${x.scope==='products'?'':' hidden'}>
    <div class="offer-chips" data-picked aria-label="المنتجات المختارة" role="list"></div>
    <label class="page-search offer-pick-search">${icon('magnifying-glass')}<input type="search" data-offer-pick-search placeholder="البحث عن منتج لإضافته…" aria-label="البحث عن منتج لإضافته" aria-controls="of-pick-list" aria-describedby="of-products-help of-products-error" enterkeyhint="search"></label>
    <div class="offer-pick-list" id="of-pick-list" role="group" aria-label="المنتجات">${ordered.map(pick).join('')||'<p class="muted">لا منتجات بعد.</p>'}<p class="offer-pick-none" hidden>لا منتج بهذا الاسم.</p></div>
    <small class="field-help" id="of-products-help" data-picked-count></small>${fieldErr('products')}
   </div>
   <label class="field offer-scope" data-scope-panel="category"${x.scope==='category'?'':' hidden'}><span>الصنف</span><select name="category_id" aria-describedby="of-category_id-error"><option value="">اختيار الصنف</option>${x.category_id&&!(d?.categories||[]).some(k=>k.id===x.category_id)?`<option value="${E(x.category_id)}" selected>الصنف الحالي</option>`:''}${(d?.categories||[]).map(k=>`<option value="${E(k.id)}" ${k.id===x.category_id?'selected':''}>${E(k.name)}${k.active===false?' · متوقف':''}</option>`).join('')}</select><small class="field-help">يشمل كل منتج متاح للبيع في الصنف، ومنه ما يُضاف إليه لاحقًا.</small>${fieldErr('category_id')}</label>
   <label class="field offer-scope" data-scope-panel="collection"${x.scope==='collection'?'':' hidden'}><span>المجموعة التسويقية</span><select name="collection_id" aria-describedby="of-collection_id-error"><option value="">اختيار المجموعة</option>${(c?.collections||[]).map(k=>`<option value="${E(k.id)}" ${k.id===x.collection_id?'selected':''}>${E(k.name)}</option>`).join('')}</select><small class="field-help">يتبع منتجات المجموعة كما هي عند البيع.</small>${fieldErr('collection_id')}</label>
   <p class="info-note offer-scope" data-scope-panel="all"${x.scope==='all'?'':' hidden'}>${icon('squares-four')} يشمل كل منتج متاح للبيع الآن، وكل منتج يُضاف لاحقًا ما دام العرض قائمًا.</p>
   ${fieldErr('scope')}
  </section>
  <section class="offer-section" aria-labelledby="of-h-cut" data-kind-panel="discount"${kind==='discount'?'':' hidden'}><h3 id="of-h-cut">${icon('ticket')}<span>الخصم</span></h3>
   ${o?(style!=='regular'?`<p class="offer-kind-fixed">${icon((OFFER_STYLES.find(([k])=>k===style)||[])[2]||'percent')}<span><b>${E(STYLE_NAME[style])}</b><small>نوع عرض الخصم لا يتغير بعد إنشائه.</small></span></p>`:''):`${seg('style','نوع عرض الخصم',OFFER_STYLES,style)}<p class="field-help" data-style-help>${E(STYLE_HELP[style])}</p>`}
   <p class="info-note offer-daily-note" data-style-only="daily"${kind==='discount'&&style==='daily'?'':' hidden'}>${icon('clock-counter-clockwise')}<span>يدخل طابور «عرض اليوم»: يعمل كل عرض يومًا كاملًا من منتصف ليل دمشق إلى منتصفه التالي، ثم يبدأ الذي بعده تلقائيًا، ويرى فريق المبيعات عدادًا تنازليًا لنهايته وعرض الغد. يُتخطى المنتج المؤرشف أو النافد، وينتهي العرض مبكرًا إذا نفد. يلزم ترتيب الطابور من قائمة العروض.</span></p>
   <div class="offer-clearance" data-style-only="clearance"${kind==='discount'&&style==='clearance'?'':' hidden'}>
    <label class="field"><span>عدد قطع التصفية</span><span class="offer-input"><input name="clearance_qty" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(style==='clearance'?x.total_limit??'':'')}" aria-describedby="of-clearance-help of-clearance_qty-error"><b class="offer-unit" aria-hidden="true">قطعة</b></span><small class="field-help" id="of-clearance-help">يرى فريق المبيعات «باقي 12 قطعة» بسعر التصفية، وينتهي السعر حين تنفد.</small>${fieldErr('clearance_qty')}</label>
    <fieldset class="offer-provinces"><legend>المحافظات المتوفر فيها <small>(اختياري)</small></legend>
     <div class="offer-province-list">${provinces.map(k=>`<label class="offer-chip-check"><input type="checkbox" name="province_ids" value="${E(k.id)}" ${provinceSet.has(k.id)?'checked':''}><span>${E(k.name)}</span></label>`).join('')||'<small class="muted">لا محافظات مسجلة بعد.</small>'}</div>
     <small class="field-help">للعرض فقط: تظهر أسماؤها على المنتج، والسعر يسري في كل المحافظات.</small>${fieldErr('province_ids')}</fieldset>
   </div>
   ${seg('discount_type','نوع الخصم',[['percent','نسبة'],['amount','مبلغ ثابت']],percent?'percent':'amount')}
   <div class="offer-value-row">
    <label class="field offer-value"><span>قيمة الخصم</span><span class="offer-input"><input name="discount_value" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" required value="${E(x.discount_value??'')}" aria-describedby="of-value-help of-discount_value-error"><b class="offer-unit" data-offer-unit aria-hidden="true">${percent?'%':'ل.س'}</b></span><small class="field-help" id="of-value-help" data-offer-value-help>${percent?'بين 1 و90 بالمئة.':'أقل من سعر كل منتج في العرض.'}</small>${fieldErr('discount_value')}</label>
    <div class="offer-quick" data-offer-quick role="group" aria-label="نسب سريعة"${percent?'':' hidden'}>${QUICK_PERCENT.map(v=>`<button type="button" class="offer-chip-btn" data-action="offer-quick-value" data-value="${v}" aria-pressed="${String(Number(x.discount_value)===v&&percent)}"><bdi dir="ltr">${v}%</bdi></button>`).join('')}</div>
   </div>
   <label class="field offer-min-qty" data-style-hide="daily clearance"${style!=='regular'?' hidden':''}><span>يبدأ من كمية <small>(اختياري)</small></span><span class="offer-input"><input name="min_qty" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" placeholder="من القطعة الأولى" value="${E(Number(x.min_qty)>1?x.min_qty:'')}" aria-describedby="of-min_qty-help of-min_qty-error"><b class="offer-unit" aria-hidden="true">قطعة</b></span><small class="field-help" id="of-min_qty-help">خصم كمية: يسري حين تبلغ كمية المنتج في الطلب هذا العدد. على منتجات محددة، وفي الشراء من الرصيد فقط الآن.</small>${fieldErr('min_qty')}</label>
  </section>
  <section class="offer-section" aria-labelledby="of-h-multi" data-kind-panel="multibuy"${multi?'':' hidden'}><h3 id="of-h-multi">${icon('tag')}<span>القطعة المخفضة</span></h3>
   <div class="offer-mb-grid">
    <label class="field"><span>تشتري بالسعر الكامل</span><span class="offer-input"><input name="mb_buy" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(multi?x.buy_qty??'':'2')}" aria-describedby="of-mb_buy-error"><b class="offer-unit" aria-hidden="true">قطعة</b></span>${fieldErr('mb_buy')}</label>
    <span class="offer-free-plus" aria-hidden="true">${icon('plus')}</span>
    <label class="field"><span>تأخذ بسعر مخفض</span><span class="offer-input"><input name="mb_get" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(multi?x.get_qty??'':'1')}" aria-describedby="of-mb_get-error"><b class="offer-unit" aria-hidden="true">قطعة</b></span>${fieldErr('mb_get')}</label>
   </div>
   <label class="field offer-value"><span>خصم القطعة المخفضة</span><span class="offer-input"><input name="mb_value" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(multi?x.discount_value??'':'50')}" aria-describedby="of-mb-help of-mb_value-error"><b class="offer-unit" aria-hidden="true">%</b></span><small class="field-help" id="of-mb-help">50 تعني نصف السعر. بين 1 و90 بالمئة من سعر اللوحة.</small>${fieldErr('mb_value')}</label>
   <div class="offer-quick" role="group" aria-label="صيغ سريعة">${[[1,1],[2,1]].map(([b,g])=>`<button type="button" class="offer-chip-btn" data-action="offer-mb-quick" data-value="${b}:${g}" aria-pressed="false">اشترِ <bdi dir="ltr">${b}</bdi> والتالية بنصف السعر</button>`).join('')}</div>
   <p class="offer-free-line" data-mb-line></p>
   <p class="field-help offer-free-rules">${icon('shield-check')}<span>تكتب المسوّقة الكمية كلها ويقسمها النظام: القطع الكاملة بيع عادي بربحه وحصصه ونقاطه، والقطعة المخفضة تُسعَّر مثل الخصم: تتحمّل الإدارة الفرق، ويُحسب منها هامش المشرفة وربح المسوّقة ضمن السقف، بلا نقاط. في طلبات الزبائن فقط؛ يسبقه عرض القطع المجانية على المنتج نفسه، ويسبق هو الخصم العادي.</span></p>
  </section>
  <section class="offer-section" aria-labelledby="of-h-combo" data-kind-panel="combo"${kind==='combo'?'':' hidden'}><h3 id="of-h-combo">${icon('package')}<span>منتجات الباقة وسعرها</span></h3>
   <label class="page-search offer-pick-search">${icon('magnifying-glass')}<input type="search" data-offer-combo-search placeholder="البحث عن منتج للباقة…" aria-label="البحث عن منتج للباقة" aria-controls="of-combo-list" aria-describedby="of-parts-error" enterkeyhint="search"></label>
   <div class="offer-pick-list offer-combo-list" id="of-combo-list" role="group" aria-label="منتجات الباقة">${partChoices.map(partRow).join('')||'<p class="muted">لا منتجات متاحة بعد.</p>'}<p class="offer-pick-none" hidden>لا منتج بهذا الاسم.</p></div>
   <small class="field-help">منتجان على الأقل وحتى 12، ولكل منتج كميته في الباقة الواحدة.</small>${fieldErr('parts')}
   <label class="field offer-value"><span>سعر الباقة</span><span class="offer-input"><input name="bundle_price" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(x.bundle_price??'')}" aria-describedby="of-bundle-help of-bundle_price-error"><b class="offer-unit" aria-hidden="true">ل.س</b></span><small class="field-help" id="of-bundle-help">بسعر اللوحة لباقة واحدة، أقل من مجموع أسعار منتجاتها.</small>${fieldErr('bundle_price')}</label>
   <p class="offer-combo-sum" data-combo-sum aria-live="polite"></p>
   <p class="field-help offer-free-rules">${icon('shield-check')}<span>تُطبَّق الباقة تلقائيًا على كل مجموعة كاملة في الطلب، وما زاد يُباع بسعره. يأخذ كل منتج حصته من سعر الباقة بنسبة سعره، ويُضاف عليها هامش المشرفة وربح المسوّقة ضمن السقف، بلا نقاط. تبقى الباقة كاملة عند التعديل وتُسترجع كاملة. في طلبات الزبائن فقط.</span></p>
  </section>
  <section class="offer-section" aria-labelledby="of-h-delivery" data-kind-panel="delivery"${kind==='delivery'?'':' hidden'}><h3 id="of-h-delivery">${icon('truck')}<span>التوصيل المجاني</span></h3>
   <p class="info-note">${icon('truck')}<span>كل طلب زبون يضم منتجًا من النطاق لا يدفع أجرة توصيل الكابتن؛ تتحملها الشركة، وأجرة الكابتن كما هي. لا يشمل أجرة شركة الشحن. يسقط إذا أُزيل المنتج من الطلب أو اختارت المسوّقة هدية السلة. للتوصيل المجاني عند بلوغ قيمة الفاتورة يلزم إنشاء «حد السلة» مع تفعيل التوصيل المجاني.</span></p>
  </section>
  <section class="offer-section" aria-labelledby="of-h-free" data-kind-panel="free"${gives?'':' hidden'}><h3 id="of-h-free">${icon('gift')}<span data-free-title>${basket?'هدية السلة':'القطع المجانية'}</span></h3>
   <p class="info-note offer-basket-scope" data-kind-only="basket"${basket?'':' hidden'}>${icon('basket')}<span>تشمل السلة كلها: <span data-basket-count>${E(BASKET_COUNT[channel])}</span> للطلب درجة واحدة من الدرجات التي يبلغها.</span></p>
   <div class="offer-free-grid">
    <label class="field offer-basket-total" data-kind-only="basket"${basket?'':' hidden'}><span>حد قيمة السلة</span><span class="offer-input"><input name="min_total" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(x.min_total??'')}" aria-describedby="of-total-help of-min_total-error"><b class="offer-unit" aria-hidden="true">ل.س</b></span><small class="field-help" id="of-total-help">${E(TOTAL_HELP[channel])}</small>${fieldErr('min_total')}</label>
    <label class="field" data-kind-only="bundle gift"${basket?' hidden':''}><span>تشتري (قطعة)</span><span class="offer-input"><input name="buy_qty" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(x.buy_qty??'')}" aria-describedby="of-buy-help of-buy_qty-error"><b class="offer-unit" aria-hidden="true">قطعة</b></span><small class="field-help" id="of-buy-help">من 1 إلى 100 من منتج في العرض.</small>${fieldErr('buy_qty')}</label>
    <span class="offer-free-plus" aria-hidden="true" data-get-plus${basket&&!hasGifts?' hidden':''}>${icon('plus')}</span>
    <label class="field" data-get-field${basket&&!hasGifts?' hidden':''}><span data-get-label>${basket?'قطع الهدية':'تأخذ مجانًا (قطعة)'}</span><span class="offer-input"><input name="get_qty" type="text" inputmode="numeric" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(x.get_qty??'')}" aria-describedby="of-get-help of-get_qty-error"><b class="offer-unit" aria-hidden="true" data-get-unit>${basket?'قطعة':'مجانًا'}</b></span><small class="field-help" id="of-get-help">${E(getHelp(kind))}</small>${fieldErr('get_qty')}</label>
   </div>
   <div class="offer-quick" data-free-quick role="group" aria-label="صيغ سريعة"${kind==='bundle'?'':' hidden'}>${[[1,1],[2,1],[3,1],[3,2]].map(([b,g])=>`<button type="button" class="offer-chip-btn" data-action="offer-free-quick" data-value="${b}:${g}" aria-pressed="${String(Number(x.buy_qty)===b&&Number(x.get_qty)===g)}"><bdi dir="ltr">${b}+${g}</bdi></button>`).join('')}</div>
   <div class="offer-gift" data-kind-only="gift basket"${kind==='gift'||basket?'':' hidden'}>
    <span class="field-label" id="of-gift-label"><span data-gift-label>${basket?GIFTS_LABEL:'المنتج المجاني'}</span><small data-kind-only="basket"${basket?'':' hidden'}> (اختياري)</small></span>
    <small class="field-help" data-kind-only="basket"${basket?'':' hidden'}>${E(GIFTS_HELP)}</small>
    <div class="offer-gift-chosen" data-gift-chosen aria-live="polite"></div>
    <label class="page-search offer-pick-search">${icon('magnifying-glass')}<input type="search" data-offer-gift-search placeholder="البحث عن المنتج المجاني…" aria-label="البحث عن المنتج المجاني" aria-controls="of-gift-list" aria-describedby="of-gift_product_id-error" enterkeyhint="search"></label>
    <div class="offer-pick-list" id="of-gift-list" role="${basket?'group':'radiogroup'}" aria-labelledby="of-gift-label" data-order="${E(giftIds.join(','))}">${giftChoices.map(giftPick).join('')||'<p class="muted">لا منتجات متاحة بعد.</p>'}<p class="offer-pick-none" hidden>لا منتج بهذا الاسم.</p></div>
    ${fieldErr('gift_product_id')}
   </div>
   <div class="offer-perks" data-kind-only="basket"${basket?'':' hidden'} role="group" aria-labelledby="of-perks-label">
    <span class="field-label" id="of-perks-label">${icon('tag')}<span>خصم الطلب والتوصيل المجاني</span></span>
    <div class="offer-perk">
     <span class="field-label offer-perk-label" id="of-bk-label">خصم على الطلب</span>
     <div class="offer-seg" role="radiogroup" aria-labelledby="of-bk-label">${[['none','بلا خصم'],['percent','نسبة'],['amount','مبلغ']].map(([v,l])=>`<label class="offer-seg-opt"><input type="radio" name="bk_discount" value="${v}" ${bk===v?'checked':''}><span>${l}</span></label>`).join('')}</div>
     <label class="field offer-value" data-bk-field${bk==='none'?' hidden':''}><span>قيمة خصم السلة</span><span class="offer-input"><input name="bk_value" type="text" inputmode="decimal" dir="ltr" autocomplete="off" enterkeyhint="next" value="${E(bk==='none'?'':x.discount_value??'')}" aria-describedby="of-bk-help of-bk_value-error"><b class="offer-unit" data-bk-unit aria-hidden="true">${bk==='amount'?'ل.س':'%'}</b></span><small class="field-help" id="of-bk-help" data-bk-help>${bk==='amount'?'مبلغ ثابت أقل من حد السلة.':'بين 1 و90 بالمئة من البنود المحسوبة في الحد.'}</small>${fieldErr('bk_value')}</label>
    </div>
    <label class="offer-toggle offer-perk-toggle"><input type="checkbox" role="switch" name="free_delivery" ${x.free_delivery?'checked':''} aria-describedby="of-fd-help"><span class="offer-toggle-track" aria-hidden="true"><i></i></span><span class="offer-toggle-text"><b>${icon('truck')}توصيل مجاني</b><small id="of-fd-help">لا يدفع الزبون أو المشتري أجرة توصيل الكابتن؛ تتحملها الشركة وأجرة الكابتن كما هي. لا يشمل أجرة شركة الشحن.</small></span></label>
    <p class="field-help offer-perk-note">${icon('info')}<span>في طلبات الزبائن والشراء من الرصيد. تتحملهما الشركة: يدفع الزبون أو المشتري أقل، ولا يتغير ربح المسوّقة ولا أجرة الكابتن ولا حصص الفريق.</span></p>
    ${fieldErr('benefits')}
   </div>
   <p class="offer-free-line" data-offer-free-line></p>
   <p class="field-help offer-free-rules">${icon('shield-check')}<span data-free-rules>${E(freeRules(kind))}</span></p>
  </section>
  <section class="offer-section" aria-labelledby="of-h-when" data-style-hide="daily"${kind==='discount'&&style==='daily'?' hidden':''}><h3 id="of-h-when">${icon('calendar-blank')}<span>المدة</span></h3>
   <div class="offer-dates">
    <label class="field"><span>يبدأ</span><input name="starts_at" type="datetime-local" value="${E(localInput(x.starts_at))}" aria-describedby="of-starts_at-error">${fieldErr('starts_at')}</label>
    <label class="field"><span>ينتهي <small>(اختياري)</small></span><input name="ends_at" type="datetime-local" value="${E(localInput(x.ends_at))}" aria-describedby="of-end-help of-ends_at-error"><small class="field-help" id="of-end-help">فارغ: يستمر حتى تنهيه.</small>${fieldErr('ends_at')}</label>
   </div>
   <div class="offer-spans" role="group" aria-label="نهاية سريعة">${SPANS.map(([v,l])=>`<button type="button" class="offer-chip-btn" data-action="offer-span" data-value="${v}" aria-pressed="false">${l}</button>`).join('')}</div>
   <p class="offer-duration" data-offer-duration></p>
  </section>
  <details class="offer-more"${x.max_per_order||x.total_limit?' open':''}${(basket&&!hasGifts)||kind==='delivery'?' hidden':''}><summary>${icon('sliders-horizontal')}<span>حدود اختيارية</span><small data-offer-limits></small>${icon('caret-down')}</summary>
   <div class="offer-limits">
    <label class="field" data-kind-hide="basket"${basket?' hidden':''}><span data-limit-label="max">${free?'أقصى قطع مجانية في الطلب':'الحد لكل طلب (قطعة)'}</span><input name="max_per_order" type="text" inputmode="numeric" dir="ltr" autocomplete="off" placeholder="بلا حد" value="${E(x.max_per_order??'')}" aria-describedby="of-max_per_order-error">${fieldErr('max_per_order')}</label>
    <label class="field" data-style-hide="clearance"${kind==='discount'&&style==='clearance'?' hidden':''}><span data-limit-label="total">${basket?'أقصى قطع هدية للدرجة كلها':free?'أقصى قطع مجانية للعرض كله':'الحد الكلي للعرض (قطعة)'}</span><input name="total_limit" type="text" inputmode="numeric" dir="ltr" autocomplete="off" placeholder="بلا حد" value="${E(x.total_limit??'')}" aria-describedby="of-total_limit-error">${fieldErr('total_limit')}</label>
   </div>
   <p class="field-help">يحرس الخادم الحدّين في كل طرق البيع. الطلب الملغى أو المرتجع يعيد قطعه إلى العرض.</p>
  </details>
  <label class="offer-toggle"><input type="checkbox" role="switch" name="active" ${x.active?'checked':''}><span class="offer-toggle-track" aria-hidden="true"><i></i></span><span class="offer-toggle-text"><b>تفعيل عند الحفظ</b><small data-offer-active-help></small></span></label>
  <label class="offer-toggle"><input type="checkbox" role="switch" name="everywhere" ${x.everywhere?'checked':''} aria-describedby="of-everywhere-help"><span class="offer-toggle-track" aria-hidden="true"><i></i></span><span class="offer-toggle-text"><b>يظهر عند كل المسوّقات</b><small id="of-everywhere-help">يظهر العرض في «معرض الزبائن» لكل مسوّقة ولا تستطيع إخفاءه. دونه تُخفيه من معرضها إن شاءت، ويبقى سعره كما هو.</small></span></label>
  <label class="offer-toggle" data-kind-hide="basket"${basket?' hidden':''}><input type="checkbox" role="switch" name="customer_app" ${x.customer_app!==false?'checked':''} aria-describedby="of-customer-app-help"><span class="offer-toggle-track" aria-hidden="true"><i></i></span><span class="offer-toggle-text"><b>يظهر في تطبيق الزبون</b><small id="of-customer-app-help">دونه لا يظهر العرض للزبائن في تطبيق الزبون ولا في «معرض الزبائن»، ولا يُطبَّق على طلباتهم. يبقى لطلبات المسوّقات كما هو.</small></span></label>
  <p class="form-error" data-offer-error role="alert"></p>
 </fieldset>
 <aside class="offer-preview" data-offer-preview aria-label="أثر العرض"></aside></div>
 <footer class="sheet-footer offer-footer"><output class="offer-impact" data-offer-impact aria-live="polite"></output>${button(canSave?'رجوع':'إغلاق','close','','secondary')}${canSave?`<button type="submit" class="button primary">${icon('check')}<span data-offer-submit>${o?'حفظ التعديل':'حفظ كمسودة'}</span></button>`:''}</footer></form>`;
}
// The form's values as admin_save_offer and admin_offer_preview read them.
export function offerValues(form){
 const el=form.elements,v=n=>(el[n]?.value??'').trim(),num=n=>{const s=latinDigits(v(n)).replace(/,/g,'');return s===''?null:Number(s);};
 const scope=form.querySelector('[name=scope]:checked')?.value||'products',kind=form.querySelector('[name=kind]:checked')?.value||form.dataset.kind||'discount';
 const channel=form.querySelector('[name=channel]:checked')?.value||'both';
 const shared={title:v('title'),description:v('description'),kind,scope,channels:channel==='both'?['customer','personal']:[channel],
  product_ids:scope==='products'?[...form.querySelectorAll('[name=product_ids]:checked')].map(i=>i.value):[],
  category_id:scope==='category'?v('category_id')||null:null,collection_id:scope==='collection'?v('collection_id')||null:null,
  starts_at:fromInput(v('starts_at')),ends_at:fromInput(v('ends_at')),active:!!el.active?.checked,everywhere:!!el.everywhere?.checked,customer_app:el.customer_app?!!el.customer_app.checked:true,
  max_per_order:num('max_per_order'),total_limit:num('total_limit'),position:Number(form.dataset.position)||0};
 // Each kind sends its own terms only (the server keeps the kind an offer was created with).
 if(kind==='basket'){
  // Every gift ticked, in the order it was ticked (the saved ones first): the server keeps that order, the first leads.
  const order=(form.querySelector('#of-gift-list')?.dataset.order||'').split(',').filter(Boolean);
  const ticked=[...form.querySelectorAll('[name=gift_product_id]:checked')].map(i=>i.value);
  const gifts=[...order.filter(id=>ticked.includes(id)),...ticked.filter(id=>!order.includes(id))];
  // A tier without a gift has no gift count and no total limit (the limit counts gift pieces).
  const bk=form.querySelector('[name=bk_discount]:checked')?.value||'none',cut=bk==='percent'||bk==='amount'?bk:null;
  return {...shared,scope:'all',product_ids:[],category_id:null,collection_id:null,max_per_order:null,total_limit:gifts.length?shared.total_limit:null,
   min_total:num('min_total'),get_qty:gifts.length?num('get_qty'):null,gift_product_id:gifts[0]||null,gift_product_ids:gifts,
   discount_type:cut,discount_value:cut?num('bk_value'):null,free_delivery:!!el.free_delivery?.checked};
 }
 // The three kinds of customer orders alone (20261208120000).
 if(kind==='multibuy')return {...shared,channels:['customer'],buy_qty:num('mb_buy'),get_qty:num('mb_get'),discount_type:'percent',discount_value:num('mb_value')};
 if(kind==='combo'){const parts=[...form.querySelectorAll('[name=part]:checked')].map(i=>({product_id:i.value,qty:num('part_qty_'+i.value),price:Number(i.dataset.price)}));
  return {...shared,channels:['customer'],scope:'products',product_ids:parts.map(k=>k.product_id),category_id:null,collection_id:null,parts:parts.map(({product_id,qty})=>({product_id,qty})),
   regular_total:parts.every(k=>Number.isFinite(k.price)&&Number.isInteger(k.qty))?parts.reduce((t,k)=>t+k.price*k.qty,0):null,bundle_price:num('bundle_price')};}
 if(kind==='delivery')return {...shared,channels:['customer'],max_per_order:null,total_limit:null};
 if(kind==='discount'){
  // A discount's style is chosen once; a clearance's number of pieces is its total limit.
  const style=form.querySelector('[name=style]:checked')?.value||form.dataset.style||'regular';
  return {...shared,style,discount_type:form.querySelector('[name=discount_type]:checked')?.value==='amount'?'amount':'percent',discount_value:num('discount_value'),
   min_qty:style==='regular'?num('min_qty'):null,total_limit:style==='clearance'?num('clearance_qty'):shared.total_limit,
   province_ids:style==='clearance'?[...form.querySelectorAll('[name=province_ids]:checked')].map(i=>i.value):[]};
 }
 return {...shared,buy_qty:num('buy_qty'),get_qty:num('get_qty'),gift_product_id:kind==='gift'?form.querySelector('[name=gift_product_id]:checked')?.value||null:null};
}
// What the preview still waits for before it can ask the server (not a fault: nothing chosen yet).
export function offerPending(v){
 if(v.kind==='basket'){
  if(v.min_total==null)return 'يلزم كتابة حد قيمة السلة لمعرفة أثر الدرجة.';
  if(!v.gift_product_id&&!v.discount_type&&!v.free_delivery)return 'يلزم اختيار ما يأخذه الطلب: هدية أو خصم أو توصيل مجاني، لمعرفة أثر الدرجة.';
  if(v.gift_product_id&&v.get_qty==null)return 'يلزم كتابة عدد قطع الهدية لمعرفة أثرها.';
  if(v.discount_type&&v.discount_value==null)return v.discount_type==='percent'?'يلزم كتابة نسبة خصم السلة لمعرفة أثرها.':'يلزم كتابة مبلغ خصم السلة لمعرفة أثره.';
  return '';
 }
 if(v.kind==='combo'){
  if((v.parts||[]).length<2)return 'يلزم اختيار منتجين على الأقل لمعرفة أثر الباقة.';
  if(v.bundle_price==null)return 'يلزم كتابة سعر الباقة لمعرفة التوفير وهامش الشركة.';
  return '';
 }
 if(v.scope==='products'&&!v.product_ids.length)return 'يلزم اختيار منتج واحد على الأقل لمعرفة أثر العرض عليه.';
 if(v.scope==='category'&&!v.category_id)return 'يلزم اختيار الصنف لمعرفة أثر العرض على منتجاته.';
 if(v.scope==='collection'&&!v.collection_id)return 'يلزم اختيار المجموعة لمعرفة أثر العرض على منتجاتها.';
 if(v.kind==='bundle'||v.kind==='gift'){
  if(v.buy_qty==null)return 'يلزم كتابة كم قطعة تُشترى لمعرفة أثر العرض.';
  if(v.get_qty==null)return 'يلزم كتابة كم قطعة تُعطى مجانًا لمعرفة أثر العرض.';
  if(v.kind==='gift'&&!v.gift_product_id)return 'يلزم اختيار المنتج المجاني لمعرفة أثر العرض.';
  return '';
 }
 if(v.kind==='multibuy'){
  if(v.buy_qty==null||v.get_qty==null)return 'يلزم كتابة عدد القطع بالسعر الكامل والمخفضة لمعرفة أثر العرض.';
  if(v.discount_value==null)return 'يلزم كتابة خصم القطعة المخفضة لمعرفة سعرها.';
  return '';
 }
 if(v.kind==='delivery')return '';
 if(v.style==='clearance'&&v.total_limit==null)return 'يلزم كتابة عدد قطع التصفية لمعرفة أثر العرض.';
 if(v.discount_value==null)return v.discount_type==='percent'?'يلزم كتابة نسبة الخصم لمعرفة السعر الجديد لكل منتج.':'يلزم كتابة مبلغ الخصم لمعرفة السعر الجديد لكل منتج.';
 return '';
}
// The first field the server would refuse, with the server's own message (offer_parse); the server checks again on save.
export function offerProblem(v,{preview=false}={}){
 if(!preview&&(!v.title||v.title.length>80))return {field:'title',message:'العنوان مطلوب ولا يتجاوز 80 حرفًا'};
 if(v.description.length>500)return {field:'description',message:'الوصف لا يتجاوز 500 حرف'};
 const whole=(n,max)=>n==null||(Number.isInteger(n)&&n>=1&&n<=max),money=n=>n!=null&&Number.isFinite(n)&&n>0&&Math.abs(n*100-Math.round(n*100))<=1e-6;
 if(v.kind==='combo'){
  const parts=v.parts||[];
  if(parts.length<2)return {field:'parts',message:'الباقة من منتجين على الأقل: يلزم إضافة منتج آخر'};
  if(parts.length>12)return {field:'parts',message:'الباقة 12 منتجًا على الأكثر'};
  if(parts.some(k=>k.qty==null||!whole(k.qty,100)))return {field:'parts',message:'كمية كل منتج في الباقة من 1 إلى 100'};
  if(!money(v.bundle_price))return {field:'bundle_price',message:'سعر الباقة مبلغ موجب'};
  if(v.regular_total!=null&&v.bundle_price>=v.regular_total)return {field:'bundle_price',message:`سعر الباقة يجب أن يكون أقل من مجموع أسعار منتجاتها (${N(v.regular_total)})`};
 }
 if(v.kind==='basket'){
  const t=v.min_total;
  if(t==null||!Number.isFinite(t)||t<=0||t>1e9||Math.abs(t*100-Math.round(t*100))>1e-6)return {field:'min_total',message:'حد قيمة السلة مبلغ موجب'};
  // The gift is optional now (20261207140000); a tier gives a gift, an order discount, free delivery, or several.
  const gift=!!v.gift_product_id;
  if(gift&&(v.get_qty==null||!whole(v.get_qty,100)))return {field:'get_qty',message:'عدد قطع الهدية من 1 إلى 100'};
  if((v.gift_product_ids||[]).length>12)return {field:'gift_product_id',message:'الاختيار من هدية إلى 12 هدية لكل حد'};
  if(v.discount_type){
   const cut=v.discount_value;
   if(cut==null||!Number.isFinite(cut)||Math.abs(cut*100-Math.round(cut*100))>1e-6)return {field:'bk_value',message:'يلزم مراجعة قيمة خصم السلة'};
   if(v.discount_type==='percent'&&(cut<1||cut>90))return {field:'bk_value',message:'نسبة خصم السلة بين 1 و90'};
   if(v.discount_type==='amount'&&(cut<=0||cut>=t))return {field:'bk_value',message:'مبلغ خصم السلة أكبر من صفر وأقل من حد السلة'};
  }
  if(!gift&&!v.discount_type&&!v.free_delivery)return {field:'benefits',message:'حد السلة يعطي هدية أو خصمًا أو توصيلًا مجانيًا: يلزم اختيار واحد منها على الأقل'};
  if(!gift&&v.total_limit!=null)return {field:'total_limit',message:'الحد الكلي يعدّ قطع الهدية؛ حد السلة بلا هدية لا يأخذ حدًا كليًا'};
 }
 else if(v.scope==='products'&&!v.product_ids.length)return {field:'products',message:'يلزم اختيار منتج واحد على الأقل من المنتجات المتاحة'};
 if(v.scope==='category'&&!v.category_id)return {field:'category_id',message:'يلزم اختيار صنف العرض'};
 if(v.scope==='collection'&&!v.collection_id)return {field:'collection_id',message:'يلزم اختيار مجموعة العرض'};
 if(v.kind==='basket'){/* its terms are checked above */}
 else if(v.kind==='combo'||v.kind==='delivery'){/* their terms are checked above, or have none */}
 else if(v.kind==='multibuy'){
  if(v.buy_qty==null||!whole(v.buy_qty,100))return {field:'mb_buy',message:'عدد القطع بالسعر الكامل من 1 إلى 100'};
  if(v.get_qty==null||!whole(v.get_qty,100))return {field:'mb_get',message:'عدد القطع المخفضة من 1 إلى 100'};
  const cut=v.discount_value;
  if(cut==null||!Number.isFinite(cut)||cut<1||cut>90||Math.abs(cut*100-Math.round(cut*100))>1e-6)return {field:'mb_value',message:'خصم القطعة المخفضة بين 1 و90 بالمئة'};
 }
 else if(v.kind==='bundle'||v.kind==='gift'){
  if(v.buy_qty==null||!whole(v.buy_qty,100))return {field:'buy_qty',message:'عدد القطع المدفوعة من 1 إلى 100'};
  if(v.get_qty==null||!whole(v.get_qty,100))return {field:'get_qty',message:'عدد القطع المجانية من 1 إلى 100'};
  if(v.kind==='gift'&&!v.gift_product_id)return {field:'gift_product_id',message:'يلزم اختيار المنتج المجاني من المنتجات المتاحة'};
 }else{
  const cut=v.discount_value;
  if(cut==null||!Number.isFinite(cut)||cut<=0||Math.abs(cut*100-Math.round(cut*100))>1e-6)return {field:'discount_value',message:'يلزم مراجعة قيمة الخصم'};
  if(v.discount_type==='percent'&&(cut<1||cut>90))return {field:'discount_value',message:'النسبة بين 1 و90'};
  // A discount from a quantity (20261207140000): on chosen products, in the balance purchase alone for now.
  if(!whole(v.min_qty,10000))return {field:'min_qty',message:'الحد الأدنى للكمية من 1 إلى 10000 قطعة'};
  if(v.min_qty>1&&v.scope!=='products')return {field:'min_qty',message:'خصم الكمية على منتجات محددة: يلزم اختيار نطاق «منتجات محددة»'};
  if(v.min_qty>1&&!onlyPersonal(v))return {field:'channel',message:'خصم الكمية متاح الآن في الشراء من الرصيد فقط: يلزم اختيار قناة «الشراء من الرصيد» وحدها'};
  if(v.style==='daily'||v.style==='clearance'){
   if(v.scope!=='products'||v.product_ids.length!==1)return {field:'products',message:'عرض اليوم والتصفية على منتج واحد: يلزم اختيار منتج واحد'};
   if(v.style==='clearance'&&(v.total_limit==null||!whole(v.total_limit,1000000)))return {field:'clearance_qty',message:'يلزم تحديد عدد قطع التصفية: العدد المتاح بسعر التصفية'};
  }
 }
 const start=v.starts_at?Date.parse(v.starts_at):Date.now();
 if(v.ends_at&&Date.parse(v.ends_at)<=start)return {field:'ends_at',message:'تاريخ النهاية يجب أن يكون بعد البداية'};
 if(!whole(v.max_per_order,10000))return {field:'max_per_order',message:'الحد لكل طلب بين 1 و10000 قطعة'};
 if(!whole(v.total_limit,1000000))return {field:'total_limit',message:'الحد الكلي للعرض بين 1 و1000000 قطعة'};
 return null;
}
// The field a server message is about, or '' for the whole form.
export const offerField=m=>/عدد قطع التصفية/.test(m)?'clearance_qty':/المحافظات/.test(m)?'province_ids':/عرض اليوم والتصفية على منتج/.test(m)?'products':/سعر الباقة/.test(m)?'bundle_price':/الباقة|منتجات الباقة/.test(m)?'parts':/بالسعر الكامل/.test(m)?'mb_buy':/القطع المخفضة/.test(m)?'mb_get':/القطعة المخفضة/.test(m)?'mb_value':/طلبات الزبائن فقط/.test(m)?'channel':/قناة العرض|متاحان الآن في الشراء من الرصيد|متاح الآن في الشراء من الرصيد/.test(m)?'channel':/الحد الأدنى للكمية|خصم الكمية على منتجات/.test(m)?'min_qty':/خصم السلة/.test(m)?'bk_value':/حد السلة يعطي/.test(m)?'benefits':/نوع العرض/.test(m)?'kind':/حد قيمة السلة/.test(m)?'min_total':/القطع المدفوعة/.test(m)?'buy_qty':/عدد القطع المجانية|عدد قطع الهدية/.test(m)?'get_qty':/المنتج المجاني|منتج الهدية|هدية إلى 12 هدية/.test(m)?'gift_product_id':/العنوان/.test(m)?'title':/الوصف/.test(m)?'description':/اختر منتجاً|500 منتج/.test(m)?'products':/صنف العرض/.test(m)?'category_id'
 :/مجموعة العرض/.test(m)?'collection_id':/نطاق العرض|لا منتجات متاحة في نطاق/.test(m)?'scope':/النسبة|مبلغ الخصم|قيمة الخصم|نوع الخصم/.test(m)?'discount_value'
 :/تاريخ النهاية|انتهى موعد العرض/.test(m)?'ends_at':/الحد لكل طلب/.test(m)?'max_per_order':/الحد الكلي/.test(m)?'total_limit':'';
const FIELD_INPUT={clearance_qty:'[name=clearance_qty]',province_ids:'[name=province_ids]',bundle_price:'[name=bundle_price]',parts:'[data-offer-combo-search]',mb_buy:'[name=mb_buy]',mb_get:'[name=mb_get]',mb_value:'[name=mb_value]',channel:'[name=channel]:checked',min_qty:'[name=min_qty]',bk_value:'[name=bk_value]',benefits:'[name=bk_discount]:checked',title:'[name=title]',description:'[name=description]',products:'[data-offer-pick-search]',category_id:'[name=category_id]',collection_id:'[name=collection_id]',
 scope:'[name=scope]:checked',discount_value:'[name=discount_value]',kind:'[name=kind]:checked',buy_qty:'[name=buy_qty]',get_qty:'[name=get_qty]',min_total:'[name=min_total]',gift_product_id:'[data-offer-gift-search]',starts_at:'[name=starts_at]',ends_at:'[name=ends_at]',max_per_order:'[name=max_per_order]',total_limit:'[name=total_limit]'};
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
 let v=offerValues(form);const el=form.elements;
 // A benefit the balance purchase alone takes for now moves the channel there and holds the others; the channel chosen
 // before comes back once that benefit is gone (20261207140000). A read-only form only shows what is saved.
 // The kinds of customer orders alone hold the channel on «طلبات الزبائن» the same way.
 const editable=!form.querySelector('.offer-fields')?.disabled,lockTo=balanceOnly(v)?'personal':CUSTOMER_ONLY.includes(v.kind)?'customer':'',channelBox=form.querySelector('[data-offer-channel-help]');
 let moved=false;
 if(editable){
  const pick=val=>{const r=form.querySelector(`[name=channel][value="${val}"]`);if(r&&!r.checked){r.checked=true;return true;}return false;};
  const current=form.querySelector('[name=channel]:checked')?.value||'both';
  if(lockTo&&current!==lockTo){if(!form.dataset.channelBefore)form.dataset.channelBefore=current;moved=pick(lockTo);}
  else if(!lockTo&&form.dataset.channelBefore){moved=pick(form.dataset.channelBefore);delete form.dataset.channelBefore;}
  for(const r of form.querySelectorAll('[name=channel]'))r.disabled=!!lockTo&&r.value!==lockTo;
  if(moved)v=offerValues(form);
 }
 const channel=form.querySelector('[name=channel]:checked')?.value||'both';
 if(channelBox){const why=lockTo==='personal'?' خصم الكمية في الشراء من الرصيد فقط الآن، فصارت قناته.':lockTo==='customer'?' هذا النوع لطلبات الزبائن فقط.':'';
  const t=CHANNEL_HELP[channel]+why;if(channelBox.textContent!==t)channelBox.textContent=t;}
 for(const panel of form.querySelectorAll('[data-scope-panel]')){
  const on=panel.dataset.scopePanel===v.scope;
  if(panel.hidden===on){panel.hidden=!on;if(on&&changed?.name==='scope'){panel.classList.remove('swap');void panel.offsetWidth;panel.classList.add('swap');}}
 }
 // The kind's own section: a discount, or the free pieces (with the gift's product for a gift and a basket tier).
 const basket=v.kind==='basket',free=v.kind==='bundle'||v.kind==='gift',gives=free||basket;
 for(const panel of form.querySelectorAll('[data-kind-panel]')){
  const on=panel.dataset.kindPanel===v.kind||(panel.dataset.kindPanel==='free'&&gives);
  if(panel.hidden===on){panel.hidden=!on;if(on&&changed?.name==='kind'){panel.classList.remove('swap');void panel.offsetWidth;panel.classList.add('swap');}}
 }
 for(const el of form.querySelectorAll('[data-kind-only]'))el.hidden=!el.dataset.kindOnly.split(' ').includes(v.kind);
 for(const el of form.querySelectorAll('[data-kind-hide]'))el.hidden=el.dataset.kindHide.split(' ').includes(v.kind);
 // A discount's style: the 24-hour offer takes its day from the queue (no dates), a clearance its number of pieces.
 const style=v.kind==='discount'?v.style||'regular':'';
 for(const el of form.querySelectorAll('[data-style-only]')){const on=el.dataset.styleOnly.split(' ').includes(style);if(el.hidden===on){el.hidden=!on;if(on&&changed?.name==='style'){el.classList.remove('swap');void el.offsetWidth;el.classList.add('swap');}}}
 for(const el of form.querySelectorAll('[data-style-hide]'))el.hidden=el.dataset.styleHide.split(' ').includes(style);
 const styleHelp=form.querySelector('[data-style-help]');if(styleHelp&&style&&styleHelp.textContent!==STYLE_HELP[style])styleHelp.textContent=STYLE_HELP[style];
 // «قطعتان بسعرهما وقطعة بنصف السعر»: the half-price offer in words, and which quick formula it matches.
 const mbLine=form.querySelector('[data-mb-line]');
 if(mbLine&&v.kind==='multibuy'){const b=v.buy_qty,g=v.get_qty,ok=Number.isInteger(b)&&Number.isInteger(g)&&b>0&&g>0&&Number(v.discount_value)>0;
  const html=ok?`${icon('tag')}<span>كل <b>${E(span(b+g,'قطعة'))}</b> من المنتج: ${E(counted(b,'قطعة'))} بسعرها و<b>${E(counted(g,'قطعة'))} ${E(halfWords(v))}</b>. مثال: ${E(counted((b+g)*2,'قطعة'))} في الطلب، منها ${E(counted(g*2,'قطعة'))} ${E(halfWords(v))}.</span>`:'';
  if(mbLine.innerHTML!==html)mbLine.innerHTML=html;
  for(const q of form.querySelectorAll('[data-action="offer-mb-quick"]'))q.setAttribute('aria-pressed',String(q.dataset.value===`${b}:${g}`&&Number(v.discount_value)===50));}
 // A bundle's parts: the quantity of each ticked product, and the bundle price beside the sum of their prices.
 if(v.kind==='combo'){
  for(const row of form.querySelectorAll('.offer-combo-row')){const on=row.querySelector('[name=part]').checked,q=row.querySelector('.offer-combo-qty');if(q.hidden===on){q.hidden=!on;if(on){q.classList.remove('swap');void q.offsetWidth;q.classList.add('swap');}}}
  const sum=form.querySelector('[data-combo-sum]'),reg=v.regular_total,bp=v.bundle_price,n=(v.parts||[]).length;
  const html=n<2?`<span class="muted">يلزم اختيار منتجين على الأقل.</span>`:reg==null?'':bp==null||!(bp>0)?`<span>مجموع أسعارها <b>${E(M(reg))}</b> بسعر اللوحة. يلزم كتابة سعر الباقة.</span>`
   :bp>=reg?`<span class="bad">${icon('warning-circle')} سعر الباقة يجب أن يكون أقل من مجموع أسعار منتجاتها (${E(M(reg))}).</span>`
   :`<span>مجموع أسعارها <s>${E(M(reg))}</s> ${icon('arrow-left')} الباقة <b>${E(M(bp))}</b> · يوفّر الزبون <b class="offer-save">${E(M(reg-bp))}</b> <bdi dir="ltr">(${N(Math.round((reg-bp)/reg*100))}%)</bdi></span>`;
  if(sum&&sum.innerHTML!==html)sum.innerHTML=html;
 }
 const text=(sel,value)=>{const el=form.querySelector(sel);if(el&&el.textContent!==value)el.textContent=value;};
 text('[data-free-title]',basket?'حد السلة':'القطع المجانية');
 text('[data-basket-count]',BASKET_COUNT[channel]);
 text('#of-total-help',TOTAL_HELP[channel]);
 text('[data-get-label]',basket?'قطع الهدية':'تأخذ مجانًا (قطعة)');
 text('[data-get-unit]',basket?'قطعة':'مجانًا');
 text('#of-get-help',getHelp(v.kind));
 text('[data-gift-label]',basket?GIFTS_LABEL:'المنتج المجاني');
 // A new offer may switch between a gift (one product) and a basket tier (several): the same list changes its boxes.
 const giftList=form.querySelector('#of-gift-list');
 if(giftList&&giftList.getAttribute('role')!==(basket?'group':'radiogroup')){
  giftList.setAttribute('role',basket?'group':'radiogroup');
  let kept=false;
  for(const i of giftList.querySelectorAll('[name=gift_product_id]')){const on=i.checked&&!kept;if(on)kept=true;i.type=basket?'checkbox':'radio';i.checked=on;i.closest('.offer-gift-pick').querySelector('.offer-pick-mark').classList.toggle('round',!basket);}
 }
 text('[data-free-rules]',freeRules(v.kind));
 const giftSearch=form.querySelector('[data-offer-gift-search]');
 if(giftSearch){const label=basket?'البحث عن منتج الهدية':'البحث عن المنتج المجاني';giftSearch.placeholder=label+'…';giftSearch.setAttribute('aria-label',label);}
 const kindHelp=form.querySelector('[data-offer-kind-help]');
 if(kindHelp)kindHelp.textContent=v.kind==='multibuy'?`تكتب المسوّقة الكمية كلها فيُحسب جزء منها بسعر مخفض، مثل «اشترِ ${ltr('2')} والثالثة بنصف السعر».`:v.kind==='combo'?'عدة منتجات معًا بسعر أقل من أسعارها منفصلة، ويرى فريق المبيعات فرق السعر.':v.kind==='delivery'?'لا أجرة توصيل على طلب زبون يضم منتجًا من العرض.':basket?'كل طلب تبلغ بنوده المحسوبة حدًا يأخذ ما تعطيه الدرجة: هدية تختارها المسوّقة، أو خصمًا على الطلب، أو توصيلًا مجانيًا. يلزم إنشاء درجة لكل حد (500 ألف، مليون…).':v.kind==='bundle'?`تشتري المسوّقة عددًا من المنتج فتأخذ منه قطعًا مجانية، مثل ${ltr('1+1')} أو ${ltr('2+1')}.`:v.kind==='gift'?'تشتري المسوّقة عددًا من منتج في العرض فتأخذ قطعًا من منتج آخر مجانًا.':'يخفض سعر الإدارة لفترة محددة، ويُحسب منه سعر المسوّقة وحصص الفريق.';
 form.querySelector('[data-free-quick]').hidden=v.kind!=='bundle';
 for(const b of form.querySelectorAll('[data-action="offer-free-quick"]'))b.setAttribute('aria-pressed',String(b.dataset.value===`${v.buy_qty}:${v.get_qty}`));
 // The tick order the list remembers (a box ticked joins the end, one unticked leaves it); the chips follow it.
 if(giftList){const ids=basket?v.gift_product_ids:[];if(giftList.dataset.order!==ids.join(','))giftList.dataset.order=ids.join(',');}
 const giftTicked=[...form.querySelectorAll('[name=gift_product_id]:checked')];
 const gifts=basket?v.gift_product_ids.map(id=>giftTicked.find(i=>i.value===id)).filter(Boolean):giftTicked.slice(0,1),gift=gifts[0],chosen=form.querySelector('[data-gift-chosen]');
 const giftLabelOf=i=>i.closest('.offer-gift-pick').querySelector('b').textContent;
 // One chip per gift; on a basket tier each has its own remove button, and the one just ticked arrives with a pop.
 const freshGift=changed?.name==='gift_product_id'&&changed.checked?changed.value:'';
 const giftHtml=gifts.length?gifts.map(i=>`<span class="offer-chip${i.value===freshGift?' pop':''}">${icon('gift')}<span class="clip">${E(giftLabelOf(i))}</span>${basket?`<button type="button" class="offer-chip-x" data-action="offer-gift-remove" data-value="${E(i.value)}" aria-label="${E('إزالة '+giftLabelOf(i))}">${icon('x')}</button>`:''}</span>`).join('')
  :`<small class="muted">${basket?'لم تختر هدية بعد.':'لم تختر المنتج المجاني بعد.'}</small>`;
 const drawn=gifts.map(i=>i.value).join(',')+'|'+basket;
 if(chosen&&(chosen.dataset.drawn!==drawn||freshGift)){chosen.innerHTML=giftHtml;chosen.dataset.drawn=drawn;}
 // A tier's gift count and its total limit belong to its gifts: shown once one is ticked, the count starting at one.
 const noGift=basket&&!gifts.length;
 if(basket&&gifts.length&&freshGift&&!el.get_qty.value.trim()){el.get_qty.value='1';v.get_qty=1;}
 for(const sel of ['[data-get-field]','[data-get-plus]'])form.querySelector(sel).hidden=noGift;
 form.querySelector('.offer-more').hidden=noGift||v.kind==='delivery';
 // The tier's order discount: its value field, unit and help follow the choice.
 const bk=form.querySelector('[name=bk_discount]:checked')?.value||'none',bkField=form.querySelector('[data-bk-field]');
 if(bkField){if(bkField.hidden!==(bk==='none')){bkField.hidden=bk==='none';if(bk!=='none'&&changed?.name==='bk_discount'){bkField.classList.remove('swap');void bkField.offsetWidth;bkField.classList.add('swap');}}
  text('[data-bk-unit]',bk==='amount'?'ل.س':'%');text('[data-bk-help]',bk==='amount'?'مبلغ ثابت أقل من حد السلة.':'بين 1 و90 بالمئة من البنود المحسوبة في الحد.');}
 const line=form.querySelector('[data-offer-free-line]');
 if(line){const giftLabel=gift?giftLabelOf(gift):'';const ok=basket?Number(v.min_total)>0&&((gifts.length&&Number.isInteger(v.get_qty)&&v.get_qty>0)||(v.discount_type&&Number(v.discount_value)>0)||v.free_delivery):Number.isInteger(v.buy_qty)&&Number.isInteger(v.get_qty)&&v.buy_qty>0&&v.get_qty>0;
  const what=gifts.length>1?`من هدية تختارها المسوّقة من <b>${E(counted(gifts.length,'هدية','',{after:true}))}</b>`:`من «${E(giftLabel||'منتج الهدية')}»`;
  line.innerHTML=!ok?'':basket?`${icon('basket')}<span>كل طلب تبلغ بنوده المحسوبة <b>${E(M(v.min_total))}</b> ${E(TOTAL_PRICE[channel])} ${tierWords(v,gifts.length?what:'')}.</span>`:v.kind==='bundle'?`${icon('copy')}<span>كل <b>${E(span(v.buy_qty,'قطعة'))}</b> من منتج في العرض تجلب <b>${E(counted(v.get_qty,'قطعة','',{after:true}))}</b> منه مجانًا. مثال: ${E(counted(v.buy_qty*2,'قطعة'))} تجلب ${E(counted(v.get_qty*2,'قطعة','',{after:true}))}.</span>`
   :`${icon('gift')}<span>كل <b>${E(span(v.buy_qty,'قطعة'))}</b> من منتج في العرض تجلب <b>${E(counted(v.get_qty,'قطعة','',{after:true}))}</b> من «${E(giftLabel||'المنتج المجاني')}» مجانًا.</span>`;}
 const maxLabel=form.querySelector('[data-limit-label="max"]'),totalLabel=form.querySelector('[data-limit-label="total"]');
 if(maxLabel)maxLabel.textContent=v.kind==='combo'?'أقصى باقات في الطلب':v.kind==='multibuy'?'أقصى قطع مخفضة في الطلب':free?'أقصى قطع مجانية في الطلب':'الحد لكل طلب (قطعة)';
 if(totalLabel)totalLabel.textContent=v.kind==='combo'?'أقصى باقات للعرض كله':v.kind==='multibuy'?'أقصى قطع مخفضة للعرض كله':basket?'أقصى قطع هدية للدرجة كلها':free?'أقصى قطع مجانية للعرض كله':'الحد الكلي للعرض (قطعة)';
 if(changed?.name==='channel'||moved)form.querySelector('[data-offer-channel-help]')?.classList.toggle('moved',moved);
 const percent=(form.querySelector('[name=discount_type]:checked')?.value||'percent')==='percent',cut=v.kind==='discount'?v.discount_value:null;
 form.querySelector('[data-offer-unit]').textContent=percent?'%':'ل.س';
 form.querySelector('[data-offer-value-help]').textContent=percent?'بين 1 و90 بالمئة.':'أقل من سعر كل منتج في العرض.';
 const quick=form.querySelector('[data-offer-quick]');quick.hidden=!percent;
 for(const b of quick.querySelectorAll('button'))b.setAttribute('aria-pressed',String(percent&&Number(b.dataset.value)===cut));
 const counter=form.querySelector('[data-offer-count]');if(counter)counter.textContent=`${N(el.title.value.length)}/80`;
 // Chips mirror the ticked boxes; the one just ticked arrives with a short pop.
 const box=form.querySelector('[data-picked]'),ticked=[...form.querySelectorAll('[name=product_ids]:checked')];
 const fresh=changed?.name==='product_ids'&&changed.checked?changed.value:'';
 const html=ticked.map(i=>{const name=i.closest('.offer-pick').querySelector('b').textContent;return `<span class="offer-chip${i.value===fresh?' pop':''}" role="listitem" data-chip="${E(i.value)}"><span class="clip">${E(name)}</span><button type="button" class="offer-chip-x" data-action="offer-pick-remove" data-value="${E(i.value)}" aria-label="${E('إزالة '+name)}">${icon('x')}</button></span>`;}).join('');
 if(box.dataset.drawn!==ticked.map(i=>i.value).join(',')||fresh){box.innerHTML=html;box.dataset.drawn=ticked.map(i=>i.value).join(',');}
 box.hidden=!ticked.length;
 form.querySelector('[data-picked-count]').textContent=ticked.length?`${counted(ticked.length,'منتج')} في العرض. المؤرشفة لا تظهر هنا.`:'لم تختر منتجًا بعد. المؤرشفة لا تظهر هنا.';
 // The period in words, and which quick end it matches.
 const start=v.starts_at?Date.parse(v.starts_at):Date.now(),end=v.ends_at?Date.parse(v.ends_at):NaN,days=spanDays(Math.max(start,Date.now()),end)??spanDays(start,end);
 form.querySelector('[data-offer-duration]').innerHTML=Number.isFinite(end)?(end>start?`${icon('clock-counter-clockwise')}<span>من ${E(localStamp(start))} إلى ${E(localStamp(end))} <b>· ${E(lasting(end-start))}</b></span>`:`${icon('warning-circle')}<span>النهاية قبل البداية.</span>`)
  :`${icon('clock-counter-clockwise')}<span>من ${E(localStamp(start))} <b>· بلا نهاية</b></span>`;
 for(const b of form.querySelectorAll('[data-action="offer-span"]'))b.setAttribute('aria-pressed',String(b.dataset.value==='none'?!Number.isFinite(end):days!=null&&String(days)===b.dataset.value));
 form.querySelector('[data-offer-limits]').textContent=offerLimits({kind:v.kind,max_per_order:Number.isInteger(v.max_per_order)?v.max_per_order:null,total_limit:Number.isInteger(v.total_limit)?v.total_limit:null})||'بلا حدود';
 const where=whereText(channel);
 form.querySelector('[data-offer-active-help]').textContent=v.active?(v.kind==='multibuy'?'يبدأ في موعده، وتُحسب القطع المخفضة تلقائيًا في طلبات الزبائن.':v.kind==='combo'?'يبدأ في موعده، وتُطبَّق الباقة على كل مجموعة كاملة في طلبات الزبائن.':v.kind==='delivery'?'يبدأ في موعده، ويُعفى من التوصيل كل طلب زبون يضم منتجًا منه.':style==='daily'?'يدخل طابور عرض اليوم ويعمل يومًا كاملًا في دوره.':style==='clearance'?`يبدأ في موعده، ويظهر سعر التصفية مع عداد القطع ${where}.`:basket?(gifts.length&&!v.discount_type&&!v.free_delivery?`يبدأ في موعده، وتُقترح الهدية على كل طلب يبلغ الحد ${where}، وتُضاف حين تختارها المسوّقة.`:`يبدأ في موعده، وتسري مزايا الدرجة على كل طلب يبلغ الحد ${where}.`):free?`يبدأ في موعده، وتُضاف القطع المجانية تلقائيًا ${where}.`:Number(v.min_qty)>1?`يبدأ في موعده، ويسري الخصم من ${span(Number(v.min_qty),'قطعة')} ${where}.`:`يبدأ في موعده، ويظهر السعر المشطوب ${where}.`):'يُحفظ مسودة لا يراها أحد حتى تفعّله.';
 const submit=form.querySelector('[data-offer-submit]');
 if(submit&&form.dataset.new)submit.textContent=v.active?'حفظ وتفعيل':'حفظ كمسودة';
 return v;
}
// Narrows the product picker to names containing what is typed; ticked products stay ticked while hidden.
export function filterOfferPicker(form,q,listId='of-pick-list'){
 const list=form.querySelector('#'+listId);let shown=0;if(!list)return;
 for(const row of list.querySelectorAll(':scope > .offer-pick,:scope > .offer-gift-pick,:scope > .offer-combo-row')){const on=matches(q,row.dataset.pickName);row.hidden=!on;if(on)shown++;}
 const none=list.querySelector('.offer-pick-none');if(none)none.hidden=shown>0;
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
 if(v?.kind==='bundle'||v?.kind==='gift')return freePreviewView(p,v);
 if(v?.kind==='basket')return basketPreviewView(p,v);
 if(v?.kind==='multibuy')return multibuyPreviewView(p,v);
 if(v?.kind==='combo')return comboPreviewView(p,v);
 if(v?.kind==='delivery')return deliveryPreviewView(p,v);
 const r=p.result,rows=[...r.products].sort((a,b)=>(b.below_cost||b.invalid)-(a.below_cost||a.invalid)),n=rows.length;
 const margins=rows.filter(x=>x.margin!=null),low=margins.reduce((m,x)=>!m||Number(x.margin)<Number(m.margin)?x:m,null),below=rows.filter(x=>x.below_cost||x.invalid).length;
 const start=v?.starts_at?Date.parse(v.starts_at):Date.now(),ch=channelOf(v),qty=Number(v?.min_qty)>1?Number(v.min_qty):0;
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?`يبدأ فور الحفظ: يظهر السعر الجديد الآن ${whereText(ch)}${qty?` من ${span(qty,'قطعة')} في الطلب`:''}.`:STATUS_LINE[r.status]||'';
 const row=x=>{
  const reg=Number(x.regular_price),now=Number(x.price),pct=now>0&&x.margin!=null?Math.round(Number(x.margin)/now*100):null;
  const margin=x.invalid?`<small class="opr-margin bad">${icon('warning-circle')} السعر ينزل إلى الصفر أو أقل</small>`:x.margin==null?'<small class="opr-margin">لا تكلفة مسجلة لحساب الهامش</small>'
   :x.below_cost?`<small class="opr-margin bad">${icon('warning-circle')} تحت التكلفة بـ ${M(Number(x.cost)-now)}</small>`:`<small class="opr-margin">هامش الشركة ${M(x.margin)}${pct!=null?` <bdi dir="ltr">(${N(pct)}%)</bdi>`:''}</small>`;
  // A free-piece offer or a basket tier reaching the product has no price of its own here (the server sends none).
  const others=(x.other_offers||[]).map(y=>y.price==null||(y.kind&&y.kind!=='discount')?`<small class="opr-other">${icon('info')}<span>يصل إليه أيضًا «${E(y.title)}» (${E(OFFER_STATUS[y.status]?.[0]||y.status)}) · ليس خصمًا: قطع مجانية أو هدية تُطبَّق بقاعدتها، والمنتج الذي عليه خصم لا يُحسب في حد هدية السلة</span></small>`
   :`<small class="opr-other">${icon('info')}<span>يصل إليه أيضًا «${E(y.title)}» (${E(OFFER_STATUS[y.status]?.[0]||y.status)} · ${M(y.price)}) · يطبّق السعر الأقل${Number(y.price)<now?'، فيبقى سعر ذلك العرض':''}</span></small>`).join('');
  return `<li class="opr${x.below_cost||x.invalid?' below':''}"><div class="opr-head"><b class="opr-name">${E(x.name)}</b><span class="opr-price"><s>${M(reg)}</s>${icon('arrow-left')}<b>${M(now)}</b></span></div>${margin}${others}</li>`;
 };
 const html=`<header class="offer-preview-head"><h3>${icon('ticket')} أثر العرض</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  ${qty?`<p class="offer-basket-perk">${icon('stack')}<span>خصم كمية: يسري السعر الجديد على المنتج حين تبلغ كميته في الطلب ${E(counted(qty,'قطعة','',{after:true}))} فأكثر، وتحتها يبقى سعره العادي.</span></p>`:''}
  ${n?`<dl class="offer-preview-sum"><div><dt>المنتجات</dt><dd>${N(n)}</dd></div><div><dt>أقل هامش</dt><dd>${low?M(low.margin):'—'}</dd></div><div class="${below?'bad':''}"><dt>تحت التكلفة</dt><dd>${N(below)}</dd></div></dl>
  <ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${rows.slice(0,PREVIEW_LIMIT).map(row).join('')}</ul>${n>PREVIEW_LIMIT?`<p class="muted">و${counted(n-PREVIEW_LIMIT,'منتج')} غيرها في النطاق نفسه.</p>`:''}`
   :`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا منتج متاح للبيع في هذا النطاق الآن.</b></p>`}
  <p class="offer-preview-note">${icon('shield-check')} الخصم تتحمّله الإدارة. سعر المسوّقة وسقف ربحها وحصص المشرفة والمديرات تُحسب من السعر الجديد، ولا نقاط ولا أهداف على منتجات العرض.</p>`;
 const impact=n?`<span><b>${counted(n,'منتج')}</b>${low?` · أقل هامش ${M(low.margin)}`:''}</span>${below?`<span class="bad">${icon('warning-circle')} ${counted(below,'منتج')} تحت التكلفة</span>`:''}`:'<span class="bad">لا منتج متاح في النطاق</span>';
 return {html,impact};
}

// A free-piece offer's preview (admin_offer_preview for bundle and gift): for each product one set, its paid pieces at the
// console price, the free pieces it brings, what the set costs the company and the margin left (red under cost), and the
// other live offers on it with how they meet: free offers never stack, a 1+1 replaces a discount once its condition is met.
function freePreviewView(p,v){
 const r=p.result,rows=[...r.products].sort((a,b)=>(b.below_cost-a.below_cost)),n=rows.length;
 const low=rows.reduce((m,x)=>!m||Number(x.margin)<Number(m.margin)?x:m,null),below=rows.filter(x=>x.below_cost).length;
 const start=v?.starts_at?Date.parse(v.starts_at):Date.now();
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?`يبدأ فور الحفظ: تُضاف القطع المجانية الآن ${whereText(channelOf(v))}.`:STATUS_LINE[r.status]||'';
 const row=x=>{
  const buy=Number(x.buy_qty),get=Number(x.get_qty),price=Number(x.price),gift=x.gift||{},same=!gift.id||gift.id===x.product_id;
  const pct=Number(x.set_price)>0?Math.round(Number(x.margin)/Number(x.set_price)*100):null;
  const margin=x.below_cost?`<small class="opr-margin bad">${icon('warning-circle')} المجموعة تحت التكلفة بـ ${M(Number(x.set_cost)-Number(x.set_price))}</small>`
   :`<small class="opr-margin">هامش الشركة على المجموعة ${M(x.margin)}${pct!=null?` <bdi dir="ltr">(${N(pct)}%)</bdi>`:''}</small>`;
  const others=(x.other_offers||[]).map(y=>{const freeOther=y.kind==='bundle'||y.kind==='gift';
   return `<small class="opr-other">${icon('info')}<span>يصل إليه أيضًا «${E(y.title)}» (${E(OFFER_STATUS[y.status]?.[0]||y.status)}) · ${y.kind==='basket'?'هدية السلة لا تحسب في حدها منتجًا عليه عرض':freeOther?'العروض المجانية لا تُجمع: يُطبَّق الأول في الترتيب':v.kind==='bundle'?`إذا بلغت الكمية ${E(counted(buy,'قطعة','',{after:true}))} حلّ هذا العرض محل الخصم، وتحتها يبقى الخصم`:'المنتج الذي يجلب الهدية يحتفظ بخصمه'}</span></small>`;}).join('');
  return `<li class="opr${x.below_cost?' below':''}"><div class="opr-head"><b class="opr-name">${E(x.name)}</b><span class="opr-price opr-set"><bdi dir="ltr">${N(buy)} × ${M(price)}</bdi>${icon('arrow-left')}<b>${M(x.set_price)}</b></span></div>
   <small class="opr-free">${icon(same?'copy':'gift')}<span>+ ${E(counted(get,'قطعة'))} مجانًا ${same?'من المنتج نفسه':`من «${E(gift.name||'المنتج المجاني')}»`}${gift.cost==null?' · لا تكلفة مسجلة لها':''}</span></small>
   <small class="opr-cost">كلفة المجموعة ${M(x.set_cost)}</small>${margin}${others}</li>`;
 };
 const html=`<header class="offer-preview-head"><h3>${icon(v.kind==='gift'?'gift':'copy')} أثر العرض</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  ${n?`<dl class="offer-preview-sum"><div><dt>المنتجات</dt><dd>${N(n)}</dd></div><div><dt>أقل هامش للمجموعة</dt><dd>${low?M(low.margin):'—'}</dd></div><div class="${below?'bad':''}"><dt>تحت التكلفة</dt><dd>${N(below)}</dd></div></dl>
  <ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${rows.slice(0,PREVIEW_LIMIT).map(row).join('')}</ul>${n>PREVIEW_LIMIT?`<p class="muted">و${counted(n-PREVIEW_LIMIT,'منتج')} غيرها في النطاق نفسه.</p>`:''}`
   :`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا منتج متاح للبيع في هذا النطاق الآن.</b></p>`}
  <p class="offer-preview-note">${icon('shield-check')} المجموعة: القطع المدفوعة بيع عادي بسعر اللوحة، تُضاف إليه أرباح المسوّقة والمشرفة وتُحسب عليه حصص المديرات والنقاط والأهداف، والقطع المجانية بلا ربح ولا حصص ولا نقاط.</p>`;
 const impact=n?`<span><b>${counted(n,'منتج')}</b>${low?` · أقل هامش ${M(low.margin)}`:''}</span>${below?`<span class="bad">${icon('warning-circle')} ${counted(below,'منتج')} تحت التكلفة</span>`:''}`:'<span class="bad">لا منتج متاح في النطاق</span>';
 return {html,impact};
}

// The half-price offer's preview (admin_offer_preview for multibuy): each product with its reduced piece at the console
// price, and the company's margin on one whole group (red under cost).
function multibuyPreviewView(p,v){
 const r=p.result,rows=[...r.products].sort((a,b)=>(b.below_cost-a.below_cost)),n=rows.length,b=Number(v.buy_qty),g=Number(v.get_qty);
 const low=rows.filter(x=>x.group_margin!=null).reduce((m,x)=>!m||Number(x.group_margin)<Number(m.group_margin)?x:m,null),below=rows.filter(x=>x.below_cost).length;
 const start=v?.starts_at?Date.parse(v.starts_at):Date.now();
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?'يبدأ فور الحفظ: تُحسب القطع المخفضة الآن في طلبات الزبائن.':STATUS_LINE[r.status]||'';
 const row=x=>{const margin=x.group_margin==null?'<small class="opr-margin">لا تكلفة مسجلة لحساب الهامش</small>'
   :Number(x.group_margin)<0?`<small class="opr-margin bad">${icon('warning-circle')} المجموعة تحت التكلفة بـ ${M(-Number(x.group_margin))}</small>`:`<small class="opr-margin">هامش الشركة على ${E(counted(b+g,'قطعة','',{after:true}))} ${M(x.group_margin)}</small>`;
  const others=(x.other_offers||[]).map(y=>`<small class="opr-other">${icon('info')}<span>يصل إليه أيضًا «${E(y.title)}» (${E(OFFER_STATUS[y.status]?.[0]||y.status)}) · يُطبَّق الذي يخفض أكثر</span></small>`).join('');
  return `<li class="opr${x.below_cost?' below':''}"><div class="opr-head"><b class="opr-name">${E(x.name)}</b><span class="opr-price"><s>${M(x.regular_price)}</s>${icon('arrow-left')}<b>${M(x.price)}</b></span></div>
   <small class="opr-free">${icon('tag')}<span>${E(counted(b,'قطعة'))} بـ ${E(M(x.regular_price))} + ${E(counted(g,'قطعة'))} بـ ${E(M(x.price))}</span></small>${margin}${x.below_cost?`<small class="opr-margin bad">${icon('warning-circle')} القطعة المخفضة تحت تكلفتها</small>`:''}${others}</li>`;};
 const html=`<header class="offer-preview-head"><h3>${icon('tag')} أثر العرض</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  ${n?`<dl class="offer-preview-sum"><div><dt>المنتجات</dt><dd>${N(n)}</dd></div><div><dt>أقل هامش للمجموعة</dt><dd>${low?M(low.group_margin):'—'}</dd></div><div class="${below?'bad':''}"><dt>تحت التكلفة</dt><dd>${N(below)}</dd></div></dl>
  <ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${rows.slice(0,PREVIEW_LIMIT).map(row).join('')}</ul>${n>PREVIEW_LIMIT?`<p class="muted">و${counted(n-PREVIEW_LIMIT,'منتج')} غيرها في النطاق نفسه.</p>`:''}`
   :`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا منتج متاح للبيع في هذا النطاق الآن.</b></p>`}
  <p class="offer-preview-note">${icon('shield-check')} الأسعار بسعر اللوحة. تُضاف على القطعة المخفضة نسبة المشرفة وربح المسوّقة ضمن السقف، وتتحمّل الإدارة الفرق، ولا نقاط عليها.</p>`;
 const impact=n?`<span><b>${counted(n,'منتج')}</b>${low?` · أقل هامش ${M(low.group_margin)}`:''}</span>${below?`<span class="bad">${icon('warning-circle')} ${counted(below,'منتج')} تحت التكلفة</span>`:''}`:'<span class="bad">لا منتج متاح في النطاق</span>';
 return {html,impact};
}
// A bundle's preview (admin_offer_preview for combo): each part at its share of the bundle price, the saving, and the
// company's margin over what the bundle costs.
function comboPreviewView(p,v){
 const r=p.result,b=r.combo||{},parts=b.parts||[],start=v?.starts_at?Date.parse(v.starts_at):Date.now();
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?'يبدأ فور الحفظ: تُطبَّق الباقة الآن على كل مجموعة كاملة في طلبات الزبائن.':STATUS_LINE[r.status]||'';
 const row=x=>`<li class="opr"><div class="opr-head"><b class="opr-name">${E(x.name)} <bdi dir="ltr">×${N(x.qty)}</bdi></b><span class="opr-price"><s>${M(x.regular_price)}</s>${icon('arrow-left')}<b>${M(x.price)}</b></span></div>${x.cost==null?'<small class="opr-margin">لا تكلفة مسجلة له</small>':''}</li>`;
 const margin=b.margin==null?'<small class="opr-margin">لا تكلفة مسجلة لكل منتجاتها</small>':b.below_cost?`<small class="opr-margin bad">${icon('warning-circle')} الباقة تحت التكلفة بـ ${M(Number(b.cost_total)-Number(b.bundle_price))}</small>`:`<small class="opr-margin">هامش الشركة على الباقة ${M(b.margin)}</small>`;
 const html=`<header class="offer-preview-head"><h3>${icon('package')} أثر الباقة</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  <dl class="offer-preview-sum"><div><dt>مجموع أسعارها</dt><dd>${M(b.regular_total)}</dd></div><div><dt>سعر الباقة</dt><dd>${M(b.bundle_price)}</dd></div><div class="good"><dt>التوفير</dt><dd>${M(b.saving)} <bdi dir="ltr">(${N(Math.round(Number(b.saving_rate)||0))}%)</bdi></dd></div></dl>
  <ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${parts.map(row).join('')}</ul>${margin}
  <p class="offer-preview-note">${icon('shield-check')} بسعر اللوحة لباقة واحدة. يرى فريق المبيعات سعرها بعد نسبة المشرفة مع فرق السعر، ويُضاف ربح المسوّقة ضمن السقف، بلا نقاط.</p>`;
 const impact=`<span>توفير <b>${M(b.saving)}</b> على كل باقة</span>${b.below_cost?`<span class="bad">${icon('warning-circle')} تحت التكلفة</span>`:''}`;
 return {html,impact};
}
// A product's free delivery (admin_offer_preview for delivery): the products that waive the delivery fee.
function deliveryPreviewView(p,v){
 const r=p.result,rows=r.products||[],n=rows.length,start=v?.starts_at?Date.parse(v.starts_at):Date.now();
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?'يبدأ فور الحفظ: يُعفى من التوصيل كل طلب زبون يضم منتجًا منها.':STATUS_LINE[r.status]||'';
 const html=`<header class="offer-preview-head"><h3>${icon('truck')} أثر العرض</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  ${n?`<ul class="offer-preview-list${p.loading?' is-loading':''}" data-tick="${p.tick||0}">${rows.slice(0,PREVIEW_LIMIT).map(x=>`<li class="opr"><div class="opr-head"><b class="opr-name">${E(x.name)}</b><span class="opr-price">${M(x.regular_price)}</span></div></li>`).join('')}</ul>${n>PREVIEW_LIMIT?`<p class="muted">و${counted(n-PREVIEW_LIMIT,'منتج')} غيرها في النطاق نفسه.</p>`:''}`
   :`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا منتج متاح للبيع في هذا النطاق الآن.</b></p>`}
  <p class="offer-preview-note">${icon('shield-check')} الشركة تتحمّل أجرة التوصيل، وأجرة الكابتن وربح المسوّقة وحصص الفريق كما هي.</p>`;
 return {html,impact:n?`<span><b>${counted(n,'منتج')}</b> بتوصيل مجاني</span>`:'<span class="bad">لا منتج متاح في النطاق</span>'};
}

// A basket tier's preview (admin_offer_preview for basket): what its gift is worth and costs, each as a share of the
// threshold, and the ladder of live and scheduled tiers with this one in its place (the highest reached applies).
function basketPreviewView(p,v){
 const r=p.result,b=r.basket||{},gift=b.gift||null,start=v?.starts_at?Date.parse(v.starts_at):Date.now(),ch=channelOf(b);
 const cut=!!b.discount_type&&Number(b.discount_value)>0,free=!!b.free_delivery,hasGift=!!gift;
 const rate=x=>x==null?'':` <bdi dir="ltr">(${N(Number(x))}%)</bdi>`;
 const perksLine=[hasGift?'تُقترح الهدية':'',cut?'يسري الخصم':'',free?'يصير التوصيل مجانيًا':''].filter(Boolean).join(' و');
 const line=r.status==='scheduled'?`مجدول: يبدأ ${localStamp(start)}.`:r.status==='active'?`يبدأ فور الحفظ: ${perksLine} لكل طلب يبلغ الحد ${whereText(ch)}.`:STATUS_LINE[r.status]||'';
 const costKnown=hasGift&&gift.cost!=null&&b.gift_cost!=null;
 const gifts=Array.isArray(b.gifts)?b.gifts:[],several=gifts.length>1;
 const cutAtMin=Number(b.discount_at_min)||0,cutRate=cut&&Number(b.min_total)>0?Math.round(cutAtMin*10000/Number(b.min_total))/100:null;
 const cutWords=cut?(b.discount_type==='percent'?`<bdi dir="ltr">${N(b.discount_value)}%</bdi>`:M(b.discount_value)):'';
 const self={id:'self',title:v.title||'هذه الدرجة',status:r.status,min_total:b.min_total,get_qty:b.get_qty,gift_name:several?gifts[0].name:gift?.name,gift_count:hasGift?gifts.length||1:0,
  discount_type:b.discount_type,discount_value:b.discount_value,free_delivery:free,channels:b.channels,self:true};
 const ladder=[...(b.tiers||[]),self].sort((a,c)=>Number(a.min_total)-Number(c.min_total)||(a.self?1:0)-(c.self?1:0));
 const same=(b.tiers||[]).filter(t=>Number(t.min_total)===Number(b.min_total));
 // Each step says what it gives: its gift, its order discount, its free delivery.
 const tierPerks=t=>[Number(t.gift_count)>0&&Number(t.get_qty)>0?[`gift`,`${counted(Number(t.get_qty),'قطعة')} ${Number(t.gift_count)>1?`من هدية تُختار من ${counted(Number(t.gift_count),'هدية','',{after:true})}`:`من «${t.gift_name||'منتج الهدية'}»`}`]:null,
  t.discount_type&&Number(t.discount_value)>0?['percent',t.discount_type==='percent'?`خصم ${ltr(N(t.discount_value)+'%')}`:`خصم ${M(t.discount_value)}`]:null,
  t.free_delivery?['truck','توصيل مجاني']:null].filter(Boolean);
 const step=t=>`<li class="obt${t.self?' self':''}"><span class="obt-total">${M(t.min_total)}</span>${tierPerks(t).map(([i,w])=>`<span class="obt-gift obt-${i}">${icon(i)}<span>${E(w)}</span></span>`).join('')}<span class="obt-meta">${t.self?'<b>هذه الدرجة</b>':`«${E(t.title)}»`} · ${E(OFFER_STATUS[t.status]?.[0]||t.status)}${channelLine(t)?` · ${E(channelLine(t))}`:''}</span></li>`;
 const sums=[`<div><dt>حد السلة</dt><dd>${M(b.min_total)}</dd></div>`,
  hasGift?`<div><dt>${several?'أعلى قيمة هدية':'قيمة الهدية'}</dt><dd>${M(b.gift_value)}${rate(b.value_rate)}</dd></div><div class="${costKnown?'':'bad'}"><dt>${several?'أعلى كلفة هدية':'كلفة الهدية'}</dt><dd>${costKnown?`${M(b.gift_cost)}${rate(b.cost_rate)}`:'—'}</dd></div>`:'',
  cut?`<div><dt>الخصم عند الحد</dt><dd>${M(cutAtMin)}${rate(cutRate)}</dd></div>`:'',
  free?`<div><dt>التوصيل</dt><dd>مجاني</dd></div>`:''].join('');
 const giftHtml=!hasGift?'':several?`<section class="offer-basket-gifts" aria-label="هدايا الدرجة"><h4>${icon('gift')} ${E(counted(gifts.length,'هدية'))} تختار المسوّقة واحدة <small>${E(counted(Number(b.get_qty)||0,'قطعة'))} لكل طلب</small></h4>
   <ul class="offer-basket-gift-list">${gifts.map(g=>`<li><b class="clip">${E(g.name)}</b><span>${M(g.value)}${g.cost!=null?` · كلفة ${M(g.cost)}`:' · <em class="bad">بلا تكلفة مسجلة</em>'}</span></li>`).join('')}</ul>
   <p class="opr-other">${icon('info')}<span>يُحسب الأثر على أغلى هدية، «${E(gift.name||'')}»، لأنها أسوأ حالة على الشركة.</span></p></section>`
  :`<p class="offer-basket-gift">${icon('gift')}<span>${E(counted(Number(b.get_qty)||0,'قطعة'))} من «${E(gift.name||'منتج الهدية')}» بسعر اللوحة ${M(gift.price)}${costKnown?` وكلفة ${M(gift.cost)} للقطعة`:' · لا تكلفة مسجلة لها'}.</span></p>`;
 const perkHtml=(cut?`<p class="offer-basket-perk">${icon('percent')}<span>خصم ${cutWords} على الطلب: ${M(cutAtMin)} عند الحد${b.discount_type==='percent'?'، ويكبر مع السلة':''}. يُقسم على البنود المحسوبة، ويعود المرتجع بقيمة القطع بعد حصتها منه.</span></p>`:'')
  +(free?`<p class="offer-basket-perk">${icon('truck')}<span>توصيل مجاني: لا يدفع المشتري رسم التوصيل، وتتحمله الشركة؛ أجرة الكابتن كما هي.</span></p>`:'');
 const html=`<header class="offer-preview-head"><h3>${icon('basket')} أثر الدرجة</h3>${pill(OFFER_STATUS,r.status)}</header>
  <p class="offer-preview-status">${E(line)}</p>
  <dl class="offer-preview-sum">${sums}</dl>
  ${giftHtml}${perkHtml}
  ${hasGift&&!costKnown?`<p class="offer-preview-problem">${icon('warning-circle')}<b>لا تكلفة مسجلة لمنتج الهدية؛ يلزم تسجيلها في بطاقته ليظهر ما تتحمّله الشركة.</b></p>`:''}
  <section class="offer-basket-ladder" aria-label="درجات السلة"><h4>${icon('stack')} درجات السلة ${ladder.length>1?`<small>${counted(ladder.length,'درجة')} ${E(whereText(ch))} · للطلب درجة واحدة مما يبلغه</small>`:'<small>لا درجة أخرى فعّالة أو مجدولة في قناته</small>'}</h4>
   <ol class="offer-basket-steps">${ladder.map(step).join('')}</ol>
   ${same.length?`<p class="opr-other">${icon('info')}<span>حدّها مساوٍ لـ«${E(same[0].title)}»: إذا تساوى حدّان يُطبَّق الأول في ترتيب العروض.</span></p>`:''}</section>
  <p class="offer-preview-note">${icon('shield-check')} الحد ${E(TOTAL_PRICE[ch])} على البنود التي ليس عليها عرض آخر.${hasGift?' الهدية بلا ربح ولا حصص ولا نقاط، وللطلب هدية واحدة تختارها المسوّقة.':''}${cut||free?' الخصم والتوصيل المجاني تتحملهما الشركة، ولا يتغير ربح المسوّقة ولا حصص الفريق ولا أجرة الكابتن.':''}</p>`;
 const impact=[hasGift?`<span>هدية ${M(b.gift_value)}${rate(b.value_rate)} من حد ${M(b.min_total)}</span>${costKnown?`<span>كلفتها ${M(b.gift_cost)}${rate(b.cost_rate)}</span>`:'<span class="bad">لا تكلفة مسجلة للهدية</span>'}`:'',
  cut?`<span>خصم ${M(cutAtMin)}${rate(cutRate)} عند حد ${M(b.min_total)}</span>`:'',free?'<span>توصيل مجاني</span>':''].join('');
 return {html,impact};
}

// ---- Product studio ----
const field=(name,label,value='',type='text',attrs='',help='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${E(value??'')}" ${attrs}>${help?`<small class="field-help">${E(help)}</small>`:''}</label>`;
const area=(name,label,value='',rows=3,attrs='',help='')=>`<label class="field wide"><span>${label}</span><textarea name="${name}" rows="${rows}" ${attrs}>${E(value??'')}</textarea>${help?`<small class="field-help">${E(help)}</small>`:''}</label>`;
const check=(name,label,on,help='')=>`<label class="check-field"><input type="checkbox" name="${name}" ${on?'checked':''}><span>${label}${help?`<small>${E(help)}</small>`:''}</span></label>`;
export function studioMediaRow(m={}){
 const preview=m.kind==='video'?`<span class="media-thumb">${icon('video')}</span>`:(m.thumb_url||m.url||m.frames?.[0])?`<img class="media-thumb" src="${E(m.thumb_url||m.url||m.frames?.[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="media-thumb">${icon('image')}</span>`;
 const meta=[m.width&&m.height?`${m.width}×${m.height}`:'',m.bytes?Math.round(m.bytes/1024)+' ك.ب':'',m.mime||''].filter(Boolean).join(' · ');
 return `<fieldset class="media-editor-row studio-media" data-gallery="${E(JSON.stringify(m.gallery_cover||null))}" data-thumb="${E(m.thumb_url||'')}" data-width="${E(m.width||'')}" data-height="${E(m.height||'')}" data-bytes="${E(m.bytes||'')}" data-mime="${E(m.mime||'')}"><legend>وسيط</legend>
  <div class="media-preview">${preview}<small>${E(meta)}${m.shared?` · مستخدم في ${counted(m.shared,'منتج','آخر',{after:true})}`:''}</small></div>
  <label class="field compact"><span>النوع</span><select name="media_kind">${KINDS.map(([k,l])=>`<option value="${k}" ${m.kind===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field compact"><span>الدور</span><select name="media_role">${ROLES.map(([k,l])=>`<option value="${k}" ${(m.role||'')===k?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field wide"><span>رابط الملف، أو روابط إطارات 360° (8 إلى 120) كل رابط بسطر</span><textarea name="media_source" dir="ltr" rows="2" placeholder="https://…">${E(m.kind==='spin360'?(m.frames||[]).join('\n'):m.url||'')}</textarea></label>
  <div class="field"><span>ملف من الجهاز</span>${dropZone({name:'media_file',label:'ملف الوسيط من الجهاز',accept:'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm',title:'سحب صورة أو فيديو',hint:'JPG أو PNG أو WebP أو AVIF أو MP4 أو WebM حتى 50 ميغابايت',compact:true})}</div>
  <label class="field"><span>نص بديل للصورة</span><input name="media_alt" value="${E(m.alt||'')}" maxlength="200"></label>
  <div class="media-row-actions">${button('تقديم','media-up','','icon-button','arrow-up-right')}${button('تأخير','media-down','','icon-button','arrow-left')}${button('إزالة الوسيط','media-remove','','text','x')}</div></fieldset>`;
}
// The pricing tab says when an offer reaches the product now: the price after it, until when, and that the offer is
// counted from the price typed here.
function studioOfferNote(p){
 const o=p?.offer;if(!o)return '';
 return `<div class="wide studio-offer" data-studio-offer>${offerTag(o)}<div><b>يسري عليه الآن عرض «${E(o.title)}»</b><p>سعر الإدارة بعد الخصم ${M(o.admin_price)} بدل ${M(o.regular_admin_price)}${o.ends_at?'، حتى '+E(stamp(o.ends_at)):'، بلا نهاية'}. السعر هنا هو السعر قبل الخصم، ويُحسب العرض منه في كل طرق البيع.</p></div></div>`;
}
export const STUDIO_TABS=[['basics','الأساسيات'],['content','المحتوى'],['media','الوسائط'],['options','الخيارات والعلب'],['pricing','التسعير والحدود'],['publish','العرض والنشر'],['relations','العلاقات'],['invest','الاستثمار'],['history','السجل']];
export function productStudio(kind,id,d,c){
 const p=(c?.products||[]).find(x=>x.id===id)||d.products.find(x=>x.id===id)||{};
 const media=p.media||d.media.filter(m=>m.product_id===id);
 // An option takes the family's terms from its first product (the server copies them back on every save), so they read
 // here without editing; the first product edits them for the whole family, under the family's title.
 const famRoot=p.family_id?(c?.products||[]).find(x=>x.id===p.family_id)||{id:p.family_id,family_name:p.family_name}:null,member=!!famRoot,root=!member&&p.option_value!=null;
 const fam=member||root?familyOf(c?.products||[],p.family_id||p.id):[];
 const lock=member?' readonly aria-readonly="true" data-family-term':'';
 const lockNote=what=>member?`<p class="wide fam-lock-note">${icon('link-simple')}<span>${E(what)} من المنتج الرئيسي «${E(famRoot.family_name||p.family_name||'')}»، وتُعدَّل هناك لكل الخيارات.</span>${button('فتح المنتج الرئيسي','fam-open',famRoot.id,'text','arrow-square-out')}</p>`:'';
 const inert=html=>member?`<div class="wide fam-inert" inert>${html}</div>`:html;
 const amount='required min="0" step="0.01" max="9999999999.99"',points='required min="0" step="1" max="2147483647"';
 const others=(c?.products||d.products).filter(x=>x.id!==id&&!x.archived_at);
 const multi=(name,label,ids)=>`<label class="field wide"><span>${label}</span><select name="${name}" multiple size="6">${others.map(x=>`<option value="${E(x.id)}" ${(ids||[]).includes(x.id)?'selected':''}>${E(x.name)}</option>`).join('')}</select><small class="field-help">الاختيار مع Ctrl أو ⌘ لاختيار أكثر من منتج. تظهر للمسوّقة فقط إن كانت منشورة.</small></label>`;
 const panels={
  basics:(member?`<div class="wide fam-note" data-fam-note><span class="fam-note-art">${icon('swatches')}</span><div><b>خيار «${E(p.option_value)}» من «${E(p.family_name)}»</b><p>السعر والتكلفة والصنف والوحدة والوسوم والمحتوى والنشر تتبع المنتج الرئيسي فتظهر هنا للقراءة. لهذا الخيار وحده: الباركود والصور والمخزون وإيقاف البيع.</p></div>${button('فتح المنتج الرئيسي','fam-open',famRoot.id,'secondary','arrow-square-out')}</div>`:'')
   +(member?field('name','اسم المنتج',p.name,'text','readonly aria-readonly="true" maxlength="240"','يُبنى من اسم المنتج الرئيسي وقيمة الخيار.')
    :root?field('name','اسم المنتج',p.family_name||p.name,'text','required maxlength="240"',`اسم المنتج دون قيمة الخيار. يظهر كل خيار باسم «الاسم · القيمة»، ويسري التعديل على ${counted(fam.length,'خيار','',{after:true})}.`)
    :field('name','اسم المنتج',p.name,'text','required maxlength="240"'))
   +field('barcode','الباركود',p.barcode||'','text','maxlength="64" dir="ltr" autocomplete="off" spellcheck="false" inputmode="text"','اختياري. الرقم المطبوع تحت خطوط الباركود على العبوة (4 إلى 64 رقمًا أو حرفًا لاتينيًا)؛ يمسحه الكابتن ليجد المنتج. لكل منتج باركود واحد لا يتكرر.')
   +`<label class="field"><span>الصنف</span><select name="category_id"${member?' data-family-term':''}>${member?'':'<option value="">اختيار الصنف</option>'}${d.categories.filter(x=>!member||x.id===p.category_id).map(x=>`<option value="${E(x.id)}" ${x.id===p.category_id?'selected':''}>${E(x.name)}${x.active?'':' · متوقف'}</option>`).join('')}</select><small class="field-help">نوع المنتج الدائم. للعرض المؤقت تُستخدم المجموعات التسويقية.</small></label>`
   +field('sales_unit','وحدة البيع',p.sales_unit||'قطعة','text','required maxlength="60"'+lock)
   +field('tags','الوسوم',(p.tags||[]).join('، '),'text','maxlength="600" list="tag-options"'+lock,member?'تتبع المنتج الرئيسي.':'يلزم الفصل بين الوسوم بفاصلة. تساعد البحث والفلاتر دون إنشاء أصناف مكررة.')
   +`<datalist id="tag-options">${(c?.tags||[]).map(t=>`<option value="${E(t)}">`).join('')}</datalist>`
   +`<fieldset class="wide collections-pick"><legend>المجموعات التسويقية</legend>${(c?.collections||[]).map(x=>`<label class="check-field"><input type="checkbox" name="collection_ids" value="${E(x.id)}" ${(p.collections||[]).includes(x.id)?'checked':''}><span>${E(x.name)} ${pill(COLLECTION_STATUS,x.status)}</span></label>`).join('')||'<p class="muted">لا توجد مجموعات بعد.</p>'}</fieldset>`,
  content:lockNote('المحتوى')+area('summary','الملخص (يظهر في البطاقة)',p.summary,2,'maxlength="300"'+lock,'جملة أو جملتان صادقتان عن المنتج.')
   +area('description','الوصف التفصيلي',p.description,4,'maxlength="5000"'+lock)
   +area('usage','طريقة الاستخدام',p.usage,3,'maxlength="3000"'+lock)
   +area('ingredients','المكونات',p.ingredients,3,'maxlength="3000"'+lock)
   +area('warnings','التنبيهات المعتمدة',p.warnings,2,'maxlength="2000"'+lock,'يلزم كتابة ما هو معتمد فقط. لا ادعاءات صحية أو نتائج أو تقييمات غير موثقة.'),
  media:`<section class="wide media-editor"><div class="panel-head"><div><h3>مكتبة وسائط المنتج</h3><p>اختيار غلاف البطاقة، وترتيب الوسائط كما تظهر في التطبيق. تُنشأ صورة مصغرة لكل صورة تلقائيًا.</p></div><span class="button-row">${button('إضافة وسيط','media-add','','secondary','plus')}</span></div>${dropZone({id:'media-multi',multiple:true,label:'رفع عدة صور أو فيديوهات',accept:'image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm',title:'سحب عدة صور أو فيديوهات إلى هنا',hint:'يُنشأ لكل ملف وسيط جديد بترتيب الإفلات، مع صورة مصغرة.',icon:'image'})}${galleryPanel}<div id="media-rows">${media.map(studioMediaRow).join('')}</div><div id="media-progress" role="status"></div></section>`,
  // «الخيارات والعلب»: read and saved on their own calls (studioSideController); none of their fields joins the product form.
  options:`<section class="wide fam" id="family-panel" data-family aria-labelledby="fam-title">${id?familyView({loading:true}):familyView({fresh:true})}</section><section class="wide plink" id="pack-link" data-packlink aria-labelledby="plink-title">${packLinkView(p,c?.products||[],{})}</section>`,
  pricing:lockNote('السعر والتكلفة والحدود والنقاط')+(root?`<p class="info-note wide fam-terms-note">${icon('swatches')} السعر والتكلفة والحدود والنقاط هنا تسري على ${E(counted(fam.length,'خيار','',{after:true}))}: سعر واحد للعائلة كلها.</p>`:'')+studioOfferNote(p)+field('price','سعر البيع للإدارة (ل.س)',p.price,'number',amount+lock,'سعر المنتج قبل أي إضافات. تُضاف عليه نسبة المشرفة ثم ربح المسوّقة.')
   +field('price_usd','سعر البيع ($)',p.price_usd,'number',(id&&p.price_usd==null?amount.replace('required ',''):amount)+lock)
   +field('cost','تكلفة الشركة (ل.س)',p.cost,'number',amount+lock,'لا تظهر للمسوّقة. تُستخدم في الربحية.')
   +field('cost_usd','تكلفة الشركة ($)',p.cost_usd,'number',(id&&p.cost_usd==null?amount.replace('required ',''):amount)+lock)
   +field('profit_cap','سقف إضافة المسوّقة (%)',p.marketer_profit_cap,'number','min="0" max="1000" step="0.01"'+lock,c?.price_guidance?.open?.includes(id)?'الربح مفتوح حاليًا. تعود هذه النسبة بعد إلغاء الفتح من تنبيهات التسعير.':c?.marketer_tiers?.enabled&&c.marketer_tiers.product_ids.includes(id)?'يُعتمد المبلغ الأقل بين سقف المنتج وشرائح الربح على سعر الفريق.':'أعلى ربح تضيفه المسوّقة على سعرها، كنسبة منه.')
   +field('max_order_qty','الحد الأعلى للقطع في الطلب الواحد',p.max_order_qty,'number',(id&&p.max_order_qty==null?'':'required ')+'min="1" max="10000" step="1"'+lock)
   +field('marketer_points','نقاط المسوّقة لكل قطعة',p.marketer_points??0,'number',points+lock)
   +field('supervisor_points','نقاط المشرفة لكل قطعة',p.supervisor_points??0,'number',points+lock)
   +(id&&p.price_usd!=null&&!p.manual_prices?inert(check('fx','تحديث سعر الليرة تلقائيًا بحسب سعر الصرف',true,'يعاد احتساب السعر بالليرة عند تغيير سعر الصرف من الإعدادات.')):'')
   +`<p class="info-note wide">${icon('shield-check')} تغيير السعر يسري على الطلبات الجديدة فقط؛ الطلبات الحالية تحتفظ بأسعارها وحصصها المحفوظة.</p>`,
  publish:`<div class="wide readiness-box" id="readiness"></div>`+(id?availabilityStudioEntry(id,c?.availability?.[id]):'')+rankFacts(p,c?.rankings,id)
   +lockNote('النشر في تطبيق المسوّقة')+inert(check('published','نشر المنتج في تطبيق المسوّقة',p.app_published,member?'يتبع المنتج الرئيسي: تظهر الخيارات معًا في بطاقة واحدة.':'يمكن الحفظ كمسودة مع نواقص. المنتج المنشور مع نواقص يظهر هنا بحالة «منشور مع نواقص».'))
   +check('archived',member?'أرشفة هذا الخيار':'أرشفة المنتج',!!p.archived_at,root?'تُؤرشف معه خياراته كلها، وتبقى في سجل الطلبات ولا تُنشر.':'يبقى المنتج في سجل الطلبات ولا يُنشر. الأرشفة تلغي النشر.')
   +(id?`<div class="wide" id="product-sale">${saleState(p)}</div>`:''),
  relations:multi('complement_ids','منتجات مكملة (تُقترح مع هذا المنتج)',p.complements)+multi('alternative_ids','منتجات بديلة (عند عدم توفره)',p.alternatives),
  // «الاستثمار بهذا المنتج»: read and saved on its own calls (console-invest-product.js); none of its fields has a name.
  invest:investStudioPanel(id),
  history:`<div class="wide" id="product-history">${id?'<p class="muted">يُقرأ سجل التغييرات عند فتح هذا التبويب.</p>':'<p class="muted">يظهر السجل بعد أول حفظ.</p>'}</div>`
 };
 const title=id?'ملف المنتج · '+(p.name||''):'منتج جديد';
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · المنتجات والأصناف</span><h2 id="sheet-title">${E(title)}</h2><p>${id?pill(PRODUCT_STATUS,p.status||'draft'):''} ${id?'آخر تحديث '+date(p.updated_at||p.created_at):''}</p></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="editor" class="product-studio" data-kind="${kind}" data-id="${E(id||'')}"${member?` data-family-member="${E(famRoot.id)}"`:''}${c?.rankings?` data-new-days="${E(c.rankings.new_days)}" data-published-at="${E(p.published_at||'')}" data-popular-rank="${E(rankOf(p)??'')}" data-sale-stopped="${p.active===false}"`:''}${p.offer?` data-offer-type="${E(p.offer.discount_type)}" data-offer-value="${E(p.offer.discount_value)}"`:''}><div class="studio-layout"><div class="studio-main">
  <div class="studio-tabs" role="tablist" aria-label="أقسام ملف المنتج">${STUDIO_TABS.map(([k,l],i)=>`<button type="button" role="tab" class="studio-tab ${i===0?'active':''}" data-action="studio-tab" data-value="${k}" aria-selected="${i===0}"><span>${E(l)}</span>${k==='publish'?'<b class="attn" id="readiness-count" hidden></b>':''}</button>`).join('')}</div>
  ${STUDIO_TABS.map(([k],i)=>`<section class="studio-panel form-grid" data-panel="${k}" ${i===0?'':'hidden'}>${panels[k]}</section>`).join('')}
  <div id="form-error" class="form-error" role="alert"></div></div>
  <aside class="studio-preview" aria-label="معاينة الهاتف"><div class="preview-switch">${button('البطاقة','preview-mode','card','selected')}${button('التفاصيل','preview-mode','detail','plain')}</div><div id="phone-preview" class="phone-frame" data-mode="card"></div><p class="muted">معاينة تقريبية لما تراه المسوّقة. السعر يتبع نسبة فريقها.</p></aside></div>
  <footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>${id?'حفظ التعديل':'إنشاء المنتج'}</span></button></footer></form>`;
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
 return issues.length?`<h3>${counted(issues.length,'نقطة')} قبل النشر الكامل</h3><ul class="issue-list">${issues.map(i=>{const [label,tab,fieldName]=ISSUES[i]||[i,'basics',''];return `<li><span>${icon('warning-circle')} ${E(label)}</span>${button('إصلاح','studio-fix',tab+':'+fieldName,'text')}</li>`;}).join('')}</ul>`
  :`<h3>${icon('check-circle')} المنتج جاهز للنشر</h3><p class="muted">كل الحقول المطلوبة مكتملة.</p>`;
}
// The tags the marketer will see on the product (apps/marketer rankingTags): the best seller in gold, with its place for
// the first three only, then «جديد». Published from this form: a product never published becomes new on first publish.
function previewRankTags(form){
 const ds=form.dataset;
 if(!ds.newDays||!form.elements.published?.checked||form.elements.archived?.checked||ds.saleStopped==='true')return '<div class="phone-rank"></div>';
 const rank=Number(ds.popularRank)||0,at=Date.parse(ds.publishedAt),fresh=!Number.isFinite(at)||at>Date.now()-Number(ds.newDays)*DAY_MS,tags=[];
 if(rank)tags.push(`<span class="popular">الأكثر طلبًا${rank<=3?` <b class="rank-no"><span class="sr-only">المرتبة </span>${N(rank)}</b>`:''}</span>`);
 if(fresh)tags.push('<span class="fresh">جديد</span>');
 return `<div class="phone-rank">${tags.join('')}</div>`;
}
// A phone-sized preview from the current form values.
export function phonePreview(form,d,mode,pendingUrl,tiers){
 const v=n=>form.elements[n]?.value?.trim()??'';
 const rankTagsHtml=previewRankTags(form);
 const rows=[...form.querySelectorAll('.studio-media')];
 const pick=rows.find(r=>r.querySelector('[name=media_role]').value==='card')||rows.find(r=>r.querySelector('[name=media_kind]').value==='image');
 const cover=pick?(pendingUrl(pick)||pick.dataset.thumb||pick.querySelector('[name=media_source]').value.trim().split(/\n/)[0]):'';
 const regular=Number(v('price'))||0,min=Number(d.settings?.supervisor_min||0),max=Number(d.settings?.supervisor_max||0),cap=Number(v('profit_cap'))||0;
 // A live offer lowers the administration price; the marketer sees her price from it with the regular one struck.
 const ds=form.dataset,cut=ds.offerType?(ds.offerType==='percent'?Math.round(regular*(1-Number(ds.offerValue)/100)*100)/100:regular-Number(ds.offerValue)):null;
 const price=cut!=null&&cut>0&&cut<regular?cut:regular,struck=price<regular;
 const span=price?teamPriceSpan(price,min,max):'—';
 const previous=struck?teamPriceSpan(regular,min,max):null;
 const was=previous&&previous!==span?`<s class="phone-was">${previous}</s>`:'';
 const deal=struck?`<span class="phone-deal">${discountHtml({discount_type:ds.offerType,discount_value:Number(ds.offerValue)})}</span>`:'';
 const tags=v('tags').split(/[,،]/).map(t=>t.trim()).filter(Boolean).slice(0,4);
 const img=cover?`<img src="${E(cover)}" alt="" referrerpolicy="no-referrer">`:`<span class="phone-placeholder">${icon('image')}<small>بلا غلاف</small></span>`;
 let ceilingText=cap?E(cap)+'%':'—';
 if(tiers?.enabled&&tiers.product_ids.includes(form.dataset.id)&&price&&v('profit_cap')!==''){
  const limits=[min,max].map(m=>marketerCeiling(wholeTeamPrice(price,m),cap,tiers));
  ceilingText=limits.includes(null)?'حسب سعر الفريق':limits[0]===limits[1]?M(limits[0]):M(limits[0])+' – '+M(limits[1]);
 }
 const derivative=galleryPreview(form);
 const coverImg=derivative?`<img src="${E(derivative)}" alt="" referrerpolicy="no-referrer">`:img;
 const cardOf=tags=>`<div class="phone-card">${coverImg}<div>${tags}<b>${E(v('name')||'اسم المنتج')}</b><small>${E(v('summary')||'')}</small><strong>${span}</strong>${was}${deal}<small>ربحك حتى ${ceilingText} · ${E(v('sales_unit')||'قطعة')}</small></div></div>`;
 const card=cardOf(rankTagsHtml);
 const section=(t,x)=>x?`<h4>${E(t)}</h4><p>${E(x)}</p>`:'';
 const detail=`<div class="phone-detail">${img}${rankTagsHtml}<b>${E(v('name')||'اسم المنتج')}</b>${tags.length?`<div class="phone-tags">${tags.map(t=>`<span>${E(t)}</span>`).join('')}</div>`:''}<strong>${span}</strong>${was}${deal}${section('',v('summary'))}${section('التفاصيل',v('description'))}${section('طريقة الاستخدام',v('usage'))}${section('المكونات',v('ingredients'))}${section('تنبيهات',v('warnings'))}<small>الحد في الطلب: ${E(v('max_order_qty')||'—')}</small></div>`;
 return `<div class="phone-screen"><div class="phone-bar"><span>NatureCare</span><small>${mode==='detail'?'تفاصيل المنتج':'المنتجات'}</small></div>${mode==='detail'?detail:card+cardOf('').replace('class="phone-card"','class="phone-card ghost" aria-hidden="true"')}</div>`;
}
const ACTION={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'حذف'},KIND={products:'المنتج',product_media:'وسيط',product_collection_items:'مجموعة',product_relations:'منتج مرتبط'};
export const PRODUCT_FIELDS={name:'الاسم',price:'السعر',price_usd:'السعر بالدولار',cost:'التكلفة',cost_usd:'التكلفة بالدولار',category_id:'الصنف',description:'الوصف',summary:'الملخص',usage:'طريقة الاستخدام',ingredients:'المكونات',
 warnings:'التنبيهات',tags:'الوسوم',app_published:'النشر',archived_at:'الأرشفة',active:'البيع',max_order_qty:'حد الطلب',marketer_profit_cap:'سقف الإضافة',sales_unit:'الوحدة',barcode:'الباركود',manual_prices:'التسعير الآلي',marketer_points:'نقاط المسوّقة',supervisor_points:'نقاط المشرفة'};
export function historyView(rows){
 if(!rows?.length)return '<p class="muted">لا توجد تغييرات مسجلة.</p>';
 return `<div class="table-scroll"><table class="catalogue-table"><thead><tr><th>الوقت</th><th>بواسطة</th><th>التغيير</th></tr></thead><tbody>${rows.map(r=>`<tr><td><small>${date(r.at)}</small></td><td>${E(r.actor||'—')}</td><td>${E((ACTION[r.action]||r.action)+' '+(KIND[r.kind]||r.kind))}${r.collection?' · '+E(r.collection):''}${r.fields?.length?`<small>${E(r.fields.map(f=>PRODUCT_FIELDS[f]||f).join('، '))}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---- Product options and the box link: the studio's «الخيارات والعلب» tab ----
// docs/product-options.ar.md: admin_product_options reads the family (from any of its products) and
// admin_save_product_options saves it in the order given; one price for the family, and each option keeps its own stock,
// media and barcode. docs/packs.ar.md: admin_save_product_pack links a sachet to its box ({box_id, size}; an empty box
// unlinks). Both save on their own calls from this tab; none of their fields joins the product form, and the product
// form will not save while options typed here are unsaved.
const OPTION_NAMES=['اللون','الحجم','النكهة','الرائحة'];
const VALUE_HINT={'اللون':'مثل: أحمر','الحجم':'مثل: 50 مل','النكهة':'مثل: نعناع','الرائحة':'مثل: لافندر'};
export const sameValue=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
export const cleanBarcode=s=>latinDigits(String(s||'')).replace(/\s/g,'');
const ib=(label,action,value,i,disabled=false,cls='')=>`<button type="button" class="fam-ib ${cls}" data-action="${action}" data-value="${E(value)}" aria-label="${E(label)}" title="${E(label)}"${disabled?' disabled':''}>${icon(i)}</button>`;
// What the server would refuse, checked first so the message points at the option it is about (same words as the
// server). `products`: the catalogue, for a barcode another product already carries.
export function familyProblem(name,rows,products=[],family=[]){
 const nm=String(name||'').trim();
 if(nm.length<1||nm.length>30)return {text:'اسم الخيار مطلوب (مثل اللون أو الحجم) ولا يتجاوز 30 حرفًا',field:'name'};
 if(rows.length<2||rows.length>30)return {text:'من خيارين إلى 30 خيارًا',field:'add'};
 for(const r of rows){const v=sameValue(r.value);if(v.length<1||v.length>40)return {text:'قيمة كل خيار مطلوبة ولا تتجاوز 40 حرفًا',key:r.key,field:'value'};}
 const values=new Set();for(const r of rows){const v=sameValue(r.value);if(values.has(v))return {text:'لكل خيار قيمة مختلفة',key:r.key,field:'value'};values.add(v);}
 const codes=new Set(),mine=new Set(family);
 for(const r of rows){
  const code=cleanBarcode(r.barcode);if(!code)continue;
  if(!/^[0-9A-Za-z._/+-]{4,64}$/.test(code))return {text:'الباركود من 4 إلى 64 رمزًا: أرقام أو حروف لاتينية دون مسافات',key:r.key,field:'barcode'};
  if(codes.has(code))return {text:'لكل خيار باركود مختلف',key:r.key,field:'barcode'};codes.add(code);
  const other=products.find(p=>p.id!==r.id&&!mine.has(p.id)&&cleanBarcode(p.barcode)===code);
  if(other)return {text:`هذا الباركود مسجّل للمنتج «${other.name}»`,key:r.key,field:'barcode'};
 }
 return null;
}
// The family as the server reads it, as rows the editor keeps (a key survives reordering and unsaved new rows).
export function familyRows(data){
 return (data?.options||[]).map(o=>({key:'o'+o.id,id:o.id,value:o.value||'',swatch:swatchOk(o.swatch),barcode:o.barcode||'',active:o.active!==false,stock:Number(o.stock)||0,media:Number(o.media)||0,used:!!o.used,root:o.id===data.id}));
}
// What is sent: the option's name and the options in order; the product open in the studio keeps the barcode its
// basics tab edits, and the first product's sale state is never sent (the server keeps it).
export function familyPayload(name,rows,current){
 return {option_name:String(name||'').trim(),options:rows.map(r=>{const o={};if(r.id)o.id=r.id;o.value=String(r.value||'').trim().replace(/\s+/g,' ');o.swatch=swatchOk(r.swatch)||null;if(r.id!==current)o.barcode=cleanBarcode(r.barcode)||null;if(!r.root)o.active=r.active!==false;return o;})};
}
function famRowView(r,i,n,{current,canSave,hint}){
 const label=r.value.trim()||'خيار '+N(i+1),out=!!r.id&&r.stock<=0,locked=r.root||r.id===current;
 const stock=r.id?(out?`<span class="fam-stock out">${icon('warning-circle')}نافد</span>`:`<span class="fam-stock">${icon('package')}${N(r.stock)} في المخزون</span>`):`<span class="fam-stock new">${icon('plus')}خيار جديد: مخزونه 0</span>`;
 const media=r.id?`<span class="fam-media${r.media?'':' none'}">${icon('image')}${r.media?counted(r.media,'صورة'):'بلا صور'}</span>${r.id===current?'':ib(`صور «${label}» وباركوده في بطاقته`,'fam-open',r.id+':media','arrow-square-out',false,'fam-go')}`:'<span class="fam-media none">'+icon('image')+'صوره بعد الحفظ</span>';
 const code=r.id===current?`<span class="fam-code-fixed" title="يُعدَّل من تبويب «الأساسيات»">${icon('tag')}<span>${r.barcode?`<bdi dir="ltr">${E(r.barcode)}</bdi>`:'بلا باركود'}</span>${button('من الأساسيات','studio-fix','basics:barcode','text')}</span>`
  :`<label class="fam-code"><span class="sr-only">باركود «${E(label)}»</span>${icon('tag')}<input data-fam-barcode value="${E(r.barcode)}" dir="ltr" maxlength="64" autocomplete="off" spellcheck="false" placeholder="الباركود (اختياري)"${canSave?'':' readonly'}></label>`;
 const why=r.root?'المنتج الرئيسي يبقى أحد خياراته':r.id===current?'فتح المنتج الرئيسي لإزالة هذا الخيار':'';
 return `<li class="fam-row${r.root?' is-root':''}${r.id?'':' is-new'}${out?' is-out':''}${r.active?'':' is-off'}" data-fam-row="${E(r.key)}">
  <span class="fam-grip" data-fam-grip aria-hidden="true"${canSave&&n>1?'':' hidden'}>${icon('dots-six-vertical')}</span>
  <span class="fam-swatch" data-on="${r.swatch?1:0}" style="--sw:${r.swatch||'transparent'}"><input type="color" data-fam-swatch value="${r.swatch||'#c5a768'}" aria-label="لون «${E(label)}» (اختياري)"${canSave?'':' disabled'}><i aria-hidden="true">${icon('plus')}</i>${r.swatch&&canSave?`<button type="button" class="fam-swatch-x" data-action="fam-swatch-clear" data-value="${E(r.key)}" aria-label="إزالة لون «${E(label)}»">${icon('x')}</button>`:''}</span>
  <label class="fam-value"><span class="sr-only">قيمة الخيار ${N(i+1)}</span><input data-fam-value value="${E(r.value)}" maxlength="40" autocomplete="off" enterkeyhint="next" placeholder="${E(hint)}"${canSave?'':' readonly'}></label>
  ${r.root?'<span class="fam-root-tag">الرئيسي</span>':r.id===current?'<span class="fam-root-tag here">هذا الخيار</span>':''}
  <span class="fam-move"${canSave?'':' hidden'}>${ib(`تقديم «${label}»`,'fam-up',r.key,'caret-up',i===0)}${ib(`تأخير «${label}»`,'fam-down',r.key,'caret-down',i===n-1)}</span>
  ${canSave?ib(why||`إزالة «${label}»`,'fam-remove',r.key,'x',locked,'fam-x'):''}
  <div class="fam-more">${code}${stock}<span class="fam-media-wrap">${media}</span>
   <label class="fam-sale" title="${r.root?'إيقاف بيع المنتج الرئيسي من تبويب «العرض والنشر»':'خيار موقوف يظهر معطلًا ولا يُطلب'}"><input type="checkbox" data-fam-active ${r.active?'checked':''}${r.root||!canSave?' disabled':''}><span>${r.active?'للبيع':'موقوف'}</span></label></div></li>`;
}
// The options as the marketer app shows them: the name, then a chip per option; an option out of stock or stopped reads
// disabled.
export function familyChips(name,rows){
 const live=rows.filter(r=>r.value.trim());
 if(!live.length)return '<p class="fam-preview-empty">تظهر الخيارات هنا كما تراها المسوّقة.</p>';
 return `<span class="fam-preview-name">${E(name.trim()||'الخيار')}:</span>${live.map(r=>{const off=!r.active||(r.id&&r.stock<=0);return `<span class="fam-pchip${off?' off':''}${r.root?' on':''}">${r.swatch?`<i style="--sw:${r.swatch}"></i>`:''}<span>${E(r.value.trim())}</span>${off?`<small>${r.active?'نافد':'موقوف'}</small>`:''}</span>`;}).join('')}`;
}
export function familyView(f={},{canSave=true,current='',price=null,archived=false,member=false}={}){
 const head=(sub='')=>`<div class="fam-head"><span class="fam-head-art">${icon('swatches')}</span><div><h3 id="fam-title">الخيارات</h3><p>${sub||'لون أو حجم أو نكهة للمنتج نفسه. سعر واحد للخيارات كلها، ولكل خيار مخزونه وصوره وباركوده.'}</p></div></div>`;
 if(f.fresh)return head()+`<p class="fam-empty-new">${icon('info')}<span>يلزم حفظ المنتج أولًا، ثم إضافة خياراته من هنا.</span></p>`;
 if(f.loading&&!f.rows?.length)return head()+`<div class="fam-skeleton" role="status" aria-label="جارٍ قراءة الخيارات"><i></i><i></i><i></i></div>`;
 if(f.error&&!f.data)return head()+`<p class="form-error fam-load-error" role="alert">${E(f.error)} ${button('إعادة المحاولة','fam-retry','','text','arrows-clockwise')}</p>`;
 if(!f.rows?.length){
  return head()+`<div class="fam-empty"><div class="fam-empty-art" aria-hidden="true"><i style="--sw:#c5a768"></i><i style="--sw:#285b47"></i><i style="--sw:#b9785a"></i></div><div><b>منتج بلا خيارات</b><p>إن كان يأتي بألوان أو أحجام أو نكهات، يلزم إضافتها هنا فتظهر للمسوّقة في بطاقة واحدة. يبقى هذا المنتج أول الخيارات، ولكل خيار جديد مخزون يبدأ من الصفر.</p></div>
   ${canSave?(archived?'<p class="fam-note-line">المنتج المؤرشف لا تُضاف له خيارات؛ يلزم إلغاء الأرشفة أولًا.</p>':button('إضافة خيارات','fam-start','','primary','plus')):''}</div>`
   +(f.notice?`<p class="fam-notice" role="status">${icon('check-circle')}<span>${E(f.notice)}</span></p>`:'');
 }
 const n=f.rows.length,hint=VALUE_HINT[f.name.trim()]||'قيمة الخيار',draft=!f.data?.options?.length;
 const chips=OPTION_NAMES.map(x=>`<button type="button" class="offer-chip-btn" data-action="fam-name" data-value="${E(x)}" aria-pressed="${f.name.trim()===x}"${canSave?'':' disabled'}>${E(x)}</button>`).join('');
 return head(price!=null?`سعر واحد للخيارات كلها: <b class="amount">${M(price)}</b> من تبويب «التسعير والحدود». لكل خيار مخزونه وصوره وباركوده.`:'')
  +`<div class="fam-name"><label class="field compact"><span>اسم الخيار</span><input data-fam-name value="${E(f.name)}" maxlength="30" autocomplete="off" placeholder="مثل: اللون" enterkeyhint="next"${canSave?'':' readonly'}></label><div class="offer-quick fam-name-chips" role="group" aria-label="أسماء شائعة">${chips}</div></div>
  <ol class="fam-list" data-fam-list aria-label="الخيارات بترتيب الظهور">${f.rows.map((r,i)=>famRowView(r,i,n,{current,canSave,hint})).join('')}</ol>
  ${canSave?`<div class="fam-tools">${n<30?button('إضافة خيار','fam-add','','secondary','plus'):'<span class="fam-max">الحد 30 خيارًا</span>'}<small class="fam-count-line">${E(counted(n,'خيار'))} من 30 · السحب ${icon('dots-six-vertical')} أو استخدام السهمين للترتيب</small>${member?'':button(draft?'إلغاء الخيارات':'إزالة كل الخيارات','fam-clear','','text','x')}</div>`:''}
  <div class="fam-preview" aria-label="كما تظهر في تطبيق المسوّقة"><small>كما تراها المسوّقة</small><div class="fam-preview-row" data-fam-preview>${familyChips(f.name,f.rows)}</div></div>
  <p class="fam-error" role="alert" data-fam-error tabindex="-1">${f.problem?E(f.problem.text):''}</p><p class="sr-only" aria-live="polite" data-fam-live></p>
  ${f.notice?`<p class="fam-notice" role="status">${icon('check-circle')}<span>${E(f.notice)}</span></p>`:''}
  ${canSave?`<div class="fam-foot"><small>${draft?'تُنشأ الخيارات الجديدة منتجات بسعر العائلة وشروطها عند الحفظ.':'الخيار المُزال يُحذف، وما له طلبات أو مخزون يُؤرشف باسمه الكامل.'}</small><span class="button-row">${button('تراجع','fam-reset','','secondary','arrows-clockwise')}<button type="button" class="button primary" data-action="fam-save" data-fam-save${f.dirty?'':' disabled'}>${icon('check')}<span>${draft?'إنشاء الخيارات':'حفظ الخيارات'}</span></button></span></div>`:''}`;
}

// The box link: a sachet is its own product opened from one box; each box has one sachet (packs.ar.md).
const boxFree=(products,boxId,sachet)=>!products.some(x=>x.pack_of===boxId&&x.id!==sachet);
export function packCandidates(p,products,mode){
 const usable=x=>x.id!==p.id&&!x.archived_at;
 if(mode==='sachet')return products.filter(x=>usable(x)&&!x.pack_of&&boxFree(products,x.id,p.id));
 if(mode==='box')return products.filter(x=>usable(x)&&!x.pack_of&&!products.some(y=>y.pack_of===x.id));
 return [];
}
export function packLinkView(p,products,pk={},{canSave=true}={}){
 const head=`<div class="fam-head plink-head"><span class="fam-head-art">${icon('package')}</span><div><h3 id="plink-title">العلبة والظروف</h3><p>علبة تُباع كاملة، وظرف منها يُباع وحده. يُفتح الظرف من علبته تلقائيًا حين يُطلب، ويُفتح ويُجمَّع يدويًا من صفحة المخزون.</p></div></div>`;
 if(!p?.id)return head+`<p class="fam-empty-new">${icon('info')}<span>يلزم حفظ المنتج أولًا، ثم ربطه بعلبته أو بظروفه.</span></p>`;
 const box=p.pack_of?products.find(x=>x.id===p.pack_of)||{id:p.pack_of,name:'العلبة'}:null,sachet=box?p:products.find(x=>x.pack_of===p.id);
 const busy=pk.busy?' aria-busy="true"':'',error=`<p class="fam-error plink-error" role="alert" data-plink-error tabindex="-1">${E(pk.error||'')}</p>`,notice=pk.notice?`<p class="fam-notice" role="status">${icon('check-circle')}<span>${E(pk.notice)}</span></p>`:'';
 if(box||sachet){
  const theBox=box||p,size=Number(sachet.pack_size)||0,here=box?'sachet':'box',other=box?theBox:sachet;
  const tile=(x,role)=>`<div class="pack-tile is-${role}${(role===here)?' here':''}"><span class="pack-tile-art">${icon(role==='box'?'package':'squares-four')}</span><small>${role==='box'?'العلبة':'الظرف'}${role===here?' · هذا المنتج':''}</small><b>${E(x.name)}</b></div>`;
  return head+`<div class="plink-linked" data-plink-linked${busy}><div class="pack-pair plink-pair" data-flow="open">${tile(theBox,'box')}<div class="pack-flow" aria-hidden="true">${icon('arrow-left')}<small>${E(counted(size,'ظرف'))}</small></div>${tile(sachet,'sachet')}</div>
   <p class="sr-only">العلبة «${E(theBox.name)}» تُفتح إلى ${E(counted(size,'ظرف'))} من «${E(sachet.name)}».</p>
   ${canSave?`<div class="plink-size-row"><label class="field compact"><span>عدد الظروف في العلبة</span><input data-plink-size type="text" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" value="${E(pk.size??size)}" enterkeyhint="done"></label>${button('حفظ العدد','plink-save','resize','secondary','check')}</div>`:''}
   ${error}${notice}<div class="button-row plink-actions">${button(here==='sachet'?'فتح العلبة':'فتح الظرف','fam-open',other.id,'text','arrow-square-out')}${canSave?button('فك الربط','plink-unlink','','text','link-break'):''}</div></div>`;
 }
 const mode=pk.mode||'',list=packCandidates(p,products,mode);
 const seg=[['','منتج مستقل','leaf'],['sachet','ظرف من علبة','box-arrow-up'],['box','علبة ظروف','package']];
 const pick=x=>`<label class="offer-gift-pick plink-pick" data-pick-name="${E(x.name||'')}"${matches(pk.query,x.name)?'':' hidden'}><input type="radio" name="plink_pick" value="${E(x.id)}" ${pk.pick===x.id?'checked':''}><span class="offer-pick-text"><b>${E(x.name)}</b><small>${x.option_value!=null?'خيار من «'+E(x.family_name)+'» · ':''}${M(x.price)}${x.active===false?' · موقوف البيع':''}</small></span><span class="offer-pick-mark round" aria-hidden="true">${icon('check')}</span></label>`;
 const what=mode==='sachet'?'العلبة التي يُفتح منها هذا الظرف':'الظرف الذي تُفتح إليه هذه العلبة';
 const none=mode==='sachet'?'لا علبة متاحة للربط: كل علبة مربوطة بظرف، أو المنتجات الأخرى ظروف من علب.':'لا ظرف متاح للربط: كل منتج آخر علبة أو ظرف مربوط.';
 return head+`<div class="plink-choose"${busy}><div class="offer-seg plink-seg" role="radiogroup" aria-label="المنتج والعلب">${seg.map(([v,l,i])=>`<label class="offer-seg-opt"><input type="radio" name="plink_mode" value="${v}" ${mode===v?'checked':''}${canSave?'':' disabled'}>${icon(i)}<span>${E(l)}</span></label>`).join('')}</div>
  ${!mode?'<p class="plink-help">لا يرتبط بعلبة. يلزم اختيار «ظرف من علبة» إن كان يُباع ظرفًا يُفتح من علبة مسجلة، أو «علبة ظروف» إن كانت تُفتح إلى ظروف مسجلة.</p>'
  :`<span class="field-label" id="plink-pick-label">${E(what)}</span>
   ${list.length>6?`<label class="page-search offer-pick-search">${icon('magnifying-glass')}<input type="search" data-plink-search value="${E(pk.query||'')}" placeholder="البحث بالاسم…" aria-label="البحث عن ${E(mode==='sachet'?'العلبة':'الظرف')}" aria-controls="plink-list" enterkeyhint="search"></label>`:''}
   <div class="offer-pick-list" id="plink-list" role="radiogroup" aria-labelledby="plink-pick-label">${list.map(pick).join('')||`<p class="muted plink-none">${E(none)}</p>`}<p class="offer-pick-none" hidden>لا منتج بهذا الاسم.</p></div>
   <div class="plink-size-row"><label class="field compact"><span>عدد الظروف في العلبة</span><input data-plink-size type="text" inputmode="numeric" autocomplete="off" maxlength="4" dir="ltr" value="${E(pk.size??'')}" placeholder="10" enterkeyhint="done"></label>${button(mode==='sachet'?'ربط الظرف بالعلبة':'ربط العلبة بالظرف','plink-save','link','primary','link-simple')}</div>`}
  ${error}${notice}</div>`;
}
// The studio side of the options and the box link: reads, edits in place and saves each on its own call.
// ctx: sheet, backend, verifyAccess, isBusy, setBusy, confirm, notify, catalogue, canEdit, calm, open(id, tab), saved().
export function studioSideController(ctx){
 let f=null,pk=null,reads=0,seq=0,drag=null;
 const studio=()=>ctx.sheet.querySelector('form.product-studio'),famEl=()=>ctx.sheet.querySelector('#family-panel'),pkEl=()=>ctx.sheet.querySelector('#pack-link');
 const products=()=>ctx.catalogue()?.products||[];
 const current=()=>studio()?.dataset.id||'';
 const say=t=>{const l=famEl()?.querySelector('[data-fam-live]');if(l)l.textContent=t;};
 const ours=()=>!!f&&f.product===current()&&!!famEl();
 const rootOf=()=>products().find(x=>x.id===(f?.data?.id||f?.product));
 const view=()=>{const r=rootOf();return {canSave:ctx.canEdit(),current:current(),price:f?.rows?.length?r?.price??null:null,archived:!!r?.archived_at,member:!!studio()?.dataset.familyMember};};
 const fresh=(product,data)=>({product,data,name:data?.option_name||'',rows:familyRows(data),dirty:false,problem:null,notice:'',loading:false,error:'',busy:false});
 // Rows that moved slide from where they were; a new row grows in. Reduced motion: none.
 function rects(el){const m=new Map();for(const li of el.querySelectorAll('[data-fam-row]'))m.set(li.dataset.famRow,li.getBoundingClientRect().top);return m;}
 function flip(el,before,added){
  if(ctx.calm()||!before)return;
  for(const li of el.querySelectorAll('[data-fam-row]')){
   const was=before.get(li.dataset.famRow),now=li.getBoundingClientRect().top;
   if(was==null){if(li.dataset.famRow===added)li.animate([{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],{duration:200,easing:easeOut()});continue;}
   if(Math.abs(was-now)>1)li.animate([{transform:`translateY(${was-now}px)`},{transform:'none'}],{duration:220,easing:easeOut()});
  }
 }
 function focusOf(){const a=document.activeElement,li=a?.closest?.('[data-fam-row]');if(!li||!famEl()?.contains(a))return a?.matches?.('[data-fam-name]')?{name:true}:a?.dataset?.action?{action:a.dataset.action}:null;return {key:li.dataset.famRow,sel:a.matches('[data-fam-value]')?'[data-fam-value]':a.matches('[data-fam-barcode]')?'[data-fam-barcode]':a.dataset.action?`[data-action="${a.dataset.action}"]`:'[data-fam-value]'};}
 function refocus(el,at){
  if(!at)return;let t=null;
  if(at.name)t=el.querySelector('[data-fam-name]');
  else if(at.key){const li=el.querySelector(`[data-fam-row="${CSS.escape(at.key)}"]`);t=li?.querySelector(at.sel);if(t?.disabled)t=li.querySelector('.fam-move [data-action]:not(:disabled)')||li.querySelector('[data-fam-value]');}
  else if(at.action)t=el.querySelector(`[data-action="${at.action}"]:not(:disabled)`);
  t?.focus({preventScroll:false});
 }
 function draw(opts={}){
  const el=famEl();if(!el||!f)return;
  const before=opts.flip?rects(el):null,at=opts.focus===undefined?focusOf():opts.focus;
  el.innerHTML=familyView(f,view());el.toggleAttribute('aria-busy',!!(f.loading||f.busy));
  flip(el,before,opts.added);refocus(el,at);
  if(f.problem)mark(f.problem,false);
 }
 function read(){
  const el=famEl();if(!el||!f?.rows)return;
  const nm=el.querySelector('[data-fam-name]');if(nm)f.name=nm.value;
  for(const li of el.querySelectorAll('[data-fam-row]')){
   const r=f.rows.find(x=>x.key===li.dataset.famRow);if(!r)continue;
   r.value=li.querySelector('[data-fam-value]').value;
   const code=li.querySelector('[data-fam-barcode]');if(code)r.barcode=code.value;
   const sw=li.querySelector('.fam-swatch');r.swatch=sw.dataset.on==='1'?swatchOk(sw.querySelector('input').value):'';
   const on=li.querySelector('[data-fam-active]');if(on&&!on.disabled)r.active=on.checked;
  }
 }
 function mark(problem,focus=true){
  const el=famEl();if(!el)return;
  for(const x of el.querySelectorAll('[aria-invalid="true"]')){x.removeAttribute('aria-invalid');x.removeAttribute('aria-describedby');}
  for(const x of el.querySelectorAll('.fam-row-error'))x.remove();
  const box=el.querySelector('[data-fam-error]');if(box){box.textContent=problem?.text||'';box.classList.remove('sr-only');}
  if(!problem)return;
  const li=problem.key?el.querySelector(`[data-fam-row="${CSS.escape(problem.key)}"]`):null;
  // The message stands under the option it is about; the panel's own line stays for screen readers only.
  if(li){li.insertAdjacentHTML('beforeend',`<p class="fam-row-error" id="fam-err-${E(problem.key)}">${icon('warning-circle')}<span>${E(problem.text)}</span></p>`);box?.classList.add('sr-only');}
  const target=problem.field==='name'?el.querySelector('[data-fam-name]'):problem.field==='add'?el.querySelector('[data-action="fam-add"]'):li?.querySelector(problem.field==='barcode'?'[data-fam-barcode]':problem.field==='swatch'?'[data-fam-swatch]':'[data-fam-value]');
  if(target&&target.tagName==='INPUT'){target.setAttribute('aria-invalid','true');if(li)target.setAttribute('aria-describedby','fam-err-'+problem.key);}
  if(focus){(target||box)?.focus({preventScroll:true});(target||box)?.scrollIntoView({block:'center',behavior:ctx.calm()?'auto':'smooth'});}
 }
 function paint(){
  const el=famEl();if(!el||!f)return;
  const pre=el.querySelector('[data-fam-preview]');if(pre)pre.innerHTML=familyChips(f.name,f.rows);
  for(const b of el.querySelectorAll('[data-action="fam-name"]'))b.setAttribute('aria-pressed',String(f.name.trim()===b.dataset.value));
  const save=el.querySelector('[data-fam-save]');if(save)save.disabled=!f.dirty||!!f.busy;
  const hint=VALUE_HINT[f.name.trim()]||'قيمة الخيار';for(const v of el.querySelectorAll('[data-fam-value]'))v.placeholder=hint;
 }
 function packDraw(){const el=pkEl(),form=studio();if(!el||!form)return;const p=products().find(x=>x.id===current())||{id:current()};el.innerHTML=packLinkView(p,products(),pk||{},{canSave:ctx.canEdit()});el.toggleAttribute('aria-busy',!!pk?.busy);}
 function guard(form){
  if(form.dataset.famGuard)return;form.dataset.famGuard='1';
  form.addEventListener('keydown',e=>{
   const t=e.target;if(!t.closest?.('[data-family],[data-packlink]'))return;
   if(e.key==='Enter'&&t.matches('input:not([type=checkbox]):not([type=radio])')){
    e.preventDefault();
    if(t.matches('[data-fam-value]')){const li=t.closest('[data-fam-row]'),next=li.nextElementSibling?.querySelector('[data-fam-value]');if(next)next.focus();else if(f&&f.rows.length<30&&ctx.canEdit())add();}
    else if(t.matches('[data-fam-name]'))famEl()?.querySelector('[data-fam-value]')?.focus();
    else if(t.matches('[data-plink-size]'))void packSave(pkEl()?.querySelector('[data-plink-linked]')?'resize':'link');
   }
  });
  form.addEventListener('pointerdown',e=>{const g=e.target.closest?.('[data-fam-grip]');if(g)dragStart(e,g);});
 }
 async function open(form){
  if(!form)return;guard(form);
  const product=form.dataset.id;
  if(!pk||pk.product!==product){pk={product,mode:'',pick:'',size:null,query:'',dirty:false,busy:false,error:'',notice:''};packDraw();}
  if(!product)return;
  if(f?.product===product&&(f.data||f.loading||f.rows?.length))return draw({focus:null});
  const mine=++reads;f={product,loading:true,rows:[],name:'',dirty:false};draw({focus:null});
  try{const data=await ctx.backend.productOptions(product);if(mine!==reads||f?.product!==product)return;f=fresh(product,data);}
  catch(e){if(mine!==reads||f?.product!==product)return;f.loading=false;f.error=arabicError(e,'تعذّر قراءة الخيارات. يمكن إعادة المحاولة.');}
  draw({focus:null});
 }
 function newRow(){return {key:'n'+(++seq),id:null,value:'',swatch:'',barcode:'',active:true,stock:0,media:0,used:false,root:false};}
 function add(){read();if(f.rows.length>=30)return;const r=newRow();f.rows.push(r);f.dirty=true;f.problem=null;f.notice='';draw({flip:true,added:r.key,focus:{key:r.key,sel:'[data-fam-value]'}});}
 function start(){
  if(!f||f.rows.length)return;
  const p=products().find(x=>x.id===f.product)||{};
  f.rows=[{key:'o'+f.product,id:f.product,value:'',swatch:'',barcode:p.barcode||'',active:true,stock:Number(p.stock?.on_hand)||0,media:(p.media||[]).length,used:false,root:true},newRow()];
  f.name='';f.dirty=true;f.notice='';f.problem=null;draw({flip:true,focus:{name:true}});
 }
 function move(key,delta){
  read();const i=f.rows.findIndex(r=>r.key===key),j=i+delta;if(i<0||j<0||j>=f.rows.length)return;
  [f.rows[i],f.rows[j]]=[f.rows[j],f.rows[i]];f.dirty=true;f.problem=null;
  draw({flip:true,focus:{key,sel:`[data-action="${delta<0?'fam-up':'fam-down'}"]`}});
  const r=f.rows[j];say(`«${r.value.trim()||'الخيار'}» في الموضع ${N(j+1)} من ${N(f.rows.length)}.`);
 }
 async function remove(key){
  read();const r=f.rows.find(x=>x.key===key);if(!r||r.root||r.id===current())return;
  const li=famEl()?.querySelector(`[data-fam-row="${CSS.escape(key)}"]`),i=f.rows.indexOf(r);
  if(li&&!ctx.calm())await li.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateX(12px)'}],{duration:150,easing:easeOut(),fill:'forwards'}).finished.catch(()=>{});
  if(!f.rows.includes(r))return;
  f.rows.splice(i,1);f.dirty=true;f.problem=null;f.notice='';
  const next=f.rows[Math.min(i,f.rows.length-1)];
  draw({flip:true,focus:next?{key:next.key,sel:'[data-fam-value]'}:{action:'fam-add'}});
 }
 // Drag by the grip: the row follows the pointer and the others step aside; dropping keeps the order.
 function dragStart(e,grip){
  if(!f||f.busy||!ctx.canEdit()||(e.pointerType==='mouse'&&e.button!==0))return;
  const li=grip.closest('[data-fam-row]'),list=li?.parentElement;if(!li)return;
  e.preventDefault();read();
  try{grip.setPointerCapture(e.pointerId);}catch{}
  drag={li,list,grip,id:e.pointerId,offset:e.clientY-li.getBoundingClientRect().top,moved:false,startY:e.clientY};
  li.classList.add('dragging');list.classList.add('sorting');
  grip.addEventListener('pointermove',dragMove);grip.addEventListener('pointerup',dragEnd);grip.addEventListener('pointercancel',dragEnd);grip.addEventListener('lostpointercapture',dragEnd);
 }
 function dragMove(e){
  if(!drag||e.pointerId!==drag.id)return;
  const {li,list}=drag;if(Math.abs(e.clientY-drag.startY)>3)drag.moved=true;
  const top=e.clientY-list.getBoundingClientRect().top-drag.offset,mid=top+li.offsetHeight/2;
  const others=[...list.children].filter(x=>x!==li);
  let index=others.findIndex(x=>x.offsetTop+x.offsetHeight/2>mid);if(index<0)index=others.length;
  const now=[...list.children].indexOf(li);
  if(index!==now){
   // The others step around the dragged row, which stays in place in the document so it keeps the pointer.
   const before=new Map(others.map(x=>[x,x.offsetTop]));
   if(index>now)for(const x of others.slice(now,index))list.insertBefore(x,li);else li.after(...others.slice(index,now));
   if(!ctx.calm())for(const x of others){const d=before.get(x)-x.offsetTop;if(d)x.animate([{transform:`translateY(${d}px)`},{transform:'none'}],{duration:160,easing:easeOut()});}
  }
  li.style.transform=`translateY(${top-li.offsetTop}px)`;
 }
 function dragEnd(e){
  if(!drag||(e.pointerId!=null&&e.pointerId!==drag.id))return;
  const {li,list,grip,moved}=drag;drag=null;
  grip.removeEventListener('pointermove',dragMove);grip.removeEventListener('pointerup',dragEnd);grip.removeEventListener('pointercancel',dragEnd);grip.removeEventListener('lostpointercapture',dragEnd);
  const off=li.style.transform;li.style.transform='';li.classList.remove('dragging');list.classList.remove('sorting');
  if(e.type==='pointercancel'){draw({flip:false,focus:null});return;}
  const order=[...list.querySelectorAll('[data-fam-row]')].map(x=>x.dataset.famRow),was=f.rows.map(r=>r.key).join();
  f.rows.sort((a,b)=>order.indexOf(a.key)-order.indexOf(b.key));
  if(off&&!ctx.calm()){const y=parseFloat(off.slice(11))||0;if(y)li.animate([{transform:`translateY(${y}px)`},{transform:'none'}],{duration:180,easing:easeOut()});}
  if(moved&&f.rows.map(r=>r.key).join()!==was){f.dirty=true;f.problem=null;f.notice='';paint();
   const live=famEl()?.querySelector('[data-fam-error]');const r=f.rows.find(x=>x.key===li.dataset.famRow);
   if(live&&r){live.textContent='';say(`«${r.value||'الخيار'}» في الموضع ${N(f.rows.indexOf(r)+1)} من ${N(f.rows.length)}.`);}
   for(const [i,row] of [...list.querySelectorAll('[data-fam-row]')].entries()){const up=row.querySelector('[data-action="fam-up"]'),down=row.querySelector('[data-action="fam-down"]');if(up)up.disabled=i===0;if(down)down.disabled=i===f.rows.length-1;}
  }
 }
 // A message from the server names the option it is about between «»: the row with that value is marked.
 function serverProblem(message){
  const named=/«([^»]+)»/.exec(message||'')?.[1],text=message||'تعذّر حفظ الخيارات. يمكن إعادة المحاولة.';
  if(/^هذا الباركود مسجّل/.test(text)){const other=products().find(p=>p.name===named),r=other&&f.rows.find(x=>cleanBarcode(x.barcode)&&cleanBarcode(x.barcode)===cleanBarcode(other.barcode));return {text,key:r?.key,field:'barcode'};}
  const r=named&&f.rows.find(x=>sameValue(x.value)===sameValue(named));
  if(r)return {text,key:r.key,field:/^لون/.test(text)?'swatch':'value'};
  if(/^اسم الخيار/.test(text))return {text,field:'name'};
  return {text};
 }
 async function save(clear=false){
  if(!f||ctx.isBusy()||!ctx.canEdit()||f.busy)return;
  read();
  const root=rootOf(),family=(f.data?.options||[]).map(o=>o.id);
  let body;
  if(clear){
   const others=(f.data?.options||[]).filter(o=>o.id!==f.data.id),kept=others.filter(o=>o.used||Number(o.stock)!==0);
   if(!await ctx.confirm(`إزالة خيارات «${root?.family_name||f.data?.family_name||''}»؟`,`يعود منتجًا مستقلًا باسم «${f.data?.family_name||''}».${others.length?` ${kept.length?`يُؤرشف ${kept.map(o=>'«'+o.value+'»').join('، ')} لأن له طلبات أو مخزونًا، ويُحذف الباقي.`:'تُحذف الخيارات الأخرى.'}`:''}`,'إزالة الخيارات','danger'))return;
   body={options:[]};
  }else{
   const wrong=familyProblem(f.name,f.rows,products(),family);if(wrong){f.problem=wrong;mark(wrong);return;}
   const gone=(f.data?.options||[]).filter(o=>!f.rows.some(r=>r.id===o.id));
   if(gone.length){const kept=gone.filter(o=>o.used||Number(o.stock)!==0),del=gone.filter(o=>!kept.includes(o));
    if(!await ctx.confirm('حفظ الخيارات؟',[del.length?`يُحذف ${del.map(o=>'«'+o.value+'»').join('، ')}.`:'',kept.length?`يُؤرشف ${kept.map(o=>'«'+o.value+'»').join('، ')} باسمه الكامل لأن له طلبات أو مخزونًا، ويبقى سجله.`:''].filter(Boolean).join(' '),'حفظ',del.length?'danger':'primary'))return;}
   body=familyPayload(f.name,f.rows,current());
  }
  const el=famEl(),was=f.data?.options?.length||0,product=f.product;
  f.busy=true;ctx.setBusy(true);el?.setAttribute('aria-busy','true');
  const btn=el?.querySelector(clear?'[data-action="fam-clear"]':'[data-fam-save]');
  for(const c of el?.querySelectorAll('input,button')||[])c.disabled=true;
  if(btn){btn.classList.add('is-busy');btn.querySelector('span').textContent='جارٍ الحفظ…';btn.querySelector('.icon use')?.setAttribute('href','/console-assets/icons.svg#arrows-clockwise');}
  try{
   if(!await ctx.verifyAccess()){f.busy=false;ctx.setBusy(false);draw({focus:null});return;}
   const data=await ctx.backend.saveProductOptions(product,body);
   f.busy=false;ctx.setBusy(false);if(f.product!==product)return;
   const n=data?.options?.length||0;
   f=fresh(product,data);
   f.notice=!n?`عاد «${data?.family_name||''}» منتجًا مستقلًا.`:!was?`صار «${data.family_name}» منتجًا ${n===2?'بخيارين':'بـ'+counted(n,'خيار','',{after:true})}. يلزم إضافة صور كل خيار وباركوده من بطاقته.`:`حُفظت الخيارات: ${counted(n,'خيار')} بسعر واحد.`;
   draw({focus:{action:n?'fam-save':'fam-start'}});
   (famEl()?.querySelector('.fam-notice'))?.scrollIntoView({block:'nearest',behavior:ctx.calm()?'auto':'smooth'});
   ctx.notify(f.notice);ctx.saved();
  }catch(e){
   f.busy=false;ctx.setBusy(false);if(f.product!==product)return;
   f.problem=serverProblem(e.message);draw({focus:null});mark(f.problem);
  }
 }
 function reset(){if(!f)return;const keep=f.data;f=fresh(f.product,keep);draw({flip:true,focus:{action:f.rows.length?'fam-add':'fam-start'}});}
 // ---- Box link ----
 function packRead(){const el=pkEl();if(!el||!pk)return;const size=el.querySelector('[data-plink-size]');if(size)pk.size=size.value;const picked=el.querySelector('[name=plink_pick]:checked');if(picked)pk.pick=picked.value;}
 async function packSave(how){
  if(!pk||pk.busy||ctx.isBusy()||!ctx.canEdit())return;packRead();
  const p=products().find(x=>x.id===current());if(!p)return;
  const sachetOfMine=products().find(x=>x.pack_of===p.id),linked=p.pack_of||sachetOfMine;
  let sachet,box,size=Number(latinDigits(pk.size??''));
  if(how==='unlink'){
   sachet=p.pack_of?p:sachetOfMine;box=products().find(x=>x.id===sachet?.pack_of);
   if(!sachet||!await ctx.confirm(`فك ربط «${sachet.name}» بالعلبة «${box?.name||''}»؟`,'يبقى المنتجان ومخزونهما كما هما، ولا يُفتح الظرف من العلبة تلقائيًا بعد ذلك، ولا يظهر إجراءا الفتح والتجميع في المخزون.','فك الربط'))return;
  }else if(linked){sachet=p.pack_of?p:sachetOfMine;box=p.pack_of?products().find(x=>x.id===p.pack_of):p;}
  else{
   if(!pk.pick)return packFail(pk.mode==='sachet'?'يلزم اختيار علبة من المنتجات المتاحة':'يلزم اختيار الظرف الذي تُفتح إليه العلبة',pkEl()?.querySelector('[name=plink_pick]')||pkEl()?.querySelector('[name=plink_mode]:checked'));
   const other=products().find(x=>x.id===pk.pick);sachet=pk.mode==='sachet'?p:other;box=pk.mode==='sachet'?other:p;
  }
  if(how!=='unlink'&&!(Number.isInteger(size)&&size>=2&&size<=1000))return packFail('عدد الظروف في العلبة من 2 إلى 1000',pkEl()?.querySelector('[data-plink-size]'));
  const el=pkEl();working(el?.querySelector(how==='unlink'?'[data-action="plink-unlink"]':'[data-action="plink-save"]'),how==='unlink'?'جارٍ فك الربط…':'جارٍ الحفظ…');
  pk.busy=true;pk.error='';ctx.setBusy(true);el?.setAttribute('aria-busy','true');for(const c of el?.querySelectorAll('input,button')||[])c.disabled=true;
  try{
   if(!await ctx.verifyAccess()){pk.busy=false;ctx.setBusy(false);packDraw();return;}
   const r=await ctx.backend.saveProductPack(sachet.id,how==='unlink'?{box_id:null}:{box_id:box.id,size});
   pk.busy=false;ctx.setBusy(false);
   // The catalogue follows at once; the list is read again quietly for the rest.
   const list=products(),s=list.find(x=>x.id===sachet.id);if(s){s.pack_of=r?.box_id||null;s.pack_size=r?.size??null;}
   const msg=how==='unlink'?`فُكّ ربط «${sachet.name}» بالعلبة «${box?.name||''}».`:how==='resize'?`صارت العلبة «${box.name}» تُفتح إلى ${counted(size,'ظرف')}.`:`رُبط «${sachet.name}» بالعلبة «${box.name}»: ${counted(size,'ظرف')} في كل علبة.`;
   pk={product:pk.product,mode:'',pick:'',size:null,query:'',dirty:false,busy:false,error:'',notice:msg};
   packDraw();pkEl()?.querySelector(how==='unlink'?'[name=plink_mode]':'[data-action="plink-unlink"]')?.focus({preventScroll:true});
   ctx.notify(msg);ctx.saved();
  }catch(e){pk.busy=false;ctx.setBusy(false);pk.error=arabicError(e,'تعذّر حفظ الربط. يمكن إعادة المحاولة.');packDraw();const box=pkEl()?.querySelector('[data-plink-error]');box?.focus({preventScroll:true});box?.scrollIntoView({block:'nearest',behavior:ctx.calm()?'auto':'smooth'});}
 }
 function packFail(text,target){const el=pkEl();if(!el)return;pk.error=text;const box=el.querySelector('[data-plink-error]');if(box)box.textContent=text;for(const x of el.querySelectorAll('[aria-invalid="true"]'))x.removeAttribute('aria-invalid');if(target?.matches?.('[data-plink-size]'))target.setAttribute('aria-invalid','true');(target||box)?.focus({preventScroll:true});(target||box)?.scrollIntoView?.({block:target?'center':'nearest',behavior:ctx.calm()?'auto':'smooth'});}
 function input(e){
  const t=e.target;
  if(t.closest('[data-packlink]')){
   if(!pk)return;
   if(t.matches('[data-plink-search]')){pk.query=t.value;filterOfferPicker(studio(),t.value,'plink-list');return;}
   if(!ctx.canEdit())return;
   if(t.name==='plink_mode'){packRead();pk.mode=t.value;pk.pick='';pk.error='';pk.notice='';pk.dirty=!!t.value;packDraw();pkEl()?.querySelector(`[name=plink_mode][value="${t.value}"]`)?.focus({preventScroll:true});return;}
   packRead();pk.dirty=true;pk.error='';pk.notice='';const box=pkEl()?.querySelector('[data-plink-error]');if(box)box.textContent='';t.removeAttribute('aria-invalid');
   if(t.matches('[data-plink-size]')){const fixed=latinDigits(t.value);if(fixed!==t.value)t.value=fixed;pk.size=fixed;}
   return;
  }
  if(!f?.rows||!ctx.canEdit())return;
  if(t.matches('[data-fam-swatch]')){const sw=t.closest('.fam-swatch');sw.dataset.on='1';sw.style.setProperty('--sw',t.value);if(!sw.querySelector('.fam-swatch-x'))sw.insertAdjacentHTML('beforeend',`<button type="button" class="fam-swatch-x" data-action="fam-swatch-clear" data-value="${E(t.closest('[data-fam-row]').dataset.famRow)}" aria-label="إزالة اللون">${icon('x')}</button>`);}
  if(t.matches('[data-fam-active]')){const s=t.closest('.fam-sale')?.querySelector('span');if(s)s.textContent=t.checked?'للبيع':'موقوف';t.closest('[data-fam-row]')?.classList.toggle('is-off',!t.checked);}
  if(t.matches('[data-fam-barcode]')){const fixed=latinDigits(t.value);if(fixed!==t.value){const at=t.selectionStart;t.value=fixed;try{t.setSelectionRange(at,at);}catch{}}}
  read();f.dirty=true;f.notice='';if(f.problem){f.problem=null;mark(null);}
  const n=famEl()?.querySelector('.fam-notice');if(n)n.remove();
  paint();
 }
 function click(a,v){
  if(a==='fam-retry'){const form=studio();f=null;return open(form);}
  if(!ctx.canEdit()||ctx.isBusy())return;
  if(a.startsWith('plink-')){if(a==='plink-save')return packSave(v);if(a==='plink-unlink')return packSave('unlink');return;}
  if(!f)return;
  if(a==='fam-start')return start();
  if(a==='fam-add')return add();
  if(a==='fam-name'){read();f.name=v;const input=famEl()?.querySelector('[data-fam-name]');if(input)input.value=v;f.dirty=true;f.problem=null;mark(null);paint();return;}
  if(a==='fam-up'||a==='fam-down')return move(v,a==='fam-up'?-1:1);
  if(a==='fam-remove')return remove(v);
  if(a==='fam-swatch-clear'){read();const r=f.rows.find(x=>x.key===v);if(r){r.swatch='';f.dirty=true;draw({focus:{key:v,sel:'[data-fam-swatch]'}});}return;}
  if(a==='fam-reset')return reset();
  if(a==='fam-save')return save(false);
  if(a==='fam-clear'){if(!f.data?.options?.length){f.rows=[];f.dirty=false;f.problem=null;draw({focus:{action:'fam-start'}});return;}return save(true);}
 }
 const dirty=()=>(ours()&&!!f.dirty)||(!!pk&&pk.product===current()&&!!pk.dirty&&!!pkEl());
 // Before the product form saves: unsaved options would be lost, or overwritten by the next read.
 function blocking(probe=false){
  const say=(box,text)=>{if(!box)return;box.textContent=text;box.focus?.({preventScroll:true});box.scrollIntoView({block:'center',behavior:ctx.calm()?'auto':'smooth'});};
  if(ours()&&f.dirty){const text='يلزم حفظ الخيارات أو التراجع عنها قبل حفظ المنتج.';if(!probe){f.problem={text,field:'add'};say(famEl()?.querySelector('[data-fam-error]'),text);}return text;}
  if(pk&&pk.product===current()&&pk.dirty&&pkEl()){const linked=!!pkEl().querySelector('[data-plink-linked]'),text=linked?'يلزم حفظ عدد الظروف أو إعادته كما كان قبل حفظ المنتج.':'يلزم ربط العلبة أو اختيار «منتج مستقل» قبل حفظ المنتج.';if(!probe){pk.error=text;say(pkEl().querySelector('[data-plink-error]'),text);}return text;}
  return '';
 }
 return {open,input,click,dirty,blocking,refresh:()=>{if(ours()&&!f.dirty)draw({focus:null});packDraw();},dismiss:()=>{reads++;f=null;pk=null;drag=null;}};
}

// ---- Collection editor ----
export function collectionForm(id,d,c){
 const x=(c?.collections||[]).find(y=>y.id===id)||{kind:'curated',active:false,position:0,product_ids:[]};
 const products=c?.products||[],chosen=(x.product_ids||[]).map(pid=>products.find(p=>p.id===pid)).filter(Boolean);
 const local=v=>v?new Date(new Date(v).getTime()-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
 const item=p=>`<li class="col-item" data-product="${E(p.id)}"><span>${E(p.name)} ${pill(PRODUCT_STATUS,p.status)}</span><span class="button-row">${button('أعلى','col-up','','icon-button','arrow-up-right')}${button('أسفل','col-down','','icon-button','arrow-left')}${button('إزالة','col-remove','','text','x')}</span></li>`;
 return `<header class="sheet-head"><div><span class="eyebrow">NATURECARE · المنتجات والأصناف</span><h2 id="sheet-title">${id?'تعديل المجموعة':'مجموعة تسويقية جديدة'}</h2></div>${button('إغلاق','close','','icon-button','x')}</header>
 <form id="editor" data-kind="collection" data-id="${E(id||'')}"><div class="sheet-body"><div class="form-grid">
  ${field('name','اسم المجموعة',x.name,'text','required maxlength="120"')}
  <label class="field"><span>النوع</span><select name="kind"><option value="curated" ${x.kind==='curated'?'selected':''}>اختيارات الإدارة</option><option value="campaign" ${x.kind==='campaign'?'selected':''}>حملة بفترة</option></select></label>
  ${area('description','وصف قصير',x.description,2,'maxlength="500"')}
  ${field('starts_at','تبدأ',local(x.starts_at),'datetime-local','','فارغ: تبدأ عند التفعيل.')}${field('ends_at','تنتهي',local(x.ends_at),'datetime-local','','فارغ: بلا نهاية.')}
  ${field('position','ترتيب الظهور',x.position??0,'number','min="0" step="1"')}
  <div class="field"><span>صورة الغلاف</span>${dropZone({name:'cover_file',label:'صورة الغلاف',accept:'image/jpeg,image/png,image/webp,image/avif',title:'سحب صورة الغلاف',hint:'JPG أو PNG أو WebP أو AVIF',compact:true,icon:'image'})}<input type="hidden" name="cover_url" value="${E(x.cover_url||'')}">${x.cover_url?`<img class="media-thumb" src="${E(x.cover_url)}" alt="" referrerpolicy="no-referrer">`:''}</div>
  ${check('active','تفعيل المجموعة',x.active,'المجموعة المفعّلة تظهر للمسوّقة خلال فترتها فقط، وبمنتجاتها المنشورة فقط.')}
  <fieldset class="wide"><legend>منتجات المجموعة بترتيب العرض</legend><ol id="col-items" class="col-items">${chosen.map(item).join('')}</ol>
   <label class="field"><span>إضافة منتج</span><select id="col-add"><option value="">اختيار منتج لإضافته…</option>${products.filter(p=>!p.archived_at).map(p=>`<option value="${E(p.id)}" data-status="${E(p.status)}">${E(p.name)}</option>`).join('')}</select></label></fieldset>
 </div><p class="info-note">${icon('shield-check')} لا عدّادات ندرة وهمية ولا شارات «الأكثر مبيعًا» دون بيانات. الحملة تعرض منتجاتها بأسعارها المحفوظة على الخادم.</p><div id="form-error" class="form-error" role="alert"></div></div>
 <footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ المجموعة</span></button></footer></form>`;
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
 if(!real)throw Error('الملف '+file.name+' ليس صورة أو فيديو مدعومًا (JPEG، PNG، WebP، AVIF، MP4، WebM).');
 const info={mime:real,bytes:file.size,kind:real.startsWith('video/')?'video':'image'};
 if(info.kind==='image'){
  const prepared=await webpCopy(file,480,.82);
  if(prepared){
   info.width=prepared.width;info.height=prepared.height;
   if(Math.max(info.width,info.height)<300)info.warning='الصورة صغيرة ('+info.width+'×'+info.height+')؛ يُفضّل 800 بكسل على الأقل.';
   info.thumb=new File([prepared.blob],'thumb.webp',{type:'image/webp'});
   return info;
  }
  const bitmap=await createImageBitmap(file).catch(()=>null);
  if(!bitmap)throw Error('تعذّر قراءة الصورة '+file.name+'.');
  info.width=bitmap.width;info.height=bitmap.height;
  if(Math.max(info.width,info.height)<300)info.warning='الصورة صغيرة ('+info.width+'×'+info.height+')؛ يُفضّل 800 بكسل على الأقل.';
  const scale=Math.min(1,480/Math.max(info.width,info.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(info.width*scale));canvas.height=Math.max(1,Math.round(info.height*scale));
  try{canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);}finally{bitmap.close?.();}
  const blob=await new Promise(r=>canvas.toBlob(r,'image/webp',0.82));
  if(blob?.type==='image/webp')info.thumb=new File([blob],'thumb.webp',{type:'image/webp'});
 }
 return info;
}
