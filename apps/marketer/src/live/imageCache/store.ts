import { requireOptionalNativeModule } from "expo";
import * as fs from "expo-file-system/legacy";
import { randomUUID } from "expo-crypto";
import { allowed, type Backend, type Entry } from "./engine";

const network = requireOptionalNativeModule<{ wifi(): boolean }>("CatalogueNetwork");
export function wifi() {
  try {
    return network?.wifi() === true;
  } catch {
    return false;
  }
}
const dir = fs.cacheDirectory + "nc-catalogue-v1/";
const index = dir + "index.json";
const ensure = () => fs.makeDirectoryAsync(dir, { intermediates: true });
const erase = (uri: string) => fs.deleteAsync(uri, { idempotent: true });
function filename(url: string) {
  return url.slice(8).replace(/[^a-zA-Z0-9.-]/g, "_");
}
export function createStore(origin: string): Backend {
  return {
    async load() {
      await ensure();
      const files = new Set(await fs.readDirectoryAsync(dir));
      let rows: Entry[] = [];
      try {
        const data = JSON.parse(await fs.readAsStringAsync(index));
        if (Array.isArray(data))
          rows = data.filter(
            (e) =>
              e &&
              typeof e.url === "string" &&
              allowed(origin, e.url) &&
              Number.isSafeInteger(e.size) &&
              e.size > 0 &&
              files.has(filename(e.url)) &&
              Number.isFinite(e.last) &&
              Number.isFinite(e.views),
          );
      } catch {
        /* an interrupted write is a cache miss */
      }
      files.delete("index.json");
      for (const row of rows) files.delete(filename(row.url));
      for (const orphan of files) await erase(dir + orphan);
      return rows;
    },
    async save(rows) {
      await ensure();
      await fs.writeAsStringAsync(index, JSON.stringify(rows));
    },
    free: fs.getFreeDiskStorageAsync,
    async get(url) {
      const uri = dir + filename(url);
      const info = await fs.getInfoAsync(uri);
      return info.exists && info.size > 0 ? uri : undefined;
    },
    remove: (url) => erase(dir + filename(url)),
    async clear() {
      await erase(dir);
      await ensure();
    },
    async fetch(url, signal) {
      if (!allowed(origin, url) || !fs.cacheDirectory) throw Error("Invalid catalogue object");
      await ensure();
      const tmp = dir + randomUUID() + ".part";
      const target = dir + filename(url);
      const task = fs.createDownloadResumable(url, tmp, url.includes("/render/image/") ? { headers: { Accept: "image/webp,image/*" } } : {});
      const cancel = () => { void task.cancelAsync().catch(() => {}); };
      if (signal?.aborted) throw Error("Cancelled");
      signal?.addEventListener("abort", cancel, { once: true });
      try {
        const result = await task.downloadAsync();
        if (!result || signal?.aborted) throw Error("Cancelled");
        const info = await fs.getInfoAsync(tmp);
        const type = result.mimeType ?? result.headers["Content-Type"] ?? result.headers["content-type"] ?? "";
        if (result.status !== 200 || !info.exists || !/^image\/(webp|jpeg|avif|png)\b/i.test(type))
          throw Error("Image unavailable");
        return {
          size: info.size,
          async store() {
            await fs.moveAsync({ from: tmp, to: target });
            return target;
          },
          discard: () => erase(tmp),
        };
      } catch (e) {
        await erase(tmp).catch(() => {});
        throw e;
      } finally {
        signal?.removeEventListener("abort", cancel);
      }
    },
  };
}
