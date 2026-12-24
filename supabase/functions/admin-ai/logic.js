const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const intents = ['brief', 'order', 'reply', 'transfer', 'help'];
export const maxQuestionLength = 400;
const statuses = {
  new: 'جديد', assigned: 'مُسند إلى الكابتن', in_delivery: 'قيد التوصيل', no_answer: 'لم يجب الزبون',
  closed: 'الهاتف مغلق', other: 'حالة تحتاج متابعة', delivered: 'مُسلّم', cancelled: 'ملغى', returned: 'مرتجع',
};
const stages = {
  awaiting_handoff: 'بانتظار التسليم لشركة الشحن', handed_to_carrier: 'سُلّم لشركة الشحن', in_transit: 'بالطريق',
  delivery_failed: 'تعذّر التسليم', delivered_by_carrier: 'سلّمت شركة الشحن الطلب',
  return_started: 'بدأ المرتجع', return_received: 'استُلم المرتجع',
};
const cause = {
  price: 'السعر', address: 'العنوان', products: 'المنتجات', refused: 'رفض الاستلام', damaged: 'تلف', other: 'سبب آخر',
};
const replies = {
  price: 'راجع السعر المثبّت في تفاصيل الطلب وأرسل طلب تعديل السعر من البطاقة إذا لزم تصحيحه. انتظر اعتماد الإدارة قبل تغيير المبلغ المطلوب.',
  address: 'اتصل بالزبون لتأكيد العنوان ونقطة الالتقاء، وسجّل الموعد من بطاقة الطلب عند الاتفاق.',
  products: 'حدّد الصنف والكمية التي تحتاج مراجعة في بطاقة الطلب، وانتظر تأكيد الإدارة قبل استبدال أي صنف.',
  refused: 'وثّق سبب رفض الاستلام في بطاقة الطلب. إذا أعاد الزبون جزءاً منه، اذكر البنود والكميات للإدارة قبل إغلاقه.',
  damaged: 'سجّل الصنف والكمية المتضررة في بطاقة الطلب واترك الحالة بانتظار مراجعة الإدارة.',
  other: 'حدّث حالة الطلب في البطاقة واذكر الخطوة العالقة والموعد المتوقع للمتابعة.',
};
const terminal = new Set(['delivered', 'cancelled', 'returned']);
const count = n => Number.isSafeInteger(n) && n >= 0;
const amount = n => typeof n === 'number' && Number.isFinite(n);

export const isUuid = value => typeof value === 'string' && uuidPattern.test(value);
export const isReference = value => typeof value === 'string' && (isUuid(value) || /^\d{1,19}$/.test(value));
export const digits = text => text.replace(/[٠-٩۰-۹]/g, c =>
  String(c.charCodeAt(0) - (c < '۰' ? 0x660 : 0x6f0)));
const normalizeWords = text => text.replace(/[أإآ]/g, 'ا').replace(/[ً-ْـ]/g, '').replace(/ى/g, 'ي');
const stamp = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) ?
  new Intl.DateTimeFormat('ar-SY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Damascus' }).format(new Date(v)) : '';

export function questionReferences(question) {
  const cleaned = normalizeWords(digits(question).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ''));
  if (isReference(cleaned.trim())) return [cleaned.trim()];
  const refs = [...cleaned.matchAll(/(?:#\s*|(?:طلب|الطلب|الاوردر|order)\s+(?:(?:رقم|no\.?)\s*)?#?\s*)(\d{1,19})(?!\d)/gi)].map(match => match[1]);
  // Reject comparisons and lists instead of silently selecting the first order.
  for (const match of cleaned.matchAll(/\d+\s*(?:[،,&\/]|\sو|\sand\s)\s*#?\s*(\d{1,19})(?!\d)/gi)) {
    if (refs.length) refs.push(match[1]);
  }
  return [...new Set(refs.map(ref => ref.replace(/^0+(?=\d)/, '')))];
}

export function knownIntent(question, hasContext) {
  const q = normalizeWords(question.toLowerCase());
  if (/مناقل|مسود.{0,8}توريد|جهز.{0,8}توريد/.test(q)) return 'transfer';
  if (/مسود.{0,8}رد|(?:اكتب|جهز|صيغ|اقترح).{0,14}(?:رساله|رد)|رد.{0,12}للكابتن/.test(q)) return 'reply';
  if (isReference(digits(q.trim())) || /محقق|تحقق.{0,10}طلب|ليش.{0,12}طلب|حاله.{0,10}طلب/.test(q)) return 'order';
  if (/موجز|ملخص.{0,10}اليوم|شو.{0,13}(?:اليوم|تدخلي)|شو.{0,13}(?:اراجع|لازم ابدا)|نظره.{0,10}اليوم/.test(q)) return 'brief';
  if (hasContext && /شو.{0,8}(?:صار|عالق|ناق|وقف)|ليش.{0,8}(?:واقف|تاخر)|مين.{0,16}(?:ايده|مسؤول)|متى|امتى|وين.{0,8}صار/.test(q)) return 'order';
  return null;
}

function result(intent, title, lead, fields = {}) {
  return { version: 1, intent, title, lead, evidence: [], actions: [], ...fields };
}
const action = (kind, label, fields = {}) => ({ kind, label, ...fields });
const orderAction = o => action('open-order', 'افتح سجل الطلب', { id: o.id });
const relation = o => ({ id: o.id, number: o.number });
const fact = (title, detail, source) => ({ title, detail, source });
const nfmt = new Intl.NumberFormat('ar-SY');
const n = v => nfmt.format(v);

const briefItems = {
  stale: ['طلبات بلا تغيير لأكثر من 24 ساعة', 'التشغيل يراجع حالة الطلب مع الكابتن.', 'orders-stale'],
  waiting: ['طلبات بانتظار الإسناد', 'التشغيل يراجع الكابتن وتغطية المنطقة.', 'orders-waiting'],
  pricing: ['طلبات تعديل السعر قيد المراجعة', 'الإدارة تراجع طلبات تعديل السعر المفتوحة.', 'orders-pricing'],
};
export async function dailyBrief(rpc, now) {
  const [attention, supply, trends] = await Promise.allSettled([
    rpc('admin_attention'), rpc('admin_stock_attention'), rpc('admin_home_trends', { p_days: 7 }),
  ]);
  const evidence = [], unavailable = [];
  if (attention.status === 'fulfilled' && Array.isArray(attention.value?.items)) {
    for (const id of Object.keys(briefItems)) {
      const row = attention.value.items.find(item => item.id === id);
      if (!row || !count(row.count) || row.count === 0) continue;
      const [label, description, kind] = briefItems[id];
      const time = stamp(row.oldest);
      evidence.push(fact(label + ' · ' + n(row.count), description + (time ? ' أقدم حالة منذ ' + time + '.' : ''), action(kind, 'افتح الطلبات المطابقة')));
    }
  } else unavailable.push('متابعة الطلبات');
  if (supply.status === 'fulfilled' && count(supply.value?.counts?.held_orders) && count(supply.value?.counts?.open_requests)) {
    const { held_orders, open_requests } = supply.value.counts;
    if (held_orders > 0) evidence.push(fact('طلبات تنتظر توفر المخزون · ' + n(held_orders),
      'راجع الكميات الناقصة ومواعيد توفرها التقديرية.', action('stock-holds', 'افتح نواقص الطلبات')));
    if (open_requests > 0) evidence.push(fact('طلبات توريد مفتوحة · ' + n(open_requests),
      'تراجع الإدارة طلبات التوريد المرسلة من الكباتن.', action('stock-requests', 'افتح طلبات التوريد')));
  } else unavailable.push('المخزون والتوريد');
  const current = trends.status === 'fulfilled' && Array.isArray(trends.value?.series)
    ? trends.value.series.find(row => row.day === trends.value.to) : null;
  const previous = trends.status === 'fulfilled' ? trends.value?.yesterday : null;
  const metrics = current && previous && [current.created, current.delivered, previous.created, previous.delivered].every(count) &&
    [current.collected, previous.collected].every(amount) && trends.value.currency === 'ل.س' ? {
      day: current.day, currency: trends.value.currency, created: current.created, delivered: current.delivered, collected: current.collected,
      yesterday: { created: previous.created, delivered: previous.delivered, collected: previous.collected },
    } : null;
  if (!metrics) unavailable.push('مقارنة اليوم بأمس');
  return result('brief', 'موجز اليوم', evidence.length ?
    'هاي الحالات اللي تحتاج متابعة من السجلات المتاحة.' :
    unavailable.length ? 'ما ظهر بند ضمن المصادر المتاحة. راجع المصادر التالية عند استعادة الاتصال.' :
      'ما في بنود معلّقة ضمن متابعة الطلبات والمخزون حالياً.',
  { evidence, metrics, unavailable, at: now(), retry: unavailable.length > 0 });
}

export function helpResult(kind = 'help') {
  if (kind === 'order') return result('help', 'أي طلب بدك أراجع؟', 'اكتب رقم الطلب، مثل «ليش الطلب #123 واقف؟»، أو افتح الوكيل من داخل الطلب.');
  if (kind === 'reply') return result('help', 'أي طلب بدك تراجع رده؟', 'اكتب «جهّز مسودة رد للكابتن للطلب #123».');
  if (kind === 'transfer') return result('help', 'جهّز مناقلة للمراجعة', 'اكتب رقم طلب ينتظر مخزون، أو افتح مسار المناقلة واختر المستودع من القائمة.',
    { actions: [action('transfer-picker', 'اختر مستودعاً')] });
  return result('help', 'بشو فيني أساعدك؟', 'اسألني عن اللي يحتاج متابعتك اليوم، أو ابعت رقم طلب لنشوف حالته والخطوة الجاية.');
}

function answerPayment(payment, status) {
  if (!payment || typeof payment.status !== 'string') return '';
  const labels = {
    carrier: {
      // Since 5 December 2026 a delivered shipping order's price is on the shipping captain's balance, not on the company
      // («settled» is read below from what the order carries: owed by the captain, prepaid, or settled before).
      not_due: 'لم تسلّم شركة الشحن الطلب بعد', due_from_carrier: 'التحصيل مستحق من شركة الشحن (سجل سابق)',
      settled: 'سلّمته شركة الشحن، وثمنه على رصيد الشحن لدى الكابتن', written_off: 'شُطب تحصيل شركة الشحن (سجل سابق)',
    },
    wallet: {
      held: 'المبلغ محجوز في الرصيد المالي', paid: 'دُفع من الرصيد المالي', released: 'أُفرج عن حجز الرصيد المالي',
      refunded: 'رُدّ المبلغ إلى الرصيد المالي', partially_refunded: 'رُدّ جزء من المبلغ إلى الرصيد المالي',
    },
    shamcash_prepaid: { due: 'الدفع المسبق عبر شام كاش مستحق', awaiting: 'دفع شام كاش بانتظار التحقق', paid: 'دفع شام كاش مؤكد' },
    shamcash_cod: { due: 'الدفع بشام كاش عند الاستلام', awaiting: 'دفع شام كاش بانتظار التحقق', paid: 'دفع شام كاش مؤكد' },
    cash: { paid: 'الدفع النقدي مؤكد في سجل الطلب' },
  };
  if (payment.method === 'cash' && payment.status === 'due' && !terminal.has(status)) return 'طريقة الدفع نقداً عند الاستلام.';
  // A shipping order the customer sent back after delivery: nothing is owed for it (what the company still holds or
  // already paid the captain is between them).
  if (payment.method === 'carrier' && payment.status === 'settled' && status === 'returned') return 'رجع الطلب بعد التسليم: لا مبلغ له على رصيد الكابتن.';
  if (payment.method === 'carrier' && payment.status === 'settled' && !(Number(payment.owed) > 0))
    return Number(payment.amount) > 0 ? 'سلّمته شركة الشحن، وسوّته الإدارة مع شركة الشحن سابقاً.' : 'سلّمته شركة الشحن، والطلب مدفوع مسبقاً.';
  const label = labels[payment.method]?.[payment.status];
  if (!label) return '';
  const value = payment.status === 'due_from_carrier' && amount(payment.amount) && payment.currency === 'ل.س' ?
    ' · ' + n(payment.amount) + ' ' + payment.currency : '';
  return label + value + '.';
}

function statusLead(o) {
  if (terminal.has(o.status)) return {
    delivered: 'التسليم مسجّل. افتح سجل الطلب لمراجعة تفاصيل التسليم والتحصيل.',
    cancelled: 'الإلغاء مسجّل. راجع سجل الطلب إذا بدك تعرف شو سبق الإلغاء.',
    returned: 'المرتجع مسجّل. راجع تفاصيله وأثره من سجل الطلب.',
  }[o.status];
  if (o.type === 'shipping') return 'تابع طلب الشحن مع مسؤول الشحن حسب المرحلة المسجّلة أدناه.';
  if (!o.assigned) return 'الخطوة عند التشغيل. راجع إسناد الطلب إلى كابتن المنطقة.';
  if (o.decision) return 'الخطوة عند الإدارة. في طلب قرار مفتوح من الكابتن.';
  if (o.holds.length) return 'الخطوة عند فريق المخزون. في أصناف ناقصة مثبتة على الطلب.';
  if (o.followup?.kind === 'postpone') return o.followup.confirmed ?
    'الكابتن يتابع التوصيل ضمن الموعد المؤكّد أدناه.' : 'الخطوة مع الكابتن لتأكيد موعد التأجيل المقترح.';
  if (o.followup?.kind === 'call' || ['no_answer', 'closed', 'other'].includes(o.status)) return 'الخطوة مع الكابتن لمتابعة الحالة وتحديث السجل.';
  if (o.status === 'assigned' || o.status === 'in_delivery') return 'الطلب مع الكابتن. راجع سجل التوصيل لأحدث خطوة مثبتة.';
  return 'هيدي الحالة المسجّلة. افتح التفاصيل لمراجعة الخطوة التالية.';
}

export function explainOrder(o) {
  const source = orderAction(o), actions = [], evidence = [];
  const status = (o.type === 'shipping' ? stages[o.shipping_stage] : null) || statuses[o.status] || 'الحالة غير متاحة';
  evidence.push(fact('حالة الطلب · ' + status, (stamp(o.status_at) ? 'آخر تغيير مسجّل ' + stamp(o.status_at) + ' بتوقيت دمشق.' : 'وقت الحالة غير متاح.'), source));
  if (o.decision) {
    evidence.push(fact('قرار بانتظار الإدارة', 'السبب المسجّل: ' + (cause[o.decision.reason] || 'بحاجة مراجعة') + '.', action('open-decision', 'افتح طلب القرار', { id: o.decision.id })));
    actions.push(action('ask-reply', 'جهّز مسودة رد', { order: o.id }));
  }
  if (o.followup?.kind === 'postpone') {
    const f = o.followup, from = stamp(f.deliver_from), to = stamp(f.deliver_to);
    evidence.push(fact(f.confirmed ? 'موعد تأجيل مؤكّد' : 'موعد تأجيل مقترح', from && to ? from + ' إلى ' + to + '، بتوقيت دمشق.' : 'وقت الموعد غير متاح.', source));
  }
  if (o.followup?.kind === 'call') evidence.push(fact('تذكير اتصال', stamp(o.followup.due_at) || 'الوقت غير متاح.', source));
  if (o.holds.length) {
    const lines = o.holds.slice(0, 4).map(h => h.product + ' · ناقص ' + n(h.short) + ' · ' + h.warehouse +
      (stamp(h.eta) ? ' · توفر تقديري ' + stamp(h.eta) : ''));
    if (o.holds.length > lines.length) lines.push('وبنود إضافية في سجل النواقص.');
    evidence.push(fact('نقص مرتبط بالطلب', lines.join('\n'), action('stock-holds', 'افتح نواقص الطلبات')));
    if (!terminal.has(o.status)) actions.push(action('ask-transfer', 'جهّز مسودة مناقلة', { order: o.id }));
  }
  if (o.reserved?.units > 0) evidence.push(fact('حجز مثبت', n(o.reserved.units) + ' قطعة محجوزة لهذا الطلب.', source));
  const payment = answerPayment(o.payment, o.status);
  if (payment) evidence.push(fact('حالة الدفع والتحصيل', payment, source));
  return result('order', 'محقّق الطلب #' + o.number, statusLead(o), { order: relation(o), evidence, at: o.at, actions });
}

export function captainReply(o) {
  if (!o.decision) return result('reply', 'ما في طلب قرار مفتوح', 'جرّب فتح السجل لمراجعة آخر خطوة مسجّلة عند الكابتن.',
    { order: relation(o), at: o.at, actions: [orderAction(o)] });
  const reply = replies[o.decision.reason] || replies.other;
  return result('reply', 'مسودة رد للكابتن', 'راجع الصياغة على طلب القرار قبل الإرسال.',
    { at: o.at, order: relation(o), draft: { kind: 'reply', text: 'يعطيك العافية. بخصوص الطلب #' + o.number + '، ' + reply,
      decision: o.decision.id }, actions: [action('review-reply', 'راجع الرد على طلب القرار', { id: o.decision.id })] });
}

export function supplyDraft(o) {
  const lines = o.holds.filter(h => h.transferable === true && count(h.source_available) && h.source_available > 0 && h.short > 0);
  const items = lines.slice(0, 150).map(h => ({
    product_id: h.product_id, name: h.product, qty: Math.min(h.short, h.source_available), short: h.short, source_available: h.source_available,
  }));
  const common = { at: o.at, order: relation(o) };
  if (!o.source || !items.length || terminal.has(o.status)) return result('transfer', 'المناقلة بحاجة مراجعة يدوية',
    o.holds.some(h => h.incoming > 0) ? 'في كميات بالطريق. افتح النواقص لنتحقّق من التغطية قبل تجهيز كميات إضافية.' :
      o.holds.length ? 'ما توفرت الآن كمية قابلة للنقل لهذا الطلب من الرئيسي إلى مستودع كابتن فعّال.' :
        'ما في عجز مخزون مفتوح على هالطلب.',
    { ...common, actions: [action('stock-holds', 'افتح نواقص الطلبات'), orderAction(o)] });
  return result('transfer', 'مسودة مناقلة للطلب #' + o.number, 'الكميات المقترحة حسب النقص والمتاح في المستودع الرئيسي وقت القراءة.',
    { ...common, draft: { kind: 'transfer', from: o.source.id, fromName: o.source.name,
      to: lines[0].warehouse_id, toName: lines[0].warehouse, items, skipped: o.holds.length - items.length },
      actions: [action('review-transfer', 'راجع المناقلة', { order: o.id })] });
}
