// Named views are per operator and per directory. Persist criteria, never result rows.
import {escapeHTML as E} from './console-model.js';
import {readWorkColumns,applyWorkColumns} from './console-daily-tables.js';

const take=(obj,keys)=>Object.fromEntries(keys.map(k=>[k,obj[k]]));
export function criteria(s){
 switch(s.route){
 case 'orders':return s.orders.filters;
 case 'teams':return !s.teams.tab||s.teams.tab==='live'?s.teams.filters:null;
 case 'staff':return ['admin','training'].includes(s.users.role)?null:{role:s.users.role,query:s.users.query,withoutTeam:s.users.role==='marketer'&&!!s.users.withoutTeam};
 case 'catalogue':return s.catalogue.tab==='products'?s.catalogue.filters:null;
 case 'stock':return s.stock.tab==='inventory'&&s.stock.warehouse?take(s.stock,['warehouse','search','category','availability','sort']):null;
 case 'invoices':return take(s.invoices,['warehouse','status','search']);
 case 'finance':return {query:s.query,due:!!s.filters.due};
 case 'activity':return s.audit.filters;
 default:return null;
 }
}
export function normalizeView(template,source){
 if(!source || typeof source!=='object')return null;
 const result={};
 for(const [key,value] of Object.entries(template)){
  const input=source[key];
  if(Array.isArray(value)){
   if(!Array.isArray(input)||input.some(v=>typeof v!=='string'||!/^\w{1,40}$/.test(v)))return null;
   result[key]=input;
  }else if(typeof input===typeof value&&['string','boolean','number'].includes(typeof input)){
   result[key]=input;
  }else return null;
 }
 if(result.role&&!['marketer','manager','supervisor','deputy','captain'].includes(result.role))return null;
 return result;
}
function read(key){
 try{
  const entries=JSON.parse(localStorage.getItem(key)||'[]');
  return Array.isArray(entries)?entries.filter(x=>typeof x?.name==='string'&&x.filters):[];
 }catch{return [];}
}
// A list drawn again in place (the catalogue's results slot) keeps its bar: only the pressed view follows the filters.
const pressed=new WeakMap();
export function syncViews(page){for(const bar of page.querySelectorAll('.nc-view-list'))pressed.get(bar)?.();}
export function mountViews(page,s,key,{apply,notify,confirmAction,icon,leaveGuard}){
 const filters=criteria(s);
 if(!filters||!key)return;
 const route=s.route,storage=key+':views:1:'+route;
 const entries=read(storage);
 const bar=document.createElement('div');
 bar.className='nc-view-list';
 const head=page.querySelector('.page-heading, .orders-bar')||page.firstElementChild;
 if(!head)return;
 const create=document.createElement('button');
 create.type='button';create.className='button secondary nc-save-view';
 create.innerHTML=icon('star-four')+'<span>حفظ العرض</span>';
 if(route==='orders'){
  const menu=head.querySelector('[data-popover="views"] .popover-panel');
  if(menu){create.className='menu-item';menu.prepend(create);}
  else bar.append(create);
 }else{
  // A section with a row of quiet tools takes the button there.
  const tools=page.querySelector('[data-view-tools]');
  if(tools){create.className='button text nc-save-view';tools.append(create);}
  else (head.querySelector('.heading-actions')||bar).prepend(create);
 }
 head.after(bar);
 function write(list){
  try{localStorage.setItem(storage,JSON.stringify(list));return true;}
  catch{notify('تعذّر حفظ العروض على هذا المتصفح. يلزم التحقق من مساحة التخزين.',{kind:'error'});return false;}
 }
 const live=()=>bar.isConnected&&s.route===route;
 function edit(index){
  const current=entries[index],dialog=document.createElement('dialog');
  dialog.className='nc-view-dialog';dialog.setAttribute('aria-labelledby','nc-view-label');
  dialog.innerHTML='<form data-unsaved><h2 id="nc-view-label">'+(current?'تعديل العرض':'حفظ عرض جديد')+'</h2>'+
   '<label>اسم العرض<input name="title" maxlength="48" required pattern=".*\\S.*" autofocus autocomplete="off"></label>'+
   (current?'<label><input type="checkbox" name="replace"> تحديث الفلاتر والأعمدة من القائمة الحالية</label>':'')+
   '<p>يُحفظ الاسم والبحث والفلاتر وترتيب الأعمدة لحسابك على هذا المتصفح. تجنّب حفظ معلومات شخصية على جهاز مشترك.</p>'+
   '<div role="alert"></div><footer><button type="submit" class="button primary">حفظ</button><button type="button" class="button secondary">رجوع</button>'+
   (current?'<button type="button" class="button text" data-remove>حذف العرض</button>':'')+'</footer></form>';
  const form=dialog.firstChild,input=form.elements.namedItem('title');
  input.value=current?.name||'';
  const leave=leaveGuard.window(dialog);
  dialog.querySelector('button.secondary').onclick=()=>void leave();
  dialog.querySelector('[data-remove]')?.addEventListener('click',async()=>{
   dialog.close();
   if(await confirmAction('حذف العرض؟','سيُحذف الاختصار فقط، وتبقى السجلات كما هي.','حذف','danger')&&live()){
    if(write(entries.filter(x=>x!==current))){entries.splice(index,1);paint();create.focus();}
   }
  });
  form.onsubmit=e=>{
   e.preventDefault();e.stopPropagation();
   if(!live()){dialog.close();notify('تغيّرت القائمة. يلزم فتح حفظ العرض من جديد.',{kind:'info'});return;}
   const name=input.value.trim(),error=dialog.querySelector('[role=alert]');
   if(!name||entries.some((x,i)=>i!==index&&x.name===name)){error.textContent='يلزم اختيار اسم فريد لهذا العرض.';input.focus();return;}
   const replace=!current||form.elements.namedItem('replace').checked;
   const next=replace?{name,filters:structuredClone(criteria(s)),columns:readWorkColumns()}:{...current,name};
   const nextList=entries.slice();nextList[index]=next;
   if(!write(nextList))return;
   entries[index]=next;dialog.close();paint();bar.querySelectorAll('.nc-view-open')[index].focus();
   notify('حُفظ العرض على هذا المتصفح.');
  };
  document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 }
 create.onclick=()=>{const pop=create.closest('details');if(pop)pop.open=false;edit(entries.length);};
 function paint(){
  bar.querySelectorAll('.nc-view-chip').forEach(el=>el.remove());
  entries.forEach((v,i)=>{
   const item=document.createElement('span');item.className='nc-view-chip';
   const f=normalizeView(filters,v.filters);
   item.innerHTML='<button class="nc-view-open" type="button" aria-pressed="'+(!!f&&JSON.stringify(f)===JSON.stringify(filters))+'">'+E(v.name)+'</button>'+
    '<button type="button" aria-label="تعديل العرض '+E(v.name)+'">'+icon('dots-three')+'</button>';
   item.firstChild.onclick=()=>{
    if(!f)return notify('تغيّر تعريف الفلاتر. يلزم تعديل العرض وتحديثه من القائمة الحالية.',{kind:'info'});
    if(route==='stock'&&s.stock.warehouses&&!s.stock.warehouses.some(w=>w.id===f.warehouse))return notify('المستودع المحفوظ غير متاح.',{kind:'info'});
    if(v.columns)applyWorkColumns(v.columns);
    apply(route,structuredClone(f));
   };
   item.lastChild.onclick=()=>edit(i);bar.append(item);
  });
 }
 paint();
 pressed.set(bar,()=>bar.querySelectorAll('.nc-view-chip').forEach((item,i)=>{
  const f=entries[i]&&normalizeView(filters,entries[i].filters);
  item.firstChild.setAttribute('aria-pressed',String(!!f&&JSON.stringify(f)===JSON.stringify(filters)));
 }));
 if(route==='finance'||(route==='staff'&&s.users.role==='marketer')){
  const btn=document.createElement('button'),finance=route==='finance';
  btn.type='button';btn.className='button secondary nc-scope-filter';
  const field=finance?'due':'withoutTeam';
  btn.dataset.scopeFilter=field;
  btn.setAttribute('aria-pressed',String(filters[field]));
  btn.textContent=finance?'مبالغ مستحقة فقط':'مسوّقات بلا فريق';
  btn.onclick=()=>apply(route,{...filters,[field]:!filters[field]});
  // On a desk it is one of the list's own filters.
  const search=matchMedia('(max-width:760px)').matches?null:page.querySelector('.panel > .toolbar > .page-search');
  search?search.after(btn):bar.prepend(btn);
 }
}
