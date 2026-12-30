import assert from "node:assert/strict";
import test from "node:test";
import { fromChanges, lineOf, matchRest, receiptPayload, receiptSums, shiftReceipt, transferSays, transferStory, type ReceiptDraft, type TransferItem } from "../src/domain/transfers.ts";

const item = (id: string, remaining: number, more: Partial<TransferItem> = {}): TransferItem => ({ product_id: id, name: "صنف " + id, shipped: remaining, remaining, received: 0, damaged: 0, missing: 0, excess: 0, returned: 0, written_off: 0, ...more });

test("he says only what differs, and the sound pieces are what is left of what was sent", () => {
  const a = item("a", 12);
  assert.deepEqual(fromChanges(a, { damaged: 1, missing: 0, later: 0, excess: 0 }), { received: "11", damaged: "1" });
  assert.deepEqual(fromChanges(a, { damaged: 1, missing: 2, later: 3, excess: 4 }), { received: "6", damaged: "1", missing: "2", excess: "4" });
  assert.deepEqual(fromChanges(a, { damaged: 0, missing: 0, later: 0, excess: 0 }), { received: "12" });
  // What stays on its way is not sent: the server keeps it as not received yet.
  const draft: ReceiptDraft = { a: fromChanges(a, { damaged: 0, missing: 0, later: 5, excess: 0 }) };
  assert.deepEqual(receiptPayload([a], draft, "").items, [{ product_id: "a", received: 7, damaged: 0, missing: 0, excess: 0 }]);
});

test("a line read back from the draft says the same four numbers", () => {
  const a = item("a", 12), line = lineOf(a, fromChanges(a, { damaged: 1, missing: 2, later: 3, excess: 4 }));
  assert.deepEqual([line.good, line.damaged, line.missing, line.later, line.excess, line.done, line.differs], [6, 1, 2, 3, 4, true, true]);
  const untouched = lineOf(a, undefined);
  assert.deepEqual([untouched.done, untouched.differs, untouched.later], [false, false, 12]);
  const part = lineOf(a, { received: "7" });
  assert.deepEqual([part.done, part.differs, part.later], [true, false, 5], "a part that comes later is no difference: nothing went wrong with it");
});

test("a step never takes more than what was sent, except pieces above it", () => {
  const a = item("a", 3);
  let row = fromChanges(a, { damaged: 2, missing: 0, later: 0, excess: 0 });
  row = shiftReceipt(a, row, "missing", 5);
  assert.deepEqual(row, { damaged: "2", missing: "1" }, "2 damaged leave one piece that can be missing");
  assert.deepEqual(shiftReceipt(a, row, "excess", 9), { damaged: "2", missing: "1", excess: "9" });
  assert.deepEqual(shiftReceipt(item("b", 0, { shipped: 4, received: 4 }), undefined, "excess", 1), { excess: "1" }, "all of it came before: only pieces above it can come now");
});

test("the whole receipt is added up once, for the head, the button and the review", () => {
  const items = [item("a", 12), item("b", 6), item("c", 4)];
  const sums = receiptSums(items, { a: { received: "11", damaged: "1" }, b: { received: "6" } });
  assert.deepEqual(sums, { good: 17, damaged: 1, missing: 0, excess: 0, left: 4, sent: 22, matched: 2, of: 3 });
});

test("a transfer says where it stands in one line", () => {
  assert.equal(transferSays({ status: "in_transit", remaining: 288, differences: 0 }), "على الطريق إليك، 288 قطعة");
  assert.equal(transferSays({ status: "partial", remaining: 2, differences: 1 }), "بقيت منها قطعتان، وقطعة واحدة عند الإدارة للتسوية");
  assert.equal(transferSays({ status: "partial", remaining: 0, differences: 3 }), "3 قطع عند الإدارة للتسوية");
  assert.equal(transferSays({ status: "completed", remaining: 0, differences: 0 }), "استلمتها كاملة");
});

test("what happened to a transfer reads from the newest, whatever order the events came in, and says only receipts and settlements", () => {
  const event = (revision: number, action: string) => ({ revision, action, actor: "محمد", date: "2026-12-0" + revision, payload: {} });
  const sent = event(1, "dispatch"), first = event(2, "receive"), second = event(3, "receive"), settled = event(4, "settle");
  // The server sends the newest first.
  assert.deepEqual(transferStory([settled, second, first, sent]).map((x) => x.revision), [4, 3, 2]);
  assert.deepEqual(transferStory([sent, first, second]).map((x) => x.revision), [3, 2]);
  assert.deepEqual(transferStory([sent]), []);
});

test("the rest in one press: only what he has not counted is taken as whole, and which lines those were is known", () => {
  const items = [item("a", 12), item("b", 6), item("c", 0, { shipped: 4, received: 4 }), item("d", 24)];
  const draft: ReceiptDraft = { a: { received: "11", damaged: "1" } };
  assert.deepEqual(matchRest(items, draft), { draft: { a: { received: "11", damaged: "1" }, b: { received: "6" }, d: { received: "24" } }, ids: ["b", "d"] });
  assert.deepEqual(draft, { a: { received: "11", damaged: "1" } }, "what he counted is not written over");
  assert.deepEqual(matchRest([item("c", 0, { shipped: 4, received: 4 })], {}).ids, []);
});
