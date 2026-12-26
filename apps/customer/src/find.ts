// Finding a product: a search that forgives how a word is typed (alef and yeh forms, diacritics, «ال», Arabic or Latin
// digits, a brand in either script), a suggestion when a word matches nothing, and the filters. Pure
// (tests/find.test.ts). The words she typed are never changed: a suggestion is offered, and taking it keeps the first
// text beside it so she can go back.
import { fold, reaches, type Catalog, type Entry } from "./catalog.ts";
import { cardPrice, type OpenStore } from "./model.ts";
import type { SortKey, StoreView } from "./route.ts";

const bare = (w: string) => (w.length > 4 && w.startsWith("ال") ? w.slice(2) : w);
const aliases = [
  ["سنتيلا", "سانتيلا", "سينتيلا", "centella"],
  ["ديكسي", "دكسي", "ديكس", "dexe"], ["انوا", "anua"],
  ["ميديكيوب", "مديكيوب", "medicube"], ["سكين1004", "سكن1004", "skin1004"],
].map((set) => new Set(set.map(fold)));
const SIZE = /^\d+(?:d\d+)?(?:ml|kg|g)$/;
const units = (s: string) => s.replace(/(\d+(?:[.,٫]\d+)?)\s*(مل(?:ل?ي(?:لتر)?)?|ml|جرام|غرام|غ|gr?|كغ|kg)(?=$|[^\p{L}])/giu,
  (_, n: string, unit: string) => " " + n.replace(/[.,٫]/, "d") + (/^(?:ml|مل)/.test(unit) ? "ml" : /^(?:kg|كغ)/.test(unit) ? "kg" : "g") + " ");
export const queryWords = (query: string) => units(fold(query)).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(bare);

/** How well an entry answers one word: 0 not at all, the start of a word of its name best. «شمسي» also finds «شمس» (the
 *  adjective finds the noun), after everything that says it as typed. */
function wordScore(e: Entry, w: string) {
  if (SIZE.test(w)) {
    const contains = (text: string) => units(text).split(/\s+/).includes(w);
    // A summary may compare a different size. Only a name, structured unit or option identifies a purchasable size.
    return contains(e.hay.name) ? 5 : contains(fold(e.product.unit ?? "")) || e.product.options.some((o) => contains(fold(o.value))) ? 4 : 0;
  }
  const synonyms = aliases.find((set) => set.has(w));
  if (synonyms) return Math.max(...[...synonyms].map((alias) => exactScore(e, alias)));
  return exactScore(e, w) || (w.length >= 4 && w.endsWith("ي") && exactScore(e, w.slice(0, -1)) > 2 ? 1 : 0);
}
function exactScore(e: Entry, w: string) {
  const starts = (hay: string) => { let i = hay.indexOf(w); while (i >= 0) { if (i === 0 || /[^\p{L}\p{N}]/u.test(hay[i - 1]) || hay.slice(Math.max(0, i - 2), i) === "ال") return true; i = hay.indexOf(w, i + 1); } return false; };
  if (e.hay.brand && starts(e.hay.brand)) return 6;
  if (e.hay.name.includes(w)) return starts(e.hay.name) ? 5 : 3;
  if (e.hay.tags.includes(w)) return starts(e.hay.tags) ? 4 : 2;
  return e.hay.rest.includes(w) ? 1 : 0;
}

/** The products every word finds, the closest first; equal ones keep the store's order. */
export function search(catalog: Catalog, query: string): Entry[] {
  const words = queryWords(query);
  if (!words.length) return catalog.entries;
  const found: { e: Entry; score: number }[] = [];
  for (const e of catalog.entries) {
    let score = 0;
    for (const w of words) { const s = wordScore(e, w); if (!s) { score = 0; break; } score += s; }
    if (score) found.push({ e, score });
  }
  return found.sort((a, b) => b.score - a.score || a.e.index - b.e.index).map((f) => f.e);
}

/** Keep related sizes outside the exact result set, both before and after the user sorts. */
export function otherSizes(catalog: Catalog, query: string): Entry[] {
  const words = queryWords(query), requested = words.filter((w) => SIZE.test(w)), text = words.filter((w) => !SIZE.test(w));
  if (requested.length !== 1 || !text.length) return [];
  const unit = requested[0].match(/[a-z]+$/)?.[0];
  return search(catalog, text.join(" ")).filter((e) => {
    if (wordScore(e, requested[0]) > 0) return false;
    return queryWords([e.product.name, e.product.unit, ...e.product.options.map((o) => o.value)].join(" "))
      .some((w) => SIZE.test(w) && w.match(/[a-z]+$/)?.[0] === unit);
  });
}

/** Keep all general restrictions on category changes. A type is local only if the new category lacks it entirely. */
export function changeSection(view: StoreView, target: StoreView, entries: Entry[]) {
  const next = { ...view, cat: undefined, sec: undefined, ...target };
  const dropped = view.type && !entries.some((e) => (!target.cat || e.product.category_id === target.cat) && e.type === view.type) ? view.type : undefined;
  if (dropped) next.type = undefined;
  return { next, dropped };
}

/** Letters to add, drop, change or swap to get from `a` to `b`; more than `max` answers max + 1. */
export function distance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row.push(v);
      if (v < least) least = v;
    }
    if (least > max) return max + 1;
    before = prev; prev = row;
  }
  return prev[b.length];
}

export type Suggestion = { text: string; count: number };

/** For a search that finds nothing: her words with the ones the store never says put right, when that finds something. */
export function suggest(catalog: Catalog, query: string): Suggestion | null {
  const typed = query.trim().split(/\s+/).filter(Boolean);
  if (!typed.length || typed.length > 6) return null;
  const known = (w: string) => catalog.entries.some((e) => wordScore(e, w) > 0);
  const choices = typed.map((raw): string[] => {
    const w = queryWords(raw)[0];
    if (!w || known(w)) return [raw];
    if (w.length < 3) return [];
    const max = w.length >= 6 ? 2 : 1;
    const near: { word: string; d: number; n: number }[] = [];
    for (const [word, n] of catalog.words) {
      const d = distance(w, bare(word), max);
      if (d <= max) near.push({ word: bare(word), d, n });
    }
    const best = Math.min(...near.map((x) => x.d));
    return [...new Set(near.filter((x) => x.d === best).sort((a, b) => b.n - a.n).map((x) => x.word))].slice(0, 6);
  });
  if (choices.some((c) => !c.length) || choices.every((c, i) => c.length === 1 && c[0] === typed[i])) return null;
  // The same words together: the choice that finds the most.
  let best: Suggestion | null = null, tried = 0;
  const walk = (i: number, said: string[]) => {
    if (tried > 60) return;
    if (i === choices.length) {
      tried++;
      const count = search(catalog, said.join(" ")).length;
      if (count > (best?.count ?? 0)) best = { text: said.join(" "), count };
      return;
    }
    for (const w of choices[i]) walk(i + 1, [...said, w]);
  };
  walk(0, []);
  return best;
}

export type Filters = { cat?: string; brand?: string; type?: string; min?: number; max?: number; avail?: boolean; near?: boolean };
/** The filters in the sheet, counted on its button (the category has its own strip). */
export const filterCount = (f: Filters) => [f.brand, f.type, f.min != null || f.max != null, f.avail, f.near].filter(Boolean).length;

/** `province`: the governorate of the area she chose; «يصل إلى منطقتي» leaves out only what the catalogue says does not. */
export function filterEntries(store: Pick<OpenStore, "offers" | "products">, entries: Entry[], f: Filters, province?: string | null): Entry[] {
  if (!f.cat && !filterCount(f)) return entries;
  return entries.filter((e) => {
    const p = e.product;
    if (f.cat && p.category_id !== f.cat) return false;
    if (f.brand && e.brandKey !== f.brand) return false;
    if (f.type && e.type !== f.type) return false;
    if (f.avail && !p.available) return false;
    if (f.near && province && reaches(e.parts.place, province) === false) return false;
    if (f.min != null || f.max != null) {
      const { price } = cardPrice(store, p);
      if (price == null || (f.min != null && price < f.min) || (f.max != null && price > f.max)) return false;
    }
    return true;
  });
}

/** Three round price steps that split a list into parts of about the same size; none for a short list. */
export function priceSteps(store: Pick<OpenStore, "offers" | "products">, entries: Entry[]): number[] {
  const prices = entries.map((e) => cardPrice(store, e.product).price).filter((p): p is number => p != null).sort((a, b) => a - b);
  if (prices.length < 8) return [];
  const round = (n: number) => { const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1) * 5; return Math.max(unit, Math.round(n / unit) * unit); };
  const steps = [0.25, 0.5, 0.75].map((q) => round(prices[Math.floor(prices.length * q)]));
  return [...new Set(steps)].filter((s) => s > prices[0] && s < prices[prices.length - 1]);
}

/** Sorted as she asked; without a choice a search stays by closeness and a list by the store's own order. */
export function sortEntries(store: Pick<OpenStore, "offers" | "products">, entries: Entry[], sort?: SortKey): Entry[] {
  if (!sort || sort === "featured") return entries;
  if (sort === "name") return [...entries].sort((a, b) => a.parts.short.localeCompare(b.parts.short, "ar"));
  // A product with no price now goes last either way.
  const price = new Map(entries.map((e) => [e, cardPrice(store, e.product).price]));
  const way = sort === "price_asc" ? 1 : -1;
  return [...entries].sort((a, b) => { const x = price.get(a), y = price.get(b); return x == null || y == null ? (x == null ? 1 : 0) - (y == null ? 1 : 0) : (x - y) * way; });
}
