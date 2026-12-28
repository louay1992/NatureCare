import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { releasePinnedLayer } from "../src/live/web/unpinLayer.ts";
import { checkoutBack, checkoutErrors, checkoutStages, decisionPlacement, holdNewestBack, newestBack, previousStage, stageIndex } from "../src/live/storefront/checkoutSteps.ts";

// The shop's commerce screens after the Apple fluid-design pass (plan P2, December 2026): the product page, the cart and
// checkout, the personal shop, the pricing sheet, the catalogue and its cards, the home and the products entry.
const source = (path: string) => readFileSync(new URL(`../src/live/${path}`, import.meta.url), "utf8");
/** The text of the first JSX element opened at `start` (to its matching close), for assertions about what it holds. */
function element(text: string, start: number, tag: string) {
  assert.ok(start >= 0, `<${tag} is there`);
  let depth = 0;
  const pattern = new RegExp(`<${tag}\\b|</${tag}>`, "g");
  pattern.lastIndex = start;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (!depth) return text.slice(start, match.index + match[0].length);
  }
  throw Error(`<${tag} at ${start} never closes`);
}

// ---- Checkout steps and the system's Back (shop-04) ---------------------------------------------------------------
const four = checkoutStages(true);
const three = checkoutStages(false);

test("the steps: a payment step only when the administration offers a choice", () => {
  assert.deepEqual(four, ["customer", "place", "payment", "review"]);
  assert.deepEqual(three, ["customer", "place", "review"]);
  // A payment stage left from settings that no longer offer a choice stands for the review, as the step track draws it.
  assert.equal(stageIndex(three, "payment"), 2);
  assert.equal(stageIndex(four, "payment"), 2);
  assert.equal(stageIndex(four, "customer"), 0);
});

test("Back walks the steps one by one and stops at the first", () => {
  assert.equal(previousStage(four, "review"), "payment");
  assert.equal(previousStage(four, "payment"), "place");
  assert.equal(previousStage(four, "place"), "customer");
  assert.equal(previousStage(four, "customer"), null);
  assert.equal(previousStage(three, "review"), "place");
  assert.equal(previousStage(three, "payment"), "place", "a stray payment stage is the review: back to the place");
});

test("the system's Back: a step back (the review drops its quote), the layer's own Back at the first step", () => {
  const free = { locked: false, busy: false };
  assert.deepEqual(checkoutBack(four, "review", free), { kind: "step", to: "payment", clearQuote: true });
  assert.deepEqual(checkoutBack(four, "payment", free), { kind: "step", to: "place", clearQuote: false });
  assert.deepEqual(checkoutBack(three, "place", free), { kind: "step", to: "customer", clearQuote: false });
  // The first step: Back closes the checkout as before (the shell pops the layer).
  assert.deepEqual(checkoutBack(four, "customer", free), { kind: "pass" });
});

test("a sent or sending order is not edited by Back, and a price review in flight keeps the step", () => {
  // An order waiting for its confirmation (or on its receipt) leaves the way it always did.
  assert.deepEqual(checkoutBack(four, "review", { locked: true, busy: false }), { kind: "pass" });
  assert.deepEqual(checkoutBack(four, "review", { locked: true, busy: true }), { kind: "pass" });
  // The review request would otherwise land on the review after she stepped back: Back waits for it.
  assert.deepEqual(checkoutBack(four, "payment", { locked: false, busy: true }), { kind: "stay" });
  assert.deepEqual(checkoutBack(four, "customer", { locked: false, busy: true }), { kind: "pass" });
});

test("a failed request shows above the button that asked for it; field problems stay at the top", () => {
  // A price review that failed in the place or payment step, and a send that failed on the review: by the button.
  assert.deepEqual(checkoutErrors({ stage: "place", fieldError: "", error: "انقطع الاتصال" }), { top: "", action: "انقطع الاتصال" });
  assert.deepEqual(checkoutErrors({ stage: "payment", fieldError: "", error: "انقطع الاتصال" }), { top: "", action: "انقطع الاتصال" });
  assert.deepEqual(checkoutErrors({ stage: "review", fieldError: "", error: "تغيّر السعر" }), { top: "", action: "تغيّر السعر" });
  // A field problem (the fields mark themselves too) at the top, and it hides an older request failure, as before.
  assert.deepEqual(checkoutErrors({ stage: "place", fieldError: "اختاري المحافظة والمنطقة.", error: "انقطع الاتصال" }), { top: "اختاري المحافظة والمنطقة.", action: "" });
  // The customer step asks the server nothing: a failure carried back to it stays at the top, where it always was.
  assert.deepEqual(checkoutErrors({ stage: "customer", fieldError: "", error: "انقطع الاتصال" }), { top: "انقطع الاتصال", action: "" });
  assert.deepEqual(checkoutErrors({ stage: "review", fieldError: "", error: "" }), { top: "", action: "" });
});

/** React Native's BackHandler as it behaves: the newest listener is asked first, until one answers true. */
function fakeBackHandler() {
  const listeners: (() => boolean)[] = [];
  return {
    listeners,
    addEventListener(_event: "hardwareBackPress", listener: () => boolean) {
      listeners.push(listener);
      return { remove: () => { const at = listeners.lastIndexOf(listener); if (at >= 0) listeners.splice(at, 1); } };
    },
    press() { for (let i = listeners.length - 1; i >= 0; i--) if (listeners[i]()) return true; return false; },
  };
}
/** setTimeout as the JS loop runs it: queued, then run in order once the commit's effects are done. */
function fakeTimers() {
  let next = 1;
  const queue = new Map<number, () => void>();
  return {
    schedule: (run: () => void) => { const id = next++; queue.set(id, run); return id; },
    cancel: (id: number) => { queue.delete(id); },
    flush() { for (const [id, run] of [...queue]) { queue.delete(id); run(); } },
    get pending() { return queue.size; },
  };
}

test("the phone's Back steps the checkout even though the shell adds its listener after it, on every change", () => {
  const back = fakeBackHandler();
  const timers = fakeTimers();
  const log: string[] = [];
  const shellBack = () => { log.push("shell closes the checkout"); return true; };
  const stepBack = () => { log.push("checkout steps back"); return true; };
  let checkoutCleanup: (() => void) | undefined, shellCleanup: (() => void) | undefined;
  // One React commit: a child's effects run before its parent's, so the checkout's effect (no deps: every commit) runs,
  // then the shell's, which re-adds its own listener only when its dependencies changed. Timers run after the commit.
  const commit = (shellChanged: boolean) => {
    checkoutCleanup?.();
    checkoutCleanup = holdNewestBack(back, stepBack, timers.schedule, timers.cancel);
    if (shellChanged) { shellCleanup?.(); const h = back.addEventListener("hardwareBackPress", shellBack); shellCleanup = () => h.remove(); }
    timers.flush();
  };
  commit(true);
  assert.equal(back.press(), true);
  assert.deepEqual(log.splice(0), ["checkout steps back"], "the checkout answers before the shell on its first commit");
  // The shell's dependencies change while checkout is open (a layer over it): the shell re-renders the checkout with it
  // and re-adds its own listener, newest for a moment; the checkout's timer puts its listener back on top.
  commit(true);
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"], "and still after the shell re-added its listener");
  commit(false);
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"]);
  assert.equal(back.listeners.length, 2, "one listener each: the re-adds leave nothing behind");
  // Checkout leaves (or reaches its first step): its listener goes, and Back is the shell's again.
  checkoutCleanup!();
  back.press();
  assert.deepEqual(log.splice(0), ["shell closes the checkout"]);
  assert.equal(back.listeners.length, 1);
});

test("a checkout listener cleaned up before its timer ran is never added", () => {
  const back = fakeBackHandler();
  const timers = fakeTimers();
  const cleanup = holdNewestBack(back, () => true, timers.schedule, timers.cancel);
  cleanup();
  timers.flush();
  assert.equal(back.listeners.length, 0);
  assert.equal(timers.pending, 0);
});

test("a Back pressed between a checkout commit and its timer still steps the checkout: the listener is added before the old one goes", () => {
  const back = fakeBackHandler();
  const timers = fakeTimers();
  const log: string[] = [];
  const shellBack = () => { log.push("shell closes the checkout"); return true; };
  const held = newestBack(back, () => { log.push("checkout steps back"); return true; }, timers.schedule, timers.cancel);
  let shellCleanup: (() => void) | undefined;
  const commit = (shellChanged: boolean) => {
    held.refresh();
    if (shellChanged) { shellCleanup?.(); const h = back.addEventListener("hardwareBackPress", shellBack); shellCleanup = () => h.remove(); }
  };
  commit(true);
  timers.flush();
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"]);
  // A keystroke, a spinner tick, a price review: the checkout commits, the shell does not. Back lands before the timer.
  for (let i = 0; i < 5; i++) commit(false);
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"], "no gap where the shell is the newest");
  timers.flush();
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"]);
  assert.equal(back.listeners.length, 2, "one checkout listener after the timer, however many commits came first");
  // The shell re-adds its own: the checkout's timer puts its listener back on top and takes the old one away.
  commit(true);
  timers.flush();
  back.press();
  assert.deepEqual(log.splice(0), ["checkout steps back"]);
  assert.equal(back.listeners.length, 2);
  held.dispose();
  timers.flush();
  back.press();
  assert.deepEqual(log.splice(0), ["shell closes the checkout"]);
  assert.equal(back.listeners.length, 1);
  assert.equal(timers.pending, 0);
});

test("checkout answers the phone's Back and the browser's Back with the step before, newest of the listeners", () => {
  const cart = source("screens/Cart.tsx");
  assert.match(cart, /checkoutBack\(/, "the pure rule decides");
  assert.match(cart, /newestBack\(BackHandler, \(\) => handler\.current\(\)\)/, "the phone's Back, kept newest (tested above)");
  assert.match(cart, /useWebBack\(/, "the browser's Back, Android's gesture and the iOS swipe on the web");
  assert.doesNotMatch(cart, /const stepIndex = Math\.max\(0, stages\.indexOf/, "the step index comes from checkoutSteps");
});

test("checkout shows a failed send right above «تأكيد وإرسال الطلب», and a failed review above its button", () => {
  const cart = source("screens/Cart.tsx");
  const top = cart.indexOf("{!!errors.top && <Banner");
  assert.ok(top > 0, "field problems keep the top banner");
  const send = cart.indexOf('title={recovering ? "تأكيد الإرسال والتحقق"');
  const near = cart.lastIndexOf("{actionError}", send);
  assert.ok(near > cart.indexOf('testID="checkout-sending"') && near < send, "the request's failure sits just above the send button");
  // The place and payment steps: the failure inside the action's box, so the keyboard reveal keeps it with the button.
  assert.ok((cart.match(/\{actionError\}/g) ?? []).length >= 3, "place, payment and review each show it by their button");
  assert.match(cart, /const actionError = !!errors\.action && <Banner tone="danger" message=\{errors\.action\}/);
});

test("data she may copy is selectable: the customer line of checkout, the pending phone, order numbers", () => {
  const cart = source("screens/Cart.tsx");
  assert.equal((cart.match(/<Txt selectable>\{c\.name\} · \{isolateLtr\(formatPhone\(c\.phone\)\)\}<\/Txt>/g) ?? []).length, 3, "the three review cards");
  assert.match(cart, /<Txt selectable>\{p\.p_customer\.name\} · \{isolateLtr\(formatPhone\(p\.p_customer\.phone\)\)\}<\/Txt>/);
  assert.match(source("screens/PersonalShop.tsx"), /<Txt kind="heading" selectable>طلب شخصي \{o\.order_no\}<\/Txt>/);
  assert.match(source("screens/PricingApproval.tsx"), /<Txt kind="small" tone="soft" selectable>طلب \{request\.order_no\} · \{request\.customer_name\}<\/Txt>/);
});

test("the product page and checkout make room for the keyboard on both phones and the web (shop-01, shop-m1)", () => {
  // Landed with #251 (useKeyboardRoom / useKeyboardReveal): kept here so a later change cannot drop it.
  const cart = source("screens/Cart.tsx");
  assert.match(cart, /useKeyboardReveal\(/);
  assert.match(cart, /<KeyboardRoom reveal style=\{\{ flex: 1 \}\}>\{children\}<\/KeyboardRoom>/, "the web keeps its keyboard layer");
  assert.match(cart, /paddingBottom: keyboardInset/);
  const product = source("screens/Product.tsx");
  assert.match(product, /useKeyboardRoom\(frame, room\)/);
});

// ---- Personal shop (shop-02, shop-03, shop-13, shop-15) -----------------------------------------------------------
test("a draft that cannot be read is never overwritten: the screen says so and retries, it never sets ready", () => {
  const shop = source("screens/PersonalShop.tsx");
  const restore = shop.slice(shop.indexOf('vault.get<Draft>(key + ".draft")'), shop.indexOf("}, [key, attempt]);"));
  assert.ok(restore.length > 40, "the restore effect re-runs on a retry");
  const failure = restore.slice(restore.indexOf(".catch("));
  assert.match(failure, /setRestoreFailed\(true\)/);
  assert.doesNotMatch(failure, /setReady\(true\)/, "ready would let the draft-save effect write an empty draft over the stored one");
  assert.match(shop, /if \(restoreFailed\)/);
  assert.match(shop, /title="إعادة المحاولة"[\s\S]{0,160}setAttempt\(/);
});

test("the cancel sheet shows its own failure above its buttons, in the sheet's footer", () => {
  const shop = source("screens/PersonalShop.tsx");
  const sheet = element(shop, shop.indexOf('<Sheet\n          title="إلغاء الطلب الشخصي"'), "Sheet");
  const footer = sheet.slice(sheet.indexOf("footer={"));
  assert.ok(footer.indexOf('errorAt === "cancel"') >= 0 && footer.indexOf("<Banner") < footer.indexOf('title="تأكيد الإلغاء وفك الحجز"'), "the failure above the buttons");
  assert.match(shop, /run\(async \(\) => \{\n\s*await personalOrders\.cancel\(cancel\.id\);[\s\S]{0,360}\}, "cancel"\)/, "a cancel's failure is marked as the sheet's");
  assert.match(shop, /onPress=\{\(\) => \{ setCancel\(o\); clearError\("cancel"\); \}\}/, "opening the sheet clears an old failure");
});

test("the personal checkout shows a failed review or payment right above its button; the page banner is for the rest", () => {
  const shop = source("screens/PersonalShop.tsx");
  assert.match(shop, /\{!!error && errorAt === "page" && <Banner tone="danger" message=\{error\} \/>\}/);
  const review = shop.indexOf('title="مراجعة السعر والرصيد"');
  const confirm = shop.indexOf('title="تأكيد الطلب والدفع من رصيدي"');
  const verify = shop.indexOf('title="التحقق من الإرسال نفسه"');
  for (const [at, what] of [[review, "review"], [confirm, "confirm"], [verify, "verify"]] as const) {
    const before = shop.lastIndexOf("{checkoutError}", at);
    assert.ok(before > 0 && at - before < 400, `the failure sits right above the ${what} button`);
  }
  assert.match(shop, /run\(\(\) => review\(\), "checkout"\)/);
  assert.match(shop, /run\(send, "checkout"\)/);
});

test("the personal checkout is a plain scroll view that follows the window; FlashList only holds rows", () => {
  const shop = source("screens/PersonalShop.tsx");
  // An empty FlashList holding the whole form as its header kept its keyboard-time height after the keyboard closed on
  // Android Chrome and cut off the review: the checkout, which has no rows, scrolls in a ScrollView as before.
  const at = shop.indexOf('view === "checkout" ? (');
  assert.ok(at > 0, "the checkout has its own scroll view");
  const scroll = element(shop, shop.indexOf("<ScrollView", at), "ScrollView");
  assert.match(shop.slice(at), /^view === "checkout" \? \(\n\s*checkoutFrame\(\n\s*<ScrollView/, "right where the checkout view starts");
  assert.match(shop, /const checkoutFrame = [^\n]*\n\s*\? <KeyboardRoom reveal style=\{\{ flex: 1 \}\}>/, "the web keeps its keyboard layer");
  assert.match(scroll, /keyboardShouldPersistTaps="handled"/);
  assert.match(scroll, /\{header\}/);
});

test("the personal checkout's review and confirm buttons are the keyboard reveal's action, with their failure", () => {
  const shop = source("screens/PersonalShop.tsx");
  for (const title of ['title="مراجعة السعر والرصيد"', 'title="تأكيد الطلب والدفع من رصيدي"']) {
    const at = shop.indexOf(title);
    const box = shop.lastIndexOf("<View", at);
    assert.match(shop.slice(box, at), /<View ref=\{keyboardAction\} collapsable=\{false\}[^>]*>\s*\{checkoutError\}/, `${title} sits in the reveal's action box with its failure`);
  }
  assert.match(shop, /useKeyboardReveal\(/, "the phones keep the action above the keyboard, as the cart does");
});

test("the personal shop's products and history are a virtualised list with an empty state", () => {
  const shop = source("screens/PersonalShop.tsx");
  assert.match(shop, /<FlashList/);
  assert.doesNotMatch(shop, /\{shownProducts\s*\.map\(/, "products are list items, not drawn by a map inside the scroll view");
  assert.doesNotMatch(shop, /\{orders\.map\(\(o\) =>/, "orders too");
  assert.match(shop, /ListHeaderComponent=\{header\}/);
  assert.match(shop, /ListEmptyComponent=\{empty\}/);
  assert.match(shop, /keyboardShouldPersistTaps="handled"/);
  assert.match(shop, /getItemType=\{\(entry\) => entry\.kind\}/, "products and orders recycle in their own pools");
});

// ---- Pricing sheet (shop-12) --------------------------------------------------------------------------------------
test("the pricing decision: everything by the footer while the keyboard is down, only the primary while it is up", () => {
  // Keyboard down: the error above both buttons, all of them in the footer (seen without scrolling).
  assert.deepEqual(decisionPlacement({ keyboardOpen: false, roomAbove: 300, textScale: 1.24 }), { footer: ["error", "primary", "secondary"], body: [] });
  // Keyboard up (a profit or the reason being typed): the footer keeps only the primary action, so the room above the
  // keyboard stays the field's; the error and the way back follow the field in the body.
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 500, textScale: 1 }), { footer: ["primary"], body: ["error", "secondary"] });
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 407, textScale: 1 }), { footer: ["primary"], body: ["error", "secondary"] });
});

test("too little room above the keyboard: the whole decision follows the field, so the field is never covered", () => {
  // 320 × 568 with the largest text: 308 px above the keyboard, a three-line title and a fixed footer left the reason
  // field one line (none once an error had joined). The primary action then comes right under the field, in the body.
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 308, textScale: 1.24 }), { footer: [], body: ["error", "primary", "secondary"] });
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 308, textScale: 1 }), { footer: [], body: ["error", "primary", "secondary"] });
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 407, textScale: 1.24 }), { footer: [], body: ["error", "primary", "secondary"] });
  // The rule reads her text size: the same room is enough at the normal size.
  assert.deepEqual(decisionPlacement({ keyboardOpen: true, roomAbove: 420, textScale: 1 }).footer, ["primary"]);
});

test("the pricing sheet places its decision with decisionPlacement and reads the keyboard on both platforms", () => {
  const pricing = source("screens/PricingApproval.tsx");
  const sheet = element(pricing, pricing.indexOf("<Sheet"), "Sheet");
  assert.match(sheet.slice(0, sheet.indexOf(">\n")), /footer=\{footer\}/);
  assert.match(pricing, /decisionPlacement\(\{ \.\.\.useKeyboardAbove\(\), textScale: useTextScale\(\) \}\)/);
  assert.match(pricing, /\{ keyboardOpen: web\.open, roomAbove: web\.top \}/, "the browser's keyboard (react-native-web sends no Keyboard events of its own)");
  assert.match(pricing, /Keyboard\.addListener\(Platform\.OS === "ios" \? "keyboardWillShow" : "keyboardDidShow"/, "the phones' keyboard");
  for (const part of ['title="تأكيد الرفض"', 'title="العودة للتسعير"', 'title="اعتماد الربح والإضافات"', 'title="رفض الإضافات"', 'title="رجوع إلى الطلب"', '<Banner key="error" tone="danger"'])
    assert.ok(pricing.includes(part), `${part} is still offered`);
});

// ---- Screens follow the window on the web (Android Chrome's keyboard) ---------------------------------------------
test("a screen pinned by Reanimated's web entrance is released, so it follows the window again", () => {
  // Reanimated (web) ends a custom Keyframe entrance by pinning the element at the size it had then: absolute, with px
  // width and height. A screen entered with the window full height kept that height under Android Chrome's keyboard
  // (resizes-content), and one entered with the keyboard up kept the short height after it closed.
  const pinned = () => ({ position: "absolute", top: "64px", left: "0px", width: "412px", height: "762px", margin: "0px" });
  const style = pinned();
  assert.equal(releasePinnedLayer(style, {}), true);
  assert.deepEqual(style, { position: "", top: "", left: "", width: "", height: "", margin: "" });
  // An entrance in progress whose keyframes move the origin is absolute without a size: left alone.
  const moving = { position: "absolute", top: "", left: "", width: "", height: "", margin: "" };
  assert.equal(releasePinnedLayer(moving, {}), false);
  assert.equal(moving.position, "absolute");
  // The copy that plays a screen's exit, and a screen kept only for its exit, stay pinned where they were.
  for (const flags of [{ isDummy: true }, { removedAfterAnimation: true }]) {
    const exiting = pinned();
    assert.equal(releasePinnedLayer(exiting, flags), false);
    assert.equal(exiting.height, "762px");
  }
  // A screen laid out by the flex layout (no inline position) is left as it is.
  const flowing = { position: "", top: "", left: "", width: "", height: "", margin: "" };
  assert.equal(releasePinnedLayer(flowing, {}), false);
});

// One mechanism since the merge with main's #269 (8 December 2026): the shell's screens take the same `webUnpin` ref as
// the Plus layers and the product's cart card (web/unpinLayer.ts, tests/web-layer-pin.test.ts), instead of a second
// hook that looked the screens up by testID after each change of the top screen. The ref lands on every screen as it
// mounts, so nothing has to be looked up again.
test("the shell releases its screens on the web through the shared unpin ref; the phones are untouched", () => {
  const shell = readFileSync(new URL("../src/live/Shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /ref=\{webUnpin\}[^>]*testID="shell-layer"/);
  assert.doesNotMatch(shell, /useLayersFollowWindow/, "no second unpinning system");
  const unpin = source("web/unpinLayer.ts");
  assert.match(unpin, /export const webUnpin = typeof document === "undefined" \? undefined/, "the phones are untouched");
  assert.match(unpin, /attributeFilter: \["style"\]/, "only the layer's own style is watched, not the whole page");
  assert.match(unpin, /releasePinnedLayer\(element\.style/, "the ref applies the rule tested above");
});

// ---- Catalogue filter (shop-22) -----------------------------------------------------------------------------------
test("the filter sheet says while she types that «إلى» is below «من», and disables «عرض النتائج» until fixed", () => {
  const catalog = source("screens/Catalog.tsx");
  assert.match(catalog, /const inverted = /);
  assert.match(catalog, /label="إلى"[^\n]*error=\{inverted \? /);
  assert.match(catalog, /<Button title=\{count == null \? "عرض النتائج" : `عرض النتائج \(\$\{count\}\)`\} disabled=\{inverted\} onPress=\{submit\} \/>/);
  assert.match(catalog, /if \(low != null && high != null && low > high\) throw Error/, "submit keeps its own guard");
});

// ---- Cards: type scale, corners, press, live reduced motion (shop-09, shop-19, shop-20, shop-14) -------------------
test("the shop and tile cards use the kit's type roles and reserve two lines from the role at her text size", () => {
  const cards = source("storefront/cards.tsx");
  const styles = cards.slice(cards.indexOf("const useStyles"));
  for (const name of ["shopName", "shopAmount", "shopRange", "shopNote", "name"]) {
    const rule = styles.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`));
    if (!rule) continue;
    assert.doesNotMatch(rule[1], /lineHeight|fontSize/, `${name} sets no fixed size or line height`);
  }
  assert.match(cards, /2 \* Math\.round\(scale\.small\.line \* textScale\)/, "the shop card's name keeps two lines of its role");
  assert.match(cards, /2 \* Math\.round\(scale\.body\.line \* textScale\)/, "the tile's name too");
  assert.doesNotMatch(cards, /size=\{11\.5\}/, "no 11.5 px Arabic under the name");
});

test("rounded shop surfaces use continuous corners (iOS), capsules stay round", () => {
  const cards = source("storefront/cards.tsx");
  for (const name of ["tile", "tileImage", "shop", "shopImage", "rowQuick"])
    assert.match(cards, new RegExp(`\\n  ${name}: \\{[^}]*\\.\\.\\.continuous`), `${name} is continuous`);
  assert.doesNotMatch(cards.match(/\n {2}category: \{[^}]*\}/)![0], /continuous/, "a pill keeps its round ends");
  const home = source("screens/Home.tsx");
  // The «today» strip («daily») left Home for the home stage in main's #272; the stage's frame is the kit's HeroStage.
  for (const name of ["categoryCard", "categoryPhoto", "railProduct", "railImage", "pickupShortcut", "followRow"])
    assert.match(home, new RegExp(`\\n  ${name}: \\{[^}]*\\.\\.\\.continuous`), `home ${name} is continuous`);
});

test("every shop Pressable answers on pressIn: the list row's quick add, the related products (with a name)", () => {
  const cards = source("storefront/cards.tsx");
  assert.match(cards, /style=\{\(\{ pressed \}\) => \[styles\.shopAdd,[^\]]+compact && styles\.rowQuick,[^\]]+pressed && styles\.pressed\]\}/);
  const stepper = source("storefront/CardStepper.tsx");
  for (const style of ["edit", "button", "one"]) {
    const keys = stepper.split("\n").filter((line) => line.includes("style={({ pressed }) => [styles." + style));
    assert.equal(keys.length, style === "button" ? 2 : 1);
    for (const key of keys) assert.match(key, /pressed && styles\.pressed/, style + " has press feedback");
  }
  const product = source("screens/Product.tsx");
  assert.match(product, /accessibilityLabel=\{hideAmounts\s*\?\s*item\.name\s*:\s*relatedLabel\(item, now\)\}/);
});

test("the shop files follow reduced motion live, never Reanimated's start-up reading", () => {
  for (const file of ["screens/Product.tsx", "screens/Cart.tsx", "screens/PersonalShop.tsx", "screens/PricingApproval.tsx", "screens/Catalog.tsx",
    "screens/Home.tsx", "screens/ProductsHome.tsx", "storefront/cards.tsx", "storefront/PersonalHomeCards.tsx", "storefront/CartFly.tsx"]) {
    assert.doesNotMatch(source(file), /\buseReducedMotion\b(?!Setting)/, `${file} reads reduced motion live (useReducedMotionSetting)`);
  }
  assert.match(source("storefront/CartFly.tsx"), /useReducedMotionSetting\(\)/);
});

// ---- Home's balance card (shop-17) --------------------------------------------------------------------------------
// Since main's #272 the balance is a panel of the home stage (StagePanels.tsx), drawn from the statement Home already
// holds: the panel joins the stage only once the statement is there, so it never waits in words or in a blank row, and
// a failed read leaves the other panels turning (the wallet's own screen keeps its retry). The old card's skeleton and
// retry (BalanceSnapshot) went with the card.
test("the home balance panel joins the stage only with a loaded statement, never as a loading line", () => {
  const panels = source("storefront/StagePanels.tsx");
  const balance = panels.slice(panels.indexOf("    balance: () => {"), panels.indexOf("    balance: () => {") + 400);
  assert.match(balance, /if \(!data\.wallet\) return null;/);
  assert.doesNotMatch(panels, /جارٍ تحميل الرصيد/, "no loading line in words");
});
