// «نقاطي ومستواي» in the supervisor app (review NC355-13, decision 13): her points and her level from her own sales,
// read from supervisor_points (20261214023400). The tier follows the club's tiers by the same rule as a marketer's rank.
// She redeems them for the club rewards (owner, 13 December 2026), and her list stays true while her points change
// between pages (review NC355-118).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { digits } from "../src/live/model.ts";
import test from "node:test";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { nextPoints, pointRowLine, pointsDebt, pointsLeft, pointsLevel, pointsExpiry, POINT_STATES, rewardState, startPoints } from "../src/live/supervisor/points.ts";
import type { SupervisorPoints } from "../src/live/supervisor/data.ts";

const screen = readFileSync(new URL("../src/live/supervisor/PointsScreen.tsx", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/live/supervisor/AccountTab.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/live/supervisor/SupervisorApp.tsx", import.meta.url), "utf8");

const tiers = [{ id: 1, title: "بداية", threshold: 0 }, { id: 2, title: "متألقة", threshold: 500 }, { id: 3, title: "محترفة", threshold: 1500 }, { id: 4, title: "سفيرة NatureCare", threshold: 3000 }];
const base: SupervisorPoints = { available: 0, expected: 0, expiring: 0, next_expiry: null, level_points: 0, level_days: 30, validity_days: null,
  redeem: true, count: 0, tiers, rows: [], used: 0, debt: 0, rewards: [], claims: [] };

test("her level is the club tier her points of the last level days reach, with the way to the next one", () => {
  const start = pointsLevel({ ...base, level_points: 0 });
  assert.deepEqual([start?.tier.title, start?.next?.title, start?.remaining, start?.progress], ["بداية", "متألقة", 500, 0]);
  const mid = pointsLevel({ ...base, level_points: 600 });
  assert.deepEqual([mid?.tier.title, mid?.next?.title, mid?.remaining, mid?.progress], ["متألقة", "محترفة", 900, 0.1]);
  const top = pointsLevel({ ...base, level_points: 3200 });
  assert.deepEqual([top?.tier.title, top?.next, top?.remaining, top?.progress, top?.top], ["سفيرة NatureCare", null, 0, 1, true]);
  assert.equal(pointsLevel({ ...base, tiers: [] }), null, "no tiers: no level, never an invented one");
});

test("each sale reads in her words: on its way, added, partly or wholly returned, or ended", () => {
  assert.deepEqual(Object.keys(POINT_STATES).sort(), ["active", "expired", "partly_returned", "returned", "waiting"]);
  const row = { order_id: "o", order_no: 41, status: "delivered", created_at: "2026-12-01T10:00:00Z", delivered_at: "2026-12-02T10:00:00Z",
    earned: 600, returned: 0, exchanged: 0, points: 600, expires_at: null, state: "active" as const };
  assert.equal(pointRowLine(row), "600 نقطة");
  assert.equal(pointRowLine({ ...row, state: "waiting", status: "assigned", delivered_at: null }), "600 نقطة بعد التسليم");
  assert.equal(pointRowLine({ ...row, state: "partly_returned", returned: 200, points: 400 }), "400 نقطة، ورُدّ منها 200 نقطة مع المرتجع");
  assert.equal(pointRowLine({ ...row, state: "returned", status: "returned", returned: 600, points: 0 }), "رُدّت 600 نقطة مع المرتجع");
  assert.equal(pointRowLine({ ...row, state: "expired", points: 600 }), "انتهت صلاحية 600 نقطة");
  assert.equal(pointRowLine({ ...row, points: 5, earned: 5 }), "5 نقاط");
  assert.equal(pointRowLine({ ...row, points: 2, earned: 2 }), "نقطتان");
  assert.equal(pointRowLine({ ...row, used: 250 }), "600 نقطة، استبدلتِ منها 250 نقطة", "what she redeemed from the sale");
  assert.equal(pointRowLine({ ...row, state: "partly_returned", returned: 200, points: 400, used: 100 }), "400 نقطة، ورُدّ منها 200 نقطة مع المرتجع، واستبدلتِ منها 100 نقطة");
});

test("the rule for new points and the ends already on her points are said apart (NC355-117)", () => {
  assert.equal(pointsExpiry(base), "نقاطكِ لا تنتهي صلاحيتها حالياً.");
  assert.equal(pointsExpiry({ ...base, validity_days: 60, available: 300 }), "تبقى كل نقطة تكسبينها الآن 60 يوماً بعد تسليم طلبها.");
  const soon = pointsExpiry({ ...base, validity_days: 60, available: 500, expiring: 200, next_expiry: "2027-01-02T10:00:00Z" });
  assert.match(soon, /^تنتهي 200 نقطة خلال 30 يوماً، أقربها في 2027\/01\/02\. تبقى كل نقطة تكسبينها الآن 60 يوماً بعد تسليم طلبها\.$/);
  const off = pointsExpiry({ ...base, validity_days: null, available: 400, expiring: 400, next_expiry: "2027-01-02T10:00:00Z" });
  assert.match(off, /^تنتهي 400 نقطة خلال 30 يوماً، أقربها في 2027\/01\/02\. النقاط التي تكسبينها الآن لا تنتهي صلاحيتها\.$/,
    "validity switched off: her earlier points still end on their dates");
  assert.doesNotMatch(off, /نقاطكِ لا تنتهي/);
  assert.equal(pointsExpiry({ ...base, validity_days: null, available: 400, next_expiry: "2027-03-02T10:00:00Z" }).startsWith(
    "النقاط التي تكسبينها الآن لا تنتهي صلاحيتها، ولنقاطكِ السابقة تواريخها، أقربها في 2027/03/02"), true);
});

test("a debt is said only when a sale she redeemed from came back", () => {
  assert.equal(pointsDebt(base), "");
  assert.equal(pointsDebt({ ...base, debt: 100 }), "رُدّت قطع من مبيعات استبدلتِ نقاطها، فبقي عليكِ 100 نقطة تُخصم من نقاطكِ القادمة أولاً.");
});

test("each reward says whether she can redeem it now, what is missing, or why not", () => {
  const reward = { id: "r", name: "جائزة", description: "", kind: "gift" as const, points: 300, cash: 0, quantity: 2, eligible: true };
  assert.deepEqual(rewardState({ ...base, available: 500 }, reward), { k: "ready" });
  assert.deepEqual(rewardState({ ...base, available: 120 }, reward), { k: "short", missing: 180 });
  assert.deepEqual(rewardState({ ...base, available: 500 }, { ...reward, quantity: 0 }), { k: "sold_out" });
  assert.deepEqual(rewardState({ ...base, available: 500 }, { ...reward, kind: "voucher", eligible: false }), { k: "closed" });
});

const at = "2026-12-10T10:00:00Z";
const sale = (n: number) => ({ order_id: `o-${String(n).padStart(3, "0")}`, order_no: n, status: "assigned", created_at: at, delivered_at: null,
  earned: 600, returned: 0, exchanged: 0, points: 600, used: 0, expires_at: null, state: "waiting" as const });
const sales = Array.from({ length: 32 }, (_, i) => sale(32 - i));

test("NC355-118: later pages join only while her totals are the same; a change between pages reads the list again", () => {
  const head = { ...base, count: 32, expected: 19200, rows: sales.slice(0, 30) };
  let list = startPoints(head);
  assert.deepEqual([list.rows.length, pointsLeft(list)], [30, 2]);
  const next = nextPoints(list, { ...head, rows: sales.slice(30) });
  assert.notEqual(next, "drift");
  if (next === "drift") return;
  assert.deepEqual([next.rows.length, pointsLeft(next), next.done], [32, 0, true], "same totals: the two rows join, each once");
  // One unseen waiting sale is cancelled after page one: the next page carries other totals.
  assert.equal(nextPoints(list, { ...head, count: 31, expected: 18600, rows: sales.slice(31) }), "drift", "never mixed with the first totals");
  list = startPoints({ ...head, count: 31, expected: 18600, rows: sales.slice(0, 30) });
  const after = nextPoints(list, { ...head, count: 31, expected: 18600, rows: [sales[31]] });
  assert.ok(after !== "drift" && after.done && after.rows.length === 31 && pointsLeft(after) === 0, "read again: 30 + 1, and the list ends");
});

test("NC355-118: an empty or repeated page ends the list, and a retry of the same page is stable", () => {
  const head = { ...base, count: 32, expected: 19200, rows: sales.slice(0, 30) };
  const list = startPoints(head);
  const empty = nextPoints(list, { ...head, rows: [] });
  assert.ok(empty !== "drift" && empty.done && pointsLeft(empty) === 0, "an exhausted cursor offers nothing more");
  const repeated = nextPoints(list, { ...head, rows: sales.slice(28, 30) });
  assert.ok(repeated !== "drift" && repeated.done && repeated.rows.length === 30, "no new row: the list stops instead of asking forever");
  const once = nextPoints(list, { ...head, rows: sales.slice(30) }), twice = nextPoints(list, { ...head, rows: sales.slice(30) });
  assert.deepEqual(once, twice, "the same page read twice gives the same list");
  assert.ok(startPoints({ ...base, count: 0 }).done, "nothing to page when she has no sale");
});

test("the client reads her points page after page on (time, id)", async () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => { calls.push([name, args]); return base as T; });
  await client.points();
  await client.points({ created_at: "2026-12-01T10:00:00Z", order_id: "o-9" });
  const recipient = { name: "هدى", phone: "0911000081", address: "Mazza 4" };
  await client.redeem("c-1", "r-1", 300, recipient);
  await client.redemptionResult("c-1", "r-1", 300, recipient);
  await client.rewardPlaces();
  assert.deepEqual(calls, [
    ["supervisor_points", { p_before: null, p_before_id: null, p_limit: 30 }],
    ["supervisor_points", { p_before: "2026-12-01T10:00:00Z", p_before_id: "o-9", p_limit: 30 }],
    ["supervisor_club_redeem", { p_claim: "c-1", p_reward: "r-1", p_expected: 300, p_recipient: recipient }],
    ["supervisor_redemption_result", { p_claim: "c-1", p_reward: "r-1", p_expected: 300, p_recipient: recipient }],
    ["supervisor_reward_delivery_context", undefined],
  ]);
});

test("«حسابي» opens «نقاطي ومستواي»: she redeems with the club sheet, follows her requests, and the list pages to her first sale", () => {
  assert.match(account, /testID="points-entry"/);
  assert.match(account, /openPoints/);
  assert.match(app, /screen\.k === "points" && <PointsScreen/);
  assert.match(screen, /supervisor\.points\(last\)/, "the next page reads after the last row on screen");
  assert.match(screen, /nextPoints\(/, "a page joins only with the same totals");
  assert.doesNotMatch(screen, /غير متاح لحساب المشرفة بعد/, "redeeming is open");
  assert.match(screen, /<RewardSheet [^>]*deliveryContext=\{supervisor\.rewardPlaces\}/, "the club sheet, with the places a supervisor may use");
  assert.match(screen, /canTarget=\{false\}/, "no «مكافأتي القادمة»: that preference belongs to the marketer club");
  assert.match(screen, /supervisor\.redeem\(c\.id, c\.reward, c\.cost, c\.recipient as RewardRecipient\)/);
  assert.doesNotMatch(screen, /reconcile\(store, send/);
  assert.match(screen, /supervisor\.redemptionResult\(c\.id, c\.reward, c\.cost, c\.recipient as RewardRecipient\)/);
  assert.match(screen, /reconcile\(store, lookup, undefined, lookupBatch\)/);
  assert.match(screen, /reconcile\(store, lookup, claim\.id, lookupBatch\)/, "a request still waiting is asked again before a new one leaves (NC355-120)");
  assert.match(screen, /submit\(store, send, final, claim\)/, "each request is kept on the phone until the server answered for it");
  assert.match(screen, /useEffect\(\(\) => \{ void check\(\); \}, \[check\]\)/, "and asked again when the screen opens, after a restart too");
  assert.match(screen, /const p = shown\(first\.data, recovered\)/, "the answer of a replayed request stays shown until a newer read (NC355-120)");
  assert.equal((screen.match(/setRecovered\(/g) ?? []).length, 4, "receipt lookup, lookup before a new request, explicit legacy resubmission and new submission");
  assert.match(screen, /expected_revision: offer\.revision/, "the confirmation carries the offer she reviewed (NC355-122)");
  assert.match(screen, /locked=\{!p\.redeem\}/, "no new request without an active team (NC355-123)");
  assert.match(screen, /phone: recipientPhone\(recipient\.phone\)/, "her number in Latin digits (NC355-124)");
  assert.match(screen, /<ClaimSheet /, "each request opens its journey");
  assert.match(app, /<PointsScreen owner=\{owner\} name=\{session\.name \?\? ""\} hidden=\{hidden\}/);
  assert.match(screen, /testID="points-more"/);
  assert.match(screen, /RankBadge/, "the same tier symbol as the club");
});

test("the recipient number is the same number in any digits, for her and for marketers (NC355-124)", () => {
  const sheets = readFileSync(new URL("../src/live/plus/Sheets.tsx", import.meta.url), "utf8");
  const phone = (text: string) => digits(text).replace(/[\s()-]/g, "");
  for (const typed of ["٠٩١١٠٠٠٠٨١", "۰۹۱۱۰۰۰۰۸۱", "09١١٠٠٠۰81", "0911 000 081"]) assert.equal(phone(typed), "0911000081");
  assert.match(sheets, /export const recipientPhone = \(text: string\) => digits\(text\)\.replace\(\/\[\\s\(\)-\]\/g, ""\)/);
  assert.match(sheets, /\.test\(recipientPhone\(r\.phone\)\)/, "the form checks the number as the server reads it");
  assert.match(sheets, /phone: recipientPhone\(v\)/, "and keeps it so, for the gift, the product and the marketer form alike");
});

test("batch receipts require her own account and a complete points snapshot", async () => {
  const claims = [{id: "a", reward: "r", cost: 10, recipient: {}}];
  const get = (owner: string, points: unknown) => supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => {
    assert.equal(name, "supervisor_redemption_results");
    assert.deepEqual(args, { p_owner: "me", p_claims: claims });
    return { owner, points, matched: ["a"] } as T;
  }).redemptionResults("me", claims);
  const complete = { ...base, claims: [{id: "a", reward_id: "r", cost: 10}] };
  assert.equal((await get("me", complete)).points, complete);
  await assert.rejects(get("me", base));
  await assert.rejects(get("me", { ...base, claims: [{id: "a", reward_id: "r", cost: 11}] }));
  await assert.rejects(get("other", base));
  await assert.rejects(get("me", { available: 0 }));
});
