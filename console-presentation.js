// Presentation only. Access to sections, links, actions and data still comes from the console.
import { SECTION_TABS, escapeHTML as E, number as N } from './console-model.js'

const sets = [
  ['اليوم', 'home'],
  ['الطلبات والتوصيل', 'orders coverage shipping'],
  ['المنتجات والمخزون', 'catalogue stock wait-supply invoices transfers peer-stock'],
  ['الفرق والمستخدمون', 'teams leadership staff'],
  ['الكباتن', 'followups decisions rounds versions incentives incentive-settings'],
  [
    'المالية',
    'finance financial-statements tsa pickups rewards custody-reconciliation captain-requests peer-cash profitability',
  ],
  ['الخدمات والنمو', 'telecom goals my-goals points investments ad-funding'],
  ['النظام', 'settings downloads intros activity diagnostics training'],
]
const styles = [
  ['modern', 'عصري', 'sun'],
  ['minimal', 'بسيط', 'squares-four'],
  ['dark', 'ليلي', 'moon'],
  ['glass', 'زجاجي', 'stack'],
]
const scheme = (v) => (styles.some(([id]) => id === v) ? v : 'modern')
export const bloom = () => '<span aria-hidden="true" class="nc-bloom">' + '<i></i>'.repeat(8) + '</span>'
/**
 * The last task of a queue is done: the flower opens once in the empty list, and stands there until a task comes back.
 *  · tasksLeft(queue, n): what the whole queue holds now, without filters; null while it is not known.
 *  · queueMark(queue, symbol): what its empty list shows. The section's own icon, unless this session saw the queue end. A
 *    page drawn again while the flower opens goes on from where it is, and one opened later finds it open.
 */
const OPENING = 700,
  queues = new Map()
export function tasksLeft(queue, n) {
  if (n == null) return
  if (Number(n) > 0) queues.set(queue, { open: 0, busy: true })
  else if (queues.has(queue)) queues.get(queue).busy = false
}
export function queueMark(queue, symbol) {
  const q = queues.get(queue)
  if (!q || q.busy) return symbol
  q.open ||= performance.now()
  const past = Math.round(performance.now() - q.open)
  return `<span aria-hidden="true" class="nc-bloom nc-ended"${past > OPENING ? ' data-still' : ` style="--past:-${past}ms"`}>${Array.from({ length: 8 }, (_, i) => `<i style="--turn:${i}"></i>`).join('')}</span>`
}
export const forgetQueues = () => queues.clear()

export function organize(routes) {
  const remaining = new Map(routes.map((row) => [row[0], row]))
  const result = []
  for (const [label, ids] of sets) {
    const rows = []
    for (const id of ids.split(' ').flatMap(key => key === 'settings' ? [key, 'backups', 'nature-ai'] : [key])) {
      if (!remaining.has(id)) continue
      rows.push(remaining.get(id))
      remaining.delete(id)
    }
    if (rows.length) result.push([label, rows])
  }
  if (remaining.size) result.push(['أقسام أخرى', [...remaining.values()]])
  return result
}

/** The tabs a section shares its entry with, of those the account may open: [[section, name]…]; none when it stands alone. */
export function sectionTabs(routes, id) {
  const tabs = SECTION_TABS.find(([, , all]) => all.some(([key]) => key === id))?.[2] || []
  const open = tabs.filter(([key]) => routes.some(([route]) => route === key))
  return open.length > 1 ? open : []
}

/** The entry of the menu a section stands in: where it leads, its name, its icon and the sections behind it. */
export function menuEntry(routes, id, active) {
  const tabs = sectionTabs(routes, id).map(([key]) => key)
  if (!tabs.length) {
    const [, title, icon] = routes.find(([key]) => key === id)
    return { id, title, icon, routes: [id] }
  }
  const [title, icon] = SECTION_TABS.find(([, , all]) => all.some(([key]) => key === id))
  return { id: tabs.includes(active) ? active : tabs[0], title, icon, routes: tabs }
}

/** The sections of one entry as tabs above the page: plain links, so each opens in a tab of the browser too. */
export function sectionStrip(routes, active) {
  const tabs = sectionTabs(routes, active)
  return `<nav id="section-tabs" class="section-tabs" data-routes="${E(tabs.map(([id]) => id).join(' '))}" aria-label="${
    tabs.length ? `أقسام «${E(menuEntry(routes, active).title)}»` : 'الأقسام المرتبطة'
  }"${tabs.length ? '' : ' hidden'}>${tabs
    .map(([id, name]) => `<a class="section-tab" href="/console#${E(id)}"${id === active ? ' aria-current="page"' : ''}>${E(name)}</a>`)
    .join('')}</nav>`
}

/** The entries of the menu under their titles, as an account that may open `routes` sees them: [[title, [entry…]]…]. */
export function menuGroups(routes, active) {
  // An entry stands where its first section stood.
  return organize(routes)
    .map(([title, items]) => [
      title,
      items.filter(([id]) => (sectionTabs(routes, id)[0]?.[0] || id) === id).map(([id]) => menuEntry(routes, id, active)),
    ])
    .filter(([, items]) => items.length)
}

export function navigation(routes, active, count, icon) {
  const rows = menuGroups(routes, active)
  const favorites = '<div class="nc-faves" data-nc-faves hidden></div>'
  return rows
    .map(([title, items], n) => {
      const label =
        items.length === 1 && items[0].id === 'home'
          ? ''
          : `<button class="nav-group nc-section" type="button" aria-controls="nc-group-${n}" aria-expanded="true" data-nc-group>${title}${icon('caret-down')}</button>`
      return (
        (n === 0 && label ? favorites : '') +
        label +
        `<div id="nc-group-${n}" class="nc-links">${items
          .map(
            ({ id, title: text, icon: i, routes: all }) =>
              `<a href="/console#${E(id)}" class="nav-item ${id === active ? 'selected' : ''}" data-routes="${E(all.join(' '))}" data-tip="${E(text)}" ${id === active ? 'aria-current="page"' : ''}>${icon(i)}<span>${E(text)}</span>${id === 'home' && count ? `<b>${N(count)}</b>` : ''}</a>`,
          )
          .join('')}</div>` +
        (label ? '' : favorites)
      )
    })
    .join('')
}

export function presentationForm(p, icon) {
  const list = (name, choices) =>
    choices
      .map(
        ([v, label]) =>
          `<label class="preference-option ${v}"><input type="radio" name="${name}" value="${v}" ${p[name] === v ? 'checked' : ''}>${label}</label>`,
      )
      .join('')
  return `<div class="sheet-body nc-custom">
    <fieldset class="preference-group"><legend>المظهر</legend><div class="nc-styles">${styles
      .map(
        ([key, name, i]) =>
          `<label class="nc-style nc-${key}"><input type="radio" name="style" value="${key}" ${scheme(p.style) === key ? 'checked' : ''}>
      <span class="nc-mini" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span>${icon(i)}${name}</span></label>`,
      )
      .join('')}</div></fieldset>
    <div class="nc-preview"><span>${bloom()}<b>NatureCare</b></span><small>شاهد التغييرات قبل تطبيقها</small></div>
    <fieldset class="preference-group"><legend>لون الهوية</legend>${list('accent', [
      ['forest', 'أخضر NatureCare'],
      ['olive', 'زيتوني هادئ'],
      ['slate', 'رمادي عميق'],
    ])}</fieldset>
    <fieldset class="preference-group"><legend>حجم النص</legend>${list('text', [
      ['normal', 'قياسي'],
      ['large', 'أكبر للقراءة'],
    ])}</fieldset>
    <fieldset class="preference-group"><legend>كثافة العرض</legend>${list('density', [
      ['comfortable', 'مسافات مريحة'],
      ['compact', 'عرض مضغوط'],
    ])}</fieldset>
    <label class="nc-motion"><input type="checkbox" name="motion" value="reduce" ${p.motion === 'reduce' ? 'checked' : ''}>تقليل الحركة</label>
    <p>يُحترم إعداد تقليل الحركة في جهازك تلقائيًا.</p>
    <span role="alert" data-nc-save-error></span>
  </div>`
}

export function readStyle(p) {
  return {
    style: scheme(p?.style),
    motion: p?.motion === 'reduce' ? 'reduce' : 'auto',
    density: p?.density === 'compact' ? 'compact' : 'comfortable',
    text: p?.text === 'large' ? 'large' : 'normal',
    accent: ['forest', 'olive', 'slate'].includes(p?.accent) ? p.accent : 'forest',
  }
}

export function applyStyle(p) {
  const v = readStyle(p)
  const root = document.documentElement.dataset
  root.ncStyle = v.style
  root.ncDensity = v.density
  root.ncMotion = v.motion
  // The rules and helpers written for :root[data-motion=reduced] (console.css and the section modules) follow the same
  // setting; the attribute is removed again when motion is back on.
  if (v.motion === 'reduce') root.motion = 'reduced'
  else delete root.motion
  root.accent = v.accent
  root.type = v.text
  document.querySelector('.workspace')?.classList.toggle('compact', v.density === 'compact')
  return v
}

export { setupRail, paintSections } from './console-daily-nav.js'

// A section arriving (docs/motion-map.ar.md §6): a fade for a peer (a tab, a sidebar link, a typed address), a step for
// a move in (an indicator, a shortcut: from the left in right-to-left) or through the history (Back from the right,
// Forward from the left). Only the page fades and only its title moves: a transform on #page would also move the fixed
// toolbars. The console's one ease-out, read from the page (console.css --ease-out), with its value as the fallback.
// Read once, as the console opens: asked while a section is being built, it has the browser style all of it first.
let ease = ''
const routeEase = () =>
  (ease ||= getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'cubic-bezier(.16,1,.3,1)')
globalThis.addEventListener?.('load', () => routeEase(), { once: true })
let arriving = null, fading = null
const shown = () => document.getElementById('main')?.dataset.route
export function enterSection(kind = 'fade') {
  const target = document.getElementById('page')
  arriving = null
  if (
    !target ||
    document.documentElement.dataset.ncMotion === 'reduce' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  if (typeof target.animate !== 'function') return
  // Kept, not asked of the page: that question lays the whole new section out before it is finished.
  fading?.cancel()
  const timing = { id: 'nc-route', duration: kind === 'fade' ? 180 : 280, easing: routeEase() }
  fading = target.animate([{ opacity: 0.3 }, { opacity: 1 }], timing)
  arriving = { x: kind === 'back' ? 12 : kind === 'forward' ? -12 : 0, timing, at: performance.now(), route: shown() }
  continueSection()
}

// The page was drawn again while it was arriving (its data landed): the new title continues the same move from where
// the old one was, so the slide is never cut short.
export function continueSection() {
  // The title of the section after it is not its own: that one arrives by its own move.
  if (!arriving || !arriving.x || arriving.route !== shown()) return
  const elapsed = performance.now() - arriving.at
  if (elapsed >= arriving.timing.duration) {
    arriving = null
    return
  }
  const title = document.getElementById('page')?.querySelector('h1')
  if (!title || typeof title.animate !== 'function') return
  title.animate([{ transform: 'translateX(' + arriving.x + 'px)' }, { transform: 'none' }], {
    ...arriving.timing,
    id: 'nc-route-title',
    delay: -elapsed,
  })
}

// Interpret exact phrases only. Never drop an unknown or ambiguous area from a query.
export const searchDigits = (value) => String(value).replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16))
export const plain = (v) =>
  searchDigits(v)
    .normalize('NFKC')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u065fـ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
export function orderShortcut(query, areas) {
  const text = plain(query)
  if (/^(?:طلبات |الطلبات )?(?:بلا كابتن|بانتظار الاسناد)$/.test(text))
    return {
      title: 'طلبات بلا كابتن',
      subtitle: 'طلبات جديدة لم يُسنَد لها كابتن',
      filters: { statuses: ['waiting'] },
    }
  const match = /^(?:(?:ال)?طلبات )?(?:ال)?متاخر(?:ة|ه)(?: في (.+))?$/.exec(text)
  const before = /^(?:ال)?طلبات (.+) (?:ال)?متاخر(?:ة|ه)$/.exec(text)
  if (!match && !before) return null
  const name = match?.[1] || before?.[1]
  const candidates = name ? areas.filter((a) => a.id && a.name && plain(a.name) === name) : []
  if (name && candidates.length !== 1) return null
  const area = candidates[0]
  return {
    title: 'الطلبات المتأخرة' + (area ? ' · ' + area.name : ''),
    subtitle: 'طلبات مفتوحة لم تتغيّر حالتها منذ أكثر من 24 ساعة',
    filters: { stale: true, ...(area ? { area: area.id } : {}) },
  }
}
