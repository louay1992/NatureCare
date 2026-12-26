import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyCart, lineFor, lineKey } from "../src/cart.ts";
import { answeredAttempt, attemptAfterSignOut, orderedOf, sameLines, draftStillFits, heldOf, lostAmong, attemptFor, cartAfterOrder, cartWithout, quoteDrifts, quoteKey, sentLines, editedSince, cartFromServer, keepAttempt, lostOrder, readAttempt, checkContact, contactPayload, deliveryOptions, differences, mergeCarts, meetCart, quoteSaving, reasonThen, serverItems,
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

test("her account changed elsewhere while this device was changing too: each side keeps what it alone changed", () => {
  const cart = (...lines: [string, number][]) => cartFromServer("ABC234", lines.map(([product_id, qty]) => ({ product_id, qty })), s, 1);
  const items = (...lines: [string, number][]) => lines.map(([product_id, qty]) => ({ product_id, qty }));
  const met = (local: ReturnType<typeof cart>, saved: ReturnType<typeof items>, base: ReturnType<typeof items>) => meetCart(local, saved, base, s, 2).lines.map((l) => [l.product_id, l.qty]);
  assert.deepEqual(met(cart([OIL, 1]), items([OIL, 2]), items([OIL, 2])), [[OIL, 1]], "a count lowered here stays lowered");
  assert.deepEqual(met(cart([OIL, 2]), items([OIL, 1]), items([OIL, 2])), [[OIL, 1]], "one lowered elsewhere is taken");
  assert.deepEqual(met(cart([SOAP, 1]), items([OIL, 1], [SOAP, 1]), items([OIL, 1], [SOAP, 1])), [[SOAP, 1]], "a line removed here does not come back");
  assert.deepEqual(met(cart([OIL, 1], [SOAP, 1]), items([SOAP, 1]), items([OIL, 1], [SOAP, 1])), [[SOAP, 1]], "nor one removed, or ordered, elsewhere");
  assert.deepEqual(met(cart([OIL, 1]), items([SOAP, 1]), []), [[OIL, 1], [SOAP, 1]], "what each added stays");
  assert.deepEqual(met(cart([OIL, 3]), items([OIL, 2]), items([OIL, 1])), [[OIL, 3]], "changed on both: the larger");
  assert.deepEqual(met(cart([OIL, 3]), [], items([OIL, 1])), [[OIL, 3]], "changed here, gone there: hers stays");
  const same = cart([OIL, 1]);
  assert.equal(meetCart(same, items([OIL, 1]), items([OIL, 1]), s, 2), same);
});

test("a send whose answer never came is kept as it was sent, for the account that sent it only", () => {
  const sent = { key: "k1", content: "quote-1|ahmad", quote: "quote-1", payload: { address: "المزة" }, total: 237 };
  const raw = keepAttempt("SARA25", "u1", sent);
  assert.deepEqual(readAttempt(raw, "u1"), { ...sent, code: "SARA25" }, "with the store it went to");
  assert.equal(readAttempt(raw, "u2"), null, "another account on this device");
  for (const broken of [null, "", "{", "[]", JSON.stringify({ v: 1, code: "SARA25", user: "u1" })]) assert.equal(readAttempt(broken, "u1"), null);
});

test("what went out is kept with its contents, place and recipient; a send kept over a sign-out has none to show", () => {
  const lines = [lineFor(s, product(ROSE), "red", 2)!];
  const sent = { key: "k1", content: "quote-1|ahmad", quote: "quote-1", payload: { address: "المزة" }, total: 237, lines,
    draft: { province: "p", area: "a", door: false, form: form() } };
  assert.deepEqual(readAttempt(keepAttempt("SARA25", "u1", sent), "u1"), { ...sent, code: "SARA25" });
  const { lines: _lines, draft: _draft, ...bare } = sent;
  assert.deepEqual(lostOrder({ ...emptyCart("SARA25", 1), lines }, bare), { lines: null, edited: false });
});

test("an order that landed after she left the page is kept as answered, never over another attempt", () => {
  const raw = keepAttempt("SARA25", "u1", { key: "k1", content: "c", quote: "q", payload: {}, total: 1 });
  const answered = answeredAttempt(raw, "u1", "k1", "o9")!;
  assert.equal(readAttempt(answered, "u1")?.answered, "o9");
  assert.equal(readAttempt(attemptAfterSignOut(answered), "u1")?.answered, "o9", "over a sign-out too");
  assert.equal(answeredAttempt(raw, "u1", "k2", "o9"), null);
  assert.equal(answeredAttempt(null, "u1", "k1", "o9"), null);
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
  assert.deepEqual(cartWithout(cart, sent, undefined, 5).lines.map((l) => [l.product_id, l.qty]), [[OIL, 3]]);
});

test("a reorder that did arrive leaves what she added to her cart, or changed there, after it went out", () => {
  const rose = lineFor(s, product(ROSE), "red", 1)!, oil = lineFor(s, product(OIL), null, 3)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const sent = sentLines(s, [{ product_id: ROSE, option_id: "red", qty: 2 }, { product_id: OIL, qty: 1 }], []);
  const then = { ...emptyCart("SARA25", 1), lines: [oil, soap] }, held = heldOf(then, sent);
  assert.deepEqual(held, { [lineKey(oil)]: 3 }, "only what the reorder also holds");
  assert.deepEqual(cartWithout({ ...then, lines: [oil, soap, rose] }, sent, held, 5).lines, [soap, rose], "the rose came later: hers");
  assert.deepEqual(cartWithout({ ...then, lines: [{ ...oil, qty: 5 }, soap] }, sent, held, 5).lines, [{ ...oil, qty: 5 }, soap], "asked for more of it since");
  assert.deepEqual(cartWithout({ ...then, lines: [soap], aside: [{ ...oil, since: 1 }] }, sent, held, 5), { ...emptyCart("SARA25", 5), lines: [soap] }, "hidden since: it does not come back");
});

test("signing out keeps of an unanswered order only its key, store and total, for the same account", () => {
  const sent = { key: "k1", content: "quote-1|منى", quote: "quote-1", payload: { recipient: { name: "منى", phone: "0944300001" }, address: "المزة" }, total: 237,
    lines: [lineFor(s, product(ROSE), "red", 2)!], draft: { province: "p", area: "a", door: false, form: form() }, reorder: "o1", held: {}, seller: "سارة" };
  const kept = attemptAfterSignOut(keepAttempt("SARA25", "u1", sent))!;
  assert.deepEqual(JSON.parse(kept), { v: 1, code: "SARA25", user: "u1", attempt: { key: "k1", content: "", quote: "", payload: {}, total: 237, reorder: "o1" } });
  assert.equal(readAttempt(kept, "u1")?.key, "k1", "hers again when she is back");
  assert.equal(readAttempt(kept, "u2"), null, "never the next person's");
  assert.equal(attemptAfterSignOut(kept), kept, "the next person signing out leaves it hers");
  for (const none of [null, "", "{", "{}"]) assert.equal(attemptAfterSignOut(none), null);
});

test("which unseen order is asked about first: this store's own, then any other store's; never one she was already told of", () => {
  const raw = (code: string, key: string, user = "u1", more = {}) => keepAttempt(code, user, { key, content: "c", quote: "q", payload: {}, total: 1, ...more });
  const rana = raw("RANA25", "k1"), sara = raw("SARA25", "k2");
  const ask = (kept: string[], code: string, user = "u1", known?: string) => lostAmong(kept, code, user, known)?.key ?? null;
  assert.equal(ask([rana], "SARA25"), "k1", "her account moved to Sara's store since");
  assert.equal(ask([rana, sara], "SARA25"), "k2");
  assert.equal(ask([rana, sara], "RANA25"), "k1");
  assert.equal(ask([rana], "RANA25", "u2"), null);
  const answered = raw("RANA25", "k3", "u1", { answered: "o9" });
  assert.equal(ask([answered], "RANA25", "u1", "o9"), null, "her comparison told her of it");
  assert.equal(ask([answered], "RANA25"), "k3");
});

test("the lines of an order found after a sign-out leave her cart when they are still as ordered", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, soap = lineFor(s, product(SOAP), null, 1)!;
  const cart = { ...emptyCart("SARA25", 1), lines: [rose, { ...oil, qty: 3 }, soap] };
  const order = [{ product_id: "red", qty: 2 }, { product_id: OIL, qty: 1 }, { product_id: SOAP, qty: 1, free: true }];
  assert.deepEqual(orderedOf(cart, order), [rose], "not the count she changed, nor a line that was only its gift");
});

test("a cart changed in another tab is told from the same one read again", () => {
  const rose = lineFor(s, product(ROSE), "red", 2)!, oil = lineFor(s, product(OIL), null, 1)!, cart = { ...emptyCart("SARA25", 1), lines: [rose, oil] };
  assert.equal(sameLines(cart, { ...cart, updated_at: 9, lines: [oil, { ...rose, price: 1 }] }), true, "a new price or order of lines is the same cart");
  for (const lines of [[], [rose], [rose, { ...oil, qty: 2 }]]) assert.equal(sameLines(cart, { ...cart, lines }), false);
});

test("what she had filled in for a lost reorder comes back, never over an area she chose since", () => {
  const sent = { key: "k", content: "c", quote: "q", payload: {}, total: 1, base: "q1", draft: { province: "p", area: "a", door: false, form: form() } };
  assert.equal(draftStillFits(sent, { area: "b", base: "q1" }), true, "the same comparison: the area she had changed in the confirmation");
  assert.equal(draftStillFits(sent, { area: "a", base: "q2" }), true);
  assert.equal(draftStillFits(sent, { area: "b", base: "q2" }), false);
  assert.equal(draftStillFits({ ...sent, draft: undefined }, { area: "a", base: "q1" }), false);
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

test("a quote that prices the cart otherwise than the store she sees asks for the store again", () => {
  const cart = [{ product_id: "p", option_id: null, qty: 2, price: 50, name: "زيت", offer: { free: true, label: "١+١", buy: 1 } }];
  const line = (o: object) => ({ product_id: "p", option_id: null, name: "زيت", qty: 2, unit_price: 50, line_total: 100, ...o }) as never;
  const free = line({ free: true, qty: 1, unit_price: 0, line_total: 0 });
  assert.equal(quoteDrifts(cart, [line({}), free]), false);
  assert.equal(quoteDrifts(cart, [line({ unit_price: 55, line_total: 110 }), free]), true, "a new price");
  assert.equal(quoteDrifts([{ ...cart[0], offer: undefined }], [line({})]), false);
  assert.equal(quoteDrifts(cart, [line({})]), true, "the free piece is no longer there");
  assert.equal(quoteDrifts([{ ...cart[0], offer: { free: true, label: "٣+١", buy: 3 } }], [line({})]), false, "two pieces do not reach it");
  assert.equal(quoteDrifts(cart, [line({ line_total: 75, company_offer: { title: "نصف" } }), free]), false, "NatureCare's own offers are the quote's to add");
});
