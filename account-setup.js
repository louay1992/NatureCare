(function(){
 'use strict';
 const $=id=>document.getElementById(id),gate=new DeliverySession('sb-admin-setup-auth'),callback=new URLSearchParams(location.hash.slice(1));
 const incoming=['invite','recovery'].includes(callback.get('type'));
 // An ads funding agency's invite link carries its one-time token in the fragment; it is read once and removed from the address.
 // This tab keeps it until the invite is used or stops being valid, so a reload (or a phone discarding the tab while the
 // representative checks their mail) opens the same invite again instead of an unrelated error.
 const inviteKey='naturecare-partner-invite',callbackError=callback.has('error')||callback.has('error_code');
 const tokenShape=value=>/^[0-9a-f]{64}$/.test(value||'');
 const linkedToken=tokenShape(callback.get('partner-invite'))?callback.get('partner-invite'):null;
 const keptToken=()=>{try{const value=sessionStorage.getItem(inviteKey);return tokenShape(value)?value:null;}catch{return null;}};
 const keepToken=value=>{try{value?sessionStorage.setItem(inviteKey,value):sessionStorage.removeItem(inviteKey);}catch{}};
 if(linkedToken)keepToken(linkedToken);
 const inviteToken=linkedToken||(!callback.has('partner-invite')&&!incoming&&!callbackError?keptToken():null);
 if(callback.has('partner-invite'))history.replaceState(null,'',location.pathname);
 if(incoming&&gate.blocked)gate.beginLogin();
 const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey:'sb-admin-setup-auth'}});
 let epoch=0,user=null,saving=false,passwordSaved=false,mode='admin';
 const partnerLook=()=>{$('setup-kicker').textContent='وسيط تمويل إعلاني';document.title='تفعيل حساب وسيط التمويل';$('setup-save').textContent='حفظ كلمة المرور وتفعيل حساب الوسيط';};
 const telecomLook=()=>{
  document.body.classList.add('setup-telecom');
  $('setup-kicker').textContent='وسيط اتصالات';document.title='تفعيل حساب وسيط الاتصالات · NatureCare';
  $('setup-save').textContent='حفظ كلمة المرور وتفعيل حساب الوسيط';
  $('setup-visibility').hidden=false;
 };
 $('setup-visibility').onclick=()=>{
  const visible=$('setup-password').type==='password';
  for(const id of ['setup-password','setup-confirm'])$(id).type=visible?'text':'password';
  $('setup-visibility').textContent=visible?'إخفاء كلمة المرور':'إظهار كلمة المرور';
 };
 const status=(text,error=false)=>{
  const region=$('setup-status');
  region.textContent=text;region.className=error?'error':'';
  $('setup-save').setAttribute('aria-busy',String(!error&&saving));
  if(error&&mode==='telecom')region.focus();
 };
 async function request(query){let timer;try{return await Promise.race([Promise.resolve(query),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),15000);})]);}catch(error){return {data:null,error};}finally{clearTimeout(timer);}}
 function lock(){++epoch;user=null;saving=false;passwordSaved=false;$('setup-form').hidden=true;$('setup-form').reset();$('setup-fields').disabled=true;$('setup-email').textContent='';$('setup-cancel').hidden=true;}
 async function boot(){
  if(callbackError){lock();status('رابط البريد غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا من شاشة دخول التطبيق أو من مالك النظام.',true);return;}
  const seq=++epoch;if(gate.blocked&&!incoming){gate.clearSession();lock();status('افتح رابط التحقق المرسل إلى بريدك، أو اطلب رابطًا جديدًا من شاشة دخول التطبيق.',true);return;}
  const {data,error}=await request(client.auth.getSession());if(seq!==epoch)return;
  if(error||!data?.session){lock();status('رابط البريد غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا من شاشة دخول التطبيق أو من مالك النظام.',true);return;}
  let access=await request(client.rpc('admin_setup_access'));if(seq!==epoch)return;
  if(access.error?.message!=='TELECOM_SCOPE'&&(access.error||access.data?.allowed!==true)){
   // Not a console user's invite: it may be an agency representative's, which only the partner setup recognises.
   const partner=await request(client.rpc('ads_partner_setup_access'));if(seq!==epoch)return;
   if(!partner.error&&partner.data?.allowed===true){access=partner;mode='partner';partnerLook();}
  }
  if(access.error||access.data?.allowed!==true){
   const broker=await request(client.rpc('telecom_setup_access'));if(seq!==epoch)return;
   if(!broker.error&&broker.data?.allowed===true&&broker.data.email&&broker.data.provider_name){
    access=broker;mode='telecom';telecomLook();
   }
  }
  if(access.error||access.data?.allowed!==true){lock();status('تعذّر اعتماد هذا الحساب. تحقق من الدعوة أو تواصل مع مالك النظام.',true);return;}
  gate.completeLogin();user=data.session.user;$('setup-email').textContent=access.data.email;$('setup-form').hidden=false;$('setup-fields').disabled=false;$('setup-cancel').hidden=false;
  status(mode==='telecom'?'تم التحقق من بريدك لحساب '+access.data.provider_name+'. اختر كلمة المرور وأكّدها. ستظهر لك عمليات وسيطك فقط.':mode==='partner'?'تم التحقق من بريدك ممثلًا عن '+access.data.partner_name+'. اختر كلمة المرور وأكّدها لإكمال التفعيل.':'تم التحقق من بريدك. اختر كلمة المرور وأكّدها لإكمال الدخول.');
 }
 $('setup-cancel').onclick=()=>gate.logout({auth:client.auth,detach:()=>{},lock:()=>{lock();status('أُلغي تعيين كلمة المرور.');},reload:()=>location.replace('/console')});
 $('setup-form').addEventListener('submit',async event=>{
  event.preventDefault();if(saving||!user||gate.blocked)return;
  const password=$('setup-password').value;
  if(!passwordSaved&&(password.length<8||password!==$('setup-confirm').value)){status('أدخل كلمة مرور من 8 أحرف على الأقل وتأكد أن الكلمتين متطابقتان.',true);return;}
  const seq=++epoch,who=user.id;saving=true;$('setup-fields').disabled=true;$('setup-save').disabled=true;status('جارٍ حفظ بيانات الحساب…');
  if(!passwordSaved){
   const result=await request(client.auth.updateUser({password}));if(seq!==epoch||user?.id!==who||gate.blocked)return;
   if(result.error){saving=false;$('setup-fields').disabled=false;$('setup-save').disabled=false;status('تعذّر حفظ كلمة المرور. تحقق من الرابط وحاول مجددًا.',true);return;}
   passwordSaved=true;$('setup-password').value='';$('setup-confirm').value='';
  }
  const result=await request(client.rpc(mode==='telecom'?'telecom_complete_setup':mode==='partner'?'ads_partner_complete_setup':'complete_admin_setup'));if(seq!==epoch||user?.id!==who||gate.blocked)return;
  if(result.error||result.data?.active!==true){saving=false;$('setup-save').disabled=false;$('setup-save').textContent='إكمال تفعيل الحساب';status('حُفظت كلمة المرور، لكن تعذّر إكمال تفعيل الحساب. اضغط لإعادة محاولة التفعيل أو تواصل مع المالك.',true);return;}
  sessionStorage.setItem('naturecare-console-account-ready','1');keepToken(null);
  await gate.logout({auth:client.auth,detach:()=>{},lock, reload:()=>location.replace('/console')});
 });
 // The invite landing: the agency and a masked address only, then one button that asks hosted Auth to send the
 // verification email. The address itself, a link or a token never comes back to this page.
 async function readError(error){const detail=await error?.context?.json?.().catch(()=>null);return detail?.error||'';}
 const when=value=>new Intl.DateTimeFormat('ar-SY',{timeZone:'Asia/Damascus',dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
 async function openInvite(){
  lock();partnerLook();$('setup-title').textContent='دعوة للانضمام إلى NatureCare';document.title='دعوة وسيط تمويل إعلاني';status('جارٍ قراءة الدعوة…');
  const {data,error}=await request(client.functions.invoke('ads-partner-invite',{body:{action:'open',token:inviteToken}}));
  if(error||!data?.status){status((await readError(error))||'تعذّر قراءة الدعوة الآن. أعد فتح الرابط بعد قليل.',true);return;}
  if(data.status!=='pending'){
   keepToken(null);
   status({expired:'انتهت صلاحية هذه الدعوة. اطلب من NatureCare دعوة جديدة.',accepted:'استُخدمت هذه الدعوة من قبل. ادخل لوحة الإدارة ببريدك وكلمة مرورك.',
    revoked:'أُلغيت هذه الدعوة. تواصل مع NatureCare.',replaced:'صدرت دعوة أحدث لهذا البريد. استخدم الرابط الأحدث.'}[data.status]||'رابط الدعوة غير صحيح. افتحه كما وصلك.',true);
   return;
  }
  $('invite-partner').textContent=data.partner_name||'';$('invite-email').textContent=data.email_hint||'';$('invite-expiry').textContent=data.expires_at?when(data.expires_at):'—';
  $('invite-panel').hidden=false;status('دعتك NatureCare لتمثيل جهتك وربط حسابها الإعلاني. تأكد أن البريد بريدك ثم اطلب رابط التحقق.');
  $('invite-send').focus({preventScroll:true});
 }
 let cooldown=0;
 $('invite-send').onclick=async()=>{
  const button=$('invite-send');if(button.disabled||!inviteToken)return;
  button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='جارٍ إرسال رابط التحقق…';status('جارٍ إرسال رابط التحقق…');
  const {error}=await request(client.functions.invoke('ads-partner-invite',{body:{action:'send',token:inviteToken}}));
  button.removeAttribute('aria-busy');
  if(error){status((await readError(error))||'تعذّر إرسال رابط التحقق. انتظر دقيقة ثم أعد المحاولة.',true);button.disabled=false;button.textContent='أعد المحاولة';return;}
  $('invite-panel').classList.add('is-sent');
  status('أرسلنا رابط التحقق إلى '+$('invite-email').textContent+'. افتح الرسالة على هذا الجهاز لتعيين كلمة المرور. إن لم تصل خلال دقائق فراجع البريد غير المرغوب أو أعد الإرسال.');
  let left=60;clearInterval(cooldown);button.textContent='إعادة الإرسال بعد '+left+' ث';
  cooldown=setInterval(()=>{left-=1;if(left>0){button.textContent='إعادة الإرسال بعد '+left+' ث';return;}clearInterval(cooldown);button.disabled=false;button.textContent='إعادة إرسال رابط التحقق';},1000);
 };
 if(inviteToken)void openInvite();
 else if(callback.has('partner-invite')){lock();partnerLook();status('رابط الدعوة غير مكتمل. افتحه كما وصلك أو اطلب دعوة جديدة من NatureCare.',true);}
 else void boot();
})();
