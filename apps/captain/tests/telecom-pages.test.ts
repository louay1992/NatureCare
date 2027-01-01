// Telecom as the captain does it: the network is known from the number, an amount he chose stays his, and an operation says who holds the cash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountsOf, choose, networkOf, ownWords, telecomFace, telecomMissing, telecomRow, telecomShare } from "../src/domain/telecom.ts";

const v = (n: number) => `fa112233-0000-4444-8111-00000000000${n}`, expires_at = "2031-02-01T00:00:00Z";
const home = { custody: true, available: 1000, held: 0, tariffs: [
  { service: "syriatel" as const, amount: 5000, price: 5100, version: v(1), expires_at }, { service: "mtn" as const, amount: 5000, price: 5150, version: v(2), expires_at },
  { service: "mtn" as const, amount: 10000, price: 10200, version: v(3), expires_at }, { service: "mtn_bill" as const, amount: 100, price: 113, version: v(4), expires_at },
], unavailable: [{ service: "syriatel" as const, amount: 10000 }] };
const draft = { net: null, kind: "" as const, phone: "", version: "" };
const row = { request_id: v(9), transfer_no: 311, service: "mtn" as const, amount: 10000, price: 10200, status: "reject" as const, phone: "09••••8207", created_at: "2026-12-25T09:40:00Z", updated_at: "2026-12-25T09:41:00Z",
  provider_order_id: null, transfer_ref: null, issue: "line" as const, balance_before: 223000, balance_after: 233200 };

test("a number tells its network from its first three figures, however it is written", () => {
  for (const phone of ["0933221104", "098", "+963 99 1", "٠٩٣"]) assert.equal(networkOf(phone), "syriatel", phone);
  for (const phone of ["0944318207", "095", "096", "+96394"]) assert.equal(networkOf(phone), "mtn", phone);
  // Another company's, or not yet enough of it.
  for (const phone of ["", "09", "0900", "0911", "12"]) assert.equal(networkOf(phone), null, phone);
});

test("the number brings its network, but never against the one he chose himself", () => {
  const typed = choose(home, draft, { phone: "0944318207" }, null);
  assert.deepEqual([typed.net, typed.phone, typed.version], ["mtn", "0944318207", ""]);
  assert.equal(choose(home, { ...typed, net: "mtn" }, { phone: "0933" }, null).net, "syriatel");
  assert.equal(choose(home, { ...draft, net: "mtn" }, { phone: "0999000111" }, null, true).net, "mtn");
  // A number of no known network leaves what stands.
  assert.equal(choose(home, { ...draft, net: "mtn" }, { phone: "0900" }, null).net, "mtn");
});

test("an amount he touched before the number is his as soon as its price is known, and changes with the service", () => {
  const known = choose(home, draft, { phone: "0944318207" }, 10000);
  assert.equal(known.version, v(3));
  // The other network does not have it now: he chooses again.
  assert.equal(choose(home, known, { net: "syriatel" }, 10000).version, "");
  assert.equal(choose(home, known, { kind: "_bill" }, 10000).version, "");
  // The number is corrected without losing the amount.
  assert.equal(choose(home, known, { phone: "0944318208" }, 10000).version, v(3));
});

test("the amounts of a service, the ones that are out of it, and before a network those of any", () => {
  assert.deepEqual(amountsOf(home, "syriatel", ""), [{ amount: 5000, version: v(1) }, { amount: 10000, version: null }]);
  assert.deepEqual(amountsOf(home, null, ""), [{ amount: 5000, version: "" }, { amount: 10000, version: "" }]);
  assert.deepEqual(amountsOf(home, "syriatel", "_cash"), []);
});

test("what is missing is said in the order he fills it", () => {
  assert.equal(telecomMissing(home, draft, null), "phone");
  assert.equal(telecomMissing(home, { ...draft, phone: "0900123456" }, 5000), "net");
  assert.equal(telecomMissing(home, { ...draft, net: "syriatel", phone: "0933221104", kind: "_cash" }, 5000), "service");
  assert.equal(telecomMissing(home, { ...draft, net: "mtn", phone: "0944318207" }, null), "amount");
  assert.equal(telecomMissing(home, { ...draft, net: "mtn", phone: "0944318207", version: v(3) }, 10000), null);
});

test("a finished operation says who holds the cash now", () => {
  const back = telecomFace(row);
  assert.deepEqual([back.tone, back.title, back.amount, back.returned], ["stop", "أعد لصاحب الخط", 10200, true]);
  assert.match(back.text, /^رُفضت: هذا الخط لاحق الدفع\. اختر فاتورة MTN\. خُصم المبلغ من عهدتك/);
  assert.deepEqual([telecomFace({ ...row, status: "refunded", issue: null }).title, telecomFace({ ...row, status: "refunded", issue: null }).returned], ["أعد لصاحب الخط", true]);
  const wait = telecomFace({ ...row, status: "wait", issue: null });
  assert.deepEqual([wait.tone, wait.title, wait.amount, wait.returned], ["wait", "بانتظار تأكيد الشركة", 10000, false]);
  assert.equal(telecomFace({ ...row, status: "wait", issue: "verification" }).title, "العملية قيد التحقق");
  assert.deepEqual(["mtn", "mtn_bill", "mtn_cash"].map((service) => telecomFace({ ...row, service: service as "mtn", status: "accept", issue: null }).title), ["وصل الشحن إلى الخط", "سُدّدت الفاتورة", "وصل المبلغ إلى المحفظة"]);
});

test("a line of the journal, and what the owner of the line receives without the captain's own figures", () => {
  assert.deepEqual(telecomRow(row), { icon: "xc", tone: "bad", title: "شحن رصيد، MTN", state: "مرفوضة" });
  assert.equal(telecomRow({ ...row, status: "wait" }).state, "تنتظر");
  const text = telecomShare(row, "ل.س");
  assert.match(text, /العملية 311/); assert.match(text, /09••••8207/); assert.match(text, /10,000/); assert.match(text, /مرفوضة/);
  assert.doesNotMatch(text, /223|233|عهد/);
});

test("the shared sentences speak to him", () => {
  assert.equal(ownWords("تغيّر العرض، راجعي السعر قبل التأكيد"), "تغيّر العرض، راجع السعر قبل التأكيد");
  assert.equal(ownWords("لم يُرسل الطلب. حدّثي الباقات وراجعي السعر قبل المحاولة."), "لم يُرسل الطلب. حدّث الباقات وراجع السعر قبل المحاولة.");
  assert.equal(ownWords("تغيّر الحساب، أعيدي مراجعة الطلب"), "تغيّر الحساب، أعد مراجعة الطلب");
  assert.equal(ownWords("المبلغ محجوز، لا تعيدي الطلب."), "المبلغ محجوز، لا تُعد الطلب.");
  // What the server refuses in three words says also where the first one stands.
  assert.match(ownWords("طلب مطابق قيد المتابعة"), /أُرسلت من قبل.*لم تُرسل ثانية.*السجل/);
});
