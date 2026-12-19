import { appVariant } from "./variant";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { AndroidImportance, AndroidNotificationVisibility } from "expo-notifications";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import { client, server } from "./api";
import { notificationDestination, type NotificationDestination } from "./storefront/notificationDestination";
import { cleanDeepLink } from "./web/routes";
import { tracking } from "./tracking";
import { webPush } from "./web/webPush";
import type { WebPushKind } from "./web/pushSupport";
import { vault } from "./vault";

// Order notifications on this phone. One installation id and secret per install; the server binds it to the
// signed-in marketer and returns a binding id that every message carries. A message is accepted only when its
// binding matches this phone's current binding for the current account, so a stale message for another account
// (after sign-out or account switch) is ignored.
type Device = { id: string; secret: string; token?: string; owner?: string; binding?: string; pendingUnbind?: boolean };
const KEY = "device";
// Taps already opened in this run: the last response is read again whenever the listener is set up, and must not reopen it.
const opened = new Set<string>();

// The web app opens a push's link (/marketer.html?order=…, ?pickup=…, ?club=goals&celebrate=…, ?notification=1,
// ?invest=1) once, when the page is opened on it: the same destinations as a tap on the phone, through the same strict
// parser. Each is safe to open from an address: the order screen shows only her own orders, a pickup and the investment
// hub go through the wallet lock (openWallet, openInvest), the club celebration still follows her own programme. The
// link's parameters are taken out of the address first (web/routes.ts cleanDeepLink), so a reload or Back never replays
// it; the screen it opened is then written into the address like any other (Shell, web/routes.ts). A link the service
// worker opened (a notification tapped while the app was closed) carries its message's binding: it opens only when that
// binding is this browser's for the signed-in account, like a tap on the phone (`owns`, web/webPush.ts).
function listenWebLink(onOpen: (target: NotificationDestination) => void, onReceived?: () => void, owns?: (binding: string, scope: string) => Promise<boolean>) {
  const web = globalThis as unknown as { location?: Location; history?: History; addEventListener?: Window["addEventListener"]; removeEventListener?: Window["removeEventListener"] };
  let active = true;
  const read = () => {
    const location = web.location;
    const cleaned = location?.href ? cleanDeepLink(location.href) : null;
    if (cleaned == null) return;
    const params = new URLSearchParams(location!.search);
    const binding = params.get("binding_id"), scope = params.get("app_scope");
    params.delete("binding_id");
    params.delete("app_scope");
    const target = notificationDestination("/marketer?" + params, scope === "supervisor" && binding ? binding : undefined);
    try { web.history?.replaceState(web.history.state, "", cleaned); } catch { /* the address stays; the once-only memory still holds */ }
    // Opened after the subscribing effect has finished, as a tap on the phone would arrive.
    if (!target) return;
    if (binding != null || scope != null) {
      if (binding && owns) void owns(binding, scope ?? "marketer").then((ok) => { if (ok && active) onOpen(target); }).catch(() => {});
    } else queueMicrotask(() => { if (active) onOpen(target); });
  };
  read();
  // A link reached inside the open page (a same-document navigation to it) opens the same way. Back never reaches one:
  // every entry's link was taken out of the address when it was read. The Back keeper (web/history.ts) writes the
  // screen's own address over the entry only after the page's listeners have run.
  web.addEventListener?.("popstate", read);
  // The browser has no notification taps: reviews stand one in with this event (like SIMULATED_KEYBOARD_EVENT), with the
  // link a push carries. It goes through the same parser, so only the app's own destinations open.
  const tap = (event: Event) => {
    const target = notificationDestination((event as CustomEvent<{ url?: unknown }>).detail?.url);
    if (target) onOpen(target);
  };
  web.addEventListener?.(SIMULATED_NOTIFICATION_TAP, tap);
  // A push received while the app is open (the phone refreshes the lists); reviews stand one in with this event.
  const received = () => onReceived?.();
  web.addEventListener?.(SIMULATED_NOTIFICATION_RECEIVED, received);
  return () => {
    active = false;
    web.removeEventListener?.("popstate", read);
    web.removeEventListener?.(SIMULATED_NOTIFICATION_TAP, tap);
    web.removeEventListener?.(SIMULATED_NOTIFICATION_RECEIVED, received);
  };
}
/** Web reviews only: `dispatchEvent(new CustomEvent(SIMULATED_NOTIFICATION_TAP, { detail: { url } }))` opens a push's link as
 * a tap on it would on the phone. */
export const SIMULATED_NOTIFICATION_TAP = "naturecare:notification-tap";
/** Web reviews only: `dispatchEvent(new Event(SIMULATED_NOTIFICATION_RECEIVED))` stands in for a push arriving in the foreground. */
export const SIMULATED_NOTIFICATION_RECEIVED = "naturecare:notification-received";
export const pushConfigured = Platform.OS === "android" && !!Constants.expoConfig?.extra?.firebaseConfigured;

async function device(): Promise<Device> {
  let d = await vault.get<Device>(KEY);
  if (!d) {
    const bytes = await Crypto.getRandomBytesAsync(32);
    d = { id: Crypto.randomUUID(), secret: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") };
    await vault.set(KEY, d);
  }
  return d;
}
async function action(kind: "bind" | "unbind", d: Device) {
  const token = (await client.auth.getSession()).data.session?.access_token;
  const response = await fetch(server.url + "/functions/v1/native-device", {
    method: "POST",
    headers: { "content-type": "application/json", apikey: server.key, Authorization: "Bearer " + (token || server.key) },
    body: JSON.stringify({ action: kind, installation_id: d.id, secret: d.secret, app_scope: appVariant, fcm_token: d.token || "" }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw Error(result.error || "تعذّر ربط إشعارات الجهاز");
  return result as { saved: boolean; binding_id: string; account_id: string };
}

if (Platform.OS !== "web")
  Notifications.setNotificationHandler({
    // In the foreground the app refreshes the list instead of showing a banner over it.
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });

/** Web reviews only: the browser has no push, so a review stands in the phone's answers with
 *  `window.__naturecarePushReview = { configured, bound, permission, answer: "ok" | "fail", delay }`. Unset (always,
 *  outside a review), nothing changes. Never on the phone. */
type PushReview = { configured: boolean; bound: boolean; permission: string; answer?: "ok" | "fail"; delay?: number };
function webReview(): PushReview | null {
  if (Platform.OS !== "web") return null;
  return (globalThis as unknown as { __naturecarePushReview?: PushReview }).__naturecarePushReview ?? null;
}
async function reviewAnswer(review: PushReview, bound: boolean) {
  if (review.delay) await new Promise((done) => setTimeout(done, review.delay));
  if (review.answer === "fail") throw Error("تعذّر ربط إشعارات الجهاز");
  review.bound = bound;
}

/** The notification state the screens show; on the web, `web` names what the browser can do (web/pushSupport.ts). */
export type PushState = { configured: boolean; bound: boolean; permission: string; web?: WebPushKind };

export const push = {
  async status(): Promise<PushState> {
    const review = webReview();
    if (review) return { configured: review.configured, bound: review.bound, permission: review.permission };
    // The web app: the browser's Push API (web/webPush.ts); `web` names what this browser can do.
    if (Platform.OS === "web") return webPush.status();
    const d = await vault.get<Device>(KEY);
    const owner = (await client.auth.getSession()).data.session?.user.id;
    const permission = await Notifications.getPermissionsAsync();
    return { configured: pushConfigured, bound: !!d?.binding && d.owner === owner, permission: permission?.status ?? "unavailable" } as PushState;
  },
  // Asks for permission (with the explanation already on screen), then binds this phone to the current account.
  // `answered` (the web sheet): the browser's question is over; until then she can still close the sheet.
  async enable(answered?: () => void) {
    const review = webReview();
    if (review) { answered?.(); return reviewAnswer(review, true); }
    // The web app asks the browser inside her tap: nothing is awaited before it (web/webPush.ts).
    if (Platform.OS === "web") return webPush.enable(answered);
    if (!pushConfigured) throw Error("الإشعارات غير مهيأة في هذا الإصدار من التطبيق.");
    await Notifications.setNotificationChannelAsync(appVariant === "supervisor" ? "supervisor_updates" : "order_updates", {
      name: "تحديثات الطلبات",
      importance: AndroidImportance.HIGH,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    });
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) throw Error("فعّلي إشعارات التطبيق من إعدادات الهاتف.");
    let d = await device();
    if (d.pendingUnbind) {
      await action("unbind", d);
      d = { ...d, pendingUnbind: false, owner: undefined, binding: undefined };
      await vault.set(KEY, d);
    }
    const owner = (await client.auth.getSession()).data.session?.user.id;
    if (!owner) throw Error("سجّلي الدخول أولاً.");
    const token = await Notifications.getDevicePushTokenAsync();
    d = { ...d, token: String(token.data) };
    const result = await action("bind", d);
    if (!result.saved || result.account_id !== owner || !result.binding_id) throw Error("لم يُحفظ ربط الجهاز لحسابك.");
    if ((await client.auth.getSession()).data.session?.user.id !== owner) throw Error("تغيّر الحساب أثناء الربط.");
    await vault.set(KEY, { ...d, owner, binding: result.binding_id, pendingUnbind: false });
    await tracking.restore();
  },
  // Called before sign-out: the server stops targeting this phone. If offline, it is retried before the next bind.
  async disable() {
    // Disabling notifications removes the binding and surfaces, but the same
    // account's selected tracking/theme preferences must survive re-enabling.
    // Explicit sign-out/account changes still call tracking.clear() from App.
    const review = webReview();
    if (review) return reviewAnswer(review, false);
    tracking.clear({ preservePreferences: true });
    if (Platform.OS === "web") return webPush.disable();
    const d = await vault.get<Device>(KEY);
    if (!d?.binding && !d?.pendingUnbind) return;
    const pending = { ...d, owner: undefined, binding: undefined, pendingUnbind: true };
    await vault.set(KEY, pending);
    await Notifications.dismissAllNotificationsAsync().catch(() => {});
    try {
      await action("unbind", pending);
      await vault.set(KEY, { ...pending, pendingUnbind: false });
    } catch {
      /* retried on the next enable */
    }
  },
  // The account changed or her session ended without «تسجيل الخروج» (revoked, the Google link's other account): on the
  // web the worker forgets the binding and the browser unsubscribes (web/webPush.ts). The phone is unchanged.
  async forget() {
    if (Platform.OS === "web" && !webReview()) await webPush.forget().catch(() => {});
  },
  // Compatibility for callers interested only in order updates.
  async accepted(data: unknown): Promise<string | null> {
    const target = await push.acceptedDestination(data);
    return target?.kind === "order" ? target.id : null;
  },
  async acceptedDestination(data: unknown): Promise<NotificationDestination | null> {
    if (Platform.OS === "web") return webPush.accepted(data);
    const v = (data ?? {}) as Record<string, unknown>;
    const d = await vault.get<Device>(KEY);
    const owner = (await client.auth.getSession()).data.session?.user.id;
    if (!d?.binding || !owner || d.owner !== owner || v.app_scope !== appVariant || v.binding_id !== d.binding) return null;
    return notificationDestination(v.url);
  },
  /** A silent signal (`access_revoked`) for this very phone's binding, or null: the same binding check as a destination.
   *  It carries no personal data and changes nothing by itself; the shell syncs through the session check. */
  async acceptedSignal(data: unknown): Promise<"access_revoked" | null> {
    if (Platform.OS === "web") return null;
    const v = (data ?? {}) as Record<string, unknown>;
    if (v.kind !== "access_revoked") return null;
    const d = await vault.get<Device>(KEY);
    const owner = (await client.auth.getSession()).data.session?.user.id;
    return d?.binding && owner && d.owner === owner && v.app_scope === appVariant && v.binding_id === d.binding ? "access_revoked" : null;
  },
  listen(onOpen: (orderId: string) => void, onReceived: () => void) {
    return push.listenDestinations((target) => { if (target.kind === "order") onOpen(target.id); }, onReceived);
  },
  /** `onReceived` names the arrival's destination when the phone knows it (the web's worker does not). `onRevoked`: a
   *  silent `access_revoked` push for this phone (Android; the web gets no silent push, its next sync finds out). */
  listenDestinations(onOpen: (target: NotificationDestination) => void, onReceived: (target?: NotificationDestination) => void, onRevoked?: () => void) {
    if (Platform.OS === "web") {
      // A link the page was opened on (a notification tapped while the app was closed), and the worker's taps and
      // arrivals while it is open.
      const stopLink = listenWebLink(onOpen, onReceived, webPush.ownsBinding);
      const stopWorker = webPush.listen(onOpen, onReceived);
      return () => { stopLink(); stopWorker(); };
    }
    let active = true;
    const stopTracking = tracking.listen(onOpen, onReceived, onRevoked);
    const received = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data;
      if ((data as { kind?: unknown } | null)?.kind === "access_revoked") {
        void push.acceptedSignal(data).then((signal) => { if (active && signal) onRevoked?.(); }).catch(() => {});
        return;
      }
      void push.acceptedDestination(data).then((target) => { if (active && target) onReceived(target); }).catch(() => {});
    });
    const open = (data: unknown) => void push.acceptedDestination(data)
      .then((target) => { if (active && target) onOpen(target); }).catch(() => {});
    const respond = (r: Notifications.NotificationResponse) => {
      const id = r.notification.request.identifier + ":" + r.actionIdentifier;
      if (opened.has(id)) return;
      opened.add(id);
      open(r.notification.request.content.data);
    };
    const tapped = Notifications.addNotificationResponseReceivedListener(respond);
    void Notifications.getLastNotificationResponseAsync().then((r) => r && respond(r)).catch(() => {});
    return () => {
      active = false;
      stopTracking();
      received.remove();
      tapped.remove();
    };
  },
};
