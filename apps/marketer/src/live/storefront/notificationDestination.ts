export type NotificationDestination = { kind: "order" | "pickup"; id: string } | { kind: "activity" }
  /** A new club tier: the club opens on «أهدافي» and celebrates `celebrate` (a tier id) unless this phone already did. */
  | { kind: "club"; tab: "goals"; celebrate?: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Parse only internal marketer destinations. Account and device binding are checked before this is called.
export function notificationDestination(value: unknown): NotificationDestination | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value, "https://app.invalid");
    if (!["/marketer", "/marketer.html"].includes(url.pathname)) return null;
    const order = url.searchParams.get("order"), pickup = url.searchParams.get("pickup");
    if (order && !pickup && uuid.test(order)) return { kind: "order", id: order };
    if (pickup && !order && uuid.test(pickup)) return { kind: "pickup", id: pickup };
    if (order || pickup) return null;
    const club = url.searchParams.get("club");
    if (club != null) {
      if (club !== "goals") return null;
      const tier = url.searchParams.get("celebrate");
      return tier && /^[1-9][0-9]{0,8}$/.test(tier) ? { kind: "club", tab: "goals", celebrate: Number(tier) } : { kind: "club", tab: "goals" };
    }
    return url.searchParams.get("notification") === "1" ? { kind: "activity" } : null;
  } catch { return null; }
}

export function trackingDestination(value: string): { binding: string; destination: NotificationDestination } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "naturecare-marketer:" || url.hostname !== "tracking") return null;
    const binding = url.searchParams.get("binding");
    const order = url.searchParams.get("order");
    const destination = order ? notificationDestination(`/marketer?order=${encodeURIComponent(order)}`) :
      notificationDestination(url.searchParams.get("destination") || "/marketer?notification=1");
    return binding && destination ? { binding, destination } : null;
  } catch { return null; }
}
