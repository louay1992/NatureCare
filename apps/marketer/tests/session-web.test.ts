import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { createSealedVault, legacyEntries, memoryStore, openOrForget, type SealedStore } from "../src/live/vaultCore.ts";
import { CONNECTION_MESSAGE, CREDENTIALS_MESSAGE, GENERAL_MESSAGE, SESSION_ENDED_MESSAGE, loginError, sessionError } from "../src/live/authErrors.ts";
import { cleanReturn, decodeIntent, encodeIntent, INTENT_TTL, readReturn, redirectTarget } from "../src/live/googleWeb.ts";
import { googleError } from "../src/live/googleErrors.ts";
import { turnPhases } from "../src/live/authTurn.ts";

test("the sign-in/register page turn follows RTL: forward leaves to the right and enters from the left", () => {
  assert.deepEqual(turnPhases(true), { leave: 1, enter: -1 });
  assert.deepEqual(turnPhases(false), { leave: -1, enter: 1 });
});

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const random = (bytes: Uint8Array) => webcrypto.getRandomValues(bytes);

test("the browser vault seals with a key that cannot be exported and reads its own entries back", async () => {
  const store = memoryStore(subtle);
  const vault = createSealedVault(store, subtle, random);
  await vault.set("prefs.u1", { hideAmounts: true, list: [1, 2] });
  assert.deepEqual(await vault.get("prefs.u1"), { hideAmounts: true, list: [1, 2] });
  const key = await store.key();
  assert.equal(key.extractable, false);
  await assert.rejects(subtle.exportKey("raw", key));
  // Only ciphertext is stored: the value's text does not appear in the sealed bytes.
  const record = store.entries.get("prefs.u1") as { data: ArrayBuffer };
  assert.ok(!Buffer.from(record.data).toString("utf8").includes("hideAmounts"));
  await vault.remove("prefs.u1");
  assert.equal(await vault.get("prefs.u1"), null);
});

test("two tabs that share the store share the key: what one writes, the other reads", async () => {
  const store = memoryStore(subtle);
  const tabA = createSealedVault(store, subtle, random);
  const tabB = createSealedVault(store, subtle, random);
  await tabA.set("sb-session", "token-a");
  assert.equal(await tabB.get("sb-session"), "token-a");
});

test("an entry another key sealed is removed and read as nothing saved, never an error", async () => {
  const old = memoryStore(subtle);
  await createSealedVault(old, subtle, random).set("appearance.u1", { theme: "night" });
  const fresh = memoryStore(subtle);
  fresh.entries.set("appearance.u1", old.entries.get("appearance.u1"));
  fresh.entries.set("withdrawal.u1", "not a sealed record");
  const vault = createSealedVault(fresh, subtle, random);
  assert.equal(await vault.get("appearance.u1"), null);
  assert.equal(fresh.entries.has("appearance.u1"), false);
  assert.equal(await vault.get("withdrawal.u1"), null);
  assert.equal(fresh.entries.has("withdrawal.u1"), false);
  // A new value written afterwards reads normally.
  await vault.set("appearance.u1", { theme: "nature" });
  assert.deepEqual(await vault.get("appearance.u1"), { theme: "nature" });
});

test("an entry moved to another name does not open there (the name is bound into the seal)", async () => {
  const store = memoryStore(subtle);
  const vault = createSealedVault(store, subtle, random);
  await vault.set("locks.u1", { app: true });
  store.entries.set("locks.u2", store.entries.get("locks.u1"));
  assert.equal(await vault.get("locks.u2"), null);
  assert.deepEqual(await vault.get("locks.u1"), { app: true });
});

test("a store that cannot give its key now keeps the entry and reports the problem", async () => {
  const inner = memoryStore(subtle);
  await createSealedVault(inner, subtle, random).set("cart.u1", { items: 2 });
  let down = true;
  const flaky: SealedStore = { ...inner, key: () => (down ? Promise.reject(Error("busy")) : inner.key()) };
  const vault = createSealedVault(flaky, subtle, random);
  await assert.rejects(vault.get("cart.u1"));
  assert.ok(inner.entries.has("cart.u1"));
  down = false;
  assert.deepEqual(await vault.get("cart.u1"), { items: 2 });
});

test("openOrForget answers null and forgets on a failure to open", async () => {
  let forgotten = 0;
  assert.equal(await openOrForget(async () => { throw Error("bad tag"); }, async () => { forgotten++; }), null);
  assert.equal(forgotten, 1);
  assert.equal(await openOrForget(async () => "ok", async () => { forgotten++; }), "ok");
  assert.equal(forgotten, 1);
});

test("entries of the earlier browser vault are listed for removal, the old key name is not an entry", () => {
  assert.deepEqual(legacyEntries(["nc-marketer-v2:key", "nc-marketer-v2:sb-x-auth-token", "nc-marketer-v2:prefs.u1", "other"], "nc-marketer-v2:"),
    ["sb-x-auth-token", "prefs.u1"]);
});

test("a lost connection reads in Arabic in every browser engine, including Safari's «Load failed»", () => {
  assert.equal(loginError("Load failed"), CONNECTION_MESSAGE);
  assert.equal(loginError("Failed to fetch"), CONNECTION_MESSAGE);
  assert.equal(loginError("NetworkError when attempting to fetch resource."), CONNECTION_MESSAGE);
  assert.equal(loginError({ name: "AuthRetryableFetchError", message: "Load failed", status: 0 }), CONNECTION_MESSAGE);
  assert.equal(loginError({ name: "TypeError", message: "something" }), CONNECTION_MESSAGE);
  assert.equal(loginError({ message: "", status: 0 }), CONNECTION_MESSAGE);
  assert.equal(loginError("Invalid login credentials"), CREDENTIALS_MESSAGE);
  assert.equal(loginError("Email rate limit exceeded"), GENERAL_MESSAGE);
  assert.equal(loginError("أُلغي التحقق."), "أُلغي التحقق.");
  assert.equal(sessionError({ name: "AuthApiError", message: "Invalid Refresh Token: Already Used", status: 400 }), SESSION_ENDED_MESSAGE);
  assert.equal(sessionError("Load failed"), CONNECTION_MESSAGE);
  assert.match(googleError("Load failed"), /الاتصال/);
  assert.match(googleError("access_denied"), /أُلغي/);
});

test("Google's round trip in the browser returns to the production root, or to the page it left elsewhere", () => {
  assert.equal(redirectTarget({ origin: "https://web.nature-care.net", pathname: "/orders" }, true), "https://web.nature-care.net/");
  assert.equal(redirectTarget({ origin: "http://localhost:4741", pathname: "/marketer/" }, false), "http://localhost:4741/marketer/");
});

test("what she started is kept for the round trip, expires, and rejects anything malformed", () => {
  const now = 1_800_000_000_000;
  const link = encodeIntent({ purpose: "link", account: "u1", from: "account" }, now);
  assert.deepEqual(decodeIntent(link, now + 1000), { purpose: "link", account: "u1", from: "account" });
  assert.deepEqual(decodeIntent(encodeIntent({ purpose: "signin" }, now), now), { purpose: "signin" });
  assert.equal(decodeIntent(link, now + INTENT_TTL + 1), "expired");
  assert.equal(decodeIntent(JSON.stringify({ purpose: "link", at: now }), now), null);
  assert.equal(decodeIntent("{", now), null);
  assert.equal(decodeIntent(null, now), null);
});

test("the return address gives the code or the error, and is cleaned without losing deep-link parameters", () => {
  assert.deepEqual(readReturn("https://web.nature-care.net/?code=abc&club=1"), { code: "abc" });
  assert.deepEqual(readReturn("https://web.nature-care.net/?error=access_denied&error_description=Signups+not+allowed"), { error: "Signups not allowed" });
  assert.deepEqual(readReturn("https://web.nature-care.net/#error=server_error&error_description=Database+error+saving+new+user"), { error: "Database error saving new user" });
  assert.equal(readReturn("https://web.nature-care.net/?club=1"), null);
  assert.equal(cleanReturn("https://web.nature-care.net/?code=abc&club=1"), "/?club=1");
  assert.equal(cleanReturn("https://web.nature-care.net/?code=abc"), "/");
  assert.equal(cleanReturn("https://web.nature-care.net/#error=x&error_description=y"), "/");
});
