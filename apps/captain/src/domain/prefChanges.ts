// What «تفضيلات الكابتن» can change, and how each change reads in «مراجعة التغييرات» (before ← after), so the captain's
// preferences count, list and undo their changes the same way as every marketer setting (draftChanges in
// @naturecare/ui). Pure, so it is tested without React Native.
import type { DraftField } from "../../../../packages/naturecare-ui/src/draft.ts";
import { parseLenses, serializeLenses, lensKeys, lensLabels, sortChoices, type LensKey } from "./lens.ts";
import { parseTabs, tabCatalog } from "./navigation.ts";
import type { Preferences } from "./preferences.ts";

export type PrefSection = "look" | "nav" | "cards" | "orders" | "delivery" | "money" | "sale";

const onOff = (v: boolean) => (v ? "مفعّل" : "متوقف");
const shown = (v: boolean) => (v ? "ظاهر" : "مخفي");
const pick = <K extends string>(labels: Record<K, string>) => (v: K) => labels[v] ?? v;

const themes = pick({ cedar: "أخضر NatureCare", coast: "أزرق الساحل", night: "ليل عميق", sun:"وضوح تحت الشمس" });
const fonts = pick({ normal: "عادي", large: "كبير" });
const motions = pick({ full: "كاملة", reduced: "مخففة" });
const homes = pick({ home: "اليوم", orders: "الطلبات", account: "حسابي" });
const navStyles = pick({ classic: "الشريط الحالي", orb: "المؤشر الدائري", compact: "المدمج" });
const densities = pick({ comfortable: "مريحة", compact: "متوسطة", dense: "مكثّفة" });
const cardItems = pick({ compact: "مطوية", detailed: "مفتوحة" });
const reorders = pick({ drag: "السحب والإفلات", arrows: "الأسهم" });
const holds = pick({ "2": "ثانيتان", "3": "3 ثوانٍ", "5": "5 ثوانٍ", swipe: "اسحب للتأكيد", tap: "زر تأكيد" });
const basketViews = pick({ list: "قائمة", tiles: "بطاقات", progress: "حسب الجاهزية" });
const basketCounts = pick({ kinds: "الأصناف المتبقية", units: "القطع المتبقية" });
const sides = pick({ left: "يسار", right: "يمين" });

type Field = DraftField<Preferences> & { section: PrefSection };
const field = (section: PrefSection, key: keyof Preferences, label: string, show: (v: Preferences) => string): Field => ({ section, key, label, show });

/** One row per order state: its sort, and whether it is grouped by area. */
const lensFields: Field[] = lensKeys.map((state: LensKey) => {
  const read = (v: Preferences) => parseLenses(v.lenses)[state];
  return {
    section: "orders",
    key: "lens:" + state,
    label: `ترتيب «${lensLabels[state]}»`,
    get: read,
    show: (v: Preferences) => {
      const lens = read(v);
      const sort = sortChoices[state].find((c) => c.key === lens.sort)?.label ?? lens.sort;
      return lens.joined && lens.group ? `${sort}، عرض مجمّع` : lens.group ? `${sort}، حسب المنطقة` : sort;
    },
    undo: (draft: Preferences, applied: Preferences) => ({ ...draft, lenses: serializeLenses({ ...parseLenses(draft.lenses), [state]: read(applied) }) }),
  };
});

export const prefFields: Field[] = [
  field("look", "theme", "الثيم", (v) => themes(v.theme)),
  field("look", "font", "حجم النص", (v) => fonts(v.font)),
  field("look", "motion", "الحركة", (v) => motions(v.motion)),
  field("look", "telecomSounds", "أصوات الاتصالات", (v) => onOff(v.telecomSounds)),
  field("look", "haptics", "الاهتزاز عند التفاعل", (v) => onOff(v.haptics)),
  field("nav", "home", "الشاشة الأولى", (v) => homes(v.home)),
  field("nav", "navStyle", "شكل القائمة", (v) => navStyles(v.navStyle)),
  field("nav", "navTabs", "خانات القائمة", (v) => parseTabs(v.navTabs, v.privateProfit).map((id) => tabCatalog[id].label).join("، ")),
  field("nav", "navPlus", "زر «+» للبيع الخاص", (v) => shown(v.navPlus)),
  field("cards", "cardDensity", "كثافة البطاقات", (v) => densities(v.cardDensity)),
  field("cards", "cards", "منتجات الطلب على البطاقة", (v) => cardItems(v.cards)),
  field("cards", "cardAddress", "العنوان على البطاقة", (v) => shown(v.cardAddress)),
  field("cards", "cardNote", "ملاحظة الطلب على البطاقة", (v) => shown(v.cardNote)),
  field("cards", "cardContacts", "أزرار الاتصال على البطاقة", (v) => shown(v.cardContacts)),
  field("cards", "cardItems", "أسماء المنتجات على البطاقة", (v) => shown(v.cardItems)),
  ...lensFields,
  field("orders", "reorder", "طريقة الترتيب اليدوي", (v) => reorders(v.reorder)),
  field("orders", "askPlan", "السؤال عن ملاحظتي ووقتي عند بدء التوصيل", (v) => onOff(v.askPlan)),
  field("orders", "manualOrders", "ترتيبي اليدوي للطلبات", (v) => (v.manualOrders ? "مخصّص" : "الافتراضي")),
  field("orders", "areaOrder", "ترتيب مجموعات المناطق", (v) => (v.areaOrder ? "مخصّص" : "الافتراضي")),
  field("orders", "statusOrder", "ترتيب الحالات", (v) => (v.statusOrder ? "مخصّص" : "الافتراضي")),
  field("delivery", "deliveryHold", "تأكيد التسليم", (v) => holds(v.deliveryHold)),
  field("delivery", "basketView", "شكل السلة", (v) => basketViews(v.basketView)),
  field("delivery", "basketCount", "عدّاد السلة", (v) => basketCounts(v.basketCount)),
  field("delivery", "basketSide", "جانب الفقاعة", (v) => sides(v.basketSide)),
  field("delivery", "scanVolumeKey", "زر الصوت يمسح الباركود", (v) => onOff(v.scanVolumeKey)),
  field("money", "hideBalance", "إخفاء الرصيد على الشاشة", (v) => onOff(v.hideBalance)),
  field("money", "hideNotificationAmounts", "إخفاء المبالغ في الإشعارات", (v) => onOff(v.hideNotificationAmounts)),
  field("cards", "hand", "اليد المفضلة", v => v.hand==="right"?"اليمنى":"اليسرى"),
  field("cards", "quickAction", "اختصار التأكيد الأول", v => ({log:"السجل",whatsapp:"واتساب",page:"صفحة الزبون"})[v.quickAction]),
  field("cards", "swipeOrder", "سحب الطلب", v => onOff(v.swipeOrder)),
  field("cards", "swipeFast", "السحب السريع", v => onOff(v.swipeFast)),
  field("sale", "saleLayout", "عرض المنتجات", v => v.saleLayout === "grid" ? "شبكة" : "قائمة"),
  field("sale", "saleStart", "بداية البيع", v => ({catalog:"التصنيفات",fav:"المفضّلة",recent:"الأخيرة"})[v.saleStart]),
  field("sale", "saleMargin", "اقتراح الربح", v => v.saleMargin === "manual" ? "يدوي" : v.saleMargin + "%"),
  field("sale", "saleQuick", "إضافة بلمسة", v => onOff(v.saleQuick)),
  field("sale", "saleAvailable", "إخفاء النافد", v => onOff(v.saleAvailable)),
  field("sale", "saleAgain", "بيع جديد بعد الإنشاء", v => onOff(v.saleAgain)),
  field("sale", "privateProfit", "إضافة ربحي على البيع الخاص", (v) => onOff(v.privateProfit)),
];

/** The section that holds a change, for the gold dot on its tile. */
export const sectionOf = (key: string) => prefFields.find((f) => f.key === key)?.section;
