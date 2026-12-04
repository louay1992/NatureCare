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

test("a worklet calls only worklets (a plain function throws on the UI runtime)", () => {
  // The marketer app and the shared kit, resolved together so an imported helper is checked where it is declared.
  const names = [...files(join(root, "packages/naturecare-ui/src")), ...files(join(root, "apps/marketer/src"))];
  const program = ts.createProgram(names, {
    noEmit: true, jsx: ts.JsxEmit.Preserve, allowImportingTsExtensions: true, skipLibCheck: true, allowJs: false, target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, types: [],
    baseUrl: join(root, "apps/marketer"), paths: { "@naturecare/ui": ["../../packages/naturecare-ui/src/index.ts"] },
  });
  const checker = program.getTypeChecker();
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
