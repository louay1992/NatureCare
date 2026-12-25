// How the store gets onto this phone's home screen, from what the browser says of itself (no window here, so node tests
// read it). One way per browser, each only where it is true:
//   ask      Chromium offers its own window (beforeinstallprompt was kept: public/index.html)
//   ios      Safari, or another browser of an iPhone or iPad: Share, then «إضافة إلى الشاشة الرئيسية»
//   menu     Android without that window (Firefox, or Chromium after a refusal): the browser's own menu
//   inside   opened inside another app (WhatsApp, Instagram…), which cannot add it: the real browser first
//   none     a computer's browser that offers nothing: nothing is shown
import { IN_APP, installSteps, iosDevice, type InstallStepKey } from "./pushSupport.ts";

export type InstallWay = "done" | "ask" | "ios" | "menu" | "inside" | "none";
export type InstallProbe = { userAgent: string; maxTouchPoints: number; standalone: boolean; offered: boolean; installed: boolean };

export function installWay({ userAgent: ua, maxTouchPoints, standalone, offered, installed }: InstallProbe): InstallWay {
  if (standalone) return "done";
  const ios = iosDevice(ua, maxTouchPoints);
  if (IN_APP.test(ua) || ios?.browser === "webview") return "inside";
  if (offered) return "ask";
  // This device says it was installed: nothing to offer. An iPhone never tells, so its guide stays in «حسابي».
  if (installed) return "done";
  if (ios) return "ios";
  return /Android/.test(ua) ? "menu" : "none";
}

export type StepKey = InstallStepKey | "menu" | "browser" | "copy";
export type Step = { key: StepKey; text: string };
export function stepsFor(way: InstallWay, ua: string, maxTouchPoints = 0): Step[] {
  const ios = iosDevice(ua, maxTouchPoints);
  if (way === "ios") {
    const steps: Step[] = installSteps(ua, maxTouchPoints).filter((s) => s.key !== "open");
    // iOS 26 asks whether it opens as an app; an earlier one simply does.
    return [...steps, { key: "open", text: ios && ios.version >= 26 ? "أبقِ «فتح كتطبيق ويب» مفعّلاً، ثم افتحه من أيقونته" : "افتحه من أيقونته على شاشتك" }];
  }
  if (way === "menu") return [{ key: "menu", text: "افتح قائمة المتصفح ⋮" }, { key: "add", text: "اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»" }, { key: "open", text: "افتحه من أيقونته على شاشتك" }];
  if (way === "inside") return [{ key: "copy", text: "انسخ رابط المعرض" }, { key: "browser", text: `افتحه في ${ios ? "Safari" : "Chrome"}` }, { key: "add", text: "ثبّته من هناك من «حسابي»" }];
  return [];
}

/** The small invite on the home. After something useful (a product in the cart or saved), never at the first look, not
 *  after «لاحقاً» for a month, and not a third time: from then on it lives in «حسابي» alone. */
export type Invite = { put: number; at: number };
export const LATER_MS = 30 * 86400000, MOST = 2;
export function readInvite(raw: string | null): Invite {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return { put: Number.isInteger(v?.put) && v.put > 0 ? v.put : 0, at: Number.isFinite(v?.at) ? v.at : 0 };
  } catch { return { put: 0, at: 0 }; }
}
export function invites(way: InstallWay, invite: Invite, useful: boolean, now: number): boolean {
  if (!useful || way === "done" || way === "none" || way === "inside") return false;
  return invite.put === 0 || (invite.put < MOST && now - invite.at >= LATER_MS);
}
