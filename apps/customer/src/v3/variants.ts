import { catalogOf, type Entry } from "../catalog.ts";
import type { OpenStore, Media, StoreProduct } from "../model.ts";

export function similarTo(products: OpenStore["products"], entry: Entry) {
  const near = (e: Entry) => (entry.type && e.type === entry.type ? 2 : 0) + (e.product.category_id === entry.product.category_id ? 1 : 0) + (entry.brandKey && e.brandKey === entry.brandKey ? 1 : 0);
  return catalogOf(products).entries.map((e) => ({ e, n: near(e) })).filter(({ e, n }) => e !== entry && e.product.available && n >= 1)
    .sort((a, b) => b.n - a.n || a.e.index - b.e.index).slice(0, 10).map(({ e }) => e);
}

export type Frame = { media: Media; option?: string };
/** A gallery is the union, not the intersection, of variant assets and the product gallery.
 *  Shared media may identify more than one variant. It must not be used to select either one. */
export function framesFor(product: StoreProduct): Frame[] {
  const unique = new Map<string, Frame>();
  const append = (media: Media, option?: string) => {
    if (!["image", "panorama", "video", "spin360"].includes(media.kind)) return;
    const key = media.url || media.frames?.join("|");
    if (!key) return;
    const frame = unique.get(key);
    if (!frame) unique.set(key, { media, option });
    else if (option && option !== frame.option) frame.option = undefined;
  };
  for (const o of product.options) for (const media of o.media) append(media, o.id);
  for (const media of product.media) append(media);
  return [...unique.values()];
}
export function frameIndex(frames: Frame[], chosen?: string): number {
  const index = chosen ? frames.findIndex((f) => f.option === chosen) : -1;
  if (index >= 0) return index;
  return Math.max(0, frames.findIndex((f) => !f.option));
}
