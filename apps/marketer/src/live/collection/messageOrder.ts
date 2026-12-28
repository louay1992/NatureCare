import { cents, lineFor, type Catalog, type Item, type Product } from "../model.ts";
import { blockingLines, completeCheck, type CheckResult } from "../storefront/availability.ts";
import { fold } from "../storefront/catalogue.ts";
import { cardAmounts, cardName } from "../storefront/cardPresentation.ts";
import { cartFree, keepOfferChoice } from "../storefront/freeOffers.ts";
import { expiredDiscount, offerQty, priceRefreshMessage } from "../storefront/offers.ts";
import { availability, subtotal, type Labels, type Profits } from "./choices.ts";

// The message never leaves this local editor. Matching uses the displayed
// names and real options, not a remote endpoint or a position in the list.
export type MessageRow = { text: string; query: string; qty: number; id?: string };
const clean = (text: string) => fold(text.normalize("NFKC"))
  .replace(/[\u0610-\u061a\u06d6-\u06ed\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
  .replace(/س[يا]نتيلا/g, "سنتيلا");
const words = (text: string) => [...new Set(clean(text).split(/[^\p{L}\p{N}]+/u)
  .filter(w => w && !/^(من|ال|و|يا|لو|سمحتي|سمحت|بدي|ممكن|بدنا|اريد|محتاجه|عدد|قطع|قطعه|حبات|حبه|لون|بلون|بس)$/.test(w))
  .map(w => w.replace(/^وال(?=.{3})/, "").replace(/^ال(?=.{3})/, "")))];
const code = /^(?:#|رقم\s*|كود\s*)([a-z0-9_-]+)$/i;
export const messageLines = (text: string) => text.split(/[\r\n،,;؛]+|\s+و\s*(?=(?:[٠-٩۰-۹0-9]+|تنين|قطعتين|حبتين)\s)/).map(s => s.trim()).filter(Boolean);

export function messageSearch(index: Map<string, Product>) {
  const documents = [...index.values()].map(product => {
    const { brand, title } = cardName(product.name);
    return { product, terms: words([product.name, brand, title, ...(product.tags ?? [])].join(" ")) };
  });
  return (query: string) => {
    if (!query.trim()) return [...index.values()];
    const id = clean(query).match(code)?.[1];
    if (id) return index.has(id) ? [index.get(id)!] : [];
    const keys = words(query);
    if (!keys.length) return [];
    const matches: { product: Product; weight: number }[] = [];
    for (const { product, terms } of documents) {
      let weight = 0;
      for (const key of keys) {
        if (terms.includes(key)) weight += 5;
        else if (key.length >= 3 && !/^\d+$/.test(key) && terms.some(t => t.startsWith(key) || t === "و" + key)) weight += 2;
        else { weight = 0; break; }
      }
      if (weight) matches.push({ product, weight: weight - terms.length * 0.014 });
    }
    return matches.sort((a, b) => b.weight - a.weight).map(x => x.product);
  };
}

export function parseLine(text: string, match: ReturnType<typeof messageSearch>): MessageRow {
  const value = clean(text).replace(/^(?:بدي|بدنا|اريد|محتاجه)\s+/, "").replace(/^[•*]\s+/, "");
  const start = value.match(/^(?:عدد\s*)?(-?\d+(?:\.\d+)?|قطعتين|حبتين|تنين|اثنين|قطعه|حبه|واحد|واحده|تلاته|ثلاثه)(?:\s*[x×*]\s*|\s+)(.+)$/i);
  const end = !start && value.match(/^(.+?)\s*(?:[x×*]|عدد\s+)\s*(-?\d+(?:\.\d+)?)$/i);
  let query = start ? start[2] : end ? end[1] : value;
  let amount = start ? start[1] : end ? end[2] : "1";
  if (!start && !end) {
    // The SPF, shade or size may be part of the name.
    const tail = value.match(/^(.+?)\s+(-?\d+)\s*(?:قطع|قطعه|حبات|حبه)?$/);
    if (tail && !match(value).length && !/(درجه|رقم|كود|spf)$/i.test(tail[1])) {
      query = tail[1];
      amount = tail[2];
    }
  }
  const qty = /^(قطعتين|حبتين|تنين|اثنين)$/.test(amount) ? 2 : /^(قطعه|حبه|واحد|واحده)$/.test(amount) ? 1 :
    /^(تلاته|ثلاثه)$/.test(amount) ? 3 : Number(amount);
  const items = match(query);
  const certain = items.length === 1 && (words(query).length > 1 || code.test(query));
  return { text, query, qty, id: certain ? items[0].id : undefined };
}

export function readMessage(text: string, match: ReturnType<typeof messageSearch>, prior: MessageRow[]) {
  // Two identical lines can have two different hand-picked options.
  const pool = prior.slice();
  return messageLines(text).map(line => {
    const i = pool.findIndex(row => row.text === line);
    return i < 0 ? parseLine(line, match) : pool.splice(i, 1)[0];
  });
}

export type Draft = {
  index: Map<string, Product>; labels: Labels; cart: Item[]; profits: Profits;
  edits: Map<string, number>; hidden: boolean; now: number; combos?: Catalog["combos"];
};
export function checkRow(d: Draft, product: Product, qty: number): {
  line?: Item; problem?: string; hint?: string; limited?: boolean; ask?: boolean;
} {
  const before = d.cart.find(item => item.product_id === product.id);
  const stock = availability(product, d.labels);
  if (stock.problem) return stock;
  if (expiredDiscount(product, d.now)) return { problem: priceRefreshMessage };
  const max = offerQty(product, d.now).max;
  if (!Number.isSafeInteger(qty) || qty < 1) return { problem: "صحّحي الكمية" };
  if (qty > max) return { problem: `الحدّ ${max} للطلب. المجموع ${qty}${before ? " مع السلّة" : ""}.` };
  const saved = cardAmounts(product, d.profits[product.id], d.now);
  const profit = before?.profit ?? saved?.profit ?? (d.hidden ? undefined : d.edits.get(product.id));
  if (profit == null) return { problem: d.hidden ? "يحتاج تسعيراً. أظهري المبالغ أولاً." : "بدّه تسعير", ask: !d.hidden && !before };
  try {
    // A changed quantity always drops the original wait consent.
    const line = keepOfferChoice(before, lineFor(product, String(qty), String(profit), d.now));
    return { line, hint: stock.hint, limited: saved?.limited && !before };
  } catch (e) {
    return { problem: (e as Error).message };
  }
}

/** At the add button require the server to have checked exactly the reviewed
 * destination and quantities. A new wait, shortage or area requirement must be
 * shown again. Consent remains a separate decision in the cart at checkout. */
export function confirmedAvailability(province: string, area: string, changed: Item[], reviewed: CheckResult | null,
  latest: CheckResult | "legacy" | "offline" | null) {
  if (!province) return true;
  if (latest === "legacy") return !reviewed;
  if (!latest || latest === "offline" || !reviewed || !completeCheck(latest, province, area, changed)
    || !completeCheck(reviewed, province, area, changed)) return false;
  if (blockingLines(changed, latest, province, area).removal.length) return false;
  return latest.items.every(line => {
    if (line.state === "no_coverage") return false;
    const before = reviewed.items.find(item => item.product_id === line.product_id);
    if (!before || before.state !== line.state || before.short !== line.short) return false;
    if (line.state !== "on_request") return true;
    // The server adds the promised duration to now() on each read. Compare the
    // terms the seller reviewed, not a moving wall-clock arrival timestamp.
    if (before.route !== line.route || before.eta_basis !== line.eta_basis || !!before.in_transit !== !!line.in_transit) return false;
    if (line.eta_basis === "direct" && line.direct_hours != null) return before.direct_hours === line.direct_hours;
    if (line.eta_basis === "lead" && (line.lead_days ?? latest.lead_days) != null)
      return (before.lead_days ?? reviewed.lead_days) === (line.lead_days ?? latest.lead_days);
    if (line.eta_basis === "transit" && (line.transit_hours ?? latest.transit_hours) != null)
      return (before.transit_hours ?? reviewed.transit_hours) === (line.transit_hours ?? latest.transit_hours);
    return before.eta === line.eta && before.lead_days === line.lead_days &&
      before.direct_hours === line.direct_hours && before.transit_hours === line.transit_hours;
  });
}

/** Merge once by id and validate the combined quantity, including the cart.
 * Stale prices or an unresolved choice hold the entire draft for review. */
export function prepareMessage(d: Draft, rows: MessageRow[]) {
  const old = new Map(d.cart.map(line => [line.product_id, line]));
  const qtyById = new Map<string, number>();
  for (const row of rows) if (row.id) qtyById.set(row.id, (qtyById.get(row.id) ?? old.get(row.id)?.qty ?? 0) + row.qty);
  const next = new Map(old);
  const visited = new Map<string, number>();
  let units = 0, issues = 0;
  const details = rows.map(row => {
    const product = row.id && d.index.get(row.id) || undefined;
    const qty = product ? qtyById.get(product.id)! : 0;
    const previous = product ? old.get(product.id) : undefined;
    const info = !Number.isSafeInteger(row.qty) || row.qty < 1 ? { problem: "أدخلي كمية صحيحة من قطعة واحدة على الأقل" }
      : !product ? { problem: "اختاري المنتج" } : checkRow(d, product, qty);
    let fee: number | undefined, note: string | undefined;
    if (info.line && product) {
      const first = !visited.has(product.id);
      const n = visited.get(product.id) ?? previous?.qty ?? 0;
      const at = (count: number) => count ? subtotal([{ ...info.line!, qty: count }], [product], d.now) : 0;
      fee = cents(at(n + row.qty) - at(n));
      visited.set(product.id, n + row.qty);
      next.set(product.id, info.line);
      units += row.qty;
      const free = first ? cartFree(product, info.line, d.now) : undefined;
      if (free?.free) note = free.bundle ? `${free.free} هدية من المنتج نفسه · المجموع ${qty + free.free} قطع` :
        `${free.free} هدية · ${free.offer.gift_name}`;
      else if (free?.hint) note = free.hint;
    } else issues++;
    return { ...info, product, previous, qty, fee, note };
  });
  const ready = !!rows.length && !issues;
  const lines = ready ? [...next.values()] : d.cart;
  const products = lines.flatMap(item => d.index.get(item.product_id) ?? []);
  const valid = products.length === lines.length && products.every((p, i) => {
    try { lineFor(p, String(lines[i].qty), String(lines[i].profit), d.now); return true; }
    catch { return false; }
  });
  const total = ready && valid ? subtotal(lines, products, d.now, d.combos) : undefined;
  const changed = ready ? lines.filter(line => old.get(line.product_id) !== line) : [];
  return { details, ready, issues, units, lines, total, changed };
}
