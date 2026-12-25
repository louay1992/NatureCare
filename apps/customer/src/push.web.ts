// Web push in the customer's browser (phase 4.3b): the browser's Push API, the store's worker (public/sw.js at /sw.js,
// scope "/") and her account's subscription (customer_save_push_subscription, 20261224050000). The phone has push.ts.
//
// - enable() asks the browser as its very first statement, inside her tap (WebKit grants the permission only there), and
//   only after her in-app yes. Then the worker, the server's VAPID key (from customer_push_status, only while the owner
//   has notifications on: 20261224050500), the subscription with userVisibleOnly, and the server saves it under her
//   account with the consent's version (PUSH_OFF if they were turned off meanwhile). The account it was saved for is
//   kept on the device beside the endpoint.
// - status() reads the real state: the browser's permission and subscription, and whether the server holds it for her. A
//   subscription another customer saved on this browser is dropped from the browser (nothing of theirs arrives here, and
//   the customer now signed in is asked for a yes of his own).
// - disable() (her switch): the server forgets this browser first, then the browser unsubscribes; if the server cannot be
//   reached nothing changes and she is told. forget() (signing out) does the same but always unsubscribes the browser.
import { readPushStatus, removePushSubscription, setPushCategories, savePushSubscription, sessionUser, AccountError } from "./account";
import {
  applicationServerKey, CONSENT_VERSION, readAvailability, LATER_KEY, OPEN_MESSAGE, permissionOf, platformOf, PushError, PUSH_WORDS, pushSupport, readRecord, RECORD_KEY,
  sameServerKey, storePath, subscriptionFate, WORKER_URL, type PushApi, type PushAvailability, type PushRecord, type PushState, type PushSupport,
} from "./pushSupport";

/** How long the browser's question may stay open before it counts as not answered (Firefox's dismissed doorhanger,
 *  Chrome's quiet chip). */
const PERMISSION_WAIT = 60_000;

function bounded<T>(work: Promise<T>, ms: number, error: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(error()), ms); })]).finally(() => clearTimeout(timer));
}
const workerError = () => new PushError("worker", PUSH_WORDS.worker);
const networkError = () => new PushError("network", PUSH_WORDS.network);

const browser = () => typeof window !== "undefined" && typeof navigator !== "undefined";

/** Opened from the home screen (or as an installed window). */
function standalone(): boolean {
  if (!browser()) return false;
  const media = (query: string) => { try { return window.matchMedia?.(query).matches ?? false; } catch { return false; } };
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || media("(display-mode: standalone)")
    || media("(display-mode: fullscreen)") || media("(display-mode: minimal-ui)");
}

function support(): PushSupport {
  if (!browser()) return "unsupported";
  return pushSupport({
    userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0, standalone: standalone(),
    serviceWorker: "serviceWorker" in navigator, pushManager: "PushManager" in window, notification: "Notification" in window,
    secure: window.isSecureContext !== false,
  });
}

const permission = () => permissionOf(typeof Notification === "undefined" ? undefined : Notification.permission);

const local = {
  get(key: string) { try { return window.localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { window.localStorage.setItem(key, value); } catch { /* storage refused: this visit only */ } },
  remove(key: string) { try { window.localStorage.removeItem(key); } catch { /* storage refused */ } },
};
const record = () => readRecord(local.get(RECORD_KEY));
const keep = (value: PushRecord) => local.set(RECORD_KEY, JSON.stringify(value));

async function registration(create: boolean): Promise<ServiceWorkerRegistration | null> {
  const container = navigator.serviceWorker;
  let found = (await bounded(container.getRegistration("/"), 8000, workerError)) ?? null;
  if (!found && !create) return null;
  if (!found) found = await bounded(container.register(WORKER_URL, { scope: "/", updateViaCache: "none" }), 15000, workerError);
  if (found.active) return found;
  return bounded(container.ready, 15000, workerError);
}

async function current(): Promise<{ reg: ServiceWorkerRegistration | null; sub: PushSubscription | null }> {
  const reg = await registration(false).catch(() => null);
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  return { reg, sub };
}

/** Whether notifications are on now, the key to subscribe with, and whether `endpoint` is saved for her, in one call
 *  (customer_push_status, 20261224050500). Any failure reads as not available. */
async function serverState(endpoint: string | null): Promise<PushAvailability> {
  try { return readAvailability(await bounded(readPushStatus(endpoint), 12000, networkError)); } catch { return { available: false, key: null, subscribed: false }; }
}
const offError = () => new PushError("off", PUSH_WORDS.off);

/** A server call's failure in her words: the connection, or the server's own sentence (AccountError carries it). */
function spoken(error: unknown): PushError {
  if (error instanceof PushError) return error;
  if (error instanceof AccountError && /PUSH_OFF/.test(error.code)) return offError();
  if (error instanceof AccountError) return error.code === "offline" ? networkError() : new PushError("server", error.message || PUSH_WORDS.server);
  return new PushError("server", PUSH_WORDS.server);
}

async function unsubscribe(sub: PushSubscription | null) {
  await sub?.unsubscribe().catch(() => false);
  local.remove(RECORD_KEY);
}

export const push: PushApi = {
  support,
  async status(): Promise<PushState> {
    const base = { support: support(), permission: permission(), platform: platformOf(navigator.userAgent, navigator.maxTouchPoints ?? 0), standalone: standalone() };
    if (base.support === "unsupported") return { ...base, available: false, subscribed: false };
    const { sub } = base.support === "ready" ? await current() : { sub: null };
    if (!sub) {
      local.remove(RECORD_KEY);
      return { ...base, available: (await serverState(null)).available, subscribed: false };
    }
    const user = await sessionUser().catch(() => null);
    const kept = record();
    const fate = subscriptionFate(kept, sub.endpoint, user);
    if (fate === "drop") {
      // Nobody signed in keeps nothing; another customer's subscription leaves this browser (its row on the server goes
      // when the push service answers that it is gone).
      if (user || kept) await unsubscribe(sub);
      return { ...base, available: user ? (await serverState(null)).available : false, subscribed: false };
    }
    const server = await serverState(sub.endpoint);
    // The browser took the permission back: its subscription delivers nothing any more.
    if (base.permission !== "granted") return { ...base, available: server.available, subscribed: false };
    if (fate === "renew") {
      // The browser renewed her subscription (sw.js pushsubscriptionchange): the new one is saved under the same yes, and
      // the old one goes from the server. While notifications are off it stays as it is (paused).
      if (!server.available) return { ...base, available: false, subscribed: true };
      let chat = false;
      try {
        const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw workerError();
        const before = kept ? await serverState(kept.endpoint) : null;
        await bounded(savePushSubscription(json.endpoint, json.keys.p256dh, json.keys.auth, CONSENT_VERSION), 12000, networkError);
        // Her own yes to chat messages goes with it.
        if (before?.subscribed && !before.chatMuted) chat = await setPushCategories(json.endpoint, { chat: true }).then((a) => a.ok, () => false);
        if (kept) void removePushSubscription(kept.endpoint).catch(() => undefined);
        keep({ endpoint: json.endpoint, user: user! });
      } catch { /* tried again at the next reading */ }
      return { ...base, available: true, subscribed: true, ...(chat ? {} : { chatMuted: true as const }) };
    }
    if (server.subscribed) { keep({ endpoint: sub.endpoint, user: user! }); return { ...base, available: server.available, subscribed: true, chatMuted: server.chatMuted }; }
    // Not saved for her (someone else's, or one the server no longer holds), or the server could not be asked: unknown
    // whose, it leaves the browser; hers stays until the server says.
    if (fate === "ask" && server.available) await unsubscribe(sub);
    return { ...base, available: server.available, subscribed: false };
  },
  enable() {
    const can = support();
    if (can !== "ready") return Promise.reject(new PushError(can === "needs-install" ? "install" : "unsupported", can === "needs-install" ? PUSH_WORDS.install : PUSH_WORDS.unsupported));
    // The browser's question first, before anything is awaited.
    const asked: Promise<NotificationPermission> = Notification.permission === "granted" ? Promise.resolve("granted") : Promise.resolve(Notification.requestPermission());
    return (async () => {
      const answer = await bounded(asked, PERMISSION_WAIT, () => new PushError("worker", "")).catch(() => "default" as NotificationPermission);
      if (answer === "denied") return "denied" as const;
      if (answer !== "granted") return "dismissed" as const;
      const user = await sessionUser().catch(() => null);
      if (!user) throw new PushError("signIn", PUSH_WORDS.signIn);
      try {
        const reg = await registration(true);
        if (!reg) throw workerError();
        const server = await serverState(null);
        if (!server.available || !server.key) throw offError();
        const key = applicationServerKey(server.key);
        let sub = await bounded(reg.pushManager.getSubscription(), 8000, workerError);
        if (sub && !sameServerKey(sub.options?.applicationServerKey, key)) { await sub.unsubscribe().catch(() => false); sub = null; }
        sub ??= await bounded(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 20000, workerError);
        const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw workerError();
        await bounded(savePushSubscription(json.endpoint, json.keys.p256dh, json.keys.auth, CONSENT_VERSION), 12000, networkError);
        keep({ endpoint: json.endpoint, user });
        local.remove(LATER_KEY);
        return "on" as const;
      } catch (error) {
        const said = spoken(error);
        // Turned off meanwhile: nothing was saved, so nothing is kept in the browser either.
        if (said.kind === "off") await unsubscribe(await current().then((c) => c.sub, () => null));
        throw said;
      }
    })();
  },
  async disable() {
    const { reg, sub } = await current();
    // The server first (the browser's endpoint, and the one saved before a renewal): if it cannot hear it, nothing
    // changes here and she is told (her notifications keep coming).
    const endpoints = [...new Set([sub?.endpoint, record()?.endpoint].filter((e): e is string => !!e))];
    for (const endpoint of endpoints) {
      try { await bounded(removePushSubscription(endpoint), 12000, networkError); } catch (error) { throw spoken(error); }
    }
    await unsubscribe(sub);
    // What is still on her screen from the store goes with it.
    const shown = reg ? await reg.getNotifications().catch(() => [] as Notification[]) : [];
    shown.forEach((n) => n.close());
  },
  async chat(on) {
    const { sub } = await current();
    const answer = await bounded(setPushCategories(sub?.endpoint ?? "", { chat: on }), 12000, networkError).catch((error) => { throw spoken(error); });
    if (!answer.ok) throw new PushError("server", PUSH_WORDS.server);
  },
  async forget() {
    try {
      if (!browser() || !("serviceWorker" in navigator)) return;
      const { sub } = await current();
      const endpoint = sub?.endpoint ?? record()?.endpoint;
      if (endpoint) await bounded(removePushSubscription(endpoint), 8000, networkError).catch(() => undefined);
      await unsubscribe(sub);
    } catch { /* signing out goes on whatever happens here */ }
  },
  later: () => browser() && local.get(LATER_KEY) !== null,
  putOff: () => { if (browser()) local.set(LATER_KEY, JSON.stringify({ at: Date.now() })); },
  listen() {
    const container = browser() && "serviceWorker" in navigator ? navigator.serviceWorker : null;
    if (!container) return () => undefined;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      const path = data?.type === OPEN_MESSAGE ? storePath(data.url) : null;
      if (path) window.location.assign(path);
    };
    container.addEventListener("message", onMessage);
    return () => container.removeEventListener("message", onMessage);
  },
};
