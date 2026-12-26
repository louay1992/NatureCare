import { cents, type Product } from "../model.ts";
import { fold } from "./catalogue.ts";
import {
  tierAt,
  quoteUnit,
  validBook,
  validPlan,
  type Choice,
  type PlanBook,
} from "./galleryPlans.ts";
import { assess, policy, type Policy, type Rules, type Decision } from "./priceGuidance.ts";

export type Picked = Choice & { slot?: number | null };
export type Snapshot = {
  book: PlanBook;
  guidance: Rules;
  prefs: Record<string, [number, boolean, string]>;
  last?: (Picked & { rounding: number; revision: number }) | null;
  undo?: { ticket: string; seconds: number; count: number } | null;
};
// A short-lived navigation hint. No prices or mutation payload ever cross from chat.
export type ReviewProposal = { revision: number; slot: number; category?: string };
/** The plan «ساعدني» opens on, by its place: only while the administration's plans are the ones the hint was made on. */
export const suggestedPlan = (hint: ReviewProposal, book: Pick<PlanBook, "revision" | "percent">) =>
  hint.revision === book.revision && book.percent[hint.slot] ? String(hint.slot) : undefined;
export type Operation = "plan" | "direct" | "pin" | "free" | "remove";
export function decode(d: Snapshot) {
  if (
    !validBook(d?.book) ||
    !d.prefs ||
    !Number.isSafeInteger(d.guidance?.revision) ||
    !Array.isArray(d.guidance?.bands) ||
    Object.values(d.prefs).some(
      (x) => !Array.isArray(x) || !Number.isFinite(x[0]) || typeof x[1] !== "boolean" || typeof x[2] !== "string",
    )
  )
    throw Error("invalid pricing workspace");
  return d;
}
export const ruleSet = (d: Snapshot, products: Product[]) => policy({ price_guidance: d.guidance, products });
export function eligible(p: Product) {
  return !p.offer && p.price > 0 && Number.isFinite(p.price) && Number.isFinite(p.max_profit) && p.max_profit >= 0;
}
export const matches = (p: Product, query: string) =>
  !query || query.split(/\s+/).every((word) => fold(p.name).includes(word));
export function rounded(price: number, amount: number, cap: number, step: number) {
  if (!step) return { amount, blocked: false };
  const units = Math.round((price + amount) * 100);
  const gain = (Math.round(units / (step * 100)) * step * 100 - Math.round(price * 100)) / 100;
  return gain < 0 || gain > cap ? { amount, blocked: true } : { amount: gain, blocked: false };
}
export function quote(p: Product, c: Choice, step: number) {
  const q = quoteUnit(p, c);
  const result = rounded(p.price, q.amount, p.max_profit, step);
  return { ...q, raw: q.amount, ...result, sale: cents(p.price + result.amount) };
}
/** The plans she can price with: the administration's rates. */
export function plans(book: PlanBook) {
  return book.percent.map((plan, slot) => ({ method: "percent" as const, plan, slot }));
}
export function samples(units: Product[], choice?: Choice) {
  const a = units.filter(eligible).sort((l, r) => l.price - r.price);
  if (a.length < 2) return a;
  const bottom = a[0],
    top = a[a.length - 1];
  const keys = (p: Product) => (choice ? tierAt(choice.plan, p.price) : p.price);
  const middle = a.filter((p) => keys(p) !== keys(bottom) && keys(p) !== keys(top));
  const pool = middle.length ? middle : a;
  return [...new Set([bottom, pool[Math.floor(pool.length / 2)], top])];
}
export type Target = { product: Product; gain: number };
export function recommend(book: PlanBook, goal: number, items: Product[], step: number, targets: Target[] = []) {
  const choices = plans(book);
  const comparisons = goal === 3 ? targets : items.filter(eligible).map((product) => ({ product, gain: 0 }));
  if (!comparisons.length) return;
  const scores = choices.map(() => 0);
  for (const { product: p, gain } of comparisons) {
    const results = choices.map((c) => quote(p, c, step).amount);
    const sorted = results.slice().sort((a, b) => a - b);
    const target = [sorted[0], (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2, sorted[sorted.length - 1], Math.min(gain, p.max_profit)][goal];
    results.forEach((v, i) => {
      scores[i] += Math.abs(v - target);
    });
  }
  const best = scores.indexOf(Math.min(...scores));
  return { choice: choices[best], count: comparisons.length, gap: cents(scores[best] / comparisons.length) };
}
export type Params = {
  choice: Picked;
  step: number;
  policy: Policy;
  allow: Set<string>;
  avoidLoss: boolean;
  decision: Decision;
  op: Operation;
  direct?: { kind: "percent" | "amount" | "sale"; value: number };
};
export const labels = {
  down: "بينقص ربحكِ",
  up: "بيزيد ربحكِ",
  new: "أول تسعير",
  same: "بلا تغيير",
  locked: "أرباح مثبّتة",
  offer: "عروض مؤقّتة",
  invalid: "خارج الحدود",
  avoided: "استُثني النقص",
  skip: "استُثني المرتفع",
  manage: "تعديل الحفظ",
};
export type Group = keyof typeof labels;
export type Line = {
  p: Product;
  prev: number | null;
  pin: boolean;
  version: string | null;
  amount: number | null;
  group: Group;
  q?: ReturnType<typeof quote>;
  advice?: ReturnType<typeof assess>;
  flagged?: boolean;
};
export const changes = (r: Line) => ["up", "down", "new", "manage"].includes(r.group);
export function buildLine(p: Product, d: Snapshot, a: Params): Line {
  const [prev, pin, version] = d.prefs[p.id] ?? [null, false, null];
  const row: Line = { p, prev, pin, version, amount: prev, group: "invalid" };
  if (!eligible(p)) {
    if (p.offer) row.group = "offer";
    return row;
  }
  if (a.op !== "plan" && a.op !== "direct") {
    row.group = prev == null || (a.op === "pin" && pin) || (a.op === "free" && !pin) ? "same" : "manage";
    if (a.op === "remove") row.amount = null;
    return row;
  }
  if (a.op === "direct") {
    const rule = a.direct;
    if (!rule || !Number.isFinite(rule.value)) return row;
    const value =
      rule.kind === "sale"
        ? cents(rule.value - p.price)
        : rule.kind === "amount"
          ? rule.value
          : quoteUnit(p, { method: "percent", plan: { name: "", limits: [], values: [rule.value] } }).amount;
    if (value < 0 || value > p.max_profit) {
      row.amount = null;
      return row;
    }
    row.amount = value;
  } else {
    row.q = quote(p, a.choice, a.step);
    row.amount = row.q.amount;
  }
  row.advice = assess(a.policy, p, row.amount);
  row.flagged = !!row.advice && row.advice.grade !== "normal";
  if (a.decision === "improve" && row.flagged) row.amount = row.advice!.proposed;
  row.group =
    pin && !a.allow.has(p.id)
      ? "locked"
      : row.amount === prev
        ? "same"
        : row.flagged && a.decision === "skip"
          ? "skip"
          : prev === null
            ? "new"
            : row.amount! > prev
              ? "up"
              : a.avoidLoss
                ? "avoided"
                : "down";
  return row;
}
export function impact(units: Product[], d: Snapshot, a: Params) {
  const rows: Line[] = [],
    counts = {} as Record<Group, number>;
  let flagged = 0,
    limited = 0;
  for (const label of Object.keys(labels) as Group[]) counts[label] = 0;
  const down: Line[] = [],
    other: Line[] = [],
    frozen: Line[] = [];
  for (const p of units) {
    const r = buildLine(p, d, a);
    rows.push(r);
    counts[r.group]++;
    if (r.pin && eligible(p) && r.amount != null) frozen.push(r);
    if (r.flagged && r.group !== "locked") flagged++;
    if (r.q?.capped) limited++;
    if (changes(r)) (r.group === "down" ? down : other).push(r);
  }
  return { rows, counts, flagged, limited, frozen, apply: down.concat(other) };
}
export function recent(d: Snapshot) {
  const old = d.last;
  if (!old || !validPlan(old.plan)) return;
  const plan = old.slot == null ? old.plan : d.book[old.method][old.slot];
  if (!plan) return;
  const changed =
    plan.name !== old.plan.name ||
    String(plan.limits) !== String(old.plan.limits) ||
    String(plan.values) !== String(old.plan.values);
  return { choice: { method: old.method, plan, slot: old.slot }, changed, old };
}
