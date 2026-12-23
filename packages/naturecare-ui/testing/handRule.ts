// Finds the entrances written by hand: an Animated value that something's opacity is read from, played to an end that is
// not zero. Each is either handed to the kit's landRun / landFade (which always lands), or answered as `landed: false`.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Expression, Node } from "typescript";
import { root, sources } from "./screenRig.ts";

const ts = createRequire(path.join(process.cwd(), "package.json"))("typescript") as typeof import("typescript");
/** `of`: the function it stands in. `unknown`: the value comes from outside this function, or from a list, so what it
 *  draws cannot be told here; it is listed all the same. */
export type Play = { file: string; line: number; of: string; value: string; to: string; landed: boolean; unknown: boolean };

const builds = /\bnew (?:\w*Animated)\.Value\(|\buseAnimatedValue\(/;
const plays = /Animated\.(?:timing|spring|decay)$/;
const lands = /^land(?:Run|Fade)$/;
/** Whether `name` is, at this place, what a function was given (`all.map((v) => …)`), whatever it means outside. */
const given = (node: Node, name: string) => { for (let at = node; at.parent; at = at.parent) if (ts.isFunctionLike(at) && at.parameters.some((one) => ts.isIdentifier(one.name) && one.name.text === name)) return true; return false; };
const names = (node: Node, found = new Set<string>()) => { if (ts.isIdentifier(node)) found.add(node.text); ts.forEachChild(node, (child) => { names(child, found); }); return found; };

export function handPlays(file: string, code: string): Play[] {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: Play[] = [];
  for (const top of tree.statements) {
    const values = new Set<string>(), made = new Map<string, Expression[]>(), seen: Node[] = [], calls: import("typescript").CallExpression[] = [], landed = new Set<Node>();
    // The variables a landRun is given, and those they are made of: by the declaration in scope, not by the name alone,
    // because two branches often both call theirs `run`.
    const handed = (node: Node, found = new Set<Node>()) => {
      const from = (one: Node) => {
        if (ts.isIdentifier(one)) for (let at: Node = one; at.parent; at = at.parent) {
          const mine = ts.isBlock(at) ? at.statements.flatMap((line) => (ts.isVariableStatement(line) ? [...line.declarationList.declarations] : [])).find((made) => made.name.getText() === one.text) : undefined;
          if (!mine) continue;
          if (!found.has(mine) && mine.initializer && !builds.test(mine.initializer.getText())) { found.add(mine); from(mine.initializer); }
          break;
        }
        ts.forEachChild(one, from);
      };
      from(node);
      return found;
    };
    const visit = (node: Node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) for (const name of ts.isIdentifier(node.name) ? [node.name.text] : names(node.name)) {
        if (builds.test(node.initializer.getText()) && !ts.isArrowFunction(node.initializer) && !(ts.isCallExpression(node.initializer) && /^use(?:Effect|Callback|LayoutEffect)$/.test(node.initializer.expression.getText()))) values.add(name);
        made.set(name, [...(made.get(name) ?? []), node.initializer]);
      }
      if ((ts.isPropertyAssignment(node) || ts.isJsxAttribute(node)) && /opacity$/i.test(node.name.getText()) && node.initializer) seen.push(node.initializer);
      if (ts.isShorthandPropertyAssignment(node) && /opacity$/i.test(node.name.text)) seen.push(node.name);
      if (ts.isCallExpression(node) && plays.test(node.expression.getText())) calls.push(node);
      if (ts.isCallExpression(node) && lands.test(node.expression.getText())) handed(node.arguments[0]).forEach((one) => landed.add(one));
      ts.forEachChild(node, visit);
    };
    visit(top);
    // From what an opacity is written with, back through the names it is made of, to the values themselves.
    const reach = (node: Node, past = new Set<string>()) => { for (const name of names(node)) if (!past.has(name)) { past.add(name); if (!values.has(name)) made.get(name)?.forEach((one) => reach(one, past)); } return past; };
    const shown = new Set(seen.flatMap((node) => [...reach(node)]).filter((name) => values.has(name)));
    for (const call of calls) {
      const value = /^\w+/.exec(call.arguments[0].getText())?.[0] ?? call.arguments[0].getText(), unknown = !values.has(value) || given(call, value);
      if (!shown.has(value) && !unknown) continue;
      const config = call.arguments[1], end = config && ts.isObjectLiteralExpression(config) ? config.properties.find((one) => one.name?.getText() === "toValue") : undefined;
      const to = end && ts.isPropertyAssignment(end) ? end.initializer.getText() : end ? "toValue" : "?";
      if (to === "0") continue;
      let safe = false;
      for (let at: Node = call; at !== top; at = at.parent) if ((ts.isCallExpression(at) && lands.test(at.expression.getText())) || landed.has(at)) safe = true;
      const name = ts.isVariableStatement(top) ? top.declarationList.declarations[0].name.getText() : (top as { name?: Node }).name?.getText() ?? "";
      out.push({ file, line: tree.getLineAndCharacterOfPosition(call.getStart()).line + 1, of: name, value, to, landed: safe, unknown });
    }
  }
  return out;
}
/** Every one in these folders (paths from the root). */
export const playsIn = (folders: string[]) => folders.flatMap(sources).flatMap((file) => { const code = readFileSync(path.join(root, file), "utf8"); return code.includes("Animated.") ? handPlays(file, code) : []; });

/** Reviewed: the function, the value, how many plays, and why it may stay plain. */
export type Reviewed = [file: string, of: string, value: string, times: number, why: string];
const answers = (one: Play, [file, of, value]: Reviewed) => one.file === file && one.of === of && one.value === value;
/** What is played plainly and nobody reviewed. */
export const unreviewed = (all: Play[], reviewed: Reviewed[]) => all.filter((one) => !one.landed && !reviewed.some((row) => answers(one, row))).map((one) => `${one.file}:${one.line} ${one.of}: ${one.value} → ${one.to}`);
/** Reviewed rows that no longer say what is there: gone, landed since, more of them, or without a reason. */
export const stale = (all: Play[], reviewed: Reviewed[]) => reviewed.filter((row) => all.filter((one) => !one.landed && answers(one, row)).length !== row[3] || row[4].length <= 20).map((row) => row.slice(0, 4).join(" "));
