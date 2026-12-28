import type { Place } from "../model";
import type { CheckLine, CheckResult } from "./availability";
import { fold } from "./catalogue.ts";

export function matchingProvinces(provinces: Place[], areas: Place[], raw: string) {
  const clean = (v: string) =>
    fold(v)
      .trim()
      .replace(/^(محافظه|مدينه)\s+/, "");
  const query = clean(raw);
  return provinces.flatMap((p) => {
    const matches = areas.filter((a) => query && a.province_id === p.id && clean(a.name).includes(query));
    const byName = clean(p.name).includes(query);
    if (!matches.length && !byName) return [];
    return [{ ...p, hint: byName ? undefined : matches[0].name, auto: matches.length === 1 ? matches[0].id : undefined }];
  });
}

export function checkedLine(result: CheckResult | null, id: string): CheckLine | null {
  const line = result?.items.find((l) => l.product_id === id);
  return line
    ? { ...line, lead_days: line.lead_days ?? result?.lead_days, transit_hours: line.transit_hours ?? result?.transit_hours }
    : null;
}

// A check is scoped by the server to one province. Limit requests during an
// explicit inquiry, stop scheduling on dismissal, and never turn a failed
// province into a stock claim or erase the other provinces' results.
export async function checkProvinces(
  ids: string[],
  check: (id: string) => Promise<CheckLine | null>,
  live: () => boolean,
  report: (id: string, value: CheckLine | null) => void,
) {
  let index = 0;
  async function next() {
    while (live() && index < ids.length) {
      const id = ids[index++];
      const result = await check(id).catch(() => null);
      if (live()) report(id, result);
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, ids.length) }, next));
}
