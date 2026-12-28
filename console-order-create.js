// Administrator order creation by delivery area: on behalf of an approved marketer, or directly.
// Prices, fees, margins and the assigned captain are decided by the server. This module only collects
// the draft, validates the obvious mistakes early and shows the server's quote before anything is created.
import {escapeHTML as E,money as M,number as N,areaReady,clock,weekDate,counted,dayWord} from './console-model.js';
import {icon,button,readError} from './console-views.js';
import {sheetHead} from './console-forms.js';
import {STATUS_META} from './console-orders.js';
import {postponedFlag} from './console-postponed.js';
import {pickerField} from './console-picker.js';
import {normalizeSyrianMobileInput,validateSyrianMobile} from './syrian-mobile.js';

// The number's rule is shared with the marketers' apps, whose words address a woman; the console words it for whoever works in it.
// The mark keeps the plus on the left of its number inside an Arabic sentence.
const TEN='المطلوب 10 أرقام تبدأ بـ 09، أو 9 أرقام بعد \u200e+963.';
const PHONE_PROBLEMS={required:'رقم الموبايل مطلوب.',characters:'رقم الموبايل يحتوي أحرفًا أو رموزًا غير مسموحة؛ المطلوب أرقام فقط.',direction:'ترتيب الرقم غير صحيح؛ مكان علامة + في البداية.',
  too_short:'رقم الموبايل ناقص؛ '+TEN,too_long:'رقم الموبايل يحتوي أرقامًا زائدة؛ '+TEN};
export const phoneProblem=({error,normalized})=>PHONE_PROBLEMS[error]||(/^(09|\+9639)/.test(normalized)?'بادئة الموبايل غير معتمدة حاليًا؛ المعتمد 090 و093 و094 و095 و096 و098 و099.':'المطلوب رقم موبايل سوري يبدأ بـ 09 أو \u200e+9639.');
export const newLine=()=>({product:'',qty:'1',profit:'0'});
export const newOrderDraft=(request=globalThis.crypto?.randomUUID?.()||'')=>({
  mode:'direct',member:'',province:'',area:'',name:'',phone:'',address:'',note:'',
  lines:[newLine()],gift:'',quote:null,quoted:'',request,error:'',
  // What is known of the number (admin_customer_by_phone), and what it filled: {phone, field: value}.
  known:null,filled:{}
});

// Reads the visible form into a draft without losing structural state (quote, request id).
export function readOrderDraft(form,draft){
  const value=name=>form.elements[name]?.value??'';
  const next={...draft,mode:form.querySelector('[name="mode"]:checked')?.value||draft.mode};
  for(const key of ['member','province','area','name','phone','address','note'])next[key]=value(key);
  next.lines=[...form.querySelectorAll('.order-line')].map(row=>({
    product:row.querySelector('[name="product"]').value,
    qty:row.querySelector('[name="qty"]').value,
    profit:row.querySelector('[name="profit"]')?.value??'0'
  }));
  if(!next.lines.length)next.lines=[newLine()];
  return next;
}

// ---- A new order kept on this device until it is created ----
// One draft, and only for the account that wrote it, because it holds a customer's name, phone and address. It goes when
// the order is created or left on purpose, at sign-out, when another account signs in, and by itself after half a day.
const DRAFT_KEY='naturecare-new-order',DRAFT_LIFE=12*60*60*1000;
const KEPT=['mode','member','province','area','name','phone','address','note','gift','lines','request','filled'];
const written=d=>['member','province','name','phone','address','note'].some(k=>String(d[k]??'').trim())||d.lines.length>1||Boolean(d.lines[0]?.product);
export function orderDrafts({store=()=>localStorage,now=Date.now}={}){
  const forget=()=>{try{store().removeItem(DRAFT_KEY);}catch{/* nothing is kept here */}};
  // What is on the device, or null: a damaged draft or one past its age is erased on the way.
  const read=()=>{
    try{
      const raw=store().getItem(DRAFT_KEY);if(!raw)return null;
      const x=JSON.parse(raw),age=now()-Number(x?.at);
      if(x?.user&&age>=0&&age<DRAFT_LIFE&&Array.isArray(x.draft?.lines)&&x.draft.lines.length)return x;
    }catch{/* erased below */}
    forget();return null;
  };
  return {
    keep(user,draft){
      if(!user)return;
      if(!written(draft))return forget();
      try{store().setItem(DRAFT_KEY,JSON.stringify({user,at:now(),draft:{...Object.fromEntries(KEPT.map(k=>[k,draft[k]])),sent:draft.sent===true}}));}catch{/* kept in memory only */}
    },
    /** What this account left, ready for the form. Its price is asked again; one that was sent without a reply keeps its request id, so the server never makes it twice. */
    of(user){
      const x=read();if(!x)return null;
      if(x.user!==user){forget();return null;}
      // A line without a product is not drawn (lineRow): kept, it would move the numbers of those that are.
      const fresh=newOrderDraft(),lines=x.draft.lines.filter(l=>l?.product);
      return {...fresh,...x.draft,lines:lines.length?lines:fresh.lines,request:x.draft.sent?x.draft.request:fresh.request,kept:x.at};
    },
    sweep(){read();},
    forget
  };
}

// What the price depends on: who orders, where to and what. The customer's own words are not in it.
function orderPart(draft,d){
  const problems=[],bad=(field,error,line)=>{problems.push({field,error,line});};
  if(!draft.province)bad('province','يلزم اختيار المحافظة.');
  else if(!draft.area)bad('area','يلزم اختيار المنطقة.');
  if(draft.mode==='member'&&!draft.member)bad('member','يلزم اختيار المسوّقة المعتمدة.');
  const seen=new Set(),items=[];
  for(const [index,line] of draft.lines.entries()){
    if(!line.product)bad('product','يلزم اختيار المنتج.',index);
    else if(seen.has(line.product))bad('product','المنتج مكرر؛ يلزم جمع كمياته في بند واحد.',index);
    seen.add(line.product);
    const qty=Number(line.qty);
    const item={product_id:line.product,qty};
    const product=d?.products?.find(p=>p.id===line.product);
    // A draft that waited on the device may hold a product that is no longer sold. Without a catalogue nothing is known of it.
    if(line.product&&d?.products?.length&&!(product&&offered(product,draft.mode)))bad('product','هذا المنتج لم يعد متاحًا لهذا الطلب؛ يلزم حذفه.',index);
    if(!Number.isInteger(qty)||qty<1||qty>10000)bad('qty','الكمية عدد صحيح بين 1 و10000.',index);
    else if(product&&product.max_order_qty&&qty>Number(product.max_order_qty)&&draft.mode==='member')bad('qty','الحد الأعلى لهذا المنتج '+N(product.max_order_qty)+'.',index);
    if(draft.mode==='member'){
      const profit=Number(line.profit);
      if(line.profit===''||!Number.isFinite(profit)||profit<0)bad('profit','يلزم كتابة ربح المسوّقة (صفر أو أكثر).',index);
      item.profit=Math.round(profit*100)/100;
    }
    items.push(item);
  }
  // The basket gift picked from the quote's suggestion travels as one item after the lines (every channel does).
  if(draft.gift)items.push({basket_gift:draft.gift});
  return {problems,part:{mode:draft.mode,member:draft.mode==='member'?draft.member:null,province:draft.province,area:draft.area,items}};
}
/** The question for the summary, or null while something that changes the price is still missing. */
export const priceRequest=(draft,d)=>{const {problems,part}=orderPart(draft,d);return problems.length?null:part;};
/** Where the summary stands: 'short' (something is missing), 'wait' (being computed), 'failed', 'ready'. */
export function summaryState(draft,d){
  const ask=priceRequest(draft,d);if(!ask)return 'short';
  const key=JSON.stringify(ask);
  return draft.quote&&draft.quoted===key?'ready':draft.failed?.key===key?'failed':'wait';
}
// The order of the form, which is the order of the call: Enter follows it, and so does the first problem of an unfinished order.
export const CALL=['phone','name','province','area','address','note','mode','member','product'];

// The exact request the server will receive, or what the administrator must fix: {error, field, line} of the first problem,
// and in `problems` every one of them, in the order of the form.
export function draftPayload(draft,d){
  const text=value=>String(value??'').trim(),{problems,part}=orderPart(draft,d),bad=(field,error)=>{problems.push({field,error,line:undefined});};
  const customer={name:text(draft.name),phone:text(draft.phone),address:text(draft.address),note:text(draft.note)};
  if(!customer.name||customer.name.length>120)bad('name','يلزم كتابة اسم الزبون (حتى 120 حرفًا).');
  const parsedPhone=validateSyrianMobile(customer.phone);
  if(!parsedPhone.valid)bad('phone',customer.phone?phoneProblem(parsedPhone):'يلزم كتابة رقم موبايل الزبون.');
  customer.phone=parsedPhone.local;
  if(customer.address.length<3||customer.address.length>1000)bad('address','يلزم كتابة عنوان الزبون.');
  const place=p=>p.line===undefined?CALL.indexOf(p.field):CALL.length+p.line;
  if(problems.length){problems.sort((a,b)=>place(a)-place(b));return {...problems[0],problems};}
  return {mode:part.mode,member:part.member,province:part.province,area:part.area,customer,items:part.items};
}

// ---- What is known of the number (docs: admin_customer_by_phone) ----
const localPhone=v=>{const phone=validateSyrianMobile(v);return phone.valid?phone.local:'';};
/** The complete number in the form, as the server writes it; '' while it is unfinished. */
export const callerPhone=draft=>localPhone(draft.phone);
const empty=v=>!String(v??'').trim();
/** Fills the empty fields with what is known of her, and remembers which: what was typed is never written over. */
export function fillFromCustomer(draft,her,d){
  const put={},active=(rows,id)=>rows?.find(x=>x.id===id&&x.active!==false);
  if(empty(draft.name)&&her.name)put.name=her.name;
  const free=!draft.province&&!draft.area;
  if(free&&active(d.provinces,her.province_id))put.province=her.province_id;
  const area=active(d.areas,her.area_id);
  if(!draft.area&&area&&area.province_id===(put.province||draft.province))put.area=her.area_id;
  // An address belongs to its place: when another one was chosen, hers is not written under it.
  const here=free||(!draft.province||draft.province===her.province_id)&&(!draft.area||draft.area===her.area_id);
  if(empty(draft.address)&&her.address&&here)put.address=her.address;
  return {...draft,...put,filled:{...draft.filled,...put,phone:her.phone}};
}
/** The number changed: what came with the last one leaves with it, unless it was edited since. */
export function withdrawFilled(draft){
  const was=draft.filled||{};if(!was.phone||was.phone===callerPhone(draft))return draft;
  const same=k=>was[k]!==undefined&&draft[k]===was[k],gone={};
  for(const k of ['name','address','area'])if(same(k))gone[k]='';
  if(same('province')&&(!draft.area||gone.area===''))gone.province='';
  return {...draft,...gone,filled:{}};
}
const FILLED={name:'الاسم',area:'المنطقة',address:'العنوان'};
const listed=names=>names.length<2?names.join(''):names.slice(0,-1).join('، ')+' و'+names.at(-1);
const orderCount=her=>['delivered','returned','cancelled'].reduce((n,k)=>n+(Number(her.past?.[k])||0),Number(her.open)||0);
/** «لهذا الرقم 6 طلبات سابقة، آخرها أمس»; '' for a number without orders. One whose orders are all still running has no past ones. */
export function knownLine(her){
  const n=her?.known?orderCount(her):0;if(!n)return '';
  const last=dayWord(her.last_order_at);
  return `لهذا الرقم ${counted(n,'طلب',n>(Number(her.open)||0)?'سابق':'')}، ${n===1?'':n===2?'آخرهما ':'آخرها '}${last}`;
}
const CLOSED=new Set(['delivered','returned','cancelled']);
/** Whether she has a running order: it may be postponed, and the answer about the number does not say so. */
export const mayBePostponed=her=>(her?.orders||[]).some(o=>!CLOSED.has(o.status));
// Her running order: its number, its state, the day it was placed and, once it was read, the day it goes out (due, by order).
const runningRow=(o,due)=>`<button type="button" class="order-running-row" data-action="order-known-open" data-value="${E(o.id)}"><span><b><bdi>#${E(o.order_no)}</bdi> · ${E(STATUS_META[o.status]?.[0]||'قيد المتابعة')} · طُلب ${dayWord(o.created_at)}</b>`
  +(due==='asking'?'<small>جارٍ قراءة موعد التوصيل…</small>':due instanceof Map?postponedFlag(due.get(o.id)):'')
  +`<small>${[goods(o),o.total==null?'':`<span>${M(o.total)}</span>`].filter(Boolean).join(' · ')}</small></span>${icon('caret-left')}</button>`;
const goods=o=>(o.products||[]).map(p=>E(p.name)+(Number(p.qty)>1?' ×'+N(p.qty):'')).join('، ');
/** Under the number: who she is, what was filled, her open orders with a way to each, or that the search failed. Nothing for an unknown number. */
export function knownView(draft){
  const k=draft.known;
  if(k?.state==='failed')return {line:'تعذّر البحث عن طلبات سابقة لهذا الرقم.',more:button('إعادة المحاولة','order-known-retry','','text small','arrows-clockwise')};
  if(k?.state==='asking')return {line:'جارٍ البحث عن طلبات سابقة…',more:''};
  if(k?.state!=='known')return {line:'',more:''};
  const her=k.answer,names=Object.keys(FILLED).filter(f=>draft.filled?.[f]!==undefined&&draft[f]===draft.filled[f]).map(f=>FILLED[f]);
  const running=(her.orders||[]).filter(o=>!CLOSED.has(o.status)),n=Number(her.open)||0;
  return {line:knownLine(her),more:(names.length?`<small>من آخر طلب: ${listed(names)}.</small>`:'')
    +(n?`<div class="order-running"><b>${icon('truck')}<span>${counted(n,'طلب','جارٍ')}</span></b>${running.map(o=>runningRow(o,k.due)).join('')}${
      k.due==='failed'?`<small role="status">${running.length>1?'تعذّرت قراءة مواعيد التوصيل، فقد يكون أحد الطلبات مؤجلًا.':'تعذّرت قراءة موعد التوصيل، فقد يكون الطلب مؤجلًا.'}</small>${button('إعادة المحاولة','order-known-retry','','text small','arrows-clockwise')}`:''}${
      // Only her last five orders come with the answer.
      n>running.length?`<small>${running.length?'تُعرض بقيتها':'تُعرض'} في قائمة الطلبات عند البحث بهذا الرقم.</small>`:''}</div>`:'')};
}
/** Her note on the last order: offered, never filled in, because it may have been about that order alone. */
export function oldNoteView(draft){
  const note=draft.known?.state==='known'&&String(draft.known.answer.note||'').trim();
  return !note||String(draft.note||'').includes(note)?'':`<button type="button" class="order-old-note" data-action="order-note-old" aria-label="إضافة ملاحظة آخر طلب: ${E(note)}">${icon('plus')}<span><b>إضافة ملاحظة آخر طلب</b><small>${E(note)}</small></span></button>`;
}
/** Her area of the last order, when it cannot be chosen now. */
export const areaHint=(draft,d)=>{const her=draft.known?.state==='known'&&draft.known.answer;return her&&her.area&&!draft.area&&!d.areas.some(a=>a.id===her.area_id&&a.active)?`منطقة آخر طلب «${E(her.area)}» ليست في القائمة الآن.`:'';};

const options=(rows,selected,hint)=>`<option value="">${E(hint)}</option>`+rows.map(r=>`<option value="${E(r.id)}" ${r.id===selected?'selected':''}>${E(r.label)}</option>`).join('');
const offered=(p,mode)=>Boolean(p.active&&(mode!=='member'||(p.app_published&&p.marketer_profit_cap!=null)));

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
export const thumb=url=>`<span class="pick-thumb">${url?`<img src="${E(url)}" alt="" loading="lazy" decoding="async">`:icon('package')}</span>`;
// What the captain of the area has on the shelf; nothing is said while it is not known.
const shelf=(stock,id,qty=0,none='غير متوفر في مستودع المنطقة')=>{const n=stock?.get(id);return n===undefined?'':`<small class="pick-stock${n<1||n<qty?' short':''}">${n<1?none:'المتاح '+N(n)+(n<qty?' فقط':'')}</small>`;};
const teamOf=(d,m)=>d.teams.find(t=>t.id===m?.team_id);
const memberName=(d,m)=>m.name+(teamOf(d,m)?' · '+(teamOf(d,m).name||''):'');
const memberFacts=(d,m)=>[teamOf(d,m)?.name&&E(teamOf(d,m).name),teamOf(d,m)?.join_code&&`<bdi dir="ltr">${E(teamOf(d,m).join_code)}</bdi>`,m.phone&&`<bdi dir="ltr">${E(m.phone)}</bdi>`].filter(Boolean).join(' · ');
/** The rows of a picker (console-picker.js): what is offered now, what each answers to, and how it is drawn. */
export const pickSource=(kind,d,draft,stock)=>kind==='member'?{
  items:d.memberships.filter(m=>m.status==='approved'),words:m=>[m.name,m.phone,teamOf(d,m)?.name,teamOf(d,m)?.join_code],noun:'مسوّقة',none:'لا مسوّقة معتمدة بهذا الاسم أو الرقم أو الكود.',
  row:m=>`<span class="pick-copy"><b>${E(m.name)}</b><small>${memberFacts(d,m)}</small></span>`
}:{
  items:d.products.filter(p=>offered(p,draft.mode)),words:p=>[p.name,p.barcode],noun:'منتج',none:'لا منتج بهذا الاسم أو الباركود.',
  row:p=>{const n=draft.lines.filter(l=>l.product===p.id).reduce((n,l)=>n+(Number(l.qty)||0),0);
    return `${thumb(pictures(d.media).get(p.id)?.url)}<span class="pick-copy"><b>${E(p.name)}</b>${p.barcode?`<small><bdi dir="ltr">${E(p.barcode)}</bdi></small>`:''}${shelf(stock,p.id,0,'غير متوفر')}</span><span class="pick-side"><strong>${M(p.price)}</strong>${n?`<small>في الطلب ${N(n)}</small>`:''}</span>`;}
};

// A line exists once its product is chosen: the empty form has the search alone.
function lineRow(line,index,d,mode,stock){
  if(!line.product)return '';
  const p=d.products.find(p=>p.id===line.product),name=p?.name||'منتج لم يعد متاحًا',step=(by,symbol,label)=>`<button type="button" class="pack-step" tabindex="-1" data-action="order-line-step" data-value="${index}:${by}" aria-label="${label} ${E(name)}">${icon(symbol)}</button>`;
  return `<div class="order-line${mode==='member'?' with-profit':''}" data-index="${index}"><input type="hidden" name="product" value="${E(line.product)}">${thumb(pictures(d.media).get(line.product)?.url)}`
    +`<div class="pick-copy"><b>${E(name)}</b><small>${p?M(p.price):''}</small><span data-stock>${shelf(stock,line.product,Number(line.qty)||0)}</span></div>`
    +`<div class="field order-line-qty"><div class="pack-stepper">${step(-1,'minus','كمية أقل من')}<input name="qty" type="number" min="1" max="10000" step="1" inputmode="numeric" enterkeyhint="next" aria-label="كمية ${E(name)}" value="${E(line.qty)}">${step(1,'plus','كمية أكثر من')}</div></div>`
    +(mode==='member'?`<label class="field order-line-profit"><span>ربح المسوّقة</span><input name="profit" type="number" min="0" step="0.01" inputmode="decimal" enterkeyhint="next" value="${E(line.profit)}"></label>`:'')
    +`<button type="button" class="button text icon-button order-line-remove" data-action="order-line-remove" data-value="${index}" aria-label="حذف ${E(name)} من الطلب">${icon('x')}</button></div>`;
}
export const linesView=(d,draft,stock)=>draft.lines.map((l,i)=>lineRow(l,i,d,draft.mode,stock)).join('');
/** How a line speaks of the shelf, written again alone when the quantity or the shelf changes. */
export const lineStock=(line,stock)=>shelf(stock,line.product,Number(line.qty)||0);
/** Who the order is for: the company's own price, or the marketer, chosen by typing and shown once she is. */
export function whoView(d,draft){
  if(draft.mode!=='member')return `<p class="field-help">بسعر الإدارة فقط، بلا هامش مشرفة ولا ربح مسوّقة.${d.memberships.some(m=>m.status==='approved')?'':' لا توجد مسوّقة معتمدة بعد.'}</p>`;
  const m=draft.member&&d.memberships.find(m=>m.id===draft.member);
  return `<input type="hidden" name="member" value="${E(m?m.id:'')}">`
    +(m?`<div class="order-member"><span class="pick-thumb">${icon('users-three')}</span><span class="pick-copy"><b>${E(m.name)}</b><small>${memberFacts(d,m)}</small></span><button type="button" class="button secondary small" data-action="order-member-change" aria-label="تغيير المسوّقة: ${E(memberName(d,m))}"><span>تغيير</span></button></div>`
      :pickerField({kind:'member',label:'المسوّقة',placeholder:'الاسم أو الموبايل أو كود الفريق',source:pickSource('member',d,draft)}))
    +`<p class="info-note">${icon('shield-check')} يُسعَّر الطلب بهامش فريقها وربحها المدخل لكل بند، ويُحتسب باسمها.</p>`;
}
export const areaOptions=(d,draft)=>options(d.areas.filter(a=>a.active&&a.province_id===draft.province).map(a=>({id:a.id,label:a.name+' · '+(a.fulfillment_mode==='shipping'?'شحن':'توصيل')+' · '+M(Number(a.delivery_fee)+(a.fulfillment_mode==='shipping'?Number(a.officer_fee||0):0))})),draft.area,draft.province?'اختيار المنطقة':'اختيار المحافظة أولًا');

// The basket gift (owner, 7 December 2026): how far the basket is from a tier, then «قيمة السلة مؤهلة…» with the gifts of
// every tier it reaches. None is added until one is picked; it joins at 0 and never changes the total.
const GIFT_COUNTS=['هدية واحدة','هديتين','هدايا','هدية','هدية'];
function basketView(b){
  if(!b||typeof b!=='object')return '';
  const gifts=Array.isArray(b.gifts)?b.gifts:[];
  // The gift is for orders without offers (owner, 8 December 2026; 20261208130000): the quote names the offers that keep it away.
  const blocked=Array.isArray(b.blocked)?b.blocked.filter(o=>o&&o.title):[];
  const dropped=b.dropped?`<p class="info-note warn">${icon('warning-circle')} ${blocked.length?'أُزيلت هدية السلة: لا تُجمع مع العروض التي في هذا الطلب.':'لم تعد الهدية المختارة ضمن هدايا هذه السلة، فأُزيلت. يلزم اختيار هدية أخرى.'}</p>`:'';
  if(blocked.length){
    const names=blocked.map(o=>`«${E(o.title)}»`),list=names.length===1?names[0]:`${names.slice(0,-1).join('، ')} و${names[names.length-1]}`;
    return `<p class="quote-basket-next quote-basket-blocked">${icon('gift')}<span><b>لا هدية سلة مع العروض</b> هدية السلة لا تُجمع مع أي عرض آخر، وفي هذا الطلب ${names.length===1?'عرض':'عروض'} ${list}.</span></p>${dropped}`;
  }
  if(!gifts.length)return b.next&&!b.reached?`<p class="quote-basket-next">${icon('gift')}<span>بقي ${M(b.next.missing)} للحصول على هدية مجانية مميزة</span></p>${dropped}`:dropped;
  const tiers=new Set(gifts.map(g=>g.tier_id)).size;
  const pick=g=>{const on=g.product_id===b.chosen;return `<button type="button" class="quote-gift${on?' on':''}" data-action="order-gift" data-value="${E(g.product_id)}" aria-pressed="${on}">${icon(on?'check-circle':'gift')}<span><b>${E(g.name)}</b><small>${Number(g.get_qty)>1?counted(g.get_qty,'قطعة')+' · ':''}${tiers>1?'من هدايا '+M(g.min_total)+' · ':''}بقيمة ${M(0)}</small></span></button>`;};
  const n=gifts.length,count=n===1?GIFT_COUNTS[0]:n===2?GIFT_COUNTS[1]:n<=10?N(n)+' '+GIFT_COUNTS[2]:N(n)+' '+GIFT_COUNTS[3];
  return `<section class="quote-basket" aria-label="هدية السلة"><h4>${icon('gift')}<span>قيمة السلة مؤهلة للحصول على هدية مجانية مميزة</span></h4>
    <p class="field-help">${b.chosen?'هدية واحدة للطلب، بقيمة 0 ولا تغيّر سعره.':`اختيار هدية من ${count}، بقيمة 0 ولا تغيّر سعر الطلب. لا تُضاف إلا إن اخترتها.`}</p>
    <div class="quote-gifts" role="group" aria-label="الهدايا المؤهلة">${gifts.map(pick).join('')}</div>
    ${b.chosen?button('إزالة الهدية','order-gift','','text','x'):''}${dropped}</section>`;
}
// The basket tier's order discount and free delivery (stage C2, 20261207150000): the quote's own amounts, the total
// already net; the company bears both. Then what still reaches the next tier, at the console prices.
const tierBenefit=(kind,value,free)=>[kind==='percent'&&Number(value)>0?`خصم ${N(value)}%`:kind==='amount'&&Number(value)>0?`خصم ${M(value)}`:'',free?'توصيل مجاني':''].filter(Boolean).join(' + ');
function orderOfferView(q){
  if(!q.offer||typeof q.offer!=='object')return '';
  const d=Number(q.discount)||0,dd=Number(q.delivery_discount)||0;
  return (d>0?`<div class="line-item quote-offer"><span>عرض الإدارة · ${E(q.offer.title||q.offer.label||'عرض السلة')}</span><b>-${M(d)}</b></div>`:'')
    +(dd>0?`<div class="line-item quote-offer"><span>توصيل مجاني (عرض الإدارة)</span><b>-${M(dd)}</b></div>`:'');
}
function orderNextView(n){
  if(!n||typeof n!=='object'||!(Number(n.missing)>0))return '';
  const what=tierBenefit(n.discount_type,n.discount_value,n.free_delivery);
  return what?`<p class="info-note quote-offer-next">${icon('tag')} بقي ${M(n.missing)} بأسعار اللوحة للحصول على ${what}.</p>`:'';
}
const quoteLine=i=>{const free=i.offer?.role==='free',role=i.offer?.role;
  // The half-price pieces and a bundle's lines (20261208120000) carry their own tag beside the quantity.
  const tag=free?`<b class="quote-free-tag">${icon('gift')}هدية</b> `:role==='half'?`<b class="quote-free-tag deal">${icon('tag')}نصف السعر</b> `:role==='combo'?`<b class="quote-free-tag deal">${icon('package')}باقة «${E(i.offer.title)}»</b> `:'';
  return `<div class="line-item${free?' quote-free':''}"><div><b>${E(i.name)}</b><small>${tag}${N(i.qty)} × ${M(i.unit_price)}</small></div><strong>${M(Number(i.qty)*Number(i.unit_price))}</strong></div>`;};
export function quoteView(quote,d,areaId){
  if(!quote)return '';
  const area=d.areas.find(a=>a.id===areaId);
  const shipping=(quote.fulfillment ?? area?.fulfillment_mode)==='shipping';
  const ready='captain_id' in quote ? Boolean(quote.captain_id) : Boolean(area && areaReady(area,d));
  const captain=quote.captain_name ? ' إلى '+E(quote.captain_name) : shipping ? ' إلى الكابتن المسؤول عن الشحن' : ' إلى كابتن المنطقة';
  return `<div class="quote-box"><h3>ملخص الطلب</h3>${quote.items.map(quoteLine).join('')}`
    +`${shipping && quote.shipping_company ? `<div class="line-item"><span>شركة الشحن</span><b>${E(quote.shipping_company)}</b></div>` : ''}
      ${shipping && quote.payment_method === 'shamcash_prepaid' ? '<div class="line-item"><span>طريقة الدفع</span><b>شام كاش مسبقًا</b></div>' : ''}
      <div class="line-item"><span>${shipping ? 'أجرة الشحن' : 'أجرة التوصيل'}</span><b>${M(quote.delivery_fee)}</b></div>
      ${shipping ? `<div class="line-item"><span>رسوم التحصيل</span><b>${quote.collection_fee==null ? 'بحاجة إلى شرائح' : M(quote.collection_fee)}</b></div>` : ''}
      ${orderOfferView(quote)}
      <div class="line-item total"><b>المبلغ الإجمالي</b><strong>${M(quote.total)}</strong></div>${orderNextView(quote.offer_next)}${basketView(quote.basket)}`
    +`<p class="info-note">${icon(ready?'check-circle':'warning-circle')} ${ready?'يُسند الطلب فور إنشائه'+captain+'.':'سيبقى الطلب بلا كابتن حتى ربط كابتن فعّال ومستودع للمنطقة.'}</p></div>`;
}

const keptNote=draft=>!draft.kept?'':`<div class="info-note order-kept" role="status">${icon('clock-counter-clockwise')}<div><b>أُعيدت مسودة لم يُحفظ طلبها</b><span>كُتبت على هذا الجهاز يوم ${weekDate(draft.kept)}، ${clock(draft.kept)}.${draft.sent?' لم يصل رد الخادم عند إنشائها، فقد يكون الطلب موجودًا في القائمة.':''}</span>${button('بدء طلب فارغ','order-fresh','','secondary small','plus')}</div></div>`;
/** The summary, which computes itself: it stays dimmed while the order changes, and says what it waits for or why it failed. */
export function summaryView(draft,d){
  const state=summaryState(draft,d);
  if(state==='failed')return '<h3>ملخص الطلب</h3>'+readError(draft.failed.message,'order-quote');
  return draft.quote?quoteView(draft.quote,d,draft.area):`<h3>ملخص الطلب</h3><p class="order-summary-hint">${state==='wait'?'جارٍ احتساب الملخص…':'يظهر الملخص هنا بعد اختيار المنطقة والمنتجات.'}</p>`;
}
/** The total beside the button that creates the order; '' before the first one. */
export const totalView=draft=>draft.quote?`<span>المبلغ الإجمالي</span><strong>${M(draft.quote.total)}</strong>`:'';
export const createLabel=state=>state==='wait'?icon('arrows-clockwise')+'<span>جارٍ الاحتساب…</span>':icon('check')+'<span>إنشاء الطلب</span>';
export function orderCreateSheet(d,draft,stock=null){
  const provinces=d.provinces.filter(p=>p.active).map(p=>({id:p.id,label:p.name}));
  const mode=(value,label,disabled)=>`<label class="check-field"><input type="radio" name="mode" value="${value}" ${draft.mode===value?'checked':''} ${disabled?'disabled':''}><span>${E(label)}</span></label>`;
  const known=knownView(draft),state=summaryState(draft,d),stale=draft.quote&&state!=='ready'&&state!=='failed';
  return sheetHead('طلب جديد')
    +`<form id="order-create" novalidate><div class="sheet-body">${keptNote(draft)}<section class="detail-block"><h3>الزبون</h3><div class="form-grid">`
    +`<label class="field"><span>رقم موبايل الزبون</span><input name="phone" type="tel" dir="ltr" style="text-align:left;unicode-bidi:isolate" inputmode="tel" autocomplete="tel" enterkeyhint="next" aria-describedby="order-phone-error" value="${E(draft.phone)}"><small id="order-phone-error" class="form-error" aria-live="polite"></small></label>`
    +`<label class="field"><span>اسم الزبون</span><input name="name" maxlength="120" autocomplete="off" enterkeyhint="next" value="${E(draft.name)}"></label>`
    +`<div class="order-known wide" id="order-known"><p role="status">${known.line}</p><div>${known.more}</div></div>`
    +`<label class="field"><span>المحافظة</span><select name="province">${options(provinces,draft.province,'اختيار المحافظة')}</select></label>`
    +`<label class="field"><span>المنطقة</span><select name="area" ${draft.province?'':'disabled'}>${areaOptions(d,draft)}</select><small class="field-help" id="order-area-hint">${areaHint(draft,d)}</small></label>`
    +`<label class="field wide"><span>العنوان</span><textarea name="address" rows="2" maxlength="1000">${E(draft.address)}</textarea></label>`
    +`<div class="wide order-note"><label class="field"><span>ملاحظة (اختيارية)</span><textarea name="note" rows="2" maxlength="500">${E(draft.note)}</textarea></label><div id="order-old-note">${oldNoteView(draft)}</div></div></div></section>`
    +`<section class="detail-block"><h3>نوع الطلب</h3><div class="button-row wrap">${mode('direct','طلب مباشر بسعر الإدارة')}${mode('member','باسم مسوّقة معتمدة',!d.memberships.some(m=>m.status==='approved'))}</div><div id="order-who">${whoView(d,draft)}</div></section>`
    +`<section class="detail-block order-products"><h3>المنتجات</h3><div id="order-lines">${linesView(d,draft,stock)}</div>${pickerField({kind:'product',label:'إضافة منتج',placeholder:'الاسم أو الباركود',source:pickSource('product',d,draft,stock)})}</section>`
    +`<section class="detail-block"><div id="order-quote" class="${stale?'is-loading':''}">${summaryView(draft,d)}</div></section>`
    +`<div id="order-form-error" class="form-error" role="alert">${E(draft.error)}</div></div>`
    +`<footer class="sheet-footer"><p class="order-total${stale?' is-loading':''}" id="order-total" role="status">${totalView(draft)}</p>${button('رجوع','close','','secondary')}<button type="submit" class="button primary${state==='wait'?' is-busy':''}" ${state==='wait'?'aria-disabled="true"':''}>${createLabel(state)}</button></footer></form>`;
}

/** Normalize only formatting, mapping selection through the removed characters.
 * Never regroup/expand/reverse a value while the administrator edits its middle. */
export function syncOrderPhone(form,{force=false}={}){
  const input=form?.elements?.phone,box=form?.querySelector('#order-phone-error');
  if(!input||!box)return true;
  const original=input.value,start=input.selectionStart,end=input.selectionEnd;
  const cleaned=normalizeSyrianMobileInput(original);
  if(cleaned!==original){
    input.value=cleaned;
    if(start!=null&&end!=null)input.setSelectionRange(normalizeSyrianMobileInput(original.slice(0,start)).length,normalizeSyrianMobileInput(original.slice(0,end)).length);
  }
  const result=validateSyrianMobile(cleaned),message=(force||cleaned)&&!result.valid?phoneProblem(result):'';
  input.setAttribute('aria-invalid',message?'true':'false');
  box.textContent=message;
  return result.valid;
}
