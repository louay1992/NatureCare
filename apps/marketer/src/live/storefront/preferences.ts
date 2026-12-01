import { readAccountCard, type AccountCardOptions } from "./accountCard.ts";
import type { PriceDisplay } from "./pricing.ts";
import { readPickupPreference, type PickupPreference } from "./fulfilment.ts";

export const tabModes = { original: "الحالي", curve: "المؤشر الدائري", compact: "مدمج" } as const;
export const transitions = { fade: "تلاشي", slide: "انزلاق RTL", lift: "صعود", expand: "توسّع" } as const;
export const cartIcons = { basket: "سلة", bag: "حقيبة", box: "صندوق" } as const;

export const homeTaskLabels = { pricing: "تسعير إضافات الكابتن", followup: "متابعة الطلبات", pickup: "متابعة القبض", points: "النقاط والأهداف" } as const;
export type HomeTaskKind = keyof typeof homeTaskLabels;
export const homeTaskKinds = Object.keys(homeTaskLabels) as HomeTaskKind[];

export type StorefrontOptions = {
  liveTracking: boolean;
  trackingProfit: boolean;
  trackingNotes: boolean;
  priceDisplay: PriceDisplay;
  accountCard: AccountCardOptions;
  accountLayout: "profile" | "shortcuts";
  pausePromotions: boolean;
  haptics: boolean;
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
};

export function readStorefrontOptions(input?: Partial<StorefrontOptions>): StorefrontOptions {
  return {
    liveTracking: input?.liveTracking !== false,
    trackingProfit: input?.trackingProfit === true,
    trackingNotes: input?.trackingNotes === true,
    priceDisplay: input?.priceDisplay === "piece" ? "piece" : "customer",
    accountCard: readAccountCard(input?.accountCard),
    accountLayout: input?.accountLayout === "shortcuts" ? "shortcuts" : "profile",
    pausePromotions: input?.pausePromotions === true,
    haptics: input?.haptics !== false,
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
  };
}
