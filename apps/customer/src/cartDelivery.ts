import type { Address } from "./v3/book.ts";
import type { ContactForm, ServerItem } from "./checkout.ts";
import { nameParts, shipsTo } from "./catalog.ts";
import type { OpenStore } from "./model.ts";

export type CheckoutDelivery = { selected: Address | null; door: boolean; choose: () => void };

/** A saved address supplies only delivery details. The customer may have entered a different recipient or a note. */
export function applyAddress(form: ContactForm, address: Address): ContactForm {
  const { detail, building, apartment, floor } = address;
  // checkout_choice accepts at most 200 code points per door field. Keep the
  // complete free-form address and put any continuation in the landmark field.
  const chars = Array.from(detail);
  let split = Math.min(200, chars.length);
  if (chars.length > split) {
    const space = chars.slice(0, split).lastIndexOf(" ");
    if (space >= 100) split = space;
  }
  const street = chars.slice(0, split).join("").trim();
  const landmark = chars.slice(split).join("").trim();
  return { ...form, address: detail, door: { street, building, floor, apartment, landmark } };
}

/** Both carts and reorders must pass the same destination check before requesting a quote. */
export function incompatibleProducts(store: OpenStore, items: ServerItem[], provinceName: string | undefined) {
  const requested = new Set(items.map((item) => item.product_id));
  return store.products.filter((p) => requested.has(p.id) && !shipsTo(p, provinceName))
    .map((p) => nameParts(p.name).short);
}
