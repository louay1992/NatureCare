// Web push of the shared sales web (owner, 7 December 2026): the same API as the phone's (src/live/push.ts calls these on the
// web), on the browser's Push API and the app's service worker (/marketer/sw.js, scope "/").
//
// - enable() asks the browser first, as its very first statement: WebKit grants the permission only inside her tap, so
//   nothing may be awaited before it. Then the worker, the server's VAPID key, the subscription, and the server saves it
//   under her account (save_sales_web_push_subscription), which returns its role and binding. The binding, the endpoint and the
//   account are kept in the vault; the binding is also left where the worker can read it (Cache Storage), so a message
//   still queued for an earlier account on this browser is shown without its private text.
// - status() reads the real state: the browser's permission, a subscription that still exists, saved for this account.
//   With the permission granted, a subscription the browser dropped or renewed (Safari never says so; iOS drops it when
//   the home-screen app is removed) is made again quietly and saved, and the old one removed: on every launch and every
//   return to the foreground (the screens read status() then).
// - disable() (her switch, and sign-out): the browser unsubscribes first, so nothing more arrives even offline; then the
//   server removes it (retried before the next enable when offline).
// - forget() (the account changed or her session ended without «تسجيل الخروج»: revoked by the server, the Google link's
//   other account): the worker forgets the binding at once, then as disable(), so nothing of the earlier account is shown
//   or arrives on this browser.
// - enable() asks with a time limit (PERMISSION_WAIT): a question the browser leaves open (Firefox's dismissed doorhanger,
//   Chrome's quiet chip) ends as not allowed; `answered` tells the sheet that the question is over (until then she can
//   still close it).
// - listen(): a tap on a notification (the worker focuses the app and posts it) opens its destination only when its
//   binding is this browser's for the signed-in account; a message received while the app is open refreshes the lists.
import { Platform } from "react-native";
import { client, server } from "../api";
import { vault } from "../vault";
import { notificationDestination, type NotificationDestination } from "../storefront/notificationDestination";
import { installPlatform } from "./install";
import { pwaEnabled, standalone } from "./pwa";
import { applicationServerKey, permissionState, pushPlace, sameServerKey, webLinkDestination, webPushSupport, type PushPlace, type WebPushSupport } from "./pushSupport";

// Records created before the shared portal were exclusively marketer records.
type Scope = "marketer" | "supervisor";
type Saved = { endpoint: string; owner: string; binding: string; scope?: Scope };
type Removal = { endpoint: string; binding?: string };
const matches = (saved: Saved | null, account: string | null, binding: unknown, scope: unknown) =>
  !!account && saved?.owner === account && !!saved.binding && binding === saved.binding &&
  (scope === "marketer" || scope === "supervisor") && scope === (saved.scope ?? "marketer");
const RECORD = "web-push";
const PENDING = "web-push-removal";
const WORKER = "/marketer/sw.js";
/** Read by the worker (apps/marketer/web/sw.js). */
export const BINDING_CACHE = "naturecare-push";
export const BINDING_URL = "/marketer/push-binding";
/** Posted by the worker (apps/marketer/web/sw.js). */
export const WORKER_TAP = "naturecare:push-tap";
export const WORKER_RECEIVED = "naturecare:push-received";

export const WEB_PUSH_ERRORS = {
  denied: "رفض المتصفح إذن الإشعارات",
  dismissed: "لم يُمنح إذن الإشعارات",
  install: "أضيفي التطبيق إلى الشاشة الرئيسية أولاً",
  unsupported: "المتصفح لا يدعم الإشعارات",
  worker: "تعذّر تجهيز الإشعارات في هذا المتصفح",
  network: "تعذّر الاتصال لحفظ الإشعارات",
  account: "تغيّر الحساب أثناء الربط.",
  signIn: "سجّلي الدخول أولاً.",
} as const;

/** How long the browser's question may stay open before it counts as not allowed. */
export const PERMISSION_WAIT = 60000;

function bounded<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(Error(message)), ms); })])
    .finally(() => clearTimeout(timer));
}

/** No worker for the whole origin here: the app is the site's root only on the marketer web (/marketer/boot.js); the raw
 *  web export and a deploy preview under /marketer/ have none. */
function workerless(): boolean {
  return !pwaEnabled || typeof window === "undefined" || window.location.pathname.startsWith("/marketer/");
}

/** What this browser can do with notifications. */
export function support(): WebPushSupport {
  if (Platform.OS !== "web" || typeof window === "undefined" || typeof navigator === "undefined") return { kind: "unsupported" };
  return webPushSupport({
    platform: installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0),
    standalone: standalone(),
    serviceWorker: "serviceWorker" in navigator,
    pushManager: "PushManager" in window,
    notification: "Notification" in window,
    secure: window.isSecureContext !== false,
    workerless: workerless(),
  });
}

/** Where the notifications arrive, in her words: a tab is «هذا المتصفح»; the home-screen or installed app is the device. */
export function place(): PushPlace {
  if (typeof navigator === "undefined") return { here: "هذا المتصفح", asker: "المتصفح" };
  return pushPlace(installPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0), standalone());
}

const owner = async () => (await client.auth.getSession()).data.session?.user.id ?? null;
const permissionNow = () => permissionState(typeof Notification === "undefined" ? undefined : Notification.permission);

async function registration(create: boolean): Promise<ServiceWorkerRegistration | null> {
  const container = navigator.serviceWorker;
  let found = (await bounded(container.getRegistration("/"), 8000, WEB_PUSH_ERRORS.worker)) ?? null;
  if (!found && !create) return null;
  // /marketer/boot.js registers the same worker once the page has loaded; this only makes sure it is there.
  if (!found) found = await bounded(container.register(WORKER, { scope: "/", updateViaCache: "none" }), 15000, WEB_PUSH_ERRORS.worker);
  if (found.active) return found;
  return bounded(container.ready, 15000, WEB_PUSH_ERRORS.worker);
}

async function serverKey(): Promise<string> {
  const response = await bounded(fetch(server.url + "/functions/v1/send-push", { headers: { apikey: server.key } }), 12000, WEB_PUSH_ERRORS.network);
  const body = await response.json().catch(() => ({})) as { key?: unknown };
  if (!response.ok || typeof body.key !== "string" || !body.key) throw Error(WEB_PUSH_ERRORS.network);
  return body.key;
}

/** The binding the worker compares with each message (no binding: every message is shown without its text). */
async function tellWorker(binding: string | null, scope: Scope = "marketer") {
  try {
    if (typeof caches === "undefined") return;
    if (!binding) { await (await caches.open(BINDING_CACHE)).delete(BINDING_URL); return; }
    await (await caches.open(BINDING_CACHE)).put(BINDING_URL, new Response(JSON.stringify({ binding, scope }), { headers: { "content-type": "application/json" } }));
  } catch { /* storage refused: the worker shows messages without their text */ }
}

async function removeOnServer({ endpoint, binding }: Removal) {
  // Pending removals from the previous release only carried a marketer endpoint.
  const removal = binding
    ? client.rpc("remove_sales_web_push_subscription", { p_endpoint: endpoint, p_binding: binding })
    : client.rpc("remove_marketer_push_subscription", { p_endpoint: endpoint });
  const { error } = await bounded(Promise.resolve(removal), 12000, WEB_PUSH_ERRORS.network);
  if (error) throw Error(WEB_PUSH_ERRORS.network);
}

/** A removal that could not reach the server earlier (offline sign-out). */
async function flushPending() {
  const pending = await vault.get<Removal>(PENDING).catch(() => null);
  if (!pending?.endpoint) return;
  try { await removeOnServer(pending); await vault.remove(PENDING); } catch { /* retried later */ }
}

/** Subscribes (or keeps the subscription made with the current key) and saves it for the signed-in account. */
async function subscribeAndSave(account: string, reg: ServiceWorkerRegistration): Promise<Saved> {
  const key = applicationServerKey(await serverKey());
  let subscription = await bounded(reg.pushManager.getSubscription(), 8000, WEB_PUSH_ERRORS.worker);
  if (subscription && !sameServerKey(subscription.options?.applicationServerKey, key)) {
    await subscription.unsubscribe().catch(() => false);
    subscription = null;
  }
  if (!subscription) subscription = await bounded(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 20000, WEB_PUSH_ERRORS.worker);
  const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw Error(WEB_PUSH_ERRORS.worker);
  const { data, error } = await bounded(Promise.resolve(client.rpc("save_sales_web_push_subscription", {
    p_endpoint: json.endpoint, p_p256dh: json.keys.p256dh, p_auth: json.keys.auth,
  })), 12000, WEB_PUSH_ERRORS.network);
  if (error || !data || typeof data.binding_id !== "string" || !data.binding_id ||
    (data.app_scope !== "supervisor" && data.app_scope !== "marketer")) throw Error(error?.message || WEB_PUSH_ERRORS.network);
  if (data.account_id !== account || (await owner()) !== account) throw Error(WEB_PUSH_ERRORS.account);
  const saved: Saved = { endpoint: json.endpoint, owner: account, binding: data.binding_id, scope: data.app_scope };
  await vault.set(RECORD, saved);
  await tellWorker(saved.binding, saved.scope);
  return saved;
}

let renewing: Promise<void> | null = null;
/** With the permission granted and her saved choice: the browser's subscription is there and is the one saved. */
function renew(account: string, saved: Saved, reg: ServiceWorkerRegistration, current: PushSubscription | null) {
  if (renewing) return renewing;
  renewing = (async () => {
    const next = await subscribeAndSave(account, reg);
    // Dropped (made again here) or renewed by the worker (pushsubscriptionchange in sw.js): the saved row is the old one.
    if (saved.endpoint !== next.endpoint) await removeOnServer(saved).catch(() => {});
  })().catch(() => { /* tried again on the next launch or return */ }).finally(() => { renewing = null; });
  return renewing;
}

export const webPush = {
  support,
  place,
  async status() {
    // A build without web push is the build's lack, not the browser's: plain, like a phone build without Firebase (no
    // `web`, so the bell is not muted and the centre names no browser problem).
    if (workerless()) return { configured: false, bound: false, permission: "unavailable" };
    const can = support();
    if (can.kind !== "ready") return { configured: false, bound: false, permission: can.kind === "install" ? "undetermined" : "unavailable", web: can.kind };
    const permission = permissionNow();
    const [saved, account] = await Promise.all([vault.get<Saved>(RECORD).catch(() => null), owner()]);
    let bound = false;
    if (permission === "granted" && saved && account && saved.owner === account) {
      const reg = await registration(false).catch(() => null);
      const current = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      bound = current?.endpoint === saved.endpoint;
      // Dropped or renewed by the browser: subscribe again quietly (the permission is already hers).
      if (!bound && reg) {
        await renew(account, saved, reg, current);
        const [next, now] = await Promise.all([vault.get<Saved>(RECORD).catch(() => null), reg.pushManager.getSubscription().catch(() => null)]);
        bound = !!next && next.owner === account && !!now && now.endpoint === next.endpoint;
      }
    }
    return { configured: true, bound, permission, web: can.kind };
  },
  /** From her tap: nothing is awaited before the browser's question. */
  enable(answered?: () => void): Promise<void> {
    const can = support();
    if (can.kind !== "ready") return Promise.reject(Error(can.kind === "install" ? WEB_PUSH_ERRORS.install : WEB_PUSH_ERRORS.unsupported));
    const asked = Notification.permission === "granted" ? Promise.resolve("granted" as NotificationPermission) : Promise.resolve(Notification.requestPermission());
    return (async () => {
      const answer = await bounded(asked, PERMISSION_WAIT, WEB_PUSH_ERRORS.dismissed);
      if (answer !== "granted") throw Error(answer === "denied" ? WEB_PUSH_ERRORS.denied : WEB_PUSH_ERRORS.dismissed);
      answered?.();
      const account = await owner();
      if (!account) throw Error(WEB_PUSH_ERRORS.signIn);
      await flushPending();
      const reg = await registration(true);
      if (!reg) throw Error(WEB_PUSH_ERRORS.worker);
      const previous = await vault.get<Saved>(RECORD).catch(() => null);
      const saved = await subscribeAndSave(account, reg);
      if (previous && previous.endpoint !== saved.endpoint) await removeOnServer(previous).catch(() => {});
    })();
  },
  async disable() {
    const saved = await vault.get<Saved>(RECORD).catch(() => null);
    if (support().kind === "ready") {
      const reg = await registration(false).catch(() => null);
      const current = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      // The browser first: nothing more arrives on this browser, even when the server cannot be reached now.
      await current?.unsubscribe().catch(() => false);
      const shown = reg ? await reg.getNotifications().catch(() => [] as Notification[]) : [];
      shown.forEach((n) => n.close());
    }
    await vault.remove(RECORD).catch(() => {});
    await tellWorker(null);
    if (!saved) return;
    // The browser may already have renewed locally. Remove the endpoint the server knows.
    const removal = { endpoint: saved.endpoint, binding: saved.binding };
    try {
      await removeOnServer(removal);
    } catch {
      await vault.set(PENDING, removal).catch(() => {});
    }
  },
  /** The account changed or her session ended without «تسجيل الخروج»: the worker forgets the binding first (a message
   *  still queued for her is shown without its text), then the browser unsubscribes and her messages leave the screen. */
  async forget() {
    await tellWorker(null);
    await webPush.disable().catch(() => {});
  },
  /** A message's destination, only for this browser's binding of the signed-in account. */
  async accepted(data: unknown): Promise<NotificationDestination | null> {
    const v = (data ?? {}) as Record<string, unknown>;
    const [saved, account] = await Promise.all([vault.get<Saved>(RECORD).catch(() => null), owner()]);
    if (!saved || !matches(saved, account, v.binding_id, v.app_scope)) return null;
    return notificationDestination(webLinkDestination(v.url), saved.scope === "supervisor" ? saved.binding : undefined);
  },
  /** Whether a link's binding (a notification opened the app cold) is this browser's for the signed-in account. */
  async ownsBinding(binding: string, scope: string = "marketer"): Promise<boolean> {
    const [saved, account] = await Promise.all([vault.get<Saved>(RECORD).catch(() => null), owner()]);
    return matches(saved, account, binding, scope);
  },
  listen(onOpen: (target: NotificationDestination) => void, onReceived: (target?: NotificationDestination) => void) {
    const container = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
    if (!container) return () => {};
    let active = true;
    const message = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; data?: unknown } | null;
      if (data?.type === WORKER_TAP) void webPush.accepted(data.data).then((target) => { if (active && target) onOpen(target); }).catch(() => {});
      else if (data?.type === WORKER_RECEIVED) void webPush.accepted(data.data).then((target) => { if (active && target) onReceived(target); }).catch(() => {});
    };
    container.addEventListener("message", message as EventListener);
    return () => { active = false; container.removeEventListener("message", message as EventListener); };
  },
};
