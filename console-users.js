// User management: one compact, server-paginated list per kind of user, and a details sheet with everything about a
// person. Built for tens of thousands of marketers: the console holds one page of rows at a time, never everyone.
import {escapeHTML as E,number as N,money as M,date,MEMBER_STATES} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';

export const USER_KINDS=[['captain','كباتن التوصيل'],['marketer','المسوّقات'],['supervisor','المشرفات'],['manager','مديرات المبيعات'],['deputy','نائبات مديرة المبيعات'],['training','حسابات التدريب']];
export const PAGE_SIZE=50;
const STATES={...MEMBER_STATES,no_team:'بلا فريق'};
const ROLE_ONE={captain:'كابتن توصيل',marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة مديرة المبيعات'};
export const blankUsers=()=>({role:'captain',offset:0,query:'',result:null,loading:false,error:'',training:null,trainingError:''});
const phone=v=>v?`<bdi>${E(v)}</bdi>`:'—';
const signed=v=>`<span class="amount" dir="ltr">${M(v||0)}</span>`;
const who=r=>`<button type="button" class="record-link" data-action="user-details" data-value="${E(r.id)}"><b>${E(r.name)}</b><small>${phone(r.phone)}</small></button>`;

function captainRow(r){
 const state=!r.active?badge('موقوف','red'):!r.linked?badge('بانتظار ربط الدخول','amber'):badge('فعال','green');
 return `<tr><td>${who(r)}</td><td>${E(r.warehouse||'بلا مستودع')}</td><td>${E(r.province||'—')}</td><td>${N(r.areas||0)}</td><td>${signed(r.due)}</td><td><small>قريباً</small></td><td>${N(r.delivered||0)}</td><td>${state}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}${button('المناطق','edit','captain-areas:'+r.id,'text')}${button('كلمة المرور','edit','captain-password:'+r.id,'text')}</td></tr>`;
}
function marketerRow(r){
 const state=r.status==='approved'?badge(STATES.approved,'green'):badge(STATES[r.status]||r.status,r.status==='no_team'||r.status==='pending'?'amber':'red');
 return `<tr><td>${who(r)}</td><td>${r.team?`${E(r.team)}<small dir="ltr">${E(r.team_code)}</small>`:'—'}</td><td>${E(r.supervisor||'—')}</td><td>${E(r.province||'—')}</td><td>${state}</td><td>${signed(r.balance)}</td><td>${M(r.held||0)}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}${r.status==='no_team'?button('تحديد الفريق','edit','staff-team:'+r.user_id,'secondary'):''}</td></tr>`;
}
function leaderRow(r){
 return `<tr><td>${who(r)}</td><td>${r.teams?`<small>${E(r.teams)}</small>`:'—'}</td><td>${N(r.marketers||0)}</td><td>${E(r.province||'—')}</td><td>${r.suspended?badge('موقوف','red'):badge('فعال','green')}</td><td>${signed(r.balance)}</td><td>${M(r.held||0)}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}</td></tr>`;
}
const HEADS={
 captain:['الكابتن','المستودع','المحافظة','المناطق','المستحق للإدارة','طلبات القبض','طلبات مسلّمة','الحالة',''],
 marketer:['المسوّقة','الفريق','المشرفة','المحافظة','العضوية','الرصيد','قيد السحب',''],
 leader:['الاسم','الفرق','المسوّقات','المحافظة','الحالة','الرصيد','قيد السحب','']
};

function trainingList(u){
 if(u.trainingError)return `<p class="form-error" role="alert">${E(u.trainingError)} ${button('إعادة المحاولة','users-reload','','text')}</p>`;
 if(!u.training)return '<p class="padded" role="status">جارٍ تحميل حسابات التدريب…</p>';
 const q=u.query.trim().toLowerCase(),rows=u.training.filter(a=>!q||(a.name+' '+(a.phone||'')).toLowerCase().includes(q));
 if(!rows.length)return empty('لا توجد حسابات تدريب','أنشئ حساباً واختر فريق تدريب.','','','users-three');
 return `<div class="table-scroll"><table><thead><tr><th>الاسم</th><th>الدور</th><th>الحالة</th><th></th></tr></thead><tbody>${rows.map(a=>`<tr class="training-row"><td><b>${E(a.name)}</b><small>${phone(a.phone)}</small></td><td>${E(ROLE_ONE[a.role]||a.role)}</td><td>${a.role==='marketer'?badge(a.approved?'عضوية فعالة':'بانتظار المشرفة',a.approved?'green':'amber'):badge('فعال','green')}</td><td class="row-actions"><a class="button text" target="_blank" rel="noopener" href="/console/practice">دخول الحساب</a></td></tr>`).join('')}</tbody></table></div>`;
}

export function usersPage(s){
 const u=s.users||blankUsers(),res=u.result&&u.result.role===u.role?u.result:null,counts=u.result?.counts||{};
 const tabs=`<div class="segmented" role="tablist" aria-label="نوع المستخدم">${USER_KINDS.map(([k,l])=>{
  const n=k==='training'?(u.training?u.training.length:null):counts[k];
  return `<button type="button" role="tab" aria-selected="${k===u.role}" class="button secondary ${k===u.role?'selected':''}" data-action="users-role" data-value="${k}"><span>${E(l)}</span>${n==null?'':` <b class="count-label">${N(n)}</b>`}</button>`;
 }).join('')}</div>`;
 const searchBox=`<label class="page-search">${icon('magnifying-glass')}<input type="search" data-page-search data-users-search aria-label="ابحث بالاسم أو الموبايل أو رمز الفريق" placeholder="ابحث بالاسم أو الموبايل أو رمز الفريق…" value="${E(u.query)}"></label>`;
 let body;
 if(u.role==='training')body=trainingList(u);
 else if(u.error&&!res)body=`<p class="form-error" role="alert">${E(u.error)} ${button('إعادة المحاولة','users-reload','','text')}</p>`;
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل المستخدمين…</p>';
 else if(!res.rows.length)body=empty('لا يوجد مستخدمون مطابقون',u.query?'جرّب اسماً أو رقماً آخر.':'أنشئ حساباً من زر إنشاء حساب.','','','users-three');
 else{
  const kind=u.role==='captain'?'captain':u.role==='marketer'?'marketer':'leader',row={captain:captainRow,marketer:marketerRow,leader:leaderRow}[kind];
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total);
  body=`<div class="table-scroll"><table class="users-table"><thead><tr>${HEADS[kind].map(h=>`<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${res.rows.map(row).join('')}</tbody></table></div>
   <div class="table-caption pager"><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','users-page','prev','secondary'):''}${to<total?button('التالي','users-page','next','secondary'):''}</span></div>`;
 }
 const status=u.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':'';
 return `<section class="panel">${panelHead('المستخدمون','كل نوع في قائمة مستقلة تُحمَّل صفحة صفحة من الخادم.',button('إنشاء حساب','edit','staff','primary','plus'))}<div class="toolbar">${tabs}</div><div class="toolbar">${searchBox}${status}</div>${body}</section>`;
}

const line=(label,value)=>`<div class="detail-line"><dt>${E(label)}</dt><dd>${value}</dd></div>`;
export function userSheet(d,{loading=false,error=''}={}){
 if(loading)return '<p class="padded" role="status">جارٍ تحميل التفاصيل…</p>';
 if(error)return `<p class="form-error" role="alert">${E(error)}</p>`;
 const role=d.role,sales=role!=='captain';
 const edit=button('تعديل','edit','user-edit:'+role+'~'+d.id,'secondary','pencil-simple');
 let facts='',extra='',actions='';
 if(role==='captain'){
  const a=d.account||{};
  facts=line('الموبايل',phone(d.phone))+line('المستودع',E(d.warehouse?d.warehouse.name+(d.warehouse.main?' · الرئيسي':''):'بلا مستودع'))+line('المحافظة',E(d.warehouse?.province||'—'))
   +line('المستحق للإدارة',signed(a.due))+line('مبيعات مسلّمة',M(a.delivered_total||0))+line('أجور التوصيل',M(a.fees_total||0))+line('دفعات مستلمة',M(a.paid_total||0))+(Number(a.wallet_fees_total)?line('أجور طلبات مدفوعة من الرصيد',M(a.wallet_fees_total)):'')
   +line('طلبات القبض','قريباً')+line('طلبات مسلّمة',N(a.delivered||0))+line('طلبات مفتوحة',N(d.open_orders||0))
   +line('الدخول',d.linked?'مرتبط':'بانتظار ربط الدخول')+line('الحالة',d.active?'فعال':'موقوف');
  extra=`<h3>المناطق المحددة (${N(d.areas.length)})</h3>${d.areas.length?`<div class="table-scroll"><table><thead><tr><th>المنطقة</th><th>المحافظة</th><th>أجرة التوصيل</th><th>الحالة</th></tr></thead><tbody>${d.areas.map(x=>`<tr><td>${E(x.name)}</td><td>${E(x.province)}</td><td>${M(x.fee)}</td><td>${x.active?'فعالة':'موقوفة'}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد مناطق محددة لهذا الكابتن.</p>'}
   <h3>آخر الدفعات</h3>${d.payments.length?`<div class="list">${d.payments.map(p=>`<article class="list-row"><div class="grow"><h3>${M(p.amount)}${p.kind==='wallet_fee'?' · أجرة طلب مدفوع من الرصيد':''}</h3><p>${date(p.created_at)} · ${E(p.kind==='wallet_fee'?'خُصمت من المستحق على الكابتن؛ ليست دفعة نقدية':p.note||'دفعة مستلمة')}</p></div></article>`).join('')}</div>`:'<p>لا توجد دفعات.</p>'}`;
  actions=edit+button('المناطق','edit','captain-areas:'+d.id,'secondary','map-pin')+button('حساب شام كاش','edit','captain-shamcash:'+d.id,'secondary','wallet')+button('إعادة تعيين كلمة المرور','edit','captain-password:'+d.id,'secondary')+(Number(a.due)>0?button('استلام دفعة','edit','payment:'+d.id,'secondary','credit-card'):'');
 }else if(role==='marketer'){
  const t=d.team,o=d.orders||{};
  facts=line('الموبايل',phone(d.phone))+line('الفريق',t?E(t.name)+' · <bdi>'+E(t.code)+'</bdi>':'بلا فريق')+line('المشرفة',t?E(t.supervisor)+(t.supervisor_phone?' · '+phone(t.supervisor_phone):''):'—')
   +line('مديرة المبيعات',E(t?.manager||'—'))+line('النائبة',E(t?.deputy||'—'))+line('المحافظة',E(d.province||'—'))+line('العضوية',E(STATES[d.status]||d.status))
   +line('الرصيد',signed(d.balance))+line('قيد السحب',M(d.held||0))+line('الطلبات',`${N(o.total||0)} · مفتوحة ${N(o.open||0)} · مسلّمة ${N(o.delivered||0)} · مرتجعة ${N(o.returned||0)} · ملغاة ${N(o.cancelled||0)}`)
   +(d.requested_at?line('تاريخ الانضمام',date(d.requested_at)):'');
 }else{
  facts=line('الموبايل',phone(d.phone))+line('المحافظة',E(d.province||'—'))+line('الحالة',d.suspended?'موقوف':'فعال')+line('الرصيد',signed(d.balance))+line('قيد السحب',M(d.held||0));
  extra=`<h3>الفرق (${N(d.teams.length)})</h3>${d.teams.length?`<div class="table-scroll"><table><thead><tr><th>الفريق</th><th>الرمز</th><th>المشرفة</th><th>المسوّقات</th><th>بانتظار الموافقة</th></tr></thead><tbody>${d.teams.map(t=>`<tr><td>${E(t.name)}${t.active?'':' · موقوف'}</td><td dir="ltr">${E(t.code)}</td><td>${E(t.supervisor)}</td><td>${N(t.marketers)}</td><td>${N(t.pending)}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد فرق مرتبطة.</p>'}`;
 }
 if(sales){
  actions=edit+(d.user_id?button('كشف الحساب','earn-statement',d.user_id,'secondary')+button('حسم أو مكافأة','edit','earn-adjust:'+d.user_id,'secondary')+button('استعادة الوصول','staff-recover',d.user_id,'secondary'):'')
   +(d.status==='no_team'?button('تحديد الفريق','edit','staff-team:'+d.user_id,'secondary'):'');
 }
 return `<div class="sheet-body user-details"><p>${badge(ROLE_ONE[role]||role,'blue')}</p><dl class="detail-grid">${facts}</dl>${extra}<div class="button-row wrap">${actions}</div></div>`;
}
