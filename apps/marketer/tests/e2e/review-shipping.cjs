// Shipping orders in the marketer app against synthetic data only (stage, notice photo, share, the plain returned outcome).
// REVIEW_SHIPPING=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
const path = require("node:path");
const fs = require("node:fs");

function createShippingFixture(orders) {
  const base = orders[0];
  const ship = (id, no, name, stage, extra = {}) => ({ ...base, id, order_no: no, customer_name: name, customer_phone: "0933444555",
    customer_address: "حلب، الشهباء، شارع الجامعة", status: stage === "return_received" ? "cancelled" : stage === "delivered_by_carrier" ? "delivered" : "in_delivery", ...extra });
  orders.unshift(ship("00000000-0000-4000-8000-000000000210", 201, "سلمى الحلبي", "in_transit"), ship("00000000-0000-4000-8000-000000000220", 202, "هبة يوسف", "return_received"), ship("00000000-0000-4000-8000-000000000230", 203, "مها خليل", "awaiting_confirmation", { status: "assigned" }), ship("00000000-0000-4000-8000-000000000240", 204, "رهف ديب", "in_transit"));
  const rows = [
    { order_id: "00000000-0000-4000-8000-000000000210", stage: "in_transit", company: "زاجل للشحن", waybill_no: "ZJ-5530012", has_notice: true, update_pending: false, returned_unclaimed: false, reassigned: false },
    { order_id: "00000000-0000-4000-8000-000000000220", stage: "return_received", company: "زاجل للشحن", waybill_no: "ZJ-5530044", has_notice: true, update_pending: false, returned_unclaimed: true, reassigned: false },
    { order_id: "00000000-0000-4000-8000-000000000230", stage: "awaiting_confirmation", company: "زاجل للشحن", waybill_no: null, has_notice: false, update_pending: false, returned_unclaimed: false, reassigned: false },
    { order_id: "00000000-0000-4000-8000-000000000240", stage: "in_transit", company: "زاجل للشحن", waybill_no: "ZJ-5530099", has_notice: false, update_pending: true, returned_unclaimed: false, reassigned: false },
  ];
  const notice = (id) => { const r = rows.find((x) => x.order_id === id); return { order_id: id, stage: r.stage, company: r.company, waybill_no: r.waybill_no,
    tracking_url: r.waybill_no ? "https://zajil.example/t/" + r.waybill_no : null, update_pending: r.update_pending, reassigned_from: false, returned_unclaimed: r.returned_unclaimed,
    receipts: r.has_notice ? [{ id: "rc-" + id, kind: "handoff", bucket: "shipping-receipts", path: id + "/rc.jpg", created_at: new Date().toISOString() }] : [] }; };
  return {
    route(r, u, j) {
      if (u.pathname.endsWith("/marketer_shipping_orders")) { j(rows); return true; }
      if (u.pathname.endsWith("/marketer_shipping_notice")) { j(notice(JSON.parse(r.request().postData() || "{}").p_order)); return true; }
      if (u.pathname.includes("/storage/v1/object/sign/shipping-receipts/") && r.request().method() === "POST") { j({ signedURL: "/object/sign/shipping-receipts/x.jpg?token=t" }); return true; }
            if (u.pathname.includes("/storage/v1/object/") && u.pathname.includes("shipping-receipts")) {
        r.fulfill({ path: process.env.NOTICE_JPG || path.join(__dirname, "../../assets/marketer-icon.png"), contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" } }); return true; }
      return false;
    },
  };
}

async function runShippingReview({ page, shot }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await page.waitForTimeout(900);
  await shot("m-01-orders-with-shipping");
  const open = async (name) => { await page.getByText(name, { exact: true }).filter({ visible: true }).first().click(); await page.waitForTimeout(900); };
  await open("سلمى الحلبي"); await shot("m-02-shipping-details");
  for (let i = 0; i < 3; i++) { await page.mouse.move(195, 500); await page.mouse.wheel(0, 500); await page.waitForTimeout(300); }
  await shot("m-03-shipping-notice");
  const share = page.getByRole("button", { name: /شارك مع الزبون/ }).filter({ visible: true });
  if (await share.count()) { await share.first().click(); await page.waitForTimeout(700); await shot("m-04-share"); await page.keyboard.press("Escape"); }
  const back = async () => { await page.getByRole("button", { name: /رجوع|عودة/ }).filter({ visible: true }).first().click().catch(() => page.goBack()); await page.waitForTimeout(700); };
  await back();
  await open("هبة يوسف"); await shot("m-05-returned-unclaimed");
  await back();
  await open("رهف ديب"); await page.mouse.move(195, 500); await page.mouse.wheel(0, 330); await page.waitForTimeout(400); await shot("m-06-notice-updating");
}
module.exports = { createShippingFixture, runShippingReview };
