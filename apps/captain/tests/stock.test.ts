import { test } from "node:test";
import assert from "node:assert/strict";
import {
  localStockPage, looksLikeBarcode, productRow, narrowRows, movementReference, movementTitle, normalizeBarcode, shortOf, signedQty, validBarcode, validStockPage,
} from "../src/domain/stock.ts";
import type { Stock } from "../src/domain/types.ts";

const item = (name: string, qty: number, extra: Partial<Stock> = {}): Stock => ({ product_id: name, qty, products: { name }, reserved: 0, ...extra });
const stock: Stock[] = [
  item("زيت الأرغان", 2, { category: "الزيوت", barcode: "6291041500213" }),
  item("كريم الورد", 12, { category: "العناية", reserved: 3 }),
  item("صابون الزيتون", 0),
  item("زيت اللوز", 20, { category: "الزيوت" }),
];

test("the snapshot answers like the server: counts, order, categories", () => {
  const p = localStockPage(stock, 3);
  assert.equal(p.total, 4);
  assert.deepEqual(p.counts, { all: 4, low: 1, out: 1, reserved: 1 });
  assert.deepEqual(p.rows.map((r) => r.name), ["صابون الزيتون", "زيت الأرغان", "زيت اللوز", "كريم الورد"], "out, then low, then by name");
  assert.deepEqual(p.categories.map((c) => [c.name, c.total]), [["الزيوت", 2], ["العناية", 1], [null, 1]]);
  assert.equal(p.groups, null);
  const rose = p.rows.find((r) => r.name === "كريم الورد")!;
  assert.deepEqual([rose.on_hand, rose.reserved, rose.available, rose.state], [12, 3, 9, "ok"]);
});

test("search by name or typed code, filters, grouping and paging", () => {
  assert.deepEqual(localStockPage(stock, 3, { search: "زيت" }).rows.map((r) => r.name), ["صابون الزيتون", "زيت الأرغان", "زيت اللوز"]);
  assert.deepEqual(localStockPage(stock, 3, { search: "٦٢٩١٠" }).rows.map((r) => r.name), ["زيت الأرغان"]);
  assert.deepEqual(localStockPage(stock, 3, { state: "reserved" }).rows.map((r) => r.name), ["كريم الورد"]);
  assert.deepEqual(localStockPage(stock, 3, { category: "none" }).rows.map((r) => r.name), ["صابون الزيتون"]);
  const grouped = localStockPage(stock, 3, { grouped: true });
  assert.deepEqual(grouped.rows.map((r) => r.category), ["الزيوت", "الزيوت", "العناية", null]);
  assert.deepEqual(grouped.groups!.map((g) => [g.name, g.total, g.attention]), [["الزيوت", 2, 1], ["العناية", 1, 0], [null, 1, 1]]);
  const paged = localStockPage(stock, 3, {}, 0, 2);
  assert.deepEqual([paged.rows.length, paged.total], [2, 4]);
  assert.equal(localStockPage(stock, 3, { search: "زيت", category: "الزيوت" }).counts.all, 2, "counts follow search and category");
  assert.equal(localStockPage(stock, 3, { category: "00000000-0000-4000-8000-000000000007" }).total, 4, "an unknown category filters nothing");
});

test("a product another page names is read from his own stock, and one that is not in it is not with him", () => {
  const oil = stock[0], found = productRow(stock, 3, { id: oil.product_id!, name: "اسم آخر", category: "تصنيف", image: "x.webp" });
  assert.deepEqual([found.name, found.on_hand, found.reserved], [oil.products.name, oil.qty, oil.reserved ?? 0], "his stock's own name and numbers");
  assert.equal(found.category, oil.category ?? "تصنيف", "what his stock does not say is taken from the page that named it");
  assert.equal(found.image, oil.image ?? "x.webp");
  const none = productRow(stock, 3, { id: "nowhere", name: "كريم", barcode: "6291", category: null, image: null });
  assert.deepEqual([none.product_id, none.name, none.on_hand, none.available, none.reserved, none.state, none.barcode], ["nowhere", "كريم", 0, 0, 0, "out", "6291"]);
});
test("a scanned barcode finds its product exactly, or nothing", () => {
  const hit = localStockPage(stock, 3, { barcode: " ٦٢٩١٠٤١٥٠٠٢١٣ " });
  assert.deepEqual([hit.rows.map((r) => r.name), hit.match], [["زيت الأرغان"], { id: "زيت الأرغان", name: "زيت الأرغان" }]);
  const miss = localStockPage(stock, 3, { barcode: "629104" });
  assert.deepEqual([miss.total, miss.match], [0, null], "a partial scan is not a match");
});

test("barcodes are normalised and validated like the server", () => {
  assert.equal(normalizeBarcode(" ٦٢٩ ١۰٤ "), "629104");
  assert.ok(validBarcode("6291041500213"));
  assert.ok(validBarcode("ARG-0042"));
  assert.ok(!validBarcode("12"));
  assert.ok(!validBarcode("<script>"));
  assert.ok(looksLikeBarcode("٦٢٩١٠٤"));
  assert.ok(!looksLikeBarcode("زيت"));
});

test("server pages are trusted only with the expected shape", () => {
  assert.ok(validStockPage(localStockPage(stock, 3)));
  assert.ok(!validStockPage([]));
  assert.ok(!validStockPage({ schema: 2, rows: [] }));
  assert.ok(!validStockPage(null));
});

test("movements read in the captain's words with the paper behind them", () => {
  const base = { id: "m", qty: -3, qty_before: 10, qty_after: 7, created_at: "2026-12-01T10:00:00Z" };
  assert.equal(movementTitle({ ...base, kind: "sale" }), "تسليم طلب");
  assert.equal(movementReference({ ...base, kind: "sale", order_no: 1234 }), "طلب #1234");
  assert.equal(movementTitle({ ...base, kind: "invoice", qty: 5 }), "فاتورة منتجات");
  assert.equal(movementReference({ ...base, kind: "invoice", invoice_no: 81 }), "فاتورة #81");
  assert.equal(movementTitle({ ...base, kind: "transfer_in", qty: 4, peer_no: 7 }), "استلام من كابتن");
  assert.equal(movementReference({ ...base, kind: "transfer_in", peer_no: 7, peer_name: "نور" }), "مناقلة #7 · نور");
  assert.equal(movementTitle({ ...base, kind: "transfer_in", qty: 4, transfer_no: 42 }), "مناقلة واردة");
  assert.equal(movementReference({ ...base, kind: "adjust" }), null);
  assert.equal(signedQty(4), "+4");
  assert.equal(signedQty(-3), "−3");
});

test("rows already shown are narrowed to a new filter at once", () => {
  const rows = localStockPage(stock, 3).rows;
  assert.deepEqual(narrowRows(rows, { state: "low" }).map((r) => r.name), ["زيت الأرغان"]);
  assert.deepEqual(narrowRows(rows, { category: "الزيوت", search: "اللوز" }).map((r) => r.name), ["زيت اللوز"]);
  assert.deepEqual(narrowRows(rows, { grouped: true }).map((r) => r.category), ["الزيوت", "الزيوت", "العناية", null]);
});

test("what he ran out of and what is about to end are named in the order of his stock", () => {
  assert.deepEqual(shortOf(stock, 3), { out: ["صابون الزيتون"], low: ["زيت الأرغان"] });
  assert.deepEqual(shortOf([item("ب", 1), item("أ", 4, { reserved: 4 }), item("ج", 0)], 3), { out: ["أ", "ج"], low: ["ب"] }, "what is all promised cannot be given either");
  assert.deepEqual(shortOf([], 3), { out: [], low: [] });
});
