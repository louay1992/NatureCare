// Only allowlisted, language-neutral observations are kept in the pending mail queue.
import { componentName, iso, requireValue, services } from './watch-reader.mjs';

const names = {
  site: 'لوحة الإدارة وفحص الخدمات', owner: 'لوحة المالك', web: 'تطبيق المسوّقة', shop: 'المتجر', downloads: 'التحميل',
  database: 'قاعدة البيانات', accounts: 'الحسابات', files: 'الملفات', functions: 'الدوال', jobs: 'المهام المجدولة',
};
const reasons = {
  timeout: 'انتهت مهلة انتظار الرد',
  network: 'تعذّر الاتصال من موقع المراقب',
  invalid: 'تعذّرت قراءة نتيجة الفحص',
  high: 'ارتفع ضغط الاتصالات بقاعدة البيانات',
  late: 'تأخّرت المهام المجدولة',
  down: 'أظهر فحص الخدمات أن المكوّن غير متاح',
};
const targets = { health: 'فحص الخدمات', page: 'صفحة الإدارة' };
export const label = values => values.map(name => names[componentName(name)]).join('، ');

export function failureInfo({ component, reason, target }) {
  componentName(component);
  const info = {};
  if (reason !== undefined) {
    if (services.includes(component)) {
      requireValue(reason === 'down' || (component === 'database' && reason === 'high') ||
        (component === 'jobs' && reason === 'late'));
    } else {
      requireValue(typeof reason === 'string' && /^(?:timeout|network|invalid|http-[1-5]\d{2})$/.test(reason));
    }
    info.reason = reason;
  }
  if (target !== undefined) {
    requireValue(component === 'site' && (target === 'health' || target === 'page'));
    info.target = target;
  }
  return info;
}

export function restoreBatch({ at, opened, recovered, details }) {
  iso(at);
  requireValue(Array.isArray(opened) && Array.isArray(recovered));
  const count = opened.length + recovered.length;
  requireValue(count > 0 && count <= Object.keys(names).length);
  const batch = { at, opened: opened.map(componentName), recovered: recovered.map(componentName) };
  const components = [...batch.opened, ...batch.recovered];
  requireValue(new Set(components).size === count);
  if (details !== undefined) {
    requireValue(Array.isArray(details) && details.length === count);
    batch.details = details.map((incident, index) => {
      const { component, startedAt, observations } = incident;
      requireValue(component === components[index] && iso(startedAt) <= at);
      requireValue(Number.isSafeInteger(observations) && observations > 0);
      return { component, startedAt, observations, ...failureInfo(incident) };
    });
  }
  return batch;
}

export function makeBatch(at, opened, recovered) {
  const name = incident => incident.component;
  return restoreBatch({ at, opened: opened.map(name), recovered: recovered.map(name), details: [...opened, ...recovered] });
}

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Damascus', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const local = value => clock.format(Date.parse(value)).replace(',', '،');

function duration(start, end) {
  const seconds = Math.floor((Date.parse(end) - Date.parse(start)) / 1000);
  if (!seconds) return 'أقل من ثانية';
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return time.map(n => String(n).padStart(2, '0')).join(':') + ' (ساعات، دقائق، ثوانٍ)';
}

function message({ component, reason, target, startedAt, observations }, at, resolved) {
  const title = component === 'site' && target ? targets[target] : names[component];
  const cause = reason?.startsWith('http-') ? 'أعاد الخادم رمز HTTP ' + reason.slice(5)
    : reasons[reason] || 'لم يسجّل الفحص السابق سبب الخلل';
  return [
    (resolved ? 'رُصد التعافي' : 'تأكّد الخلل') + ' — ' + title,
    cause + '.',
    'أول رصد للخلل ' + local(startedAt),
    (resolved ? 'من أول رصد حتى رصد التعافي ' : 'من أول رصد حتى تأكيد الخلل ') + duration(startedAt, at),
    'عدد دورات الفحص التي رصدت الخلل ' + observations,
  ].join('\n');
}

export function renderBatch(input) {
  const { at, opened, recovered, details } = restoreBatch(input);
  const subject = opened.length ? 'NatureCare | خلل في الخدمة' : 'NatureCare | تعافي الخدمة';
  if (!details) {
    // An unacknowledged delivery may already exist under this idempotency key. Preserve its exact bytes.
    const text = [at, opened.length && 'تحتاج متابعة — ' + label(opened),
      recovered.length && 'تعافت — ' + label(recovered)].filter(Boolean).join('\n');
    return { subject, text };
  }
  const text = [
    'وقت الفحص ' + local(at) + ' بتوقيت دمشق',
    ...details.map((detail, i) => message(detail, at, i >= opened.length)),
    'المدة محسوبة بين قراءتين. قد تشمل فترات غاب فيها الفحص ولا تثبت استمرار الانقطاع طوالها.',
  ].join('\n\n');
  return { subject, text };
}
