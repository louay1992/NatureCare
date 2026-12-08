import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { checkoutBack, checkoutErrors, checkoutStages, previousStage, stageIndex } from "../src/live/storefront/checkoutSteps.ts";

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

test("checkout answers the phone's Back and the browser's Back with the step before, newest of the listeners", () => {
  const cart = source("screens/Cart.tsx");
  assert.match(cart, /checkoutBack\(/, "the pure rule decides");
  assert.match(cart, /BackHandler\.addEventListener\("hardwareBackPress"/, "the phone's Back");
  assert.match(cart, /useWebBack\(/, "the browser's Back, Android's gesture and the iOS swipe on the web");
  // The shell adds its own listener again whenever its state changes: the checkout's is added after every commit, on a
  // timer that runs after the shell's effect, so it stays the newest and answers first.
  assert.match(cart, /setTimeout\(\(\) => \{ subscription = BackHandler\.addEventListener/);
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
test("the pricing sheet keeps its error and decision buttons in the footer, above the keyboard", () => {
  const pricing = source("screens/PricingApproval.tsx");
  const sheet = element(pricing, pricing.indexOf("<Sheet"), "Sheet");
  const opening = sheet.slice(0, sheet.indexOf(">\n"));
  assert.match(opening, /footer=\{footer\}/);
  const footer = pricing.slice(pricing.indexOf("const footer ="), pricing.indexOf("return (\n    <Sheet"));
  for (const part of ['<Banner tone="danger"', 'title="تأكيد الرفض"', 'title="العودة للتسعير"', 'title="اعتماد الربح والإضافات"', 'title="رفض الإضافات"', 'title="رجوع إلى الطلب"'])
    assert.ok(footer.includes(part), `${part} is in the footer`);
  const body = sheet.slice(sheet.indexOf(">\n"));
  assert.doesNotMatch(body, /<Button /, "no decision button left in the scrolling body");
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
  for (const name of ["daily", "categoryCard", "categoryPhoto", "railProduct", "railImage", "pickupShortcut", "followRow"])
    assert.match(home, new RegExp(`\\n  ${name}: \\{[^}]*\\.\\.\\.continuous`), `home ${name} is continuous`);
});

test("every shop Pressable answers on pressIn: the list row's quick add, the related products (with a name)", () => {
  const cards = source("storefront/cards.tsx");
  assert.match(cards, /style=\{\(\{ pressed \}\) => \[styles\.rowQuick, \{ backgroundColor: color\.brandSoft \}, pressed && styles\.pressed\]\}/);
  const product = source("screens/Product.tsx");
  assert.match(product, /accessibilityLabel=\{relatedLabel\(item\)\}/);
});

test("the shop files follow reduced motion live, never Reanimated's start-up reading", () => {
  for (const file of ["screens/Product.tsx", "screens/Cart.tsx", "screens/PersonalShop.tsx", "screens/PricingApproval.tsx", "screens/Catalog.tsx",
    "screens/Home.tsx", "screens/ProductsHome.tsx", "storefront/cards.tsx", "storefront/PersonalHomeCards.tsx", "storefront/CartFly.tsx"]) {
    assert.doesNotMatch(source(file), /\buseReducedMotion\b(?!Setting)/, `${file} reads reduced motion live (useReducedMotionSetting)`);
  }
  assert.match(source("storefront/CartFly.tsx"), /useReducedMotionSetting\(\)/);
});

// ---- Home's balance card (shop-17) --------------------------------------------------------------------------------
test("the home balance card waits as a skeleton the size of the amount and retries a failure itself", () => {
  const home = source("storefront/PersonalHomeCards.tsx");
  const balance = home.slice(home.indexOf("function BalanceSnapshot"), home.indexOf("const useStyles"));
  assert.match(balance, /<SkeletonBlock/);
  assert.doesNotMatch(balance, /جارٍ تحميل الرصيد/, "no loading line in words");
  assert.match(balance, /\}, \[revised, attempt\]\);/, "a retry loads again");
  assert.match(balance, /accessibilityRole="button"[^>]*onPress=\{\(\) => setAttempt\(\(n\) => n \+ 1\)\}/);
  assert.match(balance, /إعادة المحاولة/);
});
