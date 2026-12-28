import {SECTION_ROUTES as ROUTES, escapeHTML as escape, matches} from './console-model.js';

const LEVELS = [['none', 'بلا وصول'], ['read', 'قراءة فقط'], ['write', 'قراءة وتعديل']];
const SECTION_IDS = new Set(ROUTES.map(([id]) => id));
const GRANT = /^console:([a-z-]+):(read|write)$/;

export function sectionPermissions(permissions = []) {
 const sections = new Map();
 for (const permission of permissions || []) {
  const match = GRANT.exec(permission);
  if (match && SECTION_IDS.has(match[1])) sections.set(match[1], match[2]);
 }
 return sections;
}

export function permissionLabel(permissions) {
 const chosen = sectionPermissions(permissions);
 const read = [...chosen.values()].filter(level => level === 'read').length;
 const write = chosen.size - read;
 return [read && `${read} قراءة فقط`, write && `${write} قراءة وتعديل`].filter(Boolean).join(' · ');
}

export function permissionsEditor(account = null) {
 const chosen = sectionPermissions(account?.permissions);
 const full = account?.role === 'full';
 const groups = [...new Set(ROUTES.map(route => route[3]))];
 return `<fieldset class="permissions-editor" data-permissions-editor>
  <legend>صلاحيات اللوحة</legend>
  <label class="field"><span>مستوى الوصول</span><select name="access_mode">
   <option value="custom"${full ? '' : ' selected'}>صلاحيات مخصّصة</option>
   <option value="full"${full ? ' selected' : ''}>قراءة وتعديل لكل القوائم</option>
  </select></label>
  <p class="permissions-full-note info-note"${full ? '' : ' hidden'}>يستطيع الحساب إدارة كل أقسام العمل. دعوة مستخدمي اللوحة وإدارة حساب المالك من صلاحيات المالك.</p>
  <div data-permissions-custom${full ? ' hidden' : ''}>
   <div class="permissions-toolbar">
    <label class="field"><span>بحث في القوائم</span><input type="search" data-permissions-search placeholder="مثل الطلبات أو المنتجات"></label>
    <button class="button secondary" type="button" data-permissions-all="read">قراءة لكل القوائم</button>
    <button class="button text" type="button" data-permissions-all="none">إلغاء التحديد</button>
   </div>
   <div class="permissions-groups">
    ${groups.map(group => `<fieldset class="permissions-group" data-permissions-group>
     <legend>${escape(group)}</legend>
     ${ROUTES.filter(route => route[3] === group).map(([id, label]) => `<label class="permission-row" data-permission-row>
      <span id="permission-label-${id}">${escape(label)}</span><select name="section:${id}" data-section="${id}" aria-labelledby="permission-label-${id}">
       ${LEVELS.map(([level, title]) => `<option value="${level}"${(chosen.get(id) || 'none') === level ? ' selected' : ''}>${title}</option>`).join('')}
      </select>
     </label>`).join('')}
    </fieldset>`).join('')}
   </div>
   <p class="muted" data-permissions-empty hidden>لا توجد قوائم مطابقة للبحث.</p>
  </div>
  <p class="permissions-summary" data-permissions-summary role="status">${full ? 'وصول كامل إلى أقسام العمل' : permissionLabel(account?.permissions) || 'يلزم اختيار قائمة واحدة على الأقل.'}</p>
 </fieldset>`;
}

export function readPermissions(form) {
 const mode = form.elements.access_mode.value;
 const permissions = mode === 'full' ? [] : [...form.querySelectorAll('[data-section]')]
  .filter(select => select.value !== 'none').map(select => `console:${select.dataset.section}:${select.value}`);
 return {mode, permissions};
}

export function paintPermissions(form) {
 const editor = form.querySelector('[data-permissions-editor]');
 if (!editor) return;
 const {mode, permissions} = readPermissions(form);
 editor.querySelector('[data-permissions-custom]').hidden = mode === 'full';
 editor.querySelector('.permissions-full-note').hidden = mode !== 'full';
 editor.querySelector('[data-permissions-summary]').textContent = mode === 'full' ? 'وصول كامل إلى أقسام العمل'
  : permissionLabel(permissions) || 'يلزم اختيار قائمة واحدة على الأقل.';
 const query = editor.querySelector('[data-permissions-search]').value;
 let found = false;
 for (const group of editor.querySelectorAll('[data-permissions-group]')) {
  const rows = [...group.querySelectorAll('[data-permission-row]')];
  for (const row of rows) row.hidden = !matches(query, row.querySelector('span').textContent);
  group.hidden = rows.every(row => row.hidden);
  found ||= !group.hidden;
 }
 editor.querySelector('[data-permissions-empty]').hidden = found;
}

const READ_ACTIONS = new Set([
 'ca-cases','ca-case','ca-view-case','cf-close','cf-list','cf-refresh','cf-filter','cf-prev','cf-next','cf-case','cf-latest','cf-people','cf-person','cf-history-prev','cf-history-next',
 'ca-refresh','ca-history-focus','ca-run','ca-person','ca-detail-close','ca-statement','ca-prev','ca-next',
 'ca-history-prev','ca-history-next','ca-issues-prev','ca-issues-next','ca-evidence','ca-evidence-close','ca-evidence-prev','ca-evidence-next',
 'ca-excel','ca-print','ca-export-cancel','ca-filter','ca-history-filter','ca-report-retry',
 'appearance','ambience','keys-help','keys-close','close','search','search-close','search-result','search-retry','route','refresh','logout','profile','menu','sidebar-toggle',
 // A read that failed is asked for again.
 'waiting-open','waiting-retry','notifications','notice-open','notice-read','notices-all','notices-more','notices-filter','notices-every','notices-retry','notices-refresh','order-reread','order-known-retry','home-retry','trends-retry','audit-retry','payment-stats-retry','coverage-retry','inventory-retry','inv-terms-retry','peer-summary-retry',
 'popover-close','record-back','link-copy','link-retry','way','filter-off','filters-off','order','order-status','order-view','order-sort','order-stale','order-filters-reset','order-filter-clear',
 'exchanges','exchanges-menu','orders-reload','orders-page','orders-export','order-quick','product','gallery','cat-one','cat-tab','cat-status','cat-view','cat-rankings','cat-marketer-tiers','cat-gallery-plans','cat-price-guidance','cat-launch','cat-family',
 // Captains' payments and expenses: reading staff page through them and open one; its decision stays a write control.
 'creq-tab','creq-open','creq-page','creq-refresh',
 'list-clear','peer-clear','inv-clear','inv-filter','ca-clear','creq-clear','incs-reset',
 'cat-reload','cat-filters-reset','category-filter','province-filter','coverage-company','gaps-toggle','team-details','team-members',
 'team-tab','team-band','team-reset','team-turn','teams-page','teams-reload','users-marketers','user-details','directory-profile','users-role','users-page','users-reload','earn-statement',
 'fs-open-user','fs-submit','fs-select','fs-refresh','fs-clear','fs-prev','fs-next','fs-people-retry','fs-people-clear','fs-people-prev','fs-people-next',
 'fs-export-excel','fs-export-pdf',
 'finance-captain','pickup-details','pickup-status','pickups-clear','pickups-refresh','ops-followup','ops-round','ops-round-next','ops-round-read',
 'ops-decision','ops-refresh','ops-page','ops-status','ops-tab','ops-clear','export-inventory','inventory-tab','inventory-product',
 'inventory-warehouse','inventory-page','invoice-view','invoice-tab','invoice-page','transfer-view','transfer-page',
 'transfer-retry','audit-page','inv-tab','inv-open','inv-strip','inv-retry','inv-page','inv-proof','inv-qr-show',
 'inv-statement-page','ship-tab','ship-order','ship-page','ship-retry','ship-clear','ship-fees-clear',
 'peer-details','peer-request-details','peer-page','peer-status','peer-mode','peer-route','peer-scope-all',
 'peer-detail-back','peer-detail-refresh','peer-proof-open','peer-proofs','peer-retry','peer-export','peer-export-format',
 'supply-tab','supply-open',
 // «ينفد قريبًا»: its lists, its warehouses and the way to one of them only read; the transfer and the invoice stay write controls.
 'stock-view','stock-short','runout-state','runout-open','runout-page','runout-warehouse',
 // Offers: reading staff open an offer and its preview, filter and reload the list; creating, saving and the actions stay
 // write controls.
 'offer-open','offer-status','offer-reload','offer-filters-reset',
 // The offers cost report reads only: its reload and the empty period's «كل الفترة». The view switch, the period, the
 // delivered switch and the custom days are form inputs (data-ofr), which never count as write controls.
 'offer-report-reload','offer-report-period',
 // «حوافز التوصيل»: reading staff open a captain, page, filter and switch the order groups; settings, review, prepare,
 // approve and pay stay write controls (the server checks the section and, for payouts, finance too).
 'inc-refresh','inc-page','inc-clear','inc-open','inc-group','inc-orders-more','inc-step-cancel','inc-review-cancel',
 // Product availability: reading staff open the manager, scan the warehouses, open accordions and the history, filter the
 // catalogue by availability; «طلبات انتظار المنتجات»: tabs, a group, its PDF and WhatsApp text. Saving a decision,
 // answering an inquiry, creating a transfer and saving the wait settings stay write controls.
 'avail-open','avail-scan','avail-retry','avail-reload','avail-close','avail-filter','wsup-tab','wsup-open','wsup-refresh','wsup-pdf','wsup-share',
 'inq-refresh','inq-open-product','copy-referral',
 'pf-compare','pf-columns','pf-apply','pf-refresh','pf-clear','pf-period','pf-save-view','pf-restore','pf-tab','pf-prev','pf-next','pf-excel','pf-print',
]);

export function isSectionWriteControl(control) {
 // What a call to a customer ended with is drawn only for who may write the follow-ups, whichever section shows the order.
 if (control.closest?.('[data-call-result]')) return false;
 const action = control.dataset.action;
 if (action) return !READ_ACTIONS.has(action) && !(action === 'edit' && /^product:[^:]+$/.test(control.dataset.value));
 if (control.form?.id === 'appearance-form') return false;
 return control.matches('button[type="submit"], [data-transfer-operation], [data-cat-bulk], [data-select-all], [data-select-product], [data-select-family], [data-toggle-practice]');
}
