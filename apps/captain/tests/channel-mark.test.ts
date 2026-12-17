import { test } from "node:test";
import assert from "node:assert/strict";
import { CUSTOMER_CHANNEL, CUSTOMER_CHANNEL_HINT, isCustomerChannel } from "../../../packages/naturecare-ui/src/channel.ts";

// An order the customer confirmed herself from the store (server 20261216140000: orders.entry_channel = 'customer').

test("only the server's 'customer' marks an order from the customer app", () => {
  assert.equal(isCustomerChannel({ entry_channel: "customer" }), true);
  for (const order of [{ entry_channel: "seller" }, { entry_channel: "Customer" }, { entry_channel: true }, {}, null, undefined])
    assert.equal(isCustomerChannel(order as never), false);
});

test("the captain reads the plan's words, and why they matter at the door", () => {
  assert.equal(CUSTOMER_CHANNEL, "من تطبيق الزبون");
  assert.match(CUSTOMER_CHANNEL_HINT, /أكّده الزبون بنفسه/);
  assert.match(CUSTOMER_CHANNEL_HINT, /العنوان والهاتف منه/);
});
