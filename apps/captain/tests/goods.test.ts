import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { countAr } from "../src/domain/arabic.ts";
import { KINDS, KINDS_OF, PIECES_OF, kindsIn, countHeadline, countSplit, foundIn, gapWord, goodsBits, goodsLead, goodsTone, needGroups, dayWord, inAndOut, moveSays, monthDays, monthName, packVerdict, pickDay, shiftMonth } from "../src/domain/goods.ts";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";
import type { PackState } from "../src/domain/packs.ts";
import type { StockRow } from "../src/domain/stock.ts";

const row = (name: string, on_hand: number, reserved: number, state: StockRow["state"]): StockRow =>
  ({ product_id: name, name, on_hand, reserved, available: Math.max(0, on_hand - reserved), state });

test("kinds and pieces agree with their number, also after a verb", () => {
  assert.deepEqual([1, 2, 3, 11].map((n) => countAr(n, KINDS)), ["صنف واحد", "صنفان", "3 أصناف", "11 صنفاً"]);
  assert.deepEqual([1, 2, 5, 20].map((n) => countAr(n, KINDS_OF)), ["صنفاً واحداً", "صنفين", "5 أصناف", "20 صنفاً"]);
  assert.deepEqual([1, 2, 5].map(kindsIn), ["صنف واحد", "صنفين", "5 أصناف"]);
  assert.deepEqual([1, 2, 7, 12].map((n) => countAr(n, PIECES_OF)), ["قطعة واحدة", "قطعتين", "7 قطع", "12 قطعة"]);
});

test("a product stands in one of four ways: a promised piece is not a piece he may give", () => {
  assert.equal(goodsTone(row("أ", 0, 0, "out")), "gone");
  assert.equal(goodsTone(row("ب", 3, 3, "out")), "held", "with him, and none of it may be given");
  assert.equal(goodsTone(row("ج", 4, 2, "low")), "low");
  assert.equal(goodsTone(row("د", 12, 3, "ok")), "ok");
});

test("a row says why it is where it is, once: what the list already says is left out", () => {
  const texts = (r: StockRow, said?: boolean) => goodsBits(r, { said }).map((bit) => bit.text);
  assert.deepEqual(texts(row("أ", 0, 0, "out")), ["نفد من عندك"]);
  assert.deepEqual(texts(row("ب", 3, 3, "out")), ["كلها محجوزة"]);
  assert.deepEqual(texts(row("ج", 4, 2, "low")), ["قارب على النفاد", "2 محجوزة"]);
  assert.deepEqual(texts(row("ج", 4, 2, "low"), true), ["2 محجوزة"], "under «قارب على النفاد» the row does not repeat it");
  assert.deepEqual(texts(row("د", 12, 0, "ok")), []);
});

test("the page of a product begins with one sentence that is true of its numbers", () => {
  assert.deepEqual(goodsLead(row("أ", 0, 0, "out"), 3), { word: "نفد من عندك", note: "لا قطعة في مستودعك", bad: true });
  assert.deepEqual(goodsLead(row("ب", 3, 3, "out"), 3), { word: "معك، لكن كلها محجوزة", note: "و3 قطع محجوزة", bad: true });
  assert.deepEqual(goodsLead(row("ج", 4, 2, "low"), 3), { word: "متاح لك الآن", note: "قارب على النفاد، ننبّهك عند 3", bad: false });
  assert.deepEqual(goodsLead(row("د", 12, 1, "ok"), 3), { word: "متاح لك الآن", note: "وقطعة واحدة محجوزة", bad: false });
  assert.deepEqual(goodsLead(row("هـ", 12, 0, "ok"), 3), { word: "كلها متاحة لك", note: "لا حجز على شيء منها", bad: false });
});

test("the list by need is cut where what the rows share changes, and what has none is not named", () => {
  const rows = [row("أ", 0, 0, "out"), row("ب", 3, 3, "out"), row("ج", 2, 0, "low"), row("د", 9, 0, "ok"), row("هـ", 8, 0, "ok")];
  assert.deepEqual(needGroups(rows).map((g) => [g.key, g.rows.map((r) => r.name)]), [["none", ["أ", "ب"]], ["low", ["ج"]], ["ok", ["د", "هـ"]]]);
  assert.deepEqual(needGroups([]), []);
});

test("a kind whose stock changed under him joins the part it belongs to: no part is named twice", () => {
  const rows = [row("أ", 2, 0, "low"), row("ب", 9, 0, "ok"), row("ج", 1, 0, "low"), row("د", 0, 0, "out"), row("هـ", 7, 0, "ok")];
  assert.deepEqual(needGroups(rows).map((g) => [g.key, g.rows.map((r) => r.name)]), [["none", ["د"]], ["low", ["أ", "ج"]], ["ok", ["ب", "هـ"]]]);
});

test("a count is split into what differs, what agrees and what he has not counted", () => {
  const rows = [row("أ", 5, 0, "ok"), row("ب", 3, 0, "low"), row("ج", 2, 0, "low"), row("د", 0, 0, "out")];
  assert.deepEqual(countSplit(rows, { 0: 5, 1: 2, 3: 1 }), { gap: [1, 3], same: [0], left: [2], counted: 3 });
  assert.equal(gapWord(-1), "ناقص 1");
  assert.equal(gapWord(2), "زائد 2");
  assert.equal(gapWord(0), "مطابق");
  assert.deepEqual([0, 1, 2, 3, 12].map(countHeadline), ["ما عددته مطابق", "صنف واحد عدده مختلف", "صنفان عددهما مختلف", "3 أصناف عددها مختلف", "12 صنفاً عددها مختلف"]);
});

test("a product is found by any of its words, however its letters are written, or by its code", () => {
  assert.ok(foundIn("زيت الأرغان للشعر", "6291041500213", "ارغان زيت"));
  assert.ok(foundIn("مجموعة العناية", null, "مجموعه"));
  assert.ok(foundIn("زيت الأرغان", "6291041500213", "٦٢٩١٠"));
  assert.ok(!foundIn("زيت الأرغان", "6291041500213", "سيروم"));
  assert.ok(foundIn("أي اسم", null, "  "), "nothing typed hides nothing");
});

test("an answer that got lost is settled by the pair's own numbers", () => {
  const pack = (box: number, sachet: number): PackState => ({ warehouse_id: "w", size: 10, box: { id: "b", name: "علبة", on_hand: box, free: box }, sachet: { id: "s", name: "ظرف", on_hand: sachet, free: sachet }, can_open: box, can_assemble: Math.floor(sachet / 10) });
  assert.equal(packVerdict(pack(3, 4), pack(2, 14), "open", 1), "done");
  assert.equal(packVerdict(pack(3, 4), pack(3, 4), "open", 1), "same");
  assert.equal(packVerdict(pack(3, 24), pack(5, 4), "assemble", 2), "done");
  assert.equal(packVerdict(pack(3, 4), pack(1, 14), "open", 1), "moved", "someone else moved the stock too: he looks at the numbers himself");
});

test("a month is drawn from Sunday, and a day belongs to its month only", () => {
  const may = monthDays("2026-05");
  assert.equal(may.length % 7, 0);
  assert.deepEqual(may.slice(0, 7), [null, null, null, null, null, "2026-05-01", "2026-05-02"], "1 May 2026 is a Friday");
  assert.equal(may.filter(Boolean).length, 31);
  assert.equal(monthDays("2028-02").filter(Boolean).length, 29);
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(monthName("2026-05"), "أيار 2026");
});

test("two presses on the calendar make a period, in whichever order, and a third begins another", () => {
  let days = pickDay({ from: "", to: "" }, "2026-05-10");
  assert.deepEqual(days, { from: "2026-05-10", to: "" });
  assert.deepEqual(pickDay(days, "2026-05-03"), { from: "2026-05-03", to: "2026-05-10" });
  days = pickDay(days, "2026-05-12");
  assert.deepEqual(days, { from: "2026-05-10", to: "2026-05-12" });
  assert.deepEqual(pickDay(days, "2026-05-20"), { from: "2026-05-20", to: "" });
  assert.deepEqual(pickDay({ from: "2026-05-10", to: "" }, "2026-05-10"), { from: "2026-05-10", to: "2026-05-10" }, "one day is a period too");
});

test("what came in and what went out are added apart", () => {
  assert.deepEqual(inAndOut([{ qty: 10 }, { qty: -3 }, { qty: -4 }, { qty: 0 }]), { came: 10, went: 7 });
});

test("a movement names what moved the pieces once: the paper is part of its name", () => {
  const m = (kind: string, qty: number, more: object = {}) => ({ id: "m", kind, qty, qty_before: null, qty_after: null, created_at: "2026-12-01T00:00:00Z", ...more });
  assert.equal(moveSays(m("sale", -2, { order_no: 3020 })), "تسليم الطلب 3020");
  assert.equal(moveSays(m("sale", 2, { order_no: 3020 })), "إلغاء تسليم الطلب 3020");
  assert.equal(moveSays(m("return", 1, { order_no: 2988 })), "مرتجع من الطلب 2988");
  assert.equal(moveSays(m("invoice", 10, { invoice_no: 2041 })), "الفاتورة 2041");
  assert.equal(moveSays(m("transfer_out", -3, { peer_no: 203, peer_name: "سامر" })), "أعطيتها لسامر، المناقلة 203");
  assert.equal(moveSays(m("transfer_in", 3, { peer_no: 203, peer_name: "سامر" })), "أخذتها من سامر، المناقلة 203");
  assert.equal(moveSays(m("transfer_in", 8, { transfer_no: 105 })), "من الشركة، المناقلة 105");
  assert.equal(moveSays(m("adjust", -1)), "تعديل جرد");
  assert.equal(moveSays(m("unpack", 30)), "فتح علبة");
});

test("a day is said the way he says it: today, yesterday, or its date, with the year only when it is another", () => {
  assert.equal(dayWord("2026-12-30", "2026-12-30"), "اليوم");
  assert.equal(dayWord("2026-12-31", "2027-01-01"), "أمس");
  assert.equal(dayWord("2026-12-08", "2026-12-30"), "8 كانون الأول");
  assert.equal(dayWord("2025-12-08", "2026-12-30"), "8 كانون الأول 2025");
});

test("after «من» and «في» a count takes its own form: «من صنف واحد», «في طردين»", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file));
  const wrong = files.filter((file) => /(^|[\s«`"])(من|في|عن|إلى|على) \$\{(kindsOf\(|kinds\(|pieces\(|countAr\([^,}]+, (PARCELS|PIECES|ORDERS|NEW_ORDERS|PRODUCTS|KINDS|KINDS_OF|BOXES|SACHETS)\))/m.test(readFileSync("src/" + file, "utf8")));
  assert.deepEqual(wrong, []);
});

test("a product whose picture does not come shows its kind, not an empty place", () => {
  const p = phone(), kit = p.kit() as unknown as { GoodsBlock: never; Row: never; pictureOr: (uri: string | null | undefined, kind: number) => unknown }, { createElement: h } = p.React;
  const drawn = () => p.props("Image").map((x) => x.source), far = { uri: "https://pictures.example/soap.png" };
  p.show([h(kit.GoodsBlock, { key: 1, image: kit.pictureOr(far.uri, 7), figure: 3 } as never), h(kit.Row, { key: 2, title: "صابون", icon: "box", image: kit.pictureOr(far.uri, 8) } as never), h(kit.GoodsBlock, { key: 3, image: kit.pictureOr(null, 9), figure: 1 } as never)]);
  assert.deepEqual(drawn(), [far, far, 9]);
  p.fire("onError", { nativeEvent: {} });
  assert.deepEqual(drawn(), [7, 8, 9]);
  p.show(h(kit.Row, { title: "هدية", icon: "gift", image: far } as never));
  p.fire("onError", { nativeEvent: {} });
  assert.deepEqual(drawn(), [], "without a kind its icon stands there");
});

test("every picture of a product is drawn by the piece that has another in its place", () => {
  const files = readdirSync("src/ui", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx")).map((file) => "src/ui/" + file);
  const bare = [...files, ...["Goods", "Rows"].map((name) => `../../packages/naturecare-ui/src/leaf/${name}.tsx`)].filter((file) => /<(?:Viewport)?Image source=\{(image|pictureOf|pictureById|familyPicture|photo\})/.test(readFileSync(file, "utf8")));
  assert.deepEqual(bare, ["src/ui/ItemPicture.tsx", "src/ui/OrderPageWindows.tsx"], "these two watch for it themselves");
  for (const file of bare) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /<ViewportImage\b[^\n]*onError=\{\(\) => setFailed/, file);
    assert.match(source, /<(?:IconTile icon|LeafIcon name)="box"/, file);
  }
});
