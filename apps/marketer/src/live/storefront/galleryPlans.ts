import { cents, type Product } from "../model.ts";
import { profitAt } from "../supervisor/pricing.ts";
import { suggestedCap } from "./suggestedProfit.ts";
import { fold } from "./catalogue.ts";
import { formatAmount } from "../../design/format.ts";
import { validRule, type Template } from "./personalPricePlan.ts";

export type Method = "percent" | "amount";
export type Plan = { name: string; limits: number[]; values: number[] };
export type PlanBook = { revision: number; percent: Plan[]; amount: Plan[] };
export type Choice = { method: Method; plan: Plan };
export type LocalPlan = Choice & { name: string };
export type Quote = { index: number; rate: number; requested: number; amount: number; capped: boolean };

export function validPlan(p?: Plan): p is Plan {
  const valid = (v: number) => Number.isFinite(v) && v >= 0 && v <= 999999999.99 && cents(v) === v;
  return !!p && typeof p.name === "string" && !!p.name.trim() && Array.isArray(p.limits) && Array.isArray(p.values) &&
    p.limits.length >= 1 && p.limits.length < 24 && p.values.length === p.limits.length + 1 &&
    p.limits.every((v,i) => valid(v) && v > (p.limits[i-1] ?? 0)) && p.values.every(valid) && new Set(p.values).size >= 2;
}

export function validBook(book: PlanBook) {
  return Number.isSafeInteger(book?.revision) && book.revision > 0 &&
    [book.percent,book.amount].every(plans => Array.isArray(plans) && plans.length === 3 &&
      plans.every(validPlan) && new Set(plans.map(p => p.name.trim())).size === 3);
}

// Keep the previous device vault intact, including old single-rate templates.
// Only actual tier schedules can be opened in this editor.
export function readTemplate(t: LocalPlan | Template): LocalPlan | undefined {
  if (!t || typeof t.name !== "string" || !t.name.trim()) return;
  if ("rule" in t) {
    if (!validRule(t.rule) || t.rule.kind !== "bands") return;
    const plan = { name: t.name, limits: [1000,2000,3000,4000,5000], values: t.rule.rates };
    if (validPlan(plan)) return { name: t.name, method: "percent", plan };
  } else if ((t.method === "percent" || t.method === "amount") && validPlan(t.plan)) return t;
}

export function tierAt(plan: Plan, price: number) {
  const i = plan.limits.findIndex(v => price <= v);
  return i === -1 ? plan.limits.length : i;
}
export function quoteUnit(p: Product, {method,plan}: Choice): Quote {
  const index = tierAt(plan, p.price);
  const rate = plan.values[index];
  const requested = method === "amount" || rate === 0 ? rate : Math.max(0,profitAt(p.price,rate));
  const capped = requested > p.max_profit;
  return { index, rate, requested, capped, amount: capped ? suggestedCap(p) : requested };
}
