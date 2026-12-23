import {
  captainReply, dailyBrief, digits, explainOrder, helpResult, intents, isReference, isUuid, knownIntent,
  maxQuestionLength, questionReferences, supplyDraft,
} from './logic.js';
import { callWithUsage, consultOwner } from './consultation.js';
import { maxConsultationLength } from './openai.js';

const maxBodyLength = 16_384;

function readInput(input, owner) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const { question = '', action, reference, context, mode, history, previous } = input;
  if (typeof question !== 'string' || question.length > (owner ? maxConsultationLength : maxQuestionLength)) return null;
  if (action !== undefined && !intents.includes(action)) return null;
  if (mode !== undefined && (mode !== 'research' || action || reference || context)) return null;
  if (reference !== undefined && (typeof reference !== 'string' || !isReference(digits(reference)))) return null;
  if (context !== undefined && !isUuid(context)) return null;
  if (!question.trim() && !action) return null;
  return { question: question.trim(), action, reference: reference === undefined ? undefined : digits(reference), context, mode, history, previous };
}

function snapshot(value) {
  return typeof value === 'object' && isUuid(value?.id) && /^\d{1,19}$/.test(value.number) &&
    typeof value.status === 'string' && Array.isArray(value.holds);
}

export function createAdminAiHandler({ origin, enabled, session, interpret, consultant, modelRpc, reportFetch,
  now = () => new Date().toISOString() }) {
  const configured = Boolean((interpret || consultant) && modelRpc);
  return async request => {
    const incomingOrigin = request.headers.get('origin');
    if (incomingOrigin && incomingOrigin !== origin) return new Response(null, { status: 403, headers: { Vary: 'Origin' } });
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const json = (body, status = 200) => Response.json(body, { status, headers });
    // «X-Planned»: not a fault, so the error centre does not record it (_shared/serve-diagnostics.ts).
    const planned = code => Response.json({ code }, { status: 503, headers: { ...headers, 'X-Planned': '1' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);
    if (!enabled) return planned('disabled');
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1];
    if (!token) return json({ code: 'sign_in' }, 401);

    try {
      const rpc = await session(token);
      if (!rpc) return json({ code: 'sign_in' }, 401);
      const access = await rpc('my_access');
      if (access?.role !== 'full') return json({ code: 'forbidden' }, 403);

      if (Number(request.headers.get('content-length')) > maxBodyLength) return json({ code: 'invalid_question' }, 400);
      const raw = await request.text();
      if (raw.length > maxBodyLength) return json({ code: 'invalid_question' }, 400);
      let payload;
      try { payload = JSON.parse(raw); } catch { return json({ code: 'invalid_question' }, 400); }
      if (payload?.operation !== undefined) {
        if (access.is_owner !== true) return json({ code: 'forbidden' }, 403);
        const { operation, model, previous = false } = payload;
        if (typeof previous !== 'boolean') return json({ code: 'invalid_question' }, 400);
        if (operation === 'settings') {
          const settings = await rpc('admin_ai_model_settings', { p_previous: previous });
          return json({ ...settings, configured, version: 1 });
        }
        if (operation === 'set-model' && typeof model === 'string' && /^[a-z0-9][a-z0-9.-]{0,62}$/.test(model)) {
          const settings = await rpc('admin_ai_set_model', { p_model: model, p_previous: previous });
          return json({ ...settings, configured, version: 1 });
        }
        return json({ code: 'invalid_model' }, 400);
      }

      const owner = access.is_owner === true;
      const input = readInput(payload, owner);
      if (!input) return json({ code: 'invalid_question' }, 400);
      if (input.mode === 'research' && !owner) return json({ code: 'forbidden' }, 403);
      if (input.mode === 'research' && !(consultant && modelRpc)) return planned('model_pending');

      const refs = input.mode === 'research' ? [] : [...new Set([input.reference, ...questionReferences(input.question)].filter(Boolean))];
      const operational = knownIntent(input.question, Boolean(refs.length || input.context));
      const canConsult = owner && consultant && modelRpc && !input.action;
      let intent = input.action;
      if (canConsult) {
        // Keep exact-order shortcuts while allowing general questions to escape the old keyword matcher.
        intent = !input.mode && refs.length === 1 && (['order', 'reply', 'transfer'].includes(operational) || !input.question)
          ? operational || 'order' : null;
        if (!intent && !input.mode && ['موجز اليوم', 'شو اللي بدّه تدخلي اليوم؟'].includes(input.question)) intent = 'brief';
        if (!intent) {
          const outcome = await consultOwner({ rpc, modelRpc, consultant, input, refs, now, reportFetch });
          if (outcome.response) return json(outcome.response);
          intent = outcome.intent;
        }
      } else {
        if (refs.length > 1) return json({ ...helpResult('order'), lead: 'لقيت أكتر من رقم. ابعت رقم طلب واحد حتى أفتح السجل الصح.' });
        intent ||= operational;
      }

      if (!intent && interpret && modelRpc && !canConsult) {
        // The provider returns a category. Parameters come only from the user's question or current record.
        try {
          const { result } = await callWithUsage(modelRpc, model => interpret(model, input.question, Boolean(refs.length || input.context)),
            item => intents.includes(item?.intent));
          const predicted = result?.intent;
          if (intents.includes(predicted)) intent = predicted;
        } catch { /* Keep the supported shortcuts usable during a provider or quota outage. */ }
      }

      if ((!intent || intent === 'help') && refs.length) intent = 'order';
      if (intent === 'brief') return json(await dailyBrief(rpc, now));
      if (!['order', 'reply', 'transfer'].includes(intent)) return json(helpResult());
      const ref = refs[0] || input.context;
      if (!ref) return json(helpResult(intent));

      const order = await rpc('admin_ai_order_snapshot', { p_ref: ref, p_supply: intent === 'transfer' });
      if (order === null) return json({ ...helpResult('order'), title: 'ما لقيت هالطلب', lead: 'راجع رقم الطلب أو افتح الوكيل من سجله داخل اللوحة.' });
      if (!snapshot(order)) return json({ code: 'unavailable' }, 502);
      if (intent === 'reply') return json(captainReply(order));
      if (intent === 'transfer') return json(supplyDraft(order));
      return json(explainOrder(order));
    } catch (error) {
      if (error?.code === '42501') return json({ code: 'forbidden' }, 403);
      if (error?.code === '22023') return json({ code: 'invalid_model' }, 400);
      return json({ code: 'unavailable' }, 502);
    }
  };
}
