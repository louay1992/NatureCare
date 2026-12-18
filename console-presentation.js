// Presentation only. Access to sections, links, actions and data still comes from the console.
import { escapeHTML as E, number as N } from './console-model.js'

const sets = [
  ['اليوم', 'home'],
  ['الطلبات والتوصيل', 'orders coverage shipping'],
  ['المنتجات والمخزون', 'catalogue stock wait-supply invoices transfers peer-stock'],
  ['الفرق والكباتن', 'teams leadership followups decisions rounds versions incentives incentive-settings'],
  [
    'المالية',
    'finance financial-statements pickups rewards custody-reconciliation captain-requests peer-cash profitability telecom',
  ],
  ['النمو', 'goals my-goals points investments ad-funding'],
  ['النظام', 'staff settings activity diagnostics training'],
]
const styles = [
  ['modern', 'عصري', 'sun'],
  ['minimal', 'بسيط', 'squares-four'],
  ['dark', 'ليلي', 'moon'],
  ['glass', 'زجاجي', 'stack'],
]
const scheme = (v) => (styles.some(([id]) => id === v) ? v : 'modern')
export const bloom = () => '<span aria-hidden="true" class="nc-bloom">' + '<i></i>'.repeat(8) + '</span>'

export function organize(routes) {
  const remaining = new Map(routes.map((row) => [row[0], row]))
  const result = []
  for (const [label, ids] of sets) {
    const rows = []
    for (const id of ids.split(' ').flatMap(key => key === 'settings' ? [key, 'backups'] : [key])) {
      if (!remaining.has(id)) continue
      rows.push(remaining.get(id))
      remaining.delete(id)
    }
    if (rows.length) result.push([label, rows])
  }
  if (remaining.size) result.push(['أقسام أخرى', [...remaining.values()]])
  return result
}

export function navigation(routes, active, count, icon) {
  const rows = organize(routes)
  const favorites = '<div class="nc-faves" data-nc-faves hidden></div>'
  return rows
    .map(([title, items], n) => {
      const label =
        items.length === 1 && items[0][0] === 'home'
          ? ''
          : `<button class="nav-group nc-section" type="button" aria-controls="nc-group-${n}" aria-expanded="true" data-nc-group>${title}${icon('caret-down')}</button>`
      return (
        (n === 0 && label ? favorites : '') +
        label +
        `<div id="nc-group-${n}" class="nc-links">${items
          .map(
            ([id, text, i]) =>
              `<a href="/console#${E(id)}" class="nav-item ${id === active ? 'selected' : ''}" data-tip="${E(text)}" ${id === active ? 'aria-current="page"' : ''}>${icon(i)}<span>${E(id === 'home' ? 'نظرة اليوم' : text)}</span>${id === 'home' && count ? `<b>${N(count)}</b>` : ''}</a>`,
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
    <p>يُحترم إعداد تقليل الحركة في جهازك تلقائياً.</p>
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

export function setupRail(storageKey, notify, icon) {
  const rail = document.getElementById('sidebar')
  if (!rail || !rail.querySelector('.nav-item')) return
  const byId = new Map(Array.from(rail.querySelectorAll('.nav-item'), (a) => [a.hash.slice(1), a]))
  const slot = rail.querySelector('[data-nc-faves]')
  const pin = rail.querySelector('[data-nc-pin]')
  const key = storageKey + ':pins'
  let pinned = ['orders', 'catalogue', 'teams']
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(saved)) pinned = saved
  } catch {}
  pinned = [...new Set(pinned.filter((id) => byId.has(id) && id !== 'home'))].slice(0, 5)
  function current() {
    return rail.querySelector('.nav-item[aria-current="page"]')?.hash.slice(1)
  }
  function paint() {
    const id = current(),
      has = pinned.includes(id)
    slot.hidden = pinned.length === 0
    slot.replaceChildren()
    if (pinned.length) {
      const label = document.createElement('p')
      label.textContent = 'المثبّتة'
      slot.append(label)
    }
    for (const item of pinned) {
      const source = byId.get(item)
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.action = 'route'
      b.dataset.value = item
      b.append(source.querySelector('svg').cloneNode(true), source.querySelector('span').cloneNode(true))
      slot.append(b)
    }
    pin.hidden = !id || id === 'home'
    const title = has ? 'إلغاء تثبيت القسم' : 'تثبيت القسم'
    pin.innerHTML = icon('star-four') + '<span>' + title + '</span>'
    pin.setAttribute('aria-label', title)
    pin.setAttribute('aria-pressed', String(has))
  }
  pin.addEventListener('click', () => {
    const id = current()
    if (!id || !byId.has(id) || id === 'home') return
    const has = pinned.includes(id)
    if (!has && pinned.length >= 5) {
      notify('ثبّتّ خمسة أقسام. ألغِ تثبيت أحدها أولاً.')
      return
    }
    const next = has ? pinned.filter((k) => k !== id) : [...pinned, id]
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      notify('تعذّر حفظ التثبيت على هذا الجهاز.')
      return
    }
    pinned = next
    paint()
    notify(has ? 'أُلغي التثبيت.' : 'تم تثبيت القسم.')
  })
  rail.addEventListener('click', (e) => {
    const button = e.target.closest('[data-nc-group]')
    if (!button) return
    const block = button.nextElementSibling
    block.classList.toggle('nc-folded')
    button.setAttribute('aria-expanded', String(!block.classList.contains('nc-folded')))
  })
  // Observe only the selected destination, never the main content or user data.
  let last = current()
  const watcher = new MutationObserver(() => {
    if (current() === last) return
    last = current()
    const active = byId.get(current())
    if (active?.parentElement.classList.contains('nc-folded')) {
      active.parentElement.classList.remove('nc-folded')
      active.parentElement.previousElementSibling?.setAttribute('aria-expanded', 'true')
    }
    paint()
  })
  watcher.observe(rail.querySelector('nav'), {
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-current'],
  })
  paint()
  return () => watcher.disconnect()
}

// A section arriving (docs/motion-map.ar.md §6): a fade for a peer (a tab, a sidebar link, a typed address), a step for
// a move in (an indicator, a shortcut: from the left in right-to-left) or through the history (Back from the right,
// Forward from the left). Only the page fades and only its title moves: a transform on #page would also move the fixed
// toolbars. The console's one ease-out, read from the page (console.css --ease-out), with its value as the fallback.
const routeEase = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'cubic-bezier(.16,1,.3,1)'
let arriving = null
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
  for (const a of target.getAnimations()) if (a.id === 'nc-route') a.cancel()
  const timing = { id: 'nc-route', duration: kind === 'fade' ? 180 : 280, easing: routeEase() }
  target.animate([{ opacity: 0.3 }, { opacity: 1 }], timing)
  arriving = { x: kind === 'back' ? 12 : kind === 'forward' ? -12 : 0, timing, at: performance.now() }
  continueSection()
}

// The page was drawn again while it was arriving (its data landed): the new title continues the same move from where
// the old one was, so the slide is never cut short.
export function continueSection() {
  if (!arriving || !arriving.x) return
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
const plain = (v) =>
  searchDigits(v)
    .normalize('NFKC')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u065fـ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
export function orderShortcut(query, areas) {
  const text = plain(query)
  if (/^(?:طلبات |الطلبات )?بانتظار الاسناد$/.test(text))
    return {
      title: 'طلبات بانتظار الإسناد',
      subtitle: 'فتح قائمة الطلبات غير المسندة',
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
