// What the app says while it is shut: why the work stopped, why a sign-in failed, and what leaving the account clears from the phone.
import assert from "node:assert/strict";
import test from "node:test";
import { entryProblem, leaves, loginProblem, stopOf, worthAsking } from "../src/domain/entry.ts";

test("every stop says what happened, what stays and one useful act", () => {
  const ended = stopOf({ stopped: { reason: "expired", valid_until: "2026-12-26" } });
  assert.equal(ended.title, "انتهى اشتراك الشركة");
  assert.equal(ended.tone, "stop");
  assert.equal(ended.when, "انتهى في 26 كانون الأول");
  assert.equal(ended.act, "تحقّق الآن");
  const soon = stopOf({ stopped: { reason: "upcoming", valid_until: "2027-01-31" } });
  assert.equal(soon.title, "لم يبدأ اشتراك الشركة بعد");
  // The date that comes is when it ends, not when it begins: it is not shown as the day it begins.
  assert.equal(soon.when, undefined);
  assert.equal(stopOf({ stopped: { reason: "maintenance" } }).tone, "wait");
  const again = stopOf({ stopped: { reason: "session_refresh" } });
  assert.equal(again.enter, true);
  assert.equal(again.act, "ادخل بكلمة المرور");
});

test("a gate of the phone itself has its own words, and never promises what the phone no longer holds", () => {
  assert.equal(stopOf({ gate: "expired" }).title, "انتهى اشتراك الشركة");
  assert.equal(stopOf({ gate: "offline", kept: true }).title, "4 ساعات بلا اتصال");
  assert.equal(stopOf({ gate: "offline", kept: false }).title, "لا يوجد اتصال بالإنترنت");
  assert.equal(stopOf({ gate: "access" }).tone, "stop");
  assert.equal(stopOf({ gate: "unavailable" }).act, "أعد التحميل");
  assert.equal(stopOf({ gate: "unavailable" }).tone, "off");
});

test("a sign-in that failed says which of four things happened", () => {
  assert.equal(loginProblem({ code: "invalid_credentials", status: 400 }, true), "cred");
  assert.equal(loginProblem(new Error("anything"), false), "net");
  assert.equal(loginProblem({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 }, true), "cut");
  assert.equal(loginProblem({ name: "AuthRetryableFetchError", message: "", status: 503 }, true), "srv");
  assert.equal(loginProblem({ status: 429, code: "over_request_rate_limit" }, true), "srv");
  // What nobody knows is not blamed on his password.
  assert.equal(loginProblem(new Error("boom"), true), "srv");
  assert.equal(entryProblem.cred.tone, "bad");
  assert.equal(entryProblem.net.tone, "warn");
  for (const p of Object.values(entryProblem)) assert.ok(p.title && p.text && p.icon);
});

test("leaving the account names what the phone loses, and nothing that is not there", () => {
  const all = leaves({ bags: 2, notes: 1, settings: 3, cart: 4 });
  assert.deepEqual(all.map((x) => x.title), ["علامات تجهيز كيسين", "ملاحظة لم تُحفظ", "3 تغييرات في الإعدادات لم تُحفظ", "سلة بيع مفتوحة، 4 قطع", "نسخة الطلبات للقراءة دون اتصال", "الدخول بالبصمة وربط الإشعارات"]);
  assert.equal(leaves({ bags: 0, notes: 0, settings: 0, cart: 0 }).length, 2);
});

test("an update asks only where nothing is interrupted", () => {
  const calm = { inRound: 0, locked: false, signedIn: true, gate: false, window: false };
  assert.equal(worthAsking(calm), true);
  assert.equal(worthAsking({ ...calm, inRound: 1 }), false);
  assert.equal(worthAsking({ ...calm, locked: true }), false);
  assert.equal(worthAsking({ ...calm, signedIn: false }), false);
  assert.equal(worthAsking({ ...calm, gate: true }), false);
  assert.equal(worthAsking({ ...calm, window: true }), false);
});
