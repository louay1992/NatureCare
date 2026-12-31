// «ترتيب المناطق»: the window tells him whom he leaves behind when he moves an area, and gives the order back that stood when he opened it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { phone } from "../../../packages/naturecare-ui/testing/screenRig.ts";
import { defaults } from "../src/domain/preferences.ts";

// The drag is not what is tried here: the arrows move an area as well.
const drag: unknown = new Proxy({}, { get: () => () => drag });
const gestures = { Gesture: { Pan: () => drag }, GestureDetector: ({ children }: { children: unknown }) => children, GestureHandlerRootView: ({ children }: { children: unknown }) => children };
type Group = { key: string; area: string; province: string; showProvince: boolean; orders: { id: string; status: string }[] };
const all: Group[] = [["a1", "المزة"], ["a2", "كفرسوسة"], ["a3", "المالكي"]].map(([key, area]) => ({ key, area, province: "دمشق", showProvince: false, orders: [{ id: "o" + key, status: "in_delivery" }] }));

for (const first of ["", "a1,a2,a3"])
  test(`moving the area he is in names who waits there, ${first ? "with an order of his own" : "also the first time he moves one"}`, async () => {
    const p = phone({ stands: { "react-native-gesture-handler": gestures } }), { React } = p, saves: string[] = [];
    const { AreasSheet } = p.use<{ AreasSheet: unknown }>("apps/captain/src/ui/RoundWindows"), { UiContext } = p.use<{ UiContext: { Provider: unknown } }>("apps/captain/src/ui/base");
    // The round hands its areas over in the order he saved, as the app does.
    const Round = () => {
      const [saved, keep] = React.useState(first), order = saved.split(",");
      const groups = saved ? [...all].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)) : all;
      return React.createElement(AreasSheet as never, { groups, saved, signals: { replies: { oa1: { approval: "confirmed" } } }, inRound: () => true, onHow: () => {}, onReview: () => {}, onClose: () => {}, onSave: async (value: string) => { saves.push(value); keep(value); } } as never);
    };
    p.show(React.createElement(UiContext.Provider as never, { value: { prefs: { ...defaults, reorder: "arrows" }, motion: false, blurTarget: null, narrow: false } } as never, React.createElement(Round as never)));
    const says = () => p.seen().map((x) => x.text).join(" | ");
    assert.doesNotMatch(says(), /تترك في|أعد الترتيب السابق/);
    await p.act(async () => { p.press("area-down-a1"); });
    assert.deepEqual(saves, ["a2,a1,a3"]);
    assert.match(says(), /تترك في المزة/);
    assert.match(says(), /أعد الترتيب السابق/);
    await p.act(async () => { p.press("area-order-undo"); });
    assert.equal(saves.at(-1), first, "what stood when he opened the window");
    assert.doesNotMatch(says(), /تترك في|أعد الترتيب السابق/);
  });
