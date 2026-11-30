import { test } from "node:test";
import assert from "node:assert/strict";
import { readOrderTracking, visibleTracking, trackingPresentation, trackingLifetime } from "../src/live/storefront/orderTracking.ts";
import { trackingDestination } from "../src/live/storefront/notificationDestination.ts";
import { readStorefrontOptions } from "../src/live/storefront/preferences.ts";
import { decodeHomeLayout } from "../src/live/storefront/personalHome.ts";
const now = Date.now();
const row = { id: "00112233-4455-4677-8899-aabbccddeeff", order_no: 42, status: "in_delivery" as const,
  revision: 4, updated_at: new Date(now).toISOString(), started: true, profit: 2500, profit_recorded: false };
test("tracking rejects corrupt snapshots and duplicate older revisions", () => {
  const rows = readOrderTracking([row, { ...row, revision: 2 }, { ...row, id: "bad" }, { ...row, status: "arrived" }, { ...row, revision: -1 }, { ...row, profit: Infinity }]);
  assert.deepEqual(rows, [row]);
});
test("only actual delivery journeys show; recent terminal results expire and active orders remain", () => {
  assert.equal(visibleTracking([{ ...row, started: false }], now).length, 0);
  assert.equal(visibleTracking([{ ...row, status: "delivered", updated_at: new Date(now - trackingLifetime).toISOString() }],now).length,0);
  assert.equal(visibleTracking([{ ...row, updated_at: new Date(now - trackingLifetime*2).toISOString() }],now).length,1);
  assert.equal(trackingPresentation({ ...row, status: "no_answer" }).success,false);
  assert.equal(trackingPresentation({ ...row, status: "returned" }).success,false);
  assert.equal(trackingPresentation({ ...row, status: "delivered", profit_recorded: true }).detail,"ربحك المُسجّل لهذا الطلب");
});
test("the delivery card belongs to announcement preferences and preserves an explicit hidden setting", () => {
  assert.deepEqual(decodeHomeLayout(null).cards,["tracking"]);
  assert.deepEqual(decodeHomeLayout({cards:[]}).cards,[]);
  assert.deepEqual(decodeHomeLayout({cards:["balance","tracking","tracking","unknown"]}).cards,["balance","tracking"]);
  assert.equal(readStorefrontOptions().trackingProfit,false);
  assert.equal(readStorefrontOptions({liveTracking:false}).liveTracking,false);
});
test("native tracking links keep binding validation and accept only an internal marketer destination", () => {
  assert.deepEqual(trackingDestination(`naturecare-marketer://tracking?binding=b1&order=${row.id}`),{binding:"b1",destination:{kind:"order",id:row.id}});
  assert.equal(trackingDestination(`https://evil.test/tracking?binding=b1&order=${row.id}`),null);
  assert.equal(trackingDestination(`naturecare-marketer://tracking?order=${row.id}`),null);
  assert.equal(trackingDestination("naturecare-marketer://tracking?binding=b1&destination=/captain?order=bad"),null);
});
