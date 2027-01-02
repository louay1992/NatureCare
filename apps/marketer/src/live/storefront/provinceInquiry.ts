import type { Place } from "../model";
import { completeCheck, readCheck, type CheckLine, type CheckResult } from "./availability.ts";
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

// Older servers check only one province at a time. Limit requests during an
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

type Report = (result: Record<string, CheckLine | null>) => void;

// One explicit product inquiry. Only a missing RPC can use the former single-province
// reads. Neither a server failure nor a partial reply may trigger another round of reads.
export async function readProvinceInquiry(
  ids: string[],
  product: string,
  qty: number,
  batch: (provinces: string[], product: string, qty: number) => Promise<{ data: unknown } | null>,
  single: (id: string) => Promise<CheckLine | null>,
  live: () => boolean,
  report: Report,
) {
  const provinces = [...new Set(ids)];
  const items = [{ product_id: product, qty }];
  for (let offset = 0; offset < provinces.length && live(); offset += 100) {
    const group = provinces.slice(offset, offset + 100);
    const response = await batch(group, product, qty).catch(() => ({ data: null }));
    if (!live()) return;
    if (response === null) {
      return checkProvinces(provinces.slice(offset), single, live, (id, line) => report({ [id]: line }));
    }
    const result = new Map<string, CheckLine | null>(group.map(id => [id, null]));
    const seen = new Set<string>();
    for (const raw of Array.isArray(response.data) ? response.data : []) {
      const row = readCheck(raw);
      if (!row || !result.has(row.province_id)) continue;
      const id = row.province_id;
      const valid = !seen.has(id) && completeCheck(row, id, null, items);
      result.set(id, valid ? checkedLine(row, product) : null);
      seen.add(id);
    }
    report(Object.fromEntries(result));
  }
}
