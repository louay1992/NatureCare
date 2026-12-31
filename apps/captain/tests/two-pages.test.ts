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

type Over = { list: number; frame: { width?: number; across?: number; rail?: number } };
type Beside = { usePageOver: () => Over; BesidePage: { Provider: unknown }; BarOver: unknown; StripProvider: unknown };
/** A phone of this size. `bar`: the bar stands at its side, for the pages over the places. */
function over(width: number, height: number, bar = false) {
  const p = phone(), { React } = p, went: string[] = [];
  p.native.useWindowDimensions = () => ({ width, height, scale: 2, fontScale: 1 });
  const { BesidePage, ...kit } = p.use<Beside>("apps/captain/src/ui/beside"), { Sheet } = p.use<{ Sheet: unknown }>("apps/captain/src/ui/Sheet");
  const tabs = ["home", "stock", "orders", "account"].map((key) => ({ key, label: key, icon: "wallet", testID: "tab-" + key }));
  const value = bar ? { tabs, active: "orders", bar: "labels", insets: { top: 0, bottom: 0 }, flower: { lit: 0, delivered: 0, all: 0, cart: 0, onPress: () => went.push("flower") }, onTab: (key: string) => went.push(key) } : null;
  const at = (type: unknown, props: object, ...inside: unknown[]) => React.createElement(type as never, props as never, ...inside as never[]);
  return { p, went, at, Sheet, ...kit, show: (node: unknown) => p.show(at(BesidePage.Provider, { value }, node)) };
}

test("turning the phone, or opening it, moves no page: each stands where it belongs at once", () => {
  const p = phone(), { React } = p, { PageStack } = p.kit() as unknown as Kit, frame = { top: 24, bottom: 0, root: false, bar: false };
  const Page = ({ name }: { name: string }) => React.createElement("span", null, name), says = () => p.seen().map((x) => x.text).join(" ");
  const at = (id: string, inPlace: boolean) => React.createElement(PageStack as never, { id, kind: "forward", order: [], frame, inPlace } as never, React.createElement(Page, { name: id } as never));
  p.show(at("حسابي", false));
  p.act(() => p.render(at("بطاقتي", false)));
  assert.match(says(), /حسابي/, "one page over the other: the first is kept for the motion");
  // Turned on its side while his card is open: the card stands beside the list from now on, and the list's own place holds the account alone.
  p.act(() => p.render(at("حسابي", true)));
  assert.equal(says().match(/بطاقتي/g), null);
  p.act(() => p.render(at("بطاقتي", false)));
  assert.equal(says().match(/حسابي/g), null);
});

test("a page over the list has the window to itself on a phone, leaves the bar its side on a wider screen, and lies beside the list from 780 on", () => {
  const seen = (width: number, height: number, bar = false) => { const o = over(width, height, bar); let out: Over | undefined; o.show(o.at(() => { out = o.usePageOver(); return null; }, {})); return out; };
  assert.deepEqual(seen(390, 844), { list: 0, frame: { width: 390, rail: 0 } });
  assert.deepEqual(seen(700, 1000, true), { list: 0, frame: { width: 700, rail: 104 } });
  assert.deepEqual(seen(844, 390), { list: 468, frame: { width: 376, across: 844 } });
});

test("the bar has its places from the first moment the phone is turned, at its side and at its foot, before it is measured", () => {
  const tabs = ["home", "stock", "orders", "account"].map((key) => ({ key, label: key, icon: "wallet" })), flower = { lit: 0, label: "", name: "", onPress() {} };
  const led = (name: "LeafRail" | "LeafBar", width: number, height: number) => {
    const p = phone(), went: string[] = [], kit = p.kit() as unknown as Record<string, unknown>;
    p.native.useWindowDimensions = () => ({ width, height, scale: 2, fontScale: 1 });
    p.show(p.React.createElement(kit[name] as never, { tabs, active: "orders", flower, onChange: (key: string) => went.push(key) } as never));
    p.act(() => p.press("tab-home"));
    p.layout(362);
    p.act(() => p.press("tab-stock"));
    return went;
  };
  assert.deepEqual(led("LeafRail", 844, 390), ["home", "stock"]);
  assert.deepEqual(led("LeafBar", 390, 844), ["home", "stock"]);
});

test("the bar over a page asks the page before it leads him away", () => {
  const o = over(700, 1000, true); let free = false;
  o.show(o.at(o.BarOver, { leave: () => free }));
  o.p.layout(700);
  o.p.press("tab-stock");
  assert.deepEqual(o.went, [], "a page that is saving keeps him");
  free = true;
  o.p.press("tab-stock");
  assert.deepEqual(o.went, ["stock"]);
});

test("beside the page of an order the list goes on answering; beside another page a touch on the list leaves that page", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const leaves = (props: object) => { const o = over(844, 390), left: string[] = []; o.show(o.at(o.Sheet, { edge: "leaf", title: "t", onClose: () => left.push("closed"), ...props }, "page")); return { p: o.p, left, press: () => o.p.press("إغلاق النافذة") }; };
  assert.throws(leaves({ listAnswers: true }).press, /nothing to press/, "nothing lies over the list");
  const other = leaves({});
  other.press();
  other.p.pass(400, (ms) => t.mock.timers.tick(ms));
  assert.deepEqual(other.left, ["closed"]);
  // The bar lies under that touch as well: it is drawn again over it, so that one touch leads him where he wants.
  const o = over(844, 390, true);
  o.show(o.at(o.Sheet, { edge: "leaf", title: "t", onClose: () => o.went.push("closed") }, "page"));
  o.p.layout(362);
  o.p.press("tab-stock");
  assert.deepEqual(o.went, ["stock"]);
  o.p.pass(400, (ms) => t.mock.timers.tick(ms));
  assert.deepEqual(o.went, ["stock", "closed"]);
});

test("without a connection a page over the places says so over its own head too, and a window from the foot does not", () => {
  const top = (props: object, cut = true) => {
    const o = over(390, 844), { usePageFrame } = o.p.kit() as unknown as { usePageFrame: () => { top: number } }; let at = 0;
    const Page = () => { at = usePageFrame().top; return null; };
    o.show(o.at(o.StripProvider, { strip: cut ? (testID: string) => o.at("p", { key: testID }, "بلا اتصال") : undefined }, o.at(o.Sheet, { title: "t", onClose() {}, ...props }, o.at(Page, {}))));
    const said = o.p.seen().filter((x) => x.text === "بلا اتصال").length;
    if (said) o.p.layout(56);
    return [said, at];
  };
  assert.deepEqual(top({ edge: "leaf" }), [1, 24 + 56 + 10], "its head goes down under the strip");
  assert.deepEqual(top({ edge: "leaf" }, false), [0, 24]);
  assert.equal(top({})[0], 0);
});
