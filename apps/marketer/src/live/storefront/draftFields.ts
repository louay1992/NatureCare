// What each settings surface can change, and how each change reads in «مراجعة التغييرات» (before → after). The
// surfaces count and undo their changes with useDraft (@naturecare/ui) from these lists. Pure, so it is tested
// without React Native.
import { sameSet, sameValue, type DraftField } from "../../../../../packages/naturecare-ui/src/draft.ts";
import { schemes } from "../../design/palettes.ts";
import { cornerStyles, interfaceStyles, iconStyles, textSizes, type AppearanceOptions } from "../../design/appearance.ts";
import { priceDisplayLabels } from "./pricing.ts";
import { cartIcons, homeTaskKinds, homeTaskLabels, rewardsLayouts, tabModes, transitions, type StorefrontOptions } from "./preferences.ts";
import type { AccountCardOptions } from "./accountCard.ts";
import { soundLevels, soundStyles } from "../../../../../packages/naturecare-ui/src/sound.ts";
import { homeCardTitles, personalCards, type PersonalCard } from "./personalHome.ts";
import type { Place } from "../model.ts";
import { ordersCount } from "./outboxModel.ts";

const onOff = (value: boolean) => (value ? "مفعّل" : "متوقف");
const shown = (value: boolean) => (value ? "ظاهر" : "مخفي");
const list = (items: string[]) => (items.length ? items.join("، ") : "لا شيء");

export const appearanceFields: DraftField<AppearanceOptions>[] = [
  { key: "interfaceStyle", label: "تصميم الواجهة", show: (v) => interfaceStyles[v.interfaceStyle ?? "jasmine"] },
  { key: "theme", label: "الألوان", show: (v) => schemes[v.theme].label },
  { key: "textSize", label: "حجم النص", show: (v) => textSizes[v.textSize] },
  { key: "corners", label: "الحواف", show: (v) => cornerStyles[v.corners] },
  { key: "icons", label: "نمط الأيقونات", show: (v) => iconStyles[v.icons] },
];

/** «تفضيلات العرض», in the order of its sections. The bottom-bar shape and the others read as their option names. */
export function storefrontFields(areas: Place[]): DraftField<StorefrontOptions>[] {
  const flag = (key: keyof StorefrontOptions, label: string): DraftField<StorefrontOptions> => ({ key, label, show: (v) => onOff(v[key] as boolean) });
  return [
    { key: "priceDisplay", label: "صيغة السعر في الكتالوج", show: (v) => priceDisplayLabels[v.priceDisplay].replace(/ /g, " ") },
    { key: "orderDensity", label: "بطاقات الطلبات", show: (v) => (v.orderDensity === "compact" ? "مختصرة" : "تفصيلية") },
    { key: "rewardsLayout", label: "طريقة عرض الجوائز", show: (v) => rewardsLayouts[v.rewardsLayout] },
    { key: "investLayout", label: "طريقة عرض الاستثمار", show: (v) => rewardsLayouts[v.investLayout] },
    { key: "accountLayout", label: "ترتيب حسابي", show: (v) => (v.accountLayout === "profile" ? "الملف أولاً" : "الاختصارات أولاً") },
    { key: "pausePromotions", label: "تحريك الإعلانات تلقائياً", show: (v) => onOff(!v.pausePromotions) },
    flag("autofillFromBalance", "تعبئة اسمي ورقمي عند الطلب من رصيدي"),
    // A set: turning a task off and on again changes their order, not her choice.
    { key: "homeTaskKinds", label: "مهام الرئيسية", compare: "set",
      show: (v) => list(homeTaskKinds.filter((kind) => v.homeTaskKinds.includes(kind)).map((kind) => homeTaskLabels[kind])) },
    flag("homePickupShortcut", "اختصار طلبات القبض في الرئيسية"),
    flag("haptics", "الاهتزاز عند التفاعل"),
    { key: "sound", label: "أصوات التفاعل", show: (v) => soundLevels[v.sound] },
    { key: "soundStyle", label: "طابع الأصوات", show: (v) => soundStyles[v.soundStyle] },
    flag("navSwipe", "السحب بين التبويبات"),
    { key: "tabMode", label: "شكل القائمة", show: (v) => tabModes[v.tabMode] },
    { key: "transition", label: "حركة التنقل", show: (v) => transitions[v.transition] },
    { key: "cartIcon", label: "أيقونة السلة", show: (v) => cartIcons[v.cartIcon] },
    flag("liveTracking", "بطاقة مباشرة على شاشة القفل"),
    flag("trackingProfit", "إظهار ربح الطلب خارج التطبيق"),
    flag("trackingNotes", "إظهار ملاحظة التوصيل خارج التطبيق"),
    { key: "pickup", label: "اقتراح منطقة القبض", show: (v) => v.pickup.mode === "last" ? "آخر منطقة" : v.pickup.mode === "none" ? "بلا اقتراح"
      : `منطقة ثابتة: ${areas.find((area) => area.id === v.pickup.area)?.name ?? "غير محددة"}` },
  ];
}

const cardStyles = { wallet: "بطاقة الأرصدة", classic: "الملف والأرصدة", minimal: "مختصرة" } as const;
export const accountCardStyles = cardStyles;
export const accountCardRows = [["balance", "الرصيد المالي"], ["points", "رصيد النقاط"], ["held", "المحجوز للقبض"], ["expected", "ربح الطلبات الجارية"]] as const;
/** «تخصيص بطاقتي»: the card's style and which figures it shows. */
export const accountCardFields: DraftField<AccountCardOptions>[] = [
  { key: "style", label: "شكل البطاقة", show: (v) => cardStyles[v.style] },
  ...accountCardRows.map(([key, title]): DraftField<AccountCardOptions> => ({ key, label: title, show: (v) => shown(v[key]) })),
];

/** «تخصيص بطاقات الرئيسية»: the goal is kept as she types it until it is saved. */
export type HomeCardsDraft = { cards: PersonalCard[]; goal: string; smart: boolean };
const goalDigits = (goal: string) => goal.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/^0+(?=\d)/, "");
export const homeCardFields: DraftField<HomeCardsDraft>[] = [
  { key: "cards", label: "البطاقات الظاهرة", compare: "set", show: (v) => list(personalCards.filter((card) => v.cards.includes(card)).map((card) => homeCardTitles[card])) },
  // The same cards in another order. When the set itself changed, that change already says it.
  { key: "order", label: "ترتيب البطاقات", get: (v) => v.cards, compare: (a, b) => !sameSet(a, b) || sameValue(a, b),
    show: (v) => list(v.cards.map((card) => homeCardTitles[card])), undo: (draft, applied) => ({ ...draft, cards: applied.cards }) },
  { key: "goal", label: "الهدف الشهري", get: (v) => goalDigits(v.goal), show: (v) => goalDigits(v.goal) ? ordersCount(Number(goalDigits(v.goal))) : "بلا هدف" },
  { key: "smart", label: "الأهم أولاً", show: (v) => (v.smart ? "مفعّل" : "متوقف") },
];

/** «تفضيلات NatureCare Plus»; defaults are the server's. */
export type ClubPrefs = { garden: "show" | "compact" | "hide"; expiry_reminders: boolean; account_target: boolean; remind_days: number };
export const gardenLabels = { show: "عرض كامل", compact: "عرض مختصر", hide: "إخفاء الحديقة" } as const;
export const remindDays = [3, 7, 14, 30] as const;
export const remindLabel = (days: number) => (days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يوماً`);
export function clubPrefs(input?: Partial<ClubPrefs> | null): ClubPrefs {
  return {
    garden: input?.garden === "show" || input?.garden === "hide" ? input.garden : "compact",
    expiry_reminders: input?.expiry_reminders !== false,
    account_target: input?.account_target === true,
    remind_days: (remindDays as readonly number[]).includes(Number(input?.remind_days)) ? Number(input?.remind_days) : 7,
  };
}
export const clubFields: DraftField<ClubPrefs>[] = [
  { key: "garden", label: "حديقة إنجازك", show: (v) => gardenLabels[v.garden] },
  { key: "expiry_reminders", label: "تنبيه انتهاء النقاط", show: (v) => onOff(v.expiry_reminders) },
  { key: "remind_days", label: "موعد التنبيه", show: (v) => remindLabel(v.remind_days) },
  { key: "account_target", label: "هدفي في حسابي", show: (v) => shown(v.account_target) },
];
/** Only her changed club preferences, saved together by marketer_club_preferences_save (one transaction). */
export function clubPayload(applied: ClubPrefs, draft: ClubPrefs): Partial<ClubPrefs> {
  const keys = (Object.keys(draft) as (keyof ClubPrefs)[]).filter((key) => !sameValue(applied[key], draft[key]));
  return Object.fromEntries(keys.map((key) => [key, draft[key]])) as Partial<ClubPrefs>;
}
