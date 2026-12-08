// Web push on the marketer web (owner, 7 December 2026: her order notifications reach the web app like the phone app).
// What this browser can do, in words the explanation sheet shows, and the small conversions the subscription needs.
//
// - iPhone and iPad (iOS/iPadOS 16.4+) deliver web push only to a web app opened from the home screen, and ask for
//   permission only from her tap: in a Safari (or Chrome, Edge…) tab the app guides her to add it first.
// - Android Chrome, Samsung Internet, Edge and desktop browsers deliver it in a tab and in the installed app.
// - In-app browsers (Instagram, Facebook, WhatsApp…) cannot: she opens the app in her browser first.
//
// Pure: tests/web-push.test.ts.
import type { InstallPlatform } from "./install";

export type WebPushSupport =
  | { kind: "ready" }
  /** iPhone or iPad in a browser tab: add the app to the home screen, then allow notifications from it. */
  | { kind: "install"; device: "iphone" | "ipad" }
  /** A home-screen app on an iOS older than 16.4. */
  | { kind: "update"; device: "iphone" | "ipad" }
  | { kind: "inapp"; app: string | null; os: "ios" | "android" }
  | { kind: "unsupported" };
export type WebPushKind = WebPushSupport["kind"];

export type SupportProbe = {
  platform: InstallPlatform;
  standalone: boolean;
  serviceWorker: boolean;
  pushManager: boolean;
  notification: boolean;
  secure: boolean;
  /** No service worker for the whole origin here (a deploy preview under /marketer/, the raw web export). */
  workerless: boolean;
};

export function webPushSupport(probe: SupportProbe): WebPushSupport {
  const { platform } = probe;
  if (platform.kind === "inapp") return { kind: "inapp", app: platform.app, os: platform.os };
  const device = platform.kind === "ios" || platform.kind === "open-safari" ? platform.device : null;
  if (device && !probe.standalone) return { kind: "install", device };
  if (probe.secure && !probe.workerless && probe.serviceWorker && probe.pushManager && probe.notification) return { kind: "ready" };
  return device ? { kind: "update", device } : { kind: "unsupported" };
}

/** Notification.permission in the words the app already uses for the phone. */
export function permissionState(value: unknown): "granted" | "denied" | "undetermined" | "unavailable" {
  return value === "granted" ? "granted" : value === "denied" ? "denied" : value === "default" ? "undetermined" : "unavailable";
}

/** Where the notifications arrive and who asks for the permission, in her words: a tab is the browser; the home-screen
 *  app (iOS asks itself) and the installed app on Android have no browser in view, so they are the device. */
export type PushPlace = { here: string; asker: string };
export function pushPlace(platform: InstallPlatform, standalone: boolean): PushPlace {
  if (!standalone) return { here: "هذا المتصفح", asker: "المتصفح" };
  const device = platform.kind === "ios" || platform.kind === "open-safari" ? (platform.device === "ipad" ? "iPad" : "iPhone") : null;
  return device ? { here: "هذا " + device, asker: device } : { here: "هذا الجهاز", asker: "الجهاز" };
}

/** Where she turns notifications back on after refusing them, for this browser. */
export function deniedSteps(platform: InstallPlatform, standalone: boolean): string[] {
  if (platform.kind === "ios" || platform.kind === "open-safari")
    return [`افتحي «الإعدادات» في ${platform.device === "ipad" ? "iPad" : "iPhone"}`, "اختاري «الإشعارات» ثم «NatureCare»",
      "فعّلي «السماح بالإشعارات» ثم ارجعي إلى التطبيق"];
  if (platform.kind === "prompt" && platform.os === "android")
    return standalone
      ? ["اضغطي مطولًا على أيقونة NatureCare في الشاشة الرئيسية", "اختاري «معلومات التطبيق» ثم «الإشعارات»", "فعّلي «إظهار الإشعارات» ثم ارجعي إلى التطبيق"]
      : ["اضغطي رمز الإعدادات بجانب العنوان أعلى المتصفح", "اختاري «الأذونات» ثم «الإشعارات»", "اختاري «سماح» ثم ارجعي إلى التطبيق"];
  if (platform.kind === "mac-safari")
    return ["من شريط القوائم اختاري «Safari» ثم «الإعدادات»", "افتحي «مواقع الويب» ثم «الإشعارات»", "اختاري «سماح» بجانب NatureCare"];
  return ["اضغطي رمز القفل أو الإعدادات بجانب العنوان", "اختاري «الإشعارات» ثم «سماح»", "ثم ارجعي إلى التطبيق"];
}

/** The app's own destination for a notification's web link (`/?order=…&notification=1`), in the form the shared parser
 *  (storefront/notificationDestination.ts) reads; null for anything else. */
export function webLinkDestination(url: unknown): string | null {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) return null;
  try {
    const parsed = new URL(url, "https://app.invalid");
    if (parsed.origin !== "https://app.invalid") return null;
    return "/marketer" + parsed.search;
  } catch { return null; }
}

/** The VAPID public key (base64url) as the bytes pushManager.subscribe takes. */
export function applicationServerKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Whether an existing subscription was made with this server key (a new key needs a new subscription). */
export function sameServerKey(existing: ArrayBuffer | null | undefined, key: Uint8Array): boolean {
  if (!existing) return true;
  const bytes = new Uint8Array(existing);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
}
