// Product options (docs/product-options.ar.md, phase 3; server 20261207030000). commerce_catalog sends one card per
// family: the first product's document named after the family, with `family` and `options`. Each option is a whole
// product (its own id, images, stock and the composed name «العنوان · القيمة»), so a cart line and an order line carry
// the option's id. One price for every option. An option out of stock stays in view, disabled, with the reason.
import type { Catalog, Product, ProductOption } from "../model.ts";

const COLOUR = /^#[0-9a-f]{6}$/i;

/** The family's options in the server's order, or none for a single product (or a list the app cannot read). */
export function familyOptions(product: Product): ProductOption[] {
  if (!product.family || !Array.isArray(product.options)) return [];
  const valid = product.options.filter((o): o is ProductOption =>
    !!o && typeof o === "object" && typeof o.id === "string" && !!o.id && typeof o.option_value === "string" && !!o.option_value.trim());
  return valid.length === product.options.length ? valid : [];
}

/** In stock unless the server says false, or a count at or below zero. */
export function optionAvailable(option: Pick<ProductOption, "available">) {
  const a = option.available;
  return a !== false && !(typeof a === "number" && a <= 0);
}

/** The option's colour when the administration gave a valid one. */
export const optionSwatch = (option: Pick<ProductOption, "option_swatch">) =>
  typeof option.option_swatch === "string" && COLOUR.test(option.option_swatch) ? option.option_swatch : null;

/** «العنوان · القيمة»: the server builds it; an older or partial document gets it composed here. */
function optionName(card: Product, option: ProductOption) {
  const value = option.option_value.trim();
  const title = card.family?.name || card.name;
  return option.name && option.name.endsWith(" · " + value) ? option.name : `${title} · ${value}`;
}

/** The chosen option as a product to show and sell: its id, its name, its images (the family's when it has none). */
export function optionDoc(card: Product, option: ProductOption): ProductOption {
  return {
    ...card, options: undefined, ...option,
    family: card.family, name: optionName(card, option),
    media: Array.isArray(option.media) && option.media.length ? option.media : card.media,
  };
}

/** The option the screen opens on: one already in the cart, else the first in stock, else the first. */
export function initialOption(card: Product, inCart: ReadonlySet<string> = new Set()): ProductOption | undefined {
  const options = familyOptions(card);
  return options.find((o) => inCart.has(o.id)) ?? options.find(optionAvailable) ?? options[0];
}

/** Every product a cart or an order line may name, by id: a single product as it is, each option of a family as
 *  itself (the family's first product too, with its value). */
export function productIndex(catalog: Pick<Catalog, "products">) {
  const index = new Map<string, Product>();
  for (const card of catalog.products) {
    const options = familyOptions(card);
    if (!options.length) { index.set(card.id, card); continue; }
    for (const option of options) index.set(option.id, optionDoc(card, option));
    if (!index.has(card.id)) index.set(card.id, card);
  }
  return index;
}

/** The card a product id belongs to: itself, or its family's card. */
export function cardOf(catalog: Pick<Catalog, "products">, id: string): Product | undefined {
  return catalog.products.find((card) => card.id === id) ?? catalog.products.find((card) => familyOptions(card).some((o) => o.id === id));
}

/** «خياران», «3 خيارات», «11 خياراً». */
export function optionsCount(n: number) {
  if (n < 2) return "";
  if (n === 2) return "خياران";
  return n <= 10 ? `${n} خيارات` : `${n} خياراً`;
}

/** A card's line under its name: «3 خيارات», and «· نفد حالياً» when no option is in stock. */
export function familyLine(card: Product) {
  const options = familyOptions(card);
  const count = optionsCount(options.length);
  return count && !options.some(optionAvailable) ? `${count} · نفد حالياً` : count;
}

/** The colours a card shows under its picture (up to `limit`), and how many options are left unsaid. */
export function cardSwatches(card: Product, limit = 4) {
  const options = familyOptions(card);
  const colours = options.map(optionSwatch).filter((c): c is string => !!c);
  if (!colours.length) return { swatches: [] as string[], more: 0 };
  const swatches = colours.slice(0, limit);
  return { swatches, more: options.length - swatches.length };
}

/** «نفد حالياً: 250 مل، 500 مل», said under the picker (all of them: «نفدت كل الخيارات حالياً»). */
export function unavailableNote(options: readonly ProductOption[]) {
  const out = options.filter((o) => !optionAvailable(o)).map((o) => o.option_value.trim());
  if (out.length && out.length === options.length) return "نفدت كل الخيارات حالياً";
  return out.length ? `نفد حالياً: ${out.join("، ")}` : "";
}

/** Above the button when the chosen option is out of stock: choose another, or (none left) come back later. */
export function outNotice(options: readonly ProductOption[]) {
  return options.some(optionAvailable)
    ? "هذا الخيار نفد حالياً من المخزون. اختاري خياراً آخر، أو عودي إليه لاحقاً."
    : "لا يمكن طلب هذا المنتج الآن. عودي إليه لاحقاً.";
}

/** The words a search may match on a family: its options' values. */
export const optionWords = (product: Product) => familyOptions(product).map((o) => o.option_value);

/** The ids a card counts as «in the cart»: each line's product and, for an option, its family's card. */
export function inCartIds(items: readonly { product_id: string }[], catalog: Pick<Catalog, "products">) {
  if (!items.length) return new Set<string>();
  const owner = new Map<string, string>();
  for (const card of catalog.products) for (const option of familyOptions(card)) owner.set(option.id, card.id);
  const ids = new Set<string>();
  for (const item of items) {
    ids.add(item.product_id);
    const card = owner.get(item.product_id);
    if (card) ids.add(card);
  }
  return ids;
}
