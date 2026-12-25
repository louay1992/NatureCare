// Web push on the customer store (phase 4.3b, docs/customer-app-plan.ar.md §4.4): what this browser can do, when the
// store may ask her, the words that turn a refusal back on, and the VAPID key's conversion. Pure, so tests/push.test.ts
// drives it without a browser; src/push.web.ts reads the browser and src/push.ts is the phone's stub.
//
// - iPhone and iPad (iOS/iPadOS 16.4 and later) deliver web push only to the store opened from the home screen: in a
//   browser tab it asks her to add it first ('needs-install'). An older iOS cannot at all.
// - Android Chrome, Samsung Internet, Edge, Firefox and the computers' browsers deliver it in a tab and installed.
// - In-app browsers (Instagram, Facebook, WhatsApp…) have no push and cannot add to the home screen: nothing is offered.
//
// The server sends a lock-screen line that says nothing of the order ({title:'NatureCare', body:'تحديث على طلبك'}), and
// only order updates exist (consent version CONSENT_VERSION).

export type PushSupport = "ready" | "needs-install" | "unsupported";
export type PushPermission = "granted" | "denied" | "default" | "unavailable";
/** Where she turns a refusal back on: the iPhone's settings, Android's site or app settings, Safari on a Mac, a computer. */
export type PushPlatform = "ios" | "android" | "mac-safari" | "desktop";

/** What she agreed to: order updates only, on a generic lock-screen line. A new text gets a new version. */
export const CONSENT_VERSION = "orders-v1";
/** «ليس الآن», kept on the device (any value means she said it). */
export const LATER_KEY = "naturecare.customer.push.later";
/** This browser's subscription and the account it was saved for (src/push.web.ts). */
export const RECORD_KEY = "naturecare.customer.push";
/** The worker, served at the site's root so its scope is the whole store (public/sw.js). */
export const WORKER_URL = "/sw.js";

export type SupportProbe = {
  userAgent: string;
  maxTouchPoints: number;
  /** Opened from the home screen (navigator.standalone, or display-mode standalone). */
  standalone: boolean;
  serviceWorker: boolean;
  pushManager: boolean;
  notification: boolean;
  secure: boolean;
};

export const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|\[FB|MessengerForiOS|WhatsApp|musical_ly|BytedanceWebview|TikTok|Snapchat|Telegram|\bLine\/|; wv\)/;

/** `version`: major + minor / 100, so 16.4 reads 16.04 and 16.10 reads 16.10 (in order). */
export type IosDevice = { device: "iphone" | "ipad"; version: number; browser: "safari" | "other" | "webview" };

/** An iPhone or iPad (iPadOS also says «Macintosh», with touch), its system version (0 when it does not say) and its
 *  browser; null for anything else. */
export function iosDevice(ua: string, maxTouchPoints = 0): IosDevice | null {
  const iphone = /iPhone|iPod/.test(ua);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  if (!iphone && !ipad) return null;
  const at = (m: RegExpMatchArray | null) => (m ? Number(m[1]) + Number(m[2] ?? 0) / 100 : 0);
  // «OS 17_2» on an iPhone; iPadOS in its desktop mode says only Safari's «Version/17.2».
  // Safari 26 leaves «OS 18_7» as it was and says 26 only in its own version: the higher of the two.
  const version = Math.max(at(ua.match(/OS (\d+)_(\d+)/)), at(ua.match(/Version\/(\d+)\.?(\d+)?/)));
  // A browser carries «Safari/»; a web view inside another app does not (nor does the home-screen app, read apart).
  const browser = !/Safari\//.test(ua) ? "webview" : /Version\//.test(ua) && !/CriOS|EdgiOS|FxiOS|OPiOS/.test(ua) ? "safari" : "other";
  return { device: iphone ? "iphone" : "ipad", version, browser };
}

/** iOS added web push for home-screen apps in 16.4 (16.04 in IosDevice's numbering). */
export const IOS_PUSH = 16.04;

export function pushSupport(probe: SupportProbe): PushSupport {
  const apis = probe.secure && probe.serviceWorker && probe.pushManager && probe.notification;
  const ios = iosDevice(probe.userAgent, probe.maxTouchPoints);
  if (ios) {
    if (ios.version > 0 && ios.version < IOS_PUSH) return "unsupported";
    // The home-screen app has no Safari mark in its user agent: only what it can do counts.
    if (probe.standalone) return apis ? "ready" : "unsupported";
    if (ios.browser === "webview" || IN_APP.test(probe.userAgent)) return "unsupported";
    return "needs-install";
  }
  if (IN_APP.test(probe.userAgent)) return "unsupported";
  return apis ? "ready" : "unsupported";
}

/** Notification.permission in four words; anything else (no Notification at all) is unavailable. */
export function permissionOf(value: unknown): PushPermission {
  return value === "granted" || value === "denied" || value === "default" ? value : "unavailable";
}

export function platformOf(ua: string, maxTouchPoints = 0): PushPlatform {
  if (iosDevice(ua, maxTouchPoints)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Macintosh/.test(ua) && /Version\/\d+/.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|Firefox\//.test(ua)) return "mac-safari";
  return "desktop";
}

export type ConsentInput = { support: PushSupport; available: boolean; subscribed: boolean; dismissed: boolean; permission: PushPermission };

/** The card after her order: only while the owner has notifications on (nothing is promised that nothing would send),
 *  only where it can work (or can once installed), not already on for her here, not put off with «ليس الآن», and not
 *  already refused by this browser (asking again would only show the refusal; «طلباتي» says how to undo it). Never at a
 *  first visit: the card lives on the order-placed screen alone. */
export function showConsent({ support, available, subscribed, dismissed, permission }: ConsentInput): boolean {
  if (!available || support === "unsupported" || subscribed || dismissed) return false;
  return !(support === "ready" && permission === "denied");
}

/** Where she allows notifications again after refusing them, on this browser (the store speaks to its customer as a man). */
export function deniedSteps(platform: PushPlatform, standalone: boolean): string[] {
  if (platform === "ios") return ["افتح «الإعدادات» في جهازك", "اختر «الإشعارات» ثم «NatureCare»", "فعّل «السماح بالإشعارات» ثم ارجع إلى المتجر"];
  if (platform === "android") {
    return standalone
      ? ["اضغط مطوّلاً على أيقونة NatureCare في الشاشة الرئيسية", "اختر «معلومات التطبيق» ثم «الإشعارات»", "فعّل «إظهار الإشعارات» ثم ارجع إلى المتجر"]
      : ["اضغط رمز الإعدادات بجانب العنوان أعلى المتصفح", "اختر «الأذونات» ثم «الإشعارات»", "اختر «سماح» ثم ارجع إلى هنا"];
  }
  if (platform === "mac-safari") return ["من شريط القوائم اختر «Safari» ثم «الإعدادات»", "افتح «مواقع الويب» ثم «الإشعارات»", "اختر «سماح» بجانب هذا الموقع"];
  return ["اضغط رمز القفل أو الإعدادات بجانب العنوان", "اختر «الإشعارات» ثم «سماح»", "ثم ارجع إلى هنا"];
}

export type InstallStepKey = "more" | "share" | "add" | "open";
/** Adding the store to an iPhone's or iPad's home screen: Share (behind ••• in iOS 26 Safari's compact bar on iPhone),
 *  «إضافة إلى الشاشة الرئيسية», then opening it from its icon. */
export function installSteps(ua: string, maxTouchPoints = 0): { key: InstallStepKey; text: string }[] {
  const ios = iosDevice(ua, maxTouchPoints);
  const moreFirst = !!ios && ios.device === "iphone" && ios.browser === "safari" && ios.version >= 26;
  const where = !ios || ios.device === "ipad" || ios.browser === "other" ? "أعلى الشاشة" : "أسفل الشاشة";
  return [
    ...(moreFirst ? [{ key: "more" as const, text: "اضغط ••• أسفل الشاشة" }] : []),
    { key: "share", text: moreFirst ? "اختر «مشاركة»" : `اضغط زر «مشاركة» ${where}` },
    { key: "add", text: "اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة»" },
    { key: "open", text: "افتح المتجر من أيقونته، ثم فعّل الإشعارات من «طلباتي»" },
  ];
}

/** The VAPID public key (base64url) as the bytes pushManager.subscribe takes. */
export function applicationServerKey(key: string): Uint8Array<ArrayBuffer> {
  const clean = key.trim();
  const base64 = (clean + "=".repeat((4 - (clean.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** A P-256 public key as VAPID sends it: 65 bytes, uncompressed (0x04 first). */
export function validServerKey(bytes: Uint8Array): boolean {
  return bytes.length === 65 && bytes[0] === 4;
}

/** Whether an existing subscription was made with this key (a new key needs a new subscription). */
export function sameServerKey(existing: ArrayBuffer | null | undefined, key: Uint8Array): boolean {
  if (!existing) return true;
  const bytes = new Uint8Array(existing);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
}

/** Posted by the worker when a tap finds a window it cannot navigate itself (public/sw.js). */
export const OPEN_MESSAGE = "naturecare:open";
/** A path of this store only (the server's /orders/<id>), as the worker reads it; null for anything else. */
export function storePath(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && value.length <= 300 ? value : null;
}

export type PushRecord = { endpoint: string; user: string };
/** The kept record of this browser's subscription, or null when there is none or it is unreadable. */
export function readRecord(raw: string | null): PushRecord | null {
  try {
    const value = raw ? JSON.parse(raw) : null;
    return value && typeof value.endpoint === "string" && value.endpoint.startsWith("https://") && typeof value.user === "string" && value.user
      ? { endpoint: value.endpoint, user: value.user } : null;
  } catch { return null; }
}

/** What to do with a subscription this browser holds, for whoever is signed in now:
 *  - keep: hers, as saved;
 *  - renew: hers, but the browser renewed it since (a new endpoint under the same consent): save the new one;
 *  - ask: no record of whose it is: the server says;
 *  - drop: another customer's on this browser, or nobody is signed in: it leaves the browser, so nothing of theirs arrives
 *    here, and the customer now signed in is asked for a yes of his own. */
export function subscriptionFate(record: PushRecord | null, endpoint: string, user: string | null): "keep" | "renew" | "ask" | "drop" {
  if (!user) return "drop";
  if (!record) return "ask";
  if (record.user !== user) return "drop";
  return record.endpoint === endpoint ? "keep" : "renew";
}

/** The server's answer to customer_push_status (20261224050500), read so that anything else (an error, the answer of a
 *  server still without the gate, no usable key) is «not available»: then the store offers nothing. */
export type PushAvailability = { available: boolean; key: string | null; subscribed: boolean; chatMuted?: true };
export function readAvailability(answer: unknown): PushAvailability {
  const value = answer && typeof answer === "object" ? answer as Record<string, unknown> : {};
  const subscribed = value.subscribed === true;
  if (value.available !== true || typeof value.key !== "string") return { available: false, key: null, subscribed };
  try {
    if (!validServerKey(applicationServerKey(value.key))) return { available: false, key: null, subscribed };
  } catch { return { available: false, key: null, subscribed }; }
  // Chat messages wait for her own yes on this browser (customer_push_categories): what she agreed to names her orders only.
  const muted = subscribed && (value.categories as { chat?: unknown } | null | undefined)?.chat !== true;
  return { available: true, key: value.key, subscribed, ...(muted ? { chatMuted: true as const } : {}) };
}

/** `available`: the owner has notifications on now (readAvailability). */
export type PushState = { support: PushSupport; available: boolean; permission: PushPermission; subscribed: boolean; chatMuted?: true; platform: PushPlatform; standalone: boolean };

/** What the screens show: nothing where it cannot work or while notifications are off, unless this browser is still saved
 *  for her (paused: said plainly, with the way to remove it); else install, on, refused or off. */
export type PushPhaseOf = "hidden" | "paused" | "install" | "on" | "denied" | "off";
export function pushPhase(state: Pick<PushState, "support" | "available" | "subscribed" | "permission">): PushPhaseOf {
  if (state.support === "unsupported") return "hidden";
  if (!state.available) return state.subscribed ? "paused" : "hidden";
  if (state.support === "needs-install") return "install";
  if (state.subscribed) return "on";
  return state.permission === "denied" ? "denied" : "off";
}

/** What the store can do with notifications on this device: the browser's (src/push.web.ts) or the phone's stub (src/push.ts). */
export type PushApi = {
  /** Read now, without the network. */
  support(): PushSupport;
  /** The browser's permission, whether this browser is subscribed for her (the server says), and how to guide her. */
  status(): Promise<PushState>;
  /** From her tap: the browser's question is its very first statement (WebKit grants only inside the tap). */
  enable(): Promise<"on" | "denied" | "dismissed">;
  /** Her switch: the server forgets this browser first, then the browser unsubscribes. Throws when the server cannot. */
  disable(): Promise<void>;
  /** Chat messages for this browser, on or off; her order updates stay as they are. Throws when the server cannot. */
  chat(on: boolean): Promise<void>;
  /** Signing out: as disable, but the browser unsubscribes even when the server cannot be reached. Never throws. */
  forget(): Promise<void>;
  later(): boolean;
  putOff(): void;
  /** Hears the worker's «open this order» (public/sw.js), for a window it could not take there itself. */
  listen(): () => void;
};

export type PushErrorKind = "unsupported" | "install" | "network" | "worker" | "signIn" | "server" | "off";
export class PushError extends Error {
  kind: PushErrorKind;
  constructor(kind: PushErrorKind, message: string) { super(message); this.kind = kind; }
}

export const PUSH_WORDS = {
  unsupported: "هذا المتصفح لا يدعم الإشعارات.",
  install: "أضف المتجر إلى الشاشة الرئيسية أولاً.",
  network: "تعذّر الاتصال. تحقّق من الإنترنت وأعد المحاولة.",
  worker: "تعذّر تجهيز الإشعارات في هذا المتصفح. أعد المحاولة.",
  signIn: "ادخل إلى حسابك أولاً.",
  server: "تعذّر حفظ الإشعارات الآن. أعد المحاولة بعد قليل.",
  off: "الإشعارات متوقفة الآن من المتجر، فلم نفعّلها.",
} as const;
