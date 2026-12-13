// Device run 49065829736 on pull request #355: her own sale reached the slide with a product whose only piece another
// order held; the availability gate refused it at submit, and nothing on her screen had said so or let her act. Her quote
// now carries each line's availability (20261214001700): a line on request waits for her consent, a line that cannot be
// sent here is removed, and the gate's refusal lays its lines over the review instead of retrying the same send.
import assert from "node:assert/strict";
import test from "node:test";
import { saleAvailability, saleRejection, saleSendItems, withConsent, type SaleLine } from "../src/live/supervisor/sale.ts";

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
  const agreed = withConsent(lines, "oil", P, A);
  const after = saleAvailability(quote("on_request"), agreed, P, A);
  assert.deepEqual([after.consent, after.ready, after.waiting.map((l) => l.product_id)], [[], true, ["oil"]]);
  assert.deepEqual(saleSendItems(agreed, P, A), [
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
  // The review is cleared and quoted again: the fresh quote says what changed (here the only piece is now held).
  const after = saleAvailability(quote("unavailable"), lines, P, A);
  assert.deepEqual([after.removal, after.ready], [["oil"], false]);
});
