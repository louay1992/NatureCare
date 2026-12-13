import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { chooseStore, createSealedVault, criticalEntry, legacyEntries, memoryStore, migrateLegacy, openOrForget, retryWhenConnectionLost, type SealedStore } from "../src/live/vaultCore.ts";
import { CONNECTION_MESSAGE, CREDENTIALS_MESSAGE, GENERAL_MESSAGE, SESSION_ENDED_MESSAGE, loginError, sessionError } from "../src/live/authErrors.ts";
import { cleanReturn, decodeIntent, encodeIntent, googleWebOffered, INTENT_KEY, INTENT_TTL, readReturn, redirectTarget, takeIntent } from "../src/live/googleWeb.ts";
import { keepsSnapshot, refreshFailed, refreshResult } from "../src/live/authStatus.ts";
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

// Review round: the connection WebKit drops after a home-screen app resumes, a browser that refuses storage, the
// earlier vault's entries re-sealed when its key is still in this tab, and a failed «تحديث الحالة».

test("a vault transaction on a connection the browser closed reopens once and succeeds", async () => {
  let resets = 0, calls = 0;
  const value = await retryWhenConnectionLost(async () => {
    calls++;
    if (calls === 1) throw new DOMException("Connection to Indexed Database server lost. Refresh the page to try again", "UnknownError");
    return "read";
  }, () => { resets++; });
  assert.equal(value, "read");
  assert.equal(resets, 1);
  assert.equal(calls, 2);
  for (const name of ["InvalidStateError", "TransactionInactiveError"]) {
    let tries = 0;
    assert.equal(await retryWhenConnectionLost(async () => { if (!tries++) throw new DOMException("closing", name); return 1; }, () => {}), 1);
  }
});

test("other vault failures are not retried, and a second loss is reported", async () => {
  let calls = 0;
  await assert.rejects(retryWhenConnectionLost(async () => { calls++; throw new DOMException("quota", "QuotaExceededError"); }, () => {}), /quota/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(retryWhenConnectionLost(async () => { calls++; throw new DOMException("lost", "UnknownError"); }, () => {}), /lost/);
  assert.equal(calls, 2);
});

test("a browser that refuses IndexedDB keeps the vault in memory and says so", async () => {
  const refused = await chooseStore(() => { throw new DOMException("The operation is insecure.", "SecurityError"); }, subtle);
  assert.equal(refused.ephemeral, true);
  const vault = createSealedVault(refused.store, subtle, random);
  await vault.set("a", 1);
  assert.equal(await vault.get("a"), 1);
  const durable = memoryStore(subtle);
  const chosen = await chooseStore(() => durable, subtle);
  assert.equal(chosen.ephemeral, false);
  assert.equal(chosen.store, durable);
});

test("what she started with Google is read and removed safely, even when the browser refuses storage", () => {
  const now = 1_800_000_000_000;
  const deny = () => { throw new DOMException("insecure", "SecurityError"); };
  assert.equal(takeIntent(() => ({ getItem: deny, removeItem: deny }), now), null);
  assert.equal(takeIntent(deny, now), null);
  const saved = new Map([[INTENT_KEY, encodeIntent({ purpose: "signin" }, now)]]);
  const storage = { getItem: (k: string) => saved.get(k) ?? null, removeItem: (k: string) => { saved.delete(k); } };
  assert.deepEqual(takeIntent(() => storage, now), { purpose: "signin" });
  assert.equal(saved.size, 0, "read once");
  assert.equal(takeIntent(() => storage, now), null);
});

// expo-crypto's web build (the earlier vault): AES-GCM, a 12-byte nonce, then ciphertext and tag, base64, no AAD.
async function legacySeal(hex: string, value: unknown) {
  const key = await subtle.importKey("raw", Buffer.from(hex, "hex"), "AES-GCM", false, ["encrypt"]);
  const iv = random(new Uint8Array(12));
  const sealedBytes = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(JSON.stringify(value))));
  return Buffer.concat([Buffer.from(iv), Buffer.from(sealedBytes)]).toString("base64");
}

test("the earlier vault's entries are re-sealed while its key is still in this tab; only unreadable ones are lost", async () => {
  const hex = Buffer.from(random(new Uint8Array(32))).toString("hex");
  const legacy = new Map<string, string>([
    ["outbox.u1", await legacySeal(hex, { key: "outbox.u1", value: [{ id: "o1" }] })],
    ["send.u1", await legacySeal(hex, { key: "other", value: 1 })],
    ["prefs.u1", "bm90IHNlYWxlZA=="],
  ]);
  const store = memoryStore(subtle);
  const vault = createSealedVault(store, subtle, random);
  const lost = await migrateLegacy(legacy, hex, subtle, (name, value) => vault.set(name, value));
  assert.deepEqual(lost.sort(), ["prefs.u1", "send.u1"]);
  assert.deepEqual(await vault.get("outbox.u1"), [{ id: "o1" }]);
  assert.deepEqual(await migrateLegacy(new Map([["a", "x"]]), null, subtle, async () => {}), ["a"], "no key: nothing can be opened");
  assert.deepEqual(await migrateLegacy(new Map([["a", "x"]]), "zz", subtle, async () => {}), ["a"], "a damaged key opens nothing");
});

test("only order and money drafts count as a loss worth telling", () => {
  assert.equal(criticalEntry("outbox.u1"), "outbox");
  assert.equal(criticalEntry("send.u1"), "send");
  assert.equal(criticalEntry("draft.u1"), "draft");
  assert.equal(criticalEntry("invest.draft.u1.transfer"), "invest");
  assert.equal(criticalEntry("supervisor-money.u1"), "supervisor-money", "an unconfirmed reward or voucher (NC355-99)");
  assert.equal(criticalEntry("supervisor.u1"), null, "her team and «إخفاء المبالغ» are preferences");
  assert.equal(criticalEntry("prefs.u1"), null);
  assert.equal(criticalEntry("appearance.u1"), null);
});

test("an entry that cannot be opened is reported by its name before it is forgotten", async () => {
  const reported: string[] = [];
  const old = memoryStore(subtle);
  await createSealedVault(old, subtle, random).set("outbox.u1", [1]);
  const fresh = memoryStore(subtle);
  fresh.entries.set("outbox.u1", old.entries.get("outbox.u1"));
  const vault = createSealedVault(fresh, subtle, random, (name) => reported.push(name));
  assert.equal(await vault.get("outbox.u1"), null);
  assert.deepEqual(reported, ["outbox.u1"]);
});

test("a failed «تحديث الحالة» keeps the screen and says when the last good check was", () => {
  const at = Date.parse("2026-12-07T09:05:00Z");
  assert.equal(refreshResult("pending", true), "جارٍ التحقق من حالة طلبك…");
  assert.equal(refreshResult("pending", false), "");
  assert.match(refreshResult("pending", false, at), /^لا يزال طلبك قيد المراجعة · آخر تحقق \d{2}\u2060?:\u2060?\d{2}$/u);
  assert.match(refreshResult("pending", false, at, at + 60_000, at), /^تعذّر التحقق الآن · آخر تحقق ناجح \d{2}\u2060?:\u2060?\d{2}$/u);
  assert.equal(refreshResult("pending", false, undefined, at + 60_000), "تعذّر التحقق الآن. تحققي من الإنترنت وأعيدي المحاولة.");
  // A later success wins over an earlier failure.
  assert.match(refreshResult("pending", false, at + 120_000, at + 60_000, at + 120_000), /^لا يزال طلبك قيد المراجعة/);
  assert.equal(refreshFailed(at + 120_000, at + 60_000), false);
  assert.equal(refreshFailed(at, at + 60_000), true);
  assert.equal(refreshFailed(undefined, at), true);
  assert.equal(refreshFailed(at, undefined), false);
});

test("a refresh that cannot reach the server keeps what she already sees; a definitive answer does not", () => {
  assert.equal(keepsSnapshot({ connection: true, definitive: false }), true);
  assert.equal(keepsSnapshot({ connection: false, definitive: false }), true);
  assert.equal(keepsSnapshot({ connection: false, definitive: true }), false);
  assert.equal(keepsSnapshot(Error("anything")), true);
});

test("Google in the browser waits for the owner's redirect switch; the phone never does", () => {
  assert.equal(googleWebOffered({ marketerWeb: true, redirectAllowed: false }), false);
  assert.equal(googleWebOffered({ marketerWeb: true, redirectAllowed: true }), true);
  assert.equal(googleWebOffered({ marketerWeb: false, redirectAllowed: false }), true, "the phone and previews keep their flow");
  assert.match(googleError("google_storage_blocked"), /يمنع حفظ/);
});
