// Finds what waits for an animation's end: a function given to a core animation's `.start(…)`, to one of Reanimated's
// `with…`, to an animated reaction that calls back onto the JavaScript thread. On the phone the end of a native animation
// may never be told, so what waits for it goes through the kit's landRun, landFade or landTiming, which have a deadline;
// each one that does not is answered as `landed: false`, in handRule's shape, with the same reviewed lists.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Expression, Node } from "typescript";
import type { Play } from "./handRule.ts";
import { root, sources } from "./screenRig.ts";

const ts = createRequire(path.join(process.cwd(), "package.json"))("typescript") as typeof import("typescript");
const animations = /\bAnimated\.(?:timing|spring|decay|parallel|sequence|stagger|loop|delay)$/;
/** Where each of them takes its callback. */
const callbackAt: Record<string, number> = { withTiming: 2, withSpring: 2, withDecay: 1, withRepeat: 3, configureNext: 1, withCallback: 0, runAfterInteractions: 0 };
const reactions = /^(?:useAnimatedReaction|useFrameCallback)$/, back = /\b(?:scheduleOnRN|runOnJS)\b/;
const bare = (node: Node): Node => (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) ? bare(node.expression) : node;
/** A plain value is no callback: `room.start("orders")`, `flight.start({ x, y })`. */
const plain = (node: Node) => ts.isLiteralExpression(node) || ts.isTemplateExpression(node) || ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node) || /^(?:undefined|null|true|false)$/.test(node.getText());

/** `value` says what tells the end: "start", or the name of Reanimated's function. */
export function endsWaited(file: string, code: string): Play[] {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const made = new Map<string, Node[]>(), known = new Map<string, string>(), out: Play[] = [];
  const add = (name: string, node: Node) => made.set(name, [...(made.get(name) ?? []), node]);
  const gather = (node: Node) => {
    if (ts.isImportSpecifier(node) && node.propertyName) known.set(node.name.text, node.propertyName.getText());
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) add(node.name.text, node.initializer);
    if (ts.isFunctionDeclaration(node) && node.name) add(node.name.text, node);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) add(node.left.getText(), node.right);
    ts.forEachChild(node, gather);
  };
  gather(tree);
  /** Whether this is a core animation: yes, no, or not told by this file (a parameter, something from elsewhere). */
  const animation = (from: Node, past = new Set<Node>()): boolean | undefined => {
    const node = bare(from);
    if (past.has(node)) return undefined;
    past.add(node);
    const either = (all: Node[]) => { const said = all.map((one) => animation(one, past)); return said.includes(true) ? true : said.length && said.every((one) => one === false) ? false : undefined; };
    if (ts.isConditionalExpression(node)) return either([node.whenTrue, node.whenFalse]);
    if (ts.isBinaryExpression(node)) return either([node.left, node.right]);
    if (ts.isFunctionLike(node)) {
      const given: Node[] = [], body = (node as { body?: Node }).body;
      const returns = (at: Node) => { if (ts.isReturnStatement(at) && at.expression) given.push(at.expression); if (!ts.isFunctionLike(at)) ts.forEachChild(at, returns); };
      if (body && !ts.isBlock(body)) given.push(body); else if (body) ts.forEachChild(body, returns);
      return either(given);
    }
    if (ts.isCallExpression(node)) {
      if (animations.test(node.expression.getText())) return true;
      if (/^(?:React\.)?use(?:Ref|Memo|State|Callback)$/.test(node.expression.getText()) && node.arguments[0]) return animation(node.arguments[0], past);
      return ts.isIdentifier(node.expression) && made.has(node.expression.text) ? either(made.get(node.expression.text)!) : undefined;
    }
    if (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) return made.has(node.getText()) ? either(made.get(node.getText())!) : undefined;
    return undefined;
  };
  /** In what a landFade or a landRun plays, and telling it: a function there is given `ended`, and the callback names it. */
  const lands = (call: Node, callback: Node) => {
    const told: string[] = [];
    for (let at = call; at.parent; at = at.parent) {
      if (ts.isFunctionLike(at)) told.push(...at.parameters.filter((one) => ts.isIdentifier(one.name)).map((one) => one.name.getText()));
      const outer = at.parent;
      if (ts.isCallExpression(outer) && /^land(?:Run|Fade)$/.test(outer.expression.getText()) && outer.arguments[0] === at)
        return told.some((ended) => new RegExp(`\\b${ended}\\b`).test(callback.getText()));
    }
    return false;
  };
  const visit = (node: Node, top: Node) => {
    if (ts.isCallExpression(node)) {
      const called = bare(node.expression), last = ts.isPropertyAccessExpression(called) ? called.name.text : called.getText(), name = known.get(last) ?? last;
      const report = (value: string, callback: Expression) => out.push({ file, line: tree.getLineAndCharacterOfPosition(callback.getStart()).line + 1, value, to: "its end", landed: lands(node, callback), unknown: false,
        of: ts.isVariableStatement(top) ? top.declarationList.declarations[0].name.getText() : (top as { name?: Node }).name?.getText() ?? "" });
      const first = node.arguments[0];
      if (name === "start" && ts.isPropertyAccessExpression(called) && first && !plain(first) && animation(called.expression) !== false
        // Something from elsewhere that starts: an animation when this file has any, and it is handed what may be a function.
        && (animation(called.expression) || (node.arguments.length === 1 && /\bAnimated\./.test(code) && (ts.isFunctionLike(first) || ts.isIdentifier(first) || ts.isPropertyAccessExpression(first))))) report("start", first);
      const callback = node.arguments[callbackAt[name]];
      if (name in callbackAt && callback && !plain(callback)) report(name, callback);
      if (reactions.test(name) && node.arguments.some((one) => back.test(one.getText()))) report(name, node.arguments.find((one) => back.test(one.getText()))!);
    }
    ts.forEachChild(node, (child) => visit(child, top));
  };
  for (const top of tree.statements) visit(top, top);
  return out;
}
/** Every one in these folders (paths from the root). */
export const endsIn = (folders: string[]) => folders.flatMap(sources).flatMap((file) => endsWaited(file, readFileSync(path.join(root, file), "utf8")));
