// User management: one compact, server-paginated list per kind of user, and a details sheet with everything about a
// person. Built for tens of thousands of marketers: the console holds one page of rows at a time, never everyone.
import {recordBar} from './console-record-bar.js';
import {escapeHTML as E,number as N,money as M,date,MEMBER_STATES,amount,counted,matches,waiting} from './console-model.js';
import {icon,button,badge,listHead,noRows,clearButton} from './console-views.js';
import {onPhone,phoneTools,phoneSearch,phoneSheet,phoneCard,phoneCards} from './console-phone-lists.js';
import {heads,sortField} from './console-sort.js';
import {permissionLabel,permissionsEditor} from './console-permissions.js';
import {profileShell,profileFinancialIdentity,salesTeamPosition} from './console-daily-profile.js';
import {signinInvitable} from './marketer-app-links.js';
import {contact,contactLine,person} from './console-contact.js';
import {USER_KINDS,blankUsers} from './console-state.js';
import {resultOf} from './console-results.js';

export const ADMIN_SCOPES=[
 ['ads_operations','تشغيل الإعلانات','مراجعة تفويض الصفحات والحملات والردّ على طلبات الدعم.'],
 ['ads_finance','مالية الإعلانات','مراجعة المصروف وتسوية حجوزات الحملات.'],
];
const ADMIN_STATUSES={active:['مفعّل','green'],pending:['بانتظار التفعيل','amber'],sending:['جارٍ تجهيز الدعوة','gray'],failed:['تعذّر الإرسال','red'],deleting:['الوصول ملغى','gray']};
const STATES={...MEMBER_STATES,no_team:'بلا فريق'};
const ROLE_ONE={captain:'كابتن توصيل',marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة مديرة المبيعات'};
// role: as the person is spoken of, «الكابتن سامي».
const phone=(r,role='')=>contact(r.phone,(role+' '+r.name).trim())||'—';
const mobile=(d,role='')=>line('الموبايل',contactLine(d.phone,(role+' '+d.name).trim())||'—');
const signed=v=>amount(v||0,undefined,{kind:'amount'});
const who=(r,role)=>`<button type="button" class="record-link" data-action="user-details" data-value="${E(r.id)}"><b>${E(r.name)}</b></button><small>${phone(r,role)}</small>`;

const captainState=r=>!r.active?badge('موقوف','red'):!r.linked?badge('بانتظار ربط الدخول','amber'):badge('فعّال','green');
const marketerState=r=>r.status==='approved'?badge(STATES.approved,'green'):badge(STATES[r.status]||r.status,r.status==='no_team'||r.status==='pending'?'amber':'red');
const leaderState=r=>r.suspended?badge('موقوف','red'):badge('فعّال','green');
function captainRow(r){
 return `<tr><td>${who(r,'الكابتن')}</td><td>${E(r.warehouse||'بلا مستودع')}</td><td>${E(r.province||'—')}</td><td>${N(r.areas||0)}</td><td>${signed(r.due)}</td><td><small>قريبًا</small></td><td>${N(r.delivered||0)}</td><td>${captainState(r)}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}${button('المناطق','edit','captain-areas:'+r.id,'text')}${button('كلمة المرور','edit','captain-password:'+r.id,'text')}</td></tr>`;
}
function marketerRow(r){
 return `<tr><td>${who(r,'المسوّقة')}</td><td>${r.team?`${E(r.team)}<small dir="ltr">${E(r.team_code)}</small>`:'—'}</td><td>${E(r.supervisor||'—')}</td><td>${E(r.province||'—')}</td><td>${marketerState(r)}</td><td>${signed(r.balance)}</td><td>${M(r.held||0)}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}${r.status==='no_team'?button('تحديد الفريق','edit','staff-team:'+r.user_id,'secondary'):''}</td></tr>`;
}
// «N فرق»: a leader's active teams, from the server (admin_user_directory, 20261214022000), next to their names.
function leaderRow(r){
 const count=Number.isInteger(r.team_count)?`<span class="team-count">${badge(counted(r.team_count,'فريق',r.team_count?'':'فعّال'),r.team_count>1?'blue':'gray')}</span>`:'';
 return `<tr><td>${who(r)}</td><td>${count}${r.teams?`<small>${E(r.teams)}</small>`:count?'':'—'}</td><td>${N(r.marketers||0)}</td><td>${E(r.province||'—')}</td><td>${leaderState(r)}</td><td>${signed(r.balance)}</td><td>${M(r.held||0)}</td>
  <td class="row-actions">${button('التفاصيل','user-details',r.id,'text')}</td></tr>`;
}
// On a phone a person is one card that opens the details, where the rest of the actions are.
function personCard(kind,r){
 const card=(tag,lines,amount,side,foot=true)=>phoneCard({action:'user-details',value:r.id,attrs:`data-user-row="${E(r.id)}"`,title:r.name,tag,lines,amount,side,foot});
 const place=[r.province].filter(Boolean).join('');
 if(kind==='captain')return card(captainState(r),[{html:[phone(r,'الكابتن'),E(r.warehouse||'بلا مستودع'),E(place)].filter(Boolean).join(' · ')},`${counted(r.areas||0,'منطقة')} · ${counted(r.delivered||0,'طلب','مسلّم')}`],signed(r.due),'المستحق للإدارة');
 if(kind==='marketer')return card(marketerState(r),[{html:[phone(r,'المسوّقة'),E(r.team||'بلا فريق'),E(place)].filter(Boolean).join(' · ')},r.supervisor&&'المشرفة '+r.supervisor],signed(r.balance),'قيد القبض '+M(r.held||0),
  r.status==='no_team'?button('تحديد الفريق','edit','staff-team:'+r.user_id,'secondary'):true);
 return card(leaderState(r),[{html:[phone(r),counted(r.marketers||0,'مسوّقة'),E(place)].filter(Boolean).join(' · ')},(Number.isInteger(r.team_count)||r.teams)&&{short:[Number.isInteger(r.team_count)?counted(r.team_count,'فريق',r.team_count?'':'فعّال'):'',r.teams].filter(Boolean).join(' · ')}],
  signed(r.balance),'قيد القبض '+M(r.held||0));
}
// [the column it sorts by, or nothing, and its words] (console-sort.js).
const HEADS={
 captain:[['name','الكابتن'],['warehouse','المستودع'],['province','المحافظة'],['areas','المناطق'],['due','المستحق للإدارة'],['','طلبات القبض'],['delivered','طلبات مسلّمة'],['status','الحالة'],['','']],
 marketer:[['name','المسوّقة'],['team','الفريق'],['supervisor','المشرفة'],['province','المحافظة'],['status','العضوية'],['balance','الرصيد'],['held','قيد القبض'],['','']],
 leader:[['name','الاسم'],['teams','الفرق'],['marketers','المسوّقات'],['province','المحافظة'],['status','الحالة'],['balance','الرصيد'],['held','قيد القبض'],['','']]
};

function trainingList(u){
 if(u.trainingError)return `<p class="form-error" role="alert">${E(u.trainingError)} ${button('إعادة المحاولة','users-reload','','text')}</p>`;
 if(!u.training)return waiting('جارٍ تحميل حسابات التدريب',{row:55,card:92});
 const q=u.query.trim(),rows=u.training.filter(a=>matches(q,a.name,a.phone));
 if(!rows.length)return noRows({filtered:!!q,clear:clearButton('list-clear','users'),title:'لا حسابات تدريب بعد',text:'يظهر الحساب هنا عند إنشائه في فريق تدريب.',icon:'users-three'});
 if(onPhone())return phoneCards(rows.map(a=>phoneCard({cls:'training-row',title:a.name,tag:a.role==='marketer'?badge(a.approved?'عضوية فعّالة':'بانتظار المشرفة',a.approved?'green':'amber'):badge('فعّال','green'),
  lines:[{html:`${phone(a)} · ${E(ROLE_ONE[a.role]||a.role)}`}],flags:'<a class="button text" target="_blank" rel="noopener" href="/console/practice">دخول الحساب</a>'})),'حسابات التدريب');
 return `<div class="table-scroll"${resultOf(rows.length,'حساب')}><table><thead><tr><th>الاسم</th><th>الدور</th><th>الحالة</th><th><span class="sr-only">الإجراءات</span></th></tr></thead><tbody>${rows.map(a=>`<tr class="training-row"><td><b>${E(a.name)}</b><small>${phone(a)}</small></td><td>${E(ROLE_ONE[a.role]||a.role)}</td><td>${a.role==='marketer'?badge(a.approved?'عضوية فعّالة':'بانتظار المشرفة',a.approved?'green':'amber'):badge('فعّال','green')}</td><td class="row-actions"><a class="button text" target="_blank" rel="noopener" href="/console/practice">دخول الحساب</a></td></tr>`).join('')}</tbody></table></div>`;
}

function adminAccounts(u){
 if(u.error)return `<p class="padded form-error" role="alert">${E(u.error)} ${button('إعادة المحاولة','users-reload','','text')}</p>`;
 if(!u.admins)return waiting('جارٍ تحميل حسابات اللوحة',{row:72,head:0,card:120});
 const query=u.adminQuery.trim();
 const rows=u.admins.filter(a=>matches(query,a.name,a.email));
 if(!rows.length)return noRows({filtered:!!query,clear:clearButton('list-clear','users'),title:'لا حسابات للوحة بعد',text:'يُضاف المستخدم بدعوة تصله بالبريد.',icon:'shield-check'});
 return `<div class="${onPhone()?'record-cards pl-cards':'admin-account-list'}"${resultOf(rows.length,'حساب')}>${rows.map(a=>{
  const permissions=ADMIN_SCOPES.filter(([id])=>a.permissions?.includes(id)).map(([,label])=>label);
  const status=ADMIN_STATUSES[a.status]||ADMIN_STATUSES.pending;
  const access=a.role==='full'?'قراءة وتعديل لكل الأقسام':permissionLabel(a.permissions)||permissions.join(' · ')||'صلاحيات مخصّصة';
  if(onPhone())return phoneCard({cls:'admin-account-card',action:a.status!=='deleting'?'users-edit-access':'',value:a.email,title:a.name||'حساب إداري',tag:badge(...status),lines:[{html:`<bdi>${E(a.email)}</bdi>`},{short:access,html:E(access)+(a.status!=='deleting'?'<span class="sr-only">، تعديل الصلاحيات</span>':'')}]});
  return `<article class="list-row admin-account-row"><div><h3>${E(a.name||'حساب إداري')}</h3><bdi>${E(a.email)}</bdi><p>${E(access)}</p></div><div class="admin-account-actions">${badge(...status)}${a.status!=='deleting'?button('تعديل الصلاحيات','users-edit-access',a.email,'secondary','pencil-simple'):''}</div></article>`;
 }).join('')}</div>`;
}

// One invite sheet for both kinds the owner sends: a console user, or a representative of an ads funding agency. The
// agency fields live in their own disabled fieldset until chosen, so the hidden kind never reaches the form's data.
// What the person will see stands beside the choice on a computer; on a phone it is the step before the last button
// (data-step). What went wrong stands above the buttons, in both steps.
export function adminInviteForm(account=null){
 return `<form id="admin-invite-form" class="admin-invite-form" data-kind="admin" data-step="choose">
  <div class="sheet-body"><div class="access-choose">
   ${account?`<p class="admin-access-email"><bdi>${E(account.email)}</bdi></p>`:`<div class="invite-kind" role="radiogroup" aria-label="نوع الدعوة">
    <label class="invite-kind-option"><input type="radio" name="invite_kind" value="admin" checked><span><strong>مستخدم للوحة</strong><small>صلاحيات إدارية تختارها</small></span></label>
    <label class="invite-kind-option"><input type="radio" name="invite_kind" value="partner"><span><strong>وسيط تمويل إعلاني</strong><small>مساحة ربط الحسابات الإعلانية لجهته فقط</small></span></label>
   </div>
   <fieldset class="invite-partner" data-invite-partner disabled hidden><legend class="sr-only">بيانات وسيط التمويل</legend><div data-invite-partner-fields><p class="muted" aria-busy="true">جارٍ تحميل الجهات…</p></div></fieldset>
   <fieldset class="invite-admin" data-invite-admin><legend class="sr-only">بيانات المستخدم الإداري</legend>
   <div class="form-grid">
    <label class="field"><span>البريد الإلكتروني</span><input name="email" type="email" maxlength="254" dir="ltr" inputmode="email" autocomplete="off" required></label>
    <label class="field"><span>الاسم (اختياري)</span><input name="name" maxlength="100" autocomplete="off"></label>
   </div>`}
   ${permissionsEditor(account)}
   ${account?'':'</fieldset>'}
  </div>
  <section class="access-side" aria-labelledby="access-side-title" tabindex="0"><h3 id="access-side-title" tabindex="-1">${icon('eye')}ما سيراه في اللوحة</h3><div data-access-preview></div></section></div>
  <p class="sr-only" role="status" data-access-said></p>
  <div class="form-error admin-invite-error" role="alert" tabindex="-1"></div>
  <div class="sheet-footer">${button('رجوع','close','','secondary access-back')}<button class="button secondary access-edit" type="button" data-access-step="choose">${icon('arrow-right')}<span>تعديل الاختيار</span></button><button class="button primary access-next" type="button" data-access-step="preview">${icon('eye')}<span>معاينة ما سيراه</span></button><button class="button primary access-send" type="submit">${icon(account?'check':'plus')}<span>${account?'حفظ الصلاحيات':'إرسال الدعوة'}</span></button></div>
 </form>`;
}

export function usersPage(s){
 const u=s.users||blankUsers(),res=u.result&&u.result.role===u.role?u.result:null,counts=u.result?.counts||{};
 const administrative=s.isOwner&&u.role==='admin';
 const kinds=s.isOwner?[['admin','حسابات اللوحة'],...USER_KINDS]:USER_KINDS;
 const tabs=`<div class="segmented" role="tablist" aria-label="نوع المستخدم">${kinds.map(([k,l])=>{
  const n=k==='admin'?u.admins?.length:k==='training'?u.training?.length:counts[k];
  // Those two lists are read, and so counted, only when they are opened.
  const waits=!u.error&&(['admin','training'].includes(k)?k===u.role:!u.result);
  return `<button type="button" role="tab" aria-selected="${k===u.role}" class="button secondary ${k===u.role?'selected':''}" data-action="users-role" data-value="${k}"><span>${E(l)}</span>${n==null&&!waits?'':` <b class="count-label">${n==null?'…':N(n)}</b>`}</button>`;
 }).join('')}</div>`;
 const searchLabel=administrative?'البحث بالاسم أو البريد الإلكتروني':'البحث بالاسم أو الموبايل أو رمز الفريق';
 const searchBox=`<label class="page-search">${icon('magnifying-glass')}<input type="search" ${administrative?'data-admin-users-search':'data-page-search data-users-search'} aria-label="${searchLabel}" placeholder="${searchLabel}…" value="${E(administrative?u.adminQuery:u.query)}"></label>`;
 // The marketers without a team are a list of their own, which the server does not sort.
 const list=administrative||u.role==='training'||u.role==='marketer'&&u.withoutTeam?'':'users:'+u.role;
 let body;
 if(administrative)body=adminAccounts(u);
 else if(u.role==='training')body=trainingList(u);
 else if(u.error&&!res)body=`<p class="form-error" role="alert">${E(u.error)} ${button('إعادة المحاولة','users-reload','','text')}</p>`;
 else if(!res)body=waiting('جارٍ تحميل المستخدمين',{row:55,card:122});
 else if(!res.rows.length)body=noRows({filtered:!!(u.query.trim()||u.role==='marketer'&&u.withoutTeam),clear:clearButton('list-clear','users'),title:'لا مستخدمين بعد',text:'تظهر الحسابات هنا عند إنشائها.',icon:'users-three'});
 else{
  const kind=u.role==='captain'?'captain':u.role==='marketer'?'marketer':'leader',row={captain:captainRow,marketer:marketerRow,leader:leaderRow}[kind];
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total),th=heads(s,list);
  body=`${onPhone()?phoneCards(res.rows.map(r=>personCard(kind,r)),'المستخدمون'):`<div class="table-scroll"><table class="users-table"><thead><tr>${HEADS[kind].map(([by,label])=>th(by,label)).join('')}</tr></thead><tbody>${res.rows.map(row).join('')}</tbody></table></div>`}
   <div class="table-caption pager"${resultOf(total,{captain:'كابتن',marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة',deputy:'نائبة'}[u.role]||'حساب')}><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','users-page','prev','secondary'):''}${to<total?button('التالي','users-page','next','secondary'):''}</span></div>`;
 }
 const waits=!res&&!u.error&&!!list,status=u.loading&&!waits?'<span class="count-label" role="status">جارٍ التحديث…</span>':'';
 const action=administrative?button('دعوة مستخدم','users-invite-admin','','primary','plus'):button('حساب جديد','edit','staff','primary','plus');
 const caption=administrative?'من يدخل لوحة الإدارة وما يصل إليه. يمكن دعوة مستخدم جديد وتحديد وصوله.':'كل نوع في قائمة مستقلة تُحمَّل صفحة صفحة من الخادم.';
 const order=onPhone()&&list?sortField(s,list):'';
 if(onPhone())return `<section class="panel"><h2 class="sr-only">المستخدمون</h2>${phoneTools(tabs)}
  ${phoneTools(phoneSearch(administrative?'data-admin-users-search':'data-page-search data-users-search',administrative?u.adminQuery:u.query,searchLabel),order?phoneSheet('users-sort','الترتيب',`${icon('sliders-horizontal')}<span class="sr-only">الترتيب</span>`,order):waits?`<button type="button" class="button secondary icon-button" disabled>${icon('sliders-horizontal')}<span class="sr-only">الترتيب</span></button>`:'',administrative?button('دعوة مستخدم','users-invite-admin','','primary icon-button','plus'):button('حساب جديد','edit','staff','primary icon-button','plus'))}${status}${body}</section>`;
 return `<section class="panel">${listHead('المستخدمون',caption,action)}<div class="toolbar">${tabs}</div><div class="toolbar">${searchBox}${status}</div>${body}</section>`;
}

export {salesTeamPosition};
const line=(label,value)=>`<div class="detail-line"><dt>${E(label)}</dt><dd>${value}</dd></div>`;
function referrals(d,editable){
 if(d.referralError)return '<p class="form-error" role="alert">تعذّر تحميل رموز الإحالة. يمكن إعادة فتح الحساب للمحاولة مجددًا.</p>';
 if(!Array.isArray(d.referrals))return '';
 const list=d.referrals.map(x=>`
  <section class="panel">
   <div class="button-row wrap"><bdi class="ld-code" dir="ltr">${E(x.code)}</bdi>${badge(x.active?'فعّال':'موقوف',x.active?'green':'gray')}</div>
   <p>صاحبة الرمز · ${E(x.holder_name)} (${E(x.holder_label)})${x.label?' · '+E(x.label):''}</p>
   <p class="muted">المديرة ${E(x.manager_name)} · ${x.deputy_name?'النائبة '+E(x.deputy_name):'بلا نائبة'}</p>
   ${x.active?`<div class="button-row wrap">${button('نسخ الرمز','copy-referral',x.code,'secondary','copy')}${editable?button('تعديل الرمز','edit','referral:'+x.assignment_id,'secondary','pencil-simple'):''}</div><small role="status" data-copy-result></small>`:''}
  </section>`).join('');
 return '<h3>رموز إحالة المشرفات</h3>'+(d.referrals.some(x=>x.active)?'':'<p>لا يوجد رمز إحالة فعّال لهذا الحساب.</p>')+list+
  (editable?button('إدارة التعيينات وإنشاء رمز','manage-referrals','','secondary'):'');
}
export function userSheet(d,{notice='',canChangePhone=false,canRotate=false,loading=false,error='',canApproveMembership=false,canReadFinancial=false,canRead,canEdit}={}){
 if(loading)return '<p class="padded" role="status">جارٍ تحميل التفاصيل…</p>';
 if(error)return `<p class="form-error" role="alert">${E(error)}</p>`;
 const role=d.role,sales=role!=='captain';
 const edit=button('تعديل','edit','user-edit:'+role+'~'+d.id,'secondary','pencil-simple');
 // The step the account waits for; what else may be done with it, and what takes its membership away last.
 let facts='',extra='',next='',last='';const actions=[edit];
 if(role==='captain'){
  const a=d.account||{};
  facts=mobile(d,'الكابتن')+line('المستودع',E(d.warehouse?d.warehouse.name+(d.warehouse.main?' · الرئيسي':''):'بلا مستودع'))+line('المحافظة',E(d.warehouse?.province||'—'))
   +line('المستحق للإدارة',signed(a.due))+line('مبيعات مسلّمة',M(a.delivered_total||0))+line('أجور التوصيل',M(a.fees_total||0))+line('دفعات مستلمة',M(a.paid_total||0))+(Number(a.wallet_fees_total)?line('أجور طلبات مدفوعة من الرصيد',M(a.wallet_fees_total)):'')
   +line('طلبات القبض','قريبًا')+line('طلبات مسلّمة',N(a.delivered||0))+line('طلبات مفتوحة',N(d.open_orders||0))
   +line('الدخول',d.linked?'مرتبط':'بانتظار ربط الدخول')+line('الحالة',d.active?'فعّال':'موقوف');
  extra=`<h3>المناطق المحددة (${N(d.areas.length)})</h3>${d.areas.length?`<div class="table-scroll"><table><thead><tr><th>المنطقة</th><th>المحافظة</th><th>أجرة التوصيل</th><th>الحالة</th></tr></thead><tbody>${d.areas.map(x=>`<tr><td>${E(x.name)}</td><td>${E(x.province)}</td><td>${M(x.fee)}</td><td>${x.active?'فعّالة':'موقوفة'}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد مناطق محددة لهذا الكابتن.</p>'}
   <h3>آخر الدفعات</h3>${d.payments.length?`<div class="list">${d.payments.map(p=>`<article class="list-row"><div class="grow"><h3>${M(p.amount)}${p.kind==='wallet_fee'?' · أجرة طلب مدفوع من الرصيد':''}</h3><p>${date(p.created_at)} · ${E(p.kind==='wallet_fee'?'خُصمت من المستحق على الكابتن؛ ليست دفعة نقدية':p.note||'دفعة مستلمة')}</p></div></article>`).join('')}</div>`:'<p>لا توجد دفعات.</p>'}`;
  if(Number(a.due)>0&&(!canEdit||canEdit('finance')))next=button('استلام دفعة','edit','payment:'+d.id,'primary','credit-card');
  actions.push(button('المناطق','edit','captain-areas:'+d.id,'secondary','map-pin'),button('حساب شام كاش','edit','captain-shamcash:'+d.id,'secondary','wallet'),button('إعادة تعيين كلمة المرور','edit','captain-password:'+d.id,'secondary'));
 }else if(role==='marketer'){
  const t=d.team,o=d.orders||{};
  const google=typeof d.google_linked==='boolean'
    ?line('طريقة التسجيل',d.google_signup?'الموبايل مع خيار Google':'الموبايل وكلمة المرور')
     +line('حساب Google',badge(d.google_linked?'مربوط':'غير مربوط',d.google_linked?'green':'gray'))
     +(d.google_linked&&d.google_email?line('بريد Google',`<bdi dir="ltr">${E(d.google_email)}</bdi>`):'')
    :'';
  facts=mobile(d,'المسوّقة')+line('الفريق',t?E(t.name)+' · <bdi>'+E(t.code)+'</bdi>':'بلا فريق')+line('المشرفة',t?person('المشرفة',t.supervisor,t.supervisor_phone)||'—':'—')
   +line('مديرة المبيعات',E(t?.manager||'—'))+line('النائبة',E(t?.deputy||'—'))+line('المحافظة',E(d.province||'—'))+line('العضوية',E(STATES[d.status]||d.status))
   +google
   +line('الرصيد',signed(d.balance))+line('قيد القبض',M(d.held||0))+line('الطلبات',`${N(o.total||0)} · مفتوحة ${N(o.open||0)} · مسلّمة ${N(o.delivered||0)} · مرتجعة ${N(o.returned||0)} · ملغاة ${N(o.cancelled||0)}`)
   +(d.requested_at?line('تاريخ الانضمام',date(d.requested_at)):'');
 }else{
  facts=mobile(d)+line('المحافظة',E(d.province||'—'))+line('الحالة',d.suspended?'موقوف':'فعّال')+line('الرصيد',signed(d.balance))+line('قيد القبض',M(d.held||0));
  extra=canRead&&d.teams.length>4?'<p class="muted">تجد '+counted(d.teams.length,'فريق')+' في تبويب الفرق.</p>':`<h3>الفرق (${N(d.teams.length)})</h3>${d.teams.length?`<div class="table-scroll"><table><thead><tr><th>الفريق</th><th>الرمز</th><th>المشرفة</th><th>المسوّقات</th><th>بانتظار الموافقة</th></tr></thead><tbody>${d.teams.map(t=>`<tr><td>${E(t.name)}${t.active?'':' · موقوف'}${d.salesTitle?'<small>'+E(salesTeamPosition(d.salesTitle,t.id))+'</small>':''}</td><td dir="ltr">${E(t.code)}</td><td>${E(t.supervisor)}</td><td>${N(t.marketers)}</td><td>${N(t.pending)}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد فرق مرتبطة.</p>'}`;
 }
 if(sales){
  const title=d.salesTitle;
  const classification=title?'<section class="panel"><h3>'+(title.general?'مديرة مبيعات فريق':'مديرة مبيعات عامة')+'</h3>'+
   (title.general?'<p>المديرة العامة · '+E(title.parent)+'</p>':'<p>مستقلة وتستطيع ترقية مشرفات فرقها.</p>')+
   (title.fixed?'<p>رمز الإحالة ثابت.</p>':'<p>الإحالة معلّقة حتى يحدّد المالك الرمز.</p>')+
   (d.canFix?button('تثبيت رمز الإحالة','edit','sales-code:'+d.user_id,'primary'):'')+'</section>':'';
  extra=classification+referrals(d,canRotate&&!title)+extra;
  if(d.user_id){
   if(canChangePhone&&/^09[0-9]{8}$/.test(d.phone))actions.push(button('تغيير رقم الموبايل','edit','staff-phone:'+d.user_id,'secondary'));
   if(!canRead||canRead('rewards'))actions.push(button('كشف الحساب','earn-statement',d.user_id,'secondary'));
   if(!canEdit||canEdit('rewards'))actions.push(button('حسم أو مكافأة','edit','earn-adjust:'+d.user_id,'secondary'));
   actions.push(button('استعادة الوصول','staff-recover',d.user_id,'secondary'));
   if(signinInvitable(d))actions.push(button('طريقة الدخول للتطبيق','mk-invite-user',d.user_id,'secondary','share-network'));
   if(d.status==='no_team')next=button('تحديد الفريق','edit','staff-team:'+d.user_id,'primary');
  }
 }
 if(canReadFinancial&&(!canRead||canRead('financial-statements'))){
  const financialKey=profileFinancialIdentity(d).join('~');
  actions.push(button('السجل المالي الكامل','fs-open-user',financialKey,'secondary','list'));
 }
 if(canApproveMembership&&role==='marketer'&&d.user_id&&d.team){
  if(d.status==='pending'&&d.team.active)next=button('تفعيل العضوية','user-approve-membership',d.id,'primary','check-circle');
  if(d.status==='approved')last=button('إلغاء تفعيل العضوية','user-suspend-membership',d.id,'danger','pause');
  if(d.status==='suspended'){
   if(d.team.active)next=button('إعادة تفعيل العضوية','user-reactivate-membership',d.id,'primary','check-circle');
   else extra+='<p class="muted">الفريق موقوف. يلزم تفعيل الفريق أولًا لإعادة تفعيل العضوية.</p>';
  }
 }
 const bar=recordBar({next,others:[...actions,last]});
 const summary=`<dl class="detail-grid">${facts}</dl>${bar.block}${extra}`;
 return `<div class="sheet-body user-details">${notice?`<p class="info-note" role="status">${E(notice)}</p>`:''}<p>${badge(ROLE_ONE[role]||role,'blue')}</p>${canRead?profileShell(d,summary,canRead):summary}</div>${bar.footer}`;
}
