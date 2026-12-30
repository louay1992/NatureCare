import { readAccountCard, type AccountCardOptions } from "./accountCard.ts";
import type { PriceDisplay } from "./pricing.ts";
import { readPickupPreference, type PickupPreference } from "./fulfilment.ts";
import type { SoundLevel, SoundStyle } from "../../../../../packages/naturecare-ui/src/sound.ts";

export const tabModes = { original: "الحالي", curve: "المؤشر الدائري", compact: "مدمج" } as const;
export const transitions = { fade: "تلاشي", slide: "انزلاق RTL", lift: "صعود", expand: "توسّع" } as const;
export const cartIcons = { basket: "سلة", bag: "حقيبة", box: "صندوق" } as const;
/** «طريقة عرض الجوائز» in the rewards store of NatureCare Plus: the moving gallery of cards (the default, owner's brief of
 * 6 December 2026) or the list of rows. One choice per account, set from the store or from «تفضيلات العرض». */
export const rewardsLayouts = { cards: "بطاقات", list: "قائمة" } as const;
export type RewardsLayout = keyof typeof rewardsLayouts;
/** «طريقة عرض الاستثمار»: the same two views for «استثماري المختار» and «الفرص الجماعية» (owner's brief, 6 December
 * 2026), cards by default. One choice for both screens, kept apart from the rewards store's. */
export type InvestLayout = RewardsLayout;

export const homeTaskLabels = { pricing: "تسعير إضافات الكابتن", followup: "متابعة الطلبات", pickup: "متابعة القبض", points: "النقاط والأهداف" } as const;
export type HomeTaskKind = keyof typeof homeTaskLabels;
export const homeTaskKinds = Object.keys(homeTaskLabels) as HomeTaskKind[];

/** «حركة البطاقات والعدّاد» of the Jasmine home, chosen on the home itself and kept with the account's preferences. */
export const homeTransitions = ["leaf", "slide", "dissolve", "original"] as const;
export const homeRolls = ["default", "brisk", "meter", "polished", "still"] as const;
export type HomeMotion = { transition: (typeof homeTransitions)[number]; roll: (typeof homeRolls)[number]; drum: boolean };
export function readHomeMotion(input?: Partial<HomeMotion> | null): HomeMotion {
  return {
    transition: homeTransitions.find((key) => key === input?.transition) ?? "leaf",
    roll: homeRolls.find((key) => key === input?.roll) ?? "polished",
    drum: input?.drum !== false,
  };
}
/** Whether the saved cards' density is her own choice. Every save used to write the default «compact» with it, so only
 *  «detailed» proves a choice when the save does not say. */
export const densityWasChosen = (chosen: boolean | undefined, density: string | undefined) => chosen ?? density === "detailed";

export type StorefrontOptions = {
  homeMotion: HomeMotion;
  liveTracking: boolean;
  trackingProfit: boolean;
  trackingNotes: boolean;
  priceDisplay: PriceDisplay;
  accountCard: AccountCardOptions;
  accountLayout: "profile" | "shortcuts";
  pausePromotions: boolean;
  haptics: boolean;
  /** The UI sounds (owner's request, 9 December 2026): every sound by default, only the moments, or none. */
  sound: SoundLevel;
  /** «زمرّد» (calm) or «ذهب» (lively). */
  soundStyle: SoundStyle;
  navSwipe: boolean;
  homeTaskKinds: HomeTaskKind[];
  homePickupShortcut: boolean;
  autofillFromBalance: boolean;
  pickup: PickupPreference;
  orderDensity: "compact" | "detailed";
  categoryLayout: "grid" | "rail" | "list";
  tabMode: keyof typeof tabModes;
  transition: keyof typeof transitions;
  cartIcon: keyof typeof cartIcons;
  rewardsLayout: RewardsLayout;
  investLayout: InvestLayout;
};

export function readStorefrontOptions(input?: Partial<StorefrontOptions>): StorefrontOptions {
  return {
    homeMotion: readHomeMotion(input?.homeMotion),
    liveTracking: input?.liveTracking !== false,
    trackingProfit: input?.trackingProfit === true,
    trackingNotes: input?.trackingNotes === true,
    priceDisplay: input?.priceDisplay === "piece" ? "piece" : "customer",
    accountCard: readAccountCard(input?.accountCard),
    accountLayout: input?.accountLayout === "shortcuts" ? "shortcuts" : "profile",
    pausePromotions: input?.pausePromotions === true,
    haptics: input?.haptics !== false,
    sound: input?.sound === "off" || input?.sound === "moments" ? input.sound : "full",
    soundStyle: input?.soundStyle === "dhahab" ? "dhahab" : "zumurrud",
    navSwipe: input?.navSwipe !== false,
    homeTaskKinds: Array.isArray(input?.homeTaskKinds) ? [...new Set(input.homeTaskKinds.filter((kind) => homeTaskKinds.includes(kind)))] : [...homeTaskKinds],
    homePickupShortcut: input?.homePickupShortcut === true,
    autofillFromBalance: input?.autofillFromBalance === true,
    pickup: readPickupPreference(input?.pickup),
    orderDensity: input?.orderDensity === "detailed" ? "detailed" : "compact",
    categoryLayout: input?.categoryLayout === "rail" || input?.categoryLayout === "list" ? input.categoryLayout : "grid",
    tabMode: input?.tabMode === "curve" || input?.tabMode === "compact" ? input.tabMode : "original",
    transition: input?.transition === "slide" || input?.transition === "lift" || input?.transition === "expand" ? input.transition : "fade",
    cartIcon: input?.cartIcon === "basket" || input?.cartIcon === "box" ? input.cartIcon : "bag",
    // An account with no saved choice (new, or saved before this release) opens the store with the cards.
    rewardsLayout: input?.rewardsLayout === "list" ? "list" : "cards",
    investLayout: input?.investLayout === "list" ? "list" : "cards",
  };
}
