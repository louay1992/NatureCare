import test from "node:test";
import assert from "node:assert/strict";
import { changeRegistrationKind, emptyAuthDrafts, registerFormOf, registerRequestFor } from "../src/live/authDrafts.ts";
import { draftOf, readDraft, withSavedDraft } from "../src/live/web/registerDraft.ts";
import { sellerStorage, supervisorWorkspace } from "../src/live/web/salesAccess.ts";
import { sellerWorkspace, saleRpc } from "../src/live/supervisor/storefront.ts";
import { googleError } from "../src/live/googleErrors.ts";

test("the web selects a workspace from the profile only", () => {
  for (const role of [undefined, "marketer", "deputy", "manager", "other"]) {
    assert.equal(supervisorWorkspace(false, true, role), false);
  }
  assert.equal(supervisorWorkspace(false, false, "supervisor"), false);
  assert.equal(supervisorWorkspace(true, false, "marketer"), true); // the native guard refuses the wrong account
  const webSupervisor = supervisorWorkspace(false, true, "supervisor");
  assert.ok(webSupervisor);
  for (const state of ["pending", "none", "rejected"]) {
    assert.equal(sellerWorkspace(webSupervisor, { role: "supervisor", membership: "approved", supervision: { state } }), false);
  }
  const active = { role: "supervisor", supervision: { state: "active", teams: [{ id: "team-1" }] } };
  assert.ok(sellerWorkspace(webSupervisor, active));
  assert.equal(sellerWorkspace(webSupervisor, { ...active, must_change_password: true }), false);
  assert.equal(saleRpc(webSupervisor, false).submit, "supervisor_submit_sale");
  assert.equal(sellerStorage("u1", false), "u1");
  assert.notEqual(sellerStorage("u1", true), sellerStorage("u1", false));
  assert.match(googleError("signup disabled", "web"), /NatureCare/);
});

test("supervisor reloads restore bounded public fields and switching kind clears both codes", () => {
  const values = { name: "ليلى", phone: "0932345678", province: "p1", code: "M1234567", teamName: "فريقي", teamCode: "001234" };
  const draft = draftOf({ ...values, kind: "supervisor", password: "secret", confirm: "secret", otp_ticket: "ticket", request: "id" });
  assert.deepEqual(draft, { ...values, kind: "supervisor" });
  const auth = withSavedDraft(emptyAuthDrafts(), readDraft(JSON.stringify(draft)));
  assert.deepEqual(registerFormOf(auth), { ...values, password: "", confirm: "" });
  const next = changeRegistrationKind(auth);
  assert.deepEqual(registerFormOf(next), { name: values.name, phone: values.phone, province: "p1", password: "", confirm: "", code: "" });
  assert.equal(next.register.touched, false);
  const common = { ...registerFormOf(next), withGoogle: false };
  const first = registerRequestFor(null, common, () => "one");
  assert.equal(registerRequestFor(first, { ...common, ...values }, () => "two").id, "two");
});
