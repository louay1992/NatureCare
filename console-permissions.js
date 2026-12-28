import {ROUTES as PAGES, ROUTE_SECTION, SECTION_ROUTES as ROUTES, escapeHTML as escape, matches} from './console-model.js';
import {icon} from './console-views.js';
import {customNote, edits, grantedRoutes, setLevels, setOf, setsPicker} from './console-access-sets.js';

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

// Counted as the menu counts them (grantedRoutes): the pages that read a section are open with it.
const counts = chosen => {
 const pages = grantedRoutes(chosen), read = pages.filter(([id]) => chosen.get(ROUTE_SECTION[id] || id) === 'read').length;
 const write = pages.length - read;
 return [read && `${read} قراءة فقط`, write && `${write} قراءة وتعديل`].filter(Boolean).join(' · ');
};
export const permissionLabel = permissions => counts(sectionPermissions(permissions));

/** The sections an account has today and the level of each: a full account has them all. */
export const accountLevels = account => account?.role === 'full' ? setLevels('full') : sectionPermissions(account?.permissions);
const accountSet = account => !account ? '' : account.role === 'full' ? 'full' : setOf(accountLevels(account)) || 'custom';

// The pages opened with a section, under its name: the counts and the menu hold them too, and a search finds them.
const behind = id => PAGES.filter(([page]) => ROUTE_SECTION[page] === id).map(([, title]) => `<small>ومعها ${escape(title)}</small>`).join('');

// The ready sets, and the sections one by one under «اختيار قسم بقسم». A set writes its sections in the list, so the list
// starts from the set chosen before it. An account that no set makes opens on its own sections, as they are. A look at a
// set takes nothing: what the account has now, and what was chosen by hand, are one press away (restoreLevels).
export function permissionsEditor(account = null) {
 const levels = accountLevels(account), set = accountSet(account);
 const groups = [...new Set(ROUTES.map(route => route[3]))];
 return `<fieldset class="permissions-editor" data-permissions-editor data-base="${set === 'custom' ? 'account' : set}">
  <legend>ماذا يستطيع أن يفعل؟</legend>
  ${setsPicker(set)}
  <details class="access-list" data-permissions-custom open${set === 'custom' ? '' : ' hidden'}>
   <summary>${icon('sliders-horizontal')}<span><b>الأقسام واحدًا واحدًا</b><small data-permissions-summary></small></span>${icon('caret-down')}</summary>
   <div class="permissions-toolbar">
    <label class="field"><span>بحث في الأقسام</span><input type="search" data-permissions-search placeholder="مثل الطلبات أو المنتجات"></label>
    <button class="button secondary" type="button" data-permissions-all="read">قراءة لكل الأقسام</button>
    <button class="button text" type="button" data-permissions-all="none">مسح الاختيارات</button>
    <button class="button text" type="button" data-permissions-back="account" hidden>استعادة صلاحياته الحالية</button>
    <button class="button text" type="button" data-permissions-back="mine" hidden>استعادة اختيارك السابق</button>
   </div>
   <div class="permissions-groups">
    ${groups.map(group => `<fieldset class="permissions-group" data-permissions-group>
     <legend>${escape(group)}</legend>
     ${ROUTES.filter(route => route[3] === group).map(([id, label]) => `<label class="permission-row" data-permission-row>
      <span><span id="permission-label-${id}">${escape(label)}</span>${behind(id)}</span><select name="section:${id}" data-section="${id}" aria-labelledby="permission-label-${id}">
       ${LEVELS.map(([level, title]) => `<option value="${level}"${(levels.get(id) || 'none') === level ? ' selected' : ''}>${title}</option>`).join('')}
      </select>
     </label>`).join('')}
    </fieldset>`).join('')}
   </div>
   <p class="muted" data-permissions-empty hidden>لا أقسام مطابقة للبحث.</p>
  </details>
 </fieldset>`;
}

const sections = form => [...form.querySelectorAll('[data-section]')];
/** The level of each section chosen in the list, which a ready set fills too. */
export const chosenLevels = form => new Map(sections(form).filter(select => select.value !== 'none').map(select => [select.dataset.section, select.value]));

export function readPermissions(form) {
 const mode = form.elements.access_set.value === 'full' ? 'full' : 'custom';
 return {mode, permissions: mode === 'full' ? [] : [...chosenLevels(form)].map(([section, level]) => `console:${section}:${level}`)};
}

// The list each editor had by hand before a ready set was written over it, and what that list started from.
const byHand = new WeakMap();
const startOf = (base, account) => base === 'account' ? accountLevels(account) : setLevels(base);
const write = (form, levels, base) => {
 for (const select of sections(form)) select.value = levels.get(select.dataset.section) || 'none';
 form.querySelector('[data-permissions-editor]').dataset.base = base;
};

/** A set was chosen: it writes its sections in the list; the list itself starts from what stands in it. */
export function chooseSet(form, set, account = null) {
 if (set === 'custom') return;
 const editor = form.querySelector('[data-permissions-editor]'), levels = chosenLevels(form), base = editor.dataset.base;
 // The list is still on the screen when it was the choice until now.
 if (!editor.querySelector('[data-permissions-custom]').hidden && edits(startOf(base, account), levels)) byHand.set(editor, {levels, base});
 write(form, setLevels(set), set);
}

/** The list as the account has it now ('account'), or as it was chosen by hand before a set was looked at ('mine'). */
export function restoreLevels(form, which, account = null) {
 const kept = which === 'account' ? {levels: accountLevels(account), base: 'account'} : byHand.get(form.querySelector('[data-permissions-editor]'));
 if (kept) write(form, kept.levels, kept.base);
}

export function paintPermissions(form, account = null) {
 const editor = form.querySelector('[data-permissions-editor]');
 if (!editor) return;
 const levels = chosenLevels(form), custom = form.elements.access_set.value === 'custom', base = custom ? editor.dataset.base : '';
 editor.querySelector('[data-permissions-custom]').hidden = !custom;
 editor.querySelector('[data-permissions-summary]').textContent = counts(levels) || 'لا أقسام بعد';
 editor.querySelector('[data-access-custom]').textContent = customNote(base, base ? edits(startOf(base, account), levels) : 0);
 // Each is offered where it changes something. Full access is a set of its own, not a list to restore.
 const mine = byHand.get(editor)?.levels, own = account && account.role !== 'full' ? accountLevels(account) : null;
 for (const [which, had] of [['account', own], ['mine', mine]]) editor.querySelector(`[data-permissions-back="${which}"]`).hidden = !had?.size || !edits(had, levels);
 const query = editor.querySelector('[data-permissions-search]').value;
 let found = false;
 for (const group of editor.querySelectorAll('[data-permissions-group]')) {
  const rows = [...group.querySelectorAll('[data-permission-row]')];
  for (const row of rows) {
   row.hidden = !matches(query, row.querySelector('span').textContent);
   row.classList.toggle('is-on', row.querySelector('select').value !== 'none');
  }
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
 // «ما بقي قبل نهاية اليوم» only reads and opens; the receipt of a payment there stays a write control.
 'evening-open','evening-back','evening-refresh','evening-load','evening-retry','evening-all','evening-record','evening-held',
 // The pass over what waits: its steps; each decision in it is the button of its own section.
 'pass-start','pass-next','pass-later','pass-again-all','pass-again','pass-read','pass-reload','pass-follow',
 'list-clear','peer-clear','inv-clear','inv-filter','ca-clear','creq-clear','incs-reset',
 'cat-reload','cat-filters-reset','category-filter','province-filter','coverage-company','gaps-toggle','team-details','team-members',
 'team-tab','team-band','team-reset','team-turn','teams-page','teams-reload','users-marketers','user-details','directory-profile','users-role','users-page','users-reload','earn-statement',
 'fs-open-user','fs-submit','fs-select','fs-refresh','fs-clear','fs-prev','fs-next','fs-people-retry','fs-people-clear','fs-people-prev','fs-people-next',
 'fs-export-excel','fs-export-pdf',
 'finance-captain','pickup-details','pickup-status','pickups-clear','pickups-refresh','ops-followup','ops-round','ops-round-next','ops-round-read','ops-copy',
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
 // The orders of a number in an order: what is asked and written there is open to whoever may write the orders, whichever section
 // shows the order (console-number-orders.js).
 'number-orders-toggle','number-orders-retry','number-orders-all','number-orders-coming','number-orders-new','number-orders-back','number-order',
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
