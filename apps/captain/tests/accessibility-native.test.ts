import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// RN's generated TS type accepts arbitrary strings; Android throws for unsupported native role values.
test("screen accessibilityRole literals are accepted by the installed Android view manager", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const delegate = fs.readFileSync(path.join(root, "node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/ReactAccessibilityDelegate.kt"), "utf8");
  const body = /public enum class AccessibilityRole\s*\{([\s\S]*?)public companion object/.exec(delegate)?.[1];
  assert.ok(body, "read the installed Android AccessibilityRole declaration");
  const accepted = new Set([...body.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*[,;]/gm)].map((m) => m[1].toLowerCase()));
  assert.ok(accepted.size >= 40, "read the complete native role list");
  const invalid: string[] = [];
  let checked = 0;
  for (const file of fs.readdirSync(path.join(root, "src"), { recursive: true }).filter((f) => String(f).endsWith(".tsx"))) {
    const name = path.join(root, "src", String(file));
    const source = ts.createSourceFile(name, fs.readFileSync(name, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node: ts.Node) {
      if (ts.isJsxAttribute(node) && node.name.getText(source) === "accessibilityRole" && node.initializer && ts.isStringLiteral(node.initializer)) {
        checked++;
        const role = node.initializer.text;
        if (!accepted.has(role.toLowerCase())) {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
          invalid.push(`${file}:${line}: ${role}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.ok(checked > 20, "scan the actual application screens");
  assert.deepEqual(invalid, [], "Android throws IllegalArgumentException for these screen roles");
});
