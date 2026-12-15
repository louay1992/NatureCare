import test from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import { designPackage } from "../src/live/studio/package.ts";

test("stored designs span several chunks with exact size, byte content, CRC and caption", async () => {
  const input = Uint8Array.from({ length: 800_001 }, (_, i) => i % 251);
  const design = new File([input], "post.png");
  const file = await designPackage([design], "طبيعة");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(14, true), crc32(input));
  assert.equal(view.getUint32(18, true), input.length);
  assert.deepEqual(bytes.slice(38, 38 + input.length), input);
  assert.equal(view.getUint16(bytes.length - 12, true), 2);
  assert.ok(new TextDecoder().decode(bytes.slice(38 + input.length)).includes("طبيعة"));
});
