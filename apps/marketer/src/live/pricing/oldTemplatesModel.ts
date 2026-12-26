import { readTemplate, type LocalPlan } from "../storefront/galleryPlans.ts";
import { validRule, type Template } from "../storefront/personalPricePlan.ts";
import type { OldTemplate } from "./service.ts";

/** A short, stable name for the same template on the same device (the server keeps up to 120 characters). */
const digest = (text: string) => {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
};
const LIMITS = [1000, 2000, 3000, 4000, 5000];

export function oldTemplates(kept: unknown): OldTemplate[] {
  if (!Array.isArray(kept)) return [];
  const seen = new Set<string>();
  return (kept as (LocalPlan | Template)[]).flatMap(entry => {
    let found: Omit<OldTemplate, "source"> | undefined;
    const tiers = readTemplate(entry);
    if (tiers) found = { kind: tiers.method, name: tiers.name, limits: tiers.plan.limits, values: tiers.plan.values };
    // One rate for everything is the same rate in every tier.
    else if (entry && "rule" in entry && typeof entry.name === "string" && entry.name.trim() && validRule(entry.rule) && (entry.rule.kind === "percent" || entry.rule.kind === "amount")) {
      const { kind, value } = entry.rule;
      found = { kind, name: entry.name, limits: LIMITS, values: LIMITS.concat(0).map(() => value) };
    }
    if (!found) return [];
    const source = `device:${found.kind}:` + digest([found.name.trim(), found.limits, found.values].join("|"));
    if (seen.has(source)) return [];
    seen.add(source);
    return [{ source, ...found }];
  });
}
