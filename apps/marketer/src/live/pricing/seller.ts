// Her own customers' prices, one store per account: the row under the banner, a product's price line and the pricing
// window read the same answer, so a price, a pin or an undo made in one place is right in all of them.
import { useEffect, useSyncExternalStore } from "react";
import { rpc } from "../api";
import { sellerBackend, type SellerBackend } from "./service.ts";
import { PricingStore } from "./store.ts";
import type { SellerDesk } from "./desk.ts";
import { moveOldTemplates } from "./oldTemplates";

export type Seller = { owner: string; store: PricingStore<SellerDesk>; backend: SellerBackend; notice?: number };
let current: Seller | undefined;

/** One account at a time: another one signing in starts from nothing of the last. */
export function sellerOf(owner: string): Seller {
  if (current?.owner !== owner) {
    const backend = sellerBackend(rpc);
    current = { owner, backend, store: new PricingStore(backend.read) };
  }
  return current;
}
/** The notice of the last batch: kept when it is shown, and handed back once when that batch is undone from anywhere. */
export function keepNotice(seller: Seller, id: number) { seller.notice = id; }
export function takeNotice(seller: Seller) { const id = seller.notice; seller.notice = undefined; return id; }
const moved = new Set<string>();
/** Read once for the row, and with it her device's old templates once. */
export function openSeller(seller: Seller) {
  const { owner, store, backend } = seller;
  if (!store.get().data) void store.read();
  if (moved.has(owner)) return;
  moved.add(owner);
  void moveOldTemplates(owner, items => backend.move(items)).then(sent => { if (sent) return store.read(); }).catch(() => { moved.delete(owner); });
}
export function useSeller(seller: Seller) {
  const view = useSyncExternalStore(seller.store.subscribe, seller.store.get, seller.store.get);
  return view;
}
/** Saved profits as the rest of the app reads them. */
const savedMap = (d: SellerDesk): Record<string, number> => Object.fromEntries(Object.entries(d.prefs).map(([id, [amount]]) => [id, amount]));
const told = new WeakSet<SellerDesk>();
/** Tells the rest of the app about each new answer once, whichever of the screens that read it is open. */
export function useProfits({ store }: Seller, onProfits: (saved: Record<string, number>) => void) {
  useEffect(() => {
    const tell = () => {
      const { data } = store.get();
      if (!data || told.has(data)) return;
      told.add(data);
      onProfits(savedMap(data));
    };
    tell();
    return store.subscribe(tell);
  }, [store, onProfits]);
}
/** A price moved elsewhere (a decided order): what was already read is read again. */
export function rereadSeller(owner: string) {
  if (current?.owner === owner && current.store.get().data) void current.store.read();
}
