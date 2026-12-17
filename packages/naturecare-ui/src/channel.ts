// Where an order came from (server 20261216140000: orders.entry_channel). An order the customer confirmed herself from the
// NatureCare store carries 'customer'; every other order ('seller', or an older server without the field) is entered by
// the team as before. The captain and the console show the same words.

/** The owner's plan (customer app, §5.5): «شارة "طلب من تطبيق الزبون"». */
export const CUSTOMER_CHANNEL = "من تطبيق الزبون";
export const CUSTOMER_CHANNEL_HINT = "أكّده الزبون بنفسه من متجر NatureCare، والعنوان والهاتف منه.";

/** Only the server's 'customer' counts: anything else, or an older server without the field, is the team's order. */
export function isCustomerChannel(order: { entry_channel?: unknown } | null | undefined): boolean {
  return order?.entry_channel === "customer";
}
