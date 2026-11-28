import {localPhone,staffRoles} from './staff-fields.js';
import {escapeHTML as E,MEMBER_STATES} from './console-model.js';

const screen=document.getElementById('screen'), message=document.getElementById('message');
const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey:'naturecare-sales-auth'}});
function login(){
  screen.innerHTML='<h1>دخول حساب المبيعات</h1><form id="login"><label class="field">رقم الموبايل<input required name="phone" type="tel" autocomplete="username" dir="ltr"></label><label class="field">كلمة المرور<input required name="password" type="password" autocomplete="current-password" dir="ltr"></label><button class="button primary">دخول</button></form>';
}
async function profile(){
  const {data:p,error}=await client.rpc('staff_my_profile');
  if(error||!p)throw Error('تعذر فتح حساب المبيعات. تحقق من الحساب والاشتراك.');
  const team=p.role==='marketer'?'<p>'+E(p.team?p.team+' · '+(MEMBER_STATES[p.membership]||''):'بانتظار تحديد الفريق')+'</p>':'';
  const forms=p.role==='supervisor'?p.teams.map(t=>`<form data-team="${E(t.id)}"><h2>${E(t.name)}</h2><label class="field">نسبة ربح المشرفة (%)<input name="margin" type="number" step="0.01" required value="${E(t.margin)}"></label><button class="button primary">حفظ النسبة</button></form>`).join(''):'';
  screen.innerHTML=`<span class="badge green">${E(staffRoles[p.role])}</span><h1>${E(p.name)}</h1>${p.province?'<p>'+E(p.province)+'</p>':''}${team}${forms}<button id="logout" class="button secondary">خروج</button>`;
}
screen.addEventListener('submit',async event=>{
  event.preventDefault();
  const f=event.target;if(screen.inert)return;
  screen.inert=true;message.textContent='';
  try{
    if(f.id==='login'){
      const phone=localPhone(f.elements.phone.value);
      const {error}=await client.auth.signInWithPassword({email:phone+'@sales.naturecare.local',password:f.elements.password.value});
      if(error)throw Error('تحقق من رقم الموبايل وكلمة المرور.');
      f.elements.password.value='';
    }else{
      const {error}=await client.rpc('staff_set_default_margin',{p_team:f.dataset.team,p_margin:Number(f.elements.margin.value)});
      if(error)throw Error(error.message);
      message.textContent='حُفظت النسبة.';
    }
    await profile();
  }catch(e){message.textContent=e.message;}finally{screen.inert=false;}
});
screen.addEventListener('click',async e=>{
  if(e.target.id==='logout'){await client.auth.signOut({scope:'local'});message.textContent='';login();}
});
login();
const {data}=await client.auth.getSession();
if(data.session)try{await profile();}catch(e){message.textContent=e.message;}
