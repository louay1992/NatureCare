// Shared sales web push: send-push delivers a seller's notification to her browser subscriptions
// (the web app on web.nature-care.net: the iPhone home-screen app and Android Chrome) as well as her bound phones.
// Pure, so it is tested with node: tests/marketer-web-push-delivery.test.cjs.
import { notificationUrl, type PushPayload } from "./fcm.ts";
import { deliverWebPush } from "./web-push-delivery.ts";

type SalesScope = "marketer" | "supervisor";
/** A browser from the target list for this role only. */
export type MarketerWebTarget = { id: string; binding_id: string; endpoint: string; p256dh: string; auth: string };
type PushRequest = { headers: HeadersInit; body: BodyInit | null };
type RequestOptions = { TTL: number; urgency: "high" };

// Any origin: only the path and parameters of the link are kept.
const BASE = "https://marketer.invalid";
/** The icon her notification shows (the web app's icon, apps/marketer/web/icon-192.png). */
export const MARKETER_WEB_ICON = "/marketer/icons/icon-192.png";
/** Like the phone's messages: an order status older than an hour is no longer news. */
export const MARKETER_WEB_TTL = 3600;
/** Apple's push service refuses a placeholder contact; the site of the project is a real one. */
export const DEFAULT_VAPID_SUBJECT = "https://nature-care.net";

/** The link her browser notification opens: the web app's root (every path of web.nature-care.net is the app) with the
 *  same destination parameters as the phone's link (order, pickup, club, investment, the notification centre). A link
 *  that is not the marketer app's own keeps only the notification centre. */
export function marketerWebUrl(payload: PushPayload): string {
  const native = notificationUrl("marketer", payload, BASE);
  const query = native.indexOf("?");
  return "/" + (query < 0 ? "" : native.slice(query));
}

/** What her service worker reads (apps/marketer/web/sw.js): lock-screen copy, the binding the app checks before it opens
 *  a tap, and the web link. */
export function marketerWebPayload(payload: PushPayload, bindingId: string, scope: SalesScope = "marketer"): string {
  // Team notices never show customer details or private notes on a lock screen.
  const title = scope === "supervisor" ? "مشرفة NatureCare" : payload.title;
  const body = scope === "supervisor"
    ? (payload.order_id ? "تحديث على طلبكِ" : payload.pickup_id ? "تحديث على طلب القبض" : "لديكِ إشعار جديد")
    : payload.body;
  return JSON.stringify({
    title, body, tag: payload.tag || "", app_scope: scope, binding_id: bindingId,
    url: marketerWebUrl(payload), icon: MARKETER_WEB_ICON,
  });
}

/** Sends to each of her browsers; an expired one (404/410) is removed. */
export async function sendMarketerWebPush(targets: MarketerWebTarget[], payload: PushPayload, deps: {
  build: (target: MarketerWebTarget, body: string, options: RequestOptions) => PushRequest;
  http?: typeof fetch;
  remove: (target: MarketerWebTarget) => Promise<number | null>;
}, scope: SalesScope = "marketer") {
  let sent = 0, removed = 0, web_unsupported = 0, web_failed = 0;
  await Promise.all(targets.map(async (target) => {
    const result = await deliverWebPush(target.endpoint,
      () => deps.build(target, marketerWebPayload(payload, target.binding_id, scope), { TTL: MARKETER_WEB_TTL, urgency: "high" }), deps.http);
    if (result === "sent") sent++;
    else if (result === "unsupported") web_unsupported++;
    else if (result === "expired") {
      const count = await deps.remove(target).catch(() => null);
      if (count == null) web_failed++;
      else removed += count;
    } else web_failed++;
  }));
  return { sent, removed, web_unsupported, web_failed };
}

/** The VAPID contact (the JWT `sub` claim): a configured mailto: or https: address, else the project's site. */
export function vapidSubject(configured: string | undefined | null): string {
  const value = (configured || "").trim();
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(value) && !/@example\.(com|org|net)$/i.test(value)) return value;
  if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(value) && !/^https:\/\/(www\.)?example\./i.test(value)) return value;
  return DEFAULT_VAPID_SUBJECT;
}

