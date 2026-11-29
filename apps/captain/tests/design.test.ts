import { test } from "node:test";
import assert from "node:assert/strict";
import { palettes } from "../src/ui/palettes.ts";

const lum = (hex: string) => {
  const c = hex.replace("#", "").match(/../g)!.map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test("every theme keeps readable text, actions and status words (WCAG AA)", () => {
  for (const [id, p] of Object.entries(palettes)) {
    for (const [label, fg, bg, min] of [
      ["text on bg", p.text, p.bg, 4.5],
      ["text on card", p.text, p.card, 4.5],
      ["muted on card", p.muted, p.card, 4.5],
      ["primary on card", p.primary, p.card, 4.5],
      ["white on action", "#FFFFFF", p.action, 4.5],
      ["onAccent on accent", p.onAccent, p.accent, 4.5],
      ["info word on its tint", p.info, p.infoFill, 4.5],
      ["success word on its tint", p.green, p.successFill, 4.5],
      ["warning word on its tint", p.warning, p.warningFill, 4.5],
      ["danger word on its tint", p.red, p.dangerFill, 4.5],
      ["field boundary on card", p.field, p.card, 3],
      ["header text on navy", p.headerText, p.navy, 4.5],
    ] as const)
      assert.ok(ratio(fg, bg) >= min, `${id}: ${label} ${ratio(fg, bg).toFixed(2)} < ${min}`);
  }
});
