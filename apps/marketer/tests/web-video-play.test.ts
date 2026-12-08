import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { playVideo } from "../src/live/web/playVideo.ts";

// expo-video's web player starts its <video> elements and drops the promise play() returns: a missing or unsupported
// source (a 404, a format the browser cannot read) or a refused autoplay rejected unhandled in the product's viewer
// («Failed to load because no supported source was found», product-details journey in CI).

test("on the web each mounted video starts here and a refusal is kept", async () => {
  const calls: string[] = [];
  const refused = Promise.reject(new Error("Failed to load because no supported source was found."));
  const player = { play: () => calls.push("player"), _mountedVideos: new Set([{ play: () => { calls.push("video"); return refused; } }]) };
  let unhandled = 0;
  const onUnhandled = () => { unhandled++; };
  process.on("unhandledRejection", onUnhandled);
  playVideo(player);
  await new Promise((resolve) => setTimeout(resolve, 10));
  process.off("unhandledRejection", onUnhandled);
  assert.deepEqual(calls, ["video"], "the element starts once, not again through the player");
  assert.equal(unhandled, 0);
});

test("on the phones (no mounted web elements) the player itself starts", () => {
  const calls: string[] = [];
  playVideo({ play: () => calls.push("player") });
  assert.deepEqual(calls, ["player"]);
});

test("the product's viewer starts its video only through playVideo", () => {
  const gallery = readFileSync(new URL("../src/live/storefront/Gallery.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(gallery, /player\.play\(\)/);
  assert.match(gallery, /playVideo\(player\)/);
});
