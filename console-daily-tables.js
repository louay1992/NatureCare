/* Column choices are per account. Never persist row contents, phone numbers or account balances. */
import {escapeHTML as E, amount, counted} from './console-model.js';

const hasMoney = n => n !== null && n !== '' && n !== undefined && Number.isFinite(Number(n));
const sum = (rows, key, select = v => v) =>
  rows.reduce((total,row) => total + Math.round(100 * select(Number(row[key]))),0) / 100;

export function financeSubtotal(rows) {
  if (!rows.length || !rows.every(r => hasMoney(r.balance))) return '';
  const due = sum(rows, 'balance', n => Math.max(n,0));
  const credit = sum(rows, 'balance', n => Math.max(-n,0));
  return `<div class="wt-totals"><span>نتائج البحث · ${counted(rows.length,'كابتن')}</span>
    <span>مطلوب منهم ${amount(due)}</span><span>لصالحهم ${amount(credit)}</span></div>`;
}

export function staffSubtotal(users) {
  const {role,result,loading,error} = users || {};
  if (loading || error || !result?.rows?.length || result.role !== role) return '';
  const captain = role === 'captain';
  const key = captain ? 'due' : 'balance';
  if (!result.rows.every(r => hasMoney(r[key]))) return '';
  return `<div class="wt-totals"><span>${captain ? 'صافي المستحق للإدارة' : 'صافي الأرصدة'} · هذه الصفحة فقط</span>
    ${amount(sum(result.rows,key))}</div>`;
}

let active = null;
export function markWorkRecord(element) { active?.highlight(element?.closest(recordSelector)); }
export function readWorkColumns() { return active?.read() ?? null; }
export function applyWorkColumns(snapshot) { active?.restore(snapshot); }

// A table with a different schema must never inherit hidden columns from another list.
// `lead` stands right after the identity, at every width: what a reader must not miss is never the column that is cut.
const TABLES = {
  orders: { selector:'.orders-table', title:'الطلبات', count:9, required:[5,7] },
  finance: { selector:'.finance-table', title:'أرصدة الكباتن', count:5, end:1, required:[1] },
  stock: { selector:'.stock-data table:has([data-stock-row])', title:'مخزون المستودع', count:7, end:1, required:[4] },
  // The same warehouse with the days its products last (console-stock.js): other columns, so an arrangement of its own.
  'stock-days': { selector:'.rs-table table', title:'كم يكفي مخزون المستودع', count:8, end:1, required:[4,5] },
  invoices: { selector:'.stock-data table:has([data-action="invoice-view"])', title:'الفواتير', count:7, end:1, required:[5], lead:[5] },
  transfers: { selector:'.stock-data table:has([data-transfer-row])', title:'المناقلات', count:7, required:[3] },
  staff: { selector:'.users-table', title:'المستخدمون', end:1 },
  followups: { selector:'.ops-table', title:'المتابعات', count:9, required:[6,8], lead:[8] },
  rounds: { selector:'.rounds-table', title:'كشوف الجولات', count:6, required:[5] },
  'captain-requests': { selector:'.creq-table', title:'الدفعات والمصاريف', count:7, required:[3,6] },
  incentives: { selector:'.inc-table', title:'الحوافز', count:8, required:[5,7] },
  'wait-supply': { selector:'.wsup-table', title:'انتظار المنتجات', count:6, required:[5] },
  // Product options share one cell under category, price, cost and quantity. Keep that block together.
  catalogue: { selector:'.catalogue-table:has(.select-cell)', title:'المنتجات', count:12,
    start:3, end:1, group:[3,4,5,6], required:[10] },
};
function config(state) {
  const key = state.route === 'stock' && state.stock?.page?.counts ? 'stock-days' : state.route;
  const descriptor = TABLES[key];
  if (!descriptor) return null;
  if (state.route !== 'staff') return {key, ...descriptor};
  const role = state.users.role;
  if (!['marketer','manager','supervisor','deputy','captain'].includes(role)) return null;
  const captain = role === 'captain';
  return {...descriptor, key:'staff-'+role, count:captain ? 9 : 8, required:[captain ? 7 : 4]};
}

// Only integer indices can be imported. Identity and action cells stay at the edges.
export function normalizeColumns(spec, source) {
  const {count, start=1, end=0, required=[], group=[], lead=[]} = spec;
  const all = Array.from({length:count},(_,i)=>i);
  const optional = all.slice(start,count-end).filter(i=>!group.includes(i)||i===group[0]).sort((a,b)=>lead.includes(b)-lead.includes(a));
  const keep = field => Array.isArray(source?.[field])
    ? [...new Set(source[field].filter(i=>optional.includes(i)))] : [];
  const order = [...new Set([...keep('order'),...optional])];
  const hidden = keep('hidden').filter(i=>!required.includes(i));
  if (hidden.length === order.length) hidden.pop();
  return {key:spec.key,order,hidden};
}

const expand = (spec, ids) => ids.flatMap(i=>spec.group?.[0]===i ? spec.group : [i]);
function renderColumns(view, saved) {
  const {spec,rows} = view;
  const pref = normalizeColumns(spec,saved);
  const sequence = [
    ...Array.from({length:spec.start||1},(_,i)=>i),
    ...expand(spec,pref.order),
    ...(spec.end ? [spec.count-1] : []),
  ];
  const hidden = new Set(expand(spec,pref.hidden));
  for (const {row,cells} of rows) {
    let index = 0;
    for (const id of sequence) {
      const cell = cells[id];
      if (!cell) continue; // Covered by the option row's merged cell.
      if (row.cells[index] !== cell) row.insertBefore(cell,row.cells[index]);
      if (cell.hidden !== hidden.has(id)) cell.hidden = hidden.has(id);
      index++;
    }
  }
}

function inspectTable(table, spec) {
  if (!table.tHead || table.tHead.rows.length !== 1 || table.tHead.rows[0].cells.length !== spec.count) return null;
  const labels = Array.from(table.tHead.rows[0].cells,cell=>cell.textContent.trim() || 'الإجراءات');
  const rows = [];
  for (const row of table.rows) {
    // Cells that were moved before go back to their columns first; a row that came since stands as it was drawn.
    if (row.cells.length && !row.querySelector(':scope > :not([data-wt-col])')) row.append(...[...row.cells].sort((a,b)=>a.dataset.wtCol-b.dataset.wtCol));
    let id = 0;
    const cells = [];
    for (const cell of row.cells) {
      if (cell.rowSpan !== 1 || (cell.colSpan !== 1 &&
          !(id === spec.group?.[0] && cell.colSpan === spec.group.length))) return null;
      cells[id] = cell;
      id += cell.colSpan;
    }
    if (id !== spec.count) return null;
    rows.push({row,cells});
  }
  for (const {cells} of rows) cells.forEach((cell,i)=>{
    cell.dataset.wtCol = i;
    if (spec.key.startsWith('staff-') || table.closest('.stock-data')) cell.dataset.wtLabel = labels[i];
    if (i === (spec.start||1)-1) cell.classList.add('wt-identity');
    if (spec.end && i === spec.count-1) cell.classList.add('wt-actions');
  });
  return {table,spec,labels,rows};
}

const glyph = name => `<svg class="icon" aria-hidden="true"><use href="/console-assets/icons.svg#${name}"></use></svg>`;
function editColumns({spec,labels}, saved, commit, onClose) {
  const dialog = document.createElement('dialog');
  dialog.className = 'wt-dialog';
  dialog.setAttribute('aria-labelledby','wt-title');
  dialog.innerHTML = `<header><h2 id="wt-title">أعمدة ${E(spec.title)}</h2>
    <button type="button" class="button text" data-cancel aria-label="إلغاء وإغلاق">${glyph('x')}</button></header>
    <p>يمكن اختيار ما يظهر وترتيب الحقول من اليمين إلى اليسار. تبقى هوية السجل والإجراءات في مكانها.</p>
    <div class="wt-editor"></div>
    <footer><button type="button" class="button text" data-reset>الوضع الافتراضي</button>
    <button type="button" class="button primary" data-save>تطبيق</button></footer>`;
  let draft = normalizeColumns(spec,saved);
  const editor = dialog.querySelector('.wt-editor');
  function paint() {
    editor.innerHTML = draft.order.map((id,i)=>{
      const name = E(spec.group?.[0] === id ? 'الصنف والسعر والتكلفة وحد الطلب' : labels[id]);
      const required = spec.required?.includes(id);
      return `<div class="wt-option" data-index="${i}"><label><input type="checkbox" ${draft.hidden.includes(id)?'':'checked'}
         ${required?'disabled':''}><span>${name}${required?'<small>ظاهر دائمًا</small>':''}</span></label>
         <button type="button" class="button text" data-shift="-1" aria-label="تقديم ${name}" ${i===0?'disabled':''}>${glyph('caret-down')}</button>
         <button type="button" class="button text" data-shift="1" aria-label="تأخير ${name}" ${i===draft.order.length-1?'disabled':''}>${glyph('caret-down')}</button></div>`;
    }).join('');
  }
  paint();
  editor.onchange = event => {
    const id = draft.order[Number(event.target.closest('[data-index]').dataset.index)];
    draft.hidden = event.target.checked ? draft.hidden.filter(n=>n!==id) : [...draft.hidden,id];
  };
  editor.onclick = event => {
    const move = event.target.closest('[data-shift]');
    if (!move) return;
    const i = Number(move.parentNode.dataset.index);
    const j = i + Number(move.dataset.shift);
    [draft.order[i],draft.order[j]] = [draft.order[j],draft.order[i]];
    paint();
    const row = editor.children[j];
    const target = row.querySelector(`[data-shift="${move.dataset.shift}"]:enabled`) || row.querySelector('button:enabled');
    target?.focus();
  };
  dialog.querySelector('[data-reset]').onclick = () => { draft = normalizeColumns(spec); paint(); };
  dialog.querySelector('[data-save]').onclick = () => { commit(draft); dialog.close(); };
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('close',()=>{ dialog.remove(); onClose(); },{once:true});
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const recordSelector = '.teams-table tbody tr,[data-row-order],[data-finance-row],[data-ops-followup],[data-ops-round],[data-creq-row],[data-inc-row],[data-wsup-row],[data-row-product],[data-transfer-row],[data-stock-row],tr:has([data-action="invoice-view"]),.users-table tbody tr';
function recordId(el) {
  return el.dataset.rowOrder || el.dataset.financeRow || el.dataset.opsFollowup || el.dataset.opsRound || el.dataset.creqRow ||
    el.dataset.incRow || el.dataset.wsupRow || el.dataset.rowProduct || el.dataset.transferRow || el.dataset.stockRow || el.querySelector('[data-action="invoice-view"]')?.dataset.value ||
    el.querySelector('[data-action="user-details"],[data-action="team-details"]')?.dataset.value;
}
function collapseActions(table) {
  for (const cell of table.querySelectorAll('td.row-actions')) {
    if (cell.children.length < 3) continue;
    const more = document.createElement('details');
    more.className = 'wt-more';
    more.innerHTML = `<summary aria-label="المزيد من الإجراءات">${glyph('dots-three')}</summary>`;
    more.append(...Array.from(cell.children).slice(1));
    cell.append(more);
    more.addEventListener('click',e=>{ if (e.target.closest('button')) more.open=false; });
  }
}

export function setupWorkTables(storageKey, state) {
  const page = document.getElementById('page');
  if (!page || !storageKey) return () => {};
  const prefs = new Map(), last = new Map(), scrolls = new Map();
  let view, dialog;
  const key = spec => storageKey + ':columns:v1:' + spec.key;
  function read(spec=config(state)) {
    if (!spec) return null;
    let data = prefs.get(spec.key);
    if (!data) try { data = JSON.parse(localStorage.getItem(key(spec))); } catch {}
    return normalizeColumns(spec,data);
  }
  function restore(snapshot) {
    // A named staff view may switch directories after the columns are restored.
    const spec = state.route === 'staff' && typeof snapshot?.key === 'string'
      ? config({route:'staff',users:{role:snapshot.key.slice(6)}}) : config(state);
    if (!spec || snapshot?.key !== spec.key) return;
    const pref = normalizeColumns(spec,snapshot);
    prefs.set(spec.key,pref);
    try { localStorage.setItem(key(spec),JSON.stringify(pref)); } catch {}
    if (view?.spec.key === spec.key && view.table.isConnected) renderColumns(view,pref);
  }
  const api = {read,restore,highlight};
  active = api;
  function highlight(record) {
    const scope = config(state)?.key || state.route;
    const id = record && recordId(record);
    if (id) last.set(scope,id);
    const match = last.get(scope);
    if (!match) return;
    for (const row of page.querySelectorAll(recordSelector)) {
      row.toggleAttribute('data-wt-last',recordId(row)===match);
    }
  }
  function enhance() {
    const spec = config(state);
    if (dialog && spec?.key !== view?.spec.key) dialog.close();
    if (!spec) { view = null; if(state.route==='teams')highlight(); return; }
    const table = page.querySelector(spec.selector);
    if (!table) { view = null; highlight(); return; }
    // A table that stays while its rows change in place holds rows this one has not seen.
    const known = view?.table === table;
    if (known && !table.querySelector('tr > :not([data-wt-col])')) return;
    view = inspectTable(table,spec);
    if (!view) return;
    if (known) {
      if (spec.key.startsWith('staff-')) collapseActions(table);
      renderColumns(view,read(spec));
      highlight(page.querySelector('[data-current]'));
      return;
    }
    const scroller = table.parentElement;
    scroller.classList.add('wt-scroll');
    table.classList.add('wt-table');
    if (spec.key.startsWith('staff-') || scroller.matches('.stock-data')) table.classList.add('wt-card-table');
    scroller.setAttribute('tabindex','0');
    scroller.setAttribute('role','region');
    scroller.setAttribute('aria-label',spec.title);
    if (spec.key.startsWith('staff-')) collapseActions(table);
    const menuButton = page.querySelector('[data-work-columns]');
    if (!menuButton) {
      const totals = spec.key.startsWith('staff-') ? staffSubtotal(state.users) : '';
      const opener = kind => `<button type="button" class="button ${kind}" data-work-columns aria-haspopup="dialog">${glyph('faders')}<span>الأعمدة</span></button>`;
      // On a desk the button stands beside the title, with «حفظ العرض»; a phone keeps it in a bar above the list.
      const title = matchMedia('(max-width:760px)').matches ? null : page.querySelector('.page-heading .heading-actions');
      title?.insertAdjacentHTML('afterbegin',opener('secondary wt-open'));
      if (totals || !title) {
        const bar = document.createElement('div');
        bar.className = 'wt-bar';
        bar.innerHTML = totals + (title ? '' : opener('text'));
        scroller.before(bar);
      }
    }
    renderColumns(view,read(spec));
    // A redraw while reading a record should not reset its register. On a
    // different page or search result start at the first row as usual.
    const first = table.tBodies[0]?.rows[0];
    const start = first && recordId(first);
    const previous = scrolls.get(spec.key);
    if (start && previous?.start === start && previous.count === table.rows.length) {
      scroller.scrollTop = previous.y;
      scroller.scrollLeft = previous.x;
    } else scrolls.delete(spec.key);
    if (start) scroller.addEventListener('scroll',()=>{
      if (scroller.isConnected) scrolls.set(spec.key,{
        start, count:table.rows.length, y:scroller.scrollTop, x:scroller.scrollLeft,
      });
    },{passive:true});
    highlight(page.querySelector('[data-current]'));
  }
  function onClick(event) {
    const opener = event.target.closest('[data-work-columns]');
    if (opener && view && !dialog) {
      const menu = opener.closest('details.popover');
      if (menu) { menu.open = false; state.orders.popover = null; }
      dialog = editColumns(view,read(),restore,()=>{
        dialog = null;
        (menu?.querySelector('summary') || opener).focus({preventScroll:true});
      });
      return;
    }
    const row = event.target.closest(recordSelector);
    if (row && !event.target.closest('input,select,summary,label')) highlight(row);
  }
  // Existing list renderers replace #page children for all data and paging changes.
  const watcher = new MutationObserver(changes=>{
    // A slot drawn again in place (data-wt-slot: the catalogue's list) holds a new table too.
    // So does a page brought up to date in place (patchHTML).
    if (changes.some(change=>change.type==='childList' && (change.target===page || change.target.hasAttribute?.('data-wt-slot') || change.target.closest?.('.table-scroll,.paged,tr') || [...change.addedNodes].some(n=>n.nodeType===1 && (n.matches('table') || n.querySelector('table')))))) enhance();
    if (changes.some(change=>change.type==='attributes')) {
      const current = page.querySelector('[data-current]');
      if (current) highlight(current);
    }
  });
  watcher.observe(page,{childList:true,subtree:true,attributes:true,attributeFilter:['data-current']});
  page.addEventListener('click',onClick,true);
  enhance();
  return () => {
    watcher.disconnect();
    page.removeEventListener('click',onClick,true);
    dialog?.close();
    if (active === api) active = null;
  };
}
