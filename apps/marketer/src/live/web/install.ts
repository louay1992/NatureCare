// The install invitation of the marketer web (owner, 7 December 2026: «as soon as she opens web.nature-care.net the
// browser asks to add it to the home screen, so it becomes an app»). Which way this browser installs, and when to invite.
//
// - Chromium (Android Chrome, Samsung Internet, Edge, desktop Chrome): the browser's own install dialog, opened from the
//   sheet's «تثبيت» (the offer is kept by /marketer/boot.js before the bundle runs).
// - iPhone and iPad (Safari, and since iOS 16.4 Chrome, Edge and Firefox too): no API. A guide: Share (behind ••• in
//   iOS 26 Safari's compact bar) › «إضافة إلى الشاشة الرئيسية» › «إضافة», pointing where Share is in that browser.
// - In-app browsers (Instagram, Facebook, Messenger, WhatsApp, TikTok, Snapchat, Telegram, any Android WebView): they
//   cannot install, so she is sent to Safari or Chrome with the link copied.
// - Android Firefox: its menu ⋮ › «تثبيت». A Mac: Safari's File › «إضافة إلى Dock». Desktop Firefox: nothing to offer.
//
// When: on the first visit, then again on a later visit three days after the last invitation, three invitations at most,
// and never once installed (or opened from the home screen). Pure, so tests/install-invite.test.ts drives it.

export type InstallPlatform =
  | { kind: "prompt"; os: "android" | "desktop" }
  | { kind: "ios"; device: "iphone" | "ipad"; browser: "safari" | "chrome" | "edge" | "firefox" | "other"; shareAt: "top" | "bottom"; moreFirst: boolean }
  | { kind: "open-safari"; device: "iphone" | "ipad" }
  | { kind: "inapp"; app: string | null; os: "ios" | "android" }
  | { kind: "menu"; browser: "firefox" }
  | { kind: "mac-safari" }
  | { kind: "none" };

/** In-app browsers by the mark each leaves in its user agent (Messenger before Facebook: it carries FBAN too). */
const IN_APP: [RegExp, string][] = [
  [/Instagram/, "Instagram"],
  [/MessengerForiOS|FBAN\/Messenger|Orca-Android|MessengerLite/, "Messenger"],
  [/FBAN|FBAV|FB_IAB|FBIOS|\[FB/, "Facebook"],
  [/WhatsApp/, "WhatsApp"],
  [/musical_ly|BytedanceWebview|TikTok|trill_/, "TikTok"],
  [/Snapchat/, "Snapchat"],
  [/Telegram/, "Telegram"],
  [/\bLine\//, "LINE"],
];

const versionOf = (match: RegExpMatchArray | null) => (match ? Number(match[1]) + Number(match[2] ?? 0) / 100 : 0);

export function installPlatform(ua: string, maxTouchPoints = 0): InstallPlatform {
  const iphone = /iPhone|iPod/.test(ua);
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const ios = iphone || ipad;
  for (const [mark, app] of IN_APP) if (mark.test(ua)) return { kind: "inapp", app, os: ios ? "ios" : "android" };
  if (android && /; wv\)/.test(ua)) return { kind: "inapp", app: null, os: "android" };
  if (ios) {
    const device = iphone ? "iphone" : "ipad";
    const browser = /CriOS/.test(ua) ? "chrome" : /EdgiOS/.test(ua) ? "edge" : /FxiOS/.test(ua) ? "firefox"
      : /Safari\//.test(ua) && /Version\//.test(ua) ? "safari" : /Safari\//.test(ua) ? "other" : null;
    // A web view inside another app (no Safari token at all) cannot add to the home screen.
    if (!browser) return { kind: "inapp", app: null, os: "ios" };
    const system = versionOf(ua.match(/OS (\d+)_(\d+)/)) || versionOf(ua.match(/Version\/(\d+)\.?(\d+)?/));
    if (browser !== "safari" && system > 0 && system < 16.4) return { kind: "open-safari", device };
    // Safari keeps Share in its bottom bar on iPhone (behind ••• in iOS 26's compact bar) and in the top bar on iPad;
    // Chrome and Edge put it in the address bar at the top; Firefox in its bottom menu.
    const shareAt = device === "ipad" || browser === "chrome" || browser === "edge" ? "top" : "bottom";
    return { kind: "ios", device, browser, shareAt, moreFirst: browser === "safari" && device === "iphone" && system >= 26 };
  }
  if (/Firefox\//.test(ua)) return android ? { kind: "menu", browser: "firefox" } : { kind: "none" };
  if (/Chrome\/|Chromium\/|CriOS|Edg\//.test(ua)) return { kind: "prompt", os: android ? "android" : "desktop" };
  if (/Macintosh/.test(ua) && /Version\/(\d+)/.test(ua) && Number(ua.match(/Version\/(\d+)/)![1]) >= 17) return { kind: "mac-safari" };
  return { kind: "none" };
}

export const INVITE_KEY = "naturecare-install-invite";
export const INVITE_GAP = 3 * 24 * 60 * 60 * 1000;
export const MAX_INVITES = 3;
export type InviteRecord = { shown: number; at: number; installed: boolean };

export function readInvite(raw: string | null): InviteRecord {
  let value: Partial<Record<keyof InviteRecord, unknown>> = {};
  try { value = raw ? JSON.parse(raw) ?? {} : {}; } catch { value = {}; }
  const shown = Number.isInteger(value.shown) && (value.shown as number) >= 0 ? value.shown as number : 0;
  const at = typeof value.at === "number" && value.at >= 0 ? value.at : 0;
  return { shown: at ? shown : 0, at: shown ? at : 0, installed: value.installed === true };
}

/** Whether this visit opens the invitation by itself. */
export function inviteDue(record: InviteRecord, now: number) {
  if (record.installed || record.shown >= MAX_INVITES) return false;
  return record.shown === 0 || now - record.at >= INVITE_GAP;
}

/** The record after the invitation opened by itself. */
export function invited(record: InviteRecord, now: number): InviteRecord {
  return { ...record, shown: record.shown + 1, at: now };
}

/** Chromium offered to install again, which it does only while the app is not installed: an old install note goes. */
export function offeredAgain(record: InviteRecord): InviteRecord {
  return record.installed ? { ...record, installed: false } : record;
}
