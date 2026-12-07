import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boxesWord, packAfter, packBlock, packDone, packLimit, packPairs, packPreview, pairRow, sachetLine, sachetMark, sachetsWord, saleOpensBox, validPack, type PackState,
} from "../src/domain/packs.ts";
import { movementIcon, movementNote, movementTitle, type StockMovement, type StockRow } from "../src/domain/stock.ts";

// captain_stock_page / captain_pack_state since 20261207040000: a box and its sachets as one pair in his warehouse.
const pack = (patch: Partial<PackState> = {}): PackState => ({
  warehouse_id: "w1", size: 10,
  box: { id: "box", name: "شاي الأعشاب علبة", on_hand: 3, free: 3 },
  sachet: { id: "sachet", name: "شاي الأعشاب ظرف", on_hand: 0, free: 0 },
  can_open: 3, can_assemble: 0, ...patch,
});
const row = (id: string, patch: Partial<StockRow> = {}): StockRow => ({
  product_id: id, name: "منتج " + id, on_hand: 5, reserved: 0, available: 5, state: "ok", ...patch,
});

test("a pack object is trusted only with both sides and whole numbers", () => {
  assert.equal(validPack(pack()), true);
  assert.equal(validPack({ ...pack(), box: null }), false);
  assert.equal(validPack({ ...pack(), size: 1 }), false);
  assert.equal(validPack({ ...pack(), can_open: "3" }), false);
  assert.equal(validPack(null), false);
});

test("Arabic counts: boxes and sachets", () => {
  assert.equal(boxesWord(0), "0 علبة");
  assert.equal(boxesWord(1), "1 علبة");
  assert.equal(boxesWord(2), "2 علبة");
  assert.equal(boxesWord(3), "3 علب");
  assert.equal(boxesWord(10), "10 علب");
  assert.equal(boxesWord(11), "11 علبة");
  assert.equal(sachetsWord(1), "1 ظرف");
  assert.equal(sachetsWord(8), "8 ظروف");
  assert.equal(sachetsWord(20), "20 ظرفاً");
  assert.equal(sachetsWord(100), "100 ظرف");
  assert.equal(sachetsWord(103), "103 ظروف");
  assert.equal(sachetsWord(115), "115 ظرفاً");
});

test("the preview counts what will be on hand after opening or assembling", () => {
  assert.deepEqual(packAfter(pack(), "open", 1), { boxes: 2, sachets: 10 });
  assert.equal(packPreview(pack(), "open", 1), "بعد التفكيك: 2 علبة، 10 ظروف");
  assert.equal(packPreview(pack({ box: { id: "box", name: "b", on_hand: 3, free: 3 }, sachet: { id: "sachet", name: "s", on_hand: 10, free: 10 } }), "open", 1),
    "بعد التفكيك: 2 علبة، 20 ظرفاً");
  const loose = pack({ box: { id: "box", name: "b", on_hand: 1, free: 1 }, sachet: { id: "sachet", name: "s", on_hand: 25, free: 23 }, can_open: 1, can_assemble: 2 });
  assert.deepEqual(packAfter(loose, "assemble", 2), { boxes: 3, sachets: 5 });
  assert.equal(packPreview(loose, "assemble", 2), "بعد التجميع: 3 علب، 5 ظروف");
});

test("how many boxes can be chosen, and why an action is off", () => {
  assert.equal(packLimit(pack(), "open"), 3);
  assert.equal(packLimit(pack(), "assemble"), 0);
  assert.equal(packLimit(pack({ can_open: 4000 }), "open"), 1000, "the server takes 1 to 1000 boxes at a time");
  assert.equal(packBlock(pack(), "open"), "");
  assert.equal(packBlock(pack({ box: { id: "box", name: "b", on_hand: 0, free: 0 }, can_open: 0 }), "open"), "لا علب مغلقة في مستودعك");
  assert.equal(packBlock(pack({ box: { id: "box", name: "b", on_hand: 2, free: 0 }, can_open: 0 }), "open"), "العلب المغلقة كلها محجوزة لطلبات");
  assert.equal(packBlock(pack({ sachet: { id: "sachet", name: "s", on_hand: 9, free: 8 } }), "assemble"),
    "تحتاج العلبة 10 ظروف حرة، والمتاح الآن 8 ظروف");
  assert.equal(packBlock(pack(), "assemble"), "لا ظروف مفتوحة حرة لتجميعها");
});

test("after an action: what changed, in one sentence", () => {
  const after = pack({ box: { id: "box", name: "b", on_hand: 1, free: 1 }, sachet: { id: "sachet", name: "s", on_hand: 20, free: 20 }, can_open: 1, can_assemble: 2 });
  assert.equal(packDone(after, "open", 2), "فُكّكت 2 علبة · صار عندك 1 علبة و20 ظرفاً");
  assert.equal(packDone(after, "assemble", 1), "جُمّعت 1 علبة · صار عندك 1 علبة و20 ظرفاً");
});

test("the stock list shows a box and its sachets as one pair, where the first of them stood", () => {
  const p = pack();
  const rows = [row("a"), row("sachet", { pack: { ...p, role: "sachet" } } as never), row("b"), row("box", { pack: { ...p, role: "box" } } as never), row("c")];
  const items = packPairs(rows);
  assert.deepEqual(items.map((i) => i.kind === "pair" ? "pair:" + i.key : i.row.product_id), ["a", "pair:sachet", "b", "c"]);
  const pair = items[1];
  assert.ok(pair.kind === "pair");
  assert.equal(pair.box?.product_id, "box");
  assert.equal(pair.sachet?.product_id, "sachet");
  // A pair with one row on this page still shows both sides from the pack object.
  const alone = packPairs([row("box", { pack: { ...p, role: "box" } } as never)]);
  assert.ok(alone[0].kind === "pair" && !alone[0].sachet);
  // A malformed pack is a plain row.
  assert.equal(packPairs([row("x", { pack: { role: "box" } } as never)])[0].kind, "row");
});

test("a side of the pair opens as a stock row, even when that row is on another page", () => {
  const r = pairRow(pack({ sachet: { id: "sachet", name: "شاي ظرف", on_hand: 6, free: 4 } }), "sachet", 3);
  assert.deepEqual({ id: r.product_id, name: r.name, on: r.on_hand, held: r.reserved, free: r.available, state: r.state },
    { id: "sachet", name: "شاي ظرف", on: 6, held: 2, free: 4, state: "ok" });
  assert.equal(pairRow(pack(), "sachet", 3).state, "out");
});

test("the movements of opening and assembling have their own names", () => {
  const m = (kind: string, qty: number): StockMovement => ({ id: "m", kind, qty, qty_before: 0, qty_after: qty, created_at: "2026-12-07T10:00:00Z" });
  assert.equal(movementTitle(m("unpack", 10)), "تفكيك");
  assert.equal(movementTitle(m("unpack", -1)), "تفكيك");
  assert.equal(movementTitle(m("pack", 1)), "تجميع");
  assert.equal(movementIcon(m("unpack", 10)), "unpack");
  assert.equal(movementIcon(m("pack", -10)), "pack");
  // The server's default note repeats the name: said once.
  assert.equal(movementNote({ ...m("unpack", 10), note: "تفكيك" }), null);
  assert.equal(movementNote({ ...m("unpack", 10), note: "فتح علبة تلقائياً للطلب #12" }), "فتح علبة تلقائياً للطلب #12");
  assert.equal(movementNote({ ...m("unpack", 10), note: "ملاحظة", order_no: 12 }), null, "a reference already says where it came from");
});

test("the private sale says when a sachet will be opened from a box", () => {
  const catalog = [{ id: "box", available: 2 }, { id: "sachet", available: 23, pack: { box_id: "box", size: 10 } }, { id: "plain", available: 4 }];
  // 23 available = 3 open sachets + 2 boxes × 10.
  assert.equal(saleOpensBox(catalog[1], catalog, 3), false);
  assert.equal(saleOpensBox(catalog[1], catalog, 4), true);
  assert.equal(saleOpensBox(catalog[2], catalog, 4), false);
  assert.equal(saleOpensBox({ id: "sachet", available: 5, pack: { box_id: "missing", size: 10 } }, catalog, 4), false, "without its box in the list, nothing is said");
});

test("an order line names a sachet with the size of its box, and nothing for any other product", () => {
  assert.equal(sachetLine({ pack_of: "box", pack_size: 10 }), "ظرف · العلبة فيها 10 ظروف");
  assert.equal(sachetLine({ pack_of: "box", pack_size: 12 }), "ظرف · العلبة فيها 12 ظرفاً");
  assert.equal(sachetLine({ pack_of: null, pack_size: null }), "");
  assert.equal(sachetLine({}), "", "an older read without the fields");
  assert.equal(sachetLine(undefined), "");
  assert.equal(sachetLine({ pack_of: "box", pack_size: 1 }), "", "a box holds two sachets at least");
  assert.deepEqual([sachetMark({ pack_of: "box", pack_size: 10 }), sachetMark({ pack_of: null })], [" (ظرف)", ""]);
});
