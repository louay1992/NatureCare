import { type Data, fail, keys, object } from "./laboratory.ts";

// Editorial changes rotate the source. Never convert free-form suggestions to claims.
export const topics = {
  "orders.followup": [
    "orders.contact.v1",
    "نسخ الرسالة ما بيعني إنك تواصلتي. بعد التواصل افتحي المتابعة من سجل الطلب.",
  ],
  "sales.pricing": ["pricing.profit.v1", "التنبيه بيلفت نظرك للربح. السقف حدّ ما فينا نتجاوزه إذا كان مطبّق."],
  "sales.delivery": [
    "delivery.quote.v1",
    "التوصيل بيتغيّر حسب المنطقة وطريقة الاستلام. راجعي الأجرة قبل ما تبعتي السعر.",
  ],
  "products.usage": [
    "catalogue.usage.v1",
    "راجعي طريقة الاستخدام بخيار العبوة نفسه. ما منعمّمها على باقي الخيارات.",
  ],
  "products.warnings": [
    "catalogue.caution.v1",
    "إذا كان السؤال عن حالة صحية خاصة، خلي الزبونة تستشير طبيب أو صيدلي.",
  ],
};
type Topic = keyof typeof topics;
const routeKeys = ["orders", "sales", "practice", "account", "provider.check"];
const version = (v: unknown) => Number.isSafeInteger(v) && Number(v) >= 0;
export const fields = {
  desk: [],
  tone: ["tone", "version"],
  report: ["target", "reason"],
  editor: [],
  draft: ["target", "version"],
  publish: ["target", "version"],
  withdrawTopic: ["target", "version"],
  trial: ["target", "version", "policy"],
  adopt: ["target", "version", "policy"],
  undo: ["target", "version", "policy"],
};
export function requestFor(
  action: string,
  body: Data,
  owner: boolean,
  plan: string | undefined,
  model: string | null,
) {
  const { target, version: v, reason, tone, policy: p } = body;
  if (owner !== !["desk", "tone", "report"].includes(action)) return null;
  if (action === "desk" || action === "editor") return {};
  if (action === "tone") {
    if (!version(v) || !(tone === null || (plan === "warda" && (tone === "short" || tone === "warm")))) {
      return null;
    }
    return { tone, version: v };
  }
  if (typeof target !== "string") return null;
  if (Object.hasOwn(topics, target)) {
    if (action === "report") return reason === "missing" || reason === "inaccurate" ? { target, reason } : null;
    if (!["draft", "publish", "withdrawTopic"].includes(action) || !version(v)) return null;
    return { target, version: v, source: topics[target as Topic][0] };
  }
  if (
    !routeKeys.includes(target) || !["trial", "adopt", "undo"].includes(action) || !version(v) ||
    !object(p) || !keys(p, ["provider", "model", "limit", "timeout"]) ||
    !Number.isInteger(p.limit) || Number(p.limit) < 1 ||
    Number(p.limit) > (target === "provider.check" ? 1 : 3) ||
    !Number.isInteger(p.timeout) || Number(p.timeout) < 2 ||
    Number(p.timeout) > (target === "provider.check" ? 5 : 30)
  ) return null;
  // No external route for real orders or text. Only a pinned, recently verified model may be selected for health.
  if (
    !(p.provider === "manual" && p.model === "none") &&
    !(target === "provider.check"
      ? ((p.provider === "openai" && model && p.model === model) ||
        (p.provider === "inherit" && p.model === "configured" && action === "undo"))
      : p.provider === "local" && p.model === "rules-v1")
  ) return null;
  return { target, version: v, policy: p };
}

export function projectDesk(result: Data, owner: boolean, knowledge: boolean, model: string | null) {
  if (!result.ok) return result;
  if (owner) return { ...result, templates: topics, model: result.verified === true ? model : null };
  if (!Array.isArray(result.published) || !object(result.routes)) return fail("unavailable");
  const articles: Data[] = [];
  if (knowledge) {
    for (const row of result.published) {
      if (!object(row) || typeof row.topic !== "string" || !Object.hasOwn(topics, row.topic)) continue;
      const [source, text] = topics[row.topic as Topic];
      if (row.source === source && typeof row.until === "string" && Date.parse(row.until) > Date.now()) {
        articles.push({ topic: row.topic, source, version: row.version, until: row.until, text });
      }
    }
  }
  return {
    ok: true,
    articles,
    routes: result.routes,
    tone: result.tone,
    version: result.version,
    synced: result.synced,
  };
}
