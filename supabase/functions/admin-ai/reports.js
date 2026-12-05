// Only these reviewed read contracts can supply company facts to the owner consultation.
const rows = value => Array.isArray(value) ? value : null;
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
const format = new Intl.NumberFormat('ar-SY', { maximumFractionDigits: 2 });
const daysText = days => `آخر ${format.format(days)} يوم تقويمي بتوقيت دمشق، بما فيها اليوم حتى لحظة القراءة`;
const current = 'الحالة الحالية في السجل';
const syp = 'ل.س';

function measures(value, schema) {
  return schema.flatMap(([key, label, unit]) => {
    const metric = number(value?.[key]);
    return metric === null ? [] : [{ label, value: metric, ...(unit ? { unit } : {}) }];
  });
}

function countBy(value, field, allowed) {
  if (!Array.isArray(value)) return null;
  return Object.fromEntries(allowed.map(key => [key, value.filter(row => row?.[field] === key).length]));
}

const salesMeasures = [
  ['created', 'طلبات أُنشئت'],
  ['created_delivered', 'طلبات من المنشأة بالفترة تم تسليمها'],
  ['delivered', 'طلبات سُلّمت خلال الفترة'],
  ['collected', 'دفعات محصّلة من الكباتن', syp],
];

const definition = {
  sales: { title: 'المبيعات والطلبات', route: 'home', guidance: 'order trends, deliveries, period comparison, captain collections',
    async read(rpc, days) {
      const value = await rpc('admin_home_trends', { p_days: Math.max(7, days) });
      if (!rows(value?.series) || !value.series.length) return null;
      const window = days === 1 ? value.series.slice(-1) : value.series;
      const last = window.at(-1), totals = days === 1 ? last : value.totals;
      const daily = window.slice(-14).map(row => ({
        day: /^\d{4}-\d{2}-\d{2}$/.test(row?.day) ? row.day : null,
        metrics: measures(row, salesMeasures),
      })).filter(row => row.day && row.metrics.length);
      return {
        scope: days === 1 ? 'اليوم حتى لحظة القراءة بتوقيت دمشق' : daysText(days),
        metrics: measures(totals, salesMeasures),
        details: { daily, yesterday_same_hour: measures(value.yesterday, salesMeasures) },
      };
    } },
  operations: { title: 'متابعة الكباتن والطلبات المؤجلة', route: 'followups',
    guidance: 'late orders, captain follow-ups, overdue contacts and postponed orders',
    async read(rpc) {
      const [followups, attention] = await Promise.all([
        rpc('admin_followups', { p_filter: 'due', p_offset: 0 }), rpc('admin_attention'),
      ]);
      const byId = Object.fromEntries((rows(attention?.items) || []).filter(row =>
        ['stale', 'waiting', 'pricing'].includes(row?.id)).map(row => [row.id, number(row.count)]));
      return { metrics: [
        ...measures(followups?.counts, [['postponed', 'تأجيلات مفتوحة'], ['overdue', 'تأجيلات فات موعدها'],
          ['repeated', 'طلبات أُجّلت أكثر من مرة'], ['due', 'متابعات حان وقتها'], ['calls', 'اتصالات منتظرة']]),
        ...measures(byId, [['stale', 'طلبات بلا تغيير لأكثر من 24 ساعة'], ['waiting', 'طلبات بانتظار الإسناد'], ['pricing', 'طلبات تعديل سعر مفتوحة']]),
      ] };
    } },
  stock: { title: 'المخزون والتوريد', route: 'stock', guidance: 'stock shortages, reserved orders, pending supply requests',
    async read(rpc) {
      const value = await rpc('admin_stock_attention');
      return { metrics: measures(value?.counts, [['held_orders', 'طلبات تنتظر توفر مخزون'],
        ['open_requests', 'طلبات توريد بحاجة متابعة'], ['urgent_requests', 'طلبات توريد عاجلة']]) };
    } },
  catalogue: { title: 'المنتجات والأصناف', route: 'catalogue', guidance: 'product assortment, publication, catalogue, product demand and stock',
    async read(rpc, _days, question) {
      const value = await rpc('admin_catalogue'), products = rows(value?.products);
      if (!products || !rows(value?.collections)) return null;
      const normalized = normalize(question);
      const matching = products.filter(row => typeof row?.name === 'string' && normalize(row.name).length >= 3 &&
        normalized.includes(normalize(row.name)));
      const selected = (matching.length ? matching : products.filter(row => number(row?.sold_30d) > 0)
        .sort((a, b) => b.sold_30d - a.sold_30d)).slice(0, 5);
      const items = selected.flatMap(row => {
        const name = cleanLabel(row.name);
        const values = [...measures(row, [['sold_30d', 'قطع في طلبات مسلّمة آخر 30 يومًا']]),
          ...measures(row.stock, [['on_hand', 'قطع في المستودعات'], ['reserved', 'قطع محجوزة']])];
        return name && values.length ? [{ name, metrics: values }] : [];
      });
      return { scope: 'الكتالوج الحالي ومبيعات المنتجات المسلّمة بآخر 30 يومًا',
        metrics: measures({ total: products.length, collections: value.collections.length,
          issues: products.filter(row => rows(row?.issues)?.length).length },
        [['total', 'المنتجات في الكتالوج'], ['collections', 'المجموعات'], ['issues', 'المنتجات عليها ملاحظات كتالوج']]),
        details: { items, selection: matching.length ? 'منتجات ورد اسمها بالسؤال' : 'أعلى خمسة منتجات حسب القطع المسلّمة' },
        items,
      };
    } },
  teams: { title: 'الفرق والمسوّقات', route: 'teams', guidance: 'sales teams, active marketer membership, pending membership approvals',
    async read(rpc) {
      const value = await rpc('admin_team_directory', { p_filters: {}, p_limit: 1, p_offset: 0 });
      return { metrics: measures(value?.summary, [['teams', 'إجمالي الفرق'], ['active', 'فرق فعالة'],
        ['approved', 'مسوّقات بعضوية فعالة'], ['pending', 'عضويات بانتظار الموافقة']]) };
    } },
  coverage: { title: 'خريطة التوصيل والشحن', route: 'coverage', guidance: 'delivery coverage, provinces, shipping zones vs delivery zones',
    async read(rpc) {
      const value = await rpc('admin_shipping_coverage');
      const provinces = rows(value?.provinces);
      if (!provinces) return null;
      const areas = provinces.flatMap(province => rows(province.areas) || []);
      return { metrics: measures({
        provinces: provinces.length,
        delivery: areas.filter(row => row.active === true && row.mode === 'delivery').length,
        shipping: areas.filter(row => row.active === true && row.mode === 'shipping').length,
      }, [['provinces', 'المحافظات المسجلة'], ['delivery', 'مناطق توصيل مفعّلة'], ['shipping', 'مناطق شحن مفعّلة']]) };
    } },
  // Since 20261205150000 the administration does not settle with the shipping companies: a delivered parcel's price
  // sits on the shipping balance of the delivery captain who runs the shipping areas. Totals only, never names.
  shipping: { title: 'الشحن وأرصدة كباتن الشحن', route: 'shipping',
    guidance: 'carriers, in-flight shipments, the shipping balances the shipping captains owe the administration (it does not settle with the companies)',
    async read(rpc) {
      const value = await rpc('admin_shipping_overview');
      const companies = rows(value?.companies);
      if (!companies) return null;
      const totals = { companies: companies.filter(row => row.active === true).length };
      if (companies.every(row => number(row?.in_flight) !== null)) totals.in_flight = companies.reduce((sum, row) => sum + row.in_flight, 0);
      const officers = rows(value?.officers);
      if (officers && officers.every(row => number(row?.shipping_balance) !== null)) {
        totals.officers = officers.length;
        totals.shipping_balance = officers.reduce((sum, row) => sum + row.shipping_balance, 0);
      }
      return { metrics: measures(totals, [['companies', 'شركات شحن فعالة'], ['in_flight', 'شحنات قيد التوصيل'],
        ['officers', 'كباتن الشحن'], ['shipping_balance', 'أرصدة الشحن المستحقة على الكباتن', syp]]) };
    } },
  finance: { title: 'أرصدة المسوّقات وطلبات السحب', route: 'rewards', guidance: 'earnings ledger totals, withdrawal amounts, aggregate balances',
    async read(rpc) {
      const value = await rpc('earnings_admin_overview');
      return { metrics: [
        ...measures(value?.totals, [['positive', 'مجموع الأرصدة الموجبة', syp], ['held', 'المحجوز لطلبات السحب', syp],
          ['people', 'حسابات لها قيود في الدفتر']]),
        ...measures({ pending: rows(value?.withdrawals)?.length, negative: rows(value?.negative)?.length },
          [['pending', 'طلبات سحب مفتوحة'], ['negative', 'حسابات برصيد سالب']]),
      ] };
    } },
  ads: { title: 'التمويل الإعلاني', route: 'ad-funding', guidance: 'submitted and active Meta campaigns, ads waiting review or quote acceptance',
    async read(rpc) {
      const value = await rpc('ads_admin_workspace');
      const campaigns = rows(value?.campaigns);
      if (!campaigns) return null;
      const tally = countBy(campaigns, 'status', ['submitted', 'quoted', 'active', 'paused']);
      return { metrics: measures({ ...tally, total: campaigns.length }, [['total', 'الحملات المرسلة للإدارة'],
        ['submitted', 'حملات بانتظار المراجعة'], ['quoted', 'حملات بانتظار قبول السعر'], ['active', 'حملات نشطة'], ['paused', 'حملات موقوفة مؤقتًا']]),
        details: { enabled: value.enabled === true } };
    } },
  points: { title: 'نادي NatureCare Plus', route: 'points', guidance: 'club, loyalty, recorded member count',
    async read(rpc) {
      const value = await rpc('admin_club_members', { p_limit: 1, p_offset: 0 });
      return { metrics: measures(value, [['total', 'العضويات المقبولة أو الموقوفة في دليل النادي']]) };
    } },
  goals: { title: 'الأهداف والتحدّيات', route: 'my-goals', guidance: 'goal adoption and whether the personal goals and team challenges features are active',
    async read(rpc) {
      const value = await rpc('admin_goal_settings');
      return { metrics: measures(value?.usage, [['goals', 'أهداف غير مؤرشفة'], ['owners', 'أشخاص لديهم أهداف غير مؤرشفة'],
        ['support_open', 'طلبات دعم الأهداف المفتوحة']]),
        details: { personal_goals_enabled: value?.personal_goals_enabled === true, team_challenges_enabled: value?.team_challenges_enabled === true } };
    } },
  investments: { title: 'الاستثمار والإيداعات', route: 'investments', guidance: 'active principal, recovered principal, profit and pending deposits, investment accounts',
    async read(rpc) {
      const value = await rpc('invest_admin_overview');
      const currency = cleanLabel(value?.currency) || syp;
      return { metrics: measures(value?.totals, [['wallets', 'محافظ الاستثمار'], ['active_principal', 'رأس المال العامل', currency],
        ['recovered_principal', 'رأس المال المسترد', currency], ['realized_profit', 'الربح المحقق', currency],
        ['pending_deposit_count', 'طلبات إيداع قيد المتابعة'], ['pending_deposits', 'قيمة الإيداعات قيد المتابعة', currency]]) };
    } },
  diagnostics: { title: 'أخطاء التطبيقات', route: 'diagnostics', guidance: 'production app issues, aggregate critical and new app errors',
    async read(rpc, days) {
      const value = await rpc('diagnostics_directory', { p_filters: { days, environment: 'production' }, p_offset: 0 });
      return { scope: `آخر ${format.format(days)} يوم حسب آخر ظهور للمشكلة`, metrics: measures(value?.summary,
        [['issues', 'المشكلات المطابقة'], ['critical', 'المشكلات الحرجة غير المغلقة'], ['new', 'مشكلات جديدة']]) };
    } },
};

const sourceDocs = [
  { path: 'docs/project-map.ar.md', title: 'خريطة مشروع NatureCare', relevance: /مشروع|لوح|تطبيق|وسطاء|منتج|تكامل|النظام/ },
  { path: 'docs/master-work-plan.ar.md', title: 'خطة العمل الشاملة', relevance: /خطة|مراحل|تطوير|اولو|خريط|مستقبل/ },
  { path: 'docs/naturecare-apps-design-reference.ar.md', title: 'مرجع تصميم التطبيقات', relevance: /تصميم|انيميشن|حركه|تفضيلات|واجه|بصمه|كابتن|مسوقه|اضاف|تطبيق/ },
  { path: 'docs/ad-funding-preview.ar.md', title: 'دليل التمويل الإعلاني', relevance: /تمويل|اعلان|ميتا|حمله|ميتا/ },
  { path: 'docs/goals-audit-adr.ar.md', title: 'أهدافي وتحدّي الفريق', relevance: /اهداف|تحدي|هدف|نقاط/ },
  { path: 'docs/console-admin-ai.ar.md', title: 'دليل وكيل الإدارة', relevance: /وكيل|ذكاء|موديل|توكن|استهلاك/ },
];
const repository = 'louay1992/NatureCare';
const maxDocBytes = 768_000;

function normalize(text) {
  return text.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[ة]/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064b-\u065f]/g, '');
}

function cleanLabel(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/https?:\/\/\S+|\S+@\S+|\b(?:sk-|sb_secret_|sbp_)[\w-]+|\d{9,}/gi, '[محجوب]').trim().slice(0, 120);
}

async function docText(path, fetcher) {
  const response = await fetcher(`https://raw.githubusercontent.com/${repository}/main/${path}`, {
    headers: { Accept: 'text/plain' }, redirect: 'error', signal: AbortSignal.timeout(4500),
  });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxDocBytes) return null;
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let value = '', bytes = 0;
  try {
    while (true) {
      const { done, value: part } = await reader.read();
      if (done) return value + decoder.decode();
      bytes += part.byteLength;
      if (bytes > maxDocBytes) return null;
      value += decoder.decode(part, { stream: true });
    }
  } finally { await reader.cancel().catch(() => {}); }
}

async function projectDocs(question, fetcher) {
  const prompt = normalize(question);
  const stop = new Set(['مشروع', 'ناتشر', 'كير', 'بدي', 'شو', 'وين', 'عن', 'مين', 'فيني', 'كيف', 'ممكن', 'naturecare']);
  const terms = [...new Set(prompt.split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !stop.has(w)))].slice(0, 12);
  const selected = [sourceDocs[0], ...sourceDocs.slice(1).filter(doc => doc.relevance.test(prompt)).slice(-2)];
  const fetched = await Promise.allSettled(selected.map(async doc => {
    const text = await docText(doc.path, fetcher);
    if (!text) return null;
    const chunks = text.split(/\n(?=#{2,4}\s)/).map((part, index) => {
      const heading = normalize(part.split('\n')[0]);
      const content = normalize(part);
      const rank = terms.reduce((sum, term) => sum + (heading.includes(term) ? 4 : content.includes(term) ? 1 : 0), 0);
      const relevant = heading.match(/\p{L}/u) && doc.relevance.test(heading);
      return { text: part.trim().slice(0, 1050), rank: rank + (relevant ? 1 : 0), index };
    }).sort((a, b) => b.rank - a.rank || a.index - b.index).slice(0, 2).filter(chunk => chunk.text);
    return chunks.length ? { title: doc.title, url: `https://github.com/${repository}/blob/main/${doc.path}`, excerpts: chunks.map(chunk => chunk.text) } : null;
  }));
  return fetched.flatMap(row => row.status === 'fulfilled' && row.value ? [row.value] : []);
}

export const reportTopics = Object.freeze({ ...Object.fromEntries(Object.entries(definition).map(([id, report]) =>
  [id, report.guidance])), project: 'NatureCare project documentation, architecture, how apps and the console work, delivery plans' });
export const reportPeriods = [1, 7, 14, 30, 60];

export async function readReports(rpc, topics, days, question, fetcher = fetch) {
  // Model output only chooses keys. The caller session and predeclared SQL arguments govern each read.
  const ids = [...new Set(topics)].filter(id => Object.hasOwn(reportTopics, id)).slice(0, 4);
  const outcomes = await Promise.allSettled(ids.map(async id => {
    if (id === 'project') {
      const docs = await projectDocs(question, fetcher);
      return docs.length ? { id, title: 'وثائق مشروع NatureCare', scope: 'الوثائق في الفرع الرئيسي', docs } : null;
    }
    const report = definition[id];
    const result = await report.read(rpc, reportPeriods.includes(days) ? days : 7, question);
    return result?.metrics?.length ? { id, title: report.title, scope: current, route: report.route, ...result } : null;
  }));
  return {
    reports: outcomes.flatMap(row => row.status === 'fulfilled' && row.value ? [row.value] : []),
    unavailable: ids.flatMap((id, i) => outcomes[i].status !== 'fulfilled' || !outcomes[i].value ?
      [id === 'project' ? 'وثائق المشروع' : definition[id].title] : []),
  };
}

export function reportEvidence(reports) {
  return reports.flatMap(report => {
    if (report.docs) return report.docs.map(doc => ({
      title: doc.title, detail: 'وثائق المشروع في الفرع الرئيسي', source: { kind: 'reference', label: 'افتح المرجع', url: doc.url },
    }));
    const source = { kind: 'open-report', label: 'افتح القسم', route: report.route };
    return [{ title: report.title, detail: report.scope + '\n' + describeMeasures(report.metrics), source },
      ...(report.items || []).map(item => ({ title: item.name, detail: describeMeasures(item.metrics), source }))];
  });
}

function describeMeasures(metrics) {
  return metrics.map(({ label, value, unit }) => `${label} ${format.format(value)}${unit ? ' ' + unit : ''}`).join(' · ');
}
