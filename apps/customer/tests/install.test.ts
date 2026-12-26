import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { installWay, invites, LATER_MS, readInvite, stepsFor } from "../src/installWay.ts";

const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  whatsapp: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  iphone26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0",
  desktop: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
};
const way = (userAgent: string, more = {}) => installWay({ userAgent, maxTouchPoints: 5, standalone: false, offered: false, installed: false, ...more });

test("each browser is shown the way it really has", () => {
  assert.equal(way(UA.android, { offered: true }), "ask");
  assert.equal(way(UA.android), "menu");
  assert.equal(way(UA.iphone), "ios");
  assert.equal(way(UA.whatsapp, { offered: true }), "inside");
  assert.equal(way(UA.instagram), "inside");
  assert.equal(way(UA.desktop), "none");
  assert.equal(way(UA.desktop, { offered: true }), "ask");
});
test("nothing is offered inside the installed app, or where it is known to be installed", () => {
  for (const ua of Object.values(UA)) assert.equal(way(ua, { standalone: true, offered: true }), "done");
  assert.equal(way(UA.android, { installed: true }), "done");
});
test("the iPhone's steps end at the icon and promise no notification", () => {
  assert.deepEqual(stepsFor("ios", UA.iphone, 5).map((s) => s.key), ["share", "add", "open"]);
  assert.deepEqual(stepsFor("ios", UA.iphone26, 5).map((s) => s.key), ["more", "share", "add", "open"], "iOS 26 says 18_7 beside Version/26");
  assert.match(stepsFor("ios", UA.iphone26, 5)[3].text, /فتح كتطبيق ويب/);
  for (const w of ["ios", "menu", "inside"] as const) assert.ok(!stepsFor(w, UA.iphone, 5).some((s) => /إشعار/.test(s.text)));
  assert.match(stepsFor("inside", UA.instagram, 5)[1].text, /Safari/);
  assert.match(stepsFor("inside", UA.whatsapp, 5)[1].text, /Chrome/);
});
test("the invite comes after something useful, and «لاحقاً» is kept", () => {
  const now = 1e12, fresh = readInvite(null);
  assert.equal(invites("ask", fresh, false, now), false, "a first look asks nothing");
  assert.equal(invites("ask", fresh, true, now), true);
  assert.equal(invites("ask", { put: 1, at: now }, true, now + LATER_MS - 1), false);
  assert.equal(invites("ask", { put: 1, at: now }, true, now + LATER_MS), true);
  assert.equal(invites("ask", { put: 2, at: 0 }, true, now), false, "never a third time");
  for (const w of ["done", "none", "inside"] as const) assert.equal(invites(w, fresh, true, now), false);
  assert.deepEqual(readInvite("{bad"), fresh);
});
test("an iPhone's icon has no start address of its own; every other phone starts at the store's front", () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
  const { start_url, ...rest } = read("manifest.webmanifest");
  assert.equal(start_url, "/");
  assert.deepEqual(read("manifest-ios.webmanifest"), rest);
});

// The worker's part without a network: the page and the files with a hash in their name, and nothing else.
function worker(online: { value: boolean }) {
  const on: Record<string, (e: unknown) => void> = {}, kept = new Map<string, Response>();
  const keyOf = (r: Request | string) => new URL(typeof r === "string" ? r : r.url, "https://shop.test").pathname;
  const cache = { match: async (r: Request | string) => kept.get(keyOf(r))?.clone(), put: async (r: Request | string, a: Response) => void kept.set(keyOf(r), a), keys: async () => [...kept.keys()].map((k) => ({ url: "https://shop.test" + k })), delete: async (r: { url: string }) => kept.delete(keyOf(r as Request)) };
  const asked: string[] = [];
  const fetch = async (r: Request | string) => { asked.push(keyOf(r)); if (!online.value) throw new TypeError("offline"); const js = /\.js$/.test(keyOf(r)) && !/old/.test(keyOf(r)); return new Response(js ? "code" : "<html>", { headers: { "content-type": js ? "text/javascript" : "text/html" } }); };
  vm.runInNewContext(fs.readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self: { addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, location: { origin: "https://shop.test" } }, caches: { open: async () => cache }, fetch, URL, Response, Promise, Array, Math });
  const ask = async (path: string, mode = "cors", method = "GET") => {
    let answer: Promise<Response> | null = null; const waits: Promise<unknown>[] = [];
    on.fetch({ request: { url: new URL(path, "https://shop.test").href, mode, method }, respondWith: (a: Promise<Response>) => { answer = a; }, waitUntil: (p: Promise<unknown>) => { waits.push(p); } });
    const out = answer ? await (answer as Promise<Response>).then(async (a) => a.text(), () => "failed") : null;
    await Promise.all(waits);
    return out;
  };
  return { ask, kept, asked };
}
test("the page opens without a network once it has opened with one, under one name", async () => {
  const online = { value: true }, w = worker(online);
  assert.equal(await w.ask("/showcase/", "navigate"), null);
  assert.equal(w.kept.size, 0);
  await w.ask("/c/a-private-cart-token-1234", "navigate");
  assert.deepEqual([...w.kept.keys()], ["/index.html"], "no address is kept, and no token in one");
  online.value = false;
  assert.equal(await w.ask("/s/ABCDEF", "navigate"), "<html>");
  assert.equal(await worker(online).ask("/s/ABCDEF", "navigate"), "failed", "nothing is invented");
});
test("only the site's lasting files are kept: no server answer, no other address, no write", async () => {
  const online = { value: true }, w = worker(online);
  assert.equal(await w.ask("https://api.test/rest/v1/rpc/customer_my_orders"), null);
  assert.equal(await w.ask("/manifest.webmanifest"), null);
  assert.equal(await w.ask("/_expo/static/a.js", "cors", "POST"), null);
  await w.ask("/_expo/static/old-gone.js");
  assert.equal(w.kept.size, 0, "the page answered in place of a missing file is not kept as that file");
  await w.ask("/_expo/static/a.js"); online.value = false;
  assert.equal(await w.ask("/_expo/static/a.js"), "code");
});
