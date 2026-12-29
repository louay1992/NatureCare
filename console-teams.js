import {recordBar} from './console-record-bar.js';
import {escapeHTML as E,number as N,MEMBER_STATES,date,counted,matches,waiting} from './console-model.js';
import {icon,button,badge,panelHead,noRows,clearButton,decideRow} from './console-views.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCard,phoneCards,quietHead} from './console-phone-lists.js';
import {contact,contactLine} from './console-contact.js';
import {TEAM_PAGE,blankTeams,capacityBand,capacityTotals} from './console-team-work.js';
import {heads,sortField} from './console-sort.js';
import {tick,tickAll,tickCell,tickLine,tickMode} from './console-list-work.js';
import {teamItem} from './console-list-steps.js';
import {resultOf} from './console-results.js';
export {readTeamDirectory,teamWorkAction,teamWorkInput,TEAM_PAGE,blankTeams} from './console-team-work.js';
export {inviteSheet} from './marketer-app-links.js';

const count=n=>n==null?'—':N(n);
const labels={available:'متاح',near:'قارب الاكتمال',exact:'مكتمل',over:'فوق السعة',inactive:'موقوف'};
const statuses=[['all','كل الحالات'],['active','فعّالة'],['inactive','موقوفة'],['available','متاحة'],['near','قاربت الاكتمال'],['exact','مكتملة بالضبط'],['over','فوق السعة'],['full','بلغت السعة أو تجاوزتها']];
const chip=(action,value,label,selected,n)=>`<button class="team-chip" type="button" data-action="${action}" data-value="${value}" aria-pressed="${value===selected}">${E(label)}${n!=null?`<b>${n==='…'?n:N(n)}</b>`:''}</button>`;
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
function teamRow(t,picks){
 const canInvite=t.active&&Number(t.marketers||0)<(Number(t.capacity)||100);
 return `<tr data-team-row="${E(t.id)}"${picks?.has(t.id)?' data-picked':''}><td${tickCell(picks)}>${tick(picks,t.id,teamItem(t).title)}<div class="cell-pair"><button type="button" class="record-link" data-action="team-details" data-value="${E(t.id)}"><b>${E(t.name)}</b></button>
 <small><bdi dir="ltr">#${E(t.team_no)}</bdi> · <bdi dir="ltr">${E(t.code)}</bdi></small></div></td>
 <td>${capacityCell(t)}</td>
 <td><span class="team-label">المشرفة</span><div class="cell-pair"><span>${E(t.supervisor||'—')}</span><details><summary>إدارة الفريق</summary><small>مديرة المبيعات · ${E(t.manager||'—')}</small><small>النائبة · ${E(t.deputy||'—')}</small></details></div></td>
 <td><span class="team-label">طلبات الانضمام</span>${Number(t.pending)?badge(N(t.pending),'amber'):'0'}</td>
 <td><div class="team-actions">${button('التفاصيل','team-details',t.id,'secondary')}${canInvite?button('دعوة مسوّقة','team-invite',t.id,'text'):''}</div></td></tr>`;
}
// On a phone: the team, how full it is, who leads it, and the requests that wait; the whole card opens its details.
function teamCard(t,picks){
 const cap=Number(t.capacity)||100,n=Number(t.marketers)||0,band=capacityBand(t);
 return tickLine(picks,t.id,teamItem(t).title,phoneCard({action:'team-details',value:t.id,attrs:`data-team-row="${E(t.id)}"`,title:t.name,tag:badge(labels[band]+(band==='over'?' بـ '+N(n-cap):''),{available:'green',near:'amber',exact:'blue',over:'red'}[band]||'gray'),
  lines:[{html:`<bdi dir="ltr">#${E(t.team_no)}</bdi> · <bdi dir="ltr">${E(t.code)}</bdi> · المفعّلات <bdi dir="ltr" class="team-seats">${N(n)} / ${N(cap)}</bdi>`},{short:'المشرفة '+(t.supervisor||'—')+(t.manager?' · المديرة '+t.manager:'')}],
  flags:Number(t.pending)?badge(counted(t.pending,'طلب')+' انضمام','amber'):''}));
}
function pagination(offset,size,total,action,noun){
 return `<div class="table-caption pager"${resultOf(total,noun)}><span>${N(offset+1)}–${N(offset+size)} من ${N(total)}</span><span class="button-row">${offset>0?button('السابق',action,'prev','secondary'):''}${offset+size<total?button('التالي',action,'next','secondary'):''}</span></div>`;
}
// headings: [the column it sorts by, or nothing, its words, and what heads() takes beside them] (console-sort.js).
const table=(th,headings,body,type)=>`<div class="table-scroll"><table class="${type}"><thead><tr>${headings.map(([by,label,more])=>th(by,label,more)).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
function localPanel(s,list,columns,t,found,title,caption,action,placeholder,headers,render,card){
 const rows=s.sorts?.arrange(list,found,columns)||found;
 const page=t[t.tab],offset=Math.min(page.offset,Math.max(0,Math.floor((rows.length-1)/TEAM_PAGE))*TEAM_PAGE);
 page.offset=offset;
 const slice=rows.slice(offset,offset+TEAM_PAGE);
 const phone=onPhone();
 return `<section class="panel">${phone?`<h2 class="sr-only">${E(title)}</h2>${phoneTools(phoneSearch('data-team-query',page.query,placeholder),action)}`:`${panelHead(title,caption,action)}
 <div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-team-query aria-label="${E(placeholder)}" placeholder="${E(placeholder)}" value="${E(page.query)}"></label></div>`}
 ${rows.length?(phone?phoneCards(slice.map(card),title):table(heads(s,list),headers,slice.map(render).join(''),'team-aux'))+pagination(offset,slice.length,rows.length,'team-turn','نتيجة'):noRows({filtered:!!page.query?.trim(),clear:clearButton('list-clear','teams'),title:'لا سجلات بعد',text:'تظهر السجلات هنا عند إنشائها.',icon:'users-three'})}</section>`;
}
function practiceTeams(s,d,t){
 const dir=d.teamDirectories?.practice;
 if(!dir)return d.teamDirectoryErrors?.practice?'<p role="status" class="padded">تعذّر تحميل فرق التدريب.</p>':waiting('جارٍ تحميل فرق التدريب',{row:50,card:92});
 const people=new Map(dir.accounts.map(a=>[a.id,a.name]));
 const name=(r,role)=>people.get(r[role+'_id'])||(r[role+'_id']?'حساب غير متاح':'—');
 const rows=dir.teams.filter(x=>matches(t.practice.query,x.name,x.join_code));
 const lead=role=>r=>people.get(r[role+'_id'])||'';
 return localPanel(s,'practice',{name:r=>r.name,supervisor:lead('supervisor'),manager:lead('manager'),deputy:lead('deputy')},t,rows,'فرق التدريب','بيئة التدريب منفصلة عن التشغيل.','','البحث باسم الفريق أو الكود',[['name','الفريق والكود'],['supervisor','المشرفة'],['manager','مديرة المبيعات'],['deputy','النائبة'],['','الإعدادات']],r=>`<tr class="practice-team"><td><b>${E(r.name)}</b> ${badge(r.active?'فعّال':'موقوف',r.active?'green':'gray')}<small><bdi>${E(r.join_code)}</bdi></small></td>
 ${['supervisor','manager','deputy'].map((role,i)=>`<td><span class="team-label">${['المشرفة','مديرة المبيعات','النائبة'][i]}</span><span>${E(name(r,role))}</span></td>`).join('')}<td>${button('إعداد الفريق','edit','team:'+r.id,'text')}</td></tr>`,
  r=>phoneCard({cls:'practice-team',action:'edit',value:'team:'+r.id,label:'إعداد '+r.name,foot:true,title:r.name,tag:badge(r.active?'فعّال':'موقوف',r.active?'green':'gray'),lines:[{html:`<bdi>${E(r.join_code)}</bdi> · المشرفة ${E(name(r,'supervisor'))}`},{short:`مديرة المبيعات ${name(r,'manager')} · النائبة ${name(r,'deputy')}`}]}));
}
function pendingMembers(s,t,pending,staff){
 const teams=new Map(s.data.teams.map(x=>[x.id,x]));
 const rows=pending.filter(m=>matches(t.memberships.query,m.name,m.phone,teams.get(m.team_id)?.name,teams.get(m.team_id)?.join_code)).sort((a,b)=>Date.parse(a.requested_at)-Date.parse(b.requested_at));
 return localPanel(s,'joins',{name:m=>m.name,team:m=>teams.get(m.team_id)?.name,requested:m=>Date.parse(m.requested_at)},t,rows,'طلبات الانضمام','الأقدم أولًا. تعتمد المشرفة طلبات فريقها.',staff?button('كل المسوّقات','users-marketers','','secondary','users-three'):'','البحث بالاسم أو الموبايل أو الفريق',[['name','المسوّقة'],['team','الفريق'],['requested','تاريخ الطلب'],['','الحالة']],m=>`<tr><td>${staff?button(m.name||'عرض الحساب','team-members',m.phone||m.name,'text'):'<b>'+E(m.name)+'</b>'}<small>${contact(m.phone,'المسوّقة '+(m.name||''))}</small></td><td><span class="team-label">الفريق</span>${E(teams.get(m.team_id)?.name||'غير محدد')}</td>
 <td><span class="team-label">تاريخ الطلب</span>${m.requested_at?date(m.requested_at):'—'}</td><td>${badge(MEMBER_STATES[m.status],'amber')}</td></tr>`,
  m=>phoneCard({action:staff?'team-members':'',value:m.phone||m.name,title:m.name||'عرض الحساب',tag:badge(MEMBER_STATES[m.status],'amber'),foot:true,lines:[{html:[contact(m.phone,'المسوّقة '+(m.name||'')),E(teams.get(m.team_id)?.name||'غير محدد')].filter(Boolean).join(' · ')}],side:'تاريخ الطلب '+(m.requested_at?date(m.requested_at):'—')}));
}
function liveTeams(s,t,sum){
 const picks=s.picks?.('teams')||null,f=t.filters,res=t.result,o=t.options||{},totals=capacityTotals(s.data,sum);
 const known=n=>res||t.error?n:'…';
 const metrics=`<div class="team-bands" role="group" aria-label="فلتر الفرق حسب السعة">
 ${[['all','كل الفرق',sum.teams],['available','متاحة',totals.available],['near','قاربت الاكتمال',totals.near],['exact','مكتملة',totals.exact],['over','فوق السعة',totals.over]].map(([k,l,n])=>chip('team-band',k,l,f.status,known(n))).join('')}</div>`;
 const choices=`${leaderFilter('supervisor','المشرفة','كل المشرفات','',o.supervisors,f.supervisor)}${leaderFilter('manager','مديرة المبيعات','كل مديرات المبيعات','بلا مديرة',o.managers,f.manager)}${leaderFilter('deputy','النائبة','كل النائبات','بلا نائبة',o.deputies,f.deputy)}
 ${select('status','الحالة',statuses,f.status)}${onPhone()?sortField(s,'teams'):''}`;
 const phone=onPhone(),active=['supervisor','manager','deputy'].filter(k=>f[k]).length+(f.status&&f.status!=='all'?1:0);
 const toolbar=phone?phoneTools(phoneSearch('data-teams-search',f.search,'البحث باسم الفريق أو رقمه أو كوده'),phoneFilters('team-filters',choices,{active,clear:clearFilters('team-reset'),count:res?counted(res.total,'فريق'):''}),(res?res.rows.length:!t.error)?tickMode(picks):''):`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-teams-search aria-label="البحث باسم الفريق أو رقمه أو كوده" placeholder="اسم الفريق أو رقمه أو كوده…" value="${E(f.search)}"></label>
 ${choices}</div>`;
 let body;
 if(t.error)body=`<p class="form-error" role="alert">${E(t.error)} ${button('إعادة المحاولة','teams-reload','','text')}</p>`;
 else if(!res||t.loading&&!t.stay)body=waiting('جارٍ تحميل الفرق',{row:50,head:42,card:92});
 else if(!res.rows.length)body=noRows({filtered:Object.values(f).some(v=>v&&v!=='all'),clear:clearButton('team-reset'),title:'لا فرق بعد',text:'يجمع الفريق المشرفة ومسوّقاتها تحت كود واحد.',icon:'users-three'});
 else body=`<div class="paged${t.loading?' is-loading':''}"${t.loading?' aria-busy="true"':''}>${phone?phoneCards(res.rows.map(x=>teamCard(x,picks)),'فرق التشغيل',picks):table(heads(s,'teams'),[['name','الفريق والكود',{attrs:tickCell(picks),before:tickAll(picks)}],['marketers','المفعّلات / '+N(sum.capacity??100)],['supervisor','المشرفة والإدارة'],['pending','طلبات الانضمام'],['','الإجراءات']],res.rows.map(x=>teamRow(x,picks)).join(''),'teams-table')}</div>`+pagination(res.offset,res.rows.length,Number(res.total),'teams-page','فريق');
 return {bands:phone?'':metrics,panel:`<section class="panel">${quietHead('فرق التشغيل',teamsSummary(sum)+' · سعة الفريق '+count(sum.capacity??100))}${toolbar}${body}</section>`};
}
const teamsSummary=sum=>counted(sum.active,'فريق','فعّال')+' · '+counted(sum.approved,'عضوية','معتمد');
// The line under the title of the page, once the numbers are here.
export const teamsLine=s=>s.teams?.result?.summary?.active!=null?teamsSummary(s.teams.result.summary):'';

export function teamsPage(s){
 const t=s.teams||blankTeams(),sum=t.result?.summary||{},pending=s.data.memberships.filter(m=>m.status==='pending');
 if(s.filters?.focus==='requests')t.tab='requests';
 if(s.filters?.pending){t.tab='memberships';s.filters={...s.filters,pending:false};}
 // Not known yet is «…», not nothing: the tabs keep their places when the numbers come.
 const known=n=>n??(t.result||t.error?null:'…');
 const tabs=[['live','فرق التشغيل',known(sum.teams)],['memberships','طلبات الانضمام',pending.length],['requests','فرق قيد المراجعة',known(sum.team_requests)],['practice','فرق التدريب',s.data.teamDirectories?.practice?.teams?.length]];
 const errors=Object.values(s.data.teamDirectoryErrors||{}).filter(Boolean).map(m=>`<p class="form-error" role="alert">${E(m)}</p>`).join('');
 const staff=!s.routes||s.routes.some(([id])=>id==='staff');
 const body=t.tab==='requests'?'<div class="tr-slot" data-team-requests-slot></div>':t.tab==='memberships'?(pending.length&&!s.scoped&&!s.adsOnly?decideRow('membership'):'')+pendingMembers(s,t,pending,staff):t.tab==='practice'?practiceTeams(s,s.data,t):'',live=body?null:liveTeams(s,t,sum);
 return `<div class="team-work">${errors}<div class="team-head"><div class="team-tabs" role="group" aria-label="قوائم الفرق">${tabs.map(([id,label,n])=>chip('team-tab',id,label,t.tab,n)).join('')}</div>${live?live.bands:''}</div>${live?live.panel:body}</div>`;
}

const line=(label,value)=>`<div class="detail-line"><dt>${E(label)}</dt><dd>${value}</dd></div>`;
const CALLED={supervisor:'المشرفة',manager:'مديرة المبيعات',deputy:'النائبة'};
const leader=(p,role,staff)=>p?`${p.id&&staff?button(p.name,'directory-profile',role+'~'+p.id,'text'):E(p.name)} ${contactLine(p.phone,CALLED[role]+' '+p.name)}`:'—';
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
  </div>${recordBar({next:d.active&&!atCapacity?button('دعوة مسوّقة','team-invite',d.id,'primary','share-network'):'',
   others:[button('تعديل الفريق','edit','team:'+d.id,'secondary','pencil-simple'),staff?button('مسوّقات الفريق','team-members',d.code,'secondary','users-three'):'']}).footer}`;
}
