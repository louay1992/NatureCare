import assert from "node:assert/strict";
import test from "node:test";
import { googleError } from "../src/live/googleErrors.ts";

test("Google answers become Arabic guidance; an unlinked account is told to link it from «حسابي»", () => {
  assert.match(googleError("Signups not allowed for this instance"), /غير مربوط[\s\S]*«حسابي»/);
  assert.match(googleError("Identity is already linked to another user"), /مربوط بحساب آخر/);
  assert.match(googleError("Manual linking is disabled"), /غير مفعّل/);
  assert.match(googleError("Network request failed"), /الاتصال/);
  assert.match(googleError("Database error saving new user"), /المسوّقات المعتمدات/);
  assert.match(googleError("google_marketers_only"), /طلبها قيد المراجعة/);
  assert.match(googleError("google_link_session_changed"), /تغيّرت جلسة الدخول/);
  assert.match(googleError("something else"), /أعيدي المحاولة/);
});

test("the supervisor app speaks of her team account, never of a marketer account (NC355-GOOGLE-01)", () => {
  const unlinked = googleError("Signups not allowed for this instance", true);
  assert.match(unlinked, /غير مربوط بحساب مشرفة[\s\S]*«حسابي»/);
  assert.doesNotMatch(unlinked, /مسوّقة/);
  const refused = googleError("google_marketers_only", true);
  assert.match(refused, /مشرفات الفرق الفعّالة/);
  assert.doesNotMatch(refused, /المسوّقات/);
  assert.match(googleError("Database error saving new user", true), /مشرفات الفرق الفعّالة/);
  // The marketer wording stays as it was.
  assert.match(googleError("google_marketers_only", false), /طلبها قيد المراجعة/);
  assert.match(googleError("Identity is already linked to another user", true), /مربوط بحساب آخر/);
});
