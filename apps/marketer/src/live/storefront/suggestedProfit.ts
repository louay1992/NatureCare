import type { Product } from "../model.ts";

type ProductPrice = Pick<Product, "price" | "max_profit">;

// Only the amounts the app proposes. A fractional percentage cap is a hard
// upper bound: a suggestion of 41 against a cap of 40.94 would be rejected.
// A previously typed profit and the server's validation limit stay exact.
export function suggestedCap(product: ProductPrice) {
  return Number.isInteger(product.price) ? Math.floor(product.max_profit) : product.max_profit;
}

export function boundedProfit(product: ProductPrice, amount: number) {
  return amount > product.max_profit ? suggestedCap(product) : amount;
}
