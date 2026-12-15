// Findings NC355-01..04 and NC355-09 of the first review round on pull request #355, as behaviour: the values the
// screens send to the server and what they let her confirm, driven through the same pure functions the screens use.
import assert from "node:assert/strict";
import test from "node:test";
import { profitFromText, saleItems } from "../src/live/supervisor/sale.ts";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { cleanReason, confirmDecision, moveMember, reasonProblem, transferBlock } from "../src/live/supervisor/memberActions.ts";
import { rewardProblem } from "../src/live/supervisor/reward.ts";
import { previewFor, previewStarted, previewSettled, type RewardPreview } from "../src/live/supervisor/rewardPreview.ts";
import { rawAmountText } from "../src/live/screens/wallet/amountInput.ts";

type Call = { name: string; args: Record<string, unknown> };
function recording(answers: Record<string, (args: Record<string, unknown>) => unknown> = {}) {
  const calls: Call[] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => {
    calls.push({ name, args: args ?? {} });
    const answer = answers[name];
    return (answer ? answer(args ?? {}) : { status: "ok" }) as T;
  });
  return { client, calls };
}

test("NC355-01: her profit per piece reads Arabic, Persian and Latin digits alike, within the product's ceiling", () => {
  assert.equal(profitFromText("٢٠٠٠٠", 25000), 20000);
  assert.equal(profitFromText("20٠٠٠", 25000), 20000);
  assert.equal(profitFromText("۲۰۰۰۰", 25000), 20000);
  assert.equal(profitFromText("٢٠٬٠٠٠", 25000), 20000, "an Arabic thousands separator is not a digit");
  assert.equal(profitFromText("30000", 25000), 25000, "clamped to the ceiling");
  assert.equal(profitFromText("", 25000), 0);
  assert.equal(profitFromText("abc", 25000), 0);
  assert.equal(profitFromText("150.75", 25000), 150.75, "two decimals, as a ceiling of a percentage can carry");
  assert.equal(profitFromText("١٥٠٫٧٥٩", 25000), 150.75, "the Arabic decimal point; a third decimal is not typed");
  assert.equal(profitFromText("30", 27.5), 27.5);
  // The line she sees is the line sent to the quote and to the submission.
  const lines = { p1: { product_id: "p1", qty: 2, profit: profitFromText("٢٠٠٠٠", 25000) }, p2: { product_id: "p2", qty: 0, profit: 5 } };
  assert.deepEqual(saleItems(lines), [{ product_id: "p1", qty: 2, profit: 20000 }]);
});

test("NC355-02/03: a reason is required, whitespace folded, 3 to 300 characters as the server checks", () => {
  assert.equal(cleanReason("  انتقال \n  إلى   حلب "), "انتقال إلى حلب");
  assert.match(reasonProblem(""), /السبب/);
  assert.match(reasonProblem("  أ  "), /3 أحرف/);
  assert.match(reasonProblem("x".repeat(301)), /300 حرف/);
  assert.equal(reasonProblem("عادت بعد إجازة"), "");
});

test("NC355-03: reactivation and suspension send her reason; refusal too; ending the deputy keeps its optional reason", async () => {
  const { client, calls } = recording();
  const member = { id: "m1", team_id: "t1", deputy: { id: "d1" }, revision: 41 };
  await confirmDecision(client, "restart", member, "  عادت بعد إجازة ");
  await confirmDecision(client, "stop", member, "غياب طويل");
  await confirmDecision(client, "refuse", member, "الكود لفريق آخر");
  await confirmDecision(client, "removeDeputy", member, "");
  // Stop and restart are sent on the file she reviewed: its team, appointment and revision (NC355-89/90).
  const bound = { p_team: "t1", p_term: "d1", p_revision: 41 };
  assert.deepEqual(calls, [
    { name: "supervisor_member_set_active", args: { p_member: "m1", p_active: true, p_reason: "عادت بعد إجازة", ...bound } },
    { name: "supervisor_member_set_active", args: { p_member: "m1", p_active: false, p_reason: "غياب طويل", ...bound } },
    { name: "supervisor_member_decide", args: { p_member: "m1", p_approve: false, p_reason: "الكود لفريق آخر" } },
    { name: "supervisor_deputy_remove", args: { p_team: "t1", p_reason: null, p_term: "d1" } },
  ]);
  await assert.rejects(confirmDecision(client, "restart", member, " "), /السبب/, "no call without a reason");
  assert.equal(calls.length, 4);
});

const blocked = {
  member_id: "m1", name: "لينا", from_team: "t1", to_team: "t2", target_active: 40, capacity: 100, counts_toward_cap: true, open_count: 2,
  open_orders: [{ id: "o1", order_no: 501, status: "assigned", reason: "مسند للكابتن", created_at: "2026-12-10T10:00:00Z" },
    { id: "o2", order_no: 502, status: "new", reason: "بانتظار السعر", created_at: "2026-12-11T10:00:00Z" }],
};

test("NC355-02: the move shows what blocks it, and sends her reason only once nothing does", async () => {
  assert.match(transferBlock(blocked), /طلبان مفتوحان/);
  assert.equal(transferBlock({ ...blocked, open_count: 0, open_orders: [] }), "");
  assert.match(transferBlock({ ...blocked, open_count: 0, open_orders: [], target_active: 100 }), /مكتمل/);
  assert.equal(transferBlock({ ...blocked, open_count: 0, open_orders: [], target_active: 100, counts_toward_cap: false }), "",
    "a suspended marketer does not count toward the cap");

  let check: typeof blocked = blocked;
  const { client, calls } = recording({ marketer_transfer_check: () => check });
  // The move is sent on the file she reviewed: the team she was in, her appointment and its revision (NC355-91).
  const seen = { from: "t1", term: null, revision: 9 };
  await assert.rejects(moveMember(client, "k1", "m1", "t2", "انتقلت إلى حلب", seen), /طلبان مفتوحان/);
  assert.deepEqual(calls.map((c) => c.name), ["marketer_transfer_check"], "blocked: nothing is moved");
  await assert.rejects(moveMember(client, "k1", "m1", "t2", "  ", seen), /السبب/);

  check = { ...blocked, open_count: 0, open_orders: [] };  // her orders were settled
  await moveMember(client, "k1", "m1", "t2", " انتقلت  إلى حلب ", seen);
  assert.deepEqual(calls.at(-1), { name: "marketer_transfer", args: { p_key: "k1", p_member: "m1", p_team: "t2", p_reason: "انتقلت إلى حلب",
    p_from: "t1", p_term: null, p_revision: 9 } });

  // NC355-91: the last check finds her in another team than the one she reviewed: nothing is sent.
  check = { ...blocked, from_team: "tB", open_count: 0, open_orders: [] };
  const sent = calls.length;
  await assert.rejects(moveMember(client, "k2", "m1", "t2", "انتقلت إلى حلب", seen), /تغيّر ملفها منذ فتحتِ النقل/);
  assert.equal(calls.length, sent + 1, "only the check");
  assert.equal(calls.at(-1)?.name, "marketer_transfer_check");
});

test("NC355-93: a lost answer to a move is settled by sending the same move under the same key once more", async () => {
  const lost = Object.assign(new Error("تعذّر الاتصال بالنظام."), { connection: true });
  let sends = 0;
  const { client, calls } = recording({
    marketer_transfer_check: () => ({ ...blocked, open_count: 0, open_orders: [] }),
    marketer_transfer: () => { sends++; if (sends === 1) throw lost; return { status: "transferred", team_id: "t2", from_team_id: "t1" }; },
  });
  const seen = { from: "t1", term: null, revision: 9 };
  assert.deepEqual(await moveMember(client, "k1", "m1", "t2", "انتقلت إلى حلب", seen), { status: "transferred", team_id: "t2", from_team_id: "t1" });
  const moves = calls.filter((c) => c.name === "marketer_transfer");
  assert.equal(moves.length, 2);
  assert.deepEqual(moves[1], moves[0], "the same key, team, reason and reviewed file");
  // A refusal from the server is final: it is never sent again.
  sends = 1;
  const refusing = recording({
    marketer_transfer_check: () => ({ ...blocked, open_count: 0, open_orders: [] }),
    marketer_transfer: () => { throw new Error("الفريق الهدف مكتمل"); },
  });
  await assert.rejects(moveMember(refusing.client, "k2", "m1", "t2", "انتقلت إلى حلب", seen), /مكتمل/);
  assert.equal(refusing.calls.filter((c) => c.name === "marketer_transfer").length, 1);
});

test("NC355-04: the reward preview belongs to one member and one amount; a late answer for 10 never confirms 90", () => {
  const quote = (amount: number) => ({ member_id: "m1", name: "لينا", available: 1000, after: 1000 - amount, enough: true, last_order_at: null, recent: [] });
  let p: RewardPreview | undefined = previewStarted("m1", 10);
  assert.equal(previewFor(p, "m1", 10).quote, undefined, "pending: nothing to confirm yet");
  p = previewStarted("m1", 90);                                 // she types 90 before the quote for 10 arrives
  p = previewSettled(p, "m1", 10, { quote: quote(10) });        // the late answer for 10
  assert.equal(previewFor(p, "m1", 90).quote, undefined, "the old answer is ignored");
  assert.equal(previewFor(p, "m1", 90).pending, true);
  p = previewSettled(p, "m1", 90, { quote: quote(90) });
  assert.equal(previewFor(p, "m1", 90).quote?.after, 910, "the preview shows the amount that will be sent");
  assert.equal(previewFor(p, "m2", 90).quote, undefined, "another member's file never reuses it");
  assert.equal(previewFor(p, "m1", 91).quote, undefined, "a new amount needs a new quote");
  p = previewSettled(previewStarted("m1", 50), "m1", 50, { error: "انقطع الاتصال" });
  assert.deepEqual([previewFor(p, "m1", 50).quote, previewFor(p, "m1", 50).error], [undefined, "انقطع الاتصال"], "a failed quote blocks the slide");
  assert.equal(previewFor(p, "m1", 60).error, "", "and its error belongs to that amount only");
});

test("NC355-04/94: the slide sends the amount of the preview it shows, on the file she reviewed", async () => {
  const { client, calls } = recording({ earnings_team_reward: (a) => ({ id: a.p_id, amount: a.p_amount }), supervisor_voucher_send: (a) => ({ id: a.p_id }) });
  await client.reward("k", "m1", 90, " أحسنتِ ", { team: "tA", revision: 12 });
  assert.deepEqual(calls[0], { name: "earnings_team_reward", args: { p_id: "k", p_member: "m1", p_amount: 90, p_reason: "أحسنتِ", p_team: "tA", p_revision: 12 } });
  await client.voucherSend("v", "m1", 5.25, 7, "", " لطلبكِ ", { team: "tA", revision: 12 });
  assert.deepEqual(calls[1], { name: "supervisor_voucher_send", args: { p_id: "v", p_member: "m1", p_amount: 5.25, p_days: 7, p_code: null,
    p_message: "لطلبكِ", p_team: "tA", p_revision: 12 } });
});

test("NC355-09: every two-decimal amount from 0.01 to 100.00 passes, in both digit sets; a third decimal still does not", () => {
  const arabic = (s: string) => s.replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]).replace(".", "٫");
  const rejected: string[] = [];
  for (let cents = 1; cents <= 10000; cents++) {
    const text = (cents / 100).toFixed(2);
    for (const typed of [text, arabic(text)]) {
      const amount = Number(rawAmountText(typed));
      if (rewardProblem(amount, "", { enough: true }) !== "") rejected.push(typed);
    }
  }
  assert.deepEqual(rejected, []);
  for (const ok of [1.1, 19.99, 0.07, 1.15, 4.35]) assert.equal(rewardProblem(ok, "", { enough: true }), "", String(ok));
  for (const bad of [1.005, 0.001, 19.999]) assert.match(rewardProblem(bad, ""), /خانتين/, String(bad));
});
