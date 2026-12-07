import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// React Native's Pressable draws nothing when it is pressed: no dim, no ripple, no highlight. Unless the call site asks
// for a press state, a tap on a row, a tab, a pill, an icon button or an image overlay shows nothing until the action
// lands, and nothing at all when the action is quiet (a toggle that only flips a label, a sheet that opens slowly on a
// cold device). The marketer found thirty-one such places (December 2026): the kit's ready-made controls had feedback,
// every hand-built Pressable beside them did not, and nothing stopped the next one from joining them. This check walks
// every Pressable the marketer app renders, its own and the shared kit's, and fails on one that cannot show it was
// touched. A press state is any of the house idioms: a style function that reads `pressed` (`pressed && styles.pressed`),
// a children function that reads it, an Android ripple, or an animation driven from onPressIn/onPressOut (PressCard,
// AuthAction and the kit's springy controls).

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const sources = ["apps/marketer/src", "packages/naturecare-ui/src"];
const pressables = new Set(["Pressable", "Animated.Pressable", "AnimatedPressable", "TouchableWithoutFeedback", "TouchableNativeFeedback"]);

// The places that are right without a press state, each for a reason read in the code. An entry names its file and a
// fragment of the element's own props that stays put when lines move (a label, a test id, the handler), never a line.
const exceptions: { file: string; fragment: string; reason: string }[] = [
  { file: "apps/marketer/src/live/storefront/NotificationCenter.tsx", fragment: 'accessibilityLabel="إغلاق الإشعارات"',
    reason: "the scrim behind the notification centre: the centre leaving is the response to the tap" },
  { file: "packages/naturecare-ui/src/PlacePicker.tsx", fragment: 'accessibilityLabel="إغلاق النافذة"',
    reason: "the scrim behind the place picker sheet: the sheet sliding away is the response" },
  { file: "packages/naturecare-ui/src/Celebration.tsx", fragment: "onPress={close}",
    reason: "the hidden scrim behind a celebration card: the card leaving is the response" },
  { file: "packages/naturecare-ui/src/Tooltip.tsx", fragment: 'accessibilityLabel="إغلاق التلميح"',
    reason: "the full-screen catcher that dismisses a tooltip (captain only): the bubble fading is the response" },
  { file: "apps/marketer/src/live/screens/ProductsHome.tsx", fragment: "onPress={() => inputRef.current?.focus()}",
    reason: "not an accessibility element: it only focuses the products search field, whose focus ring is the response" },
  { file: "apps/marketer/src/live/storefront/OrdersToolbar.tsx", fragment: "onPress={() => input.current?.focus()}",
    reason: "not an accessibility element: it only focuses the orders search field, whose focus ring is the response" },
  { file: "apps/marketer/src/live/plus/PlusHeader.tsx", fragment: 'testID="plus-card"',
    reason: "the card-wide occasion replay: hidden from accessibility, inert when nothing can replay, and the replay is the response; dimming the whole hero on every touch would be wrong" },
  { file: "packages/naturecare-ui/src/Toast.tsx", fragment: 'accessibilityHint="اضغط للإخفاء"',
    reason: "tap to dismiss a toast: the toast leaves at once" },
  { file: "packages/naturecare-ui/src/SwipeConfirm.tsx", fragment: 'accessibilityHint={hint + "، أو انقر مرتين للتأكيد"}',
    reason: "a drag-to-confirm track (captain only): a tap nudges the thumb to teach the drag, and the drag moves it" },
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return name.endsWith(".tsx") ? [path] : [];
  });
}

/** Whether a function's first parameter destructures `pressed`, as `({ pressed }) => …` does. */
function readsPressed(node: ts.Node | undefined): boolean {
  if (!node || !(ts.isArrowFunction(node) || ts.isFunctionExpression(node))) return false;
  const first = node.parameters[0]?.name;
  return !!first && ts.isObjectBindingPattern(first)
    && first.elements.some((element) => (element.propertyName ?? element.name).getText() === "pressed");
}

type Bare = { file: string; line: number; props: string };

/** Every pressable element with a handler and no press state, across the marketer's own code and the shared kit. */
function barePressables(): Bare[] {
  const found: Bare[] = [];
  for (const dir of sources) for (const path of files(join(root, dir))) {
    const file = relative(root, path).split("\\").join("/");
    const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node) => {
      const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
      if (opening && pressables.has(opening.tagName.getText(source))) {
        const props = new Map<string, ts.JsxAttribute>();
        for (const prop of opening.attributes.properties) if (ts.isJsxAttribute(prop)) props.set(prop.name.getText(source), prop);
        const handled = props.has("onPress") || props.has("onLongPress");
        const style = props.get("style")?.initializer;
        const styled = !!style && ts.isJsxExpression(style) && readsPressed(style.expression);
        const children = ts.isJsxElement(node) ? node.children.filter((child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces)) : [];
        const drawn = children.length === 1 && ts.isJsxExpression(children[0]) && readsPressed(children[0].expression);
        const animated = props.has("onPressIn") || props.has("onPressOut") || props.has("android_ripple");
        if (handled && !styled && !drawn && !animated) {
          found.push({ file, line: source.getLineAndCharacterOfPosition(opening.getStart(source)).line + 1, props: opening.attributes.getText(source) });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

const excused = (bare: Bare) => exceptions.find((entry) => entry.file === bare.file && bare.props.includes(entry.fragment));

test("every Pressable the marketer can touch shows that it was pressed", () => {
  const silent = barePressables().filter((bare) => !excused(bare)).map((bare) => `${bare.file}:${bare.line}`);
  assert.deepEqual(silent, [], "give these a press state (`style={({ pressed }) => [base, pressed && styles.pressed]}`), "
    + "or add them to the exceptions with the reason they need none");
});

test("every press-state exception still names a Pressable that has none", () => {
  const bare = barePressables();
  for (const entry of exceptions) {
    assert.ok(entry.reason.length > 0);
    assert.equal(bare.filter((item) => item.file === entry.file && item.props.includes(entry.fragment)).length, 1,
      `${entry.file} «${entry.fragment}» is stale or ambiguous: remove the exception, or name one element`);
  }
});
