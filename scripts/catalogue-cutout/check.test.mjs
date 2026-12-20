import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { client, consume, processImage } from "./worker.mjs";
import { decode, derive, matte } from "./matte.mjs";
import { createHash } from "node:crypto";
const base = "https://example.supabase.co";
const url = base + "/storage/v1/object/public/catalogue-media/00000000-0000-4000-8000-000000000123.png";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const solid = (inside, size = 96) => ({
  mask: Buffer.from(
    Array.from({ length: size * size }, (_, i) => (inside(i % size, Math.floor(i / size)) ? 255 : 0)),
  ),
  size,
});
const box = solid((x, y) => x > 23 && x < 73 && y > 15 && y < 82);
const source = () =>
  sharp({ create: { width: 500, height: 640, channels: 3, background: "#edebf2" } })
    .composite([
      {
        input: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="640"><rect x="200" y="45" width="100" height="76" fill="#fafafa"/><rect x="135" y="110" width="230" height="440" rx="50" fill="#137c62"/><rect x="135" y="275" width="230" height="130" fill="white"/><path stroke="#203313" stroke-width="12" d="M175 306H325 M190 335H310 M210 364H290"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();
test("full resolution non-generative matte has identical visible RGB and a separate card", async () => {
  const file = await source(),
    original = Buffer.from(file),
    img = await decode(file);
  const { info, master, card } = await derive(file, img, [box, box]);
  assert.deepEqual(file, original);
  // These two rectangular predictions both miss the light cap. Restore it and flag the conflict.
  assert.deepEqual(info.issues, ["review"]);
  assert.deepEqual(matte([box, box]).issues, []);
  assert.equal(info.sourceHash, hash(file));
  assert.deepEqual([info.width, info.height], [500, 640]);
  const cover = await sharp(card).metadata();
  assert.deepEqual([cover.width, cover.height, cover.hasAlpha], [480, 480, true]);
  const data = await sharp(master).ensureAlpha().raw().toBuffer();
  let visible = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3]) {
      visible++;
      if (data[i] !== img.pixels[i] || data[i + 1] !== img.pixels[i + 1] || data[i + 2] !== img.pixels[i + 2])
        assert.fail("visible RGB changed");
    }
  assert.ok(visible > 50000);
  assert.equal(data[3], 0);
  assert.equal(data[(55 * 500 + 250) * 4 + 3], 255);
  assert.equal(data[(335 * 500 + 250) * 4 + 3], 255);
  const transparent = await decode(master);
  const again = await derive(master, transparent, [box, box]);
  assert.equal(again.info.supplied, true);
  assert.deepEqual(await sharp(again.master).ensureAlpha().raw().toBuffer(), data);
});
test("uncertain scene, edge crop, multiple objects and low contrast route to review", () => {
  const full = solid(() => true);
  assert.ok(matte([box, full]).issues.includes("disagree"));
  assert.ok(matte([full, full]).issues.includes("edge"));
  assert.ok(matte([full, full]).issues.includes("area"));
  const multi = solid((x, y) => x > 3 && x < 90 && x % 24 < 12 && y > 10 && y < 84);
  assert.ok(matte([multi, multi]).issues.includes("parts"));
  const soft = { mask: box.mask.map((x) => (x ? 137 : 0)), size: 96 };
  assert.ok(matte([soft, box]).issues.includes("detail"));
  const label = { ...box, mask: Buffer.from(box.mask) };
  for (let y = 32; y < 52; y++) label.mask.fill(0, y * 96 + 35, y * 96 + 60);
  assert.equal(matte([label, box]).alpha[40 * 96 + 45], 255);
});
test("bad input and an empty predicted mask never replace the source", async () => {
  await assert.rejects(decode(Buffer.from("not an image")));
  const file = await source(),
    img = await decode(file),
    empty = solid(() => false);
  await assert.rejects(derive(file, img, [empty, empty]), /empty/);
});
test("network contract: no credentials on source GET, no redirects, no overwrite, no arbitrary paths", async () => {
  const calls = [];
  const c = client(base, "sb_secret_dummy", async (u, o) => {
    calls.push({ u, o });
    return new Response(new Uint8Array(3));
  });
  for (const other of [
    url.replace("example", "other"),
    url + "?a=1",
    url.replace("https", "http"),
    url.replace("public/", "public/../"),
    url.replace(".png", ".svg"),
  ])
    await assert.rejects(c.source(other));
  assert.equal(calls.length, 0);
  await c.source(url);
  assert.equal(calls[0].o.headers, undefined);
  assert.equal(calls[0].o.redirect, "error");
  assert.notEqual(await c.upload(Buffer.from("a")), await c.upload(Buffer.from("b")));
  assert.equal(calls[1].o.headers["x-upsert"], "false");
  assert.equal(calls[1].o.method, "POST");
});
test("only both verified variants complete a job. failed or idle job cannot touch a live cover", async () => {
  const sent = [];
  let count = 0;
  const api = {
    rpc: async (name, args) => {
      if (name === "claim") return { ticket: "test", source: url };
      sent.push(args);
      return "queued";
    },
    source: async () => Buffer.from("sample"),
    upload: async () => {
      if (++count === 2) throw Error("full");
      return "file";
    },
  };
  await consume(api, async () => ({ master: 1, card: 2, info: {} }));
  assert.deepEqual(sent, [{ p_ticket: "test", p_result: { error: "storage" } }]);
  assert.equal(await consume({ rpc: async () => null }), null);
});
test(
  "CPU inference on a synthetic green bottle with a white cap and white label",
  { skip: !process.env.MODEL_DIRECTORY },
  async () => {
    const file = await source(),
      { master, card, info } = await processImage(file, null, process.env.MODEL_DIRECTORY);
    assert.equal(info.sourceHash, hash(file));
    assert.equal(info.cardHash, hash(card));
    const px = await sharp(master).ensureAlpha().raw().toBuffer();
    for (const [x, y] of [
      [250, 80],
      [250, 188],
      [250, 290],
      [250, 335],
      [250, 460],
    ])
      assert.ok(px[(y * 500 + x) * 4 + 3] >= 250, "missing product at " + y);
    assert.equal(px[3], 0);
  },
);
