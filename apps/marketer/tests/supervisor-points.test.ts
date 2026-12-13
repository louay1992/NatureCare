// «نقاطي ومستواي» in the supervisor app (review NC355-13, decision 13): her points and her level from her own sales,
// read from supervisor_points (20261214023400). The tier follows the club's tiers by the same rule as a marketer's rank;
// redeeming stays closed for her account, and the screen says so.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { supervisorClient } from "../src/live/supervisor/client.ts";
import { pointRowLine, pointsLevel, pointsExpiry, POINT_STATES } from "../src/live/supervisor/points.ts";
import type { SupervisorPoints } from "../src/live/supervisor/data.ts";

const screen = readFileSync(new URL("../src/live/supervisor/PointsScreen.tsx", import.meta.url), "utf8");
const account = readFileSync(new URL("../src/live/supervisor/AccountTab.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/live/supervisor/SupervisorApp.tsx", import.meta.url), "utf8");

const tiers = [{ id: 1, title: "بداية", threshold: 0 }, { id: 2, title: "متألقة", threshold: 500 }, { id: 3, title: "محترفة", threshold: 1500 }, { id: 4, title: "سفيرة NatureCare", threshold: 3000 }];
const base: SupervisorPoints = { available: 0, expected: 0, expiring: 0, next_expiry: null, level_points: 0, level_days: 30, validity_days: null,
  redeem: false, count: 0, tiers, rows: [] };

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
});

test("the end of her points is said only when the club sets a validity", () => {
  assert.equal(pointsExpiry(base), "نقاطكِ لا تنتهي صلاحيتها حالياً.");
  assert.equal(pointsExpiry({ ...base, validity_days: 60, available: 300 }), "تبقى كل نقطة 60 يوماً بعد تسليم طلبها.");
  const soon = pointsExpiry({ ...base, validity_days: 60, available: 500, expiring: 200, next_expiry: "2027-01-02T10:00:00Z" });
  assert.match(soon, /^تنتهي 200 نقطة خلال 30 يوماً، أقربها في 2027\/01\/02\.$/);
});

test("the client reads her points page after page on (time, id)", async () => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const client = supervisorClient(async <T,>(name: string, args?: Record<string, unknown>) => { calls.push([name, args]); return base as T; });
  await client.points();
  await client.points({ created_at: "2026-12-01T10:00:00Z", order_id: "o-9" });
  assert.deepEqual(calls, [
    ["supervisor_points", { p_before: null, p_before_id: null, p_limit: 30 }],
    ["supervisor_points", { p_before: "2026-12-01T10:00:00Z", p_before_id: "o-9", p_limit: 30 }],
  ]);
});

test("«حسابي» opens «نقاطي ومستواي», and the screen is honest about redeeming and pages to her first sale", () => {
  assert.match(account, /testID="points-entry"/);
  assert.match(account, /openPoints/);
  assert.match(app, /screen\.k === "points" && <PointsScreen/);
  assert.match(screen, /supervisor\.points\(last\)/, "the next page reads after the last row on screen");
  assert.match(screen, /استبدال النقاط بالجوائز غير متاح لحساب المشرفة بعد/);
  assert.match(screen, /testID="points-more"/);
  assert.match(screen, /RankBadge/, "the same tier symbol as the club");
});
