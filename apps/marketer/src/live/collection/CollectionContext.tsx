import { createContext, useContext, useMemo, useRef, useState } from "react";
import type { Item, Product, Catalog } from "../model";
import type { AvailabilityCatalogue } from "../storefront/availability";
import { cartFree } from "../storefront/freeOffers";
import { initialCardFrame } from "../storefront/cardPresentation";
import { catalogueOrigin } from "../config";
import { useStableCallback } from "../stable";
import { changePaid, directSale } from "./selling";

type Collection = {
  fast: boolean;
  setFast: (value: boolean) => void;
  quantity: (id: string) => number;
  adjust: (p: Product, delta: number) => void;
  canAdjust: (p: Product) => boolean;
  giftCount: (p: Product) => number;
  frame: (id: string) => number;
  selectFrame: (id: string, index: number) => void;
  compare: (p?: Product, results?: Product[]) => void;
  message: () => void;
  favorites: () => void;
  offers: () => void;
  refresh: () => Promise<void>;
};
export const CollectionContext = createContext<Collection | null>(null);
export const useCollection = () => useContext(CollectionContext);

type Props = Pick<Collection, "compare" | "message" | "favorites" | "offers" | "refresh"> & {
  catalog: Catalog; cart: Item[]; profits: Record<string,number>; available?: AvailabilityCatalogue | null;
  enabled: boolean; edit: (p: Product) => void; save: (line: Item) => void; remove: (id: string) => void;
  problem: (message: string) => void;
};
export function useCollectionState({ catalog, cart, profits, available, enabled, edit, save, remove, problem, ...actions }: Props): Collection {
  const [fast, setFast] = useState(false);
  const [frames, setFrames] = useState<Map<string,number>>(() => new Map());
  const byId = useMemo(() => new Map(catalog.products.map(p => [p.id, p])), [catalog]);
  const lines = useMemo(() => new Map(cart.map(line => [line.product_id, line])), [cart]);
  const last = useRef({id:"", delta:0, time:0});
  const adjust = useStableCallback((card: Product, delta: number) => {
    const p = byId.get(card.id);
    if (!p) return problem("لم يعد المنتج متاحاً. حدّثي الكتالوج.");
    const before = lines.get(p.id);
    if (!enabled || !directSale(p, profits[p.id], before, available)) return edit(p);
    const time = Date.now();
    if (last.current.id === p.id && last.current.delta === delta && time - last.current.time < 210) return;
    last.current = {id:p.id, delta, time};
    try {
      const next = changePaid(p, profits[p.id], before, delta, time);
      if (next) save(next); else remove(p.id);
    } catch (e) { problem(e instanceof Error ? e.message : "تعذّر تعديل الكمية."); }
  });
  const compare = useStableCallback(actions.compare), message = useStableCallback(actions.message);
  const favorites = useStableCallback(actions.favorites), offers = useStableCallback(actions.offers), refresh = useStableCallback(actions.refresh);
  return useMemo(() => ({
    fast, setFast, adjust, compare, message, favorites, offers, refresh,
    quantity: id => lines.get(id)?.qty ?? 0,
    canAdjust: p => enabled && directSale(p, profits[p.id], lines.get(p.id), available),
    giftCount: p => { const line = lines.get(p.id); return line ? cartFree(p,line)?.free ?? 0 : 0; },
    frame: id => frames.get(id) ?? initialCardFrame(byId.get(id), catalogueOrigin),
    selectFrame: (id,index) => setFrames(before => {
      const start = initialCardFrame(byId.get(id), catalogueOrigin);
      if ((before.get(id) ?? start) === index) return before;
      const next = new Map(before);
      if (index >= 0 && index !== start) next.set(id,index); else next.delete(id);
      return next;
    }),
  }), [fast, adjust, compare, message, favorites, offers, refresh, lines, enabled, profits, available, frames, byId]);
}
