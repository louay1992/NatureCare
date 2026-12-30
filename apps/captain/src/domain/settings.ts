// «الإعدادات»: the sections of the directory, every setting under the name he would search it by, and what goes back to its origin. Pure.
import { draftChanges } from "../../../../packages/naturecare-ui/src/draft.ts";
import { matchesEntry } from "./directory.ts";
import { lensLabels, parseLenses, sortChoices } from "./lens.ts";
import { parseTabs, serializeTabs } from "./navigation.ts";
import { choiceNames, prefFields, type PrefSection } from "./prefChanges.ts";
import { defaults, type Preferences } from "./preferences.ts";

/** Two sections are kept in his account and not on the phone: the messages and follow-up, and the shipping settings. */
export type SettingSection = PrefSection | "messages" | "shipping";
export const sections: Record<SettingSection, { title: string; icon: string }> = {
  cards: { title: "بطاقات الطلبات", icon: "tag" },
  orders: { title: "ترتيب القوائم", icon: "sort" },
  delivery: { title: "التجهيز والتسليم", icon: "door" },
  messages: { title: "الرسائل والمتابعة", icon: "wa" },
  sale: { title: "البيع الخاص", icon: "cart" },
  shipping: { title: "إعدادات الشحن", icon: "truck" },
  look: { title: "المظهر وحجم النص", icon: "palette" },
  touch: { title: "الحركة واللمس والصوت", icon: "flash" },
  nav: { title: "البداية والشريط السفلي", icon: "home" },
  money: { title: "الخصوصية والقفل", icon: "shield" },
};
export const work: SettingSection[] = ["cards", "orders", "delivery", "messages", "sale", "shipping"], screenOf: SettingSection[] = ["look", "touch", "nav"];

/** `id`: the control that answers it, on its section's page and in a search alike. */
export type Setting = { id: string; section: SettingSection; title: string; words: string; keys: string[] };
const one = (id: string, section: SettingSection, title: string, words: string, ...keys: string[]): Setting => ({ id, section, title, words, keys });
export const settings: Setting[] = [
  one("theme", "look", "ألوان التطبيق", "ثيم لون شمس ليل داكن ساحل اخضر وضوح", "theme"),
  one("font", "look", "حجم النص", "خط كبير تكبير قراءة", "font"),
  one("motion", "touch", "الحركة", "حركات انيميشن تقليل مخففة دوخة", "motion"),
  one("haptics", "touch", "الاهتزاز عند اللمس", "هزاز رجاج", "haptics"),
  one("sounds", "touch", "أصوات خدمات الاتصالات", "صوت نغمة", "telecomSounds"),
  one("density", "cards", "حجم البطاقة", "كثافة مريح متوازن مكثف كشف عدد الطلبات", "cardDensity"),
  one("shows", "cards", "ما تعرضه البطاقة", "عنوان شارع ملاحظة زر اتصال منتجات اصناف كمية مطوية مفتوحة", "cards", "cardAddress", "cardNote", "cardContacts", "cardItems"),
  one("swipe", "cards", "سحب البطاقة", "سحب اتصال حالة سريع خاطف", "swipeOrder", "swipeFast"),
  one("hand", "cards", "اليد التي تمسك بها الهاتف", "يمين يسار يمنى يسرى اعسر", "hand"),
  one("quick", "cards", "أول إجراء عند الضغط المطوّل", "اختصار تأكيد واتساب صفحة سجل رابط", "quickAction"),
  one("lenses", "orders", "ترتيب كل قائمة وشكلها", "جديد قيد التوصيل متابعة مؤجلة منتهية منطقة مبلغ", "lenses"),
  one("askPlan", "orders", "اسألني عن وقتي عند بدء التوصيل", "ملاحظة موعد وقت الوصول", "askPlan"),
  one("reorder", "orders", "كيف ترتّب بيدك", "سحب اسهم ترتيب يدوي", "reorder"),
  one("hold", "delivery", "تأكيد التسليم", "ضغط مطول ثواني سحب زر لمسة", "deliveryHold"),
  one("basket", "delivery", "شكل «حسب الصنف» في التجهيز", "سلة اكياس قائمة بطاقات فقاعة", "basketView", "basketSide"),
  one("count", "delivery", "ماذا يعدّ رقم التجهيز", "عداد سلة قطع اصناف", "basketCount"),
  one("scan", "delivery", "زر الصوت يمسح الباركود", "ماسح سكان كاميرا", "scanVolumeKey"),
  one("templates", "messages", "رسائل واتساب الجاهزة", "لم يرد هاتف مغلق نص رسالة قالب"),
  one("level", "messages", "كم مرة أذكّرك بالمؤجل", "متابعة تذكير هادئ متوازن مكثف"),
  one("hours", "messages", "أوقات عملك والملخص اليومي", "دوام بداية نهاية ملخص ساعة"),
  one("profit", "sale", "إضافة ربحي", "ربح هامش سعر نسبة اقتراح", "privateProfit", "saleMargin"),
  one("shelf", "sale", "كيف تُفتح منتجات البيع", "مفضلة تصنيفات شبكة قائمة نافد لمسة", "saleStart", "saleLayout", "saleQuick", "saleAvailable"),
  one("again", "sale", "ابدأ بيعاً آخر بعد كل بيع", "بيع متكرر", "saleAgain"),
  one("home", "nav", "الشاشة الأولى", "بداية فتح يبدا", "home"),
  one("bar", "nav", "خانات الشريط السفلي", "تبويب قائمة تنقل", "navTabs"),
  one("shape", "nav", "شكل الشريط السفلي", "دائري مدمج اسماء زهرة زائد", "navStyle", "navPlus"),
  one("amounts", "money", "إخفاء المبالغ على الشاشة", "رصيد عهدة خصوصية", "hideBalance"),
  one("notices", "money", "إخفاء المبالغ في الإشعارات", "شاشة القفل", "hideNotificationAmounts"),
  one("lock", "money", "الدخول بالبصمة", "قفل بصمة امان كلمة المرور اقفل"),
];
/** The pages and acts that a search in the settings leads to. */
export type SettingWay = { id: "diagnostics" | "ring" | "updates" | "permissions" | "profile" | "shipping" | "sign-out"; title: string; icon: string; words: string };
export const ways: SettingWay[] = [
  { id: "diagnostics", title: "وصول الإشعارات", icon: "bell", words: "تنبيهات اشعارات فحص تجربة اتصال" },
  { id: "ring", title: "رنين الطلب السريع", icon: "flash", words: "نغمة صوت جرس اهتزاز رن دقيقة صامت قفل عرض سريع مستعجل" },
  { id: "updates", title: "تحديث التطبيق", icon: "refresh", words: "اصدار تنزيل نسخة" },
  { id: "permissions", title: "أذونات الهاتف", icon: "shield", words: "كاميرا اذن" },
  { id: "profile", title: "بطاقتي", icon: "user", words: "ملف شخصي هاتف اسم" },
  { id: "shipping", title: "إعدادات الشحن", icon: "truck", words: "ايام مواعيد استلام استرداد رسوم تحصيل رسالة تذكير بوليصة" },
  { id: "sign-out", title: "الخروج من هذا الحساب", icon: "logout", words: "تسجيل خروج" },
];
export type Can = { shipping: boolean; messages: boolean; /** This phone can open the app with a fingerprint. */ lock: boolean };
export function findSettings(query: string, can: Can): { blocks: Setting[]; ways: SettingWay[] } {
  if (!query.trim()) return { blocks: [], ways: [] };
  const has = (id: string, section?: string) => (id === "lock" ? can.lock : id === "shipping" || section === "shipping" ? can.shipping : section === "messages" ? can.messages : true);
  return {
    blocks: settings.filter((s) => has(s.id, s.section) && matchesEntry(query, s.title, s.words, sections[s.section].title)).slice(0, 5),
    ways: ways.filter((w) => has(w.id) && matchesEntry(query, w.title, w.words)),
  };
}

/** One line under a section's name: how it stands now. */
export function sectionNow(section: Exclude<SettingSection, "messages" | "shipping">, v: Preferences, phone?: { lock: boolean }): string {
  const runs = (on: boolean) => (on ? "يعمل" : "متوقف");
  switch (section) {
    case "look": return `${choiceNames.theme[v.theme]}، نص ${choiceNames.font[v.font]}`;
    case "touch": return `الحركة ${choiceNames.motion[v.motion]}، الاهتزاز ${runs(v.haptics)}`;
    case "cards": return `${choiceNames.cardDensity[v.cardDensity]}، السحب ${runs(v.swipeOrder)}`;
    case "orders": { const sort = parseLenses(v.lenses).in_delivery.sort; return `${lensLabels.in_delivery}: ${sortChoices.in_delivery.find((c) => c.key === sort)?.label ?? ""}`; }
    case "delivery": return `تأكيد التسليم: ${choiceNames.deliveryHold[v.deliveryHold]}`;
    case "sale": return !v.privateProfit ? "بسعر الإدارة، بلا ربح" : v.saleMargin === "manual" ? "ربحك تكتبه بيدك" : `ربحك ${choiceNames.saleMargin[v.saleMargin]}`;
    case "nav": return `يبدأ على «${choiceNames.home[v.home]}»`;
    case "money": return `المبالغ ${v.hideBalance ? "مخفية" : "ظاهرة"}${phone ? `، البصمة ${phone.lock ? "مفعّلة" : "متوقفة"}` : ""}`;
  }
}

/** The sections that are not as they came, and what in each would go back. */
export function resettable(draft: Preferences): { section: PrefSection; names: string[] }[] {
  const changed = draftChanges(defaults, draft, prefFields), by = new Map<PrefSection, string[]>();
  for (const change of changed) {
    const field = prefFields.find((f) => f.key === change.key)!;
    by.set(field.section, [...(by.get(field.section) ?? []), field.label]);
  }
  return [...work, ...screenOf, "money" as const].flatMap((section) => { const names = by.get(section as PrefSection); return names ? [{ section: section as PrefSection, names }] : []; });
}
export function resetTo(draft: Preferences, chosen: PrefSection[]): Preferences {
  let next = draft;
  for (const field of prefFields) if (chosen.includes(field.section)) next = field.undo ? field.undo(next, defaults) : { ...next, [field.key]: defaults[field.key as keyof Preferences] };
  // «أرباحي» has no place in the bar without his private profit.
  return next.navTabs === draft.navTabs && next.privateProfit === draft.privateProfit ? next : { ...next, navTabs: serializeTabs(parseTabs(next.navTabs, next.privateProfit)) };
}
