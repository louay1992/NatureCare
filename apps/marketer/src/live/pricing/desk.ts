// «ساعدني» as plain data: one screen for a team's prices and for her own customers' (owner's brief, 25 December 2026).
// Three plans of rates; each rate belongs to a tier of the piece's price. Nothing here writes: the server prices every
// piece again, and refuses a count that is not the one she saw (seller_apply_plan, supervisor_apply_rates).
import { formatAmount } from "../../design/format.ts";
import type { Catalog, Product } from "../model.ts";
import { optionDoc, familyOptions, optionAvailable } from "../storefront/options.ts";
import { assess, policy, type Rules } from "../storefront/priceGuidance.ts";
import { isProtected, presetLabels, priceAt, profitAt, type Preset, type PricingBook } from "../supervisor/pricing.ts";
import { latinDigits } from "../supervisor/register.ts";

export type Tiers = { limits: number[]; values: number[] };
export type DeskPlan = Tiers & { key: string; name: string };
export type Bound = { min: number; max: number };
/** What applying these rates now would really do. `kept`: why the other products of the scope stay as they are. */
export type Outcome = {
  count: number; products: number; before: number; after: number; high: number; capped: number;
  kept: { pinned: number; offers: number; same: number; unavailable: number };
};
export type LastApplied = Tiers & { base: string | null; template: string | null; templateId: string | null; at: string };
export type PinQuote = {
  id:string; name:string; card?:Product; before:number|null; after:number; blocked?:string;
  check:(number|string|null)[];
};
export type Releases=Record<string,PinQuote["check"]>;
export const chosenPins=(quotes:PinQuote[],ids:ReadonlySet<string>):Releases=>
  Object.fromEntries(quotes.filter(q=>!q.blocked&&ids.has(q.id)).map(q=>[q.id,q.check]));
export type Desk = {
  includeCustom?: boolean;
  customCount?: number;
  toggleCustom?: (v: boolean)=>void;
  audience: "team" | "customers";
  title: string;
  scope: string;
  scopes: { id: string; name: string; products: number }[];
  plans: DeskPlan[];
  /** Products whose price falls in each tier, whether or not they may change. */
  counts: (limits: number[]) => number[];
  bounds: (limits: number[]) => Bound[];
  pins?: (plan:Tiers)=>PinQuote[];
  outcome: (plan: Tiers, releases?:Releases) => Outcome;
  last?: LastApplied;
};

// ---- What she types ---------------------------------------------------------------------------------------

/** A rate as typed (Arabic or Latin digits, a point or an Arabic comma), or null. The text itself is never rewritten. */
export function readRate(raw: string): number | null {
  const text = latinDigits(raw.trim()).replace(/[٫,،]/g, ".");
  return /^(?:\d{1,9}(?:\.\d{0,2})?|\.\d{1,2})$/.test(text) ? Number(text) : null;
}

export type Draft = { plan: string; customBase?:string; edits: Record<string, Record<number, string>> };
/** The draft's source still supplies the boundaries. Preset stops always read the untouched rates. */
export function customBase(d:Draft) {
  return d.customBase ?? (Object.keys(d.edits[d.plan]??{}).length ? d.plan : undefined);
}
export function selectStop(d:Draft,key:string):Draft {
  const prior=customBase(d);
  return {plan:key,customBase:prior,edits:d.edits};
}
export function editRate(d:Draft,key:string,index:number,raw:string):Draft {
  const origin=key==="custom"?customBase(d)??d.plan:key;
  const previous=d.plan==="custom"||!d.customBase?d.edits[origin]:undefined;
  return {plan:"custom",customBase:origin,edits:{[origin]:{...previous,[index]:raw}}};
}
export type TierRow = {
  index: number; label: string; products: number; raw: string; value: number | null; base: number; edited: boolean; problem: string;
};

export const tierText = (limits: number[], i: number) => {
  if (!i) return `حتى ${formatAmount(limits[0])}`;
  return i === limits.length ? `فوق ${formatAmount(limits[i - 1])}` : `${formatAmount(limits[i - 1])} – ${formatAmount(limits[i])}`;
};
/** The same range in words for a screen reader. */
export const tierSpoken = (limits: number[], i: number) => i === limits.length ? `فوق ${formatAmount(limits[i - 1])} ليرة`
  : i ? `فوق ${formatAmount(limits[i - 1])} حتى ${formatAmount(limits[i])} ليرة` : `حتى ${formatAmount(limits[0])} ليرة`;

export const tierOf = (limits: number[], price: number) => { let i = 0; while (i < limits.length && price > limits[i]) i++; return i; };

export function limitText({ min, max }: Bound) {
  return min > 0 ? `المسموح من ${min}% إلى ${max}%` : `المسموح حتى ${max}%`;
}

export function tierRows(desk: Desk, plan: Tiers, edits: Record<number, string> = {}): TierRow[] {
  const counts = desk.counts(plan.limits), bounds = desk.bounds(plan.limits);
  return plan.values.map((base, index) => {
    const raw = edits[index] ?? String(base), value = readRate(raw), { min, max } = bounds[index];
    const problem = value === null ? raw.trim() ? "اكتبي رقماً بمنزلتين عشريتين على الأكثر" : "اكتبي نسبة"
      : value < min || value > max ? limitText(bounds[index]) : "";
    return { index, label: tierText(plan.limits, index), products: counts[index], raw, value, base, edited: value !== base, problem };
  });
}

/** The rates on screen as a plan, or null while a field cannot be read or is out of its limits. */
export function ratesOf(plan: Tiers, rows: TierRow[]): Tiers | null {
  return rows.every(row => !row.problem && row.value !== null) ? { limits: plan.limits, values: rows.map(row => row.value!) } : null;
}

export const sameTiers = (a?: Tiers | null, b?: Tiers | null) => !!a && !!b && String(a.limits) === String(b.limits) && String(a.values) === String(b.values);

/** The screen opens on the last plan she applied in this scope, with the rates she had changed in it. */
export function openingDraft(desk: Desk): Draft {
  const { last, plans } = desk;
  const plan = plans.find(p => p.key === last?.base) ?? plans[Math.floor(plans.length / 2)];
  if (!last || plan.key !== last.base || String(plan.limits) !== String(last.limits)) return { plan: plan.key, edits: {} };
  const changed = Object.fromEntries(last.values.flatMap((v, i) => v === plan.values[i] ? [] : [[i, String(v)]]));
  return { plan: plan.key, edits: Object.keys(changed).length ? { [plan.key]: changed } : {} };
}

/** Why nothing would change, in one line. */
export function idleReason(desk: Desk, out: Outcome) {
  const { pinned, offers, same, unavailable } = out.kept, total = pinned + offers + same + unavailable;
  if (!desk.includeCustom && desk.customCount && !total) return "الأرباح المخصّصة محمية. يمكنكِ تضمينها لتسعيرها.";
  if (!total) return "لا منتجات في هذا النطاق الآن.";
  if (same === total) return "الأسعار الحالية مطابقة لهذه النسب.";
  if (pinned === total) return "كل منتجات هذا النطاق مثبّتة.";
  if (offers === total) return "أسعاركِ هنا محفوظة قبل عرض الشركة، وتبقى للسعر العادي.";
  return "لا شيء يتغيّر: " + [same && `${same} بالسعر نفسه`, pinned && `${pinned} مثبّتة`, offers && `${offers} محفوظة قبل عرض الشركة`,
    unavailable && `${unavailable} غير متاحة`].filter(Boolean).join("، ") + ".";
}
export function keptText({ kept: { pinned, offers } }: Outcome) {
  const parts = [pinned && `${pinned} مثبّتة`, offers && `${offers} محفوظة قبل عرض الشركة`].filter(Boolean);
  return parts.length ? parts.join(" و") + " تبقى كما هي" : "";
}

// ---- Her own customers ------------------------------------------------------------------------------------

export type Template = Tiers & { id: string; name: string; version: number; last_used_at?: string | null; category?: string | null };
export type SellerApplied = Tiers & { slot: number | null; base: number | null; template: { id: string; version: number; name: string } | null; at: string };
export type AutoIssue = { product_id: string; name: string; reason: "limit" | "unavailable" | "offer" | "template" | "error"; at: string };
export type Auto = {
  active: boolean; template: { id: string; version: number; name: string } | null; scope: string | null; activated_at: string | null;
  stopped?: string | null; last?: { at: string; count: number } | null; issues: AutoIssue[]; pending: number;
};
export type SellerDesk = {
  book: { revision: number; percent: (Tiers & { name: string })[] };
  guidance: Rules;
  /** Her saved profits: amount, pinned, version, and the price of the piece when she saved it. */
  prefs: Record<string, [amount: number, pinned: boolean, version: string, base?: number | null, source?: string | null]>;
  undo?: { ticket: string; seconds: number; count: number } | null;
  templates: Template[];
  applied: Record<string, SellerApplied>;
  auto?: Auto;
};

const goodTiers = (t?: Tiers) => !!t && Array.isArray(t.limits) && Array.isArray(t.values) && t.limits.length > 0 && t.values.length === t.limits.length + 1 &&
  t.limits.every((v, i) => Number.isFinite(v) && v > (t.limits[i - 1] ?? 0)) && t.values.every(v => Number.isFinite(v) && v >= 0);

/** Never a guess in place of a plan the administration has not finished: she sees why and can read again. */
export function checkSellerDesk(d: SellerDesk): SellerDesk {
  if (!d?.prefs || !Array.isArray(d.templates) || !d.applied || !Array.isArray(d.guidance?.bands)) throw new Error("تعذّر تحميل أسعار زبائنكِ. أعيدي المحاولة.");
  if (!Array.isArray(d.book?.percent) || d.book.percent.length !== 3 || !d.book.percent.every(goodTiers)) {
    throw new Error("خطط النسب غير مكتملة لدى الإدارة. أسعاركِ لم تتغيّر.");
  }
  return d;
}

export type Unit = { product?:Product; id: string; card: string; category: string; price: number; cap: number; offer: boolean; available: boolean; high: (gain: number) => boolean };

/** Every piece she can sell, one per option, each with its card: the pieces the server's own reading prices. */
export function sellerUnits(catalog: Pick<Catalog, "products">, guidance?: Rules): Unit[] {
  const rules = policy({ price_guidance: guidance, products: catalog.products });
  const unit = (card: Product, p: Product): Unit => ({
    product:p,id: p.id, card: card.id, category: card.category_id, price: p.price, cap: p.max_profit, offer: !!card.offer || !!p.offer,
    available: optionAvailable(p as { available?: boolean | number }) && p.price > 0 && Number.isFinite(p.max_profit) && p.max_profit >= 0,
    high: gain => assess(rules, { id: p.id, category_id: card.category_id, price: p.price }, gain)?.grade === "veryHigh",
  });
  return catalog.products.flatMap(card => {
    const options = familyOptions(card);
    return options.length ? options.map(o => unit(card, { ...optionDoc(card,o), category_id: card.category_id })) : card.family ? [] : [unit(card, card)];
  });
}

/**
 * A profit she saved before the company's offer began belongs to the piece's regular price: the rates leave it alone. With
 * nothing saved, or saved on the offer's price, the piece is priced during the offer like any other (owner, 25 December 2026).
 */
export const savedBeforeOffer = (d: SellerDesk, u: Unit) => u.offer && !!d.prefs[u.id] && d.prefs[u.id][3] !== u.price;

const hundredths = (n: number) => Math.round(n * 100);
/** The tiers' counts and limits are read on every key she types: worked out once per set of limits. */
function once<T>(read: (limits: number[]) => T) {
  const known = new Map<string, T>();
  return (limits: number[]) => {
    const key = String(limits);
    if (!known.has(key)) known.set(key, read(limits));
    return known.get(key)!;
  };
}
const capOf = (u: Unit) => Number.isInteger(u.price) ? Math.floor(u.cap) : u.cap;
/** The profit a rate gives one piece, on its whole price and to a whole selling price (naturecare_private.rate_gain). */
export const gainAt = (price: number, rate: number) => rate === 0 ? 0 : Math.max(0, profitAt(price, rate));

export const maxRate = 999999999.99;
const rateCap = (u: Unit) => Math.floor(hundredths(u.cap) * 10000 / hundredths(u.price)) / 100;

export function customersDesk(d: SellerDesk, catalog: Catalog, units: Unit[], scope: string, includeCustom=false): Desk {
  const inside = units.filter(u => !scope || u.category === scope);
  const custom = (u:Unit)=>d.prefs[u.id]?.[4]==="custom";
  const open = (u: Unit) => (includeCustom||!custom(u)) && u.available && !savedBeforeOffer(d, u) && !d.prefs[u.id]?.[1];
  const applied = d.applied[scope];
  const pinnedUnits=inside.filter(u=>d.prefs[u.id]?.[1]);
  const amount=(u:Unit,plan:Tiers)=> Math.min(gainAt(u.price,plan.values[tierOf(plan.limits,u.price)]),capOf(u));
  const plans = d.book.percent.map((p, i) => ({ key: String(i), name: p.name, limits: p.limits, values: p.values }));
  return {
    includeCustom, customCount: inside.filter(u=>custom(u)&&u.available&&!d.prefs[u.id]?.[1]&&!savedBeforeOffer(d,u)).length,
    audience: "customers", title: "أسعار زبائني", scope, plans,
    scopes: scopesOf(catalog, countBy(units.filter(u => u.price > 0), u => u.card, u => u.category)),
    counts: once(limits => {
      const tiers = limits.concat(0).map(() => new Set<string>());
      for (const u of inside) if (u.price > 0) tiers[tierOf(limits, u.price)].add(u.card);
      return tiers.map(t => t.size);
    }),
    bounds: once(limits => {
      const tops: (number | undefined)[] = limits.concat(0).map(() => undefined);
      for (const u of inside) if (open(u)) { const i = tierOf(limits, u.price); tops[i] = Math.max(tops[i] ?? 0, rateCap(u)); }
      return tops.map(max => ({ min: 0, max: max ?? maxRate }));
    }),
    pins: plan=>pinnedUnits.map(u=>{
      const [old,,version,base]=d.prefs[u.id];
      const offer=savedBeforeOffer(d,u);
      const before=hundredths((offer?base??u.price:u.price)+old)/100,after=hundredths(u.price+amount(u,plan))/100;
      return {id:u.id,name:u.product?.name??u.id,card:u.product,before,after,check:[version,before,after],
        blocked:!u.available?"غير متاح حالياً":offer?"سعر محفوظ قبل عرض الشركة":undefined};
    }),
    outcome: (plan,releases) => {
      const changed = new Set<string>(), kept = { pinned: new Set<string>(), offers: new Set<string>(), same: new Set<string>(), unavailable: new Set<string>() };
      let count = 0, before = 0, after = 0, high = 0, capped = 0;
      for (const u of inside) {
        const [old = null, pinned = false] = d.prefs[u.id] ?? [];
        if (!u.available) { kept.unavailable.add(u.card); continue; }
        if (!includeCustom && custom(u) && !pinned) continue;
        if (pinned && !releases?.[u.id]) { kept.pinned.add(u.card); continue; }
        if (savedBeforeOffer(d, u)) { kept.offers.add(u.card); continue; }
        const asked = gainAt(u.price, plan.values[tierOf(plan.limits, u.price)]), gain = Math.min(asked, capOf(u));
        if (gain === old && !pinned) { kept.same.add(u.card); continue; }
        changed.add(u.card); count++; after += hundredths(gain); before += hundredths(old ?? 0);
        if (asked > gain) capped++;
        if (u.high(gain)) high++;
      }
      return { count, products: changed.size, before: before / 100, after: after / 100, high, capped, kept: rest(kept, changed) };
    },
    last: applied && { limits: applied.limits, values: applied.values, base: applied.base == null ? null : String(applied.base),
      template: applied.template?.name ?? null, templateId: applied.template?.id ?? null, at: applied.at },
  };
}

// A product counts once: as changing when any of its options changes, else under its first reason.
function rest(kept: Record<"pinned" | "offers" | "same" | "unavailable", Set<string>>, changed: Set<string>) {
  const seen = new Set(changed), out = { pinned: 0, offers: 0, same: 0, unavailable: 0 };
  for (const key of ["pinned", "offers", "same", "unavailable"] as const) for (const id of kept[key]) if (!seen.has(id)) { seen.add(id); out[key]++; }
  return out;
}

function countBy<T>(list: T[], id: (x: T) => string, category: (x: T) => string) {
  const all = new Set<string>(), each = new Map<string, Set<string>>();
  for (const x of list) {
    all.add(id(x));
    const key = category(x);
    if (!each.has(key)) each.set(key, new Set());
    each.get(key)!.add(id(x));
  }
  return (scope: string) => scope ? each.get(scope)?.size ?? 0 : all.size;
}
function scopesOf(catalog: Pick<Catalog, "categories">, count: (id: string) => number) {
  return [{ id: "", name: "كل المنتجات" }, ...catalog.categories.map(({ id, name }) => ({ id, name }))]
    .map(s => ({ ...s, products: count(s.id) })).filter(s => !s.id || s.products > 0);
}

/** What the server must still find when she taps apply. */
export const expected = ({ count, products, before, after, high }: Outcome) => ({ count, products, before, after, high });

// ---- Her team --------------------------------------------------------------------------------------------

export const TEAM_LIMITS = [1000, 2000, 3000, 4000, 5000];
export type TeamTemplate = { id: string; category: string | null; name: string; rule: PricingBook["templates"][number]["rule"]; version: number; last_used_at: string | null };
export type TeamBook = PricingBook & {
  library: TeamTemplate[];
  applied: Record<string, { rule: PricingBook["templates"][number]["rule"]; base: string | null; count: number; template: { id: string; version: number; name: string } | null; at: string }>;
};
const presets = ["high", "balanced", "smart"] as const satisfies readonly Preset[];

export function checkTeamDesk(book: TeamBook): TeamBook {
  if (!presets.every(key => book.presets?.[key]?.length === 6)) throw new Error("خطط الشرائح غير مكتملة لدى الإدارة. أسعار الفريق لم تتغيّر.");
  if (!Array.isArray(book.library) || !book.applied) throw new Error("تعذّر تحميل قوالب الفريق. أعيدي المحاولة.");
  return book;
}

export function teamDesk(book: TeamBook, scope: string): Desk {
  const inside = book.products.filter(row => !scope || row.category_id === scope);
  const applied = book.applied[scope], rule = applied?.rule;
  const held=inside.filter(r=>isProtected(book,r));
  const images=new Map(book.catalog.products.map(p=>[p.id,p]));
  return {
    audience: "team", title: book.team, scope,
    scopes: scopesOf(book.catalog, countBy(book.products, row => row.id, row => row.category_id)),
    plans: presets.map(key => ({ key, name: presetLabels[key], limits: TEAM_LIMITS, values: book.presets![key] })),
    counts: once(limits => inside.reduce((n, row) => { n[tierOf(limits, row.base)]++; return n; }, limits.concat(0).map(() => 0))),
    bounds: limits => limits.concat(0).map(() => ({ min: book.min, max: book.max })),
    pins: plan=>held.map(row=>{
      const after=priceAt(row.base,plan.values[tierOf(plan.limits,row.base)]);
      return {id:row.id,name:row.name,card:images.get(row.id),before:row.before,after,check:[row.before,after],
        blocked:book.locked_categories.includes(row.category_id)?"مثبّت ضمن التصنيف · فكّي تثبيت التصنيف أولاً":undefined};
    }),
    outcome: (plan,releases) => {
      const kept = { pinned: 0, offers: 0, same: 0, unavailable: 0 };
      let count = 0, before = 0, after = 0;
      for (const row of inside) {
        if (isProtected(book, row)&&(!releases?.[row.id]||book.locked_categories.includes(row.category_id))) { kept.pinned++; continue; }
        const next = priceAt(row.base, plan.values[tierOf(plan.limits, row.base)]);
        if (next === row.before && !row.locked) { kept.same++; continue; }
        count++; after += next; before += row.before ?? 0;
      }
      return { count, products: count, before, after, high: 0, capped: 0, kept };
    },
    last: rule?.kind === "bands" ? { limits: TEAM_LIMITS, values: rule.rates, base: applied.base ?? (rule.preset === "custom" ? null : rule.preset),
      template: applied.template?.name ?? null, templateId: applied.template?.id ?? null, at: applied.at } : undefined,
  };
}

/** The six rates as the team's rule: a plan of the administration under its name only while it is untouched. */
export function teamRule(desk: Desk, values: number[]) {
  const preset = desk.plans.find(plan => String(plan.values) === String(values))?.key as Preset | undefined;
  return { kind: "bands" as const, preset: preset ?? ("custom" as const), rates: values };
}

// ---- «قوالبي» ----------------------------------------------------------------------------------------------

export type Card = Tiers & {
  id: string; name: string; version: number; category: string | null | undefined; lastUsed: string | null;
  /** Its prices are the ones in force: it was the last applied in its scope as it stands, and applying it changes nothing. */
  current: boolean; auto: boolean;
  /** An older team package this screen cannot open (one flat rate, or an old curve). */
  legacy?: string;
};
export const rateSummary = (values: number[]) => values.join(" · ") + "%";

export function sellerCards(d: SellerDesk, desk: Desk): Card[] {
  return d.templates.map(t => ({ ...t, category: undefined, lastUsed: t.last_used_at ?? null,
    current: d.applied[desk.scope]?.template?.id === t.id && sameTiers(d.applied[desk.scope], t) && !desk.outcome(t).count,
    auto: !!d.auto?.active && d.auto.template?.id === t.id }));
}

export function teamCards(book: TeamBook): Card[] {
  return book.library.map(t => {
    const tiers = { limits: TEAM_LIMITS, values: t.rule.kind === "bands" ? t.rule.rates : t.rule.kind === "percent" ? TEAM_LIMITS.concat(0).map(() => (t.rule as { rate: number }).rate) : [] };
    const scope = t.category ?? "", applied = book.applied[scope];
    const plain = t.rule.kind === "bands" && !t.rule.coreOnly && !t.rule.lowerOnly;
    return { ...tiers, id: t.id, name: t.name, version: t.version, category: t.category, lastUsed: t.last_used_at, auto: false,
      current: plain && applied?.template?.id === t.id && applied.rule.kind === "bands" && String(applied.rule.rates) === String(tiers.values)
        && !teamDesk(book, scope).outcome(tiers).count,
      ...(plain ? {} : { legacy: t.rule.kind === "percent" ? `نسبة موحّدة ${t.rule.rate}%` : t.rule.kind === "bands" ? "شرائح بشروط سابقة" : "خطة سابقة" }) };
  });
}

/** «نسخة من …» that fits the library's name length and is not taken. */
export function copyName(name: string, taken: string[], limit: number) {
  const used = new Set(taken.map(n => n.trim().toLowerCase()));
  for (let n = 1; ; n++) {
    const tail = n === 1 ? "" : ` ${n}`, next = Array.from("نسخة من " + name).slice(0, limit - tail.length).join("").trim() + tail;
    if (!used.has(next.toLowerCase())) return next;
  }
}

/** The rates of a template this scope no longer allows, for «صحّحي الشريحة» before it is applied. */
export const outside = (desk: Desk, plan: Tiers) => desk.bounds(plan.limits).flatMap(({ min, max }, i) => plan.values[i] < min || plan.values[i] > max ? [i] : []);
