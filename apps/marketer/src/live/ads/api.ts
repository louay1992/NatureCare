import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import type { ImagePickerAsset } from "expo-image-picker";
import { client, requestRpc, rpc } from "../api";
import type { AdPost, AdPrice, AdsWorkspace, BudgetType } from "./model";

const creativeBucket = "ads-creatives";
const creativeLimit = 25 * 1024 * 1024;
const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov" };

export async function readAdsWorkspace(): Promise<AdsWorkspace> {
  const { data, error, status } = await requestRpc("ads_member_workspace");
  if (error) {
    if (status === 404 || status === 401 || status === 403 || error.code === "PGRST202" || error.code === "42883") return { enabled: false };
    throw new Error("تعذّر تحميل حملاتكِ. تحققي من الاتصال ثم أعيدي المحاولة.");
  }
  return (data && typeof data === "object" ? data : { enabled: false }) as AdsWorkspace;
}

export type AdAction = "request_page" | "page_confirm" | "disconnect_page" | "save_draft" | "submit" |
  "accept_quote" | "cancel" | "pause" | "support" | "duplicate" | "archive" | "restore_archive" | "simulate_connect";

/** The server prices the request in the smallest currency unit; the app only shows it. */
export function readAdPrice(payload: { budget_type: BudgetType; provider_budget: number; duration_days: number }): Promise<AdPrice> {
  return rpc<AdPrice>("ads_member_price", { p_payload: payload });
}

export function readAdPosts(pageId: string, offset = 0, limit = 9): Promise<{ posts: AdPost[]; next_offset: number | null; synced_at: string | null }> {
  return rpc("ads_member_posts", { p_page: pageId, p_offset: offset, p_limit: limit });
}

export function changeAdsWorkspace(action: AdAction, id: string | null, payload: Record<string, unknown>, requestId: string): Promise<AdsWorkspace> {
  return rpc<AdsWorkspace>("ads_member_action", {
    p_action: action, p_id: id, p_payload: payload, p_request_id: requestId,
  });
}

function mediaType(asset: ImagePickerAsset, type: "image" | "video") {
  if (asset.mimeType) return asset.mimeType.toLowerCase();
  const ext = (asset.fileName ?? asset.uri).split(/[?#]/)[0].split(".").at(-1)?.toLowerCase();
  return Object.entries(extensions).find(([mime, suffix]) => mime.startsWith(type + "/") && suffix === ext)?.[0]
    ?? (type === "image" && ext === "jpeg" ? "image/jpeg" : "");
}

export async function uploadAdsCreative(owner: string, asset: ImagePickerAsset, type: "image" | "video"): Promise<string> {
  const mime = mediaType(asset, type);
  const suffix = extensions[mime];
  if (!suffix || !mime.startsWith(type + "/")) throw new Error(type === "video" ? "اختاري فيديو MP4 أو MOV." : "اختاري صورة JPG أو PNG أو WebP.");
  const source = asset.file ?? new File(asset.uri);
  const tooLarge = type === "video" ? "اختاري فيديو لا يتجاوز 25 ميغابايت." : "اختاري صورة لا تتجاوز 25 ميغابايت.";
  if ((asset.fileSize ?? source.size) > creativeLimit) throw new Error(tooLarge);
  const bytes = await source.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > creativeLimit) throw new Error(bytes.byteLength ? tooLarge : "الملف فارغ. اختاري ملفاً آخر.");
  const path = owner + "/" + randomUUID() + "." + suffix;
  const { data, error } = await client.storage.from(creativeBucket).upload(path, bytes, { contentType: mime, upsert: false });
  if (error) throw new Error("تعذّر رفع الملف. تحققي من الاتصال وأعيدي المحاولة.");
  return creativeBucket + "/" + data.path;
}

export async function creativePreview(reference: string): Promise<string | null> {
  if (!reference.startsWith(creativeBucket + "/")) return null;
  const { data, error } = await client.storage.from(creativeBucket).createSignedUrl(reference.slice(creativeBucket.length + 1), 300);
  return error ? null : data?.signedUrl ?? null;
}
