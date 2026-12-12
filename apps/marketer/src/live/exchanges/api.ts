import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import type { ImagePickerAsset } from "expo-image-picker";
import { client, rpc, ServerError } from "../api";
import type { Candidate, Context, Exchange, Quote } from "./model";

type Results = { context: Context; products: Candidate[]; list: Exchange[]; preview: Quote;
  submit: Exchange; accept: Exchange; reply: Exchange; cancel: Exchange };
export const exchange = <K extends keyof Results>(action: K, payload: Record<string, unknown>, signal?: AbortSignal) =>
  rpc<Results[K]>("exchange_api", { p_action: action, p_data: { ...payload, role: "marketer" } }, signal);

export function problem(error: unknown) {
  if (error instanceof ServerError && (error.status === 404 || error.code === "PGRST202")) return "خدمة التبديل غير متاحة حالياً.";
  if (error instanceof Error && /[\u0600-\u06ff]/.test(error.message)) return error.message;
  return "تعذّر الاتصال. تحققي من الإنترنت وأعيدي المحاولة.";
}

const evidence = () => client.storage.from("exchange-evidence");
const maxBytes = 6 * 1024 * 1024;
export async function uploadProof(owner: string, request: string, asset: ImagePickerAsset) {
  const file = asset.file ?? new File(asset.uri);
  if (file.size > maxBytes) throw Error("اختاري صورة لا يتجاوز حجمها 6 ميغابايت.");
  const bytes = await file.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > maxBytes) throw Error("اختاري صورة صالحة لا تتجاوز 6 ميغابايت.");
  const h = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 12));
  const suffix = h[0] === 255 && h[1] === 216 && h[2] === 255 ? "jpg"
    : h[0] === 137 && h[1] === 80 && h[2] === 78 && h[3] === 71 ? "png"
    : String.fromCharCode(...h.slice(0, 4)) === "RIFF" && String.fromCharCode(...h.slice(8)) === "WEBP" ? "webp" : null;
  if (!suffix) throw Error("اختاري صورة JPG أو PNG أو WebP.");
  const path = owner + "/" + request + "/" + randomUUID() + "." + suffix;
  const { error } = await evidence().upload(path, bytes, { contentType: suffix === "jpg" ? "image/jpeg" : "image/" + suffix, upsert: false });
  if (error) throw Error("تعذّر رفع الصورة. تحقّقي من اتصالك ثم أعيدي المحاولة.");
  return path;
}

export async function proofUrl(path: string) {
  const { data, error } = await evidence().createSignedUrl(path, 180);
  if (error || !data?.signedUrl) throw Error("تعذّر عرض الصورة.");
  return data.signedUrl;
}
