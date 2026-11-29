import type { PriceDisplay } from "./pricing.ts";

export type StorefrontOptions = {
  priceDisplay: PriceDisplay;
  accountLayout: "profile" | "shortcuts";
  pausePromotions: boolean;
};

export function readStorefrontOptions(input?: Partial<StorefrontOptions>): StorefrontOptions {
  return {
    priceDisplay: input?.priceDisplay === "customer" ? "customer" : "piece",
    accountLayout: input?.accountLayout === "shortcuts" ? "shortcuts" : "profile",
    pausePromotions: input?.pausePromotions === true,
  };
}
