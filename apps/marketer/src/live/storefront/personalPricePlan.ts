import { bandLabels, strategies, type Strategy } from "../supervisor/pricing.ts";
import { latinDigits } from "../supervisor/register.ts";
export type Rule = { kind: "percent" | "amount"; value: number } | { kind: "smart"; plan: Strategy } | { kind: "bands"; rates: number[] };
export type Template = { name: string; rule: Rule };

export function decimal(value: string) {
  const text = latinDigits(value.trim()).replace(/[٫,]/g, ".");
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export function validRule(rule?: Rule): rule is Rule {
  const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= 999999999.99 && Math.round(n * 100) / 100 === n;
  switch (rule?.kind) {
    case "smart": return strategies.includes(rule.plan);
    case "bands": return Array.isArray(rule.rates) && rule.rates.length === bandLabels.length && rule.rates.every(valid);
    case "amount": case "percent": return valid(rule.value);
    default: return false;
  }
}
