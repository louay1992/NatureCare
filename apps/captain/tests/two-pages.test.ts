// A phone laid open or on its side (from 780 points, the approved design of 29 December 2026): the list stays at the right with the bar, and
// what he opens lies at its left. Each page measures itself by its own room, one leaf runs under both, and a change stays in its place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";
import { mateOf } from "../src/domain/navigation.ts";

type Frame = { top: number; bottom: number; root: boolean; bar: boolean; rail?: number; width?: number };
type Kit = {
  TWO_PAGES: number; splitAt: (width: number) => number;
  PageStack: (props: Record<string, unknown>) => null; useRoom: () => { width: number };
};

test("the list keeps 468 points or 44 in a hundred and the bar's part, and the page beside it has the rest", () => {
  const { TWO_PAGES, splitAt } = phone().kit() as unknown as Kit;
  assert.equal(TWO_PAGES, 780);
  assert.deepEqual([780, 844, 1100, 1280].map(splitAt), [468, 468, 522, 601]);
});

test("beside a place stands what he most likely opens from it", () => {
  assert.equal(mateOf("home"), "order");
  assert.equal(mateOf("orders"), "order");
  assert.equal(mateOf("account"), "ledger");
  assert.equal(mateOf("stock"), "item");
  assert.equal(mateOf("withdrawals"), null);
});

test("beside the list one page gives its place to another without moving", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const tick = (ms: number) => t.mock.timers.tick(ms);
  const p = phone(), { React } = p, { PageStack, useRoom } = p.kit() as unknown as Kit, wide: number[] = [];
  const Page = ({ name }: { name: string }) => { wide.push(useRoom().width); return React.createElement("p", null, name); };
  const frame: Frame = { top: 0, bottom: 0, root: false, bar: false, width: 376 };
  const at = (id: string) => React.createElement(PageStack as never, { id, kind: "forward", order: [], frame, inPlace: true } as never, React.createElement(Page, { name: id }) as never);
  p.show(at("one"));
  p.render(at("two"));
  p.pass(80, tick);
  const words = () => p.seen().filter((x) => x.kind === "text");
  assert.deepEqual(words().map((x) => x.text).sort(), ["one", "two"]);
  assert.ok(words().every((x) => x.place === ""), "neither page slides");
  assert.equal(words().find((x) => x.text === "two")?.opacity, 1, "the new page is there from the first moment, under the one that melts away");
  assert.ok((words().find((x) => x.text === "one")?.opacity ?? 1) < 1);
  p.pass(400, tick);
  assert.deepEqual(words().map((x) => x.text), ["two"]);
  assert.ok(wide.every((x) => x === 376), "a page knows its own room");
});
