// Sharing on the web build (iPhone Safari and the home-screen app, Chrome on Android and the installed app, desktop).
// Plain functions over a navigator-like object, so they are tested in Node and never touch React Native.
//
// Three rules the production web build depends on:
//  1. A captured card arrives as a data: URI. It is decoded here, never fetch()ed: the production CSP's connect-src has
//     no data:, so fetch(dataUri) is refused there (netlify.toml).
//  2. navigator.share is called synchronously from the tap. iOS Safari refuses it with NotAllowedError once the tap's
//     user activation has passed (any await before it may cost it). The file is prepared before the tap instead.
//  3. A dismissed share sheet (AbortError) is a cancel, never an error. NotAllowedError means «tap again», not «failed».
//     InvalidStateError means an earlier share is still opening or open (a double tap): it is ignored, never «failed».

export type ShareResult = "shared" | "cancelled" | "busy" | "blocked" | "unsupported" | "failed";
export type TextShareResult = "shared" | "cancelled" | "copied" | "unavailable" | "failed";
export type ShareNavigator = {
  share?: (data?: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
  clipboard?: { writeText: (text: string) => Promise<void> };
  userActivation?: { isActive: boolean };
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
};

/** The bytes and type of a base64 data: URI, decoded in memory. */
export function dataUriParts(uri: string): { mime: string; bytes: Uint8Array } {
  const comma = uri.indexOf(",");
  if (!uri.startsWith("data:") || comma < 0) throw Error("not a data URI");
  const head = uri.slice(5, comma);
  if (!/;base64$/i.test(head)) throw Error("the data URI is not base64");
  const mime = head.split(";")[0] || "application/octet-stream";
  const binary = atob(uri.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { mime, bytes };
}

/** A File built straight from a data: URI (no network request, so the CSP has nothing to refuse). */
export function dataUriToFile(uri: string, name: string): File {
  const { mime, bytes } = dataUriParts(uri);
  return new File([bytes as BlobPart], name, { type: mime });
}

/** What a rejected navigator.share means for her. */
export function shareFailure(error: unknown): "cancelled" | "busy" | "blocked" | "failed" {
  const e = error as { name?: string; message?: string } | undefined;
  if (e?.name === "AbortError" || /cancel/i.test(e?.message ?? "")) return "cancelled";
  if (e?.name === "InvalidStateError") return "busy";
  if (e?.name === "NotAllowedError") return "blocked";
  return "failed";
}

export function canShareFiles(nav: ShareNavigator, files: File[]): boolean {
  if (!nav.share || !nav.canShare) return false;
  try { return nav.canShare({ files }); } catch { return false; }
}

/** Opens the share sheet with the files. navigator.share is called before this returns, inside the caller's tap. */
export function shareFilesNow(nav: ShareNavigator, files: File[], data: { title?: string; text?: string }): Promise<ShareResult> {
  if (!canShareFiles(nav, files)) return Promise.resolve("unsupported");
  let pending: Promise<void>;
  try { pending = nav.share!({ files, ...data }); } catch (error) { return Promise.resolve(shareFailure(error)); }
  return pending.then(() => "shared" as const, (error) => shareFailure(error));
}

/** Text to a chat: the share sheet where there is one, otherwise (or when the browser refuses it) the clipboard. */
export function shareTextOnWeb(nav: ShareNavigator, data: { text: string; title?: string }): Promise<TextShareResult> {
  const copy = (): Promise<TextShareResult> => nav.clipboard
    ? nav.clipboard.writeText(data.text).then(() => "copied" as const, () => "unavailable" as const)
    : Promise.resolve("unavailable");
  if (!nav.share) return copy();
  let pending: Promise<void>;
  try { pending = nav.share(data.title ? { text: data.text, title: data.title } : { text: data.text }); } catch { return copy(); }
  return pending.then(() => "shared" as const, (error) => {
    const outcome = shareFailure(error);
    // An earlier share still open (a double tap) is left alone: no copy behind the sheet she is using.
    return outcome === "cancelled" || outcome === "busy" ? "cancelled" as const : copy();
  });
}

/** The line shown after a text share (null: the share sheet itself was the answer). */
export function textShareNotice(result: TextShareResult): string | null {
  if (result === "copied") return "نُسخ النص، الصقيه في المحادثة.";
  if (result === "unavailable") return "لا يدعم هذا المتصفح المشاركة. انسخي النص من الأعلى بالضغط المطوّل.";
  if (result === "failed") return "تعذّرت المشاركة. أعيدي المحاولة.";
  return null;
}

/** iPhone, iPod or iPad, including iPadOS presenting itself as a Mac with a touch screen. */
export function isIOS(nav: ShareNavigator): boolean {
  const agent = nav.userAgent ?? "";
  if (/iPhone|iPad|iPod/.test(agent)) return true;
  return nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
}

/** How a picture is kept where it cannot be shared: iOS keeps it from a long press (a download link opens a dead-end
 *  viewer in the home-screen app), the others download it. */
export function saveMode(nav: ShareNavigator): "longPress" | "download" {
  return isIOS(nav) ? "longPress" : "download";
}

/** Whether the tap that started an async preparation still allows opening the share sheet. Unknown counts as no. */
export function activationActive(nav: ShareNavigator): boolean {
  return nav.userActivation?.isActive === true;
}

/** Whether a focused element takes typed text (the screen holds off heavy work, such as capturing a card, meanwhile). */
export function isTextEntry(el: { tagName?: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  return !/^(checkbox|radio|button|submit|reset|file|range|color|image|hidden)$/i.test(el.type ?? "text");
}
