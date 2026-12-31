import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { arrival, canAnswer, cardWords, fastLine, leftOf, offeredIds, overdue, ownWork, pressure, timer, withAccepted, won, type FastJob } from "../src/domain/fast.ts";

const now = Date.parse("2026-12-30T12:00:00Z"), at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const job = (over = {}) => ({ id: "o1", number: 1, area: "المزة", phase: "moving", approval: "confirmed", reply: null, start: null, due: at(30), arrived: null, fee: 30000, base: 15000, ...over }) as never;

test("the time that is left counts from the server's clock, never below nothing", () => {
  assert.equal(leftOf(at(2), now, 0), 120);
  assert.equal(leftOf(at(2), now, 60_000), 60);
  assert.equal(leftOf(at(-1), now, 0), 0);
  assert.equal(timer(205), "3:25");
});

test("a fast order says until when, and when its time is over", () => {
  assert.match(fastLine(job(), now, 0), /سلّمه قبل/);
  assert.match(fastLine(job({ phase: "accepted", start: at(10) }), now, 0), /انطلق به قبل/);
  assert.match(fastLine(job({ due: at(-1) }), now, 0), /انتهت/);
});

test("the nearer the end, the stronger it presses", () => {
  const marks = { alert: 20, urgent: 8 };
  assert.deepEqual([30, 20, 8].map((minutes) => pressure(marks, minutes * 60)), ["good", "warn", "bad"]);
});

test("he came in time and nobody answered: it can be said once, until the time ends, and it stays said", () => {
  const row = arrival(job(), now, 0)!;
  assert.equal(row.can, true);
  assert.equal(row.title, "وصلت ولم يرد الزبون");
  assert.match(row.note, /^يحفظ حقك إن وصلت قبل .+، ويبقى الطلب معك$/);
  const said = arrival(job({ arrived: at(-3) }), now, 0)!;
  assert.equal(said.can, false);
  assert.match(said.title, /^سُجّل وصولك /);
  assert.match(arrival(job({ arrived: at(-3), due: at(-1) }), now, 0)!.title, /^سُجّل وصولك /, "what he said stays when the time is over");
  assert.equal(arrival(job({ due: at(-1) }), now, 0), null, "after the time there is nothing to save");
  assert.equal(arrival(job({ phase: "accepted", start: at(5) }), now, 0), null);
  assert.equal(arrival(job({ approval: "dispute" }), now, 0), null, "the server refuses it on a stopped order");
});

test("when its time ends on the way, the amount he read is no longer the amount", () => {
  assert.equal(overdue(job(), now, 0), false);
  assert.equal(overdue(job({ due: at(-1) }), now, 0), true);
  assert.equal(overdue(job({ due: at(1) }), now, 120_000), true, "the server's clock decides");
  assert.equal(overdue(job({ phase: "late", due: at(-1) }), now, 0), false, "once the office has put the amount right, it stands");
});

test("handed over in time: by how much, and what it brought him", () => {
  assert.deepEqual(won(job({ due: at(12) }), now, 0), { minutes: 12, extra: 15000, fee: 30000 });
  assert.equal(won(job({ due: at(-1) }), now, 0), null);
  assert.equal(won(job({ phase: "late" }), now, 0), null);
});

test("an order that is only offered to him is no work of his before he accepts it", () => {
  // The server writes his name on the order with the offer itself, so it stands among his orders from that moment.
  const orders = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const jobs = [job({ id: "a", phase: "offered" }), job({ id: "b", phase: "accepted", start: at(5) }), job({ id: "x", phase: "offered" })];
  assert.deepEqual(ownWork(orders, offeredIds(jobs)).map((o) => o.id), ["b", "c"]);
  assert.equal(ownWork(orders, offeredIds([])), orders, "nothing is offered: the list stays the same list");
  assert.equal(offeredIds(jobs), offeredIds([...jobs].reverse()), "the order of a reading changes nothing");
});

test("an offer whose amount the customer disputes takes no answer, and asks for none", () => {
  assert.equal(canAnswer(job({ phase: "offered" })), true);
  for (const approval of ["dispute", "unknown"]) assert.equal(canAnswer(job({ phase: "offered", approval })), false, approval);
  assert.equal(canAnswer(job({ phase: "accepted" })), false);
});

test("what he accepted on the ringing card is his at once, before the next reading says so", () => {
  const jobs: FastJob[] = [job({ id: "a", phase: "offered" }), job({ id: "b", phase: "offered" })];
  assert.deepEqual(withAccepted(jobs, "a").map((x) => x.phase), ["accepted", "offered"]);
  assert.equal(withAccepted(jobs, ""), jobs);
  assert.equal(withAccepted<FastJob>([job({ id: "a", phase: "moving" })], "a")[0].phase, "moving", "what the server says since then stays");
});

test("the card of a fast order says its hour and his fee whole, and what stands beside them only where both fit", () => {
  const said = { hidden: false, others: 0, name: "لمى العظم" }, gap = "\u00a0";
  assert.deepEqual(cardWords(job({ phase: "accepted", start: at(41) }), 900, said), { title: { must: "قبل 3:41 م", more: "انطلق به" + gap, before: true }, note: { must: "لمى العظم", more: "، المزة" } });
  assert.equal(cardWords(job({ phase: "moving" }), 900, said).title.more, "سلّمه" + gap);
  assert.deepEqual(cardWords(job({ phase: "moving" }), 0, said).title, { must: "تأخّر", more: gap + "عن موعده" });
  assert.deepEqual(cardWords(job({ phase: "offered" }), 60, said), { title: { must: "عرض سريع", more: gap + "في المزة" }, note: { must: "أجرتك 30,000", more: gap + "بدل 15,000" } });
  assert.deepEqual(cardWords(job({ phase: "offered" }), 60, { ...said, hidden: true }).note, { must: "أجرتك مضاعفة" });
  assert.deepEqual(cardWords(job({ phase: "offered" }), 60, { ...said, others: 1 }).note, { must: "ومعه عرض آخر" });
  // Nothing of it is ever cut in the middle: the kit's line of two pieces leaves the second one out.
  const source = readFileSync(new URL("../src/ui/Fast.tsx", import.meta.url), "utf8"), card = source.slice(source.indexOf("function FastCard"), source.indexOf("const LONG"));
  assert.equal(card.match(/<Cut /g)?.length, 2);
  assert.doesNotMatch(card, /numberOfLines/);
});
