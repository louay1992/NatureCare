import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { service, rpc } from "../api";
import { savedProfits } from "../account";
import type { Item, Product } from "../model";
import { serviceChoice } from "../storefront/expressLive";
import { availabilityService } from "../storefront/availabilityService";
import { hasChoices, isShipping, optionsPacket, type CheckoutChoice } from "../storefront/checkoutOptions";
import type { Lab } from "./SalesAssistant";
import type { SaleRecord } from "./followup";
import type { Selection } from "./message";
import { prepare, checkQuote, checkStock, checkChoice, ReviewProblem } from "./review";

type Policy = NonNullable<Parameters<typeof serviceChoice>[0]>;

// Local to one comparison, never stored in the account or reused on confirmation.
// Quotes and availability remain separate because offers can change the gift lines.
export function comparisonReads(area: string, supervisor: boolean) {
  const settings = () => Promise.all([savedProfits(), service.checkoutOptions(area)]);
  const policies = () => rpc<Record<string, Policy>>("express_areas", {}).catch(() => null);
  let current: ReturnType<typeof settings> | undefined;
  let express: ReturnType<typeof policies> | undefined;
  return {
    area, supervisor,
    settings: () => (current ??= settings()),
    policies: () => (express ??= policies()),
  };
}

export const saleService = {
  options: service.checkoutOptions,
  async repeat(id: string, lab: Lab) {
    const order = (
      await rpc<SaleRecord[]>("nature_ai_orders", { p_scope: lab.sellerScope(), p_order: id })
    ).find((o) => o.id === id);
    if (order?.status !== "delivered") throw new ReviewProblem("منعيد بس طلب مسلّم بالسجل الحالي.");
    if (!order.items?.length || order.items.some((i) => !i.product_id))
      throw new ReviewProblem("العبوات القديمة مو محدّدة. اختاريها من المعرض.");
    return order.items.map((i) => ({ id: i.product_id!, qty: i.qty, name: i.name, price: i.unit_price }));
  },
  async calculate(
    s: Selection,
    index: Map<string, Product>,
    choice: CheckoutChoice,
    cart: Item[],
    supervisor: boolean,
    reads = comparisonReads(s.area, supervisor),
  ) {
    if (reads.area !== s.area || reads.supervisor !== supervisor) throw new ReviewProblem("تغيّرت بيانات المقارنة.");
    const [profits, options] = await reads.settings();
    checkChoice(choice, options);
    if (!options) throw new ReviewProblem("ما وصل تأكيد طرق الدفع.");
    const { items, notes } = prepare(s, index, profits, cart);
    const packet = hasChoices(options) || isShipping(options) ? optionsPacket(choice) : undefined;
    const [q, policies] = await Promise.all([
      service.quote(s.province, s.area, items, packet, null, null, supervisor),
      reads.policies(),
    ]);
    const quantities = checkQuote(q, items, choice, options);
    const stock = await availabilityService.check(s.province, s.area, quantities);
    checkStock(stock, s, quantities);
    const policy = policies?.[s.area];
    const margin = q.items.reduce((sum, i) => sum + i.qty * i.profit, 0);
    const express = serviceChoice(policy, "customer", q, margin, false);
    const expressOption =
      !isShipping(q) && policy && express.allowed
        ? { minutes: policy.minutes, total: express.total, delta: express.delta, updated: policy.updated }
        : null;
    // Do not include stock timestamps that change on every successful check.
    const digest = await digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      JSON.stringify([
        s.province,
        s.area,
        choice.mode,
        choice.payment,
        items,
        cart,
        supervisor,
        q,
        expressOption,
      ]),
    );
    return { q, items, notes, margin, expressOption, digest };
  },
};
export type Calculation = Awaited<ReturnType<typeof saleService.calculate>>;
