import {roles,practice} from './console-practice.js';
import {escapeHTML as E,counted} from './console-model.js';
import {watchDigits} from './console-ui.js';
const screen=document.getElementById('screen'),message=document.getElementById('message');
const key='nc-training-session',pendingKey='nc-training-order';
let challenge='',expires=0,resendAt=0,timer,busy=false,session=sessionStorage.getItem(key)||'';
const action=(a,label,style='secondary')=>'<button type="button" class="button '+style+'" data-task="'+a+'">'+label+'</button>';
const digits=value=>String(value).replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
function login(){
 clearInterval(timer);challenge='';session='';sessionStorage.removeItem(key);sessionStorage.removeItem(pendingKey);
 screen.innerHTML='<h1>دخول حساب التجربة</h1><p>يلزم استخدام الرقم وكلمة المرور اللذين أنشأتهما الإدارة للتدريب.</p><form id="login"><label class="field">رقم الموبايل<input name="phone" dir="ltr" required type="tel" placeholder="09xxxxxxxx" autocomplete="username"></label><label class="field">كلمة المرور<input name="password" type="password" required autocomplete="current-password"></label><button class="button primary">متابعة</button></form>';
}
function verify(data){
 challenge=data.challenge;expires=Date.now()+data.expiresIn*1000;resendAt=Date.now()+30000;clearInterval(timer);
 screen.innerHTML='<h1>يلزم التحقق من الدخول</h1><p>إدخال الرمز التجريبي <bdi>246810</bdi>. لا تُرسل رسالة إلى الرقم.</p><form id="verify"><label class="field">رمز التحقق<input class="otp" name="code" required minlength="6" maxlength="6" dir="ltr" inputmode="numeric" autocomplete="one-time-code"></label><small id="countdown"></small><button class="button primary">تأكيد الدخول</button></form><div class="button-row">'+action('resend','إعادة إرسال')+action('back','تغيير الرقم','text')+'</div>';
 function tick(){
  const seconds=Math.max(0,Math.ceil((expires-Date.now())/1000)),wait=Math.max(0,Math.ceil((resendAt-Date.now())/1000));
  document.getElementById('countdown').textContent=seconds?'صلاحية الرمز '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):'انتهت المهلة. يلزم الرجوع وإدخال الرقم وكلمة المرور.';
  const b=screen.querySelector('[data-task=resend]');b.disabled=busy||wait>0||seconds===0;b.textContent=wait?'إعادة الإرسال بعد '+wait+' ث':'إعادة إرسال';
  screen.querySelector('#verify button').disabled=busy||seconds===0;
 }
 tick();timer=setInterval(tick,500);screen.querySelector('input').focus();
}
const states={assigned:'مسند إلى الكابتن',in_delivery:'قيد التوصيل',delivered:'تم التسليم'};
async function view(){
 const {user,members=[],orders=[],teams=[]}=await practice({action:'view',session});
 clearInterval(timer);challenge='';
 let body='';
 if(user.role==='marketer')body=user.approved?'<form id="order"><label class="field">عدد قطع طلب التدريب<input name="quantity" type="number" value="1" min="1" max="20" required></label><button class="button primary">إرسال للكابتن</button></form>':'<p>بانتظار موافقة مشرفة الفريق. يلزم فتح حساب المشرفة للموافقة ثم تحديث الحالة.</p>';
 if(user.role==='supervisor')body=teams.map(t=>'<p>'+E(t.name)+(t.default_margin==null?'':' · نسبة الربح '+E(t.default_margin)+'%')+'</p>').join('')+'<h2>مسوّقات فريقي</h2>'+ (members.map(m=>'<article class="list-row"><b class="grow">'+E(m.name)+'</b>'+(m.approved?'معتمدة':action('approve:'+m.id,'موافقة'))+'</article>').join('')||'<p>لا طلبات انضمام حاليًا.</p>');
 if(['marketer','captain'].includes(user.role))body+='<h2>طلبات التجربة</h2>'+(orders.map(o=>'<article class="list-row"><div class="grow"><b>'+counted(o.quantity,'قطعة')+'</b><small> · '+states[o.status]+'</small></div>'+(user.role==='captain'&&o.status!=='delivered'?action('advance:'+o.id+':'+(o.status==='assigned'?'in_delivery':'delivered'),o.status==='assigned'?'بدء التوصيل':'تأكيد التسليم'):'')+'</article>').join('')||'<p>لا توجد طلبات تدريب بعد.</p>');
 if(user.role==='marketer'&&!user.team_id)body+='<form id="join-team"><label class="field">كود انضمام الفريق<input name="join_code" required pattern="[A-Za-z0-9]{6,24}" dir="ltr"></label><small>بعد الانضمام، تراجع مشرفة الفريق عضويتك.</small><button class="button secondary">طلب الانضمام</button></form>';
 if(['manager','deputy','admin'].includes(user.role))body='<p>نجح التحقق من هوية الحساب ودوره في بيئة التدريب.</p>';
 screen.innerHTML='<span class="badge green">'+roles[user.role]+'</span><h1>'+E(user.name)+'</h1>'+body+'<div class="button-row">'+action('view','تحديث الحالة')+action('logout','خروج','text')+'</div>';
}
async function run(fn){
 if(busy)return;busy=true;message.textContent='';screen.inert=true;
 try{await fn();}catch(e){message.textContent=e.message;if(session&&e.status===401)login();}
 finally{busy=false;screen.inert=false;}
}
screen.addEventListener('submit',e=>{
 e.preventDefault();const form=e.target,f=Object.fromEntries(new FormData(form));
 void run(async()=>{
  if(form.id==='login')verify(await practice({action:'login',phone:digits(f.phone.trim()),password:f.password}));
  if(form.id==='verify'){const r=await practice({action:'verify',challenge,code:digits(f.code)});clearInterval(timer);session=r.session;sessionStorage.setItem(key,session);await view();}
  if(form.id==='join-team'){await practice({action:'join-team',session,join_code:f.join_code});await view();}
  if(form.id==='order'){
   let pending=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
   if(!pending){pending={request:crypto.randomUUID(),quantity:Number(f.quantity)};sessionStorage.setItem(pendingKey,JSON.stringify(pending));}
   await practice({action:'order',session,...pending});sessionStorage.removeItem(pendingKey);await view();
  }
 });
});
screen.addEventListener('click',e=>{
 const button=e.target.closest('[data-task]');if(!button)return;
 const [task,id,to]=button.dataset.task.split(':');
 void run(async()=>{
  if(task==='back')login();
  if(task==='resend')verify(await practice({action:task,challenge}));
  if(task==='logout'){await practice({action:task,session});login();}
  if(['approve','advance'].includes(task)){await practice({action:task,id,to,session});await view();}
  if(task==='view')await view();
 });
});
watchDigits();
if(session)void run(view);else login();
