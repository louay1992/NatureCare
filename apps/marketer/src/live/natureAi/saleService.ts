import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { service, rpc } from "../api";
import { savedProfits, loadRepeatOrder } from "../account";
import type { Item, Product } from "../model";
import { serviceChoice } from "../storefront/Express";
import { availabilityService } from "../storefront/availabilityService";
import { hasChoices, isShipping, optionsPacket, type CheckoutChoice } from "../storefront/checkoutOptions";
import type { Selection } from "./message";
import { prepare, checkQuote, checkStock, checkChoice, ReviewProblem } from "./review";

type Policy = NonNullable<Parameters<typeof serviceChoice>[0]>;
export const saleService = {
  options: service.checkoutOptions,
  async repeat(id: string) {
    const order = await loadRepeatOrder(id);
    return order.items.map(({ product_id, qty }) => ({ id: product_id, qty }));
  },
  async calculate(
    s: Selection,
    index: Map<string, Product>,
    choice: CheckoutChoice,
    cart: Item[],
    supervisor: boolean,
  ) {
    const [profits, options] = await Promise.all([savedProfits(), service.checkoutOptions(s.area)]);
    checkChoice(choice, options);
    if (!options) throw new ReviewProblem("ما وصل تأكيد طرق الدفع.");
    const { items, notes } = prepare(s, index, profits, cart);
    const packet = hasChoices(options) || isShipping(options) ? optionsPacket(choice) : undefined;
    const [q, policies] = await Promise.all([
      service.quote(s.province, s.area, items, packet, null, null, supervisor),
      rpc<Record<string, Policy>>("express_areas", {}).catch(() => null),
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
      JSON.stringify([s.province, s.area, choice.mode, choice.payment, items, cart, supervisor, q, expressOption]),
    );
    return { q, items, notes, margin, expressOption, digest };
  },
};
export type Calculation = Awaited<ReturnType<typeof saleService.calculate>>;
