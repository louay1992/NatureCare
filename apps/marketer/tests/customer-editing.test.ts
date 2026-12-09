import assert from "node:assert/strict";
import test from "node:test";
import { checkoutCustomer, editedCustomer } from "../src/live/model.ts";
import { preservesOriginalPhone } from "../src/live/phoneEditing.ts";
import { editChanges, editDraft } from "../src/live/storefront/orderEdit.ts";

const customer = { name: " زبون قديم ", phone: "0911234567", address: " عنوان جديد ", note: " ملاحظة " };

test("an unchanged historical local or international phone survives other order edits verbatim", () => {
  for (const phone of ["0911234567", "+963911234567", "+٩٦٣ ٩١١-٢٣٤-٥٦٧", "00963 911-234-567"]) {
    assert.deepEqual(editedCustomer({ ...customer, phone }, phone), {
      name: "زبون قديم", phone, address: "عنوان جديد", note: "ملاحظة",
    });
    assert.equal(preservesOriginalPhone(phone, phone), true);
  }
  const stored = "+٩٦٣ ٩١١-٢٣٤-٥٦٧";
  assert.equal(editedCustomer({ ...customer, phone: "+963911234567" }, stored).phone, stored,
    "cleaning the same field preserves the exact saved phone in the submitted edit");
  assert.equal(editedCustomer({ ...customer, phone: "0911234567" }, stored).phone, stored,
    "local and international spelling still identify the same unchanged customer");
});

test("a different phone must use a currently allocated range, even when the saved phone is legacy", () => {
  for (const phone of ["0971234567", "0917654321", "094123456", "09412a4567"]) {
    assert.equal(preservesOriginalPhone(phone, customer.phone), false);
    assert.throws(() => editedCustomer({ ...customer, phone }, customer.phone));
  }
  assert.equal(editedCustomer({ ...customer, phone: "+963 941-234-567" }, customer.phone).phone, "0941234567");
  assert.throws(() => checkoutCustomer(customer), /بادئة/, "new orders receive no historical exception");
});

test("preserving a saved phone never skips name/address validation or accepts a damaged original", () => {
  assert.throws(() => editedCustomer({ ...customer, name: " " }, customer.phone), /اسم الزبون/);
  assert.throws(() => editedCustomer({ ...customer, address: " " }, customer.phone), /عنواناً/);
  assert.equal(editedCustomer({ ...customer, address: "" }, customer.phone, true).address, "");
  for (const phone of ["", "09112a4567", "7654321190"])
    assert.throws(() => editedCustomer({ ...customer, phone }, phone));
});

test("the edit review counts actual phone changes, not another spelling of its saved identity", () => {
  const order = { id: "old-order", order_no: 1, status: "new", customer_name: "زبون", customer_phone: "+٩٦٣ ٩١١-٢٣٤-٥٦٧",
    customer_address: "العنوان السابق", created_at: "2026-12-09T10:00:00Z", delivery_fee: 0, total: 0, assignment_reason: null, items: [] };
  const draft = editDraft(order);
  for (const phone of ["0911234567", "+963911234567"]) {
    draft.customer.phone = phone;
    assert.deepEqual(editChanges(order, draft), []);
  }
  draft.customer.address = "عنوان جديد";
  assert.deepEqual(editChanges(order, draft).map(change => change.key), ["address"]);
  draft.customer.phone = "+963941234567";
  assert.deepEqual(editChanges(order, draft).map(change => change.key), ["phone", "address"]);
});
