// The directory's row id and the financial account id are different for marketers.
// Never join them by display name or phone, including during cross-section searches.
import {escapeHTML as E, number as N, money, date, orderState, MEMBER_STATES} from './console-model.js';
import {button, icon} from './console-views.js';
export function salesTeamPosition(profile,id){
 if(!profile)return '';
 const labels=[];
 if(profile.supervised?.includes(id))labels.push('مشرفة الفريق');
 if(profile.direct?.includes(id))labels.push('إدارة مبيعات مباشرة');
 if(profile.indirect?.includes(id))labels.push('مديرة عامة لمديرة الفريق');
 return labels.join(' · ');
}

const pageSize = 8;
const orderKeys = {captain:'captain', marketer:'member', manager:'manager', deputy:'deputy', supervisor:'supervisor'};
export function profileOrderFilter(person) {
 const key = orderKeys[person.role];
 if (!Object.hasOwn(orderKeys,person.role) || !person.id || (person.role==='marketer' && person.status==='no_team')) return null;
 return {[key]:person.id};
}

export function profileFinancialIdentity(d) {
 if (d.role==='captain') return ['captain',d.id];
 return d.user_id ? ['user',d.user_id] : ['membership',d.id];
}

const labelFor = (d,read) => [
 ['summary','البيانات'],
 ['membership',d.role==='captain'?'التغطية':d.role==='marketer'?'العضوية':'الفرق'],
 ...(read('orders') && profileOrderFilter(d) ? [['orders','الطلبات']] : []),
 ...(read('financial-statements') ? [['finance','المالية']] : []),
 ...(read('rewards') && d.role!=='captain' && d.user_id ? [['earnings','الأرباح والسحب']] : []),
 ...(read('activity') ? [['activity','النشاط']] : []),
];

export function profileShell(d,summary,read) {
 const tabs = labelFor(d,read);
 return `<div class="wp-profile" data-profile-id="${E(d.id)}" data-profile-role="${E(d.role)}">
  <div role="tablist" aria-label="ملف المستخدم" class="wp-profile-tabs">${tabs.map(([key,label],i)=>
   `<button id="wp-tab-${key}" role="tab" type="button" aria-selected="${i===0}" aria-controls="wp-panel-${key}" data-profile-tab="${key}" tabindex="${i===0?0:-1}">${label}</button>`
  ).join('')}</div>
  ${tabs.map(([key],i)=>`<div role="tabpanel" class="wp-profile-panel" id="wp-panel-${key}" aria-labelledby="wp-tab-${key}" tabindex="0"${i?' hidden':''}>${i?'':summary}</div>`).join('')}
 </div>`;
}

const note = message => `<p class="wp-profile-note">${E(message)}</p>`;
const amount = (n,currency) => n==null ? '—' : `<bdi dir="ltr">${E(money(n,currency))}</bdi>`;
const item = (name,subtitle,end='') => `<div class="wp-profile-item"><div><strong>${E(name)}</strong><small>${E(subtitle)}</small></div>${end}</div>`;
const target = (kind,id,label) => `<button type="button" class="button secondary" data-profile-${kind}="${E(id)}">${E(label)}</button>`;
const heading = (label,count) => `<h3>${E(label)} · ${N(count)}</h3>`;

function membership(d,read) {
 if (d.role==='captain') {
  const areas = d.areas||[];
  return heading(d.warehouse?.name||'مناطق التغطية',areas.length) +
   (areas.map(a=>item(a.name,[a.province,a.active?'فعالة':'موقوفة'].filter(Boolean).join(' · '),amount(a.fee))).join('') || note('لم تُحدّد مناطق لهذا الكابتن.'));
 }
 const link = t => read('teams') && t.id ? target('team',t.id,'فتح الفريق') : '';
 if (d.role==='marketer') {
  const t = d.team;
  if (!t) return note('المسوّقة غير مرتبطة بفريق.');
  return item(t.name,t.code,link(t)) + item('حالة العضوية',MEMBER_STATES[d.status]||'غير محددة') +
   item('المشرفة',t.supervisor||'غير محددة') + item('مديرة المبيعات',t.manager||'بلا مديرة') +
   (t.deputy?item('النائبة',t.deputy):'') + (d.requested_at?item('طلب الانضمام',date(d.requested_at)):'') +
   (d.decided_at?item('آخر قرار',date(d.decided_at)):'');
 }
 const teams = d.teams||[];
 return heading('الفرق المرتبطة',teams.length) +
  (teams.map(t=>item(t.name,[t.code,t.active?'فعال':'موقوف',t.supervisor,salesTeamPosition(d.salesTitle,t.id),N(t.marketers)+' مفعّلة',N(t.pending)+' بانتظار الموافقة'].filter(Boolean).join(' · '),link(t))).join('') ||
   note('لا توجد فرق مرتبطة بهذا الحساب.'));
}

async function orders(d,backend,offset) {
 const filters = profileOrderFilter(d);
 if (!filters) return '';
 const page = await backend.orders(filters,offset,pageSize);
 if (!Array.isArray(page?.rows) || !Number.isFinite(Number(page.total))) throw Error();
 const first = offset+1, last = offset+page.rows.length;
 return heading(d.role==='marketer'?'طلبات العضوية':d.role==='captain'?'طلبات الكابتن':'طلبات الفرق حسب الدور',page.total) +
  (page.rows.map(o=>item('طلب #'+o.order_no,[orderState(o)[0],date(o.created_at)].join(' · '),
    `<div class="wp-profile-cost">${amount(o.total)}${target('order',o.id,'فتح الطلب')}</div>`)).join('') || note('لا توجد طلبات في هذه الصفحة.')) +
  `<div class="button-row wrap">
   ${offset>0?target('page',Math.max(0,offset-pageSize),'الطلبات السابقة'):''}
   ${page.rows.length?`<span>${N(first)}–${N(last)} من ${N(page.total)}</span>`:''}
   ${page.rows.length&&last<page.total?target('page',last,'الطلبات التالية'):''}
   ${d.role!=='marketer'?target('orders','all','فتح قائمة الطلبات'):''}
  </div>`;
}

const books = {wallet:'الرصيد المالي',custody:'عهدة الكابتن',incentives:'الحوافز',investment:'الاستثمار',legacy:'حساب النظام القديم'};
const flows = {in:'داخل',out:'خارج',reservation:'تغيّر الحجز',event:'بلا أثر على الرصيد'};
async function finance(d,backend) {
 const [type,id] = profileFinancialIdentity(d);
 const result = await backend.rpc('admin_financial_statement',{p_person_type:type,p_id:id,p_limit:6});
 if (result?.person?.id!==id || result.person.person_type!==type || !Array.isArray(result.rows) || !Array.isArray(result.summaries)) throw Error();
 return result.summaries.map(s=>item(books[s.book]||'حساب',s.mixed_labels?'عدّة عملات مسجّلة':'الرصيد الحالي',
  s.mixed_labels?'':amount(s.closing,s.currency))).join('') +
  '<h3>آخر الحركات</h3>' +
  (result.rows.map(r=>item([books[r.book],flows[r.flow],r.order_no?'طلب #'+r.order_no:''].filter(Boolean).join(' · '),
   date(r.at),amount(r.amount,r.currency))).join('')||note('لا توجد حركات مسجّلة.')) +
  button('السجل المالي الكامل','fs-open-user',type+'~'+id,'secondary','list');
}

const profits = {order_profit:'ربح طلب مسلّم',order_return:'عكس ربح مرتجع',exchange_profit:'تسوية ربح تبديل'};
const withdrawals = {pending:'قيد الدراسة',paid:'مدفوع',rejected:'مرفوض',cancelled:'ملغى'};
async function earnings(d,backend) {
 const ledger = await backend.earningsStatement(d.user_id);
 if (!Array.isArray(ledger?.entries)) throw Error();
 const recent = ledger.entries.filter(e=>Object.hasOwn(profits,e.kind)).slice(0,8);
 return item('الرصيد', 'بحسب كشف الحساب',amount(ledger.balance)) + item('قيد السحب','',amount(ledger.held)) +
  '<h3>آخر الأرباح والتسويات</h3>' +
  (recent.map(e=>item(profits[e.kind]+(e.order_no?' · #'+e.order_no:''),date(e.at),amount(e.amount))).join('')||note('لا توجد أرباح أو تسويات ضمن الحركات الأخيرة.')) +
  '<h3>آخر طلبات السحب</h3>' +
  ((ledger.withdrawals||[]).slice(0,5).map(w=>item(withdrawals[w.status]||'طلب سحب',date(w.requested_at),amount(w.amount))).join('')||note('لا توجد طلبات سحب ضمن الكشف.')) +
  button('كشف الحساب','earn-statement',d.user_id,'secondary');
}

async function activity(d,backend) {
 const history = [['إنشاء الحساب',d.created_at],['طلب الانضمام',d.requested_at],['آخر قرار للعضوية',d.decided_at]]
   .filter(([,at])=>at).map(([label,at])=>item(label,date(at))).join('');
 if (!d.name?.trim()) return history || note('لا توجد تواريخ مسجّلة لهذا الحساب.');
 // admin_audit returns no entity id, so never present search hits as verified account activity.
 const results = await backend.audit({search:d.name,kind:'user_'+d.role},0);
 if (!Array.isArray(results?.rows)) throw Error();
 const actions = {UPDATE:'تعديل',INSERT:'إضافة',DELETE:'إزالة'};
 return history + '<h3>مطابقات الاسم في سجل العمليات</h3>' +
  note('يشمل البحث اسم السجل أو المنفّذ وقد تتشابه الأسماء. تأكّد من التفاصيل قبل الاعتماد على أي نتيجة.') +
  (results.rows.slice(0,6).map(r=>item((actions[r.action]||'عملية')+' · '+(r.name||'—'),date(r.at)+' · '+(r.actor||'—'))).join('') || note('لا توجد مطابقات لهذا الاسم والدور.')) +
  target('activity','all','بحث بالاسم في كل العمليات');
}

const bindings = new WeakMap();
export function bindUserProfile(sheet,d,{backend,canRead,openOrders,openOrder,openTeam,openActivity}) {
 bindings.get(sheet)?.abort();
 const controller = new AbortController();
 bindings.set(sheet,controller);
 const {signal} = controller;
 signal.addEventListener('abort',()=>bindings.delete(sheet),{once:true});
 sheet.addEventListener('close',()=>{if (!sheet.open) controller.abort();},{signal});
 const allowed = key => canRead('staff') && labelFor(d,canRead).some(([id])=>id===key);
 const owns = root => !signal.aborted && root?.isConnected && sheet.open && root.dataset.profileId===d.id && root.dataset.profileRole===d.role;
 let generation = 0;
 async function select(root,key,offset=0) {
  if (!owns(root) || !allowed(key)) return;
  const stamp = ++generation;
  for (const tab of root.querySelectorAll('[data-profile-tab]')) {
   const on = tab.dataset.profileTab===key;
   tab.setAttribute('aria-selected',String(on));
   tab.tabIndex = on?0:-1;
   root.querySelector('#'+tab.getAttribute('aria-controls')).hidden = !on;
  }
  const tab = root.querySelector('#wp-tab-'+key);
  tab.focus({preventScroll:true});
  tab.scrollIntoView({block:'nearest',inline:'nearest'});
  if (key==='summary') return;
  const panel = root.querySelector('#wp-panel-'+key);
  panel.innerHTML = '<p role="status" class="wp-profile-loading">'+icon('arrows-clockwise')+' جارٍ تحميل التفاصيل…</p>';
  panel.setAttribute('aria-busy','true');
  const current = () => owns(root) && stamp===generation && allowed(key);
  try {
   const load = {membership:()=>membership(d,canRead),orders:()=>orders(d,backend,offset),finance:()=>finance(d,backend),
    earnings:()=>earnings(d,backend),activity:()=>activity(d,backend)};
   const html = await load[key]();
   if (current()) panel.innerHTML = html;
  } catch {
   if (current()) panel.innerHTML = '<p role="alert">تعذّر تحميل التفاصيل.</p>'+target('retry',offset,'إعادة المحاولة');
  } finally {
   if (current()) panel.removeAttribute('aria-busy');
  }
 }
 sheet.addEventListener('keydown',e=>{
  const tab = e.target.closest('[data-profile-tab]');
  if (!tab || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
  const tabs = [...tab.parentElement.children], index = tabs.indexOf(tab);
  const next = e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowLeft'?1:-1)+tabs.length)%tabs.length;
  e.preventDefault();e.stopPropagation();
  select(tab.closest('.wp-profile'),tabs[next].dataset.profileTab);
 },{signal});
 sheet.addEventListener('click',async e=>{
  const b = e.target.closest('button');
  const root = b?.closest('.wp-profile');
  if (!owns(root) || !canRead('staff')) return;
  const attrs = b.dataset;
  if (attrs.profileTab) return select(root,attrs.profileTab);
  const key = root.querySelector('[data-profile-tab][aria-selected="true"]')?.dataset.profileTab;
  if (!allowed(key)) return;
  if (attrs.profileRetry) return select(root,key,Number(attrs.profileRetry));
  if (key==='orders') {
   if (attrs.profilePage) return select(root,key,Number(attrs.profilePage));
   if (attrs.profileOrders && d.role!=='marketer') {
    const filter = profileOrderFilter(d);
    if (filter) openOrders(filter);
   }
   if (attrs.profileOrder) {
    b.disabled=true;
    try {
     if (!await openOrder(attrs.profileOrder)) throw Error();
    } catch {
     if (owns(root)) b.textContent='تعذّر الفتح، أعد المحاولة';
    } finally {b.disabled=false;}
   }
  }
  if (key==='membership' && attrs.profileTeam && canRead('teams')) openTeam(attrs.profileTeam);
  if (key==='activity' && attrs.profileActivity && d.name) openActivity(d.name);
 },{signal});
}
