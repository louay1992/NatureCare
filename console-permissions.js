import {ROUTES as PAGES, ROUTE_SECTION, SECTION_ROUTES as ROUTES, escapeHTML as escape, matches} from './console-model.js';
import {icon} from './console-views.js';
import {sectionPermissions, grantedRoutes} from './console-grants.js';
import {customNote, edits, setLevels, setOf, setsPicker} from './console-access-sets.js';
export {sectionPermissions, isSectionWriteControl} from './console-grants.js';

const LEVELS = [['none', 'بلا وصول'], ['read', 'قراءة فقط'], ['write', 'قراءة وتعديل']];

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
