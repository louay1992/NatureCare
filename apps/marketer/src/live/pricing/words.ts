// The counts of pricing in Arabic, once for the desk, the library and the row under the banner.
import type { Outcome } from "./desk.ts";

const counted = (n: number, one: string, two: string, few: string, many: string) => {
  const tail = n % 100;
  return n === 1 ? one : n === 2 ? two : `${n} ${tail >= 3 && tail <= 10 ? few : tail >= 11 ? many : one.split(" ")[0]}`;
};
/** «منتج واحد»، «منتجين»، «5 منتجات»، «40 منتجاً»: after «سعر». */
export const ofProducts = (n: number) => counted(n, "منتج واحد", "منتجين", "منتجات", "منتجاً");
export const productsText = (n: number) => counted(n, "منتج واحد", "منتجان", "منتجات", "منتجاً");
export const changeText = (n: number) => `سيتغيّر سعر ${ofProducts(n)}`;
export const changedText = (n: number) => `تغيّر سعر ${ofProducts(n)}`;
export const tiersEdited = (n: number) => `عدّلتِ ${counted(n, "شريحة واحدة", "شريحتين", "شرائح", "شريحة")}`;
/** What she should know about some of the new prices, without stopping her. */
export const noteText = ({ capped, high }: Outcome) => [
  capped && `${counted(capped, "قطعة واحدة تأخذ", "قطعتان تأخذان", "قطع تأخذ", "قطعة تأخذ")} أعلى ربح مسموح لها`,
  high && `${counted(high, "سعر واحد", "سعران", "أسعار", "سعراً")} أعلى من المعتاد`,
].filter(Boolean).join("، و");

export const restoredText = (restored: number, kept: number) => (restored ? `رجع سعر ${ofProducts(restored)}` : "لم يبقَ سعر يحتاج للرجوع") +
  (kept ? `، وبقي ${productsText(kept)} كما عدّلتِه بعدها.` : ".");

/** «8 دقائق» left to undo, rounded up; "" once it is over. */
export const minutesLeft = (seconds: number) => {
  if (seconds <= 0) return "";
  const m = Math.ceil(seconds / 60);
  return counted(m, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة");
};
/** «الآن»، «قبل 5 دقائق»، «أمس»: when a template was last used. */
export function agoText(at: string | null, now: number) {
  const s = at ? Math.round((now - Date.parse(at)) / 1000) : NaN;
  if (!Number.isFinite(s)) return "لم يُستخدم بعد";
  if (s < 90) return "استُخدم الآن";
  if (s < 3600) return `استُخدم قبل ${counted(Math.round(s / 60), "دقيقة", "دقيقتين", "دقائق", "دقيقة")}`;
  if (s < 86400) return `استُخدم قبل ${counted(Math.round(s / 3600), "ساعة", "ساعتين", "ساعات", "ساعة")}`;
  const d = Math.round(s / 86400);
  return d < 60 ? `استُخدم قبل ${counted(d, "يوم", "يومين", "أيام", "يوماً")}` : "استُخدم قبل مدة";
}

/** Why a new product was not priced by itself. */
export const autoReason: Record<string, string> = {
  limit: "نسبة القالب أعلى من الربح المسموح له",
  unavailable: "غير متاح للبيع الآن",
  offer: "ضمن عرض للشركة",
  template: "القالب تغيّر قبل تسعيره",
  error: "تعذّر تسعيره، وسنعيد المحاولة",
};
