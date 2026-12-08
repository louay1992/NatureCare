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
test("the web app's failures speak of the browser and the home screen, never of the phone's settings", () => {
  // The texts web/webPush.ts throws.
  assert.match(notificationProblem(new Error("رفض المتصفح إذن الإشعارات")), /المتصفح/);
  assert.doesNotMatch(notificationProblem(new Error("رفض المتصفح إذن الإشعارات")), /الهاتف/);
  assert.match(notificationProblem(new Error("لم يُمنح إذن الإشعارات")), /السماح/);
  assert.match(notificationProblem(new Error("أضيفي التطبيق إلى الشاشة الرئيسية أولاً")), /الشاشة الرئيسية/);
  assert.match(notificationProblem(new Error("المتصفح لا يدعم الإشعارات")), /لا يدعم/);
  assert.match(notificationProblem(new Error("تعذّر تجهيز الإشعارات في هذا المتصفح")), /المتصفح/);
  assert.match(notificationProblem(new Error("تعذّر الاتصال لحفظ الإشعارات")), /الإنترنت/);
  assert.match(notificationProblem(new Error("اشتراك الإشعارات مرتبط بحساب آخر على هذا المتصفح")), /حساب آخر/);
});

test("in the home-screen app the web's permission texts speak of the device, not a browser", () => {
  const iphone = { here: "هذا iPhone", asker: "iPhone" };
  assert.match(notificationProblem(new Error("لم يُمنح إذن الإشعارات"), iphone), /سؤال iPhone/);
  assert.doesNotMatch(notificationProblem(new Error("لم يُمنح إذن الإشعارات"), iphone), /المتصفح/);
  assert.match(notificationProblem(new Error("رفض المتصفح إذن الإشعارات"), iphone), /على هذا iPhone/);
  assert.doesNotMatch(notificationProblem(new Error("رفض المتصفح إذن الإشعارات"), iphone), /المتصفح/);
  assert.match(notificationProblem(new Error("لم يُمنح إذن الإشعارات")), /سؤال المتصفح/, "a tab keeps the browser");
});
