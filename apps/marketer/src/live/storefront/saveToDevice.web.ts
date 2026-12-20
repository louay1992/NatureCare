// The browser's saver, with the phone app's contract (saveToDevice.ts). The file is fetched with its progress, then:
// - on a phone or tablet whose browser can share files (iPhone Safari and the installed web app, Android Chrome), the
//   system share sheet opens on it, where «حفظ الصورة» / «حفظ الفيديو» puts it in her photos. A browser that refuses
//   the sheet because the tap that started the download is too old gets "ready": the button asks for one more tap.
// - anywhere else it downloads as a named file.
import type { SaveOutcome, SaveRequest } from "./saveTypes";
import { SaveError } from "./saveTypes";

export type { SaveOutcome, SaveRequest } from "./saveTypes";
export { SaveError } from "./saveTypes";

const touchDevice = () => typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0
  && typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

async function fetchFile({ url, name, kind, onProgress, cached }: SaveRequest): Promise<File> {
  if (cached instanceof Blob && cached.size > 0) {
    onProgress(cached.size, cached.size);
    return new File([cached], name, { type: cached.type });
  }
  let response: Response;
  try {
    response = await fetch(url, { mode: "cors", credentials: "omit" });
  } catch {
    throw new SaveError("network");
  }
  if (!response.ok) throw new SaveError("network");
  const total = Number(response.headers.get("content-length")) || 0;
  const type = response.headers.get("content-type")?.split(";")[0] || (kind === "video" ? "video/mp4" : "image/jpeg");
  const chunks: BlobPart[] = [];
  try {
    const reader = response.body?.getReader();
    if (!reader) {
      const blob = await response.blob();
      onProgress(blob.size, blob.size);
      return new File([blob], name, { type });
    }
    let written = 0;
    onProgress(0, total);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as BlobPart);
      written += value.byteLength;
      onProgress(written, total);
    }
  } catch {
    throw new SaveError("network");
  }
  return new File(chunks, name, { type });
}

async function share(file: File): Promise<SaveOutcome> {
  try {
    await navigator.share({ files: [file] });
    return { kind: "saved", where: "gallery" };
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === "AbortError") return { kind: "cancelled" };
    if (name === "NotAllowedError") return { kind: "ready", finish: () => share(file) };
    return download(file);
  }
}

function download(file: File): SaveOutcome {
  const href = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = href;
  link.download = file.name;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
  return { kind: "saved", where: "downloads" };
}

export async function saveToDevice(request: SaveRequest): Promise<SaveOutcome> {
  const file = await fetchFile(request);
  if (touchDevice() && typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })) return share(file);
  return download(file);
}
