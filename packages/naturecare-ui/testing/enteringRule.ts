// Finds what is handed over as Reanimated's `entering`, in whatever way it is written (docs/entering-animations.ar.md).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { root, sources } from "./screenRig.ts";

const ts = createRequire(path.join(process.cwd(), "package.json"))("typescript") as typeof import("typescript");
/** The kit's own components with a prop of this name (no layout animation). */
const ownProp = new Set(["PeopleRow", "Members", "Wheel"]);

export type Found = { file: string; line: number; value: string };
/** Every place that hands something over under this name, whatever is handed: an attribute, a property written in any way
 *  (plain, quoted, computed, shorthand, a getter), one set afterwards, or the bare word kept as a key. The value is never
 *  judged here: a name, a variable or a call to elsewhere may hold an entrance as well as FadeIn itself. */
export function entrances(file: string, code: string): Found[] {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: Found[] = [];
  const add = (node: import("typescript").Node, value: string) => found.push({ file, line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1, value: value.replace(/\s+/g, " ") });
  const word = (node: import("typescript").Node) => ts.isStringLiteralLike(node) && node.text === "entering";
  const named = (name: import("typescript").PropertyName) => (ts.isIdentifier(name) && name.text === "entering") || word(ts.isComputedPropertyName(name) ? name.expression : name);
  const visit = (node: import("typescript").Node): void => {
    if (ts.isJsxAttribute(node) && node.name.getText() === "entering") {
      if (!ownProp.has(node.parent.parent.tagName.getText()))
        add(node, node.initializer && ts.isJsxExpression(node.initializer) ? node.initializer.expression?.getText() ?? "" : node.initializer?.getText() ?? "");
    } else if (ts.isPropertyAssignment(node) && named(node.name)) {
      add(node, node.initializer.getText());
      return visit(node.initializer);
    } else if (ts.isShorthandPropertyAssignment(node) && node.name.text === "entering") add(node, "entering");
    else if ((ts.isGetAccessor(node) || ts.isMethodDeclaration(node)) && named(node.name)) add(node, node.getText());
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && node.left.name.text === "entering") add(node, node.right.getText());
    else if (word(node) && !ts.isLiteralTypeNode(node.parent)) add(node, node.parent.getText());
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}
/** Every one in these folders (paths from the root). */
export const entrancesIn = (folders: string[]) => folders.flatMap(sources).flatMap((file) => { const code = readFileSync(path.join(root, file), "utf8"); return code.includes("entering") ? entrances(file, code) : []; });
