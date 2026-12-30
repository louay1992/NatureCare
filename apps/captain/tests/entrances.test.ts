// No message, button or figure of this app depends on an animation to be seen (docs/entering-animations.ar.md): nothing
// enters through Reanimated's `entering`, an entrance written by hand goes through the kit's landRun, and those that carry
// a result or an action run here with their animation lost.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { entrancesIn } from "../../../packages/naturecare-ui/testing/enteringRule.ts";
import { endsIn } from "../../../packages/naturecare-ui/testing/endRule.ts";
import { playsIn, stale, unreviewed, type Reviewed } from "../../../packages/naturecare-ui/testing/handRule.ts";
import { endsReadable, nothing, staysAway, text, type Kit, type Scene } from "../../../packages/naturecare-ui/testing/lostAnimation.ts";

const captain = "apps/captain/src/ui/";
/** Reviewed: file, the function, the value, how many plays, and why it may stay plain. */
const reviewed: Reviewed[] = [
  [captain + "AnimatedLogo.tsx", "DeliveryTrail", "x", 1, "decoration: the short gold trail in a loop under the waiting logo, out of reach of touch"],
  [captain + "BarcodeScanner.tsx", "Result", "pulse", 2, "decoration: the dot beside «جارٍ البحث عن», a loop that never goes under 0.35"],
  [captain + "InvestDeposits.tsx", "ReceiptTicket", "land", 1, "decoration: the stamp, hidden from screen readers; the receipt says «استُلم» in words"],
  [captain + "Odometer.tsx", "CustodyFab", "rise", 1, "the passing «−amount» over a counter that already holds the new figure, and is spoken"],
  [captain + "OrderLens.tsx", "Choice", "check", 1, "a mark that follows a state; the row's own colour and words say it too"],
  [captain + "PeerMotion.tsx", "PeerAmount", "reveal", 1, "read from its first frame: it starts at 0.72"],
  [captain + "PeerMotion.tsx", "PeerRecipientMark", "selection", 1, "a mark that follows a state; the name stands beside it"],
  [captain + "PlusMark.tsx", "PlusMark", "rise", 1, "decoration: the mark's petals"],
  [captain + "SettingBlocks.tsx", "Motion", "at", 1, "a trial he asks for: the bag crosses the row and comes back; lost, it stands where it was, beside «جرّبها»"],
  [captain + "ShippingBadge.tsx", "JourneyBar", "v", 1, "bars that fill by width; the stage is written beside them"],
  [captain + "ShippingCamera.tsx", "ShippingCamera", "flash", 1, "decoration: the white flash of a photo"],
  [captain + "ShippingMotion.tsx", "ShippingGlyph", "t", 4, "decoration: the drawing of a state whose title and buttons stand under it"],
  [captain + "ShippingSheet.tsx", "WaybillField", "accept", 1, "a mark in the field, driven from JavaScript, which always reports"],
  [captain + "ShippingSwitcher.tsx", "Segment", "dot", 1, "a mark that follows a state: the urgent dot on a tab, which its label also says"],
  [captain + "ShippingSwitcher.tsx", "DirectionalSwap", "v", 1, "read from its first frame: it starts at 0.88"],
  [captain + "Sheet.tsx", "stepBack", "steppedBack", 1, "the page behind a window, a little smaller: lost, it only stays where it was"],
  [captain + "Sheet.tsx", "Sheet", "a", 1, "a drag: the window the finger let go of comes back to its place, from where it is seen"],
  [captain + "StockScreen.tsx", "SearchBar", "clear", 1, "a mark that follows what is typed: the cross that empties the search"],
  [captain + "StockScreen.tsx", "Hint", "v", 1, "decoration: the picture of an empty state; its words and button are outside"],
  [captain + "Supply.tsx", "Check", "v", 1, "a mark that follows a state: the row's tick"],
  [captain + "primitives.tsx", "Motion", "a", 1, "has its own deadline (duration + 120 ms) and settles when the app comes back"],
];
const folders = ["apps/captain/src"];
const all = playsIn(folders);

test("nothing enters through Reanimated's `entering`", () => {
  assert.deepEqual(entrancesIn(folders), [], "wrap it in the kit's Landing");
});

test("an entrance written by hand lands through the kit's landRun", () => {
  assert.deepEqual(unreviewed(all, reviewed), [], "hand it to landRun; only what carries no result, error, instruction or button may join the reviewed list, with its reason");
  assert.deepEqual(stale(all, reviewed), [], "the reviewed list says what is really there");
  assert.ok(all.filter((one) => one.landed).length >= 15, "and the scan really sees them");
  // Two reasons above rest on the code itself.
  const read = (file: string) => readFileSync(path.join(import.meta.dirname, "../src/ui", file), "utf8");
  assert.match(read("primitives.tsx"), /const deadline = setTimeout\(settle, duration \+ 120\);/);
  assert.match(read("ShippingSheet.tsx"), /Animated\.timing\(accept, \{[^}]*useNativeDriver: false/);
});

/** Reviewed: file, the function, what tells the end, how many callbacks, and why it may stay plain. */
const ends: Reviewed[] = [
  [captain + "InvestDeposits.tsx", "InvestDepositsScreen", "start", 1, "driven from JavaScript with the height, which always reports"],
  [captain + "OrderLens.tsx", "ArrangeRow", "withSpring", 2, "a row let go in the list: awaitDrop delivers the drop at a deadline of its own"],
  [captain + "Reorder.tsx", "OneRow", "withSpring", 2, "a row let go in the list: awaitDrop delivers the drop at a deadline of its own"],
  [captain + "primitives.tsx", "Motion", "start", 1, "has its own deadline (duration + 120 ms) and settles when the app comes back"],
];
test("what waits for an animation's end lands through the kit", () => {
  const waiting = endsIn(folders), code = (file: string) => readFileSync(path.join(import.meta.dirname, "../src/ui", file), "utf8");
  assert.deepEqual(unreviewed(waiting, ends), [], "hand it to landRun, landFade or landTiming; only what strands nobody may join the reviewed list, with its reason");
  assert.deepEqual(stale(waiting, ends), [], "the reviewed list says what is really there");
  assert.ok(waiting.some((one) => one.landed), "and the scan really sees them");
  // The reasons above that rest on the code itself (Motion's deadline is read above).
  assert.match(code("InvestDeposits.tsx"), /Animated\.timing\(room, \{ toValue: 0, [^}]*useNativeDriver: false \}\)\.start\(/);
  assert.match(code("OrderLens.tsx"), /if \(motion\) scheduleOnRN\(awaitDrop, \{ from, to \}\);\n\s*if \(to === from\) \{/, "every release, before either spring starts");
  assert.match(code("Reorder.tsx"), /if \(motion\) scheduleOnRN\(awaitDrop, \{ from, to \}\);\n\s*if \(to === from\) \{/, "every release, before either spring starts");
});

const scenes: Scene[] = [
  { name: "a step of a transfer between captains (PeerStage)", reads: ["راجع المبلغ"],
    starts: (p, h) => { const at = (step: string) => h(p.use<Kit>(captain + "PeerMotion").PeerStage as never, { stageKey: step } as never, text(p, step)); p.show(at("اكتب المبلغ")); p.render(at("راجع المبلغ")); } },
  { name: "the record of a transfer (PeerReceiptReveal)", reads: ["رقم العملية ٧"],
    starts: (p, h) => p.show(h(p.use<Kit>(captain + "PeerMotion").PeerReceiptReveal as never, { kind: "cash", accepted: true } as never, text(p, "رقم العملية ٧"))) },
  { name: "the bill he turns to the customer (CustomerScreen)", reads: ["طلبك رقم 48", "كريم اليدين"],
    starts: (p, h) => {
      const order = { id: "o", order_no: 48, customer_name: "زبون", status: "in_delivery", total: 87500, items_total: 67500, delivery_fee: 20000, payment_method: "cash", payment_status: "due", order_items: [{ id: "1", qty: 1, unit_price: 67500, products: { name: "كريم اليدين" } }] };
      const stop = { order, gate: "give", hand: {}, picture: () => null, known: {}, money: String, hide: false, go: {} };
      p.show(h(p.use<Kit>(captain + "stop").StopProvider as never, { value: stop } as never, h(p.use<Kit>(captain + "CustomerScreen").CustomerScreen as never, { onClose: nothing, closeRef: { current: null } } as never)));
    } },
  { name: "every sheet and its foot (Sheet)", reads: ["نص النافذة", "حفظ"],
    starts: (p, h) => p.show(h(p.use<Kit>(captain + "primitives").Sheet as never, { title: "نافذة", onClose: nothing, footer: text(p, "حفظ") } as never, text(p, "نص النافذة"))) },
  { name: "an order's menu (LongPressMenu)", beside: ["order", "طلب"], reads: ["context-menu", "اتصال"],
    starts: (p, h) => { p.show(h(p.use<Kit>(captain + "motion").LongPressMenu as never, { title: "الطلب", actions: [{ label: "اتصال", icon: "phone", onPress: nothing }] } as never, ((open: () => void) => h(p.native.Pressable as never, { testID: "order", onPress: open } as never, "طلب")) as never)); p.press("order"); } },
  { name: "the stage of a shipment (ShippingBadge)", reads: ["تم التسليم"],
    starts: (p, h) => { const at = (stage: string) => h(p.use<Kit>(captain + "ShippingBadge").ShippingBadge as never, { stage } as never); p.show(at("in_transit")); p.render(at("delivered_by_carrier")); } },
  { name: "the custody in figures that roll (Odometer)", reads: [],
    starts: (p, h) => { const at = (value: number) => h(p.use<Kit>(captain + "Odometer").Odometer as never, { value, ink: "#000" } as never); p.show(at(900)); p.render(at(750)); } },
];
/** Read from the build's environment, which a test has not. */
const stands = { "apps/captain/src/ui/useShamAccount.ts": { useShamAccount: () => ({ account: null, waiting: false }) }, "apps/captain/src/services/config.ts": { config: {}, isTestApp: false }, "apps/captain/src/services/branding.tsx": { useBranding: () => ({}) } };
endsReadable(scenes, stands);
staysAway([
  { name: "a sheet closed (Sheet)", reads: "نص النافذة",
    starts: (p, h) => { const Page = () => { const [open, setOpen] = p.React.useState(true); return open ? h(p.use<Kit>(captain + "primitives").Sheet as never, { title: "نافذة", onClose: () => setOpen(false) } as never, text(p, "نص النافذة")) : null; }; p.show(h(Page)); },
    leave: (p) => p.press("إغلاق النافذة") },
], stands);
