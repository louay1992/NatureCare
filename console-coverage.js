import {escapeHTML as E, money as M, lookup, areaReady, counted} from './console-model.js';
import {badge, button, icon} from './console-views.js';
import {sheetHead} from './console-views.js';
import {bandList, bandRow, changeShippingBands, paintShippingBandStarts, readShippingBands} from './console-shipping.js';

export const coverageMode = area => area?.fulfillment_mode === 'shipping' ? 'shipping' : 'delivery';
export const coverageLabel = mode => mode === 'shipping' ? 'شحن عبر شركة' : 'توصيل بكابتن';
const completeBands = tiers => Array.isArray(tiers) && tiers.length > 0 && tiers.at(-1).to == null;

function applicableBands(options, areaId, captain, company) {
  const rows = options.schedules.filter(row => row.captain_id === captain && row.company_id === company);
  return {
    exception: rows.find(row => areaId && row.area_id === areaId)?.tiers ?? [],
    inherited: rows.find(row => row.area_id == null)?.tiers ?? []
  };
}

export function coverageIssue(area, data, options) {
  if (!areaReady(area, data)) return 'تحتاج ربطًا';
  if (coverageMode(area) !== 'shipping') return '';
  if (!area.shipping_company_id || (options && !options.companies.some(c => c.id === area.shipping_company_id && c.active))) {
    return 'تحتاج شركة شحن';
  }
  if (options?.cash_enabled) {
    const bands = applicableBands(options, area.id, area.captain_id, area.shipping_company_id);
    if (!completeBands(bands.exception.length ? bands.exception : bands.inherited)) return 'تحتاج شرائح تحصيل';
  }
  return '';
}

function select(name, title, rows, selected) {
  return `<label class="field"><span>${E(title)}</span><select name="${name}" required><option value="">اختيار</option>
    ${rows.map(r => `<option value="${E(r.id)}" ${r.id === selected ? 'selected' : ''}>${E(r.name)}</option>`).join('')}</select></label>`;
}

function feeInput(name, label, value = '') {
  return `<label class="field"><span>${E(label)} (ل.س)</span><input name="${name}" type="number" step="0.01"
    min="0" max="9999999999.99" inputmode="decimal" value="${E(value)}" required></label>`;
}

function modeChoice(mode, selected, symbol) {
  return `<label class="coverage-mode"><input type="radio" name="fulfillment_mode" value="${mode}" ${selected === mode ? 'checked' : ''} required>
    ${icon(symbol)}<span>${coverageLabel(mode)}</span></label>`;
}

export const coverageWeek = [['6','السبت'],['7','الأحد'],['1','الاثنين'],['2','الثلاثاء'],['3','الأربعاء'],['4','الخميس'],['5','الجمعة']];

function routeFields(area) {
  const field = (key, title, size) => `<label class="field"><span>${title}</span>
    <input name="${key}" maxlength="${size}" value="${E(area?.[key] ?? '')}"></label>`;
  return `<div class="form-grid">${field('coverage_city','المدينة',80)}${field('coverage_route','المسار',80)}</div>
    <label class="check-field"><input type="checkbox" name="city_only" ${area?.city_only ? 'checked' : ''}>
      <span>التغطية ضمن هذه المدينة فقط</span></label>
    ${field('delivery_note','ملاحظات التسليم',240)}`;
}

function scheduleFields(area, companies) {
  return `<label class="field"><span>شركة التوصيل إن وجدت</span>
      <select name="delivery_partner_id"><option value="">دون شركة</option>
        ${companies.map(c=>`<option value="${E(c.id)}" ${area?.delivery_partner_id===c.id?'selected':''}>${E(c.name)}</option>`).join('')}
      </select></label>
    <fieldset><legend>أيام التوصيل</legend><div class="coverage-badges">
      ${coverageWeek.map(([v,label])=>`<label class="check-field"><input type="checkbox" name="delivery_days"
        value="${v}" ${area?.delivery_days?.includes(Number(v))?'checked':''}><span>${label}</span></label>`).join('')}
    </div><p class="coverage-hint">اترك الأيام فارغة إذا لم يتحدد الموعد.</p></fieldset>`;
}

export function coverageEditor(context, data) {
  const {options, area, bulk, province} = context;
  const selectedMode = area ? coverageMode(area) : '';
  const provinces = data.provinces.filter(p => p.active || p.id === area?.province_id);
  const captains = data.captains.filter(c => c.active && data.warehouses.some(w => w.id === c.warehouse_id))
    .map(c => ({id: c.id, name: c.name + ' · ' + lookup(data.warehouses, c.warehouse_id)}));
  const companies = options.companies.filter(c => c.active);
  const locations = bulk
    ? `<fieldset class="coverage-targets"><legend>المناطق المحددة</legend>${options.areas.filter(a => !province || a.province_id === province)
      .map(a => `<label class="check-field"><input type="checkbox" name="selected_area" value="${E(a.id)}">
      <span>${E(a.name)} · ${E(lookup(data.provinces, a.province_id))} · ${coverageLabel(coverageMode(a))}</span></label>`).join('')}
      </fieldset>`
    : `<div class="form-grid"><label class="field"><span>اسم المنطقة</span><input name="name" maxlength="60" required value="${E(area?.name ?? '')}"></label>
      ${select('province_id', 'المحافظة', provinces, area?.province_id ?? province)}</div>`;
  const title = bulk ? 'تعديل مجموعة مناطق' : area ? 'تعديل المنطقة' : 'منطقة جديدة';
  return sheetHead(title) + `<form id="editor" class="coverage-editor" data-kind="${bulk ? 'area-bulk' : 'area'}">
    <div class="sheet-body">
      ${locations}
      ${options.route_details && !bulk ? routeFields(area) : ''}
      <fieldset class="coverage-mode-picker"><legend>نوع التنفيذ</legend>
        ${modeChoice('delivery', selectedMode, 'map-pin')}${modeChoice('shipping', selectedMode, 'truck')}
      </fieldset>
      <fieldset class="coverage-fields" data-coverage-fields>
        <legend class="sr-only">الإسناد والأجور</legend>
        ${select('captain_id', 'الكابتن', captains, area?.captain_id)}
        <fieldset class="coverage-mode-fields" data-coverage-delivery>
          <legend class="sr-only">أجور التوصيل</legend>
          ${feeInput('delivery_fee', 'أجرة التوصيل على الزبون', selectedMode === 'delivery' ? area.delivery_fee : '')}
          ${options.route_details && !bulk ? scheduleFields(area, options.companies.filter(c=>c.active || c.id===area?.delivery_partner_id)) : ''}
        </fieldset>
        <fieldset class="coverage-mode-fields" data-coverage-shipping>
          <legend class="sr-only">شركة الشحن والأجور</legend>
          ${select('shipping_company_id', 'شركة الشحن', companies, area?.shipping_company_id)}
          ${companies.length ? '' : '<p class="form-error">تحتاج إلى شركة شحن فعّالة. <a href="/console#shipping" target="_blank" rel="noopener">فتح قسم الشحن</a></p>'}
          <div class="form-grid">
            ${feeInput('shipping_fee', 'أجرة الشحن', selectedMode === 'shipping' ? area.delivery_fee : '')}
            ${feeInput('officer_fee', 'أجر مسؤول الشحن (يُضاف على الزبون)', selectedMode === 'shipping' ? area.officer_fee : '')}
          </div>
          <div data-coverage-company-details></div>
          <section class="coverage-bands">
            <h3>رسوم التحصيل</h3>
            <p class="coverage-hint">تُضاف حسب قيمة المنتجات وأجرة الشحن عند الدفع النقدي. رسوم شام كاش المسبق صفر.</p>
            <div data-coverage-applied></div>
            <label class="check-field"><input type="checkbox" name="fee_override">
              <span>${bulk ? 'ضبط شرائح خاصة لكل منطقة مختارة' : 'استثناء لهذه المنطقة'}</span>
            </label>
            <fieldset data-coverage-exception>
              <legend class="sr-only">شرائح المنطقة</legend>
              <p class="coverage-hint">يلزم ترك نهاية الشريحة الأخيرة فارغة لتمتد «وما فوق».</p>
              <div class="ship-bands-edit" data-coverage-bands></div>
              ${button('إضافة شريحة', 'coverage-band-add', '', 'secondary', 'plus')}
            </fieldset>
          </section>
        </fieldset>
      </fieldset>
      ${bulk ? '' : `<label class="check-field"><input type="checkbox" name="active" ${area?.active === false ? '' : 'checked'}><span>المنطقة فعّالة</span></label>`}
      <div class="coverage-summary" data-coverage-summary role="status"></div>
      ${bulk || area ? '<p class="info-note">يسري الإعداد الجديد على الطلبات الجديدة. كل طلب منشأ يكمل ببياناته المحفوظة.</p>' : ''}
      ${bulk ? '<label class="check-field"><input name="confirm_areas" type="checkbox" required><span>أؤكد تطبيق الإعداد على المناطق المحددة</span></label>' : ''}
      <div id="form-error" class="form-error" role="alert" tabindex="-1"></div>
    </div>
    <footer class="sheet-footer">${button('رجوع', 'close', '', 'secondary')}
      <button type="submit" class="button primary">${icon('check')}<span>${bulk ? 'تطبيق على المناطق' : 'حفظ المنطقة'}</span></button>
    </footer>
  </form>`;
}

function toggle(fieldset, show) {
  fieldset.hidden = !show;
  fieldset.disabled = !show;
}

function paintSummary(form, context, data, mode) {
  const el = form.elements;
  const picked = new FormData(form).getAll('selected_area').length;
  const captain = data.captains.find(c => c.id === el.captain_id.value);
  const company = context.options.companies.find(c => c.id === el.shipping_company_id.value);
  const shipping = mode === 'shipping';
  const amount = shipping ? el.shipping_fee.value : el.delivery_fee.value;
  const terms = [mode && coverageLabel(mode), shipping && company?.name, captain?.name, amount !== '' && M(amount),
    shipping && el.officer_fee.value !== '' && 'أجر المسؤول ' + M(el.officer_fee.value),
    shipping && amount !== '' && 'على الزبون ' + M(Number(amount) + Number(el.officer_fee.value || 0))].filter(Boolean);
  const target = context.bulk ? counted(picked, 'منطقة', 'محدد')
    : [el.name.value.trim(), data.provinces.find(p => p.id === el.province_id.value)?.name].filter(Boolean).join(' · ');
  const summary = form.querySelector('[data-coverage-summary]');
  summary.textContent = [target, terms.join(' · ')].filter(Boolean).join(' — ');
  summary.hidden = !summary.textContent;
}

export function updateCoverageEditor(form, context, data, changed) {
  const el = form.elements;
  if (!context.bulk && context.options.route_details) {
    const only = context.options.shipping_only_provinces.includes(el.province_id.value);
    form.querySelector('[name=fulfillment_mode][value=delivery]').disabled = only;
    if (only) el.fulfillment_mode.value = 'shipping';
  }
  const mode = el.fulfillment_mode.value;
  const shipping = mode === 'shipping';
  if (changed === 'to') { paintShippingBandStarts(form); return; }
  if (['name','delivery_fee','shipping_fee','officer_fee'].includes(changed)) { paintSummary(form,context,data,mode); return; }
  toggle(form.querySelector('[data-coverage-fields]'), Boolean(mode));
  toggle(form.querySelector('[data-coverage-delivery]'), mode === 'delivery');
  toggle(form.querySelector('[data-coverage-shipping]'), shipping);
  el.captain_id.closest('label').querySelector('span').textContent = shipping ? 'الكابتن المسؤول عن الشحن' : 'كابتن المنطقة';
  if (context.bulk && changed === 'selected_area') el.confirm_areas.checked = false;
  if (shipping) {
    const captain = el.captain_id.value;
    const company = el.shipping_company_id.value;
    const {options, area, bulk} = context;
    const paired = Boolean(captain && company);
    const {exception, inherited} = applicableBands(options, area?.id, captain, company);
    const bands = form.querySelector('[data-coverage-bands]');
    const pair = captain + '|' + company;
    if (bands.dataset.pair !== pair) {
      bands.dataset.pair = pair;
      el.fee_override.checked = exception.length > 0;
      const tiers = exception.length ? exception : inherited.length ? inherited : [{from: 0, to: null, fee: null}];
      bands.innerHTML = tiers.map((tier, i) => bandRow(tier, i, 'coverage-band-remove')).join('');
    }
    el.fee_override.disabled = !paired;
    toggle(form.querySelector('[data-coverage-exception]'), paired && el.fee_override.checked);
    const applied = form.querySelector('[data-coverage-applied]');
    if (!paired) applied.textContent = 'يلزم اختيار الكابتن والشركة لعرض الشرائح.';
    else if (el.fee_override.checked) applied.textContent = 'ستُطبّق الشرائح أدناه على المنطقة عند الحفظ.';
    else if (bulk) applied.textContent = 'تستخدم كل منطقة شرائحها الموجودة أو شرائح الكابتن مع الشركة.';
    else if (inherited.length) applied.innerHTML = '<p class="coverage-hint">شرائح الكابتن مع الشركة</p>' + bandList(inherited);
    else applied.textContent = options.cash_enabled ? 'يلزم إضافة استثناء قبل تفعيل الشحن النقدي لهذه المنطقة.' : 'لا توجد شرائح لهذا الكابتن مع الشركة.';
    const deadline = options.deadlines.find(d => d.area_id === area?.id && d.captain_id === captain);
    const carrier = options.companies.find(c => c.id === company);
    form.querySelector('[data-coverage-company-details]').innerHTML = carrier && !bulk
      ? `<details class="coverage-company-details"><summary>مدد الشحن والتسوية</summary>
         <p>الاستلام ${counted(deadline?.pickup_days ?? 7, 'يوم')} · الإرجاع ${counted(deadline?.return_days ?? 14, 'يوم')} · تحويل الشركة ${counted(carrier.remit_days, 'يوم')}</p></details>`
      : '';
  }
  paintSummary(form, context, data, mode);
}

export function editCoverageBands(form, add, index) {
  return changeShippingBands(form.querySelector('[data-coverage-bands]'), add, index, 'coverage-band-remove');
}

export function readCoverageEditor(form, context) {
  const el = form.elements;
  const {options, bulk, area, createId} = context;
  const mode = el.fulfillment_mode.value;
  const shipping = mode === 'shipping';
  const captain = el.captain_id.value;
  const company = el.shipping_company_id.value;
  const ids = new Set(new FormData(form).getAll('selected_area'));
  const selected = bulk ? options.areas.filter(row => ids.has(row.id)) : [area ?? {id: createId}];
  if (!selected.length) throw Error('يلزم اختيار منطقة واحدة على الأقل.');
  if (!mode) throw Error('يلزم اختيار نوع التنفيذ.');
  if (!captain) throw Error('يلزم اختيار الكابتن.');
  if (shipping && !company) throw Error('يلزم اختيار شركة الشحن.');
  const override = shipping && el.fee_override.checked ? readShippingBands(form.querySelector('[data-coverage-bands]')) : null;
  return selected.map(row => {
    const target = {
      id: row.id, revision: row.revision ?? null, name: bulk ? row.name : el.name.value.trim(),
      province_id: bulk ? row.province_id : el.province_id.value, active: bulk ? row.active : el.active.checked,
      fulfillment_mode: mode, captain_id: captain, delivery_fee: Number(shipping ? el.shipping_fee.value : el.delivery_fee.value)
    };
    if (!bulk && options.route_details) {
      target.coverage_city = el.coverage_city.value.trim() || null;
      target.coverage_route = el.coverage_route.value.trim() || null;
      target.delivery_note = el.delivery_note.value.trim() || null;
      target.city_only = el.city_only.checked;
      if (target.city_only && !target.coverage_city) throw Error('حدّد المدينة المشمولة بالتغطية.');
      if (!shipping) {
        const days = new FormData(form).getAll('delivery_days').map(Number);
        target.delivery_days = days.length ? days : null;
        target.delivery_partner_id = el.delivery_partner_id.value || null;
      }
    }
    if (!shipping) return target;
    const {exception, inherited} = applicableBands(options, row.id, captain, company);
    const tiers = override ?? (bulk ? exception : []);
    if (target.active && options.cash_enabled && !completeBands(tiers.length ? tiers : inherited)) {
      throw Error(`يلزم إكمال شرائح التحصيل لمنطقة «${target.name}». يلزم جعل الشريحة الأخيرة تمتد «وما فوق».`);
    }
    return {...target, shipping_company_id: company, officer_fee: Number(el.officer_fee.value),
      tiers, previous_tiers: exception, inherited_tiers: inherited};
  });
}
