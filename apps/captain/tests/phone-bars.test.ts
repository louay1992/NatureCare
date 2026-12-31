// Android draws the clock over the head of a page and its own three keys over its foot, in white unless it is told otherwise: on white paper
// neither could be seen, and a captain who goes back with the phone's key could not find it. The page in front says what stands under them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";

type Marks = "light" | "dark";
type Kit = {
  drawPhoneBars: (draw: (top: Marks, foot: Marks) => void) => void; usePhoneBars: (top?: Marks, foot?: Marks) => void;
  PageFrameProvider: never; PaperPage: never; LeafPage: never; LeafScreen: never;
};
function app() {
  const p = phone(), kit = p.kit() as unknown as Kit, { createElement: h } = p.React, said: string[] = [];
  kit.drawPhoneBars((top, foot) => said.push(`${top} ${foot}`));
  const at = (root: boolean, page: unknown, key: string) => h(kit.PageFrameProvider, { key, value: { top: 24, bottom: 48, root, bar: root } } as never, page as never);
  const paper = (root: boolean) => at(root, h(kit.PaperPage, { title: "الطلبات" } as never), root ? "place" : "page");
  const leaf = at(false, h(kit.LeafScreen, {} as never, "سُلّم"), "leaf");
  const Window = () => { kit.usePhoneBars(undefined, "dark"); return null; };
  return { p, h, kit, at, paper, leaf, sheet: h(Window, { key: "sheet" }), show: async (...pages: unknown[]) => { p.render(pages); await Promise.resolve(); return said.at(-1); }, said };
}

test("the page in front says what the clock and the phone's keys stand on", async () => {
  const { p, paper, leaf, sheet, show } = app();
  p.show([]);
  assert.equal(await show(paper(true)), "light dark", "a place: its head on the leaf, its foot on white paper");
  assert.equal(await show(paper(true), paper(false)), "dark dark", "a page over it: white from edge to edge");
  assert.equal(await show(paper(true), leaf), "light light", "the whole screen on the leaf");
  assert.equal(await show(paper(true), leaf, sheet), "light dark", "a window rises over it from the foot");
  assert.equal(await show(paper(true), leaf), "light light");
  assert.equal(await show(paper(true)), "light dark", "and back");
});

test("a page whose lead is longer than the phone has its foot on the leaf until the paper comes up", async () => {
  const { p, h, kit, at, show, said } = app();
  p.show([]);
  await show(at(false, h(kit.LeafPage, { lead: "حصّل" } as never), "long"));
  p.layout(600);
  assert.equal(said.at(-1), "light light");
  p.fire("onScroll", { nativeEvent: { contentOffset: { x: 0, y: 200 }, layoutMeasurement: { width: 300, height: 600 }, contentSize: { width: 300, height: 1200 } } });
  assert.equal(said.at(-1), "light dark");
});

test("the clock does not blink when one place takes the place of another", async () => {
  const { p, h, kit, at, said } = app(), place = (key: string) => at(true, h(kit.PaperPage, { title: key } as never), key);
  // Under every page the app itself speaks: his white paper.
  const Under = () => { kit.usePhoneBars("dark", "dark"); return null; };
  p.show([h(Under, { key: "under" }), place("الجولة")]);
  assert.equal(said.at(-1), "light dark");
  said.length = 0;
  p.render([h(Under, { key: "under" }), place("حسابي")]);
  await Promise.resolve();
  assert.deepEqual(said, [], "both heads are on the leaf");
  p.render([h(Under, { key: "under" })]);
  await Promise.resolve();
  assert.deepEqual(said, ["dark dark"], "and what lies under them speaks once no page is left");
});
