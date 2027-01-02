import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { liveRowReads, mergeSignalRows } from "../src/services/liveRows.ts";

// Exercise the actual PostgREST query builder, counting requests without a backend.
function fixture(mode: "normal" | "legacy" | "denied" | "foreign" | "malformed" = "normal") {
  const calls: string[] = [], marks: string[][] = [];
  const client = createClient("https://test.invalid", "fake", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      const table = pathname.split("/").pop()!;
      calls.push(table);
      if (table === "order_marks") {
        const { p_orders } = JSON.parse(String(init?.body)) as { p_orders: string[] };
        marks.push(p_orders);
        if (mode === "legacy") return Response.json({ code: "PGRST202" }, { status: 404 });
        return Response.json(p_orders.map(order_id => ({ order_id, duplicate_nos: [Number(order_id) + 10], trusted_customer: order_id === "2" })));
      }
      assert.equal(searchParams.get("captain_id"), "eq.me");
      if (table === "notifications") assert.equal(searchParams.get("audience"), "eq.captain");
      if (table === "orders") assert.match(searchParams.get("select")!, /order_items\(.*products\(/);
      if (mode === "denied") return Response.json({ code: "42501" }, { status: 403 });
      if (mode === "malformed") return Response.json({});
      const filter = searchParams.get("id")!;
      const ids = filter.startsWith("eq.") ? [filter.slice(3)] : filter.slice(4, -1).split(",");
      return Response.json(ids.filter(id => id !== "gone").reverse().map(id => ({
        id, captain_id: mode === "foreign" ? "other" : "me", audience: "captain",
      })));
    } },
  });
  const api = liveRowReads(client, ({ data, error }) => { if (error) throw Error("denied"); return data; });
  return { api, calls, marks };
}

test("ten changed orders use two requests rather than twenty, with the same rows and marks", async () => {
  const ids = Array.from({ length: 10 }, (_, i) => String(i + 1));
  const baseline = fixture(), batch = fixture();
  const individual = await Promise.all(ids.map(id => baseline.api.order(id, "me")));
  const rows = await batch.api.orderRows(ids, "me");
  assert.deepEqual(rows, individual);
  assert.equal(rows[1]?.trusted_customer, true);
  assert.deepEqual(rows[1]?.duplicates, [{ order_no: 12 }]);
  assert.equal(baseline.calls.length, 20);
  assert.deepEqual(batch.calls, ["orders", "order_marks"]);
  assert.deepEqual(batch.marks, [ids]);
});

test("reassigned orders occupy a null slot and do not request marks, including a fully empty batch", async () => {
  const { api, calls, marks } = fixture("legacy");
  assert.deepEqual(await api.orderRows([], "me"), []);
  assert.deepEqual(calls, []);
  assert.deepEqual(await api.orderRows(["gone"], "me"), [null]);
  assert.deepEqual(calls, ["orders"]);
  const rows = await api.orderRows(["2", "gone", "1", "2"], "me");
  assert.deepEqual(rows.map(row => row?.id), ["2", undefined, "1", "2"]);
  assert.deepEqual(marks, [["2", "1"]]);
  assert.equal(rows[0]?.trusted_customer, undefined);
});

test("one filtered request per kind, same update order as individual signals and the same history cap", async () => {
  const { api, calls } = fixture();
  const ids = ["1", "gone", "2", "3"];
  const payments = await api.paymentRows(ids, "me");
  const prices = await api.priceRows(ids, "me");
  const notices = await api.noticeRows(ids, "me");
  assert.deepEqual(calls, ["captain_payments", "price_requests", "notifications"]);
  for (const rows of [payments, prices, notices]) {
    assert.deepEqual(rows.map(row => row?.id), ["1", undefined, "2", "3"]);
    const merged = mergeSignalRows<{ id: string }>([{ id: "gone" }, { id: "2" }, { id: "4" }], ids, rows, 3);
    assert.deepEqual(merged.map(row => row.id), ["3", "1", "2"]);
  }
});

test("a failed, malformed or foreign read cannot delete rows or trigger extra requests", async () => {
  for (const mode of ["denied", "malformed", "foreign"] as const) {
    const { api, calls } = fixture(mode);
    await assert.rejects(api.orderRows(["1", "2"], "me"));
    assert.deepEqual(calls, ["orders"]);
  }
});
