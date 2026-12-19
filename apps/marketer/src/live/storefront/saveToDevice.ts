// Saving a product's picture or video in her phone's gallery (owner's brief, 7 December 2026). The browser has its own
// version (saveToDevice.web.ts) with the same contract.
// It asks only to add to her photos (never to read them), downloads the file into the app's cache with its progress,
// hands it to the gallery, then removes the cached copy.
import { Directory, File, Paths } from "expo-file-system";
import { copyAsync } from "expo-file-system/legacy";
import { Asset, requestPermissionsAsync } from "expo-media-library";
import type { SaveOutcome, SaveRequest } from "./saveTypes";
import { SaveError } from "./saveTypes";

export type { SaveOutcome, SaveRequest } from "./saveTypes";
export { SaveError } from "./saveTypes";

export async function saveToDevice({ url, name, kind, onProgress, cached }: SaveRequest): Promise<SaveOutcome> {
  let allowed = false;
  try {
    allowed = (await requestPermissionsAsync(true, [kind === "video" ? "video" : "photo"])).granted;
  } catch {
    allowed = false;
  }
  if (!allowed) throw new SaveError("permission");
  const folder = new Directory(Paths.cache, "saved-media");
  let file: File;
  try {
    if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
    const target = new File(folder, name);
    if (target.exists) target.delete();
    // MediaLibrary receives a disposable copy. Never move/delete the shared cache entry.
    if (typeof cached === "string") {
      try {
        await copyAsync({ from: cached, to: target.uri });
      } catch {
        if (target.exists) target.delete(); // evicted during the permission prompt
      }
    }
    if (target.exists && target.size > 0) {
      file = target;
      onProgress(file.size, file.size);
    } else {
      if (target.exists) target.delete();
      const task = File.createDownloadTask(url, target, { onProgress: ({ bytesWritten, totalBytes }) => onProgress(bytesWritten, totalBytes) });
      const done = await task.downloadAsync();
      if (!done) throw new Error("cancelled");
      file = done;
    }
  } catch {
    throw new SaveError("network");
  }
  try {
    await Asset.create(file.uri);
  } catch {
    throw new SaveError("storage");
  } finally {
    try { file.delete(); } catch { /* the cache is cleared by the system anyway */ }
  }
  return { kind: "saved", where: "gallery" };
}
