import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyAuthDrafts, registerFormOf, withLoginPassword, withLoginPhone, withRegisterField, withRegisterTouched, withoutPasswords,
  type AuthDrafts,
} from "../src/live/authDrafts.ts";
import { registerProblems } from "../src/live/model.ts";

// Deep-freeze so any helper that mutates its input throws in strict mode instead of passing silently.
function frozen(d: AuthDrafts): AuthDrafts {
  Object.freeze(d.register);
  return Object.freeze(d);
}

test("empty drafts: every field is empty and the sign-up form starts as RegisterScreen used to", () => {
  const d = emptyAuthDrafts();
  assert.equal(d.phone, "");
  assert.equal(d.loginPassword, "");
  assert.equal(d.register.touched, false);
  assert.deepEqual(registerFormOf(d), { name: "", phone: "", province: "", password: "", confirm: "", code: "" });
  assert.notEqual(emptyAuthDrafts(), emptyAuthDrafts(), "each auth flow starts from its own object");
});

test("the phone is shared: typed on one page, already there on the other", () => {
  const fromLogin = withLoginPhone(emptyAuthDrafts(), "0933 000 111");
  assert.equal(registerFormOf(fromLogin).phone, "0933 000 111");
  const fromRegister = withRegisterField(emptyAuthDrafts(), "phone", "0944 222 333");
  assert.equal(fromRegister.phone, "0944 222 333", "the login page reads d.phone");
  assert.equal(registerFormOf(fromRegister).phone, "0944 222 333");
});

test("sign-up-only fields stay in register and survive a round trip between the pages", () => {
  let d = withLoginPhone(emptyAuthDrafts(), "0933000111");
  d = withLoginPassword(d, "secret-login");
  d = withRegisterField(d, "name", "سلمى محمد");
  d = withRegisterField(d, "province", "p-7");
  d = withRegisterField(d, "code", "TEAM42");
  d = withRegisterTouched(d);
  assert.equal(d.phone, "0933000111");
  assert.equal(d.loginPassword, "secret-login");
  // Switching pages changes no state at all; the next render of either page reads the same object.
  const back = registerFormOf(d);
  assert.deepEqual(back, { name: "سلمى محمد", phone: "0933000111", province: "p-7", password: "", confirm: "", code: "TEAM42" });
  assert.equal(d.register.touched, true);
});

test("helpers never mutate their input and always return a new object", () => {
  const base = frozen(emptyAuthDrafts());
  const steps: AuthDrafts[] = [
    withLoginPhone(base, "1"), withLoginPassword(base, "2"), withRegisterField(base, "name", "3"),
    withRegisterField(base, "phone", "4"), withRegisterTouched(base), withoutPasswords(base),
  ];
  for (const next of steps) assert.notEqual(next, base);
  assert.deepEqual(base, emptyAuthDrafts());
  const register = withRegisterField(base, "confirm", "x");
  assert.notEqual(register.register, base.register, "the nested sign-up object is copied, not edited");
});

test("withoutPasswords clears every password and keeps everything else", () => {
  let d = withLoginPhone(emptyAuthDrafts(), "0933000111");
  d = withLoginPassword(d, "login-pass");
  d = withRegisterField(d, "name", "سلمى");
  d = withRegisterField(d, "province", "p-1");
  d = withRegisterField(d, "password", "new-pass-1");
  d = withRegisterField(d, "confirm", "new-pass-1");
  d = withRegisterField(d, "code", "TEAM42");
  d = withRegisterTouched(d);
  const clean = withoutPasswords(frozen(d));
  assert.equal(clean.loginPassword, "");
  assert.equal(clean.register.password, "");
  assert.equal(clean.register.confirm, "");
  assert.equal(clean.phone, "0933000111");
  assert.equal(clean.register.name, "سلمى");
  assert.equal(clean.register.province, "p-1");
  assert.equal(clean.register.code, "TEAM42");
  assert.equal(clean.register.touched, true);
});

test("sign-up validation reads the shared phone", () => {
  const bad = withLoginPhone(emptyAuthDrafts(), "12");
  assert.ok(registerProblems(registerFormOf(bad)).phone, "an invalid shared phone is flagged on sign-up");
  const good = withRegisterField(emptyAuthDrafts(), "phone", "0933000111");
  assert.equal(registerProblems(registerFormOf(good)).phone, undefined);
});
