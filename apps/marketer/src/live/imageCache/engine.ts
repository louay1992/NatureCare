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
  return (
    file.test(name) &&
    (query === transform(480) || query === transform(720) || query === transform(1080)) &&
    url === origin + render + name + query
  );
}

// Never guess an object path from an arbitrary URL or a separate cover file.
export function originalPhoto(origin: string, url: string) {
  return allowed(origin, url) && url.startsWith(origin + render) ? url.split("?")[0].replace(render, object) : url;
}

export function previewPhoto(origin: string, url: string, thumb?: string) {
  if (!allowed(origin, url)) return url;
  if (thumb && thumb !== url && allowed(origin, thumb)) {
    return thumb.startsWith(origin + render) ? thumb.split("?")[0] + transform(480) : thumb;
  }
  return originalPhoto(origin, url).replace(object, render) + transform(480);
}

export function cardVariant(
  origin: string,
  url: string,
  longestSide: number,
  pixels: number,
  prefs: Pick<Options, "saver" | "wifiOnly">,
  wifi: boolean,
) {
  if (prefs.saver || (prefs.wifiOnly && !wifi) || !(longestSide > 480 && pixels > 480) || !allowed(origin, url)) return;
  const side = pixels > 720 && longestSide > 720 ? 1080 : 720;
  return originalPhoto(origin, url).replace(object, render) + transform(side);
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
  if (size === "zoom") return [originalPhoto(origin, url)];
  const restricted = prefs.saver || (prefs.wifiOnly && !wifi);
  if (url.startsWith(origin + render)) return [restricted ? previewPhoto(origin, url) : url];
  if (size === "thumb") return [url];
  const small = previewPhoto(origin, url, thumb);
  if (restricted) return [small];
  return [url.replace(object, render) + transform(1080), small, url];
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
  fetch(url: string, signal?: AbortSignal): Promise<{ size: number; store(): Promise<Asset>; discard(): Promise<void> }>;
};
export type Counts = { used: number; limit: number; hits: number; saved: number; received: number };
export function createCache(io: Backend, onChange?: (value: Counts) => void, clock = Date.now) {
  const index = new Map<string, Entry>();
  const pending = new Map<string, { job: Promise<Asset>; controller: AbortController; readers: number }>();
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
  async function resolve(url: string, epoch: number, prefetch: boolean, signal: AbortSignal): Promise<Asset> {
    const existing = await lock(async () => {
      if (signal.aborted || epoch !== generation) throw Error("Cleared");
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
    if (signal.aborted || epoch !== generation) throw Error("Cancelled");
    const response = await io.fetch(url, signal);
    try {
      return await lock(async () => {
        if (signal.aborted || generation !== epoch) throw Error("Cleared");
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
  // Different views of the same file can join or leave independently. A pending
  // save owns a reader too, so dismissing the viewer cannot cancel her save.
  function read(url: string, prefetch = false, signal?: AbortSignal) {
    if (signal?.aborted) return Promise.reject<Asset>(Error("Cancelled"));
    let current = pending.get(url);
    if (!current) {
      const controller = new AbortController();
      const job = resolve(url, generation, prefetch, controller.signal).finally(() => {
        if (pending.get(url)?.job === job) pending.delete(url);
      });
      current = { job, controller, readers: 0 };
      pending.set(url, current);
    }
    const entry = current;
    entry.readers++;
    if (signal) {
      const leave = () => {
        if (--entry.readers === 0 && pending.get(url) === entry) {
          pending.delete(url);
          entry.controller.abort();
        }
      };
      signal.addEventListener("abort", leave, { once: true });
      const clean = () => signal.removeEventListener("abort", leave);
      void entry.job.then(clean, clean);
    }
    return entry.job;
  }
  return {
    read,
    existing(url: string) {
      if (pending.has(url)) return read(url);
      return lock(async () => (index.has(url) ? io.get(url) : undefined));
    },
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
      for (const entry of pending.values()) entry.controller.abort();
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
