// Device run 49065829736 on pull request #355: her own sale reached the slide with a product whose only piece another
// order held; the availability gate refused it at submit, and nothing on her screen had said so or let her act. Her quote
// now carries each line's availability (20261214021700): a line on request waits for her consent, a line that cannot be
// sent here is removed, and the gate's refusal lays its lines over the review instead of retrying the same send.
import assert from "node:assert/strict";
import test from "node:test";
import { saleAvailability, saleDecisionCards, saleRejection, saleSendItems, settledConsents, withConsent, type SaleLine } from "../src/live/supervisor/sale.ts";

const P = "province-1", A = "area-1";
const lines: Record<string, SaleLine> = {
  rose: { product_id: "rose", qty: 1, profit: 3 },
  oil: { product_id: "oil", qty: 2, profit: 0 },
};
const quote = (oil: string, gate = true) => ({
  availability_gate: gate, lead_days: 3,
  availability: [{ product_id: "rose", qty: 1, state: "immediate" }, { product_id: "oil", qty: 2, state: oil, route: "shipping", eta_basis: "lead" }],
});

test("a line on request holds the slide until she agrees to wait, and her consent is sent with that line only", () => {
  const before = saleAvailability(quote("on_request"), lines, P, A);
  assert.deepEqual([before.consent, before.removal, before.ready], [["oil"], [], false]);
  const agreed = withConsent(lines, "oil", P, A, before.check);
  const after = saleAvailability(quote("on_request"), agreed, P, A);
  assert.deepEqual([after.consent, after.ready, after.waiting.map((l) => l.product_id)], [[], true, ["oil"]]);
  // As sent (JSON): a wait her quote did not name is not part of the consent.
  assert.deepEqual(JSON.parse(JSON.stringify(saleSendItems(agreed, P, A, after.check))), [
    { product_id: "rose", qty: 1, profit: 3 },
    { product_id: "oil", qty: 2, profit: 0, wait: { province_id: P, area_id: A, qty: 2 } },
  ]);
  // A consent given for another area or quantity is not sent: the server would ask again.
  assert.deepEqual(saleSendItems({ ...agreed, oil: { ...agreed.oil, qty: 3 } }, P, A, after.check)[1], { product_id: "oil", qty: 3, profit: 0 });
  assert.equal(saleAvailability(quote("on_request"), { ...agreed, oil: { ...agreed.oil, qty: 3 } }, P, A).ready, false);
});

test("a line that cannot be sent here holds the slide until she removes it; a gate turned off holds nothing", () => {
  const out = saleAvailability(quote("unavailable"), lines, P, A);
  assert.deepEqual([out.removal, out.ready], [["oil"], false]);
  assert.equal(saleAvailability(quote("blocked"), lines, P, A).ready, false);
  assert.equal(saleAvailability(quote("unavailable", false), lines, P, A).ready, true, "the server does not check either");
  assert.equal(saleAvailability({}, lines, P, A).ready, true, "an older quote with no availability holds nothing");
});

test("NC355-59: the gate's refusal at submit is its own kind, and it never leaves the same sale ready to send", () => {
  assert.equal(saleRejection("بعض المنتجات تحتاج مراجعة قبل الإرسال"), "availability");
  // #359: the final check on her priced lines and the stock its triggers hold (20261214010000, 20261214023100). None of
  // them is a retry of the same sale.
  assert.equal(saleRejection("تعذر التحقق من المنتجات النهائية. أعيدي التسعير."), "availability");
  assert.equal(saleRejection("المتاح لا يكفي بعد التزامات الطلبات السابقة. راجع المخزون قبل التأكيد."), "availability");
  assert.equal(saleRejection("تعذّر توفير الهدية أو كامل كمية العرض. راجعي العرض أو اختاري هدية أخرى قبل التأكيد. لم تُستهلك القسيمة."), "product");
  assert.equal(saleRejection("العلب والظروف المطلوبة تتشارك المخزون. راجعي الكمية المتاحة."), "product");
  assert.equal(saleRejection("أوقفت الإدارة طلب هذا المنتج أو هديته. راجع السلة."), "product");
  // The review is cleared and quoted again: the fresh quote says what changed (here the only piece is now held).
  const after = saleAvailability(quote("unavailable"), lines, P, A);
  assert.deepEqual([after.removal, after.ready], [["oil"], false]);
});

test("NC355-66: each decision card names its product, so two direct-supply lines can be told apart", () => {
  const direct = { availability_gate: true, availability: [
    { product_id: "rose", qty: 1, state: "on_request", route: "direct_main", direct_hours: 48 },
    { product_id: "oil", qty: 2, state: "on_request", route: "direct_peer", direct_hours: 48 },
  ] };
  const names = { rose: "ماء ورد", oil: "زيت أرغان" };
  const cards = saleDecisionCards(direct, lines, P, A, names, "دمشق");
  assert.deepEqual(cards.map((c) => [c.product_id, c.name, c.decision]), [["rose", "ماء ورد", "consent"], ["oil", "زيت أرغان", "consent"]]);
  assert.equal(cards[0].title, cards[1].title, "the server's words are the same for both lines; only the name tells them apart");
  // She waits for one and removes the other: the waiting card says so by name, the other is gone with its line.
  const agreed = withConsent(lines, "rose", P, A, saleAvailability(direct, lines, P, A).check);
  const { oil: _gone, ...rest } = agreed;
  assert.deepEqual(saleDecisionCards(direct, rest, P, A, names, "دمشق").map((c) => [c.name, c.decision]), [["ماء ورد", "waiting"]]);
  // #359: her consent covers the wait she was shown; a longer one asks her again, and a consent given without the quote
  // never covers a line that names its wait.
  assert.equal(agreed.rose.wait?.hours, 48);
  const longer = { ...direct, availability: [{ ...direct.availability[0], direct_hours: 72 }] };
  assert.deepEqual(saleDecisionCards(longer, rest, P, A, names, "دمشق").map((c) => [c.name, c.decision]), [["ماء ورد", "consent"]]);
  const blind = withConsent(lines, "rose", P, A, null);
  assert.deepEqual(saleDecisionCards(direct, { rose: blind.rose }, P, A, names, "دمشق").map((c) => c.decision), ["consent"]);
});

test("NC355-109: a review that shows the line ready again clears her consent, so a shortage after it asks her again (stock 1, 3, 1)", () => {
  // Stock 1 of 2: the oil waits, and she agrees to wait.
  const short = quote("on_request");
  const agreed = withConsent(lines, "oil", P, A, saleAvailability(short, lines, P, A).check);
  assert.deepEqual(settledConsents(agreed, short, P, A).oil.wait, agreed.oil.wait, "a consent the renewed review still asks for stays");
  // Stock 3: she goes back and reviews again. The oil is ready now, with no card, and her old consent is cleared.
  const ready = quote("immediate");
  const settled = settledConsents(agreed, ready, P, A);
  assert.equal(settled.oil.wait, undefined);
  assert.deepEqual(saleDecisionCards(ready, settled, P, A, {}), []);
  const sent = JSON.parse(JSON.stringify(saleSendItems(settled, P, A, saleAvailability(ready, settled, P, A).check)));
  assert.deepEqual(sent, [{ product_id: "rose", qty: 1, profit: 3 }, { product_id: "oil", qty: 2, profit: 0 }], "nothing she cannot see is sent");
  assert.equal(saleSendItems(agreed, P, A, saleAvailability(ready, agreed, P, A).check)[1].wait, undefined,
    "a consent left on the line is never sent with a review that shows the line ready");
  // Stock 1 again before she slides: the server asks for her decision, the review is renewed, and the oil asks again.
  assert.equal(saleRejection("بعض المنتجات تحتاج مراجعة قبل الإرسال"), "availability");
  const again = settledConsents(settled, short, P, A);
  assert.deepEqual(saleDecisionCards(short, again, P, A, { oil: "زيت" }).map((c) => [c.product_id, c.decision]), [["oil", "consent"]]);
  assert.equal(saleAvailability(short, again, P, A).ready, false);
  assert.equal(settledConsents(agreed, { availability_gate: false }, P, A).oil.wait, undefined, "a gate turned off takes no consent");
});

test("NC355-108: a gift or an offer's free units her review cannot send hold the slide, with no wait offered", () => {
  const gift = (state: string) => ({ availability_gate: true, availability: [
    { product_id: "musk", qty: 1, state, extra: true },
    { product_id: "oil", qty: 2, state: "immediate", extra: false },
    { product_id: "rose", qty: 1, state: "immediate", extra: false },
  ] });
  const out = saleAvailability(gift("unavailable"), lines, P, A);
  assert.deepEqual([out.benefit, out.consent, out.removal, out.ready], [["musk"], [], [], false]);
  assert.deepEqual(saleDecisionCards(gift("unavailable"), lines, P, A, { musk: "مسك" }).map((c) => [c.product_id, c.name, c.decision]),
    [["musk", "مسك", "benefit"]], "the gift she did not choose is named on its own card");
  for (const state of ["on_request", "no_coverage", "blocked"]) {
    assert.deepEqual(saleDecisionCards(gift(state), lines, P, A, {}).map((c) => c.decision), ["benefit"], `${state}: her consent never covers a gift`);
    assert.equal(saleAvailability(gift(state), lines, P, A).ready, false);
  }
  assert.deepEqual([saleAvailability(gift("immediate"), lines, P, A).ready, saleDecisionCards(gift("immediate"), lines, P, A, {})], [true, []]);
  // A 1+1 on a product she chose: its line carries her piece and the free one. Ready, it neither asks nor is removed.
  const bundle = (state: string) => ({ availability_gate: true, availability: [
    { product_id: "oil", qty: 2, state: "immediate", extra: false },
    { product_id: "rose", qty: 2, state, extra: true, short: 1 },
  ] });
  assert.deepEqual([saleAvailability(bundle("immediate"), lines, P, A).removal, saleAvailability(bundle("immediate"), lines, P, A).ready], [[], true]);
  assert.deepEqual(saleDecisionCards(bundle("on_request"), lines, P, A, {}).map((c) => [c.product_id, c.decision]), [["rose", "benefit"]]);
  const waited = { ...lines, rose: { ...lines.rose, wait: { province_id: P, area_id: A, qty: 1 } } };
  assert.equal(saleSendItems(waited, P, A, saleAvailability(bundle("on_request"), waited, P, A).check)[0].wait, undefined,
    "no consent is sent for a line with free units");
  assert.equal(settledConsents(waited, bundle("on_request"), P, A).rose.wait, undefined);
});

test("NC355-112: sachets that need the boxes the same sale takes hold the slide, on one card naming their box", () => {
  const pack = (shared: boolean, extra = false) => ({ availability_gate: true, availability: [
    { product_id: "box", qty: 3, state: "immediate", extra: false },
    { product_id: "sachet", qty: 1, state: "immediate", extra, ...(shared ? { shared_with: "box", shared_free: 0 } : {}) },
  ] });
  const mine: Record<string, SaleLine> = { box: { product_id: "box", qty: 3, profit: 0 }, sachet: { product_id: "sachet", qty: 1, profit: 0 } };
  const names = { box: "علبة كمامات", sachet: "ظرف كمامات" };
  const out = saleAvailability(pack(true), mine, P, A);
  assert.deepEqual([out.shared.map((s) => [s.product_id, s.with, s.free]), out.ready], [[["sachet", "box", 0]], false]);
  const cards = saleDecisionCards(pack(true), mine, P, A, names);
  assert.deepEqual(cards.map((c) => [c.product_id, c.name, c.decision]), [["sachet", "ظرف كمامات", "shared"]]);
  assert.match(cards[0].body ?? "", /علبة كمامات/, "the card names the box the sachets wait on");
  // The offer's automatic gift sachet (ChatGPT's case): the sachet itself is in stock, so the same card, not a gift card.
  const boxes = { box: mine.box };
  assert.deepEqual(saleDecisionCards(pack(true, true), boxes, P, A, names).map((c) => [c.product_id, c.decision]), [["sachet", "shared"]]);
  assert.equal(saleAvailability(pack(true, true), boxes, P, A).ready, false);
  // One box fewer leaves one to open: nothing is flagged and the slide is free.
  assert.deepEqual([saleAvailability(pack(false), mine, P, A).ready, saleDecisionCards(pack(false), mine, P, A, names)], [true, []]);
  // A gift sachet that cannot be sent at all keeps its gift card, once.
  const gone = { ...pack(true, true), availability: [pack(true).availability[0], { ...pack(true, true).availability[1], state: "unavailable" }] };
  assert.deepEqual(saleDecisionCards(gone, boxes, P, A, names).map((c) => [c.product_id, c.decision]), [["sachet", "benefit"]]);
  // A sachet line that also waits for supply shows the shared card only: waiting would not free the boxes.
  const both = { ...pack(true), availability: [pack(true).availability[0], { ...pack(true).availability[1], state: "on_request", route: "shipping" }] };
  assert.deepEqual(saleDecisionCards(both, mine, P, A, names).map((c) => [c.product_id, c.decision]), [["sachet", "shared"]]);
});
