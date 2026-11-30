import { test } from "node:test";
import assert from "node:assert/strict";
import { inventoryDate, invoicePayload, selfInvoiceReference, selfInvoiceSource } from "../src/domain/inventory.ts";

const draft = {
  id: "0a1b2c3d-4e5f-4789-abcd-ef0123456789",
  reference: "",
  source: "",
  receivedOn: "",
  note: "",
  items: [{ id: "p1", name: "منتج", code: "", quantity: "3" }],
};

test("a self invoice fills reference, source and date from the draft", () => {
  const p = invoicePayload(draft, "w1");
  assert.equal(p.p_reference, "ذاتية-0A1B2C3D");
  assert.equal(p.p_reference, selfInvoiceReference(draft.id));
  assert.equal(p.p_source, selfInvoiceSource);
  assert.equal(p.p_received_on, inventoryDate());
  assert.deepEqual(p.p_items, [{ product_id: "p1", qty: 3 }]);
  // A retry of the same draft is the same invoice.
  assert.deepEqual(invoicePayload(draft, "w1"), p);
});

test("an older draft keeps what the captain typed", () => {
  const p = invoicePayload({ ...draft, reference: "CAP-42", source: "مورد", receivedOn: "2026-11-01" }, "w1");
  assert.equal(p.p_reference, "CAP-42");
  assert.equal(p.p_source, "مورد");
  assert.equal(p.p_received_on, "2026-11-01");
});

test("an invoice still needs products", () => {
  assert.throws(() => invoicePayload({ ...draft, items: [] }, "w1"), /منتج واحد/);
});
