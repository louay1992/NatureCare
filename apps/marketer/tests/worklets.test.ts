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
