import { test } from "node:test";
import assert from "node:assert/strict";
import { methodRows, methodSays, receiptStand, shortWallet, transferFace, transferMessage, validUntil } from "../src/domain/transfer.ts";
import type { TsaIntent } from "../../../packages/naturecare-ui/src/shamCash.ts";

const NOW = Date.parse("2026-12-30T13:20:00Z");
const intent = (over: Partial<TsaIntent> = {}): TsaIntent => ({
  id: "i1", kind: "captain", order_id: null, scope: "delivery", amount: 210000, currency: "SYP", source: "other", code: "NC-1", wallet: "c41f00aa9a02",
  status: "paid", created_at: "2026-12-30T10:00:00Z", expires_at: "2026-12-31T10:00:00Z", paid_at: "2026-12-30T13:00:00Z", tx: "480215533", receipt: null, forgot: false, ...over,
});

test("a transfer that arrived says what the custody was and what it became, from the server's own balance", () => {
  assert.deepEqual(receiptStand(intent({ receipt: { amount: 210000, balance: 40000, scope_balance: 0 } })), { before: 210000, after: 0, received: 210000, asked: 210000, short: 0, over: 0 });
  const less = receiptStand(intent({ receipt: { amount: 150000, balance: 100000, scope_balance: 60000 } }));
  assert.deepEqual(less, { before: 210000, after: 60000, received: 150000, asked: 210000, short: 60000, over: 0 });
  assert.equal(receiptStand(intent({ amount: 100000, receipt: { amount: 120000, scope_balance: 5 } })).over, 20000);
  const old = receiptStand(intent({ receipt: { amount: 210000 } }));
  assert.equal(old.before, null, "an older receipt without a balance invents none");
  assert.equal(old.after, null);
});

test("who has the transfer now is one side of the path, and nothing says it arrived before the server does", () => {
  const sale = { own: false, ship: false, name: "مرام القباني" };
  const code = transferFace("code", sale);
  assert.deepEqual([code.at, code.payer, code.payerDoes, code.adminDoes, code.tone], ["payer", "مرام", "يحوّل", "محفظتها", "wait"]);
  for (const stage of ["checking", "delayed", "offline", "claimed", "review", "refused"] as const) {
    const face = transferFace(stage, sale);
    assert.equal(face.at, "admin", stage);
    assert.equal(face.adminDoes, "لم تؤكد", stage);
    assert.notEqual(face.tone, "", stage);
    assert.doesNotMatch(face.say + face.why, /وصلت إلى الإدارة|استلمت/, stage);
  }
  assert.equal(transferFace("refused", sale).tone, "stop");
  for (const stage of ["reading", "unread"] as const) assert.equal(transferFace(stage, sale).payerDoes, "حوالته", "before the server answers nobody is said to have sent anything");
  const paid = transferFace("paid", { own: true, ship: false, name: "" });
  assert.deepEqual([paid.payer, paid.payerDoes, paid.adminDoes, paid.say, paid.tone], ["أنت", "دفعت", "استلمت", "وصلت إلى الإدارة", ""]);
  assert.equal(transferFace("code", { own: true, ship: false, name: "" }).tone, "", "his own payment is the green leaf");
  assert.match(transferFace("code", { ...sale, ship: true }).why, /ولا تسلّم الطرد قبله/);
});

test("no page of a waiting transfer asks for a second one", () => {
  for (const own of [true, false]) for (const stage of ["checking", "delayed", "offline", "claimed", "review", "refused"] as const) {
    assert.match(transferFace(stage, { own, ship: false, name: "مرام القباني" }).why, /تحويل|تحوّل|يُعد|تُعد/, stage);
  }
});

test("a wallet is shown short and copied whole, and a code says until when it holds", () => {
  assert.equal(shortWallet("c41f77ab01239a02"), "c41f…9a02");
  assert.equal(shortWallet("SC-2201-5588"), "SC-2201-5588");
  assert.equal(validUntil("2026-12-31T13:10:00Z", NOW), "غداً 4:10 م");
  assert.equal(validUntil("2026-12-30T17:10:00Z", NOW), "اليوم 8:10 م");
});

test("the ways to pay are the server's three, two for a parcel, and none promises whose account it reaches", () => {
  const door = methodRows({ fulfillment_type: "delivery", total: 87500 } as never, "87,500 ل.س");
  assert.deepEqual(door.map((m) => m.key), ["cash", "shamcash_cod", "shamcash_prepaid"]);
  assert.equal(door[0].note, "تحصّل 87,500 ل.س نقداً");
  assert.doesNotMatch(door.map((m) => m.title + m.note).join(" "), /الباب|حسابي/);
  assert.deepEqual(methodRows({ fulfillment_type: "shipping", total: 1 } as never, "1 ل.س").map((m) => m.key), ["cash", "shamcash_prepaid"]);
});

test("what he sends to the customer carries the whole wallet and the whole code, the code alone on the last line", () => {
  const text = transferMessage({ customer_name: "بتول", order_no: 2204 } as never, { wallet: "c41f77ab01239a02", code: "NC-7318", expires_at: "2026-12-31T13:10:00Z" }, "173,120 ل.س", NOW);
  assert.match(text, /173,120 ل\.س/);
  assert.ok(text.split("\n").includes("c41f77ab01239a02"));
  assert.equal(text.split("\n").at(-1), "NC-7318");
  assert.match(text, /غداً 4:10 م/);
});

test("before a parcel's method is saved he reads why the amount changes, and that the customer agreed to another one", () => {
  const show = (n: number) => n.toLocaleString("en-US") + " ل.س", quote = { collection_before: 4000, collection_after: 0, total_before: 118000, total_after: 114000, reconfirm: true };
  const off = methodSays(quote, show);
  assert.equal(off.fee, "تُلغى رسوم التحصيل 4,000 ل.س، لأن الشركة لا تحصّل شيئاً");
  assert.equal(off.agree, "وافق الزبون على 118,000 ل.س، فأكّد معه 114,000 ل.س قبل تسليم الشركة.");
  assert.equal(off.moved, true);
  assert.equal(methodSays({ ...quote, collection_before: 0, collection_after: 3500, reconfirm: false }, show).fee, "تُضاف رسوم تحصيل 3,500 ل.س، لأن الشركة تحصّل المبلغ");
  assert.equal(methodSays({ ...quote, collection_before: 2000, collection_after: 3500 }, show).fee, "تتغيّر رسوم التحصيل من 2,000 ل.س إلى 3,500 ل.س");
  const same = methodSays({ collection_before: 0, collection_after: 0, total_before: 90000, total_after: 90000, reconfirm: false }, show);
  assert.deepEqual(same, { moved: false, fee: "لا تتغيّر رسوم التحصيل ولا المبلغ", agree: null });
});
