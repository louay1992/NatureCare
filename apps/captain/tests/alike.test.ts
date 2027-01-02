import test from "node:test";
import assert from "node:assert/strict";
import { alike } from "../src/domain/alike.ts";

test("a line that would show the same is not drawn again", () => {
  const order = { id: "o1" }, act = () => {};
  const line = (have: number, text = "سيدرا") => ({ order, known: { hold: false, bag: { have, all: 3 }, reply: undefined }, name: [text, "a", ""], on: act });
  assert.equal(alike(line(1), line(1)), true);
  assert.equal(alike(line(1), line(2)), false, "its bag changed");
  assert.equal(alike(line(1), line(1, "لين")), false, "its name changed");
  assert.equal(alike(line(1), { ...line(1), on: () => {} }), false, "another act is another line");
});
test("what is missing is not what is undefined, and what cannot be read through has to be the same", () => {
  assert.equal(alike({ a: undefined }, { b: undefined }), false);
  assert.equal(alike([1, 2], { 0: 1, 1: 2 }), false);
  assert.equal(alike(new Map([[1, 1]]), new Map([[1, 1]])), false);
  assert.equal(alike({ $$typeof: 1, type: "a" }, { $$typeof: 1, type: "a" }), false, "a drawn part is compared by itself");
  assert.equal(alike({ a: { b: { c: { d: 1 } } } }, { a: { b: { c: { d: 1 } } } }), false, "deeper than a line goes");
});
