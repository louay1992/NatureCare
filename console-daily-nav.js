// A work profile changes order and shortcuts only. The existing route list is authoritative.
// Preferences are local to the signed-in account. Never retain search terms or record identifiers.
import { ROUTES, escapeHTML as E } from './console-model.js'
import { menuEntry, sectionStrip } from './console-presentation.js'

const profiles = new Map([
  ['management', ['الإدارة العامة', ['home', 'orders', 'catalogue', 'teams']]],
  ['finance', ['المحاسبة', ['finance', 'financial-statements', 'custody-reconciliation', 'pickups', 'rewards']]],
  ['orders', ['الطلبات', ['orders', 'followups', 'shipping', 'coverage']]],
  ['stock', ['المستودع', ['stock', 'invoices', 'transfers', 'wait-supply', 'catalogue']]],
  ['teams', ['إدارة الفرق', ['teams', 'leadership', 'staff']]],
  ['delivery', ['التوصيل', ['followups', 'rounds', 'decisions', 'coverage', 'incentives']]],
])
const shortLabels = new Map(Object.entries({
  home: 'الرئيسية', orders: 'الطلبات', finance: 'التحصيل', followups: 'المؤجلة',
  'financial-statements': 'الحركات', 'custody-reconciliation': 'العهدة', pickups: 'القبض',
  rewards: 'الأرصدة', coverage: 'الخريطة', shipping: 'الشحن', teams: 'الفرق', staff: 'المستخدمون',
  leadership: 'التعيينات', stock: 'المخزون', invoices: 'الفواتير', transfers: 'المناقلات',
  'wait-supply': 'الانتظار', catalogue: 'المنتجات', rounds: 'الجولات', decisions: 'القرارات',
  incentives: 'الحوافز', 'peer-stock': 'بين الكباتن', 'captain-requests': 'الدفعات',
}))
/** What a section is called where there is room for one word (docs/console-names.ar.md); '' when it has no short name. */
export const shortLabel = id => shortLabels.get(id) || ''
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}
const prefsKey = key => key + ':workspace'
export function workProfile(key) {
  const name = read(prefsKey(key))?.profile
  return profiles.has(name) ? name : 'management'
}
const available = (profile, allowed) => profiles.get(profile)[1].filter(id => allowed.has(id))
const pick = (list, allowed) => [...new Set((Array.isArray(list) ? list : [])
  .filter(id => id !== 'home' && allowed.has(id)))].slice(0, 5)
// Peer transfer routes are also gated by a runtime capability, after the initial page load.
const startable = id => id !== 'peer-stock' && id !== 'peer-cash'
/** The section the console opens on for whoever chose none. */
export const firstRoute = routes => routes.find(([id]) => startable(id))?.[0] || ''

export function preferredRoute(key, routes) {
  const allowed = new Set(routes.map(([id]) => id).filter(startable))
  const start = read(prefsKey(key))?.start
  if (allowed.has(start)) return start
  if (workProfile(key) !== 'management') {
    const first = available(workProfile(key), allowed)[0]
    if (first) return first
  }
  return firstRoute(routes)
}

// Written only when it changes: the rail below watches these attributes.
const put = (el, name, value) => {
  if (value === null) el.removeAttribute(name)
  else if (el.getAttribute(name) !== value) el.setAttribute(name, value)
}
/** Marks the section on screen in the menu and in the tabs above the page. `routes`: what the account may open now. */
export function paintSections(routes, route) {
  const open = new Set(routes.map(([id]) => id))
  for (const link of document.querySelectorAll('.sidebar .nav-item')) {
    const ids = link.dataset.routes.split(' ').filter(id => open.has(id))
    link.hidden = !ids.length
    if (!ids.length) continue
    const entry = menuEntry(routes, ids[0], route), here = ids.includes(route)
    put(link, 'data-routes', entry.routes.join(' '))
    put(link, 'href', '/console#' + entry.id)
    // An entry left with one section becomes that section.
    if (link.dataset.tip !== entry.title) {
      link.dataset.tip = link.querySelector('span').textContent = entry.title
      link.querySelector('use').setAttribute('href', '/console-assets/icons.svg#' + entry.icon)
    }
    link.classList.toggle('selected', here)
    put(link, 'aria-current', here ? 'page' : null)
  }
  let strip = document.getElementById('section-tabs')
  if (!strip) return
  const next = document.createElement('div')
  next.innerHTML = sectionStrip(routes, route)
  if (strip.dataset.routes !== next.firstChild.dataset.routes) {
    strip.replaceWith(next.firstChild)
    strip = document.getElementById('section-tabs')
  }
  // The same section drawn again leaves its tabs where they were scrolled.
  if (strip.dataset.at === route) return
  strip.dataset.at = route
  for (const tab of strip.children) put(tab, 'aria-current', tab.hash === '#' + route ? 'page' : null)
  const tab = strip.querySelector('[aria-current]')
  if (tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2
}
/** The section that was just pressed lights up in the menu, the bar and the tabs above the page, before its page is built.
    What follows from being there (its group's tabs, the menu's shortcuts) waits for paintSections. */
export function lightSection(route) {
  let near = []
  for (const link of document.querySelectorAll('.sidebar .nav-item')) {
    const ids = link.dataset.routes.split(' '), here = !link.hidden && ids.includes(route)
    if (here) near = ids
    link.classList.toggle('selected', here)
  }
  for (const pin of document.querySelectorAll('.sidebar .nc-faves [data-action="route"]')) put(pin, 'aria-current', pin.dataset.value === route ? 'page' : null)
  const strip = document.getElementById('section-tabs'), own = strip && [...strip.children].find(tab => tab.hash === '#' + route)
  if (own) for (const tab of strip.children) put(tab, 'aria-current', tab === own ? 'page' : null)
  markTabbar(route, near)
}
/** Marks the bar's own tab of the section on screen, or the one it shares an entry of the menu with. */
export function markTabbar(route, near = document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.routes?.split(' ') || []) {
  const tabs = Array.from(document.querySelectorAll('.tab-item[data-tab]'))
  const own = tabs.find(a => a.dataset.tab === route) || tabs.find(a => near.includes(a.dataset.tab))
  for (const a of tabs) {
    put(a, 'aria-current', a !== own ? null : a.dataset.tab === route ? 'page' : 'true')
    a.classList.toggle('current', a === own)
  }
  document.querySelector('.tab-more')?.classList.toggle('current', !own)
}

export function setupRail(key, notify, icon, routes = ROUTES) {
  const rail = document.getElementById('sidebar')
  if (!rail?.querySelector('.nav-item')) return
  const names = new Map(routes.map(([id, name, symbol]) => [id, [name, symbol]]))
  const opened = () => Array.from(rail.querySelectorAll('.nav-item')).filter(a => !a.hidden).flatMap(a => a.dataset.routes.split(' '))
  const current = () => rail.querySelector('.nav-item[aria-current="page"]')?.hash.slice(1)
  const title = id => names.get(id)[0], symbol = id => icon(names.get(id)[1])
  const slot = rail.querySelector('[data-nc-faves]')
  const pin = rail.querySelector('[data-nc-pin]')
  const groups = Array.from(rail.querySelectorAll('[data-nc-group]'))
  const tabs = document.querySelector('.tabbar')
  const originalTabs = tabs ? Array.from(tabs.querySelectorAll('[data-tab]')) : []
  let saved = read(prefsKey(key))
  const old = read(key + ':pins')
  const recentKey = key + ':recent'
  let allowed, recents = read(recentKey), active = current(), recentMode = false, draft = null
  let prefs = {
    profile: workProfile(key), start: preferredRoute(key, opened().map(id => [id])),
    single: saved?.single === true,
    pins: Array.isArray(saved?.pins) ? saved.pins : Array.isArray(old) ? old : ['orders', 'catalogue', 'teams'],
  }
  function restrict() {
    allowed = new Set(opened())
    prefs.pins = pick(prefs.pins, allowed)
    if (!available(prefs.profile, allowed).length) prefs.profile = 'management'
    if (!allowed.has(prefs.start)) prefs.start = Array.from(allowed).find(startable) || ''
    recents = pick(recents, allowed)
  }
  function remember() {
    if (!active || active === 'home' || !allowed.has(active)) return
    recents = pick([active, ...recents], allowed)
    store(recentKey, recents)
  }
  function expand(button, open) {
    button.setAttribute('aria-expanded', String(open))
    button.nextElementSibling.classList.toggle('nc-folded', !open)
  }
  function reveal(reset = false) {
    for (const button of groups) {
      const currentGroup = !!button.nextElementSibling.querySelector('[aria-current="page"]')
      if (prefs.single || reset || currentGroup) expand(button, !prefs.single || currentGroup)
    }
  }
  // The entry of the open section is in sight, wherever the section was opened from; a list that shows it already stays still.
  function sight() {
    const nav = rail.querySelector('nav'), scroller = [nav, rail].find(e => e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible')
    if (!scroller) return
    const box = scroller.getBoundingClientRect(), marks = Array.from(nav.querySelectorAll('[aria-current="page"]')).filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect())
    if (!marks.length || marks.some(at => at.top >= box.top && at.bottom <= box.bottom)) return
    const at = marks.at(-1)
    scroller.scrollTop += at.top - box.top - (box.height - at.height) / 2
  }
  function mobileTabs() {
    if (!tabs) return
    const more = tabs.querySelector('.tab-more')
    const priority = available(prefs.profile, allowed)
    const ids = prefs.profile === 'management'
      ? originalTabs.map(a => a.dataset.tab).filter(id => allowed.has(id))
      : [...new Set(['home', ...priority, ...originalTabs.map(a => a.dataset.tab)])].filter(id => allowed.has(id)).slice(0, 4)
    if (ids.join() !== Array.from(tabs.querySelectorAll('[data-tab]'), a => a.dataset.tab).join()) {
      tabs.querySelectorAll('[data-tab]').forEach(a => a.remove())
      for (const id of ids) {
        let a = originalTabs.find(item => item.dataset.tab === id)
        if (!a) {
          a = document.createElement('a')
          a.className = 'tab-item'
          a.href = '/console#' + id
          a.dataset.tab = id
          a.innerHTML = '<span class="tab-icon"><b class="tab-badge" aria-hidden="true" hidden></b></span>' +
            '<span class="tab-label"></span><span class="sr-only tab-badge-text"></span>'
          a.firstElementChild.insertAdjacentHTML('afterbegin', symbol(id))
          a.querySelector('.tab-label').textContent = shortLabels.get(id) || title(id)
          a.setAttribute('aria-label', title(id))
        }
        tabs.insertBefore(a, more)
      }
    }
    markTabbar(active)
  }
  function save(next) {
    // Keep an employee's previous pin order when switching away and back.
    const layouts = {}
    for (const profile of profiles.keys()) {
      const row = saved?.layouts?.[profile]
      if (Array.isArray(row?.pins)) layouts[profile] = { pins: pick(row.pins, allowed), start: allowed.has(row.start) && startable(row.start) ? row.start : null }
    }
    for (const row of [prefs, next]) layouts[row.profile] = { pins: row.pins, start: row.start }
    if (!store(prefsKey(key), { ...next, layouts })) {
      notify('تعذّر حفظ الاختيارات على هذا الجهاز. يلزم التحقق من إعدادات التخزين ثم إعادة المحاولة.',{kind:'error'})
      return false
    }
    saved = { ...next, layouts }
    prefs = next
    return true
  }
  function paint() {
    const items = recentMode ? recents.filter(id => id !== active) : prefs.pins
    const has = prefs.pins.includes(active)
    slot.hidden = false
    slot.innerHTML = `<div class="wk-switch">
      <button type="button" data-wk-mode="pins" aria-pressed="${!recentMode}">المثبّتة</button>
      <button type="button" data-wk-mode="recent" aria-pressed="${recentMode}">الأخيرة</button>
      <button type="button" data-wk-edit aria-label="تخصيص القائمة" aria-expanded="${!!draft}" aria-controls="wk-editor" title="تخصيص القائمة">${icon('sliders-horizontal')}</button>
      </div><div id="wk-editor" hidden></div>`
    if (draft) {
      slot.querySelectorAll('[data-wk-mode]').forEach(button => button.hidden = true)
      const heading = document.createElement('strong')
      heading.textContent = 'تخصيص القائمة'
      slot.querySelector('.wk-switch').prepend(heading)
      editor()
    } else {
      for (const id of items) {
        const button = document.createElement('button')
        button.type = 'button'
        button.dataset.action = 'route'
        button.dataset.value = id
        if (id === active) button.setAttribute('aria-current', 'page')
        button.innerHTML = symbol(id) + '<span>' + E(title(id)) + '</span>'
        slot.append(button)
      }
      if (!items.length) {
        const tip = document.createElement('p')
        tip.textContent = recentMode ? 'ستظهر هنا آخر الأقسام التي زرتها.' : 'يمكن تثبيت أي قسم من صفحته بزر «تثبيت القسم».'
        slot.append(tip)
      }
    }
    pin.hidden = !!draft || !allowed.has(active) || active === 'home'
    const label = has ? 'إلغاء تثبيت القسم' : 'تثبيت القسم'
    pin.innerHTML = icon('star-four') + '<span>' + label + '</span>'
    pin.setAttribute('aria-label', label)
    pin.setAttribute('aria-pressed', String(has))
  }
  function editor() {
    const panel = slot.querySelector('#wk-editor')
    panel.hidden = false
    const option = (id, name, selected) => `<option value="${E(id)}" ${id === selected ? 'selected' : ''}>${E(name)}</option>`
    panel.innerHTML = `
      <label>ملف العمل<select data-wk-profile>${Array.from(profiles)
        .filter(([id]) => id === 'management' || available(id, allowed).length)
        .map(([id, [label]]) => option(id, label, draft.profile)).join('')}</select></label>
      <label>صفحة البداية<select data-wk-start>${Array.from(allowed).filter(startable)
        .map(id => option(id, title(id), draft.start)).join('')}</select></label>
      <label class="wk-single"><input type="checkbox" data-wk-single ${draft.single ? 'checked' : ''}>فتح مجموعة واحدة</label>
      <small>يغيّر الملف ترتيب الاختصارات دون تعديل صلاحياتك. يمكن سحب المقبض أو استخدام السهمين لترتيب المثبّتة.</small>
      <div data-wk-pins></div>
      <div class="wk-end"><button type="button" data-wk-save>حفظ</button><button type="button" data-wk-cancel>رجوع</button></div>`
    paintOrder()
  }
  function paintOrder() {
    slot.querySelector('[data-wk-pins]').innerHTML = draft.pins.map((id, i) => `
      <div class="wk-pin" data-wk-id="${E(id)}">
        <span class="wk-grip" aria-hidden="true">${icon('dots-six-vertical')}</span>
        <span>${E(title(id))}</span>
        <button type="button" data-wk-up aria-label="رفع ${E(title(id))}" ${i ? '' : 'disabled'}>${icon('caret-up')}</button>
        <button type="button" data-wk-down aria-label="خفض ${E(title(id))}" ${i + 1 === draft.pins.length ? 'disabled' : ''}>${icon('caret-down')}</button>
      </div>`).join('')
  }
  function move(id, to) {
    const from = draft.pins.indexOf(id)
    if (from < 0 || from === to || to < 0 || to >= draft.pins.length) return
    draft.pins.splice(from, 1)
    draft.pins.splice(to, 0, id)
    paintOrder()
    const row = slot.querySelectorAll('.wk-pin')[to]
    const button = row.querySelector(to < from ? '[data-wk-up]' : '[data-wk-down]')
    ;(button.disabled ? row.querySelector('button:enabled') : button).focus()
    notify(`${title(id)} في الموضع ${to + 1} من ${draft.pins.length}. يلزم الحفظ لاعتماد الترتيب.`,{kind:'info'})
  }
  slot.addEventListener('pointerdown', event => {
    const grip = event.target.closest('.wk-grip')
    if (!grip || event.button !== 0 || !event.isPrimary) return
    const row = grip.parentElement
    grip.setPointerCapture(event.pointerId)
    row.classList.add('wk-drag')
    let target
    grip.onpointermove = e => {
      target?.classList.remove('wk-drop')
      target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wk-pin')
      if (target !== row) target?.classList.add('wk-drop')
    }
    grip.onlostpointercapture = () => {
      row.classList.remove('wk-drag')
      target?.classList.remove('wk-drop')
      grip.onpointermove = grip.onlostpointercapture = grip.onpointerup = null
    }
    grip.onpointerup = () => {
      if (draft && target) move(row.dataset.wkId, draft.pins.indexOf(target.dataset.wkId))
    }
  })
  slot.addEventListener('change', e => {
    if (!draft) return
    const el = e.target
    if (el.matches('[data-wk-profile]')) {
      const profile = el.value, priority = available(profile, allowed)
      const prior = profile === prefs.profile ? prefs : saved?.layouts?.[profile]
      const start = allowed.has(prior?.start) && startable(prior.start) ? prior.start : priority[0] || prefs.start
      draft = { profile, start, single: true, pins: pick(Array.isArray(prior?.pins) ? prior.pins : priority, allowed) }
      editor()
      slot.querySelector('[data-wk-profile]').focus()
    } else if (el.matches('[data-wk-start]')) draft.start = el.value
    else if (el.matches('[data-wk-single]')) draft.single = el.checked
  })
  slot.addEventListener('click', e => {
    const button = e.target.closest('button')
    if (!button || button.dataset.action === 'route') return
    if (button.dataset.wkMode) {
      if (draft) return
      recentMode = button.dataset.wkMode === 'recent'
      paint()
      slot.querySelector('[aria-pressed="true"]').focus()
      return
    }
    if (button.matches('[data-wk-edit]') && !draft) {
      draft = { ...prefs, pins: prefs.pins.slice() }
      paint()
      slot.querySelector('[data-wk-profile]').focus()
      return
    }
    if (!draft) return
    const row = button.closest('.wk-pin')
    if (row) {
      const id = row.dataset.wkId
      move(id, draft.pins.indexOf(id) + (button.hasAttribute('data-wk-up') ? -1 : 1))
      return
    }
    if (button.matches('[data-wk-save]')) {
      if (!save(draft)) return
      recentMode = false
      reveal(true)
      mobileTabs()
      notify('حُفظ ترتيبك. ستظهر صفحة البداية عند فتح اللوحة دون رابط قسم محدّد.')
    }
    draft = null
    paint()
    slot.querySelector('[data-wk-edit]').focus()
  })
  pin.addEventListener('click', () => {
    if (draft || !allowed.has(active) || active === 'home') return
    const has = prefs.pins.includes(active)
    if (!has && prefs.pins.length >= 5) return notify('ثبّتّ خمسة أقسام. يلزم إلغاء تثبيت أحدها أولًا.',{kind:'info'})
    const pins = has ? prefs.pins.filter(id => id !== active) : [...prefs.pins, active]
    if (!save({ ...prefs, pins })) return
    recentMode = false
    paint()
    notify(has ? 'أُلغي التثبيت.' : 'تم تثبيت القسم.')
  })
  for (const button of groups) button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'false'
    if (prefs.single && open) for (const other of groups) if (other !== button) expand(other, false)
    expand(button, open)
    button.scrollIntoView({ block: 'nearest' })
  })
  restrict()
  remember()
  reveal()
  paint()
  mobileTabs()
  sight()
  // Keep the active group and shortcuts aligned even if a capability disappears after login.
  const watcher = new MutationObserver(changes => {
    const changed = current() !== active
    if (!changed && !changes.some(c => ['hidden', 'data-routes'].includes(c.attributeName) && c.target.matches('.nav-item'))) return
    active = current()
    draft = null
    restrict()
    if (changed) remember()
    reveal()
    paint()
    mobileTabs()
    // After the new section is laid out: asked in the middle of its building, the menu's height costs that of the page too.
    if (changed) requestAnimationFrame(sight)
  })
  watcher.observe(rail.querySelector('nav'), { subtree: true, attributes: true, attributeFilter: ['aria-current', 'href', 'hidden', 'data-routes'] })
  return () => watcher.disconnect()
}
