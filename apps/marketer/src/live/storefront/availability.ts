// Product availability at the customer's destination (server 20261213100000, docs/product-availability-api.md): the
// cart's status panel under each line, her consent to wait for supply, the server's refusal, the category filter and
// the «نبّهيني» answers. The server decides; this file only words it, with the owner's copy verbatim.
// Pure (no React, no network): tests/availability.test.ts.
import { readAvailabilityLabel, type AvailabilityArea, type AvailabilityLabel } from "../../../../../packages/naturecare-ui/src/availability.ts";

export type LineState = "immediate" | "on_request" | "unavailable" | "blocked" | "needs_area" | "no_coverage" | "hidden";
export type CheckLine = {
  product_id: string; name?: string; qty: number; state: LineState;
  route?: "direct_main" | "direct_peer" | "shipping"; short?: number; local_free?: number; in_transit?: boolean;
  eta_basis?: "lead" | "transit" | "direct"; lead_days?: number; transit_hours?: number; direct_hours?: number; eta?: string;
  decision?: "out" | "unavailable"; soon?: boolean; areas?: { id: string; name: string; state: LineState }[];
  /** On a refusal only: why the server stopped the line. */
  reason?: "needs_consent" | "consent_changed";
};
export type CheckResult = {
  checked_at?: string; province_id: string; province_name?: string | null; area_id?: string | null; area_name?: string | null;
  lead_days?: number; transit_hours?: number; items: CheckLine[];
};
export type AvailabilityCatalogue = { checked_at?: string; products: Record<string, AvailabilityLabel>; multi_provinces: string[] };
export type ProvinceScope = { scope: "all" } | { scope: "areas"; areas: AvailabilityArea[] };
export type ProvinceAvailability = { province_id: string; province_name: string; products: Record<string, ProvinceScope> };
export type WatchResult = { state: LineState; watch_id?: string | null; inquiry_id?: string | null; line?: CheckLine };
export type AvailabilityWatch = {
  id: string; product_id: string; product_name: string; province_id: string; province_name: string; area_id?: string | null;
  area_name?: string | null; qty: number; created_at: string; notified_at?: string | null;
  inquiry?: { id: string; status: string; answer_kind?: "not_before" | "within" | "available" | null; answer_text?: string | null; answered_at?: string | null } | null;
};
/** Her consent to wait, stored on the cart line and sent with it as `item.wait`. */
export type WaitConsent = { province_id: string; area_id: string | null; qty: number; short?: number; hours?: number };

const states: readonly LineState[] = ["immediate", "on_request", "unavailable", "blocked", "needs_area", "no_coverage", "hidden"];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export function readLine(value: unknown): CheckLine | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  const state = r.state as LineState;
  if (typeof r.product_id !== "string" || !states.includes(state)) return null;
  const route = r.route === "direct_main" || r.route === "direct_peer" || r.route === "shipping" ? r.route : undefined;
  const basis = r.eta_basis === "lead" || r.eta_basis === "transit" || r.eta_basis === "direct" ? r.eta_basis : undefined;
  const areas = Array.isArray(r.areas) ? r.areas.flatMap((a) => {
    const x = a as Record<string, unknown>;
    return x && typeof x.id === "string" && typeof x.name === "string" && states.includes(x.state as LineState) ? [{ id: x.id, name: x.name, state: x.state as LineState }] : [];
  }) : undefined;
  return {
    product_id: r.product_id, qty: num(r.qty) ?? 0, state,
    ...(str(r.name) ? { name: str(r.name) } : {}), ...(route ? { route } : {}), ...(basis ? { eta_basis: basis } : {}),
    ...(num(r.short) != null ? { short: num(r.short) } : {}), ...(num(r.local_free) != null ? { local_free: num(r.local_free) } : {}),
    ...(r.in_transit === true ? { in_transit: true } : {}), ...(num(r.lead_days) != null ? { lead_days: num(r.lead_days) } : {}),
    ...(num(r.transit_hours) != null ? { transit_hours: num(r.transit_hours) } : {}), ...(num(r.direct_hours) != null ? { direct_hours: num(r.direct_hours) } : {}),
    ...(str(r.eta) ? { eta: str(r.eta) } : {}), ...(r.decision === "out" || r.decision === "unavailable" ? { decision: r.decision } : {}),
    ...(r.soon === true ? { soon: true } : {}), ...(areas?.length ? { areas } : {}),
    ...(r.reason === "needs_consent" || r.reason === "consent_changed" ? { reason: r.reason } : {}),
  };
}

export function readCheck(value: unknown): CheckResult | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.province_id !== "string" || !Array.isArray(r.items)) return null;
  return {
    province_id: r.province_id, province_name: str(r.province_name) ?? null, area_id: str(r.area_id) ?? null, area_name: str(r.area_name) ?? null,
    ...(str(r.checked_at) ? { checked_at: str(r.checked_at) } : {}), ...(num(r.lead_days) != null ? { lead_days: num(r.lead_days) } : {}),
    ...(num(r.transit_hours) != null ? { transit_hours: num(r.transit_hours) } : {}),
    items: r.items.map(readLine).filter((x): x is CheckLine => !!x),
  };
}

export function readCatalogue(value: unknown): AvailabilityCatalogue | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (!r.products || typeof r.products !== "object" || Array.isArray(r.products)) return null;
  const products: Record<string, AvailabilityLabel> = {};
  for (const [id, raw] of Object.entries(r.products as Record<string, unknown>)) {
    const label = readAvailabilityLabel(raw);
    if (label) products[id] = label;
  }
  const multi = Array.isArray(r.multi_provinces) ? r.multi_provinces.filter((x): x is string => typeof x === "string") : [];
  return { products, multi_provinces: multi, ...(str(r.checked_at) ? { checked_at: str(r.checked_at) } : {}) };
}

export function readProvinceAvailability(value: unknown): ProvinceAvailability | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Record<string, unknown>;
  if (typeof r.province_id !== "string" || !r.products || typeof r.products !== "object") return null;
  const products: Record<string, ProvinceScope> = {};
  for (const [id, raw] of Object.entries(r.products as Record<string, unknown>)) {
    const s = raw as Record<string, unknown> | null;
    if (s?.scope === "all") products[id] = { scope: "all" };
    else if (s?.scope === "areas" && Array.isArray(s.areas)) {
      const areas = s.areas.filter((a): a is AvailabilityArea => !!a && typeof (a as AvailabilityArea).id === "string" && typeof (a as AvailabilityArea).name === "string");
      products[id] = areas.length ? { scope: "areas", areas } : { scope: "all" };
    }
  }
  return { province_id: r.province_id, province_name: str(r.province_name) ?? "", products };
}

export function readWatches(value: unknown): AvailabilityWatch[] {
  if (!Array.isArray(value)) return [];
  return value.filter((w): w is AvailabilityWatch => !!w && typeof w === "object" && typeof (w as AvailabilityWatch).id === "string"
    && typeof (w as AvailabilityWatch).product_id === "string" && typeof (w as AvailabilityWatch).province_id === "string");
}

// ── Words ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** «يوم واحد»، «يومين»، «3 أيام»، «14 يومًا». */
export function daysWords(n: number) {
  return n === 1 ? "يوم واحد" : n === 2 ? "يومين" : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يومًا`;
}
/** «ساعة واحدة»، «ساعتين»، «5 ساعات»، «48 ساعة». */
export function hoursWords(n: number) {
  return n === 1 ? "ساعة واحدة" : n === 2 ? "ساعتين" : n >= 3 && n <= 10 ? `${n} ساعات` : `${n} ساعة`;
}
const where = (name?: string | null) => (name ? (name.startsWith("محافظة") ? name : `محافظة ${name}`) : "المحافظة المختارة");
const bare = (name?: string | null) => (name ? name.replace(/^محافظة\s+/, "") : "المحافظة المختارة");

export type LineAction = "confirm_wait" | "alternatives" | "remove" | "notify" | "pick_area" | "retry";
export type LineTone = "done" | "attention" | "problem" | "info";
export type LineView = {
  tone: LineTone; glyph: "ok" | "wait" | "transit" | "out" | "blocked" | "area" | "error";
  title: string; body?: string; partial?: string; actions: LineAction[];
  /** The line can be sent as it is (immediate, or on request with her consent). */
  ready: boolean;
  /** The line waits for supply: it needs her consent. */
  waits: boolean;
};

/** The status panel under a cart line: the owner's words and the actions for each state. */
export function lineView(line: CheckLine, ctx: { province?: string | null; product?: string; lead_days?: number; transit_hours?: number }): LineView | null {
  const product = ctx.product || line.name || "المنتج";
  const partial = line.local_free && line.local_free > 0 && line.state === "on_request" ? `${line.local_free} متاحة الآن، والباقي بانتظار التوريد` : undefined;
  switch (line.state) {
    case "immediate":
      return { tone: "done", glyph: "ok", title: `متاح للطلب في ${bare(ctx.province)}`, actions: [], ready: true, waits: false };
    case "on_request": {
      if (line.route === "direct_main" || line.route === "direct_peer") {
        return { tone: "attention", glyph: "wait", title: `غير متوفر حاليًا عند كابتن المنطقة، يتوفر خلال ${hoursWords(line.direct_hours ?? 48)}`,
          partial, actions: ["confirm_wait", "alternatives"], ready: false, waits: true };
      }
      const transit = line.in_transit || line.eta_basis === "transit";
      const hours = line.transit_hours ?? ctx.transit_hours;
      const days = line.lead_days ?? ctx.lead_days;
      return { tone: transit ? "info" : "attention", glyph: transit ? "transit" : "wait",
        title: `${product} غير متوفر حاليًا في ${bare(ctx.province)}، لكنه متوفر في المستودع الرئيسي. فيكِ تأكدي الطلب وتنتظري التوريد`,
        body: transit ? (hours ? `الكمية في الطريق، تتوفر خلال ${hoursWords(hours)}` : "الكمية في الطريق") : days ? `يتوفر خلال ${daysWords(days)}` : undefined,
        partial, actions: ["confirm_wait", "alternatives"], ready: false, waits: true };
    }
    case "unavailable":
      return { tone: "problem", glyph: "out", title: `${product} غير متوفر حاليًا في ${bare(ctx.province)}، ولا يُتوقع توفّره قريبًا`,
        actions: ["alternatives", "remove", "notify"], ready: false, waits: false };
    case "blocked":
      return { tone: "problem", glyph: "blocked", title: line.decision === "out" ? "نفد المخزون" : "غير متاح للطلب حاليًا",
        body: line.soon ? "سيتوفر قريبًا" : "لا يمكن طلبه الآن.", actions: ["notify", "alternatives", "remove"], ready: false, waits: false };
    case "needs_area":
      return { tone: "info", glyph: "area", title: "اختاري المنطقة لإكمال التحقق",
        body: line.areas?.length ? `يختلف التوفّر بين مناطق ${where(ctx.province)}.` : undefined, actions: ["pick_area"], ready: false, waits: false };
    case "hidden":
      return { tone: "problem", glyph: "blocked", title: "لم يعد هذا المنتج معروضًا للبيع", actions: ["remove"], ready: false, waits: false };
    case "no_coverage":
    default:
      return null;
  }
}

/** The fetch failed: the line says so with «إعادة المحاولة» (the server checks again when she sends). */
export const failedView: LineView = { tone: "problem", glyph: "error", title: "تعذّر التحقق من التوفّر", actions: ["retry"], ready: false, waits: false };

export const actionTitles: Record<LineAction, string> = {
  confirm_wait: "تأكيد الطلب بانتظار التوريد",
  alternatives: "عرض البدائل",
  remove: "إزالة من السلة",
  notify: "نبّهيني عند التوفّر",
  pick_area: "اختيار المنطقة",
  retry: "إعادة المحاولة",
};

// ── Consent ───────────────────────────────────────────────────────────────────────────────────────────────────────
const waitHours = (line: CheckLine) => line.direct_hours ?? line.transit_hours ?? (line.lead_days == null ? undefined : 24 * line.lead_days);
export function consentMatches(wait: WaitConsent | null | undefined, province: string, area: string | null | undefined, qty: number, line?: CheckLine) {
  if (!wait || wait.province_id !== province || (wait.area_id ?? null) !== (area || null) || wait.qty !== qty) return false;
  if (!line) return true;
  const hours = waitHours(line);
  return line.qty === qty && (line.short == null || (wait.short ?? 0) >= line.short)
    && (hours == null || (wait.hours ?? 0) >= hours);
}
export function consentFor(province: string, area: string | null | undefined, qty: number, line?: CheckLine): WaitConsent {
  return { province_id: province, area_id: area || null, qty, ...(line ? { short: line.short, hours: waitHours(line) } : {}) };
}

type Waitable = { product_id: string; qty: number; wait?: WaitConsent };
/** The items as they are sent: a consent that no longer matches the order's destination and quantity is dropped, so
 *  the server asks again instead of refusing a stale one. */
export function itemsWithConsent<T extends Waitable>(items: T[], province: string, area: string): T[] {
  return items.map((item) => {
    if (!item.wait) return item;
    if (consentMatches(item.wait, province, area, item.qty)) return item;
    const { wait: _drop, ...rest } = item;
    return rest as T;
  });
}
/** The quote takes no consent: the same items without it. */
export const withoutConsent = <T extends Waitable>(items: T[]): T[] => items.map((item) => {
  if (!item.wait) return item;
  const { wait: _drop, ...rest } = item;
  return rest as T;
});

/** What still stops the order before the price review: lines that wait without her consent, and lines that cannot be
 *  ordered here at all. Failed or missing checks stop nothing (the server checks again). */
export function blockingLines(items: Waitable[], check: CheckResult | null, province: string, area: string | null | undefined) {
  if (!check) return { consent: [] as string[], removal: [] as string[], area: false };
  const byId = new Map(check.items.map((l) => [l.product_id, l]));
  const consent: string[] = [], removal: string[] = [];
  let needsArea = false;
  for (const item of items) {
    const line = byId.get(item.product_id);
    if (!line || line.qty !== item.qty) { removal.push(item.product_id); continue; }
    if (line.state === "on_request" && !consentMatches(item.wait, province, area, item.qty, line)) consent.push(item.product_id);
    if (line.state === "unavailable" || line.state === "blocked" || line.state === "hidden") removal.push(item.product_id);
    if (line.state === "needs_area") needsArea = true;
  }
  return { consent, removal, area: needsArea };
}

/** The lines that will wait for supply, for the review's summary. */
export function waitingLines(items: Waitable[], check: CheckResult | null, province: string, area: string | null | undefined) {
  if (!check) return [];
  const byId = new Map(check.items.map((l) => [l.product_id, l]));
  return items.flatMap((item) => {
    const line = byId.get(item.product_id);
    return line?.state === "on_request" && consentMatches(item.wait, province, area, item.qty, line) ? [line] : [];
  });
}

// ── The server's refusal ──────────────────────────────────────────────────────────────────────────────────────────
/** A sale the availability gate refused: `hint = 'availability'`, the lines in `details` (JSON). Null otherwise. */
export function readRefusal(error: unknown): CheckLine[] | null {
  const e = error as { hint?: unknown; details?: unknown } | null;
  if (!e || e.hint !== "availability") return null;
  let raw: unknown = e.details;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { return []; } }
  return Array.isArray(raw) ? raw.map(readLine).filter((x): x is CheckLine => !!x) : [];
}

/** The check result with the refusal's lines laid over it (they are newer until the next check). */
export function mergeRefusal(check: CheckResult | null, refusal: CheckLine[] | null, province: string): CheckResult | null {
  if (!refusal?.length) return check;
  const base: CheckResult = check ?? { province_id: province, items: [] };
  const over = new Map(refusal.map((l) => [l.product_id, l]));
  const items = base.items.map((l) => over.get(l.product_id) ?? l);
  for (const l of refusal) if (!base.items.some((x) => x.product_id === l.product_id)) items.push(l);
  return { ...base, items };
}

// ── Alternatives ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Before replacing: what changes for the customer and for her. */
export function replacementDiff(current: { price: number; profit: number; qty: number }, next: { price: number; profit: number; qty: number }) {
  return {
    unit: next.price - current.price,
    total: next.price * next.qty - current.price * current.qty,
    profit: next.profit * next.qty - current.profit * current.qty,
    qty: next.qty - current.qty,
  };
}
/** An alternative can be ordered at this destination: available now, or on request (it would wait too). */
export const orderable = (line: CheckLine | undefined) => !!line && (line.state === "immediate" || line.state === "on_request");

// ── Catalogue ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** The products the catalogue hides (the console's «يُخفى»). */
export function hiddenProducts(catalogue: AvailabilityCatalogue | null) {
  const hidden = new Set<string>();
  if (!catalogue) return hidden;
  for (const [id, label] of Object.entries(catalogue.products)) if (label.visibility === "hide") hidden.add(id);
  return hidden;
}

/** A family's label: its own, else its best option's (available beats on request beats out). */
export function familyLabel(labels: Record<string, AvailabilityLabel>, id: string, options: string[] = []): AvailabilityLabel | undefined {
  const own = labels[id];
  if (own || !options.length) return own;
  const rank = (l: AvailabilityLabel) => (l.state === "available" ? 0 : l.state === "provinces" ? 1 : l.on_request ? 2 : l.state === "soon" ? 3 : 4);
  return options.map((o) => labels[o]).filter((l): l is AvailabilityLabel => !!l).sort((a, b) => rank(a) - rank(b))[0];
}

/** The category filter: only products immediately available in the governorate (a family when one option is). */
export function inProvince(filter: ProvinceAvailability, id: string, options: string[] = []) {
  return filter.products[id] ?? options.map((o) => filter.products[o]).find(Boolean);
}

export function emptyFilterText(province: string, category?: string) {
  return category ? `لا منتجات متاحة فورًا في ${bare(province)} ضمن ${category}` : `لا منتجات متاحة فورًا في ${bare(province)}`;
}

/** What she reads once «نبّهيني» is saved. */
export function watchWords(result: WatchResult, province: string) {
  if (result.state === "immediate") return { title: `متاح الآن في ${bare(province)}`, body: "يمكنك طلبه الآن مباشرة، فلم نحفظ تنبيهًا.", inquiry: false };
  return { title: "سنخبرك فور توفّره", body: `نرسل لك إشعارًا حين يصبح متاحًا للطلب في ${bare(province)}.`, inquiry: !!result.inquiry_id };
}

/** The administration's answer to an availability inquiry, in her list. */
export function inquiryWords(inquiry: AvailabilityWatch["inquiry"]) {
  if (!inquiry) return null;
  if (inquiry.status === "open" || !inquiry.answer_kind) return { tone: "info" as const, text: "أرسلنا استعلام توفّر للإدارة، وننتظر ردّها." };
  const text = inquiry.answer_text?.trim();
  if (inquiry.answer_kind === "available") return { tone: "done" as const, text: text || "متوفر، أرسلي طلبك" };
  if (inquiry.answer_kind === "within") return { tone: "info" as const, text: text || "سيتوفر قريبًا" };
  return { tone: "attention" as const, text: text || "للأسف لن يتاح قريبًا" };
}

/** A successful RPC must cover this exact destination and every requested quantity. */
export function completeCheck(check: CheckResult, province: string, area: string | null, items: Waitable[]) {
  const lines = new Map(check.items.map((line) => [line.product_id, line.qty]));
  return check.province_id === province && (check.area_id || null) === (area || null)
    && lines.size === items.length && check.items.length === items.length
    && items.every((i) => lines.get(i.product_id) === i.qty);
}

/** If the network drops after review, only a fully checked, immediately available customer order
 *  can enter the existing durable send. The server still checks price, consent and stock on submission. */
export function reviewedAvailability(check: CheckResult | null, province: string, area: string, items: Waitable[]) {
  return check && items.length > 0 && completeCheck(check, province, area, items)
    && check.items.every((line) => line.state === "immediate") ? check : null;
}

/** Preserve the profit and offer choice on a line already in the cart. Never silently lose units. */
export function replacementCart<T extends Waitable>(cart: T[], old: T, next: T, limit: number): T[] | null {
  const existing = cart.find((i) => i.product_id === next.product_id);
  const qty = old.qty + (existing?.qty ?? 0);
  if (!cart.includes(old) || old.product_id === next.product_id || qty > limit || qty < 1) return null;
  const merged = { ...(existing ?? next), qty, wait: undefined };
  if (!existing) return cart.map((i) => i === old ? merged : i);
  return cart.filter((i) => i !== old).map((i) => i === existing ? merged : i);
}
