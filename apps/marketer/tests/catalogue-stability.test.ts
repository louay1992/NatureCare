import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { productRowKey, renderProductRow, isSnapshot, pageSize, readPages, snapshotQueue, visibleRows, writePages } from "../src/live/cataloguePages.ts";
import { availabilityAge, retryDelay } from "../src/live/storefront/availabilityRefresh.ts";

const products = Array.from({ length: 5200 }, (_, i) => ({
  id: String(i),
  name: "منتج " + i,
  description: "وصف".repeat(150),
}));
const orders = products.slice(0, 161).map(({ id }) => ({ id }));

test("5,200 items, orders and availability survive paged storage without ever committing a partial index", async () => {
  for (const [key, value] of [
    [
      "workspace.user",
      {
        at: 314,
        sessionId: "test",
        snapshot: { profile: { name: "اختبار" }, catalog: { products, categories: [] }, orders },
      },
    ],
    [
      "availability.catalogue",
      { checked_at: "today", products: Object.fromEntries(products.map(({ id }) => [id, { state: "out" }])) },
    ],
  ] as const) {
    const data = new Map<string, string>();
    const read = async (id: string) => JSON.parse(data.get(id) ?? "null");
    await writePages(key, value, async (id, part) => {
      if (id !== "index") assert.ok(Array.isArray(part) && part.length <= pageSize);
      data.set(id, JSON.stringify(part));
    });
    assert.equal(Array.from(data.keys()).pop(), "index");
    assert.ok(data.get("index")!.length < 500);
    assert.deepEqual(await readPages(key, read), value);
    data.delete("0-" + pageSize);
    await assert.rejects(readPages(key, read), /snapshot_page/);
    await assert.rejects(
      writePages(key, value, async (id) => {
        assert.notEqual(id, "index");
        if (id === "0-80") throw new Error("storage full");
      }),
      /storage full/,
    );
  }
  assert.ok(isSnapshot("workspace.user") && isSnapshot("availability.catalogue"));
  for (const key of ["cart", "outbox", "draft", "session", "payment", "otp", "availability.place"])
    assert.equal(isSnapshot(key), false);
});

test("logout cancels old writes at a page boundary, then the next session can save", async () => {
  const schedule = snapshotQueue();
  const events: string[] = [];
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const began = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const pending = schedule("a", true, async (current) => {
    entered();
    await gate;
    if (current()) events.push("stale");
    throw Error("cancelled");
  });
  await began;
  const clear = schedule("a", true, async () => {
    events.push("clear");
  });
  await schedule("b", true, async (current) => {
    if (current()) events.push("b");
  });
  release();
  await assert.rejects(pending, /cancelled/);
  await clear;
  await schedule("a", true, async (current) => {
    if (current()) events.push("new");
  });
  assert.deepEqual(events, ["b", "clear", "new"]);
});

test("the last partial row stays reachable after expansion and column changes", () => {
  for (const columns of [1, 2, 3, 4]) {
    assert.equal(visibleRows(products, columns, 72).flat().length, 72);
    assert.deepEqual(visibleRows(products, columns, 5256).flat(), products);
    assert.deepEqual(visibleRows(products.slice(-1), columns, 72).flat(), [products[5199]]);
  }
});

test("a recycled holder left behind when 5,200 search results shrink never draws an absent or stale row", () => {
  for (const columns of [1, 2, 3, 4]) {
    const full = visibleRows(products, columns, 72);
    const single = visibleRows(products.slice(-1), columns, 72);
    const draw = (row: typeof products) => row.map(p => p.id);
    for (const rows of [full, single, [], full]) {
      const keys = new Set<string>();
      for (let index = 0; index < full.length; index++) {
        const row = rows[index];
        keys.add(productRowKey(row, index));
        assert.deepEqual(renderProductRow(row, draw), row ? draw(row) : null);
        if (row) assert.equal(productRowKey(row, index), row[0].id);
      }
      assert.equal(keys.size, full.length);
    }
    assert.equal(renderProductRow([], draw), null);
  }
});

test("label age and bounded retries remain separate from the destination check", () => {
  assert.deepEqual([1, 2, 3, 4, 9].map(retryDelay), [5000, 15000, 30000, 60000, 60000]);
  assert.equal(availabilityAge(undefined, 0), null);
  assert.equal(availabilityAge("invalid", 0), null);
  assert.equal(availabilityAge(new Date(0).toISOString(), 120000), "منذ 2 د");
});

test("only the Expo React host with discarded instance state can install the Android guard", () => {
  const { instrument } = createRequire(import.meta.url)("../plugins/sales-resume.js");
  const source =
    "class MainActivity : ReactActivity() {\n override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(null) }\n}";
  const result = instrument(source);
  assert.equal(instrument(result), result);
  assert.match(result, /super.onSaveInstanceState\(outState\)\s+salesWindow.limitState\(outState\)/);
  assert.match(result, /salesWindow.pause\(\)\s+super.onPause\(\)/);
  assert.throws(() => instrument(source.replace("null", "savedInstanceState")));
  assert.throws(() => instrument(source + "override fun onResume()"));
});
