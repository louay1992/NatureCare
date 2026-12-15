// «طلب جديد» as pure rules the screen and its tests share: her profit per piece as she types it, and the lines sent.
import { rawAmountText } from "../screens/wallet/amountInput.ts";
import { blockingLines, consentFor, consentMatches, lineView, readLine, waitingLines, type CheckLine, type CheckResult, type WaitConsent } from "../storefront/availability.ts";

/** A line of her sale; `wait` is her consent to wait for supply of a line on request (the marketer's rule). */
export type SaleLine = { product_id: string; qty: number; profit: number; wait?: WaitConsent };

/**
 * Her profit per piece as typed (Arabic, Persian or Latin digits, two decimals at most, as the ceiling itself can carry),
 * from 0 up to the product's ceiling.
 */
export function profitFromText(text: string, cap: number): number {
  const value = Number(rawAmountText(text)) || 0;
  return Math.min(Math.max(0, Number(cap) || 0), Math.max(0, value));
}

/** The lines she chose, exactly as the quote and the submission receive them. */
export function saleItems(lines: Record<string, SaleLine>): SaleLine[] {
  return Object.values(lines).filter((l) => l.qty > 0).map((l) => ({ product_id: l.product_id, qty: l.qty, profit: l.profit }));
}

/**
 * What the empty product list says: "none" when there is nothing to sell at all (not a search miss), "miss" when her
 * search matched none of the products, null when products are shown.
 */
export function saleEmpty(total: number, query: string): "none" | "miss" | null {
  if (total === 0) return "none";
  return query.trim() ? "miss" : null;
}

/**
 * The team her sale is priced on, as the server says it: the catalogue's team, then the quote's. The team selected in the
 * session never names it. "moved" when the quote came back on another team than the catalogue she chose from, so the
 * review must be renewed on the new team before she confirms.
 */
export function saleTeam(catalog: { team_id: string; team: string }, quote?: { team_id?: string; team?: string }): { name: string; moved: boolean } {
  if (!quote?.team_id) return { name: catalog.team, moved: false };
  return { name: quote.team ?? catalog.team, moved: !!catalog.team_id && quote.team_id !== catalog.team_id };
}

/**
 * What a refused quote or submission asks of her. "ceiling" (NC355-43): a profit is above its product's ceiling, which a
 * lower administration price lowers; she corrects it on the products step. "product" (NC355-50): a product is no longer
 * sold, or its quantity is above the per-order limit; she fixes the line on the products step. "place" (NC355-50): the
 * area or its province is no longer served; she picks another on the customer step. "review" (NC355-42): the quote
 * changed (its prices, delivery or the team it was priced on), so the old review is cleared and she quotes again. Each of
 * these reads the catalogue again and keeps her draft. "availability" (NC355-59): the availability gate refused a line at
 * submit; the review is cleared and she quotes again, which reads each line's availability afresh. "retry" otherwise (a lost reply, the network): the review stays,
 * and sending again with the same request id returns the order if the first send was recorded.
 * The texts are the server's (quote_order_v2 and supervisor_submit_sale).
 */
export function saleRejection(error: string): "ceiling" | "product" | "place" | "review" | "availability" | "retry" {
  const text = error.trim();
  if (text.startsWith("بعض المنتجات تحتاج مراجعة")) return "availability";
  // The final check of #359 on her priced lines, and the stock its triggers hold: a fresh quote says what changed; a gift,
  // an offer's free units or a box with its sachets that cannot all be sent, or a product the administration stopped,
  // is changed on the products step, never sent again as it was.
  if (text.startsWith("تعذر التحقق من المنتجات النهائية") || text.startsWith("المتاح لا يكفي بعد التزامات")) return "availability";
  if (text.startsWith("تعذّر توفير الهدية") || text.startsWith("العلب والظروف المطلوبة تتشارك") || text.startsWith("أوقفت الإدارة طلب هذا المنتج")) return "product";
  if (text.includes("يتجاوز السقف")) return "ceiling";
  if (text.startsWith("منتج غير متاح") || text.startsWith("الحد الأعلى للمنتج")) return "product";
  if (text.startsWith("المنطقة غير متاحة") || text.startsWith("المحافظة غير متاحة")) return "place";
  return /^تغيّر/.test(text) ? "review" : "retry";
}

/** The chosen lines whose profit per piece is above their product's ceiling, as the catalogue now says (NC355-43). */
export function overCeiling(lines: Record<string, SaleLine>, products: { id: string; max_profit: number }[]): string[] {
  const cap = new Map(products.map((p) => [p.id, Number(p.max_profit)]));
  return Object.values(lines).filter((l) => l.qty > 0 && cap.has(l.product_id) && l.profit > (cap.get(l.product_id) ?? 0)).map((l) => l.product_id);
}

/**
 * Whether the catalogue on screen may be sold from (NC355-44). `spent` names the catalogue that was on screen when the
 * server refused a quote as changed or above a ceiling ("" if none was); it stays unusable, even when a reload fails and
 * leaves it on screen, until a new read of the catalogue answers (`page` names the one on screen).
 */
export function saleCatalogReady(spent: string | undefined, page: string | undefined): boolean {
  return spent === undefined || (page !== undefined && page !== spent);
}

/**
 * What a quote that answered means for the screen (NC355-45). On the catalogue's team it opens the review. On another
 * team (her primary team moved) the catalogue on screen is spent until a new read answers, like a refused quote
 * (NC355-44), and she is told which team the prices now come from without claiming they were already updated.
 */
export function saleQuoted(catalog: { team_id: string; team: string }, quote: { team_id?: string; team?: string },
  page: string | undefined): { kind: "review" } | { kind: "moved"; spent: string; error: string } {
  if (!saleTeam(catalog, quote).moved) return { kind: "review" };
  return { kind: "moved", spent: page ?? "",
    error: `تغيّر فريقكِ الأساسي إلى ${quote.team ?? "فريق آخر"}. نقرأ أسعاره وسقوفه؛ راجعي الطلب حين تظهر.` };
}

/** The team the header names: none while the catalogue on screen is spent (NC355-45), else as `saleTeam` says. */
export function saleHeading(catalog: { team_id: string; team: string }, quote: { team_id?: string; team?: string } | undefined,
  fresh: boolean): string {
  return fresh ? saleTeam(catalog, quote).name : "";
}

/**
 * What the catalogue on screen holds against her lines (NC355-48/49): products it no longer sells (unpublished while she
 * was away or offline) and profits above a ceiling it lowered. Either keeps the quote from being asked until she removes
 * the line or corrects the profit on the products step, so no quote is sent that the server must refuse.
 */
export type SaleHolds = { missing: string[]; over: string[]; qty: string[] };
export function saleHolds(lines: Record<string, SaleLine>, products: { id: string; max_profit: number; max_order_qty?: number | null }[]): SaleHolds {
  const sold = new Map(products.map((p) => [p.id, p]));
  const chosen = Object.values(lines).filter((l) => l.qty > 0);
  const missing = chosen.filter((l) => !sold.has(l.product_id)).map((l) => l.product_id);
  // NC355-51: a quantity above the product's per-order limit, which the refreshed catalogue may have lowered.
  const qty = chosen.filter((l) => { const limit = sold.get(l.product_id)?.max_order_qty; return limit != null && l.qty > Number(limit); })
    .map((l) => l.product_id);
  return { missing, over: overCeiling(lines, products), qty };
}

/** Whether any line is held (NC355-48/49/51). */
export function saleHeld(holds: SaleHolds): boolean {
  return holds.missing.length > 0 || holds.over.length > 0 || holds.qty.length > 0;
}

/**
 * Her place as the catalogue on screen offers it (NC355-52): "ok" when the province and its area are both still served,
 * "gone" when either was switched off (or the area belongs to another province), "none" before she picks.
 */
export function salePlace(places: { provinces: { id: string }[]; areas: { id: string; province_id: string }[] }, province?: string,
  area?: string): "ok" | "gone" | "none" {
  if (!province || !area) return "none";
  const served = places.provinces.some((p) => p.id === province) && places.areas.some((a) => a.id === area && a.province_id === province);
  return served ? "ok" : "gone";
}

/** Her lines without one (an unavailable product she removes); the others stay as they are. */
export function withoutLine(lines: Record<string, SaleLine>, id: string): Record<string, SaleLine> {
  const rest = { ...lines };
  delete rest[id];
  return rest;
}

/**
 * Whether «مراجعة السعر» may ask for a quote: a usable catalogue with nothing held, a place it still serves, and her
 * customer.
 */
export function saleReviewReady(state: { fresh: boolean; holds: SaleHolds; province?: string; area?: string;
  places: { provinces: { id: string }[]; areas: { id: string; province_id: string }[] };
  customer: { name: string; phone: string; address: string } }): boolean {
  const { fresh, holds, province, area, places, customer } = state;
  return fresh && !saleHeld(holds) && salePlace(places, province, area) === "ok"
    && customer.name.trim().length >= 2 && customer.phone.trim().length >= 9 && customer.address.trim().length >= 3;
}

// ── Availability (device run 49065829736; server 20261214021700, 20261214023100) ─────────────────────────────────────
type SaleAvailabilityQuote = { availability?: unknown[]; availability_gate?: boolean; lead_days?: number; transit_hours?: number };
export type SaleAvailability = {
  /** The lines she pays for, as her quote says them: the only lines a consent to wait can cover. */
  check: CheckResult | null;
  /** Lines on request that wait for her consent. */
  consent: string[];
  /** Lines that cannot be sent to this destination: she removes them. */
  removal: string[];
  /** Lines that will wait for supply with her consent. */
  waiting: CheckLine[];
  /**
   * Lines the offer adds (a gift, or the free units of an offer) that cannot be sent now (NC355-108). No consent covers
   * them: the server refuses them at submit (check_priced_lines, availability_benefit), so she changes her products.
   */
  benefit: string[];
  /** The extra lines as quoted (for their cards). */
  extra: CheckLine[];
  /**
   * Sachets that need the boxes the same lines take (NC355-112): the box they share stock with and the sachets left to
   * open after it. The submit refuses them (check_priced_lines); she lowers the boxes or the sachets.
   */
  shared: { product_id: string; with: string; free: number }[];
  /** Nothing stops the slide. */
  ready: boolean;
};

/**
 * The quote's lines, split into the lines she pays for and the lines the offer adds (`extra`, 20261214023100), with the
 * sachets that share stock with a box on the same lines (`shared_with`, NC355-112).
 */
function quotedLines(quote: SaleAvailabilityQuote): { paid: CheckLine[]; extra: CheckLine[]; shared: SaleAvailability["shared"] } {
  const paid: CheckLine[] = [], extra: CheckLine[] = [], shared: SaleAvailability["shared"] = [];
  for (const raw of quote.availability ?? []) {
    const line = readLine(raw);
    if (!line) continue;
    const r = raw as { extra?: unknown; shared_with?: unknown; shared_free?: unknown };
    (r.extra === true ? extra : paid).push(line);
    if (typeof r.shared_with === "string" && r.shared_with) {
      const free = Number(r.shared_free);
      shared.push({ product_id: line.product_id, with: r.shared_with, free: Number.isFinite(free) && free > 0 ? free : 0 });
    }
  }
  return { paid, extra, shared };
}

/**
 * What her quote says of each line at the destination. A refusal by the gate at submit clears the review and quotes again
 * (NC355-59), so the lines are always the server's latest. A gate turned off, or a quote that says nothing of
 * availability, holds nothing (the server checks again when she sends). The quote reads the priced lines (NC355-108): a
 * line the offer adds to (a gift, or her product with its free units) is not hers to wait for; it holds the slide until it
 * can be sent now.
 */
export function saleAvailability(quote: SaleAvailabilityQuote, lines: Record<string, SaleLine>, province: string, area: string): SaleAvailability {
  const none: SaleAvailability = { check: null, consent: [], removal: [], waiting: [], benefit: [], extra: [], shared: [], ready: true };
  if (quote.availability_gate === false || !Array.isArray(quote.availability)) return none;
  const { paid, extra, shared } = quotedLines(quote);
  const check: CheckResult = { province_id: province, area_id: area, lead_days: quote.lead_days, transit_hours: quote.transit_hours, items: paid };
  const added = new Set(extra.map((l) => l.product_id));
  const chosen = saleItems(lines).filter((l) => !added.has(l.product_id)).map((l) => ({ ...l, wait: lines[l.product_id]?.wait }));
  const blocking = blockingLines(chosen, check, province, area);
  const benefit = extra.filter((l) => l.state !== "immediate").map((l) => l.product_id);
  return { check, consent: blocking.consent, removal: blocking.removal, waiting: waitingLines(chosen, check, province, area), benefit, extra, shared,
    ready: !blocking.consent.length && !blocking.removal.length && !blocking.area && !benefit.length && !shared.length };
}

/**
 * Her consent to wait for this line at this destination and quantity, for the shortfall and wait her quote shows (#359:
 * a consent covers the line's missing units and its hours, and a longer wait or a larger shortfall asks again).
 */
export function withConsent(lines: Record<string, SaleLine>, id: string, province: string, area: string, check: CheckResult | null): Record<string, SaleLine> {
  const line = lines[id];
  const quoted = check?.items.find((l) => l.product_id === id);
  return line ? { ...lines, [id]: { ...line, wait: consentFor(province, area, line.qty, quoted) } } : lines;
}

/** Whether her consent on this line is the one her current review asks for: the line waits, and the consent covers it. */
function consentStands(line: SaleLine, check: CheckResult | null, province: string, area: string): boolean {
  const quoted = check?.items.find((l) => l.product_id === line.product_id);
  return !!line.wait && quoted?.state === "on_request" && consentMatches(line.wait, province, area, line.qty, quoted);
}

/**
 * Her lines once a new review answers (NC355-109): a consent the review no longer asks for (the line is ready now, the
 * offer adds to it, or its wait or shortfall changed) is cleared, so a later shortage asks her again instead of reusing a
 * decision she can no longer see.
 */
export function settledConsents(lines: Record<string, SaleLine>, quote: SaleAvailabilityQuote, province: string, area: string): Record<string, SaleLine> {
  const { check } = saleAvailability(quote, lines, province, area);
  let changed = false;
  const next: Record<string, SaleLine> = {};
  for (const [id, line] of Object.entries(lines)) {
    if (line.wait && !consentStands(line, check, province, area)) { next[id] = { ...line, wait: undefined }; changed = true; }
    else next[id] = line;
  }
  return changed ? next : lines;
}

/**
 * The lines as the submit sends them: only a consent her current review shows and asks for (NC355-109); any other is
 * dropped, so the server asks again rather than act on a decision she cannot see.
 */
export function saleSendItems(lines: Record<string, SaleLine>, province: string, area: string, check: CheckResult | null): SaleLine[] {
  return saleItems(lines).map((l) => {
    const line = lines[l.product_id];
    return line && consentStands(line, check, province, area) ? { ...l, wait: line.wait } : l;
  });
}

/** One decision card on the review: which product, the server's words for it, and what she can do (NC355-66). */
export type SaleDecisionCard = { product_id: string; name: string; title: string; body?: string; partial?: string;
  decision: "consent" | "waiting" | "removal" | "benefit" | "shared" };

/**
 * The review's decision cards, in the quote's order: every chosen line that is not available now, each named, since two
 * lines can carry the same words (two direct-supply lines both «يتوفر خلال 48 ساعة»). A gift or the free units of an offer
 * that cannot be sent now come first (NC355-108), named even when she did not choose the product herself.
 */
export function saleDecisionCards(quote: SaleAvailabilityQuote, lines: Record<string, SaleLine>, province: string, area: string,
  names: Record<string, string>, provinceName?: string): SaleDecisionCard[] {
  const availability = saleAvailability(quote, lines, province, area);
  if (!availability.check) return [];
  const benefit = availability.extra.flatMap((line): SaleDecisionCard[] => availability.benefit.includes(line.product_id)
    ? [{ product_id: line.product_id, name: names[line.product_id] ?? line.name ?? "هدية العرض", decision: "benefit",
      title: "تعذّر توفير الهدية أو كامل كمية العرض",
      body: "الهدايا وقطع العروض المجانية لا تُرسل بانتظار التوريد. عدّلي المنتجات، أو راجعي السعر حين تتوفر." }]
    : []);
  // Sachets that need the boxes the same lines take (NC355-112): one card naming both, instead of the line's own card
  // (waiting for supply would not free the boxes). A gift that cannot be sent at all keeps its gift card.
  const covered = new Set(benefit.map((c) => c.product_id));
  const shared = availability.shared.flatMap((pack): SaleDecisionCard[] => {
    if (covered.has(pack.product_id)) return [];
    covered.add(pack.product_id);
    const name = names[pack.product_id] ?? "الظروف";
    const box = names[pack.with] ?? "العلب";
    return [{ product_id: pack.product_id, name, decision: "shared", title: "العلب والظروف المطلوبة تتشارك المخزون",
      body: `«${name}» تُفتح من «${box}»، ولا يبقى بعد العلب التي اخترتِها إلا ${pack.free}. خفّضي عدد العلب أو الظروف، ثم راجعي السعر.` }];
  });
  return [...benefit, ...shared, ...availability.check.items.flatMap((line): SaleDecisionCard[] => {
    if (!(lines[line.product_id]?.qty > 0) || covered.has(line.product_id)) return [];
    const name = names[line.product_id] ?? line.name ?? "منتج";
    const view = lineView(line, { province: provinceName, product: name, lead_days: availability.check?.lead_days, transit_hours: availability.check?.transit_hours });
    if (!view || view.tone === "done") return [];
    const decision: SaleDecisionCard["decision"] = availability.removal.includes(line.product_id) ? "removal"
      : availability.waiting.some((w) => w.product_id === line.product_id) ? "waiting" : "consent";
    return [{ product_id: line.product_id, name, title: view.title, decision,
      ...(view.body ? { body: view.body } : {}), ...(view.partial ? { partial: view.partial } : {}) }];
  })];
}
