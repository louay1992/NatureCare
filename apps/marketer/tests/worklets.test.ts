import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Worklets run on Reanimated's UI runtime on a device, where the worklets Babel plugin rebuilds each one from its source
// and hands it the outer values it uses through `this.__closure`, unpacked as the body's first statement. A default
// parameter value is evaluated before the body, so a default that names an outer value (`frame = PORTAL_FRAME`) finds
// nothing there and throws a ReferenceError that stalls every animation on the UI thread: on Android the screens stayed
// transparent after sign-in (PR #148). On the web a worklet is plain JavaScript and the same code works, so only this
// check and the Android journey catch it. A worklet resolves optional arguments in its body instead (`frame ?? PORTAL_FRAME`);
// a literal default (`peak = 0.9`) needs no closure and is safe.

// A worklet that calls a plain function fails the same way, and only on a device: the plugin hands the UI runtime a stub
// for anything not marked as a worklet, so the call throws there (PR #148: the flight into Plus measured «PLUS» with a
// plain helper inside its animated style).

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const sources = ["packages/naturecare-ui/src", "apps/marketer/src", "apps/captain/src"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : files(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

function isWorklet(node: ts.Node): node is ts.FunctionLikeDeclaration {
  if (!ts.isFunctionDeclaration(node) && !ts.isFunctionExpression(node) && !ts.isArrowFunction(node) && !ts.isMethodDeclaration(node)) return false;
  const body = node.body;
  if (!body || !ts.isBlock(body)) return false;
  const first = body.statements[0];
  return !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "worklet";
}

/** Whether an expression names any value (a literal such as `0.9`, `-30` or `false` names none, and is safe). */
function namesValue(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) return node.text !== "undefined";
  return ts.forEachChild(node, (child) => namesValue(child) || undefined) ?? false;
}

/** Every parameter, destructured ones included, whose default value names an outer value. */
function defaults(node: ts.FunctionLikeDeclaration): string[] {
  const found: string[] = [];
  const visit = (name: ts.BindingName, initializer: ts.Expression | undefined) => {
    if (initializer && namesValue(initializer)) found.push(name.getText());
    if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
      for (const element of name.elements) if (ts.isBindingElement(element)) visit(element.name, element.initializer);
    }
  };
  for (const parameter of node.parameters) visit(parameter.name, parameter.initializer);
  return found;
}

test("no worklet takes a default parameter value that names an outer value, which the UI runtime cannot resolve", () => {
  const offenders: string[] = [];
  let worklets = 0;
  for (const dir of sources) {
    for (const path of files(join(root, dir))) {
      const text = readFileSync(path, "utf8");
      if (!text.includes("worklet")) continue;
      const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const walk = (node: ts.Node) => {
        if (isWorklet(node)) {
          worklets++;
          const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          for (const name of defaults(node)) offenders.push(`${relative(root, path)}:${line} (${name})`);
        }
        ts.forEachChild(node, walk);
      };
      walk(file);
    }
  }
  assert.ok(worklets > 10, `expected to find the worklets, found ${worklets}`);
  assert.deepEqual(offenders, []);
});

/** The callbacks Reanimated's plugin turns into worklets without a directive. */
const WORKLET_HOOKS = new Set(["useAnimatedStyle", "useAnimatedProps", "useDerivedValue", "useAnimatedReaction", "useFrameCallback", "useAnimatedScrollHandler", "scheduleOnUI", "runOnUI"]);
const WORKLET_CALLBACKS = new Set(["withTiming", "withSpring", "withDecay"]);

function isAutoWorklet(node: ts.Node): boolean {
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return false;
  const call = node.parent;
  if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return false;
  return WORKLET_HOOKS.has(call.expression.text) || (WORKLET_CALLBACKS.has(call.expression.text) && call.arguments[call.arguments.length - 1] === node);
}

/** The function a declaration names, looking through useCallback(fn, deps). */
function functionOf(declaration: ts.Declaration): ts.FunctionLikeDeclaration | null {
  if (ts.isFunctionDeclaration(declaration)) return declaration;
  if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) return null;
  let init: ts.Expression = declaration.initializer;
  if (ts.isCallExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === "useCallback" && init.arguments[0]) init = init.arguments[0];
  return ts.isArrowFunction(init) || ts.isFunctionExpression(init) ? init : null;
}

/** The marketer app and the shared kit, resolved together so an imported helper is checked where it is declared. */
let resolved: { names: string[]; program: ts.Program; checker: ts.TypeChecker } | null = null;
function marketerProgram() {
  if (resolved) return resolved;
  const names = [...files(join(root, "packages/naturecare-ui/src")), ...files(join(root, "apps/marketer/src"))];
  const program = ts.createProgram(names, {
    noEmit: true, jsx: ts.JsxEmit.Preserve, allowImportingTsExtensions: true, skipLibCheck: true, allowJs: false, target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, types: [],
    baseUrl: join(root, "apps/marketer"), paths: { "@naturecare/ui": ["../../packages/naturecare-ui/src/index.ts"] },
  });
  resolved = { names, program, checker: program.getTypeChecker() };
  return resolved;
}

test("a worklet calls only worklets (a plain function throws on the UI runtime)", () => {
  const { names, program, checker } = marketerProgram();
  const offenders: string[] = [];
  let calls = 0;
  for (const name of names) {
    const file = program.getSourceFile(name);
    if (!file || !file.text.includes("react-native-reanimated") && !file.text.includes("worklet")) continue;
    const walk = (node: ts.Node, outer: ts.Node | null) => {
      const worklet = !outer && (isWorklet(node) || isAutoWorklet(node)) ? node : outer;
      if (worklet && ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        let symbol = checker.getSymbolAtLocation(node.expression);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        const declaration = symbol?.declarations?.[0];
        // Declared inside the worklet itself (a helper of its own), or in a library: not ours to check.
        const ours = declaration && !declaration.getSourceFile().fileName.includes("node_modules")
          && !(declaration.getStart() >= worklet.getStart() && declaration.getEnd() <= worklet.getEnd());
        const fn = ours ? functionOf(declaration) : null;
        if (fn) {
          calls++;
          if (!isWorklet(fn)) {
            const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            offenders.push(`${relative(root, name)}:${line} calls ${node.expression.text}`);
          }
        }
      }
      ts.forEachChild(node, (child) => walk(child, worklet));
    };
    walk(file, null);
  }
  assert.ok(calls > 10, `expected worklets calling helpers, found ${calls}`);
  assert.deepEqual(offenders, []);
});

// An animated style (and a derived value or a reaction's input) runs again only when a shared value its own function
// captures changes: Reanimated finds those values in the function's closure and never looks inside a worklet it calls.
// A helper that reads shared values itself therefore leaves the style frozen at its first frame, on the web and on a
// device alike (the throw's daze stars stayed invisible this way, 6 December 2026). A helper takes those values as
// arguments instead, read by the style itself.
const TRACKING_HOOKS = new Set(["useAnimatedStyle", "useAnimatedProps", "useDerivedValue", "useAnimatedReaction"]);

/** The first shared value (`x.get()` or `x.value`) a function reads from outside itself, if any. */
function outerRead(fn: ts.FunctionLikeDeclaration, checker: ts.TypeChecker): string | null {
  let found: string | null = null;
  const visit = (node: ts.Node) => {
    if (found) return;
    let target: ts.Expression | null = null;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "get" && node.arguments.length === 0) target = node.expression.expression;
    else if (ts.isPropertyAccessExpression(node) && node.name.text === "value") target = node.expression;
    if (target) {
      let base: ts.Expression = target;
      while (ts.isPropertyAccessExpression(base)) base = base.expression;
      const declaration = ts.isIdentifier(base) ? checker.getSymbolAtLocation(base)?.declarations?.[0] : undefined;
      if (declaration && !(declaration.getStart() >= fn.getStart() && declaration.getEnd() <= fn.getEnd())) found = target.getText();
    }
    ts.forEachChild(node, visit);
  };
  if (fn.body) visit(fn.body);
  return found;
}

test("an animated style reads its shared values itself (a helper's own reads never make it run again)", () => {
  const { names, program, checker } = marketerProgram();
  const offenders: string[] = [];
  let styles = 0;
  for (const name of names) {
    const file = program.getSourceFile(name);
    if (!file || !file.text.includes("react-native-reanimated")) continue;
    const walk = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && TRACKING_HOOKS.has(node.expression.text)) {
        const updater = node.arguments[0], hook = node.expression.text;
        if (updater && (ts.isArrowFunction(updater) || ts.isFunctionExpression(updater))) {
          styles++;
          const calls = (inner: ts.Node) => {
            if (ts.isCallExpression(inner) && ts.isIdentifier(inner.expression)) {
              let symbol = checker.getSymbolAtLocation(inner.expression);
              if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
              const declaration = symbol?.declarations?.[0];
              const outside = declaration && !declaration.getSourceFile().fileName.includes("node_modules")
                && !(declaration.getStart() >= updater.getStart() && declaration.getEnd() <= updater.getEnd());
              const fn = outside ? functionOf(declaration) : null;
              const read = fn && isWorklet(fn) ? outerRead(fn, checker) : null;
              if (read) {
                const line = file.getLineAndCharacterOfPosition(inner.getStart()).line + 1;
                offenders.push(`${relative(root, name)}:${line} ${hook} calls ${inner.expression.text}, which reads ${read} itself`);
              }
            }
            ts.forEachChild(inner, calls);
          };
          calls(updater);
        }
      }
      ts.forEachChild(node, walk);
    };
    walk(file);
  }
  assert.ok(styles > 20, `expected to find the animated styles, found ${styles}`);
  assert.deepEqual(offenders, []);
});
