import test from "node:test";
import assert from "node:assert/strict";
import { cardsOf, lastLine, mergeInbox, olderInbox, readInbox, searchKey, waitingText, type InboxRoom } from "../src/live/customerChats/inbox.ts";
import { readRoute, routeToParam, type ShellRoute } from "../src/live/web/routes.ts";

const room = (id: string, at: string, unread = 0): InboxRoom => ({ id, name: id, seq: 1, unread, at, can_send: true, last: { mine: false, body: "سلام", product: null } });
const answer = (rooms: InboxRoom[], more = false, delta = false, unread = rooms.filter((r) => r.unread).length) => ({ ok: true as const, live: true, topic: "chat:x:1", seq: 1, unread, rooms, more, delta });

test("a new message moves its conversation to the top and leaves the others", () => {
  const first = mergeInbox(null, answer([room("b", "2026-12-25T10:00:00Z"), room("a", "2026-12-25T09:00:00Z")], true));
  const next = mergeInbox(first, answer([room("a", "2026-12-25T11:00:00Z", 2)], false, true));
  assert.deepEqual(next.rooms.map((r) => [r.id, r.unread]), [["a", 2], ["b", 0]]);
  assert.equal(next.more, true, "a delta says nothing about older conversations");
  assert.equal(next.unread, 1);
  assert.deepEqual(mergeInbox(next, answer([room("b", "2026-12-25T10:00:00Z")])).rooms.map((r) => r.id), ["b"], "a whole page replaces");
});
test("older conversations join below without a repeat", () => {
  const held = mergeInbox(null, answer([room("c", "2026-12-25T10:00:00Z")], true));
  assert.deepEqual(olderInbox(held, answer([room("c", "2026-12-25T10:00:00Z"), room("a", "2026-12-20T10:00:00Z")])).rooms.map((r) => r.id), ["c", "a"]);
});
test("reading one takes it off the badge once", () => {
  const held = mergeInbox(null, answer([room("a", "2026-12-25T10:00:00Z", 3), room("b", "2026-12-25T09:00:00Z", 1)]));
  const read = readInbox(held, "a");
  assert.equal(read.unread, 1);
  assert.equal(readInbox(read, "a"), read);
});
test("the row's last line and the badge in words", () => {
  assert.equal(lastLine(room("a", "x")), "سلام");
  assert.equal(lastLine({ ...room("a", "x"), last: { mine: true, body: "", product: "واقي شمس" } }), "أنتِ: منتج: واقي شمس");
  assert.deepEqual([0, 1, 2, 3, 11].map(waitingText), ["", "محادثة واحدة فيها رسائل جديدة", "محادثتان فيهما رسائل جديدة", "3 محادثات فيها رسائل جديدة", "11 محادثة فيها رسائل جديدة"]);
});
test("a product she sends carries the price her customers pay now", () => {
  const now = Date.parse("2026-12-25T10:00:00Z");
  const [cream, oil] = cardsOf({ status: "open", products: [
    { id: "p1", name: "كريم الورد", price: 100, media: [{ kind: "image", url: "big.jpg", thumb: "small.jpg" }], options: [{ id: "o1", value: "وردي", price: 100 }, { id: "o2", value: "ذهبي", price: 140 }] },
    { id: "p2", name: "زيت", price: 63, available: false }],
    offers: [{ product_id: "p1", kind: "discount", discount_type: "percent", discount_value: 10 }, { product_id: "p2", kind: "discount", discount_type: "amount", discount_value: 5, ends_at: "2026-12-24T00:00:00Z" }] }, now);
  assert.deepEqual([cream.product.price, cream.product.from, cream.product.image, cream.options.map((o) => o.price)], [90, true, "small.jpg", [90, 126]]);
  assert.deepEqual([oil.product.price, oil.available], [63, false], "an ended offer takes nothing off");
  assert.ok(cream.key.includes(searchKey("وردى")), "letters are compared alike");
});
test("the address keeps the conversations, and one of them", () => {
  const id = "00000000-0000-4000-8000-0000000000aa";
  for (const layer of [{ k: "chats" }, { k: "chats", room: id }] as const) {
    const route: ShellRoute = { tab: "account", productsView: "home", layers: [layer] };
    assert.deepEqual(readRoute(`?s=${routeToParam(route)}`, { walletLocked: false }), route);
  }
  assert.deepEqual(readRoute("?s=account/chats:nonsense", { walletLocked: false })?.layers ?? [], []);
});
