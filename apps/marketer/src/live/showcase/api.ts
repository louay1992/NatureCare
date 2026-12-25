// «معرض الزبائن» on the server (migrations 20261215170000 and 20261215210000): her store and draft, saved and published
// by revision, and her own photo and cover photo in her folder of the private «showcase-photos» bucket.
import { client, rpc } from "../api";
import type { ShowcaseDraft, ShowcaseState, ShowcaseSummary } from "@naturecare/ui/src/showcase";

export const openShowcase = () => rpc<ShowcaseState>("showcase_open");
export const saveShowcase = (draft: ShowcaseDraft, revision: number) =>
  rpc<ShowcaseState>("showcase_save", { p_draft: draft, p_revision: revision });
export const publishShowcase = (revision: number) =>
  rpc<{ state: ShowcaseState; summary: ShowcaseSummary }>("showcase_publish", { p_revision: revision });
export const setShowcaseStatus = (status: "active" | "paused") => rpc<ShowcaseState>("showcase_set_status", { p_status: status });
/** Stops, starts or deletes one offer of hers at once, in her draft and for her customers (migration 20261225230000). */
export const offerAction = (offer: string, action: "pause" | "resume" | "delete", revision: number) =>
  rpc<ShowcaseState>("showcase_offer_action", { p_offer: offer, p_action: action, p_revision: revision });

const BUCKET = "showcase-photos";
export const SHOWCASE_PHOTO_BYTES = 2 * 1024 * 1024;
export type ShowcasePhotoKind = "photo" | "cover";

/** A new name each time (<her id>/<kind>-<12 hex>.jpg): the published photo stays until she publishes the new one. */
export function showcasePhotoName(owner: string, kind: ShowcasePhotoKind, random: () => number = Math.random) {
  const hex = Array.from({ length: 12 }, () => Math.floor(random() * 16).toString(16)).join("");
  return `${owner}/${kind}-${hex}.jpg`;
}

/** Uploads a JPEG of hers and returns its path for the draft. */
export async function uploadShowcasePhoto(kind: ShowcasePhotoKind, bytes: Uint8Array) {
  if (!bytes.length || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw Error("تعذّر تجهيز الصورة. اختاري صورة أخرى.");
  if (bytes.length > SHOWCASE_PHOTO_BYTES) throw Error("الصورة أكبر من 2 ميغابايت بعد ضغطها. اختاري صورة أصغر أو قصّيها.");
  const { data } = await client.auth.getSession();
  const owner = data.session?.user.id;
  if (!owner) throw Error("أعيدي تسجيل الدخول.");
  const path = showcasePhotoName(owner, kind);
  const result = await client.storage.from(BUCKET).upload(path, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    { contentType: "image/jpeg", upsert: false });
  if (result.error) throw Error("تعذّر رفع الصورة. تحقّقي من الاتصال وأعيدي المحاولة.");
  return path;
}

const signed = new Map<string, { url: string; until: number }>();
/** A link to one of her photos for this app to draw (an hour; kept for 50 minutes). */
export async function showcasePhotoUrl(path: string | null | undefined) {
  if (!path) return undefined;
  const cached = signed.get(path);
  if (cached && cached.until > Date.now()) return cached.url;
  const url = await signTogether(path);
  if (url) signed.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
  return url;
}

let batch: { paths: Set<string>; links: Promise<Map<string, string>> } | undefined;
/** The links asked for at once go in one request: a team's list draws a photo for every member. */
function signTogether(path: string) {
  if (!batch) {
    const paths = new Set<string>();
    batch = { paths, links: Promise.resolve().then(async () => {
      batch = undefined;
      const { data } = await client.storage.from(BUCKET).createSignedUrls([...paths], 60 * 60);
      return new Map((data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : [])));
    }) };
  }
  batch.paths.add(path);
  return batch.links.then((links) => links.get(path));
}
