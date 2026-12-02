import assert from "node:assert/strict";
import test from "node:test";
import { googleError } from "../src/live/googleErrors.ts";

test("Google answers become Arabic guidance; an unlinked account is told to link it from «حسابي»", () => {
  assert.match(googleError("Signups not allowed for this instance"), /غير مربوط[\s\S]*«حسابي»/);
  assert.match(googleError("Identity is already linked to another user"), /مربوط بحساب آخر/);
  assert.match(googleError("Manual linking is disabled"), /غير مفعّل/);
  assert.match(googleError("Network request failed"), /الاتصال/);
  // The server guard refuses Google for accounts that are not approved marketers (staff or owner mailboxes).
  assert.match(googleError("Database error saving new user"), /المسوّقات المعتمدة/);
  assert.match(googleError("google_marketers_only"), /المسوّقات المعتمدة/);
  assert.match(googleError("something else"), /أعيدي المحاولة/);
});
