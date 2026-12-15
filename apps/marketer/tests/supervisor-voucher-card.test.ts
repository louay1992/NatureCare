// The supervisor's voucher (owner's brief, section 7.2): its rules, what the card promises and what the log shows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { VOUCHER_DAYS, VOUCHER_NOTE_MAX, voucherCode, voucherProblem, voucherStateLabel } from "../src/live/supervisor/voucher.ts";

const card = readFileSync(new URL("../src/live/supervisor/VoucherCard.tsx", import.meta.url), "utf8");
const log = readFileSync(new URL("../src/live/supervisor/VoucherLog.tsx", import.meta.url), "utf8");
const member = readFileSync(new URL("../src/live/supervisor/MemberScreen.tsx", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/live/supervisor/AccountTab.tsx", import.meta.url), "utf8");

test("the slide waits for an amount, a validity of 1 to 365 days, a valid optional code, a short message and enough balance", () => {
  assert.equal(VOUCHER_NOTE_MAX, 150);
  assert.deepEqual([...VOUCHER_DAYS], [7, 14, 30]);
  assert.match(voucherProblem(0, 7, "", ""), /قيمة/);
  assert.match(voucherProblem(1.005, 7, "", ""), /خانتين/);
  assert.match(voucherProblem(5, 0, "", ""), /365/);
  assert.match(voucherProblem(5, 366, "", ""), /365/);
  assert.match(voucherProblem(5, 7, "AB", ""), /الكود/);
  assert.match(voucherProblem(5, 7, "", "x".repeat(151)), /150/);
  assert.match(voucherProblem(5, 7, "", "", { enough: false }), /رصيدكِ/);
  assert.equal(voucherProblem(5, 7, "LINA2026", "بالتوفيق", { enough: true }), "");
});

test("the code is typed in any digits and kept in Latin capitals, as the server stores it", () => {
  assert.equal(voucherCode("lina ٢٠٢٦"), "LINA2026");
  assert.equal(voucherCode(""), "");
});

test("each state reads in her words", () => {
  assert.deepEqual(Object.keys(voucherStateLabel).sort(), ["active", "ended", "expired", "used"]);
  assert.equal(voucherStateLabel.active, "سارية");
});

test("one operation id per voucher: kept through a retry, renewed only after a receipt", () => {
  assert.equal([...card.matchAll(/setKey\(randomUUID\(\)\)/g)].length, 1);
  // Renewed in show, which only a receipt reaches: its own send's, or one the store kept for this id (NC355-103).
  const done = card.slice(card.indexOf("const show ="), card.indexOf("const check ="));
  assert.match(done, /setKey\(randomUUID\(\)\)/);
  assert.equal([...card.matchAll(/\bshow\(/g)].length, 2, "called by finish(receipt) and by the receipt the store kept");
  assert.match(done, /if \(mounted\.current\) \{ pendingMoney\.ack\(slot, key\); show\(receipt, other\); \}/, "shown here: never again");
  assert.match(done, /if \(busy \|\| !landing \|\| landing === unseen \|\| landing\.key !== key\) return;\s*pendingMoney\.ack\(slot, landing\.key\);\s*\/\/ [^\n]*\n\s*if \("refused" in landing\) refuse\(landing\.refused\); else show\(landing\.receipt as \w+, landing\.other\);/);
});

test("a lost answer reads the receipt back before anything is sent again", () => {
  assert.match(card, /catch \(problem\) \{ await check\(problem\); \}/);
  assert.match(card, /supervisor\.voucherReceipt\(key\)/);
});

test("the celebration plays only on the server's receipt", () => {
  assert.match(card, /phase\.k === "done" && \(\s*<Celebration/);
  assert.equal([...card.matchAll(/setPhase\(\{ k: "done"/g)].length, 1, "set by finish(receipt) only");
});

test("the card says where the money comes from and where the unused part goes before the slide", () => {
  assert.match(card, /تُحجز قيمتها من رصيدكِ المتاح/);
  assert.match(card, /دون عروض المنتجات/);
  assert.match(card, /يعود غير المستعمل إليكِ عند انتهائها/);
});

test("an approved marketer's file offers the voucher, and the members tab keeps the log with every figure the brief names", () => {
  assert.match(member, /<VoucherCard key=\{`voucher:\$\{id\}`\} member=\{id\}/);
  assert.doesNotMatch(account, /VoucherLog|reward-recipient|إرسال مكافأة/);
  const app = readFileSync(new URL("../src/live/supervisor/SupervisorApp.tsx", import.meta.url), "utf8");
  assert.equal(app.match(/<VoucherLog /g)?.length, 1);
  assert.match(app, /members-rewards[\s\S]*team-new-reward[\s\S]*<VoucherLog team=\{team\.id\} hidden=\{hidden\}[\s\S]*section: "rewards", active: !screen && tab === "team"/);
  for (const figure of ["قيمة القسائم", "أعلى قسيمة", "آخر قسيمة", "محجوز الآن", "رسالتكِ", "رصيدكِ قبلها", "عاد إلى رصيدكِ"]) {
    assert.ok(log.includes(figure), figure);
  }
});

test("in her order, a supervisor's voucher travels as its own marker and a prize voucher keeps its own", async () => {
  const { withRewardVoucher, receiptRef, isSupervisorVoucher } = await import("../src/live/plus/rewardVoucherModel.ts");
  const line = { product_id: "p", qty: 2, profit: 2 };
  assert.deepEqual(withRewardVoucher([line], "sv:abc"), [line, { supervisor_voucher: "abc" }]);
  assert.deepEqual(withRewardVoucher([line], "abc"), [line, { reward_voucher: "abc" }]);
  assert.deepEqual(withRewardVoucher([line], null), [line]);
  assert.equal(receiptRef({ id: "abc", source: "supervisor" }), "sv:abc");
  assert.equal(receiptRef({ id: "abc" }), "abc");
  assert.ok(isSupervisorVoucher("sv:abc") && !isSupervisorVoucher("abc"));
  const { voucherSelection } = await import("../src/live/plus/wheelStock.ts");
  assert.equal(voucherSelection({ id: "abc", source: "supervisor" } as never), "sv:abc");
});

test("the order receipt names the supervisor's funding, never the company's", () => {
  const receipt = readFileSync(new URL("../src/live/plus/RewardVoucherReceipt.tsx", import.meta.url), "utf8");
  const own = receipt.slice(receipt.indexOf('value.source === "supervisor"'), receipt.indexOf("const bonus"));
  assert.match(own, /بتمويل من رصيد المشرفة/);
  assert.doesNotMatch(own, /الشركة|NatureCare/);
});

test("every amount typed with two decimals passes, in Latin, Arabic and Persian digits, as for the cash reward (NC355-09)", async () => {
  const { rawAmountText } = await import("../src/live/screens/wallet/amountInput.ts");
  const { rewardProblem } = await import("../src/live/supervisor/reward.ts");
  const arabic = (s: string) => s.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]).replace(".", "٫");
  const persian = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]).replace(".", "٫");
  const refused: string[] = [];
  for (let cents = 1; cents <= 10000; cents++) {
    const latin = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
    for (const text of [latin, arabic(latin), persian(latin)]) {
      const amount = Number(rawAmountText(text) || 0);
      assert.equal(amount, cents / 100, text);
      if (voucherProblem(amount, 7, "", "", { enough: true }) !== "") refused.push(text);
      assert.equal(rewardProblem(amount, "", { enough: true }), "", text);
    }
  }
  assert.deepEqual(refused.slice(0, 5), [], `${refused.length} valid amounts refused`);
  assert.match(voucherProblem(19.999, 7, "", ""), /خانتين/);
});

test("the receipt adds up once a piece comes back after the voucher ended, and names that part on its own line (NC355-20)", async () => {
  const { voucherAccount } = await import("../src/live/supervisor/voucher.ts");
  // 19.99 on two pieces: one returned while valid (10 back into it, released at the end), the other after it ended (9.99 to her).
  const later = voucherAccount({ amount: 19.99, used: 0, remaining: 0, released_amount: 10, returned_after_end: 9.99 });
  assert.deepEqual({ addsUp: later.addsUp, toHer: later.toHer, later: later.later }, { addsUp: true, toHer: 19.99, later: 9.99 });
  assert.equal(voucherAccount({ amount: 12, used: 6, remaining: 6, released_amount: null }).addsUp, true);
  assert.equal(voucherAccount({ amount: 19.99, used: 0, remaining: 0, released_amount: 10 }).addsUp, false, "without the later return it does not add up");
  const row = log.slice(log.indexOf("function VoucherRow"));
  assert.match(row, /voucherAccount\(v\)/);
  assert.match(row, /sum\.later > 0 &&[\s\S]*عاد إليكِ من مرتجع بعد انتهائها/);
});

test("her log reaches the oldest voucher: «عرض المزيد» reads the next page after the last row, each row once (NC355-21)", () => {
  const client = readFileSync(new URL("../src/live/supervisor/client.ts", import.meta.url), "utf8");
  assert.match(client, /supervisor_voucher_log", \{ p_team: team \?\? null, p_before: after\?\.at \?\? null, p_before_id: after\?\.id \?\? null, p_limit: PAGE \}/);
  assert.match(log, /supervisor_reward_history[\s\S]*p_before:after\?\.at[\s\S]*p_id:after\?\.id[\s\S]*p_kind:after\?\.kind/);
  assert.match(log, /const loaded = mergeRows\(l\.rows, extra\.rows\)/);
  assert.match(log, /const left = Math\.max\(0, l\.count - loaded\.length\)/);
  assert.match(log, /history\(last\)/);
  assert.match(log, /all && left > 0 &&[\s\S]*عرض المزيد \(\$\{left\}\)/);
  assert.match(log, /عرض كل المكافآت \(\$\{l\.count\}\)/, "the count is every voucher, not the rows of the first page");
  assert.match(log, /m\.of === first \?/, "a late page of an earlier read is dropped");
});
