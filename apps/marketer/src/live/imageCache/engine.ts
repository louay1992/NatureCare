// Only immutable, public catalogue objects. Signed URLs, evidence, avatars, receipts,
// videos and arbitrary third-party links never become keys in this cache.
export type Options = { enabled: boolean; saver: boolean; wifiOnly: boolean };
export type Size = "thumb" | "detail" | "zoom";
export const defaults: Options = { enabled: true, saver: false, wifiOnly: false };
export const limitFor = (free: number) => (free >= 15e9 ? 500 : free >= 5e9 ? 300 : free >= 1e9 ? 150 : 50) * 1e6;
const object = "/storage/v1/object/public/catalogue-media/";
const render = "/storage/v1/render/image/public/catalogue-media/";
const file = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(?:png|jpe?g|webp|avif)$/i;
const transform = (size: number) => "?width=" + size + "&height=" + size + "&resize=contain&quality=82";

export function allowed(origin: string, url: string) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin)) return false;
  if (url.startsWith(origin + object)) return file.test(url.slice((origin + object).length));
  if (!url.startsWith(origin + render)) return false;
  const [name, query] = url.slice((origin + render).length).split(/(?=\?)/);
  return file.test(name) && (query === transform(480) || query === transform(1080)) && url === origin + render + name + query;
}

export function variants(
  origin: string,
  url: string,
  size: Size,
  prefs: Pick<Options, "saver" | "wifiOnly">,
  wifi: boolean,
  thumb?: string,
) {
  if (!allowed(origin, url)) return [url];
  if (url.startsWith(origin + render)) {
    if ((prefs.wifiOnly && !wifi) || (prefs.saver && size !== "zoom")) return [url.replace(transform(1080), transform(480))];
    return [url];
  }
  const variant = (px: number) => url.replace(object, render) + transform(px);
  const small = thumb && allowed(origin, thumb) && thumb !== url ? thumb : variant(480);
  const restricted = prefs.wifiOnly && !wifi;
  if (size === "thumb") return [url];
  if (restricted || (prefs.saver && size === "detail")) return [small];
  if (size === "zoom" && !prefs.saver) return [url, variant(1080), small];
  return prefs.saver ? [variant(1080), small] : [variant(1080), small, url];
}

export type Entry = { url: string; size: number; last: number; views: number };
export type Asset = string | Blob;
export type Backend = {
  load(): Promise<Entry[]>;
  save(entries: Entry[]): Promise<void>;
  free(): Promise<number>;
  get(url: string): Promise<Asset | undefined>;
  remove(url: string): Promise<void>;
  clear(): Promise<void>;
  fetch(url: string): Promise<{ size: number; store(): Promise<Asset>; discard(): Promise<void> }>;
};
export type Counts = { used: number; limit: number; hits: number; saved: number; received: number };
export function createCache(io: Backend, onChange?: (value: Counts) => void, clock = Date.now) {
  const index = new Map<string, Entry>();
  const pending = new Map<string, Promise<Asset>>();
  let weights = new Map<string, number>(),
    used = 0,
    limit = limitFor(0);
  let generation = 0,
    hits = 0,
    saved = 0,
    received = 0;
  const stats = () => ({ used, limit, hits, saved, received });
  const emit = () => onChange?.(stats());
  let serial: Promise<unknown> = Promise.resolve();
  const lock = <T>(fn: () => Promise<T>) => {
    const result = serial.then(fn);
    serial = result.catch(() => {});
    return result;
  };
  // Recency decays even for a once popular item. Cart, favourites, active
  // offers and bestsellers get a bounded grace period, not permanent pins.
  function score(row: Entry) {
    return row.last + ((weights.get(row.url) ?? 0) + Math.min(6, row.views)) * 3600000;
  }
  async function remove(url: string) {
    await io.remove(url);
    used -= index.get(url)?.size ?? 0;
    index.delete(url);
  }
  async function trim(extra = 0) {
    if (used + extra <= limit) return;
    for (const item of [...index.values()].sort((a, b) => score(a) - score(b))) {
      if (used + extra <= limit) break;
      await remove(item.url);
    }
  }
  let flush: ReturnType<typeof setTimeout> | undefined;
  function changed() {
    emit();
    if (!flush)
      flush = setTimeout(() => {
        flush = undefined;
        void lock(() => io.save([...index.values()])).catch(() => {});
      }, 800);
  }
  let nextSpaceCheck = 0;
  async function space() {
    const free = await io.free().catch(() => 0);
    limit = limitFor(free);
    nextSpaceCheck = clock() + 60000;
    await trim();
    emit();
  }
  const ready = lock(async () => {
    for (const row of await io.load().catch(() => [])) {
      if (Number.isSafeInteger(row.size) && row.size > 0 && !index.has(row.url)) {
        index.set(row.url, row);
        used += row.size;
      }
    }
    await space();
  });
  void ready.catch(() => {});
  async function resolve(url: string, epoch: number, prefetch: boolean): Promise<Asset> {
    const existing = await lock(async () => {
      if (epoch !== generation) throw Error("Cleared");
      if (clock() >= nextSpaceCheck) await space();
      const row = index.get(url);
      if (!row) return;
      const file = await io.get(url);
      if (file) {
        if (!prefetch) {
          row.last = clock();
          row.views++;
          hits++;
          saved += row.size;
          changed();
        }
        return file;
      }
      used -= row.size;
      index.delete(url);
      changed();
    });
    if (existing) return existing;
    const response = await io.fetch(url);
    try {
      return await lock(async () => {
        if (generation !== epoch) throw Error("Cleared");
        received += response.size;
        if (!response.size || response.size > limit) throw Error("Oversize");
        await trim(response.size);
        const file = await response.store();
        index.set(url, { url, size: response.size, last: clock(), views: prefetch ? 0 : 1 });
        used += response.size;
        changed();
        return file;
      });
    } finally {
      await response.discard().catch(() => {});
    }
  }
  function read(url: string, prefetch = false) {
    const current = pending.get(url);
    if (current) return current;
    const job = resolve(url, generation, prefetch).finally(() => {
      if (pending.get(url) === job) pending.delete(url);
    });
    pending.set(url, job);
    return job;
  }
  return {
    read,
    stats,
    ready,
    prioritize(next: Map<string, number>) {
      weights = next;
    },
    refresh: () => lock(space),
    persist() {
      if (flush) clearTimeout(flush);
      flush = undefined;
      return lock(() => io.save([...index.values()]));
    },
    forget: (url: string) =>
      lock(async () => {
        await remove(url);
        changed();
      }),
    clear() {
      generation++;
      pending.clear();
      return lock(async () => {
        await io.clear();
        index.clear();
        used = hits = saved = received = 0;
        await io.save([]);
        emit();
      });
    },
  };
}
