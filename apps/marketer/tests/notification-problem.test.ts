import { test } from "node:test";
import assert from "node:assert/strict";
import { notificationProblem } from "../src/live/notificationProblem.ts";

test("native drawing failures never disclose an exception or resource identifier in the account screen", () => {
  const seen = new Error("Call to function 'MarketerTracking.clear' has been rejected. Caused by: android.content.res.Resources$NotFoundException: Drawable net.naturecare.marketer:drawable/nc_state_new with resource ID #0x7f080125");
  assert.equal(notificationProblem(seen), "تعذّر تحديث إشعارات الطلبات. حاولي مجدداً.");
  assert.equal(notificationProblem(null), notificationProblem(seen));
});
test("notification failures give actionable permission, connection and account guidance", () => {
  assert.match(notificationProblem(new Error("permission denied")), /إعدادات الهاتف/);
  assert.match(notificationProblem(new Error("Network request failed")), /الإنترنت/);
  assert.match(notificationProblem(new Error("تغيّر الحساب أثناء الربط.")), /تسجيل الدخول/);
});
