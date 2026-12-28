import {number as N,escapeHTML as E} from './console-model.js';
import {catalogueLines,famOf} from './console-catalogue.js';

const sequences={
 orders:['orders','order'],teams:['teams','team-details'],staff:['users','user-details'],catalogue:['catalogue','edit']
};
export function cursor(state,route,id){
 const source=sequences[route];
 if(!source||state.route!==route||!id)return null;
 const [key,action]=source,dir=state[key];let {result}=dir;
 if(route==='catalogue'){
  // The products are read all at once: their pages are cut from the list as it is filtered and sorted now, an option by its product.
  const p=dir.tab==='products'&&dir.data?.products.find(p=>p.id===id),lines=p?catalogueLines(state):[];
  id=famOf(p)||id;result={rows:lines.map(id=>({id})),offset:0,total:lines.length};
 }
 if(dir.error||dir.pageError||!result?.rows?.length||(route==='teams'&&dir.tab!=='live')||
    (route==='staff'&&result.role!==dir.role))return null;
 const index=result.rows.findIndex(row=>row.id===id);
 const position=Number(result.offset||0)+index,total=Number(result.total);
 if(index<0||!Number.isInteger(total)||position>=total||total<2)return null;
 return {action,index,total,position,dir,result};
}
// The move of each bar on screen. A bar that came back as plain markup (a record kept while another was open over it)
// has none, and is drawn again.
const bars=new WeakMap();
// No automatic mutation or implicit acceptance. Previous/next are read-only and
// get their destination from the same directory and filtering state as the list.
// One bar serves every record it steps to: it stays where it is, under the finger, and only its numbers change.
export function showSequence(sheet,state,route,id,api){
 const body=api.host||sheet.querySelector('.sheet-body'),drawn=body?.querySelector('.nc-sequence');
 if(!cursor(state,route,id)||!body){drawn?.remove();return;}
 if(bars.has(drawn))return bars.get(drawn)(id);
 drawn?.remove();
 const bar=document.createElement('nav');
 bar.className='nc-sequence';bar.setAttribute('aria-label','التنقل بين نتائج القائمة');
 bar.innerHTML='<button type="button" class="button secondary">السابق</button><b role="status"></b>'+
  '<button type="button" class="button secondary">التالي</button>';
 const [back,count,on]=bar.children;
 // goal: the position the presses ask for, null at rest. Presses made while a page of the list is read add up to it.
 let at=id,goal=null,last=0,said='';
 function show(next){
  at=next;const {position,total}=cursor(state,route,at);
  // Said whole after each step: which record this is now, and its place.
  const text='<span class="sr-only">'+E(sheet.querySelector('#sheet-title')?.textContent||'')+'، </span>'+N(position+1)+' من '+N(total);
  if(text!==said)count.innerHTML=said=text;
  back.disabled=!position;on.disabled=position+1>=total;
 }
 const here=()=>bar.isConnected&&sheet.open&&state.route===route;
 async function run({position,result,dir,action}){
  const size=api.sizes[route],row=()=>result.rows[goal-Number(result.offset||0)];
  for(let read=null;!row();){
   const offset=Math.floor(goal/size)*size,before=dir.offset;
   if(offset!==read){
    read=dir.offset=offset;
    bar.setAttribute('aria-busy','true');
    count.textContent='جارٍ التحميل…';said='';
    await api.load[route]();
    bar.removeAttribute('aria-busy');
    if(!here())return;
    if(!dir.error&&!dir.pageError&&dir.result){result=dir.result;continue;}
    if(dir.error)dir.offset=before;
   }
   count.textContent=dir.error||dir.pageError?'تعذّر التحميل':'تغيّرت النتائج';said='';
   return;
  }
  if(!api.blocked()&&row().id!==at)await api.open(route,row().id,action,goal>position?1:-1);
 }
 async function step(delta){
  if(api.blocked()||!here())return;
  if(goal===null&&!await api.leave())return;
  if(api.blocked()||!here())return;
  if(goal!==null){goal=Math.min(last,Math.max(0,goal+delta));return;}
  const item=cursor(state,route,at);
  if(!item)return api.notify('تغيّرت القائمة. يلزم فتح السجل من النتائج الحالية.',{kind:'info'});
  last=item.total-1;goal=Math.min(last,Math.max(0,item.position+delta));
  try{if(goal!==item.position)await run(item);}finally{goal=null;}
 }
 back.onclick=()=>step(-1);
 on.onclick=()=>step(1);
 bars.set(bar,show);show(id);
 body.prepend(bar);
}
