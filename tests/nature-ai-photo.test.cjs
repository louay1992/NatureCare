const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  imagePrint,
  coverKey,
  similarCovers,
  currentCover,
} = require("../apps/marketer/src/live/natureAi/photoMatch.ts");
const origin = "https://test.supabase.co";
const cover = (n) =>
  origin + "/storage/v1/object/public/catalogue-media/00000000-0000-0000-0000-00000000000" + n + ".jpg";
const row = (n, fields = {}) => ({
  id: String(n),
  name: "زيت " + n,
  price: 25,
  media: [{ kind: "image", role: "card", url: cover(n) }],
  ...fields,
});
const image = (axis, plus = 0) => {
  const data = new Uint8ClampedArray(24 * 24 * 4);
  for (let i = 0; i < 576; i++) {
    const x = i % 24,
      y = Math.floor(i / 24);
    const v = ((axis === "x" ? x : y) < 8 ? 24 : 200) + plus;
    data.set([v, v + 20, v, 255], 4 * i);
  }
  return imagePrint(data);
};
test("local visual lookup rejects a blank image and ignores tiny exposure changes", async () => {
  assert.equal(imagePrint(new Uint8Array(24 * 24 * 4)), null);
  const dataset = { [await coverKey(cover(1))]: image("x"), [await coverKey(cover(2))]: image("y") };
  const match = await similarCovers(image("x", 4), dataset, [row(2), row(1)], origin);
  assert.deepEqual(
    match.map((m) => m.id),
    ["1"],
  );
  assert.deepEqual(await similarCovers(image("x"), dataset, [row(2)], origin), []);
});
test("new covers, unavailable variants and out-of-scope media cannot lend an identity", async () => {
  const dataset = { [await coverKey(cover(1))]: image("x") };
  const others = [
    row(1, { available: false }),
    row(2, { media: [...row(2).media, ...row(1).media] }),
    row(3, { media: [{ kind: "image", url: cover(1) + "?token=x" }] }),
  ];
  assert.deepEqual(await similarCovers(image("x"), dataset, others, origin), []);
  assert.equal(currentCover(row(1), "https://other.supabase.co"), undefined);
  assert.equal(
    currentCover(row(1, { media: [{ kind: "image", url: cover(1), role: "detail" }] }), origin),
    undefined,
  );
  assert.deepEqual(await similarCovers(image("x"), dataset, [], origin), []);
});
test("a shared photo produces choices, never an automatic decision, and results are bounded", async () => {
  const dataset = { [await coverKey(cover(1))]: image("x") };
  const family = [1, 2, 3, 4, 5].map((n) => row(n, { media: row(1).media }));
  const candidates = await similarCovers(image("x"), dataset, family, origin);
  assert.deepEqual(
    candidates.map((m) => m.id),
    ["1", "2", "3"],
  );
  assert.equal(currentCover(row(2), origin).url === candidates[1].url, false);
});
test("the static index contains only opaque image keys and binary descriptors", () => {
  const data = JSON.parse(fs.readFileSync(require.resolve("../apps/marketer/public/cover-prints-v1.json")));
  assert.ok(Object.keys(data).length > 0);
  for (const [k, v] of Object.entries(data)) {
    assert.match(k, /^[0-9a-f]{16}$/);
    assert.match(v, /^[0-9a-f]{48}$/);
  }
});
test("the picker declines overlarge, undersized, non-raster and truncated headers", () => {
  const { safePhotoHeader } = require("../apps/marketer/src/live/natureAi/photoMatch.ts");
  const png = Buffer.alloc(32);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(0x49484452, 12);
  png.writeUInt32BE(512, 16);
  png.writeUInt32BE(768, 20);
  assert.equal(safePhotoHeader("image/png", png), true);
  assert.equal(safePhotoHeader("image/jpeg", png), false);
  assert.equal(safePhotoHeader("image/png", png.subarray(0, 20)), false);
  png.writeUInt32BE(0xff0000, 16);
  assert.equal(safePhotoHeader("image/png", png), false);
  png.writeUInt32BE(1, 16);
  assert.equal(safePhotoHeader("image/png", png), false);
  assert.equal(safePhotoHeader("image/svg+xml", png), false);
});
test("a cancelled search discards all choices", async () => {
  const dataset = { [await coverKey(cover(1))]: image("x") };
  const controller = new AbortController();
  const search = similarCovers(image("x"), dataset, [row(1)], origin, controller.signal);
  controller.abort();
  assert.deepEqual(await search, []);
});
