// Shared wire contract only. No user, order, catalogue, price, tool action, product id or transcript.
export const intents = [
  "discover",
  "compare",
  "choose",
  "usage",
  "warnings",
  "ingredients",
  "description",
  "category",
  "alternative",
  "complement",
  "post",
  "reply",
  "design",
  "photo",
  "coach",
  "clarify",
  "explain",
  "local",
  "safety",
] as const;
export type Intent = (typeof intents)[number];
export type Direction = { intent: Intent; keywords: string; pick: number; copy: string };
export type Question = {
  text: string;
  context: "start" | "list" | "item" | "draft" | "coach";
  previous: string;
};
export const acceptance = "assisted-text-v1";
const privateText =
  /[\p{N}@#/:\\+<>{}=]|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]|اسم(?:ها|ي| الزبون)|رقم|موبايل|جوال|هاتف|تلفون|منزل|بناي[هة]|عمارة|طابق|شارع|عنوان|فاتور|طلب(?:ي|يه|ية|ات)|رصيد|محفظ|ربح|فريق(?:ي|ها|ه|ك|نا)|مسو[ّ]?قات(?:ي|ها|ه|ك|نا)|كابتن|كلم[ةه] (?:سر|مرور)|إيميل|بريد|حامل|حساسي|دواء|طبيب|تشخيص|تحويل|password|token|secret|https?|www\./iu;
export function shareable(value: unknown, limit = 380): value is string {
  return (
    typeof value === "string" &&
    value.length <= limit &&
    !/\b(?:order[s]?|address|customer|wallet|phone|otp|passcode|profit|account|member|balance|invoice|email|contact|whatsapp)\b|رمز التحقق|هويتي|بياناتي|عضويتي|زبونتي اسم|اوردراتي|تليفون|واتسها/i.test(value.normalize("NFKC").replace(/[\u064b-\u065fـ]/g,"")) &&
    !privateText.test(value.normalize("NFKC").replace(/[\u064b-\u065fـ]/g, ""))
  );
}
export function isQuestion(data: unknown): data is Question {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const q = data as Question;
  return (
    Object.keys(q).length === 3 &&
    shareable(q.text) &&
    !!q.text.trim() &&
    shareable(q.previous, 140) &&
    typeof q.context === "string" &&
    ["start", "list", "item", "draft", "coach"].includes(q.context)
  );
}
export function isDirection(data: unknown): data is Direction {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const d = data as Direction;
  return (
    Object.keys(d).length === 4 &&
    intents.includes(d.intent) &&
    Number.isInteger(d.pick) &&
    d.pick >= 0 &&
    d.pick <= 3 &&
    shareable(d.keywords, 80) &&
    shareable(d.copy, d.intent==="explain"?800:340) &&
    !/سعر|شرك[هة]|توصيل|تسليم|متوفر|موجود|مخزون|انرسل|انحفظ|تم |ارسلت|بعثت|ثبتت|مضمون|يعالج|يشفي|مفعول|نتيج[هة]|آمن|امن |فعالي|حسم|خصم|ليره|ليرة|تخفيض|علاج|تنحيف|مكونات|استخدام|ضمان|\b(?:price|offer|sale|safe|cure|delivery)\b/i.test(
      d.copy.normalize("NFKC").replace(/[\u064b-\u065fـ]/g, ""),
    )
  );
}
