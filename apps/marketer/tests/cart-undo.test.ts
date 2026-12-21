import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// «تراجع» inside a removed line's exit (journeys (icons), #515, 21 December 2026): the reduced-motion pass pressed it
// about 170 ms after the removal, inside the line's 200 ms fade. Reanimated keeps the leaving line on screen as a copy of
// its last render (on the web a clone of its DOM node that takes the line's children), and the restored line came back
// beside it with the same «إزالة سيروم فيتامين سي من السلة» button: two of them, both live. A line now turns inert (no
// touches, hidden from screen readers) in one render before it leaves the cart, so the copy that plays the exit is inert.
const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

type Props = Record<string, unknown>;
type Row = { id: string; props: Props };

/** A row is interactive unless its own props take touches and screen readers away. */
const live = (props: Props) => props.pointerEvents !== "none" && props["aria-hidden"] !== true
  && props.importantForAccessibility !== "no-hide-descendants";

test("undo within the exit window leaves exactly one live remove button per line", async () => {
  const { leavingLine } = await import("../src/live/storefront/lineExit.ts");
  const render = (cart: string[], leaving: string[]): Row[] => cart.map((id) => ({ id, props: { ...leavingLine(leaving.includes(id)) } }));
  // The screen: what React renders now, plus the copies Reanimated keeps while a line plays its exit (its last render).
  let rows = render(["serum", "cream", "soap"], []);
  const exiting: Row[] = [];
  const commit = (next: Row[]) => {
    for (const row of rows) if (!next.some((n) => n.id === row.id)) exiting.push(row);
    rows = next;
  };
  // The removal as Cart.tsx does it: the line turns inert, then it leaves the cart.
  commit(render(["serum", "cream", "soap"], ["serum"]));
  commit(render(["cream", "soap"], []));
  // «تراجع» 170 ms later: the exit copy is still on screen.
  commit(render(["serum", "cream", "soap"], []));
  const buttons = (id: string) => [...rows, ...exiting].filter((row) => row.id === id);
  assert.equal(buttons("serum").length, 2, "the restored line and the copy still leaving are both drawn");
  assert.equal(buttons("serum").filter((row) => live(row.props)).length, 1, "only the restored line takes touches and is read");
  for (const id of ["cream", "soap"]) assert.equal(buttons(id).filter((row) => live(row.props)).length, 1, id);
  assert.deepEqual(leavingLine(false), {}, "a line in the cart keeps every prop of its own");
});

test("Cart.tsx turns a line inert before it leaves, and a restored line is live again", () => {
  const cart = source("live/screens/Cart.tsx");
  assert.match(cart, /\{\.\.\.leavingLine\(leaving\.some\(\(l\) => l\.product_id === i\.product_id\)\)\}/, "the line's wrapper carries the inert props");
  const remove = cart.slice(cart.indexOf("function remove(i: Item)"), cart.indexOf("function drop(i: Item)"));
  assert.ok(remove.length > 0, "remove comes before drop");
  assert.match(remove, /setLeaving\(/, "a removal first marks the line as leaving");
  assert.doesNotMatch(remove, /sales\.remove\(/, "the cart drops it only after the inert render");
  assert.match(remove, /requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => \{[^}]*drop\(i\);/, "the drop runs once the inert line is on screen");
  // The motion itself is unchanged (tests/offer-parts-motion.test.ts holds its tokens).
  assert.match(cart, /exiting=\{reduced \? LINE_EXIT_QUIET : LINE_EXIT\}/);
});
