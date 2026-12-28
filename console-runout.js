// «ينفد قريبًا»: one page for every warehouse, beside the directory of the warehouses. A line is a product: where it is short, what
// is free, what is on its way, what was sold, how long it lasts or why that cannot be said, and under it its warehouses. The rule
// and every figure are the server's (admin_stock_runout, 20261231080000_stock_low_rule.sql); a server without it has no such page.
// Here are the words and the drawing; console-app.js reads it, and opens the transfer, the invoice and the product.
import {escapeHTML as E, number as N, counted} from './console-model.js';
import {span} from './console-format.js';
import {badge,button,icon,panelHead,listHead,noRows,clearButton} from './console-views.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCard,phoneCards,cardFacts} from './console-phone-lists.js';
import {heads,sortField} from './console-sort.js';
import {stockPager,paged,fillWarehouse,inventoryError} from './console-stock.js';
import {pictures,thumb} from './console-order-create.js';
import {wayLink} from './console-way.js';

export const RUNOUT_SIZE=50;
// open: the products whose warehouses are unfolded; missing: the server said it has no such function.
export const blankRunout=()=>({state:'short',warehouse:'',category:'',search:'',sort:'urgent',offset:0,page:null,open:new Set(),missing:false,loading:false,error:'',paging:null,pageError:'',failed:null});
export const runoutQuery=r=>({p_warehouse:r.warehouse||null,p_search:r.search,p_category:r.category||null,p_state:r.state,p_sort:r.sort,p_offset:r.offset,p_limit:RUNOUT_SIZE});
/** Whether this server has the page, by what it already said: no request is made to find out. */
export const hasRunout=s=>!s.runout?.missing&&!!(s.stock?.warehouses?.some(w=>w.out!=null)||s.attention?.items?.some(x=>x.filter?.page==='runout'));

// ---- the words ----
// The state of a product belongs to all the warehouses together, that of one warehouse to its own shelf (the contract's words).
const ALL={short:'منخفض أو نافد',out:'نفد من كل المستودعات',low:'ناقص في مستودع أو أكثر',none:'لم يُخزَّن',ok:'متوفر',all:'الكل'};
const ONE={...ALL,out:'نافد',low:'منخفض'};
const TONE={out:'red',low:'amber',none:'gray',ok:'green',off:'gray'};
export const RUNOUT_STATES=Object.keys(ALL);
/** The badge of one warehouse; `off` is a product that is not on sale. */
export const shelfState=state=>[state==='off'?'البيع متوقف':ONE[state]||ONE.ok,TONE[state]||TONE.ok];
const inside=n=>counted(n,'مستودع','',{after:true});
const REASONS={no_sales:'لا مبيعات كافية للحساب',few_orders:'طلبات قليلة لا تكفي للحساب',new:'منتج جديد، أقل من 14 يومًا'};
const days=n=>n<1?'أقل من يوم':'نحو '+span(n,'يوم');
/** After «يكفي», and why that cannot be said: the words of a warehouse's own list (console-stock.js). */
export const daysOf=n=>n<1?'أقل من يوم':n===1?'يومًا واحدًا':span(n,'يوم'),whyNoDays=row=>REASONS[row.days_reason]||'غير محسوب';
// How long it lasts, or why that is not known: never a zero, never without an end.
const lasts=row=>row.available<1&&row.warehouses.length?'نفد':row.days_left!=null?days(row.days_left):REASONS[row.days_reason]||'غير محسوب';
// A warehouse that runs out before the whole does; the empty ones are named with the state.
function nearest(row,names){
 if(row.warehouses.length<2)return '';
 const at=row.warehouses.filter(w=>w.available>0&&w.days_left!=null).sort((a,b)=>a.days_left-b.days_left)[0];
 if(!at||row.days_left!=null&&at.days_left>=row.days_left)return '';
 return (names.get(at.id)?.name||'')+(at.days_left<1?' خلال يوم':' بعد '+span(at.days_left,'يوم'));
}
const short=w=>w.state==='out'||w.state==='low';
const badgeOf=(row,one)=>one?badge(...shelfState(row.state)):badge(row.state==='low'?(row.out_in===row.short_in?'نافد في ':'ناقص في ')+inside(row.short_in):ALL[row.state]||ALL.ok,TONE[row.state]);
// Where it is short, by name: two of them, and how many besides.
function places(row,names){
 if(row.state!=='low')return '';
 const list=row.warehouses.filter(short),shown=list.slice(0,2).map(w=>(names.get(w.id)?.name||'')+(row.out_in===row.short_in?'':w.available<1?' (نافد)':' ('+N(w.available)+')'));
 return shown.join(' · ')+(list.length>2?' و'+N(list.length-2)+' غيرها':'');
}
const empties=row=>row.state==='low'&&row.out_in>0&&row.out_in<row.short_in?'نافد في '+inside(row.out_in):'';

// ---- what can be done from a line ----
const writes=(s,route)=>!s.scoped||s.permissions?.get(route)==='write';
const canRead=s=>route=>!s.routes||s.routes.some(([id])=>id===route);
/** The warehouses a transfer may fill: short, not the main one, and the main one has pieces to send. With one warehouse chosen
    the server speaks of it alone, and what the main one has is read when the transfer is asked for. */
export function fillable(row,page){
 const main=page.warehouses.find(w=>w.main),source=main&&row.warehouses.find(w=>w.id===main.id);
 return main&&!(source?.available>0)?[]:row.warehouses.filter(w=>short(w)&&w.id!==main?.id);
}
/** The pieces that bring a warehouse to one above the limit, as the draft of all its low products asks. */
export const fillTo=(at,threshold)=>Math.max(1,threshold+1-at.available);
function actions(s,row){
 const to=writes(s,'transfers')?fillable(row,s.runout.page):[];
 return [to.length?button('مناقلة','runout-transfer',row.product_id,'secondary','truck'):'',
  writes(s,'invoices')&&row.state!=='ok'?button('فاتورة شراء','runout-invoice',row.product_id,to.length?'text':'secondary','file-text'):''].join('');
}

// ---- the warehouses of a product ----
const isMain=w=>w?.main?badge('رئيسي','green'):'';
const shelves=row=>[...row.warehouses].sort((a,b)=>short(b)-short(a)||a.available-b.available);
function steps(s,row,w){
 const fill=writes(s,'transfers')&&fillable(row,s.runout.page).some(x=>x.id===w.id),at=w.id+':'+row.product_id;
 return `${fill?button('مناقلة إليه','runout-transfer',at,'text','truck'):''}${button('مخزون المستودع','runout-warehouse',at,'text','arrow-left')}`;
}
const lastsAt=w=>w.available<1?'نفد':w.days_left==null?'غير محسوب':days(w.days_left);
const under=(s,row,names)=>`<tr class="ro-under" data-runout-under="${E(row.product_id)}"><td colspan="7">${row.warehouses.length?`<table><thead><tr><th scope="col">المستودع</th><th scope="col">الحالة</th><th scope="col">المتاح</th><th scope="col">المحجوز</th><th scope="col">في الطريق إليه</th><th scope="col">داخل العلب</th><th scope="col">مبيع 28 يومًا</th><th scope="col">يكفي</th><th></th></tr></thead>
 <tbody>${shelves(row).map(w=>`<tr data-runout-at="${E(w.id)}"><td><strong>${E(names.get(w.id)?.name||'')}</strong> ${isMain(names.get(w.id))}</td><td>${badge(...shelfState(w.state))}</td><td>${N(w.available)}</td><td>${N(w.reserved)}</td><td>${N(w.incoming)}</td><td>${N(w.openable)}</td><td>${N(w.sold_28)}</td><td>${E(lastsAt(w))}</td><td><span class="row-actions">${steps(s,row,w)}</span></td></tr>`).join('')}</tbody></table>`
 :'<p class="caption">لم يدخل أي مستودع بعد. تدخل كمياته بفاتورة شراء.</p>'}</td></tr>`;
const shelfCards=(s,row,names)=>row.warehouses.length?`<ul class="ro-shelves">${shelves(row).map(w=>`<li data-runout-at="${E(w.id)}"><div><strong>${E(names.get(w.id)?.name||'')}</strong>${badge(...shelfState(w.state))}</div>
 <p>${[`المتاح <bdi dir="ltr">${N(w.available)}</bdi>`,w.reserved?`المحجوز ${N(w.reserved)}`:'',w.incoming?`في الطريق ${N(w.incoming)}`:'',w.openable?`داخل العلب ${N(w.openable)}`:'',w.available<1||w.days_left==null?'':'يكفي '+days(w.days_left)].filter(Boolean).join(' · ')}</p><div class="pl-card-actions">${steps(s,row,w)}</div></li>`).join('')}</ul>`
 :'<p>لم يدخل أي مستودع بعد. تدخل كمياته بفاتورة شراء.</p>';

// ---- the list ----
const nameOf=page=>new Map(page.warehouses.map(w=>[w.id,w]));
const find=(s,id)=>s.runout.page?.rows.find(r=>r.product_id===id);
/** The unfolded part of one line, for the press that opens it. */
export const underOf=(s,id)=>{const row=find(s,id);return row?under(s,row,nameOf(s.runout.page)):'';};
export const runoutRow=find;
const small=(...parts)=>parts.filter(Boolean).map(p=>`<small class="inventory-note">${E(p)}</small>`).join('');
const heldBy=row=>[row.reserved?'المحجوز '+N(row.reserved):'',row.openable?'داخل العلب '+N(row.openable):''].filter(Boolean).join(' · ');
const product=(s,row)=>wayLink({route:'catalogue',page:'products',id:row.product_id},row.name,{canRead:canRead(s)});
function line(s,row,names,one,open){
 const pic=thumb(pictures(s.data.media).get(row.product_id)?.url),never=!row.warehouses.length;
 return `<tr class="ro-row${open?' open':''}" data-runout-row="${E(row.product_id)}"><td><div class="ro-name"><button type="button" class="fam-toggle" data-action="runout-open" data-value="${E(row.product_id)}" aria-expanded="${open}" aria-label="مستودعات ${E(row.name)}">${icon('caret-down')}</button>${pic}<span>${product(s,row)}<small class="inventory-note"><bdi dir="ltr">${E(row.code||'')}</bdi>${row.category?' · '+E(row.category):''}${row.published?'':' · غير منشور'}</small></span></div></td>
  <td>${badgeOf(row,one)}${small(one?'':empties(row),one?'':places(row,names))}</td>
  <td><b>${never?'—':N(row.available)}</b>${small(heldBy(row))}</td><td>${row.incoming?'<b>'+N(row.incoming)+'</b>':'—'}</td><td>${N(row.sold_28)}${row.sold_28?small('منها '+N(row.sold_7)+' في 7 أيام'):''}</td>
  <td>${E(lasts(row))}${small(nearest(row,names))}</td><td><span class="row-actions">${actions(s,row)}</span></td></tr>${open?under(s,row,names):''}`;
}
function card(s,row,names,one){
 const pic=thumb(pictures(s.data.media).get(row.product_id)?.url),never=!row.warehouses.length,near=nearest(row,names),todo=actions(s,row),read=canRead(s)('catalogue');
 return phoneCard({attrs:`data-runout-row="${E(row.product_id)}"`,cls:'ro-card',title:row.name,tag:pic,
  lines:[{html:badgeOf(row,one)},one?'':[empties(row),places(row,names)].filter(Boolean).join(' · '),{html:[never?'':'المتاح <bdi dir="ltr">'+N(row.available)+'</bdi>',row.incoming?'في الطريق '+N(row.incoming):'',row.sold_28?'بيع '+N(row.sold_28)+' في 28 يومًا':'لا مبيع في 28 يومًا'].filter(Boolean).join(' · ')}],
  side:E([row.state==='out'?'':row.days_left!=null&&row.available>0?'يكفي '+lasts(row):lasts(row),near].filter(Boolean).join(' · ')),
  more:`${todo||read?`<div class="pl-card-actions">${todo}${read?wayLink({route:'catalogue',page:'products',id:row.product_id},'المنتج',{canRead:canRead(s),icon:'leaf'}):''}</div>`:''}
   ${cardFacts([['مبيع 7 أيام',N(row.sold_7)],['المحجوز',row.reserved?N(row.reserved):''],['داخل العلب',row.openable?N(row.openable):''],['الرمز',row.code?`<bdi dir="ltr">${E(row.code)}</bdi>`:''],['الصنف',E(row.category||'')]])}${shelfCards(s,row,names)}`});
}
const narrowed=r=>[r.category,r.warehouse].filter(Boolean).length;
function results(s){
 const r=s.runout,page=r.page;
 if(r.error)return inventoryError(r.error,'inventory-retry');
 if(!page)return '<p class="padded" role="status">جارٍ قراءة ما ينفد…</p>';
 if(!page.rows.length)return noRows({filtered:!!(r.search.trim()||narrowed(r)||r.state!=='short'),clear:clearButton('list-clear','runout'),title:'لا منتج منخفض أو نافد',text:'كل ما خُزّن فوق حد المنخفض في كل مستودع.',icon:'check-circle'});
 const names=nameOf(page),one=!!r.warehouse,foot=stockPager(page,'runout-page',r,{size:RUNOUT_SIZE,noun:'منتج'});
 if(onPhone())return paged(r,phoneCards(page.rows.map(row=>card(s,row,names,one)),'ما ينفد قريبًا'))+foot;
 const th=heads(s,'runout');
 return paged(r,`<div class="table-scroll stock-data runout-data"><table><thead><tr>${th('name','المنتج')}<th scope="col">الحالة وأين</th><th scope="col">المتاح</th><th scope="col">في الطريق</th>${th('sold','مبيع 28 يومًا')}${th('days','يكفي')}<th></th></tr></thead>
  <tbody>${page.rows.map(row=>line(s,row,names,one,r.open.has(row.product_id))).join('')}</tbody></table></div>`)+foot;
}
// The states with how many products each holds, under the search and the warehouse of the moment.
function states(r){
 const words=r.warehouse?ONE:ALL,counts=r.page?.counts;
 return `<div class="segmented compact-tabs ro-states" role="group" aria-label="حالة المخزون">${RUNOUT_STATES.map(k=>`<button type="button" class="button ${r.state===k?'selected':'plain'}" aria-pressed="${r.state===k}" data-action="runout-state" data-value="${k}"><span>${E(words[k])}</span>${counts?`<b class="ops-count">${N(counts[k])}</b>`:''}</button>`).join('')}</div>`;
}
/** Beside the directory, where the server has the page: what stands over both of them. */
export function stockViews(s){
 if(!hasRunout(s))return '';
 const on=s.stock.view==='runout'?'runout':'';
 return `<nav class="segmented compact-tabs inventory-tabs" aria-label="المستودعات والمخزون">${[['','المستودعات'],['runout','ينفد قريبًا']].map(([key,label])=>`<button type="button" class="button ${on===key?'selected':'plain'}" aria-pressed="${on===key}" data-action="stock-view" data-value="${key}">${label}</button>`).join('')}</nav>`;
}
// What fills one warehouse at once stands here, at the head of the list, once a captain's warehouse is chosen.
const fillAll=(s,w)=>w&&writes(s,'transfers')?fillWarehouse(s,w):'';
const select=(label,key,options,value)=>`<label class="field compact"><span>${label}</span><select data-runout-field="${key}">${options.map(([id,name])=>`<option value="${E(id)}"${id===value?' selected':''}>${E(name)}</option>`).join('')}</select></label>`;
export function runoutWorkspace(s){
 const r=s.runout,limit=r.page?.threshold,all=s.stock.warehouses||s.data.warehouses||[],fill=fillAll(s,s.stock.warehouses?.find(w=>w.id===r.warehouse));
 const caption=limit==null?'':`المنخفض ${counted(limit,'قطعة')} أو أقل في المستودع الواحد. المتاح للبيع = الموجود ناقص المحجوز.`;
 const choices=`${select('المستودع','warehouse',[['','كل المستودعات'],...all.map(w=>[w.id,w.name])],r.warehouse)}${select('الصنف','category',[['','كل الأصناف'],...(s.data.categories||[]).map(c=>[c.id,c.name])],r.category)}`;
 if(onPhone())return `<section class="panel runout-panel">${listHead('ينفد قريبًا',caption)}${states(r)}${phoneTools(phoneSearch('maxlength="120" data-runout-search',r.search,'البحث باسم المنتج أو رمزه','اسم أو رمز'),
   phoneFilters('runout-filters',choices+sortField(s,'runout'),{active:narrowed(r),clear:clearFilters('list-clear','runout'),count:r.page?counted(r.page.total,'منتج'):''}))}${fill?`<div class="ro-fill">${fill}</div>`:''}${results(s)}</section>`;
 return `<section class="panel runout-panel">${panelHead('ينفد قريبًا',caption,fill)}${states(r)}
  <div class="inventory-toolbar"><label class="page-search inventory-search">${icon('magnifying-glass')}<input type="search" maxlength="120" aria-label="البحث باسم المنتج أو رمزه" placeholder="البحث باسم المنتج أو رمزه" data-runout-search value="${E(r.search)}"></label>${choices}</div>${results(s)}</section>`;
}
