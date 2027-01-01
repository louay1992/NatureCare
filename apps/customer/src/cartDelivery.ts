import type { Address } from "./v3/book.ts";
import type { ContactForm, OrderDraft, ServerItem } from "./checkout.ts";
import { orderLimit } from "./cart.ts";
import { nameParts } from "./catalog.ts";
import type { OpenStore } from "./model.ts";

export type CheckoutDelivery = { selected: Address | null; door: boolean; choose: () => void; resume?: (draft: OrderDraft) => boolean };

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

/** Never restore a previous delivery to a different or edited address.
 * The buyer has already chosen to resume this same unplaced order. */
export function sameAddress(address:Address | null, draft:OrderDraft) {
  if (!address || address.area !== draft.area || address.province !== draft.province) return false;
  const previous = draft.form;
  const current = applyAddress(previous,address);
  return previous.address === current.address && previous.door.street === current.door.street
    && previous.door.landmark === current.door.landmark && previous.door.apartment === current.door.apartment
    && previous.door.floor === current.door.floor && previous.door.building === current.door.building;
}

/** A different delivery area must be priced by the server, never filtered by the previous area. */
export function incompatibleProducts(store: OpenStore, items: ServerItem[], area: string | undefined | null) {
  if (!area || store.stockArea !== area) return [];
  const byId = new Map(store.products.map(p => [p.id, p]));
  const blocked = new Map<string, string>();
  for (const item of items) {
    const product = byId.get(item.product_id);
    if (product && item.qty > orderLimit(product, item.option_id)) blocked.set(product.id, nameParts(product.name).short);
  }
  return [...blocked.values()];
}
