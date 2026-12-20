// The seller's Express receipt and the Express areas without screen timers (spec C1.1, C1.3, C1.4; server
// 20261220100200 and 20261220100300). Pure, so the tests pin it; Express.tsx wires it to the live channel and the shared
// sync scheduler.

/** The receipt's room: 30 s reads while not live, the room's own 15 min safety read while live, and the old 15 s poll
 *  against a server without safety_s. A next change is read up to 5 s after its boundary, so open apps do not arrive in
 *  the same second. */
export const ORDER_LIVE = { fallbackMs: 30_000, safetyMs: 15 * 60_000, legacyMs: 15_000, spreadMs: 5_000 } as const;
/** The areas: every 5 minutes while the stage is visible (was 45 s), 0–20 s after a window boundary. */
export const AREAS_CYCLE = { base: 5 * 60_000, max: 10 * 60_000, jitter: 0.1, onlineDelay: 5_000, spreadMs: 20_000 } as const;

const DAY = 24 * 3_600_000;
type Families = { seller?: boolean } | null | undefined;
export type OrderTiming = { next_change_at?: string | null; safety_s?: number | null; live?: Families };

/** The wait before reading at a server boundary, plus a 0–spread spread; null when there is none. Capped at a day. */
export function nextChangeDelay(at: string | null | undefined, now: number, spreadMs: number, random: () => number): number | null {
  if (!at) return null;
  const boundary = Date.parse(at);
  if (!Number.isFinite(boundary)) return null;
  const spread = Math.round(Math.min(1, Math.max(0, random())) * spreadMs);
  return Math.min(DAY, Math.max(0, boundary - now) + spread);
}

/** The host's own next read of the order beside the room: the next change, and, while the room is not live, the safety
 *  period (safety_s, the captain-derived window rule) where it is shorter than the room's own 30 s. safety_s is the
 *  Realtime-down guarantee (owner decision 12): a live room gets a signal on every contract, event and order change, so
 *  it never polls at safety_s (review C1-R4). After a failed read only the safety period re-arms (review C1-R7): a
 *  boundary already past would retry in 0–5 s for as long as the network fails. */
export function orderReadDelay(order: OrderTiming, state: string, now: number, random: () => number,
  failed = false): number | null {
  if (state !== "live" && state !== "fallback" && state !== "joining") return null;
  const safety = state !== "live" && typeof order.safety_s === "number" && order.safety_s > 0 ? order.safety_s * 1000 : null;
  const change = failed ? null : nextChangeDelay(order.next_change_at, now, ORDER_LIVE.spreadMs, random);
  const waits = [change, safety !== null && safety < ORDER_LIVE.fallbackMs ? safety : null].filter((w): w is number => w !== null);
  return waits.length ? Math.min(...waits) : null;
}

/** What a read of the order tells the room: the seller switch, or legacy for a server before 20261220100200. null is an
 *  order without an Express contract (or not hers) on any server: nothing to follow, so the screen closes the room
 *  (review C1-R8); an order never gains a contract later (express_submit creates it with the order). */
export function orderRead(order: unknown): { live?: boolean; legacy?: boolean; none?: boolean } {
  if (order === null || order === undefined) return { none: true };
  const value = order as (OrderTiming & Record<string, unknown>);
  if (typeof value !== "object" || typeof value.safety_s !== "number") return { legacy: true };
  return { live: value.live?.seller === true };
}

/** Only the order on screen, or a lane signal (id null: many orders at once), wakes a read. */
export function orderSignal(order: string, payload: { kind: string; id: string | null; revision?: number | null }): boolean {
  return payload.kind === "express" && (payload.id === null || payload.id === order);
}

/** express_areas returns its next change beside the area ids: take it out before the map is read by id or iterated. */
export function splitAreas<T>(value: Record<string, T | string> | null | undefined): { areas: Record<string, T>; nextChangeAt: string | null } {
  const areas: Record<string, T> = {};
  let nextChangeAt: string | null = null;
  for (const [key, entry] of Object.entries(value ?? {})) {
    if (key === "next_change_at") nextChangeAt = typeof entry === "string" ? entry : null;
    else areas[key] = entry as T;
  }
  return { areas, nextChangeAt };
}
