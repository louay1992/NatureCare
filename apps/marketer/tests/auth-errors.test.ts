import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_CONNECTION, TOO_MANY_ATTEMPTS, WRONG_CREDENTIALS, loginError, shakesFields } from "../src/live/authErrors.ts";

// The sign-in's failures (owner's auth brief, 7 December 2026): wrong details shake the phone and password fields; a
// connection problem or the server's attempt limit says so plainly and does not blame what she typed.

test("wrong details read as the brief's sentence and shake the fields", () => {
  assert.equal(loginError("Invalid login credentials"), "رقم الموبايل أو كلمة المرور غير صحيحة.");
  assert.equal(loginError("invalid credentials", 400), WRONG_CREDENTIALS);
  assert.ok(shakesFields(loginError("Invalid login credentials")));
});

test("a lost connection asks her to try again and does not shake", () => {
  for (const message of ["TypeError: Failed to fetch", "Network request failed", "The request timed out", "AbortError: aborted"])
    assert.equal(loginError(message), "تعذّر الاتصال. أعيدي المحاولة.", message);
  assert.equal(shakesFields(NO_CONNECTION), false);
});

test("the server's attempt limit asks her to wait, by status or by message", () => {
  assert.equal(loginError("Request rate limit reached", 429), TOO_MANY_ATTEMPTS);
  assert.equal(loginError("anything", 429), TOO_MANY_ATTEMPTS);
  assert.equal(loginError("Too many requests"), TOO_MANY_ATTEMPTS);
  assert.equal(shakesFields(TOO_MANY_ATTEMPTS), false);
});

test("any other message is passed on as it is", () => {
  assert.equal(loginError("حسابك موقوف."), "حسابك موقوف.");
});
