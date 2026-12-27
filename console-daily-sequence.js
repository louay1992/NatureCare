import {number as N} from './console-model.js';

const sequences={
 orders:['orders','order'],teams:['teams','team-details'],staff:['users','user-details']
};
export function cursor(state,route,id){
 const source=sequences[route];
 if(!source||state.route!==route||!id)return null;
 const [key,action]=source,dir=state[key],result=dir.result;
 if(dir.error||dir.pageError||!result?.rows?.length||(route==='teams'&&dir.tab!=='live')||
    (route==='staff'&&result.role!==dir.role))return null;
 const index=result.rows.findIndex(row=>row.id===id);
 const position=Number(result.offset||0)+index,total=Number(result.total);
 if(index<0||!Number.isInteger(total)||position>=total||total<2)return null;
 return {action,index,total,position,dir,result};
}
// No automatic mutation or implicit acceptance. Previous/next are read-only and
// get their destination from the same directory and filtering state as the list.
export function showSequence(sheet,state,route,id,api){
 const item=cursor(state,route,id),body=sheet.querySelector('.sheet-body');
 if(!item||!body||body.querySelector('.nc-sequence'))return;
 const {position,total,result,dir,index,action}=item;
 const bar=document.createElement('nav');
 bar.className='nc-sequence';bar.setAttribute('aria-label','التنقل بين نتائج القائمة');
 bar.innerHTML='<button type="button" class="button secondary" '+(position?'':'disabled')+'>السابق</button>'+
  '<b role="status">'+N(position+1)+' من '+N(total)+'</b>'+
  '<button type="button" class="button secondary" '+(position+1<total?'':'disabled')+'>التالي</button>';
 body.prepend(bar);
 async function step(delta){
  if(api.blocked()||!bar.isConnected||!sheet.open||state.route!==route||dir.loading)return;
  if(dir.result!==result){api.notify('تغيّرت القائمة. افتح السجل من النتائج الحالية.',{kind:'info'});return;}
  const wanted=position+delta;
  if(wanted<0||wanted>=total)return;
  const previous=dir.offset;
  let next=result.rows[index+delta];
  if(!next){
   const size=api.sizes[route];
   dir.offset=Math.floor(wanted/size)*size;
   bar.setAttribute('aria-busy','true');
   bar.querySelector('b').textContent='جارٍ التحميل…';
   await api.load[route]();
   if(!bar.isConnected||state.route!==route||!sheet.open)return;
   bar.removeAttribute('aria-busy');
   if(!dir.error&&!dir.pageError)next=dir.result?.rows?.[wanted-Number(dir.result.offset||0)];
   if(!next?.id||next.id===id){
    if(dir.error)dir.offset=previous;
    bar.querySelector('b').textContent=dir.error||dir.pageError?'تعذّر التحميل':'تغيّرت النتائج';
    return;
   }
  }
  if(api.blocked()||dir.loading)return;
  await api.open(route,next.id,action,delta);
 }
 bar.firstChild.onclick=()=>step(-1);
 bar.lastChild.onclick=()=>step(1);
}
