import assert from "node:assert/strict";
import test from "node:test";
import { arrangeBlocks, emptyWords, listRows, outsideWords, placeAmong, stripTabs } from "../src/domain/order-list.ts";

const order = (n: number, over: Record<string, unknown> = {}) => ({ id: "o" + n, order_no: n, status: "in_delivery", total: 1000, order_items: [], payment_method: "cash_on_delivery", ...over }) as never;
const group = (key: string, ...orders: never[]) => ({ key, area: "منطقة " + key, province: null, showProvince: false, orders, pieces: 0 });
const kinds = (rows: { kind: string; key: string }[]) => rows.map((row) => row.kind + ":" + row.key);

test("the strip keeps new, in delivery and follow; another state takes the third place while it is open", () => {
  assert.deepEqual(stripTabs("in_delivery"), ["assigned", "in_delivery", "followup"]);
  assert.deepEqual(stripTabs("delivered"), ["assigned", "in_delivery", "delivered"]);
});

test("an area is a head and its orders; a folded one is its head alone", () => {
  const groups = [group("a", order(1), order(2)), group("b", order(3))];
  assert.deepEqual(kinds(listRows({ groups, shape: "area", folded: (key) => key === "a", why: () => "" })), ["head:area-a", "head:area-b", "order:o3"]);
});

test("what is left out of an area's sum stands under its head, and not over a folded one", () => {
  const groups = [group("a", order(1)), group("b", order(2))];
  const rows = listRows({ groups, shape: "area", folded: (key) => key === "b", why: () => "خارج المجموع: 1 مدفوع" });
  assert.deepEqual(kinds(rows), ["head:area-a", "why:why-a", "order:o1", "head:area-b"]);
});

test("in the dense statement nothing folds and nothing is explained in the list; each block knows its first and last line", () => {
  const rows = listRows({ groups: [group("a", order(1), order(2), order(3))], shape: "dense", folded: () => true, why: () => "خارج" });
  assert.deepEqual(kinds(rows), ["head:area-a", "order:o1", "order:o2", "order:o3"]);
  assert.deepEqual(rows.filter((row) => row.kind === "order").map((row) => row.block), ["first", "", "last"]);
});

test("a single line in a block is its first and its last", () => {
  const [, only] = listRows({ groups: [group("a", order(1))], shape: "joined", folded: () => false, why: () => "" });
  assert.equal(only.kind === "order" && only.block, "only");
});

test("cards alone stand without heads", () => {
  assert.deepEqual(kinds(listRows({ groups: [group("a", order(1)), group("b", order(2))], shape: "single", folded: () => true, why: () => "خارج" })), ["order:o1", "order:o2"]);
});

test("the line under a head names two that stay outside and counts the others", () => {
  const paid = (n: number) => order(n, { payment_method: "shamcash_prepaid", payment_status: "paid", tsa_managed: true });
  assert.equal(outsideWords([order(1)]), "");
  assert.match(outsideWords([order(1), paid(50)]), /^خارج المجموع: 50 مدفوع/);
  assert.match(outsideWords([paid(1), paid(2), paid(3), paid(4)]), /1 .*، 2 .* و2 غيرها$/);
});

test("what he moves inside one area leaves every other order in its place", () => {
  assert.deepEqual(placeAmong(["a", "x", "b", "y", "c"], ["c", "a", "b"]), ["c", "x", "a", "y", "b"]);
  assert.deepEqual(placeAmong(["a", "b"], ["b", "gone", "a"]), ["b", "a"]);
});

test("what is not to be handed over now, and the order he fixed, are not moved by hand", () => {
  const { blocks, still } = arrangeBlocks([group("a", order(1), order(2)), group("b", order(3))], (o) => (o as { order_no: number }).order_no !== 3);
  assert.deepEqual(blocks.map((block) => [block.key, block.orders.length]), [["a", 2]]);
  assert.deepEqual(still.map((o) => (o as { order_no: number }).order_no), [3]);
});

test("an empty list says why, and what would fill it", () => {
  assert.deepEqual(emptyWords("in_delivery", 3), { icon: "motorcycle", title: "لم تبدأ جولتك بعد", detail: "معك 3 طلبات جديدة. ابدأ توصيل أولها فيظهر هنا.", start: true });
  assert.equal(emptyWords("in_delivery", 0).title, "لا طلبات في الطريق");
  assert.equal(emptyWords("no_answer", 0).title, "لا طلبات في «لم يتم الرد»");
});
