import { cents, type Product } from "../model.ts";
import { allowed } from "../imageCache/engine.ts";
import { productMedia } from "./media.ts";
import { expiredDiscount, liveOffer } from "./offers.ts";
import { suggestedCap } from "./suggestedProfit.ts";

// Only split a brand or size that the catalogue actually supplied. The long
// name (including tone, strength and restrictions) stays intact for search,
// the detail page and screen readers. Aliases require an exact labelled item.
const shortTitles = new Map([
  ["امبول السانتيلا و ملح الهيمالايا الوردي", "أمبول الملح الوردي"],
  ["امبول السانتيلا ومستخلص أوراق الشاي", "أمبول شجرة الشاي"],
  ["زيت السعد الطبيعي و النقي", "زيت السعد الطبيعي"],
  ["سيروم إيفاكلار لآثار الحبوب والمسام الواسعة", "سيروم إيفاكلار"],
  ["تونر البروبوليس والعسل المعزز لاشراقة ومرونة البشرة", "تونر العسل"],
]);
const brandSpellings = new Map([
  ["skin1004", "SKIN1004"], ["cosrx", "COSRX"], ["ناتشر كير", "NatureCare"],
  ["medicube", "Medicube"], ["لاروش بوزيه", "La Roche-Posay"], ["اورديناري", "The Ordinary"],
]);
const sizePattern = /\s+\(?([\d٠-٩۰-۹]+(?:[.,٫][\d٠-٩۰-۹]+)?\s*(?:ملي?لتر|مل|ملم|غرام|غ|جرام|كغ|غم|قطع|حبات|ml|mg|g))\)?$/i;
export function cardName(name: string) {
  let title = name.trim();
  let brand = "", unit = "";
  const size = () => {
    const found = title.match(sizePattern);
    if (found) {
      unit = found[1];
      title = title.slice(0, found.index).trim();
    }
  };
  size();
  const match = title.match(/\s+من\s+([A-Za-z][A-Za-z\d'&. -]{1,28}|ناتشر كير|لاروش بوزيه|اورديناري)$/i)
    ?? title.match(/\s+(skin1004|medicube|cosrx)$/i);
  if (match) {
    brand = brandSpellings.get(match[1].toLowerCase()) ?? match[1];
    title = title.slice(0, match.index).trim();
    if (!unit) size();
    title = shortTitles.get(title) ?? title;
  }
  return title ? { title, brand, unit } : { title: name, brand: "", unit: "" };
}

/** Cards expose pictures only. Keep the original media indexes for a
 * product with a video or panorama between two photos. */
export function cardPhotos(product: Pick<Product, "media">, origin: string) {
  return productMedia(product).flatMap((entry, frame) => {
    if (entry.kind !== "image") return [];
    const source = product.media.find(m => m.kind === "image" && m.url === entry.url);
    const gallery = source?.gallery;
    const fallback = source?.thumb && /^https:\/\/[^\s]+$/.test(source.thumb) ? source.thumb : entry.url;
    return [{ frame, uri: gallery && allowed(origin, gallery) ? gallery : fallback, fallback }];
  });
}

// An administrator can approve a derivative of a later image. Open its
// original in the detail viewer and let an explicit return to frame 0 win.
export function initialCardFrame(product: Pick<Product, "media"> | undefined, origin: string) {
  if (!product || product.media.length < 2) return 0;
  const cover = product.media.find(m => m.kind === "image" && m.gallery && allowed(origin, m.gallery));
  if (!cover && product.media[0]?.kind === "image") return 0;
  const media = productMedia(product);
  const index = media.findIndex(m => m.kind === "image" && (!cover || m.url === cover.url));
  return Math.max(0, index);
}

export function cardHeight(width: number, height: number, large: boolean) {
  if (width >= 990) return Math.max(186, Math.min(228, height * 0.21));
  if (width >= 650) return 192;
  if (width >= 535) return 175;
  if (height <= 700 && !large) return 97;
  if (height <= 780) return 120;
  if (height < 870) return Math.max(125, Math.min(148, height * 0.1675));
  return Math.min(212, Math.max(131, width * 0.38));
}

/** The saved value can be zero. On a discounted price the live ceiling
 * applies only to the quote, never to the saved profit. */
export function cardAmounts(product: Product, remembered: number | undefined, now = Date.now()) {
  if (expiredDiscount(product, now)) return null;
  const deal = liveOffer(product, now);
  const known = remembered != null && Number.isFinite(remembered) && remembered >= 0;
  const limited = !!deal && known && remembered > product.max_profit;
  const profit = limited ? suggestedCap(product) : known && remembered <= product.max_profit ? remembered : undefined;
  const stale = remembered != null && profit == null;
  const customer = profit == null ? undefined : cents(product.price + profit);
  const share = profit != null && customer != null && customer > 0
    ? Math.max(0, Math.min(1, profit / customer)) : 0;
  return { profit, customer, limited, stale, share };
}
