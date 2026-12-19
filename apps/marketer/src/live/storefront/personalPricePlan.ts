import type { Product } from "../model.ts";
import { bandIndex, bandLabels, profitAt, strategies, targetRate, type Strategy } from "../supervisor/pricing.ts";
import { latinDigits } from "../supervisor/register.ts";
import { familyOptions, optionAvailable, optionDoc } from "./options.ts";
import { suggestedCap } from "./suggestedProfit.ts";

export type Mode = "help" | "audit" | "manual" | "quick" | "uniform" | "new" | "last" | "saved";
export type Rule = { kind: "percent" | "amount"; value: number } | { kind: "smart"; plan: Strategy } | { kind: "bands"; rates: number[] };
export type Template = { name: string; rule: Rule };
export type Change = { id: string; amount: number; previous: number | null; price: number; cap: number };

export function decimal(value: string) {
  const text = latinDigits(value.trim()).replace(/[٫,]/g, ".");
  return /^\d{1,9}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

export function validRule(rule?: Rule): rule is Rule {
  const valid = (n: number) => Number.isFinite(n) && n >= 0 && n <= 999999999.99 && Math.round(n * 100) / 100 === n;
  switch (rule?.kind) {
    case "smart": return strategies.some(s => s.key === rule.plan);
    case "bands": return Array.isArray(rule.rates) && rule.rates.length === bandLabels.length && rule.rates.every(valid);
    case "amount": case "percent": return valid(rule.value);
    default: return false;
  }
}

export function saleUnits(products: Product[]) {
  const units = new Map<string, Product>();
  for (const card of products) {
    const options = familyOptions(card);
    if (options.length) {
      for (const o of options) if (optionAvailable(o)) units.set(o.id, { ...optionDoc(card, o), offer: card.offer ?? o.offer });
    } else if (!card.family) units.set(card.id, card);
  }
  return Array.from(units.values());
}

// This is a draft until the server validates the entire selection. A stored
// zero is just as intentional as a positive profit.
export function preview(units: Product[], saved: Record<string, number>, rule: Rule, replace: boolean) {
  if (!validRule(rule)) throw Error("راجعي قيم التسعير");
  const rows: { change: Change; name: string; capped: boolean }[] = [];
  let protectedCount = 0, excluded = 0, limited = 0, unchanged = 0, replaced = 0;
  for (const p of units) {
    const { id, price, max_profit: cap } = p;
    const previous = saved[id] ?? null;
    if (!replace && previous !== null) { protectedCount++; continue; }
    if (p.offer || !Number.isFinite(price) || price <= 0 || !Number.isFinite(cap) || cap < 0) { excluded++; continue; }
    const rate = rule.kind === "smart" ? targetRate(price, rule.plan)
      : rule.kind === "bands" ? rule.rates[bandIndex(price)] : rule.value;
    const requested = rule.kind === "amount" ? rate : rate === 0 ? 0 : Math.max(0, profitAt(price, rate));
    const capped = requested > cap;
    const amount = capped ? suggestedCap(p) : requested;
    if (amount === previous) { unchanged++; continue; }
    if (capped) limited++;
    if (previous !== null) replaced++;
    rows.push({ name: p.name, capped, change: { id, price, cap, amount, previous } });
  }
  return { rows, protectedCount, excluded, limited, unchanged, replaced };
}
