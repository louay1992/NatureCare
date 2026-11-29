import type { PriceDisplay } from "./pricing.ts";
import { readPickupPreference, type PickupPreference } from "./fulfilment.ts";

export const tabModes = { original: "الحالي", curve: "المؤشر الدائري", compact: "مدمج" } as const;
export const transitions = { fade: "تلاشي", slide: "انزلاق RTL", lift: "صعود", expand: "توسّع" } as const;
export const cartIcons = { basket: "سلة", bag: "حقيبة", box: "صندوق" } as const;

export type StorefrontOptions = {
  priceDisplay: PriceDisplay;
  accountLayout: "profile" | "shortcuts";
  pausePromotions: boolean;
  pickup: PickupPreference;
  categoryLayout: "grid" | "rail" | "list";
  tabMode: keyof typeof tabModes;
  transition: keyof typeof transitions;
  cartIcon: keyof typeof cartIcons;
};

export function readStorefrontOptions(input?: Partial<StorefrontOptions>): StorefrontOptions {
  return {
    priceDisplay: input?.priceDisplay === "customer" ? "customer" : "piece",
    accountLayout: input?.accountLayout === "shortcuts" ? "shortcuts" : "profile",
    pausePromotions: input?.pausePromotions === true,
    pickup: readPickupPreference(input?.pickup),
    categoryLayout: input?.categoryLayout === "rail" || input?.categoryLayout === "list" ? input.categoryLayout : "grid",
    tabMode: input?.tabMode === "curve" || input?.tabMode === "compact" ? input.tabMode : "original",
    transition: input?.transition === "slide" || input?.transition === "lift" || input?.transition === "expand" ? input.transition : "fade",
    cartIcon: input?.cartIcon === "basket" || input?.cartIcon === "box" ? input.cartIcon : "bag",
  };
}
