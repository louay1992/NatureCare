import { test } from "node:test";
import assert from "node:assert/strict";
import { CONNECTION_MESSAGE, CREDENTIALS_MESSAGE, TOO_MANY_ATTEMPTS, loginError, shakesFields } from "../src/live/authErrors.ts";

// The sign-in's failures (owner's auth brief, 7 December 2026): wrong details shake the phone and password fields; a
// connection problem or the server's attempt limit says so plainly and does not blame what she typed.

test("wrong details read as the brief's sentence and shake the fields", () => {
  assert.equal(loginError("Invalid login credentials"), "رقم الموبايل أو كلمة المرور غير صحيحة.");
  assert.equal(loginError({ message: "invalid credentials", status: 400 }), CREDENTIALS_MESSAGE);
  assert.ok(shakesFields(loginError("Invalid login credentials")));
});

test("a lost connection says so and does not shake", () => {
  for (const message of ["TypeError: Failed to fetch", "Network request failed", "The request timed out", "AbortError: aborted"])
    assert.equal(loginError(message), CONNECTION_MESSAGE, message);
  assert.equal(shakesFields(CONNECTION_MESSAGE), false);
});

test("the server's attempt limit asks her to wait, by status or by message", () => {
  assert.equal(loginError({ message: "Request rate limit reached", status: 429 }), TOO_MANY_ATTEMPTS);
  assert.equal(loginError({ message: "anything", status: 429 }), TOO_MANY_ATTEMPTS);
  assert.equal(loginError("Too many requests"), TOO_MANY_ATTEMPTS);
  assert.equal(shakesFields(TOO_MANY_ATTEMPTS), false);
});

test("an Arabic message is passed on as it is", () => {
  assert.equal(loginError("حسابك موقوف."), "حسابك موقوف.");
});
