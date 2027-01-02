import { consultationText } from './openai.js';
import { readReports, reportEvidence, reportPeriods, reportTopics } from './reports.js';
import { explainOrder, isUuid } from './logic.js';

function usableUsage(usage) {
  return usage && [usage.input, usage.cached, usage.output].every(value =>
    Number.isInteger(value) && value >= 0 && value <= 2147483647) && usage.cached <= usage.input;
}

async function confirmUsage(modelRpc, report) {
  // Retry only the idempotent completion. Never repeat provider work or reserve another slot.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (await modelRpc('admin_ai_confirm_model_call', report) === true) return;
      break; // Missing or conflicting accounting record.
    } catch {
      if (!attempt) await new Promise(resolve => setTimeout(resolve, 120));
    }
  }
  console.warn('admin_ai_usage_write_failed');
  throw Error('usage_unconfirmed');
}

export async function callWithUsage(modelRpc, invoke, accepted) {
  const call = await modelRpc('admin_ai_begin_model_call');
  if (!isUuid(call?.id) || typeof call.model !== 'string') return { result: null, capped: true };
  let result;
  try {
    result = await invoke(call.model);
  } finally {
    const usage = usableUsage(result?.usage) ? result.usage : null;
    const validSearches = result?.searches === undefined ||
      (Number.isInteger(result.searches) && result.searches >= 0 && result.searches <= 30);
    const report = {
      p_id: call.id, p_input: usage?.input ?? null, p_cached: usage?.cached ?? null,
      p_output: usage?.output ?? null, p_classified: Boolean(usage && validSearches && accepted(result)),
    };
    if (validSearches && result?.searches > 0) report.p_web_searches = result.searches;
    await confirmUsage(modelRpc, report);
    if (!report.p_classified) result = null;
  }
  return { result, capped: false };
}

const response = (intent, title, lead, fields = {}) => ({
  version: 1, intent, title, lead, evidence: [], actions: [], ...fields,
});
const noBudget = () => response('consultation', 'حصة الوكيل لهالشهر', 'وصلت الحصة الشهرية. فيك تستخدم موجز اليوم ومحقّق الطلب أو تراجع الاستهلاك من الإعدادات.');
const temporarilyUnavailable = () => response('consultation', 'الخدمة مش متاحة حاليًا', 'تعذّر الوصول للموديل. فيك ترجع تحاول أو تفتح أحد اختصارات اللوحة.', { retry: true });

function priorContext(input, hasOrder) {
  const history = (Array.isArray(input.history) ? input.history : []).slice(-2).flatMap(turn => {
    const question = consultationText(turn?.question, 400), reply = consultationText(turn?.reply, 850);
    return question && reply ? [{ question, reply }] : [];
  });
  const previous = {
    topics: Array.isArray(input.previous?.topics) ? [...new Set(input.previous.topics)]
      .filter(id => Object.hasOwn(reportTopics, id)).slice(0, 4) : [],
    days: reportPeriods.includes(input.previous?.days) ? input.previous.days : 7,
  };
  return { activeOrder: hasOrder, history, previous };
}

function evidenceForModel(reports, unavailable) {
  return {
    sources: reports.map(report => report.docs ? {
      title: report.title, scope: report.scope,
      documents: report.docs.map(doc => ({
        title: doc.title, excerpts: doc.excerpts.map(text => consultationText(text, 1050)),
      })),
    } : {
      title: report.title, scope: report.scope, metrics: report.metrics, details: report.details,
    }),
    unavailable,
  };
}

async function compareOrders(rpc, refs, answer) {
  const results = await rpc('admin_ai_compare_orders', { p_refs: refs });
  if (!Array.isArray(results) || results.length !== refs.length) throw Error('invalid_comparison');
  const found = results.flatMap((row, index) => {
    if (!isUuid(row?.id) || !/^\d{1,19}$/.test(row?.number) || !Array.isArray(row.holds)) return [];
    const ref = refs[index];
    if (isUuid(ref) ? ref.toLowerCase() !== row.id.toLowerCase() : ref.replace(/^0+(?=\d)/, '') !== row.number) return [];
    return [{ row, view: explainOrder(row), label: `الطلب ${['الأول', 'الثاني', 'الثالث'][index]}` }];
  });
  if (!found.length) return response('analysis', 'مقارنة الطلبات', 'ما قدرت أقرأ أي سجل مطابق. راجع أرقام الطلبات.');
  const unavailable = found.length === refs.length ? [] : ['بعض الطلبات المطلوبة'];
  const facts = found.map(({ view, label }) => ({
    label, facts: view.evidence.filter(item => !item.title.includes('التحصيل')).map(item => item.title),
  }));
  const reply = await answer({ sources: facts, unavailable });
  return response('analysis', 'مقارنة الطلبات', reply || 'هاي حالات الطلبات اللي قدرت أقرأ سجلاتها.', {
    evidence: found.map(({ row, view, label }) => ({
      title: `${label} · #${row.number}`, detail: view.lead,
      source: { kind: 'open-order', id: row.id, label: 'افتح الطلب' },
    })), unavailable,
  });
}

export async function consultOwner({ rpc, modelRpc, consultant, input, refs, now, reportFetch }) {
  const invoke = async (method, args, accepted) =>
    callWithUsage(modelRpc, model => consultant[method](model, input.question, ...args), accepted);
  const answer = async facts => {
    try {
      const { result } = await invoke('answer', [facts], item => item?.reply);
      return result?.reply;
    } catch { return ''; }
  };
  const research = async () => {
    const { result, capped } = await invoke('research', [], item => item?.reply && item.citations?.length);
    if (capped) return noBudget();
    if (!result?.reply || !result.citations?.length) {
      return response('research', 'تعذّر التحقق من البحث', 'ما وصلني جواب مع مصادر من البحث. فيك تعيد المحاولة.', { retry: true });
    }
    return response('research', 'بحث خارجي', result.reply, { citations: result.citations, at: now() });
  };

  try {
    if (input.mode === 'research') return { response: await research() };
    if (refs.length > 3) {
      return { response: response('analysis', 'مقارنة الطلبات', 'ابعث رقمين أو ثلاثة طلبات بكل مقارنة حتى أقرأ سجلاتهم بدقة.') };
    }
    if (refs.length > 1) return { response: await compareOrders(rpc, refs, answer) };
    const { result, capped } = await invoke('plan', [priorContext(input, Boolean(refs.length || input.context))], item => item?.plan);
    if (capped) return refs.length ? { intent: 'order' } : { response: noBudget() };
    const plan = result?.plan;
    if (!plan) return refs.length ? { intent: 'order' } : { response: temporarilyUnavailable() };
    if (plan.kind === 'workflow') return { intent: plan.action };
    if (plan.kind === 'research') return { response: await research() };
    if (plan.kind === 'general' && plan.reply) {
      return { response: response('general', 'رد الوكيل', plan.reply) };
    }
    if (plan.kind !== 'reports' || !plan.topics.length) return { response: temporarilyUnavailable() };

    const { reports, unavailable } = await readReports(rpc, plan.topics, plan.days, input.question, reportFetch);
    if (!reports.length) return { response: response('analysis', 'بيانات NatureCare', 'تعذّرت قراءة المصادر المطلوبة. جرّب مرة تانية.',
      { unavailable, retry: true }) };
    const reply = await answer(evidenceForModel(reports, unavailable));
    return { response: response('analysis', 'تحليل NatureCare', reply || 'هاي الأرقام المثبتة من الأقسام اللي قدرت أقرأها.', {
      evidence: reportEvidence(reports), unavailable, at: now(), previous: { topics: reports.map(report => report.id), days: plan.days },
      retry: Boolean(unavailable.length || !reply),
    }) };
  } catch {
    return { response: temporarilyUnavailable() };
  }
}
