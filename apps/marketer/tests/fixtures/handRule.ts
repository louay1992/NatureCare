// Finds the entrances written by hand: an Animated value that something's opacity is read from, played to an end that is
// not zero. Each is either handed to the kit's landRun / landFade (which always lands), or answered as `landed: false`.
import { createRequire } from "node:module";
import type { Expression, Node } from "typescript";

const ts = createRequire(import.meta.url)("typescript") as typeof import("typescript");
/** `of`: the function it stands in. `unknown`: the value comes from outside this function, or from a list, so what it
 *  draws cannot be told here; it is listed all the same. */
export type Play = { file: string; line: number; of: string; value: string; to: string; landed: boolean; unknown: boolean };

const builds = /\bnew (?:\w*Animated)\.Value\(|\buseAnimatedValue\(/;
const plays = /Animated\.(?:timing|spring|decay)$/;
const lands = /^land(?:Run|Fade)$/;
const names = (node: Node, found = new Set<string>()) => { if (ts.isIdentifier(node)) found.add(node.text); ts.forEachChild(node, (child) => { names(child, found); }); return found; };

export function handPlays(file: string, code: string): Play[] {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Play[] = [];
  for (const top of tree.statements) {
    const values = new Set<string>(), made = new Map<string, Expression>(), seen: Node[] = [], calls: import("typescript").CallExpression[] = [], landed = new Set<string>();
    const visit = (node: Node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) for (const name of ts.isIdentifier(node.name) ? [node.name.text] : names(node.name)) {
        if (builds.test(node.initializer.getText()) && !ts.isArrowFunction(node.initializer) && !(ts.isCallExpression(node.initializer) && /^use(?:Effect|Callback|LayoutEffect)$/.test(node.initializer.expression.getText()))) values.add(name);
        made.set(name, node.initializer);
      }
      if ((ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) && /opacity$/i.test(node.name.getText()) && node.initializer) seen.push(node.initializer);
      if (ts.isShorthandPropertyAssignment(node) && /opacity$/i.test(node.name.text)) seen.push(node.name);
      if (ts.isCallExpression(node) && plays.test(node.expression.getText())) calls.push(node);
      if (ts.isCallExpression(node) && lands.test(node.expression.getText())) names(node.arguments[0]).forEach((name) => landed.add(name));
      ts.forEachChild(node, visit);
    };
    visit(top);
    // From what an opacity is written with, back through the names it is made of, to the values themselves.
    const reach = (node: Node, past = new Set<string>()) => { for (const name of names(node)) if (!past.has(name)) { past.add(name); if (made.has(name) && !values.has(name)) reach(made.get(name)!, past); } return past; };
    // `parts` handed to landRun lands what `parts` was made of, too.
    const kept = new Set([...landed].flatMap((name) => [name, ...(made.has(name) && !values.has(name) ? reach(made.get(name)!) : [])]));
    const shown = new Set(seen.flatMap((node) => [...reach(node)]).filter((name) => values.has(name)));
    for (const call of calls) {
      const value = /^\w+/.exec(call.arguments[0].getText())?.[0] ?? call.arguments[0].getText(), unknown = !values.has(value);
      if (!shown.has(value) && !unknown) continue;
      const config = call.arguments[1], end = config && ts.isObjectLiteralExpression(config) ? config.properties.find((one) => one.name?.getText() === "toValue") : undefined;
      const to = end && ts.isPropertyAssignment(end) ? end.initializer.getText() : end ? "toValue" : "?";
      if (to === "0") continue;
      let safe = false;
      for (let at: Node = call; at !== top; at = at.parent) if ((ts.isCallExpression(at) && lands.test(at.expression.getText())) || (ts.isVariableDeclaration(at) && kept.has(at.name.getText()))) safe = true;
      const name = ts.isVariableStatement(top) ? top.declarationList.declarations[0].name.getText() : (top as { name?: Node }).name?.getText() ?? "";
      out.push({ file, line: tree.getLineAndCharacterOfPosition(call.getStart()).line + 1, of: name, value, to, landed: safe, unknown });
    }
  }
  return out;
}
