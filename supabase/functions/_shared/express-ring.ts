// send-push's delivery of a fast order's offer (20261231110000_express_ring.sql). A phone that rings gets a message of its own,
// which it reads by itself: what the offer is and when its time ends, so it rings for what is left and never after it. The
// others get the ordinary notice from index.ts. Separate from it so the tests drive this with stubs: express-ring-send.test.cjs.
import type { NativeTarget, PushPayload } from "./fcm.ts";

/** The answer of express_ring_reach: moments in milliseconds by the clock of the database, and nothing of the customer. */
export type OfferReach = {
  now: number; until: number; start: number; number: number; area: string; base: number; fee: number; factor: number;
  near: number; active: number; devices: NativeTarget[];
};
type Phones = {
  /** Null while the phones are not configured. */
  send: ((device: NativeTarget, payload: PushPayload) => Promise<{ ok: boolean; unregistered?: boolean }>) | null;
  remove: (device: NativeTarget) => Promise<unknown>;
};
type Answer<T> = Promise<{ data: T | null; error: unknown }>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const uuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
/** A phone that was off gets the last word about an order alone: its end takes the place of an offer that never reached it. */
const collapse = (order: string) => "offer-" + order;
const text = (fields: Record<string, unknown>) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, String(value)]));

async function toPhones(devices: NativeTarget[], payload: PushPayload, phones: Phones) {
  const done = { ring_sent: 0, ring_removed: 0, ring_failed: 0, native_error: null as string | null };
  const told: string[] = [];
  const send = phones.send;
  if (!send) return { ...done, native_error: "FCM_NOT_CONFIGURED", told };
  await Promise.all(devices.map(async (device) => {
    try {
      const result = await send(device, payload);
      if (!result.ok && !result.unregistered) { done.ring_failed++; return; }
      told.push(device.installation_id);
      if (result.ok) done.ring_sent++;
      else { await phones.remove(device); done.ring_removed++; }
    } catch { done.ring_failed++; }
  }));
  return { ...done, told };
}

export const validOffer = (payload: Record<string, unknown>) => uuid(payload.order_id) && uuid(payload.captain_id);

/** Rings the phones that can. `closed`: the offer is not open to him any more, and nobody is told of it. `ttl`: the seconds it
 *  has left for the ordinary notice too, which goes to everybody but `told`; undefined when the database could not say. */
export async function ringOffer(order: string, captain: string, deps: Phones & { reach: (order: string, captain: string) => Answer<OfferReach> }) {
  const { data, error } = await deps.reach(order, captain);
  if (error) return { closed: false, told: [] as string[], ttl: undefined, ring_sent: 0, ring_removed: 0, ring_failed: 0 };
  if (!data) return { closed: true, told: [] as string[], ttl: undefined, ring_sent: 0, ring_removed: 0, ring_failed: 0 };
  const { devices, ...offer } = data;
  const ttl = Math.max(1, Math.ceil((offer.until - offer.now) / 1000));
  const { native_error: _, ...done } = await toPhones(devices, { title: "", body: "", collapse: collapse(order), ttl,
    data: text({ kind: "express_ring", order_id: order, ...offer }) }, deps);
  return { closed: false, ttl, ...done };
}

const ENDS = ["accepted", "declined", "withdrawn", "held"];
export const validOfferEnd = (payload: Record<string, unknown>) => validOffer(payload) && Number.isSafeInteger(payload.until) &&
  ENDS.includes(payload.why as string) && (payload.except == null || uuid(payload.except));

/** Tells his other phones that the offer ended before its time, and why. Ten minutes: later than that they ask by themselves. */
export async function endOffer(end: { order_id: string; captain_id: string; until: number; why: string; except?: string | null },
  deps: Phones & { devices: (captain: string, except: string | null) => Answer<NativeTarget[]> }) {
  if (!deps.send) return { ring_sent: 0, ring_removed: 0, ring_failed: 0, native_error: "FCM_NOT_CONFIGURED" };
  const { data, error } = await deps.devices(end.captain_id, end.except ?? null);
  if (error) return { ring_sent: 0, ring_removed: 0, ring_failed: 0, native_error: "NATIVE_MIGRATION_REQUIRED" };
  const { told: _, ...done } = await toPhones(data ?? [], { title: "", body: "", collapse: collapse(end.order_id), ttl: 600,
    data: text({ kind: "express_ring_end", order_id: end.order_id, until: end.until, why: end.why }) }, deps);
  return done;
}
