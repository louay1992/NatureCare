import {escapeHTML as E,number as N,MEMBER_STATES,date,counted} from './console-model.js';
import {icon,button,badge,panelHead,noRows,clearButton} from './console-views.js';
import {TEAM_PAGE,blankTeams,teamTerm,capacityBand,capacityTotals} from './console-team-work.js';
export {readTeamDirectory,teamWorkAction,teamWorkInput,TEAM_PAGE,blankTeams} from './console-team-work.js';
export {inviteSheet} from './marketer-app-links.js';

const count=n=>n==null?'—':N(n);
const labels={available:'متاح',near:'قارب الاكتمال',exact:'مكتمل',over:'فوق السعة',inactive:'موقوف'};
const statuses=[['all','كل الحالات'],['active','فعّالة'],['inactive','موقوفة'],['available','متاحة'],['near','قاربت الاكتمال'],['exact','مكتملة بالضبط'],['over','فوق السعة'],['full','بلغت السعة أو تجاوزتها']];
const chip=(action,value,label,selected,n)=>`<button class="team-chip" type="button" data-action="${action}" data-value="${value}" aria-pressed="${value===selected}">${E(label)}${n!=null?`<b>${N(n)}</b>`:''}</button>`;
function leaderFilter(name,label,all,none,rows,value){
 const opts=[['',all],...(none?[['none',none]]:[]),...(rows||[]).map(r=>[r.id,`${r.name} (${N(r.teams)})`])];
 return select(name,label,opts,value);
}
function select(name,label,opts,value){
 return `<label class="filter-control"><span class="sr-only">${E(label)}</span><select data-teams-filter="${name}" aria-label="${E(label)}">${opts.map(([v,l])=>`<option value="${E(v)}" ${v===value?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
}
function capacityCell(t){
 const cap=Number(t.capacity)||100,n=Number(t.marketers)||0,band=capacityBand(t);
 return `<span class="team-capacity is-${band==='exact'?'full':band}"><span class="team-capacity-figure" dir="ltr">${N(n)} / ${N(cap)}</span><span class="team-capacity-bar" aria-hidden="true"><i style="inline-size:${Math.min(100,Math.round(n/cap*100))}%"></i></span><small>${labels[band]}${band==='over'?' بـ '+N(n-cap):''}</small></span>`;
}
function teamRow(t){
 const canInvite=t.active&&Number(t.marketers||0)<(Number(t.capacity)||100);
 return `<tr><td><div class="cell-pair"><button type="button" class="record-link" data-action="team-details" data-value="${E(t.id)}"><b>${E(t.name)}</b></button>
 <small><bdi dir="ltr">#${E(t.team_no)}</bdi> · <bdi dir="ltr">${E(t.code)}</bdi></small></div></td>
 <td>${capacityCell(t)}</td>
 <td><span class="team-label">المشرفة</span><div class="cell-pair"><span>${E(t.supervisor||'—')}</span><details><summary>إدارة الفريق</summary><small>مديرة المبيعات · ${E(t.manager||'—')}</small><small>النائبة · ${E(t.deputy||'—')}</small></details></div></td>
 <td><span class="team-label">طلبات الانضمام</span>${Number(t.pending)?badge(N(t.pending),'amber'):'0'}</td>
 <td><div class="team-actions">${button('التفاصيل','team-details',t.id,'secondary')}${canInvite?button('دعوة مسوّقة','team-invite',t.id,'text'):''}</div></td></tr>`;
}
function pagination(offset,size,total,action){
 return `<div class="table-caption pager"><span role="status">${N(offset+1)}–${N(offset+size)} من ${N(total)}</span><span class="button-row">${offset>0?button('السابق',action,'prev','secondary'):''}${offset+size<total?button('التالي',action,'next','secondary'):''}</span></div>`;
}
const table=(headings,body,type)=>`<div class="table-scroll"><table class="${type}"><thead><tr>${headings.map(h=>`<th scope="col">${E(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
function localPanel(t,rows,title,caption,action,placeholder,headers,render){
 const page=t[t.tab],offset=Math.min(page.offset,Math.max(0,Math.floor((rows.length-1)/TEAM_PAGE))*TEAM_PAGE);
 page.offset=offset;
 const slice=rows.slice(offset,offset+TEAM_PAGE);
 return `<section class="panel">${panelHead(title,caption,action)}
 <div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-team-query aria-label="${E(placeholder)}" placeholder="${E(placeholder)}" value="${E(page.query)}"></label></div>
 ${rows.length?table(headers,slice.map(render).join(''),'team-aux')+pagination(offset,slice.length,rows.length,'team-turn'):noRows({filtered:!!page.query?.trim(),clear:clearButton('list-clear','teams'),title:'لا سجلات بعد',text:'تظهر السجلات هنا عند إنشائها.',icon:'users-three'})}</section>`;
}
function practiceTeams(d,t){
 const dir=d.teamDirectories?.practice;
 if(!dir)return `<p role="status" class="padded">${d.teamDirectoryErrors?.practice?'تعذّر تحميل فرق التدريب.':'جارٍ تحميل فرق التدريب…'}</p>`;
 const people=new Map(dir.accounts.map(a=>[a.id,a.name])),q=teamTerm(t.practice.query);
 const name=(r,role)=>people.get(r[role+'_id'])||(r[role+'_id']?'حساب غير متاح':'—');
 const rows=dir.teams.filter(x=>teamTerm(x.name+' '+x.join_code).includes(q));
 return localPanel(t,rows,'فرق التدريب','بيئة التدريب منفصلة عن التشغيل.','','البحث باسم الفريق أو الكود',['الفريق والكود','المشرفة','مديرة المبيعات','النائبة','الإعدادات'],r=>`<tr class="practice-team"><td><b>${E(r.name)}</b> ${badge(r.active?'فعّال':'موقوف',r.active?'green':'gray')}<small><bdi>${E(r.join_code)}</bdi></small></td>
 ${['supervisor','manager','deputy'].map((role,i)=>`<td><span class="team-label">${['المشرفة','مديرة المبيعات','النائبة'][i]}</span><span>${E(name(r,role))}</span></td>`).join('')}<td>${button('إعداد الفريق','edit','team:'+r.id,'text')}</td></tr>`);
}
function pendingMembers(s,t,pending,staff){
 const q=teamTerm(t.memberships.query),teams=new Map(s.data.teams.map(x=>[x.id,x]));
 const rows=pending.filter(m=>teamTerm([m.name,m.phone,teams.get(m.team_id)?.name,teams.get(m.team_id)?.join_code].join(' ')).includes(q)).sort((a,b)=>Date.parse(a.requested_at)-Date.parse(b.requested_at));
 return localPanel(t,rows,'طلبات الانضمام','الأقدم أولًا. تعتمد المشرفة طلبات فريقها.',staff?button('كل المسوّقات','users-marketers','','secondary','users-three'):'','البحث بالاسم أو الموبايل أو الفريق',['المسوّقة','الفريق','تاريخ الطلب','الحالة'],m=>`<tr><td>${staff?button(m.name||'عرض الحساب','team-members',m.phone||m.name,'text'):'<b>'+E(m.name)+'</b>'}<small><bdi dir="ltr">${E(m.phone)}</bdi></small></td><td><span class="team-label">الفريق</span>${E(teams.get(m.team_id)?.name||'غير محدد')}</td>
 <td><span class="team-label">تاريخ الطلب</span>${m.requested_at?date(m.requested_at):'—'}</td><td>${badge(MEMBER_STATES[m.status],'amber')}</td></tr>`);
}
function liveTeams(s,t,sum){
 const f=t.filters,res=t.result,o=t.options||{},totals=capacityTotals(s.data,sum);
 const metrics=`<div class="team-bands" role="group" aria-label="فلتر الفرق حسب السعة">
 ${[['all','كل الفرق',sum.teams],['available','متاحة',totals.available],['near','قاربت الاكتمال',totals.near],['exact','مكتملة',totals.exact],['over','فوق السعة',totals.over]].map(([k,l,n])=>chip('team-band',k,l,f.status,n)).join('')}</div>`;
 const toolbar=`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-teams-search aria-label="البحث باسم الفريق أو رقمه أو كوده" placeholder="اسم الفريق أو رقمه أو كوده…" value="${E(f.search)}"></label>
 ${leaderFilter('supervisor','المشرفة','كل المشرفات','',o.supervisors,f.supervisor)}${leaderFilter('manager','مديرة المبيعات','كل مديرات المبيعات','بلا مديرة',o.managers,f.manager)}${leaderFilter('deputy','النائبة','كل النائبات','بلا نائبة',o.deputies,f.deputy)}
 ${select('status','الحالة',statuses,f.status)}
 ${Object.values(f).some(v=>v&&v!=='all')?button('مسح الفلاتر','team-reset','','text'):''}</div>`;
 let body;
 if(t.error)body=`<p class="form-error" role="alert">${E(t.error)} ${button('إعادة المحاولة','teams-reload','','text')}</p>`;
 else if(!res||t.loading)body='<p class="padded" role="status">جارٍ تحميل الفرق…</p>';
 else if(!res.rows.length)body=noRows({filtered:Object.values(f).some(v=>v&&v!=='all'),clear:clearButton('team-reset'),title:'لا فرق بعد',text:'يجمع الفريق المشرفة ومسوّقاتها تحت كود واحد.',icon:'users-three'});
 else body=table(['الفريق والكود','المفعّلات / '+N(sum.capacity??100),'المشرفة والإدارة','طلبات الانضمام','الإجراءات'],res.rows.map(teamRow).join(''),'teams-table')+pagination(res.offset,res.rows.length,Number(res.total),'teams-page');
 return {bands:metrics,panel:`<section class="panel">${panelHead('فرق التشغيل',teamsSummary(sum)+' · سعة الفريق '+count(sum.capacity??100))}${toolbar}${body}</section>`};
}
const teamsSummary=sum=>counted(sum.active,'فريق','فعّال')+' · '+counted(sum.approved,'عضوية','معتمد');
// The line under the title of the page, once the numbers are here.
export const teamsLine=s=>s.teams?.result?.summary?.active!=null?teamsSummary(s.teams.result.summary):'';

export function teamsPage(s){
 const t=s.teams||blankTeams(),sum=t.result?.summary||{},pending=s.data.memberships.filter(m=>m.status==='pending');
 if(s.filters?.focus==='requests')t.tab='requests';
 if(s.filters?.pending){t.tab='memberships';s.filters={...s.filters,pending:false};}
 const tabs=[['live','فرق التشغيل',sum.teams],['memberships','طلبات الانضمام',pending.length],['requests','فرق قيد المراجعة',sum.team_requests],['practice','فرق التدريب',s.data.teamDirectories?.practice?.teams?.length]];
 const errors=Object.values(s.data.teamDirectoryErrors||{}).filter(Boolean).map(m=>`<p class="form-error" role="alert">${E(m)}</p>`).join('');
 const staff=!s.routes||s.routes.some(([id])=>id==='staff');
 const body=t.tab==='requests'?'<div class="tr-slot" data-team-requests-slot></div>':t.tab==='memberships'?pendingMembers(s,t,pending,staff):t.tab==='practice'?practiceTeams(s.data,t):'',live=body?null:liveTeams(s,t,sum);
 return `<div class="team-work">${errors}<div class="team-head"><div class="team-tabs" role="group" aria-label="قوائم الفرق">${tabs.map(([id,label,n])=>chip('team-tab',id,label,t.tab,n)).join('')}</div>${live?live.bands:''}</div>${live?live.panel:body}</div>`;
}

const line=(label,value)=>`<div class="detail-line"><dt>${E(label)}</dt><dd>${value}</dd></div>`;
const leader=(p,role,staff)=>p?`${p.id&&staff?button(p.name,'directory-profile',role+'~'+p.id,'text'):E(p.name)}${p.phone?' · <bdi>'+E(p.phone)+'</bdi>':''}`:'—';
export function teamSheet(d,{loading=false,error='',capacity,staff=true}={}){
 if(loading)return '<p class="padded" role="status">جارٍ تحميل تفاصيل الفريق…</p>';
 if(error)return `<p class="form-error" role="alert">${E(error)}</p>`;
 const m=d.members||{},o=d.orders||{},cap=Number(capacity??d.capacity)||100;
 const atCapacity=d.active&&Number(m.approved)>=cap;
 return `<div class="sheet-body user-details"><p>${d.active?badge('فعّال','green'):badge('موقوف','gray')}</p><dl class="detail-grid">
  ${line('رقم الفريق','#'+E(d.team_no))}${line('كود الانضمام','<bdi>'+E(d.code)+'</bdi>')}${line('المشرفة',leader(d.supervisor,'supervisor',staff))}${line('مديرة المبيعات',leader(d.manager,'manager',staff))}${line('النائبة',leader(d.deputy,'deputy',staff))}
  ${line('نسبة المشرفة الافتراضية',E(d.margin)+'%')}${line('نسب منتجات خاصة',N(d.product_margins||0))}
  ${line('المسوّقات',`معتمدة ${N(m.approved||0)} · بانتظار ${N(m.pending||0)} · موقوفة ${N(m.suspended||0)} · مرفوضة ${N(m.rejected||0)}`)}
  ${line('الطلبات',`مفتوحة ${N(o.open||0)} · مسلّمة ${N(o.delivered||0)} · مرتجعة ${N(o.returned||0)}`)}</dl>
  ${atCapacity?`<p class="muted">الانضمام مغلق · ${counted(m.approved,'مسوّقة','مفعّل')} من سعة ${N(cap)}. تبقى العضويات القائمة محفوظة.</p>`:''}
  <div class="button-row wrap">${d.active&&!atCapacity?button('دعوة مسوّقة','team-invite',d.id,'primary','share-network'):''}${button('تعديل الفريق','edit','team:'+d.id,'secondary','pencil-simple')}${staff?button('مسوّقات الفريق','team-members',d.code,'secondary','users-three'):''}</div></div>`;
}
