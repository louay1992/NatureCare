// Home controls only affect the current operator's presentation. They grant no routes or permissions.
import {escapeHTML as E, number as N, money as M, resultTone} from './console-model.js';
import {workProfile} from './console-daily-nav.js';
import {paintTrends} from './console-charts.js';

const reports = new WeakMap();
const today = () => new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Damascus'});
const valid = n => (typeof n === 'number' || typeof n === 'string' && n.trim() !== '') && Number.isFinite(Number(n));

export function revenueStrip(report) {
  const sums = report?.totals;
  if (!sums || !valid(sums.revenue) || !valid(sums.qty) || !report.currency) return '';
  const profit = valid(sums.profit) && !Number(sums.missing) ? M(sums.profit,report.currency) : null;
  const amount = (label,value,tone) => `<span${tone === undefined ? '' : ` data-tone="${tone}"`}>${label}<bdi>${E(value)}</bdi></span>`;
  return `<div class="work-sales">
    ${amount('القطع المبيعة',N(sums.qty))}
    ${amount('صافي إيراد الشركة',M(sums.revenue,report.currency))}
    ${amount('ربح بعد التكاليف المرتبطة',profit ?? 'بيانات ناقصة',profit == null ? '' : resultTone(sums.profit))}
    <button type="button" class="button text" data-action="route" data-value="profitability">تقرير الربحية</button>
    <small>حسب التسليم اليوم بتوقيت دمشق · نتيجة مؤقتة قبل المصاريف غير الموزعة</small>
  </div>`;
}

async function paintRevenue(root,state,backend,canRead) {
  const slot = root.querySelector('[data-work-sales]');
  const session = state.user, data = state.data, day = today();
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

export function mountWorkHome(state,backend,canRead) {
  if (!state.user || state.route !== 'home' || state.scoped) return;
  const root = document.querySelector('.home-workspace');
  if (!root) return;
  // The graph pair is repainted independently of the rest of the page, including its action queue.
  const source = root.querySelector('[data-today-slot]');
  const pair = root.querySelector('[data-work-graphs]');
  if (!source || !pair) return;
  pair.replaceChildren(...source.querySelectorAll(':scope > .nc-home-line, :scope > .split-panel'));
  if (root.dataset.workReady) return;
  root.dataset.workReady = '1';
  const base = 'naturecare-console-appearance:' + state.user.id;
  const profile = workProfile(base);
  const key = base + ':home:' + profile;
  const pref = preference(key, ['management','finance'].includes(profile) ? 'management' : 'operations');
  const controls = root.querySelector('[data-work-controls]');
  const actions = root.querySelector('.action-home');
  const recent = root.querySelector('.nc-open-orders');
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
    pair.hidden = trends.hidden = !show;
    finance.hidden = operations || !canRead('profitability') || !!state.error || !state.loaded;
    if (operations) pair.before(actions);
    else (recent || pair).after(actions);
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
  finance.addEventListener('click',event => {
    if (!event.target.closest('[data-work-retry]')) return;
    reports.delete(state.data);
    delete finance.dataset.day;
    void paintRevenue(root,state,backend,canRead);
  });
  apply();
}
