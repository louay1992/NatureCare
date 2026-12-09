import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { applyButton, dateRangeProblem } from "../src/live/storefront/orderToolbar.ts";

// «طلباتي», the customers, the notices and their sheets after the Apple fluid-design pass (plan P4, December 2026).
const path = (file: string) => new URL(`../src/live/${file}`, import.meta.url);
const source = (file: string) => readFileSync(path(file), "utf8");
const owned = ["screens/Customers.tsx", "screens/Orders.tsx", "screens/OrderChanges.tsx", "screens/Activity.tsx", "storefront/OutboxPanel.tsx",
  "storefront/WebRefresh.tsx", "storefront/OrdersToolbar.tsx", "storefront/DraftSheet.tsx", "storefront/NotificationCenter.tsx",
  "storefront/NotificationBell.tsx", "storefront/OrderReviewPanel.tsx", "storefront/DateField.tsx", "storefront/SearchSelect.tsx",
  "storefront/PrefRows.tsx", "storefront/DeliveryMotion.tsx"];

/** Every JSX element (opening or self-closing) named `tag` in a file, with its own props and the elements inside it. */
function elements(file: string, tag: string) {
  const text = source(file);
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { props: string; inside: string }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === tag)
      found.push({ props: node.openingElement.attributes.getText(), inside: node.children.map((child) => child.getText()).join("\n") });
    else if (ts.isJsxSelfClosingElement(node) && node.tagName.getText() === tag) found.push({ props: node.attributes.getText(), inside: "" });
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

// ---- The date range is checked while she picks it (OC-15) ----------------------------------------------------------
test("a start after the end is a problem as soon as both are picked; one side alone or the same day is fine", () => {
  assert.equal(dateRangeProblem("", ""), null);
  assert.equal(dateRangeProblem("2026-12-01", ""), null);
  assert.equal(dateRangeProblem("", "2026-12-01"), null);
  assert.equal(dateRangeProblem("2026-12-01", "2026-12-04"), null);
  assert.equal(dateRangeProblem("2026-12-04", "2026-12-04"), null, "one day is a range");
  assert.equal(dateRangeProblem("2026-12-05", "2026-12-01"), "تاريخ البداية بعد تاريخ النهاية. اختاري بداية قبل النهاية أو في يومها.");
  // Arabic-Indic digits read as the same days (the calendar never sends them, a pasted value might).
  assert.equal(dateRangeProblem("٢٠٢٦-١٢-٠٥", "2026-12-01")?.startsWith("تاريخ البداية بعد"), true);
});

test("a malformed day says what is wrong instead of applying nothing", () => {
  assert.equal(dateRangeProblem("2026-13-40", ""), "التاريخ غير صالح.");
  assert.equal(dateRangeProblem("5/12/2026", ""), "اكتبي التاريخ بالصيغة سنة-شهر-يوم.");
});

test("the sheet's button names the result, waits while the range is wrong, and never claims a count it cannot know", () => {
  assert.deepEqual(applyButton(3, null), { title: "عرض 3 طلبات", disabled: false });
  assert.deepEqual(applyButton(0, null), { title: "تطبيق التصفية · لا نتائج", disabled: false });
  assert.deepEqual(applyButton(undefined, null), { title: "تطبيق التصفية", disabled: false });
  assert.deepEqual(applyButton(undefined, "تاريخ البداية بعد تاريخ النهاية. اختاري بداية قبل النهاية أو في يومها."),
    { title: "تاريخ البداية بعد النهاية", disabled: true });
  assert.deepEqual(applyButton(undefined, "التاريخ غير صالح."), { title: "التاريخ غير صالح", disabled: true });
});

test("the orders sheet shows the range problem under the second date and passes the button's state on", () => {
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /dateRangeProblem\(draft\.from, draft\.until\)/);
  assert.match(orders, /applyButton\(draftCount, rangeProblem\)/);
  const until = orders.indexOf('label="حتى تاريخ"');
  const banner = orders.indexOf("rangeProblem && <Banner", until);
  assert.ok(until > 0 && banner > until && banner - until < 400, "the problem sits right under «حتى تاريخ»");
});

// ---- Sheets leave the way they came (OC-03) ------------------------------------------------------------------------
test("a save, a pick or «الإبقاء» closes the sheet with its own exit, never by unmounting it", () => {
  const changes = source("screens/OrderChanges.tsx");
  // The edit and the cancel close through the sheet once it is no longer busy; the parent forgets them in onClose.
  assert.equal((changes.match(/closeRef=\{sheet\}/g) ?? []).length, 2, "both order sheets hand their close to a ref");
  assert.equal((changes.match(/if \(closing && !busy\) sheet\.current\?\.\(\)/g) ?? []).length, 2, "each closes once the save has finished");
  assert.doesNotMatch(changes, /setBusy\(false\);\s*close\(\);/, "no unmount right after a save");
  assert.doesNotMatch(changes, /title="الإبقاء على الطلب" disabled=\{busy\} onPress=\{close\}/);
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /closeRef=\{filterSheet\}/);
  assert.match(orders, /if \(applyFilters\(\)\) filterSheet\.current\?\.\(\)/);
  const apply = orders.slice(orders.indexOf("function applyFilters"), orders.indexOf("const showAll"));
  assert.doesNotMatch(apply, /setDraft\(undefined\)/, "applying leaves the draft to the sheet's onClose");
  const outbox = source("storefront/OutboxPanel.tsx");
  assert.match(outbox, /closeRef=\{sheet\}/);
  assert.doesNotMatch(outbox, /title="الإبقاء على الطلب"[^\n]*onPress=\{\(\) => setDiscarding\(undefined\)\}/);
  for (const file of ["storefront/DateField.tsx", "storefront/SearchSelect.tsx"]) {
    const text = source(file);
    assert.match(text, /closeRef=\{sheet\}/, `${file} closes its sheet through the ref`);
    assert.doesNotMatch(text, /onChange\([^)]*\);[^\n]*setOpen\(false\)/, `${file} never unmounts its sheet on a pick`);
  }
});

// ---- Failure is said where the success would have been (OC-05, OC-06, OC-17) ----------------------------------------
test("a failed refresh offers a retry and an empty list does not contradict the error", () => {
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /<Banner tone="danger" message=\{error\} action=\{\{ title: "إعادة المحاولة"/);
  assert.match(orders, /تعذّر تحميل الطلبات/);
});

test("the computer's refresh shows no success check after a failed refresh", () => {
  const refresh = source("storefront/WebRefresh.tsx");
  assert.match(refresh, /failed\?: boolean/);
  assert.match(refresh, /"failed"/, "a failed phase of its own");
  assert.match(refresh, /تعذّر التحديث/);
  assert.match(source("screens/Orders.tsx"), /<WebRefreshButton quiet failed=\{!!error\}/);
  assert.match(source("screens/Activity.tsx"), /<WebRefreshButton quiet slim failed=\{failed\}/);
});

test("hiding a sent order from the phone reports a failure and cannot be pressed twice", () => {
  const outbox = source("storefront/OutboxPanel.tsx");
  assert.doesNotMatch(outbox, /onPress=\{\(\) => void actions\.discard\(entry\.id\)\}/);
  assert.match(outbox, /تعذّر الإخفاء من الهاتف/);
  const dismiss = elements("storefront/OutboxPanel.tsx", "Pressable").find(({ props }) => props.includes("إخفاء من الطلبات المحفوظة"));
  assert.ok(dismiss && /disabled=\{hiding\}/.test(dismiss.props), "the × waits while it runs");
});

// ---- Reachable actions on the customers list (OC-M1, OC-12, OC-10) ---------------------------------------------------
test("call and WhatsApp are siblings of the row's button, never inside it", () => {
  const rows = elements("screens/Customers.tsx", "Pressable").filter(({ props }) => props.includes("طلبات ${item.name}"));
  assert.equal(rows.length, 1);
  assert.doesNotMatch(rows[0].inside, /ContactButtons/);
  const customers = source("screens/Customers.tsx");
  assert.match(customers, /width \/ textScale < 360/, "a narrow window or a large text puts the buttons on their own line");
  // The whole card dips on the touch (opacity 0.74, and a 0.98 shrink unless reduced motion asks for stillness).
  assert.match(customers, /onPressIn=\{\(\) => held\.set\(1\)\}/);
  assert.match(customers, /useReducedMotionSetting\(\)/);
});

test("the customers list filters once per search, not on every scroll event", () => {
  assert.match(source("screens/Customers.tsx"), /useMemo\(\(\) => customers\.filter/);
});

test("the orders list hands FlashList the same renderItem and header while she scrolls", () => {
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /const renderOrder = useCallback\(/);
  assert.match(orders, /const listHeader = useMemo\(/);
  assert.match(orders, /renderItem=\{renderOrder\}/);
  assert.match(orders, /ListHeaderComponent=\{listHeader\}/);
});

// ---- Wayfinding inside the edit sheet (OC-14) -----------------------------------------------------------------------
test("the edit sheet moves the focus to the step's title, and Back from the review goes back to the edit", () => {
  const changes = source("screens/OrderChanges.tsx");
  assert.match(changes, /focusKey=\{step\}/);
  assert.match(changes, /via === "back" && step === "review"/);
});

// ---- Motion follows the live reduced-motion setting and the tokens (OC-07, OC-16) ------------------------------------
test("no file of this package reads Reanimated's start-up reduced-motion hook", () => {
  const stale = owned.filter((file) => /\buseReducedMotion\b(?!Setting)/.test(source(file)));
  assert.deepEqual(stale, []);
});

test("the toolbar and its pieces move on the shared curves, and the focus wash stops at once under reduced motion", () => {
  const toolbar = source("storefront/OrdersToolbar.tsx");
  assert.doesNotMatch(toolbar, /Easing\.bezier/);
  assert.doesNotMatch(source("screens/Orders.tsx"), /Easing\.bezier/);
  assert.match(toolbar, /wash\.set\(still \? 0 : withTiming\(0/);
});

test("a preferences choice opens with its pill already on the chosen option", () => {
  const prefs = source("storefront/PrefRows.tsx");
  assert.match(prefs, /if \(!measured\.current\) \{ measured\.current = true; offset\.set\(index \* next\); \}/);
});

// ---- Data that can be copied, digits that hold still, continuous corners (OC-08, OC-09, OC-18, OC-13) -----------------
test("order and customer details can be long-pressed and copied; the cards stay unselectable", () => {
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /<Txt kind="title" selectable style=\{orderStyles\.title\}>طلب \{o\.order_no\}<\/Txt>/);
  assert.match(orders, /<Txt selectable>\{o\.customer_name\}<\/Txt>/);
  assert.match(orders, /<SyrianMobileText value=\{o\.customer_phone\}/);
  assert.match(orders, /<Txt tone="soft" selectable>\{o\.customer_address\}<\/Txt>/);
  // A note is a sentence: past a few words it goes under its label, so a large text never squeezes the label to a letter.
  assert.match(orders, /<Row label="ملاحظة الطلب" value=\{o\.customer_note\} tone="soft" selectable stacked=\{o\.customer_note\.length > 24\} \/>/);
  const card = orders.slice(orders.indexOf("export function OrderCard"), orders.indexOf("const initialFlags"));
  assert.doesNotMatch(card, /selectable/);
  const customers = source("screens/Customers.tsx");
  assert.match(customers, /<SyrianMobileText tone="onHero" value=\{customer\.phone\}/);
  // The number has a separate selectable LTR run, so copying it cannot carry the old invisible bidi wrappers.
  assert.match(source("SyrianMobileText.tsx"), /<Txt \{\.\.\.props\} selectable/);
  assert.match(customers, /<Txt kind="small" tone="onHero" selectable>\{customer\.address\}<\/Txt>/);
  assert.match(source("storefront/OutboxPanel.tsx"), /<Txt selectable>\{discarding\.packet\.p_customer\.name\}/);
});

test("numbers that change in place keep their width", () => {
  const changes = source("screens/OrderChanges.tsx");
  const compare = changes.slice(changes.indexOf("function CompareRow"), changes.indexOf("function EditOrderSheet"));
  assert.equal((compare.match(/numeric/g) ?? []).length >= 3, true, "the row, the new value and the old one");
  const activity = source("screens/Activity.tsx");
  assert.match(activity, /<ValuePulse value=\{entries\.length\}><Txt kind="caption" tone="soft" numeric/);
  assert.match(activity, /<Txt kind="caption" tone="soft" numeric>\{count\}<\/Txt>/);
  assert.match(source("storefront/NotificationCenter.tsx"), /<ValuePulse value=\{unread\}><Txt kind="caption" numeric/);
  assert.match(source("storefront/NotificationBell.tsx"), /maxFontSizeMultiplier=\{1\} numeric/);
  assert.match(source("storefront/OutboxPanel.tsx"), /value=\{money\(entry\.expected\.total\)\} numeric/);
});

test("rounded surfaces of this area use continuous corners", () => {
  for (const [file, style] of [["screens/Orders.tsx", "record:"], ["screens/Customers.tsx", "customer:"], ["screens/Activity.tsx", "group:"],
    ["storefront/OutboxPanel.tsx", "card:"], ["screens/OrderChanges.tsx", "line:"], ["storefront/NotificationCenter.tsx", "surface:"]] as const) {
    const text = source(file);
    const at = text.indexOf(`  ${style}`);
    assert.ok(at > 0, `${file} has ${style}`);
    assert.match(text.slice(at, text.indexOf("}", at) + 1), /\.\.\.continuous/, `${file} ${style} is continuous`);
  }
});

test("the notices' loading rows sweep like every other placeholder", () => {
  const activity = source("screens/Activity.tsx");
  const skeleton = activity.slice(activity.indexOf("function RowSkeleton"), activity.indexOf("function KindSheet"));
  assert.match(skeleton, /<SkeletonBlock/);
  assert.doesNotMatch(skeleton, /styles\.bar/);
});

test("the notices' tools row wraps before an action leaves the screen", () => {
  const activity = source("screens/Activity.tsx");
  assert.match(activity, /tools: \{ \.\.\.rtlRow, flexWrap: "wrap", rowGap: space\.xs/);
  assert.match(activity, /readAll: \{[^}]*flexShrink: 0/);
  assert.match(activity, /kind: \{[^}]*flexShrink: 1/);
});

test("the order record's header wraps a long status under the title instead of overflowing", () => {
  const orders = source("screens/Orders.tsx");
  assert.match(orders, /header: \{ \.\.\.rtlRow, flexWrap: "wrap", rowGap: space\.xs, justifyContent: "space-between"/);
  assert.match(orders, /title: \{ flexShrink: 1 \}/);
});
