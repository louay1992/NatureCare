// Device run 49065829736 on pull request #355: her own sale reached the slide with a product whose only piece another
// order held; the availability gate refused it at submit, and nothing on her screen had said so or let her act. Her quote
// now carries each line's availability (20261214001700): a line on request waits for her consent, a line that cannot be
// sent here is removed, and the gate's refusal lays its lines over the review instead of retrying the same send.
import assert from "node:assert/strict";
import test from "node:test";
import { saleAvailability, saleDecisionCards, saleRejection, saleSendItems, withConsent, type SaleLine } from "../src/live/supervisor/sale.ts";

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
  assert.deepEqual(JSON.parse(JSON.stringify(saleSendItems(agreed, P, A))), [
    { product_id: "rose", qty: 1, profit: 3 },
    { product_id: "oil", qty: 2, profit: 0, wait: { province_id: P, area_id: A, qty: 2 } },
  ]);
  // A consent given for another area or quantity is not sent: the server would ask again.
  assert.deepEqual(saleSendItems({ ...agreed, oil: { ...agreed.oil, qty: 3 } }, P, A)[1], { product_id: "oil", qty: 3, profit: 0 });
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
  // #359: the final check on her priced lines and the stock its triggers hold (20261214010000, 20261214012000). None of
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
