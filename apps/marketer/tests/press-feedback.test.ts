import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
// a children function that reads it, an Android ripple, or an onPressIn that changes an animated value (PressCard,
// AuthAction and the kit's springy controls).
//
// The last idiom is the one that can lie. An onPressIn proves nothing by being there: it may only fire a haptic or log
// an event, and the kit's own controls once wrapped their only dip in `if (!reduced)`, so a marketer with Reduce Motion
// on pressed the copy button, the count stepper's +/- or a payment card and saw nothing at all (review, 7 December
// 2026). So the check reads the onPressIn as Reduce Motion would run it: a branch guarded by `!reduced` (or after an
// `if (reduced) … return`) is skipped, a branch taken when `reduced` is true is read, and helpers it calls in the same
// file or through a relative import (`sink`, `to`, the kit's `pressTo`, a `usePress()` hook's handler) are followed.
// It passes only when that path still sets a value: `.set(…)` on a shared value, `.setValue(…)` or an `Animated.timing`
// / `spring` on an Animated.Value, or a `.value =` write. A Reanimated `withTiming` with `ReduceMotion.System` counts,
// because Reanimated lands it on its end value at once.

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const sources = ["apps/marketer/src", "packages/naturecare-ui/src"];
const pressables = new Set(["Pressable", "ActionPressable", "Animated.Pressable", "AnimatedPressable", "TouchableWithoutFeedback", "TouchableNativeFeedback"]);

// The places that are right without a press state, each for a reason read in the code. An entry names its file and a
// fragment of the element's own props that stays put when lines move (a label, a test id, the handler), never a line.
const exceptions: { file: string; fragment: string; reason: string }[] = [
  { file: "apps/marketer/src/design/ActionPressable.web.tsx", fragment: "onTouchStart=",
    reason: "input adapter: forwards style, children and press-in/out unchanged; ActionPressable call sites are checked by this same gate" },
  { file: "packages/naturecare-ui/src/OtpField.tsx", fragment: "onPress={finish}",
    reason: "the invisible catcher over a solving one-time code: the puzzle jumping to its finished card is the response" },
  { file: "apps/marketer/src/live/storefront/NotificationCenter.tsx", fragment: 'accessibilityLabel="إغلاق الإشعارات"',
    reason: "the scrim behind the notification centre: the centre leaving is the response to the tap" },
  { file: "packages/naturecare-ui/src/PlacePicker.tsx", fragment: 'accessibilityLabel="إغلاق النافذة"',
    reason: "the scrim behind the place picker sheet: the sheet sliding away is the response" },
  { file: "packages/naturecare-ui/src/ChoiceField.tsx", fragment: 'accessibilityLabel="إغلاق القائمة"',
    reason: "the scrim behind the choice sheet (the province picker): the sheet sliding away is the response" },
  { file: "packages/naturecare-ui/src/Celebration.tsx", fragment: "onPress={close}",
    reason: "the hidden scrim behind a celebration card: the card leaving is the response" },
  { file: "packages/naturecare-ui/src/Tooltip.tsx", fragment: 'accessibilityLabel="إغلاق التلميح"',
    reason: "the full-screen catcher that dismisses a tooltip (captain only): the bubble fading is the response" },
  { file: "packages/naturecare-ui/src/AvailabilityBadge.tsx", fragment: 'accessibilityLabel="إغلاق قائمة المناطق"',
    reason: "the full-screen catcher that dismisses the availability badge's area list: the popover fading is the response" },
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

/** Whether an expression is the reduced-motion flag (`reduced`, `reduceMotion`, `motion.reduced`): Reduce Motion is on. */
const isReduced = (node: ts.Expression) =>
  (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) && /reduc/i.test(node.getText());

/** `on` when a condition holds under Reduce Motion (`reduced`), `off` when it fails (`!reduced`), null when unrelated. */
function guard(node: ts.Expression): "on" | "off" | null {
  const bare = ts.isParenthesizedExpression(node) ? node.expression : node;
  if (isReduced(bare)) return "on";
  if (ts.isPrefixUnaryExpression(bare) && bare.operator === ts.SyntaxKind.ExclamationToken && isReduced(bare.operand)) return "off";
  return null;
}

/** Whether a branch ends the function (`return`, or a block whose last statement is one). */
function returns(node: ts.Statement): boolean {
  if (ts.isReturnStatement(node)) return true;
  return ts.isBlock(node) && node.statements.length > 0 && returns(node.statements[node.statements.length - 1]);
}

const parsed = new Map<string, ts.SourceFile>();
function parse(path: string, text?: string): ts.SourceFile {
  let source = parsed.get(path);
  if (!source) {
    source = ts.createSourceFile(path, text ?? readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    parsed.set(path, source);
  }
  return source;
}

/** A name's declaration at the top of a module, for a helper imported through a relative path. */
function exported(path: string, name: string): ts.Node | null {
  const target = [".ts", ".tsx", "/index.ts"].map((end) => path + end).find((candidate) => existsSync(candidate));
  if (!target) return null;
  for (const statement of parse(target).statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration;
    }
  }
  return null;
}

/** The declaration a name used at `from` refers to: the nearest enclosing scope first, then the module's imports. */
function declared(name: string, from: ts.Node): ts.Node | null {
  for (let scope: ts.Node | undefined = from.parent; scope; scope = scope.parent) {
    if ((ts.isArrowFunction(scope) || ts.isFunctionExpression(scope) || ts.isFunctionDeclaration(scope))
      && scope.parameters.some((parameter) => parameter.name.getText() === name)) return null;
    const statements = ts.isBlock(scope) || ts.isSourceFile(scope) ? scope.statements : null;
    if (!statements) continue;
    for (const statement of statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement;
      if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return declaration;
      }
      if (ts.isSourceFile(scope) && ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)
        && statement.moduleSpecifier.text.startsWith(".")) {
        const named = statement.importClause?.namedBindings;
        const element = named && ts.isNamedImports(named) ? named.elements.find((item) => item.name.text === name) : undefined;
        if (element) return exported(join(dirname(scope.fileName), statement.moduleSpecifier.text), (element.propertyName ?? element.name).text);
      }
    }
  }
  return null;
}

/** The code a function-valued node runs: a function's body, or a hook's or object's property of that name. */
function runs(node: ts.Node | null, property?: string): ts.Node | null {
  if (!node) return null;
  if (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
    if (!property) return node.body ?? null;
    let found: ts.Node | null = null;
    const look = (child: ts.Node) => {
      if (found) return;
      if (ts.isPropertyAssignment(child) && child.name.getText() === property) found = child.initializer;
      else ts.forEachChild(child, look);
    };
    if (node.body) look(node.body);
    return found;
  }
  if (ts.isVariableDeclaration(node) && node.initializer) {
    const value = node.initializer;
    if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) return runs(value, property);
    if (property && ts.isObjectLiteralExpression(value)) {
      const entry = value.properties.find((item) => item.name?.getText() === property);
      return entry && ts.isPropertyAssignment(entry) ? entry.initializer : null;
    }
    // `const press = usePress()`: the hook's returned handler.
    if (property && ts.isCallExpression(value) && ts.isIdentifier(value.expression)) return runs(declared(value.expression.text, value), property);
  }
  return null;
}

/** What a callee or handler reference (`sink`, `press.onPressIn`, `orderPress.down`) runs, when it can be found. */
function follow(reference: ts.Expression): ts.Node | null {
  if (ts.isIdentifier(reference)) return runs(declared(reference.text, reference));
  if (ts.isPropertyAccessExpression(reference) && ts.isIdentifier(reference.expression)) {
    return runs(declared(reference.expression.text, reference), reference.name.text);
  }
  return null;
}

/**
 * Whether code, run with Reduce Motion on, changes something the marketer can see: it sets a shared value or an
 * Animated.Value, starts an Animated timing, or writes `.value`, on the path a reduced-motion guard leaves open.
 */
function shows(node: ts.Node | null | undefined, seen = new Set<ts.Node>()): boolean {
  if (!node || seen.has(node)) return false;
  seen.add(node);
  if (ts.isBlock(node)) {
    for (const statement of node.statements) {
      if (ts.isIfStatement(statement) && guard(statement.expression) === "on" && returns(statement.thenStatement)) {
        return shows(statement.thenStatement, seen);
      }
      if (shows(statement, seen)) return true;
      if (ts.isReturnStatement(statement)) return false;
    }
    return false;
  }
  if (ts.isIfStatement(node)) {
    const side = guard(node.expression);
    if (side === "on") return shows(node.thenStatement, seen);
    if (side === "off") return shows(node.elseStatement, seen);
    return shows(node.expression, seen) || shows(node.thenStatement, seen) || shows(node.elseStatement, seen);
  }
  if (ts.isConditionalExpression(node)) {
    const side = guard(node.condition);
    if (side === "on") return shows(node.whenTrue, seen);
    if (side === "off") return shows(node.whenFalse, seen);
    return shows(node.condition, seen) || shows(node.whenTrue, seen) || shows(node.whenFalse, seen);
  }
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind, side = guard(node.left);
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken && side) return side === "on" && shows(node.right, seen);
    if (kind === ts.SyntaxKind.BarBarToken && side) return side === "off" && shows(node.right, seen);
    if (kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && node.left.name.text === "value") return true;
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    if (ts.isPropertyAccessExpression(callee)) {
      const name = callee.name.text;
      if (name === "set" || name === "setValue") return true;
      if (callee.expression.getText() === "Animated" && ["timing", "spring", "decay"].includes(name)) return true;
    }
    if (shows(follow(callee), seen)) return true;
  }
  let found = false;
  ts.forEachChild(node, (child) => { found ||= shows(child, seen); });
  return found;
}

/** Whether a Pressable's onPressIn shows the press, Reduce Motion on or off (the handler, or what it refers to). */
function pressInShows(attribute: ts.JsxAttribute | undefined): boolean {
  const value = attribute?.initializer;
  if (!value || !ts.isJsxExpression(value) || !value.expression) return false;
  const handler = value.expression;
  if (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) return shows(handler.body);
  return shows(follow(handler));
}

/** Every pressable element with a handler and no press state, in one source file. */
function bareIn(file: string, source: ts.SourceFile): Bare[] {
  const found: Bare[] = [];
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
      const animated = props.has("android_ripple") || pressInShows(props.get("onPressIn"));
      if (handled && !styled && !drawn && !animated) {
        found.push({ file, line: source.getLineAndCharacterOfPosition(opening.getStart(source)).line + 1, props: opening.attributes.getText(source) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Every pressable element with a handler and no press state, across the marketer's own code and the shared kit. */
function barePressables(): Bare[] {
  return sources.flatMap((dir) => files(join(root, dir)).flatMap((path) => bareIn(relative(root, path).split("\\").join("/"), parse(path))));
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

test("the input adapter's callers still need visible press feedback", () => {
  const fixture = `<>
    <ActionPressable testID="silent-adapter" onPress={go} />
    <ActionPressable testID="shown-adapter" onPress={go} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })} />
  </>`;
  const path = join(root, "apps/marketer/tests/fixtures/adapter-press-state.tsx");
  const reported = bareIn("fixture", parse(path, fixture)).map((bare) => /testID="([^"]+)"/.exec(bare.props)?.[1]);
  assert.deepEqual(reported, ["silent-adapter"]);
});

test("the press-state reader sees what Reduce Motion leaves of an onPressIn", () => {
  // One element per shape the reader has to judge, named by its test id: `silent-*` must be reported, `shows-*` not.
  const fixture = `
    const v = useRef(new Animated.Value(1)).current, dip = useSharedValue(1);
    const sink = (to: number) => { if (!reduced) dip.set(withTiming(to)); };
    const to = (x: number) => { if (reduced) { v.setValue(x); return; } Animated.timing(v, { toValue: x }).start(); };
    function usePress() { const p = useSharedValue(1); return { onPressIn: () => p.set(withTiming(0.97, { reduceMotion: ReduceMotion.System })) }; }
    const press = usePress();
    export const all = <>
      <Pressable testID="silent-guarded" onPress={go} onPressIn={() => { if (!reduced) Animated.timing(v, { toValue: 0.96 }).start(); }} />
      <Pressable testID="silent-helper" onPress={go} onPressIn={() => sink(0.96)} />
      <Pressable testID="silent-and" onPress={go} onPressIn={() => !reduced && dip.set(withTiming(0.96))} />
      <Pressable testID="silent-early" onPress={go} onPressIn={() => { if (reduced) return; dip.set(withTiming(0.96)); }} />
      <Pressable testID="silent-haptic" onPress={go} onPressIn={() => Haptics.selectionAsync()} />
      <Pressable testID="silent-release-only" onPress={go} onPressOut={() => dip.set(1)} />
      <Pressable testID="shows-jump" onPress={go} onPressIn={() => to(0.96)} />
      <Pressable testID="shows-ternary" onPress={go} onPressIn={() => dip.set(reduced ? 0.96 : withTiming(0.96))} />
      <Pressable testID="shows-hook" onPress={go} onPressIn={press.onPressIn} />
      <Pressable testID="shows-else" onPress={go} onPressIn={() => { if (!reduced) dip.set(withTiming(0.96)); else dip.set(0.96); }} />
      <Pressable testID="shows-style" onPress={go} style={({ pressed }) => ({ opacity: pressed ? 0.74 : 1 })} />
      <Pressable testID="shows-ripple" onPress={go} android_ripple={{ color: "#0001" }} />
    </>;`;
  const path = join(root, "apps/marketer/tests/fixtures/press-state.tsx");
  const reported = bareIn("fixture", parse(path, fixture)).map((bare) => /testID="([^"]+)"/.exec(bare.props)?.[1]);
  assert.deepEqual(reported, ["silent-guarded", "silent-helper", "silent-and", "silent-early", "silent-haptic", "silent-release-only"]);
});
