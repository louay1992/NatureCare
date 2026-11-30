import assert from "node:assert/strict";
import test from "node:test";
import { accountAttention } from "../src/live/storefront/homeAttention.ts";
import { hasNoticeDestination, noticeHeading, noticeStatus } from "../src/live/storefront/noticePresentation.ts";
import { readAccountCard } from "../src/live/storefront/accountCard.ts";
import type { Programme } from "../src/live/programme.ts";
import type { WalletStatement } from "../src/live/storefront/walletRecords.ts";
import type { Notice } from "../src/live/storefront/activity.ts";
const wallet: WalletStatement = { balance: 0, held: 50, entries: [], settings: { enabled: true, min: 1, note: "" }, withdrawals: [
  { id: "waiting", request_no: 12, status: "pending", amount: 20, requested_at: "2026-11-30T09:00:00Z" },
  { id: "no-answer", request_no: 13, captain: "كابتن", stage: "no_answer", status: "pending", amount: 30, requested_at: "2026-11-30T09:01:00Z" },
  { id: "paid", status: "paid", amount: 10, requested_at: "2026-11-29T09:00:00Z" },
  { id: "cancelled", status: "pending", cancelled_by_owner: true, amount: 10, requested_at: "2026-11-29T09:00:00Z" },
] };
const programme: Programme = { available: 0, expiring: 5, debt: 0, lots: [], rewards: [], goals: [], claims: [] };
test("home attention includes pending pickups and expiring points without paid/cancelled duplicates or amounts", () => {
  const tasks = accountAttention(wallet, programme);
  assert.deepEqual(tasks.map((task) => task.id), ["pickup:waiting", "pickup:no-answer", "points:expiring"]);
  assert.equal(tasks[0].receipt, "waiting");
  assert.match(tasks[0].body, /بانتظار الإسناد/);
  assert.match(tasks[1].body, /لم يتم الرد/);
  assert.equal(new Set(tasks.map((task) => task.id)).size, tasks.length);
  assert.ok(tasks.every((task) => !task.title.includes("50") && !task.body.includes("50")));
});
test("unavailable programmes and zero expiry never create invented tasks", () => {
  assert.deepEqual(accountAttention(null, null), []);
  assert.equal(accountAttention(undefined, { ...programme, expiring: 0 }).length, 0);
  assert.equal(accountAttention(wallet, undefined).length, 2);
});
test("read status stays separate from the historical order event", () => {
  const notice: Notice = { id: "one", kind: "order", title: "طلب 11", body: "تم التسليم", order_id: "order-11", created_at: "2026-11-30T09:12:00Z", read_at: null };
  assert.equal(noticeStatus(notice), "delivered");
  assert.equal(noticeHeading(notice), "تم التسليم · طلب 11");
  assert.equal(noticeStatus({ ...notice, kind: "system" }), undefined);
  assert.equal(noticeStatus({ ...notice, body: "ملاحظة خاصة من الكابتن" }), undefined);
  assert.equal(noticeHeading({ ...notice, read_at: "2026-11-30T10:00:00Z" }), noticeHeading(notice));
  assert.equal(hasNoticeDestination({ ...notice, order_id: null, kind: "points" }), true);
  assert.equal(hasNoticeDestination({ ...notice, order_id: null, kind: "system" }), false);
});
test("account card preferences preserve explicit off values and discard unsupported styles", () => {
  const saved = { style: "minimal" as const, balance: false, held: false, points: false, expected: true };
  assert.deepEqual(readAccountCard(JSON.parse(JSON.stringify(saved))), saved);
  assert.equal(readAccountCard({ style: "unsupported" as never }).style, "wallet");
  assert.equal(readAccountCard().points, true);
});
