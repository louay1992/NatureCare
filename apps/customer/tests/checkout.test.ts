import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyCart, lineFor, lineKey } from "../src/cart.ts";
import { attemptFor, cartAfterOrder, cartWithout, quoteKey, sentLines, editedSince, cartFromServer, keepAttempt, lostOrder, readAttempt, checkContact, contactPayload, deliveryOptions, differences, mergeCarts, quoteSaving, reasonThen, serverItems,
  syrianMobile, type ContactForm, type QuoteAnswer } from "../src/checkout.ts";
import { OIL, ROSE, SOAP, store } from "./fixture.ts";

const s = store();
const product = (id: string) => s.products.find((p) => p.id === id)!;

test("a server reason and what to do next read as two sentences", () => {
  assert.equal(reasonThen("بعض المنتجات تحتاج مراجعة قبل الإرسال", "راجع السلة."), "بعض المنتجات تحتاج مراجعة قبل الإرسال. راجع السلة.");
  assert.equal(reasonThen("نفدت الكمية. ", "راجع السلة."), "نفدت الكمية. راجع السلة.");
  assert.equal(reasonThen("انتظر…", "راجع السلة."), "انتظر. راجع السلة.");
});

test("a phone is written the way the server keeps it", () => {
  for (const typed of ["0944123456", "944123456", "+963 944 123 456", "00963944123456", "٠٩٤٤١٢٣٤٥٦", "094-412-3456"])
    assert.equal(syrianMobile(typed), "0944123456", typed);
  for (const typed of ["12345", "0844123456", "", "+1 202 555 0100"]) assert.equal(syrianMobile(typed), null, typed);
});

test("the device cart and her account's cart meet: every line, the larger count, nothing the store no longer sells", () => {
  let local = emptyCart("SARA25", 1);
  local = { ...local, lines: [lineFor(s, product(OIL), null, 1)!, lineFor(s, product(ROSE), "red", 2)!] };
  const merged = mergeCarts(local, [{ product_id: OIL, qty: 3 }, { product_id: SOAP, qty: 1 }, { product_id: ROSE, option_id: "red", qty: 1 },
    { product_id: "gone", qty: 2 }], s, 2);
  assert.deepEqual(merged.lines.map((l) => [l.product_id, l.option_id, l.qty]), [[OIL, null, 3], [ROSE, "red", 2], [SOAP, null, 1]]);
  // Nothing new on the server: the device cart stays the same object (no needless save).
  assert.equal(mergeCarts(local, [{ product_id: OIL, qty: 1 }], s, 2), local);
  assert.deepEqual(cartFromServer("SARA25", [{ product_id: SOAP, qty: 2 }], s).lines.map((l) => [l.name, l.qty]), [["صابونة الغار", 2]]);
});

test("only the lines that can be ordered are sent", () => {
  const cart = { ...emptyCart("SARA25"), lines: [lineFor(s, product(OIL), null, 2)!, lineFor(s, product(ROSE), "red", 1)!] };
  assert.deepEqual(serverItems(cart, [`${ROSE}:red`], false), [{ product_id: OIL, option_id: null, qty: 2 }]);
  assert.equal(serverItems(cart)[0].price, cart.lines[0].price);
});

test("an attempt keeps its key while she confirms the same order, and takes a new one for anything else", () => {
  let n = 0;
  const key = () => `k${++n}`;
  const first = attemptFor(null, "quote-1|ahmad", key);
  assert.equal(attemptFor(first, "quote-1|ahmad", key), first);
  assert.equal(attemptFor(first, "quote-2|ahmad", key).key, "k2");
});

test("a send whose answer never came is kept as it was sent, for the same person and store only", () => {
  const sent = { key: "k1", content: "quote-1|ahmad", quote: "quote-1", payload: { address: "المزة" }, total: 237 };
  const raw = keepAttempt("SARA25", "0944300001", sent, 1000);
  assert.deepEqual(readAttempt(raw, "SARA25", "0944300001"), sent, "the same key, quote and contact go again");
  assert.equal(readAttempt(raw, "SARA25", "0944300002"), null, "another account on this device");
  assert.equal(readAttempt(raw, "HALA25", "0944300001"), null, "another store");
  for (const broken of [null, "", "{", "[]", JSON.stringify({ v: 1, code: "SARA25", phone: "0944300001" })]) assert.equal(readAttempt(broken, "SARA25", "0944300001"), null);
});

test("what went out is kept with its contents, place and recipient; a send kept by an earlier build has none to show", () => {
  const lines = [lineFor(s, product(ROSE), "red", 2)!];
  const sent = { key: "k1", content: "quote-1|ahmad", quote: "quote-1", payload: { address: "المزة" }, total: 237, lines,
    draft: { province: "p", area: "a", door: false, form: form() } };
  assert.deepEqual(readAttempt(keepAttempt("SARA25", "0944300001", sent), "SARA25", "0944300001"), sent);
  const { lines: _lines, draft: _draft, ...older } = sent;
  assert.deepEqual(readAttempt(keepAttempt("SARA25", "0944300001", older), "SARA25", "0944300001"), older);
  assert.deepEqual(lostOrder({ ...emptyCart("SARA25", 1), lines }, older), { lines: null, edited: false });
});

test("her cart after a lost order: the same, or edited since (count, option, a product more or less)", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const cart = (...lines: typeof rose[]) => ({ ...emptyCart("SARA25", 1), lines });
  const sent = { key: "k", content: "c", quote: "q", payload: {}, total: 1, lines: [rose, oil] };
  assert.deepEqual(lostOrder(cart(oil, { ...rose, price: rose.price + 5 }), sent), { lines: [rose, oil], edited: false }, "the order of the lines and a new price are not her edits");
  for (const now of [cart(rose), cart(rose, oil, soap), cart({ ...rose, qty: 3 }, oil), cart()]) assert.equal(lostOrder(now, sent).edited, true);
});

test("a lost order that did arrive takes its own lines out of the cart, and keeps every edit made since", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const cart = { ...emptyCart("SARA25", 1), lines: [rose, { ...oil, qty: 4 }, soap], aside: [{ ...soap, since: 1 }] };
  const after = cartAfterOrder(cart, [rose, oil], 5);
  assert.deepEqual(after.lines, [{ ...oil, qty: 4 }, soap]);
  assert.deepEqual(after.aside, cart.aside);
  assert.deepEqual(cartAfterOrder({ ...cart, lines: [rose, oil] }, [rose, oil], 5).lines, []);
});

test("a product of the order that did arrive, hidden since: it is not kept aside to come back to her cart", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const cart = { ...emptyCart("SARA25", 1), lines: [oil], aside: [{ ...rose, since: 1 }, { ...soap, since: 1 }] };
  assert.deepEqual(cartAfterOrder(cart, [rose, oil], 5), { ...emptyCart("SARA25", 5), aside: [{ ...soap, since: 1 }] });
  assert.equal("aside" in cartAfterOrder({ ...cart, aside: [{ ...rose, since: 1 }] }, [rose, oil], 5), false);
  // She had asked for more of it before it was hidden: that is hers since, as it is for a line still in the cart.
  assert.deepEqual(cartAfterOrder({ ...cart, aside: [{ ...rose, qty: 5, since: 1 }] }, [rose], 5).aside, [{ ...rose, qty: 5, since: 1 }]);
});

test("a reorder that did arrive takes its products out of her cart whatever their count, and nothing else", () => {
  const cart = { ...emptyCart("SARA25", 1), lines: [lineFor(s, product(ROSE), "red", 1)!, lineFor(s, product(OIL), null, 3)!] };
  const sent = sentLines(s, [{ product_id: ROSE, option_id: "red", qty: 2 }], []);
  assert.deepEqual(cartWithout(cart, sent, 5).lines.map((l) => [l.product_id, l.qty]), [[OIL, 3]]);
});

test("a reorder's sent lines have their names, those the store no longer shows from the price she was given", () => {
  const priced = [{ product_id: "gone", name: "شامبو", qty: 1, unit_price: 40, line_total: 40 }];
  assert.deepEqual(sentLines(s, [{ product_id: OIL, qty: 2 }, { product_id: "gone", qty: 1 }], priced).map((l) => [l.name, l.qty, l.option_id]),
    [[product(OIL).name, 2, null], ["شامبو", 1, null]]);
});

test("a fresh start asks for a new price even for the same request; the first one matches the comparison's", () => {
  const items = [{ product_id: OIL, qty: 1 }], door = form().door;
  assert.equal(quoteKey("p", "a", items, false, door, 0), quoteKey("p", "a", items, false, door));
  assert.notEqual(quoteKey("p", "a", items, false, door, 1), quoteKey("p", "a", items, false, door));
});

test("what the store hid or ran out of is not her edit of the cart", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const base = emptyCart("SARA25", 1), sent = { key: "k", content: "c", quote: "q", payload: {}, total: 1, lines: [rose, oil] };
  assert.equal(editedSince({ ...base, lines: [rose], aside: [{ ...oil, since: 1 }] }, sent, []), false, "hidden");
  assert.equal(editedSince({ ...base, lines: [rose, oil] }, sent, [lineKey(oil)]), false, "sold out");
  assert.equal(editedSince({ ...base, lines: [rose, oil, soap] }, sent, [lineKey(soap)]), false, "sold out before that order, so never part of it");
  for (const cart of [{ ...base, lines: [rose] }, { ...base, lines: [rose, oil, soap] }, { ...base, lines: [rose], aside: [{ ...oil, qty: 3, since: 1 }] }, { ...base, lines: [{ ...rose, qty: 1 }, oil] }])
    assert.equal(editedSince(cart, sent, []), true);
});

const answer = (over: Partial<QuoteAnswer> = {}): QuoteAnswer => ({
  lines: [{ product_id: ROSE, name: "كريم الورد", qty: 2, unit_price: 115, line_total: 230 }],
  items_total: 230, discount: 0, total: 237,
  delivery: { mode: "street", fulfillment: "delivery", area_fee: 7, door_fee: 0, officer_fee: 0, collection_fee: 0, discount: 0, fee: 7 },
  ...over,
});

test("a changed price is told line by line, then the delivery and the total", () => {
  const after = answer({ lines: [{ product_id: ROSE, name: "كريم الورد", qty: 2, unit_price: 93, line_total: 186 },
    { product_id: OIL, name: "زيت الأرغان", qty: 1, unit_price: 0, line_total: 0, free: true }], total: 195,
    delivery: { ...answer().delivery, area_fee: 9, fee: 9 } });
  assert.deepEqual(differences(answer(), after), [
    { label: "كريم الورد", before: 230, after: 186 }, { label: "زيت الأرغان (مجاناً)", before: null, after: 0 },
    { label: "التوصيل", before: 7, after: 9 }, { label: "الإجمالي", before: 237, after: 195 }]);
  assert.deepEqual(differences(answer(), answer()), []);
});

const form = (over: Partial<ContactForm> = {}): ContactForm => ({ name: "أحمد", phone: "0944300001", contactPhone: "", backupPhone: "",
  address: "المزة، شارع الجلاء", note: "", door: { street: "", building: "", floor: "", apartment: "", landmark: "" }, ...over });

test("the contact is checked as the server checks it, and sent in its shape", () => {
  assert.deepEqual(checkContact(form(), { door: false, shipping: false }), {});
  assert.deepEqual(Object.keys(checkContact(form({ name: " ", phone: "123", backupPhone: "55", address: "" }), { door: true, shipping: false })),
    ["name", "phone", "backupPhone", "address", "street", "building", "floor"]);
  assert.deepEqual(checkContact(form({ address: "" }), { door: false, shipping: true }), {});
  assert.deepEqual(contactPayload(form({ name: "  سلمى  حسن ", phone: "+963 944 300 009", backupPhone: "0944300007" })),
    { recipient: { name: "سلمى حسن", phone: "0944300009" }, contact_phone: undefined, backup_phone: "0944300007",
      address: "المزة، شارع الجلاء", note: undefined });
  assert.deepEqual(deliveryOptions(true, form({ door: { street: "شارع بغداد", building: "12", floor: "3", apartment: "", landmark: " " } })),
    { delivery_mode: "door", payment_method: "cash", door_address: { street: "شارع بغداد", building: "12", floor: "3" } });
  assert.deepEqual(deliveryOptions(false, form()), { delivery_mode: "street", payment_method: "cash" });
});

test("what her offers saved her on an order: struck lines, free pieces, the threshold and free delivery", () => {
  const delivery = { mode: "street" as const, fulfillment: "delivery", area_fee: 5000, door_fee: 0, officer_fee: 0, collection_fee: 0, discount: 5000, fee: 0 };
  const quote = { items_total: 214000, discount: 10700, total: 203300, delivery, lines: [
    { product_id: ROSE, name: "ماء الورد", qty: 2, unit_price: 112000, regular_unit_price: 115000, line_total: 224000 },
    { product_id: OIL, name: "زيت", qty: 1, unit_price: 0, regular_unit_price: 4000, line_total: 0, free: true },
    { product_id: SOAP, name: "صابون", qty: 1, unit_price: 30000, line_total: 30000 },
  ] };
  assert.equal(quoteSaving(quote), 6000 + 4000 + 10700 + 5000);
  assert.equal(quoteSaving({ ...quote, discount: 0, delivery: { ...delivery, discount: 0 }, lines: [quote.lines[2]] }), 0);
});
