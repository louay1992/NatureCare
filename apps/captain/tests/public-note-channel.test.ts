import { test } from "node:test";
import assert from "node:assert/strict";
import { addressClosedAttempt, customerReadsNote } from "../src/domain/operations34.ts";

// Only the customer's own app reads public_note (customer_order_view). On any other order the captain is never asked
// for a note «يراها الزبون», and none is sent with the closed address.
test("the note the customer reads belongs to orders from her own app only", () => {
  assert.equal(customerReadsNote({ entry_channel: "customer" }), true);
  for (const entry_channel of ["marketer", "supervisor", null, undefined]) assert.equal(customerReadsNote({ entry_channel }), false);
});

test("a closed address sends her note only on her own app's order, and only when it changed", () => {
  const mine = { entry_channel: "customer", public_note: "أعود بعد العصر" };
  assert.deepEqual(addressClosedAttempt(mine, "أعود الساعة الخامسة"), { result: "address_closed", publicNote: "أعود الساعة الخامسة" });
  assert.deepEqual(addressClosedAttempt(mine, " أعود بعد العصر "), { result: "address_closed", publicNote: undefined });
  assert.deepEqual(addressClosedAttempt({ entry_channel: "customer", public_note: "قديمة" }, "  "), { result: "address_closed", publicNote: "" });
  for (const entry_channel of ["marketer", null, undefined])
    assert.deepEqual(addressClosedAttempt({ entry_channel, public_note: null }, "وصلت ولم أجد أحداً"), { result: "address_closed", publicNote: undefined });
});
