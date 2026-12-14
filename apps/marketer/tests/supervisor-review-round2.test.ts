// Findings of the second review round on pull request #355: the deputy rate preview follows only its latest request and
// blocks the slide until it answers (NC355-12), and «حسابي» reads her voucher log again after a voucher is sent from a
// member's file, only once she is back on it (NC355-24, NC355-19).
import assert from "node:assert/strict";
import test from "node:test";
import { rateRequested, rateSettled, rateShown, type RatePreviews } from "../src/live/supervisor/ratePreview.ts";
import { accountReads, type Read } from "../src/live/supervisor/accountReads.ts";
import { loadAppended, loadFailed, loadResolved, loadView, shouldRead, startedAfter, wantedOf } from "../src/live/supervisor/loadState.ts";
import { PAGE, supervisorClient } from "../src/live/supervisor/client.ts";
import { overCeiling, profitFromText, saleCatalogReady, saleEmpty, saleHeading, saleHolds, saleItems, saleQuoted, saleRejection, saleReviewReady, salePlace, saleTeam, withoutLine, type SaleLine } from "../src/live/supervisor/sale.ts";

type Preview = { per_1000: number };

test("NC355-12: a cached rate asked again waits for its new answer, and a failed answer blocks the slide", () => {
  let all: RatePreviews<Preview> = {};
  all = rateRequested(all, 20, 1);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false });
  all = rateSettled(all, 20, 1, { value: { per_1000: 200 } });
  assert.equal(rateShown(all, 20).ready, true);

  // She picks 30, then 20 again: the cached 20 is dropped until the new request answers.
  all = rateRequested(all, 30, 2);
  all = rateSettled(all, 30, 2, { value: { per_1000: 300 } });
  all = rateRequested(all, 20, 3);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false }, "no stale 20 while it is asked again");
  assert.equal(rateShown(all, 30).value?.per_1000, 300, "30 keeps its own answer");

  // The new request fails: the error shows for 20 and the slide stays disabled.
  all = rateSettled(all, 20, 3, { error: "تعذّر حساب المعاينة" });
  assert.deepEqual(rateShown(all, 20), { pending: false, ready: false, error: "تعذّر حساب المعاينة" });

  // A late answer of an older request for 20 does not bring back a value the latest request did not give.
  all = rateSettled(all, 20, 1, { value: { per_1000: 200 } });
  assert.equal(rateShown(all, 20).ready, false);
  assert.equal(rateShown(all, 20).error, "تعذّر حساب المعاينة");

  // A retry clears the error and waits again; its answer is the one shown.
  all = rateRequested(all, 20, 4);
  assert.deepEqual(rateShown(all, 20), { pending: true, ready: false });
  all = rateSettled(all, 20, 4, { value: { per_1000: 200 } });
  assert.deepEqual(rateShown(all, 20), { pending: false, ready: true, value: { per_1000: 200 } });
  assert.deepEqual(rateShown(all, 10), { pending: false, ready: false }, "a rate never asked is not ready");
});

/** Counts the reads one mounted useLoad makes over a sequence of renders (same rule as useLoad: wanted + shouldRead). */
function readsOver(renders: Read[]): number {
  let started: string | undefined;
  let reads = 0;
  for (const r of renders) {
    const wanted = wantedOf(r.key, 0, r.refresh);
    if (shouldRead(started, wanted, r.enabled)) { started = wanted; reads++; }
  }
  return reads;
}

test("NC355-24: the voucher log reads again once after a voucher is sent, and not on an unchanged Back", () => {
  const team = "team-a";
  const at = (refreshKey: number, active: boolean) => accountReads({ team, period: 30, refreshKey, active, section: "rewards" }).vouchers;
  // «المكافآت» opened (empty log), a member's file over it, a voucher sent there (refreshKey 0 → 1), Back to «المكافآت».
  const sent = [at(0, true), at(0, false), at(1, false), at(1, true)];
  assert.equal(readsOver(sent), 2, "the first read, then one more on the way back");
  // Opening a file and going Back with nothing changed reads nothing more.
  assert.equal(readsOver([at(0, true), at(0, false), at(0, true)]), 1);
  // The new read keeps the same scope, so the old log stays on screen while it reads (no blank list).
  assert.equal(at(0, true).key, at(1, true).key);
});

test("NC355-19: a hidden section reads nothing when she switches team on another tab", () => {
  const reads = (team: string, active: boolean) => ({
    earnings: accountReads({ team, period: 30, refreshKey: 0, active, section: "finance" }).earnings,
    vouchers: accountReads({ team, period: 30, refreshKey: 0, active, section: "rewards" }).vouchers,
  });
  const sequence = [reads("team-a", true), reads("team-a", false), reads("team-b", false)];
  for (const name of ["earnings", "vouchers"] as const) {
    assert.equal(readsOver(sequence.map((s) => s[name])), 1, `${name}: no read while hidden`);
  }
  // Each section reads the new team once on return.
  const back = [...sequence, reads("team-b", true)];
  assert.equal(readsOver(back.map((s) => s.vouchers)), 2);
  assert.equal(readsOver(back.map((s) => s.earnings)), 2);
});

test("NC355-15: «مبيعاتي» pages on (time, id), like the team list", async () => {
  const sent: Record<string, unknown>[] = [];
  const client = supervisorClient(async <T,>(_name: string, args?: Record<string, unknown>) => { sent.push(args ?? {}); return [] as T; });
  await client.mySales();
  await client.mySales({ at: "2026-12-12T09:00:00Z", id: "o9" });
  assert.deepEqual(sent, [
    { p_before: null, p_before_id: null, p_limit: PAGE },
    { p_before: "2026-12-12T09:00:00Z", p_before_id: "o9", p_limit: PAGE },
  ]);
});

test("NC355-24: a failed refresh shows its error over the last log, and the read is tried again when she comes back", () => {
  // The log was empty, a voucher was sent, the refresh failed: the empty log stays, with the error beside it.
  let s = loadResolved<{ count: number }>({ error: "" }, wantedOf("team-a", 0, 0), { count: 0 });
  s = loadFailed(s, wantedOf("team-a", 0, 1), "تعذّر الاتصال");
  const v = loadView(s, wantedOf("team-a", 0, 1));
  assert.deepEqual([v.data?.count, v.error], [0, "تعذّر الاتصال"], "the error is not hidden by the cached empty log");

  // On screen (read fails) → member file (hidden) → back on «المكافآت»: the failed read starts again, once.
  const at = (active: boolean) => accountReads({ team: "team-a", period: 30, refreshKey: 1, active, section: "rewards" }).vouchers;
  const renders: { read: Read; fails?: boolean }[] = [{ read: at(true), fails: true }, { read: at(false) }, { read: at(true) }, { read: at(true) }];
  let started: string | undefined;
  let reads = 0;
  for (const r of renders) {
    const wanted = wantedOf(r.read.key, 0, r.read.refresh);
    if (!shouldRead(started, wanted, r.read.enabled)) continue;
    started = wanted; reads++;
    started = startedAfter(started, wanted, !r.fails);
  }
  assert.equal(reads, 2, "the failed read, then one retry on re-entry; none more while it stays on screen");
  assert.equal(startedAfter(wantedOf("t", 0, 1), wantedOf("t", 0, 1), true), wantedOf("t", 0, 1), "a good answer stays read");
  assert.equal(startedAfter(wantedOf("t", 0, 2), wantedOf("t", 0, 1), false), wantedOf("t", 0, 2), "a newer read is kept");
});

test("NC355-16/17 sale: the sale screen reads her own catalogue, and an empty one is not called a search miss", async () => {
  const called: string[] = [];
  const client = supervisorClient(async <T,>(name: string) => { called.push(name); return { products: [], provinces: [], areas: [] } as T; });
  await client.saleCatalog();
  assert.deepEqual(called, ["supervisor_sale_catalog"], "not commerce_catalog, which needs a membership");
  assert.equal(saleEmpty(0, ""), "none", "no product to sell at all");
  assert.equal(saleEmpty(0, "زيت"), "none");
  assert.equal(saleEmpty(5, "زيت"), "miss", "her search matched nothing");
  assert.equal(saleEmpty(5, ""), null);
});

test("NC355-31: after a failed refresh, the next page extends the rows on screen instead of being dropped", () => {
  type Rows = { rows: string[] };
  const first = wantedOf("mine:", 0, 0);
  const refresh = wantedOf("mine:", 1, 0);
  let s = loadResolved<Rows>({ error: "" }, first, { rows: Array.from({ length: 30 }, (_, i) => `s${i + 1}`) });
  s = loadFailed(s, refresh, "تعذّر الاتصال");
  const v = loadView(s, refresh);
  assert.equal(v.data?.rows.length, 30);
  assert.equal(v.error, "تعذّر الاتصال", "the failed pull to refresh is shown with the old rows");
  assert.equal(v.loading, false);
  // Before: the page was appended for `wanted` (the failed refresh) and dropped, while paging marked the list finished.
  assert.equal(loadAppended(s, refresh, (d) => ({ rows: [...d.rows, "s31"] })).data?.rows.length, 30);
  // Now paging follows the read the rows on screen belong to.
  assert.equal(v.dataFor, first);
  assert.equal(loadAppended(s, v.page!, (d) => ({ rows: [...d.rows, "s31"] })).data?.rows.at(-1), "s31");
  // Another scope shows no rows and so names no read to page.
  assert.equal(loadView(s, wantedOf("team:a", 0, 0)).dataFor, undefined);
});

test("NC355-35: her sale names the team the server prices on, and a quote on another team asks for a new review", () => {
  const catalog = { team_id: "A", team: "Team A" };
  // Before the catalogue arrives nothing names a team she did not sell on.
  assert.deepEqual(saleTeam({ team_id: "", team: "" }), { name: "", moved: false });
  // The selected team in the session (B) plays no part: the catalogue's team is shown.
  assert.deepEqual(saleTeam(catalog), { name: "Team A", moved: false });
  assert.deepEqual(saleTeam(catalog, { team_id: "A", team: "Team A" }), { name: "Team A", moved: false });
  // The quote came back on another team: that team is named and the review must be renewed.
  assert.deepEqual(saleTeam(catalog, { team_id: "B", team: "Team B" }), { name: "Team B", moved: true });
});

test("NC355-36: each first page read is its own list, so leaving a scope and coming back pages it afresh", () => {
  type Rows = { rows: string[] };
  const a = wantedOf("team:a", 0, 0);
  const b = wantedOf("team:b", 0, 0);
  const thirty = (tag: string) => ({ rows: Array.from({ length: 30 }, (_, i) => `${tag}${i + 1}`) });
  let s = loadResolved<Rows>({ error: "" }, a, thirty("a"));
  const before = loadView(s, a).page;
  // A → B → A with the same turn and refresh: A is read again under the same `wanted`.
  s = loadResolved(s, b, { rows: ["b1", "b2"] });
  s = loadResolved(s, a, thirty("n"));
  const after = loadView(s, a).page;
  assert.ok(after, "the rows on screen name their read");
  // Before: the same name, so the finished paging of the first visit applied and no further page was asked for.
  assert.notEqual(after, before, "the new first page is another list than the one paged before");
  // A late page of the first visit is not added to the new rows.
  assert.equal(loadAppended(s, before!, (d) => ({ rows: [...d.rows, "a31"] })).data?.rows.length, 30);
  assert.equal(loadAppended(s, after!, (d) => ({ rows: [...d.rows, "n31"] })).data?.rows.at(-1), "n31");
  // A failed refresh keeps the list on screen and its name, so its paging goes on (NC355-31).
  const failed = loadFailed(s, wantedOf("team:a", 1, 0), "تعذّر الاتصال");
  assert.equal(loadView(failed, wantedOf("team:a", 1, 0)).page, after);
});

test("NC355-42: a submission refused for a changed quote asks for a fresh review; a lost reply is retried as it is", () => {
  // The server refuses a quote whose prices, delivery or team changed: the old review is not sent again.
  assert.equal(saleRejection("تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد"), "review");
  assert.equal(saleRejection("تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا"), "review");
  // Anything else (no network, a timeout) keeps the review: the same request id returns the order if it was recorded.
  assert.equal(saleRejection("تعذّر الاتصال بالخادم"), "retry");
  assert.equal(saleRejection("أكمل اسم الزبون ورقمه وعنوانه"), "retry");
});

test("NC355-43: a profit above a lowered ceiling sends her back to the product to correct it, not to retry the same review", () => {
  // The administration lowered the price (100 → 90): 19.99 is now above the 20% ceiling (18), refused before any revision.
  assert.equal(saleRejection("مبلغ الربح يتجاوز السقف المسموح للمنتج Synthetic product"), "ceiling");
  assert.equal(saleRejection("تغيّر السعر أو أجرة التوصيل أو فريقكِ الأساسي؛ راجعي الطلب من جديد"), "review");
  assert.equal(saleRejection("تعذّر الاتصال بالخادم"), "retry");
  // With the catalogue read again, the lines above their new ceiling are named; her quantities stay.
  const lines = { p1: { product_id: "p1", qty: 2, profit: 19.99 }, p2: { product_id: "p2", qty: 1, profit: 5 }, p3: { product_id: "p3", qty: 0, profit: 50 } };
  const products = [{ id: "p1", max_profit: 18 }, { id: "p2", max_profit: 30 }, { id: "p3", max_profit: 10 }];
  assert.deepEqual(overCeiling(lines, products), ["p1"], "only a chosen line above its ceiling; an unchosen one never blocks");
  assert.deepEqual(overCeiling({ ...lines, p1: { ...lines.p1, profit: 18 } }, products), [], "at the ceiling she may go on");
});

test("NC355-44: after a refused quote the catalogue on screen is spent until a new read of it answers", () => {
  type Cat = { products: string[] };
  const read = wantedOf("sale-catalog", 0, 0);
  let s = loadResolved<Cat>({ error: "" }, read, { products: ["cap 20"] });
  const spent = loadView(s, read).page;
  // Nothing refused yet: the catalogue on screen is the one to sell from.
  assert.equal(saleCatalogReady(undefined, spent), true);
  // The server refused 19.99 above the new ceiling; the reload fails (offline): the cached ceiling of 20 stays spent.
  const again = wantedOf("sale-catalog", 1, 0);
  s = loadFailed(s, again, "تعذّر الاتصال");
  assert.equal(saleCatalogReady(spent, loadView(s, again).page), false, "the cached catalogue is not usable again");
  // Back online, her retry reads it again: the new ceiling (18) is the one she corrects to.
  const retry = wantedOf("sale-catalog", 2, 0);
  s = loadResolved(s, retry, { products: ["cap 18"] });
  assert.equal(saleCatalogReady(spent, loadView(s, retry).page), true);
  // Refused before any catalogue was on screen: the first answer is fresh.
  assert.equal(saleCatalogReady("", undefined), false);
  assert.equal(saleCatalogReady("", loadView(s, retry).page), true);
});

test("NC355-45: a quote on a moved team spends the catalogue, names no team until a new read, and one review then opens", () => {
  type Cat = { team_id: string; team: string; products: string[] };
  const read = wantedOf("sale-catalog", 0, 0);
  let s = loadResolved<Cat>({ error: "" }, read, { team_id: "A", team: "فريق أ", products: ["p"] });
  const shown = loadView(s, read);
  // Her primary team moved from A to B before her first quote: the server priced it on B.
  const first = saleQuoted(shown.data!, { team_id: "B", team: "فريق ب" }, shown.page);
  assert.equal(first.kind, "moved");
  if (first.kind !== "moved") return;
  assert.equal(first.spent, shown.page, "the catalogue of A is spent");
  assert.match(first.error, /فريق ب/);
  assert.doesNotMatch(first.error, /حدّثنا/, "no claim that prices were updated before a read answers");
  // The catalogue read fails: A's page stays on screen but is not usable, and no team is named.
  const again = wantedOf("sale-catalog", 1, 0);
  s = loadFailed(s, again, "تعذّر الاتصال");
  const stale = loadView(s, again);
  assert.equal(saleCatalogReady(first.spent, stale.page), false, "review stays disabled until a read answers");
  assert.equal(saleHeading(stale.data!, undefined, saleCatalogReady(first.spent, stale.page)), "");
  // Her retry reads B's catalogue: it names B, and a single review opens on B without another quote.
  const retry = wantedOf("sale-catalog", 2, 0);
  s = loadResolved(s, retry, { team_id: "B", team: "فريق ب", products: ["p"] });
  const fresh = loadView(s, retry);
  assert.equal(saleCatalogReady(first.spent, fresh.page), true);
  assert.equal(saleHeading(fresh.data!, undefined, true), "فريق ب");
  assert.deepEqual(saleQuoted(fresh.data!, { team_id: "B", team: "فريق ب" }, fresh.page), { kind: "review" });
  // The review names the quote's team.
  assert.equal(saleHeading(fresh.data!, { team_id: "B", team: "فريق ب" }, true), "فريق ب");
});

test("NC355-48/49: a refreshed catalogue that drops a product or lowers a ceiling holds the quote until she fixes the lines", () => {
  const customer = { name: "Sara", phone: "0944555666", address: "Mazza 5" };
  const place = { province: "p", area: "a", places: { provinces: [{ id: "p" }], areas: [{ id: "a", province_id: "p" }] } };
  // Two units of A at 19.99 under a ceiling of 20, one of B; the catalogue read during the outage answers on retry.
  let lines: Record<string, SaleLine> = { A: { product_id: "A", qty: 2, profit: 19.99 }, B: { product_id: "B", qty: 1, profit: 5 } };
  const before = [{ id: "A", max_profit: 20 }, { id: "B", max_profit: 10 }];
  assert.deepEqual(saleHolds(lines, before), { missing: [], over: [], qty: [] });
  assert.equal(saleReviewReady({ fresh: true, holds: saleHolds(lines, before), ...place, customer }), true);
  // Retry: B was unpublished and A's ceiling is now 18. Review on the customer step is held, before any quote is sent.
  const after = [{ id: "A", max_profit: 18 }];
  const holds = saleHolds(lines, after);
  assert.deepEqual(holds, { missing: ["B"], over: ["A"], qty: [] });
  assert.equal(saleReviewReady({ fresh: true, holds, ...place, customer }), false, "no quote with an unavailable line or 19.99");
  // She removes B (A and the customer stay) and corrects A to ١٨: the next quote sends exactly that, with no refusal first.
  lines = withoutLine(lines, "B");
  assert.deepEqual(Object.keys(lines), ["A"]);
  lines = { ...lines, A: { ...lines.A, profit: profitFromText("١٨", 18) } };
  assert.deepEqual(saleHolds(lines, after), { missing: [], over: [], qty: [] });
  assert.equal(saleReviewReady({ fresh: true, holds: saleHolds(lines, after), ...place, customer }), true);
  assert.deepEqual(saleItems(lines), [{ product_id: "A", qty: 2, profit: 18 }]);
  // A spent catalogue or a missing place or customer still holds it.
  assert.equal(saleReviewReady({ fresh: false, holds: saleHolds(lines, after), ...place, customer }), false);
  assert.equal(saleReviewReady({ fresh: true, holds: saleHolds(lines, after), province: "p", places: place.places, customer }), false);
});

test("NC355-50: a definite product, quantity or place refusal reads the catalogue again and keeps the draft; a lost reply stays a retry", () => {
  // As the server words them (probed on PGlite: unpublished product, quantity above the limit, area switched off).
  assert.equal(saleRejection("منتج غير متاح أو تسعيره يحتاج مراجعة"), "product");
  assert.equal(saleRejection("الحد الأعلى للمنتج Rose في الطلب الواحد 1"), "product");
  assert.equal(saleRejection("المنطقة غير متاحة أو لا تتبع المحافظة"), "place");
  // A lost reply or a network error keeps the review and its request id.
  assert.equal(saleRejection("تعذّر الاتصال بالخادم"), "retry");
  assert.equal(saleRejection("Failed to fetch"), "retry");
});

test("NC355-51: a quantity above the refreshed per-order limit holds the quote until she lowers it", () => {
  let lines: Record<string, SaleLine> = { A: { product_id: "A", qty: 2, profit: 5 } };
  const products = [{ id: "A", max_profit: 20, max_order_qty: 1 }];
  assert.deepEqual(saleHolds(lines, products), { missing: [], over: [], qty: ["A"] });
  const customer = { name: "Sara", phone: "0944555666", address: "Mazza 5" };
  const places = { provinces: [{ id: "p" }], areas: [{ id: "a", province_id: "p" }] };
  assert.equal(saleReviewReady({ fresh: true, holds: saleHolds(lines, products), province: "p", area: "a", places, customer }), false);
  lines = { A: { ...lines.A, qty: 1 } };
  assert.deepEqual(saleHolds(lines, products).qty, []);
  assert.deepEqual(saleItems(lines), [{ product_id: "A", qty: 1, profit: 5 }]);
  // No limit is no hold.
  assert.deepEqual(saleHolds({ A: { product_id: "A", qty: 50, profit: 5 } }, [{ id: "A", max_profit: 20, max_order_qty: null }]).qty, []);
});

test("NC355-52: a province or area the refreshed catalogue no longer offers holds the quote until she picks one it does", () => {
  const customer = { name: "Sara", phone: "0944555666", address: "Mazza 5" };
  const holds = { missing: [], over: [], qty: [] };
  const before = { provinces: [{ id: "p" }], areas: [{ id: "a", province_id: "p" }, { id: "b", province_id: "p" }] };
  assert.equal(salePlace(before, "p", "a"), "ok");
  // Area a was switched off during the outage: the selection is stale, the customer stays.
  const after = { provinces: [{ id: "p" }], areas: [{ id: "b", province_id: "p" }] };
  assert.equal(salePlace(after, "p", "a"), "gone");
  assert.equal(saleReviewReady({ fresh: true, holds, province: "p", area: "a", places: after, customer }), false);
  assert.equal(saleReviewReady({ fresh: true, holds, province: "p", area: "b", places: after, customer }), true);
  // An area of another province, a province gone, and nothing chosen yet.
  assert.equal(salePlace({ provinces: [{ id: "p" }, { id: "q" }], areas: [{ id: "a", province_id: "q" }] }, "p", "a"), "gone");
  assert.equal(salePlace({ provinces: [], areas: [] }, "p", "a"), "gone");
  assert.equal(salePlace(after, undefined, undefined), "none");
});
