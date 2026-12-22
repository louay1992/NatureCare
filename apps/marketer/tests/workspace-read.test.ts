// Review of PR 2: App's reads for one reload run through readWorkspace (workspaceSync.ts), the very code App calls, with
// stub services that count the calls. It decides whether a light sync keeps the catalogue already confirmed, reads the
// first page of orders or the full history, and, for a notification about an order the first page does not hold, reads
// the full history so that order never opens with its old status.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { ORDERS_FULL_EVERY, SYNC_INTERVAL, pageCovers, readWorkspace, type SyncCursors } from "../src/live/workspaceSync.ts";
import type { WorkspaceReloadOptions } from "../src/live/workspaceLoad.ts";
import type { Order } from "../src/live/model.ts";

const MIN = 60_000;
const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const at = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * MIN).toISOString().replace("Z", "+00:00");
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const order = (n: number, status = "pending"): Order => ({ id: id(n), order_no: 1000 + n, status, customer_name: "زبونة " + n, customer_address: "دمشق",
  customer_phone: "0933000000", created_at: at(n), delivery_fee: 5000, total: 90000, assignment_reason: null, items: [] });
type Catalog = { products: string[]; read: number };

/** App's loadWorkspace around readWorkspace: the session check and profile, then the parts, landing as App's load() does. */
function app(count = 650, pageSize = 300) {
  const calls: string[] = [];
  let server = Array.from({ length: count }, (_, i) => order(count - i)); // newest first
  let catalogues = 0;
  let held: Catalog | undefined;
  let cursors: SyncCursors = {};
  let shown = { catalog: false, orders: false };
  let confirmed: { catalog?: Catalog; orders?: Order[] } = {};
  const landed: string[] = [];
  const source = {
    // A light sync is the catalogue delta (catalogue_sync with her cursor): nothing changed on the server, so the very
    // catalogue she holds comes back. Any other reload also runs the sync, named here as the explicit read.
    catalog: async (light?: boolean) => {
      if (light && held) { calls.push("catalogue_sync(light)"); return held; }
      calls.push("commerce_catalog");
      return (held = { products: ["p1"], read: ++catalogues });
    },
    orders: async () => { calls.push("marketer_order_window(all)"); return server.map((o) => ({ ...o })); },
    orderPage: async () => { calls.push("marketer_order_window(first)"); return { rows: server.slice(0, pageSize).map((o) => ({ ...o })), complete: server.length <= pageSize }; },
  };
  const land = {
    catalog: (fetch: () => Promise<Catalog>) => fetch().then((value) => { landed.push("catalog"); confirmed = { ...confirmed, catalog: value }; return value; }),
    orders: (fetch: () => Promise<Order[]>) => fetch().then((value) => { landed.push("orders"); confirmed = { ...confirmed, orders: value }; return value; }),
  };
  return {
    calls, landed, count: (name: string) => calls.filter((c) => c === name).length,
    get orders() { return confirmed.orders ?? []; },
    get catalog() { return confirmed.catalog; },
    get cursors() { return cursors; },
    change(n: number, status: string) { server = server.map((o) => (o.id === id(n) ? { ...o, status } : o)); },
    async sync(now: number, request: WorkspaceReloadOptions = {}) {
      calls.push("marketer_session_check", "staff_my_profile");
      const result = await readWorkspace(request, { cursors, shown, confirmed: () => confirmed }, source, land, now);
      cursors = result.cursors(cursors);
      if (result.catalog.status === "fulfilled" && result.orders.status === "fulfilled") shown = { catalog: true, orders: true };
      return result;
    },
  };
}

test("a light sync asks only the catalogue delta and keeps the confirmed catalogue object, however long the app stays open", async () => {
  // Owner, 19 December 2026: no periodic full catalogue reload. Eight hours of safety cycles (15 minutes each).
  const s = app();
  await s.sync(0);
  assert.equal(s.count("commerce_catalog"), 1, "first entry reads it");
  const first = s.catalog;
  s.landed.length = 0;
  const cycle = SYNC_INTERVAL.base, end = 8 * 60 * MIN;
  for (let t = cycle; t <= end; t += cycle) {
    const result = await s.sync(t, { light: true, keepSnapshot: true, background: true });
    assert.equal(result.catalog.status === "fulfilled" && result.catalog.value, first, "the kept catalogue is the confirmed object");
  }
  assert.equal(s.count("commerce_catalog"), 1);
  assert.equal(s.count("catalogue_sync(light)"), end / cycle, "one tiny delta per safety cycle (catalogue-delta spec §10.3)");
  assert.equal(s.count("marketer_order_window(all)"), 1 + end / ORDERS_FULL_EVERY, "first entry and the hourly full re-read");
  assert.equal(s.count("marketer_order_window(first)"), end / cycle - end / ORDERS_FULL_EVERY);
  assert.equal("catalogueAt" in s.cursors, false, "the catalogue has no cursor: nothing reads it on a clock");
  assert.equal(s.cursors.ordersAt, end);
});

test("pull to refresh and an offer boundary each trigger exactly one catalogue call; nothing else does", async () => {
  const s = app();
  await s.sync(0);
  for (let t = MIN; t <= 120 * MIN; t += MIN) await s.sync(t, { light: true });
  assert.equal(s.count("commerce_catalog"), 1, "two hours of light syncs never read it whole");
  assert.equal(s.count("catalogue_sync(light)"), 120, "each light sync asks the delta");
  await s.sync(121 * MIN, { keepSnapshot: true });
  assert.equal(s.count("commerce_catalog"), 2, "pull to refresh");
  await s.sync(122 * MIN, { light: true });
  assert.equal(s.count("commerce_catalog"), 2);
  await s.sync(123 * MIN, { light: true, catalogue: true });
  assert.equal(s.count("commerce_catalog"), 3, "an offer boundary");
  await s.sync(124 * MIN, { light: true });
  assert.equal(s.count("commerce_catalog"), 3);
});

test("a failed catalogue read keeps its cursor (its region offers «إعادة المحاولة»)", async () => {
  const failing = app();
  await failing.sync(0);
  // Simulated through a pull whose catalogue fails: the orders' cursor still moves, and the catalogue has none.
  const result = await readWorkspace({ keepSnapshot: true }, { cursors: failing.cursors, shown: { catalog: true, orders: true }, confirmed: () => ({ catalog: failing.catalog, orders: failing.orders }) },
    { catalog: () => Promise.reject(new Error("offline")), orders: async () => [], orderPage: async () => ({ rows: [], complete: true }) },
    { catalog: (f) => f(), orders: (f) => f() }, 5 * MIN);
  assert.equal(result.catalog.status, "rejected");
  assert.equal("catalogueAt" in result.cursors(failing.cursors), false);
  assert.equal(result.cursors(failing.cursors).ordersAt, 5 * MIN, "the orders arrived in full");
});

test("an order notification inside the first page reads that page only", async () => {
  const s = app();
  await s.sync(0);
  s.change(640, "in_delivery"); // among the newest 300
  const calls = s.calls.length;
  await s.sync(MIN, { light: true, order: id(640) });
  assert.deepEqual(s.calls.slice(calls), ["marketer_session_check", "staff_my_profile", "catalogue_sync(light)", "marketer_order_window(first)"]);
  assert.equal(s.orders.find((o) => o.id === id(640))?.status, "in_delivery");
});

test("an order notification about an order behind the first page reads the full history at once", async () => {
  const s = app();
  await s.sync(0);
  s.change(20, "returned"); // an old order, on the third page
  const calls = s.calls.length;
  await s.sync(MIN, { light: true, order: id(20) });
  assert.deepEqual(s.calls.slice(calls), ["marketer_session_check", "staff_my_profile", "catalogue_sync(light)", "marketer_order_window(first)", "marketer_order_window(all)"]);
  assert.equal(s.orders.find((o) => o.id === id(20))?.status, "returned", "the order opens with its new status, not after 10 minutes");
  assert.equal(s.orders.length, 650);
  assert.equal(s.cursors.ordersAt, MIN, "a full read moves the full-history cursor");
  // A plain light sync after it reads the first page only again.
  await s.sync(2 * MIN, { light: true });
  assert.equal(s.calls.at(-1), "marketer_order_window(first)");
});

test("pageCovers: a complete page, no order named, or the order in the page", () => {
  const rows = [order(3), order(2)];
  assert.equal(pageCovers({ rows, complete: false }, undefined), true);
  assert.equal(pageCovers({ rows, complete: false }, id(2)), true);
  assert.equal(pageCovers({ rows, complete: false }, id(1)), false);
  assert.equal(pageCovers({ rows, complete: true }, id(1)), true, "a complete page is her whole list: an order missing from it is gone");
  // A short history: no second read even for a notification.
  return (async () => {
    const s = app(40);
    await s.sync(0);
    await s.sync(MIN, { light: true, order: id(999) });
    assert.equal(s.count("marketer_order_window(all)"), 1);
  })();
});

test("App runs readWorkspace and Shell names the order of an order notification", () => {
  const app = read("live/App.tsx");
  const body = app.slice(app.indexOf("const loadWorkspace = useCallback("), app.indexOf("const reload = useCallback("));
  assert.ok(body.includes("await readWorkspace(options,"), "App's reads are readWorkspace's");
  assert.ok(!body.includes("service.orderPage(signal).then("), "no second copy of the decision in App");
  const shell = read("live/Shell.tsx");
  const follow = shell.slice(shell.indexOf("const followNotification = useCallback("), shell.indexOf("// A tapped notification opens its order"));
  assert.match(follow, /syncRef\.current\(\{ lanes: others, order, background: !order, only: true \}\)/);
});
