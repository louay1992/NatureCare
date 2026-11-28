import {escapeHTML as E,number as N,money as M,date,lookup,orderState,areaReady} from './console-model.js';
import {icon,button,badge,empty} from './console-views.js';
const field=(name,label,value='',type='text',attrs='')=>`<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${E(value??'')}" ${attrs}></label>`;
const choice=(name,label,rows,value='',hint='اختر')=>`<label class="field"><span>${label}</span><select name="${name}"><option value="">${hint}</option>${rows.map(r=>`<option value="${E(r.id)}" ${r.id===value?'selected':''}>${E(r.name)}</option>`).join('')}</select></label>`;
const check=(name,label,value=false)=>`<label class="check-field"><input type="checkbox" name="${name}" ${value?'checked':''}><span>${label}</span></label>`;
const text=(name,label,value='')=>`<label class="field wide"><span>${label}</span><textarea name="${name}" rows="3">${E(value)}</textarea></label>`;
export const sheetHead=(title,subtitle='')=>`<header class="sheet-head"><div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">${E(title)}</h2>${subtitle?`<p>${E(subtitle)}</p>`:''}</div>${button('إغلاق','close','','icon-button','x')}</header>`;
export function mediaRow(m={}){return `<fieldset class="media-editor-row"><legend>وسيط المنتج</legend><label class="field"><span>النوع</span><select name="media_kind">${[['image','صورة'],['video','فيديو'],['spin360','360° بإطارات'],['panorama','بانوراما كروية']].map(([k,l])=>`<option value="${k}" ${m.kind===k?'selected':''}>${l}</option>`).join('')}</select></label><label class="field wide"><span>رابط الملف، أو روابط إطارات 360° كل رابط بسطر</span><textarea name="media_source" dir="ltr" rows="2" placeholder="https://…">${E(m.kind==='spin360'?(m.frames||[]).join('\n'):m.url||'')}</textarea></label>${field('media_alt','وصف الوسيط',m.alt||'')}<div class="media-row-actions">${button('تقديم','media-up','','icon-button','arrow-up-right')}${button('تأخير','media-down','','icon-button','arrow-left')}${button('إزالة الوسيط','media-remove','','text','x')}</div></fieldset>`;}
const teamSources={live:'التشغيل',practice:'التدريب'};
export function leaderOptions(d,role,scope,selected=''){
 const label={supervisor:'اختيار المشرفة',manager:'اختيار مديرة المبيعات',deputy:'بدون نائبة'}[role];
 let html=`<option value="">${label}</option>`;
 for(const [source,title] of Object.entries(teamSources)){
  if(scope&&source!==scope)continue;
  const rows=d.teamDirectories?.[source]?.accounts.filter(a=>a.role===role)||[];
  if(rows.length)html+=`<optgroup label="حسابات ${title}">${rows.map(a=>`<option value="${source}:${E(a.id)}" ${a.id===selected?'selected':''}>${E(a.name)}</option>`).join('')}</optgroup>`;
 }
 return html;
}
import {newStaffForm,marketerTeamSelect} from './staff-fields.js';
export function editForm(kind,id,d){
 let r={},title='',body='',note='يحفظ التغيير على الخادم ويظهر في سجل العمليات.';
 if(kind==='staff'){title='إنشاء حساب مستخدم';body=newStaffForm(d);note='يدخل المستخدم برقم الموبايل وكلمة المرور التي تحددها هنا.';}
 if(kind==='staff-team'){title='تحديد فريق المسوّقة';body=marketerTeamSelect(d);note='تظهر العضوية لمشرفة الفريق للموافقة.';}
 if(kind==='payment'){
  const account=d.balances.find(b=>b.captain_id===id);
  title='استلام دفعة من '+(account.name||lookup(d.captains,id));
  body=`<p class="wide">المبلغ المطلوب من الكابتن <strong class="amount">${M(account.balance)}</strong></p>`
   +field('amount','المبلغ المستلم (ل.س)','','number',`required min="0.01" max="${E(account.balance)}" step="0.01" inputmode="decimal"`)
   +text('note','ملاحظة (اختيارية)');
  note='عند تأكيد الاستلام تُسجّل الدفعة ويُخصم مبلغها من رصيد هذا الكابتن.';
 }
 if(kind==='province'){r=d.provinces.find(x=>x.id===id)||{active:true};title=id?'تعديل المحافظة':'محافظة جديدة';body=field('name','اسم المحافظة',r.name,'text','required maxlength="120"')+check('active','المحافظة فعالة',r.active);}
 if(kind==='area'){r=d.areas.find(x=>x.id===id)||{active:true};title=id?'تعديل المنطقة':'منطقة توصيل جديدة';body=field('name','اسم المنطقة',r.name,'text','required maxlength="120"')+choice('province_id','المحافظة',d.provinces,r.province_id)+field('delivery_fee','أجرة التوصيل (ل.س)',r.delivery_fee??'','number','required min="0" step="0.01"')+(id?check('active','المنطقة فعالة',r.active):'');note='تُحدَّد مناطق التوصيل من إعدادات الكابتن.';}
 if(kind==='captain-areas'){
  const captain=d.captains.find(c=>c.id===id);
  title='إعدادات الكابتن · '+captain.name;
  note='تُطبَّق تغييرات المناطق على الإسناد الجديد.';
  body='<section class="wide"><h3>المناطق</h3>'+d.provinces.map(province=>{
   const areas=d.areas.filter(a=>a.province_id===province.id);
   if(!areas.length)return '';
   const options=areas.map(a=>{
    const owned=a.captain_id===id, taken=a.captain_id&&!owned;
    const suffix=taken?' · '+lookup(d.captains,a.captain_id,'مسندة لكابتن آخر'):'';
    return `<label class="check-field"><input type="checkbox" name="area_ids" value="${E(a.id)}" ${owned?'checked':''} ${taken?'disabled':''}><span>${E(a.name+suffix)}</span></label>`;
   }).join('');
   return `<fieldset><legend>${E(province.name)}</legend>${button('تحديد الكل','select-areas','','text')}${options}</fieldset>`;
  }).join('')+(!d.areas.length?'<p>أضف منطقة من خريطة التوصيل لتظهر هنا.</p>':'')+'</section>';
 }
 if(kind==='category'){r=d.categories.find(x=>x.id===id)||{active:true};title=id?'تعديل الصنف':'صنف جديد';body=field('name','اسم الصنف',r.name,'text','required maxlength="120"')+field('position','ترتيب العرض',r.position??0,'number','required min="0" step="1"')+text('description','وصف الصنف',r.description)+field('image_url','رابط صورة الصنف',r.image_url,'url','placeholder="https://…"')+check('active','الصنف فعال',r.active);}
 if(kind==='limits'){r=d.settings||{};title='حدود ربح المشرفة';body=field('min','الحد الأدنى (%)',r.supervisor_min,'number','required min="0" max="1000" step="0.01"')+field('max','الحد الأعلى (%)',r.supervisor_max,'number','required min="0" max="1000" step="0.01"');note='لا تُعدل نسب الفرق تلقائياً. النسب التي تخرج عن الحدود الجديدة تحتاج مراجعة قبل طلب جديد. الطلبات السابقة ثابتة.';}
 if(kind==='team'){
  const directories=d.teamDirectories||{};
  const scope=Object.keys(directories).find(key=>directories[key].teams.some(t=>t.id===id));
  r=directories[scope]?.teams.find(t=>t.id===id)||{};
  title=id?'إعداد الفريق':'فريق مبيعات جديد';
  const select=(role,label,required=false)=>`<label class="field"><span>${label}</span><select name="${role}_id" ${required?'required':''}>${leaderOptions(d,role,scope,r[role+'_id'])}</select></label>`;
  body=field('name','اسم الفريق',r.name,'text','required maxlength="120"')+
   field('join_code','كود انضمام المسوّقات',r.join_code,'text','required minlength="6" maxlength="24" pattern="[A-Za-z0-9]{6,24}" title="من 6 إلى 24 حرفاً إنكليزياً أو رقماً" dir="ltr"')+
   select('supervisor','حساب مشرفة الفريق',true)+select('manager','حساب مديرة المبيعات',!id||!!r.manager_id)+select('deputy','نائبة مديرة المبيعات (اختياري)')+
   (id&&scope==='live'&&d.settings?field('default_margin','نسبة المشرفة (%)',r.default_margin,'number',`min="${d.settings.supervisor_min}" max="${d.settings.supervisor_max}" step="0.01"`):'')+
   (id?check('active','الفريق فعّال',r.active):'');
  note='اختَر المشرفة أولاً لتظهر حسابات الإدارة من نفس البيئة. حسابات التدريب تنشئ فريقاً تدريبياً.';
  if(!Object.values(directories).some(dir=>dir.accounts.some(a=>a.role==='supervisor')))note='لا توجد حسابات مشرفات فعّالة. للتجربة، أنشئ مشرفة من قسم حسابات التدريب.';
 }
 if(kind==='new-product'){title='منتج جديد · الخطوة الأولى';body=field('name','اسم المنتج','','text','required maxlength="240"')+field('price','سعر الإدارة بالليرة السورية','','number','required min="0" step="0.01"')+field('cost','تكلفة البضاعة للإدارة','','number','required min="0" step="0.01"');note='تحفظ هذه الخطوة منتجاً كمسودة غير منشورة، ثم تفتح ملفه لإضافة الصنف والوصف والصور والفيديو و360°. التسعير بالدولار متاح لاحقاً من تعديل السعر.';}
 if(kind==='price'){r=d.products.find(x=>x.id===id)||{};title='سعر المنتج · '+(r.name||'');body=field('name','اسم المنتج',r.name,'text','required maxlength="240"')+field('price','سعر الإدارة (ل.س)',r.price,'number','required min="0" step="0.01"')+field('cost','تكلفة البضاعة',r.cost,'number','required min="0" step="0.01"')+field('price_usd','السعر بالدولار (اختياري)',r.price_usd,'number','min="0" step="0.01"');note='عند تحديد سعر الدولار يحسب الخادم سعر الليرة بحسب سعر الصرف المعتمد. لا تتغير الطلبات السابقة. لحفظ سعر الليرة المباشر اترك الدولار فارغاً.';}
 if(kind==='product'){r=d.products.find(x=>x.id===id)||{};title='ملف المنتج · '+(r.name||'');body=choice('category_id','الصنف',d.categories,r.category_id)+field('sales_unit','وحدة البيع',r.sales_unit||'قطعة','text','required maxlength="60"')+field('profit_cap','سقف إضافة المسوّقة (%)',r.marketer_profit_cap,'number','min="0" max="1000" step="0.01"')+text('description','وصف المنتج',r.description)+check('published','نشر المنتج في تطبيق المسوّقة',r.app_published)+`<div class="wide media-editor"><div class="panel-head"><div><h3>معرض المنتج</h3><p>حتى 50 وسيطاً، و8–120 إطاراً لعرض 360°.</p></div>${button('وسيط جديد','media-add','','secondary','plus')}</div><div id="media-rows">${d.media.filter(m=>m.product_id===id).map(mediaRow).join('')}</div></div>`;note='استخدم روابط HTTPS مباشرة. النشر يحتاج منتجاً وصنفاً فعالين وسقف ربح وحدود مشرفة. يحفظ ترتيب المعرض كاملاً مع الملف.';}
 return sheetHead(title)+`<form id="editor" data-kind="${kind}" data-id="${E(id||'')}"><div class="sheet-body"><div class="form-grid">${body}</div><p class="info-note">${icon('shield-check')}${E(note)}</p><div id="form-error" class="form-error" role="alert"></div></div><footer class="sheet-footer">${button('إلغاء','close','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>${kind==='new-product'?'حفظ المسودة ومتابعة الملف':kind==='payment'?'تأكيد استلام الدفعة':'حفظ التغييرات'}</span></button></footer></form>`;
}
export function orderSheet(o,d,detail){const area=d.areas.find(a=>a.id===o.area_id),canAssign=o.order_source==='marketer_app'&&o.status==='new'&&!o.captain_id&&area&&areaReady(area,d);
 return sheetHead('الطلب #'+o.order_no,'تفاصيل التنفيذ والقيم المحفوظة وقت الطلب.')+`<div class="sheet-body"><div class="detail-status">${badge(...orderState(o))}<small>${date(o.created_at)}</small></div><section class="detail-block"><h3>الزبون والتوصيل</h3><dl><div><dt>الزبون</dt><dd>${E(o.customer_name)}</dd></div><div><dt>الهاتف</dt><dd dir="ltr">${E(o.customer_phone)}</dd></div><div><dt>المنطقة</dt><dd>${E(area?.name||o.governorate||'غير محددة')}</dd></div><div><dt>الكابتن</dt><dd>${E(lookup(d.captains,o.captain_id,'بانتظار الإسناد'))}</dd></div><div class="wide"><dt>العنوان</dt><dd>${E(o.customer_address||o.address||'لم يُسجل عنوان تفصيلي')}</dd></div></dl>${o.note?`<p class="info-note">${E(o.note)}</p>`:''}${canAssign?button('إسناد إلى '+lookup(d.captains,area.captain_id),'assign',o.id,'primary','truck'):''}</section><section class="detail-block"><h3>المنتجات والأسعار المحفوظة</h3>${(detail?.items||o.order_items||[]).map(i=>`<div class="line-item"><div><b>${E(lookup(d.products,i.product_id,i.products?.name))}</b><small>${N(i.qty)} × ${M(i.unit_price)}</small></div><strong>${M(Number(i.qty)*Number(i.unit_price))}</strong></div>`).join('')||'<p>جارٍ قراءة البنود…</p>'}<div class="line-item"><span>أجرة التوصيل المحفوظة</span><b>${M(o.delivery_fee)}</b></div><div class="line-item total"><b>مبلغ الطلب</b><strong>${M(o.total)}</strong></div></section><section class="detail-block"><h3>سجل الطلب</h3>${detail?detail.events.map(e=>`<div class="event-row"><span class="activity-dot">${icon('check')}</span><div><b>${E(e.note||orderState(e)[0]||'تحديث الطلب')}</b><small>${date(e.created_at)}</small></div></div>`).join('')||'<p>لا توجد أحداث مسجلة.</p>':'<p>جارٍ قراءة السجل…</p>'}</section><p class="info-note">${icon('shield-check')} تفاصيل التنفيذ لا تعني دخول المال إلى صندوق الشركة. كشف التحصيل مستقل.</p></div>`;
}
export function productSheet(p,d,index=0){const media=d.media.filter(m=>m.product_id===p.id),m=media[index];return sheetHead(p.name,lookup(d.categories,p.category_id,'ملف المنتج'))+`<div class="sheet-body"><div class="product-gallery">${!m?`<span class="product-placeholder">${icon('leaf')}</span>`:m.kind==='video'?`<video src="${E(m.url)}" controls preload="metadata" aria-label="${E(m.alt||p.name)}"></video>`:m.kind==='spin360'?`<img id="spin-image" src="${E(m.frames?.[0])}" alt="${E(m.alt||'عرض 360 درجة '+p.name)}" referrerpolicy="no-referrer"><label class="spin-control">اسحب لتدوير المنتج<input type="range" min="0" max="${(m.frames?.length||1)-1}" value="0" data-spin="${m.id}" aria-label="زاوية المنتج"></label>`:`<img src="${E(m.url)}" alt="${E(m.alt||p.name)}" referrerpolicy="no-referrer">`}</div>${m?.kind==='panorama'?'<p class="info-note">صورة بانوراما كاملة. العرض الكروي التفاعلي لم يُضف إلى لوحة الإدارة بعد.</p>':''}<div class="gallery-selector">${media.map((x,i)=>button((x.kind==='image'?'صورة':x.kind==='video'?'فيديو':x.kind==='spin360'?'360°':'بانوراما')+' '+(i+1),'gallery',p.id+':'+i,index===i?'selected':'secondary')).join('')}</div><h3>${M(p.price)}</h3><p class="product-description">${E(p.description||'لا يوجد وصف بعد.')}</p><div class="button-row">${button('تعديل ملف المنتج','replace-editor','product:'+p.id,'primary','pencil-simple')}${button('تعديل السعر','replace-editor','price:'+p.id,'secondary','sliders-horizontal')}</div></div>`;}
