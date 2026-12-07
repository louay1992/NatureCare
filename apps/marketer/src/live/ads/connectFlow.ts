// The rules of the Facebook and Instagram connection, kept free of React Native so they can be tested on their own.
import type { MetaAsset, MetaAvailability, MetaPageStatus } from "./meta.ts";

export type ConnectPlatform = "facebook" | "instagram";
/** Where she started, so every ending returns her there. A wizard origin keeps the draft and the step she was on. */
export type ConnectOrigin =
  | { kind: "tab"; tab: "home" | "pages" }
  | { kind: "compose"; draftId: string | null; key: string; step: number };
/** What survives the trip to the Facebook app (and a restart of the app). Never the token. */
export type ConnectRecord = {
  owner: string; attemptId: string; platform: ConnectPlatform; origin: ConnectOrigin; startedAt: number;
  /** consent: Facebook is open; ready: the server holds the verified list; the rest are endings. */
  phase: "consent" | "ready" | "cancelled" | "failed" | "expired" | "unavailable";
  /** The Page she was linking Instagram to, so «تحقّقي من الربط» returns to it. */
  focusKey?: string;
};
export type ChannelGroup = { page: MetaAsset; instagram?: MetaAsset };

/** Why the Facebook app login cannot run here, if it cannot. «web»: the browser build (web.nature-care.net), where the
 *  owner's decision is a designed explanation and adding by link, never a browser OAuth. */
export type ConnectReadiness = "checking" | "ready" | "server" | "build" | "facebook_missing" | "unavailable" | "web";

export function connectReadiness(availability: MetaAvailability | undefined, built: boolean, installed: boolean, os: string): ConnectReadiness {
  // The browser review journey stands in for the Facebook app there (metaApp.ts), so a built login keeps the phone's path.
  if (os === "web" && !built) return "web";
  if (!availability) return "checking";
  if (!availability.available) return "unavailable";
  if (!availability.app) return "server";
  if (!built) return "build";
  return installed ? "ready" : "facebook_missing";
}

/** The web explanation names the Android app (where Meta's consent runs) only to someone who can install it. */
export function mentionsAndroidApp(userAgent: string | undefined): boolean {
  return !!userAgent && /\bAndroid\b/i.test(userAgent);
}

/** Adding by link is the only way in here (connectReadiness «web»): the browser without the review journey's login. */
export function linkOnly(os: string, built: boolean): boolean {
  return os === "web" && !built;
}

/** What the connect entries say. On the phones they promise the connection they make; in the browser, where they open
 *  the add-by-link explanation instead, each one names that explanation (a title and labels that match the content). */
export function connectWording(platform: ConnectPlatform, onlyByLink: boolean): { sheet: string; pages: string; wizard: string } {
  const facebook = platform === "facebook";
  if (!onlyByLink) return facebook
    ? { sheet: "اربطي فيسبوك", pages: "اربطي فيسبوك", wizard: "اربطي صفحة فيسبوك" }
    : { sheet: "اربطي إنستغرام", pages: "اربطي إنستغرام", wizard: "اربطي حساب إنستغرام" };
  return facebook
    ? { sheet: "كيف أضيف صفحتي؟", pages: "فيسبوك: كيف أضيفها؟", wizard: "كيف أضيف صفحة فيسبوك؟" }
    : { sheet: "كيف أضيف حسابي؟", pages: "إنستغرام: كيف أضيفه؟", wizard: "كيف أضيف حساب إنستغرام؟" };
}

/** The add-by-link journey as it runs (Pages.tsx): the name and link in «إضافة بالرابط», the request, her approval of
 *  NatureCare's request in Meta when the card asks for it («بانتظار موافقتكِ في Meta»), then the team's check. */
export function webAddSteps(platform: ConnectPlatform): string[] {
  const facebook = platform === "facebook";
  return [
    facebook ? "افتحي صفحتكِ على فيسبوك وانسخي رابطها." : "افتحي حسابكِ على إنستغرام وانسخي رابطه.",
    `اضغطي «إضافة بالرابط»، اكتبي الاسم والصقي ${facebook ? "رابط الصفحة" : "رابط الحساب"}، ثم «اطلبي التفويض».`,
    "لما تقول البطاقة «بانتظار موافقتكِ في Meta»، افتحي Meta ووافقي على طلب NatureCare، ثم اضغطي «وافقتُ في Meta».",
    `الفريق بيتحقق من ${facebook ? "الصفحة" : "الحساب"}، وبيصير «جاهز للإعلان» بصفحاتي.`,
  ];
}

/** Server attempts live 15 minutes; the app gives up a little earlier so a resumed screen never acts on a dead attempt. */
export const recordLifetime = 14 * 60_000;
const phases = new Set(["consent", "ready", "cancelled", "failed", "expired", "unavailable"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function readRecord(raw: string | null, owner: string, now: number): ConnectRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as ConnectRecord;
    const origin = value?.origin;
    const validOrigin = origin?.kind === "tab" ? origin.tab === "home" || origin.tab === "pages"
      : origin?.kind === "compose" && (origin.draftId === null || uuid.test(origin.draftId ?? "")) && typeof origin.key === "string"
        && Number.isInteger(origin.step) && origin.step >= 0 && origin.step < 8;
    if (value?.owner !== owner || !uuid.test(value.attemptId ?? "") || !phases.has(value.phase) || !validOrigin
      || (value.platform !== "facebook" && value.platform !== "instagram") || typeof value.startedAt !== "number"
      || value.startedAt > now + 60_000 || now - value.startedAt > recordLifetime) return null;
    return value;
  } catch {
    return null;
  }
}

/** Pages first, each with the Instagram account Meta reports as linked to it; Instagram accounts without a Page last. */
export function groupChannels(assets: MetaAsset[]): { groups: ChannelGroup[]; loose: MetaAsset[] } {
  const pages = assets.filter((asset) => asset.platform === "facebook");
  const used = new Set<string>();
  const groups = pages.map((page) => {
    const instagram = assets.find((asset) => asset.platform === "instagram" && asset.pageKey === page.key && !used.has(asset.key));
    if (instagram) used.add(instagram.key);
    return { page, instagram };
  });
  return { groups, loose: assets.filter((asset) => asset.platform === "instagram" && !used.has(asset.key)) };
}

/** The keys one confirmation saves: the Page, and its linked Instagram account when the consent included it. */
export function selectionKeys(group: ChannelGroup): string[] {
  return group.instagram ? [group.page.key, group.instagram.key] : [group.page.key];
}

/** «متصل» once the server saved a verified consent; «جاهزة للإعلان» once it confirmed NatureCare may advertise with it. */
export function channelState(status: MetaPageStatus): "ready" | "waiting" {
  return status === "verified" ? "ready" : "waiting";
}

export type NativeAnswer =
  | { status: "success"; accessToken: string; userId?: string; granted?: string[]; declined?: string[] }
  | { status: "cancelled" }
  | { status: "unavailable"; reason?: string }
  | { status: "error"; message?: string };

/** What to tell the server about the Facebook app's answer. Only a token-shaped token is ever sent. */
export function serverAnswer(answer: NativeAnswer | null | undefined):
  | { send: { result: "token"; accessToken: string } } | { send: { result: "cancelled" } } | { unavailable: string } | { failed: true } {
  if (answer?.status === "success" && typeof answer.accessToken === "string" && /^[A-Za-z0-9._|-]{16,2048}$/.test(answer.accessToken)) {
    return { send: { result: "token", accessToken: answer.accessToken } };
  }
  if (answer?.status === "cancelled") return { send: { result: "cancelled" } };
  if (answer?.status === "unavailable") return { unavailable: answer.reason === "app_switch_disabled" ? "app_switch_disabled" : "facebook_app_missing" };
  return { failed: true };
}

/**
 * Everything saved while the sheet is open, newest first: after «تحقّقي من الربط» the wizard takes the channel she saved
 * last, and what she saved before stays in the list once.
 */
export function keepSaved<T extends { key: string }>(before: T[], saved: T[]): T[] {
  return [...saved, ...before.filter((entry) => !saved.some((next) => next.key === entry.key))];
}

/** Which saved channel the wizard should choose for her: the one she asked to connect, else the Page. */
export function chosenIdentity(platform: ConnectPlatform, saved: { key: string; pageId: string }[]): string | undefined {
  return (saved.find((entry) => entry.key.startsWith(platform + ":")) ?? saved[0])?.pageId;
}
