// Display state for the supervisor's pricing workspace. All category comparisons are by id.
// An absent category must never broaden a saved rule to all the team's products.
import { cents } from "../model.ts";
import { amountRange, isProtected, pinMode, presetLabels, pricingExamples, profitAt, savedBandRule, strategies, validBands,
  type PinMode, type PricingBook,
  type PricingPlan, type PricingPreference, type PricingPreview, type PricingRow, type PricingRule, type PricingTemplate } from "./pricing.ts";

export type PinChange = Extract<PricingPreference, { locked: boolean }>;

export function categoryName(book: PricingBook, id: string | null) {
  if (id === "" || id === null) return "كل المنتجات";
  return book.catalog.categories.find(c => c.id === id)?.name || book.products.find(row => row.category_id === id)?.category || "تصنيف غير متاح";
}

export function priceScope(book: PricingBook, category: string) {
  const rows = category ? book.products.filter(row => row.category_id === category) : book.products;
  const pinned = !!category && book.locked_categories.includes(category);
  const protectedCount = rows.filter(row => isProtected(book, row)).length;
  return { name: categoryName(book, category), pinned, count: rows.length, protectedCount, editable: rows.length - protectedCount };
}

export function ruleText(rule: PricingRule, hidden = false) {
  if (rule.kind === "percent") return `نسبة موحّدة · ${rule.rate}%`;
  return [
    rule.kind === "bands" ? `التحكم الذكي · ${presetLabels[rule.preset]}`
      : strategies.find(s => s.key === rule.strategy)?.title ?? "اقتراح غير متاح",
    rule.coreOnly && (hidden ? "الفئة السعرية الأكثر انتشاراً فقط" : "سعر الإدارة من 1,500 إلى 2,000 ل.س"),
    rule.lowerOnly && "خفض الأسعار فقط",
  ].filter(Boolean).join(" · ");
}

export function templateDraft(book: PricingBook, category: string | null, value: string) {
  const name = value.trim();
  const characters = Array.from(name);
  const valid = (category === null || !!category?.trim()) && characters.length > 0 && characters.length <= 60 &&
    !characters.some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
  const existing = valid ? book.templates.find(t => t.category === category && t.name.trim().toLowerCase() === name.toLowerCase()) : undefined;
  return { name, valid, existing };
}

// A saved package freezes the six percentages. A renamed or revised preset with
// new values is not equivalent to the saved package, even when both share a key.
export function templateRule(book: PricingBook, rule: PricingRule): PricingRule {
  return rule.kind === "bands" ? savedBandRule(rule, book) : rule;
}

export function templateChoice(book: PricingBook, template: PricingTemplate, category: string) {
  const saved = book.templates.find(t => t.id === template.id && t.category === template.category);
  // Only an explicit null means all products. A lost category must never widen a template's scope.
  if (!saved || (saved.category !== null && !saved.category?.trim()) || (category && category !== saved.category)) {
    return { reason: "هذا القالب غير متاح لهذا التصنيف." } as const;
  }
  const scope = priceScope(book, saved.category ?? "");
  if (!scope.count) return { reason: "لا منتجات في هذا النطاق حالياً." } as const;
  if (!scope.editable) return { reason: scope.pinned ? "فكّي تثبيت التصنيف أولاً." : "جميع المنتجات مثبّتة." } as const;
  const rule = templateRule(book, saved.rule);
  if (rule.kind === "percent" && !(rule.rate >= book.min && rule.rate <= book.max)) {
    return { reason: `تغيّرت حدود الإدارة. احفظي نسبة بين ${book.min}% و${book.max}% بالاسم نفسه لتحديث القالب.` } as const;
  }
  if (rule.kind === "bands" && !validBands(rule.rates, book)) {
    return { reason: `تغيّرت حدود الإدارة. عدّلي نسب الشرائح لتبقى بين ${book.min}% و${book.max}%.` } as const;
  }
  if (rule.kind !== "percent" && (rule.coreOnly || rule.lowerOnly)
      && !pricingExamples(book, saved.category ?? "", rule).unlocked) {
    return { reason: "لا منتجات قابلة للتعديل تطابق شروط القالب حالياً." } as const;
  }
  const plan: PricingPlan = { ...rule, category: saved.category };
  return { plan } as const;
}

export const pinLabels: Record<PinMode, string> = { rate: "نسبة ثابتة", amount: "مبلغ ثابت" };

// A valid percentage can produce a whole price with a profit outside the interval
// allowed for a fixed amount. Offer the rate in that case, never adjust the amount.
function acceptsAmount(book: PricingBook, row: PricingRow) {
  if (row.before == null || !Number.isInteger(row.before) || !(row.base > 0)) return false;
  const amount = cents(row.before - row.base);
  const range = amountRange(row.base, book);
  return amount >= range.min && amount <= range.max;
}

// A hypothetical 50% rise illustrates the pin choice on the actual product.
// An amount outside the future limits stays stored but does not permit a sale.
export function pinExample(book: PricingBook, row: PricingRow, mode: PinMode) {
  if (row.before == null || !(row.base > 0)) return null;
  const base = Math.round(Math.round(row.base * 100) * 1.5) / 100;
  if (base === row.base || base > 9999999999.99) return null;
  const current = cents(row.before - row.base);
  const profit = mode === "amount" ? current : profitAt(base, row.margin);
  const bounds = amountRange(base, book);
  const price = cents(base + profit);
  const available = profit >= 0 && Number.isInteger(price) && price <= 9999999999 &&
    (mode === "amount" ? profit >= bounds.min && profit <= bounds.max : row.margin >= book.min && row.margin <= book.max);
  return { base, current, profit, available, whole: Number.isInteger(price) };
}

export function pinDetails(book: PricingBook, pin: PinChange) {
  const category = pin.kind === "category";
  const product = category ? undefined : book.products.find(p => p.id === pin.id);
  const scope = category ? priceScope(book, pin.id) : undefined;
  const subject = category ? "التصنيف" : "المنتج";
  const action = (pin.locked ? "تثبيت " : "فكّ تثبيت ") + subject;
  const title = scope?.name || product?.name || "منتج غير متاح";
  const id = category ? pin.id : product?.category_id;
  const categoryMode = id && book.locked_categories.includes(id) ? book.category_modes?.[id] ?? "rate" : null;
  const mode = pin.locked ? pin.mode ?? "rate" : (product ? pinMode(book, product) : categoryMode) ?? "rate";
  const rows = category ? book.products.filter(row => row.category_id === pin.id) : product ? [product] : [];
  const blocked = rows.filter(row => row.before == null).length;
  const invalid = pin.locked && (!rows.length || blocked > 0 || (mode === "amount" && !rows.every(row => acceptsAmount(book, row))));
  const amount = product?.pinned_amount ?? (product?.before == null ? null : cents(product.before - product.base));
  const warning = pin.locked || !blocked ? "" : category
    ? "يعود كل منتج محجوب إلى هامش الفريق عند فكّ آخر تثبيت له. راجعي سعره قبل البيع."
    : categoryMode ? "السعر الحالي خارج حدود الإدارة. راجعي ربح المنتج بعد فكّ التثبيت."
      : "السعر الحالي خارج حدود الإدارة. سيعود المنتج إلى هامش الفريق وقد يتغيّر سعره.";
  const note = category
    ? pin.locked ? "يُحفظ ربح كل منتج على حدة. تبقى المنتجات المثبّتة منفردةً على إعدادها الخاص."
      : "يمكن تعديل ربح التصنيف مجدداً. تبقى المنتجات التي ثبّتِّها منفردةً محميّة."
    : categoryMode
      ? pin.locked ? "سيتقدّم تثبيت المنتج على تثبيت تصنيفه."
        : "سيعود المنتج إلى الربح المحفوظ يوم تثبيت تصنيفه. قد يتغيّر السعر أو يتوقّف البيع حتى تفكّي تثبيت التصنيف وتصحّحي الربح."
      : pin.locked ? "لن يتغيّر ربح المنتج مع تسعير الفريق أو التصنيف."
        : "يمكنكِ تعديل ربح المنتج مجدداً أو تسعيره مع الفريق والتصنيف.";
  return { title, subject, action, note, product, scope, invalid, mode, amount, blocked, categoryMode, warning };
}

export function savedEffects(preview: PricingPreview) {
  const protectedCount = preview.rows.filter(row => row.protected).length;
  const changed = preview.rows.filter(row => !row.protected && row.before !== row.after).length;
  return { changed, protectedCount };
}
