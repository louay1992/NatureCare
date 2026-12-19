import { allowed, type Backend, type Entry } from "./engine";

// Same origin as the PWA, but no shared shell, login, or service-worker cache.
const name = "nc-catalogue-v1";
export function wifi() {
  return (
    typeof navigator !== "undefined" &&
    (navigator as Navigator & { connection?: { type?: string } }).connection?.type === "wifi"
  );
}
export function createStore(origin: string): Backend {
  return {
    async load() {
      const cache = await caches.open(name);
      let rows: Entry[] = [];
      try {
        const data = JSON.parse(localStorage.getItem(name) ?? "[]");
        if (Array.isArray(data))
          rows = data.filter(
            (e) =>
              e && typeof e.url === "string" && allowed(origin, e.url) && Number.isFinite(e.last) && Number.isFinite(e.views),
          );
      } catch {
        /* Storage unavailable or reset. */
      }
      const known = new Set((await cache.keys()).map((r) => r.url));
      const live = rows.filter((e) => known.has(e.url) && Number.isSafeInteger(e.size) && e.size > 0);
      for (const entry of live) known.delete(entry.url);
      for (const orphan of known) await cache.delete(orphan);
      return live;
    },
    async save(rows) {
      localStorage.setItem(name, JSON.stringify(rows));
    },
    async free() {
      const { quota, usage } = await navigator.storage.estimate();
      return (quota ?? 0) - (usage ?? 0);
    },
    async get(url) {
      return (await (await caches.open(name)).match(url))?.blob();
    },
    async remove(url) {
      await (await caches.open(name)).delete(url);
    },
    async clear() {
      await caches.delete(name);
      localStorage.removeItem(name);
    },
    async fetch(url, signal) {
      if (!allowed(origin, url) || typeof caches === "undefined") throw Error("Cache unavailable");
      const response = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        signal,
        headers: url.includes("/render/image/") ? { Accept: "image/webp,image/*" } : undefined,
      });
      if (response.status !== 200) throw Error("Missing image");
      const blob = await response.blob();
      if (!/^image\/(jpeg|png|webp|avif)$/i.test(blob.type)) throw Error("Invalid type");
      return {
        size: blob.size,
        async store() {
          await (await caches.open(name)).put(url, new Response(blob));
          return blob;
        },
        async discard() {},
      };
    },
  };
}
