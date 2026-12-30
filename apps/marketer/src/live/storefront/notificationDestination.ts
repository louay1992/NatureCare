import type { TicketRef } from "../plus/unified/ticket.ts";

export type NotificationDestination = { kind: "order" | "pickup"; id: string } | { kind: "activity" }
  /** An investment push (investment migration: `/marketer.html?invest=1`): the investment hub, behind the wallet lock. */
  | { kind: "invest" }
  | { kind: "team-follow"; notice: string; binding: string }
  | { kind: "company-goal"; id: string }
  | ({ kind: "plus-ticket" } & TicketRef)
  /** A new club tier. The push link keeps the server's word (`club=goals`); the app opens «مكافآتي» › «مستواي» and
   * celebrates `celebrate` (a tier id) unless this phone already did. */
  | { kind: "club"; tab: "goals"; celebrate?: number }
  /** A product notice (server 20261213100000: `/marketer.html?product=<id>&province=<id>`): the product, re-checked there. */
  | { kind: "product"; id: string; province?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The title of the notice the server writes with a new club tier's push (club_tier_push migration). */
export const CLUB_TIER_NOTICE = "أزهر مستوى جديد";

/** Where a club notice opens the club: the new-level notice on «مستواي» in «مكافآتي», like its push (the celebration
 * still follows her own programme and this phone's memory); other points notices on the club's first tab. */
export function clubNoticeFocus(notice: { kind: string; title: string }): "level" | null {
  return notice.kind === "points" && notice.title === CLUB_TIER_NOTICE ? "level" : null;
}

// Parse only internal marketer destinations. Account and device binding are checked before this is called.
export function notificationDestination(value: unknown, supervisorWebBinding?: string): NotificationDestination | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value, "https://app.invalid");
    if (!["/marketer", "/marketer.html"].includes(url.pathname)) return null;
    // Android has a separate intent listener. The shared web app passes a
    // supervisor binding only for a scoped notification, never a plain link.
    if (url.searchParams.has("plus_ticket") || url.searchParams.has("plus_campaign")) {
      const id = url.searchParams.get("plus_campaign"), uid = url.searchParams.get("plus_ticket");
      return id && uid && uuid.test(id) && uuid.test(uid) && value.startsWith("/marketer") && !url.hash &&
        url.searchParams.get("notification") === "1" && [...url.searchParams.keys()].length === 3
        ? { kind: "plus-ticket", id: id.toLowerCase(), uid: uid.toLowerCase() } : null;
    }
    const notice = url.searchParams.get("team_notice");
    if (notice !== null) {
      return supervisorWebBinding && uuid.test(supervisorWebBinding) && uuid.test(notice) &&
        url.searchParams.get("notification") === "1" && [...url.searchParams.keys()].length === 2
        ? { kind: "team-follow", notice, binding: supervisorWebBinding } : null;
    }
    const order = url.searchParams.get("order"), pickup = url.searchParams.get("pickup"), invest = url.searchParams.get("invest");
    const goal = url.searchParams.get("goal");
    if (goal != null) {
      return !order && !pickup && invest == null && !url.searchParams.has("club") && uuid.test(goal)
        ? { kind: "company-goal", id: goal } : null;
    }
    if (invest != null) return invest === "1" && !order && !pickup ? { kind: "invest" } : null;
    if (order && !pickup && uuid.test(order)) return { kind: "order", id: order };
    if (pickup && !order && uuid.test(pickup)) return { kind: "pickup", id: pickup };
    if (order || pickup) return null;
    const product = url.searchParams.get("product");
    if (product != null) {
      if (!uuid.test(product)) return null;
      const province = url.searchParams.get("province");
      return province && uuid.test(province) ? { kind: "product", id: product.toLowerCase(), province: province.toLowerCase() } : { kind: "product", id: product.toLowerCase() };
    }
    const club = url.searchParams.get("club");
    if (club != null) {
      if (club !== "goals") return null;
      const tier = url.searchParams.get("celebrate");
      return tier && /^[1-9][0-9]{0,8}$/.test(tier) ? { kind: "club", tab: "goals", celebrate: Number(tier) } : { kind: "club", tab: "goals" };
    }
    return url.searchParams.get("notification") === "1" ? { kind: "activity" } : null;
  } catch { return null; }
}

export function trackingScheme(app: "marketer" | "supervisor") {
  return app === "supervisor" && process.env.EXPO_PUBLIC_SUPERVISOR_CHANNEL === "supervisor-preview"
    ? "naturecare-supervisor-preview" : `naturecare-${app}`;
}

export function trackingDestination(value: string, app: "marketer" | "supervisor" = "marketer"): { binding: string; destination: NotificationDestination } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== trackingScheme(app) + ":" || url.hostname !== "tracking") return null;
    const binding = url.searchParams.get("binding");
    const order = url.searchParams.get("order");
    if (url.searchParams.has("order") && url.searchParams.has("destination")) return null;
    const destination = order ? notificationDestination(`/marketer?order=${encodeURIComponent(order)}`) :
      notificationDestination(url.searchParams.get("destination") || "/marketer?notification=1");
    return binding && destination ? { binding, destination } : null;
  } catch { return null; }
}
