import assert from "node:assert/strict";
import test from "node:test";
import { authPageHref, draftOf, readDraft, readsRegister, withSavedDraft } from "../src/live/web/registerDraft.ts";
import { emptyAuthDrafts, registerFormOf } from "../src/live/authDrafts.ts";
import { routeHref } from "../src/live/web/routes.ts";

test("the address names the registration page and loses it when she goes back to sign-in", () => {
  assert.equal(authPageHref("https://web.nature-care.net/", true), "/?auth=register");
  assert.equal(authPageHref("https://web.nature-care.net/?auth=register", false), "/");
  assert.equal(authPageHref("https://web.nature-care.net/?x=1#top", true), "/?x=1&auth=register#top");
  assert.ok(readsRegister("?auth=register"));
  assert.ok(!readsRegister("?auth=login"));
  assert.ok(!readsRegister(""));
});

test("the draft keeps the fields that are not secret, never the passwords", () => {
  const draft = draftOf({ name: "سلمى", phone: "0912345678", province: "pr1", code: "TEAM", password: "secret1", confirm: "secret1" });
  assert.deepEqual(draft, { name: "سلمى", phone: "0912345678", province: "pr1", code: "TEAM" });
  assert.ok(!JSON.stringify(draft).includes("secret1"));
});

test("a stored draft is read back only when it is a draft", () => {
  assert.deepEqual(readDraft(JSON.stringify({ name: "سلمى", code: 7 })), { name: "سلمى", phone: "", province: "", code: "" });
  assert.equal(readDraft("not json"), null);
  assert.equal(readDraft(JSON.stringify({})), null);
  assert.equal(readDraft(null), null);
  assert.equal(readDraft(JSON.stringify({ name: "x".repeat(500) }))?.name.length, 120);
});

test("once signed in, the shell's address drops the registration page", () => {
  assert.equal(routeHref("https://web.nature-care.net/?auth=register", { tab: "orders", productsView: "home", layers: [] }), "/?s=orders");
});

test("a reload seeds the auth pages' drafts: the shared phone and the sign-up fields, never a password", () => {
  const seeded = withSavedDraft(emptyAuthDrafts(), { name: "سلمى", phone: "0933000111", province: "pr2", code: "DAM2026" });
  assert.deepEqual(registerFormOf(seeded), { name: "سلمى", phone: "0933000111", province: "pr2", password: "", confirm: "", code: "DAM2026" });
  assert.equal(seeded.loginPassword, "");
  assert.equal(seeded.register.touched, false);
  assert.deepEqual(withSavedDraft(emptyAuthDrafts(), null), emptyAuthDrafts());
});
