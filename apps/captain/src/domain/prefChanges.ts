// What «تفضيلات الكابتن» can change, and how each change reads in «مراجعة التغييرات» (before ← after), so the captain's
// preferences count, list and undo their changes the same way as every marketer setting (draftChanges in
// @naturecare/ui). Pure, so it is tested without React Native.
import type { DraftField } from "../../../../packages/naturecare-ui/src/draft.ts";
import { parseLenses, serializeLenses, lensKeys, lensLabels, sortChoices, type LensKey } from "./lens.ts";
import { parseTabs, tabCatalog } from "./navigation.ts";
import type { Preferences } from "./preferences.ts";

export type PrefSection = "look" | "touch" | "nav" | "cards" | "orders" | "delivery" | "money" | "sale";

const onOff = (v: boolean) => (v ? "نعم" : "لا");
const pick = <K extends string>(labels: Record<K, string>) => (v: K) => labels[v] ?? v;

/** How each choice is called, everywhere it is offered, listed or reviewed. */
export const choiceNames = {
  theme: { cedar: "الأخضر", sun: "الشمس", coast: "الساحل", night: "الليل" },
  font: { normal: "عادي", large: "كبير" },
  motion: { full: "كاملة", reduced: "مخففة" },
  home: { home: "الجولة", orders: "الطلبات", account: "حسابي" },
  navStyle: { classic: "بأسماء", orb: "دائري", compact: "مدمج" },
  cardDensity: { comfortable: "مريح", compact: "متوازن", dense: "كشف" },
  cards: { compact: "مطوية", detailed: "مفتوحة" },
  reorder: { drag: "بالسحب", arrows: "بالأسهم" },
  deliveryHold: { "2": "ثانيتان", "3": "3 ثوانٍ", "5": "5 ثوانٍ", swipe: "سحب المقبض", tap: "لمسة واحدة" },
  basketView: { list: "قائمة", tiles: "بطاقات" },
  basketCount: { kinds: "الأصناف", units: "القطع" },
  hand: { right: "اليمنى", left: "اليسرى" },
  quickAction: { log: "سجّل رد الزبون", whatsapp: "رسالة واتساب", page: "أرسل رابط الطلب" },
  saleLayout: { list: "قائمة", grid: "شبكة" },
  saleStart: { catalog: "التصنيفات", fav: "المفضّلة", recent: "الأخيرة" },
  saleMargin: { manual: "بيدي", "5": "\u20665%\u2069", "10": "\u206610%\u2069" },
} as const;
const named = <K extends keyof typeof choiceNames>(key: K) => (v: Preferences) => pick(choiceNames[key] as Record<string, string>)(v[key] as string);

type Field = DraftField<Preferences> & { section: PrefSection };
const field = (section: PrefSection, key: keyof Preferences, label: string, show: (v: Preferences) => string): Field => ({ section, key, label, show });

/** One row per order state: its sort, and whether it is grouped by area. */
const lensFields: Field[] = lensKeys.map((state: LensKey) => {
  const read = (v: Preferences) => parseLenses(v.lenses)[state];
  return {
    section: "orders",
    key: "lens:" + state,
    label: `قائمة «${lensLabels[state]}»`,
    get: read,
    show: (v: Preferences) => {
      const lens = read(v);
      const sort = sortChoices[state].find((c) => c.key === lens.sort)?.label ?? lens.sort;
      return lens.joined && lens.group ? `${sort}، عرض مجمّع` : lens.group ? `${sort}، حسب المنطقة` : sort;
    },
    undo: (draft: Preferences, applied: Preferences) => ({ ...draft, lenses: serializeLenses({ ...parseLenses(draft.lenses), [state]: read(applied) }) }),
  };
});

/** The packing by product is a list or two columns. An older file may still say «progress»: what is left stands first in both now. */
export const packedAs = (v: Pick<Preferences, "basketView">): "list" | "tiles" => (v.basketView === "tiles" ? "tiles" : "list");
const yes = (key: keyof Preferences) => (v: Preferences) => onOff(v[key] as boolean);

export const prefFields: Field[] = [
  field("look", "theme", "ألوان التطبيق", named("theme")),
  field("look", "font", "حجم النص", named("font")),
  field("touch", "motion", "الحركة", named("motion")),
  field("touch", "haptics", "الاهتزاز عند اللمس", yes("haptics")),
  field("touch", "telecomSounds", "أصوات خدمات الاتصالات", yes("telecomSounds")),
  field("nav", "navTabs", "خانات الشريط السفلي", (v) => parseTabs(v.navTabs, v.privateProfit).map((id) => tabCatalog[id].label).join("، ")),
  field("nav", "home", "الشاشة الأولى", named("home")),
  field("nav", "navStyle", "شكل الشريط السفلي", named("navStyle")),
  field("nav", "navPlus", "البيع الخاص تحت الزهرة", yes("navPlus")),
  field("cards", "cardDensity", "حجم البطاقة", named("cardDensity")),
  field("cards", "cards", "المنتجات داخل البطاقة", named("cards")),
  field("cards", "cardAddress", "العنوان على البطاقة", yes("cardAddress")),
  field("cards", "cardNote", "ملاحظة الطلب على البطاقة", yes("cardNote")),
  field("cards", "cardContacts", "أزرار الاتصال على البطاقة", yes("cardContacts")),
  field("cards", "cardItems", "المنتجات على البطاقة", yes("cardItems")),
  field("cards", "swipeOrder", "سحب البطاقة", yes("swipeOrder")),
  field("cards", "swipeFast", "السحب السريع", yes("swipeFast")),
  field("cards", "hand", "اليد التي تمسك بها الهاتف", named("hand")),
  field("cards", "quickAction", "أول إجراء عند الضغط المطوّل", named("quickAction")),
  ...lensFields,
  field("orders", "askPlan", "اسألني عن وقتي عند بدء التوصيل", yes("askPlan")),
  field("orders", "reorder", "كيف ترتّب بيدك", named("reorder")),
  field("orders", "manualOrders", "ترتيبك اليدوي", (v) => (v.manualOrders ? "موجود" : "بلا")),
  field("orders", "areaOrder", "ترتيب المناطق", (v) => (v.areaOrder ? "ترتيبك" : "الأصلي")),
  field("orders", "statusOrder", "ترتيب الحالات", (v) => (v.statusOrder ? "ترتيبك" : "الأصلي")),
  field("delivery", "deliveryHold", "تأكيد التسليم", named("deliveryHold")),
  { section: "delivery", key: "basketView", label: "شكل «حسب الصنف» في التجهيز", get: packedAs, show: (v) => choiceNames.basketView[packedAs(v)] },
  field("delivery", "basketCount", "ماذا يعدّ رقم كل كيس", named("basketCount")),
  field("delivery", "scanVolumeKey", "زر الصوت يمسح الباركود", yes("scanVolumeKey")),
  field("sale", "privateProfit", "إضافة ربحي", yes("privateProfit")),
  field("sale", "saleMargin", "اقتراح الربح", named("saleMargin")),
  field("sale", "saleStart", "أول ما يظهر في البيع", named("saleStart")),
  field("sale", "saleLayout", "شكل منتجات البيع", named("saleLayout")),
  field("sale", "saleQuick", "إضافة بلمسة", yes("saleQuick")),
  field("sale", "saleAvailable", "إخفاء النافد", yes("saleAvailable")),
  field("sale", "saleAgain", "ابدأ بيعاً آخر بعد كل بيع", yes("saleAgain")),
  field("money", "hideBalance", "إخفاء المبالغ على الشاشة", yes("hideBalance")),
  field("money", "hideNotificationAmounts", "إخفاء المبالغ في الإشعارات", yes("hideNotificationAmounts")),
];

/** The section that holds a change, for the gold dot on its tile. */
export const sectionOf = (key: string) => prefFields.find((f) => f.key === key)?.section;
