import {blankDiagnostics,diagnosticsPanel,diagnosticsController} from './console-diagnostics.js';

const ownerRoute=new URLSearchParams(location.search).get('owner')==='1';
const consoleKey=DELIVERY_CONFIG.sessionNamespace?DELIVERY_CONFIG.sessionNamespace+'-console-auth':'naturecare-console-auth';
const storageKey=ownerRoute?'sb-subscription-owner-auth':consoleKey;
const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey}});
const gate=new DeliverySession(storageKey);
const model=blankDiagnostics();
const root=document.getElementById('diagnostic-page');
const back=document.getElementById('diagnostic-back');
if(!ownerRoute){
 back.href='/console#diagnostics';
 back.textContent='العودة إلى لوحة الإدارة';
}

let generation=0,userId=null;
const active=()=>Boolean(userId)&&!gate.blocked;
async function rpc(name,args){
 const {data,error}=await client.rpc(name,args);
 if(error)throw error;
 return data;
}
const controller=diagnosticsController({
 model,rpc,active,render:()=>{root.innerHTML=diagnosticsPanel(model);},
 isOwner:()=>rpc('is_subscription_owner'),verifyOwner:onFailure=>OwnerMfa.ensure(onFailure),
});

function showStatus(message){
 const status=document.createElement('p');
 status.className='panel diagnostic-message';
 status.setAttribute('role','status');
 status.textContent=message;
 root.replaceChildren(status);
}
function lock(){
 ++generation;
 userId=null;
 controller.reset();
 OwnerMfa.reset();
 showStatus('سجّل الدخول إلى اللوحة لعرض تقارير التطبيقات.');
}
async function boot(){
 const snapshot=++generation;
 if(gate.blocked){lock();return;}
 showStatus('جارٍ التحقق من الجلسة…');
 try{
  const {data,error}=await client.auth.getSession();
  if(snapshot!==generation)return;
  if(error)throw error;
  if(!data?.session?.user?.id||gate.blocked){lock();return;}
  userId=data.session.user.id;
  OwnerMfa.activate(client,()=>snapshot===generation&&active());
  void controller.load();
  controller.start();
 }catch(_){
  if(snapshot===generation)showStatus('تعذّر التحقق من الجلسة. حدّث الصفحة للمحاولة مجدداً.');
 }
}
client.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT')lock();
 if(event==='SIGNED_IN'&&userId&&session?.user?.id&&session.user.id!==userId){
  lock();
  setTimeout(()=>void boot(),0);
 }
});
window.addEventListener('storage',event=>{
 if(event.key===gate.marker&&gate.blocked)lock();
});
void boot();
