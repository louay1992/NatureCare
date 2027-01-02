import {localPhone,staffRoles} from './staff-fields.js';
import {escapeHTML as E,MEMBER_STATES} from './console-model.js';
import {appWays,SALES_ROLES} from './marketer-app-links.js';

const icon=name=>`<svg class="icon" aria-hidden="true"><use href="/console-assets/icons.svg#${E(name)}"></use></svg>`;
// Sales accounts work in the marketer app; this page only points them there (and keeps the supervisor's team tools).
const getApp=()=>`<section class="mk-get-app" aria-labelledby="get-app-title"><h2 id="get-app-title">عملكِ اليومي في تطبيق المسوّقات</h2><p>الطلبات والمتجر والأرباح والإشعارات كلها في التطبيق. ادخلي فيه بالرقم وكلمة المرور نفسيهما.</p>${appWays(icon,{compact:true})}</section>`;

const screen=document.getElementById('screen'), message=document.getElementById('message');
const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey:'naturecare-sales-auth'}});
function login(){
  screen.innerHTML='<h1>دخول حساب المبيعات</h1><form id="login"><label class="field">رقم الموبايل<input required name="phone" type="tel" autocomplete="username" dir="ltr"></label><label class="field">كلمة المرور<input required name="password" type="password" autocomplete="current-password" dir="ltr"></label><button class="button primary">دخول</button></form>';
}
function teamPanel(team,data){
  const error=!data;
  const requests=error?'<p>تعذّر تحميل طلبات العضوية. حدّثي الصفحة لإعادة المحاولة.</p>':
    (data?.members||[]).filter(member=>member.status==='pending').map(member=>
      `<form data-member="${E(member.id)}"><strong>${E(member.name)}</strong> <bdi>${E(member.phone)}</bdi>
      <button class="button primary" name="decision" value="approve">قبول العضوية</button>
      <button class="button secondary" name="decision" value="reject">رفض العضوية</button></form>`
    ).join('')||'<p>لا توجد طلبات عضوية بانتظار الموافقة.</p>';
  const pricing=error?'':(data?.pricing||[]).length?`<h3>منتجات بانتظار تسعير مسوّقاتك</h3><p>أضافها الكابتن ولا ربح محفوظاً لها. تواصلي مع المسوّقة لتعتمدها من تطبيقها.</p>${data.pricing.map(p=>`<p><strong>طلب #${E(p.order_no)}</strong> · ${E(p.items||'')} · ${E(p.marketer)} <bdi dir="ltr">${E(p.phone||'')}</bdi> · الكابتن ${E(p.captain)}</p>`).join('')}`:'';
  return `<section><h2>${E(team.name)}</h2>${pricing}<h3>طلبات انضمام المسوّقات</h3>${requests}
    <form data-team="${E(team.id)}"><label class="field">نسبة ربح المشرفة (%)<input name="margin" type="number" step="0.01" required value="${E(team.margin)}"></label>
    <button class="button primary">حفظ النسبة</button></form></section>`;
}
async function profile(){
  const {data:p,error}=await client.rpc('staff_my_profile');
  if(error||!p)throw Error('تعذر فتح حساب المبيعات. تحقق من الحساب والاشتراك.');
  const team=p.role==='marketer'?'<p>'+E(p.team?p.team+' · '+(MEMBER_STATES[p.membership]||''):'بانتظار تحديد الفريق')+'</p>':'';
  let forms='';
  if(p.role==='supervisor'&&p.teams?.length){
    const panels=await client.rpc('commerce_team_panels');
    if(panels.error?.code==='PGRST202'){
      // A newly published page can briefly reach the previous server.
      for(const team of p.teams){
        const one=await client.rpc('commerce_team_console',{p_team:team.id});
        forms+=teamPanel(team,one.error?null:one.data);
      }
    }else forms=p.teams.map(team=>teamPanel(team,panels.error?null:panels.data?.[team.id])).join('');
  }
  screen.innerHTML=`<span class="badge green">${E(staffRoles[p.role])}</span><h1>${E(p.name)}</h1>${p.province?'<p>'+E(p.province)+'</p>':''}${team}${SALES_ROLES.includes(p.role)?getApp():''}${forms}<button id="logout" class="button secondary">خروج</button>`;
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
    }else if(f.dataset.member){
      const decision=event.submitter?.value;
      if(!['approve','reject'].includes(decision))return;
      if(decision==='reject'&&!window.confirm('تأكيد رفض طلب عضوية هذه المسوّقة؟'))return;
      const {error}=await client.rpc('commerce_decide_member',{p_member:f.dataset.member,p_approve:decision==='approve'});
      if(error)throw Error(error.message);
      message.textContent=decision==='approve'?'تم تفعيل عضوية المسوّقة.':'تم رفض طلب العضوية.';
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
