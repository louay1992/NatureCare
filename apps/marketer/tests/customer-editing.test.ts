import assert from "node:assert/strict";
import test from "node:test";
import { checkoutCustomer, editedCustomer } from "../src/live/model.ts";
import { phoneCopyText, preservesOriginalPhone } from "../src/live/phoneEditing.ts";
import { validateSyrianMobile } from "../src/live/syrianMobile.ts";
import { editChanges, editDraft, undoEdit } from "../src/live/storefront/orderEdit.ts";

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

const savedOrder = (phone: string) => ({ id: "legacy-copy-order", order_no: 2, status: "new", customer_name: "زبون قديم",
  customer_phone: phone, customer_address: "العنوان السابق", created_at: "2026-12-09T10:00:00Z", delivery_fee: 0,
  total: 0, assignment_reason: null, items: [] });

test("a stored legacy spelling opens as re-pasteable text for native copy, while an unchanged edit saves its original", () => {
  for (const original of ["00963941234567", "00963 941-234-567", "963941234567", "941234567", "\u200f٠٠٩٦٣ ٩٤١-٢٣٤-٥٦٧\u200e"]) {
    const order = savedOrder(original);
    const draft = editDraft(order);
    assert.equal(draft.customer.phone, "+963941234567", "the actual TextInput value is clean; Android needs no custom clipboard hook");
    assert.equal(validateSyrianMobile(draft.customer.phone).valid, true, "native long-press copy can be pasted into a new field");
    assert.equal(phoneCopyText(draft.customer.phone, { start: 0, end: draft.customer.phone.length }), draft.customer.phone,
      "browser copy agrees with the native input's text");
    assert.deepEqual(editChanges(order, draft), [], "showing the usable spelling does not create an edit");
    draft.customer.address = "عنوان جديد";
    assert.equal(editedCustomer(draft.customer, original).phone, original, "the historical stored spelling is kept verbatim");
    assert.deepEqual(editChanges(order, draft).map(change => change.key), ["address"]);
    assert.equal(validateSyrianMobile(original).valid, false, "the new-number parser still refuses the old spelling");
  }
});

test("undoing, discarding and reopening a legacy phone edit restore the re-pasteable value without relaxing changed phones", () => {
  const original = "00963 911-234-567";
  const order = savedOrder(original);
  const draft = editDraft(order);
  assert.equal(draft.customer.phone, "+963911234567");
  assert.equal(editedCustomer(draft.customer, original).phone, original);
  assert.equal(validateSyrianMobile(draft.customer.phone).valid, false, "new accounts/orders keep the current allocation policy");
  assert.equal(validateSyrianMobile(draft.customer.phone, { allowLegacyPrefix: true }).valid, true, "the copied identity still works for login/reset");
  for (const changed of ["0917654321", "0971234567", "00963941234567", "09412a4567"]) {
    draft.customer.phone = changed;
    assert.throws(() => editedCustomer(draft.customer, original), `a changed phone stays strict: ${changed}`);
  }
  const replacement = "+٩٦٣ ٩٤١-٢٣٤-٥٦٧";
  draft.customer.phone = replacement;
  assert.equal(editedCustomer(draft.customer, original).phone, "0941234567");
  assert.equal(draft.customer.phone, replacement, "validation does not rewrite typing or move its caret");
  assert.deepEqual(editChanges(order, draft).map(change => change.key), ["phone"]);
  const undone = undoEdit(order, draft, "phone");
  assert.equal(undone.customer.phone, "+963911234567", "undo uses the same initialization as opening the sheet");
  assert.deepEqual(editChanges(order, undone), []);
  assert.equal(editDraft(order).customer.phone, undone.customer.phone, "discard and reopen use the same draft factory");
  assert.equal(editedCustomer(undone.customer, original).phone, original);
});

test("initializing an edit retains ordinary input forms and leaves damaged historical values available to correct", () => {
  assert.equal(editDraft(savedOrder("٠٩٤١٢٣٤٥٦٧")).customer.phone, "0941234567");
  assert.equal(editDraft(savedOrder("+٩٦٣ ٩٤١-٢٣٤-٥٦٧")).customer.phone, "+963941234567");
  for (const original of ["00963941a34567", "7654321490", "963941234567+"]) {
    const draft = editDraft(savedOrder(original));
    assert.equal(draft.customer.phone, original, "no letter removal, prefix guessing or digit reversal");
    assert.throws(() => editedCustomer(draft.customer, original));
  }
});
