import test from "node:test";
import assert from "node:assert/strict";
import { calmAlike, calmed } from "../../../packages/naturecare-ui/src/leaf/calmProps.ts";

const part = (type: string, props: Record<string, unknown>, key: string | null = null) => ({ $$typeof: Symbol.for("react.transitional.element"), type, key, props });

test("a part that says the same is not drawn again, whatever it calls back", () => {
  assert.ok(calmAlike({ tabs: [{ key: "a", count: 2 }], onChange: () => 1 }, { tabs: [{ key: "a", count: 2 }], onChange: () => 2 }));
  assert.ok(calmAlike({ end: part("States", { onPress: () => 1 }) }, { end: part("States", { onPress: () => 2 }) }));
});
test("a word, a number, a part more or less, or another value of a motion draws it", () => {
  const moving = new (class Value { at = 1; })();
  for (const [a, b] of [[{ n: 1 }, { n: 2 }], [[1], [1, 2]], [{ a: 1 }, { a: 1, b: undefined }], [{ on: undefined }, { on: () => 1 }], [{ v: moving }, { v: new (class Value { at = 1; })() }], [{ end: part("A", {}) }, { end: part("B", {}) }], [{ end: part("A", {}, "1") }, { end: part("A", {}, "2") }], [null, {}]]) assert.ok(!calmAlike(a, b));
  assert.ok(calmAlike({ v: moving }, { v: moving }));
});
test("a way to call back is the latest one when it is called", () => {
  const said: string[] = [];
  let props: Record<string, unknown> = { onChange: (key: string) => said.push("old " + key), flower: { hold: { open: () => said.push("old hold") } }, end: part("States", { onPress: () => said.push("old end") }) };
  const mine = calmed(props, () => props, (from, own) => ({ ...(from as object), props: own })) as typeof props;
  props = { onChange: (key: string) => said.push("new " + key), flower: { hold: { open: () => said.push("new hold") } }, end: part("States", { onPress: () => said.push("new end") }) };
  (mine.onChange as (key: string) => void)("orders");
  (mine.flower as { hold: { open: () => void } }).hold.open();
  (mine.end as ReturnType<typeof part>).props.onPress instanceof Function && ((mine.end as ReturnType<typeof part>).props.onPress as () => void)();
  assert.deepEqual(said, ["new orders", "new hold", "new end"]);
});
