import { digits, type Product } from "../model.ts";
import { inProvince, type AvailabilityCatalogue, type ProvinceAvailability } from "../storefront/availability.ts";
import { cardAmounts } from "../storefront/cardPresentation.ts";
import { priceBound } from "../storefront/catalogue.ts";
import { expiredDiscount } from "../storefront/offers.ts";
import { familyOptions, optionAvailable } from "../storefront/options.ts";
import type { PriceDisplay } from "../storefront/pricing.ts";

export function inStock(products: Product[], immediate: boolean | undefined, province: ProvinceAvailability | null,
  labels: AvailabilityCatalogue | null | undefined) {
  if (!immediate && !province) return products;
  return products.filter(product => {
    const options = familyOptions(product);
    return (options.length ? options.filter(optionAvailable) : [product]).some(item => {
      const label = labels?.products[item.id];
      if (label?.blocked || label?.visibility === "hide") return false;
      if (province) return !!inProvince(province, item.id);
      return label?.state === "available" || label?.state === "provinces";
    });
  });
}

export function readBound(text: string) {
  const cleaned = digits(text.trim()).replaceAll("٬", ",");
  return priceBound(/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(cleaned) ? cleaned.replaceAll(",", "") : cleaned);
}

// The first 20 equal intervals cover 0–5,000. The five wider bands keep
// outliers visible. Include larger live prices without losing the low end.
export function priceScale(prices: number[]) {
  const max = prices.reduce((a, b) => Math.max(a, b), 250000);
  const ceiling = Math.ceil(max / 250000) * 250000;
  const edges = [...Array.from({ length: 21 }, (_, i) => i * 250), 7500, 10000, 15000, 100000, ceiling];
  const count = edges.length - 1;
  function position(n: number) {
    if (n <= 0) return 0;
    if (n >= ceiling) return 1;
    const i = edges.findIndex(edge => edge > n) - 1;
    return (i + (n - edges[i]) / (edges[i + 1] - edges[i])) / count;
  }
  function value(position: number) {
    const scaled = Math.min(1, Math.max(0, position)) * count;
    const i = Math.min(count - 1, Math.floor(scaled));
    return Math.round((edges[i] + (scaled - i) * (edges[i + 1] - edges[i])) / 10) * 10;
  }
  function bins(values: number[]) {
    const result = Array<number>(count).fill(0);
    for (const n of values) result[Math.min(count - 1, Math.floor(position(n) * count + 1e-8))]++;
    return result;
  }
  return { ceiling, position, value, bins };
}

export function rangePrices(products: Product[], profits: Record<string, number>, base: PriceDisplay, now?: number) {
  return products.flatMap(p => expiredDiscount(p, now) ? [] :
    base === "piece" ? p.price : cardAmounts(p, profits[p.id], now)?.customer ?? []);
}
