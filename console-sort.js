// Sorting a list from the headings of its columns. The first press is the direction that is useful for the column (names from the
// first letter, amounts from the highest), the second the other one, the third the list as it always was.
//  · SORTS: what can be sorted in each list, in the names of the server (20261231035800_list_sorts.sql);
//  · heads(): the headings, with an arrow and aria-sort. A list that the server cannot sort keeps its plain ones;
//  · sortField(): the same choice for the filters sheet of a phone, and for a view without headings;
//  · createSorts(): what is chosen in each list, and the order of the lists that are whole in the browser. console-app.js
//    makes one and tells it how each list is read again.
import {escapeHTML as E} from './console-model.js';
import {icon} from './console-views.js';
import {missingFunction} from './console-errors.js';

// ---- what can be sorted -----------------------------------------------------------------------------------------------
// The directions of a column with what each is called, the first press first.
const WORDS=[['asc','أبجديًا'],['desc','عكس الأبجدية']],MONEY=[['desc','الأعلى أولًا'],['asc','الأقل أولًا']],COUNT=[['desc','الأكثر أولًا'],['asc','الأقل أولًا']],
 DATES=[['desc','الأحدث أولًا'],['asc','الأقدم أولًا']],states=(first,last)=>[['asc',first],['desc',last]];
// A state and a word are looked for from one end; an amount, a count and a date from both: a menu offers what is looked for.
const both=new Set([MONEY,COUNT,DATES]);
const column=(label,ways,more)=>({label,ways,...more});
const PEOPLE=states('الفعّالة أولًا','الموقوفة أولًا');
const leader={server:true,blank:'name_asc',columns:{name:column('الاسم',WORDS),teams:column('الفرق',COUNT),marketers:column('المسوّقات',COUNT),province:column('المحافظة',WORDS),
 status:column('الحالة',PEOPLE),balance:column('الرصيد',MONEY),held:column('قيد القبض',MONEY)}};
/**
 * {list: {server: sorted by the server, page by page; blank: the value of the list as it always was; said: what that is called,
 *  where it is none of the columns; menu: the choices it had before; columns: {column: {label, ways, names: where a direction has a
 *  name of its own; old: a server without the other sorts knows it}}}}.
 */
export const SORTS={
 orders:{server:true,blank:'newest',menu:[['newest','الأحدث أولًا'],['oldest','الأقدم أولًا'],['updated','آخر تحديث'],['total_desc','الأعلى مبلغًا'],['total_asc','الأقل مبلغًا']],columns:{
  number:column('رقم الطلب',DATES,{names:{desc:'newest',asc:'oldest'},old:true}),total:column('المبلغ',MONEY,{old:true}),customer:column('الزبون',WORDS),captain:column('الكابتن',WORDS),area:column('المنطقة',WORDS),
  status:column('الحالة',states('الجديدة أولًا','الملغاة أولًا'))}},
 teams:{server:true,blank:'',said:'رقم الفريق',columns:{name:column('اسم الفريق',WORDS),marketers:column('المفعّلات',COUNT),supervisor:column('المشرفة',WORDS),pending:column('طلبات الانضمام',COUNT)}},
 'users:captain':{server:true,blank:'name_asc',columns:{name:column('الكابتن',WORDS),warehouse:column('المستودع',WORDS),province:column('المحافظة',WORDS),areas:column('المناطق',COUNT),
  due:column('المستحق للإدارة',MONEY),delivered:column('طلبات مسلّمة',COUNT),status:column('الحالة',PEOPLE)}},
 'users:marketer':{server:true,blank:'name_asc',columns:{name:column('المسوّقة',WORDS),team:column('الفريق',WORDS),supervisor:column('المشرفة',WORDS),province:column('المحافظة',WORDS),
  status:column('العضوية',states('المقبولة أولًا','الموقوفة أولًا')),balance:column('الرصيد',MONEY),held:column('قيد القبض',MONEY)}},
 'users:supervisor':leader,'users:manager':leader,'users:deputy':leader,
 transfers:{server:true,blank:'',said:'آخر تحديث',columns:{number:column('رقم المناقلة',DATES),source:column('المصدر',WORDS),captain:column('الكابتن',WORDS),status:column('الحالة',states('المسودات أولًا','الملغاة أولًا')),
  remaining:column('في الطريق',COUNT),differences:column('الفروقات',COUNT)}},
 invoices:{server:true,blank:'',said:'الأحدث إضافة',columns:{number:column('رقم الفاتورة',DATES),warehouse:column('المستودع',WORDS),sender:column('المُرسل',WORDS),received:column('تاريخ الاستلام',DATES),lines:column('الأصناف',COUNT),
  status:column('الحالة',states('غير المعتمدة أولًا','المرفوضة أولًا'))}},
 // One warehouse has three orders on the server, each with one direction, and its own menu.
 stock:{blank:'name',columns:{name:column('المنتج',WORDS.slice(0,1),{names:{asc:'name'}}),quantity:column('المتاح',COUNT.slice(0,1),{names:{desc:'quantity'}}),recent:column('آخر حركة',DATES.slice(0,1),{names:{desc:'recent'}})}},
 // A captain's warehouse, where the server says how long each product lasts: what runs out first is the list as it opens.
 'stock:days':{blank:'urgent',columns:{days:column('يكفي',[['asc','ينفد أولًا']],{names:{asc:'urgent'}}),name:column('المنتج',WORDS.slice(0,1),{names:{asc:'name'}}),quantity:column('المتاح',COUNT.slice(0,1),{names:{desc:'quantity'}}),recent:column('آخر حركة',DATES.slice(0,1),{names:{desc:'recent'}})}},
 // «ينفد قريبًا»: three orders too, the one that runs out first before the others.
 runout:{blank:'urgent',columns:{days:column('يكفي',[['asc','الأقرب نفادًا أولًا']],{names:{asc:'urgent'}}),sold:column('مبيع 28 يومًا',COUNT.slice(0,1),{names:{desc:'sold'}}),name:column('المنتج',WORDS.slice(0,1),{names:{asc:'name'}})}},
 // ---- whole in the browser ----
 products:{blank:'',said:'الترتيب الأساسي',columns:{name:column('المنتج',WORDS),category:column('الصنف',WORDS),price:column('السعر',MONEY),cost:column('التكلفة',MONEY),limit:column('حد الطلب',COUNT),
  stock:column('المتاح',[['asc','الأقل أولًا'],['desc','الأكثر أولًا']],{both:true}),availability:column('التوفّر',states('المتاحة أولًا','غير المتاحة أولًا')),issues:column('الجاهزية',[['desc','الناقصة أولًا'],['asc','الجاهزة أولًا']]),
  status:column('الحالة',states('المنشورة أولًا','المؤرشفة أولًا'))}},
 collections:{blank:'',columns:{name:column('المجموعة',WORDS),kind:column('النوع',WORDS),status:column('الحالة',states('المسودات أولًا','المنتهية أولًا')),starts:column('بداية الفترة',DATES),products:column('المنتجات',COUNT),
  position:column('الترتيب',[['asc','من الأول'],['desc','من الأخير']])}},
 categories:{blank:'',columns:{name:column('الصنف',WORDS),products:column('المنتجات',COUNT),published:column('المنشور',COUNT),position:column('الترتيب',[['asc','من الأول'],['desc','من الأخير']]),status:column('الحالة',states('الفعّالة أولًا','المتوقفة أولًا'))}},
 finance:{blank:'due_desc',columns:{name:column('الكابتن',WORDS),due:column('المبلغ المطلوب منه',MONEY),delivered:column('المستحق عن الطلبات المسلّمة',MONEY),paid:column('الدفعات المستلمة',MONEY)}},
 warehouses:{blank:'',columns:{name:column('المستودع',WORDS),province:column('المحافظة',WORDS),captain:column('الكابتن',WORDS),products:column('أصناف موجودة',COUNT),low:column('منخفض أو نافد',COUNT)}},
 joins:{blank:'requested_asc',columns:{name:column('المسوّقة',WORDS),team:column('الفريق',WORDS),requested:column('تاريخ الطلب',[['asc','الأقدم أولًا'],['desc','الأحدث أولًا']],{both:true})}},
 practice:{blank:'',columns:{name:column('الفريق',WORDS),supervisor:column('المشرفة',WORDS),manager:column('مديرة المبيعات',WORDS),deputy:column('النائبة',WORDS)}}
};
const nameOf=(key,c,way)=>c.names?.[way]||key+'_'+way;
/** Every value of a list, but the one that is none of its columns. */
export const sortsOf=list=>Object.entries(SORTS[list].columns).flatMap(([key,c])=>c.ways.map(([way])=>nameOf(key,c,way)));
/** → {column, way} of a value, or null: the list as it always was, or a choice that no heading shows. */
export function readSort(list,value){
 for(const [key,c] of Object.entries(SORTS[list]?.columns||{}))for(const [way] of c.ways)if(value&&nameOf(key,c,way)===value)return {column:key,way};
 return null;
}
/** The value after a press on this heading. */
export function nextSort(list,current,key){
 const spec=SORTS[list],c=spec?.columns[key];if(!c)return current;
 // The list as it was is one of the steps, and may be a direction of this very column: then there are two.
 const steps=[...new Set([...c.ways.map(([way])=>nameOf(key,c,way)),spec.blank])];
 return steps[(steps.indexOf(current)+1)%steps.length];
}
const saidOf=(list,value)=>{const at=readSort(list,value);return at?SORTS[list].columns[at.column].ways.find(([way])=>way===at.way)[1]:SORTS[list].said||'الترتيب الأساسي';};
/** The choices of a menu: [value, words]. `server`: whether it knows the sorts; without them only the ones it had. */
export function sortOptions(list,current,{server=true}={}){
 const spec=SORTS[list],own=readSort(list,spec.blank),out=spec.menu?[...spec.menu]:own?[]:[[spec.blank,saidOf(list,spec.blank)]];
 for(const [key,c] of Object.entries(spec.columns)){
  for(const [i,[way,said]] of c.ways.entries()){
   const value=nameOf(key,c,way);
   if(spec.server&&!server&&!c.old&&value!==current)continue;
   if(!out.some(o=>o[0]===value)&&(!i||both.has(c.ways)||c.both||value===current||value===spec.blank))out.push([value,c.label+': '+said]);
  }
 }
 return out;
}

// ---- the order of a list in the browser -------------------------------------------------------------------------------
const words=new Intl.Collator('ar',{numeric:true,sensitivity:'base'}),empty=v=>v==null||v===''||Number.isNaN(v);
/** Arabic letters without their marks, numbers inside a name as numbers, amounts as amounts; the empty ones last both ways. */
function comparing(way){
 const turn=way==='desc'?-1:1;
 return (a,b)=>empty(a)||empty(b)?empty(a)-empty(b):turn*(typeof a==='number'||typeof b==='number'?Number(a)-Number(b):words.compare(String(a),String(b)));
}
/** The rows in the order of a value, equal ones as they came. columns: {column: row → its amount or its words}. */
export function arrange(rows,value,columns){
 const [,key,way]=/^(\w+)_(asc|desc)$/.exec(value||'')||[],of=Object.hasOwn(columns,key||'')?columns[key]:null;if(!of)return [...rows];
 const compare=comparing(way);
 return rows.map((row,i)=>[of(row),i,row]).sort((a,b)=>compare(a[0],b[0])||a[1]-b[1]).map(x=>x[2]);
}
// The rows of a list whose order was taken before: each where it was, and a new one at its place between them.
function settle(rows,{at,of,compare},id){
 const placed=rows.filter(row=>at.has(id(row))).sort((a,b)=>at.get(id(a))-at.get(id(b)));
 for(const row of rows)if(!at.has(id(row))){
  let i=placed.findIndex(x=>compare(of(row),of(x))<0);if(i<0)i=placed.length;
  const before=i?at.get(id(placed[i-1])):-1,after=i<placed.length?at.get(id(placed[i])):before+2;
  at.set(id(row),(before+after)/2);placed.splice(i,0,row);
 }
 return placed;
}

// ---- the headings -----------------------------------------------------------------------------------------------------
const arrows=()=>`<span class="nc-sort-arrows" aria-hidden="true">${icon('caret-up')}${icon('caret-down')}</span>`;
/**
 * → th(column, label, {attrs, before}): the heading of one column, whole. `before` stands before the label (the box of the page).
 * Its words are its text alone, so that what reads the headings (console-daily-tables.js) reads them as before.
 */
export function heads(s,list){
 const sorts=s?.sorts,spec=SORTS[list],value=spec&&sorts?.of(list);
 return (key,label,{attrs='',before=''}={})=>{
  const c=spec?.columns[key],ready=!!sorts&&!!c&&sorts.ready(list,key);
  if(!sorts||!c||ready===false&&sorts.known!==null)return `<th scope="col"${attrs}>${before}${label?E(label):'<span class="sr-only">الإجراءات</span>'}</th>`;
  // While the server is asked, the room of the arrow is kept, so that nothing moves when it comes.
  if(!ready)return `<th scope="col"${attrs}>${before}<span class="nc-sort nc-sort-wait">${E(label)}</span></th>`;
  const at=readSort(list,value),way=at?.column===key?at.way:'',next=nextSort(list,value,key),here=readSort(list,next)?.column===key;
  const sorted=way?` aria-sort="${way==='asc'?'ascending':'descending'}"`:'',said=here?'الترتيب: '+saidOf(list,next):'العودة إلى الترتيب: '+saidOf(list,next);
  if(next===value)return `<th scope="col"${attrs}${sorted}>${before}<span class="nc-sort"${way?` data-way="${way}"`:''}>${E(label)}${arrows()}</span></th>`;
  return `<th scope="col"${attrs}${sorted}>${before}<button type="button" class="nc-sort" data-sort-by="${E(list)}:${E(key)}"${way?` data-way="${way}"`:''} title="${E(said)}">${E(label)}${arrows()}</button></th>`;
 };
}
/** «الترتيب» among the filters: a phone has no headings. Nothing while the server cannot sort the list. */
export function sortField(s,list){
 const sorts=s?.sorts;if(!sorts||!Object.keys(SORTS[list].columns).some(key=>sorts.ready(list,key)))return '';
 const value=sorts.of(list);
 return `<label class="field compact nc-sort-field"><span>الترتيب</span><select data-sort-list="${E(list)}" aria-label="الترتيب">${sortOptions(list,value,{server:sorts.known!==false}).map(([v,label])=>`<option value="${E(v)}"${v===value?' selected':''}>${E(label)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
}

// ---- what is chosen ---------------------------------------------------------------------------------------------------
/**
 * host: probe() → whether the server knows the sorts (it throws while that is not known); learned(), after its answer; read(list,
 * value), which draws or reads the list again from its first page; reveal(element of the list); own: {list: () → the value that the
 * section keeps itself}, which read() then stores.
 */
export function createSorts(host={}){
 const kept=new Map(),orders=new Map();let known=null,asking=0,turn=0;
 const own=list=>host.own?.[list],blank=list=>SORTS[list].blank;
 const ready=(list,key)=>!SORTS[list].server||SORTS[list].columns[key]?.old||known===true;
 /** The value of a list now. A server without the sorts lists as it always did. */
 function of(list){
  const value=own(list)?own(list)():kept.get(list)??blank(list),at=readSort(list,value);
  return at&&SORTS[list].server&&known===false&&!ready(list,at.column)?blank(list):value;
 }
 function set(list,value){orders.delete(list);if(!own(list))kept.set(list,value);}
 /** Asked once in a session, when the first of these lists is read. */
 async function learn(){
  if(known!==null||asking||!host.probe)return;
  const mine=asking=++turn;let answer=null;
  // Not known (the connection): the next reading of a list asks again.
  try{answer=await host.probe();}catch{}
  if(mine!==asking)return;
  asking=0;if(answer===null)return;
  known=!!answer;host.learned?.();
 }
 /** An answer that says the server has no such sort: the list is read again without it, and the headings are the plain ones. */
 function refused(error,list){
  // What was chosen, not of(list): the answer to the question may have come before this one.
  const value=own(list)?own(list)():kept.get(list),at=readSort(list,value);
  if(!at||value===blank(list)||!SORTS[list].server||SORTS[list].columns[at.column].old||!(missingFunction(error)||/ترتيب غير معروف/.test(error?.message||'')))return false;
  known=false;asking=0;kept.delete(list);
  return true;
 }
 async function choose(list,value,back){
  if(!SORTS[list]||value===of(list))return;
  set(list,value);
  // The list is drawn again, once at once and once with its answer: the keyboard stays on what was pressed.
  const at=()=>document.querySelector(back),stand=()=>{const to=at();if(to&&(!document.activeElement||document.activeElement===document.body))to.focus({preventScroll:true});};
  const reading=host.read?.(list,value);stand();await reading;stand();
  const head=at()?.closest('table');if(head)host.reveal?.(head.closest('.paged,.table-scroll')||head);
 }
 if(host.read)document.addEventListener('click',e=>{
  const by=e.target.closest?.('[data-sort-by]');if(!by)return;
  const cut=by.dataset.sortBy.lastIndexOf(':'),list=by.dataset.sortBy.slice(0,cut);
  void choose(list,nextSort(list,of(list),by.dataset.sortBy.slice(cut+1)),`#page [data-sort-by="${by.dataset.sortBy}"]`);
 });
 if(host.read)document.addEventListener('change',e=>{const by=e.target;if(by.matches?.('select[data-sort-list]'))void choose(by.dataset.sortList,by.value,`#page select[data-sort-list="${by.dataset.sortList}"]`);});
 return {of,set,ready,learn,refused,
  get known(){return known;},
  /** What the server is asked for: null for the list as it always was. */
  param(list){const value=of(list);return value===blank(list)?null:value;},
  /** A list that is whole in the browser. Its order is taken at the press: a row that changes stays where it is being read. */
  arrange(list,rows,columns,id=row=>row.id){
   const at=kept.has(list)&&readSort(list,of(list));if(!at)return [...rows];
   let order=orders.get(list);
   if(!order){
    order={at:new Map(arrange(rows,at.column+'_'+at.way,columns).map((row,i)=>[id(row),i])),of:columns[at.column],compare:comparing(at.way)};
    if(rows.length)orders.set(list,order);
   }
   return settle(rows,order,id);
  },
  /** Another section: what is chosen stays, and the lists are put in order anew when they are opened again. */
  leave(){orders.clear();},
  reset(){kept.clear();orders.clear();known=null;asking=0;}
 };
}
