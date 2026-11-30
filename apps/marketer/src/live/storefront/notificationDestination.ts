export type NotificationDestination = { kind: "order" | "pickup"; id: string } | { kind: "activity" };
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
    return url.searchParams.get("notification") === "1" ? { kind: "activity" } : null;
  } catch { return null; }
}
