import {resultOf} from './console-results.js';
import { bloom, navigation, sectionStrip, tasksLeft, queueMark } from './console-presentation.js';
import {practiceIntro} from './console-practice.js';
import {tabbar} from './console-shell.js';
import {cashAwaited,cashShown,cashLine,cashNote,shortCount,shortMark,shortState} from './console-pickup-cash.js';
import {have,partOf,faultOf,transitionLink,transitionPage,otpWindowCard,supervisorPresetsSummary,peerTransferPage,diagnosticsPanel,warehouseWorkspace,invoiceWorkspace,transferWorkspace,coverageIssue,coverageMode,coverageWeek,shippingPage,
 investPage,followupsPage,decisionsPage,roundsPage,versionsPage,captainRequestsPage,incentivesPage,incentiveSettingsPage,waitSupplyPage,usersPage,teamsPage,teamsLine,ordersPage,cataloguePage,auditPage} from './console-parts.js';
import {sectionGone} from './console-version.js';
import {ROUTES,MEMBER_STATES,escapeHTML as E,number as N,money as M,numeric,date,matches,lookup,areaReady,orderState,attention,change,counted,amount,fitted,waiting} from './console-model.js';
export const icon = name => `<svg class="icon" aria-hidden="true"><use href="/console-assets/icons.svg#${E(name)}"></use></svg>`;
export const button = (label,action,value='',style='secondary',i='') => {if(action.includes(':')){const parts=action.split(':');action=parts[0];value=value||parts.slice(1).join(':');}return `<button type="button" class="button ${style}" data-action="${action}" data-value="${E(value)}" ${action==='menu'?'aria-controls="sidebar" aria-expanded="false"':''}>${i?icon(i):''}<span>${E(label)}</span></button>`;};
// The way from a list into its decisions, one after another (console-decisions.js): `kind` is one of them, and
// `line` what stands beside the button: the count of a list, so that no record moves down for it.
export const decideRow=(kind,line='<p>الأقدم أولًا، ثم «التالي».</p>')=>`<div class="decide-row">${line}${button('البتّ فيها واحدًا بعد آخر','decide',kind,'primary','arrow-left')}</div>`;
// The picture of each product (the gallery cover, then the card, then any photo), read once for what the server sent.
const PICTURES=new WeakMap();
export function pictures(media){
  if(!media)return new Map();
  let map=PICTURES.get(media);if(map)return map;
  PICTURES.set(media,map=new Map());
  const rank=m=>m.gallery_cover?0:m.role==='card'?1:2;
  for(const m of media){const url=m.gallery_cover?.url||m.thumb_url||m.url,old=map.get(m.product_id);if(m.kind==='image'&&url&&(!old||rank(m)<old.rank))map.set(m.product_id,{rank:rank(m),url});}
  return map;
}
export const thumb=url=>`<span class="pick-thumb">${url?`<img width="44" height="44" src="${E(url)}" alt="" loading="lazy" decoding="async">`:icon('package')}</span>`;
export const badge = (label,tone='gray')=>`<span class="badge ${tone}"><i></i>${E(label)}</span>`;
// symbol: an icon's name, or the flower of a queue that has just ended (queueMark in console-presentation.js).
// level: the heading comes right after the section's title (2) or inside a part that has one (3).
export const emptyMark=symbol=>symbol.startsWith('<')?symbol:icon(symbol);
const emptyBox=(title,text,action='',symbol='leaf',level=3)=>`<div class="empty"><span class="empty-icon">${emptyMark(symbol)}</span><h${level}>${E(title)}</h${level}><p>${E(text)}</p>${action}</div>`;
export const empty = (title,description,action='',label='',i='leaf',level=3)=>emptyBox(title,description,action?button(label,action,'','primary','plus'):'',i,level);
// A list with no row is in one of three states, and each asks for something else, so every section says them alike:
//  · filtered: the search or the filters hide every record. `clear` is the button that takes them off, `hint` what else
//    may be typed.
//  · off: the feature is not switched on. It says what that means here, and `on` is the button that opens its switch.
//  · nothing yet: `title` and `text` say what fills the list, and `add` is the button that starts it.
// `draw` is the box of a section that has its own.
export const noRows=({filtered=false,clear='',hint='',off='',on='',title,text='',add='',icon:symbol='leaf',draw=emptyBox,level=3})=>
 filtered?draw('لا نتائج مطابقة','لا شيء يطابق البحث أو الفلاتر المختارة.'+(hint?' '+hint:''),clear,'magnifying-glass',level)
 :off?draw('غير مفعّل',off,on,'pause',level):draw(title,text,add,symbol,level);
// It takes the search off too, which the «مسح الفلاتر» of a toolbar does not always do, so it has its own words.
export const clearButton=(action,value='')=>button('مسح البحث والفلاتر',action,value,'secondary','x');
// «الأعمدة» of a work table, drawn by the section in its own quiet row; console-daily-tables.js opens it, and draws a bar of
// its own only where the page has no such button.
export const columnsButton=()=>`<button type="button" class="button text" data-work-columns aria-haspopup="dialog">${icon('faders')}<span>الأعمدة</span></button>`;
// A list or a panel that could not be read: why, in Arabic, and the button that reads it again.
export const readError=(message,action,value='')=>`<div class="read-error"><p class="form-error" role="alert">${E(message)}</p>${button('إعادة المحاولة',action,value,'secondary','arrows-clockwise')}</div>`;
export const panelHead=(title,caption='',action='')=>`<div class="panel-head"><div><h2>${E(title)}</h2>${caption?`<p>${E(caption)}</p>`:''}</div>${action}</div>`;
// The head of a side sheet: its title and its close button.
export const sheetHead=(title,subtitle='',className='')=>`<header role="presentation" class="sheet-head${className?' '+E(className):''}"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">${E(title)}</h2>${subtitle?`<p>${E(subtitle)}</p>`:''}</div>${button('إغلاق','close','','icon-button','x')}</header>`;
// One row of «يحتاج تدخلك»: what, how many or how much, who acts and since when. A row with one action is one target:
// its button stretches over the whole row (and names it for screen readers); a row with several actions keeps them.
// Its key names it while the page changes by itself (console-home-live.js).
export function attentionRow({tone='blue',icon:i='circle',title,text='',names='',meta='',action='',value='',label='',actions='',extra='',region='',key=action+':'+value}){
 const one=Boolean(action)&&!actions,tag=region?'section':'article';
 return `<${tag} class="attention-row tone-${tone}${one?' is-link':''}${names?' has-names':''}" data-attention-key="${E(key)}"${region?` aria-label="${E(region)}"`:''}><span class="round-icon ${tone}">${icon(i)}</span><div class="attention-copy"><h3>${E(title)}</h3>${text?`<p>${E(text)}</p>`:''}${names?`<p>${E(names)}</p>`:''}${meta?`<small>${E(meta)}</small>`:''}${extra}</div>${one?`<button type="button" class="row-action" data-action="${E(action)}" data-value="${E(value)}"><span class="row-action-label">${E(label)}</span>${icon('arrow-left')}</button>`:actions}</${tag}>`;
}
const metric=(label,value,detail,i,tone='')=>`<article class="metric ${tone}"><div class="metric-top"><span>${E(label)}</span><span class="metric-icon">${icon(i)}</span></div>${fitted(E(value))}<small>${E(detail)}</small></article>`;
const control=(label,name,options,selected='')=>`<label class="filter-control"><span class="sr-only">${label}</span><select name="${name}" data-filter="${name}">${options.map(([v,l])=>`<option value="${E(v)}" ${v===selected?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
const search=(value,placeholder='البحث في هذه الصفحة…')=>`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-page-search aria-label="${E(placeholder)}" placeholder="${E(placeholder)}" value="${E(value)}"></label>`;
// The desktop sidebar folds into an icon rail; the choice is kept per browser (see console-app.js).
export const sidebarToggle=rail=>`<button type="button" class="sidebar-toggle" data-action="sidebar-toggle" aria-controls="sidebar" aria-expanded="${!rail}" data-tip="${rail?'توسيع القائمة':'طي القائمة'}">${icon('sidebar-simple')}<span>${rail?'توسيع القائمة':'طي القائمة'}</span></button>`;
export function shell(s){
  const active=ROUTES.find(r=>r[0]===s.route)||ROUTES[0],alerts=attentionItems(s).length;
  return `<div class="workspace ${s.compact?'compact':''} ${s.rail?'rail':''}"><aside class="sidebar" id="sidebar"><div class="sheet-grip" aria-hidden="true"></div><a class="brand" href="/console#${s.routes?.[0]?.[0]||'home'}" aria-label="NatureCare الرئيسية">${bloom()}<span dir="ltr">NatureCare<small>مركز الإدارة</small></span></a>
    <nav aria-label="القائمة الرئيسية">
      ${navigation(s.routes||ROUTES,s.route,alerts,icon)}
    </nav>
    <div class="sidebar-foot"><button type="button" class="nc-pin" data-nc-pin hidden></button>${sidebarToggle(s.rail)}<button type="button" class="profile" data-action="profile" data-tip="${E(s.name||'إدارة NatureCare')} · إدارة الشركة"><span class="avatar">${E((s.name||'إ')[0])}</span><span>${E(s.name||'إدارة NatureCare')}<small>إدارة الشركة</small></span>${icon('gear-six')}</button></div></aside>
    <button class="mobile-shade" type="button" data-action="menu" aria-label="إغلاق القائمة"></button>
    <div class="workspace-body"><header class="topbar"><div class="breadcrumbs">${button('القائمة','menu','','icon-button','list')}<span>مساحة الشركة</span>${icon('caret-left')}<b dir="auto">${active[1]}</b></div><div class="topbar-actions">${s.adsOnly?'':`<button type="button" class="command-trigger" data-action="search" aria-label="البحث عن أي شيء… Ctrl K" aria-keyshortcuts="Control+K">${icon('magnifying-glass')}<span>البحث عن أي شيء…</span> <kbd>Ctrl K</kbd></button>`}${s.adminAi?`<button class="button secondary ai-trigger" type="button" data-action="admin-ai-open" aria-label="سؤال وكيل NatureCare" aria-haspopup="dialog">${icon('leaf')}<span>سؤال الوكيل</span></button>`:''}<button type="button" class="nc-theme-trigger" data-action="appearance" aria-haspopup="dialog" aria-label="تخصيص المظهر" title="تخصيص المظهر">${icon('swatches')}</button>${button('تحديث البيانات','refresh','','icon-button','arrows-clockwise')}${s.adsOnly?'':button('الإشعارات','notifications','','icon-button','bell').replace('<button',s.scoped?'<button hidden':'<button')}<button type="button" class="avatar small" data-action="profile" aria-label="حساب الإدارة" aria-haspopup="dialog">${E((s.name||'إ')[0])}</button></div></header>
    <main id="main" tabindex="-1">${sectionStrip(s.routes||ROUTES,s.route)}<div id="page"></div></main>${s.adsOnly?'':tabbar(s.route,s.routes||ROUTES)}<footer class="workspace-footer"><span dir="ltr">NatureCare · Made for your everyday.</span><span id="sync-label">${s.synced?'آخر تحديث '+date(s.synced):'التحقق من البيانات'}</span></footer></div></div>`;
}
import {homePage,attentionItems} from './console-home.js';
import {passLine} from './console-pass.js';
import {EVENING_ROUTE,eveningFrame} from './console-evening.js';
// Sections whose page is one list: on a desk their title takes little room, so that the rows start near the top.
const LISTS=new Set(['teams','staff','stock','invoices','transfers','wait-supply','shipping','peer-stock','peer-cash','captain-requests','incentives','pickups','finance','activity','coverage','followups','decisions','rounds','versions']);
// On a desk the head of a page's only list would say the page's title again: its line joins the title's, its action stands
// beside «حفظ العرض», and the card starts with the list's own tools. On a phone a reader hears it, and the records start higher.
let raised=null;
export function listHead(title,caption='',action=''){
 if(compact())return quietHead(title,'',action);
 raised={caption,action};
 return `<h2 class="sr-only list-head">${E(title)}</h2>`;
}
export function pageHeading(s){const up=raised;raised=null;const r=ROUTES.find(r=>r[0]===s.route),peerAll=['peer-stock','peer-cash'].includes(s.route)&&s.peerTransfers?.view==='operations'&&s.peerTransfers?.[s.route==='peer-cash'?'cash':'stock']?.filters?.kind==='all';const descriptions={'financial-statements':'كشف حساب المستخدم بالتاريخ والدقيقة، مع الرصيد قبل كل حركة وبعدها.',shipping:'طلبات تشحنها شركات الشحن، وثمنها عند التسليم على رصيد الشحن لدى مسؤول الشحن.','peer-stock':'تبادل بضاعة الكباتن ومتابعة حجزها واستلامها ومطابقة الفروقات.','peer-cash':'نقل عهدة الشركة بين الكباتن بعد الاستلام الفعلي، مع كشف الطرفين.',profitability:'من إيراد المنتج إلى نتيجته بعد العروض والحصص والمصاريف والاستثمار، مع مصادر كل رقم.',staff:'كل المستخدمين بأنواعهم: الأرصدة، الفريق، الموبايل، المستودع والمناطق، مع التعديل والتفاصيل.',training:'إنشاء الحسابات وتجربة التحقق وصلاحيات الأدوار.',home:'صورة واضحة للعمل. وخطوتك التالية في مكانها.',orders:'من إرسال الطلب حتى التسليم، مع فصل حالة التحصيل.',catalogue:'ملف واحد لكل منتج. جاهز للكتالوج وللتطبيقات.',teams:'كل فريق ومشرفته وعضوياته، في مساحة واضحة.',leadership:'من تسجّل مشرفة بكود قيادة، وما ثُبّت عند تسجيلها مقابل الحالي، وتصعيدات المشرفات، وتعيينات القيادة وأكوادها.',coverage:'المناطق وأجور التوصيل حسب المحافظة.',stock:'الموجود، المحجوز، والمتاح. لكل مستودع ومنتج.','invoices':'فواتير الإدخال ومراجعة فواتير الكباتن.',transfers:'الشحن من المستودع الرئيسي ومتابعة الاستلام والفروقات.','wait-supply':'ما تحتاجه طلبات المسوّقات المنتظرة: مسودات مناقلة للمحافظات، وقوائم استلام لكباتن دمشق وريفها.',pickups:'طلبات القبض من التطبيقات، وإسنادها للكابتن ومتابعة صرفها وإيصالاتها.',followups:'الطلبات المؤجلة ومواعيد الاتصال التي سجّلها الكباتن، وما تأخر أو تكرر تأجيله.',decisions:'ما يطلبه الكباتن من قرار الإدارة في طلب قيد التوصيل، والرد عليه.',rounds:'يغلق الكابتن جولته بنفسه من تطبيقه، ويظهر كشفها هنا للاطلاع: ما سلّمه، وأجوره، وعهدته عند الإغلاق.',versions:'إصدار تطبيق الكابتن على كل جهاز، ومن يحتاج تحديثًا قبل ميزة تعتمد على إصدار أحدث.',finance:'المبالغ المطلوبة من كباتن التوصيل والدفعات المستلمة منهم.','captain-requests':'ما سجّله الكباتن من تحويلات للشركة ومصاريف عمل. يُخصم من رصيدهم بعد اعتمادك فقط.',incentives:'دورات حوافز الكباتن: الباقة والنسبة والمبلغ، ثم المراجعة والاعتماد والصرف بعد نهاية كل دورة. طلبات الشحن خارج الحساب.','incentive-settings':'الباقات ونسبها ومبالغها، وخطط الكباتن الخاصة، وتفعيل الحوافز لدورة شهر من لحظة التفعيل.',rewards:'الأرصدة السالبة، طلبات القبض، قواعد القبض وحصص المديرة والنائبة.',goals:'تصميم طريق الإنجاز، وتثبيت قواعده قبل إطلاقه.',points:'النقاط المكتسبة والمستبدلة والمنتهية، ضمن برنامج واضح.',investments:'محافظ الاستثمار والإيداعات والمشاركات والتسويات. كل مبلغ هنا قرار الخادم.',activity:'من نفّذ التغيير، ومتى، وعلى أي سجل.',settings:'قواعد مشتركة للوحة وجميع التطبيقات.'};
 const actions={pickups:button('قواعد القبض','edit','earn-settings','secondary','sliders-horizontal'),stock:button('مستودع جديد','edit','warehouse','primary','plus'),catalogue:button('إعلانات التطبيقات','marketer-home-cards','','secondary','image')+button('صنف جديد','edit','category','secondary','plus')+button('منتج جديد','edit','new-product','primary','plus'),teams:button('فريق جديد','edit','team','primary','plus'),coverage:button('محافظة جديدة','edit','province','secondary','plus')+button('منطقة جديدة','new-area','','primary','plus'),settings:button('تخصيص المظهر','appearance','','secondary','sliders-horizontal')};
 const text=s.route==='home'?(s.synced?'آخر تحديث '+E(date(s.synced)):'جارٍ تحميل البيانات…'):peerAll?'المناقلات والتحويلات المالية المطابقة لحالة المتابعة.':s.route==='teams'&&!compact()&&teamsLine?.(s)||descriptions[s.route];
 // On a phone the bar above names the section, so its list starts higher: what the section is for waits on one line.
 const brief=s.route!=='home'&&compact(),about=brief?text?`<details class="page-about"><summary><span>${text}</span>${icon('caret-down')}</summary></details>`:'':`<p>${text}${up?.caption?' '+E(up.caption):''}</p>`;
 return `<div class="page-heading${brief?' is-phone':''}${LISTS.has(s.route)?' is-list':''}"><div><div class="eyebrow">NATURECARE / ${s.route==='home'?'WORKSPACE':s.route.toUpperCase()}</div><h1>${peerAll?'عمليات بين الكباتن':r[1]}</h1>${about}</div><div class="heading-actions">${up?.action||''}${actions[s.route]||''}</div></div>`;
}
export function catalogue(s){const d=s.data,cat=s.filters.category||'',rows=d.products.filter(p=>matches(s.query,p.name)&&(!cat||p.category_id===cat));
 return `<div class="catalogue-stats"><span>${icon('leaf')} ${counted(d.products.length,'منتج','',{mark:v=>`<b>${v}</b>`})}</span><span><i class="live-dot"></i>المنشور للتطبيق <b>${N(d.products.filter(p=>p.app_published).length)}</b></span><span>${icon('image')} صور متعددة · فيديو · 360°</span></div><div class="toolbar catalogue-toolbar">${search(s.query,'البحث باسم المنتج…')}${control('الصنف','category',[['','كل الأصناف'],...d.categories.map(c=>[c.id,c.name])],cat)}</div><div class="category-chips">${d.categories.map(c=>`<div class="category-chip">${button(c.name+(c.active?'':' · متوقف'),'category-filter',c.id,cat===c.id?'selected':'plain')}${button('تعديل '+c.name,'edit','category:'+c.id,'icon-button','pencil-simple')}</div>`).join('')}</div>
 <section class="product-grid">${rows.map((p,index)=>{const media=d.media.filter(m=>m.product_id===p.id),im=media.find(m=>m.kind==='image');return `<article class="product-card" style="--index:${Math.min(index,6)}"><button type="button" class="product-image" data-action="product" data-value="${p.id}" aria-label="معرض ${E(p.name)}">${im?`<img decoding="async" src="${E(im.url)}" alt="${E(im.alt||p.name)}" loading="lazy" referrerpolicy="no-referrer">`:`<span class="product-placeholder">${icon('leaf')}</span>`}${badge(p.app_published?'منشور':'مسودة',p.app_published?'green':'gray')}<span class="media-pill">${icon('stack')}${N(media.length)}</span></button><div class="product-content"><small>${E(lookup(d.categories,p.category_id,'دون صنف'))}</small><h2>${E(p.name)}</h2><div class="product-pricing"><strong>${M(p.price)}</strong><small>سعر الإدارة</small></div><div class="product-meta"><span>ربح المسوّقة</span><b>حسب شريحة السعر</b></div><div class="product-actions">${button('ملف المنتج','edit','product:'+p.id,'secondary','pencil-simple')}</div></div></article>`;}).join('')||empty('لا منتجات بعد','يلزم إضافة الأصناف وملفات المنتجات، ثم مراجعة جاهزيتها للنشر.','new-product','منتج جديد','leaf')}</section>`;
}
export function coverage(s) {
  const d = s.data, config = s.coverageOptions;
  const {province='', coverageType='', coverageDay='', company='', gaps=false} = s.filters;
  const areas = config?.areas ?? d.areas;
  const listed = areas.map(area => ({area, type: coverageMode(area), issue: coverageIssue(area, d, config)}));
  const rows = listed.filter(({area, type, issue}) =>
    (!province || area.province_id === province) && (!coverageType || coverageType === type) &&
    (!coverageDay || area.delivery_days?.includes(Number(coverageDay))) &&
    (!company || area.shipping_company_id === company) && (!gaps || (area.active && issue)) &&
    matches(s.query, area.name, area.coverage_city, area.coverage_route, area.delivery_note,
      lookup(d.provinces, area.province_id), lookup(config?.companies ?? [], area.shipping_company_id || area.delivery_partner_id)));
  const provinces = d.provinces.map(p => `<div class="province-row">${button(config?.shipping_only_provinces?.includes(p.id) ? p.name+' · شحن فقط' : p.name, 'province-filter', p.id, province === p.id ? 'selected' : 'plain')}
    ${button('تعديل ' + p.name, 'edit', 'province:' + p.id, 'icon-button', 'pencil-simple')}</div>`).join('');
  const cards = rows.map(({area, type, issue}) => {
    const ship = type === 'shipping', captain = d.captains.find(c => c.id === area.captain_id);
    const companyName = lookup(config?.companies ?? [], area.shipping_company_id || area.delivery_partner_id, '—');
    const days = coverageWeek.filter(([v])=>area.delivery_days?.includes(Number(v))).map(([,label])=>label);
    const location = [lookup(d.provinces, area.province_id), area.coverage_city, area.coverage_route]
      .filter((name,i,all)=>name && all.indexOf(name)===i).join(' · ');
    const status = !area.active ? badge('موقوفة') : issue ? badge(issue, 'amber') : badge('جاهزة', 'green');
    return `<article class="area-row" data-coverage-type="${type}">
      <span class="round-icon ${ship ? 'blue' : 'green'}">${icon(ship ? 'truck' : 'map-pin')}</span>
      <div class="grow"><h3>${E(area.name)} <small>${E(location)}</small></h3>
        <p>${E(captain?.name || 'لم يُربط كابتن')}${companyName !== '—' ? ' · ' + E(companyName) : ''}</p>
        <div class="coverage-badges">${badge(ship ? 'شحن' : 'توصيل', ship ? 'blue' : 'green')}${status}
          ${days.length ? badge(days.join('، '),'green') : ''}
          ${area.city_only ? badge('مدينة '+area.coverage_city+' فقط','amber') : ''}</div>
        ${area.delivery_note ? `<p>التسليم · ${E(area.delivery_note)}</p>` : ''}
      </div>
      <div class="area-fee"><b>${M(area.delivery_fee)}</b><small>${ship ? 'أجرة الشحن' : 'أجرة التوصيل'}</small></div>
      ${button('تعديل المنطقة', 'edit', 'area:' + area.id, 'icon-button', 'pencil-simple')}
    </article>`;
  }).join('');
  return `<section class="coverage-intro"><span class="round-icon green">${icon('map-pin')}</span>
    ${s.scoped?'':button('إعدادات التوصيل السريع (Express)','express-panel','','secondary','sliders-horizontal')}
    <div><h2>تغطية المناطق</h2><p>الإسناد والأجور لكل منطقة.</p></div>
    ${badge(counted(listed.filter(x => x.area.active && !x.issue).length,'منطقة','جاهز'), 'green')}
    </section>
    ${s.coverageError ? readError(s.coverageError,'coverage-retry') : ''}
    <div class="coverage-layout"><aside class="panel province-list" aria-label="المحافظات">
      ${panelHead('المحافظات', counted(d.provinces.length,'محافظة'))}${button('كل المحافظات','province-filter','','plain')}${provinces}
      ${!d.provinces.length ? empty('لا محافظات بعد', 'تبدأ تغطية الشركة من أول محافظة.', 'edit', 'محافظة جديدة', 'map-pin') : ''}
    </aside><section class="panel">
      <div class="toolbar coverage-toolbar">${search(s.query,'البحث عن منطقة…')}
        ${control('نوع التنفيذ', 'coverageType', [['','كل الأنواع'],['delivery','توصيل'],['shipping','شحن']],coverageType)}
        ${config?.route_details ? control('يوم التوصيل','coverageDay',[['','كل الأيام'],...coverageWeek],coverageDay) : ''}
        ${button(gaps ? 'إظهار كل الحالات' : 'تحتاج إعدادًا', 'gaps-toggle', '', gaps ? 'selected' : 'secondary')}
        ${areas.length ? button('تعديل مجموعة مناطق', 'coverage-bulk', '', 'secondary', 'sliders-horizontal') : ''}
      </div>
      <div class="area-list"${rows.length?resultOf(rows.length,'منطقة'):''}>${cards || noRows({filtered:!!(province||coverageType||coverageDay||company||gaps||s.query?.trim()),clear:clearButton('list-clear','page'),title:'لا مناطق بعد',text:'المنطقة تحدد الكابتن وأجرة التوصيل لطلباتها.',icon:'map-pin'})}</div>
    </section></div>`;
}
// Delivered orders of the last 30 days by payment method: what the company is owed, the delivery wages (door fees
// included) and what customers paid in cash or Sham Cash. The accounting rules do not change with the method.
function paymentStatsPanel(p){
 const r=p?.result&&Array.isArray(p.result.methods)&&p.result.totals?p.result:null;
 if(p?.error)return `<section class="panel payment-stats" data-testid="payment-stats">${readError(p.error,'payment-stats-retry')}</section>`;
 if(!r)return p?.loading&&!p?.result?'<section class="panel payment-stats" aria-busy="true"><div class="skeleton-card"><span></span><span></span></div></section>':'';
 const methods=r.methods.map(m=>`<tr data-method="${E(m.method)}"><td><b>${E(m.label)}</b></td><td>${N(m.orders)}</td><td>${M(m.company)}</td><td>${M(m.wages)}${numeric(m.door_fees)?`<small>منها لباب المنزل ${M(m.door_fees)}</small>`:''}</td><td>${M(m.received)}</td><td>${M(m.received_admin||0)}</td></tr>`).join('');
 const captains=(r.captains||[]).map(c=>`<tr><td><b>${E(c.name)}</b></td><td>${N(c.totals.orders)}</td><td>${M(c.totals.cash)}</td><td>${M(c.totals.shamcash)}</td><td>${M(c.totals.wages)}</td><td>${c.awaiting?badge(N(c.awaiting)+' بانتظار الدفع','amber'):'—'}</td></tr>`).join('');
 return `<section class="panel payment-stats" data-testid="payment-stats">${panelHead('طرق الدفع والتوصيل','الطلبات المسلّمة في آخر 30 يومًا. نفصل ما قبضه الكابتن عمّا دُفع للإدارة مباشرة.',r.awaiting?badge(counted(r.awaiting,'طلب')+' بانتظار الدفع المسبق','amber'):'')}
  <section class="metrics three">${metric('نقدًا عند الاستلام',M(r.totals.cash),'ما استلمه الكباتن نقدًا','credit-card')}${metric('شام كاش',M(r.totals.shamcash),'ما استلمه الكباتن عبر شام كاش','wallet')}${metric('التوصيل لباب المنزل',counted(r.totals.door_orders,'طلب'),`أجور إضافية ${M(r.totals.door_fees)} ضمن أجور الكباتن`,'truck')}</section>
  <div class="table-scroll" role="region" aria-label="طرق الدفع والتوصيل" tabindex="0"><table><thead><tr><th>طريقة الدفع</th><th>الطلبات</th><th>للإدارة</th><th>أجور التوصيل</th><th>قبضه الكابتن</th><th>مباشرةً للإدارة</th></tr></thead><tbody>${methods}</tbody>
  <tfoot><tr><td><b>المجموع</b></td><td>${N(r.totals.orders)}</td><td>${M(r.totals.company)}</td><td>${M(r.totals.wages)}</td><td>${M(r.totals.received)}</td><td>${M(r.totals.received_admin||0)}</td></tr></tfoot></table></div>
  ${captains?`<details class="payment-captains"><summary>حسب الكابتن (${N(r.captains.length)})</summary><div class="table-scroll" role="region" aria-label="الدفع حسب الكابتن" tabindex="0"><table><thead><tr><th>الكابتن</th><th>الطلبات</th><th>نقدًا</th><th>شام كاش</th><th>أجوره</th><th>الدفع المسبق</th></tr></thead><tbody>${captains}</tbody></table></div></details>`:''}</section>`;
}
// A captain who runs shipping areas owes two balances (owner, 5 December 2026): delivery orders and shipping orders.
const shippingPart=b=>numeric(b.shipping_balance);
// Declared payments and expenses still waiting in «تأكيد الدفعات والمصاريف»: a receipt from him waits for them.
const pendingNote=(s,id)=>{const p=s?.captainRequests?.pendingBy?.[id];return p&&Number(p.count)?`<small class="creq-pending-tag">${icon('check-circle')}<span>${counted(p.count,'طلب')} قيد التأكيد · ${M(p.total)}</span></small>`:'';};
const scopeNote=b=>shippingPart(b)?`<small class="scope-split">التوصيل ${M(numeric(b.balance)-shippingPart(b))} · الشحن ${M(shippingPart(b))}</small>`:'';
const scopeTag=p=>p.scope==='shipping'?' · رصيد الشحن':'';
// Phones show the captains' balances as cards; console-app redraws when the width crosses the breakpoint.
export const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
function financeCards(rows,name,s){
 return `<div class="record-cards">${rows.map(b=>{const balance=numeric(b.balance);return `<button type="button" class="record-card" data-action="finance-captain" data-value="${E(b.captain_id)}" data-finance-row="${E(b.captain_id)}">
  <span class="record-card-top"><span class="record-card-title">${E(name(b))}</span>${balance>0?badge('عليه مبلغ','amber'):balance<0?badge('له رصيد','blue'):badge('مسدَّد','green')}</span>
  <span class="record-card-foot"><b class="amount">${balance<0?M(-balance)+' لصالح الكابتن':M(balance)}</b><small>مستلم ${M(b.paid_total)}</small></span>${scopeNote(b)}${pendingNote(s,b.captain_id)}
 </button>`;}).join('')}</div>`;
}
// One captain's account: what the balance is made of, the payments received, and receiving the next one.
// console-app rereads the balances when the sheet opens: while it reads (loading) the sheet shows no figure and no
// «استلام دفعة», and a failed read (error) offers a retry instead of old figures. Every state marks its body with the
// captain's id, so console-app repaints the account only while the open sheet still shows it.
export function captainAccountSheet(s,id,{loading=false,error=''}={}){
 const {balances,payments,captains}=s.data,b=balances.find(x=>x.captain_id===id),mark=`data-captain-account="${E(id)}"`;
 const name=b?.name||lookup(captains,id),head=`<header class="sheet-head" role="presentation"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">${E(name)}</h2><p>كشف حساب الكابتن</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const done=`<footer class="sheet-footer" role="presentation">${button('إغلاق','close','','secondary')}</footer>`;
 if(loading)return `${head}<div class="sheet-body" ${mark} aria-busy="true"><div class="account-loading" role="status"><span>جارٍ تحديث كشف الحساب…</span><i></i></div><div class="skeleton-card account-wait"><span></span><span></span><span></span></div></div>${done}`;
 if(error)return `${head}<div class="sheet-body" ${mark}><section class="error-panel" role="alert"><h2>تعذّر تحديث كشف الحساب</h2><p>${E(error)}</p>${button('إعادة المحاولة','finance-captain',id,'primary','arrows-clockwise')}</section></div>${done}`;
 if(!b)return `${head}<div class="sheet-body" ${mark}>${empty('لا يوجد حساب لهذا الكابتن','يلزم تحديث كشف أرصدة الكباتن ثم إعادة فتحه.','','','wallet')}</div>`;
 const balance=numeric(b.balance),mine=payments.filter(p=>p.captain_id===id);
 const fact=(label,value)=>`<div><dt>${E(label)}</dt><dd>${value}</dd></div>`;
 const extra=[numeric(b.wallet_fees_total)&&fact('أجور طلبات مدفوعة من الرصيد',M(b.wallet_fees_total)),numeric(b.peer_net)&&fact('صافي التحويلات المالية بين الكباتن',change(b.peer_net,'ل.س')),numeric(b.invest_deposits_total)&&fact('منها إيداعات محافظ الاستثمار',M(b.invest_deposits_total))].filter(Boolean).join('');
 return `${head}<div class="sheet-body" ${mark}>
  ${(!s.routes||s.routes.some(([key])=>key==='staff'))?button('ملف الكابتن','directory-profile','captain~'+id,'text','users-three'):''}
  <div class="account-balance${balance>0?' due':''}"><span>${balance<0?'رصيد لصالح الكابتن':'المبلغ المطلوب منه'}</span><strong class="amount">${M(Math.abs(balance))}</strong></div>
  ${pendingNote(s,id)?`<p class="creq-account-note">${pendingNote(s,id)}<span>تُعرض عليك عند «استلام دفعة» لتعتمدها أو ترفضها أولًا.</span></p>`:''}<dl class="transfer-facts">${shippingPart(b)?fact('رصيد التوصيل',M(balance-shippingPart(b)))+fact('رصيد الشحن',M(shippingPart(b))):''}${fact('المستحق عن الطلبات المسلّمة',M(b.delivered_total))}${fact('الدفعات المستلمة',M(b.paid_total))}${extra}</dl>
  <section class="detail-block"><h3>دفعاته بين آخر 100 دفعة</h3><div class="list">${mine.map(p=>`<article class="list-row"><span class="round-icon ${p.kind==='wallet_fee'?'blue':'green'}">${icon(p.kind==='wallet_fee'?'truck':'credit-card')}</span><div class="grow"><h3>${p.kind==='wallet_fee'?'أجرة طلب مدفوع من الرصيد':E(p.note||'دفعة مستلمة')}</h3><p>${date(p.created_at)}${scopeTag(p)}</p></div><b class="amount">${M(p.amount)}</b></article>`).join('')||empty('لا دفعات له بين آخر 100 دفعة','تظهر الدفعة هنا بعد تسجيل استلامها.','','','wallet')}</div></section>
 </div>${recordBar({next:balance>0&&!s.error&&!s.loading?button('استلام دفعة','edit','payment:'+id,'primary','credit-card'):''}).footer}`;
}
import {financeSubtotal} from './console-daily-tables.js';
import {heads} from './console-sort.js';
import {contactLine} from './console-contact.js';
import {recordBar} from './console-record-bar.js';
import {onPhone,phoneTools,phoneSearch,phoneFilters,clearFilters,phoneCard,phoneCards,phoneStrip,quietHead,foldHead} from './console-phone-lists.js';
export function finance(s){
 const {balances,payments,captains}=s.data;
 const due=balances.reduce((sum,b)=>sum+Math.max(0,numeric(b.balance)),0);
 const paid=balances.reduce((sum,b)=>sum+numeric(b.paid_total),0);
 const name=b=>b.name||lookup(captains,b.captain_id);
 const found=balances.filter(b=>(!s.filters?.due||numeric(b.balance)>0)&&matches(s.query,name(b))).sort((a,b)=>numeric(b.balance)-numeric(a.balance)||name(a).localeCompare(name(b),'ar'));
 const rows=s.sorts?.arrange('finance',found,{name,due:b=>numeric(b.balance),delivered:b=>numeric(b.delivered_total),paid:b=>numeric(b.paid_total)},b=>b.captain_id)||found,th=heads(s,'finance');
 const statement=rows.map(b=>{
  const balance=numeric(b.balance);
  const action=balance>0&&!s.error&&!s.loading?button('استلام دفعة','edit','payment:'+b.captain_id,'secondary','credit-card'):'';
  const owed=balance<0?M(-balance)+' لصالح الكابتن':M(balance);
  const fees=numeric(b.wallet_fees_total)?`<small>أجور طلبات مدفوعة من الرصيد ${M(b.wallet_fees_total)}</small>`:'';
  // The balance includes cash moved between captains; show it so the row reconciles with delivered minus paid.
  const peer=numeric(b.peer_net)?`<small>صافي التحويلات المالية بين الكباتن ${change(b.peer_net,'ل.س')}</small>`:'';
  // Investment wallet deposits this captain received in cash (net of corrections): already inside the balance, and
  // shown as its own figure only when there are any (docs/investment/server-contract.md, 5.0).
  const invest=numeric(b.invest_deposits_total)?`<small class="inv-custody-note">منها إيداعات محافظ الاستثمار ${amount(b.invest_deposits_total)}</small>`:'';
  return `<tr data-finance-row="${E(b.captain_id)}"><td><button type="button" class="button text" data-action="finance-captain" data-value="${E(b.captain_id)}" aria-label="كشف حساب ${E(name(b))}"><b>${E(name(b))}</b></button></td><td><strong class="amount">${owed}</strong>${scopeNote(b)}${pendingNote(s,b.captain_id)}${peer}${invest}</td><td>${M(b.delivered_total)}</td><td>${M(b.paid_total)}${fees}</td><td>${action}</td></tr>`;
 }).join('');
 return `${onPhone()?phoneStrip([['المطلوب من الكباتن',M(due)],['الدفعات المستلمة',M(paid)],['عدد الكباتن',N(balances.length)]]):`<section class="metrics three">${metric('إجمالي المطلوب من الكباتن',M(due),'مجموع المبالغ المتبقية على الكباتن','wallet')}${metric('إجمالي الدفعات المستلمة',M(paid),'من كامل كشف الحسابات','credit-card')}${metric('عدد الكباتن',N(balances.length),'بما فيهم أصحاب الأرصدة الصفرية','truck')}</section>`}
 <section class="panel">${quietHead('كشف أرصدة الكباتن')}<div class="toolbar">${search(s.query,'البحث باسم الكابتن…')}</div>
 ${(s.filters?.due || s.query?.trim())&&rows.length?financeSubtotal(rows):''}
 ${rows.length?`<div${resultOf(rows.length,'كابتن')}>`+(compact()?financeCards(rows,name,s):`<div class="table-scroll"><table class="finance-table"><thead><tr>${th('name','الكابتن')}${th('due','المبلغ المطلوب منه')}${th('delivered','المستحق عن الطلبات المسلّمة')}${th('paid','الدفعات المستلمة')}<th>التسديد</th></tr></thead><tbody>${statement}</tbody></table></div>`)+'</div>':noRows({filtered:!!(s.query?.trim()||s.filters?.due),clear:clearButton('list-clear','page'),title:'لا أرصدة بعد',text:'يظهر هنا حساب كل كابتن توصيل.',icon:'wallet'})}</section>
 ${paymentStatsPanel(s.paymentStats)}
 <section class="panel">${panelHead('آخر الدفعات المستلمة','آخر 100 دفعة بحسب تاريخ الاستلام.')}<div class="list">${payments.map(p=>p.kind==='wallet_fee'?`<article class="list-row"><span class="round-icon blue">${icon('truck')}</span><div class="grow"><h3>${E(lookup(captains,p.captain_id))} · أجرة طلب مدفوع من الرصيد</h3><p>${date(p.created_at)} · خُصمت من المستحق على الكابتن؛ ليست دفعة نقدية</p></div><b class="amount">${M(p.amount)}</b></article>`:`<article class="list-row"><span class="round-icon green">${icon('credit-card')}</span><div class="grow"><h3>${E(lookup(captains,p.captain_id))}</h3><p>${date(p.created_at)} · ${E(p.note||'دفعة مستلمة')}${scopeTag(p)}</p></div><b class="amount">${M(p.amount)}</b></article>`).join('')||empty('لا دفعات مستلمة بعد','تظهر الدفعة هنا بعد تسجيل استلامها.','','','wallet')}</div></section>`;
}
const PICKUP_STATUS = {
 pending: ['قيد الانتظار', 'amber'], paid: ['تم الصرف', 'green'], rejected: ['مرفوض', 'red']
};
const PICKUP_STAGE = {
 in_progress: 'قيد التوصيل', no_answer: 'لم يتم الرد', closed: 'مغلق', other: 'ملاحظة من الكابتن'
};
function pickupState(request) {
 if (request.cancelled_by_owner) return ['ملغى', 'gray'];
 if (request.status === 'pending') {
  return [PICKUP_STAGE[request.stage] || (request.captain ? 'بانتظار التنفيذ' : 'بانتظار الإسناد'), 'amber'];
 }
 return PICKUP_STATUS[request.status] || ['حالة غير متاحة', 'gray'];
}
function pickupAssignee(request) {
 if (request.captain) return 'الكابتن ' + request.captain;
 if (request.status === 'pending') return 'بانتظار الإسناد';
 return request.status === 'paid' ? 'صُرف من المكتب' : '—';
}
// Whether it waits for the administration, or for the captain who is on his way with it.
export const pickupWaits = request => !(request.captain || request.captain_id) || ['no_answer', 'closed', 'other'].includes(request.stage);
// What the request waits for from the administration: a captain, or another one when hers could not hand it over. While he is on
// his way it waits for him: only his own delivery lowers his custody, so handing it over is no green step of the administration.
// lead: his cash is short, so another captain is what it asks for (console-pickup-cash.js).
function pickupBar(request, disabled, lead) {
 if (disabled || request.status !== 'pending') return recordBar();
 const waits = lead || pickupWaits(request);
 const assign = button(request.captain ? 'إعادة الإسناد' : 'إسناد لكابتن', 'edit', 'earn-assign:' + request.id, waits ? 'primary' : 'secondary', 'truck');
 return recordBar({ next: waits ? assign : '', others: [waits ? '' : assign,
  button('صرف من المكتب', 'earn-wd', request.id + ':paid'), button('رفض الطلب', 'earn-wd', request.id + ':reject')] });
}
const PICKUP_FILTERS = [['', 'الكل'], ['pending', 'قيد المتابعة'], ['unassigned', 'بانتظار الإسناد'], ['short', 'نقد لا يكفي'],
 ['paid', 'المصروفة'], ['rejected', 'المرفوضة'], ['cancelled', 'الملغاة']];
function pickupMatches(request, filters, cash) {
 let statusMatches = !filters.status || request.status === filters.status && !request.cancelled_by_owner;
 if (filters.status === 'unassigned') statusMatches = request.status === 'pending' && !request.captain_id;
 if (filters.status === 'cancelled') statusMatches = request.cancelled_by_owner;
 if (filters.status === 'short') statusMatches = !!shortState(cash, request);
 return statusMatches && (!filters.captain || request.captain_id === filters.captain)
  && (!filters.province || request.province_id === filters.province);
}
export function pickupPage(state) {
 const pickup = state.pickups || {}, result = pickup.result, all = result?.requests || [];
 const filters = state.filters || {};
 // The server filters by captain, province and status; the same rule runs here so an older database (without the
 // filtered function) and a list still loading after a filter change show only what matches.
 const cash = state.pickupCash, withCash = cashAwaited(cash), blind = filters.status === 'short' && !cash?.result;
 const rows = all.filter(request => pickupMatches(request, filters, cash)
  && matches(state.query, request.request_no, request.name, request.recipient_name,
   request.recipient_phone, request.phone, request.area, request.captain));
 const counts = result?.counts;
 const unpaid = all.filter(request => request.status === 'pending' && pickupMatches(request, {...filters, status: ''}));
 const sum = key => unpaid.reduce((total, request) => total + numeric(request[key]), 0);
 const pendingCount = counts ? counts.pending : unpaid.length, held = counts ? counts.pending_amount : sum('amount');
 const net = counts ? counts.pending_net : sum('net');
 const captains = result?.filter_captains || result?.captains || [], provinces = result?.provinces || [];
 const scope = [filters.captain && 'الكابتن ' + (captains.find(c => c.id === filters.captain)?.name || ''),
  filters.province && 'محافظة ' + (provinces.find(p => p.id === filters.province)?.name || '')].filter(Boolean).join(' · ');
 // The filter of the short ones holds every one of the server's answer; a count that is not known is never a zero.
 const echo = result?.filters;
 const whole = !!result && !pickup.loading && !pickup.error && !(Number(result.total) > all.length)
  && (!echo || ['', 'pending'].includes(echo.status || '') && (!echo.province || echo.province === filters.province) && (!echo.captain || echo.captain === filters.captain));
 const shorts = withCash ? shortCount(cash, filters, all, whole) ?? '—' : null;
 const tabs = `<div class="segmented pickup-status-tabs" role="tablist" aria-label="حالة طلب القبض">${PICKUP_FILTERS.filter(([key]) => key !== 'short' || withCash).map(([key, label]) => {
  const n = key === 'short' ? shorts : counts ? counts[key || 'all'] : null, on = (filters.status || '') === key;
  return `<button type="button" role="tab" aria-selected="${on}" class="button secondary ${on ? 'selected' : ''}" data-action="pickup-status" data-value="${key}"><span>${E(label)}</span>${n == null ? '' : `<b class="count-label">${n === '—' ? n : N(n)}</b>`}</button>`;
 }).join('')}</div>`;
 const active = filters.status || filters.captain || filters.province || state.query;
 // The queue itself, with nothing else that narrows it: when it is empty its tasks are done, not hidden.
 const ending = filters.status === 'pending' && !filters.captain && !filters.province && !state.query;
 if (counts && !filters.captain && !filters.province) tasksLeft('pickups', counts.pending);
 const phone = onPhone(), choices = `${control('كابتن القبض', 'captain', [['', 'كل الكباتن'], ...captains.map(c => [c.id, c.name + (c.active === false ? ' · غير فعّال' : '')])], filters.captain)}
  ${control('محافظة القبض', 'province', [['', 'كل المحافظات'], ...provinces.map(p => [p.id, p.name])], filters.province)}`;
 const controls = phone ? `${tabs}${phoneTools(phoneSearch('data-page-search', state.query, 'البحث برقم القبض أو المستلم أو الموبايل'),
   phoneFilters('pickup-filters', choices, {active: [filters.captain, filters.province].filter(Boolean).length, clear: clearFilters('pickups-clear')}),
   button('تحديث القبض', 'pickups-refresh', '', 'icon-button', 'arrows-clockwise'))}`
  : `<div class="pickup-filters">${tabs}<div class="toolbar pickup-toolbar">
  ${search(state.query, 'البحث برقم القبض أو المستلم أو الموبايل…')}
  ${choices}
 </div></div>`;
 const error = pickup.error ? readError(pickup.error, 'pickups-refresh') : '';
 // Before the first answer the figures are unknown, not zero.
 const known = value => result ? value : pickup.error ? '—' : '…';
 const legacy = result?.history_unavailable ? `<p class="info-note" role="status">
  تظهر الطلبات المعلّقة المتاحة. يحتاج سجل الطلبات السابقة إلى تحديث خدمة القبض.</p>` : '';
 const loading = pickup.loading ? result ? '<p class="pickup-loading" role="status" aria-live="polite">جارٍ تحديث طلبات القبض…</p>' : waiting('جارٍ تحميل طلبات القبض', {row: 92, head: 0, card: 118}) : '';
 // The server total counts only when the answer was filtered the way the page is now (an older database ignores them).
 const sameFilters = echo && (echo.captain || '') === (filters.captain || '')
  && (echo.province || '') === (filters.province || '') && (echo.status || '') === (filters.status || '');
 const total = filters.status === 'short' ? Number(shorts) : sameFilters ? Number(result.total) : NaN;
 const shown = result && !pickup.loading && !blind ? `<p class="pickup-count"${rows.length ? resultOf(Number.isFinite(total) && !state.query ? total : rows.length, 'طلب') : ''}>${Number.isFinite(total) && total > rows.length && !state.query
  ? `يعرض أحدث ${N(rows.length)} من ${counted(total,'طلب','مطابق',{after:true})}`
  : counted(rows.length,'طلب',active ? 'مطابق' : '')}${scope ? ' · ' + E(scope) : ''}</p>` : '';
 const marked = request => shortMark(cash, request), no = request => request.request_no ? `<bdi dir="ltr">#${E(request.request_no)}</bdi>` : '—';
 // The dot goes to the next line with what follows it.
 const dot = ' ·\u00a0';
 const list = rows.length ? phone ? phoneCards(rows.map(request => phoneCard({action: 'pickup-details', value: request.id, attrs: `data-pickup-row="${E(request.id)}"`,
   title: request.recipient_name || request.name, tag: badge(...pickupState(request)),
   lines: [{html: no(request) + dot + date(request.requested_at)}, [[request.province, request.area].filter(Boolean).join('، ') || 'بلا منطقة', pickupAssignee(request)].join(dot)],
   amount: E(M(request.amount)), side: `الصافي ${E(M(request.net ?? request.amount))}`, flags: marked(request)})), 'طلبات القبض')
  : `<div class="list">${rows.map(request => `
  <article class="list-row pickup-row"${withCash ? ` data-pickup-row="${E(request.id)}"` : ''}>
   <span class="round-icon ${pickupState(request)[1]}">${icon('wallet')}</span>
   <div class="grow">
    <h3>طلب قبض ${no(request)} · ${E(request.recipient_name || request.name)}</h3>
    <p>${badge(...pickupState(request))}${dot}${date(request.requested_at)}${dot}${E([request.province, request.area].filter(Boolean).join(dot) || 'بلا منطقة')} ${marked(request)}</p>
    <p>${E(pickupAssignee(request))} · الصافي ${M(request.net ?? request.amount)} · الأجرة ${M(request.fee || 0)}</p>
   </div>
   <strong class="amount">${M(request.amount)}</strong>
   ${button('تفاصيل طلب القبض', 'pickup-details', request.id, 'secondary', 'arrow-left')}
  </article>`).join('')}</div>` : result && !pickup.loading && !pickup.error && !blind
   ? ending ? empty('لا طلبات قبض قيد المتابعة', 'تظهر هنا طلبات القبض بعد إرسالها من التطبيقات.', '', '', queueMark('pickups', 'wallet'))
   : noRows({filtered: !!active, clear: clearButton('pickups-clear'), title: 'لا طلبات قبض بعد', text: 'تظهر هنا طلبات القبض بعد إرسالها من التطبيقات.', icon: 'wallet'}) : '';
 // What is said about the cash stands beside the count, where nothing has to move for it.
 const told = !withCash ? '' : cash.error ? cashLine(cash) : blind && !pickup.loading && !pickup.error ? '<p class="pc-wait" role="status">جارٍ قراءة النقد…</p>' : '';
 const line = told && shown ? `<div class="pc-count">${shown}${told}</div>` : shown + told;
 return `${phone ? phoneStrip([['قيد المتابعة', known(counted(pendingCount, 'طلب')), scope], ['المبلغ المحجوز', known(M(held))], ['صافي التسليم', known(M(net))]]) : `<section class="metrics three">
  ${metric('طلبات قيد المتابعة', known(N(pendingCount)), scope || 'كل الكباتن والمحافظات', 'wallet')}
  ${metric('كامل المبلغ المحجوز', known(M(held)), 'للطلبات قيد المتابعة', 'wallet')}
  ${metric('صافي التسليم', known(M(net)), 'بعد أجرة القبض المحفوظة', 'credit-card')}
 </section>`}<section class="panel" aria-busy="${!!pickup.loading}">
  ${listHead('سجل طلبات القبض', 'الفلاتر تبحث في كامل السجل على الخادم، ويُعرض أحدث 300 طلب مطابق مع إيصالات الصرف.', phone ? '' : button('تحديث القبض', 'pickups-refresh', '', 'secondary', 'arrows-clockwise'))}
  ${controls}${error}${legacy}${loading}${all.some(request => request.status === 'pending' && pickupWaits(request)) ? decideRow('pickup', line || undefined) : line}${list}
 </section>`;
}
// The facts of a request, in its own window and in the queue of decisions (console-decisions.js).
export function pickupFacts(request) {
 const field = (label, value) => `<div><dt>${E(label)}</dt><dd>${E(value || '—')}</dd></div>`;
 const complete = request.status === 'paid', closed = ['rejected', 'cancelled'].includes(request.status);
 // The money first: a decision is about it, and on a small phone the rest is scrolled to.
 return `<dl class="transfer-facts">
   ${field('كامل المبلغ', M(request.amount))}
   ${field('أجرة القبض المحفوظة', M(request.fee || 0))}
   ${field(complete ? 'صافي الاستلام' : closed ? 'الصافي' : 'الصافي عند التسليم', M(request.net ?? request.amount))}
   ${field('المستلم', request.recipient_name || request.name)}
   <div><dt>رقم التواصل</dt><dd>${contactLine(request.recipient_phone || request.phone, request.recipient_name || request.name) || '—'}</dd></div>
   ${field('المحافظة والمنطقة', [request.province, request.area].filter(Boolean).join(' · '))}
   ${field('الإسناد', pickupAssignee(request))}
   ${field('تاريخ الطلب', date(request.requested_at))}
   ${request.decided_at ? field('تاريخ القرار', date(request.decided_at)) : ''}
   ${request.recipient_note ? field('ملاحظة المستلم', request.recipient_note) : ''}
   ${request.stage_note ? field('ملاحظة الكابتن', request.stage_note) : ''}
   ${request.note ? field('سبب القرار', request.note) : ''}
   ${complete && request.custody_before != null ? field('عهدة الكابتن قبل الصرف', M(request.custody_before)) + field('عهدة الكابتن بعد الصرف', M(request.custody_after)) : ''}
  </dl>`;
}
// cash: what is known of the captain's cash; write: the account may assign; gone: a list that was read since does not have
// it, so what it says may be old and nothing is decided from it.
export function pickupSheet(request, {disabled = false, cash = null, write = true, gone = false} = {}) {
 const events = Array.isArray(request.events) ? request.events : [];
 const complete = request.status === 'paid', lead = !gone && cashShown(cash) && !!shortState(cash, request) && write && !disabled;
 const note = gone ? `<p class="pc-note is-gone" role="status">${icon('info')}<span>تغيّر هذا الطلب أو لم يعد ضمن القائمة.</span></p>` : cashShown(cash) ? cashNote(cash, request) : '';
 return `<header class="sheet-head">
  <div><h2 id="sheet-title">${complete ? 'إيصال طلب القبض' : 'طلب القبض'} ${request.request_no ? `<bdi dir="ltr">#${E(request.request_no)}</bdi>` : ''}</h2><p>${E(request.name)}</p></div>
  ${button('إغلاق', 'close', '', 'icon-button', 'x')}
 </header><div class="sheet-body">
  ${gone ? '' : badge(...pickupState(request))}${note}
  ${pickupFacts(request)}
  ${events.length ? `<section><h3>متابعة الطلب</h3>${events.map(event => `
   <p>${date(event.at || event.created_at)} · ${E(event.label || event.kind || event.event || 'تحديث الطلب')}${event.note ? ' · ' + E(event.note) : ''}</p>`).join('')}
  </section>` : ''}
 </div>${gone ? recordBar().footer : pickupBar(request, disabled, lead).footer}`;
}

// Balance-purchase offers live in the offers engine since 20261207140000 (docs/offers-basket.ar.md): this panel only
// points there, for an account that can read the catalogue.
function offersPanel(s){
 const can=!s.scoped||!!s.permissions?.get?.('catalogue');
 return `<section class="panel">${panelHead('عروض الشراء من الرصيد','صارت في صفحة العروض مع بقية العروض: حد للسلة يعطي خصمًا أو توصيلًا مجانيًا أو هدية، أو خصم كمية على منتج، بقناة «الشراء من الرصيد». تتحمل الشركة الخصم، ولا تتغير حصص أحد ولا أجرة الكابتن.',can?button('فتح العروض','open-offers','','secondary','arrow-left'):'')}</section>`;
}

const ROLE_NAMES={marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة'};
function rewards(s){
 const e=s.data.earnings||{},cfg=e.settings||{},totals=e.totals||{};
 const settings=`<section class="panel">${panelHead('قواعد القبض والحصص','تنعكس على التطبيقات فورًا.',s.error?'':button('تعديل','edit','earn-settings','secondary','sliders-horizontal'))}<div class="padded"><p>${cfg.personal_orders_enabled?badge('الشراء من الرصيد مفعّل','green'):badge('الشراء من الرصيد غير مفعّل','amber')} · ${cfg.enabled?badge('القبض مفعّل','green'):badge('القبض غير مفعّل','amber')} · أقل مبلغ ${amount(cfg.min||0)} · أجرة توصيل القبض ${amount(cfg.fee||0)} للكابتن · حصة المديرة ${N(cfg.manager_rate||0)}% · حصة النائبة ${N(cfg.deputy_rate||0)}% من سعر المنتج في لوحة التحكم قبل أي إضافات</p><p>تُحفظ الحصة مع كل طلب عند إنشائه؛ تغيير النسبة يسري على الطلبات الجديدة فقط، وتبقى الطلبات الحالية والمعلّقة على النسبة التي أُنشئت بها.</p>${cfg.note?`<p>${E(cfg.note)}</p>`:''}</div></section>`;
 const phone=onPhone();
 const negative=(e.negative||[]).length?`<section class="panel">${foldHead('أرصدة سالبة','تغطيها الأرباح اللاحقة؛ لا يُسمح بالقبض حتى يصبح الرصيد موجبًا.')}${phone?phoneCards(e.negative.map(n=>phoneCard({attrs:`data-earn-row="${E(n.id)}"`,title:n.name+' · '+(ROLE_NAMES[n.role]||n.role||''),tag:`<b class="amount">${amount(n.balance,undefined,{kind:'amount'})}</b>`,
   lines:[n.cause&&{short:(n.cause.reason||'')+' · '+date(n.cause.at)}],flags:button('الكشف','earn-statement',n.id,'text')+(s.error?'':button('حسم أو مكافأة','edit','earn-adjust:'+n.id,'text'))})),'أرصدة سالبة'):`<div class="list">${e.negative.map(n=>`<article class="list-row"><span class="round-icon red">${icon('warning-circle')}</span><div class="grow"><h3>${E(n.name)} · ${E(ROLE_NAMES[n.role]||n.role||'')}</h3><p>${n.cause?E(n.cause.reason||'')+' · '+date(n.cause.at):''}</p></div><b class="amount">${M(n.balance)}</b>${button('الكشف','earn-statement',n.id,'text')}${s.error?'':button('حسم أو مكافأة','edit','earn-adjust:'+n.id,'text')}</article>`).join('')}</div>`}</section>`:'';
 const STAGES={in_progress:'الكابتن في الطريق',no_answer:'لم تردّ على الكابتن',closed:'هاتفها مغلق',other:'ملاحظة من الكابتن'};
 const requests=(e.withdrawals||[]).length?`<section class="panel">${foldHead('طلبات القبض','المبلغ الكامل محجوز من الرصيد حتى التسليم أو الرفض. يسلّمه كابتن المنطقة بعد خصم أجرته، أو يُصرف من المكتب.',phone?button('فتح طلبات القبض','route','pickups','icon-button','arrow-left'):'')}${phone?phoneCards(e.withdrawals.map(w=>phoneCard({attrs:`data-earn-row="${E(w.id)}" data-pickup-row="${E(w.id)}"`,title:w.name,tag:w.captain?badge('مع الكابتن '+w.captain,'blue'):badge('بانتظار الإسناد','amber'),
   lines:[{html:`${w.request_no?`<bdi dir="ltr">#${E(w.request_no)}</bdi> · `:''}${date(w.requested_at)}${w.area?' · '+E(w.area):''}`},(w.stage||w.stage_note)&&{short:[w.stage&&(STAGES[w.stage]||w.stage),w.stage_note&&'«'+w.stage_note+'»'].filter(Boolean).join(' · ')}],
   amount:M(w.amount),side:`يُدفع ${M(w.net??w.amount)}`,foot:s.error?'':button('تم الصرف','earn-wd',w.id+':paid','primary')+button(w.captain?'إعادة الإسناد':'إسناد لكابتن','edit','earn-assign:'+w.id,'secondary')+button('رفض','earn-wd',w.id+':reject','secondary')})),'طلبات القبض'):`<div class="list">${e.withdrawals.map(w=>`<article class="list-row" data-pickup-row="${E(w.id)}"><span class="round-icon amber">${icon('wallet')}</span><div class="grow"><h3>${w.request_no?`<bdi dir="ltr">#${E(w.request_no)}</bdi> · `:''}${E(w.name)}</h3><p>${date(w.requested_at)}${w.area?' · '+E(w.area):''} · ${w.captain?'مع الكابتن '+E(w.captain):badge('بانتظار الإسناد','amber')}${w.stage?' · '+E(STAGES[w.stage]||w.stage):''}${w.stage_note?' · «'+E(w.stage_note)+'»':''}</p><p>المستحق للدفع ${M(w.net??w.amount)} · أجرة الكابتن ${M(w.fee||0)} · الرصيد بعد الحجز ${M(w.balance)}</p></div><b class="amount">${M(w.amount)}</b>${s.error?'':button(w.captain?'إعادة الإسناد':'إسناد لكابتن','edit','earn-assign:'+w.id,'secondary')+button('تم الصرف','earn-wd',w.id+':paid','primary')+button('رفض','earn-wd',w.id+':reject','secondary')}</article>`).join('')}</div>`}</section>`:'';
 const people=`<section class="panel">${panelHead('أرصدة الأشخاص','رصيد كل شخص وكشفه والحسم والمكافأة من صفحة المستخدمين.',button('فتح المستخدمين','route','staff','secondary','users-three'))}</section>`;
 const strip=phone?phoneStrip([['الأرصدة الموجبة',M(totals.positive||0),''],['قيد القبض',M(totals.held||0),''],['أرصدة سالبة',N((e.negative||[]).length),'']]):'';
 return `${strip||`<section class="metrics three">${metric('مجموع الأرصدة الموجبة',M(totals.positive||0),'عدد الحسابات: '+N(totals.people||0),'wallet')}${metric('قيد القبض',M(totals.held||0),'طلبات بانتظار الصرف','credit-card')}${metric('أرصدة سالبة',N((e.negative||[]).length),'تحتاج متابعة','warning-circle')}</section>`}${negative}${phone&&requests?'':`<section class="panel">${panelHead('طلبات القبض','السجل والحالات والإيصالات في صفحة مستقلة.',button('فتح طلبات القبض','route','pickups','secondary','arrow-left'))}</section>`}${requests}${settings}${offersPanel(s)}${people}`;
}
const programs={
 goals:{icon:'target',title:'هدف يفهمه الفريق.',description:'يُبنى برنامج الهدف على منتجات محددة، عرض مكافأة، وفترة زمنية واضحة.',steps:[['تحديد المنتجات','المنتجات والكميات المطلوبة للوصول إلى الهدف.'],['ربط المكافأة','العرض أو المكافأة التي تحصل عليها المسوّقة.'],['ضبط الفترة','بداية ونهاية الهدف وإظهار التقدم للفريق.']],questions:['هل الإنجاز يحتسب عند تسليم الطلب أم عند توريد قيمته؟','هل يمكن للمسوّقة الانضمام لأكثر من هدف بنفس المبيعات؟','كيف يؤثر المرتجع أو الإلغاء على الهدف والمكافأة؟']},
};
function goalsPage(s){const ready=!!s.catalogue?.programme;const steps=[['الأساس','اسم الهدف ومعياره، ومنتج أو مجموعة إن لزم.'],['الرقم والفترة','العدد المطلوب، والبداية والنهاية بتوقيت دمشق.'],['الجمهور','كل الفرق أو فريق محدد، مع حدّ مشترك للفائزات.'],['الجائزة','قسيمة بمبلغ ثابت أو نسبة من طلب قادم، أو جائزة عينية.'],['المراجعة','تقدير عدد الفائزات والتكلفة من الطلبات المسلّمة الأخيرة.']];const rules=['يُحتسب الإنجاز عند تسليم الطلب، ويُنقصه المرتجع والإلغاء.','تشارك المشرفة ضمن فريقها الأساسي بمبيعاتها الشخصية فقط. تُطبّق عليها شروط المسوّقات والجوائز نفسها.','تُصدر قسيمة الهدف تلقائيًا مرة واحدة لكل فائزة.','تُستخدم القسيمة مرة واحدة خلال صلاحيتها، وتُضاف قيمتها إلى رصيد الفائزة في كشف حسابها.','كل إصدار واستخدام مسجّل في سجل النشاط.'];return `<section class="program-hero"><div><span class="eyebrow">NATURECARE / GROWTH</span><h2>تقدير تكلفة الهدف قبل نشره.</h2><p>أهداف للمسوّقات ومشرفات الفرق بقسيمة أو جائزة، مع محاكاة النتائج قبل النشر.</p>${ready?`<div class="button-row">${button('إنشاء هدف','goal-wizard','','primary','target')}${button('إدارة الأهداف والقسائم','sales-programme','','secondary','star-four')}</div>`:s.catalogue?.programmeError?button('تعذّر التحقق من بلاس · إعادة المحاولة','refresh','','secondary','arrows-clockwise'):s.catalogue?.programme===false?badge('يتطلب تفعيل NatureCare Plus','amber'):badge('جارٍ التحقق من بلاس…','plain')}</div><span class="program-symbol" aria-hidden="true">${icon('target')}</span></section><div class="program-steps goal-program-steps">${steps.map(([t,c],i)=>`<article class="panel"><span class="step-number">0${i+1}</span><h2>${t}</h2><p>${c}</p></article>`).join('')}</div><section class="panel decision-panel">${panelHead('قواعد الأهداف المعتمدة','ما يطبّقه الخادم على كل هدف وقسيمة.')}<ol>${rules.map(q=>`<li>${q}</li>`).join('')}</ol></section><section class="panel">${panelHead('أهدافي وتحدّي الفريق','هدف شخصي لكل حساب، وتحدٍّ تموّله المشرفة لفريقها: مفاتيح التشغيل والقرارات، وأين كل جائزة.',button('فتح أهدافي وتحدّي الفريق','route','my-goals','secondary','arrow-left'))}</section>`;}
export function program(s){if(s.route==='goals')return goalsPage(s);const p=programs[s.route];return `<section class="program-hero"><div><span class="eyebrow">NATURECARE / GROWTH</span><h2>${p.title}</h2><p>${p.description}</p>${badge('مساحة متطلبات · لم تُفعّل الحسابات','amber')}</div><span class="program-symbol" aria-hidden="true">${icon(p.icon)}</span></section><div class="program-steps">${p.steps.map(([t,c],i)=>`<article class="panel"><span class="step-number">0${i+1}</span><h2>${t}</h2><p>${c}</p></article>`).join('')}</div><section class="panel decision-panel">${panelHead('قواعد نحتاج تثبيتها','هذه الأسئلة ناتجة عن دراسة النظام القديم، ولا تمثل قواعد معتمدة.')}<ol>${p.questions.map(q=>`<li>${q}</li>`).join('')}</ol><div class="info-note">${icon('shield-check')} لا توجد أرصدة أو عوائد افتراضية. يبدأ التنفيذ المالي بعد اعتماد قواعد هذا القسم.</div></section>`;}
export function activity(s){const types={delivery_provinces:'المحافظات',delivery_areas:'المناطق',product_categories:'الأصناف',product_media:'وسائط منتج',products:'المنتجات',commerce_settings:'حدود الأرباح',sales_teams:'الفرق',team_product_margins:'نسب المشرفة',marketer_memberships:'العضويات',app_brand_logos:'شعارات التطبيقات',user_captain:'كابتن توصيل',user_marketer:'مسوّقة',user_supervisor:'مشرفة',user_manager:'مديرة مبيعات',user_deputy:'نائبة'},verbs={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'إزالة'},rows=s.data.audit.filter(a=>matches(s.query,a.entity_name,a.actor_name,types[a.entity_kind]));return `<section class="panel">${panelHead('أثر كل تغيير','آخر 100 حركة في بيانات التجارة. أحداث الطلب داخل تفاصيله.')}<div class="toolbar">${search(s.query,'اسم السجل، المنفذ، أو نوع التغيير…')}</div><div class="activity-list">${rows.map(a=>`<article class="activity-row"><span class="activity-dot">${icon('check')}</span><div class="grow"><h3>${E(verbs[a.action]||a.action)} ${E(types[a.entity_kind]||a.entity_kind)} <b>${E(a.entity_name)}</b></h3><p>${E(a.actor_name)} · ${date(a.created_at)}</p></div></article>`).join('')||noRows({filtered:!!s.query?.trim(),clear:clearButton('list-clear','page'),title:'لا سجلات بعد',text:'تظهر التغييرات بعد أول عملية محفوظة.',icon:'clock-counter-clockwise'})}</div></section>`;}
function captainSettings(d){
 return `<section class="panel">${panelHead('إعدادات الكباتن','مناطق التوصيل التي يغطيها كل كابتن.')}<div class="list">${d.captains.map(c=>
  `<article class="list-row"><div class="grow"><h3>${E(c.name)}</h3><small>${E(lookup(d.warehouses,c.warehouse_id,'بلا مستودع'))}</small></div>${button('المناطق','edit','captain-areas:'+c.id,'secondary','map-pin')}</article>`
 ).join('')||'<p class="padded">لا توجد حسابات كباتن بعد.</p>'}</div></section>`;
}
// Door delivery (20261202150000) and the payment methods of each kind of order (20261202210000): what the marketer app
// offers at checkout. Shipping orders are paid in cash to the company (with its collection fee) or by Sham Cash in
// advance to the administration's code; never by Sham Cash on delivery.
const deliveryMethodNames={cash:'نقدًا عند الاستلام',shamcash_cod:'شام كاش عند الاستلام',shamcash_prepaid:'شام كاش مسبقًا'};
const shippingMethodNames={cash:'نقدًا لشركة الشحن',shamcash_prepaid:'شام كاش مسبقًا'};
const methodList=(list,names)=>{const on=(Array.isArray(list)?list:[]).filter(m=>names[m]);return on.length?on.map(m=>badge(names[m],'green')).join(' '):badge('غير محدد','gray');};
function checkoutSettingsCard(x){
 if(!x||!('door_delivery_enabled' in x))return '';
 const methods='delivery_payment_methods' in x;
 const delivery=methods?x.delivery_payment_methods:(x.shamcash_enabled?['cash','shamcash_cod','shamcash_prepaid']:['cash']);
 return `<section class="panel settings-card checkout-settings" data-testid="checkout-settings"><span class="round-icon blue">${icon('truck')}</span><h2>التوصيل لباب المنزل والدفع</h2>
  <p>خيارات تظهر للمسوّقة عند إتمام الطلب، وتنعكس على الطلب والكابتن ومسؤول الشحن.</p>
  <dl class="detail-grid"><div class="detail-line"><dt>التوصيل لباب المنزل</dt><dd>${x.door_delivery_enabled?badge('متاح · أجرة إضافية '+M(x.door_delivery_fee),'green'):badge('غير متاح','gray')}</dd></div>
  <div class="detail-line"><dt>الدفع في طلبات التوصيل</dt><dd data-testid="delivery-methods">${methodList(delivery,deliveryMethodNames)}</dd></div>
  ${methods?`<div class="detail-line"><dt>الدفع في طلبات الشحن</dt><dd data-testid="shipping-methods">${methodList(x.shipping_payment_methods,shippingMethodNames)}</dd></div>
  <div class="detail-line"><dt>رمز شام كاش لطلبات الشحن</dt><dd>${x.shipping_shamcash_code?`<bdi dir="ltr">${E(x.shipping_shamcash_code)}</bdi>${x.shipping_shamcash_name?' · '+E(x.shipping_shamcash_name):''}`
   :(x.shipping_payment_methods||[]).includes('shamcash_prepaid')?badge('لم يُضف · الدفع المسبق للشحن معطّل','amber'):badge('لم يُضف','gray')}</dd></div>`:''}</dl>
  <div class="card-actions">${button('ضبط التوصيل لباب المنزل','edit','checkout-settings','secondary','sliders-horizontal')}${methods?button('خيارات الدفع','edit','payment-settings','primary','credit-card'):''}</div>
  <p class="caption">رمز شام كاش لكل كابتن من «المستخدمون ← تفاصيل الكابتن» لطلبات التوصيل. رسوم التحصيل في طلبات الشحن النقدية تُحسب على قيمة المنتجات وأجرة الشحن معًا وتُضاف إلى ما يدفعه الزبون. الأجرة الجديدة للطلبات الجديدة فقط.</p></section>`;
}
export function settings(s){const x=s.data.settings;return transitionPage(s)||`${transitionLink(s)}${otpWindowCard(s,icon)}${captainSettings(s.data)}<div class="settings-grid">${checkoutSettingsCard(x)}<section class="panel settings-card"><span class="round-icon green">${icon('sliders-horizontal')}</span><h2>حدود ربح المشرفة</h2><p>حدود النسبة للفرق والمنتجات. تضبط الإدارة أيضًا اقتراحات التسعير لستّ شرائح من سعر الإدارة.</p><div class="limits-value">${x?`${N(x.supervisor_min)}<small>%</small> <span>إلى</span> ${N(x.supervisor_max)}<small>%</small>`:'غير محددة'}</div>${supervisorPresetsSummary(x)}${button('ضبط الحدود والاقتراحات','edit','limits','primary','sliders-horizontal')}<p class="caption">تعديل الإعداد لا يغيّر أسعار وأرباح الطلبات المحفوظة.</p></section><section class="panel settings-card"><span class="round-icon blue">${icon('shield-check')}</span><h2>قرارات موحّدة، تطبيقات مترابطة</h2><ul class="check-list"><li>أسعار الطلب ومصادر الأرباح محفوظة عند الإنشاء.</li><li>قبول المسوّقة من مشرفة فريقها.</li><li>كابتن واحد لكل منطقة، ومستودع محدد للكابتن.</li><li>حجز عند التوصيل، وخصم نهائي عند التسليم.</li></ul></section></div>`;}
/** The files of a section or a window did not come (console-parts.js): asked for again, or the console loaded anew when they are gone. */
export function partFailure(part,again='part-retry'){
 const fault=faultOf(part),anew=button('إعادة التحميل','part-renew','','primary','arrows-clockwise');
 const [title,text,actions]=fault==='renewed'?['صدر تحديث للوحة','ملفات هذا القسم من الإصدار السابق. يلزم تحميل اللوحة من جديد، والسؤال عن غير المحفوظ يسبق ذلك.',anew]
  :fault==='stuck'?['تعذّر تحميل ملفات القسم مرة أخرى','يلزم تحميل اللوحة من جديد لطلبها، والسؤال عن غير المحفوظ يسبق ذلك.',anew+button('إعادة المحاولة',again,'','secondary','arrows-clockwise')]
  :['تعذّر تحميل ملفات القسم','يلزم التحقق من الاتصال. بقية اللوحة تعمل كالمعتاد.',button('إعادة المحاولة',again,'','primary','arrows-clockwise')];
 return `<section class="panel page-failure" role="alert" data-part-failure><span class="round-icon red">${icon('warning-circle')}</span><div><h2>${title}</h2><p>${text}</p><div class="button-row">${actions}</div></div></section>`;
}
// The sections that draw their own heading.
const OWN_HEADING=new Set(['orders','catalogue','points','my-goals','custody-reconciliation','ad-funding','diagnostics','downloads','nature-ai','intros','backups','tsa','telecom']);
/** A section whose files are on their way: its heading, and rows in the place of its list if they take their time. */
function partPage(s){
 const part=partOf(s.route),name=(ROUTES.find(r=>r[0]===s.route)||[,''])[1],head=OWN_HEADING.has(s.route)?`<h1 class="sr-only">${E(name)}</h1>`:pageHeading(s);
 // A newer release: the update offered there keeps her place (console-version.js).
 const fault=faultOf(part);
 return fault?head+(fault==='renewed'?sectionGone():partFailure(part)):`<div data-part-wait="${E(s.route)}">${head}${waiting('جارٍ فتح القسم')}</div>`;
}
export function renderPage(s){if(s.route===EVENING_ROUTE)return '<div data-evening-slot>'+eveningFrame()+'</div>';if(!have(partOf(s.route)))return partPage(s);if(s.route==='custody-reconciliation')return '<div data-custody-audit-slot></div>';if(s.route==='leadership')return pageHeading(s)+'<div class="ld-slot" data-leadership-slot></div>';if(s.route==='profitability')return pageHeading(s)+'<div data-profitability-slot></div>';if(s.route==='financial-statements')return pageHeading(s)+'<div class="finance-statement-layout" data-finance-statement-slot></div>';if(s.scoped&&s.route==='home')return pageHeading(s)+`<section class="panel">${panelHead('قوائم العمل المتاحة')}${passLine(s)}<div class="padded button-row wrap">${s.routes.filter(([id])=>id!=='home').map(([id,label,i])=>button(label,'route',id,'secondary',i)).join('')||'<p class="muted">تظهر القوائم هنا عند منح حسابك صلاحية الوصول إليها.</p>'}</div></section>`;if(s.route==='ad-funding')return '<div data-ad-funding-slot></div>';if(s.route==='diagnostics')return diagnosticsPanel(s.diagnostics);const views={'peer-stock':peerTransferPage,'peer-cash':peerTransferPage,staff:usersPage,training:practiceIntro,home:homePage,orders:ordersPage,catalogue:cataloguePage,teams:teamsPage,coverage,stock:warehouseWorkspace,'invoices':invoiceWorkspace,transfers:transferWorkspace,'wait-supply':waitSupplyPage,shipping:shippingPage,finance,'captain-requests':captainRequestsPage,incentives:incentivesPage,'incentive-settings':incentiveSettingsPage,pickups:pickupPage,followups:followupsPage,decisions:decisionsPage,rounds:roundsPage,versions:versionsPage,rewards,activity:auditPage,settings,goals:program,'my-goals':()=>'<div class="club-slot" data-goals-admin-slot></div>',points:()=>'<div class="club-slot" data-club-slot></div>',investments:investPage};raised=null;const body=(s.error?`<section class="error-panel" role="alert"><h2>تعذّر تحديث البيانات</h2><p>${E(s.error)}</p>${button('إعادة المحاولة','refresh','','primary','arrows-clockwise')}<p>لا تنفذ عمليات اعتماد قبل نجاح التحديث.</p></section>`:'')+(s.loaded||(s.route==='staff'&&s.data.staffLoaded)?views[s.route](s):`<div class="skeleton-grid" aria-label="جارٍ تحميل البيانات" aria-busy="true">${Array.from({length:6},()=>'<div class="skeleton-card"><span></span><span></span><span></span></div>').join('')}</div>`);
 return (['orders','catalogue','points','my-goals'].includes(s.route)?'':pageHeading(s))+body;}
