import { escapeHTML as E, number } from './console-model.js';
import { icon } from './console-views.js';
import { working } from './console-feedback.js';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
const monthFormat = new Intl.DateTimeFormat('ar-SY', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const count = value => E(number(value));
const amount = value => value == null ? '—' : `<bdi dir="ltr">${usd.format(value)}</bdi>`;
const modelPrice = model => model ? `لكل مليون توكن · إدخال ${amount(model.input_rate)} · إدخال مخزّن ${amount(model.cached_rate)} · إخراج ${amount(model.output_rate)}` : '';

function usageView(data) {
  const month = new Date(data.month + 'T00:00:00Z');
  const metrics = [
    ['التكلفة التقديرية', amount(data.estimated_usd)],
    ['استدعاءات الموديل', count(data.attempts)],
    ['توكنات الإدخال', count(data.input_tokens)],
    ['توكنات الإخراج', count(data.output_tokens)],
    ...(Number.isInteger(data.web_searches) ? [['عمليات البحث بالويب', count(data.web_searches)]] : []),
  ];
  return `<div class="ai-usage-period">
    <span>${E(Number.isNaN(+month) ? '' : monthFormat.format(month))}</span>
    <span>${count(data.attempts)} من ${count(data.limit)} استدعاء</span>
  </div>
  <progress aria-label="استخدام الحصة الشهرية" value="${Number(data.attempts)}" max="${Number(data.limit)}"></progress>
  <dl class="ai-usage-metrics">${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
  ${data.attempts ? `<p class="ai-usage-note">
    توكنات الإدخال المخزّنة ${count(data.cached_tokens)}${data.failed ? ` · استدعاءات لم تكتمل ${count(data.failed)}` : ''}
    ${data.measured < data.attempts ? ` · استدعاءات بانتظار بيانات التكلفة أو تعذّر قياسها ${count(data.attempts - data.measured)}` : ''}
  </p>` : '<p class="ai-usage-note">ما في استدعاءات مسجّلة بهالفترة.</p>'}
  ${data.by_model.length ? `<ul class="ai-usage-models" aria-label="الاستهلاك حسب الموديل">${data.by_model.map(row =>
    `<li><div><b dir="ltr">${E(row.label)}</b><span>${count(row.attempts)} استدعاء · ${count(row.input_tokens + row.output_tokens)} توكن${row.web_searches ? ` · ${count(row.web_searches)} بحث` : ''}</span></div>
      <strong>${amount(row.estimated_usd)}</strong></li>`).join('')}</ul>` : ''}
  <p class="ai-usage-note">التقدير حسب توكنات الوكيل ورسوم البحث المرصودة. الفترة حسب UTC.</p>`;
}

export function createAdminAiSettings({ view, request, allowed, back }) {
  view.innerHTML = `<button class="button text ai-back" type="button" data-ai-settings="back">${icon('arrow-right')}<span>رجوع للمحادثة</span></button>
    <h3 id="ai-settings-title" tabindex="-1">إعدادات الوكيل</h3>
    <p class="ai-settings-status" tabindex="-1" role="status"></p>
    <div class="ai-settings-content"></div>`;
  const heading = view.querySelector('h3');
  const status = view.querySelector('.ai-settings-status');
  const content = view.querySelector('.ai-settings-content');
  let active, data, previous = false;

  function render() {
    const chosen = data.models.find(model => model.id === data.selected);
    content.innerHTML = `<form class="ai-setting-card ai-model-form">
        <div class="ai-setting-head">
          <label for="ai-provider-model">موديل OpenAI</label>
          <span class="ai-provider-state${data.configured ? ' ready' : ''}">${data.configured ? 'مفتاح الخدمة مضبوط' : 'بانتظار ربط OpenAI'}</span>
        </div>
        <select id="ai-provider-model" name="model" dir="ltr" aria-describedby="ai-model-price">
          ${data.models.map(model => `<option value="${E(model.id)}"${model.id === data.selected ? ' selected' : ''}>${E(model.label)}</option>`).join('')}
        </select>
        <p id="ai-model-price" class="ai-usage-note">${modelPrice(chosen)}</p>
        <button class="button primary" type="submit" disabled>حفظ الموديل</button>
      </form>
      <section class="ai-setting-card ai-usage" aria-labelledby="ai-usage-title">
        <div class="ai-setting-head">
          <h4 id="ai-usage-title">استهلاك الوكيل</h4>
          <button type="button" class="icon-button ai-close" data-ai-settings="refresh" aria-label="تحديث الاستهلاك">${icon('arrows-clockwise')}</button>
        </div>
        <label for="ai-usage-month" class="sr-only">فترة الاستهلاك</label>
        <select id="ai-usage-month"><option value="current"${previous ? '' : ' selected'}>هذا الشهر</option><option value="previous"${previous ? ' selected' : ''}>الشهر الماضي</option></select>
        ${usageView(data)}
      </section>`;
  }

  async function load({ model, period = previous, restoreFocus = '' } = {}) {
    if (active || !allowed()) return;
    const controller = active = new AbortController();
    status.textContent = model ? 'عم ينحفظ اختيارك…' : 'عم نقرأ إعدادات الوكيل…';
    content.setAttribute('aria-busy', 'true');
    const free = working(model && content.querySelector('button[type="submit"]'));
    const controls = [...content.querySelectorAll('button, select')].filter(el => !el.disabled);
    controls.forEach(el => { el.disabled = true; });
    try {
      const next = await request(model ? { operation: 'set-model', model, previous: period } : { operation: 'settings', previous: period }, controller.signal);
      if (active !== controller || !allowed()) return;
      if (!Array.isArray(next?.models) || !Array.isArray(next.by_model)) throw Error('Usage unavailable');
      data = next;
      previous = period;
      render();
      status.textContent = model ? 'تم حفظ الموديل.' : '';
      if (model) status.focus({ preventScroll: true });
      else if (restoreFocus) view.querySelector(restoreFocus)?.focus({ preventScroll: true });
    } catch (error) {
      if (active !== controller || !allowed()) return;
      status.textContent = error?.code === 'invalid_model' ? 'الموديل المختار غير متاح.' :
        model ? 'تعذّر حفظ الموديل. جرّب مرة تانية.' : 'تعذّرت قراءة الاستهلاك. جرّب مرة تانية.';
      if (!data) content.innerHTML = `<button type="button" class="button secondary" data-ai-settings="refresh">${icon('arrows-clockwise')}إعادة المحاولة</button>`;
      else view.querySelector('#ai-usage-month').value = previous ? 'previous' : 'current';
      status.focus({ preventScroll: true });
    } finally {
      if (active === controller) {
        active = null;
        controls.forEach(el => { el.disabled = false; });
        content.removeAttribute('aria-busy');
      }
      free();
    }
  }

  view.addEventListener('change', event => {
    if (event.target.id === 'ai-usage-month') {
      void load({ period: event.target.value === 'previous', restoreFocus: '#ai-usage-month' });
    }
    if (event.target.id === 'ai-provider-model' && data) {
      const model = data.models.find(item => item.id === event.target.value);
      view.querySelector('#ai-model-price').innerHTML = modelPrice(model);
      view.querySelector('button[type="submit"]').disabled = !model || model.id === data.selected;
    }
  });
  view.addEventListener('submit', event => {
    event.preventDefault();
    const model = event.target.elements.model?.value;
    if (model && model !== data?.selected) void load({ model });
  });
  view.addEventListener('click', event => {
    const action = event.target.closest('[data-ai-settings]')?.dataset.aiSettings;
    if (action === 'back') back();
    if (action === 'refresh') void load({ restoreFocus: '[data-ai-settings="refresh"]' });
  });
  return {
    open() { view.hidden = false; heading.focus({ preventScroll: true }); void load(); },
    close() {
      active?.abort();
      active = data = null;
      previous = false;
      status.textContent = '';
      content.replaceChildren();
      content.removeAttribute('aria-busy');
      view.hidden = true;
    },
  };
}
