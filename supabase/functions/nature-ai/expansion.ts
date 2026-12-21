import { type Data, keys, object } from "./laboratory.ts";

const id = (x: unknown) => typeof x === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const count = (x: unknown, max: number) => Number.isSafeInteger(x) && Number(x) >= 0 && Number(x) <= max;
const label = (x: unknown) =>
  typeof x === "string" && ["size", "area", "stock", "review", "week"].includes(x);
const oneOf = (x: unknown, values: string[]) => typeof x === "string" && values.includes(x);
const free = [
  "attribute",
  "plans",
  "drop",
  "jobs",
  "queue",
  "finish",
  "cancel",
  "billing",
  "previewMonth",
  "activate",
  "renewal",
  "refund",
];
const paid = [
  "scheduleReport",
  "reports",
  "resumeReport",
  "cancelReport",
  "sync",
  "performance",
  "care",
  "team",
  "profit",
  "campaign",
  "adReview",
  "remind",
  "withdraw",
  "complaint",
  "satisfied",
];
export const reviews = [
  "shift",
  "supply",
  "custody",
  "returns",
  "coverage",
  "partner",
  "margin",
  "catalogue",
  "system",
  "questions",
  "impact",
  "testAccounts",
];

// Explicitly project every permissible field. No customer text, contact keys or prices in saved work.
export function expansion(action: unknown, d: unknown, owner: boolean, plan?: string, supervisor = false) {
  if (typeof action !== "string" || !object(d)) return null;
  if (owner) return reviews.includes(action) && keys(d, []) ? {} : null;
  if (!free.includes(action) && !(plan === "warda" && paid.includes(action))) return null;
  if (action === "team" && !supervisor) return null;
  const {
    key,
    version,
    reason,
    lines,
    area,
    province,
    step,
    job,
    product,
    style,
    notify,
    day,
    auto,
    receipt,
    period,
  } = d;
  if (action === "scheduleReport") {
    return keys(d, ["key", "period"]) && id(key) && (period === 7 || period === 30) ? { key, period } : null;
  }
  if (action === "resumeReport" || action === "cancelReport") {
    return keys(d, ["key"]) && id(key) ? { key } : null;
  }
  if (action === "attribute") {
    return keys(d, ["key", "arm", "operation"]) && id(key) &&
        (d.arm === "manual" && d.operation === null || d.arm === "assistant" && id(d.operation))
      ? { key, arm: d.arm, operation: d.operation }
      : null;
  }
  if (action === "sync") {
    if (
      !keys(d, ["key", "version", "reason", "lines", "area", "province", "step"]) || !id(key) ||
      !count(version, 100000) ||
      !label(reason) || !count(step, 7) || !Array.isArray(lines) || !lines.length || lines.length > 12 ||
      !lines.every((i) =>
        object(i) && keys(i, ["id", "qty"]) && id(i.id) && count(i.qty, 99) && i.qty !== 0
      ) ||
      new Set(lines.map((i) => i.id)).size !== lines.length ||
      !(area === null && province === null || id(area) && id(province))
    ) return null;
    return { key, version, reason, lines, area, province, step };
  }
  if (action === "queue") {
    return keys(d, ["key", "job", "product", "style", "notify"]) && id(key) && id(product) &&
        oneOf(job, plan === "warda" ? ["poster", "campaign"] : ["poster"]) && count(style, 3) &&
        typeof notify === "boolean"
      ? { key, job, product, style, notify }
      : null;
  }
  if (action === "drop") {
    return keys(d, ["key", "version"]) && id(key) && count(version, 100000) ? { key, version } : null;
  }
  if (action === "activate") {
    return keys(d, ["key", "auto"]) && id(key) && typeof auto === "boolean" ? { key, auto } : null;
  }
  if (action === "renewal") {
    return keys(d, ["receipt", "auto"]) && id(receipt) && typeof auto === "boolean"
      ? { receipt, auto }
      : null;
  }
  if (action === "refund") return keys(d, ["receipt"]) && id(receipt) ? { receipt } : null;
  if (action === "remind") {
    return keys(d, ["key", "day"]) && id(key) && typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? { key, day }
      : null;
  }
  if (action === "adReview") {
    return keys(d, ["product", "area"]) && id(product) && id(area) ? { product, area } : null;
  }
  if (["finish", "cancel", "withdraw", "complaint", "satisfied", "profit"].includes(action)) {
    return keys(d, ["key"]) && id(key) ? { key } : null;
  }
  if (action === "performance" || action === "team") {
    return keys(d, ["period"]) && (period === 7 || period === 30) ? { period } : null;
  }
  return keys(d, []) ? {} : null;
}
