// The picker, the comparison and budget replacements all use the actual SKU, never a card's "from" price.
import { lineFor, lineKey, MAX_LINES, orderLimit, type Cart, type CartLine } from "../cart.ts";
import { quoteCart } from "../cartQuote.ts";
import { catalogOf, fold, type Entry } from "../catalog.ts";
import { search, searchOption } from "../find.ts";
import { money } from "../format.ts";
import { optionPrice, pictureOf, type OpenStore, type StoreOption, type StoreProduct } from "../model.ts";

export type Picked = { product_id: string; option_id: string | null };
export type Candidate = Picked & {
  entry: Entry; option?: StoreOption; key: string; label: string; image?: string; price: number | null; limit: number;
};
export type Quote = ReturnType<typeof quoteCart>;
export type Context = {
  store: OpenStore; cart: Cart; area: string | null; fee: number | null; door: number; shipping: boolean;
};
export type Proposal = {
  before: Cart; next: Cart; from?: CartLine; target: Candidate; quantity: number; quote: Quote;
  sameGifts: boolean; gain: number; signature: string;
};
const figure = (n: number) => n.toLocaleString("ar-EG", { maximumFractionDigits: 2 });
export const delta = (n: number) => !n ? "لم يتغيّر الإجمالي" : (n < 0 ? "توفير " : "زيادة ") + money(Math.abs(n));
export const idOf = ({ product_id, option_id }: Picked): Picked => ({ product_id, option_id });
export const preview = (c: Context) => c.store.store.code === "PREVIEW" && !withDelivery(c);
export const withDelivery = (c: Context) => c.fee != null && c.fee >= 0 && Number.isFinite(c.fee)
  && !!c.area && c.area === c.store.stockArea;
export const bill = (c: Context, cart = c.cart) => quoteCart(c.store, cart, c.fee ?? 0, c.door, Date.now(), c.shipping);
export const giftText = (q: Quote) => q.gifts.map(g => g.name + " × " + figure(g.qty)).join("، ") || "لا هدايا";
export const giftDiff = (a: Quote, b: Quote) => {
  const stamp = (q: Quote) => q.gifts.map(g => JSON.stringify([g.productId,g.optionId,g.name,g.qty])).sort();
  return JSON.stringify(stamp(a)) !== JSON.stringify(stamp(b));
};

function candidate(store: OpenStore, entry: Entry, option?: StoreOption): Candidate {
  const p = entry.product;
  const pick = { product_id: p.id, option_id: option?.id ?? null };
  return {
    ...pick, entry, option, key: lineKey(pick), label: entry.parts.short + (option ? " · " + option.value : ""),
    image: pictureOf(p, option), price: optionPrice(store, p, option), limit: orderLimit(p, pick.option_id),
  };
}

export function resolve(store: OpenStore, pick: Picked): Candidate | null {
  const entry = catalogOf(store.products).byId.get(pick.product_id);
  if (!entry) return null;
  const options = entry.product.options;
  const opt = pick.option_id ? options.find(o => o.id === pick.option_id) : undefined;
  if (pick.option_id ? !opt : options.length) return null;
  return candidate(store, entry, opt);
}

function variants(store: OpenStore, entry: Entry) {
  const options = entry.product.options;
  return options.length ? options.map(opt => candidate(store, entry, opt)) : [candidate(store, entry)];
}

export function choices(store: OpenStore, cart: Cart, query: string, peer?: Candidate) {
  const catalog = catalogOf(store.products);
  const keys = new Set(cart.lines.map(lineKey));
  const rank = (c: Candidate) => c.product_id === peer?.product_id ? 0 : keys.has(c.key) ? 1
    : peer && c.entry.product.category_id === peer.entry.product.category_id ? 2 : 3;
  const list = query.trim() ? search(catalog, query) : catalog.entries;
  const result = list.flatMap(e => {
    const options = variants(store, e).filter(c => c.key !== peer?.key);
    if (!query.trim() || !e.product.options.length) return options;
    const preferred = searchOption(e,query);
    return preferred ? options.filter(c => c.option_id === preferred) : options;
  });
  return query.trim() ? result : result.sort((a,b) => rank(a) - rank(b));
}

export function packageSize(c: Candidate) {
  const p = c.entry.product;
  const text = fold([p.name, p.unit, c.option?.value, p.summary].filter(Boolean).join(" "));
  if (/مجموعه|بكج|عبوتين|علبتين|عبوات|كل منها|لكل |سعه كل|كبسول|اقراص|حبه |قرصا|ظروف|غاميز|رقعات|pack of|[×x]\s*\d|\d\s*[×x]/i.test(text)) return null;
  const sizes = new Map<string, { value: number; unit: string }>();
  const matches = text.matchAll(/(?:^|[^\p{L}\d.,٫])(\d+(?:[.,٫]\d+)?)\s*(مل(?:ل?ي(?:لتر)?)?|ml|غل?رام(?:ات)?|جرام|جم|غ|grams?|gr?|كغ|kg)(?![\p{L}\d])/giu);
  for (const [, raw, suffix] of matches) {
    const value = Number(raw.replace(/[,٫]/, ".")) * (/^(كغ|kg)$/.test(suffix) ? 1000 : 1);
    const unit = /^(مل|ml)/.test(suffix) ? "مل" : "غ";
    if (Number.isFinite(value) && value > 0) sizes.set(String(value) + unit, { value, unit });
  }
  return sizes.size === 1 ? [...sizes.values()][0] : null;
}
export function sizeLabel(c: Candidate) {
  const size = packageSize(c);
  return size ? figure(size.value) + " " + size.unit : "";
}
export function rates(pair: Candidate[]): string[] | null {
  const [a,b] = pair;
  if (!a || !b || !a.entry.product.category_id || a.entry.product.category_id !== b.entry.product.category_id) return null;
  const u = packageSize(a), v = packageSize(b);
  if (!u || !v || u.unit !== v.unit || a.price == null || b.price == null) return null;
  return [figure(a.price / u.value), figure(b.price / v.value)].map(value => value + " ل.س / " + u.unit);
}

// Never let the reducer silently cap a quantity the customer was shown. Replace in place to preserve every other line.
export function propose(c: Context, target: Candidate, quantity: number, from?: CartLine, origin = bill(c)): Proposal | null {
  if (c.cart.code !== c.store.store.code || !Number.isInteger(quantity) || quantity < 1 || target.price == null) return null;
  if (!preview(c) && (!withDelivery(c) || origin.pending)) return null;
  const current = c.cart.lines.find(l => lineKey(l) === target.key);
  if (from && (current || !c.cart.lines.includes(from))) return null;
  const old = current ?? from;
  if (!old && c.cart.lines.length >= MAX_LINES) return null;
  const qty = quantity + (current?.qty ?? 0);
  if (qty > target.limit) return null;
  const line = lineFor(c.store, target.entry.product, target.option_id, qty);
  if (!line || line.price !== target.price) return null;
  const lines = old ? c.cart.lines.map(l => l === old ? line : l) : [...c.cart.lines, line];
  const next = { ...c.cart, lines, updated_at: Date.now() };
  const quote = bill(c, next);
  if (!quote.valid || (quote.pending && !preview(c)) || !Number.isFinite(quote.total)) return null;
  const signature = JSON.stringify([c.cart.code,c.area,c.door,c.fee,c.shipping,c.store.store.revision,
    from && lineKey(from),target.key,qty,line.price,origin,quote]);
  return { before: c.cart, next, from, target, quantity, quote, signature,
    sameGifts: !giftDiff(origin, quote), gain: Math.round((origin.total - quote.total) * 100) / 100 };
}

export function recheck(c: Context, intent: Proposal) {
  if (intent.before !== c.cart) return null;
  const target = resolve(c.store, intent.target);
  const fresh = target && propose(c,target,intent.quantity,intent.from);
  return fresh?.signature === intent.signature ? fresh : null;
}
export function budgetAmount(text: string) {
  const digits = fold(text).trim();
  if (!/^(?:\d+|\d{1,3}(?:[,،٬ ]\d{3})+)$/.test(digits)) return 0;
  const value = Number(digits.replace(/[,،٬ ]/g,""));
  return Number.isSafeInteger(value) && value > 0 ? value : 0;
}

const productWords = (p: StoreProduct) => fold(p.name).split(/[^\p{L}]+/u).map(w => w.replace(/^(?:بال|ال)/,""));
const shade = (c: Candidate) => {
  const words = fold(c.option?.value ?? c.entry.product.name).split(/[^\p{L}]+/u);
  return words.find(w => ["بني","اسود","اشقر","احمر","black","brown","blonde"].includes(w.replace(/^(?:بال|ال)/,"")));
};
function commonPurpose(a: Candidate, b: Candidate) {
  const p = a.entry.product, q = b.entry.product;
  if (!p.category_id || p.category_id !== q.category_id || p.id === q.id) return "";
  if (shade(a) !== shade(b)) return "";
  if (a.option || b.option) {
    if (!a.option || !b.option || fold(a.option.value) !== fold(b.option.value)) return "";
  }
  const x = productWords(p), y = productWords(q);
  const sun = (words: string[]) => words.some(w => /^(شمس|شمسي)$/.test(w)) && words.some(w => /^(واقي|حمايه)$/.test(w));
  if (sun(x) && sun(y)) return "للحماية من الشمس";
  if (x.includes("نياسيناميد") && y.includes("نياسيناميد")) return "عناية بالوجه بالنياسيناميد";
  if (x.includes("ريتينول") && y.includes("ريتينول")) return "عناية بالوجه بالريتينول";
  if (!a.entry.type || a.entry.type !== b.entry.type) return "";
  const word = ["شامبو","غسول","صابون","تونر","امبول","ماسك","سيروم","كريم","باودر","جل","زيت","معجون","بلسم","لوشن","ايسنس"]
    .find(term => x.includes(term) && y.includes(term));
  return word ? "نفس النوع · " + word : "";
}
export type Alternative = { plan: Proposal; source: Candidate; reason: string };
export function alternatives(c: Context, source: Candidate, from?: CartLine, ceiling?: number) {
  const out: Alternative[] = [], origin = bill(c);
  for (const e of catalogOf(c.store.products).entries) {
    if (e.product.category_id !== source.entry.product.category_id || e.product.id === source.product_id) continue;
    for (const target of variants(c.store, e)) {
      if (target.limit < (from?.qty ?? 1) || target.price == null) continue;
      const reason = commonPurpose(source, target);
      if (!reason) continue;
      const plan = propose(c,target,from?.qty ?? 1,from,origin);
      if (plan && (ceiling == null || (plan.gain > 0 && plan.quote.total <= ceiling))) out.push({plan,source,reason});
    }
  }
  return out.sort(byValue);
}
const byValue = (a: Alternative, b: Alternative) => Number(b.plan.sameGifts) - Number(a.plan.sameGifts)
  || a.plan.quote.total - b.plan.quote.total || a.plan.target.entry.index - b.plan.target.entry.index;

export function withinBudget(c: Context, ceiling: number, locked: string[]) {
  if (ceiling <= 0 || !Number.isFinite(ceiling) || (!preview(c) && !withDelivery(c))) return [];
  const original = bill(c);
  if (!original.valid || (original.pending && !preview(c)) || original.total <= ceiling) return [];
  return c.cart.lines.flatMap(line => {
    const source = resolve(c.store,line);
    return source && !locked.includes(source.key) ? alternatives(c,source,line,ceiling) : [];
  }).sort(byValue);
}
