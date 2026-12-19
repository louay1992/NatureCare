import { cents, type Product } from "../model.ts";
import { profitAt } from "../supervisor/pricing.ts";
import { suggestedCap } from "./suggestedProfit.ts";
import { fold } from "./catalogue.ts";
import { formatAmount } from "../../design/format.ts";
import { validRule, type Change, type Template } from "./personalPricePlan.ts";

export type Method = "percent" | "amount";
export type Plan = { name: string; limits: number[]; values: number[] };
export type PlanBook = { revision: number; percent: Plan[]; amount: Plan[] };
export type Choice = { method: Method; plan: Plan };
export type LocalPlan = Choice & { name: string };
export type Scope = { category: string; query: string; selected: ReadonlySet<string> | null };
export type Quote = { index: number; rate: number; requested: number; amount: number; capped: boolean };
export type PriceRow = { product: Product; name: string; previous: number | null; quote?: Quote; change?: Change;
  reason?: "offer" | "invalid" | "locked" | "same" | "outside" | "pending" };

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
export function tierLabel(plan: Plan, i: number) {
  const previous = i ? "فوق " + formatAmount(plan.limits[i-1]) : "";
  return i === plan.limits.length ? previous : (previous ? previous + " " : "") + "حتى " + formatAmount(plan.limits[i]);
}
export function quoteUnit(p: Product, {method,plan}: Choice): Quote {
  const index = tierAt(plan, p.price);
  const rate = plan.values[index];
  const requested = method === "amount" || rate === 0 ? rate : Math.max(0,profitAt(p.price,rate));
  const capped = requested > p.max_profit;
  return { index, rate, requested, capped, amount: capped ? suggestedCap(p) : requested };
}

export function priceRow(product: Product, choice: Choice | undefined, saved: Record<string,number>,
  unlocked: ReadonlySet<string>, selected: Scope["selected"]): PriceRow {
  const {id, name, price, max_profit: cap} = product;
  const previous = saved[id] ?? null;
  const base = {product,name,previous};
  if (selected && !selected.has(id)) return {...base,reason:"outside"};
  if (product.offer) return {...base,reason:"offer"};
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(cap) || cap < 0) return {...base,reason:"invalid"};
  if (previous !== null && !unlocked.has(id)) return {...base,reason:"locked"};
  if (!choice) return {...base,reason:"pending"};
  const quote = quoteUnit(product,choice);
  if (quote.amount === previous) return {...base,quote,reason:"same"};
  return {...base,quote,change:{id,price,cap,amount:quote.amount,previous}};
}

// Compute the virtual list and the exact save scope together. A comparison
// never adds an ID. Search is only a lens once a manual selection exists.
export function priceGallery(units: Product[], names: string[], scope: Scope, saved: Record<string,number>,
  choice: Choice | undefined, unlocked: ReadonlySet<string>, focus?: string, tier?: number) {
  const {category,query,selected} = scope;
  const words = fold(query).split(/\s+/).filter(Boolean);
  const visible: PriceRow[] = [], promoted: PriceRow[] = [], changes: (PriceRow & {change: Change; capped: boolean})[] = [];
  const skipped: PriceRow[] = [], examples: Product[] = [], hidden: Product[] = [];
  let offscreen = 0, locked = 0, limited = 0;
  let first: PriceRow | undefined;
  for (let i=0; i<units.length; i++) {
    const p=units[i];
    const show=(!category || p.category_id===category) && (!words.length || words.every(w=>names[i].includes(w)));
    const included=selected ? selected.has(p.id) : show;
    if (!included && !show) continue;
    const row=priceRow(p,choice,saved,unlocked,selected);
    if (included) {
      if (!show) offscreen++;
      if (row.quote) (show?examples:hidden).push(p);
      if (row.change) {
        if (row.quote?.capped) limited++;
        changes.push({...row,change:row.change,capped:!!row.quote?.capped});
      } else {
        if (row.reason==="locked") locked++;
        skipped.push(row);
      }
    }
    if (!show) continue;
    if (focus===p.id && row.quote && tier==null) first=row;
    else if (tier!=null && choice && tierAt(choice.plan,p.price)===tier) promoted.push(row);
    else visible.push(row);
  }
  if (first) promoted.unshift(first);
  const pool = hidden.length ? examples.concat(hidden) : examples;
  return {list:promoted.length?promoted.concat(visible):visible,changes,skipped,limited,locked,offscreen,
    missing:selected ? selected.size-changes.length-skipped.length : 0, examples:pool,
    example:pool.find(p=>p.id===focus) ?? pool[0]};
}
