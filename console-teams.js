// Sales teams: one compact list computed on the server, a page at a time, with search and filters by supervisor,
// sales manager and deputy, sized for thousands of teams. Editing reuses the team form (save_sales_team).
import {escapeHTML as E,number as N,MEMBER_STATES,date,lookup} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';
// The invitation sheet itself lives in marketer-app-links.js; the team row and sheet open it (console-app.js).
export {inviteSheet} from './marketer-app-links.js';

export const TEAM_PAGE=50;
export const blankTeams=()=>({filters:{search:'',supervisor:'',manager:'',deputy:'',status:'all'},offset:0,result:null,options:null,loading:false,error:''});
const person=v=>v?E(v):'<span class="muted">—</span>';
const metric=(label,value,detail,i)=>`<article class="metric"><div class="metric-top"><span>${E(label)}</span><span class="metric-icon">${icon(i)}</span></div><strong>${E(value)}</strong><small>${E(detail)}</small></article>`;

function leaderFilter(name,label,all,none,rows,value){
 const opts=[['',all],...(none?[['none',none]]:[]),...(rows||[]).map(r=>[r.id,`${r.name} (${N(r.teams)})`])];
 return `<label class="filter-control"><span class="sr-only">${E(label)}</span><select data-teams-filter="${name}" aria-label="${E(label)}">${opts.map(([v,l])=>`<option value="${E(v)}" ${v===value?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
}
// Active marketers against the capacity (20261214022000): approved memberships only; amber from the warning threshold,
// red when full. The server refuses any approval or transfer into a full team, whatever path it takes.
function capacityCell(t){
 const cap=Number(t.capacity)||100,n=Number(t.marketers)||0,tone=t.full?'is-full':t.near?'is-near':'';
 return `<span class="team-capacity ${tone}"><span class="team-capacity-figure" dir="ltr">${N(n)} / ${N(cap)}</span><span class="team-capacity-bar" aria-hidden="true"><i style="inline-size:${Math.min(100,Math.round(n/cap*100))}%"></i></span>${t.full?'<small>مكتمل</small>':t.near?'<small>قارب الاكتمال</small>':''}</span>`;
}
function teamRow(t){
 return `<tr><td class="order-number">#${E(t.team_no)}</td><td><button type="button" class="record-link" data-action="team-details" data-value="${E(t.id)}"><b>${E(t.name)}</b></button></td><td dir="ltr">${E(t.code)}</td>
  <td>${person(t.supervisor)}</td><td>${person(t.manager)}</td><td>${person(t.deputy)}</td><td>${capacityCell(t)}</td><td>${Number(t.pending)?badge(N(t.pending),'amber'):'0'}</td>
  <td>${t.active?badge('فعال','green'):badge('موقوف','gray')}</td><td class="row-actions">${button('التفاصيل','team-details',t.id,'text')}${t.active?button('دعوة مسوّقة','team-invite',t.id,'text'):''}${button('تعديل','edit','team:'+t.id,'text')}</td></tr>`;
}
function practiceTeams(d){
 const dir=d.teamDirectories?.practice;if(!dir?.teams?.length)return '';
 const name=(t,role)=>dir.accounts.find(a=>a.id===t[role+'_id'])?.name||(t[role+'_id']?'حساب غير متاح':'');
 return `<section class="panel">${panelHead('فرق التدريب','بيئة التدريب منفصلة عن التشغيل.')}<div class="table-scroll"><table class="teams-table"><thead><tr><th>الفريق</th><th>الكود</th><th>المشرفة</th><th>مديرة المبيعات</th><th>النائبة</th><th>الحالة</th><th></th></tr></thead><tbody>${dir.teams.map(t=>`<tr class="practice-team"><td><b>${E(t.name)}</b> ${badge('تدريب','amber')}</td><td dir="ltr">${E(t.join_code)}</td><td>${person(name(t,'supervisor'))}</td><td>${person(name(t,'manager'))}</td><td>${person(name(t,'deputy'))}</td><td>${t.active?badge('فعال','green'):badge('موقوف','gray')}</td><td class="row-actions">${button('إعداد الفريق','edit','team:'+t.id,'text')}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function pendingMembers(d,query){
 const all=d.memberships.filter(m=>m.status==='pending'),q=(query||'').trim().toLowerCase();
 const rows=all.filter(m=>!q||(m.name+' '+m.phone+' '+lookup(d.teams,m.team_id)).toLowerCase().includes(q)).slice(0,100);
 return `<section class="panel">${panelHead('طلبات الانضمام','تعتمد المشرفة طلبات فريقها. يمكن للإدارة الكاملة تفعيل العضوية من تفاصيل المسوّقة في صفحة المستخدمين.',button('كل المسوّقات','users-marketers','','secondary','users-three'))}
  ${rows.length?`<div class="table-scroll"><table><thead><tr><th>المسوّقة</th><th>الموبايل</th><th>الفريق</th><th>تاريخ الطلب</th><th>الحالة</th></tr></thead><tbody>${rows.map(m=>`<tr><td><b>${E(m.name)}</b></td><td><bdi>${E(m.phone)}</bdi></td><td>${E(lookup(d.teams,m.team_id))}</td><td>${m.requested_at?date(m.requested_at):'—'}</td><td>${badge(MEMBER_STATES[m.status],'amber')}</td></tr>`).join('')}</tbody></table></div>${all.length>rows.length?`<p class="table-caption">يظهر أول ${N(rows.length)} من ${N(all.length)} طلب.</p>`:''}`:empty('لا توجد طلبات انضمام معلّقة','تظهر طلبات المسوّقات هنا حتى توافق المشرفة.','','','users-three')}</section>`;
}

export function teamsPage(s){
 const t=s.teams||blankTeams(),f=t.filters,res=t.result,o=t.options||{},sum=res?.summary||{};
 const metrics=`<section class="metrics four">${metric('فرق فعالة',N(sum.active??0),'من '+N(sum.teams??0)+' فريق','users-three')}${metric('عضويات معتمدة',N(sum.approved??0),'اعتمدتها المشرفة أو الإدارة','check-circle')}${metric('طلبات انضمام',N(sum.pending??0),'بانتظار الموافقة','clock-counter-clockwise')}${metric('فرق مكتملة',N(sum.full??0),`بلغت ${N(sum.capacity??100)} مفعّلة · ${N(sum.near??0)} قاربت`,'warning-circle')}</section>`;
 const toolbar=`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-teams-search aria-label="ابحث باسم الفريق أو رقمه أو كوده" placeholder="ابحث باسم الفريق أو رقمه أو كوده…" value="${E(f.search)}"></label>
  <div class="toolbar-end filters">${leaderFilter('supervisor','المشرفة','كل المشرفات','',o.supervisors,f.supervisor)}${leaderFilter('manager','مديرة المبيعات','كل مديرات المبيعات','بلا مديرة',o.managers,f.manager)}${leaderFilter('deputy','النائبة','كل النائبات','بلا نائبة',o.deputies,f.deputy)}
  <label class="filter-control"><span class="sr-only">الحالة</span><select data-teams-filter="status" aria-label="الحالة">${[['all','كل الحالات'],['active','فعالة'],['inactive','موقوفة'],['full','مكتملة'],['near','قاربت الاكتمال']].map(([v,l])=>`<option value="${v}" ${v===f.status?'selected':''}>${l}</option>`).join('')}</select>${icon('caret-down')}</label>
  ${t.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}</div></div>`;
 let body;
 if(t.error&&!res)body=`<p class="form-error" role="alert">${E(t.error)} ${button('إعادة المحاولة','teams-reload','','text')}</p>`;
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل الفرق…</p>';
 else if(!res.rows.length)body=empty('لا توجد فرق مطابقة',Object.values(f).some(v=>v&&v!=='all')?'غيّر البحث أو الفلاتر.':'أنشئ فريقاً واختر مشرفته.',Object.values(f).some(v=>v&&v!=='all')?'':'edit','إضافة فريق','users-three');
 else{
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total);
  body=`<div class="table-scroll"><table class="teams-table"><thead><tr><th>الرقم</th><th>الفريق</th><th>الكود</th><th>المشرفة</th><th>مديرة المبيعات</th><th>النائبة</th><th>المفعّلات / ${N(sum.capacity??100)}</th><th>طلبات الانضمام</th><th>الحالة</th><th></th></tr></thead><tbody>${res.rows.map(teamRow).join('')}</tbody></table></div>
   <div class="table-caption pager"><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','teams-page','prev','secondary'):''}${to<total?button('التالي','teams-page','next','secondary'):''}</span></div>`;
 }
 const errors=Object.values(s.data.teamDirectoryErrors||{}).filter(Boolean).map(m=>`<p class="form-error" role="alert">${E(m)}</p>`).join('');
 return `${metrics}${errors}<section class="panel">${panelHead('فرق التشغيل','قائمة تُحمَّل صفحة صفحة من الخادم، مع فلاتر المشرفة ومديرة المبيعات والنائبة.',button('إضافة فريق','edit','team','primary','plus'))}${toolbar}${body}</section><div class="tr-slot" data-team-requests-slot></div>${practiceTeams(s.data)}${pendingMembers(s.data,f.search)}`;
}

const line=(label,value)=>`<div class="detail-line"><dt>${E(label)}</dt><dd>${value}</dd></div>`;
const leader=p=>p?`${E(p.name)}${p.phone?' · <bdi>'+E(p.phone)+'</bdi>':''}`:'—';
export function teamSheet(d,{loading=false,error=''}={}){
 if(loading)return '<p class="padded" role="status">جارٍ تحميل تفاصيل الفريق…</p>';
 if(error)return `<p class="form-error" role="alert">${E(error)}</p>`;
 const m=d.members||{},o=d.orders||{};
 return `<div class="sheet-body user-details"><p>${d.active?badge('فعال','green'):badge('موقوف','gray')}</p><dl class="detail-grid">
  ${line('رقم الفريق','#'+E(d.team_no))}${line('كود الانضمام','<bdi>'+E(d.code)+'</bdi>')}${line('المشرفة',leader(d.supervisor))}${line('مديرة المبيعات',leader(d.manager))}${line('النائبة',leader(d.deputy))}
  ${line('نسبة المشرفة الافتراضية',E(d.margin)+'%')}${line('نسب منتجات خاصة',N(d.product_margins||0))}
  ${line('المسوّقات',`معتمدة ${N(m.approved||0)} · بانتظار ${N(m.pending||0)} · موقوفة ${N(m.suspended||0)} · مرفوضة ${N(m.rejected||0)}`)}
  ${line('الطلبات',`مفتوحة ${N(o.open||0)} · مسلّمة ${N(o.delivered||0)} · مرتجعة ${N(o.returned||0)}`)}</dl>
  <div class="button-row wrap">${d.active?button('دعوة مسوّقة','team-invite',d.id,'primary','share-network'):''}${button('تعديل الفريق','edit','team:'+d.id,'secondary','pencil-simple')}${button('مسوّقات الفريق','team-members',d.code,'secondary','users-three')}</div></div>`;
}
