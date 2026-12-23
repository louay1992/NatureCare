// The store's screens move with the history (plan 029, docs/motion-map.ar.md §3): a push goes forward, the browser's
// Back and Forward go the way their entry lies, data arriving cross-fades, a swapped screen leaves, and Back returns
// to the same place in the store. Pinned by source, as tests/sheet-motion.test.ts pins the sheets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the history tells the direction, not the depth alone", () => {
  const history = read("src/history.ts");
  assert.match(history, /step: how === "push" \? "forward" : stepOf\(depthOf\(s\.route\), depthOf\(next\)\)/);
  assert.match(history, /const step = stepOf\(here\.current, depth\);/);
  assert.doesNotMatch(read("App.tsx"), /setDirection\(depthOf/);
});

test("screens swap with an exit, and data arriving cross-fades", () => {
  const app = read("App.tsx");
  assert.match(app, /<ScreenSwap screenKey=\{page\} kind=\{kind\} initial=\{false\}>/);
  assert.match(app, /<ScreenSwap screenKey=\{phase\} kind="fade" initial=\{false\}>/);
  assert.match(app, /<ScreenSwap screenKey=\{screen\} kind=\{kind\} initial=\{false\}>/);
  assert.doesNotMatch(app, /<ScreenTransition/);
});

test("Back returns to the same place in her store", () => {
  const store = read("src/screens/StoreScreen.tsx");
  assert.match(store, /const scrolls = new Map<string, number>\(\);/);
  assert.match(store, /onScroll=\{\(e\) => scrolls\.set\(scrollKey, e\.nativeEvent\.contentOffset\.y\)\}/);
  assert.match(store, /restoreScroll \? scrolls\.get\(scrollKey\) \?\? 0 : 0/);
});

test("the front door assembles its logo once a session, and its content follows at once", () => {
  const home = read("src/screens/HomeScreen.tsx");
  assert.match(home, /let doorSeen = false;/);
  assert.match(home, /<AnimatedLogo size=\{96\} label="" intro=\{arrives\} \/>/);
  assert.match(home, /useArrival\(120 \+ i \* duration\.stagger, 8, arrives\)/);
});

test("the slow line fades into a slot reserved between the search block and the tiles, so nothing moves", () => {
  const states = read("src/screens/StateScreens.tsx");
  const slot = states.indexOf('<View style={{ minHeight: SLOW_SLOT, justifyContent: "center" }} testID="store-slow-slot">{slow && <SlowLine />}</View>');
  assert.ok(slot > 0, "the slot is always there, and the line appears inside it");
  assert.ok(slot > states.indexOf("<SkeletonBlock height={48} radius={999} />"), "after the search block");
  assert.ok(slot < states.indexOf("[0, 1, 2, 3].map"), "before the tiles, so it shows without scrolling");
  assert.match(states, /const SLOW_SLOT = 88;/);
  assert.match(states, /const arrival = useArrival\(0, 0\);/, "a fade in place: no rise");
  assert.doesNotMatch(states, /\{slow && <View/, "the old line that pushed the tiles is gone");
});

test("the cart closes behind the checkout, and the sign-in steps move", () => {
  assert.match(read("App.tsx"), /<CartSheet open=\{route\.kind !== "checkout" && !!route\.view\.cart\}/);
  const sign = read("src/SignInSheet.tsx");
  assert.match(sign, /<ScreenTransition key=\{visit\} kind=\{stepMove\} transitionKey=\{step\.kind\} fill=\{false\} initial=\{false\} duration=\{duration\.enter\}>/);
});

test("closing the sign-in never moves its steps: the step stays while the sheet sinks, the next opening starts at the number in place", () => {
  const sign = read("src/SignInSheet.tsx");
  // The sheet keeps its content mounted through its 200 ms exit (form.tsx), so closing must not change the step: a
  // successful sign-in, Escape, the scrim and the close button all just close.
  assert.doesNotMatch(sign, /closeAll/, "no close that resets the step in the render that closes the sheet");
  assert.match(sign, /<Sheet open=\{open\} close=\{close\} /);
  assert.match(sign, /await done\(\);\n\s*close\(\);/);
  // The reset waits for the next opening, in render (no frame of the old step), with the step already shown as the
  // number (no direction worked out) and a fresh step view (no entrance, even if the sheet reopens mid-exit).
  assert.match(sign, /const \[openedFor, setOpenedFor\] = useState\(open\);/);
  assert.match(sign, /if \(open !== openedFor\) \{\n\s*setOpenedFor\(open\);\n\s*if \(open\) \{ setStep\(\{ kind: "phone" \}\); setShownStep\("phone"\); setVisit\(\(v\) => v \+ 1\); setCode\(""\); setError\(null\); setPhase\("entry"\); \}\n\s*\}/);
  const reset = sign.indexOf("if (open !== openedFor)");
  assert.ok(reset > 0 && reset < sign.indexOf("if (shownStep !== step.kind)"), "the opening reset comes before the step's direction is worked out");
  // Only «تغيير الرقم» and the opening reset return to the number.
  assert.equal(sign.split('setStep({ kind: "phone" })').length - 1, 2);
});

test("the slow line's logo assembles once a session, then only breathes", () => {
  const states = read("src/screens/StateScreens.tsx");
  assert.match(states, /<AnimatedLogo size=\{56\} mode="wait" label="" once="customer-slow" \/>/);
});

test("«طلباتي» opens and switches tabs at once; an order's stage settles once when it changes, and only fades under reduced motion", () => {
  const list = read("src/screens/OrdersScreen.tsx");
  assert.doesNotMatch(list, /useArrival|Animated\.timing|ScreenTransition/, "the cards are simply there");
  assert.match(list, /<FlatList ref=\{list\}/, "a virtualised list");
  assert.match(list, /const OrderRow = memo\(/, "memoised rows");
  const order = read("src/screens/OrderScreen.tsx");
  assert.match(order, /if \(seen\.current === order\.stage\) return;/, "the first showing is still");
  assert.match(order, /if \(reduced\) return landRun\(fade, \(\) => words\.setValue\(1\), duration\.feedback\);/, "reduced motion: the words fade, nothing scales, and the stage is read even if the end is never told");
  assert.match(order, /return landRun\(run, \(\) => \{ words\.setValue\(1\); mark\.setValue\(1\); \}/, "and so with motion");
  assert.match(order, /mark\.setValue\(0\.86\)/);
  assert.match(order, /duration: duration\.pop, easing: ease\.pop, useNativeDriver: native/);
  assert.match(read("src/orderParts.tsx"), /accessibilityLiveRegion="polite" role="status"/, "a change is heard as one sentence");
});
