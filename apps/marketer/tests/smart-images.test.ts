import assert from "node:assert/strict";
import test from "node:test";
import { allowed, createCache, defaults, limitFor, variants, type Backend, type Entry } from "../src/live/imageCache/engine.ts";

const origin = "https://fixture.supabase.co";
const image = origin + "/storage/v1/object/public/catalogue-media/00000000-0000-4000-8000-000000000001.png";
const thumb = image.replace("1.png", "2.webp");
const updated = image.replace("1.png", "3.jpg");
const medium = image.replace("/object/", "/render/image/") + "?width=1080&height=1080&resize=contain&quality=82";
const small = medium.replaceAll("1080", "480");

function fixture(size = 100) {
  let meta: Entry[] = [];
  let free = 20e9,
    requests = 0,
    discarded = 0;
  const disk = new Map<string, string>();
  const backend: Backend = {
    async load() {
      return meta;
    },
    async save(entries) {
      meta = structuredClone(entries);
    },
    async free() {
      return free;
    },
    async get(url) {
      return disk.get(url);
    },
    async remove(url) {
      disk.delete(url);
    },
    async clear() {
      disk.clear();
    },
    async fetch(url) {
      requests++;
      return {
        size,
        async store() {
          disk.set(url, url);
          return url;
        },
        async discard() {
          discarded++;
        },
      };
    },
  };
  return {
    backend,
    disk,
    space: (bytes: number) => {
      free = bytes;
    },
    requests: () => requests,
    discarded: () => discarded,
  };
}
test("only immutable public photos on this build's origin, including approved variants", () => {
  for (const url of [image, thumb, medium, small]) assert.ok(allowed(origin, url));
  for (const url of [
    image + "?token=x",
    image + "#test",
    image.replace("fixture", "another"),
    image.replace("public", "sign"),
    image.replace("catalogue-media", "private-receipts"),
    image.replace("catalogue-media", "exchange-evidence"),
    image.replace("png", "mp4"),
    image.replace("png", "svg"),
    image.replace("https", "http"),
    medium + "&extra=1",
    medium + "?token=x",
    medium.replace("1080", "8192"),
    "file:///a.jpg",
    "data:image/png;base64,",
  ])
    assert.equal(allowed(origin, url), false, url);
});
test("existing thumbnail wins, detail prioritizes medium, only deliberate zoom overrides Wi-Fi", () => {
  assert.deepEqual(variants(origin, image, "detail", defaults, true, thumb), [medium, thumb, image]);
  assert.deepEqual(variants(origin, image, "zoom", defaults, true), [image]);
  assert.deepEqual(variants(origin, thumb, "thumb", defaults, true), [thumb]);
  assert.deepEqual(variants(origin, small, "detail", defaults, true), [small]);
  const saver = { ...defaults, saver: true },
    wifiOnly = { ...defaults, wifiOnly: true };
  assert.deepEqual(variants(origin, image, "detail", saver, true, thumb), [thumb]);
  assert.deepEqual(variants(origin, image, "zoom", saver, true), [image]);
  assert.deepEqual(variants(origin, image, "detail", wifiOnly, false, thumb), [thumb]);
  assert.deepEqual(variants(origin, medium, "detail", wifiOnly, false), [small]);
  assert.deepEqual(variants(origin, image, "zoom", wifiOnly, false, thumb), [image]);
  assert.deepEqual(variants(origin, medium, "zoom", wifiOnly, false), [image]);
  assert.equal(variants(origin, image, "zoom", wifiOnly, true)[0], image);
});
test("adaptive limits in decimal MB and priority under storage pressure", async () => {
  assert.deepEqual(
    [0, 999999999, 1e9, 5e9, 15e9].map(limitFor),
    [50, 50, 150, 300, 500].map((n) => n * 1e6),
  );
  const f = fixture(20e6);
  let now = 100;
  const cache = createCache(f.backend, undefined, () => now++);
  cache.prioritize(new Map([[image, 48]]));
  for (const key of [image, thumb, updated]) await cache.read(key);
  f.space(1);
  await cache.refresh();
  assert.deepEqual([...f.disk.keys()], [image, updated]);
  assert.equal(cache.stats().used, 40e6);
  now += 60 * 3600000;
  await cache.read(updated);
  await cache.read(medium);
  assert.deepEqual([...f.disk.keys()], [updated, medium]);
});
test("100 to 2000 concurrent consumers share a flight per asset, background reads do not inflate savings", async () => {
  for (const n of [100, 500, 1000, 2000]) {
    const f = fixture();
    const cache = createCache(f.backend);
    await Promise.all(Array.from({ length: n }, () => cache.read(image)));
    await cache.read(image, true);
    assert.equal(cache.stats().hits, 0);
    await cache.read(image);
    assert.equal(f.requests(), 1);
    assert.equal(cache.stats().saved, 100);
    await cache.read(updated);
    assert.equal(f.requests(), 2);
  }
});
test("reopen, recover only missing images, forget damaged data, then clear only the store", async () => {
  const f = fixture();
  const cache = createCache(f.backend);
  await cache.read(image);
  await cache.read(thumb);
  await cache.persist();
  const next = createCache(f.backend);
  await next.read(image);
  assert.equal(f.requests(), 2);
  f.disk.delete(thumb);
  await next.read(thumb);
  assert.equal(f.requests(), 3);
  await next.forget(thumb);
  assert.equal(next.stats().used, 100);
  await next.clear();
  assert.equal(next.stats().used, 0);
  assert.equal(next.stats().saved, 0);
  assert.equal(f.disk.size, 0);
});
test("a late response cannot restore a cleared image or block the replacement", async () => {
  const f = fixture();
  const fetch = f.backend.fetch;
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  f.backend.fetch = async (url) => {
    const result = await fetch(url);
    started.resolve();
    await gate.promise;
    return result;
  };
  const cache = createCache(f.backend);
  const pending = cache.read(image);
  await started.promise;
  await cache.clear();
  gate.resolve();
  await assert.rejects(pending, /Cleared/);
  assert.equal(f.disk.size, 0);
  assert.equal(f.discarded(), 1);
  await cache.read(image);
  assert.equal(f.requests(), 2);
});
test("bad index, oversized file and exhausted storage leave no phantom hit", async () => {
  const f = fixture(51e6);
  f.space(0);
  f.backend.load = async () => {
    throw Error("index lost");
  };
  const cache = createCache(f.backend);
  await assert.rejects(cache.read(image), /Oversize/);
  assert.equal(f.discarded(), 1);
  f.space(2e9);
  await cache.refresh();
  f.backend.fetch = async () => ({
    size: 100,
    async store() {
      throw Error("quota");
    },
    async discard() {},
  });
  await assert.rejects(cache.read(image), /quota/);
  assert.equal(cache.stats().used, 0);
});
