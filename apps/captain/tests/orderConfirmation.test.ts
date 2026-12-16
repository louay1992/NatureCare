import { test } from "node:test";
import assert from "node:assert/strict";
import {
  replyLabel,
  replyTime,
  orderLinkUrl,
  type OrderReply,
} from "../../../packages/naturecare-ui/src/orderConfirmation.ts";

const ticket = "12341234-abcd-4321-9988-111111111111";
const phone = "963933000602";
const message =
  "إجمالي الفاتورة ٥٤٠٠ ل.س شامل التوصيل\nhttps://order.nature-care.net/#" +
  ticket;
const reply: OrderReply = {
  revision: 1,
  issue: null,
  required: false,
  consent: true,
  review: false,
  can_share: true,
  approval: "pending",
  first_opened: null,
  last_opened: null,
  decision_at: null,
};
test("WhatsApp preserves the complete Arabic message and the private fragment", () => {
  const url = new URL(orderLinkUrl("whatsapp", { phone, message }));
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/" + phone);
  assert.equal(url.searchParams.get("text"), message);
  assert.equal(url.hash, "");
  assert.throws(() => orderLinkUrl("whatsapp", { phone: "+963", message }));
  assert.throws(() =>
    orderLinkUrl("whatsapp", {
      phone,
      message: message.replace("nature-care.net", "example.org"),
    }),
  );
});
test("staff ticket URLs never route to the customer reply form", () => {
  for (const role of ["captain", "seller"] as const) {
    assert.equal(
      orderLinkUrl(role, { ticket }),
      "https://order.nature-care.net/#watch/" + ticket,
    );
    assert.throws(() => orderLinkUrl(role, { phone, message }));
    assert.throws(() => orderLinkUrl(role, { ticket: "../other" }));
  }
  assert.throws(() => orderLinkUrl("whatsapp", { ticket }));
});
test("receipt, page view, documented call, approval, disputes and denial have distinct labels", () => {
  const at = "2026-12-16T13:00:00Z";
  assert.match(replyLabel(reply), /لم يُسجَّل/);
  assert.equal(replyTime(reply), "");
  assert.match(
    replyLabel({ ...reply, first_opened: at }),
    /فُتحت الصفحة.*بانتظار/,
  );
  assert.match(replyTime({ ...reply, last_opened: at }), /آخر فتح.*دمشق/);
  assert.match(replyLabel({ ...reply, decision_at: at }), /هاتفي/);
  assert.match(
    replyLabel({ ...reply, approval: "confirmed" }),
    /المنتجات والكميات والمبلغ/,
  );
  assert.match(replyLabel({ ...reply, approval: "unknown" }), /لا يخصّ/);
  for (const [issue, expected] of [
    ["both", /المنتجات والمبلغ/],
    ["items", /الكميات/],
    ["price", /على المبلغ/],
  ] as const) {
    assert.match(
      replyLabel({ ...reply, approval: "dispute", issue }),
      expected,
    );
  }
});
