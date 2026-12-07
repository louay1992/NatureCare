import { test } from "node:test";
import assert from "node:assert/strict";
import { corsCheck, type CorsImage } from "../src/live/media/corsCheck.ts";

/** A stand-in for the browser's Image: the test decides when (and whether) it loads. */
function images() {
  const made: (CorsImage & { fire: (what: "load" | "error") => void })[] = [];
  class FakeImage implements CorsImage {
    crossOrigin: string | null = null;
    src = "";
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() { made.push(this as never); }
    fire(what: "load" | "error") { (what === "load" ? this.onload : this.onerror)?.(); }
  }
  return { made, Image: FakeImage as unknown as new () => CorsImage };
}
const origin = "https://web.nature-care.net";
const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("same-origin, blob: and data: pictures can always be drawn into the card, with no request", async () => {
  const { made, Image } = images();
  assert.equal(await corsCheck("blob:https://web.nature-care.net/1", { origin, Image }), "ok");
  assert.equal(await corsCheck("data:image/png;base64,AA==", { origin, Image }), "ok");
  assert.equal(await corsCheck("/marketer/assets/a.png", { origin, Image }), "ok");
  assert.equal(await corsCheck("https://web.nature-care.net/p.png", { origin, Image }), "ok");
  assert.equal(made.length, 0);
});

test("another host: a CORS load is ok, a refused one is blocked", async () => {
  const { made, Image } = images();
  const ok = corsCheck("https://img.test/a.png", { origin, Image });
  assert.equal(made[0].crossOrigin, "anonymous");
  assert.equal(made[0].src, "https://img.test/a.png");
  made[0].fire("load");
  assert.equal(await ok, "ok");
  const blocked = corsCheck("https://nocors.test/a.png", { origin, Image });
  made[1].fire("error");
  assert.equal(await blocked, "blocked");
});

test("a slow network is not a refusal: she is told it is slow, and the check keeps waiting for the real answer", async () => {
  const { made, Image } = images();
  let slow = 0;
  const answer = corsCheck("https://img.test/slow.png", { origin, Image, slowMs: 10, onSlow: () => { slow++; } });
  await tick(30);
  assert.equal(slow, 1, "told once that the photo is slow");
  assert.notEqual(made[0].src, "", "the load is not abandoned");
  made[0].fire("load");
  assert.equal(await answer, "ok", "a host that does send CORS keeps the photo in the card");
  // And a check that answers in time never says it was slow.
  const quick = corsCheck("https://img.test/q.png", { origin, Image, slowMs: 50, onSlow: () => { slow++; } });
  made[1].fire("error");
  assert.equal(await quick, "blocked");
  await tick(70);
  assert.equal(slow, 1);
});

test("a bad address or no browser image is blocked", async () => {
  const { Image } = images();
  assert.equal(await corsCheck("http://[bad", { origin, Image }), "blocked");
  assert.equal(await corsCheck("https://img.test/a.png", { origin, Image: undefined }), "blocked");
});
