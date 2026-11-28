import {allowedOperations, OPERATIONS, workPath, workRoute} from './console-routes.js';
import {blankData, ROUTES, escapeHTML as escape} from './console-model.js';
import {shell,icon} from './console-views.js';

const get = id => document.getElementById(id);
const requested = location.pathname.split('/').filter(Boolean).pop();
let mounted = false, permitted = [], visibleRoutes = [], current = '';
function entry(access) {
  const options = allowedOperations(access);
  return options.find(([id]) => id === requested)?.[0] || options[0]?.[0];
}
function login() {
  if(localStorage.getItem('sb-admin-auth')&&!new DeliverySession('sb-admin-auth').blocked){
    const panel=get('splash');
    panel.classList.remove('off');
    panel.innerHTML='<b>تعذر فتح قسم التشغيل</b><p>تحقق من الاتصال وصلاحيات الحساب ثم أعد المحاولة.</p><button class="button" id="retry-work">إعادة المحاولة</button><a href="/console#home">عودة إلى مركز الإدارة</a>';
    get('retry-work').onclick=()=>location.reload();return;
  }
  const known = OPERATIONS.some(([id]) => id === requested);
  location.replace('/console' + location.search + (known ? '#' + workRoute(requested) : ''));
}
function menu(open) {
  document.querySelector('.workspace')?.classList.toggle('menu-open',open);
  document.querySelector('.breadcrumbs [data-action="menu"]')?.setAttribute('aria-expanded',String(open));
}
function navigation(tab,access,email,userId) {
  permitted = allowedOperations(access);
  const operational = permitted.map(([id,...rest]) => [workRoute(id),...rest]);
  visibleRoutes = access.role === 'full' ? ROUTES : operational;
  if (!mounted) {
    const app = get('app'), main = get('main'), bell = get('bell'), refresh = get('rf');
    // These elements are also used by account, push, and refresh callbacks.
    const retained = document.createElement('div');
    retained.hidden = true;
    for (const id of ['side','bnav','hn','hav']) retained.append(get(id));
    app.innerHTML = shell({route:workRoute(tab), name:email, routes:visibleRoutes, data:blankData()});
    app.append(retained);
    get('main').replaceWith(main);
    main.tabIndex = -1;
    document.querySelector('[data-action="notifications"]').replaceWith(bell);
    document.querySelector('[data-action="refresh"]').replaceWith(refresh);
    bell.classList.add('button','icon-button');
    refresh.classList.add('button','icon-button');
    bell.hidden = access.role !== 'full';
    document.querySelector('.workspace-footer').remove();
    document.querySelector('.command-trigger span').textContent='ابحث عن قسم…';
    if(access.role !== 'full'){
      document.querySelector('.brand').href=workPath(permitted[0][0]);
      document.querySelector('.profile small').textContent='موظف';
    }
    try {
      const p=JSON.parse(localStorage.getItem('naturecare-console-appearance:'+userId)||'{}');
      document.documentElement.dataset.accent=['forest','olive','slate'].includes(p.accent)?p.accent:'forest';
      document.documentElement.dataset.type=p.text==='large'?'large':'normal';
      document.querySelector('.workspace').classList.toggle('compact',p.density==='compact');
    } catch {}
    mounted = true;
  }
  current = tab;
  const record=permitted.find(([id])=>id===tab);
  if(!record)return;
  const label = record[1], url=workPath(tab);
  for (const a of document.querySelectorAll('.nav-item')) {
    const active = a.pathname === url && !a.hash;
    a.classList.toggle('selected',active);
    if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  document.querySelector('.breadcrumbs b').textContent=label;
  document.title=label+' · NatureCare';
  if(location.pathname!==url)history.replaceState(null,'',url+location.search);
}
function sections() {
  const dialog=document.createElement('dialog');
  dialog.className='work-search';
  dialog.innerHTML='<form method="dialog"><label>البحث في أقسام الإدارة<input type="search" autocomplete="off" aria-label="اسم القسم"></label><button class="button secondary">إغلاق</button></form><div></div>';
  const results=dialog.lastElementChild, input=dialog.querySelector('input');
  function filter(){
    const q=input.value.trim();
    results.innerHTML=visibleRoutes.filter(([,name])=>name.includes(q)).map(([id,name,i])=>{
      const url=id.startsWith('work-')?workPath(id.slice(5)):'/console#'+id;
      return '<a class="nav-item" href="'+url+'">'+icon(i)+'<span>'+escape(name)+'</span></a>';
    }).join('')||'<p>ما في أقسام مطابقة.</p>';
  }
  filter();input.oninput=filter;dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);dialog.showModal();input.focus();
}
document.addEventListener('click',event=>{
  if(!mounted)return;
  const action=event.target.closest('[data-action]')?.dataset.action;
  if(action==='menu')menu(!document.querySelector('.workspace.menu-open'));
  if(action==='profile')go('settings');
  if(action==='search')sections();
  const link=event.target.closest('.nav-item');
  if(!link)return;
  menu(false);
  // Use ordinary document navigation between modules. Browser history retains deep links.
  if(link.pathname===workPath(current)&&!link.hash){
    event.preventDefault();link.closest('dialog')?.close();
  }
});
document.addEventListener('keydown',event=>{
  if(!mounted)return;
  if(event.key==='Escape')menu(false);
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
    event.preventDefault();sections();
  }
});
globalThis.AdminConsoleWork={entry,navigation,login};
const runtime=document.createElement('script');
runtime.src='/admin-app.js';
document.body.append(runtime);
