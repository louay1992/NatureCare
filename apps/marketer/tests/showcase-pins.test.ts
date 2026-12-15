// «معرض الزبائن», phase 2 of its rebuild: pinned products with her line, reordering by drag, and the QR on the share card.
import { test } from "node:test";
import assert from "node:assert/strict";
import qrcode from "qrcode-generator";
import type { Catalog, Product } from "../src/live/model.ts";
import { showcaseGallery } from "../src/live/showcase/showcaseGalleryModel.ts";
import { qrMatrix } from "../src/live/share/qr.ts";
import { pinsOf, setPinNote, togglePin, summaryLines, type ShowcaseDraft, type ShowcaseLine } from "../../../packages/naturecare-ui/src/showcase.ts";
import { dragOffset, dragShift, dragTarget, moveItem } from "../../../packages/naturecare-ui/src/sortable.ts";
import { qrPath } from "../../../packages/naturecare-ui/src/qr.ts";

const item = (id: string, price = 100): Product => ({
  id, name: id, category_id: "skin", price, max_profit: 30, max_order_qty: null, description: "", media: [],
});
const catalog: Catalog = { areas: [], provinces: [], categories: [{ id: "skin", name: "البشرة" }],
  products: [item("rose"), item("musk"), item("argan"), item("soap"), item("oud")], collections: [] };
const line = (id: string, over: Partial<ShowcaseLine> = {}): ShowcaseLine => ({
  id, category_id: "skin", status: "ready", live: true, price: 100, max_profit: 30, profit: 10, customer_price: 110,
  published_profit: 10, live_price: 110, offer: false, skus: [], ...over,
});
const lines = ["rose", "musk", "argan", "soap", "oud"].map((id) => line(id));
const draft: ShowcaseDraft = {
  identity: { display_name: "معرض ميرا", bio: "", welcome: "", cover: "leaf", reply_hours: {}, photo: null, cover_photo: null },
  picks: ["rose"], hidden: [], collections: [], category_order: [], sections: ["picks", "collections", "offers", "categories"],
  pins: [{ id: "argan", note: "أستعمله كل صباح" }, { id: "musk", note: "" }],
};

test("pins: at most four, in her order, each with a line of up to 80 characters", () => {
  assert.deepEqual(pinsOf({ ...draft, pins: undefined }), []);
  let next = togglePin(draft, "musk").draft;
  assert.deepEqual(pinsOf(next).map((p) => p.id), ["argan"]);
  next = togglePin(togglePin(togglePin(draft, "rose").draft, "soap").draft, "oud").draft;
  assert.deepEqual(pinsOf(next).map((p) => p.id), ["argan", "musk", "rose", "soap"]);
  const full = togglePin(next, "oud");
  assert.equal(full.draft, next);
  assert.match(full.refused ?? "", /4 منتجات على الأكثر/);
  assert.equal(pinsOf(setPinNote(next, "rose", "x".repeat(120))).find((p) => p.id === "rose")?.note.length, 80);
  assert.equal(pinsOf(setPinNote(next, "rose", "للبشرة الجافة")).find((p) => p.id === "musk")?.note, "");
});

test("the gallery: her pinned products are the first rail, and her line is on their cards for customers", () => {
  const view = showcaseGallery(catalog, lines, draft, "customer", "all", false);
  assert.deepEqual(view.rails.map((r) => [r.id, r.title, r.items.map((p) => p.id)]), [
    ["pins", "أنصح بها", ["argan", "musk"]],
    ["picks", "مختاراتي", ["rose"]],
  ]);
  assert.equal(view.tiles.get("argan")?.lines.note, "«أستعمله كل صباح»");
  assert.equal(view.tiles.get("musk")?.lines.note, "");
  // In «تحرير» the card speaks of her profit, not of her line.
  assert.equal(showcaseGallery(catalog, lines, draft, "edit", "all", false).tiles.get("argan")?.lines.note, "ربحكِ 10 ل.س");
  // An offer's previous price comes before her line.
  const offer = showcaseGallery({ ...catalog, products: catalog.products.map((p) => (p.id === "argan" ? { ...p, regular_price: 120 } : p)) },
    lines.map((l) => (l.id === "argan" ? { ...l, offer: true } : l)), draft, "customer", "all", false);
  assert.match(offer.tiles.get("argan")?.lines.note ?? "", /^بدلاً من/);
});

test("the publish review names her photos and her pins", () => {
  const out = summaryLines({ identity: ["photo", "cover_photo"], published: [], prices: [], withdrawn: [], arrangement: true, unpublished: 0 },
    (id) => id, String);
  assert.deepEqual(out.map((l) => [l.key, l.detail]), [
    ["identity", "صورتكِ، صورة الغلاف"],
    ["arrangement", "المثبّتة والمختارات والمجموعات والأقسام وعروضكِ كما رتّبتِها"],
  ]);
});

test("dragging a row: where it lands and how the rows it passes step aside", () => {
  assert.deepEqual(moveItem(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveItem(["a", "b", "c", "d"], 3, 1), ["a", "d", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b"], 0, 5), ["a", "b"]);
  // Rows of 60: past half a row it lands on the next place, and never beyond the list.
  assert.equal(dragTarget(1, 29, 60, 4), 1);
  assert.equal(dragTarget(1, 31, 60, 4), 2);
  assert.equal(dragTarget(1, -500, 60, 4), 0);
  assert.equal(dragTarget(1, 500, 60, 4), 3);
  // Dragging the first row down to the third: the second and third step up, the fourth stays.
  assert.deepEqual([0, 1, 2, 3].map((i) => dragShift(i, 0, 2, 60)), [0, -60, -60, 0]);
  assert.deepEqual([0, 1, 2, 3].map((i) => dragShift(i, 3, 1, 60)), [0, 60, 60, 0]);
});

test("the QR on the share card encodes her link exactly", () => {
  const link = "https://shop.nature-care.net/s/MIRA42";
  const matrix = qrMatrix(link);
  const code = qrcode(0, "M");
  code.addData(link, "Byte");
  code.make();
  assert.equal(matrix.length, code.getModuleCount());
  assert.ok(matrix.length >= 21 && matrix.length <= 37);
  for (let y = 0; y < matrix.length; y++) for (let x = 0; x < matrix.length; x++) assert.equal(matrix[y][x], code.isDark(y, x));
  // The finder pattern's corner is dark, and the path draws each run of dark modules once.
  assert.equal(matrix[0][0], true);
  assert.equal(qrPath([[true, true, false, true]], 4), "M4 4h2v1h-2zM7 4h1v1h-1z");
});

test("a dragged row resists past the list's ends instead of leaving it", () => {
  // Inside the list the row follows the finger 1:1.
  assert.equal(dragOffset(40, 1, 4, 64), 40);
  assert.equal(dragOffset(-64, 1, 4, 64), -64);
  // Past the top (row 1 can rise 64) and the bottom (it can sink 128) it moves less than the finger, less and less.
  const up = dragOffset(-64 - 100, 1, 4, 64), further = dragOffset(-64 - 300, 1, 4, 64);
  assert.ok(up < -64 && up > -164, `past the top it gives a little (${up})`);
  assert.ok(further < up && further - up > -200, `and less the further she pulls (${further})`);
  const down = dragOffset(128 + 100, 1, 4, 64);
  assert.ok(down > 128 && down < 228, `past the bottom too (${down})`);
  // The place it points to never leaves the list.
  assert.equal(dragTarget(1, dragOffset(-500, 1, 4, 64), 64, 4), 0);
  assert.equal(dragTarget(1, dragOffset(500, 1, 4, 64), 64, 4), 3);
});
