import { normalize } from "./message.ts";
import type { Answer, Environment } from "./conversation.ts";
import type { Board, Group, Topic } from "./followup.ts";
import { reviewedArticle } from "./agentReview.ts";

// Local directory: the only actions are literal follow-up questions. Selecting one
// takes the normal access, market, consent and route checks again.
type Entry = { words: string; action: string; group: Group; article?: Topic; supervisor?: boolean };
const guide: Entry[] = [
  {
    group: "orders",
    words: "اوردر طلب طلبات طلباتي متابعه تتبع سابقه متاخر توصيلات",
    action: "راجعي طلباتي السابقة",
    article: "orders.followup",
  },
  { group: "orders", words: "اعاده تكرار سابق تاني كرري", action: "طلب سابق" },
  { group: "orders", words: "يومي خطه اولويات اليوم وقت مهام ابدا", action: "خطوة اليوم" },
  {
    group: "sales",
    words: "تسعير ربح ربحي ارباح سقف اسعار خطط نسبه تثبيت سعر",
    action: "ساعديني أضبط ربحي",
    article: "sales.pricing",
  },
  {
    group: "sales",
    words: "شحن توصيل اجور تسليم استلام منطقه اجره",
    action: "كم أجرة التوصيل؟",
    article: "sales.delivery",
  },
  {
    group: "sales",
    words: "استعمال استخدام طريقه عبوه كيفيه",
    action: "طريقة الاستخدام؟",
    article: "products.usage",
  },
  {
    group: "sales",
    words: "تحذيرات تنبيهات احتياطات تحذير حذر",
    action: "شو التحذيرات؟",
    article: "products.warnings",
  },
  { group: "sales", words: "هديه هدايا ميزانيه", action: "بدي هدية" },
  {
    group: "practice",
    words: "تدريب اعتراض اقناع متردده مبيعات الزبونه",
    action: "دربيني على اعتراض الزبونة",
  },
  { group: "practice", words: "غالي غاليه اعتراض رد جواب", action: "قالت غالي شو جاوبها؟" },
  { group: "account", words: "محفظه قبض سحب تحويل رصيد حركات", action: "كيف بسحب الرصيد؟" },
  { group: "account", words: "مكافاه هدايا نقاط نادي بلس اهداف هدف", action: "شو وضع هدفي؟" },
  {
    group: "account",
    words: "فريق مسوقات عضوات انضمام مشرفه",
    action: "شو أداء فريقي هالأسبوع؟",
    supervisor: true,
  },
  { group: "account", words: "ذاكره تفضيلات تذكري اسلوب نبره", action: "تفضيلاتي" },
  { group: "account", words: "محادثات مسودات مسوده محفوظات استئناف", action: "مسوداتي" },
  { group: "account", words: "موافقه خصوصيه استهلاك وحدات رصيد مساعد", action: "رصيد المساعد" },
];
const stem = (w: string) => w.replace(/^(?:وال|بال|لل|ال)/, "");
const words = (s: string) =>
  new Set(
    normalize(s)
      .split(" ")
      .map(stem)
      .filter((w) => w.length >= 3),
  );
const entries = guide.map((entry) => ({ ...entry, tokens: words(entry.words) }));
const prefix =
  /^(?:(?:بدي|ممكن) )?(?:(?:دوري|فتشي|ابحثي|بحث) (?:بالنظام|بكل شي|بكل الاقسام|بالمعرفه|في النظام)|دليل النظام|مركز المعرفه)(?: عن)?(?: |$)/;

export function guideAnswer(raw: string, env: Environment, articles: Board["articles"]): Answer | undefined {
  const q = normalize(raw);
  if (!env.privateAgent || !prefix.test(q)) return;
  const query = q.replace(prefix, "").trim();
  const tokens = words(query);
  const allow = (group: Group) => !env.disabled?.includes(group);
  const hits = entries
    .flatMap((entry) => {
      if ((entry.supervisor && !env.warda) || !allow(entry.group)) return [];
      const article = entry.article ? reviewedArticle(articles, entry.article, query) : undefined;
      const evidenceWords = words(article?.text ?? "");
      const score = [...tokens].reduce(
        (n, t) => n + (entry.tokens.has(t) ? 4 : evidenceWords.has(t) ? 1 : 0),
        0,
      );
      return score > 0 || !query ? [{ entry, article, score }] : [];
    })
    .sort((a, b) => b.score - a.score);
  // Only surface text for a single clear topic. Do not retain it in a later reply.
  const evidence = query && hits[0] && hits[0].score > (hits[1]?.score ?? 0) ? hits[0].article : undefined;
  const ids = query && allow("sales") ? env.search.find(query) : [];
  const items = ids.slice(0, 3);
  const prompts = hits.slice(0, 4).map((h) => h.entry.action);
  const state = { ids: items, pool: ids, topic: "guide" };
  const text = [
    !query ? "اسأليني مثلاً «دوري بالنظام عن التسعير» أو اكتبي اسم عبوة." : "",
    items.length ? "لقيت " + ids.length + " نتيجة بالمعرض. اختاري العبوة لنتأكّد من تفاصيلها." : "",
    prompts.length ? "فيكي تكمّلي من هون. شو بتحبّي نراجع؟" : "",
    query && !evidence ? "ما لقيت مقال معتمد يجاوب هالسؤال بوضوح." : "",
    !prompts.length && !items.length ? "جرّبي اسم العبوة أو اسم الخدمة مثل التسعير." : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    state,
    ids: items,
    prompts,
    kind: "fact",
    text,
    source: "دليل النظام" + (items.length ? " · المعرض المحمّل" : ""),
    evidence,
  };
}
