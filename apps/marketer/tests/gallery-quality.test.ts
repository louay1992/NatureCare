import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allowed,
  cardVariant,
  defaults,
  originalPhoto,
  previewPhoto,
  variants,
  createCache,
  type Backend,
} from "../src/live/imageCache/engine.ts";
import { createIdlePass } from "../src/live/imageCache/idlePass.ts";
import { downloadUrl } from "../src/live/storefront/mediaFile.ts";
const origin = "https://fixture.supabase.co";
const photo = origin + "/storage/v1/object/public/catalogue-media/00000000-0000-4000-8000-000000000001.png";
const derivative = photo.replace("1.png", "2.webp");
const scaled = (n: number, url = photo) =>
  url.replace("/object/", "/render/image/") + `?width=${n}&height=${n}&resize=contain&quality=82`;
test("only deliberate opens and zoom may override data limits and always address the true original", () => {
  for (const saver of [true, false])
    for (const wifiOnly of [true, false])
      for (const wifi of [true, false]) {
        const prefs = { saver, wifiOnly };
        for (const src of [photo, scaled(480), scaled(720), scaled(1080)]) {
          assert.equal(originalPhoto(origin, src), photo);
          assert.deepEqual(variants(origin, src, "zoom", prefs, wifi, derivative), [photo]);
          assert.equal(downloadUrl({ url: originalPhoto(origin, src), kind: "image" }), photo);
        }
        if (saver || (wifiOnly && !wifi)) {
          assert.deepEqual(variants(origin, photo, "detail", prefs, wifi, derivative), [derivative]);
          assert.equal(cardVariant(origin, photo, 1600, 640, prefs, wifi), undefined);
        }
      }
  for (const url of [
    photo + "?token=x",
    scaled(480) + "&extra=y",
    scaled(720).replace("fixture", "other"),
    scaled(900),
    scaled(480).replace("catalogue-media", "documents"),
  ]) {
    assert.ok(!allowed(origin, url));
    assert.equal(originalPhoto(origin, url), url);
    assert.equal(cardVariant(origin, url, 2000, 800, defaults, true), undefined);
  }
});
test("card chooses a bounded variant for actual screen pixels and never enlarges a small source", () => {
  assert.equal(cardVariant(origin, photo, 1600, 280, defaults, true), undefined);
  assert.equal(cardVariant(origin, photo, 1600, 500, defaults, true), scaled(720));
  assert.equal(cardVariant(origin, photo, 1600, 770, defaults, true), scaled(1080));
  assert.equal(cardVariant(origin, photo, 1600, 5800, defaults, true), scaled(1080));
  assert.equal(cardVariant(origin, photo, 460, 880, defaults, true), undefined);
  assert.equal(cardVariant(origin, derivative, 1080, 650, defaults, true), scaled(720, derivative));
  assert.ok(allowed(origin, scaled(720)));
  assert.equal(previewPhoto(origin, photo, scaled(1080)), scaled(480));
  assert.equal(previewPhoto(origin, photo, derivative), derivative);
  assert.equal(previewPhoto(origin, photo, photo), scaled(480));
});
test("one settle timer for the list, ignores recycled slots and cancels late measurement", () => {
  const callbacks = new Map<number, () => void>();
  let i = 0;
  const run = () => {
    const latest = [...callbacks.values()];
    callbacks.clear();
    latest.forEach((fn) => fn());
  };
  const pass = createIdlePass((fn) => {
    const key = ++i;
    callbacks.set(key, fn);
    return () => {
      callbacks.delete(key);
    };
  });
  let calls = 0,
    valid = () => false;
  const stop = pass.add((current) => {
    calls++;
    valid = current;
  });
  const recycle = pass.add(() => assert.fail("recycled"));
  recycle();
  for (let i = 0; i < 100; i++) pass.scroll();
  assert.equal(callbacks.size, 1);
  assert.equal(calls, 0);
  run();
  assert.equal(calls, 1);
  assert.ok(valid());
  pass.scroll();
  assert.ok(!valid());
  run();
  assert.equal(calls, 2);
  stop();
  assert.ok(!valid());
  pass.scroll();
  assert.equal(callbacks.size, 0);
});
test("a handoff to the viewer or a save keeps one download, the last departed viewer stops stale work", async () => {
  let complete = () => {},
    requests = 0,
    cancelled = 0;
  const backend: Backend = {
    load: async () => [],
    free: async () => 500e6,
    save: async () => {},
    remove: async () => {},
    clear: async () => {},
    get: async (url) => url,
    async fetch(url, signal) {
      requests++;
      await new Promise<void>((resolve, reject) => {
        complete = resolve;
        signal?.addEventListener("abort", () => {
          cancelled++;
          reject(Error("stale"));
        });
      });
      return { size: 10, store: async () => url, discard: async () => {} };
    },
  };
  const cache = createCache(backend);
  await cache.ready;
  const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
  const a = new AbortController(),
    b = new AbortController();
  const deck = cache.read(photo, false, a.signal);
  const viewer = cache.read(photo, false, b.signal);
  await tick();
  a.abort();
  await tick();
  assert.equal(requests, 1);
  assert.equal(cancelled, 0);
  const save = cache.existing(photo);
  b.abort();
  await tick();
  complete();
  await Promise.allSettled([deck, viewer]);
  assert.equal(await save, photo);
  assert.equal(cancelled, 0);
  assert.equal(await cache.existing(photo), photo);
  assert.equal(await cache.existing(derivative), undefined);
  const c = new AbortController();
  const old = cache.read(derivative, false, c.signal);
  await tick();
  c.abort();
  await assert.rejects(old);
  assert.equal(cancelled, 1);
  assert.equal(requests, 2);
});
