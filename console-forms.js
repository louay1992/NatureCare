import {numberTag} from './console-format.js';
import {escapeHTML as E,number as N,money as M,date,lookup,orderState,orderActions,nextAction,priceDecision,areaReady} from './console-model.js';
import {supervisorPresetsForm} from './console-supervisor-pricing.js';
import {dropZone} from './console-ui.js';
import {icon,button,badge,empty} from './console-views.js';
import {orderSections,statusPill,CANCELLED_BY,duplicateBlock,duplicateFlag,channelFlag,trustedNote} from './console-orders.js';
import {revisionsBlock} from './console-captain-ops.js';
import {holdBlock,heldOrders} from './console-supply.js';
import {answerBlock} from './console-order-page.js';
import {recordBar} from './console-record-bar.js';
import {appointmentOpen} from './console-postponed.js';
const field=(name,label,value='',type='text',attrs='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${E(value??'')}" ${attrs}></label>`;
const choice=(name,label,rows,value='',hint='الاختيار')=>`<label class="field"><span>${label}</span><select name="${name}"><option value="">${hint}</option>${rows.map(r=>`<option value="${E(r.id)}" ${r.id===value?'selected':''}>${E(r.name)}</option>`).join('')}</select></label>`;
const check=(name,label,value=false)=>`<label class="check-field"><input type="checkbox" name="${name}" ${value?'checked':''}><span>${label}</span></label>`;
const text=(name,label,value='')=>`<label class="field wide"><span>${label}</span><textarea name="${name}" rows="3">${E(value)}</textarea></label>`;
// The most a captain's payment may be against one balance (label, holding v) out of the whole amount due: the smaller
// of the two, with the hint that says which one limits it. No label: the payment is against the whole amount.
const cents=v=>Math.round(Number(v)*100)/100;
function paymentCap(total,label,v){
 const cap=Math.max(0,cents(Math.min(v,total)));
 return {cap,hint:!label?`حتى ${M(cap)}، المبلغ المطلوب منه.`:v>total?`حتى ${M(cap)}، المبلغ المطلوب منه كله، وهو أقل من ${label}.`:`حتى ${M(cap)}، ${label} الحالي.`};
}
// The payment form follows the chosen balance live: the amount's max, its hint, and the message when it is exceeded.
export function syncPaymentCap(form){
 const amount=form.elements.amount,hint=form.querySelector('#payment-cap'),picked=form.querySelector('[name=scope]:checked');
 if(!amount||!hint)return;
 if(picked){amount.max=picked.dataset.cap;hint.textContent=picked.dataset.hint;}
 const max=Number(amount.max),pays=Number(amount.value),left=form.querySelector('#payment-left');
 amount.setCustomValidity(amount.value!==''&&Number(amount.value)>max?`المبلغ أكبر من الحد الأعلى لهذه الدفعة: ${M(max)}.`:'');
 if(!left)return;
 // What stays on him after it, as it is typed: of the chosen balance too where he has two.
 const rest=cents(Number(amount.dataset.total)-pays),of=picked?.dataset.of,stays=cents(Number(picked?.dataset.holds)-pays);
 left.textContent=amount.value===''||!(pays>0)||pays>max?'':rest<=0?'لا يبقى على الكابتن شيء بعد هذه الدفعة.':`يبقى ${M(rest)} على الكابتن بعد هذه الدفعة${of&&stays>0?`، منها ${M(stays)} من ${of}`:''}.`;
}
// «كامل المبلغ»: the most this payment may be.
export function payAll(form){const amount=form.elements.amount;amount.value=amount.max;amount.dispatchEvent(new Event('input',{bubbles:true}));amount.focus({preventScroll:true});}
export const sheetHead=(title,subtitle='',className='')=>`<header class="sheet-head${className?' '+E(className):''}"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">${E(title)}</h2>${subtitle?`<p>${E(subtitle)}</p>`:''}</div>${button('إغلاق','close','','icon-button','x')}</header>`;
const chooseFile=(name,label,accept)=>`<div class="field"><span>${label}</span>${dropZone({name,label,accept,title:'سحب الملف',compact:true})}</div>`;
const imageTypes='image/jpeg,image/png,image/webp,image/avif';
export function mediaRow(m={}){return `<fieldset class="media-editor-row"><legend>وسيط المنتج</legend><label class="field"><span>النوع</span><select name="media_kind">${[['image','صورة'],['video','فيديو'],['spin360','360° بإطارات'],['panorama','بانوراما كروية']].map(([k,l])=>`<option value="${k}" ${m.kind===k?'selected':''}>${l}</option>`).join('')}</select></label><label class="field wide"><span>رابط الملف، أو روابط إطارات 360° كل رابط بسطر</span><textarea name="media_source" dir="ltr" rows="2" placeholder="https://…">${E(m.kind==='spin360'?(m.frames||[]).join('\n'):m.url||'')}</textarea></label>${chooseFile('media_file','اختيار ملف من الجهاز',imageTypes+',video/mp4,video/webm')}${field('media_alt','وصف الوسيط',m.alt||'')}<div class="media-row-actions">${button('تقديم','media-up','','icon-button','arrow-up-right')}${button('تأخير','media-down','','icon-button','arrow-left')}${button('إزالة الوسيط','media-remove','','text','x')}</div></fieldset>`;}
const teamSources={live:'التشغيل',practice:'التدريب'};
export function syncSalesParent(form,profiles){
 const manager=form.elements.manager_id,deputy=form.elements.deputy_id;
 const profile=profiles?.find(p=>'live:'+p.id===manager.value);
 if(profile){
  deputy.value=profile.general?'live:'+profile.general:'';
  deputy.disabled=true;
  deputy.dataset.assigned='1';
 }else if(deputy.dataset.assigned){
  delete deputy.dataset.assigned;
  deputy.value='';
  deputy.disabled=!form.elements.supervisor_id.value;
 }
 const label=deputy.closest?.('label')?.querySelector('span');
 if(label)label.textContent=profile?'مديرة المبيعات العامة المرتبطة':'نائبة مديرة المبيعات (اختياري)';
 const empty=deputy.options?.[0];
 if(empty)empty.textContent=profile?'بدون حصة مبيعات ثانية':'بدون نائبة';
 const status=form.querySelector('[data-sales-parent]');
 if(status){
  status.hidden=!profile;
  status.textContent=profile?(profile.general?'المديرة العامة المرتبطة تلقائيًا · '+profile.parent:'تدير المديرة العامة هذا الفريق مباشرةً.'):'';
 }
}
export function leaderOptions(d,role,scope,selected=''){
 const label={supervisor:'اختيار المشرفة',manager:'اختيار مديرة المبيعات',deputy:'بدون نائبة'}[role];
 let html=`<option value="">${label}</option>`;
 for(const [source,title] of Object.entries(teamSources)){
  if(scope&&source!==scope)continue;
  const rows=d.teamDirectories?.[source]?.accounts.filter(a=>a.role===role||
    (source==='live'&&a.role==='manager'&&(role==='supervisor'||role==='deputy')&&
      (selected===a.id||d.salesTitles?.some(p=>p.id===a.id&&p.enabled&&(role==='supervisor'||!p.general)))))||[];
  if(rows.length)html+=`<optgroup label="حسابات ${title}">${rows.map(a=>`<option value="${source}:${E(a.id)}" ${a.id===selected?'selected':''}>${E(a.name)}</option>`).join('')}</optgroup>`;
 }
 return html;
}
import {newStaffForm,marketerTeamSelect} from './staff-fields.js';
export function editForm(kind,id,d){
 let r={},title='',body='',note='يحفظ التغيير على الخادم ويظهر في سجل العمليات.';
 if(kind==='warehouse'){
  title='مستودع جديد';
  const captains=d.captains.filter(c=>c.active).map(c=>({...c,name:c.warehouse_id?c.name+' · مرتبط بـ '+lookup(d.warehouses,c.warehouse_id):c.name}));
  body=field('name','اسم المستودع','','text','required maxlength="120"')+
   choice('province_id','المحافظة',d.provinces.filter(p=>p.active)).replace('<select ','<select required ')+
   choice('captain_id','كابتن المستودع',captains).replace('<select ','<select required ');
  note='إذا اخترت كابتنًا مرتبطًا بمستودع، سيطلب منك تأكيد نقله.';
 }
 if(kind==='staff'){title='حساب مستخدم جديد';body=newStaffForm(d);note='يدخل المستخدم برقم الموبايل وكلمة المرور التي تحددها هنا.';}
 if(kind==='staff-team'){title='تحديد فريق المسوّقة';body=marketerTeamSelect(d);note='تظهر العضوية لمشرفة الفريق للموافقة.';}
 if(kind==='payment'){
  const account=d.balances.find(b=>b.captain_id===id);
  title='استلام دفعة من '+(account.name||lookup(d.captains,id));
  // A captain with shipping areas owes two balances; the payment is received against one of them. The server refuses
  // more than the chosen balance or the whole amount due (receive_captain_payment), so the cap follows the choice.
  const total=Number(account.balance),ship=Number(account.shipping_balance||0),deliv=cents(total-ship);
  const choices=[['delivery','رصيد التوصيل',deliv],['shipping','رصيد الشحن',ship]].map(([k,l,v])=>({k,l,v,...paymentCap(total,l,v)}));
  const picked=ship?choices[deliv>0?0:1]:paymentCap(total,'',total);
  const scope=ship?`<fieldset class="wide scope-choice"><legend>تُخصم الدفعة من</legend>${choices.map(c=>
   `<label class="check-field"><input type="radio" name="scope" value="${c.k}" data-cap="${E(c.cap)}" data-hint="${E(c.hint)}" data-of="${E(c.l)}" data-holds="${E(c.v)}" ${c===picked?'checked':''} ${c.v>0?'':'disabled'}><span>${c.l} · ${M(c.v)}</span></label>`).join('')}</fieldset>`:'';
  body=`<p class="wide">المبلغ المطلوب من الكابتن <strong class="amount">${M(total)}</strong></p>`+scope
   +`<div class="field"><label for="payment-amount">المبلغ المستلم (ل.س)</label><div class="payment-line"><input id="payment-amount" name="amount" type="number" value="" data-total="${E(total)}" required min="0.01" max="${E(picked.cap)}" step="0.01" inputmode="decimal" aria-describedby="payment-cap">${button('كامل المبلغ','payment-all','','secondary')}</div><small class="field-hint payment-cap" id="payment-cap" aria-live="polite">${E(picked.hint)}</small><p class="payment-left" id="payment-left" aria-live="polite"></p></div>`
   +text('note','ملاحظة (اختيارية)');
  note=ship?'عند تأكيد الاستلام تُسجّل الدفعة ويُخصم مبلغها من الرصيد الذي اخترته. ما يقبضه الكابتن من شركات الشحن بينه وبينها.':'عند تأكيد الاستلام تُسجّل الدفعة ويُخصم مبلغها من رصيد هذا الكابتن.';
 }
 if(kind==='province'){r=d.provinces.find(x=>x.id===id)||{active:true};title=id?'تعديل المحافظة':'محافظة جديدة';body=field('name','اسم المحافظة · حتى 40 حرفًا',r.name,'text','required maxlength="40"')+check('active','المحافظة فعّالة',r.active);}
 if(kind==='captain-areas'){
  const captain=d.captains.find(c=>c.id===id);
  title='إعدادات الكابتن · '+captain.name;
  note='تُطبَّق تغييرات المناطق على الإسناد الجديد.';
  body='<section class="wide"><h3>المناطق</h3>'+d.provinces.map(province=>{
   const areas=d.areas.filter(a=>a.province_id===province.id&&a.fulfillment_mode!=='shipping');
   if(!areas.length)return '';
   const options=areas.map(a=>{
    const owned=a.captain_id===id, taken=a.captain_id&&!owned;
    const suffix=taken?' · '+lookup(d.captains,a.captain_id,'مسندة لكابتن آخر'):'';
    return `<label class="check-field"><input type="checkbox" name="area_ids" value="${E(a.id)}" ${owned?'checked':''} ${taken?'disabled':''}><span>${E(a.name+suffix)}</span></label>`;
   }).join('');
   return `<fieldset><legend>${E(province.name)}</legend>${button('تحديد الكل','select-areas','','text')}${options}</fieldset>`;
  }).join('')+(!d.areas.length?'<p>يلزم إضافة منطقة من خريطة التوصيل لتظهر هنا.</p>':'')+'</section>';
 }
 if(kind==='category'){r=d.categories.find(x=>x.id===id)||{active:true};title=id?'تعديل الصنف':'صنف جديد';body=field('name','اسم الصنف',r.name,'text','required maxlength="120"')+field('position','ترتيب العرض',r.position??0,'number','required min="0" step="1"')+text('description','وصف الصنف',r.description)+chooseFile('category_file','اختيار صورة الصنف',imageTypes)+field('image_url','رابط صورة الصنف',r.image_url,'url','placeholder="https://…"')+check('active','الصنف فعّال',r.active);}
 if(kind==='order-edit'){
  const o=d.orderEdit||{};
  title='تعديل الطلب #'+(o.order_no??'');
  body=field('customer_name','اسم الزبون',o.customer_name,'text','required maxlength="120"')+field('customer_phone','موبايل الزبون',o.customer_phone,'tel','required minlength="7" maxlength="24" dir="ltr"')
   +text('customer_address','العنوان',o.customer_address||'')+field('map_url','رابط الموقع (اختياري)',o.map_url||'','url','dir="ltr" maxlength="500"')
   +`<fieldset class="wide order-edit-lines"><legend>المنتجات</legend><div id="oe-lines">${(o.items||[]).map(i=>orderEditLine(d,i)).join('')}</div>${button('إضافة منتج','oe-line-add','','text','plus')}</fieldset>`
   +text('note','ملاحظة الطلب (يراها الكابتن والمسوّقة)',o.note||'');
  note='يُعاد احتساب المبلغ على الخادم. سعر البنود الحالية محفوظ، والمنتج المضاف يُسعَّر بسعره الحالي'+(o.order_source==='marketer_app'?' دون ربح إضافي للمسوّقة.':'.');
 }
 if(kind==='order-captain'||kind==='order-restore-captain'){
  const restoring=kind==='order-restore-captain';
  const o=d.orderEdit||{},area=d.areas.find(a=>a.id===o.area_id);
  title=(restoring?'استرجاع وإعادة إسناد الطلب #':'إسناد الطلب #')+(o.order_no??'')+' لكابتن آخر';
  const rows=d.captains.filter(c=>c.active!==false&&c.warehouse_id&&c.id!==o.captain_id).map(c=>({id:c.id,name:c.name+(area?.captain_id===c.id?' · كابتن المنطقة':'')+' · '+lookup(d.warehouses,c.warehouse_id,'')}));
  body=`<p class="wide">الكابتن الحالي: <b>${E(o.captain||lookup(d.captains,o.captain_id,'بلا كابتن'))}</b></p>`+choice('captain_id','الكابتن الجديد',rows,'','اختيار الكابتن').replace('<select ','<select required ')
   +`<label class="field wide"><span>سبب الإسناد</span><textarea name="reason" rows="2" required minlength="3" maxlength="300"></textarea></label>`;
  note=restoring?'سيصبح الطلب «مسند» لدى الكابتن الجديد. يُسجَّل سبب إعادة الإسناد في سجل الطلب.':'يعود الطلب إلى «مسند»، ويُحرَّر أي مخزون محجوز ليحجزه الكابتن الجديد من مستودعه عند بدء التوصيل. يُسجَّل السبب في سجل الطلب.';
 }
 if(kind==='order-marketer'){
  const o=d.orderEdit||{};
  title='تغيير مسوّقة الطلب #'+(o.order_no??'');
  body=`<p class="wide">المسوّقة الحالية: <b>${E(o.marketer||'—')}</b>${o.team_no?' · فريق #'+E(o.team_no):''}</p><label class="field wide"><span>يمكن البحث عن المسوّقة الجديدة</span><input type="search" data-member-search placeholder="الاسم أو الموبايل أو كود الفريق" autocomplete="off"></label><div id="member-results" class="wide member-results" role="radiogroup" aria-label="نتائج البحث"><p class="muted">الكتابة للبحث في المسوّقات المعتمدات.</p></div>`
   +`<label class="field wide"><span>سبب التغيير</span><textarea name="reason" rows="2" required minlength="3" maxlength="300"></textarea></label>`;
  note='تبقى أسعار الطلب وحصصه المحفوظة كما هي، وتنتقل نسبة الربح للمسوّقة الجديدة ولمشرفة فريقها ومديرتها ونائبتها. متاح قبل التسليم فقط.';
 }
 if(kind==='captain-password'){
  const c=d.captains.find(x=>x.id===id)||d.userEdit||{};
  title='كلمة مرور جديدة · '+(c.name||'الكابتن');
  body=field('password','كلمة المرور الجديدة','','text','required minlength="8" maxlength="200" autocomplete="new-password" dir="ltr"')
   +field('confirm','إعادة كتابة كلمة المرور','','text','required minlength="8" maxlength="200" autocomplete="new-password" dir="ltr"');
  note='يدخل الكابتن برقم موبايله وهذه الكلمة. سلّمها له مباشرة؛ لا تُحفظ في اللوحة.';
 }
 if(kind==='staff-phone'){
  const u=d.userEdit;
  title='تغيير رقم الموبايل · '+u.name;
  body=`<p class="wide">رقم الدخول الحالي <bdi dir="ltr">${E(u.phone)}</bdi></p>`+
   field('phone','رقم الموبايل الجديد','','tel','dir="ltr" required autocomplete="off" placeholder="09xxxxxxxx"')+
   field('confirm','تأكيد الرقم الجديد','','tel','dir="ltr" required autocomplete="off" placeholder="+9639xxxxxxxx"');
  note='سيُستخدم الرقم الجديد للدخول واستعادة الحساب. تبقى كلمة المرور والفرق والأرصدة كما هي.';
 }
 if(kind==='sales-code'){
  title='تثبيت رمز الإحالة';
  body=field('code','رمز الإحالة الخاص بالمديرة','','text','required dir="ltr" minlength="8" maxlength="8" pattern="[A-Za-z][A-Za-z0-90-9۰-۹]{7}" autocomplete="off" autocapitalize="characters" spellcheck="false"')+
   '<label class="check-field wide"><input type="checkbox" required>راجعت الرمز وأوافق على تثبيته بشكل دائم.</label>';
  note='8 خانات تبدأ بحرف إنكليزي وتتبعها أحرف إنكليزية أو أرقام. لا يمكن تغيير الرمز بعد الحفظ.';
 }
 if(kind==='referral'){
  const x=d.referral;
  title='تعديل رمز الإحالة · '+x.holder_name;
  body=`<p class="wide">المديرة ${E(x.manager_name)} · ${x.deputy_name?'النائبة '+E(x.deputy_name):'بلا نائبة'}</p>`+
   field('code','رمز الإحالة (8 خانات تبدأ بحرف إنكليزي)',x.code,'text','required dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false"');
  note='يتوقف الرمز السابق عن قبول تسجيلات جديدة. تبقى طلبات المشرفات السابقة وحصص الفرق كما هي.';
 }
 if(kind==='user-edit'){
  const u=d.userEdit||{},role=u.role;
  title='تعديل '+(u.name||'المستخدم');
  body=field('name','الاسم',u.name,'text','required minlength="2" maxlength="120"')
   +(role==='captain'?'':choice('province_id','المحافظة',d.provinces.filter(p=>p.active),u.province_id||'','بدون تغيير'))
   +`<p class="wide">رقم الموبايل <bdi>${E(u.phone||'—')}</bdi> هو اسم الدخول.${role!=='captain'&&u.user_id?' لتغييره، يلزم اختيار «تغيير رقم الموبايل» من تفاصيل الحساب.':''}</p>`;
  note=role==='captain'?'المناطق وكلمة المرور من أزرارها في التفاصيل. يُسجَّل التعديل في سجل العمليات.':'يُحدَّث الاسم في التطبيقات والفرق، ويُسجَّل التعديل في سجل العمليات.';
 }
 if(kind==='earn-adjust'){
  const person=(d.earnings?.people||[]).find(x=>x.id===id)||{};
  title='حسم أو مكافأة: '+(person.name||'');
  body=`<label class="field"><span>النوع</span><select name="kind" required><option value="reward">مكافأة من الإدارة (تتحملها الشركة)</option><option value="deduction">حسم إداري</option></select></label>`
   +field('amount','المبلغ (ل.س)','','number','required min="0.01" step="0.01"')+text('reason','السبب (يظهر لصاحبة الحساب)','');
  note='تُسجَّل الحركة في كشف حسابها مع السبب ولا تتكرر. الحسم قد يجعل الرصيد سالبًا، وتغطيه أرباحها اللاحقة.';
 }
 if(kind==='stock-hold-settings'){
  const r=d.stockAttention?.settings||{lead_days:3,transit_hours:24};
  title='تقدير وقت توفر المخزون';
  body=field('lead_days','ما تراه المسوّقة عند اختيار الانتظار (أيام)',r.lead_days,'number','required min="1" max="60" step="1" inputmode="numeric"')
   +field('transit_hours','استلام الكابتن بعد تأكيد مسؤول الشحن (ساعات)',r.transit_hours,'number','required min="1" max="336" step="1" inputmode="numeric"');
  note='يظهر الوقت المتوقع للمسوّقة قبل الإرسال وعلى الطلب، وللكابتن في طلبات التوريد. يُعاد حساب الطلبات المنتظرة فور الحفظ.';
 }
 if(kind==='supply-cancel'){
  const q=(d.stockAttention?.requests||[]).find(x=>x.id===id)||{};
  title='إلغاء طلب التوريد #'+(q.request_no??'');
  body=`<p class="wide">${E((q.captain_name||'')+' · '+(q.warehouse_name||''))}</p>`+text('reason','سبب الإلغاء (يصل للكابتن)','');
  note='يبقى الطلب في السجل مغلقًا، ويُخطر الكابتن بالسبب. الطلبات المنتظرة تبقى بوسمها حتى يتوفر مخزونها.';
 }
 if(kind==='earn-settings'){
  const r=d.earnings?.settings||{};
  title='قواعد القبض والحصص';
  body=check('personal_orders_enabled','شراء المنتجات من الرصيد مفعّل',r.personal_orders_enabled)+check('enabled','القبض مفعّل في التطبيقات',r.enabled)+field('min','أقل مبلغ للقبض (ل.س)',r.min??0,'number','required min="0" step="0.01"')
   +text('note','تعليمات القبض (تظهر في التطبيقات)',r.note||'')
   +field('manager_rate','حصة مديرة المبيعات (% من سعر الإدارة للقطعة)',r.manager_rate??0,'number','required min="0" max="100" step="0.01"')
   +field('deputy_rate','حصة النائبة (% من سعر الإدارة للقطعة)',r.deputy_rate??0,'number','required min="0" max="100" step="0.01"')
   +field('fee','أجرة توصيل طلب القبض للكابتن (ل.س)',r.fee??0,'number','required min="0" step="0.01"');
  note='يُفعّل شراء الرصيد بعد تحديث تطبيقات الكباتن إلى نسخة تعرض التحصيل النقدي صفرًا وتوضح تسوية أجرتهم. تنعكس قواعد القبض على التطبيقات فورًا. حصتا المديرة والنائبة تُحفظان مع كل طلب جديد، ولا تغيّران الطلبات السابقة. أجرة القبض تُحفظ مع كل طلب عند تقديمه: تغييرها لا يمس الطلبات السابقة، ويرى الكابتن المبلغ الكامل والمستحق للدفع.';
 }
 if(kind==='earn-assign'){
  const w=d.pickupDirectory?.requests.find(x=>x.id===id)||(d.earnings?.withdrawals||[]).find(x=>x.id===id)||{};
  title='إسناد طلب القبض '+(w.request_no?numberTag(w.request_no):'')+' — '+(w.name||'');
  body=`<label class="field"><span>الكابتن</span><select name="captain_id" aria-label="الكابتن"><option value="">بدون كابتن (يُصرف من المكتب)</option>${(d.pickupDirectory?.captains||d.earnings?.captains||[]).map(c=>`<option value="${E(c.id)}" ${c.id===w.captain_id?'selected':''}>${E(c.name)}</option>`).join('')}</select></label>`;
  note='يصل إشعار للكابتن. يسلّم المبلغ فقط إن غطّت عهدته المبلغ الكامل، وتنقص عهدته بالمبلغ الكامل (المدفوع وأجرته).';
 }
 if(kind==='checkout-settings'){r=d.settings||{};title='التوصيل لباب المنزل';
  body=check('door_delivery_enabled','التوصيل لباب المنزل متاح للمسوّقات',r.door_delivery_enabled)+field('door_delivery_fee','أجرة التوصيل الإضافية لباب المنزل (ل.س)',r.door_delivery_fee??0,'number','required min="0" step="0.01"');
  note='تُضاف الأجرة الإضافية إلى أجرة المنطقة وإلى المطلوب من الزبون، وتُحسب ضمن أجور الكابتن. تغييرها يسري على الطلبات الجديدة فقط. لا يظهر التوصيل لباب المنزل في مناطق الشحن. خيارات الدفع من زر «خيارات الدفع».';}
 if(kind==='payment-settings'){r=d.settings||{};title='خيارات الدفع في التطبيقات';
  const del=r.delivery_payment_methods||['cash'],ship=r.shipping_payment_methods||['cash','shamcash_prepaid'];
  body=`<fieldset class="wide" data-testid="delivery-methods-field"><legend>طلبات التوصيل (يسلّمها الكابتن)</legend>`
   +check('delivery_cash','نقدًا عند الاستلام',del.includes('cash'))+check('delivery_shamcash_cod','شام كاش عند الاستلام',del.includes('shamcash_cod'))
   +check('delivery_shamcash_prepaid','شام كاش مسبقًا (إلى رمز كابتن الطلب)',del.includes('shamcash_prepaid'))+`</fieldset>`
   +`<fieldset class="wide" data-testid="shipping-methods-field"><legend>طلبات الشحن (تسلّمها شركة الشحن)</legend>`
   +check('shipping_cash','نقدًا لشركة الشحن عند الاستلام (مع رسوم التحصيل)',ship.includes('cash'))+check('shipping_shamcash_prepaid','شام كاش مسبقًا (إلى رمز الإدارة، دون رسوم تحصيل)',ship.includes('shamcash_prepaid'))+`</fieldset>`
   +field('shipping_code','رمز شام كاش لطلبات الشحن',r.shipping_shamcash_code||'','text','dir="ltr" maxlength="160" placeholder="مثال: SC-1234-5678"')
   +field('shipping_name','اسم الحساب (اختياري)',r.shipping_shamcash_name||'','text','maxlength="120"');
  note='يلزم إبقاء طريقة واحدة على الأقل لكل نوع، فتصير الطريقة الوحيدة المتاحة للمسوّقات. لا يتاح الدفع بشام كاش عند الاستلام لطلبات الشحن. الدفع المسبق للشحن يحتاج رمز الإدارة، وتؤكده الإدارة من «الشحن» قبل تسليم الشحنة للشركة. التغيير يسري على الطلبات الجديدة.';}
 if(kind==='captain-shamcash'){const c=d.captains.find(x=>x.id===id)||{},acc=(d.paymentAccounts||[]).find(x=>x.captain_id===id)||{};title='حساب شام كاش · '+(c.name||'');
  body=field('code','رمز الدفع في شام كاش',acc.code||'','text','dir="ltr" maxlength="160" placeholder="مثال: SC-1234-5678"')+field('account_name','اسم الحساب (اختياري)',acc.account_name||'','text','maxlength="120"');
  note='يراه الكابتن في تطبيقه، وتراه المسوّقة فقط في طلباتها المدفوعة مسبقًا لهذا الكابتن حتى يُؤكَّد الدفع. يمكن ترك الرمز فارغًا لإزالته.';}
 if(kind==='limits'){
  r=d.settings||{};title='حدود ربح المشرفة';
  const attr='required inputmode="decimal" dir="ltr" aria-describedby="sp-status"';
  body=field('min','الحد الأدنى (%)',r.supervisor_min,'text',attr)+field('max','الحد الأعلى (%)',r.supervisor_max,'text',attr)
   +field('rise_warn','تنبيه المشرفة إذا ارتفع سعر الزبون أكثر من (%)',r.customer_rise_warn??10,'text',attr)+supervisorPresetsForm(r);
  note='تغيير الاقتراحات لا يطبّقها على الفرق ولا يغيّر القوالب المحفوظة. تحتاج الأسعار الخارجة عن الحدود الجديدة إلى مراجعة قبل البيع. تبقى الطلبات السابقة كما هي.';
 }
 if(kind==='team'){
  const directories=d.teamDirectories||{};
  const scope=Object.keys(directories).find(key=>directories[key].teams.some(t=>t.id===id));
  r=directories[scope]?.teams.find(t=>t.id===id)||{};
  title=id?'إعداد الفريق':'فريق مبيعات جديد';
  const select=(role,label,required=false)=>`<label class="field"><span>${label}</span><select name="${role}_id" ${required?'required':''}>${leaderOptions(d,role,scope,r[role+'_id'])}</select></label>`;
  body=field('name','اسم الفريق',r.name,'text','required maxlength="120"')+
   field('join_code','كود انضمام المسوّقات',r.join_code,'text','required minlength="6" maxlength="24" pattern="[A-Za-z0-9]{6,24}" title="من 6 إلى 24 حرفًا إنكليزيًا أو رقمًا" dir="ltr"')+
   select('supervisor','حساب مشرفة الفريق',true)+select('manager','حساب مديرة المبيعات',!id||!!r.manager_id)+select('deputy','نائبة مديرة المبيعات (اختياري)')+
   '<p class="wide info-note" data-sales-parent role="status" hidden></p>'+
   (id&&scope==='live'&&d.settings?field('default_margin','نسبة المشرفة (%)',r.default_margin,'number',`min="${d.settings.supervisor_min}" max="${d.settings.supervisor_max}" step="0.01"`):'')+
   (id?check('active','الفريق فعّال',r.active):'');
  note='يلزم اختيار المشرفة أولًا لتظهر حسابات الإدارة من نفس البيئة. حسابات التدريب تنشئ فريقًا تدريبيًا.';
  if(!Object.values(directories).some(dir=>dir.accounts.some(a=>a.role==='supervisor')))note='لا توجد حسابات مشرفات فعّالة. للتجربة، يلزم إنشاء مشرفة من قسم حسابات التدريب.';
 }
 if(['new-product','product','price'].includes(kind)){
  r=d.products.find(x=>x.id===id)||{};
  title=id?'تعديل المنتج':'منتج جديد';
  const amount='required min="0" step="0.01" max="9999999999.99"';
  const points='required min="0" step="1" max="2147483647"';
  const media=d.media.filter(m=>m.product_id===id);
  body=field('name','اسم المنتج',r.name,'text','required maxlength="240"')
   +text('description','وصف المنتج',r.description)
   +field('price','سعر البيع (ل.س)',r.price,'number',amount)
   +field('price_usd','سعر البيع ($)',r.price_usd,'number',id && r.price_usd==null?amount.replace('required ',''):amount)
   +field('max_order_qty','الحد الأعلى للقطع في الطلب الواحد',r.max_order_qty,'number',(id && r.max_order_qty==null?'':'required ')+'min="1" max="10000" step="1"')
   +`<section class="wide media-editor"><div class="panel-head"><h3>وسائط المنتج</h3>${button('إضافة وسيط','media-add','','secondary','plus')}</div><div id="media-rows">${media.map(mediaRow).join('')}</div></section>`
   +field('marketer_points','نقاط المسوّقة لكل قطعة',r.marketer_points??0,'number',points)
   +field('supervisor_points','نقاط المشرفة لكل قطعة',r.supervisor_points??0,'number',points)
   +field('cost','تكلفة الشركة (ل.س)',r.cost,'number',amount)
   +field('cost_usd','تكلفة الشركة ($)',r.cost_usd,'number',id && r.cost_usd==null?amount.replace('required ',''):amount)
   +choice('category_id','الصنف',d.categories,r.category_id)
   +field('sales_unit','وحدة البيع',r.sales_unit||'قطعة','text','required maxlength="60"')
   +field('profit_cap','سقف إضافة المسوّقة (%)',r.marketer_profit_cap,'number','min="0" max="1000" step="0.01"')
   +(id && r.price_usd!=null && !r.manual_prices?check('fx','تحديث سعر الليرة تلقائيًا بحسب سعر الصرف',true):'')
   +check('published','نشر المنتج في تطبيق المسوّقة',r.app_published);
  note='تُحتسب النقاط لكل قطعة عند تسليم طلب المسوّقة. يلزم إدخال صفر للدور الذي لا يحصل على نقاط.';
 }
 // Opened from a record's window, its bar keeps the order of the record's own (console-record-bar.js).
 const save=`<button type="submit" class="button ${kind==='supply-cancel'?'danger':'primary'}">${icon(kind==='supply-cancel'?'x':'check')}<span>${kind==='supply-cancel'?'إلغاء طلب التوريد':kind==='new-product'?'حفظ المنتج':kind==='payment'?'تأكيد استلام الدفعة':kind==='order-restore-captain'?'استرجاع وإعادة إسناد':'حفظ التعديل'}</span></button>`;
 return sheetHead(title)+`<form id="editor" data-kind="${kind}" data-id="${E(id||'')}"><div class="sheet-body"><div class="form-grid">${body}</div><p class="info-note">${icon('shield-check')}${E(note)}</p><div id="form-error" class="form-error" role="alert"></div></div>${d.within?recordBar({next:save,close:button('رجوع','record-back','','secondary')}).footer:`<footer class="sheet-footer">${button('رجوع','close','','secondary')}${save}</footer>`}</form>`;
}
function priceRequestBlock(o,d){
  const r=(d.priceRequests||[]).find(x=>x.order_id===o.id),decision=priceDecision(o,r);
  if(!decision)return '';
  return `<section class="detail-block price-request"><h3>طلب تعديل سعر من الكابتن</h3><dl><div><dt>الإجمالي الحالي</dt><dd>${M(r.old_total)}</dd></div><div><dt>الإجمالي المطلوب</dt><dd>${M(r.new_total)}</dd></div><div class="wide"><dt>السبب</dt><dd>${E(r.reason)}</dd></div></dl>`
    +`<div class="button-row wrap">${decision.approve?button('موافقة على التعديل','price-decide:'+r.id+':approve','','primary','check'):''}${button('رفض الطلب','price-decide:'+r.id+':reject','','danger','x')}</div>`
    +(decision.reason?`<p class="info-note">${icon('shield-check')} ${E(decision.reason)}</p>`:'')+`</section>`;
}
// The order's own actions. The one that comes next stands in the record's footer, at hand while the page is read; the others are
// a block of the page beside a list, and on a phone they open from «إجراءات أخرى» in the footer (console-order-page.js).
// next: where «التالي بانتظار الإسناد» stands: 'lead' once the order has its captain, 'more' while it waits, '' elsewhere. postpone: whether «تأجيل» is offered.
function orderActionButtons(o,area,d,{adminAi,exchanges,next,postpone}){
 // An order that waits for its appointment, or missed it, is led by the call (console-followup-result.js): one leading button.
 const lead=o.postponed&&!appointmentOpen(o.postponed)?'secondary':'primary';
 const {run,blocked}=orderActions(o),open=!['delivered','cancelled','returned'].includes(o.status),taken=!!o.captain_id;
 const act=(a,style=a.style)=>button(a.label,'order-act:'+o.id+':'+a.kind+':'+a.param,'',style,a.icon),editor=(label,value,style,i)=>button(label,'edit',value+':'+o.id,style,i);
 const again=o.can_restore_reassign?editor('استرجاع وإسناد لكابتن آخر','order-restore-captain','secondary','truck'):'',move=(label,style)=>editor(label,'order-captain',style,'truck');
 const canAssign=['marketer_app','personal_wallet'].includes(o.order_source)&&o.status==='new'&&!taken&&area&&areaReady(area,d);
 const onward=next?button('التالي بانتظار الإسناد','next-waiting',o.id,next==='lead'?'primary':'secondary','arrow-left'):'';
 const step=nextAction(o),first=next==='lead'?onward:canAssign?button('إسناد إلى '+lookup(d.captains,area.captain_id),'assign',o.id,'primary','truck'):open&&!step?move(taken?'إسناد لكابتن آخر':'إسناد لكابتن','primary'):step?.kind==='note'&&again?again:act(step,open?lead:step.style);
 const rest=(next==='more'?onward:'')+run.filter(a=>a.kind!==step?.kind||a.param!==step.param||(step.kind==='note'&&again)).map(a=>act(a,a.style==='primary'?'secondary':a.style)).join('')+(first===again?'':again)
  +(open&&o.order_source==='marketer_app'?editor('تغيير المسوّقة','order-marketer','secondary','users-three'):'')
  +(exchanges?button('طلبات التبديل','exchanges',o.id,'secondary','arrows-clockwise'):'')+(adminAi?button('سؤال الوكيل عن هذا الطلب','admin-ai-open',o.id,'secondary','leaf'):'');
 // Beside a list these two stay in the footer as well; on a phone they are among the others.
 const tools=!open?'':(next==='lead'&&step?act(step,'secondary order-tool'):'')+(postpone?button('تأجيل','order-postpone',o.id,'secondary order-tool','calendar-blank'):'')+(o.order_source==='personal_wallet'?'':editor('تعديل الطلب','order-edit','secondary order-tool','pencil-simple'))+(step||canAssign||next==='lead'?move('إسناد لكابتن آخر','secondary order-tool'):'');
 return {footer:`<footer class="sheet-footer order-manage">${first}${rest||tools?button('إجراءات أخرى','order-more',o.id,'secondary','dots-three'):''}${tools}</footer>`,
  block:blocked.map(b=>`<p class="info-note">${icon('shield-check')} ${E(b.label)} غير متاح: ${E(b.reason)}</p>`).join('')
   +(rest?`<section class="detail-block order-actions"><h3>إجراءات أخرى</h3><div class="button-row wrap">${rest}</div><p class="info-note">${icon('shield-check')} الخادم يتحقق من كل انتقال، ويحجز المخزون أو يحرره حسب حالة الطلب.</p></section>`:'')};
}
// The page answers a caller from its first screen: the status and the answer in words, then the customer, the products, the
// captain and the amount. The notes, the history and the rest follow, and the profits are folded at the end.
// opening: the first drawing, while the details are read. The list knows that whole first screen, so the details move nothing of
// it; a quiet space stands where the rest comes in.
// unread: why the details did not come. It stands over the record with the way to ask again, not under everything it lacks.
export function orderSheet(o,d,detail,adminAi=false,canViewExchanges=true,{opening=false,unread='',next='',postpone=false}={}){
 const full=detail&&!Array.isArray(detail)&&detail.breakdown?detail:null,cur=full?{...o,...full}:o;
 const area=d.areas.find(a=>a.id===cur.area_id),s=orderSections(cur,d,detail,opening,!!unread),named=cur.captain||!cur.captain_id?cur:{...cur,captain:lookup(d.captains,cur.captain_id,'')};
 const {footer,block}=orderActionButtons(cur,area,d,{adminAi,exchanges:canViewExchanges&&cur.status==='delivered'&&cur.order_source==='marketer_app',next,postpone});
 return sheetHead('الطلب #'+cur.order_no,'','order-sheet-head')+`<div class="sheet-body order-sheet"><div class="detail-status">${statusPill(cur)}${cur.status==='cancelled'&&cur.cancelled_by?`<span class="flag ${cur.cancelled_by==='admin'?'admin-cancel':''}">${E(CANCELLED_BY[cur.cancelled_by]||'')}</span>`:''}${duplicateFlag(cur)}${channelFlag(cur)}<time class="order-date" datetime="${E(cur.created_at||'')}">${E(date(cur.created_at))}</time></div>${answerBlock(named,heldOrders({data:d}).get(cur.id))}${unread?`<div class="detail-block read-error order-unread"><p class="form-error" role="alert"><b>تعذّرت قراءة تفاصيل الطلب.</b> ${E(unread)}</p>${button('إعادة المحاولة','order-reread',o.id,'secondary','arrows-clockwise')}</div>`:''}${priceRequestBlock(cur,d)}${s.first}${duplicateBlock(cur)}${trustedNote(cur)}${holdBlock(cur,d)}${s.notes}${block}${opening?`<div class="order-late"><span class="sr-only">جارٍ تحميل تفاصيل الطلب…</span>${'<i></i>'.repeat(3)}</div>`:`${s.returns}${s.log}${revisionsBlock(detail?.revisions)}${s.delivery}${s.team}${s.requests}${s.shares}<p class="info-note">${icon('shield-check')} تفاصيل التنفيذ لا تعني دخول المال إلى صندوق الشركة. كشف التحصيل مستقل.</p>`}</div>${footer}`;
}
const productOptions=(d,selected)=>'<option value="">اختيار المنتج</option>'+d.products.map(p=>`<option value="${E(p.id)}" ${p.id===selected?'selected':''}>${E(p.name)}</option>`).join('');
export function orderEditLine(d,item){
 // A free piece (offers, 20261207050000): its own row, never edited, tagged «هدية» with its value 0 like every free piece
 // (owner, 7 December 2026); it follows its paid pieces when saved, and its
 // remove button takes it out alone (20261207110000). Sent back with its line id so the same product may also be sold.
 // A half-price piece and a bundle's line (20261208120000) are derived the same way: their own row, kept at their price,
 // and sent back with their line id.
 if(item?.offer?.role==='half'||item?.offer?.role==='combo'){
  const o=item.offer,name=item.name||lookup(d.products,item.product_id,'منتج'),half=o.role==='half';
  const why=half?'بنصف السعر بعرض «'+o.title+'» · تتبع كمية القطع بالسعر الكامل عند الحفظ ولا تزيد':'من الباقة «'+o.title+'» · تبقى الباقة كاملة: منتجاتها معًا أو تُزال كلها';
  return `<div class="oe-line oe-free oe-${half?'half':'combo'}" data-free="1" data-role="${half?'half':'combo'}" data-item="${E(item.id||'')}"><div class="field compact"><span class="oe-free-name">${icon(half?'tag':'package')}<b>${E(name)} × ${N(item.qty)}</b><span class="offer-tag" data-free-tag>${half?'نصف السعر':'باقة'}</span><small class="oe-free-zero">${M(item.unit_price)} للقطعة</small></span><small aria-live="polite" data-free-note data-keep="${E(why)}">${E(why)}</small><input type="hidden" name="oe_product" value="${E(item.product_id)}"><input type="hidden" name="oe_qty" value="${E(item.qty)}"><input type="hidden" name="oe_price" value="${E(item.unit_price)}"></div>${button(half?'إزالة القطع المخفضة':'إزالته من الباقة','oe-free-toggle','','text','x')}</div>`;
 }
 if(item?.offer?.role==='free'){
  const o=item.offer,name=item.name||lookup(d.products,item.product_id,'منتج');
  // Which offer brought it, as the apps' note says it (freeLineNote): a bundle always names its 1+1 or 2+1.
  const label=o.buy_qty+'+'+o.get_qty;
  const why=o.kind==='basket'?'هدية السلة «'+o.title+'»':o.kind==='gift'?'هدية بعرض «'+o.title+'»':String(o.title).includes(label)?'بعرض «'+o.title+'»':'بعرض '+label+' · «'+o.title+'»';
  return `<div class="oe-line oe-free" data-free="1" data-item="${E(item.id||'')}"><div class="field compact"><span class="oe-free-name">${icon('gift')}<b>${E(name)} × ${N(item.qty)}</b><span class="offer-tag" data-free-tag>هدية</span><small class="oe-free-zero" data-free-zero>${M(0)}</small></span><small aria-live="polite" data-free-note data-keep="${E(why)} · تتبع كمية القطع المدفوعة عند الحفظ">${E(why)} · تتبع كمية القطع المدفوعة عند الحفظ</small><input type="hidden" name="oe_product" value="${E(item.product_id)}"><input type="hidden" name="oe_qty" value="${E(item.qty)}"><input type="hidden" name="oe_price" value="0"></div>${button('إزالة الهدية','oe-free-toggle','','text','x')}</div>`;
 }
 const fixed=!!item?.product_id&&item.unit_price!=null;
 return `<div class="oe-line">${fixed?`<div class="field compact"><span>المنتج</span><b>${E(item.name||lookup(d.products,item.product_id,'منتج'))}</b><small>${M(item.unit_price)} للقطعة · سعر محفوظ</small><input type="hidden" name="oe_product" value="${E(item.product_id)}"><input type="hidden" name="oe_price" value="${E(item.unit_price)}"></div>`
  :`<label class="field compact"><span>المنتج</span><select name="oe_product" required>${productOptions(d,'')}</select></label>`}<label class="field compact"><span>الكمية</span><input name="oe_qty" type="number" min="1" max="1000" step="1" required value="${E(item?.qty??1)}" inputmode="numeric"></label>${button('إزالة البند','oe-line-remove','','text','x')}</div>`;
}

// Product options and boxes (docs/product-options.ar.md, docs/packs.ar.md), for staff who read the catalogue.
function familyLine(p,d){
 const list=d.products||[],box=p.pack_of?list.find(x=>x.id===p.pack_of):null,sachet=list.find(x=>x.pack_of===p.id),lines=[];
 if(p.option_value!=null)lines.push(icon('swatches')+' '+(p.family_id?'خيار «'+E(p.option_value)+'» من «'+E(p.family_name)+'»؛ السعر والمحتوى من المنتج الرئيسي.':'المنتج الرئيسي لـ«'+E(p.family_name)+'» · '+E(p.option_name)+': '+E(p.option_value)));
 if(p.pack_of)lines.push(icon('box-arrow-up')+' ظرف من العلبة «'+E(box?.name||'')+'»، '+E(p.pack_size)+' في كل علبة.');
 if(sachet)lines.push(icon('package')+' علبة تُفتح إلى '+E(sachet.pack_size)+' من «'+E(sachet.name)+'».');
 return lines.map(l=>'<p class="info-note fam-sheet-note">'+l+'</p>').join('');
}
export function productSheet(p,d,index=0){const media=d.media.filter(m=>m.product_id===p.id),m=media[index];return sheetHead(p.name,lookup(d.categories,p.category_id,'ملف المنتج'))+`<div class="sheet-body"><div class="product-gallery">${!m?`<span class="product-placeholder">${icon('leaf')}</span>`:m.kind==='video'?`<video src="${E(m.url)}" controls preload="metadata" aria-label="${E(m.alt||p.name)}"></video>`:m.kind==='spin360'?`<img id="spin-image" src="${E(m.frames?.[0])}" alt="${E(m.alt||'عرض 360 درجة '+p.name)}" referrerpolicy="no-referrer"><label class="spin-control">السحب لتدوير المنتج<input type="range" min="0" max="${(m.frames?.length||1)-1}" value="0" data-spin="${m.id}" aria-label="زاوية المنتج"></label>`:`<img src="${E(m.url)}" alt="${E(m.alt||p.name)}" referrerpolicy="no-referrer">`}</div>${m?.kind==='panorama'?'<p class="info-note">صورة بانوراما كاملة. العرض الكروي التفاعلي لم يُضف إلى لوحة الإدارة بعد.</p>':''}<div class="gallery-selector">${media.map((x,i)=>button((x.kind==='image'?'صورة':x.kind==='video'?'فيديو':x.kind==='spin360'?'360°':'بانوراما')+' '+(i+1),'gallery',p.id+':'+i,index===i?'selected':'secondary')).join('')}</div><h3>${M(p.price)}</h3>${familyLine(p,d)}<p class="product-description">${E(p.description||'لا يوجد وصف بعد.')}</p><div class="button-row">${button('تعديل ملف المنتج','replace-editor','product:'+p.id,'primary','pencil-simple')}</div></div>`;}
