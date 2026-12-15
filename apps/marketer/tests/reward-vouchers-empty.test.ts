import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prizeVouchersEmptyText } from "../src/live/plus/rewardVoucherModel.ts";

// NC355-22: at checkout her supervisor's voucher can be selectable while no prize voucher is. The empty line under the
// prize list must speak of prize vouchers only, so it never says that no voucher exists beside a selectable one.
test("the empty checkout line names prize vouchers only, so it cannot contradict a selectable supervisor voucher", () => {
  for (const channel of ["customer", "personal"] as const) {
    const text = prizeVouchersEmptyText(channel);
    assert.match(text, /قسيمة جائزة/);
    assert.doesNotMatch(text, /^لا توجد قسيمة فعالة/);
  }
  assert.equal(prizeVouchersEmptyText(undefined), "تظهر قسائم القرص والنشاط الشهري ومتجر النقاط هنا.");
});

test("the prize voucher list shows that line, not its own wording", () => {
  const source = readFileSync(new URL("../src/live/plus/RewardVouchers.tsx", import.meta.url), "utf8");
  assert.match(source, /prizeVouchersEmptyText\(channel\)/);
  assert.doesNotMatch(source, /لا توجد قسيمة فعالة/);
});
