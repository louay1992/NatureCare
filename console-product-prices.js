// «تعديل الأسعار»: the prices of several products in one table, reviewed before anything is saved.
//  · readPrice(), priceLines(), settle(), cautions(), pasteCells(), adjustPrices(), takeAnswer(): what a line of the table is
//    and what becomes of it, without a page (tests/console-price-table.test.cjs);
//  · createPriceTable(): the window. console-app.js makes one and gives it the ticked products.
// The server side is admin_product_prices_save (20261231035600_product_prices.sql): the review makes the same writes and takes
// them back, so its refusals and new prices are the save's own.
import {escapeHTML as E,number as N,money,amount,change,counted,percent,resultTone} from './console-model.js';
import {arabicError,missingFunction,noAnswer} from './console-errors.js';
import {button,icon} from './console-views.js';
import {sheetHead} from './console-views.js';
import {famOf,latinDigits,productThumb,thumbOf} from './console-catalogue.js';
import {marketerCeiling,wholeTeamPrice} from './console-supervisor-pricing.js';
import {working} from './console-feedback.js';
import {desktop} from './console-shell.js';
import {ended} from './console-list-work.js';

/** What the server takes in one save. */
export const MOST=100;
const TOP=9999999999.99;
/** The columns, by the names of the product's own pricing tab. `fx` («آلي») is a switch and stands beside its dollar price. */
export const PRICE_FIELDS=[
 {key:'price',label:'سعر البيع (ل.س)',name:'سعر البيع',unit:'ل.س',max:TOP,required:true},
 {key:'price_usd',label:'سعر البيع ($)',name:'سعر البيع بالدولار',unit:'$',max:TOP},
 {key:'cost',label:'التكلفة (ل.س)',name:'التكلفة',unit:'ل.س',max:TOP,required:true},
 {key:'cost_usd',label:'التكلفة ($)',name:'التكلفة بالدولار',unit:'$',max:TOP},
 {key:'profit_cap',label:'سقف المسوّقة (%)',name:'سقف المسوّقة',unit:'%',max:1000},
];
const FIELD=Object.fromEntries(PRICE_FIELDS.map(f=>[f.key,f])),KEYS=['price','price_usd','fx','cost','cost_usd','profit_cap'];
const cents=v=>Math.round((v+Number.EPSILON)*100)/100,num=v=>v==null||v===''?null:Number(v);

// ---- a line -----------------------------------------------------------------------------------------------------------
/** What was typed, as people and spreadsheets write it → {value} or {problem}. A doubtful comma is asked about, not guessed. */
export function readPrice(text,key){
 const {required,max}=FIELD[key];
 const bare=latinDigits(String(text??'').replace(/ل\s?\.?\s?س\.?|SYP|USD|[$%\u066a]|[\s\u00a0\u202f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gi,''));
 if(!bare)return required?{problem:'هذا الحقل مطلوب.'}:{value:null};
 if(/^[-−]\d/.test(bare))return {problem:'أقل رقم مسموح 0.'};
 const plain=/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(bare)?bare.replace(/,/g,''):bare;
 if(!/^(\d+\.?\d*|\.\d+)$/.test(plain))return {problem:'المطلوب رقم، مثل 12,500 أو 12.5.'};
 if(/\.\d{3}/.test(plain))return {problem:'المسموح خانتان بعد النقطة. تُكتب الألوف 12,500.'};
 const value=Number(plain);
 return value>max?{problem:`أعلى رقم مسموح ${N(max)}.`}:{value};
}
const priceText=v=>v==null?'':N(v);
/** A price for a sentence, with its unit. */
const said=(v,key)=>v==null?'بلا قيمة':key==='profit_cap'?N(v)+'%':money(v,FIELD[key].unit);

/** The ticked products as lines, one for each price: an option has its product's price, so it opens its product's line. */
export function priceLines(products,ids,{most=MOST}={}){
 const byId=new Map(products.map(p=>[p.id,p])),chosen=new Map(),sizes=new Map(),boxes=new Map();
 for(const p of products){const fam=famOf(p);if(fam)sizes.set(fam,(sizes.get(fam)||0)+1);if(p.pack_of)boxes.set(p.pack_of,p.pack_size);}
 for(const id of ids){
  const p=byId.get(id),root=p?.family_id?byId.get(p.family_id):p;if(!root)continue;
  chosen.set(root.id,root);
 }
 const all=[...chosen.values()],lines=all.slice(0,most).map(p=>({id:p.id,name:p.family_name||p.name,thumb:thumbOf(p)||'',unit:p.sales_unit||'',options:sizes.get(famOf(p))||0,
  pack:p.pack_of?p.pack_size:null,boxed:boxes.get(p.id)??null,offer:p.offer||null,published:Boolean(p.app_published),
  base:{price:num(p.price),price_usd:num(p.price_usd),cost:num(p.cost),cost_usd:num(p.cost_usd),fx:!p.manual_prices&&p.price_usd!=null,profit_cap:num(p.marketer_profit_cap)},
  // What was typed, by column; a column nobody touched is not in it.
  text:{},fx:undefined,moved:null,refused:null}));
 return {lines,rest:all.slice(most).map(p=>p.id)};
}
const automatic=line=>line.fx??line.base.fx;
/** What the line comes to: `now` its prices, `set` what is sent, `changed` what is another price than the present one. */
export function settle(line,rate){
 const {base,text}=line,now={...base,fx:automatic(line)},problems={},set={};
 for(const {key} of PRICE_FIELDS){
  if(text[key]===undefined||key==='price'&&now.fx)continue;
  const read=readPrice(text[key],key);
  if(read.problem)problems[key]=read.problem;else now[key]=read.value;
 }
 if(now.fx&&now.price_usd==null&&!problems.price_usd)problems.price_usd='الحساب الآلي يحتاج سعر الدولار.';
 if(line.published&&now.profit_cap==null&&base.profit_cap!=null&&!problems.profit_cap)problems.profit_cap='المنتج المنشور يحتاج سقفًا.';
 for(const key of KEYS)if(now[key]!==base[key]&&!problems[key])set[key]=now[key];
 // An automatic pound price is counted by the server from the dollar price; it is shown here and never sent.
 if(now.fx&&Object.keys(set).length&&rate!=null&&now.price_usd!=null)now.price=cents(now.price_usd*rate);
 return {now,set,problems,changed:KEYS.filter(key=>now[key]!==base[key])};
}
/** What is sent for the line, with each price as it was read; null when nothing changed. */
export function priceItem(line,rate){
 const {set}=settle(line,rate),keys=Object.keys(set);
 return keys.length?{id:line.id,was:Object.fromEntries(['price',...keys].map(key=>[key,line.base[key]])),set}:null;
}
/** The price under an offer, or null when the discount leaves nothing of it. */
function offerPrice(offer,price){const v=offer.discount_type==='percent'?cents(price*(1-Number(offer.discount_value)/100)):cents(price-Number(offer.discount_value));return v>0&&v<price?v:null;}
/** What the server saves all the same but nobody wants by mistake: {column: why}. `tiers`, `settings`: the catalogue's own. */
export function cautions(line,{now,changed},{tiers,settings}={}){
 const out={},did=key=>changed.includes(key),seat=did('price')||!did('cost')?'price':'cost';
 if(did('price')||did('cost')){
  const under=cents(now.cost-now.price),{offer}=line,cut=offer&&offerPrice(offer,now.price);
  if(under>0)out[seat]=seat==='price'?`أقل من التكلفة بـ ${money(under)}.`:`التكلفة أعلى من السعر بـ ${money(under)}.`;
  else if(offer&&cut==null)out[seat]=`خصم «${offer.title}» يساوي السعر أو يزيد عليه، فيتوقف العرض.`;
  else if(offer&&cut<now.cost)out[seat]=`بعرض «${offer.title}» يصبح السعر ${money(cut)}، أقل من التكلفة.`;
 }
 if(did('profit_cap')&&now.profit_cap!=null&&tiers?.enabled&&tiers.product_ids?.includes(line.id)){
  const ends=[settings?.supervisor_min,settings?.supervisor_max].map(m=>wholeTeamPrice(now.price,Number(m)||0));
  const top=ends.map(price=>marketerCeiling(price,now.profit_cap,tiers)),own=ends.map(price=>marketerCeiling(price,now.profit_cap));
  if(!top.includes(null)&&top.some((v,i)=>v<own[i]))out.profit_cap=`شرائح الربح أقل، فتسري هي: ${top[0]===top[1]?'حتى '+money(top[0]):`حتى ${N(top[0])} – ${money(top[1])}`}.`;
 }
 return out;
}

// ---- many cells at once -----------------------------------------------------------------------------------------------
/** What a paste puts in the table from this cell on; null for a single value, which the browser pastes by itself. */
export function pasteCells(lines,row,key,text){
 const rows=String(text).replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n').map(r=>r.split('\t')),from=PRICE_FIELDS.findIndex(f=>f.key===key);
 if(rows.length<2&&rows[0].length<2)return null;
 const out={cells:[],auto:0,over:0};
 rows.forEach((values,down)=>values.forEach((value,across)=>{
  // An empty cell of the spreadsheet says nothing about this price.
  if(!value.trim())return;
  const line=lines[row+down],field=PRICE_FIELDS[from+across];
  if(!line||!field)out.over++;
  else if(field.key==='price'&&automatic(line))out.auto++;
  else out.cells.push({id:line.id,key:field.key,text:value.trim()});
 }));
 return out;
}
/** «تغيير بنسبة أو مبلغ», from the present prices and not from what was typed over them, so doing it twice changes nothing more. */
export function adjustPrices(lines,{key,down,percent,by,step}){
 const out={cells:[],auto:0,none:0,same:0,low:0},{max}=FIELD[key],move=down?-by:by;
 for(const line of lines){
  const old=line.base[key];
  if(key==='price'&&automatic(line)){out.auto++;continue;}
  if(old==null){out.none++;continue;}
  const raw=cents(percent?old*(1+move/100):old+move),value=step?cents(Math.round(raw/step)*step):raw;
  if(raw<0||value>max)out.low++;
  // A coarse rounding would make a small price free of charge: it stays as it is.
  else if(value===old||value===0&&raw>0)out.same++;
  else out.cells.push({id:line.id,key,value,old});
 }
 return out;
}

// ---- the server's answer ----------------------------------------------------------------------------------------------
// The present prices are these now. What was typed stays, unless it says the same → {column: the price it was}.
function rebase(line,current){
 const moved={};
 for(const key of KEYS)if(current[key]!==undefined&&line.base[key]!==current[key])moved[key]=line.base[key];
 line.base={...line.base,...Object.fromEntries(KEYS.filter(key=>key in current).map(key=>[key,current[key]]))};
 for(const {key} of PRICE_FIELDS)if(line.text[key]!==undefined&&readPrice(line.text[key],key).value===line.base[key])delete line.text[key];
 if(line.fx===line.base.fx)line.fx=undefined;
 return moved;
}
const SINCE=/^تغيّر سعر المنتج/;
function seatOf(line,reason){
 if(/^للنشر/.test(reason))return settle(line).now.profit_cap==null?'profit_cap':null;
 return /^سقف/.test(reason)?'profit_cap':/^سعر الليرة/.test(reason)?'price':/^يلزم سعر الدولار/.test(reason)?'price_usd':null;
}
/** Puts the answer of a review or a save on the lines → {good, refused, same}. A refusal knows its column when it has one. */
export function takeAnswer(lines,answer){
 const byId=new Map(lines.map(l=>[l.id,l])),out={good:[],refused:[],same:[]};
 for(const r of answer?.results||[]){
  const line=byId.get(r.id);if(!line)continue;
  line.refused=line.moved=null;line.result=r;
  if(r.state==='ready'||r.state==='done')out.good.push(line);
  else if(r.state==='already'){if(r.current)rebase(line,r.current);out.same.push(line);}
  else{
   const reason=r.reason||'تعذّر حفظ أسعار هذا المنتج',since=SINCE.test(reason)&&r.current;
   if(since)line.moved=rebase(line,r.current);
   line.refused={reason,since:Boolean(since),key:since?PRICE_FIELDS.find(f=>f.key in line.moved)?.key||null:seatOf(line,reason)};
   out.refused.push(line);
  }
 }
 return out;
}

// ---- the page of the table --------------------------------------------------------------------------------------------
const POUND=[0,1,5,10,50,100,500,1000,5000],DOLLAR=[0,.05,.1,.5,1],RATE=[0,1,5];
const stepsOf=key=>({'ل.س':POUND,'$':DOLLAR,'%':RATE})[FIELD[key].unit];
const option=(value,label,on)=>`<option value="${E(value)}"${on?' selected':''}>${E(label)}</option>`;
const caution=text=>`<small class="prices-why" data-tone="caution">${icon('warning-circle')}<span>${E(text)}</span></small>`;
const wrong=text=>`<small class="prices-why" data-tone="wrong">${icon('warning-circle')}<span>${E(text)}</span></small>`;
const turned=html=>`<span class="prices-turn">${html}</span>`;
/** «من كذا إلى كذا»: the old price beside the new one, in the order of reading. */
const fromTo=(old,next)=>turned(`<s><span class="sr-only">الحالي </span>${old}</s>${icon('arrow-left')}<b><span class="sr-only">الجديد </span>${next}</b>`);
const shift=(old,next)=>old>0&&next!=null?change(Math.round((next-old)/old*1000)/10,'%'):'';

const notes=line=>[line.unit,line.options&&`${counted(line.options,'خيار')} بالسعر نفسه`,line.pack&&`علبة من ${counted(line.pack,'ظرف','',{after:true})}، بسعر مستقل`,line.boxed&&'لعلبته سعر مستقل',line.offer&&`عليه عرض «${line.offer.title}»`].filter(Boolean).join(' · ');
const who=line=>`<span class="prices-thumb">${line.thumb?productThumb(line.thumb):icon('leaf')}</span><span class="prices-name"><b title="${E(line.name)}">${E(line.name)}</b><small>${E(notes(line))}</small></span>`;

function lineHTML(line,i){
 const cell=f=>`<td role="cell" class="prices-cell" data-cell="${f.key}"><span class="prices-label" aria-hidden="true">${E(f.label)}</span><input type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" dir="ltr" data-price="${f.key}" aria-label="${E(f.label+'، '+line.name)}" aria-describedby="price-${i}-${f.key}"><span class="prices-note" id="price-${i}-${f.key}"></span></td>`;
 const auto=`<td role="cell" class="prices-auto"><label><input type="checkbox" data-price-auto aria-label="${E('حساب سعر الليرة آليًا من سعر الدولار، '+line.name)}"><span>آلي</span></label><i aria-hidden="true">—</i></td>`;
 return `<tr role="row" class="prices-line" data-line="${i}"><th role="rowheader" scope="row"><div class="prices-who">${who(line)}<button type="button" class="prices-reset" data-action="prices-reset" data-value="${i}" tabindex="-1" aria-label="${E('إعادة الأسعار الحالية، '+line.name)}" title="إعادة الأسعار الحالية">${icon('clock-counter-clockwise')}</button><span class="prices-reason" role="note"></span></div></th>${PRICE_FIELDS.map(f=>cell(f)+(f.key==='price_usd'?auto:'')).join('')}<td role="cell" class="prices-gain"><span class="prices-label" aria-hidden="true">فوق التكلفة</span><span data-gain></span></td></tr>`;
}
function toolHTML(tool){
 const {unit}=FIELD[tool.key];
 return `<div class="prices-tool-fields">
  <label class="field"><span>السعر</span><select data-tool="key">${PRICE_FIELDS.map(f=>option(f.key,f.label,f.key===tool.key)).join('')}</select></label>
  <fieldset class="prices-pair"><legend>الاتجاه</legend>${[['','رفع'],['1','خفض']].map(([v,l])=>`<label><input type="radio" name="prices-down" data-tool="down" value="${v}"${tool.down===Boolean(v)?' checked':''}><span>${l}</span></label>`).join('')}</fieldset>
  <fieldset class="prices-pair"><legend>المقدار</legend>${[['1','نسبة'],['','مبلغ']].map(([v,l])=>`<label><input type="radio" name="prices-percent" data-tool="percent" value="${v}"${tool.percent===Boolean(v)?' checked':''}><span>${l}</span></label>`).join('')}</fieldset>
  <label class="field prices-by"><span>القيمة (${tool.percent?'%':E(unit==='%'?'نقطة مئوية':unit)})</span><input type="text" inputmode="decimal" autocomplete="off" dir="ltr" data-tool="by" value="${E(tool.by)}" aria-describedby="prices-would"></label>
  <label class="field"><span>التقريب</span><select data-tool="step">${stepsOf(tool.key).map(v=>option(v,v?'إلى أقرب '+N(v):'بلا تقريب',v===tool.step)).join('')}</select></label>
 </div><div class="prices-would"><p id="prices-would" role="status"></p>${button('تطبيق على الجدول','prices-apply','','secondary','check')}</div>`;
}
const LEFT='حد الطلب والنقاط في ملف المنتج، والعروض في تبويبها.';
function tableHTML(view){
 const {lines,rest}=view;
 const about=[lines.some(l=>l.options)&&'السعر واحد لكل خيارات المنتج، فلكل منتج سطر.',rest.length&&`في الجدول أول ${counted(lines.length,'منتج')}، وبقي ${counted(rest.length,'منتج')} للجدول التالي.`,LEFT].filter(Boolean).join(' ');
 return sheetHead('تعديل الأسعار',counted(lines.length,'منتج'))+`<form id="price-table" class="prices" novalidate data-step="table">
  <div class="prices-body" data-part="table">
   <div class="prices-bar">${button('تغيير بنسبة أو مبلغ','prices-tool','','secondary','percent').replace('<button ','<button aria-expanded="false" aria-controls="prices-tool" ')}<p class="prices-keys"><kbd dir="ltr">Enter</kbd> للمنتج التالي، والأسهم بين الخانات. لصق عمود من جدول يملأ الخانات تحته.</p></div>
   <section class="prices-tool" id="prices-tool" aria-label="تغيير بنسبة أو مبلغ" hidden></section>
   <div class="prices-said" role="status"></div>
   <table role="table" class="prices-table"><caption class="sr-only">أسعار المنتجات المحددة</caption><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">المنتج</th>${PRICE_FIELDS.map(f=>`<th role="columnheader" scope="col">${E(f.label)}</th>`+(f.key==='price_usd'?'<th role="columnheader" scope="col" title="حساب سعر الليرة آليًا من سعر الدولار">حساب آلي</th>':'')).join('')}<th role="columnheader" scope="col">فوق التكلفة</th></tr></thead><tbody role="rowgroup">${lines.map(lineHTML).join('')}</tbody></table>
   <p class="prices-about">${E(about)}</p>
  </div>
  <div class="prices-body" data-part="review" hidden></div>
  <div class="prices-foot"><div class="form-error" id="prices-error" role="alert"></div><div class="sheet-footer"><p class="prices-count" role="status"></p><span class="prices-ways">${button('رجوع','close')}<button type="submit" class="button primary"><span>مراجعة</span></button></span></div></div>
 </form>`;
}
/** What a save would do: every price that changes with the one it replaces, and first what the server will not take. */
function reviewHTML({good,refused,same}){
 const value=(key,v)=>key==='fx'?(v?'آلي':'يدوي'):E(said(v,key));
 const row=({field:key,old,new:next})=>`<div><dt>${E(key==='fx'?'حساب سعر الليرة':FIELD[key].name)}</dt><dd>${fromTo(value(key,old),value(key,next))}<small>${E(key==='fx'?'':shift(old,next))}</small></dd></div>`;
 // Half the price more or less is often a zero too many or too few.
 const jump=changes=>{const c=changes.find(c=>c.field==='price')||changes.find(c=>c.field==='price_usd');return c?.old>0&&c.new>0&&Math.abs(c.new-c.old)/c.old>=.5?shift(c.old,c.new):'';};
 const warn=({margin_new,offer,below_cost,teams_stopped,changes})=>[
  below_cost&&(margin_new<0?`أقل من التكلفة بـ ${money(-margin_new)}.`:`بعرض «${offer?.title||''}» يصبح السعر ${money(offer?.new)}، أقل من التكلفة.`),
  offer&&offer.new==null&&`يتوقف عرض «${offer.title}» بهذا السعر.`,
  jump(changes)&&`الفرق كبير عن السعر الحالي (${jump(changes)}). يلزم التحقق من عدد الأصفار.`,
  teams_stopped>0&&`يتوقف البيع في ${counted(teams_stopped,'فريق','',{after:true})}: الربح الثابت خارج الحدود.`].filter(Boolean).map(caution).join('');
 const under=({offer,below_cost,margin_new})=>offer&&offer.new!=null&&offer.new!==offer.old&&!(below_cost&&margin_new>=0)?`<div><dt>${E(`بعرض «${offer.title}»`)}</dt><dd>${fromTo(E(money(offer.old)),E(money(offer.new)))}<small></small></dd></div>`:'';
 return (refused.length?`<section class="prices-group" aria-labelledby="prices-refused"><h3 id="prices-refused">لا يُحفظ قبل تصحيحه <b>${N(refused.length)}</b></h3><ul class="prices-diffs">${refused.map(line=>`<li><div class="prices-who">${who(line)}</div><div class="prices-fix">${wrong(reasonOf(line))}${button('تصحيح','prices-fix',line.id,'secondary','pencil-simple')}</div></li>`).join('')}</ul></section>`:'')
  +`<section class="prices-group" aria-labelledby="prices-ready"><h3 id="prices-ready">يتغيّر عند الحفظ <b>${N(good.length)}</b></h3><ul class="prices-diffs">${good.map(line=>`<li><div class="prices-who">${who(line)}</div><div><dl>${line.result.changes.map(row).join('')}${under(line.result)}</dl>${warn(line.result)}</div></li>`).join('')}</ul></section>`
  +(same.length?`<p class="prices-about">بلا تغيير، لأن السعر المكتوب هو الحالي: ${E(same.map(l=>l.name).join('، '))}.</p>`:'')
  +'<p class="prices-about">الأسعار الجديدة للطلبات الجديدة فقط. الطلبات الحالية تبقى بأسعارها.</p>';
}
function reasonOf(line){
 const {refused,moved}=line;if(!refused?.since)return ended(refused?.reason||'');
 const seen=PRICE_FIELDS.filter(f=>f.key in moved).map(f=>`${f.name} كان ${said(moved[f.key],f.key)} وصار ${said(line.base[f.key],f.key)}`).join('، ');
 return `تغيّر أثناء العمل هنا: ${seen||'طريقة حساب السعر'}. يلزم التحقق ثم المراجعة من جديد.`;
}

const REVIEW_PART=25;
// ---- the window -------------------------------------------------------------------------------------------------------
/**
 * What the console gives: catalogue() its data, order() the products of the list in its order, settings(), and
 * saved(ids, tabled) after a save. ready(): the server has the function and the account may change prices.
 */
export function createPriceTable({sheet,backend,notify,verifyAccess,openSheet,closeSheet,level,setDirty,setBusy,held,session,canEdit,catalogue,order,settings,painted,saved}){
 let known=null,asked=0,tried=null,rate=null,view=null,pointer=true,pressed=null;
 let last={key:'price',down:false,percent:true,by:'',step:0};
 const form=()=>view&&sheet.open?sheet.querySelector('#price-table'):null,part=name=>form().querySelector(`[data-part=${name}]`);
 const rowOf=i=>form().querySelector(`[data-line="${i}"]`),input=(i,key)=>rowOf(i)?.querySelector(`[data-price="${key}"]`);
 const rules=()=>({tiers:catalogue()?.marketer_tiers,settings:settings()});
 const tell=(text='')=>{const box=form()?.querySelector('#prices-error');if(box)box.textContent=text;};
 const say=(text='',undo=false)=>{const box=form()?.querySelector('.prices-said');if(box)box.innerHTML=text&&`<span>${E(text)}</span>${undo?button('تراجع','prices-undo','','text'):''}`;if(!undo&&view)view.undo=null;};

 // ---- drawing: only what a price changes, so the cell being typed in is left alone
 function paint(i,{typing=null}={}){
  const line=view.lines[i],row=rowOf(i),st=settle(line,rate),warn=cautions(line,st,rules());
  for(const {key} of PRICE_FIELDS){
   const el=input(i,key),auto=key==='price'&&st.now.fx,changed=st.changed.includes(key),busy=typing===key;
   // A number is judged when it is finished, not at each of its digits.
   const problem=busy?'':st.problems[key]||(line.refused?.key===key?reasonOf(line):''),why=problem?(line.refused?.since&&!st.problems[key]?caution:wrong)(problem):!busy&&warn[key]?caution(warn[key]):'';
   el.readOnly=auto;
   if(!busy)el.value=auto||line.text[key]===undefined?priceText(st.now[key]):st.problems[key]?line.text[key]:priceText(st.now[key]);
   el.toggleAttribute('data-changed',changed||Boolean(st.problems[key]));
   problem&&!line.refused?.since||st.problems[key]&&!busy?el.setAttribute('aria-invalid','true'):el.removeAttribute('aria-invalid');
   const old=changed||st.problems[key]?`الحالي ${said(line.base[key],key)}`:'',by=changed?shift(line.base[key],st.now[key]):'';
   const note=`<small class="prices-was">${E(auto?changed?old:'آلي من سعر الدولار':old)}${by?` <bdi>${E(by)}</bdi>`:''}</small>${why}`,box=el.nextElementSibling;
   if(box.innerHTML!==note)box.innerHTML=note;
  }
  const auto=row.querySelector('[data-price-auto]'),can=st.now.price_usd!=null||st.now.fx;
  auto.checked=st.now.fx;auto.closest('label').hidden=!can;auto.toggleAttribute('data-changed',st.changed.includes('fx'));
  const gain=st.now.price==null||st.now.cost==null?null:cents(st.now.price-st.now.cost);
  row.querySelector('[data-gain]').innerHTML=amount(gain,'ل.س',{kind:'money-result',tone:resultTone(gain)})+(gain!=null&&st.now.price>0?` <small>${percent(gain/st.now.price*100)} من السعر</small>`:'');
  const touched=st.changed.length>0||Object.keys(st.problems).length>0;
  row.toggleAttribute('data-changed',touched);row.querySelector('.prices-reset').hidden=!touched;
  row.querySelector('.prices-reason').innerHTML=line.refused&&!line.refused.key?wrong(reasonOf(line)):'';
 }
 function paintAll(){view.lines.forEach((_,i)=>paint(i));count();}
 function count(){
  const states=view.lines.map(line=>settle(line,rate)),changed=states.filter(s=>s.changed.length).length,bad=states.filter(s=>Object.keys(s.problems).length).length;
  form().querySelector('.prices-count').innerHTML=(changed||bad?`<b>${E(changed?'تعديل في '+counted(changed,'منتج','',{after:true}):'لا تعديل بعد')}</b>`:'<span>لا تعديل بعد</span>')+(bad?` <span data-tone="wrong">${icon('warning-circle')} يلزم تصحيح ${N(bad)}</span>`:'');
  setDirty(changed+bad>0);
 }
 const fresh=line=>{line.refused=line.moved=null;};
 function put(line,key,text){fresh(line);const read=readPrice(text,key);if('value' in read&&read.value===line.base[key])delete line.text[key];else line.text[key]=text;}
 // One step back from what filled many cells: the table as it was before it.
 const keep=()=>view.lines.map(l=>[l,{...l.text},l.fx]);

 // ---- moving
 function go(i,key,{open=false}={}){
  const el=input(i,key);if(!el)return false;
  // Whatever is folded or scrolled away comes into view, clear of the head and the foot.
  el.focus({preventScroll:true});el.select();el.closest(desktop()||open?'tr':'.prices-cell').scrollIntoView({block:'nearest'});view.at={i,key};return true;
 }
 function step(el,down,across){
  const i=Number(el.closest('[data-line]').dataset.line),at=PRICE_FIELDS.findIndex(f=>f.key===el.dataset.price);
  return across?PRICE_FIELDS[at+across]&&go(i,PRICE_FIELDS[at+across].key):go(i+down,el.dataset.price);
 }
 function firstWrong(){
  for(const [i,line] of view.lines.entries()){const st=settle(line,rate),f=PRICE_FIELDS.find(({key})=>st.problems[key]||line.refused?.key===key);if(f)return {i,key:f.key};if(line.refused)return {i,key:'price'};}
  return null;
 }

 // ---- filling many cells
 function fill(cells,text){
  const before=keep(),byId=new Map(view.lines.map(l=>[l.id,l]));
  for(const c of cells)put(byId.get(c.id),c.key,c.text??priceText(c.value));
  view.undo=before;paintAll();say(text,true);
 }
 function paste(e,el){
  const i=Number(el.closest('[data-line]').dataset.line),got=pasteCells(view.lines,i,el.dataset.price,e.clipboardData?.getData('text')||'');
  if(!got)return;
  e.preventDefault();
  const left=[got.auto&&`سعر آلي من الدولار: ${N(got.auto)}`,got.over&&`بلا خانة تقابلها: ${N(got.over)}`].filter(Boolean).join(' · ');
  if(!got.cells.length)return say('لم تُملأ أي خانة. '+left+'.');
  fill(got.cells,`مُلئت ${counted(got.cells.length,'خانة')}.${left?' لم يُلصق: '+left+'.':''}`);
 }
 function plan(){
  const read=readPrice(last.by||'','price_usd');
  if(read.problem)return {problem:read.problem};
  return read.value?{...adjustPrices(view.lines,{...last,by:read.value})}:{};
 }
 function would(){
  const box=form().querySelector('#prices-would'),apply=form().querySelector('[data-action=prices-apply]'),p=plan();
  apply.disabled=!p.cells?.length;
  if(p.problem){box.innerHTML=wrong(p.problem);return;}
  if(!p.cells){box.textContent='يُحسب من الأسعار الحالية. لا يُحفظ شيء قبل المراجعة.';return;}
  const byId=new Map(view.lines.map(l=>[l.id,l])),show=v=>E(last.key==='profit_cap'?N(v)+'%':N(v));
  const under=last.key==='price'||last.key==='cost'?p.cells.filter(c=>{const {now}=settle(byId.get(c.id),rate);return last.key==='price'?c.value<now.cost:c.value>now.price;}).length:0;
  const over=p.cells.filter(c=>byId.get(c.id).text[last.key]!==undefined).length;
  const left=[p.auto&&`سعر آلي من الدولار: ${N(p.auto)}`,p.none&&`بلا سعر: ${N(p.none)}`,p.same&&`السعر نفسه: ${N(p.same)}`,p.low&&`خارج المسموح: ${N(p.low)}`].filter(Boolean).join(' · ');
  box.innerHTML=(p.cells.length?`<b>يتغيّر ${E(FIELD[last.key].name)} في ${counted(p.cells.length,'منتج','',{after:true})}</b> ${p.cells.slice(0,3).map(c=>`<span class="prices-sample">${E(byId.get(c.id).name)} ${fromTo(show(c.old),show(c.value))}</span>`).join('')}${p.cells.length>3?`<span>و${counted(p.cells.length-3,'منتج')} غيرها</span>`:''}`:'<b>لا سعر يتغيّر.</b>')
   +(left?`<span class="prices-left">يبقى كما هو · ${E(left)}</span>`:'')+(over?caution(`يحل محل ما كُتب في ${counted(over,'منتج','',{after:true})}.`):'')+(under?caution(`أقل من التكلفة: ${N(under)}`):'');
 }
 function tool(open){
  const box=form().querySelector('#prices-tool'),press=form().querySelector('[data-action=prices-tool]');
  box.hidden=!open;press.setAttribute('aria-expanded',String(open));if(!open)return press.focus({preventScroll:true});
  box.innerHTML=toolHTML(last);would();box.querySelector('[data-tool=by]').focus({preventScroll:true});box.scrollIntoView({block:'nearest'});
 }
 function setTool(el){
  const {tool:name}=el.dataset,value=name==='down'||name==='percent'?Boolean(el.value):name==='step'?Number(el.value):name==='by'?latinDigits(el.value):el.value;
  if(name==='by'&&value!==el.value)rewrite(el,value);
  const unit=FIELD[last.key].unit;last={...last,[name]:value};
  if(name==='key'&&FIELD[value].unit!==unit)last.step=0;
  if(name==='key'||name==='percent'){
   const box=form().querySelector('#prices-tool');box.innerHTML=toolHTML(last);
   box.querySelector(name==='key'?'[data-tool=key]':'[data-tool=percent]:checked').focus({preventScroll:true});
  }
  would();
 }
 function rewrite(el,text){const at=el.selectionStart;el.value=text;try{el.setSelectionRange(at,at);}catch{}}

 // ---- the two steps
 function head(title,sub){sheet.querySelector('#sheet-title').textContent=title;const p=sheet.querySelector('.sheet-head p');if(p)p.textContent=sub;}
 function show(name){
  const f=form(),review=name==='review',ways=f.querySelector('.prices-ways');
  f.dataset.step=name;part('table').hidden=review;part('review').hidden=!review;
  // The movement is for the hand that pressed; the keyboard goes on at once.
  part(name).dataset.enter=pointer?(review?'forward':'back'):'';
  ways.innerHTML=review?button('رجوع','prices-table')+button(`حفظ ${counted(view.review.good.length,'منتج','',{after:true})}`,'prices-save','','primary','check'):button('رجوع','close')+'<button type="submit" class="button primary"><span>مراجعة</span></button>';
  tell();
 }
 function toTable(){
  if(!form())return;
  const at=view.fix||view.at,fix=view.fix;view.fix=null;
  head('تعديل الأسعار',counted(view.lines.length,'منتج'));show('table');paintAll();say(view.after);view.after='';
  // On a phone the field would open the keyboard: only a price to correct is worth that.
  if(at&&(fix||desktop()))return void go(at.i,at.key,{open:true});
  const title=sheet.querySelector('#sheet-title');title.tabIndex=-1;title.focus({preventScroll:true});if(at)rowOf(at.i)?.scrollIntoView({block:'nearest'});
 }
 function toReview(){
  const {good,refused}=view.review,low=good.filter(l=>l.result.below_cost).length;
  head('مراجعة الأسعار','لم يُحفظ شيء بعد');part('review').innerHTML=reviewHTML(view.review);show('review');part('review').scrollTop=0;
  form().querySelector('.prices-count').innerHTML=`<b>تتغيّر أسعار ${counted(good.length,'منتج','',{after:true})}</b>${low?` <span data-tone="caution">${icon('warning-circle')} أقل من التكلفة: ${N(low)}</span>`:''}${refused.length?` <span data-tone="wrong">${icon('warning-circle')} يلزم تصحيح ${N(refused.length)}</span>`:''}`;
  form().querySelector('[data-action=prices-save]').focus({preventScroll:true});
  level.push(toTable);
 }
 async function review(){
  const now=view,f=form(),press=f.querySelector('[type=submit]');if(!press||press.getAttribute('aria-busy')==='true'||held())return;
  paintAll();tell();
  if(view.lines.some(line=>Object.keys(settle(line,rate).problems).length)){const at=firstWrong();go(at.i,at.key,{open:true});tell('يلزم تصحيح الأسعار المعلّمة قبل المراجعة.');return;}
  const items=view.lines.map(line=>priceItem(line,rate)).filter(Boolean);
  if(!items.length){tell('لم يتغيّر أي سعر بعد.');return;}
  // The table waits as it is: what is typed meanwhile would not be in the answer.
  const free=working(press,'جارٍ الفحص…'),at=session();part('table').inert=true;let answer;
  try{
   // Orders being placed wait while the server tries a price in every team, so a long table is read in short parts.
   for(let i=0;i<items.length&&at===session();i+=REVIEW_PART){const next=await backend.productPrices(items.slice(i,i+REVIEW_PART));answer=answer?{...next,results:[...answer.results,...next.results]}:next;}
  }
  catch(e){if(view===now&&form()===f&&at===session())tell(arabicError(e,'تعذّرت المراجعة. يمكن إعادة المحاولة.'));return;}
  finally{free();if(f.isConnected)f.querySelector('[data-part=table]').inert=false;}
  if(view!==now||form()!==f||at!==session())return;
  if(answer?.rate!=null)rate=num(answer.rate);
  const got=takeAnswer(view.lines,answer),good=new Set(got.good.map(l=>l.id));
  view.review=got;view.items=items.filter(i=>good.has(i.id));view.request=null;
  if(got.good.length)return toReview();
  // Nothing to save: each reason stands at its price.
  paintAll();const wrongAt=firstWrong();if(wrongAt)go(wrongAt.i,wrongAt.key,{open:true});
  tell(got.refused.length?`لا يمكن حفظ ${counted(got.refused.length,'منتج')} قبل التصحيح. السبب عند السعر.`:'الأسعار المكتوبة هي الحالية، فلا شيء للحفظ.');
 }
 async function save(press){
  const now=view,f=form();if(press.getAttribute('aria-busy')==='true'||held())return;
  // One press is one request, whatever the number of tries: the server saves it once.
  view.request??=crypto.randomUUID();tell();
  const back=f.querySelector('[data-action=prices-table]'),body=part('review'),wait=on=>{setBusy(on);back.disabled=on;body.inert=on;};
  const free=working(press,'جارٍ الحفظ…'),at=session();wait(true);let answer,sent=false;
  try{
   if(!await verifyAccess()){if(at===session()){wait(false);free();}return;}
   sent=true;answer=await backend.productPrices(view.items,{request:view.request,preview:false});
  }
  catch(e){
   if(at!==session())return;
   wait(false);free();if(view!==now||form()!==f)return;
   const silent=noAnswer(e);
   tell(silent&&sent?'لم يصل جواب الخادم، وقد تكون الأسعار حُفظت. إعادة المحاولة آمنة: الحفظ لا يتكرر.':arabicError(e,'تعذّر الحفظ. الأسعار المكتوبة باقية ويمكن إعادة المحاولة.',{write:sent}));
   if(silent)press.querySelector('span').textContent='إعادة المحاولة';
   return;
  }
  if(at!==session())return;
  wait(false);free();
  // A price in dollars follows the rate: another rate since the review is another price, and it is said.
  const price=l=>num(l.result?.changes?.find(c=>c.field==='price')?.new),read=new Map(view.lines.map(l=>[l.id,price(l)]));
  const tabled=view.lines.map(l=>l.id),got=takeAnswer(view.lines,answer),done=[...got.good,...got.same],left=view.lines.filter(l=>l.refused);
  let names=done.slice(0,3).map(l=>l.name).join('، ')+(done.length>3?` و${counted(done.length-3,'منتج')} غيرها`:''),text=done.length?`حُفظت أسعار ${counted(done.length,'منتج','',{after:true})}: ${names}.`:'لم يُحفظ أي سعر.';
  const moved=got.good.filter(l=>read.get(l.id)!=null&&price(l)!=null&&price(l)!==read.get(l.id));
  if(moved.length)text+=` تغيّر سعر الصرف بعد المراجعة، فصار سعر ${moved[0].name} ${money(price(moved[0]))}${moved.length>1?`، ومعه ${counted(moved.length-1,'منتج')}`:''}.`;
  if(!left.length){
   const rest=view.rest;view=null;setDirty(false);
   await closeSheet();
   notify(text+(rest.length?` بقي ${counted(rest.length,'منتج','محدد')}.`:''),{action:rest.length?{label:'الجدول التالي',run:()=>open(rest)}:null});
   return void saved(done.map(l=>l.id),tabled);
  }
  // Only what was refused stays, each with its reason, for correction.
  view={...view,lines:left,review:null,items:null,request:null,undo:null,at:null};
  part('table').querySelector('tbody').innerHTML=left.map(lineHTML).join('');
  view.fix=firstWrong();view.after=done.length?text+` لم يُحفظ ${counted(left.length,'منتج')}، والسبب عند السعر.`:text+' السبب عند كل منتج.';
  level.pop();void saved(done.map(l=>l.id),tabled.filter(id=>!left.some(l=>l.id===id)));
 }

 // ---- what the hand and the keyboard do
 const mine=e=>view&&e.target.closest?.('#price-table');
 for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>{pointer=type==='pointerdown';},true);
 sheet.addEventListener('submit',e=>{if(!mine(e))return;e.preventDefault();e.stopPropagation();if(form().dataset.step==='table')void review();});
 // The first press on a price selects all of it, so that typing replaces it; a second one puts the cursor in it as usual.
 const first=e=>mine(e)&&e.target.matches('[data-price]')&&pressed!==e.target;
 // The keyboard brought the focus here and the price is selected already: the press would undo that.
 sheet.addEventListener('mousedown',e=>{if(first(e)&&e.target===document.activeElement)e.preventDefault();});
 sheet.addEventListener('click',e=>{if(!first(e))return;pressed=e.target;if(pressed.selectionStart===pressed.selectionEnd)pressed.select();});
 sheet.addEventListener('focusin',e=>{if(!mine(e)||!e.target.matches('[data-price]'))return;if(pressed!==e.target)pressed=null;e.target.select();view.at={i:Number(e.target.closest('[data-line]').dataset.line),key:e.target.dataset.price};});
 sheet.addEventListener('input',e=>{
  if(!mine(e))return;const el=e.target;
  if(el.matches('[data-tool]'))return setTool(el);
  if(!el.matches('[data-price]')||e.isComposing)return;
  const text=latinDigits(el.value);if(text!==el.value)rewrite(el,text);
  const i=Number(el.closest('[data-line]').dataset.line);put(view.lines[i],el.dataset.price,text);paint(i,{typing:el.dataset.price});count();tell();
 });
 sheet.addEventListener('change',e=>{
  if(!mine(e))return;const el=e.target,row=el.closest('[data-line]');if(!row)return;
  const i=Number(row.dataset.line),line=view.lines[i];
  if(el.matches('[data-price-auto]')){fresh(line);line.fx=el.checked===line.base.fx?undefined:el.checked;}
  paint(i);count();
 });
 sheet.addEventListener('paste',e=>{if(mine(e)&&e.target.matches('[data-price]'))paste(e,e.target);});
 sheet.addEventListener('keydown',e=>{
  if(!mine(e)||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  const el=e.target,f=form();
  // A key held down goes on to the next cell, never through the review into the save.
  if(e.key==='Enter'&&e.repeat){e.preventDefault();return;}
  if(e.key==='Escape'&&f.dataset.step==='review'){e.preventDefault();if(f.querySelector('[aria-busy=true]'))return;return level.pop();}
  if(el.matches('[data-tool]')&&e.key==='Enter'&&!el.matches('select')){e.preventDefault();f.querySelector('[data-action=prices-apply]').click();return;}
  if(!el.matches('[data-price]'))return;
  const whole=el.selectionStart===0&&el.selectionEnd===el.value.length,still=el.selectionStart===el.selectionEnd;
  const move=(down,across)=>{e.preventDefault();return step(el,down,across);};
  if(e.key==='Enter'){if(!move(e.shiftKey?-1:1,0)&&!e.shiftKey)f.querySelector('[type=submit]').focus({preventScroll:true});}
  else if(e.shiftKey)return;
  else if(e.key==='ArrowDown'||e.key==='ArrowUp')move(e.key==='ArrowDown'?1:-1,0);
  // The columns run to the left; inside a price the arrows still move its cursor.
  else if(e.key==='ArrowLeft'&&(whole||still&&el.selectionStart===0))move(0,1);
  else if(e.key==='ArrowRight'&&(whole||still&&el.selectionEnd===el.value.length))move(0,-1);
  else if(e.key==='Escape'){
   const i=Number(el.closest('[data-line]').dataset.line),line=view.lines[i];
   if(line.text[el.dataset.price]===undefined)return;
   e.preventDefault();fresh(line);delete line.text[el.dataset.price];paint(i);count();el.select();
  }
 });
 sheet.addEventListener('close',()=>{if(!sheet.open)view=null;});

 function open(ids){
  if(!known||!canEdit()||held())return;
  const products=catalogue()?.products||[],place=new Map(order().map((id,i)=>[id,i])),roots=new Map(products.map(p=>[p.id,p.family_id||p.id]));
  // In the order of the list; what the filter hides now comes last, in the order it was ticked.
  const at=id=>place.get(roots.get(id))??Infinity,{lines,rest}=priceLines(products,[...ids].sort((a,b)=>at(a)-at(b)||0));
  if(!lines.length){notify('المنتجات المحددة لم تعد في القائمة. يلزم تحديث القسم ثم تحديدها من جديد.',{kind:'info'});return;}
  view={lines,rest,review:null,items:null,request:null,undo:null,at:null,fix:null};
  openSheet(tableHTML(view));paintAll();
  if(desktop())input(0,lines[0].base.fx?'price_usd':'price').focus({preventScroll:true});
 }
 return {
  ready:()=>Boolean(known)&&canEdit(),open,
  /** Whether the server has the function: asked once a session, with a review of nothing, and once for each read of the catalogue until it answers. */
  async learn(){
   const data=catalogue(),p=data?.products?.find(p=>!p.family_id);if(known!==null||tried===data||!canEdit()||!p)return;
   tried=data;
   const read=++asked,at=session(),current=()=>read===asked&&at===session();
   try{const answer=await backend.productPrices([{id:p.id,was:{price:num(p.price)},set:{}}]);if(!current())return;known=Array.isArray(answer?.results);if(known)rate=num(answer.rate);}
   // Any other failure is asked again with the next read of the catalogue.
   catch(e){if(current()&&(missingFunction(e)||e.code==='PT403'))known=false;}
   if(known&&current())painted();
  },
  reset(){known=null;asked++;tried=null;view=null;},
  click(action,value,press){
   if(!form())return;
   if(action==='prices-tool')return tool(press.getAttribute('aria-expanded')!=='true');
   if(action==='prices-apply'){const {cells}=plan();if(!cells?.length)return;tool(false);return fill(cells,`تغيّر ${FIELD[last.key].name} في ${counted(cells.length,'منتج','',{after:true})}.`);}
   if(action==='prices-undo'){for(const [line,text,fx] of view.undo||[]){line.text=text;line.fx=fx;}paintAll();say('عادت الأسعار كما كانت قبل ذلك.');return;}
   if(action==='prices-reset'){const line=view.lines[Number(value)];fresh(line);line.text={};line.fx=undefined;paint(Number(value));count();return go(Number(value),view.at?.key||'price');}
   if(action==='prices-table')return level.pop();
   if(action==='prices-fix'){const i=view.lines.findIndex(l=>l.id===value);view.fix={i,key:view.lines[i].refused?.key||'price'};return level.pop();}
   if(action==='prices-save')return void save(press);
  }
 };
}
