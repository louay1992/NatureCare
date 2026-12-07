import { test } from "node:test";
import assert from "node:assert/strict";
import { activationActive, canShareFiles, dataUriParts, dataUriToFile, isIOS, isTextEntry, saveMode, shareFailure, shareFilesNow, shareTextOnWeb,
  textShareNotice, type ShareNavigator } from "../src/live/share/webShare.ts";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==";
const named = (name: string) => Object.assign(new Error(name), { name });

test("a data: URI is decoded locally (never fetched: the production CSP's connect-src has no data:)", () => {
  const { mime, bytes } = dataUriParts(PNG);
  assert.equal(mime, "image/png");
  assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const file = dataUriToFile(PNG, "NatureCare-product.png");
  assert.equal(file.name, "NatureCare-product.png");
  assert.equal(file.type, "image/png");
  assert.equal(file.size, bytes.length);
  assert.throws(() => dataUriParts("https://example.com/a.png"), /data URI/);
  assert.throws(() => dataUriParts("data:image/png,plain"), /base64/);
});

test("a dismissed share sheet is a cancel, a lost tap asks for a second tap, anything else is a failure", () => {
  assert.equal(shareFailure(named("AbortError")), "cancelled");
  assert.equal(shareFailure(Error("Share canceled")), "cancelled");
  assert.equal(shareFailure(named("NotAllowedError")), "blocked");
  assert.equal(shareFailure(named("DataError")), "failed");
  // A second tap while the share sheet is still opening or open: the earlier share is working, so nothing is said.
  assert.equal(shareFailure(named("InvalidStateError")), "busy");
  assert.equal(shareFailure(undefined), "failed");
});

test("files are shared only where the browser says it can, and navigator.share is called before any await", async () => {
  const file = dataUriToFile(PNG, "card.png");
  const calls: string[] = [];
  const nav: ShareNavigator = {
    canShare: (data) => !!data?.files?.length,
    share: (data) => { calls.push(`share:${data?.files?.[0]?.name}:${data?.title}`); return Promise.resolve(); },
  };
  assert.equal(canShareFiles(nav, [file]), true);
  const pending = shareFilesNow(nav, [file], { title: "بطاقة" });
  // The call happened synchronously, inside the tap's user activation (iOS Safari refuses a share after an await).
  assert.deepEqual(calls, ["share:card.png:بطاقة"]);
  assert.equal(await pending, "shared");
  assert.equal(await shareFilesNow({ share: nav.share }, [file], {}), "unsupported", "no canShare: files cannot be shared");
  assert.equal(await shareFilesNow({ canShare: () => false, share: nav.share }, [file], {}), "unsupported");
  assert.equal(await shareFilesNow({ canShare: () => true, share: () => Promise.reject(named("AbortError")) }, [file], {}), "cancelled");
  assert.equal(await shareFilesNow({ canShare: () => true, share: () => Promise.reject(named("NotAllowedError")) }, [file], {}), "blocked");
  assert.equal(await shareFilesNow({ canShare: () => true, share: () => { throw named("TypeError"); } }, [file], {}), "failed");
  assert.equal(canShareFiles({ canShare: () => { throw Error("x"); } }, [file]), false);
});

test("a share made while an earlier one is still open is ignored, never shown as a failure", async () => {
  const file = dataUriToFile(PNG, "card.png");
  // The spec's behaviour: a call while a share is pending rejects with InvalidStateError.
  let pending: Promise<void> | null = null;
  const calls: number[] = [];
  const nav: ShareNavigator = {
    canShare: () => true,
    share: () => {
      calls.push(calls.length);
      if (pending) return Promise.reject(named("InvalidStateError"));
      pending = new Promise((resolve) => setTimeout(() => { pending = null; resolve(); }, 20));
      return pending;
    },
  };
  const first = shareFilesNow(nav, [file], {});
  const second = shareFilesNow(nav, [file], {});
  assert.equal(await second, "busy");
  assert.equal(await first, "shared");
  assert.equal(calls.length, 2);
  const copied: string[] = [];
  const clipboard = { writeText: async (t: string) => { copied.push(t); } };
  assert.equal(await shareTextOnWeb({ share: () => Promise.reject(named("InvalidStateError")), clipboard }, { text: "x" }), "cancelled");
  assert.deepEqual(copied, [], "an open share sheet is not replaced by a copy");
});

test("a text field counts as typing (the card is not captured under her fingers)", () => {
  assert.equal(isTextEntry({ tagName: "INPUT", type: "text" }), true);
  assert.equal(isTextEntry({ tagName: "INPUT", type: "tel" }), true);
  assert.equal(isTextEntry({ tagName: "input" }), true);
  assert.equal(isTextEntry({ tagName: "TEXTAREA" }), true);
  assert.equal(isTextEntry({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTextEntry({ tagName: "INPUT", type: "checkbox" }), false);
  assert.equal(isTextEntry({ tagName: "INPUT", type: "radio" }), false);
  assert.equal(isTextEntry({ tagName: "DIV" }), false);
  assert.equal(isTextEntry(null), false);
});

test("text: shared, cancelled quietly, or copied where the browser has no share", async () => {
  const copied: string[] = [];
  const clipboard = { writeText: async (t: string) => { copied.push(t); } };
  assert.equal(await shareTextOnWeb({ share: async () => {} }, { text: "طلب 101" }), "shared");
  assert.equal(await shareTextOnWeb({ share: () => Promise.reject(named("AbortError")), clipboard }, { text: "طلب 101" }), "cancelled");
  assert.deepEqual(copied, [], "a cancel never copies behind her back");
  assert.equal(await shareTextOnWeb({ clipboard }, { text: "طلب 102" }), "copied");
  assert.equal(await shareTextOnWeb({ share: () => Promise.reject(named("NotAllowedError")), clipboard }, { text: "طلب 103" }), "copied");
  assert.deepEqual(copied, ["طلب 102", "طلب 103"]);
  assert.equal(await shareTextOnWeb({ clipboard: { writeText: () => Promise.reject(Error("denied")) } }, { text: "x" }), "unavailable");
  assert.equal(await shareTextOnWeb({}, { text: "x" }), "unavailable");
  let synchronous = false;
  const pending = shareTextOnWeb({ share: async () => { synchronous = true; } }, { text: "x" });
  assert.equal(synchronous, true, "the text share also starts inside the tap");
  await pending;
});

test("what each text outcome tells her", () => {
  assert.equal(textShareNotice("shared"), null);
  assert.equal(textShareNotice("cancelled"), null);
  assert.equal(textShareNotice("copied"), "نُسخ النص، الصقيه في المحادثة.");
  assert.match(textShareNotice("unavailable") ?? "", /انسخي/);
  assert.match(textShareNotice("failed") ?? "", /تعذّرت المشاركة/);
});

test("iPhone and iPad (including iPadOS's desktop agent) save by a long press; others download", () => {
  const iphone: ShareNavigator = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1" };
  const ipad: ShareNavigator = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.2 Safari/605.1.15", platform: "MacIntel", maxTouchPoints: 5 };
  const mac: ShareNavigator = { ...ipad, maxTouchPoints: 0 };
  const android: ShareNavigator = { userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36" };
  assert.deepEqual([isIOS(iphone), isIOS(ipad), isIOS(mac), isIOS(android)], [true, true, false, false]);
  assert.deepEqual([saveMode(iphone), saveMode(ipad), saveMode(mac), saveMode(android)], ["longPress", "longPress", "download", "download"]);
});

test("the tap still counts only when the browser says so (no User Activation API: ask for a second tap)", () => {
  assert.equal(activationActive({ userActivation: { isActive: true } }), true);
  assert.equal(activationActive({ userActivation: { isActive: false } }), false);
  assert.equal(activationActive({}), false);
});
