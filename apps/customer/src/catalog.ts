// A catalogue name can contain obsolete distribution notes. Remove these before
// indexing text or computing editorial titles. Only a warehouse decision can restrict delivery.
import { cleanProductName } from "../../../packages/naturecare-ui/src/productName.ts";
import { foldArabic } from "../../../packages/naturecare-ui/src/place.ts";
import type { StoreProduct } from "./model.ts";

export type NameParts = {
  /** The name on a card: without the notes below. */
  short: string;
  /** «٢٥٠ مل», «٢٠ ظرف», «٤ قطع»: written by the catalogue, not worked out. */
  size: string | null;
  /** Compatibility for existing card layouts. A title never declares a market. */
  place: string | null;
};

const CLAIM = /\s*[(\[]?\s*(?:🛡️?|✅|☑️?)?\s*ضمان\s+(?:ال)?(?:[أا]صالة|جودة)\s*[)\]]?/g;
const DISCOUNT = /\s*[-–(📌]*\s*(?:(?:off|خصم)\s*\d{1,2}\s*[%٪]|\d{1,2}\s*[%٪]\s*(?:off|خصم))\s*\)?/giu;
const UNIT = "(?:مل|مللي|ml|غ|غرام|جرام|gr|g|كغ|ظرف|ظروف|قطع|قطعة|كبسول|كبسولة|كبسولات|حبة|حبات|أمبولة|أمبولات|لصقة|لصقات|لاصقة|لاصقات|تابليت|شريط|شرائط|غاميز|سوفت جيل)";
const SIZE_WRAPPED = new RegExp(`\\s*[(|–\\-]\\s*(?:عدد\\s*([0-9٠-٩۰-۹]+)|([0-9٠-٩۰-۹]+(?:[.,][0-9٠-٩۰-۹]+)?)\\s*(${UNIT}))\\s*\\)?\\s*$`, "i");
const SIZE_LOOSE = new RegExp(`(?:^|\\s)([0-9٠-٩۰-۹]+(?:[.,][0-9٠-٩۰-۹]+)?)\\s*(${UNIT})(?=\\s|$)`, "i");
/** The batch's market («- ME», «- EU»): the full name keeps it. */
const MARKET = /\s*[-–]\s*(?:M\.?\s?E\.?|E\.?U\.?)\s*$/;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
const tidy = (text: string) => text.replace(/\(\s*\)/g, " ").replace(/\s+/g, " ").replace(/\s*[-–|/(:،]+\s*$/u, "").replace(/\s+\)/g, ")").replace(/\(\s+/g, "(").trim();

/** A latin mention of the brand at the end of a name («من Anua», «( NIVEA )», «MIELLE»): the card names the brand above. */
function withoutBrand(name: string, brand: string | null) {
  if (!brand) return name;
  const said = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  const out = tidy(name.replace(new RegExp(`\\s*(?:من\\s+(?:شركة\\s+)?)?\\(?\\s*${said}\\s*\\)?(?:\\s+(?:الكوري|الكورية|الياباني|اليابانية|الفرنسي|الفرنسية))?\\s*$`, "i"), ""));
  // A name that is little more than its brand keeps it.
  return out.split(" ").length >= 2 ? out : name;
}

export function nameParts(name: string, brand: string | null = null): NameParts {
  name = cleanProductName(name);
  let rest = name.replace(CLAIM, " ").replace(DISCOUNT, " ").replace(EMOJI, " ").replace(/\s+/g, " ").trim().replace(MARKET, "");
  let size: string | null = null;
  rest = tidy(rest.replace(MARKET, ""));
  const wrapped = rest.match(SIZE_WRAPPED);
  if (wrapped) {
    // «( عدد 1 )» says nothing a customer needs: one piece is what a card sells.
    size = wrapped[1] ? (fold(wrapped[1]) === "1" ? null : `عدد ${wrapped[1]}`) : `${wrapped[2]} ${wrapped[3]}`;
    rest = tidy(rest.slice(0, wrapped.index));
  } else {
    const loose = rest.match(SIZE_LOOSE);
    if (loose) { size = `${loose[1]} ${loose[2]}`; rest = tidy(rest.replace(loose[0], " ")); }
  }
  const short = titleOf(name)?.short ?? withoutBrand(rest, brand);
  return { short: short || name.trim(), size, place: null };
}

const LATIN = /[A-Za-z]/;
const brandKey = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** What the store's lists read about each product, worked out once per store. */
export type Entry = {
  product: StoreProduct; index: number; parts: NameParts;
  /** The catalogue's Latin brand tag, one spelling per brand across the store; null when it names none. */
  brand: string | null; brandKey: string | null;
  /** Its first Arabic tag («غسول ومنظفات»); null when it has none. */
  type: string | null;
  /** The folded texts a search looks in: the name; the brand in both scripts; the type and other tags; the rest. */
  hay: { name: string; brand: string; tags: string; rest: string };
};
export type Catalog = {
  entries: Entry[]; byId: Map<string, Entry>;
  /** With at least two products, the largest first. */
  brands: { key: string; name: string; count: number }[]; types: { name: string; count: number }[];
  /** The folded words of names, brands and tags, and how many products say each (typo suggestions). */
  words: Map<string, number>;
};

export const fold = (text: string) => foldArabic(text).folded.toLowerCase();
// V3's approved display titles. Exact catalog lines only, so similarly named formulations, sizes,
// shades or new variants keep the seller's own wording. The product page always retains the full name.
type EditorialTitle = { short: string; title: string; brand: string };
const editorial = new Map<string, EditorialTitle>([
  ["امبول السانتيلا ومستخلص أوراق الشاي 100 مل من skin1004", "SKIN1004", "أمبول سنتيلا بالشاي", "أمبول السنتيلا بخلاصة أوراق الشاي"],
  ["امبول السانتيلا و ملح الهيمالايا الوردي 100 مل من skin1004", "SKIN1004", "أمبول سنتيلا الوردي", "أمبول السنتيلا وملح الهيمالايا الوردي"],
  ["ستيك واقي الشمس بخلاصة السنتيلا والهيالورونيك من SKIN1004", "SKIN1004", "ستيك واقي شمس بالسنتيلا", "ستيك واقي الشمس بخلاصة السنتيلا والهيالورونيك"],
  ["باقة الكولاجين الفاخرة من Medicube", "Medicube", "باقة الكولاجين الفاخرة", "باقة الكولاجين الفاخرة"],
  ["الكريم المرمم للبشرة بالهارت ليف والبانتينول من Anua", "Anua", "كريم هارت ليف لترميم البشرة", "الكريم المرمم للبشرة بالهارت ليف والبانتينول"],
  ["سيروم أنوا بيرتش للترطيب المكثف من ANUA", "Anua", "سيروم بيرتش للترطيب المكثّف", "سيروم أنوا بيرتش للترطيب المكثف"],
  ["زيت السعد الطبيعي و النقي من ناتشر كير 250 مل", "NatureCare", "زيت السعد الطبيعي", "زيت السعد الطبيعي والنقي"],
  ["شامبو الصبغة Dexe – علبة ١٠ ظروف", "Dexe", "شامبو صبغة الشعر", "شامبو صبغة الشعر"],
].map(([name, brand, short, title]) => [fold(name), { brand, short, title }]));
export const titleOf = (name: string) => editorial.get(fold(name.replace(CLAIM, " ")));
const wordsOf = (folded: string) => folded.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !/^\d+$/.test(w));

// Hide only known placeholders. Leave the raw store read intact for cart reconciliation.
export function isCatalogProduct(p: StoreProduct) {
  if (!p.name.trim() || p.is_demo === true) return false;
  if (p.is_demo === false || p.tags.length || p.options.length) return true;
  return !/^(?:منتج (?:2|تجريبي)|test product)$/.test(fold(p.name));
}
export function buildCatalog(source: StoreProduct[]): Catalog {
  const products = source.filter(isCatalogProduct).map(p => {
    const name = cleanProductName(p.name);
    return p.name === name ? p : { ...p, name };
  });
  const spellings = new Map<string, Map<string, number>>();
  const brandTag = products.map((p) => p.tags.find((t) => LATIN.test(t) && brandKey(t).length > 1) ?? titleOf(p.name)?.brand ?? null);
  for (const tag of brandTag) {
    if (!tag) continue;
    const forms = spellings.get(brandKey(tag)) ?? new Map<string, number>();
    forms.set(tag, (forms.get(tag) ?? 0) + 1);
    spellings.set(brandKey(tag), forms);
  }
  const nameOf = new Map([...spellings].map(([key, forms]) => [key, [...forms].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0][0]]));
  const total = (key: string) => [...spellings.get(key)!.values()].reduce((a, b) => a + b, 0);

  // A brand's name in Arabic letters is a tag most of its products share and hardly any other product has («أنوا»): every
  // product of the brand is then found by it, also those whose own tags leave it out.
  const tagTotals = new Map<string, number>();
  const tagByBrand = new Map<string, Map<string, number>>();
  products.forEach((p, i) => {
    const key = brandTag[i] ? brandKey(brandTag[i]!) : null;
    for (const t of new Set(p.tags)) {
      if (LATIN.test(t)) continue;
      tagTotals.set(t, (tagTotals.get(t) ?? 0) + 1);
      if (key) { const of = tagByBrand.get(key) ?? new Map<string, number>(); of.set(t, (of.get(t) ?? 0) + 1); tagByBrand.set(key, of); }
    }
  });
  const alias = new Map<string, string[]>();
  for (const [key, tags] of tagByBrand) {
    const n = total(key);
    if (n >= 3) alias.set(key, [...tags].filter(([t, c]) => c >= n * 0.5 && c >= tagTotals.get(t)! * 0.9 && !t.includes(" ")).map(([t]) => t));
  }

  const words = new Map<string, number>();
  const typeCount = new Map<string, number>();
  const entries = products.map((product, index): Entry => {
    const key = brandTag[index] ? brandKey(brandTag[index]!) : null;
    const brand = key ? nameOf.get(key)! : null;
    const aliases = key ? alias.get(key) ?? [] : [];
    const type = product.tags.find((t) => !LATIN.test(t) && !aliases.includes(t)) ?? null;
    if (type) typeCount.set(type, (typeCount.get(type) ?? 0) + 1);
    const hay = {
      name: fold(product.name), brand: fold([brand ?? "", brandTag[index] ?? "", ...aliases].join(" ")),
      tags: fold(product.tags.join(" ")), rest: fold([product.summary ?? "", ...product.options.map((o) => o.value)].join(" ")),
    };
    for (const w of new Set([...wordsOf(hay.name), ...wordsOf(hay.brand), ...wordsOf(hay.tags)])) words.set(w, (words.get(w) ?? 0) + 1);
    const parts = nameParts(product.name, brandTag[index] ?? null);
    return { product, index, parts, brand, brandKey: key, type, hay };
  });
  return {
    entries, byId: new Map(entries.map((e) => [e.product.id, e])), words,
    brands: [...nameOf].map(([key, name]) => ({ key, name, count: total(key) })).filter((b) => b.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    types: [...typeCount].map(([name, count]) => ({ name, count })).filter((t) => t.count >= 2).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ar")),
  };
}

const built = new WeakMap<StoreProduct[], Catalog>();
/** The catalogue of a store as it was read: worked out once for each reading. */
export function catalogOf(products: StoreProduct[]): Catalog {
  let catalog = built.get(products);
  if (!catalog) built.set(products, (catalog = buildCatalog(products)));
  return catalog;
}

/** Legacy display call sites accept no answer from a name. */
export function reaches(_place: string | null, _province: string): boolean | null {
  return null;
}

/** A fallback catalogue flag alone cannot establish an address-specific restriction. */
export function shipsTo(product: StoreProduct, _provinceName?: string | null): boolean {
  return product.order_limit !== 0;
}
