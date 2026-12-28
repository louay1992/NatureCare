// Home controls only affect the current operator's presentation. They grant no routes or permissions.
import {escapeHTML as E, number as N, money as M, resultTone, dayKey} from './console-model.js';
import {workProfile} from './console-daily-nav.js';
import {paintTrends} from './console-charts.js';
import {icon} from './console-views.js';
import {phone} from './console-shell.js';

const reports = new WeakMap();
const valid = n => (typeof n === 'number' || typeof n === 'string' && n.trim() !== '') && Number.isFinite(Number(n));

export function revenueStrip(report) {
  const sums = report?.totals;
  if (!sums || !valid(sums.revenue) || !valid(sums.qty) || !report.currency) return '';
  const profit = valid(sums.profit) && !Number(sums.missing) ? M(sums.profit,report.currency) : null;
  const amount = (label,value,tone) => `<span${tone === undefined ? '' : ` data-tone="${tone}"`}>${label}<bdi>${E(value)}</bdi></span>`;
  return `<div class="work-sales">
    ${amount('قطع مبيعة اليوم',N(sums.qty))}
    ${amount('إيراد الشركة',M(sums.revenue,report.currency))}
    ${amount('ربح بعد التكاليف',profit ?? 'بيانات ناقصة',profit == null ? '' : resultTone(sums.profit))}
    <div><button type="button" class="button text" data-action="route" data-value="profitability">تقرير الربحية</button><details class="info-tip"><summary aria-label="عن مبيعات اليوم">${icon('info')}</summary><p>حسب التسليم اليوم بتوقيت دمشق: صافي إيراد الشركة، والربح بعد التكاليف المرتبطة. نتيجة مؤقتة قبل المصاريف غير الموزعة.</p></details></div>
  </div>`;
}

async function paintRevenue(root,state,backend,canRead) {
  const slot = root.querySelector('[data-work-sales]');
  const session = state.user, data = state.data, day = dayKey();
  if (!slot || slot.hidden || !state.loaded || state.loading || state.error || !canRead('profitability')) return;
  let entry = reports.get(data);
  if (!entry || entry.day !== day || entry.session !== session) {
    // All totals come from the same existing report. working_orders is a bounded history, never a daily total.
    const request = Promise.resolve().then(() => backend.rpc('admin_profitability_report',{
      p:{from:day,to:day,date_basis:'delivered',limit:1}
    })).then(revenueStrip).catch(() => '');
    entry = {request,day,session};
    reports.set(data,entry);
  }
  if (slot.dataset.day === day) return;
  slot.dataset.day = day;
  slot.setAttribute('aria-busy','true');
  slot.textContent = 'جارٍ قراءة مبيعات اليوم…';
  const content = await entry.request;
  if (!slot.isConnected || state.user !== session || state.data !== data || state.route !== 'home' ||
      reports.get(data) !== entry || state.scoped || !canRead('profitability')) return;
  slot.setAttribute('aria-busy','false');
  slot.innerHTML = content || '<span>تعذّر تحميل مبيعات اليوم والربح.</span> <button type="button" class="button text" data-work-retry>إعادة المحاولة</button>';
}

function preference(key,initial) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    return {mode:['management','operations'].includes(saved.mode) ? saved.mode : initial,
      management:saved.management !== false, operations:saved.operations === true};
  } catch { return {mode:initial,management:true,operations:false}; }
}

// The day's sales stand in the row of the controls; on a phone they come after the chart, so that what needs the
// administration follows the numbers of today at once. The page keeps one order for the eye, the keyboard and the reader.
let placeSales = null;
if (typeof matchMedia === 'function') matchMedia('(max-width:760px)').addEventListener('change',() => placeSales?.());

export function mountWorkHome(state,backend,canRead) {
  if (!state.user || state.route !== 'home' || state.scoped) return;
  const root = document.querySelector('.home-workspace');
  if (!root) return;
  // The graph pair is repainted independently of the rest of the page, including its action queue.
  const source = root.querySelector('[data-today-slot]');
  const pair = root.querySelector('[data-work-graphs]');
  const split = root.querySelector('[data-work-split]');
  if (!source || !pair || !split) return;
  pair.replaceChildren(...source.querySelectorAll(':scope > .nc-home-line'));
  split.replaceChildren(...source.querySelectorAll(':scope > .split-panel'));
  // A long list leaves room beside it, and so does a page with neither a chart nor an order: the rest of the page stands
  // there. The list is measured as the page is drawn, never while it is read.
  const main = root.querySelector('.home-main'), lower = root.querySelector('.home-lower');
  root.dataset.workLong ??= String(root.querySelectorAll('.attention-group>:is(.attention-row,.attention-wait):not([data-rest])').length > 6);
  const bare = state.trends.result && !pair.childElementCount && !main.querySelector('.nc-open-orders');
  const place = root.dataset.workLong === 'true' || bare ? main : root;
  if (lower.parentElement !== place) place.append(lower);
  if (root.dataset.workReady) return;
  root.dataset.workReady = '1';
  const base = 'naturecare-console-appearance:' + state.user.id;
  const profile = workProfile(base);
  const key = base + ':home:' + profile;
  const pref = preference(key, ['management','finance'].includes(profile) ? 'management' : 'operations');
  const controls = root.querySelector('[data-work-controls]');
  const actions = root.querySelector('.action-home');
  const trends = root.querySelector('[data-trends-slot]');
  const finance = root.querySelector('[data-work-sales]');
  const toggle = root.querySelector('[data-work-toggle]');
  function apply() {
    const operations = pref.mode === 'operations';
    const show = pref[pref.mode];
    root.dataset.homeMode = pref.mode;
    for (const button of controls.querySelectorAll('[data-work-mode]')) {
      button.setAttribute('aria-pressed',String(pref.mode === button.dataset.workMode));
    }
    toggle.setAttribute('aria-expanded',String(show));
    toggle.querySelector('span').textContent = show ? 'طيّ الرسوم' : 'عرض الرسوم';
    pair.hidden = split.hidden = trends.hidden = !show;
    finance.hidden = operations || !canRead('profitability') || !!state.error || !state.loaded;
    if (!finance.hidden) void paintRevenue(root,state,backend,canRead);
    if (show) paintTrends(trends,state.trends);
  }
  controls.addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-work-urgent')) {
      const row = actions.querySelector('.attention-row.tone-red:not(.live-gone)');
      const target = row?.querySelector('button') || actions.querySelector('h2');
      target.focus({preventScroll:true});
      (row || target).scrollIntoView({block:'center'});
      return;
    }
    if (button.dataset.workMode) pref.mode = button.dataset.workMode;
    else if (button === toggle) pref[pref.mode] = !pref[pref.mode];
    else return;
    try { localStorage.setItem(key,JSON.stringify(pref)); } catch {}
    apply();
  });
  placeSales = () => { if (root.isConnected) (phone() ? pair : controls).after(finance); };
  finance.addEventListener('click',event => {
    if (!event.target.closest('[data-work-retry]')) return;
    reports.delete(state.data);
    delete finance.dataset.day;
    void paintRevenue(root,state,backend,canRead);
  });
  placeSales();
  apply();
}
