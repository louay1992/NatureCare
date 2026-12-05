import {
  captainReply, dailyBrief, digits, explainOrder, helpResult, intents, isReference, isUuid, knownIntent,
  maxQuestionLength, questionReferences, supplyDraft,
} from './logic.js';

const maxBodyLength = 4096;

function readInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const { question = '', action, reference, context } = input;
  if (typeof question !== 'string' || question.length > maxQuestionLength) return null;
  if (action !== undefined && !intents.includes(action)) return null;
  if (reference !== undefined && (typeof reference !== 'string' || !isReference(digits(reference)))) return null;
  if (context !== undefined && !isUuid(context)) return null;
  if (!question.trim() && !action) return null;
  return { question: question.trim(), action, reference: reference === undefined ? undefined : digits(reference), context };
}

function snapshot(value) {
  return typeof value === 'object' && isUuid(value?.id) && /^\d{1,19}$/.test(value.number) &&
    typeof value.status === 'string' && Array.isArray(value.holds);
}

export function createAdminAiHandler({ origin, enabled, session, interpret, now = () => new Date().toISOString() }) {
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

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return json({ code: 'method_not_allowed' }, 405);
    if (!enabled) return json({ code: 'disabled' }, 503);
    const token = request.headers.get('authorization')?.match(/^Bearer ([^\s,]+)$/i)?.[1];
    if (!token) return json({ code: 'sign_in' }, 401);

    try {
      const rpc = await session(token);
      if (!rpc) return json({ code: 'sign_in' }, 401);
      if ((await rpc('my_access'))?.role !== 'full') return json({ code: 'forbidden' }, 403);

      if (Number(request.headers.get('content-length')) > maxBodyLength) return json({ code: 'invalid_question' }, 400);
      const raw = await request.text();
      if (raw.length > maxBodyLength) return json({ code: 'invalid_question' }, 400);
      let input;
      try { input = readInput(JSON.parse(raw)); } catch { /* malformed input */ }
      if (!input) return json({ code: 'invalid_question' }, 400);

      const refs = [...new Set([input.reference, ...questionReferences(input.question)].filter(Boolean))];
      if (refs.length > 1) return json({ ...helpResult('order'), lead: 'لقيت أكتر من رقم. ابعت رقم طلب واحد حتى أفتح السجل الصح.' });

      let intent = input.action || knownIntent(input.question, Boolean(refs.length || input.context));
      if (!intent && interpret) {
        // The provider returns a category. Parameters come only from the user's question or current record.
        try {
          if (await rpc('admin_ai_reserve_model_call') === true) {
            const predicted = await interpret(input.question, Boolean(refs.length || input.context));
            if (intents.includes(predicted)) intent = predicted;
          }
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
      return json({ code: 'unavailable' }, 502);
    }
  };
}
